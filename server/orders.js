// Orders, cart pricing, coupons, digital delivery, notifications and analytics.
import { db, mutate, uid, now } from './db.js';
import { bad, notFound, forbidden, str, int, email as parseEmail, bool, oneOf } from './util.js';

export const ORDER_STATUSES = ['pending_payment', 'paid', 'delivered', 'cancelled'];
export const PAYMENT_STATUSES = ['awaiting', 'pending_verification', 'verified', 'failed'];

const normalizeItems = (items) => {
  if (!Array.isArray(items) || !items.length) throw bad('Your cart is empty.', 'empty_cart');
  if (items.length > 30) throw bad('Too many different items in one order (max 30).', 'validation');
  return items.map((item) => {
    const key = str(item.product_id || item.slug, { field: 'product_id', required: true, max: 120 });
    const quantity = int(item.quantity ?? 1, { min: 1, max: 50, field: 'quantity' });
    return { key, quantity };
  });
};

const findProduct = (key) => db().products.find((p) => p.id === key || p.slug === key);

function resolveCoupon(code, subtotal, user) {
  if (!code) return null;
  const normalized = str(code, { max: 40, field: 'coupon' }).toUpperCase();
  const coupon = db().coupons.find((c) => c.code === normalized);
  if (!coupon || !coupon.is_active) throw bad('This coupon code is not valid.', 'coupon_invalid');
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) throw bad('This coupon has expired.', 'coupon_expired');
  if (coupon.max_uses > 0 && coupon.uses >= coupon.max_uses) throw bad('This coupon has reached its usage limit.', 'coupon_exhausted');
  if (coupon.min_subtotal_cents && subtotal < coupon.min_subtotal_cents) throw bad(`This coupon requires a minimum order of ${(coupon.min_subtotal_cents / 100).toFixed(2)} EUR.`, 'coupon_minimum');
  if (coupon.vip_only) {
    if (!user) throw bad('This coupon is reserved for VIP customers.', 'coupon_vip');
    if (!user.vip_level_id) throw bad('This coupon is reserved for VIP customers.', 'coupon_vip');
    if (coupon.vip_level_id && user.vip_level_id !== coupon.vip_level_id) throw bad('This coupon is reserved for a different VIP level.', 'coupon_vip');
  }
  const raw = coupon.type === 'percent'
    ? Math.round((subtotal * Math.min(100, Math.max(0, coupon.value))) / 100)
    : Math.min(subtotal, Math.max(0, Math.round(coupon.value)));
  return { coupon, discount_cents: raw };
}

function resolveVipDiscount(subtotalAfterCoupon, user) {
  if (!user || !user.vip_level_id) return null;
  const level = (db().settings.vipLevels || []).find((l) => l.id === user.vip_level_id);
  if (!level || !level.discount_percent) return null;
  return { level, discount_cents: Math.round((subtotalAfterCoupon * level.discount_percent) / 100) };
}

