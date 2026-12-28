// ELU_XEE STORE — persistent store.
// Production mode: Supabase (all entities in normalized public tables, written atomically via RPC).
// Local compatibility mode: atomic JSON file, used only when Supabase server credentials are absent
// or DB_PROVIDER=json is explicitly requested (tests/offline development).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');
const RPC_TIMEOUT_MS = 30000;

const emptyState = () => ({
  version: 1,
  createdAt: new Date().toISOString(),
  users: [],
  sessions: {},
  categories: [],
  products: [],
  orders: [],
  coupons: [],
  reviews: [],
  notifications: [],
  media: [],
  paymentMethods: [],
  transactions: [],
  settings: {},
  aiLog: [],
  meta: {},
});

function supabaseSettings() {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  return { url, key, configured: Boolean(url && key) };
}

export function dbMode() {
  const s = supabaseSettings();
  if (process.env.DB_PROVIDER === 'json') return 'json';
  if (process.env.DB_PROVIDER === 'supabase' && !s.configured) return 'supabase';
  return s.configured ? 'supabase' : 'json';
}

export function dbStatus() {
  const s = supabaseSettings();
  const mode = dbMode();
  return {
    provider: mode === 'supabase' ? 'supabase' : 'json',
    supabaseConfigured: s.configured,
    supabaseUrl: s.url ? s.url.replace(/\/\/.*@/, '//') : null,
    revision,
    requires: mode === 'supabase' && !s.configured ? ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] : [],
  };
}

let state = null;
let revision = 0;
let initialized = false;
let initPromise = null;
let writeQueue = Promise.resolve();
let readyPromise = Promise.resolve();

async function supabaseRpc(fn, body = {}, { quiet = false } = {}) {
  const s = supabaseSettings();
  if (!s.configured) {
    const err = new Error('Supabase server credentials are missing (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).');
    err.code = 'supabase_not_configured';
    throw err;
  }
  let res;
  try {
    res = await fetch(`${s.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: s.key,
        Authorization: `Bearer ${s.key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
  } catch (cause) {
    const err = new Error(`Supabase RPC ${fn} network failure: ${cause?.message || cause}`);
    err.code = 'supabase_network';
    if (!quiet) console.error('[db]', err.message);
    throw err;
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const message = data && typeof data === 'object'
      ? data.message || data.error_description || data.details || data.hint || JSON.stringify(data)
      : String(data || '');
    const err = new Error(`Supabase RPC ${fn} failed (${res.status}): ${message}`);
    err.code = /ELU_STATE_CONFLICT/.test(message) ? 'state_conflict' : res.status === 404 ? 'rpc_missing' : 'supabase_error';
    err.status = res.status;
    throw err;
  }
  return data;
}

function normalizeLoaded(raw) {
  const remote = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const next = { ...emptyState(), ...remote };
  // Ensure every collection has the expected container even if a table is empty/new.
  for (const key of ['users', 'categories', 'products', 'orders', 'coupons', 'reviews', 'notifications', 'media', 'paymentMethods', 'transactions', 'aiLog']) {
    if (!Array.isArray(next[key])) next[key] = [];
  }
  if (!next.sessions || typeof next.sessions !== 'object' || Array.isArray(next.sessions)) next.sessions = {};
  if (!next.settings || typeof next.settings !== 'object' || Array.isArray(next.settings)) next.settings = {};
  if (!next.meta || typeof next.meta !== 'object' || Array.isArray(next.meta)) next.meta = {};
  const rev = Number(remote.__revision);
  revision = Number.isFinite(rev) ? rev : 0;
  delete next.__revision;
  return next;
}

async function loadFromSupabase() {
  const raw = await supabaseRpc('elu_load_state');
  return normalizeLoaded(raw);
}

function loadJsonFile() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      return normalizeLoaded(parsed);
    }
  } catch (err) {
    console.error('[db] load failed, starting fresh:', err.message);
  }
  const fresh = normalizeLoaded(emptyState());
  state = fresh;
  persistJson();
  return fresh;
}

function persistJson() {
  const snapshot = JSON.stringify(state);
  writeQueue = writeQueue.then(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, snapshot);
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[db] persist failed:', err.message);
    }
  });
  return writeQueue;
}

/**
 * Must be awaited during server bootstrap before serving requests.
 * In Supabase mode all persistent state is loaded from normalized Supabase tables.
 * Existing JSON data is intentionally NOT auto-copied over Supabase data; use scripts/migrate-store-to-supabase.mjs
 * to merge data/store.json into Supabase safely.
 */
export async function initDb({ force = false } = {}) {
  if (initialized && !force) return state;
  if (initPromise && !force) return initPromise;
  initPromise = (async () => {
    const mode = dbMode();
    if (mode === 'json') {
      state = loadJsonFile();
    } else {
      const s = supabaseSettings();
      if (!s.configured) throw new Error('DB_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
      try {
        state = await loadFromSupabase();
      } catch (err) {
        // A fresh project that has not applied 006 yet will expose rpc_missing. Fail loudly instead of silently
        // serving stale or empty JSON data, because that could mislead the operator into thinking data was stored.
        console.error('[db] Supabase load failed:', err.message);
        throw err;
      }
    }
    initialized = true;
    return state;
  })();
  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

export function db() {
  if (state) return state;
  const mode = dbMode();
  if (mode === 'json') return loadJsonFile();
  throw new Error('Database has not been initialized. Await initDb() during server bootstrap.');
}

export function dbReady() {
  return initialized;
}

/** Read-modify-write under a single in-process queue. In Supabase mode one SQL transaction commits the whole state. */
export async function mutate(fn) {
  const run = async () => {
    const mode = dbMode();
    if (!state) {
      await initDb();
    }
    if (mode === 'json') {
      const result = await fn(state);
      await persistJson();
      return result;
    }

    let attempt = 0;
    for (;;) {
      attempt += 1;
      try {
        const result = await fn(state);
        const applied = await supabaseRpc('elu_apply_state', {
          p_state: state,
          p_expected_revision: revision,
        });
        const rev = Number(applied);
        if (Number.isFinite(rev)) revision = rev;
        return result;
      } catch (err) {
        if (err?.code === 'state_conflict' && attempt < 4) {
          // Another instance committed first. Reload authoritative state, replay the mutation once and retry.
          const fresh = await loadFromSupabase();
          for (const key of Object.keys(state)) delete state[key];
          Object.assign(state, fresh);
          continue;
        }
        // Never leave uncommitted in-memory mutations visible after a failed write.
        if (err?.code !== 'supabase_not_configured') {
          try {
            const fresh = await loadFromSupabase();
            for (const key of Object.keys(state)) delete state[key];
            Object.assign(state, fresh);
          } catch { /* keep original error */ }
        }
        throw err;
      }
    }
  };

  const next = writeQueue.then(run, run);
  writeQueue = next.then(() => undefined, () => undefined);
  return next;
}

export const uid = (prefix = 'id') => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
export const now = () => new Date().toISOString();
export const DB_FILE_PATH = DB_FILE;
