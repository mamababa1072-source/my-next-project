// Supabase REST integration (no SDK, uses fetch).
// - Pull: reads public.products / public.categories with the publishable (anon) key and syncs into the local catalog.
// - Push: writes admin product changes back to Supabase when a service_role key is configured.
import { db, mutate, now, uid } from './db.js';

let lastSync = { at: null, ok: null, error: null, products: 0, categories: 0 };

export function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return {
    url,
    anonKey,
    serviceKey,
    configured: Boolean(url && (anonKey || serviceKey)),
    canWrite: Boolean(url && serviceKey),
  };
}

export function supabaseStatus() {
  const c = supabaseConfig();
  return {
    configured: c.configured,
    canWrite: c.canWrite,
    url: c.url ? c.url.replace(/\/\/.*@/, '//') : null,
    lastSync,
    requiredEnv: !c.configured ? ['SUPABASE_URL', 'SUPABASE_ANON_KEY'] : c.canWrite ? [] : ['SUPABASE_SERVICE_ROLE_KEY (admin write-back)'],
  };
}

async function request(path, { method = 'GET', body, key, prefer } = {}) {
  const c = supabaseConfig();
  if (!c.configured) throw new Error('Supabase is not configured (set SUPABASE_URL and SUPABASE_ANON_KEY).');
  const useKey = key || c.serviceKey || c.anonKey;
  const res = await fetch(`${c.url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: useKey,
      Authorization: `Bearer ${useKey}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const message = data && typeof data === 'object' ? data.message || data.error_description || data.hint || JSON.stringify(data) : String(data);
    throw new Error(`Supabase REST ${res.status}: ${message}`);
  }
  return data;
}

const asArray = (value) => {
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' && v.trim());
  if (typeof value === 'string' && value.trim()) {
    if (value.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.filter((v) => typeof v === 'string');
      } catch { /* fall through */ }
    }
    return [value];
  }
  return [];
};

const asI18n = (value, fallback = '') => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const out = {};
    for (const lang of ['en', 'ar', 'fr', 'es']) out[lang] = String(value[lang] ?? value.en ?? fallback ?? '');
    return out;
  }
  const s = typeof value === 'string' ? value : fallback;
  return { en: s, ar: s, fr: s, es: s };
};

const normalizeDelivery = (value) => {
  const v = String(value || '').toLowerCase();
  if (v.includes('automatic') || v.includes('auto')) return 'automatic';
  if (v.includes('download') || v.includes('file')) return 'download';
  return 'manual';
};

