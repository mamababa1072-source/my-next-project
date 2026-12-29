import React from 'react';
import { Link } from 'react-router-dom';
import type { Category, Product } from '../lib/api';
import { useApp } from '../lib/state';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-[#b9b29f]">
      <div className="h-9 w-9 rounded-full border-2 border-[#D4AF37]/25 border-t-[#F5D76E] animate-spin" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <div className="glass rounded-2xl p-6 text-center">
      <p className="text-[#fca5a5] text-sm">{message}</p>
      {onRetry && <button onClick={onRetry} className="btn btn-outline btn-sm mt-4">{t('retry')}</button>}
    </div>
  );
}

export function Stars({ rating, size = 'sm' }: { rating: number | null | undefined; size?: 'sm' | 'md' }) {
  const safe = typeof rating === 'number' && Number.isFinite(rating) ? rating : 0;
  const full = Math.round(safe);
  return (
    <span className={`inline-flex ${size === 'sm' ? 'text-xs' : 'text-base'} gap-0.5`} aria-label={`${safe.toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= full ? 'text-[#F5D76E]' : 'text-white/15'}>★</span>
      ))}
    </span>
  );
}

export function SectionHeading({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
      <div>
        {eyebrow && <div className="text-[11px] tracking-[0.3em] uppercase text-[#F5D76E]/80 mb-2">{eyebrow}</div>}
        <h2 className="font-display text-2xl md:text-3xl font-bold text-white">{title}</h2>
        {subtitle && <p className="text-sm text-[#b9b29f] mt-2 max-w-2xl">{subtitle}</p>}
        <div className="gold-line w-24 mt-3" />
      </div>
      {action}
    </div>
  );
}

const CATEGORY_ICONS: Record<string, string> = { fire: '🔥', share: '📣', bolt: '⚡', android: '🤖', grid: '✦', star: '★', gift: '🎁', shield: '🛡️', code: '⌘', crown: '👑' };

export function categoryIcon(icon: string) {
  return CATEGORY_ICONS[icon] || '✦';
}

export function ProductImage({ product, className = '' }: { product: { name_i18n: Product['name_i18n']; images?: string[]; category_slug?: string }; className?: string }) {
  const { pick, config } = useApp();
  const [failed, setFailed] = React.useState(false);
  const src = product.images?.[0];
  const cat = config?.categories.find((c) => c.slug === product.category_slug);
  const accent = cat?.accent || '#D4AF37';
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={pick(product.name_i18n)}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }
  const name = pick(product.name_i18n);
  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center gap-2 relative overflow-hidden ${className}`}
      style={{ background: `radial-gradient(circle at 30% 20%, ${accent}33, transparent 60%), linear-gradient(145deg, #161616, #070707)` }}
      aria-label={name}
    >
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(rgba(212,175,55,.16) 1px, transparent 1px), linear-gradient(90deg, rgba(212,175,55,.16) 1px, transparent 1px)', backgroundSize: '26px 26px' }} />
      <span className="text-3xl md:text-4xl relative" style={{ filter: `drop-shadow(0 0 12px ${accent})` }}>{categoryIcon(cat?.icon || 'star')}</span>
      <span className="font-display text-[11px] tracking-[0.25em] uppercase px-3 text-center line-clamp-2 relative" style={{ color: accent }}>{name.split(' ').slice(0, 3).join(' ')}</span>
    </div>
  );
}