/** Prices a cart from live product data. Never trusts client prices. */
export function quoteCart(rawItems, { couponCode, user } = {}) {
  const items = normalizeItems(rawItems);
  const store = db();
  const lines = [];
  let subtotal = 0;

  for (const { key, quantity } of items) {
    const product = findProduct(key);
    if (!product || !product.is_active) throw bad('One of the products in your cart is no longer available.', 'product_unavailable');
    if (product.track_inventory && product.stock_quantity < quantity) {
      throw bad(`"${product.name_i18n?.en || product.slug}" only has ${product.stock_quantity} unit(s) in stock.`, 'insufficient_stock');
    }
    if (product.delivery_method === 'automatic' && (product.delivery_items || []).length < quantity) {
      throw bad(`Automatic delivery codes for "${product.name_i18n?.en || product.slug}" are sold out.`, 'insufficient_stock');
    }
    const lineTotal = product.price_cents * quantity;
    subtotal += lineTotal;
    lines.push({
      product_id: product.id,
      slug: product.slug,
      sku: product.sku,
      name_i18n: product.name_i18n,
      price_cents: product.price_cents,
      quantity,
      line_total_cents: lineTotal,
      delivery_method: product.delivery_method,
      delivery_instructions_i18n: product.delivery_instructions_i18n || null,
      delivered: false,
      delivered_at: null,
    });
  }

  const couponResult = resolveCoupon(couponCode, subtotal, user);
  const couponDiscount = couponResult ? couponResult.discount_cents : 0;
  const vipResult = resolveVipDiscount(Math.max(0, subtotal - couponDiscount), user);
  const vipDiscount = vipResult ? vipResult.discount_cents : 0;
  const total = Math.max(0, subtotal - couponDiscount - vipDiscount);

  return {
    items: lines,
    subtotal_cents: subtotal,
    coupon: couponResult ? { code: couponResult.coupon.code, type: couponResult.coupon.type, value: couponResult.coupon.value, discount_cents: couponDiscount } : null,
    vip: vipResult ? { level_id: vipResult.level.id, name: vipResult.level.name, discount_percent: vipResult.level.discount_percent, discount_cents: vipDiscount } : null,
    total_cents: total,
    currency: 'EUR',
    store,
  };
}

export function publicQuote(quote) {
  const { store, ...rest } = quote;
  return rest;
}

function notify(store, userId, { type, title, body, data }) {
  if (!userId) return null;
  const notification = { id: uid('ntf'), user_id: userId, type, title, body, data: data || null, read: false, created_at: now() };
  store.notifications.push(notification);
  return notification;
}

export async function createOrder({ items, customer, paymentMethod, couponCode, user, note }) {
  const quote = quoteCart(items, { couponCode, user });
  const method = db().paymentMethods.find((m) => m.key === paymentMethod);
  if (!method || !method.enabled) throw bad('This payment method is not available.', 'payment_method_unavailable');
  if (method.mode === 'api' && method.configured === false) {
    throw bad('This payment method is not configured yet. Please choose another method.', 'payment_method_unavailable');
  }

  const cleanCustomer = {
    name: str(customer?.name, { field: 'full name', required: true, max: 100 }),
    email: parseEmail(customer?.email, 'email'),
    phone: str(customer?.phone || '', { field: 'phone', max: 40 }),
    country: str(customer?.country || '', { field: 'country', max: 60 }),
  };
  if (customer?.game_id) cleanCustomer.game_id = str(customer.game_id, { field: 'game ID', max: 80 });
  const orderNote = str(note || '', { field: 'note', max: 800 });

  const stamp = new Date();
  const ymd = `${String(stamp.getUTCFullYear()).slice(2)}${String(stamp.getUTCMonth() + 1).padStart(2, '0')}${String(stamp.getUTCDate()).padStart(2, '0')}`;
  const code = `ELX-${ymd}-${uid().slice(-6).toUpperCase()}`;

  const order = {
    id: uid('ord'),
    code,
    user_id: user ? user.id : null,
    customer: cleanCustomer,
    items: quote.items,
    subtotal_cents: quote.subtotal_cents,
    coupon: quote.coupon,
    vip: quote.vip,
    discount_cents: (quote.coupon?.discount_cents || 0) + (quote.vip?.discount_cents || 0),
    total_cents: quote.total_cents,
    currency: 'EUR',
    payment_method: method.key,
    payment_method_name: method.name_i18n,
    payment_status: 'awaiting',
    payment_ref: null,
    payment_note: null,
    status: 'pending_payment',
    note: orderNote,
    delivery: [],
    created_at: now(),
    updated_at: now(),
  };

  await mutate((store) => {
    store.orders.push(order);
    if (order.user_id) {
      notify(store, order.user_id, {
        type: 'order_created',
        title: `Order ${order.code} created`,
        body: `Complete the payment with ${method.name_i18n?.en || method.key} to receive your digital order.`,
        data: { order_code: order.code },
      });
    }
  });

  return {
    order: publicOrder(order),
    payment: {
      method: method.key,
      mode: method.mode,
      provider: method.provider,
      account: method.account || null,
      instructions_i18n: method.instructions_i18n,
      reference_label: method.reference_label_i18n || null,
    },
  };
}

