// ELU_XEE STORE API routes.
import { Router } from 'express';
import { db, mutate, uid, now } from './db.js';
import {
  bad, notFound, forbidden, unauthorized, wrap, str, email as parseEmail, bool, oneOf, i18n, clean, rateLimit, HttpError,
} from './util.js';
import {
  attachUser, requireAuth, requireAdmin, registerUser, createSession, destroySession,
  setSessionCookie, clearSessionCookie, verifyPassword, hashPassword, publicUser, validatePassword,
} from './auth.js';
import {
  listCategories, listProducts, getProductBySlug, createProduct, updateProduct, deleteProduct,
  createCategory, updateCategory, deleteCategory, createReview, moderateReview, homePayload, providerStatus, adminProduct,
} from './catalog.js';
import {
  quoteCart, publicQuote, createOrder, publicOrder, trackingView, submitPaymentRef, verifyPayment,
  rejectPayment, deliverOrderItem, setOrderStatus, cancelOrder, trackOrder, listUserOrders, getUserOrder,
  listNotifications, markNotificationsRead, adminStats, listOrders,
} from './orders.js';
import {
  adminPaymentMethods, publicPaymentMethods, updatePaymentMethod, methodStatus, createStripeCheckout,
  verifyStripeSignature, handleStripeEvent, createPaypalOrder, capturePaypalOrder, createBinanceOrder,
  refreshExchangeRates, listTransactions,
} from './payments.js';
import { aiStatus, customerAnswer, adminAnswer } from './ai.js';
import { syncCatalogFromSupabase, supabaseStatus } from './supabase.js';

const router = Router();
router.use(attachUser);

const ip = (req) => (req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.ip || 'unknown');
const originOf = (req) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  return `${proto}://${req.get('host')}`;
};

// ---------------- public config / health ----------------

router.get('/health', wrap(async (_req, res) => {
  res.json({ ok: true, service: 'elu-xee-store', time: now() });
}));

router.get('/config', wrap(async (_req, res) => {
  const s = db().settings;
  res.json({
    brand: {
      name: s.brand.name,
      slogan: s.brand.slogan,
      whatsapp: s.brand.whatsapp,
      whatsappDisplay: s.brand.whatsappDisplay,
      email: s.brand.email,
    },
    currencies: {
      base: s.currencies.base,
      supported: s.currencies.supported,
      rates: s.currencies.rates,
    },
    locales: ['en', 'ar', 'fr', 'es'],
    categories: listCategories(),
    payment_methods: publicPaymentMethods(),
    homepage: s.homepage,
    store: {
      deliveryInfo_i18n: s.store.deliveryInfo_i18n,
      policies_i18n: s.store.policies_i18n,
      paymentVerifyNote_i18n: s.store.paymentVerifyNote_i18n,
    },
    vip_levels: (s.vipLevels || []).map((v) => ({ id: v.id, name: v.name, discount_percent: v.discount_percent, min_spend_cents: v.min_spend_cents, benefits: v.benefits })),
    ai: { customerEnabled: true, llmConfigured: aiStatus().llmConfigured },
    adminConfigured: Boolean(db().users.some((u) => u.role === 'admin')),
  });
}));

router.get('/home', wrap(async (_req, res) => {
  res.json(homePayload());
}));

router.get('/categories', wrap(async (_req, res) => {
  res.json({ categories: listCategories() });
}));

router.get('/products', wrap(async (req, res) => {
  res.json(listProducts({
    category: req.query.category, q: req.query.q, sort: req.query.sort,
    featured: req.query.featured, offer: req.query.offer, bestseller: req.query.bestseller,
    available: req.query.available, min: req.query.min, max: req.query.max,
    limit: req.query.limit, offset: req.query.offset,
  }));
}));

router.get('/products/:slug', wrap(async (req, res) => {
  res.json(await getProductBySlug(req.params.slug));
}));

router.get('/products/:slug/reviews', wrap(async (req, res) => {
  const data = await getProductBySlug(req.params.slug);
  res.json({ reviews: data.reviews || [] });
}));

// ---------------- media (admin-managed product/category images) ----------------

const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };

