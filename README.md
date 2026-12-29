# ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED.

Premium black-and-gold digital marketplace for Free Fire services, social media services,
recharge & top-ups, Android & technology tools and other digital services.

- **Live app:** https://x88vql69im.dev.onappjet.com
- **Stack:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Framer Motion, with an Express 5 API server
  that also serves the built SPA. Storage defaults to a local JSON store (`DATA_DIR`), optionally synced
  with Supabase.
- **Languages:** English, Arabic (RTL), French, Spanish. **Currencies:** EUR, MAD, USD.

## Features

- 13 dedicated pages: Home, Free Fire, Social Media, Recharge & Top-up, Android & Technology,
  Other Digital Services, Offers, Contact, Account, Cart, Checkout, Order Tracking, Admin Dashboard.
- Real shopping flow: cart, quantities, coupons, VIP discounts, live quote, order creation,
  manual payment reference submission, order tracking, customer accounts, reviews.
- ELU PAYMENT CENTER: grouped Moroccan / international / digital-crypto payment methods,
  enable/disable per method, manual transfer verification, transaction history, payment reports.
- Digital delivery: automatic/manual methods, per-order delivery items, protected delivery view.
- Multilingual UI with RTL Arabic, real currency conversion (admin-editable rates, optional auto-refresh).
- Secure admin dashboard: analytics, orders + payment verification, products, categories, coupons,
  reviews, customers + VIP levels, payment center, content/homepage settings, catalog sync status.
- **ELU AI CUSTOMER** (public assistant, tools read live catalog, localized answers) and
  **ELU AI ADMIN** (authorized admin commands with confirmation for destructive actions).
  Both run server-side; without an `LLM_API_KEY` they use a deterministic live-catalog rules engine.
- WhatsApp floating button and product inquiry links (`+34 631 371 251`), SEO meta/OG tags,
  `/robots.txt`, `/sitemap.xml`.

## Promotional film

- **ELU_XEE STORE — 20s vertical promo:** [`/elu-xee-promo-4k.mp4`](public/elu-xee-promo-4k.mp4)
  with poster [`/elu-xee-promo-poster.jpg`](public/elu-xee-promo-poster.jpg).
- **Specs:** 20.0 s, 2160×3840 (9:16 4K vertical), 60 FPS, H.264 yuv420p (Level 5.2), AAC ambient audio.
- **Timeline:** 0–4 s encrypted code terminal opening; 4–7 s ELU_XEE STORE identity reveal; 7–15 s
  Android & Technology (Android Root, Magisk Modules, Bootloader Unlock, Kernel Tools, Android
  Customization, Premium Digital Tools) and Free Fire Digital Services; 15–20 s logo, slogan
  `YOUR DIGITAL WORLD. UNLOCKED.` and WhatsApp `+34 631 371 251`.
- Served by the app at `/elu-xee-promo-4k.mp4`; Vite copies `public/` into `dist/` for Netlify too.

## Run locally

```bash
npm install
npm run build
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' npm start
# http://localhost:3000
```

Development (Vite dev server proxying to the API):

```bash
npm run dev:server   # Express API on :3000
npm run dev          # Vite dev server
```

## Environment variables (Settings → Environment variables)

See `.env.example`. All are server-side only; never expose secrets in the browser.

| Variable | Purpose | Required |
| --- | --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` (min 10 chars) | Creates the first admin account on startup | For admin dashboard |
| `LLM_API_KEY` (or `OPENAI_API_KEY`), `LLM_BASE_URL`, `LLM_MODEL` | ELU AI customer/admin reasoning | Optional — falls back to rules engine |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Sync existing `public.products` catalog | Optional — runs on seeded local catalog |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe hosted card payments | Optional — method stays disabled until configured |
| `DATA_DIR`, `PORT`, `HOST`, `SESSION_COOKIE_NAME` | Runtime storage/network tuning | Optional |

Payment methods are never shown as operational until configured. Orders are never marked paid
without payment verification (manual admin verification or verified Stripe webhook).

## Production / hosting

- **AppJet hosting (live):** builds with the repo `Dockerfile` (Node 26 Alpine, non-root user)
  and starts via `npm start` on `0.0.0.0:$PORT` (port 3000).
- **Netlify:** `netlify.toml` sets build `npm run build`, publish `dist`, and routes `/api/*` to
  `netlify/functions/api.mjs`, which wraps the Express app with `serverless-http`. Set the
  environment variables above in Netlify's site settings.

## Security notes

- Role-based access control on every `/api/admin/*` route; sessions via HttpOnly SameSite cookies.
- Security headers and CSP in `server/index.js`; per-IP rate limiting on auth/order endpoints.
- Input validation and admin-only destructive controls; passwords hashed server-side.
- Supabase service-role key is used only server-side; public catalog reads respect RLS.

## Native mobile apps

The Android and iOS apps are Capacitor shells around this existing React/Vite storefront. They connect to
the existing Express API and Supabase project; they do not use a separate store or database.

```bash
npm run android:debug
npm run android:release
npm run ios
```

Native builds use `VITE_API_BASE_URL=https://x88vql69im.dev.onappjet.com` when run in CI. The API
supports bearer sessions for native clients, while the website continues to use HttpOnly cookies.
See [`docs/mobile-build.md`](docs/mobile-build.md) for signing secrets and release instructions.
