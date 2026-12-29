-- ELU_XEE STORE — migration 000: foundation helpers
-- Apply migrations in filename order with a privileged role (Supabase SQL editor / postgres).
-- All tables live in public; the Node backend uses the server-only service_role key.
create extension if not exists pgcrypto;

create or replace function public.elu_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = coalesce(new.updated_at, now());
  return new;
end;
$$;

create table if not exists public.migration_runs (
  id text primary key,
  applied_at timestamptz not null default now(),
  note text
);

comment on table public.migration_runs is 'Internal migration audit for ELU_XEE STORE. Never exposed to anon/authenticated roles.';
