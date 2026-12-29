// ELU PAYMENT CENTER — provider status, Stripe Checkout, PayPal Orders, Binance Pay, rates.
import crypto from 'node:crypto';
import { db, mutate, now, uid } from './db.js';
import { bad, notFound, str, bool, oneOf, i18n } from './util.js';
import { verifyPayment } from './orders.js';

const env = () => process.env;

export function providerRequirements(method) {
  const p = method.provider || 'manual';
  const e = env();
  const requirements = [];
  if (p === 'stripe') requirements.push({ envs: ['STRIPE_SECRET_KEY'], webhook: ['STRIPE_WEBHOOK_SECRET'] });
  if (p === 'paypal') {
    if (method.mode === 'api') requirements.push({ envs: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'] });
  }
  if (p === 'binance_pay') requirements.push({ envs: ['BINANCE_PAY_API_KEY', 'BINANCE_PAY_SECRET_KEY'] });
  if (['wallet', 'crypto'].includes(p)) requirements.push({ envs: ['wallet address in payment method config'] });
  return requirements;
}

/** Computes whether a payment method is really operational right now. */
export function methodStatus(method) {
  const e = env();
  let configured = false;
  let missingEnv = [];
  if (method.provider === 'stripe') {
    configured = Boolean(e.STRIPE_SECRET_KEY);
    if (!configured) missingEnv = ['STRIPE_SECRET_KEY'];
  } else if (method.provider === 'paypal' && method.mode === 'api') {
    configured = Boolean(e.PAYPAL_CLIENT_ID && e.PAYPAL_CLIENT_SECRET);
    missingEnv = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'].filter((k) => !e[k]);
  } else if (method.provider === 'binance_pay') {
    configured = Boolean(e.BINANCE_PAY_API_KEY && e.BINANCE_PAY_SECRET_KEY);
    missingEnv = ['BINANCE_PAY_API_KEY', 'BINANCE_PAY_SECRET_KEY'].filter((k) => !e[k]);
  } else if (method.config && method.config.wallet_address !== undefined) {
    configured = Boolean(String(method.config.wallet_address || '').trim());
    if (!configured) missingEnv = ['wallet address (Admin → Payments)'];
  } else {
    // Manual methods (card reference, bank transfer, cash wallets, PayPal personal account, etc.)
    configured = method.config?.requires_wallet ? Boolean(String(method.config.wallet_address || '').trim()) : true;
    if (!configured) missingEnv = ['wallet address (Admin → Payments)'];
  }
  return {
    configured,
    missingEnv,
    integration: method.mode === 'api' ? 'api' : 'manual',
  };
}

export function adminPaymentMethods() {
  return db().paymentMethods
    .slice()
    .sort((a, b) => ({ moroccan: 1, international: 2, digital: 3 }[a.group] || 9) - ({ moroccan: 1, international: 2, digital: 3 }[b.group] || 9) || (a.sort || 0) - (b.sort || 0))
    .map((m) => {
      const status = methodStatus(m);
      return {
        key: m.key,
        group: m.group,
        name_i18n: m.name_i18n,
        provider: m.provider,
        mode: m.mode,
        enabled: Boolean(m.enabled),
        available: Boolean(m.enabled) && status.configured,
        configured: status.configured,
        missing_env: status.missingEnv,
        integration: status.integration,
        sort: m.sort,
        instructions_i18n: m.instructions_i18n,
        reference_label_i18n: m.reference_label_i18n || null,
        account: m.account || m.config?.account || null,
        account_type: m.config?.accountType || null,
        config: m.config || {},
      };
    });
}

/** Public list: only enabled AND actually configured methods. */
export function publicPaymentMethods() {
  return adminPaymentMethods()
    .filter((m) => m.available)
    .map(({ config, ...rest }) => ({
      ...rest,
      wallet_address: config.wallet_address || null,
    }));
}

export async function updatePaymentMethod(key, body) {
  const method = db().paymentMethods.find((m) => m.key === key);
  if (!method) throw notFound('Payment method not found');
  const patch = {};
  if (body.enabled !== undefined) patch.enabled = bool(body.enabled, method.enabled);
  if (body.sort !== undefined) patch.sort = Number(body.sort) || 0;
  if (body.name_i18n !== undefined) patch.name_i18n = i18n(body.name_i18n, { field: 'name_i18n', max: 120 });
  if (body.instructions_i18n !== undefined) patch.instructions_i18n = i18n(body.instructions_i18n, { field: 'instructions_i18n', max: 2000 });
  if (body.account !== undefined) patch.account = str(body.account || '', { field: 'account', max: 200 });
  if (body.mode !== undefined) {
    if (method.provider === 'paypal') patch.mode = oneOf(body.mode, ['manual', 'api'], 'mode');
    else if (body.mode !== method.mode) throw bad(`mode for ${key} is fixed to "${method.mode}"`, 'validation');
  }
  if (body.config !== undefined && typeof body.config === 'object') {
    const config = { ...method.config };
    if (body.config.wallet_address !== undefined) config.wallet_address = str(body.config.wallet_address || '', { field: 'wallet_address', max: 200 });
    if (body.config.account !== undefined) config.account = str(body.config.account || '', { field: 'account', max: 200 });
    if (body.config.accountType !== undefined) config.accountType = str(body.config.accountType || '', { field: 'accountType', max: 60 });
    patch.config = config;
  }
  await mutate((store) => {
    const target = store.paymentMethods.find((m) => m.key === key);
    Object.assign(target, patch);
    if (patch.account !== undefined) target.config = { ...target.config, account: patch.account };
    target.updated_at = now();
  });
  const updated = db().paymentMethods.find((m) => m.key === key);
  const status = methodStatus(updated);
  if (updated.enabled && !status.configured) {
    throw bad(`Cannot enable ${key}: missing ${status.missingEnv.join(', ')}.`, 'provider_not_configured');
  }
  return { method: adminPaymentMethods().find((m) => m.key === key) };
}

// ---------------- Stripe ----------------

const STRIPE_API = 'https://api.stripe.com/v1';

async function stripeRequest(path, { method = 'POST', params, idempotencyKey } = {}) {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) throw bad('Stripe is not configured (STRIPE_SECRET_KEY missing).', 'provider_not_configured');
  const body = params ? new URLSearchParams(flattenParams(params)) : undefined;
  const res = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new (await import('./util.js')).HttpError(502, data?.error?.message || `Stripe error (${res.status})`, 'provider_error');
  return data;
}

function flattenParams(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (typeof v === 'object' && !Array.isArray(v)) flattenParams(v, key, out);
    else if (Array.isArray(v)) v.forEach((item, i) => {
      if (typeof item === 'object') flattenParams(item, `${key}[${i}]`, out);
      else out[`${key}[${i}]`] = String(item);
    });
    else out[key] = String(v);
  }
  return out;
}

