// Shared helpers: validation, errors, money, rate limiting.
import { now } from './db.js';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export const bad = (msg, code) => new HttpError(400, msg, code);
export const unauthorized = (msg = 'Authentication required') => new HttpError(401, msg, 'unauthorized');
export const forbidden = (msg = 'Not allowed') => new HttpError(403, msg, 'forbidden');
export const notFound = (msg = 'Not found') => new HttpError(404, msg, 'not_found');

export function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function str(value, { max = 500, min = 0, field = 'field', required = false } = {}) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (required && !v) throw bad(`${field} is required`, 'validation');
  if (v.length > max) throw bad(`${field} is too long (max ${max})`, 'validation');
  if (v.length < min) throw bad(`${field} is too short (min ${min})`, 'validation');
  return v;
}

export function email(value, field = 'email') {
  const v = str(value, { max: 180, field, required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw bad(`${field} is not a valid email address`, 'validation');
  return v;
}

export function int(value, { min = -1e9, max = 1e9, field = 'value' } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) throw bad(`${field} must be an integer between ${min} and ${max}`, 'validation');
  return n;
}

export function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function oneOf(value, allowed, field = 'value') {
  if (!allowed.includes(value)) throw bad(`${field} must be one of: ${allowed.join(', ')}`, 'validation');
  return value;
}

export function money(value, field = 'price_cents') {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) throw bad(`${field} must be a positive amount in cents`, 'validation');
  return Math.round(n);
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function i18n(value, { field = 'text', max = 2000 } = {}) {
  if (typeof value === 'string') {
    const s = str(value, { max, field });
    return s ? { en: s, ar: s, fr: s, es: s } : {};
  }
  if (!value || typeof value !== 'object') throw bad(`${field} must be an object with en/ar/fr/es values`, 'validation');
  const out = {};
  for (const lang of ['en', 'ar', 'fr', 'es']) {
    const v = value[lang] ?? value.en ?? '';
    out[lang] = str(v, { max, field: `${field}.${lang}` });
  }
  return out;
}

export function pickLocale(i18nObj, locale = 'en') {
  if (!i18nObj) return '';
  if (typeof i18nObj === 'string') return i18nObj;
  return i18nObj[locale] || i18nObj.en || i18nObj.ar || i18nObj.fr || i18nObj.es || '';
}

export function clean(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

export function stamp() {
  return { created_at: now(), updated_at: now() };
}

// In-memory sliding window rate limiter.
const buckets = new Map();
export function rateLimit({ key, limit, windowMs }) {
  const t = Date.now();
  const entry = buckets.get(key) || [];
  const hits = entry.filter((ts) => t - ts < windowMs);
  if (hits.length >= limit) {
    const retry = Math.ceil((windowMs - (t - hits[0])) / 1000);
    throw new HttpError(429, `Too many requests. Try again in ${retry}s.`, 'rate_limited');
  }
  hits.push(t);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
}