export function publicOrder(order) {
  return {
    id: order.id,
    code: order.code,
    user_id: order.user_id,
    customer: { name: order.customer.name, email: order.customer.email, phone: order.customer.phone, country: order.customer.country, game_id: order.customer.game_id || null },
    items: order.items.map((i, index) => ({ ...i, index })),
    subtotal_cents: order.subtotal_cents,
    coupon: order.coupon,
    vip: order.vip,
    discount_cents: order.discount_cents,
    total_cents: order.total_cents,
    currency: order.currency,
    payment_method: order.payment_method,
    payment_method_name: order.payment_method_name,
    payment_status: order.payment_status,
    payment_ref: order.payment_ref,
    status: order.status,
    note: order.note,
    delivery: order.delivery || [],
    created_at: order.created_at,
    updated_at: order.updated_at,
    payment_verified_at: order.payment_verified_at || null,
  };
}

export function trackingView(order) {
  const allDelivered = order.items.every((i) => i.delivered);
  return {
    code: order.code,
    status: order.status,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    payment_method_name: order.payment_method_name,
    subtotal_cents: order.subtotal_cents,
    discount_cents: order.discount_cents,
    total_cents: order.total_cents,
    currency: order.currency,
    created_at: order.created_at,
    updated_at: order.updated_at,
    items: order.items.map((i) => ({ name_i18n: i.name_i18n, quantity: i.quantity, line_total_cents: i.line_total_cents, delivery_method: i.delivery_method, delivered: i.delivered, delivered_at: i.delivered_at || null })),
    delivery_ready: order.payment_status === 'verified' && allDelivered,
  };
}

/** Customer submits a manual payment reference for verification. */
export async function submitPaymentRef({ code, email, reference, note }) {
  const cleanEmail = parseEmail(email, 'email');
  const order = db().orders.find((o) => o.code === String(code || '').trim().toUpperCase());
  if (!order || order.customer.email !== cleanEmail && (!order.user_id || db().users.find((u) => u.id === order.user_id)?.email !== cleanEmail)) {
    throw notFound('Order not found for this email address.');
  }
  if (order.payment_status === 'verified') throw bad('This order is already paid and verified.', 'already_paid');
  if (order.status === 'cancelled') throw bad('This order was cancelled.', 'cancelled');
  const ref = str(reference, { field: 'payment reference', required: true, max: 200 });
  const memo = str(note || '', { field: 'note', max: 600 });
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_ref = ref;
    target.payment_note = memo;
    target.payment_status = 'pending_verification';
    target.updated_at = now();
    let tx = store.transactions.find((t) => t.order_id === target.id);
    if (!tx) {
      tx = {
        id: uid('txn'),
        order_id: target.id,
        order_code: target.code,
        user_id: target.user_id,
        customer_email: target.customer.email,
        method: target.payment_method,
        provider: store.paymentMethods.find((m) => m.key === target.payment_method)?.provider || 'manual',
        amount_cents: target.total_cents,
        currency: 'EUR',
        status: 'pending_verification',
        provider_ref: ref,
        created_at: now(),
        updated_at: now(),
      };
      store.transactions.push(tx);
    } else {
      tx.provider_ref = ref;
      tx.status = 'pending_verification';
      tx.updated_at = now();
    }
    if (target.user_id) {
      notify(store, target.user_id, {
        type: 'payment_received',
        title: `Payment reference received for ${target.code}`,
        body: 'Our team will verify your payment shortly. You will be notified once your digital delivery is ready.',
        data: { order_code: target.code },
      });
    }
  });
  return { order: trackingView(db().orders.find((o) => o.id === order.id)) };
}