/** Creates a hosted Stripe Checkout Session for an order. Real provider call; never fakes success. */
export async function createStripeCheckout({ orderCode, origin, locale = 'en' }) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.payment_status === 'verified') throw bad('This order is already paid.', 'already_paid');
  if (order.payment_method !== 'stripe') throw bad('This order is not set to Stripe.', 'validation');
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) throw bad('A valid store URL is required for Stripe redirect.', 'validation');
  const session = await stripeRequest('/checkout/sessions', {
    idempotencyKey: `elu_${order.code}`,
    params: {
      mode: 'payment',
      client_reference_id: order.code,
      customer_email: order.customer.email,
      success_url: `${base}/track?code=${order.code}&stripe=success`,
      cancel_url: `${base}/track?code=${order.code}&stripe=cancel`,
      locale: { en: 'en', ar: 'ar', fr: 'fr', es: 'es' }[locale] || 'auto',
      metadata: { order_code: order.code },
      line_items: order.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: 'eur',
          unit_amount: item.price_cents,
          product_data: { name: item.name_i18n?.en || item.slug, metadata: { sku: item.sku || '' } },
        },
      })),
      ...(order.discount_cents > 0 ? { discounts: [{ coupon: 'auto' }] } : {}),
    },
  }).catch(async (err) => {
    // Simplest robust path if discount expansion is not supported: retry without coupon line adjustments
    if (order.discount_cents > 0 && /coupon|discount/i.test(err.message)) return null;
    throw err;
  });
  if (!session) {
    throw bad('Orders with coupon/VIP discounts cannot use the automatic Stripe checkout yet. Please choose another payment method or contact support on WhatsApp.', 'stripe_discount_unsupported');
  }
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_ref = session.id;
    target.updated_at = now();
  });
  return { url: session.url, session_id: session.id };
}

