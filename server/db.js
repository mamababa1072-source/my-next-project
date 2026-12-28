// ELU_XEE STORE — persistent document store (atomic JSON file, zero native deps).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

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
});

let state = null;
let writeQueue = Promise.resolve();

function load() {
  if (state) return state;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      state = { ...emptyState(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
      return state;
    }
  } catch (err) {
    console.error('[db] load failed, starting fresh:', err.message);
  }
  state = emptyState();
  persist();
  return state;
}

function persist() {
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

export function db() {
  return load();
}

/** Read-modify-write under a single in-process lock (the server is single process). */
export async function mutate(fn) {
  const result = await fn(load());
  await persist();
  return result;
}

export const uid = (prefix = 'id') => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
export const now = () => new Date().toISOString();
export const DB_FILE_PATH = DB_FILE;