router.post('/admin/media', requireAdmin, wrap(async (req, res) => {
  const mime = str(req.body?.mime, { field: 'mime', max: 60, required: true });
  if (!IMAGE_TYPES[mime]) throw bad('Only PNG, JPEG, WEBP, GIF or AVIF images are allowed.', 'unsupported_media');
  const raw = String(req.body?.data || '');
  if (!/^[A-Za-z0-9+/=]+$/.test(raw.slice(0, 200)) || !raw) throw bad('Image data must be base64.', 'validation');
  const buffer = Buffer.from(raw, 'base64');
  if (buffer.length > 2 * 1024 * 1024) throw bad('Image must be smaller than 2 MB.', 'media_too_large');
  if (buffer.length < 16) throw bad('Invalid image data.', 'validation');
  const id = uid('med');
  const name = str(req.body?.name || `image.${IMAGE_TYPES[mime]}`, { field: 'name', max: 120 });
  await mutate((store) => {
    store.media.push({ id, name, mime, size: buffer.length, data: raw, created_at: now() });
    if (store.media.length > 60) store.media.splice(0, store.media.length - 60);
  });
  res.status(201).json({ id, url: `/api/media/${id}`, mime, size: buffer.length, name });
}));

router.get('/media/:id', wrap(async (req, res) => {
  const media = db().media.find((m) => m.id === req.params.id);
  if (!media) throw notFound('Media not found');
  const buffer = Buffer.from(media.data, 'base64');
  res.setHeader('Content-Type', media.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buffer);
}));

router.get('/admin/media', requireAdmin, wrap(async (_req, res) => {
  res.json({ media: db().media.map(({ data, ...rest }) => rest).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) });
}));

// ---------------- cart & orders ----------------

router.post('/cart/quote', wrap(async (req, res) => {
  const quote = quoteCart(req.body?.items, { couponCode: req.body?.coupon_code, user: req.user });
  res.json(publicQuote(quote));
}));

router.post('/orders', wrap(async (req, res) => {
  rateLimit({ key: `order:${ip(req)}`, limit: 20, windowMs: 10 * 60_000 });
  const result = await createOrder({
    items: req.body?.items,
    customer: req.body?.customer,
    paymentMethod: req.body?.payment_method,
    couponCode: req.body?.coupon_code,
    user: req.user,
    note: req.body?.note,
  });
  res.status(201).json(result);
}));

router.get('/orders/track', wrap(async (req, res) => {
  rateLimit({ key: `track:${ip(req)}`, limit: 40, windowMs: 10 * 60_000 });
  res.json({ order: trackOrder(req.query.code, req.query.email) });
}));

function authorizeOrderAccess(req, order) {
  if (req.user && (req.user.role === 'admin' || req.user.id === order.user_id)) return;
  const emailValue = req.body?.email || req.query?.email;
  if (!emailValue) throw unauthorized('Provide the order email address.');
  const cleanEmail = parseEmail(emailValue);
  const owner = order.user_id ? db().users.find((u) => u.id === order.user_id) : null;
  if (order.customer.email !== cleanEmail && owner?.email !== cleanEmail) throw notFound('Order not found for this email address.');
}

