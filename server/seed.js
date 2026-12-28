// ELU_XEE STORE — first-run catalog / settings bootstrap.
// NOTE: the starter catalog below contains editable placeholder prices (EUR cents).
// The store administrator can change every field from Admin → Products / Categories.
import { uid, now } from './db.js';

const T = (en, ar, fr, es) => ({ en, ar, fr, es });

export const CATEGORY_SEED = [
  {
    slug: 'free-fire',
    name_i18n: T('Free Fire Services', 'خدمات فري فاير', 'Services Free Fire', 'Servicios Free Fire'),
    description_i18n: T(
      'Digital Free Fire services: diamond top-ups, special offers and legitimate game-related digital products delivered to your account or ID.',
      'خدمات فري فاير الرقمية: شحن الجواهر، العروض الخاصة، ومنتجات رقمية قانونية متعلقة باللعبة.',
      'Services numériques Free Fire : recharges de diamants, offres spéciales et produits numériques légitimes.',
      'Servicios digitales de Free Fire: recargas de diamantes, ofertas especiales y productos digitales legítimos.',
    ),
    accent: '#39FF14',
    icon: 'fire',
    sort: 1,
  },
  {
    slug: 'social-media',
    name_i18n: T('Social Media Services', 'خدمات التواصل الاجتماعي', 'Services Réseaux Sociaux', 'Servicios de Redes Sociales'),
    description_i18n: T(
      'Digital social media services and marketing solutions: audience growth, engagement and content promotion packages.',
      'خدمات رقمية لوسائل التواصل الاجتماعي والتسويق: نمو الجمهور، التفاعل والترويج للمحتوى.',
      'Services numériques de réseaux sociaux et marketing : croissance d’audience, engagement et promotion.',
      'Servicios digitales de redes sociales y marketing: crecimiento de audiencia, interacción y promoción.',
    ),
    accent: '#F5D76E',
    icon: 'share',
    sort: 2,
  },
  {
    slug: 'recharge',
    name_i18n: T('Recharge & Top-Up', 'الشحن والدفع المسبق', 'Recharge & Rechargement', 'Recarga y Recargue'),
    description_i18n: T(
      'Digital recharge and mobile top-up services, including Moroccan operators and international credit.',
      'خدمات الشحن الرقمية وتعبئة الرصيد للهاتف، بما في ذلك المشغلين المغاربة والرصيد الدولي.',
      'Services de recharge numérique et de crédit mobile, opérateurs marocains et crédit international.',
      'Servicios de recarga digital y saldo móvil, operadores marroquíes y crédito internacional.',
    ),
    accent: '#D4AF37',
    icon: 'bolt',
    sort: 3,
  },
  {
    slug: 'android-technology',
    name_i18n: T('Android & Technology', 'أندرويد والتقنية', 'Android & Technologie', 'Android y Tecnología'),
    description_i18n: T(
      'Android root, Magisk modules, bootloader unlock, kernel tools, customization and premium Android utilities.',
      'روت أندرويد، وحدات ماجيسك، فتح البوتلودر، أدوات الكيرنل، التخصيص وأدوات أندرويد المتقدمة.',
      'Root Android, modules Magisk, déverrouillage bootloader, outils kernel, personnalisation et utilitaires premium.',
      'Root Android, módulos Magisk, desbloqueo de bootloader, herramientas de kernel, personalización y utilidades premium.',
    ),
    accent: '#39FF14',
    icon: 'android',
    sort: 4,
  },
  {
    slug: 'other-services',
    name_i18n: T('Other Digital Services', 'خدمات رقمية أخرى', 'Autres Services Numériques', 'Otros Servicios Digitales'),
    description_i18n: T(
      'A flexible category for additional digital products and custom technology services managed by the store administration.',
      'فئة مرنة لمنتجات رقمية إضافية وخدمات تقنية مخصصة تديرها إدارة المتجر.',
      'Catégorie flexible pour des produits numériques supplémentaires et services personnalisés gérés par l’administration.',
      'Categoría flexible para productos digitales adicionales y servicios personalizados gestionados por la administración.',
    ),
    accent: '#F5D76E',
    icon: 'sparkle',
    sort: 5,
  },
];