/** Auto-assigns the highest eligible VIP tier based on total verified spend. */
function applyVipTier(store, userId) {
  if (!userId) return;
  const user = store.users.find((u) => u.id === userId);
  if (!user) return;
  const paid = store.orders.filter((o) => o.user_id === user.id && o.payment_status === 'verified').reduce((sum, o) => sum + o.total_cents, 0);
  const levels = [...(store.settings.vipLevels || [])].sort((a, b) => (a.min_spend_cents || 0) - (b.min_spend_cents || 0));
  let eligible = null;
  for (const level of levels) if (paid >= (level.min_spend_cents || 0)) eligible = level;
  if (eligible && eligible.id !== user.vip_level_id) {
    const rank = (id) => levels.findIndex((l) => l.id === id);
    if (rank(user.vip_level_id) < rank(eligible.id)) {
      user.vip_level_id = eligible.id;
      user.updated_at = now();
      notify(store, user.id, {
        type: 'vip_upgrade',
        title: `You reached ${eligible.name} VIP status`,
        body: `Enjoy ${eligible.discount_percent}% off every future order.`,
        data: { vip_level_id: eligible.id },
      });
    }
  }
}

/** Verifies a payment (admin action or verified payment-provider webhook) and triggers digital delivery. */
export async function verifyPayment(orderCode, { adminId = null, source = 'admin', providerRef = null, paymentNote = '' } = {}) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.status === 'cancelled') throw bad('A cancelled order cannot be verified.', 'cancelled');
  if (order.payment_status === 'verified') {
    return { order: publicOrder(order), already_verified: true, delivered_items: 0 };
  }

  let deliveredNow = 0;
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_status = 'verified';
    target.status = 'paid';
    target.payment_verified_at = now();
    target.payment_verified_by = source === 'admin' ? adminId : source;
    if (providerRef) target.payment_ref = providerRef;
    if (paymentNote) target.payment_note = paymentNote;
    target.updated_at = now();

    let tx = store.transactions.find((t) => t.order_id === target.id);
    if (!tx) {
      tx = {
        id: uid('txn'),
        order_id: target.id,
        order_code: target.code,
        user_id: target.user_id,
        customer_email: target.customer.email,
        method: target.payment_method,
        provider: store.paymentMethods.find((m) => m.key === target.payment_method)?.provider || 'manual',
        amount_cents: target.total_cents,
        currency: 'EUR',
        provider_ref: providerRef || target.payment_ref || null,
        created_at: now(),
      };
      store.transactions.push(tx);
    }
    tx.status = 'verified';
    tx.verified_at = now();
    tx.verified_by = source === 'admin' ? adminId : source;
    tx.updated_at = now();

    // Inventory + coupon usage
    for (const item of target.items) {
      const product = store.products.find((p) => p.id === item.product_id);
      if (!product) continue;
      if (product.track_inventory) {
        product.stock_quantity = Math.max(0, product.stock_quantity - item.quantity);
      }
      if (product.delivery_method === 'automatic' && item.quantity > 1) {
        // Automatic products deliver per-unit codes; expand to the right amount below.
      }
      product.updated_at = now();
    }
    if (target.coupon?.code) {
      const coupon = store.coupons.find((c) => c.code === target.coupon.code);
      if (coupon) { coupon.uses = (coupon.uses || 0) + 1; coupon.updated_at = now(); }
    }

    // Automatic digital delivery
    target.items.forEach((item, index) => {
      if (item.delivered) return;
      const product = store.products.find((p) => p.id === item.product_id);
      if (!product) return;
      if (product.delivery_method === 'automatic') {
        const codes = [];
        for (let n = 0; n < item.quantity; n++) {
          const code = (product.delivery_items || []).shift();
          if (code) codes.push(code);
        }
        if (codes.length) {
          codes.forEach((content, n) => {
            target.delivery.push({
              id: uid('dlv'),
              order_id: target.id,
              order_code: target.code,
              user_id: target.user_id,
              item_index: index,
              product_id: product.id,
              product_slug: product.slug,
              name_i18n: product.name_i18n,
              type: 'access',
              content,
              delivered_at: now(),
              delivered_by: 'automatic',
            });
            deliveredNow += 1;
          });
          if (codes.length >= item.quantity) {
            item.delivered = true;
            item.delivered_at = now();
          } else {
            item.manual_needed = true;
          }
          product.updated_at = now();
        } else {
          item.manual_needed = true;
        }
      } else if (product.delivery_method === 'download') {
        target.delivery.push({
          id: uid('dlv'),
          order_id: target.id,
          order_code: target.code,
          user_id: target.user_id,
          item_index: index,
          product_id: product.id,
          product_slug: product.slug,
          name_i18n: product.name_i18n,
          type: 'download',
          content: product.digital_storage_path || '',
          instructions_i18n: product.delivery_instructions_i18n || null,
          delivered_at: now(),
          delivered_by: 'automatic',
        });
        item.delivered = true;
        item.delivered_at = now();
        deliveredNow += 1;
      }
    });

    const allDelivered = target.items.every((i) => i.delivered);
    target.status = allDelivered ? 'delivered' : 'paid';

    if (target.user_id) {
      notify(store, target.user_id, {
        type: 'payment_verified',
        title: `Payment verified for ${target.code}`,
        body: allDelivered ? 'Your digital order has been delivered. Open your account to view the delivery details.' : 'Your payment is confirmed. Digital items that need manual processing are being prepared.',
        data: { order_code: target.code },
      });
      applyVipTier(store, target.user_id);
    }
  });

  return { order: publicOrder(db().orders.find((o) => o.id === order.id)), already_verified: false, delivered_items: deliveredNow };
}

