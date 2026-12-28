-- ELU_XEE STORE — migration 002: customers, administrators, sessions
create table if not exists public.users (
  id text primary key,
  email text not null,
  name text not null,
  phone text not null default '',
  password_hash text not null,
  role text not null default 'customer' check (role in ('customer','admin')),
  vip_level_id text,
  locale text not null default 'en',
  currency text not null default 'EUR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create unique index if not exists users_email_lower_key on public.users (lower(email));
create index if not exists users_role_idx on public.users (role);

create table if not exists public.sessions (
  token_hash text primary key,
  user_id text not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists sessions_user_idx on public.sessions (user_id);
create index if not exists sessions_expires_idx on public.sessions (expires_at);

alter table public.migration_runs
  insert into public.migration_runs (id, note) values ('002_identity', 'users and sessions created')
  on conflict (id) do nothing;
