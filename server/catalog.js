// Catalog service: categories, products, reviews. Local store is authoritative for public reads.
import { db, mutate, uid, now } from './db.js';
import { CATEGORY_SEED, starterProducts, defaultPaymentMethods, defaultSettings, starterCoupon } from './seed.js';
import { bad, notFound, str, int, bool, oneOf, money, i18n, slugify, clean } from './util.js';
import { ensureBootstrapAdmin } from './auth.js';
import { pushProductToSupabase, deleteProductInSupabase, supabaseStatus } from './supabase.js';

let initialized = false;
const SEED_VERSION = 2;

function fillMissing(target, defaults) {
  for (const [key, value] of Object.entries(defaults)) {
    if (target[key] === undefined || target[key] === null) target[key] = value;
    else if (value && typeof value === 'object' && !Array.isArray(value) && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      fillMissing(target[key], value);
    }
  }
  return target;
}

export async function initStore() {
  if (initialized) return;
  await mutate((store) => {
    store.settings = fillMissing(store.settings || {}, defaultSettings());
    store.meta = store.meta || {};
    if (!store.categories.length) {
      store.categories = CATEGORY_SEED.map((cat) => ({
        id: uid('cat'),
        ...cat,
        image: null,
        is_active: true,
        created_at: now(),
        updated_at: now(),
      }));
    }
    if (!store.meta.catalogInitialized) {
      if (!store.products.length) store.products = starterProducts().map((p) => ({ ...p, created_at: now(), updated_at: now(), source: 'starter' }));
      store.meta.catalogInitialized = true;
      store.meta.seedVersion = SEED_VERSION;
    }
    if (!store.paymentMethods.length) store.paymentMethods = defaultPaymentMethods();
    if (!store.coupons.length && !store.meta.couponInitialized) {
      store.coupons = [starterCoupon()];
      store.meta.couponInitialized = true;
    }
  });
  await ensureBootstrapAdmin();
  initialized = true;
}

export function providerStatus() {
  const store = db();
  const supabase = supabaseStatus();
  const synced = store.products.filter((p) => p.source === 'supabase').length;
  return {
    catalog: {
      provider: supabase.configured ? 'local + supabase sync' : 'local',
      supabase,
      localProducts: store.products.length,
      supabaseProducts: synced,
      productsTable: 'public.products',
    },
  };
}

const avgRating = (productId) => {
  const approved = db().reviews.filter((r) => r.product_id === productId && r.status === 'approved');
  if (!approved.length) return { rating: null, review_count: 0 };
  const sum = approved.reduce((acc, r) => acc + r.rating, 0);
  return { rating: Math.round((sum / approved.length) * 10) / 10, review_count: approved.length };
};

export function publicProduct(product) {
  if (!product) return null;
  const { rating, review_count } = avgRating(product.id);
  return {
    id: product.id,
    category_slug: product.category_slug,
    sku: product.sku,
    slug: product.slug,
    name_i18n: product.name_i18n,
    description_i18n: product.description_i18n,
    images: product.images || [],
    price_cents: product.price_cents,
    compare_at_cents: product.compare_at_cents || null,
    currency: 'EUR',
    stock_quantity: product.track_inventory ? product.stock_quantity : null,
    track_inventory: Boolean(product.track_inventory),
    delivery_method: product.delivery_method,
    delivery_instructions_i18n: product.delivery_instructions_i18n || null,
    is_featured: Boolean(product.is_featured),
    is_best_seller: Boolean(product.is_best_seller),
    is_exclusive_offer: Boolean(product.is_exclusive_offer),
    is_active: Boolean(product.is_active),
    in_stock: !product.track_inventory || product.stock_quantity > 0,
    automatic_stock: (product.delivery_items || []).length,
    rating,
    review_count,
    created_at: product.created_at,
    updated_at: product.updated_at,
  };
}

