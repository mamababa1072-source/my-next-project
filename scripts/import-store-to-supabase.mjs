#!/usr/bin/env node
// Safely imports existing data/store.json records into Supabase without deleting or overwriting live data.
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-store-to-supabase.mjs
//   ... --dry-run
//   ... --file data/store.json
//   ... --prefer-local   (explicitly update matching records; default is skip conflicts)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { initDb, mutate, db, dbMode } from '../server/db.js';

const COLLECTIONS = [
  'users', 'categories', 'products', 'orders', 'coupons', 'reviews',
  'notifications', 'media', 'paymentMethods', 'transactions', 'aiLog',
];

const keyField = (collection) => (collection === 'paymentMethods' ? 'key' : 'id');

const NATURAL_KEYS = {
  users: (x) => (x.email ? `email:${String(x.email).toLowerCase()}` : null),
  categories: (x) => (x.slug ? `slug:${String(x.slug).toLowerCase()}` : null),
  products: (x) => (x.slug ? `slug:${String(x.slug).toLowerCase()}` : null),
  coupons: (x) => (x.code ? `code:${String(x.code).toUpperCase()}` : null),
};

function mergeObject(target, source, preferLocal, prefix, stats) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  if (!target || typeof target !== 'object' || Array.isArray(target)) return { ...source };
  const out = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (!(key in out)) {
      out[key] = value;
      stats.settings_added += 1;
    } else if (value && typeof value === 'object' && !Array.isArray(value) && out[key] && typeof out[key] === 'object' && !Array.isArray(out[key])) {
      out[key] = mergeObject(out[key], value, preferLocal, `${prefix}${key}.`, stats);
    } else if (preferLocal) {
      out[key] = value;
      stats.settings_updated += 1;
    }
  }
  return out;
}

/**
 * Pure merge used by the CLI and regression tests.
 * Existing remote records win by default. Natural-key matches count as conflicts and are skipped.
 * When preferLocal is true, matching records are updated in place (their stable id is kept).
 */
export function mergeStoreData(remoteInput, localInput, { preferLocal = false } = {}) {
  const remote = structuredClone(remoteInput || {});
  const local = structuredClone(localInput || {});
  const stats = {
    settings_added: 0,
    settings_updated: 0,
    added: {},
    updated: {},
    conflicts: {},
    skipped: {},
  };
  for (const key of COLLECTIONS) {
    const remoteList = Array.isArray(remote[key]) ? remote[key] : [];
    const localList = Array.isArray(local[key]) ? local[key] : [];
    const field = keyField(key);
    const natural = NATURAL_KEYS[key];
    const out = [...remoteList];
    let added = 0;
    let updated = 0;
    let conflicts = 0;
    let skipped = 0;

    for (const record of localList) {
      if (!record || typeof record !== 'object') { skipped += 1; continue; }
      const id = record[field];
      if (!id) { skipped += 1; continue; }
      let idx = out.findIndex((r) => r && r[field] === id);
      const matchedById = idx !== -1;
      if (idx === -1 && natural) {
        const marker = natural(record);
        if (marker) idx = out.findIndex((r) => r && natural(r) === marker);
      }
      if (idx !== -1) {
        conflicts += 1;
        if (preferLocal) {
          const existing = out[idx];
          // Keep stable identifiers so orders/sessions retain their relationships.
          out[idx] = { ...existing, ...record, [field]: existing[field], ...(existing.supabase_id ? { supabase_id: existing.supabase_id } : {}) };
          updated += 1;
        }
        continue;
      }
      out.push(record);
      added += 1;
    }
    remote[key] = out;
    stats.added[key] = added;
    stats.updated[key] = updated;
    stats.conflicts[key] = conflicts;
    stats.skipped[key] = skipped;
  }

  // Sessions are a token map. Only merge tokens for users that exist in the merged state and are not already live.
  const remoteSessions = remote.sessions && typeof remote.sessions === 'object' && !Array.isArray(remote.sessions) ? remote.sessions : {};
  const localSessions = local.sessions && typeof local.sessions === 'object' && !Array.isArray(local.sessions) ? local.sessions : {};
  const userIds = new Set((remote.users || []).map((u) => u?.id));
  const mergedSessions = { ...remoteSessions };
  let sessionsAdded = 0;
  let sessionsConflicts = 0;
  let sessionsSkipped = 0;
  for (const [tokenHash, session] of Object.entries(localSessions)) {
    if (!session || !userIds.has(session.userId)) { sessionsSkipped += 1; continue; }
    if (tokenHash in mergedSessions) {
      sessionsConflicts += 1;
      if (preferLocal) mergedSessions[tokenHash] = session;
      continue;
    }
    mergedSessions[tokenHash] = session;
    sessionsAdded += 1;
  }
  remote.sessions = mergedSessions;
  stats.added.sessions = sessionsAdded;
  stats.conflicts.sessions = sessionsConflicts;
  stats.skipped.sessions = sessionsSkipped;

  // Settings: merge missing keys; remote values win unless --prefer-local.
  remote.settings = mergeObject(remote.settings || {}, local.settings || {}, preferLocal, 'settings.', stats);
  if (preferLocal) {
    for (const [key, value] of Object.entries(local.meta || {})) {
      if (!key.startsWith('_')) remote.meta[key] = value;
    }
  } else {
    remote.meta = { ...(local.meta || {}), ...(remote.meta || {}) };
  }
  if (!remote.createdAt && local.createdAt) remote.createdAt = local.createdAt;
  if (!remote.version && local.version) remote.version = local.version;
  delete remote.__revision;
  return { state: remote, stats };
}

