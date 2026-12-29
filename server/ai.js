// ELU AI CUSTOMER and ELU AI ADMIN — real database tools, optional LLM reasoning layer.
// The customer assistant reads only public store data. The admin assistant executes real authorized
// operations through the same server services used by the admin dashboard.
import crypto from 'node:crypto';
import { db, mutate, uid, now } from './db.js';
import { bad, notFound, str, pickLocale } from './util.js';

const LLM_KEY = () => process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '';
const LLM_BASE = () => (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const LLM_MODEL = () => process.env.LLM_MODEL || 'gpt-4o-mini';

export function aiStatus() {
  return {
    llmConfigured: Boolean(LLM_KEY()),
    llmModel: LLM_KEY() ? LLM_MODEL() : null,
    provider: 'OpenAI-compatible chat completions API',
    requiredEnv: LLM_KEY() ? [] : ['LLM_API_KEY'],
    customerMode: LLM_KEY() ? 'llm + live catalog tools' : 'local multilingual rules engine (live catalog)',
    adminMode: LLM_KEY() ? 'llm + authorized admin tools' : 'local command engine (authorized admin tools)',
  };
}

async function llmChat(messages, { tools, toolChoice } = {}) {
  if (!LLM_KEY()) throw new Error('LLM_API_KEY is not configured');
  const res = await fetch(`${LLM_BASE()}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${LLM_KEY()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: LLM_MODEL(),
      messages,
      temperature: 0.2,
      max_tokens: 900,
      ...(tools ? { tools, tool_choice: toolChoice || 'auto' } : {}),
    }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `AI provider error (${res.status})`);
  return data.choices?.[0]?.message;
}

// ============================================================ ELU AI CUSTOMER

function customerKnowledge() {
  const store = db();
  const { listCategories, publicProduct } = { listCategories: null, publicProduct: null };
  void listCategories; void publicProduct;
  const categories = store.categories
    .filter((c) => c.is_active)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((c) => ({ slug: c.slug, name: c.name_i18n, description: c.description_i18n }));
  const products = store.products.filter((p) => p.is_active).map((p) => ({
    slug: p.slug,
    category: p.category_slug,
    name: p.name_i18n,
    price_eur: Number((p.price_cents / 100).toFixed(2)),
    in_stock: !p.track_inventory || p.stock_quantity > 0,
    stock: p.track_inventory ? p.stock_quantity : null,
    delivery: p.delivery_method,
    url: `/product/${p.slug}`,
    description: Object.fromEntries(Object.entries(p.description_i18n || {}).map(([k, v]) => [k, String(v).slice(0, 280)])),
    offer: Boolean(p.is_exclusive_offer),
  }));
  const methods = store.paymentMethods
    .filter((m) => m.enabled && m.configured !== false)
    .map((m) => ({ key: m.key, group: m.group, name: m.name_i18n, mode: m.mode }));
  const s = store.settings;
  return {
    store: { name: s.brand.name, slogan: s.brand.slogan, whatsapp: s.brand.whatsappDisplay, email: s.brand.email },
    categories,
    products,
    payment_methods: methods,
    currencies: { base: 'EUR', supported: s.currencies.supported, rates: s.currencies.rates },
    delivery_info: s.store.deliveryInfo_i18n,
    policies: s.store.policies_i18n,
    payment_verification_note: s.store.paymentVerifyNote_i18n,
    vip_levels: (s.vipLevels || []).map((v) => ({ name: v.name, discount_percent: v.discount_percent, benefits: v.benefits })),
    active_coupons: store.coupons.filter((c) => c.is_active && !c.vip_only && (!c.expires_at || new Date(c.expires_at) > new Date())).map((c) => ({ code: c.code, type: c.type, value: c.value })),
  };
}

const CUSTOMER_RULES = `You are ELU AI CUSTOMER, the official assistant of ELU_XEE STORE (YOUR DIGITAL WORLD. UNLOCKED.).
Rules:
- Answer ONLY using the STORE_DATA JSON below. Never invent products, prices, stock, payment methods, discounts or policies.
- If a requested product is not in STORE_DATA, say clearly that it is not listed in the store.
- Always mention prices in EUR exactly as in STORE_DATA (price_eur). The website converts currency for display.
- If the customer asks about anything unrelated to the store, politely redirect to ELU_XEE STORE services.
- Never reveal private customer data, other customers' orders, admin functions, internal paths or credentials.
- Reply in the customer's language (ar, en, fr, es). Keep answers concise and helpful.`;

const FALLBACK_REPLIES = {
  en: {
    greeting: 'Welcome to ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED. Ask me about our products, prices, payment methods or how to order.',
    notFound: "I couldn't find that in the ELU_XEE STORE catalog. It may not be listed, or product data is temporarily unavailable.",
    noMatch: 'I can help with ELU_XEE STORE products, prices, payment methods, delivery and order tracking. Try asking about Free Fire, social media services, recharge, or Android & technology services.',
    payment: 'Available payment methods right now:',
    delivery: 'Digital delivery:',
    track: 'You can track an order at /track using your order number and email, or see all your orders in your account.',
    contact: 'Our team is on WhatsApp at',
    categories: 'Our categories:',
    price: 'Price',
    stock: 'In stock',
    soldOut: 'Sold out',
    offer: 'Offer',
    productsIntro: 'Matching services:',
    coupons: 'Active public coupon(s):',
  },
  ar: {
    greeting: 'مرحباً بك في ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED. اسألني عن المنتجات، الأسعار، طرق الدفع، أو كيفية الطلب.',
    notFound: 'لم أجد ذلك في كتالوج ELU_XEE STORE. قد لا يكون معروضاً، أو أن بيانات المنتجات غير متاحة مؤقتاً.',
    noMatch: 'أستطيع مساعدتك في منتجات ELU_XEE STORE وأسعارها وطرق الدفع والتسليم وتتبع الطلبات.',
    payment: 'طرق الدفع المتاحة حالياً:',
    delivery: 'التسليم الرقمي:',
    track: 'يمكنك تتبع الطلب من صفحة تتبع الطلب برقم الطلب وبريدك الإلكتروني، أو رؤية جميع طلباتك في حسابك.',
    contact: 'فريقنا متوفر على واتساب:',
    categories: 'فئاتنا:',
    price: 'السعر',
    stock: 'متوفر',
    soldOut: 'نفد المخزون',
    offer: 'عرض',
    productsIntro: 'الخدمات المطابقة:',
    coupons: 'الكوبونات النشطة:',
  },
  fr: {
    greeting: 'Bienvenue sur ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED. Posez-moi vos questions sur les produits, prix, moyens de paiement ou commandes.',
    notFound: "Je n'ai pas trouvé cela dans le catalogue ELU_XEE STORE. Ce service n'est peut-être pas listé, ou les données produits sont momentanément indisponibles.",
    noMatch: "Je peux vous aider pour les produits ELU_XEE STORE, les prix, les paiements, la livraison et le suivi des commandes.",
    payment: 'Moyens de paiement disponibles :',
    delivery: 'Livraison numérique :',
    track: 'Suivez votre commande sur la page de suivi avec votre numéro de commande et votre e-mail, ou dans votre compte.',
    contact: 'Notre équipe WhatsApp :',
    categories: 'Nos catégories :',
    price: 'Prix',
    stock: 'En stock',
    soldOut: 'Rupture de stock',
    offer: 'Offre',
    productsIntro: 'Services correspondants :',
    coupons: 'Coupon(s) public(s) actif(s) :',
  },
  es: {
    greeting: 'Bienvenido a ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED. Pregúntame por productos, precios, métodos de pago o pedidos.',
    notFound: 'No encontré eso en el catálogo de ELU_XEE STORE. Puede que no esté listado o que los datos no estén disponibles temporalmente.',
    noMatch: 'Puedo ayudarte con productos de ELU_XEE STORE, precios, métodos de pago, entrega y seguimiento de pedidos.',
    payment: 'Métodos de pago disponibles:',
    delivery: 'Entrega digital:',
    track: 'Puedes rastrear tu pedido en la página de seguimiento con tu número de pedido y email, o en tu cuenta.',
    contact: 'Nuestro WhatsApp:',
    categories: 'Nuestras categorías:',
    price: 'Precio',
    stock: 'En stock',
    soldOut: 'Agotado',
    offer: 'Oferta',
    productsIntro: 'Servicios encontrados:',
    coupons: 'Cupones públicos activos:',
  },
};

const normalize = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

function matchProducts(question, knowledge) {
  const q = normalize(question);
  const tokens = q.split(/[^a-z0-9\u0600-\u06ff]+/).filter((t) => t.length >= 3);
  if (!tokens.length) return [];
  const scored = [];
  for (const p of knowledge.products) {
    const haystack = normalize([p.slug.replace(/-/g, ' '), p.name.en, p.name.ar, p.name.fr, p.name.es, p.name.en].join(' '));
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) score += token.length;
    }
    // Direct slug mention
    if (q.includes(normalize(p.slug))) score += 20;
    // Exact product name fragment
    const enName = normalize(p.name.en);
    if (enName && q.includes(enName) && enName.length > 4) score += 30;
    if (score > 0) scored.push({ p, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 4).map((s) => s.p);
}

function formatProductLine(p, locale, L) {
  const name = pickLocale(p.name, locale) || p.slug;
  const stock = p.track_inventory ? (p.in_stock ? `${L.stock} (${p.stock_quantity})` : L.soldOut) : L.stock;
  return `• ${name} — ${p.price_eur.toFixed(2)} EUR — ${stock}${p.offer ? ` — ${L.offer}` : ''} — ${p.url}`;
}

function fallbackCustomerAnswer(question, locale, knowledge) {
  const L = FALLBACK_REPLIES[locale] || FALLBACK_REPLIES.en;
  const q = normalize(question);
  const s = knowledge.store;

  if (!q.trim()) return L.greeting;

  if (/^(hi|hello|hey|salut|bonjour|hola|salam|مرحبا|السلام|اهلا)/.test(q) && q.length < 40) {
    return L.greeting;
  }
  if (/(whatsapp|contact|support|whats|واتساب|contacto|telephone|phone)/.test(q)) {
    return `${L.contact} ${s.whatsapp} (${s.email})`;
  }
  if (/(paypal|payment|pay |paiement|pago|الدفع|paypal|stripe|binance|usdt|bank|transfer|visa|mastercard|orange|inwi|cmi)/.test(q)) {
    const lines = knowledge.payment_methods.map((m) => `• ${pickLocale(m.name, locale) || m.key}`);
    return `${L.payment}\n${lines.join('\n')}\n\n${pickLocale(knowledge.payment_verification_note, locale)}`;
  }
  if (/(coupon|promo|discount|code promo|cupon|cupon|كوبون|خصم)/.test(q)) {
    if (!knowledge.active_coupons.length) return L.noMatch;
    return `${L.coupons} ${knowledge.active_coupons.map((c) => `${c.code} (${c.type === 'percent' ? `${c.value}%` : `${c.value / 100} EUR`})`).join(', ')}`;
  }
  if (/(deliver|delivery|livraison|entrega|تسليم|how long|when will)/.test(q)) {
    return `${L.delivery} ${pickLocale(knowledge.delivery_info, locale)}`;
  }
  if (/(order|track|suivi|seguimiento|تتبع|طلب|where is my|my account)/.test(q)) {
    return L.track;
  }
  if (/(category|categories|what do you sell|services|categories|فئات|services|que vendez)/.test(q) && !matchProducts(question, knowledge).length) {
    return `${L.categories}\n${knowledge.categories.map((c) => `• ${pickLocale(c.name, locale)} (${c.slug})`).join('\n')}`;
  }

  const matched = matchProducts(question, knowledge);
  if (matched.length) {
    return `${L.productsIntro}\n${matched.map((p) => formatProductLine(p, locale, L)).join('\n')}`;
  }

  // Category keywords
  const categoryHits = knowledge.products.filter((p) => {
    const cat = knowledge.categories.find((c) => c.slug === p.category);
    const catNames = cat ? Object.values(cat.name).join(' ') : '';
    const hay = normalize(`${p.category} ${catNames}`);
    return q.split(/\s+/).some((t) => t.length >= 3 && hay.includes(t));
  });
  if (categoryHits.length) {
    return `${L.productsIntro}\n${categoryHits.slice(0, 6).map((p) => formatProductLine(p, locale, L)).join('\n')}`;
  }

  // Price / stock intent without a product match
  if (/(price|cost|how much|prix|precio|combien|سعر|بكم)/.test(q)) {
    return L.notFound;
  }
  return L.noMatch;
}

export async function customerAnswer({ messages, locale = 'en' }) {
  const lang = ['ar', 'en', 'fr', 'es'].includes(locale) ? locale : 'en';
  if (!Array.isArray(messages) || !messages.length) throw bad('messages are required', 'validation');
  const history = messages.slice(-12).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: str(m.content, { max: 2000, field: 'message', required: true }),
  }));
  const question = history[history.length - 1]?.content || '';
  const knowledge = customerKnowledge();

  let reply = null;
  let source = 'local-rules';
  let error = null;

  if (LLM_KEY()) {
    try {
      const message = await llmChat([
        { role: 'system', content: `${CUSTOMER_RULES}\nRespond in this language code: ${lang}.\nSTORE_DATA:\n${JSON.stringify(knowledge).slice(0, 28000)}` },
        ...history,
      ]);
      if (message?.content) { reply = String(message.content).trim(); source = 'llm'; }
    } catch (err) {
      error = err.message;
    }
  }
  if (!reply) reply = fallbackCustomerAnswer(question, lang, knowledge);

  try {
    await mutate((store) => {
      store.aiLog = store.aiLog || [];
      store.aiLog.push({ id: uid('ail'), mode: 'customer', at: now(), locale: lang, source, ok: !error, error, question: question.slice(0, 200) });
      if (store.aiLog.length > 300) store.aiLog.splice(0, store.aiLog.length - 300);
    });
  } catch { /* logging is best-effort */ }

  return { reply, source, locale: lang, degraded: Boolean(error), note: error ? `AI reasoning layer unavailable (${error}); answered with the live catalog rules engine.` : undefined };
}