export function ProductCard({ product, accent = '#D4AF37' }: { product: Product; accent?: string }) {
  const { t, pick, money, addToCart, notify, whatsappLink, locale } = useApp();
  const name = pick(product.name_i18n);
  const desc = pick(product.description_i18n);
  const url = `${window.location.origin}/product/${product.slug}`;
  const onAdd = () => {
    addToCart(product, 1);
    notify(`${name} — ${t('addToCart')} ✓`);
  };
  return (
    <article className="glass card-hover rounded-2xl overflow-hidden flex flex-col relative group" style={{ borderColor: `${accent}33` }}>
      <Link to={`/product/${product.slug}`} className="block relative aspect-[4/3] overflow-hidden bg-[#0b0b0b]" aria-label={name}>
        <ProductImage product={{ ...product, category_slug: product.category_slug }} className="transition-transform duration-500 group-hover:scale-105" />
        <div className="absolute top-2 start-2 flex flex-wrap gap-1.5 max-w-[85%]">
          {product.is_exclusive_offer && <span className="badge badge-red">{t('exclusiveOffer')}</span>}
          {product.is_best_seller && <span className="badge badge-neon">{t('bestSeller')}</span>}
          {product.is_featured && !product.is_exclusive_offer && !product.is_best_seller && <span className="badge">{t('featured')}</span>}
        </div>
        {product.compare_at_cents && product.compare_at_cents > product.price_cents && (
          <div className="absolute bottom-2 start-2 badge badge-red font-bold">
            -{Math.round(100 - (product.price_cents / product.compare_at_cents) * 100)}%
          </div>
        )}
      </Link>
      <div className="p-4 flex flex-col flex-1 gap-2">
        <Link to={`/product/${product.slug}`} className="font-semibold text-[15px] leading-snug text-white hover:text-[#F5D76E] transition-colors line-clamp-2">{name}</Link>
        <p className="text-xs text-[#a8a291] line-clamp-2 leading-relaxed">{desc}</p>
        <div className="flex items-center justify-between gap-2 text-xs text-[#a8a291]">
          <span className="inline-flex items-center gap-1"><Stars rating={product.rating} /> <span className="opacity-70">({product.review_count ?? 0})</span></span>
          <span className={product.delivery_method === 'automatic' ? 'neon-text' : 'gold-text'}>
            {product.delivery_method === 'automatic' ? `⚡ ${t('instantDelivery')}` : `◈ ${t('manualDelivery')}`}
          </span>
        </div>
        <div className="mt-auto pt-2 flex items-end justify-between gap-2">
          <div>
            <div className="font-display text-lg font-bold text-[#F5D76E]">{money(product.price_cents)}</div>
            {product.compare_at_cents && product.compare_at_cents > product.price_cents && (
              <div className="text-[11px] text-[#8b8574] line-through">{money(product.compare_at_cents)}</div>
            )}
          </div>
          <div className="text-[11px] text-end">
            {product.in_stock ? (
              product.track_inventory && product.stock_quantity !== null && product.stock_quantity <= 5
                ? <span className="text-[#ffb86b]">{t('onlyLeft', { n: product.stock_quantity })}</span>
                : <span className="text-[#7dff70]">● {t('inStock')}</span>
            ) : <span className="text-[#fca5a5]">● {t('outOfStock')}</span>}
          </div>
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={onAdd} disabled={!product.in_stock} className="btn btn-gold btn-sm flex-1">{t('addToCart')}</button>
          <a
            href={whatsappLink(`ELU_XEE STORE — ${t('whatsappPrefill')} ${name} (${url})`)}
            target="_blank" rel="noopener noreferrer"
            className="btn btn-neon btn-sm px-3" aria-label={t('askWhatsApp')} title={t('askWhatsApp')}
          >💬</a>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: Product[] }) {
  const { config } = useApp();
  return (
    <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-5">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} accent={config?.categories.find((c) => c.slug === p.category_slug)?.accent || '#D4AF37'} />
      ))}
    </div>
  );
}

export function CategoryCard({ category }: { category: Category }) {
  const { pick, t, locale } = useApp();
  return (
    <Link
      to={`/category/${category.slug}`}
      className="glass card-hover rounded-2xl p-5 flex flex-col gap-3 relative overflow-hidden group"
      style={{ borderColor: `${category.accent}40` }}
    >
      <div className="absolute -top-12 -end-12 w-36 h-36 rounded-full blur-2xl opacity-25 group-hover:opacity-45 transition-opacity" style={{ background: category.accent }} />
      <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl relative" style={{ background: `${category.accent}1f`, border: `1px solid ${category.accent}55`, boxShadow: `0 0 22px -8px ${category.accent}` }}>
        {category.image ? <img src={category.image} alt="" className="w-full h-full object-cover rounded-xl" /> : categoryIcon(category.icon)}
      </div>
      <h3 className="font-display font-bold text-white text-lg leading-snug relative">{pick(category.name_i18n)}</h3>
      <p className="text-xs text-[#a8a291] line-clamp-2 leading-relaxed relative">{pick(category.description_i18n)}</p>
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold relative" style={{ color: category.accent }}>
        {t('viewCategory')} <span className="rtl:rotate-180">→</span>
      </span>
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="glass rounded-2xl p-10 text-center">
      <div className="text-4xl mb-3 opacity-70">✦</div>
      <p className="text-[#cbc5b4]">{title}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`glass-gold rounded-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D4AF37]/20 sticky top-0 bg-[#0c0c0c]/95 backdrop-blur z-10">
          <h3 className="font-display font-bold text-[#F5D76E]">{title}</h3>
          <button onClick={onClose} className="btn btn-ghost btn-sm px-2.5" aria-label="Close">✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function PaymentStatusBadge({ status }: { status: string }) {
  const { t } = useApp();
  const cls = status === 'verified' ? 'badge-neon' : status === 'failed' ? 'badge-red' : status === 'pending_verification' ? 'badge' : 'badge-muted';
  return <span className={`badge ${cls}`}>{t(`pay_${status}`)}</span>;
}

export function OrderStatusBadge({ status }: { status: string }) {
  const { t } = useApp();
  const cls = status === 'delivered' ? 'badge-neon' : status === 'paid' ? 'badge' : status === 'cancelled' ? 'badge-red' : 'badge-muted';
  return <span className={`badge ${cls}`}>{t(`status_${status}`)}</span>;
}