export function verifyStripeSignature(rawBody, signatureHeader) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'STRIPE_WEBHOOK_SECRET not configured' };
  const parts = String(signatureHeader || '').split(',').reduce((acc, kv) => {
    const [k, v] = kv.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});
  if (!parts.t || !parts.v1) return { ok: false, reason: 'Malformed Stripe signature header' };
  const payload = `${parts.t}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'Invalid Stripe signature' };
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return { ok: false, reason: 'Stripe signature timestamp too old' };
  return { ok: true };
}

export async function handleStripeEvent(event) {
  if (!event || typeof event !== 'object') throw bad('Invalid Stripe event', 'validation');
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    if (session.payment_status !== 'paid') return { handled: false, reason: `payment_status=${session.payment_status}` };
    const code = session.client_reference_id || session.metadata?.order_code;
    if (!code) return { handled: false, reason: 'no order code in session' };
    const order = db().orders.find((o) => o.code === code);
    if (!order) return { handled: false, reason: 'order not found' };
    if (order.payment_method !== 'stripe') return { handled: false, reason: 'order is not a Stripe order' };
    const result = await verifyPayment(code, { source: 'stripe_webhook', providerRef: session.id, paymentNote: `Stripe Checkout ${session.id}` });
    return { handled: true, order_code: code, delivered_items: result.delivered_items };
  }
  return { handled: false, reason: `ignored event ${event.type}` };
}

// ---------------- PayPal ----------------

function paypalBase() {
  if (env().PAYPAL_API_BASE) return env().PAYPAL_API_BASE.replace(/\/+$/, '');
  return env().PAYPAL_MODE === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

async function paypalToken() {
  const id = env().PAYPAL_CLIENT_ID;
  const secret = env().PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw bad('PayPal API is not configured (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET missing).', 'provider_not_configured');
  const res = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new (await import('./util.js')).HttpError(502, data.error_description || `PayPal auth failed (${res.status})`, 'provider_error');
  return data.access_token;
}

export async function createPaypalOrder({ orderCode, origin }) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.payment_status === 'verified') throw bad('This order is already paid.', 'already_paid');
  if (order.payment_method !== 'paypal') throw bad('This order is not set to PayPal.', 'validation');
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) throw bad('A valid store URL is required for PayPal redirect.', 'validation');
  const token = await paypalToken();
  const amount = (order.total_cents / 100).toFixed(2);
  const res = await fetch(`${paypalBase()}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `elu-${order.code}` },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: order.code,
        custom_id: order.code,
        description: `ELU_XEE STORE order ${order.code}`,
        amount: { currency_code: 'EUR', value: amount },
      }],
      application_context: {
        brand_name: 'ELU_XEE STORE',
        user_action: 'PAY_NOW',
        return_url: `${base}/track?code=${order.code}&paypal=return`,
        cancel_url: `${base}/track?code=${order.code}&paypal=cancel`,
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new (await import('./util.js')).HttpError(502, data.message || data.details?.[0]?.description || `PayPal error (${res.status})`, 'provider_error');
  const approve = (data.links || []).find((l) => l.rel === 'approve' || l.rel === 'payer-action');
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_ref = data.id;
    target.paypal_order_id = data.id;
    target.updated_at = now();
  });
  return { paypal_order_id: data.id, url: approve?.href || null };
}