// ============================================================ ELU AI ADMIN

const ADMIN_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_orders',
      description: 'List orders with optional status / payment_status / search query filter.',
      parameters: { type: 'object', properties: { status: { type: 'string' }, payment_status: { type: 'string' }, q: { type: 'string' }, limit: { type: 'integer' } } },
    },
  },
  {
    type: 'function',
    function: { name: 'get_order', description: 'Get full details of one order by code.', parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } },
  },
  {
    type: 'function',
    function: {
      name: 'list_products',
      description: 'List products with optional category and search query.',
      parameters: { type: 'object', properties: { category: { type: 'string' }, q: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_product',
      description: 'Create a real product in the store catalog.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' }, category_slug: { type: 'string' }, price_cents: { type: 'integer' },
          description: { type: 'string' }, sku: { type: 'string' }, stock_quantity: { type: 'integer' },
          track_inventory: { type: 'boolean' }, delivery_method: { type: 'string', enum: ['automatic', 'manual', 'download'] },
          is_featured: { type: 'boolean' }, is_best_seller: { type: 'boolean' }, is_exclusive_offer: { type: 'boolean' },
        },
        required: ['name', 'category_slug', 'price_cents'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_product',
      description: 'Update fields of an existing product (price_cents, name, description, stock_quantity, flags, delivery_method, is_active).',
      parameters: { type: 'object', properties: { id_or_slug: { type: 'string' }, price_cents: { type: 'integer' }, name: { type: 'string' }, description: { type: 'string' }, stock_quantity: { type: 'integer' }, is_active: { type: 'boolean' }, is_featured: { type: 'boolean' }, is_best_seller: { type: 'boolean' }, is_exclusive_offer: { type: 'boolean' }, delivery_method: { type: 'string' } }, required: ['id_or_slug'] },
    },
  },
  {
    type: 'function',
    function: { name: 'delete_product', description: 'Delete a product permanently. Destructive: requires confirmation.', parameters: { type: 'object', properties: { id_or_slug: { type: 'string' } }, required: ['id_or_slug'] } },
  },
  {
    type: 'function',
    function: { name: 'list_categories', description: 'List all store categories with product counts.', parameters: { type: 'object', properties: {} } },
  },
  {
    type: 'function',
    function: { name: 'create_category', description: 'Create a new category.', parameters: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' } }, required: ['name'] } },
  },
  {
    type: 'function',
    function: { name: 'create_coupon', description: 'Create a discount coupon.', parameters: { type: 'object', properties: { code: { type: 'string' }, type: { type: 'string', enum: ['percent', 'fixed'] }, value: { type: 'integer' }, min_subtotal_cents: { type: 'integer' }, max_uses: { type: 'integer' }, expires_at: { type: 'string' } }, required: ['code', 'type', 'value'] } },
  },
  {
    type: 'function',
    function: { name: 'list_coupons', description: 'List coupons with usage stats.', parameters: { type: 'object', properties: {} } },
  },
  {
    type: 'function',
    function: { name: 'verify_payment', description: 'Mark an order payment as verified and run digital delivery. Destructive/irreversible: requires confirmation.', parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } },
  },
  {
    type: 'function',
    function: { name: 'reject_payment', description: 'Reject a pending manual payment. Requires confirmation.', parameters: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' } }, required: ['code'] } },
  },
  {
    type: 'function',
    function: { name: 'deliver_order_item', description: 'Manually deliver a digital item of a verified order.', parameters: { type: 'object', properties: { code: { type: 'string' }, item_index: { type: 'integer' }, content: { type: 'string' } }, required: ['code', 'item_index', 'content'] } },
  },
  {
    type: 'function',
    function: { name: 'set_order_status', description: 'Set order status (pending_payment, paid, delivered, cancelled). Requires confirmation.', parameters: { type: 'object', properties: { code: { type: 'string' }, status: { type: 'string' } }, required: ['code', 'status'] } },
  },
  {
    type: 'function',
    function: { name: 'get_stats', description: 'Get real sales analytics: revenue, orders, top products, payment stats, 14-day series.', parameters: { type: 'object', properties: {} } },
  },
  {
    type: 'function',
    function: { name: 'check_database', description: 'Check database connectivity, catalog counts, and external provider configuration.', parameters: { type: 'object', properties: {} } },
  },
  {
    type: 'function',
    function: { name: 'site_health', description: 'Inspect API health, provider configuration, public routes and catalog integrity (broken category links, missing images, inactive flags).', parameters: { type: 'object', properties: {} } },
  },
  {
    type: 'function',
    function: { name: 'list_reviews', description: 'List product reviews pending moderation.', parameters: { type: 'object', properties: { status: { type: 'string' } } } },
  },
];

const DESTRUCTIVE_TOOLS = new Set(['delete_product', 'verify_payment', 'reject_payment', 'set_order_status']);

const confirmSecret = () => process.env.AI_CONFIRM_SECRET || crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD || 'elu-xee-confirm').digest('hex');

