-- ELU_XEE STORE — migration 001: catalog (preserves existing public.categories / public.products)
-- Safe to apply to a project that already has the original catalog tables from the live sync.
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_i18n jsonb not null default '{}'::jsonb,
  description_i18n jsonb not null default '{}'::jsonb,
  image text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.categories add column if not exists legacy_id text;
alter table public.categories add column if not exists accent text not null default '#D4AF37';
alter table public.categories add column if not exists icon text not null default 'sparkle';
alter table public.categories add column if not exists sort integer not null default 0;
alter table public.categories add column if not exists created_at timestamptz not null default now();
alter table public.categories add column if not exists updated_at timestamptz not null default now();

update public.categories set legacy_id = id::text where legacy_id is null;
alter table public.categories alter column legacy_id set not null;
create unique index if not exists categories_legacy_id_key on public.categories (legacy_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  sku text not null unique,
  slug text not null unique,
  name_i18n jsonb not null default '{}'::jsonb,
  description_i18n jsonb not null default '{}'::jsonb,
  images jsonb not null default '[]'::jsonb,
  price_cents integer not null default 0 check (price_cents >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  track_inventory boolean not null default false,
  delivery_method text not null default 'manual' check (delivery_method in ('automatic','manual','download')),
  digital_storage_path text,
  is_featured boolean not null default false,
  is_best_seller boolean not null default false,
  is_exclusive_offer boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products add column if not exists legacy_id text;
alter table public.products add column if not exists category_slug text;
alter table public.products add column if not exists compare_at_cents integer;
alter table public.products add column if not exists delivery_instructions_i18n jsonb;
alter table public.products add column if not exists source text not null default 'local';
alter table public.products add column if not exists supabase_id text;
alter table public.products add column if not exists created_at timestamptz not null default now();
alter table public.products add column if not exists updated_at timestamptz not null default now();

update public.products set legacy_id = id::text where legacy_id is null;
alter table public.products alter column legacy_id set not null;
create unique index if not exists products_legacy_id_key on public.products (legacy_id);
create index if not exists products_category_slug_idx on public.products (category_slug);
create index if not exists products_active_idx on public.products (is_active) where is_active = true;
create index if not exists products_featured_idx on public.products (is_featured) where is_featured = true;
create index if not exists products_bestseller_idx on public.products (is_best_seller) where is_best_seller = true;
create index if not exists products_offer_idx on public.products (is_exclusive_offer) where is_exclusive_offer = true;

update public.categories c
set slug = coalesce(nullif(c.slug, ''), c.legacy_id)
where c.slug is null;

-- Private digital stock codes. NEVER readable by anon/authenticated roles and never returned in public product payloads.
create table if not exists public.product_delivery_codes (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  code text not null,
  created_at timestamptz not null default now(),
  claimed_order_id text,
  claimed_order_item_index integer,
  claimed_at timestamptz
);

create index if not exists product_delivery_codes_available_idx
  on public.product_delivery_codes (product_id, created_at)
  where claimed_order_id is null;
create index if not exists product_delivery_codes_order_idx
  on public.product_delivery_codes (claimed_order_id)
  where claimed_order_id is not null;

alter table public.migration_runs
  insert into public.migration_runs (id, note) values ('001_catalog', 'catalog extended')
  on conflict (id) do nothing;