export async function capturePaypalOrder({ orderCode, paypalOrderId }) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.payment_method !== 'paypal') throw bad('This order is not set to PayPal.', 'validation');
  if (order.payment_status === 'verified') return { already_verified: true, order: { code: order.code } };
  const token = await paypalToken();
  const expected = order.paypal_order_id || order.payment_ref;
  if (!expected || expected !== paypalOrderId) throw bad('PayPal order id does not match this order.', 'validation');
  const res = await fetch(`${paypalBase()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `capture-${order.code}` },
    body: '{}',
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new (await import('./util.js')).HttpError(502, data.message || data.details?.[0]?.description || `PayPal capture failed (${res.status})`, 'provider_error');
  if (data.status !== 'COMPLETED') throw bad(`PayPal payment not completed (status: ${data.status || 'unknown'}).`, 'payment_incomplete');
  const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
  const expectedAmount = (order.total_cents / 100).toFixed(2);
  if (capture && Number(capture.amount?.value) !== Number(expectedAmount)) {
    throw bad('PayPal captured amount does not match the order total.', 'amount_mismatch');
  }
  const result = await verifyPayment(order.code, { source: 'paypal_capture', providerRef: capture?.id || paypalOrderId, paymentNote: `PayPal capture ${capture?.id || paypalOrderId}` });
  return { already_verified: false, order: result.order, delivered_items: result.delivered_items };
}

// ---------------- Binance Pay ----------------

export async function createBinanceOrder({ orderCode }) {
  const e = env();
  if (!e.BINANCE_PAY_API_KEY || !e.BINANCE_PAY_SECRET_KEY) throw bad('Binance Pay is not configured.', 'provider_not_configured');
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  const nonce = crypto.randomBytes(16).toString('hex').slice(0, 32);
  const timestamp = Date.now();
  const body = JSON.stringify({
    env: { terminalType: 'WEB' },
    merchantTradeNo: `${order.code}-${timestamp}`.slice(0, 32),
    orderAmount: Number((order.total_cents / 100).toFixed(2)),
    currency: 'EUR',
    goods: { goodsType: '02', goodsCategory: 'Z000', referenceGoodsId: order.code, goodsName: 'ELU_XEE STORE digital order' },
  });
  const payload = `${timestamp}\n${nonce}\n${body}\n`;
  const signature = crypto.createHmac('sha512', e.BINANCE_PAY_SECRET_KEY).update(payload).digest('base64').toUpperCase();
  const res = await fetch('https://bpay.binanceapi.com/binancepay/openapi/v3/order', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'BinancePay-Timestamp': String(timestamp), 'BinancePay-Nonce': nonce, 'BinancePay-Certificate-SN': e.BINANCE_PAY_API_KEY, 'BinancePay-Signature': signature },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'SUCCESS') throw new (await import('./util.js')).HttpError(502, data.errorMessage || `Binance Pay error (${res.status})`, 'provider_error');
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_ref = data.data?.prepayId || data.data?.merchantTradeNo || null;
    target.updated_at = now();
  });
  return { prepay_id: data.data?.prepayId, checkout_url: data.data?.checkoutUrl, qrcode: data.data?.qrcodeLink, deeplink: data.data?.deeplink };
}

// ---------------- exchange rates ----------------

export async function refreshExchangeRates() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/EUR', { signal: AbortSignal.timeout(10000) });
    const data = await res.json();
    if (!res.ok || !data.rates) throw new Error(`rate provider responded ${res.status}`);
    const rates = { EUR: 1 };
    for (const code of ['MAD', 'USD']) {
      if (Number.isFinite(Number(data.rates[code]))) rates[code] = Number(Number(data.rates[code]).toFixed(4));
    }
    await mutate((store) => {
      store.settings.currencies.rates = rates;
      store.settings.currencies.ratesUpdatedAt = now();
      store.settings.currencies.ratesSource = `open.er-api.com (${data.time_last_update_utc || 'live'})`;
    });
    return { ok: true, rates, source: db().settings.currencies.ratesSource };
  } catch (err) {
    return { ok: false, error: `Could not fetch live exchange rates: ${err.message}. Existing manual rates were kept.` };
  }
}

// ---------------- transactions / reports ----------------

export function listTransactions({ status, method, limit = 200 } = {}) {
  let items = db().transactions.slice();
  if (status) items = items.filter((t) => t.status === status);
  if (method) items = items.filter((t) => t.method === method);
  items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const verified = items.filter((t) => t.status === 'verified');
  return {
    total: items.length,
    totals: {
      verified_count: verified.length,
      verified_amount_cents: verified.reduce((s, t) => s + t.amount_cents, 0),
      pending_count: items.filter((t) => t.status === 'pending_verification').length,
      failed_count: items.filter((t) => t.status === 'failed').length,
    },
    items: items.slice(0, limit),
  };
}

export { uid };