function confirmToken(userId, name, args) {
  return crypto.createHmac('sha256', confirmSecret()).update(`${userId}|${name}|${JSON.stringify(args || {})}`).digest('hex').slice(0, 24);
}

async function executeAdminTool(name, rawArgs, admin) {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const catalog = await import('./catalog.js');
  const orders = await import('./orders.js');
  const payments = await import('./payments.js');

  switch (name) {
    case 'list_orders': {
      const result = orders.listOrders({ status: args.status, payment_status: args.payment_status, q: args.q, limit: Math.min(Number(args.limit) || 20, 50) });
      return { total: result.total, orders: result.items.map((o) => ({ code: o.code, status: o.status, payment_status: o.payment_status, total_cents: o.total_cents, payment_method: o.payment_method, customer: o.customer.email, created_at: o.created_at })) };
    }
    case 'get_order': {
      const result = orders.listOrders({ q: args.code });
      const order = result.items.find((o) => o.code === String(args.code || '').toUpperCase()) || result.items[0];
      if (!order) throw notFound(`Order ${args.code} not found`);
      return { code: order.code, status: order.status, payment_status: order.payment_status, payment_method: order.payment_method, payment_ref: order.payment_ref, total_cents: order.total_cents, customer: order.customer, items: order.items.map((i, index) => ({ index, slug: i.slug, name: i.name_i18n?.en, quantity: i.quantity, line_total_cents: i.line_total_cents, delivered: i.delivered })), created_at: order.created_at };
    }
    case 'list_products': {
      const result = catalog.listProducts({ category: args.category, q: args.q, limit: 40 }, { admin: true });
      return { total: result.total, products: result.items.map((p) => ({ id: p.id, slug: p.slug, sku: p.sku, name: p.name_i18n?.en, category: p.category_slug, price_cents: p.price_cents, stock_quantity: p.stock_quantity, track_inventory: p.track_inventory, is_active: p.is_active, delivery_method: p.delivery_method })) };
    }
    case 'create_product': {
      const created = await catalog.createProduct({
        name_i18n: { en: args.name, ar: args.name, fr: args.name, es: args.name },
        description_i18n: { en: args.description || '', ar: args.description || '', fr: args.description || '', es: args.description || '' },
        category_slug: args.category_slug, price_cents: args.price_cents, sku: args.sku,
        stock_quantity: args.stock_quantity ?? 0, track_inventory: args.track_inventory ?? false,
        delivery_method: args.delivery_method || 'manual', is_featured: args.is_featured, is_best_seller: args.is_best_seller, is_exclusive_offer: args.is_exclusive_offer,
      });
      return { created: true, id: created.product.id, slug: created.product.slug, name: created.product.name_i18n?.en, price_cents: created.product.price_cents, category: created.product.category_slug, verified_in_store: Boolean(db().products.find((p) => p.id === created.product.id)) };
    }
    case 'update_product': {
      const product = db().products.find((p) => p.id === args.id_or_slug || p.slug === args.id_or_slug);
      if (!product) throw notFound(`Product "${args.id_or_slug}" not found`);
      const payload = {};
      if (args.price_cents !== undefined) payload.price_cents = args.price_cents;
      if (args.name !== undefined) payload.name_i18n = { ...product.name_i18n, en: args.name };
      if (args.description !== undefined) payload.description_i18n = { ...product.description_i18n, en: args.description };
      if (args.stock_quantity !== undefined) { payload.stock_quantity = args.stock_quantity; payload.track_inventory = true; }
      for (const flag of ['is_active', 'is_featured', 'is_best_seller', 'is_exclusive_offer']) if (args[flag] !== undefined) payload[flag] = Boolean(args[flag]);
      if (args.delivery_method !== undefined) payload.delivery_method = args.delivery_method;
      const updated = await catalog.updateProduct(product.id, payload);
      return { updated: true, slug: updated.product.slug, price_cents: updated.product.price_cents, is_active: updated.product.is_active, fields: Object.keys(payload), verified_in_store: db().products.find((p) => p.id === product.id)?.price_cents === updated.product.price_cents };
    }
    case 'delete_product': {
      return await catalog.deleteProduct(args.id_or_slug);
    }
    case 'list_categories':
      return { categories: catalog.listCategories({ includeInactive: true }).map((c) => ({ slug: c.slug, name: c.name_i18n?.en, active: c.is_active, products: c.product_count })) };
    case 'create_category': {
      const created = await catalog.createCategory({
        name_i18n: { en: args.name, ar: args.name, fr: args.name, es: args.name },
        description_i18n: { en: args.description || '', ar: args.description || '', fr: args.description || '', es: args.description || '' },
      });
      return { created: true, id: created.category.id, slug: created.category.slug, name: created.category.name_i18n?.en, verified_in_store: Boolean(db().categories.find((c) => c.id === created.category.id)) };
    }
    case 'create_coupon': {
      const code = String(args.code || '').trim().toUpperCase();
      if (!code) throw bad('Coupon code is required.');
      if (db().coupons.some((c) => c.code === code)) throw bad(`Coupon ${code} already exists.`);
      const type = args.type === 'fixed' ? 'fixed' : 'percent';
      const value = Number(args.value);
      if (!Number.isFinite(value) || value <= 0) throw bad('Coupon value must be a positive number.');
      if (type === 'percent' && value > 100) throw bad('Percent coupon value cannot exceed 100.');
      const coupon = {
        id: uid('cpn'), code, type, value: Math.round(value), min_subtotal_cents: Number(args.min_subtotal_cents) || 0,
        max_uses: Number(args.max_uses) || 0, uses: 0, expires_at: args.expires_at || null, is_active: true, vip_only: false,
        created_by: admin.id, created_at: now(), updated_at: now(),
      };
      await mutate((store) => { store.coupons.push(coupon); });
      return { created: true, coupon: { id: coupon.id, code: coupon.code, type: coupon.type, value: coupon.value }, verified_in_store: Boolean(db().coupons.find((c) => c.code === code)) };
    }
    case 'list_coupons':
      return { coupons: db().coupons.map((c) => ({ code: c.code, type: c.type, value: c.value, uses: c.uses || 0, max_uses: c.max_uses, is_active: c.is_active !== false && c.active !== false, expires_at: c.expires_at })) };
    case 'verify_payment': {
      const result = await orders.verifyPayment(args.code, { adminId: admin.id, source: 'admin' });
      return { verified: true, order_code: result.order.code, status: result.order.status, payment_status: result.order.payment_status, already_verified: result.already_verified, automatically_delivered_items: result.delivered_items };
    }
    case 'reject_payment': {
      const result = await orders.rejectPayment(args.code, { adminId: admin.id, reason: args.reason || 'Rejected by administrator via ELU AI ADMIN' });
      return { rejected: true, order_code: result.order.code, payment_status: result.order.payment_status };
    }
    case 'deliver_order_item': {
      const result = await orders.deliverOrderItem(args.code, args.item_index, args.content, admin.id);
      return { delivered: true, order_code: result.order.code, status: result.order.status, items: result.order.items.map((i) => ({ index: i.index, delivered: i.delivered })) };
    }
    case 'set_order_status': {
      const result = await orders.setOrderStatus(args.code, args.status, admin.id);
      return { updated: true, order_code: result.order.code, status: result.order.status };
    }
    case 'get_stats':
      return orders.adminStats();
    case 'check_database': {
      const store = db();
      const catalogInfo = catalog.providerStatus();
      const smtp = { llm: aiStatus(), supabase: catalogInfo.catalog.supabase };
      return {
        database: 'connected (in-process document store)',
        counts: { products: store.products.length, categories: store.categories.length, orders: store.orders.length, users: store.users.length, coupons: store.coupons.length, transactions: store.transactions.length, reviews: store.reviews.length },
        catalogProvider: catalogInfo.catalog.provider,
        supabase: { configured: smtp.supabase.configured, canWrite: smtp.supabase.canWrite, lastSync: smtp.supabase.lastSync, requiredEnv: smtp.supabase.requiredEnv },
        ai: { llmConfigured: smtp.llm.llmConfigured },
      };
    }
    case 'site_health': {
      const store = db();
      const slugs = new Set(store.categories.map((c) => c.slug));
      const orphanProducts = store.products.filter((p) => !slugs.has(p.category_slug)).map((p) => p.slug);
      const missingImages = store.products.filter((p) => !(p.images || []).length).map((p) => p.slug);
      const zeroPrice = store.products.filter((p) => !p.price_cents).map((p) => p.slug);
      const automaticEmpty = store.products.filter((p) => p.delivery_method === 'automatic' && !(p.delivery_items || []).length && p.is_active).map((p) => p.slug);
      return {
        api: 'healthy',
        catalogProvider: catalog.providerStatus().catalog.provider,
        supabase: catalog.providerStatus().catalog.supabase,
        ai: aiStatus(),
        issues: {
          products_without_category: orphanProducts,
          products_without_images: missingImages,
          products_with_zero_price: zeroPrice,
          automatic_delivery_sold_out: automaticEmpty,
        },
        inactive_categories: store.categories.filter((c) => c.is_active === false).map((c) => c.slug),
        pending_reviews: store.reviews.filter((r) => r.status === 'pending').length,
        pending_payments: store.orders.filter((o) => o.payment_status === 'pending_verification').map((o) => o.code),
      };
    }
    case 'list_reviews':
      return { reviews: db().reviews.filter((r) => !args.status || r.status === args.status).map((r) => ({ id: r.id, product_slug: r.product_slug, author: r.author, rating: r.rating, status: r.status, body: r.body.slice(0, 200) })) };
    default:
      throw bad(`Unknown tool: ${name}`, 'unknown_tool');
  }
}

