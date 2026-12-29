# ELU_XEE STORE — Supabase full-data migration

## 1. Apply SQL migrations (in order)

Run these files in the Supabase SQL editor or with `psql`, using a privileged database role. They are written to preserve the existing `public.categories` and `public.products` tables and their rows.

| Order | File | Purpose |
| --- | --- | --- |
| 000 | `supabase/migrations/000_foundation.sql` | internal migration table + updated_at helper |
| 001 | `supabase/migrations/001_catalog.sql` | preserves/extends categories & products, delivery code stock |
| 002 | `supabase/migrations/002_identity.sql` | users, password hashes, sessions |
| 003 | `supabase/migrations/003_orders_payments.sql` | coupons, VIP levels, orders, items, deliveries, payment methods, transactions |
| 004 | `supabase/migrations/004_support_tables.sql` | reviews, notifications, media, settings, AI audit logs |
| 005 | `supabase/migrations/005_rls_storage.sql` | RLS, revokes direct client access, private/public storage buckets |
| 006 | `supabase/migrations/006_atomic_state.sql` | lossless relational mapping + atomic transaction RPCs |

### Security model

- The browser has **no direct access** to private tables (`users`, `sessions`, `orders`, `order_deliveries`, `product_delivery_codes`, `transactions`, `payment_methods`, `notifications`, `media`, `store_settings`, `ai_audit_logs`).
- Anonymous/authenticated roles can only `SELECT` active rows from `public.products` and active `public.categories` (RLS enforced).
- The Express backend uses `SUPABASE_SERVICE_ROLE_KEY` server-side only. Never expose it through `VITE_*` variables.
- `elu_load_state()` and `elu_apply_state(jsonb, bigint)` revoke execute from `public`, `anon` and `authenticated`; only `service_role` can call them.

## 2. Runtime configuration

Set these in **Settings → Environment variables** (server runtime):

- `SUPABASE_URL` — e.g. `https://<project-ref>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` — server-only secret key

`VITE_SUPABASE_ANON_KEY` / `VITE_SUPABASE_URL` remain frontend navigation/catalog read settings only and are not sufficient for the server persistence layer.

Without server credentials the backend falls back to the existing `data/store.json` file so local development and tests continue working. `DB_PROVIDER=json` can force JSON mode; `DB_PROVIDER=supabase` fails startup rather than silently falling back.

## 3. Atomic operations

Every server mutation (`mutate()` in `server/db.js`) runs inside one PostgreSQL transaction through `elu_apply_state`. This covers:

- order creation and coupon usage;
- payment verification, transaction updates, inventory decrement and status changes;
- automatic digital code claiming and order delivery records;
- user registration, sessions, notifications, reviews, media, settings and AI audit logs.

An optimistic revision guard rejects stale snapshots (`ELU_STATE_CONFLICT`); the server reloads current Supabase state and replays the mutation so concurrent instances cannot silently overwrite each other. Writes are also serialized inside one server process.

## 4. Safely import `data/store.json`

Existing JSON data is never auto-uploaded on boot. Import it explicitly after applying migrations 000–006:

```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/import-store-to-supabase.mjs --dry-run
```

Review the merge preview, then run without `--dry-run`:

```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/import-store-to-supabase.mjs
```

Behavior:

- Remote records are **not deleted**.
- Matching records (same id/key, or natural email/slug/code) are **preserved by default**; local conflicting copies are skipped.
- Non-conflicting local records are added.
- Sessions are imported only when their user exists in the merged state.
- Settings are merged key-by-key with remote values winning by default.
- `--prefer-local` explicitly reconciles conflicts in favor of JSON values while keeping stable remote IDs.
- Before writing, a private backup of current Supabase state is saved under `data/store.pre-import-*.backup.json` (exclude from Git; contains private hashes/codes).

## 5. Rollback / continuity

- Keep `data/store.json` backup until the Supabase import is verified.
- Unsetting the Supabase server variables (or `DB_PROVIDER=json`) returns the backend to the JSON file without schema changes.
- Do not drop or recreate the existing `categories`/`products` tables; migrations use `legacy_id` to map local IDs to existing UUID rows.