export function adminProduct(product) {
  const pub = publicProduct(product);
  return {
    ...pub,
    stock_quantity: product.stock_quantity,
    digital_storage_path: product.digital_storage_path || '',
    delivery_items: product.delivery_items || [],
    source: product.source || 'local',
    supabase_id: product.supabase_id || null,
  };
}

export function listCategories({ includeInactive = false } = {}) {
  return db()
    .categories.filter((c) => includeInactive || c.is_active)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name_i18n: c.name_i18n,
      description_i18n: c.description_i18n,
      image: c.image || null,
      accent: c.accent || '#D4AF37',
      icon: c.icon || 'sparkle',
      sort: c.sort || 0,
      is_active: c.is_active !== false,
      product_count: db().products.filter((p) => p.category_slug === c.slug && p.is_active).length,
    }));
}

export function listProducts(query = {}, { admin = false } = {}) {
  const {
    category, q, sort = admin ? 'newest' : 'newest', featured, offer, bestseller, available,
    min, max, limit = admin ? 200 : 60, offset = 0,
  } = query;
  const needle = String(q || '').trim().toLowerCase();
  let items = db().products.slice();

  if (!admin) items = items.filter((p) => p.is_active);
  if (category) items = items.filter((p) => p.category_slug === String(category));
  if (featured !== undefined && featured !== '') items = items.filter((p) => Boolean(p.is_featured) === bool(featured));
  if (offer !== undefined && offer !== '') items = items.filter((p) => Boolean(p.is_exclusive_offer) === bool(offer));
  if (bestseller !== undefined && bestseller !== '') items = items.filter((p) => Boolean(p.is_best_seller) === bool(bestseller));
  if (available !== undefined && available !== '') {
    const wantAvail = bool(available, true);
    items = items.filter((p) => (!p.track_inventory || p.stock_quantity > 0) === wantAvail);
  }
  if (min !== undefined && min !== '') items = items.filter((p) => p.price_cents >= Number(min));
  if (max !== undefined && max !== '') items = items.filter((p) => p.price_cents <= Number(max));
  if (needle) {
    items = items.filter((p) => {
      const haystack = [
        p.sku, p.slug,
        ...Object.values(p.name_i18n || {}),
        ...Object.values(p.description_i18n || {}),
      ].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }

  const sorters = {
    newest: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
    oldest: (a, b) => String(a.created_at).localeCompare(String(b.created_at)),
    price_asc: (a, b) => a.price_cents - b.price_cents,
    price_desc: (a, b) => b.price_cents - a.price_cents,
    name: (a, b) => String(a.name_i18n?.en || '').localeCompare(String(b.name_i18n?.en || '')),
    popular: (a, b) => Number(b.is_best_seller) - Number(a.is_best_seller) || Number(b.is_featured) - Number(a.is_featured),
    discount: (a, b) => Number(b.is_exclusive_offer) - Number(a.is_exclusive_offer) || a.price_cents - b.price_cents,
  };
  items.sort(sorters[sort] || sorters.newest);

  const total = items.length;
  const lim = Math.min(Math.max(parseInt(limit, 10) || (admin ? 200 : 60), 1), admin ? 500 : 100);
  const off = Math.max(parseInt(offset, 10) || 0, 0);
  const page = items.slice(off, off + lim);
  return {
    total,
    limit: lim,
    offset: off,
    items: page.map(admin ? adminProduct : publicProduct),
  };
}

export function getProductBySlug(slug, { admin = false } = {}) {
  const product = db().products.find((p) => p.slug === slug);
  if (!product || (!admin && !product.is_active)) throw notFound('Product not found');
  const reviews = db().reviews
    .filter((r) => r.product_id === product.id && (admin || r.status === 'approved'))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((r) => ({ id: r.id, author: r.author, rating: r.rating, body: r.body, status: r.status, created_at: r.created_at, user_id: admin ? r.user_id : undefined }));
  const related = db().products
    .filter((p) => p.is_active && p.category_slug === product.category_slug && p.id !== product.id)
    .slice(0, 4)
    .map(publicProduct);
  return { product: admin ? adminProduct(product) : publicProduct(product), reviews, related };
}

// ---------------- admin: products ----------------

const normalizeMedia = (value) => {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,]/) : [];
  const out = [];
  for (const raw of list) {
    const v = String(raw || '').trim();
    if (!v) continue;
    if (v.length > 2048) throw bad('image URL is too long', 'validation');
    if (!/^(https?:\/\/|\/api\/media\/|\/)/.test(v)) throw bad('image must be an https URL or an uploaded /api/media/... reference', 'validation');
    out.push(v);
    if (out.length > 8) throw bad('a product can have at most 8 images', 'validation');
  }
  return out;
};