router.post('/orders/:code/payment-ref', wrap(async (req, res) => {
  rateLimit({ key: `payref:${ip(req)}`, limit: 30, windowMs: 10 * 60_000 });
  const order = db().orders.find((o) => o.code === String(req.params.code || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  const result = await submitPaymentRef({ code: req.params.code, email: req.body?.email, reference: req.body?.reference, note: req.body?.note });
  res.json(result);
}));

router.post('/orders/:code/cancel', wrap(async (req, res) => {
  const order = db().orders.find((o) => o.code === String(req.params.code || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  authorizeOrderAccess(req, order);
  const result = await cancelOrder(order.code, { admin: false, user: req.user, reason: str(req.body?.reason || '', { field: 'reason', max: 300 }) });
  res.json(result);
}));

// ---------------- payment provider redirects ----------------

router.post('/payments/stripe/checkout', wrap(async (req, res) => {
  rateLimit({ key: `stripe:${ip(req)}`, limit: 20, windowMs: 10 * 60_000 });
  const result = await createStripeCheckout({ orderCode: req.body?.order_code, origin: originOf(req), locale: req.body?.locale || 'en' });
  res.json(result);
}));

router.post('/payments/paypal/create', wrap(async (req, res) => {
  rateLimit({ key: `paypal:${ip(req)}`, limit: 20, windowMs: 10 * 60_000 });
  const result = await createPaypalOrder({ orderCode: req.body?.order_code, origin: originOf(req) });
  res.json(result);
}));

router.post('/payments/paypal/capture', wrap(async (req, res) => {
  rateLimit({ key: `paypalcap:${ip(req)}`, limit: 30, windowMs: 10 * 60_000 });
  const result = await capturePaypalOrder({ orderCode: req.body?.order_code, paypalOrderId: str(req.body?.paypal_order_id, { field: 'paypal_order_id', max: 120, required: true }) });
  res.json(result);
}));

router.post('/payments/binance/create', wrap(async (req, res) => {
  rateLimit({ key: `binance:${ip(req)}`, limit: 20, windowMs: 10 * 60_000 });
  const result = await createBinanceOrder({ orderCode: req.body?.order_code });
  res.json(result);
}));

// ---------------- Stripe webhook (raw body mounted in index.js) ----------------

router.post('/webhooks/stripe', wrap(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  const check = verifyStripeSignature(rawBody, req.headers['stripe-signature']);
  if (!check.ok) throw bad(check.reason || 'Invalid Stripe webhook signature', 'invalid_signature');
  let event;
  try { event = JSON.parse(rawBody.toString('utf8')); } catch { throw bad('Invalid webhook JSON', 'validation'); }
  const result = await handleStripeEvent(event);
  res.json({ received: true, ...result });
}));

// ---------------- auth ----------------

router.post('/auth/register', wrap(async (req, res) => {
  rateLimit({ key: `register:${ip(req)}`, limit: 10, windowMs: 30 * 60_000 });
  let user;
  let session;
  await mutate(() => {
    user = registerUser({ email: req.body?.email, password: req.body?.password, name: req.body?.name, locale: req.body?.locale, currency: req.body?.currency });
    session = createSession(user.id);
  });
  setSessionCookie(res, session.token, session.expiresAt);
  res.status(201).json({
    user: publicUser(user),
    ...(req.headers['x-elu-mobile'] === '1' ? { session_token: session.token } : {}),
  });
}));

router.post('/auth/login', wrap(async (req, res) => {
  rateLimit({ key: `login:${ip(req)}`, limit: 15, windowMs: 15 * 60_000 });
  const cleanEmail = parseEmail(req.body?.email);
  const password = String(req.body?.password || '');
  const user = db().users.find((u) => u.email === cleanEmail);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');
  }
  let session;
  await mutate((store) => {
    session = createSession(user.id);
    const target = store.users.find((u) => u.id === user.id);
    target.last_login_at = now();
  });
  setSessionCookie(res, session.token, session.expiresAt);
  res.json({
    user: publicUser(user),
    ...(req.headers['x-elu-mobile'] === '1' ? { session_token: session.token } : {}),
  });
}));

router.post('/auth/logout', wrap(async (req, res) => {
  const authorization = String(req.headers.authorization || '');
  const bearerToken = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : '';
  const token = bearerToken || parseCookiesSafe(req)[process.env.SESSION_COOKIE_NAME || 'elu_session'];
  await mutate(() => destroySession(token));
  clearSessionCookie(res);
  res.json({ ok: true });
}));

router.get('/auth/me', wrap(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: publicUser(req.user), notifications_unread: listNotifications(req.user.id).unread });
}));

router.patch('/auth/me', requireAuth, wrap(async (req, res) => {
  const patch = {};
  if (req.body?.name !== undefined) patch.name = str(req.body.name, { field: 'name', max: 80, required: true });
  if (req.body?.phone !== undefined) patch.phone = str(req.body.phone || '', { field: 'phone', max: 40 });
  if (req.body?.locale !== undefined) patch.locale = oneOf(req.body.locale, ['en', 'ar', 'fr', 'es'], 'locale');
  if (req.body?.currency !== undefined) patch.currency = oneOf(req.body.currency, ['EUR', 'MAD', 'USD'], 'currency');
  await mutate((store) => {
    const target = store.users.find((u) => u.id === req.user.id);
    Object.assign(target, patch, { updated_at: now() });
  });
  res.json({ user: publicUser(db().users.find((u) => u.id === req.user.id)) });
}));