export async function rejectPayment(orderCode, { adminId, reason = '' } = {}) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.payment_status === 'verified') throw bad('A verified payment cannot be rejected.', 'already_verified');
  const memo = str(reason, { field: 'reason', max: 500 });
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.payment_status = 'failed';
    target.payment_note = memo || 'Payment could not be verified';
    target.updated_at = now();
    const tx = store.transactions.find((t) => t.order_id === target.id);
    if (tx) { tx.status = 'failed'; tx.updated_at = now(); }
    if (target.user_id) {
      notify(store, target.user_id, {
        type: 'payment_failed',
        title: `Payment verification failed for ${target.code}`,
        body: memo || 'Please contact support with your payment reference.',
        data: { order_code: target.code },
      });
    }
  });
  return { order: trackingView(db().orders.find((o) => o.id === order.id)) };
}

/** Admin manually delivers a digital item (manual delivery method). */
export async function deliverOrderItem(orderCode, index, content, adminId) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (order.payment_status !== 'verified') throw bad('Verify the payment before delivering digital items.', 'payment_not_verified');
  const itemIndex = int(index, { min: 0, max: 100, field: 'item_index' });
  if (!order.items[itemIndex]) throw notFound('Order item not found');
  const deliveryContent = str(content, { field: 'delivery content', required: true, max: 2000 });
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    const item = target.items[itemIndex];
    const product = store.products.find((p) => p.id === item.product_id);
    target.delivery.push({
      id: uid('dlv'),
      order_id: target.id,
      order_code: target.code,
      user_id: target.user_id,
      item_index: itemIndex,
      product_id: item.product_id,
      product_slug: item.slug,
      name_i18n: item.name_i18n,
      type: 'manual',
      content: deliveryContent,
      delivered_at: now(),
      delivered_by: adminId,
    });
    item.delivered = true;
    item.delivered_at = now();
    delete item.manual_needed;
    target.updated_at = now();
    const allDelivered = target.items.every((i) => i.delivered);
    target.status = allDelivered ? 'delivered' : 'paid';
    if (target.user_id) {
      notify(store, target.user_id, {
        type: 'delivery_ready',
        title: `Digital delivery ready for ${target.code}`,
        body: allDelivered ? 'Your complete order has been delivered. View the details in your account.' : 'An item of your order has been delivered. The rest is being prepared.',
        data: { order_code: target.code },
      });
    }
    void product;
  });
  return { order: publicOrder(db().orders.find((o) => o.id === order.id)) };
}