const product = (category, slug, sku, name, description, price_cents, extra = {}) => ({
  id: uid('prd'),
  category_slug: category,
  sku,
  slug,
  name_i18n: name,
  description_i18n: description,
  images: [],
  price_cents,
  currency: 'EUR',
  stock_quantity: 999,
  track_inventory: false,
  delivery_method: 'manual',
  delivery_instructions_i18n: T(
    'After payment verification, your digital delivery instructions appear in your account and by notification.',
    'بعد التحقق من الدفع، ستظهر تعليمات التسليم الرقمي في حسابك وفي الإشعارات.',
    'Après vérification du paiement, vos instructions de livraison numérique apparaissent dans votre compte.',
    'Tras la verificación del pago, tus instrucciones de entrega digital aparecen en tu cuenta.',
  ),
  delivery_items: [],
  is_featured: false,
  is_best_seller: false,
  is_exclusive_offer: false,
  is_active: true,
  rating_seed: 0,
  ...extra,
});

export function starterProducts() {
  return [
    product('free-fire', 'free-fire-110-diamonds', 'FX-FF-110', T(
      'Free Fire 110 Diamonds Top-Up',
      'شحن 110 جوهرة فري فاير',
      'Free Fire 110 Diamants',
      'Recarga 110 Diamantes Free Fire',
    ), T(
      'Digital delivery of 110 Free Fire diamonds to your Player ID. Provide your ID at checkout.',
      'تسليم رقمي لـ 110 جوهرة فري فاير إلى رقم اللاعب الخاص بك. أدخل رقمك عند الدفع.',
      'Livraison numérique de 110 diamants Free Fire sur votre Player ID.',
      'Entrega digital de 110 diamantes Free Fire a tu Player ID.',
    ), 150, { is_featured: true, is_best_seller: true }),

    product('free-fire', 'free-fire-340-diamonds', 'FX-FF-340', T(
      'Free Fire 340 Diamonds Top-Up',
      'شحن 340 جوهرة فري فاير',
      'Free Fire 340 Diamants',
      'Recarga 340 Diamantes Free Fire',
    ), T(
      'Digital delivery of 340 Free Fire diamonds to your Player ID.',
      'تسليم رقمي لـ 340 جوهرة فري فاير إلى رقم اللاعب الخاص بك.',
      'Livraison numérique de 340 diamants Free Fire sur votre Player ID.',
      'Entrega digital de 340 diamantes Free Fire a tu Player ID.',
    ), 420, { is_best_seller: true }),

    product('free-fire', 'free-fire-1020-diamonds', 'FX-FF-1020', T(
      'Free Fire 1020 Diamonds Top-Up',
      'شحن 1020 جوهرة فري فاير',
      'Free Fire 1020 Diamants',
      'Recarga 1020 Diamantes Free Fire',
    ), T(
      'Digital delivery of 1020 Free Fire diamonds to your Player ID, best value pack.',
      'تسليم رقمي لـ 1020 جوهرة فري فاير إلى رقم اللاعب الخاص بك، الحزمة الأفضل قيمة.',
      'Livraison numérique de 1020 diamants Free Fire, pack meilleure valeur.',
      'Entrega digital de 1020 diamantes Free Fire, paquete de mejor valor.',
    ), 1150, { is_featured: true, is_exclusive_offer: true }),

    product('free-fire', 'free-fire-weekly-membership', 'FX-FF-MEM', T(
      'Free Fire Weekly Membership',
      'عضوية فري فاير الأسبوعية',
      'Abonnement Hebdomadaire Free Fire',
      'Membresía Semanal Free Fire',
    ), T(
      'Weekly membership pack linked to your Player ID, delivered digitally.',
      'حزمة العضوية الأسبوعية مرتبطة برقم اللاعب الخاص بك، تُسلّم رقمياً.',
      'Pack d’abonnement hebdomadaire lié à votre Player ID, livré numériquement.',
      'Paquete de membresía semanal vinculado a tu Player ID, entrega digital.',
    ), 190),

    product('social-media', 'instagram-1000-followers', 'FX-SM-IG1K', T(
      'Instagram 1000 Followers',
      '1000 متابع إنستغرام',
      'Instagram 1000 Abonnés',
      'Instagram 1000 Seguidores',
    ), T(
      'Public profile audience package delivered progressively within 24–72h.',
      'حزمة جمهور للحسابات العامة تُسلّم تدريجياً خلال 24–72 ساعة.',
      'Pack d’audience pour profil public livré progressivement sous 24 à 72 h.',
      'Paquete de audiencia para perfil público entregado progresivamente en 24–72 h.',
    ), 490, { is_featured: true }),

    product('social-media', 'tiktok-10000-views', 'FX-SM-TT10K', T(
      'TikTok 10,000 Views',
      '10000 مشاهدة تيك توك',
      'TikTok 10 000 Vues',
      'TikTok 10.000 Vistas',
    ), T(
      'Engagement service: 10,000 views delivered to a public TikTok video.',
      'خدمة تفاعل: 10000 مشاهدة تُسلّم لفيديو تيك توك عام.',
      'Service d’engagement : 10 000 vues livrées sur une vidéo TikTok publique.',
      'Servicio de interacción: 10.000 vistas entregadas en un vídeo público de TikTok.',
    ), 190, { is_best_seller: true }),

    product('social-media', 'telegram-1000-members', 'FX-SM-TG1K', T(
      'Telegram 1000 Members',
      '1000 عضو تيليغرام',
      'Telegram 1000 Membres',
      'Telegram 1000 Miembros',
    ), T(
      'Channel growth package: 1000 members added to your public Telegram channel.',
      'حزمة نمو القناة: إضافة 1000 عضو إلى قناتك العامة على تيليغرام.',
      'Pack de croissance : 1000 membres ajoutés à votre chaîne Telegram publique.',
      'Paquete de crecimiento: 1000 miembros añadidos a tu canal público de Telegram.',
    ), 690),

    product('recharge', 'mobile-topup-morocco-mad50', 'FX-RC-MA50', T(
      'Mobile Top-Up Morocco — 50 MAD',
      'شحن الهاتف المغربي — 50 درهم',
      'Recharge Mobile Maroc — 50 MAD',
      'Recarga Móvil Marruecos — 50 MAD',
    ), T(
      'Digital top-up of 50 MAD credit for supported Moroccan operators (Orange, inwi, Maroc Telecom).',
      'شحن رقمي برصيد 50 درهم للمشغلين المغاربة المدعومين (أورنج، إنوي، اتصالات المغرب).',
      'Recharge numérique de 50 MAD pour les opérateurs marocains supportés (Orange, inwi, Maroc Telecom).',
      'Recarga digital de 50 MAD para operadores marroquíes compatibles (Orange, inwi, Maroc Telecom).',
    ), 500, { is_featured: true }),

    product('recharge', 'mobile-topup-international-10eur', 'FX-RC-INT10', T(
      'International Mobile Top-Up — 10 EUR',
      'شحن دولي للهاتف — 10 يورو',
      'Recharge Mobile Internationale — 10 EUR',
      'Recarga Móvil Internacional — 10 EUR',
    ), T(
      'Digital top-up of 10 EUR credit for supported international operators.',
      'شحن رقمي برصيد 10 يورو للمشغلين الدوليين المدعومين.',
      'Recharge numérique de 10 EUR pour les opérateurs internationaux supportés.',
      'Recarga digital de 10 EUR para operadores internacionales compatibles.',
    ), 1000),

    product('android-technology', 'android-root-service', 'FX-AN-ROOT', T(
      'Android Root Service (Magisk, Remote)',
      'خدمة روت أندرويد (ماجيسك، عن بُعد)',
      'Service Root Android (Magisk, à distance)',
      'Servicio Root Android (Magisk, Remoto)',
    ), T(
      'Remote Android root assistance with Magisk setup on a compatible device. Phone becomes rooted at the end of the session.',
      'مساعدة عن بُعد لروت أندرويد مع إعداد ماجيسك على جهاز متوافق. يُروّت الهاتف في نهاية الجلسة.',
      'Assistance à distance pour rooter Android avec Magisk sur un appareil compatible.',
      'Asistencia remota para rootear Android con Magisk en un dispositivo compatible.',
    ), 1990, { is_featured: true, is_best_seller: true }),

    product('android-technology', 'bootloader-unlock-service', 'FX-AN-BL', T(
      'Bootloader Unlock Service (Remote)',
      'خدمة فتح البوتلودر (عن بُعد)',
      'Service Déverrouillage Bootloader (à distance)',
      'Servicio Desbloqueo de Bootloader (Remoto)',
    ), T(
      'Assisted bootloader unlock for supported Android devices, performed through an official or manufacturer-supported method.',
      'فتح البوتلودر بمساعدة للهواتف المدعومة، عبر طريقة رسمية أو مدعومة من المُصنّع.',
      'Déverrouillage du bootloader assisté pour appareils Android supportés.',
      'Desbloqueo de bootloader asistido para dispositivos Android compatibles.',
    ), 2490, { is_exclusive_offer: true }),

    product('android-technology', 'magisk-modules-premium-pack', 'FX-AN-MAG', T(
      'Magisk Modules — Premium Pack',
      'وحدات ماجيسك — الحزمة المميزة',
      'Modules Magisk — Pack Premium',
      'Módulos Magisk — Paquete Premium',
    ), T(
      'Curated collection of compatible Magisk modules with installation instructions, delivered digitally.',
      'مجموعة مختارة من وحدات ماجيسك المتوافقة مع تعليمات التثبيت، تُسلّم رقمياً.',
      'Collection de modules Magisk compatibles avec instructions d’installation, livrée numériquement.',
      'Colección de módulos Magisk compatibles con instrucciones de instalación, entrega digital.',
    ), 790, { is_best_seller: true }),

    product('android-technology', 'android-customization-pack', 'FX-AN-CUST', T(
      'Android Customization Pack',
      'حزمة تخصيص أندرويد',
      'Pack Personnalisation Android',
      'Paquete de Personalización Android',
    ), T(
      'Premium customization bundle: themes, overlays and tweak guides for a modern Android interface.',
      'حزمة تخصيص مميزة: ثيمات، أوفرلايات وأدلة تعديلات لواجهة أندرويد عصرية.',
      'Bundle de personnalisation premium : thèmes, overlays et guides de tweaks.',
      'Paquete premium de personalización: temas, overlays y guías de ajustes.',
    ), 990),

    product('android-technology', 'premium-android-utility-suite', 'FX-AN-UTIL', T(
      'Premium Android Utility Suite',
      'حزمة أدوات أندرويد المتقدمة',
      'Suite d’Utilitaires Android Premium',
      'Suite de Utilidades Android Premium',
    ), T(
      'Digital license pack for premium Android utilities with activation guidance.',
      'حزمة ترخيص رقمية لأدوات أندرويد المتقدمة مع إرشادات التفعيل.',
      'Pack de licence numérique pour utilitaires Android premium avec guide d’activation.',
      'Paquete de licencia digital para utilidades Android premium con guía de activación.',
    ), 1290, { is_featured: true }),

    product('other-services', 'custom-digital-request', 'FX-OT-CUSTOM', T(
      'Custom Digital Service Request',
      'طلب خدمة رقمية مخصصة',
      'Demande de Service Numérique Personnalisé',
      'Solicitud de Servicio Digital Personalizado',
    ), T(
      'Start a custom digital service request. Our team confirms scope and delivery on WhatsApp.',
      'ابدأ طلب خدمة رقمية مخصصة. يؤكد فريقنا النطاق والتسليم عبر واتساب.',
      'Lancez une demande de service numérique personnalisé. Notre équipe confirme le périmètre sur WhatsApp.',
      'Inicia una solicitud de servicio digital personalizado. Nuestro equipo confirma el alcance por WhatsApp.',
    ), 500, { delivery_method: 'manual' }),

    product('other-services', 'digital-tools-activation', 'FX-OT-ACT', T(
      'Premium Digital Tool Activation',
      'تفعيل أداة رقمية مميزة',
      'Activation d’Outil Numérique Premium',
      'Activación de Herramienta Digital Premium',
    ), T(
      'Activation package for premium digital tools, delivered with secure access instructions.',
      'حزمة تفعيل لأدوات رقمية مميزة، تُسلّم مع تعليمات وصول آمنة.',
      'Pack d’activation pour outils numériques premium avec instructions d’accès sécurisées.',
      'Paquete de activación para herramientas digitales premium con instrucciones de acceso seguras.',
    ), 1500),
  ];
}