const normalizeDeliveryItems = (value) => {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\r?\n/) : [];
  const out = list.map((v) => String(v || '').trim()).filter(Boolean);
  for (const item of out) {
    if (item.length > 1000) throw bad('each delivery code must be at most 1000 characters', 'validation');
  }
  if (out.length > 500) throw bad('too many delivery codes (max 500)', 'validation');
  return out;
};

function validateProductPayload(body, existing) {
  const payload = {};
  if (body.name_i18n !== undefined || !existing) payload.name_i18n = i18n(body.name_i18n, { field: 'name_i18n', max: 180 });
  if (payload.name_i18n && !Object.values(payload.name_i18n).some(Boolean)) throw bad('product name is required', 'validation');
  if (body.description_i18n !== undefined || !existing) payload.description_i18n = i18n(body.description_i18n ?? '', { field: 'description_i18n', max: 4000 });
  if (body.category_slug !== undefined || !existing) {
    const categorySlug = str(body.category_slug, { field: 'category_slug', required: true, max: 80 });
    if (!db().categories.some((c) => c.slug === categorySlug)) throw bad(`category "${categorySlug}" does not exist`, 'validation');
    payload.category_slug = categorySlug;
  }
  if (body.sku !== undefined || !existing) payload.sku = str(body.sku || '', { field: 'sku', max: 60 }) || `FX-${Date.now().toString(36).toUpperCase()}`;
  if (body.price_cents !== undefined || !existing) payload.price_cents = money(body.price_cents, 'price_cents');
  if (body.compare_at_cents !== undefined) payload.compare_at_cents = body.compare_at_cents ? money(body.compare_at_cents, 'compare_at_cents') : null;
  if (body.images !== undefined || !existing) payload.images = body.images === undefined ? [] : normalizeMedia(body.images);
  if (body.stock_quantity !== undefined || !existing) payload.stock_quantity = int(body.stock_quantity ?? 0, { min: 0, max: 1_000_000, field: 'stock_quantity' });
  if (body.track_inventory !== undefined || !existing) payload.track_inventory = bool(body.track_inventory, false);
  if (body.delivery_method !== undefined || !existing) payload.delivery_method = oneOf(body.delivery_method || 'manual', ['automatic', 'manual', 'download'], 'delivery_method');
  if (body.delivery_items !== undefined) payload.delivery_items = normalizeDeliveryItems(body.delivery_items);
  if (body.delivery_instructions_i18n !== undefined) payload.delivery_instructions_i18n = i18n(body.delivery_instructions_i18n ?? '', { field: 'delivery_instructions_i18n', max: 2000 });
  if (body.digital_storage_path !== undefined) payload.digital_storage_path = str(body.digital_storage_path, { field: 'digital_storage_path', max: 300 });
  for (const flag of ['is_featured', 'is_best_seller', 'is_exclusive_offer', 'is_active']) {
    if (body[flag] !== undefined) payload[flag] = bool(body[flag], false);
  }
  if (body.slug !== undefined || !existing) {
    const base = slugify(body.slug || body.name_i18n?.en || body.sku || payload.sku || 'product');
    let slug = base || `product-${Date.now().toString(36)}`;
    if (!existing || existing.slug !== slug) {
      let n = 1;
      while (db().products.some((p) => p.slug === slug && (!existing || p.id !== existing.id))) slug = `${base}-${++n}`;
    }
    payload.slug = slug;
  }
  if (existing) {
    for (const key of Object.keys(payload)) if (payload[key] === undefined) delete payload[key];
  }
  return payload;
}

