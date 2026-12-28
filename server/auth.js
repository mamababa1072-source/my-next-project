// Authentication, sessions (HttpOnly cookie) and role-based authorization.
import crypto from 'node:crypto';
import { db, mutate, uid, now } from './db.js';
import { unauthorized, forbidden, bad, email as parseEmail, str } from './util.js';

const SESSION_COOKIE = 'elu_session';
const SESSION_DAYS = 30;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone || '',
    role: user.role,
    vip_level_id: user.vip_level_id || null,
    locale: user.locale || 'en',
    currency: user.currency || 'EUR',
    created_at: user.created_at,
    last_login_at: user.last_login_at || null,
  };
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  db().sessions[hashToken(token)] = { userId, createdAt: now(), expiresAt };
  return { token, expiresAt };
}

export function destroySession(token) {
  if (!token) return;
  delete db().sessions[hashToken(token)];
}

export function setSessionCookie(res, token, expiresAt) {
  const cookie = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${new Date(expiresAt).toUTCString()}`,
    process.env.NODE_ENV === 'production' ? 'Secure' : '',
  ].filter(Boolean).join('; ');
  res.append('Set-Cookie', cookie);
}

export function clearSessionCookie(res) {
  res.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

/** Express middleware: attaches req.user (or null) from the session cookie. */
export function attachUser(req, _res, next) {
  req.user = null;
  const authorization = String(req.headers.authorization || '');
  const bearerToken = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : '';
  const token = bearerToken || parseCookies(req)[SESSION_COOKIE];
  if (!token) return next();
  const session = db().sessions[hashToken(token)];
  if (!session) return next();
  if (new Date(session.expiresAt).getTime() < Date.now()) return next();
  const user = db().users.find((u) => u.id === session.userId);
  if (user) req.user = user;
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden('Administrator access required'));
  next();
}

export function isAdminConfigured() {
  return Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
}

/** Creates/updates the bootstrap administrator from ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function ensureBootstrapAdmin() {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (!adminEmail || !adminPassword) return { created: false, reason: 'ADMIN_EMAIL / ADMIN_PASSWORD not set' };
  if (adminPassword.length < 10) return { created: false, reason: 'ADMIN_PASSWORD must be at least 10 characters' };
  let created = false;
  await mutate((db) => {
    let user = db.users.find((u) => u.email === adminEmail);
    if (!user) {
      user = {
        id: uid('usr'),
        email: adminEmail,
        name: 'Store Administrator',
        password_hash: hashPassword(adminPassword),
        role: 'admin',
        vip_level_id: 'vip',
        locale: 'en',
        currency: 'EUR',
        created_at: now(),
        updated_at: now(),
      };
      db.users.push(user);
      created = true;
    } else {
      user.role = 'admin';
      if (!verifyPassword(adminPassword, user.password_hash)) {
        user.password_hash = hashPassword(adminPassword);
      }
      user.updated_at = now();
    }
  });
  return { created, email: adminEmail };
}

export function validatePassword(password, field = 'password') {
  const p = typeof password === 'string' ? password : '';
  if (p.length < 8 || p.length > 200) throw bad(`${field} must be between 8 and 200 characters`, 'validation');
  return p;
}

export { parseEmail };
export function registerUser({ email, password, name, locale, currency }) {
  const cleanEmail = parseEmail(email);
  const cleanName = str(name, { max: 80, field: 'name', required: true });
  validatePassword(password);
  if (db().users.some((u) => u.email === cleanEmail)) {
    throw bad('An account with this email already exists. Please sign in.', 'email_taken');
  }
  const user = {
    id: uid('usr'),
    email: cleanEmail,
    name: cleanName,
    phone: '',
    password_hash: hashPassword(password),
    role: 'customer',
    vip_level_id: null,
    locale: locale || 'en',
    currency: currency || 'EUR',
    created_at: now(),
    updated_at: now(),
    last_login_at: now(),
  };
  db().users.push(user);
  return user;
}