export function defaultPaymentMethods() {
  const manual = (key, group, name, instructions, extra = {}) => ({
    id: uid('pm'),
    key,
    group,
    name_i18n: T(name, extra.ar || name, extra.fr || name, extra.es || name),
    provider: extra.provider || 'manual',
    mode: extra.mode || 'manual',
    enabled: extra.enabled ?? true,
    sort: extra.sort || 0,
    instructions_i18n: T(
      instructions,
      extra.ar_instructions || instructions,
      extra.fr_instructions || instructions,
      extra.es_instructions || instructions,
    ),
    config: extra.config || {},
  });

  return [
    // ---- Moroccan payments ----
    manual('cmi', 'moroccan', 'CMI (Moroccan Bank Card)', 'Pay by CMI card, then submit the transaction reference in checkout. Our team verifies the payment.', { sort: 1 }),
    manual('payzone', 'moroccan', 'Payzone', 'Pay through Payzone and submit your payment reference in checkout for verification.', { sort: 2 }),
    manual('bank_transfer_ma', 'moroccan', 'Moroccan Bank Transfer', 'Transfer to the ELU_XEE STORE bank account details sent on WhatsApp, then submit your transfer reference.', { sort: 3 }),
    manual('orange_money', 'moroccan', 'Orange Money', 'Send the amount to our Orange Money number and submit the transaction reference.', { sort: 4 }),
    manual('inwi_money', 'moroccan', 'inwi money', 'Send the amount to our inwi money number and submit the transaction reference.', { sort: 5 }),
    manual('visa_ma', 'moroccan', 'Moroccan Visa / Mastercard', 'Submit your Moroccan bank card payment reference; verification is done by our team before delivery.', { sort: 6 }),
    manual('mastercard_ma', 'moroccan', 'Moroccan Mastercard', 'Submit your Moroccan Mastercard payment reference; verification is done by our team before delivery.', { sort: 7 }),

    // ---- International payments ----
    manual('paypal', 'international', 'PayPal', 'Pay to the PayPal account configured by the store, then submit the PayPal transaction ID for verification.', { provider: 'paypal', sort: 1, config: { account: 'Bilalomari7878@gmail.com', accountType: 'Personal' } }),
    manual('stripe', 'international', 'Stripe (Visa / Mastercard)', 'Hosted Stripe card payment. Activated only when the store administrator configures Stripe keys.', { provider: 'stripe', mode: 'api', enabled: false, sort: 2 }),
    manual('visa', 'international', 'Visa (International)', 'Manual verification of your international Visa payment reference.', { sort: 3 }),
    manual('mastercard', 'international', 'Mastercard (International)', 'Manual verification of your international Mastercard payment reference.', { sort: 4 }),
    manual('apple_pay', 'international', 'Apple Pay', 'Apple Pay transfer reference submitted for verification by our team.', { sort: 5 }),
    manual('google_pay', 'international', 'Google Pay', 'Google Pay transfer reference submitted for verification by our team.', { sort: 6 }),
    manual('redotpay', 'international', 'RedotPay', 'RedotPay card payment reference submitted for verification.', { sort: 7 }),

    // ---- Digital / Crypto payments ----
    manual('binance_pay', 'digital', 'Binance Pay', 'Binance Pay reference submitted for verification. Only enabled when the store wallet is configured.', { mode: 'api', enabled: false, provider: 'binance_pay', sort: 1 }),
    manual('usdt', 'digital', 'USDT (TRC20)', 'Send USDT on TRC20 to the wallet address provided at checkout and submit the transaction hash.', { sort: 2 }),
    manual('usdc', 'digital', 'USDC', 'Send USDC to the wallet address provided at checkout and submit the transaction hash.', { sort: 3 }),
    manual('bitcoin', 'digital', 'Bitcoin (BTC)', 'Send BTC to the wallet address provided at checkout and submit the transaction hash.', { sort: 4 }),
    manual('ethereum', 'digital', 'Ethereum (ETH)', 'Send ETH to the wallet address provided at checkout and submit the transaction hash.', { sort: 5 }),
  ];
}