export async function createProduct(body) {
  const payload = validateProductPayload(body, null);
  const product = {
    id: uid('prd'),
    delivery_items: [],
    delivery_instructions_i18n: null,
    digital_storage_path: '',
    compare_at_cents: null,
    is_featured: false,
    is_best_seller: false,
    is_exclusive_offer: false,
    is_active: true,
    source: 'local',
    created_at: now(),
    updated_at: now(),
    ...payload,
  };
  await mutate((store) => { store.products.push(product); });
  const supabase = await pushProductToSupabase(product);
  return { product: adminProduct(product), supabase };
}

export async function updateProduct(id, body) {
  const existing = db().products.find((p) => p.id === id || p.slug === id);
  if (!existing) throw notFound('Product not found');
  const payload = validateProductPayload(body, existing);
  await mutate((store) => {
    const target = store.products.find((p) => p.id === existing.id);
    Object.assign(target, payload, { updated_at: now() });
  });
  const updated = db().products.find((p) => p.id === existing.id);
  const supabase = await pushProductToSupabase(updated);
  return { product: adminProduct(updated), supabase };
}

export async function deleteProduct(id) {
  const existing = db().products.find((p) => p.id === id || p.slug === id);
  if (!existing) throw notFound('Product not found');
  const supabase = await deleteProductInSupabase(existing);
  await mutate((store) => {
    store.products = store.products.filter((p) => p.id !== existing.id);
    store.reviews = store.reviews.filter((r) => r.product_id !== existing.id);
  });
  return { deleted: true, id: existing.id, name: existing.name_i18n?.en || existing.slug, supabase };
}

// ---------------- admin: categories ----------------

function validateCategoryPayload(body, existing) {
  const payload = {};
  if (body.name_i18n !== undefined || !existing) payload.name_i18n = i18n(body.name_i18n, { field: 'name_i18n', max: 120 });
  if (payload.name_i18n && !Object.values(payload.name_i18n).some(Boolean)) throw bad('category name is required', 'validation');
  if (body.description_i18n !== undefined || !existing) payload.description_i18n = i18n(body.description_i18n ?? '', { field: 'description_i18n', max: 2000 });
  if (body.image !== undefined) {
    const image = str(body.image || '', { field: 'image', max: 2048 });
    if (image && !/^(https?:\/\/|\/api\/media\/|\/)/.test(image)) throw bad('category image must be an https URL or /api/media/... reference', 'validation');
    payload.image = image || null;
  }
  if (body.accent !== undefined) payload.accent = str(body.accent || '#D4AF37', { field: 'accent', max: 30 });
  if (body.icon !== undefined) payload.icon = str(body.icon || 'sparkle', { field: 'icon', max: 30 });
  if (body.sort !== undefined) payload.sort = int(body.sort, { min: 0, max: 999, field: 'sort' });
  if (body.is_active !== undefined) payload.is_active = bool(body.is_active, true);
  if (body.slug !== undefined || !existing) {
    const base = slugify(body.slug || body.name_i18n?.en || 'category') || `category-${Date.now().toString(36)}`;
    let slug = base;
    let n = 1;
    while (db().categories.some((c) => c.slug === slug && (!existing || c.id !== existing.id))) slug = `${base}-${++n}`;
    payload.slug = slug;
  }
  return payload;
}

export async function createCategory(body) {
  const payload = validateCategoryPayload(body, null);
  const category = {
    id: uid('cat'),
    image: null,
    accent: '#D4AF37',
    icon: 'sparkle',
    sort: db().categories.length + 1,
    is_active: true,
    created_at: now(),
    updated_at: now(),
    ...payload,
  };
  await mutate((store) => { store.categories.push(category); });
  return { category: clean(category) };
}

