-- ELU_XEE STORE — migration 003: coupons, VIP levels, orders, deliveries, payment methods, transactions
create table if not exists public.coupons (
  id text primary key,
  code text not null unique,
  type text not null check (type in ('percent','fixed')),
  value integer not null default 0,
  min_subtotal_cents integer not null default 0,
  max_uses integer not null default 0,
  uses integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  is_active boolean not null default true,
  vip_only boolean not null default false,
  vip_level_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coupons_active_idx on public.coupons (is_active) where is_active = true;

create table if not exists public.vip_levels (
  id text primary key,
  name text not null,
  discount_percent integer not null default 0,
  min_spend_cents integer not null default 0,
  benefits jsonb not null default '{}'::jsonb,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key,
  code text not null unique,
  user_id text references public.users(id) on delete set null,
  customer jsonb not null default '{}'::jsonb,
  subtotal_cents integer not null default 0,
  coupon jsonb,
  vip jsonb,
  discount_cents integer not null default 0,
  total_cents integer not null default 0,
  currency text not null default 'EUR',
  payment_method text not null default 'manual',
  payment_method_name jsonb not null default '{}'::jsonb,
  payment_status text not null default 'awaiting' check (payment_status in ('awaiting','pending_verification','verified','failed')),
  payment_ref text,
  payment_note text,
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','delivered','cancelled')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payment_verified_at timestamptz,
  payment_verified_by text,
  cancel_reason text,
  status_updated_by text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists orders_user_idx on public.orders (user_id);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_payment_status_idx on public.orders (payment_status);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_code_idx on public.orders (code);

create table if not exists public.order_items (
  order_id text not null references public.orders(id) on delete cascade,
  item_index integer not null default 0,
  product_id text not null,
  slug text,
  sku text,
  name_i18n jsonb not null default '{}'::jsonb,
  price_cents integer not null default 0,
  quantity integer not null default 1 check (quantity > 0),
  line_total_cents integer not null default 0,
  delivery_method text not null default 'manual',
  delivery_instructions_i18n jsonb,
  delivered boolean not null default false,
  delivered_at timestamptz,
  manual_needed boolean not null default false,
  primary key (order_id, item_index)
);

create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_items_product_idx on public.order_items (product_id);

-- Private digital deliveries (codes/download links/manual content). Never publicly readable.
create table if not exists public.order_deliveries (
  id text primary key,
  order_id text not null references public.orders(id) on delete cascade,
  order_code text,
  user_id text,
  item_index integer not null default 0,
  product_id text,
  product_slug text,
  name_i18n jsonb not null default '{}'::jsonb,
  type text not null default 'access',
  content text not null default '',
  instructions_i18n jsonb,
  delivered_at timestamptz not null default now(),
  delivered_by text
);

create index if not exists order_deliveries_order_idx on public.order_deliveries (order_id);
create index if not exists order_deliveries_user_idx on public.order_deliveries (user_id);

create table if not exists public.payment_methods (
  key text primary key,
  "group" text not null default 'international',
  name_i18n jsonb not null default '{}'::jsonb,
  provider text not null default 'manual',
  mode text not null default 'manual',
  enabled boolean not null default false,
  sort integer not null default 0,
  instructions_i18n jsonb not null default '{}'::jsonb,
  reference_label_i18n jsonb,
  account text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id text primary key,
  order_id text references public.orders(id) on delete set null,
  order_code text,
  user_id text,
  customer_email text,
  method text,
  provider text not null default 'manual',
  amount_cents integer not null default 0,
  currency text not null default 'EUR',
  status text not null default 'awaiting',
  provider_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by text,
  data jsonb not null default '{}'::jsonb
);

create index if not exists transactions_order_idx on public.transactions (order_id);
create index if not exists transactions_status_idx on public.transactions (status);
create index if not exists transactions_created_idx on public.transactions (created_at desc);

alter table public.migration_runs
  insert into public.migration_runs (id, note) values ('003_orders_payments', 'orders, payments and delivery created')
  on conflict (id) do nothing;