export function defaultSettings() {
  return {
    brand: {
      name: 'ELU_XEE STORE',
      slogan: 'YOUR DIGITAL WORLD. UNLOCKED.',
      whatsapp: '+34631371251',
      whatsappDisplay: '+34 631 371 251',
      email: 'support@eluxee.store',
      paypalAccount: 'Bilalomari7878@gmail.com',
    },
    currencies: {
      base: 'EUR',
      supported: ['EUR', 'MAD', 'USD'],
      rates: { EUR: 1, MAD: 10.8, USD: 1.08 },
      autoUpdate: false,
      ratesUpdatedAt: now(),
      ratesSource: 'manual (configure in Admin → Settings; enable automatic rates to fetch live rates)',
    },
    vipLevels: [
      { id: 'silver', name: 'Silver', discount_percent: 5, min_spend_cents: 10000, benefits: T('5% discount on every order', 'خصم 5% على كل طلب', '5% de réduction sur chaque commande', '5% de descuento en cada pedido') },
      { id: 'gold', name: 'Gold', discount_percent: 10, min_spend_cents: 30000, benefits: T('10% discount + priority delivery', 'خصم 10% + أولوية التسليم', '10% de réduction + livraison prioritaire', '10% de descuento + entrega prioritaria') },
      { id: 'vip', name: 'VIP Black', discount_percent: 15, min_spend_cents: 60000, benefits: T('15% discount + dedicated VIP support', 'خصم 15% + دعم VIP مخصص', '15% de réduction + support VIP dédié', '15% de descuento + soporte VIP dedicado') },
    ],
    homepage: {
      heroTitle_i18n: T('YOUR DIGITAL WORLD. UNLOCKED.', 'عالمك الرقمي. مفتوح.', 'VOTRE MONDE NUMÉRIQUE. DÉVERROUILLÉ.', 'TU MUNDO DIGITAL. DESBLOQUEADO.'),
      heroSubtitle_i18n: T(
        'Premium digital services: Free Fire, social media growth, recharge, Android root & technology tools — delivered with care.',
        'خدمات رقمية مميزة: فري فاير، نمو وسائل التواصل، الشحن، روت أندرويد وأدوات تقنية — تُسلّم بعناية.',
        'Services numériques premium : Free Fire, croissance réseaux sociaux, recharge, root Android et outils technologiques.',
        'Servicios digitales premium: Free Fire, crecimiento en redes, recarga, root Android y herramientas tecnológicas.',
      ),
      promoBanner_i18n: T(
        'Launch offer: use coupon ELUXEE10 for 10% off your first order.',
        'عرض الإطلاق: استخدم الكوبون ELUXEE10 للحصول على خصم 10% على أول طلب.',
        'Offre de lancement : utilisez le coupon ELUXEE10 pour -10% sur votre première commande.',
        'Oferta de lanzamiento: usa el cupón ELUXEE10 para un 10% de descuento en tu primer pedido.',
      ),
      featuredTitle_i18n: T('Featured Services', 'خدمات مميزة', 'Services Vedettes', 'Servicios Destacados'),
      sections: [
        { id: 'hero', type: 'hero', enabled: true },
        { id: 'categories', type: 'categories', enabled: true },
        { id: 'featured', type: 'featured', enabled: true },
        { id: 'offers', type: 'offers', enabled: true },
        { id: 'bestsellers', type: 'bestsellers', enabled: true },
        { id: 'android', type: 'android', enabled: true },
        { id: 'trust', type: 'trust', enabled: true },
      ],
    },
    store: {
      deliveryInfo_i18n: T(
        'Digital products are delivered after payment verification. Automatic delivery sends your private access data to your account order page; manual delivery is completed by our team, usually within minutes to a few hours.',
        'تُسلّم المنتجات الرقمية بعد التحقق من الدفع. التسليم التلقائي يرسل بيانات الوصول الخاصة إلى صفحة طلبك؛ التسليم اليدوي يتم من فريقنا عادة في دقائق إلى ساعات قليلة.',
        'Les produits numériques sont livrés après vérification du paiement. La livraison automatique envoie vos accès privés dans votre commande ; la livraison manuelle est réalisée par notre équipe.',
        'Los productos digitales se entregan tras verificar el pago. La entrega automática envía tus accesos privados a tu pedido; la entrega manual la realiza nuestro equipo.',
      ),
      policies_i18n: T(
        'Digital products are non-refundable once delivered. Support is available on WhatsApp for any delivery issue.',
        'المنتجات الرقمية غير قابلة للاسترداد بعد التسليم. الدعم متاح عبر واتساب لأي مشكلة في التسليم.',
        'Les produits numériques ne sont pas remboursables après livraison. Le support est disponible sur WhatsApp.',
        'Los productos digitales no son reembolsables tras la entrega. El soporte está disponible por WhatsApp.',
      ),
      paymentVerifyNote_i18n: T(
        'Manual payment methods require verification by our team. Your order is marked as paid only after the payment has been verified.',
        'طرق الدفع اليدوية تتطلب التحقق من فريقنا. يُعتبر الطلب مدفوعاً فقط بعد التحقق من الدفع.',
        'Les méthodes manuelles nécessitent une vérification par notre équipe. Une commande est payée uniquement après vérification.',
        'Los métodos manuales requieren verificación de nuestro equipo. Un pedido se marca como pagado solo tras la verificación.',
      ),
    },
    translations: {
      repository: 'https://github.com/mamababa1072-source/Elu_xee',
    },
  };
}

export const starterCoupon = () => ({
  id: uid('cpn'),
  code: 'ELUXEE10',
  type: 'percent',
  value: 10,
  min_subtotal_cents: 0,
  max_uses: 0,
  uses: 0,
  expires_at: null,
  active: true,
  is_active: true,
  vip_only: false,
  vip_level_id: null,
  created_at: now(),
});