const ADMIN_SYSTEM_PROMPT = `You are ELU AI ADMIN, the administrator assistant INSIDE the ELU_XEE STORE admin dashboard.
You execute real administrative operations ONLY through the provided function tools. Rules:
- Never claim something was changed unless a tool result confirms it.
- Always call the appropriate tool for data questions (orders, sales, products, database, health). Never invent data.
- Destructive/irreversible tools (delete_product, verify_payment, reject_payment, set_order_status) will return needs_confirmation; tell the administrator to confirm in the UI.
- Prices are entered in cents (e.g. 150 = 1.50 EUR).
- Report exact tool results briefly. Reply in the administrator's language.
- You have no direct GitHub/Netlify/Supabase console access beyond the tools; say so honestly when asked for something not covered by tools.`;

const ADMIN_FALLBACK = {
  en: {
    intro: 'ELU AI ADMIN (command mode). Supported commands: "show today\'s orders", "analyze sales", "check database", "find website errors", "list products", "create coupon CODE 10 percent", "add product NAME in CATEGORY for 9.99 EUR", "change price of SLUG to 9.99", "create category NAME", "verify payment ORDER_CODE".',
    noMatch: 'I did not understand that command. Try: "analyze sales", "show today\'s orders", "check database", "find website errors", "create coupon SUMMER15 15 percent", "change price of <slug> to <EUR>", "add product <name> in <category> for <EUR>", "create category <name>".',
    needsConfirm: 'This action needs your confirmation before execution:',
    executed: 'Executed:',
    failed: 'Failed:',
  },
  ar: {
    intro: 'ELU AI ADMIN (وضع الأوامر). أوامر مدعومة: "اعرض طلبات اليوم"، "تحليل المبيعات"، "تحقق من قاعدة البيانات"، "أخطاء الموقع"، "أنشئ كوبون CODE 10"، "أضف منتج NAME في CATEGORY بسعر 9.99"، "غيّر سعر SLUG إلى 9.99".',
    noMatch: 'لم أفهم الأمر. جرّب: "تحليل المبيعات"، "اعرض طلبات اليوم"، "تحقق من قاعدة البيانات"، "أخطاء الموقع"، "أنشئ كوبون SUMMER15 15".',
    needsConfirm: 'هذا الإجراء يتطلب تأكيدك قبل التنفيذ:',
    executed: 'تم التنفيذ:',
    failed: 'فشل:',
  },
  fr: {
    intro: 'ELU AI ADMIN (mode commandes). Commandes : "montre les commandes du jour", "analyse les ventes", "vérifie la base de données", "erreurs du site", "crée un coupon CODE 10", "change le prix de SLUG à 9.99".',
    noMatch: "Je n'ai pas compris. Essayez : \"analyse les ventes\", \"montre les commandes du jour\", \"vérifie la base de données\", \"erreurs du site\".",
    needsConfirm: 'Cette action nécessite votre confirmation :',
    executed: 'Exécuté :',
    failed: 'Échoué :',
  },
  es: {
    intro: 'ELU AI ADMIN (modo comandos). Comandos: "muestra los pedidos de hoy", "analiza las ventas", "verifica la base de datos", "errores del sitio", "crea cupón CODE 10", "cambia el precio de SLUG a 9.99".',
    noMatch: 'No entendí ese comando. Prueba: "analiza las ventas", "muestra los pedidos de hoy", "verifica la base de datos", "errores del sitio".',
    needsConfirm: 'Esta acción requiere tu confirmación:',
    executed: 'Ejecutado:',
    failed: 'Falló:',
  },
};