router.post('/auth/password', requireAuth, wrap(async (req, res) => {
  rateLimit({ key: `pw:${req.user.id}`, limit: 8, windowMs: 30 * 60_000 });
  const current = String(req.body?.current_password || '');
  if (!verifyPassword(current, req.user.password_hash)) throw bad('Current password is incorrect.', 'invalid_credentials');
  const next = validatePassword(req.body?.new_password, 'new_password');
  await mutate((store) => {
    const target = store.users.find((u) => u.id === req.user.id);
    target.password_hash = hashPassword(next);
    target.updated_at = now();
  });
  res.json({ ok: true });
}));

// ---------------- customer account ----------------

router.get('/me/orders', requireAuth, wrap(async (req, res) => {
  res.json({ orders: listUserOrders(req.user.id) });
}));

router.get('/me/orders/:code', requireAuth, wrap(async (req, res) => {
  res.json({ order: getUserOrder(req.user.id, req.params.code) });
}));

router.get('/me/notifications', requireAuth, wrap(async (req, res) => {
  const { items, unread } = listNotifications(req.user.id);
  res.json({ notifications: items, unread });
}));

router.post('/me/notifications/read', requireAuth, wrap(async (req, res) => {
  const result = await mutate((store) => {
    let changed = 0;
    const id = req.body?.id;
    for (const n of store.notifications) {
      if (n.user_id === req.user.id && (!id || n.id === id) && !n.read) {
        n.read = true;
        n.read_at = now();
        changed += 1;
      }
    }
    return {
      changed,
      unread: store.notifications.filter((n) => n.user_id === req.user.id && !n.read).length,
    };
  });
  res.json(result);
}));

router.get('/me/coupons', requireAuth, wrap(async (req, res) => {
  const user = req.user;
  const coupons = db().coupons
    .filter((c) => (c.is_active !== false && c.active !== false) && (!c.expires_at || new Date(c.expires_at) > new Date()))
    .filter((c) => !c.vip_only || (user.vip_level_id && (!c.vip_level_id || c.vip_level_id === user.vip_level_id)))
    .map((c) => ({ code: c.code, type: c.type, value: c.value, min_subtotal_cents: c.min_subtotal_cents, vip_only: Boolean(c.vip_only), expires_at: c.expires_at }));
  res.json({ coupons, vip_level_id: user.vip_level_id, vip_levels: db().settings.vipLevels });
}));

router.post('/products/:slug/reviews', requireAuth, wrap(async (req, res) => {
  rateLimit({ key: `review:${req.user.id}`, limit: 10, windowMs: 60 * 60_000 });
  const result = await createReview({ user: req.user, productSlug: req.params.slug, rating: req.body?.rating, body: req.body?.body });
  res.status(201).json(result);
}));

// ---------------- ELU AI CUSTOMER ----------------

router.post('/ai/customer', wrap(async (req, res) => {
  rateLimit({ key: `ai:${ip(req)}`, limit: 40, windowMs: 10 * 60_000 });
  const result = await customerAnswer({ messages: req.body?.messages, locale: req.body?.locale || 'en' });
  res.json(result);
}));

// ---------------- admin ----------------

const admin = Router();
admin.use(requireAdmin);

admin.get('/stats', wrap(async (_req, res) => {
  res.json({ ...adminStats(), ai: aiStatus(), catalog: providerStatus() });
}));

admin.get('/orders', wrap(async (req, res) => {
  res.json(listOrders({ status: req.query.status, payment_status: req.query.payment_status, q: req.query.q, limit: Number(req.query.limit) || 100 }));
}));

