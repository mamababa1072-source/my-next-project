-- ELU_XEE STORE — migration 005: Row Level Security and storage buckets
-- Principle: the Express backend uses the service_role key, which bypasses RLS. Public anon access is limited
-- to active catalog rows only. Users, orders, delivery codes, transactions, sessions, settings and AI logs are private.

do $$
declare
  t text;
begin
  foreach t in array array[
    'migration_runs','categories','products','product_delivery_codes','users','sessions',
    'coupons','vip_levels','orders','order_items','order_deliveries','payment_methods','transactions',
    'reviews','notifications','media','store_settings','ai_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Remove direct privileges from client roles, then grant only safe catalog reads.
revoke all on table public.migration_runs from anon, authenticated;
revoke all on table public.categories from anon, authenticated;
revoke all on table public.products from anon, authenticated;
revoke all on table public.product_delivery_codes from anon, authenticated;
revoke all on table public.users from anon, authenticated;
revoke all on table public.sessions from anon, authenticated;
revoke all on table public.coupons from anon, authenticated;
revoke all on table public.vip_levels from anon, authenticated;
revoke all on table public.orders from anon, authenticated;
revoke all on table public.order_items from anon, authenticated;
revoke all on table public.order_deliveries from anon, authenticated;
revoke all on table public.payment_methods from anon, authenticated;
revoke all on table public.transactions from anon, authenticated;
revoke all on table public.reviews from anon, authenticated;
revoke all on table public.notifications from anon, authenticated;
revoke all on table public.media from anon, authenticated;
revoke all on table public.store_settings from anon, authenticated;
revoke all on table public.ai_audit_logs from anon, authenticated;

grant select on table public.categories to anon, authenticated;
grant select on table public.products to anon, authenticated;

drop policy if exists "public read active categories" on public.categories;
create policy "public read active categories"
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "public read active products" on public.products;
create policy "public read active products"
  on public.products for select
  to anon, authenticated
  using (is_active = true);

-- Defense-in-depth: no permissive policies exist for private tables, so RLS denies all client access.
-- Service-role operations from the backend are still authorized.

-- Storage buckets: product-media is public storefront media; digital-delivery is private.
insert into storage.buckets (id, name, public)
values ('product-media', 'product-media', true)
on conflict (id) do update set public = excluded.public;

insert into storage.buckets (id, name, public)
values ('digital-delivery', 'digital-delivery', false)
on conflict (id) do update set public = excluded.public;

drop policy if exists "public read product media" on storage.objects;
create policy "public read product media"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-media');

drop policy if exists "no public digital delivery" on storage.objects;
create policy "no public digital delivery"
  on storage.objects for select
  to anon, authenticated
  using (false);

alter table public.migration_runs
  insert into public.migration_runs (id, note) values ('005_rls_storage', 'RLS and storage policies applied')
  on conflict (id) do nothing;