export async function updateCategory(id, body) {
  const existing = db().categories.find((c) => c.id === id || c.slug === id);
  if (!existing) throw notFound('Category not found');
  const payload = validateCategoryPayload(body, existing);
  await mutate((store) => {
    const target = store.categories.find((c) => c.id === existing.id);
    const previousSlug = target.slug;
    Object.assign(target, payload, { updated_at: now() });
    if (payload.slug && payload.slug !== previousSlug) {
      for (const product of store.products) if (product.category_slug === previousSlug) product.category_slug = payload.slug;
    }
  });
  return { category: db().categories.find((c) => c.id === existing.id) };
}

export async function deleteCategory(id) {
  const existing = db().categories.find((c) => c.id === id || c.slug === id);
  if (!existing) throw notFound('Category not found');
  const linked = db().products.filter((p) => p.category_slug === existing.slug);
  if (linked.length) throw bad(`This category still contains ${linked.length} product(s). Move or delete them first.`, 'category_in_use');
  await mutate((store) => { store.categories = store.categories.filter((c) => c.id !== existing.id); });
  return { deleted: true, id: existing.id };
}

// ---------------- reviews ----------------

export async function listProductReviews(productId, admin = false) {
  return db().reviews
    .filter((r) => r.product_id === productId && (admin || r.status === 'approved'))
    .map((r) => ({ id: r.id, product_id: r.product_id, author: r.author, rating: r.rating, body: r.body, status: r.status, created_at: r.created_at }));
}

export async function createReview({ user, productSlug, rating, body }) {
  const product = db().products.find((p) => p.slug === productSlug);
  if (!product) throw notFound('Product not found');
  const value = int(rating, { min: 1, max: 5, field: 'rating' });
  const text = str(body, { min: 4, max: 1200, field: 'review', required: true });
  const purchased = db().orders.some(
    (o) => o.user_id === user.id && ['paid', 'processing', 'delivered'].includes(o.status) && o.items.some((i) => i.product_id === product.id),
  );
  const existing = db().reviews.find((r) => r.product_id === product.id && r.user_id === user.id);
  if (existing) throw bad('You already reviewed this product.', 'review_exists');
  const review = {
    id: uid('rev'),
    product_id: product.id,
    product_slug: product.slug,
    user_id: user.id,
    author: user.name,
    rating: value,
    body: text,
    status: purchased ? 'approved' : 'pending',
    verified_purchase: purchased,
    created_at: now(),
  };
  await mutate((store) => { store.reviews.push(review); });
  return { review: clean(review), auto_approved: purchased };
}

export async function moderateReview(id, status) {
  const review = db().reviews.find((r) => r.id === id);
  if (!review) throw notFound('Review not found');
  if (status === 'delete') {
    await mutate((store) => { store.reviews = store.reviews.filter((r) => r.id !== id); });
    return { deleted: true };
  }
  oneOf(status, ['approved', 'pending', 'rejected'], 'status');
  await mutate(() => { review.status = status; });
  return { review };
}

// ---------------- home payload ----------------

export function homePayload() {
  const settings = db().settings;
  return {
    categories: listCategories(),
    featured: db().products.filter((p) => p.is_active && p.is_featured).slice(0, 8).map(publicProduct),
    bestsellers: db().products.filter((p) => p.is_active && p.is_best_seller).slice(0, 6).map(publicProduct),
    offers: db().products.filter((p) => p.is_active && p.is_exclusive_offer).slice(0, 6).map(publicProduct),
    android: db().products.filter((p) => p.is_active && p.category_slug === 'android-technology').slice(0, 6).map(publicProduct),
    homepage: settings.homepage,
    promoBanner: settings.homepage.promoBanner_i18n,
  };
}

export { providerStatus as catalogProviderStatus };
export function syncStatus() { return supabaseStatus(); }
