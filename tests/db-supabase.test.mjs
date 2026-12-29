import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://project.example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.DB_PROVIDER = 'supabase';

const remote = {
  version: 1,
  __revision: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  users: [{ id: 'usr_existing', email: 'old@example.com', name: 'Old', password_hash: 'h', role: 'customer' }],
  sessions: { existing_hash: { userId: 'usr_existing', createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2030-01-01T00:00:00.000Z' } },
  categories: [],
  products: [],
  orders: [],
  coupons: [],
  reviews: [],
  notifications: [],
  media: [],
  paymentMethods: [],
  transactions: [],
  settings: { storeName: { en: 'ELU_XEE STORE' } },
  aiLog: [],
  meta: {},
};

let loadCalls = 0;
let applyCalls = 0;
const calls = [];
let injectConflict = true;

globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  const body = init.body ? JSON.parse(init.body) : {};
  calls.push({ url: target, method: init.method, headers: init.headers, body });
  assert.equal(init.headers.apikey, 'test-service-role-key');
  assert.equal(init.headers.Authorization, 'Bearer test-service-role-key');

  if (target.endsWith('/rest/v1/rpc/elu_load_state')) {
    loadCalls += 1;
    return new Response(JSON.stringify(remote), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (target.endsWith('/rest/v1/rpc/elu_apply_state')) {
    applyCalls += 1;
    if (injectConflict && applyCalls === 1) {
      injectConflict = false;
      remote.__revision = 1; // another instance committed first
      return new Response(JSON.stringify({ message: 'ELU_STATE_CONFLICT expected 0, current 1' }), { status: 400 });
    }
    assert.equal(body.p_expected_revision, remote.__revision, 'retry must use refreshed revision');
    assert.ok(body.p_state && Array.isArray(body.p_state.users), 'full state must be sent');
    assert.equal(body.p_state.__revision, undefined, 'internal revision key must not be persisted in state');
    const nextRev = Number(remote.__revision) + 1;
    for (const key of Object.keys(remote)) delete remote[key];
    Object.assign(remote, structuredClone(body.p_state), { __revision: nextRev });
    return new Response(String(nextRev), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response('not found', { status: 404 });
};

const { initDb, mutate, db, dbStatus } = await import('../server/db.js');

test('Supabase mode loads state, retries on optimistic conflict and commits atomically via service RPC', async () => {
  assert.equal(dbStatus().provider, 'supabase');
  await initDb();
  assert.equal(db().users[0].id, 'usr_existing');
  assert.equal(loadCalls, 1);

  let callbackRuns = 0;
  const result = await mutate((store) => {
    callbackRuns += 1;
    const id = 'usr_new';
    if (!store.users.some((u) => u.id === id)) {
      store.users.push({ id, email: 'new@example.com', name: 'New', password_hash: 'h2', role: 'customer' });
      store.orders.push({ id: 'ord_1', code: 'ELU100', status: 'pending_payment' });
    }
    return store.users.length;
  });

  assert.equal(result, 2);
  assert.equal(callbackRuns, 2, 'mutation must replay once against refreshed state after conflict');
  assert.equal(applyCalls, 2);
  assert.equal(loadCalls, 2);
  assert.equal(remote.__revision, 2);
  assert.equal(remote.users.filter((u) => u.id === 'usr_new').length, 1, 'replay must not duplicate records');
  assert.equal(remote.orders.length, 1);
  assert.equal(dbStatus().revision, 2);
  assert.equal(calls[0].headers.apikey, 'test-service-role-key');
});

test('serialized mutations preserve order and advance revision', async () => {
  await Promise.all([
    mutate((store) => { store.notifications.push({ id: 'n1', user_id: 'usr_new', read: false }); }),
    mutate((store) => { store.notifications[0].read = true; store.notifications[0].read_at = '2026-01-02T00:00:00.000Z'; }),
  ]);
  assert.equal(remote.__revision, 4);
  assert.equal(remote.notifications.length, 1);
  assert.equal(remote.notifications[0].read, true);
  assert.ok(remote.notifications[0].read_at);
});