/** Pulls Supabase catalog rows into the local store. Never throws: returns a status object. */
export async function syncCatalogFromSupabase() {
  const c = supabaseConfig();
  if (!c.configured) {
    lastSync = { at: now(), ok: false, error: 'Supabase is not configured', products: 0, categories: 0 };
    return { ...lastSync, configured: false };
  }
  try {
    const [products, categories] = await Promise.all([
      request('products?select=*&order=created_at.desc'.replace('&order', '&order')),
      request('categories?select=*').catch(() => []),
    ]);
    const catRows = Array.isArray(categories) ? categories : [];
    const prodRows = Array.isArray(products) ? products : [];
    const supabaseCatBySlug = new Map();
    const catBySupabaseId = new Map();

    await mutate((store) => {
      for (const row of catRows) {
        const base = {
          supabase_id: String(row.id),
          slug: String(row.slug || '').trim().toLowerCase(),
          name_i18n: asI18n(row.name_i18n, row.slug || 'Category'),
          description_i18n: asI18n(row.description_i18n, ''),
          image: typeof row.image === 'string' ? row.image : null,
          is_active: row.is_active !== false,
        };
        if (!base.slug) continue;
        supabaseCatBySlug.set(base.slug, row.id);
        catBySupabaseId.set(String(row.id), base.slug);
        const existing = store.categories.find((cat) => cat.slug === base.slug);
        if (existing) {
          existing.supabase_id = base.supabase_id;
          existing.name_i18n = { ...base.name_i18n, ...existing.name_i18n };
          existing.updated_at = now();
        } else {
          store.categories.push({
            id: uid('cat'),
            ...base,
            accent: '#D4AF37',
            icon: 'sparkle',
            sort: store.categories.length + 1,
            created_at: now(),
            updated_at: now(),
          });
        }
      }

      for (const row of prodRows) {
        const slug = String(row.slug || row.sku || row.id || '').trim().toLowerCase();
        if (!slug) continue;
        const categorySlug = catBySupabaseId.get(String(row.category_id)) || 'other-services';
        if (!store.categories.some((cat) => cat.slug === categorySlug)) {
          store.categories.push({
            id: uid('cat'),
            slug: categorySlug,
            name_i18n: asI18n(categorySlug.replace(/-/g, ' ')),
            description_i18n: asI18n(''),
            image: null,
            accent: '#D4AF37',
            icon: 'sparkle',
            sort: store.categories.length + 1,
            is_active: true,
            created_at: now(),
            updated_at: now(),
          });
        }
        const mapped = {
          supabase_id: String(row.id),
          category_slug: categorySlug,
          sku: String(row.sku || slug),
          slug,
          name_i18n: asI18n(row.name_i18n, slug),
          description_i18n: asI18n(row.description_i18n, ''),
          images: asArray(row.images),
          price_cents: Number.isFinite(Number(row.price_cents)) ? Math.round(Number(row.price_cents)) : 0,
          currency: 'EUR',
          stock_quantity: Number.isFinite(Number(row.stock_quantity)) ? Number(row.stock_quantity) : 0,
          track_inventory: Boolean(row.track_inventory),
          delivery_method: normalizeDelivery(row.delivery_method),
          digital_storage_path: row.digital_storage_path || null,
          is_featured: Boolean(row.is_featured),
          is_best_seller: Boolean(row.is_best_seller),
          is_exclusive_offer: Boolean(row.is_exclusive_offer),
          is_active: row.is_active !== false,
          source: 'supabase',
          updated_at: row.updated_at || now(),
        };
        const existing = store.products.find((p) => p.supabase_id === mapped.supabase_id || p.slug === mapped.slug);
        if (existing) {
          // Preserve local-only operational fields (delivery stock codes, instructions).
          Object.assign(existing, mapped, {
            delivery_items: existing.delivery_items || [],
            id: existing.id,
            created_at: existing.created_at || now(),
          });
        } else {
          store.products.push({
            id: uid('prd'),
            ...mapped,
            delivery_items: [],
            created_at: row.created_at || now(),
          });
        }
      }

      store.meta = store.meta || {};
      store.meta.supabaseSync = { at: now(), ok: true, products: prodRows.length, categories: catRows.length };
    });

    lastSync = { at: now(), ok: true, error: null, products: prodRows.length, categories: catRows.length };
    return { ...lastSync, configured: true };
  } catch (err) {
    lastSync = { at: now(), ok: false, error: err.message, products: 0, categories: 0 };
    console.warn('[supabase] catalog sync failed:', err.message);
    return { ...lastSync, configured: true };
  }
}

/** Best-effort write-through of an admin product mutation to Supabase (requires service_role key). */
export async function pushProductToSupabase(product) {
  const c = supabaseConfig();
  if (!c.canWrite) return { pushed: false, reason: 'SUPABASE_SERVICE_ROLE_KEY not configured' };
  try {
    const store = db();
    const category = store.categories.find((cat) => cat.slug === product.category_slug);
    const payload = {
      sku: product.sku,
      slug: product.slug,
      name_i18n: product.name_i18n,
      description_i18n: product.description_i18n,
      images: product.images || [],
      price_cents: product.price_cents,
      stock_quantity: product.stock_quantity,
      track_inventory: Boolean(product.track_inventory),
      delivery_method: product.delivery_method,
      digital_storage_path: product.digital_storage_path || null,
      is_featured: Boolean(product.is_featured),
      is_best_seller: Boolean(product.is_best_seller),
      is_exclusive_offer: Boolean(product.is_exclusive_offer),
      is_active: Boolean(product.is_active),
      updated_at: now(),
    };
    if (category?.supabase_id) payload.category_id = category.supabase_id;
    await request('products?on_conflict=sku', {
      method: 'POST',
      body: payload,
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    return { pushed: true };
  } catch (err) {
    console.warn('[supabase] write-through failed:', err.message);
    return { pushed: false, reason: err.message };
  }
}

export async function deleteProductInSupabase(product) {
  const c = supabaseConfig();
  if (!c.canWrite || !product.supabase_id) return { pushed: false };
  try {
    await request(`products?id=eq.${encodeURIComponent(product.supabase_id)}`, { method: 'DELETE', prefer: 'return=minimal' });
    return { pushed: true };
  } catch (err) {
    return { pushed: false, reason: err.message };
  }
}

export { request as supabaseRequest };