export async function setOrderStatus(orderCode, status, adminId) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  oneOf(status, ORDER_STATUSES, 'status');
  if (status === 'delivered') {
    if (order.payment_status !== 'verified') throw bad('Only paid, verified orders can be marked as delivered.', 'payment_not_verified');
    if (!order.items.every((i) => i.delivered)) throw bad('Deliver every item before marking the order as delivered.', 'items_not_delivered');
  }
  if (status === 'paid' && order.payment_status !== 'verified') throw bad('Verify the payment before marking this order as paid.', 'payment_not_verified');
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.status = status;
    target.updated_at = now();
    target.status_updated_by = adminId;
    if (target.user_id) {
      notify(store, target.user_id, {
        type: 'order_status',
        title: `Order ${target.code} is now "${status}"`,
        body: `Your order status changed to ${status}.`,
        data: { order_code: target.code, status },
      });
    }
  });
  return { order: publicOrder(db().orders.find((o) => o.id === order.id)) };
}

export async function cancelOrder(orderCode, { admin = false, user = null, reason = '' } = {}) {
  const order = db().orders.find((o) => o.code === String(orderCode || '').toUpperCase());
  if (!order) throw notFound('Order not found');
  if (!admin) {
    if (!user || order.user_id !== user.id) throw forbidden('You cannot cancel this order.');
    if (order.status !== 'pending_payment') throw bad('Only unpaid orders can be cancelled from your account.', 'cannot_cancel');
  }
  if (order.status === 'delivered') throw bad('Delivered orders cannot be cancelled.', 'cannot_cancel');
  if (order.payment_status === 'verified' && !admin) throw bad('Paid orders must be cancelled by support.', 'cannot_cancel');
  const memo = str(reason, { field: 'reason', max: 400 });
  await mutate((store) => {
    const target = store.orders.find((o) => o.id === order.id);
    target.status = 'cancelled';
    if (memo) target.cancel_reason = memo;
    target.updated_at = now();
    if (target.user_id) {
      notify(store, target.user_id, { type: 'order_cancelled', title: `Order ${target.code} cancelled`, body: memo || 'Your order has been cancelled.', data: { order_code: target.code } });
    }
  });
  return { order: trackingView(db().orders.find((o) => o.id === order.id)) };
}

export function trackOrder(code, emailValue) {
  const cleanEmail = parseEmail(emailValue, 'email');
  const order = db().orders.find((o) => o.code === String(code || '').trim().toUpperCase());
  if (!order) throw notFound('No order found with this order number.');
  const owner = order.user_id ? db().users.find((u) => u.id === order.user_id) : null;
  if (order.customer.email !== cleanEmail && owner?.email !== cleanEmail) throw notFound('No order found with this order number and email.');
  return trackingView(order);
}

export function listUserOrders(userId) {
  return db().orders
    .filter((o) => o.user_id === userId)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((o) => ({ ...publicOrder(o), delivery: o.payment_status === 'verified' || o.status === 'delivered' ? o.delivery : [] }));
}

export function getUserOrder(userId, code) {
  const order = db().orders.find((o) => o.code === String(code || '').toUpperCase());
  if (!order || order.user_id !== userId) throw notFound('Order not found');
  return publicOrder(order);
}

export function listOrders({ status, payment_status, q, limit = 100 } = {}) {
  let items = db().orders.slice();
  if (status) items = items.filter((o) => o.status === status);
  if (payment_status) items = items.filter((o) => o.payment_status === payment_status);
  const needle = String(q || '').trim().toLowerCase();
  if (needle) {
    items = items.filter((o) => [o.code, o.customer.email, o.customer.name, o.payment_ref || ''].join(' ').toLowerCase().includes(needle));
  }
  items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
  return { total: items.length, items: items.slice(0, lim).map(publicOrder) };
}