admin.get('/orders/:code', wrap(async (req, res) => {
  const order = db().orders.find((o) => o.code === String(req.params.code || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  res.json({ order: publicOrder(order), delivery_log: order.delivery || [], internal: { payment_note: order.payment_note, cancel_reason: order.cancel_reason || null, coupon: order.coupon, vip: order.vip } });
}));

admin.post('/orders/:code/verify', wrap(async (req, res) => {
  const result = await verifyPayment(req.params.code, { adminId: req.user.id, source: 'admin', providerRef: req.body?.provider_ref || null, paymentNote: str(req.body?.payment_note || '', { field: 'payment_note', max: 500 }) });
  res.json(result);
}));

admin.post('/orders/:code/reject', wrap(async (req, res) => {
  res.json(await rejectPayment(req.params.code, { adminId: req.user.id, reason: str(req.body?.reason || '', { field: 'reason', max: 400 }) }));
}));

admin.post('/orders/:code/deliver', wrap(async (req, res) => {
  res.json(await deliverOrderItem(req.params.code, req.body?.item_index, req.body?.content, req.user.id));
}));

admin.post('/orders/:code/status', wrap(async (req, res) => {
  res.json(await setOrderStatus(req.params.code, req.body?.status, req.user.id));
}));

admin.post('/orders/:code/cancel', wrap(async (req, res) => {
  res.json(await cancelOrder(req.params.code, { admin: true, reason: str(req.body?.reason || '', { field: 'reason', max: 300 }) }));
}));

admin.get('/products', wrap(async (req, res) => {
  res.json(listProducts({ category: req.query.category, q: req.query.q, sort: req.query.sort || 'newest', limit: 500 }, { admin: true }));
}));

admin.post('/products', wrap(async (req, res) => {
  res.status(201).json(await createProduct(req.body || {}));
}));

admin.put('/products/:id', wrap(async (req, res) => {
  res.json(await updateProduct(req.params.id, req.body || {}));
}));

admin.delete('/products/:id', wrap(async (req, res) => {
  res.json(await deleteProduct(req.params.id));
}));

admin.get('/categories', wrap(async (_req, res) => {
  res.json({ categories: listCategories({ includeInactive: true }) });
}));

admin.post('/categories', wrap(async (req, res) => {
  res.status(201).json(await createCategory(req.body || {}));
}));

admin.put('/categories/:id', wrap(async (req, res) => {
  res.json(await updateCategory(req.params.id, req.body || {}));
}));

admin.delete('/categories/:id', wrap(async (req, res) => {
  res.json(await deleteCategory(req.params.id));
}));

admin.get('/coupons', wrap(async (_req, res) => {
  const coupons = db().coupons.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((c) => ({ ...c, is_active: c.is_active !== false && c.active !== false }));
  res.json({ coupons });
}));

admin.post('/coupons', wrap(async (req, res) => {
  const code = str(req.body?.code, { field: 'code', max: 40, required: true }).toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw bad('Coupon code may only contain letters, numbers, - and _ (3-40 chars).', 'validation');
  if (db().coupons.some((c) => c.code === code)) throw bad('A coupon with this code already exists.', 'coupon_exists');
  const type = oneOf(req.body?.type || 'percent', ['percent', 'fixed'], 'type');
  const value = Number(req.body?.value);
  if (!Number.isFinite(value) || value <= 0) throw bad('Coupon value must be a positive number.', 'validation');
  if (type === 'percent' && value > 100) throw bad('Percent value cannot exceed 100.', 'validation');
  const coupon = {
    id: uid('cpn'), code, type, value: Math.round(value),
    min_subtotal_cents: Math.max(0, Math.round(Number(req.body?.min_subtotal_cents) || 0)),
    max_uses: Math.max(0, Math.round(Number(req.body?.max_uses) || 0)),
    uses: 0,
    expires_at: req.body?.expires_at ? str(req.body.expires_at, { field: 'expires_at', max: 40 }) : null,
    is_active: true,
    vip_only: bool(req.body?.vip_only, false),
    vip_level_id: req.body?.vip_level_id ? str(req.body.vip_level_id, { field: 'vip_level_id', max: 40 }) : null,
    created_by: req.user.id, created_at: now(), updated_at: now(),
  };
  if (coupon.vip_only && !coupon.vip_level_id) throw bad('Choose a VIP level for VIP-only coupons.', 'validation');
  await mutate((store) => { store.coupons.push(coupon); });
  res.status(201).json({ coupon });
}));

admin.put('/coupons/:id', wrap(async (req, res) => {
  const coupon = db().coupons.find((c) => c.id === req.params.id || c.code === req.params.id);
  if (!coupon) throw notFound('Coupon not found');
  const patch = {};
  if (req.body?.is_active !== undefined) patch.is_active = bool(req.body.is_active, true);
  if (req.body?.max_uses !== undefined) patch.max_uses = Math.max(0, Math.round(Number(req.body.max_uses) || 0));
  if (req.body?.expires_at !== undefined) patch.expires_at = req.body.expires_at ? str(req.body.expires_at, { max: 40 }) : null;
  if (req.body?.min_subtotal_cents !== undefined) patch.min_subtotal_cents = Math.max(0, Math.round(Number(req.body.min_subtotal_cents) || 0));
  await mutate((store) => {
    const target = store.coupons.find((c) => c.id === coupon.id);
    Object.assign(target, patch, { updated_at: now() });
    target.active = target.is_active;
  });
  res.json({ coupon: db().coupons.find((c) => c.id === coupon.id) });
}));

admin.delete('/coupons/:id', wrap(async (req, res) => {
  const coupon = db().coupons.find((c) => c.id === req.params.id || c.code === req.params.id);
  if (!coupon) throw notFound('Coupon not found');
  await mutate((store) => { store.coupons = store.coupons.filter((c) => c.id !== coupon.id); });
  res.json({ deleted: true, id: coupon.id });
}));

admin.get('/reviews', wrap(async (req, res) => {
  const reviews = db().reviews.filter((r) => !req.query.status || r.status === req.query.status).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  res.json({ reviews });
}));

admin.put('/reviews/:id', wrap(async (req, res) => {
  res.json(await moderateReview(req.params.id, oneOf(req.body?.status, ['approved', 'pending', 'rejected', 'delete'], 'status')));
}));

admin.get('/customers', wrap(async (req, res) => {
  const q = String(req.query.q || '').toLowerCase();
  const customers = db().users
    .filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q))
    .map((u) => {
      const orders = db().orders.filter((o) => o.user_id === u.id);
      const paid = orders.filter((o) => o.payment_status === 'verified').reduce((s, o) => s + o.total_cents, 0);
      return { ...publicUser(u), orders: orders.length, verified_orders: orders.filter((o) => o.payment_status === 'verified').length, total_spent_cents: paid };
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  res.json({ customers, vip_levels: db().settings.vipLevels });
}));

admin.put('/customers/:id', wrap(async (req, res) => {
  const user = db().users.find((u) => u.id === req.params.id);
  if (!user) throw notFound('Customer not found');
  const levelId = req.body?.vip_level_id === null || req.body?.vip_level_id === '' ? null : str(req.body?.vip_level_id, { field: 'vip_level_id', max: 40 });
  if (levelId && !(db().settings.vipLevels || []).some((l) => l.id === levelId)) throw bad('Unknown VIP level.', 'validation');
  await mutate((store) => {
    const target = store.users.find((u) => u.id === user.id);
    target.vip_level_id = levelId;
    target.updated_at = now();
    if (levelId) {
      const level = (store.settings.vipLevels || []).find((l) => l.id === levelId);
      store.notifications.push({ id: uid('ntf'), user_id: target.id, type: 'vip_upgrade', title: `You are now ${level.name} VIP`, body: `Enjoy ${level.discount_percent}% off every order.`, data: {}, created_at: now(), read_at: null });
    }
  });
  res.json({ customer: publicUser(db().users.find((u) => u.id === user.id)) });
}));

admin.get('/payments/methods', wrap(async (_req, res) => {
  res.json({ methods: adminPaymentMethods() });
}));

admin.patch('/payments/methods/:key', wrap(async (req, res) => {
  res.json(await updatePaymentMethod(req.params.key, req.body || {}));
}));

admin.get('/payments/transactions', wrap(async (req, res) => {
  res.json(listTransactions({ status: req.query.status, method: req.query.method, limit: Number(req.query.limit) || 200 }));
}));

admin.post('/payments/rates/refresh', wrap(async (_req, res) => {
  const result = await refreshExchangeRates();
  if (!result.ok) throw bad(result.error, 'provider_error');
  res.json(result);
}));

admin.get('/content', wrap(async (_req, res) => {
  const s = db().settings;
  res.json({ brand: s.brand, homepage: s.homepage, store: s.store, currencies: s.currencies, vip_levels: s.vipLevels || [], translations: s.translations || {} });
}));

admin.put('/content', wrap(async (req, res) => {
  const body = req.body || {};
  await mutate((store) => {
    const s = store.settings;
    if (body.brand && typeof body.brand === 'object') {
      if (body.brand.name !== undefined) s.brand.name = str(body.brand.name, { field: 'brand name', max: 60, required: true });
      if (body.brand.slogan !== undefined) s.brand.slogan = str(body.brand.slogan, { field: 'slogan', max: 140, required: true });
      if (body.brand.whatsapp !== undefined) {
        const wa = str(body.brand.whatsapp, { field: 'whatsapp', max: 30, required: true }).replace(/[^\d+]/g, '');
        if (!/^\+?\d{8,16}$/.test(wa)) throw bad('WhatsApp number must contain 8-16 digits.', 'validation');
        s.brand.whatsapp = wa;
      }
      if (body.brand.whatsappDisplay !== undefined) s.brand.whatsappDisplay = str(body.brand.whatsappDisplay, { field: 'whatsappDisplay', max: 30, required: true });
      if (body.brand.email !== undefined) s.brand.email = parseEmail(body.brand.email);
    }
    if (body.homepage && typeof body.homepage === 'object') {
      for (const field of ['heroTitle_i18n', 'heroSubtitle_i18n', 'promoBanner_i18n', 'featuredTitle_i18n']) {
        if (body.homepage[field] !== undefined) s.homepage[field] = i18n(body.homepage[field], { field, max: 400 });
      }
      if (Array.isArray(body.homepage.sections)) {
        const allowed = new Set(s.homepage.sections.map((x) => x.id));
        s.homepage.sections = body.homepage.sections
          .filter((x) => x && allowed.has(x.id))
          .map((x) => ({ id: x.id, type: x.type, enabled: Boolean(x.enabled) }));
      }
    }
    if (body.store && typeof body.store === 'object') {
      for (const field of ['deliveryInfo_i18n', 'policies_i18n', 'paymentVerifyNote_i18n']) {
        if (body.store[field] !== undefined) s.store[field] = i18n(body.store[field], { field, max: 1500 });
      }
    }
    if (body.currencies && typeof body.currencies === 'object') {
      if (Array.isArray(body.currencies.supported)) {
        const supported = body.currencies.supported.filter((c) => ['EUR', 'MAD', 'USD'].includes(c));
        if (!supported.includes('EUR')) throw bad('EUR must remain a supported currency.', 'validation');
        s.currencies.supported = [...new Set(supported)];
      }
      if (body.currencies.rates && typeof body.currencies.rates === 'object') {
        for (const code of ['EUR', 'MAD', 'USD']) {
          if (body.currencies.rates[code] !== undefined) {
            const rate = Number(body.currencies.rates[code]);
            if (!Number.isFinite(rate) || rate <= 0) throw bad(`Rate for ${code} must be a positive number.`, 'validation');
            s.currencies.rates[code] = code === 'EUR' ? 1 : rate;
          }
        }
        s.currencies.ratesSource = 'manual (configured in Admin → Settings)';
        s.currencies.ratesUpdatedAt = now();
      }
      if (body.currencies.autoUpdate !== undefined) s.currencies.autoUpdate = Boolean(body.currencies.autoUpdate);
    }
    if (Array.isArray(body.vip_levels)) {
      s.vipLevels = body.vip_levels.slice(0, 6).map((v, i) => {
        const id = str(v?.id || `level_${i + 1}`, { field: 'vip id', max: 40 }).replace(/[^a-z0-9_-]/gi, '');
        const discount = Math.min(90, Math.max(0, Number(v?.discount_percent) || 0));
        const min = Math.max(0, Math.round(Number(v?.min_spend_cents) || 0));
        return { id, name: str(v?.name || `Level ${i + 1}`, { field: 'vip name', max: 40 }), discount_percent: discount, min_spend_cents: min, benefits: i18n(v?.benefits ?? '', { field: 'benefits', max: 400 }) };
      });
    }
  });
  const s = db().settings;
  res.json({ brand: s.brand, homepage: s.homepage, store: s.store, currencies: s.currencies, vip_levels: s.vipLevels || [] });
}));

admin.get('/catalog/sync-status', wrap(async (_req, res) => {
  res.json({ catalog: providerStatus().catalog, supabase: supabaseStatus() });
}));

admin.post('/catalog/sync', wrap(async (_req, res) => {
  const result = await syncCatalogFromSupabase();
  res.json(result);
}));

admin.get('/ai/status', wrap(async (_req, res) => {
  res.json(aiStatus());
}));

admin.post('/ai', wrap(async (req, res) => {
  rateLimit({ key: `adminai:${req.user.id}`, limit: 60, windowMs: 10 * 60_000 });
  const result = await adminAnswer({ messages: req.body?.messages, locale: req.body?.locale || 'en', confirm: req.body?.confirm || null, admin: req.user });
  res.json(result);
}));

router.use('/admin', admin);

function parseCookiesSafe(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return null;
    return [part.slice(0, idx).trim(), decodeURIComponent(part.slice(idx + 1).trim())];
  }).filter(Boolean));
}

export default router;