export function summarize(stats) {
  const lines = [];
  for (const key of [...COLLECTIONS, 'sessions']) {
    const a = stats.added?.[key] || 0;
    const u = stats.updated?.[key] || 0;
    const c = stats.conflicts?.[key] || 0;
    const s = stats.skipped?.[key] || 0;
    if (a || u || c || s) lines.push(`${key}: +${a} added, ${u} updated, ${c} matching ${u ? 'reconciled' : 'preserved'}, ${s} skipped`);
  }
  if (stats.settings_added || stats.settings_updated) {
    lines.push(`settings: +${stats.settings_added} keys added, ${stats.settings_updated} keys updated`);
  }
  return lines.length ? lines.join('\n') : 'No local records found to import.';
}

function parseArgs(argv) {
  const args = { file: process.env.STORE_FILE || path.resolve(process.cwd(), 'data/store.json'), dryRun: false, preferLocal: false, backup: true };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--prefer-local') args.preferLocal = true;
    else if (a === '--no-backup') args.backup = false;
    else if (a === '--file') args.file = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a.startsWith('--file=')) args.file = a.slice(7);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/import-store-to-supabase.mjs [--file data/store.json] [--dry-run] [--prefer-local] [--no-backup]');
    return;
  }
  if (dbMode() !== 'supabase') {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (and apply migrations 000-006) before importing.');
  }
  if (!fs.existsSync(args.file)) throw new Error(`Store file not found: ${args.file}`);
  const local = JSON.parse(fs.readFileSync(args.file, 'utf8'));

  console.log('Loading current Supabase state...');
  await initDb();
  const current = db();
  const remoteSnapshot = structuredClone(current);
  const { state: merged, stats } = mergeStoreData(remoteSnapshot, local, { preferLocal: args.preferLocal });
  console.log('Merge preview:');
  console.log(summarize(stats));
  if (args.dryRun) {
    console.log('Dry run: no changes written.');
    return;
  }

  if (args.backup) {
    const backupPath = path.resolve(process.cwd(), `data/store.pre-import-${new Date().toISOString().replace(/[:.]/g, '-')}.backup.json`);
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, JSON.stringify(remoteSnapshot, null, 2), { mode: 0o600 });
    console.log(`Supabase snapshot backup written (private): ${path.relative(process.cwd(), backupPath)}`);
  }

  await mutate((store) => {
    for (const key of [...COLLECTIONS, 'sessions', 'settings', 'meta', 'createdAt', 'version']) {
      if (merged[key] !== undefined) store[key] = merged[key];
    }
  });
  console.log('Import committed atomically to Supabase.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[import] Failed:', err.message);
    process.exit(1);
  });
}
