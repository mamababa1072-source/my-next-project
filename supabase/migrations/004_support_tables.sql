-- ELU_XEE STORE — migration 004: reviews, notifications, media, settings, AI audit logs
create table if not exists public.reviews (
  id text primary key,
  product_id text not null,
  product_slug text,
  user_id text,
  author text not null default '',
  rating integer not null default 5 check (rating between 1 and 5),
  body text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  verified_purchase boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists reviews_product_idx on public.reviews (product_id, status);
create index if not exists reviews_user_idx on public.reviews (user_id);

create table if not exists public.notifications (
  id text primary key,
  user_id text not null,
  type text not null default 'info',
  title text not null default '',
  body text not null default '',
  data jsonb,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, read, created_at desc);

create table if not exists public.media (
  id text primary key,
  name text not null default '',
  mime text,
  size integer,
  bucket text,
  path text,
  url text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.store_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_audit_logs (
  id text primary key,
  user_id text,
  role text check (role in ('customer','admin')),
  prompt text,
  response text,
  actions jsonb not null default '[]'::jsonb,
  status text not null default 'ok',
  created_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb
);

create index if not exists ai_audit_logs_created_idx on public.ai_audit_logs (created_at desc);

alter table public.migration_runs
  insert into public.migration_runs (id, note) values ('004_support_tables', 'support tables created')
  on conflict (id) do nothing;