// ---------------- notifications ----------------

export function listNotifications(userId) {
  return {
    unread: db().notifications.filter((n) => n.user_id === userId && !n.read).length,
    items: db().notifications
      .filter((n) => n.user_id === userId)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 60),
  };
}

export function markNotificationsRead(userId, id) {
  const store = db();
  let changed = 0;
  for (const n of store.notifications) {
    if (n.user_id === userId && (!id || n.id === id) && !n.read) { n.read = true; changed += 1; }
  }
  return { changed, unread: store.notifications.filter((n) => n.user_id === userId && !n.read).length };
}

// ---------------- analytics ----------------

export function adminStats() {
  const store = db();
  const verified = store.orders.filter((o) => o.payment_status === 'verified');
  const revenue = verified.reduce((sum, o) => sum + o.total_cents, 0);
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayOrders = store.orders.filter((o) => new Date(o.created_at) >= todayStart);
  const weekStart = new Date(Date.now() - 7 * 86400_000);
  const newCustomers = store.users.filter((u) => u.role === 'customer' && new Date(u.created_at) >= weekStart);

  const productSales = new Map();
  for (const order of verified) {
    for (const item of order.items) {
      const entry = productSales.get(item.product_id) || { product_id: item.product_id, slug: item.slug, name_i18n: item.name_i18n, units: 0, revenue_cents: 0 };
      entry.units += item.quantity;
      entry.revenue_cents += item.line_total_cents;
      productSales.set(item.product_id, entry);
    }
  }
  const topProducts = [...productSales.values()].sort((a, b) => b.revenue_cents - a.revenue_cents).slice(0, 8);

  const paymentStats = new Map();
  for (const order of store.orders) {
    const entry = paymentStats.get(order.payment_method) || { method: order.payment_method, orders: 0, revenue_cents: 0, verified: 0 };
    entry.orders += 1;
    if (order.payment_status === 'verified') { entry.revenue_cents += order.total_cents; entry.verified += 1; }
    paymentStats.set(order.payment_method, entry);
  }

  // 14-day revenue series
  const series = [];
  for (let i = 13; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 86400_000);
    const key = day.toISOString().slice(0, 10);
    const dayOrders = store.orders.filter((o) => String(o.created_at).slice(0, 10) === key);
    const dayRevenue = dayOrders.filter((o) => o.payment_status === 'verified').reduce((s, o) => s + o.total_cents, 0);
    series.push({ date: key, orders: dayOrders.length, revenue_cents: dayRevenue });
  }

  return {
    totals: {
      orders: store.orders.length,
      revenue_cents: revenue,
      verified_orders: verified.length,
      pending_payment: store.orders.filter((o) => o.status === 'pending_payment').length,
      pending_verification: store.orders.filter((o) => o.payment_status === 'pending_verification').length,
      customers: store.users.filter((u) => u.role === 'customer').length,
      products: store.products.length,
      active_products: store.products.filter((p) => p.is_active).length,
      today_orders: todayOrders.length,
      today_revenue_cents: todayOrders.filter((o) => o.payment_status === 'verified').reduce((s, o) => s + o.total_cents, 0),
      average_order_cents: verified.length ? Math.round(revenue / verified.length) : 0,
      new_customers_7d: newCustomers.length,
    },
    topProducts,
    paymentStats: [...paymentStats.values()].sort((a, b) => b.revenue_cents - a.revenue_cents),
    series,
    recentOrders: store.orders.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 8).map((o) => ({
      code: o.code, status: o.status, payment_status: o.payment_status, total_cents: o.total_cents, created_at: o.created_at, customer: o.customer.email, payment_method: o.payment_method,
    })),
  };
}

export { bool };
