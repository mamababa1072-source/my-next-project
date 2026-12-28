-- ELU_XEE STORE — migration 006: lossless state mapping + atomic mutation RPCs
-- The browser/client roles can never call these functions. Only the server-side service_role key can.
-- Every server mutate() is committed as ONE PostgreSQL transaction through elu_apply_state(), so
-- payment verification, inventory changes, coupon usage and digital code claiming are atomic.

alter table public.categories add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.products add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.notifications add column if not exists read_at timestamptz;

create unique index if not exists categories_slug_lower_key on public.categories (lower(slug));
create unique index if not exists products_slug_lower_key on public.products (lower(slug));

-- ---------------------------------------------------------------------------
-- Load the complete application state from normalized tables.
-- ---------------------------------------------------------------------------
create or replace function public.elu_load_state()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
select jsonb_build_object(
  'version', 1,
  '__revision', coalesce((select (value->>'value')::bigint from public.store_settings where key = '__revision'), 0),
  'createdAt', coalesce((select value->>'createdAt' from public.store_settings where key = '__meta'), to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  'users', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'email', u.email, 'name', u.name, 'phone', u.phone,
      'password_hash', u.password_hash, 'role', u.role, 'vip_level_id', u.vip_level_id,
      'locale', u.locale, 'currency', u.currency, 'created_at', u.created_at,
      'updated_at', u.updated_at, 'last_login_at', u.last_login_at
    ) order by u.created_at)
    from public.users u
  ), '[]'::jsonb),
  'sessions', coalesce((
    select jsonb_object_agg(s.token_hash, jsonb_build_object(
      'userId', s.user_id, 'createdAt', s.created_at, 'expiresAt', s.expires_at
    ))
    from public.sessions s
  ), '{}'::jsonb),
  'categories', coalesce((
    select jsonb_agg(coalesce(c.metadata, '{}'::jsonb) || jsonb_build_object(
      'id', c.legacy_id, 'supabase_id', c.id::text, 'slug', c.slug,
      'name_i18n', c.name_i18n, 'description_i18n', c.description_i18n,
      'image', c.image, 'is_active', c.is_active, 'accent', c.accent,
      'icon', c.icon, 'sort', c.sort, 'created_at', c.created_at, 'updated_at', c.updated_at
    ) order by c.sort, c.created_at)
    from public.categories c
  ), '[]'::jsonb),
  'products', coalesce((
    select jsonb_agg(coalesce(p.metadata, '{}'::jsonb) || jsonb_build_object(
      'id', p.legacy_id, 'supabase_id', p.id::text, 'category_id', p.category_id,
      'category_slug', coalesce(p.category_slug, c.slug), 'sku', p.sku, 'slug', p.slug,
      'name_i18n', p.name_i18n, 'description_i18n', p.description_i18n,
      'images', p.images, 'price_cents', p.price_cents, 'currency', 'EUR',
      'compare_at_cents', p.compare_at_cents,
      'stock_quantity', p.stock_quantity, 'track_inventory', p.track_inventory,
      'delivery_method', p.delivery_method, 'digital_storage_path', p.digital_storage_path,
      'delivery_instructions_i18n', p.delivery_instructions_i18n,
      'delivery_items', coalesce((
        select jsonb_agg(dc.code order by dc.created_at)
        from public.product_delivery_codes dc
        where dc.product_id = p.legacy_id and dc.claimed_order_id is null
      ), '[]'::jsonb),
      'is_featured', p.is_featured, 'is_best_seller', p.is_best_seller,
      'is_exclusive_offer', p.is_exclusive_offer, 'is_active', p.is_active,
      'source', p.source, 'created_at', p.created_at, 'updated_at', p.updated_at
    ) order by p.created_at)
    from public.products p
    left join public.categories c on c.id = p.category_id
  ), '[]'::jsonb),
  'orders', coalesce((
    select jsonb_agg(coalesce(o.metadata, '{}'::jsonb) || jsonb_build_object(
      'id', o.id, 'code', o.code, 'user_id', o.user_id, 'customer', o.customer,
      'items', coalesce((
        select jsonb_agg(coalesce(oi.delivery_instructions_i18n, '{}'::jsonb) || jsonb_build_object(
          'product_id', oi.product_id, 'slug', oi.slug, 'sku', oi.sku,
          'name_i18n', oi.name_i18n, 'price_cents', oi.price_cents,
          'quantity', oi.quantity, 'line_total_cents', oi.line_total_cents,
          'delivery_method', oi.delivery_method,
          'delivery_instructions_i18n', oi.delivery_instructions_i18n,
          'delivered', oi.delivered, 'delivered_at', oi.delivered_at,
          'manual_needed', oi.manual_needed
        ) order by oi.item_index)
        from public.order_items oi where oi.order_id = o.id
      ), '[]'::jsonb),
      'subtotal_cents', o.subtotal_cents, 'coupon', o.coupon, 'vip', o.vip,
      'discount_cents', o.discount_cents, 'total_cents', o.total_cents,
      'currency', o.currency, 'payment_method', o.payment_method,
      'payment_method_name', o.payment_method_name, 'payment_status', o.payment_status,
      'payment_ref', o.payment_ref, 'payment_note', o.payment_note, 'status', o.status,
      'note', o.note, 'created_at', o.created_at, 'updated_at', o.updated_at,
      'payment_verified_at', o.payment_verified_at, 'payment_verified_by', o.payment_verified_by,
      'cancel_reason', o.cancel_reason, 'status_updated_by', o.status_updated_by,
      'refunds', coalesce(o.metadata->'refunds', '[]'::jsonb),
      'delivery', coalesce((
        select jsonb_agg(
          case when d.instructions_i18n is null
            then jsonb_build_object(
              'id', d.id, 'order_id', d.order_id, 'order_code', d.order_code,
              'user_id', d.user_id, 'item_index', d.item_index,
              'product_id', d.product_id, 'product_slug', d.product_slug,
              'name_i18n', d.name_i18n, 'type', d.type, 'content', d.content,
              'delivered_at', d.delivered_at, 'delivered_by', d.delivered_by
            )
            else jsonb_build_object(
              'id', d.id, 'order_id', d.order_id, 'order_code', d.order_code,
              'user_id', d.user_id, 'item_index', d.item_index,
              'product_id', d.product_id, 'product_slug', d.product_slug,
              'name_i18n', d.name_i18n, 'type', d.type, 'content', d.content,
              'instructions_i18n', d.instructions_i18n,
              'delivered_at', d.delivered_at, 'delivered_by', d.delivered_by
            )
          end order by d.delivered_at, d.id)
        from public.order_deliveries d where d.order_id = o.id
      ), '[]'::jsonb)
    ) order by o.created_at desc)
    from public.orders o
  ), '[]'::jsonb),
  'coupons', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'code', c.code, 'type', c.type, 'value', c.value,
      'min_subtotal_cents', c.min_subtotal_cents, 'max_uses', c.max_uses,
      'uses', c.uses, 'expires_at', c.expires_at, 'active', c.active,
      'is_active', c.is_active, 'vip_only', c.vip_only, 'vip_level_id', c.vip_level_id,
      'created_at', c.created_at, 'updated_at', c.updated_at
    ) order by c.created_at desc)
    from public.coupons c
  ), '[]'::jsonb),
  'reviews', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'product_id', r.product_id, 'product_slug', r.product_slug,
      'user_id', r.user_id, 'author', r.author, 'rating', r.rating,
      'body', r.body, 'status', r.status, 'verified_purchase', r.verified_purchase,
      'created_at', r.created_at
    ) order by r.created_at desc)
    from public.reviews r
  ), '[]'::jsonb),
  'notifications', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', n.id, 'user_id', n.user_id, 'type', n.type, 'title', n.title,
      'body', n.body, 'data', coalesce(n.data, '{}'::jsonb), 'read', n.read,
      'read_at', n.read_at, 'created_at', n.created_at
    ) order by n.created_at desc)
    from public.notifications n
  ), '[]'::jsonb),
  'media', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'name', m.name, 'mime', m.mime, 'size', m.size,
      'bucket', m.bucket, 'path', m.path, 'url', m.url, 'data', m.data,
      'created_at', m.created_at
    ) order by m.created_at desc)
    from public.media m
  ), '[]'::jsonb),
  'paymentMethods', coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', pm.key, 'group', pm."group", 'name_i18n', pm.name_i18n,
      'provider', pm.provider, 'mode', pm.mode, 'enabled', pm.enabled,
      'sort', pm.sort, 'instructions_i18n', pm.instructions_i18n,
      'reference_label_i18n', pm.reference_label_i18n, 'account', pm.account,
      'config', pm.config, 'created_at', pm.created_at, 'updated_at', pm.updated_at
    ) order by pm.sort, pm.key)
    from public.payment_methods pm
  ), '[]'::jsonb),
  'transactions', coalesce((
    select jsonb_agg(coalesce(t.data, '{}'::jsonb) || jsonb_build_object(
      'id', t.id, 'order_id', t.order_id, 'order_code', t.order_code,
      'user_id', t.user_id, 'customer_email', t.customer_email, 'method', t.method,
      'provider', t.provider, 'amount_cents', t.amount_cents, 'currency', t.currency,
      'status', t.status, 'provider_ref', t.provider_ref, 'created_at', t.created_at,
      'updated_at', t.updated_at, 'verified_at', t.verified_at, 'verified_by', t.verified_by
    ) order by t.created_at desc)
    from public.transactions t
  ), '[]'::jsonb),
  'settings', coalesce((
    select value from public.store_settings where key = 'settings'
  ), '{}'::jsonb) || case when exists (select 1 from public.vip_levels) then jsonb_build_object(
    'vipLevels', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', v.id, 'name', v.name, 'discount_percent', v.discount_percent,
        'min_spend_cents', v.min_spend_cents, 'benefits', v.benefits
      ) order by v.sort, v.id), '[]'::jsonb) from public.vip_levels v
    )
  ) else '{}'::jsonb end,
  'meta', coalesce((select value from public.store_settings where key = '__meta'), '{}'::jsonb),
  'aiLog', coalesce((
    select jsonb_agg(coalesce(a.data, '{}'::jsonb) || jsonb_build_object(
      'id', a.id, 'mode', coalesce(a.data->>'mode', a.role),
      'at', coalesce(a.created_at, now()), 'prompt', a.prompt, 'response', a.response,
      'actions', a.actions, 'ok', coalesce(a.data->>'ok', (a.status = 'ok')::text) = 'true'
    ) order by a.created_at desc)
    from public.ai_audit_logs a
  ), '[]'::jsonb)
);
$$;

