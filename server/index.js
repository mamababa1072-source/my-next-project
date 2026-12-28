// ELU_XEE STORE server — Express API + built SPA on 0.0.0.0:$PORT.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import router from './routes.js';
import { initStore } from './catalog.js';
import { ensureBootstrapAdmin } from './auth.js';
import { HttpError } from './util.js';
import { refreshExchangeRates } from './payments.js';
import { db } from './db.js';
import { dbStatus } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY !== 'false') app.set('trust proxy', 1);

// Bearer-authenticated native apps connect to the same API origin as the website.
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '');
  const allowedOrigin = !origin
    || origin === 'https://x88vql69im.dev.onappjet.com'
    || origin.startsWith('capacitor://')
    || origin.startsWith('ionic://')
    || origin === 'http://localhost'
    || origin.startsWith('http://localhost:')
    || origin === 'https://localhost';
  if (allowedOrigin && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-ELU-Mobile');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  const csp = [
    "default-src 'self'",
    "img-src 'self' data: blob: https:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "script-src 'self' 'unsafe-inline'",
    "connect-src 'self' https://*.supabase.co https://api.stripe.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);
  next();
});

// Stripe webhook needs the raw body
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '3mb' }));

// Basic per-IP API abuse guard
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/sitemap.xml', async (_req, res) => {
  try {
    await ensureReady();
    const { listCategories, listProducts } = await import('./catalog.js');
    const base = 'https://x88vql69im.dev.onappjet.com';
    const staticPaths = ['/', '/free-fire', '/social-media', '/recharge', '/android-technology', '/other-digital', '/offers', '/contact', '/track'];
    const cats = listCategories();
    const catPaths = cats.map((c) => `/category/${c.slug}`);
    const products = listProducts({ limit: 500 }).items || [];
    const prodPaths = products.map((p) => `/product/${p.slug}`);
    const urls = [...staticPaths, ...catPaths, ...prodPaths]
      .filter((v, i, a) => a.indexOf(v) === i)
      .map((p) => `  <url><loc>${base}${p}</loc><changefreq>weekly</changefreq></url>`)
      .join('\n');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  } catch {
    res.status(500).type('text/plain').send('Sitemap unavailable');
  }
});

// Wait for database/catalog bootstrap on every API request. This is required for serverless
// invocations (Netlify) where an async bootstrap at module load can still be in flight.
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    next(err);
  }
});

app.use('/api', router);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint not found', code: 'not_found' });
});

// Error handler (Express 5)
app.use((err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code || 'error' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large.', code: 'payload_too_large' });
  }
  if (err instanceof SyntaxError && err.status === 400) {
    return res.status(400).json({ error: 'Invalid JSON body.', code: 'validation' });
  }
  console.error('[api-error]', req.method, req.originalUrl, err?.message || err);
  if (req.path.startsWith('/api')) {
    return res.status(500).json({ error: 'Unexpected server error.', code: 'internal' });
  }
  return res.status(500).send('Server error');
});

// Static SPA
if (fs.existsSync(dist)) {
  app.use(express.static(dist, {
    index: false,
    setHeaders: (res, filePath) => {
      if (/\.(js|css|woff2?|svg|png|jpe?g|webp|avif|ico)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }));
  app.get(/^\/(?!api\/).*/, (req, res) => {
    if (path.extname(req.path)) return res.status(404).send('Not found');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => res.type('text/plain').send('ELU_XEE STORE API is running. Build the client with `npm run build`.'));
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

let readyPromise = null;

export function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await initStore();
      await ensureBootstrapAdmin();
      const settings = db().settings;
      if (settings?.currencies?.autoUpdate) {
        refreshExchangeRates().then((r) => {
          if (r.ok) console.log('[rates] refreshed:', r.rates);
          else console.warn('[rates]', r.error);
        }).catch(() => {});
        setInterval(() => { refreshExchangeRates().catch(() => {}); }, 6 * 3600_000).unref();
      }
      const st = dbStatus();
      console.log(`[db] provider=${st.provider} revision=${st.revision}`);
    })();
  }
  return readyPromise;
}

async function bootstrap() {
  await ensureReady();
  if (process.env.NETLIFY === 'true') return;
  app.listen(PORT, HOST, () => {
    console.log(`ELU_XEE STORE listening on http://${HOST}:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[fatal] startup failed:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
export default app;
