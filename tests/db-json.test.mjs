import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elu-json-'));
process.env.DB_PROVIDER = 'json';
process.env.DATA_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.VITE_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.SUPABASE_SECRET_KEY;

const { initDb, mutate, db, dbStatus, dbMode, DB_FILE_PATH } = await import('../server/db.js');
const { mergeStoreData } = await import('../scripts/import-store-to-supabase.mjs');

test('JSON compatibility mode still initializes, mutates and persists', async () => {
  assert.equal(dbMode(), 'json');
  await initDb();
  await mutate((store) => {
    store.users.push({ id: 'usr_1', email: 'a@example.com', password_hash: 'x', role: 'customer' });
    store.products.push({ id: 'prd_1', slug: 'demo', sku: 'SKU1', price_cents: 500 });
  });
  const saved = JSON.parse(fs.readFileSync(DB_FILE_PATH, 'utf8'));
  assert.equal(saved.users.length, 1);
  assert.equal(saved.products[0].slug, 'demo');
  assert.equal(db().products.length, 1);
  assert.equal(dbStatus().provider, 'json');
});

test('import merge preserves remote conflicts and adds only missing records', () => {
  const remote = {
    users: [{ id: 'remote_u', email: 'same@example.com', role: 'admin' }],
    products: [{ id: 'remote_p', slug: 'same-slug', sku: 'A', price_cents: 900 }],
    categories: [{ id: 'remote_c', slug: 'free-fire' }],
    orders: [{ id: 'ord_remote', code: 'ELU1' }],
    sessions: { tok_live: { userId: 'remote_u', expiresAt: '2030-01-01T00:00:00.000Z' } },
    settings: { storeName: { en: 'Live name' }, currency: { base: 'EUR' } },
    meta: { catalogInitialized: true },
    __revision: 7,
  };
  const local = {
    users: [
      { id: 'local_same', email: 'SAME@example.com', role: 'customer' },
      { id: 'local_new', email: 'new@example.com', role: 'customer' },
    ],
    products: [
      { id: 'local_same_p', slug: 'same-slug', sku: 'B', price_cents: 100 },
      { id: 'local_new_p', slug: 'new-slug', sku: 'NEW', price_cents: 250 },
    ],
    categories: [{ id: 'local_c', slug: 'free-fire' }, { id: 'local_c2', slug: 'offers' }],
    orders: [{ id: 'ord_local' }],
    sessions: { tok_live: { userId: 'remote_u' }, tok_new: { userId: 'local_new' }, tok_orphan: { userId: 'missing' } },
    settings: { storeName: { en: 'Local name' }, support: { whatsapp: '+34' } },
    meta: { catalogInitialized: false, localOnly: true },
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const { state, stats } = mergeStoreData(remote, local);
  assert.equal(state.users.length, 2, 'natural-key user conflict must be preserved, new user added');
  assert.equal(state.users[0].id, 'remote_u');
  assert.equal(state.users[0].role, 'admin');
  assert.equal(state.users[1].email, 'new@example.com');
  assert.equal(state.products.length, 2);
  assert.equal(state.products[0].price_cents, 900);
  assert.equal(state.products[1].slug, 'new-slug');
  assert.equal(state.categories.length, 2);
  assert.equal(state.orders.length, 2);
  assert.equal(state.sessions.tok_live.userId, 'remote_u');
  assert.ok(state.sessions.tok_new);
  assert.equal(state.sessions.tok_orphan, undefined);
  assert.equal(state.settings.storeName.en, 'Live name');
  assert.equal(state.settings.support.whatsapp, '+34');
  assert.equal(state.meta.catalogInitialized, true);
  assert.equal(state.meta.localOnly, true);
  assert.equal(state.__revision, undefined);
  assert.equal(stats.conflicts.users, 1);
  assert.equal(stats.added.users, 1);
  assert.equal(stats.skipped.sessions, 1);

  const preferred = mergeStoreData(remote, local, { preferLocal: true }).state;
  assert.equal(preferred.users[0].id, 'remote_u', 'stable remote id must be kept');
  assert.equal(preferred.users[0].role, 'customer');
  assert.equal(preferred.products[0].id, 'remote_p');
  assert.equal(preferred.products[0].price_cents, 100);
});