-- ---------------------------------------------------------------------------
-- Atomically persist the complete application state. Optimistic revision guard
-- prevents one server instance from silently overwriting a newer snapshot.
-- ---------------------------------------------------------------------------
create or replace function public.elu_apply_state(p_state jsonb, p_expected_revision bigint default null)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rev bigint;
  v_cat_ids text[];
  v_prod_ids text[];
  v_order_ids text[];
  v_user_ids text[];
  v_session_ids text[];
  v_coupon_ids text[];
  v_review_ids text[];
  v_notification_ids text[];
  v_media_ids text[];
  v_method_ids text[];
  v_txn_ids text[];
  v_ai_ids text[];
begin
  perform pg_advisory_xact_lock(hashtext('elu_xee_state_v1'));

  select coalesce((value->>'value')::bigint, 0) into v_rev
    from public.store_settings where key = '__revision' for update;
  if v_rev is null then v_rev := 0; end if;

  if p_expected_revision is not null and p_expected_revision <> v_rev then
    raise exception 'ELU_STATE_CONFLICT expected %, current %', p_expected_revision, v_rev
      using errcode = '40001';
  end if;

  v_cat_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'categories', '[]'::jsonb)) x), '{}');
  v_prod_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'products', '[]'::jsonb)) x), '{}');
  v_order_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'orders', '[]'::jsonb)) x), '{}');
  v_user_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'users', '[]'::jsonb)) x), '{}');
  v_session_ids := coalesce(array(select s.key from jsonb_each(coalesce(p_state->'sessions', '{}'::jsonb)) s), '{}');
  v_coupon_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'coupons', '[]'::jsonb)) x), '{}');
  v_review_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'reviews', '[]'::jsonb)) x), '{}');
  v_notification_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'notifications', '[]'::jsonb)) x), '{}');
  v_media_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'media', '[]'::jsonb)) x), '{}');
  v_method_ids := coalesce(array(select x->>'key' from jsonb_array_elements(coalesce(p_state->'paymentMethods', '[]'::jsonb)) x), '{}');
  v_txn_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'transactions', '[]'::jsonb)) x), '{}');
  v_ai_ids := coalesce(array(select x->>'id' from jsonb_array_elements(coalesce(p_state->'aiLog', '[]'::jsonb)) x), '{}');

  -- users
  insert into public.users (id, email, name, phone, password_hash, role, vip_level_id, locale, currency, created_at, updated_at, last_login_at)
  select x->>'id', lower(coalesce(x->>'email', '')), coalesce(x->>'name', ''), coalesce(x->>'phone', ''),
         coalesce(x->>'password_hash', ''), coalesce(x->>'role', 'customer'), x->>'vip_level_id',
         coalesce(x->>'locale', 'en'), coalesce(x->>'currency', 'EUR'),
         coalesce((x->>'created_at')::timestamptz, now()),
         coalesce((x->>'updated_at')::timestamptz, now()),
         nullif(x->>'last_login_at', '')::timestamptz
  from jsonb_array_elements(coalesce(p_state->'users', '[]'::jsonb)) x
  on conflict (id) do update set
    email = excluded.email, name = excluded.name, phone = excluded.phone,
    password_hash = excluded.password_hash, role = excluded.role,
    vip_level_id = excluded.vip_level_id, locale = excluded.locale,
    currency = excluded.currency, updated_at = excluded.updated_at,
    last_login_at = excluded.last_login_at;

  -- categories (legacy_id preserves local IDs; live catalog UUID rows are kept)
  insert into public.categories (id, legacy_id, slug, name_i18n, description_i18n, image, is_active,
                                 accent, icon, sort, metadata, created_at, updated_at)
  select coalesce(
           (select c2.id from public.categories c2
             where c2.legacy_id = x->>'id' or lower(c2.slug) = lower(coalesce(x->>'slug', ''))
             order by (c2.legacy_id = x->>'id') desc, c2.created_at limit 1),
           case when (x->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (x->>'id')::uuid end,
           gen_random_uuid()),
         x->>'id', lower(coalesce(x->>'slug', '')), coalesce(x->'name_i18n', '{}'::jsonb),
         coalesce(x->'description_i18n', '{}'::jsonb), x->>'image', coalesce((x->>'is_active')::boolean, true),
         coalesce(x->>'accent', '#D4AF37'), coalesce(x->>'icon', 'sparkle'), coalesce((x->>'sort')::integer, 0),
         (coalesce(x, '{}'::jsonb) - array['id','supabase_id','slug','name_i18n','description_i18n','image','is_active','accent','icon','sort','metadata','created_at','updated_at']),
         coalesce((x->>'created_at')::timestamptz, now()), coalesce((x->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'categories', '[]'::jsonb)) x
  on conflict (id) do update set
    legacy_id = excluded.legacy_id, slug = excluded.slug, name_i18n = excluded.name_i18n,
    description_i18n = excluded.description_i18n, image = excluded.image,
    is_active = excluded.is_active, accent = excluded.accent, icon = excluded.icon,
    sort = excluded.sort, metadata = excluded.metadata, updated_at = excluded.updated_at;

  -- products
  insert into public.products (id, legacy_id, category_id, category_slug, sku, slug, name_i18n, description_i18n,
                               images, price_cents, compare_at_cents, stock_quantity, track_inventory,
                               delivery_method, digital_storage_path, delivery_instructions_i18n,
                               is_featured, is_best_seller, is_exclusive_offer, is_active, source,
                               metadata, created_at, updated_at)
  select coalesce(
           (select p2.id from public.products p2
             where p2.legacy_id = x->>'id'
                or lower(p2.slug) = lower(coalesce(x->>'slug', ''))
                or p2.sku = coalesce(nullif(x->>'sku', ''), x->>'slug')
             order by (p2.legacy_id = x->>'id') desc,
                      (lower(p2.slug) = lower(coalesce(x->>'slug', ''))) desc, p2.created_at limit 1),
           case when (x->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (x->>'id')::uuid end,
           gen_random_uuid()),
         x->>'id', (select id from public.categories where lower(slug) = lower(coalesce(x->>'category_slug', '')) limit 1),
         x->>'category_slug', coalesce(nullif(x->>'sku', ''), x->>'slug'), lower(coalesce(x->>'slug', '')),
         coalesce(x->'name_i18n', '{}'::jsonb), coalesce(x->'description_i18n', '{}'::jsonb),
         coalesce(x->'images', '[]'::jsonb), coalesce((x->>'price_cents')::integer, 0),
         nullif(x->>'compare_at_cents', '')::integer, coalesce((x->>'stock_quantity')::integer, 0),
         coalesce((x->>'track_inventory')::boolean, false), coalesce(x->>'delivery_method', 'manual'),
         x->>'digital_storage_path', x->'delivery_instructions_i18n',
         coalesce((x->>'is_featured')::boolean, false), coalesce((x->>'is_best_seller')::boolean, false),
         coalesce((x->>'is_exclusive_offer')::boolean, false), coalesce((x->>'is_active')::boolean, true),
         coalesce(x->>'source', 'local'),
         (coalesce(x, '{}'::jsonb) - array['id','supabase_id','category_id','category_slug','sku','slug','name_i18n',
           'description_i18n','images','price_cents','compare_at_cents','stock_quantity','track_inventory',
           'delivery_method','digital_storage_path','delivery_instructions_i18n','delivery_items',
           'is_featured','is_best_seller','is_exclusive_offer','is_active','source','metadata','created_at','updated_at']),
         coalesce((x->>'created_at')::timestamptz, now()), coalesce((x->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'products', '[]'::jsonb)) x
  on conflict (id) do update set
    legacy_id = excluded.legacy_id, category_id = excluded.category_id, category_slug = excluded.category_slug,
    sku = excluded.sku, slug = excluded.slug, name_i18n = excluded.name_i18n,
    description_i18n = excluded.description_i18n, images = excluded.images,
    price_cents = excluded.price_cents, compare_at_cents = excluded.compare_at_cents,
    stock_quantity = excluded.stock_quantity, track_inventory = excluded.track_inventory,
    delivery_method = excluded.delivery_method, digital_storage_path = excluded.digital_storage_path,
    delivery_instructions_i18n = excluded.delivery_instructions_i18n,
    is_featured = excluded.is_featured, is_best_seller = excluded.is_best_seller,
    is_exclusive_offer = excluded.is_exclusive_offer, is_active = excluded.is_active,
    source = excluded.source, metadata = excluded.metadata, updated_at = excluded.updated_at;

  -- sessions (full replace; token hashes are private)
  delete from public.sessions where not (token_hash = any(v_session_ids));
  insert into public.sessions (token_hash, user_id, created_at, expires_at)
  select s.key, s.value->>'userId',
         coalesce((s.value->>'createdAt')::timestamptz, now()),
         coalesce((s.value->>'expiresAt')::timestamptz, now() + interval '30 days')
  from jsonb_each(coalesce(p_state->'sessions', '{}'::jsonb)) s
  where s.value->>'userId' is not null
  on conflict (token_hash) do update set user_id = excluded.user_id, expires_at = excluded.expires_at;

  -- coupons
  insert into public.coupons (id, code, type, value, min_subtotal_cents, max_uses, uses, expires_at,
                              active, is_active, vip_only, vip_level_id, created_at, updated_at)
  select coalesce(x->>'id', 'cpn_' || substr(md5(random()::text), 1, 12)), upper(x->>'code'),
         coalesce(x->>'type', 'percent'), coalesce((x->>'value')::integer, 0),
         coalesce((x->>'min_subtotal_cents')::integer, 0), coalesce((x->>'max_uses')::integer, 0),
         coalesce((x->>'uses')::integer, 0), nullif(x->>'expires_at', '')::timestamptz,
         coalesce((x->>'active')::boolean, coalesce((x->>'is_active')::boolean, true)),
         coalesce((x->>'is_active')::boolean, coalesce((x->>'active')::boolean, true)),
         coalesce((x->>'vip_only')::boolean, false), x->>'vip_level_id',
         coalesce((x->>'created_at')::timestamptz, now()), coalesce((x->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'coupons', '[]'::jsonb)) x
  on conflict (id) do update set
    code = excluded.code, type = excluded.type, value = excluded.value,
    min_subtotal_cents = excluded.min_subtotal_cents, max_uses = excluded.max_uses,
    uses = excluded.uses, expires_at = excluded.expires_at, active = excluded.active,
    is_active = excluded.is_active, vip_only = excluded.vip_only,
    vip_level_id = excluded.vip_level_id, updated_at = excluded.updated_at;

  -- VIP levels reflected from settings.vipLevels
  delete from public.vip_levels;
  insert into public.vip_levels (id, name, discount_percent, min_spend_cents, benefits, sort)
  select coalesce(x->>'id', 'level_' || ord::text), coalesce(x->>'name', 'Level'),
         coalesce((x->>'discount_percent')::integer, 0), coalesce((x->>'min_spend_cents')::integer, 0),
         coalesce(x->'benefits', '{}'::jsonb), ord
  from jsonb_array_elements(coalesce(p_state->'settings'->'vipLevels', '[]'::jsonb)) with ordinality as t(x, ord)
  on conflict (id) do update set name = excluded.name, discount_percent = excluded.discount_percent,
    min_spend_cents = excluded.min_spend_cents, benefits = excluded.benefits, sort = excluded.sort;

  -- orders
  insert into public.orders (id, code, user_id, customer, subtotal_cents, coupon, vip, discount_cents,
                             total_cents, currency, payment_method, payment_method_name,
                             payment_status, payment_ref, payment_note, status, note,
                             created_at, updated_at, payment_verified_at, payment_verified_by,
                             cancel_reason, status_updated_by, metadata)
  select x->>'id', upper(x->>'code'), case when exists (select 1 from public.users u where u.id = x->>'user_id') then x->>'user_id' end,
         coalesce(x->'customer', '{}'::jsonb), coalesce((x->>'subtotal_cents')::integer, 0),
         x->'coupon', x->'vip', coalesce((x->>'discount_cents')::integer, 0),
         coalesce((x->>'total_cents')::integer, 0), coalesce(x->>'currency', 'EUR'),
         coalesce(x->>'payment_method', 'manual'), coalesce(x->'payment_method_name', '{}'::jsonb),
         coalesce(x->>'payment_status', 'awaiting'), x->>'payment_ref', x->>'payment_note',
         coalesce(x->>'status', 'pending_payment'), coalesce(x->>'note', ''),
         coalesce((x->>'created_at')::timestamptz, now()), coalesce((x->>'updated_at')::timestamptz, now()),
         nullif(x->>'payment_verified_at', '')::timestamptz, x->>'payment_verified_by',
         x->>'cancel_reason', x->>'status_updated_by',
         coalesce(x, '{}'::jsonb) - array['id','code','user_id','customer','items','subtotal_cents','coupon','vip',
           'discount_cents','total_cents','currency','payment_method','payment_method_name','payment_status',
           'payment_ref','payment_note','status','note','created_at','updated_at','payment_verified_at',
           'payment_verified_by','cancel_reason','status_updated_by','delivery','metadata']
  from jsonb_array_elements(coalesce(p_state->'orders', '[]'::jsonb)) x
  on conflict (id) do update set
    code = excluded.code, user_id = excluded.user_id, customer = excluded.customer,
    subtotal_cents = excluded.subtotal_cents, coupon = excluded.coupon, vip = excluded.vip,
    discount_cents = excluded.discount_cents, total_cents = excluded.total_cents,
    currency = excluded.currency, payment_method = excluded.payment_method,
    payment_method_name = excluded.payment_method_name, payment_status = excluded.payment_status,
    payment_ref = excluded.payment_ref, payment_note = excluded.payment_note,
    status = excluded.status, note = excluded.note, updated_at = excluded.updated_at,
    payment_verified_at = excluded.payment_verified_at, payment_verified_by = excluded.payment_verified_by,
    cancel_reason = excluded.cancel_reason, status_updated_by = excluded.status_updated_by,
    metadata = excluded.metadata;

  -- order items and deliveries are rebuilt atomically together with their orders
  delete from public.order_items;
  insert into public.order_items (order_id, item_index, product_id, slug, sku, name_i18n, price_cents,
                                  quantity, line_total_cents, delivery_method, delivery_instructions_i18n,
                                  delivered, delivered_at, manual_needed)
  select o->>'id', coalesce((i.ord - 1)::integer, 0), coalesce(i.value->>'product_id', ''),
         i.value->>'slug', i.value->>'sku', coalesce(i.value->'name_i18n', '{}'::jsonb),
         coalesce((i.value->>'price_cents')::integer, 0), greatest(1, coalesce((i.value->>'quantity')::integer, 1)),
         coalesce((i.value->>'line_total_cents')::integer, 0), coalesce(i.value->>'delivery_method', 'manual'),
         i.value->'delivery_instructions_i18n', coalesce((i.value->>'delivered')::boolean, false),
         nullif(i.value->>'delivered_at', '')::timestamptz, coalesce((i.value->>'manual_needed')::boolean, false)
  from jsonb_array_elements(coalesce(p_state->'orders', '[]'::jsonb)) o
  cross join lateral jsonb_array_elements(coalesce(o->'items', '[]'::jsonb)) with ordinality as i(value, ord)
  on conflict (order_id, item_index) do update set
    product_id = excluded.product_id, slug = excluded.slug, sku = excluded.sku,
    name_i18n = excluded.name_i18n, price_cents = excluded.price_cents, quantity = excluded.quantity,
    line_total_cents = excluded.line_total_cents, delivery_method = excluded.delivery_method,
    delivery_instructions_i18n = excluded.delivery_instructions_i18n, delivered = excluded.delivered,
    delivered_at = excluded.delivered_at, manual_needed = excluded.manual_needed;

  delete from public.order_deliveries;
  insert into public.order_deliveries (id, order_id, order_code, user_id, item_index, product_id,
                                       product_slug, name_i18n, type, content, instructions_i18n,
                                       delivered_at, delivered_by)
  select coalesce(d->>'id', 'dlv_' || substr(md5(random()::text), 1, 12)), o->>'id',
         coalesce(d->>'order_code', o->>'code'), d->>'user_id',
         coalesce((d->>'item_index')::integer, 0), d->>'product_id', d->>'product_slug',
         coalesce(d->'name_i18n', '{}'::jsonb), coalesce(d->>'type', 'access'),
         coalesce(d->>'content', ''), d->'instructions_i18n',
         coalesce((d->>'delivered_at')::timestamptz, now()), d->>'delivered_by'
  from jsonb_array_elements(coalesce(p_state->'orders', '[]'::jsonb)) o
  cross join lateral jsonb_array_elements(coalesce(o->'delivery', '[]'::jsonb)) d
  on conflict (id) do nothing;

  -- Private product delivery codes: unclaimed only (claimed codes are preserved with their delivery)
  delete from public.product_delivery_codes where claimed_order_id is null;
  insert into public.product_delivery_codes (product_id, code, created_at)
  select p->>'id', code_value, coalesce((p->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'products', '[]'::jsonb)) p
  cross join lateral jsonb_array_elements_text(coalesce(p->'delivery_items', '[]'::jsonb)) code_value;

  -- payment methods
  insert into public.payment_methods (key, "group", name_i18n, provider, mode, enabled, sort,
                                      instructions_i18n, reference_label_i18n, account, config,
                                      created_at, updated_at)
  select x->>'key', coalesce(x->>'group', 'international'), coalesce(x->'name_i18n', '{}'::jsonb),
         coalesce(x->>'provider', 'manual'), coalesce(x->>'mode', 'manual'),
         coalesce((x->>'enabled')::boolean, false), coalesce((x->>'sort')::integer, 0),
         coalesce(x->'instructions_i18n', '{}'::jsonb), x->'reference_label_i18n', x->>'account',
         coalesce(x->'config', '{}'::jsonb), coalesce((x->>'created_at')::timestamptz, now()),
         coalesce((x->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'paymentMethods', '[]'::jsonb)) x
  on conflict (key) do update set
    "group" = excluded."group", name_i18n = excluded.name_i18n, provider = excluded.provider,
    mode = excluded.mode, enabled = excluded.enabled, sort = excluded.sort,
    instructions_i18n = excluded.instructions_i18n, reference_label_i18n = excluded.reference_label_i18n,
    account = excluded.account, config = excluded.config, updated_at = excluded.updated_at;

  -- transactions
  insert into public.transactions (id, order_id, order_code, user_id, customer_email, method, provider,
                                   amount_cents, currency, status, provider_ref, created_at,
                                   updated_at, verified_at, verified_by, data)
  select x->>'id', case when exists (select 1 from public.orders o where o.id = x->>'order_id') then x->>'order_id' end,
         x->>'order_code', x->>'user_id', x->>'customer_email', x->>'method',
         coalesce(x->>'provider', 'manual'), coalesce((x->>'amount_cents')::integer, 0),
         coalesce(x->>'currency', 'EUR'), coalesce(x->>'status', 'awaiting'), x->>'provider_ref',
         coalesce((x->>'created_at')::timestamptz, now()), coalesce((x->>'updated_at')::timestamptz, now()),
         nullif(x->>'verified_at', '')::timestamptz, x->>'verified_by',
         coalesce(x, '{}'::jsonb) - array['id','order_id','order_code','user_id','customer_email','method',
           'provider','amount_cents','currency','status','provider_ref','created_at','updated_at','verified_at','verified_by']
  from jsonb_array_elements(coalesce(p_state->'transactions', '[]'::jsonb)) x
  on conflict (id) do update set
    order_id = excluded.order_id, order_code = excluded.order_code, user_id = excluded.user_id,
    customer_email = excluded.customer_email, method = excluded.method, provider = excluded.provider,
    amount_cents = excluded.amount_cents, currency = excluded.currency, status = excluded.status,
    provider_ref = excluded.provider_ref, updated_at = excluded.updated_at,
    verified_at = excluded.verified_at, verified_by = excluded.verified_by, data = excluded.data;

  -- reviews
  insert into public.reviews (id, product_id, product_slug, user_id, author, rating, body, status,
                              verified_purchase, created_at)
  select x->>'id', coalesce(x->>'product_id', ''), x->>'product_slug', x->>'user_id',
         coalesce(x->>'author', ''), greatest(1, least(5, coalesce((x->>'rating')::integer, 5))),
         coalesce(x->>'body', ''), coalesce(x->>'status', 'pending'),
         coalesce((x->>'verified_purchase')::boolean, false),
         coalesce((x->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'reviews', '[]'::jsonb)) x
  on conflict (id) do update set
    product_id = excluded.product_id, product_slug = excluded.product_slug,
    user_id = excluded.user_id, author = excluded.author, rating = excluded.rating,
    body = excluded.body, status = excluded.status,
    verified_purchase = excluded.verified_purchase;

  -- notifications
  insert into public.notifications (id, user_id, type, title, body, data, read, read_at, created_at)
  select x->>'id', coalesce(x->>'user_id', ''), coalesce(x->>'type', 'info'),
         coalesce(x->>'title', ''), coalesce(x->>'body', ''), coalesce(x->'data', '{}'::jsonb),
         coalesce((x->>'read')::boolean, false), nullif(x->>'read_at', '')::timestamptz,
         coalesce((x->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'notifications', '[]'::jsonb)) x
  on conflict (id) do update set
    user_id = excluded.user_id, type = excluded.type, title = excluded.title,
    body = excluded.body, data = excluded.data, read = excluded.read,
    read_at = excluded.read_at;

  -- media (multimedia payloads stored in the private table; RLS denies public reads)
  insert into public.media (id, name, mime, size, bucket, path, url, data, created_at)
  select x->>'id', coalesce(x->>'name', ''), x->>'mime', (x->>'size')::integer,
         x->>'bucket', x->>'path', x->>'url', coalesce(x->'data', '{}'::jsonb),
         coalesce((x->>'created_at')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_state->'media', '[]'::jsonb)) x
  on conflict (id) do update set
    name = excluded.name, mime = excluded.mime, size = excluded.size, bucket = excluded.bucket,
    path = excluded.path, url = excluded.url, data = excluded.data;

  -- AI audit logs
  insert into public.ai_audit_logs (id, user_id, role, prompt, response, actions, status, created_at, data)
  select x->>'id', x->>'user_id',
         case when x->>'mode' in ('customer','admin') then x->>'mode' else null end,
         coalesce(x->>'prompt', x->>'question'), x->>'response',
         coalesce(x->'actions', '[]'::jsonb), case when coalesce((x->>'ok')::boolean, true) then 'ok' else 'error' end,
         coalesce((x->>'at')::timestamptz, now()), coalesce(x->'data', x, '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_state->'aiLog', '[]'::jsonb)) x
  on conflict (id) do update set
    user_id = excluded.user_id, role = excluded.role, prompt = excluded.prompt,
    response = excluded.response, actions = excluded.actions, status = excluded.status,
    data = excluded.data;

  -- remove rows deleted by the application
  delete from public.order_items oi where not exists (select 1 from public.orders o where o.id = oi.order_id);
  delete from public.order_deliveries d where not exists (select 1 from public.orders o where o.id = d.order_id);
  delete from public.orders where not (id = any(v_order_ids));
  delete from public.product_delivery_codes where claimed_order_id is null and product_id <> all(v_prod_ids);
  delete from public.products where not (legacy_id = any(v_prod_ids));
  delete from public.categories where not (legacy_id = any(v_cat_ids));
  delete from public.transactions where not (id = any(v_txn_ids));
  delete from public.reviews where not (id = any(v_review_ids));
  delete from public.notifications where not (id = any(v_notification_ids));
  delete from public.media where not (id = any(v_media_ids));
  delete from public.payment_methods where not (key = any(v_method_ids));
  delete from public.coupons where not (id = any(v_coupon_ids));
  delete from public.ai_audit_logs where not (id = any(v_ai_ids));
  delete from public.users where not (id = any(v_user_ids));

  -- settings, meta and revision
  insert into public.store_settings (key, value, updated_at)
  values ('settings', coalesce(p_state->'settings', '{}'::jsonb), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  insert into public.store_settings (key, value, updated_at)
  values ('__meta', coalesce(p_state->'meta', '{}'::jsonb) || jsonb_build_object('createdAt', coalesce(p_state->>'createdAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  v_rev := v_rev + 1;
  insert into public.store_settings (key, value, updated_at)
  values ('__revision', jsonb_build_object('value', v_rev, 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  return v_rev;
end;
$$;

revoke all on function public.elu_load_state() from public;
revoke all on function public.elu_apply_state(jsonb, bigint) from public;
revoke all on function public.elu_load_state() from anon;
revoke all on function public.elu_apply_state(jsonb, bigint) from anon;
revoke all on function public.elu_load_state() from authenticated;
revoke all on function public.elu_apply_state(jsonb, bigint) from authenticated;
grant execute on function public.elu_load_state() to service_role;
grant execute on function public.elu_apply_state(jsonb, bigint) to service_role;

-- RLS remains enabled on every table and these functions are the only server write path.
insert into public.migration_runs (id, note) values ('006_atomic_state', 'state mapping and atomic transaction RPCs created')
on conflict (id) do nothing;