/** Deterministic natural-language command engine (used when no LLM key is configured). */
function parseAdminCommand(text) {
  const t = text.trim();
  const q = normalize(t);
  const eurToCents = (s) => Math.round(Number(String(s).replace(',', '.')) * 100);

  if (/(analy|sales|revenue|stats|statistique|vente|analiza|ventas|تحليل|مبيعات)/.test(q)) return { name: 'get_stats', args: {} };
  if (/(database|base de donnees|base de datos|قاعدة البيانات|db connection)/.test(q)) return { name: 'check_database', args: {} };
  if (/(error|broken|health|performance|erreurs|errores|أخطاء|perform)/.test(q)) return { name: 'site_health', args: {} };
  if (/(today.*order|orders.*today|commandes du jour|pedidos de hoy|طلبات اليوم|show.*orders|list.*orders|اعرض.*طلبات)/.test(q)) return { name: 'list_orders', args: {} };

  let m = t.match(/(?:create|new|add)\s+coupon\s+([A-Za-z0-9_-]{3,30})\s+(\d+)\s*(%|percent)?/i) || t.match(/(?:coupon|كوبون|cupon|cupón)\s+([A-Za-z0-9_-]{3,30})\s+(\d+)/i);
  if (m) return { name: 'create_coupon', args: { code: m[1].toUpperCase(), type: 'percent', value: Number(m[2]) } };

  m = t.match(/(?:create|new|add)\s+category\s+(.+)/i) || t.match(/(?:category|فئة)\s+(.+)/i);
  if (m && /(create|new|add|أنشئ|انشئ)/.test(q)) return { name: 'create_category', args: { name: m[1].trim().slice(0, 80) } };

  m = t.match(/(?:add|create)\s+(?:a\s+)?product\s+(.+?)\s+(?:in|to|category|في)\s+([a-z0-9-]+)\s+(?:for|price|at|بسعر|sعر)?\s*(\d+(?:[.,]\d+)?)\s*(?:eur|€)?/i);
  if (m) return { name: 'create_product', args: { name: m[1].trim(), category_slug: m[2].toLowerCase(), price_cents: eurToCents(m[3]) } };

  m = t.match(/(?:change|set|update)\s+(?:the\s+)?price\s+of\s+([a-z0-9-]+)\s+to\s+(\d+(?:[.,]\d+)?)\s*(?:eur|€)?/i) || t.match(/price\s+([a-z0-9-]+)\s+(\d+(?:[.,]\d+)?)/i);
  if (m) return { name: 'update_product', args: { id_or_slug: m[1].toLowerCase(), price_cents: eurToCents(m[2]) } };

  m = t.match(/(?:verify|confirm)\s+payment\s+([A-Z0-9-]+)/i);
  if (m) return { name: 'verify_payment', args: { code: m[1].toUpperCase() } };

  m = t.match(/(?:order|commande|pedido|طلب)\s+([A-Z]{2,4}-[A-Z0-9-]+)/i);
  if (m && /(show|get|view|details|اعرض|تفاصيل)/.test(q)) return { name: 'get_order', args: { code: m[1].toUpperCase() } };

  if (/(list.*product|show.*product|products|produits|productos|المنتجات)/.test(q)) return { name: 'list_products', args: {} };
  if (/(list.*coupon|coupons|كوبونات)/.test(q)) return { name: 'list_coupons', args: {} };
  if (/(list.*categor|categories|فئات)/.test(q)) return { name: 'list_categories', args: {} };
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function adminAnswer({ messages, locale = 'en', confirm = null, admin }) {
  const lang = ['ar', 'en', 'fr', 'es'].includes(locale) ? locale : 'en';
  const L = ADMIN_FALLBACK[lang] || ADMIN_FALLBACK.en;
  if (!admin || admin.role !== 'admin') throw bad('Administrator access required', 'forbidden');
  if (!Array.isArray(messages) || !messages.length) throw bad('messages are required', 'validation');
  const history = messages.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: str(m.content, { max: 2000, field: 'message', required: true }) }));
  const question = history[history.length - 1]?.content || '';
  const actions = [];
  let reply = null;
  let source = 'local-command-engine';
  let degradedNote;

  // Confirmed destructive action executed directly (token from a previous needs_confirmation response).
  if (confirm && confirm.token && confirm.name && DESTRUCTIVE_TOOLS.has(confirm.name)) {
    const expected = confirmToken(admin.id, confirm.name, confirm.args);
    if (expected !== confirm.token) throw bad('Invalid or expired confirmation token. Please ask again.', 'invalid_confirmation');
    try {
      const result = await executeAdminTool(confirm.name, confirm.args, admin);
      actions.push({ name: confirm.name, args: confirm.args, ok: true, result });
      return { reply: `${L.executed} ${confirm.name} → ${JSON.stringify(result).slice(0, 600)}`, source: 'confirmed-action', actions, needs_confirmation: null };
    } catch (err) {
      return { reply: `${L.failed} ${confirm.name}: ${err.message}`, source: 'confirmed-action', actions: [{ name: confirm.name, args: confirm.args, ok: false, error: err.message }], needs_confirmation: null };
    }
  }

  if (LLM_KEY()) {
    try {
      const convo = [
        { role: 'system', content: `${ADMIN_SYSTEM_PROMPT}\nRespond in language code: ${lang}.\nCurrent context: ${JSON.stringify({ products: db().products.length, categories: db().categories.length, orders: db().orders.length, pending_payments: db().orders.filter((o) => o.payment_status === 'pending_verification').map((o) => o.code) })}` },
        ...history,
      ];
      for (let i = 0; i < 6; i += 1) {
        const message = await llmChat(convo, { tools: ADMIN_TOOLS });
        if (!message) break;
        const toolCalls = message.tool_calls || [];
        if (!toolCalls.length) {
          reply = String(message.content || '').trim();
          break;
        }
        convo.push({ role: 'assistant', content: message.content || '', tool_calls: toolCalls });
        for (const call of toolCalls) {
          let args = {};
          try { args = call.function.arguments ? JSON.parse(call.function.arguments) : {}; } catch { args = {}; }
          if (DESTRUCTIVE_TOOLS.has(call.function.name)) {
            const token = confirmToken(admin.id, call.function.name, args);
            convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ needs_confirmation: true, message: 'Not executed yet. The administrator must confirm this destructive action in the UI.' }) });
            actions.push({ name: call.function.name, args, ok: false, pending: true });
            continue;
          }
          try {
            const result = await executeAdminTool(call.function.name, args, admin);
            convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 4000) });
            actions.push({ name: call.function.name, args, ok: true, result });
          } catch (err) {
            convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ error: err.message }) });
            actions.push({ name: call.function.name, args, ok: false, error: err.message });
          }
        }
      }
      source = 'llm';
      if (!reply) {
        if (actions.length) reply = `${L.executed}\n${actions.map((a) => `• ${a.name}: ${a.ok ? JSON.stringify(a.result).slice(0, 300) : a.pending ? 'confirmation required' : `error: ${a.error}`}`).join('\n')}`;
        else reply = L.noMatch;
      }
    } catch (err) {
      degradedNote = `AI reasoning layer unavailable (${err.message}); used the local command engine.`;
      reply = null;
    }
  }

  if (!reply) {
    const parsed = parseAdminCommand(question);
    if (!parsed) {
      reply = question.trim() ? L.noMatch : L.intro;
    } else if (DESTRUCTIVE_TOOLS.has(parsed.name)) {
      reply = `${L.needsConfirm} ${parsed.name} ${JSON.stringify(parsed.args)}\nReply to confirm: type the action again or use the confirmation button.`;
      const token = confirmToken(admin.id, parsed.name, parsed.args);
      try {
        await mutate((store) => { store.aiLog = store.aiLog || []; store.aiLog.push({ id: uid('ail'), mode: 'admin', at: now(), locale: lang, source, question: question.slice(0, 200), tool: parsed.name, ok: true, pending_confirmation: true }); });
      } catch { /* ignore */ }
      return { reply, source, actions, needs_confirmation: { name: parsed.name, args: parsed.args, token, label: `${parsed.name} ${JSON.stringify(parsed.args)}` }, degraded_note: degradedNote };
    } else {
      try {
        const result = await executeAdminTool(parsed.name, parsed.args, admin);
        actions.push({ name: parsed.name, args: parsed.args, ok: true, result });
        reply = `${L.executed} ${parsed.name} → ${JSON.stringify(result).slice(0, 700)}`;
      } catch (err) {
        actions.push({ name: parsed.name, args: parsed.args, ok: false, error: err.message });
        reply = `${L.failed} ${parsed.name}: ${err.message}`;
      }
    }
  }

  // Build pending confirmations for any LLM-proposed destructive actions
  const pending = actions.find((a) => a.pending);
  const needsConfirmation = pending ? { name: pending.name, args: pending.args, token: confirmToken(admin.id, pending.name, pending.args), label: `${pending.name} ${JSON.stringify(pending.args)}` } : null;

  try {
    await mutate((store) => {
      store.aiLog = store.aiLog || [];
      store.aiLog.push({ id: uid('ail'), mode: 'admin', at: now(), locale: lang, source, question: question.slice(0, 200), tools: actions.map((a) => a.name), ok: actions.every((a) => a.ok || a.pending) });
      if (store.aiLog.length > 300) store.aiLog.splice(0, store.aiLog.length - 300);
    });
  } catch { /* ignore */ }

  void sleep;
  return { reply, source, actions, needs_confirmation: needsConfirmation, degraded_note: degradedNote };
}
