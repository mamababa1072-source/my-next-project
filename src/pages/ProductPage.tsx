import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, post, type Product, type Review } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { CategoryCard, EmptyState, ErrorBox, ProductGrid, ProductImage, SectionHeading, Spinner, Stars } from '../components/ui';

interface ProductPayload { product: Product; reviews: Review[]; related: Product[] }

export default function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { t, pick, money, addToCart, notify, whatsappLink, user, config, locale, currency } = useApp();
  const [data, setData] = useState<ProductPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  usePageTitle(data ? pick(data.product.name_i18n) : t('loading'));

  const load = useCallback(() => {
    setError(null);
    setData(null);
    api<ProductPayload>(`/products/${encodeURIComponent(slug || '')}`).then((res) => { setData(res); setActiveImage(0); setQty(1); }).catch((e) => setError(e?.status === 404 ? t('productNotFound') : (e?.message || t('errorGeneric'))));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="max-w-3xl mx-auto px-4 py-16"><ErrorBox message={error} onRetry={load} /><div className="text-center mt-6"><Link to="/" className="btn btn-outline btn-sm">{t('goHome')}</Link></div></div>;
  if (!data) return <div className="max-w-3xl mx-auto px-4"><Spinner label={t('loading')} /></div>;

  const { product, reviews, related } = data;
  const name = pick(product.name_i18n);
  const desc = pick(product.description_i18n);
  const category = config?.categories.find((c) => c.slug === product.category_slug);
  const accent = category?.accent || '#D4AF37';
  const images = product.images || [];
  const url = `${window.location.origin}/product/${product.slug}`;
  const maxQty = product.track_inventory && product.stock_quantity !== null ? Math.max(1, Math.min(product.stock_quantity, 20)) : 20;
  const discountPct = product.compare_at_cents && product.compare_at_cents > product.price_cents ? Math.round(100 - (product.price_cents / product.compare_at_cents) * 100) : 0;

  const onAdd = (goCheckout = false) => {
    addToCart(product, qty);
    if (goCheckout) { navigate('/checkout'); return; }
    notify(`${name} × ${qty} — ${t('addToCart')} ✓`);
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { setReviewMsg({ kind: 'err', text: t('loginToReview') }); return; }
    setReviewBusy(true); setReviewMsg(null);
    try {
      await post(`/products/${encodeURIComponent(product.slug)}/reviews`, { rating: reviewRating, body: reviewBody });
      setReviewBody('');
      setReviewMsg({ kind: 'ok', text: t('reviewSubmitted') });
      const refreshed = await api<ProductPayload>(`/products/${encodeURIComponent(product.slug)}`);
      setData(refreshed);
    } catch (err: any) {
      setReviewMsg({ kind: 'err', text: err?.message || t('errorGeneric') });
    } finally { setReviewBusy(false); }
  };

  const deliveryInfo = (product.delivery_instructions_i18n && pick(product.delivery_instructions_i18n)) || pick(config?.store.deliveryInfo_i18n) || '';

  return (
    <div>
      <div className="border-b border-[#D4AF37]/15" style={{ background: `radial-gradient(ellipse 60% 100% at 15% 0%, ${accent}22, transparent 60%), #050505` }}>
        <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-5">
          <nav className="text-xs text-[#a8a291] flex items-center gap-2 flex-wrap" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-[#F5D76E]">{t('home')}</Link><span className="opacity-50">/</span>
            {category && <><Link to={`/category/${category.slug}`} className="hover:text-[#F5D76E]">{pick(category.name_i18n)}</Link><span className="opacity-50">/</span></>}
            <span className="text-[#F5D76E] truncate max-w-[50vw]">{name}</span>
          </nav>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8 grid lg:grid-cols-[1.05fr_1fr] gap-8 items-start">
        {/* ---------- GALLERY ---------- */}
        <div className="space-y-3 lg:sticky lg:top-24">
          <div className="rounded-2xl overflow-hidden border bg-[#0b0b0b] aspect-[4/3] relative" style={{ borderColor: `${accent}45` }}>
            {images[activeImage] ? (
              <img src={images[activeImage]} alt={name} className="w-full h-full object-cover" />
            ) : <ProductImage product={product} />}
            <div className="absolute top-3 start-3 flex flex-wrap gap-2">
              {product.is_exclusive_offer && <span className="badge badge-red">{t('exclusiveOffer')}</span>}
              {product.is_best_seller && <span className="badge badge-neon">{t('bestSeller')}</span>}
              {product.is_featured && <span className="badge">{t('featured')}</span>}
              {discountPct > 0 && <span className="badge badge-red font-bold">-{discountPct}%</span>}
            </div>
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, i) => (
                <button key={img + i} onClick={() => setActiveImage(i)} className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition ${i === activeImage ? 'border-[#F5D76E]' : 'border-transparent opacity-60 hover:opacity-100'}`} aria-label={`Image ${i + 1}`}>
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="hidden lg:block glass rounded-2xl p-4 text-xs text-[#a8a291] space-y-1.5">
            <div className="font-display font-bold text-[#F5D76E] text-sm mb-1">{t('deliveryInfo')}</div>
            <p className="whitespace-pre-line leading-relaxed">{deliveryInfo}</p>
          </div>
        </div>

        {/* ---------- DETAILS ---------- */}
        <div className="space-y-5">
          <h1 className="font-display text-2xl md:text-3xl font-black text-white leading-tight">{name}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="inline-flex items-center gap-1.5"><Stars rating={product.rating} size="md" /><span className="text-[#a8a291] text-xs">({product.review_count})</span></span>
            <span className="text-xs text-[#8b8574]">SKU: {product.sku}</span>
            {product.in_stock ? <span className="badge badge-neon">● {t('inStock')}</span> : <span className="badge badge-red">● {t('outOfStock')}</span>}
          </div>

          <div className="glass-gold rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="font-display text-3xl md:text-4xl font-black text-golden">{money(product.price_cents)}</div>
              {product.compare_at_cents && product.compare_at_cents > product.price_cents && (
                <>
                  <div className="text-base text-[#8b8574] line-through">{money(product.compare_at_cents)}</div>
                  <span className="badge badge-red">{t('save', { v: money(product.compare_at_cents - product.price_cents) })}</span>
                </>
              )}
            </div>
            <div className="text-xs text-[#a8a291] flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className={product.delivery_method === 'automatic' ? 'neon-text' : 'gold-text'}>
                {product.delivery_method === 'automatic' ? `⚡ ${t('instantDelivery')}` : `◈ ${t('manualDelivery')}`}
              </span>
              {product.track_inventory && product.stock_quantity !== null && <span>{t('stock')}: {product.stock_quantity}</span>}
              <span>{t('deliveryAutomatic') === 'Automatic' ? '' : ''}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center rounded-xl border border-[#D4AF37]/35 overflow-hidden">
                <button onClick={() => setQty((n) => Math.max(1, n - 1))} disabled={qty <= 1} className="px-3.5 py-2.5 text-lg text-[#F5D76E] hover:bg-white/5 disabled:opacity-35" aria-label="Decrease quantity">−</button>
                <span className="px-4 py-2.5 font-semibold min-w-[44px] text-center" aria-label={t('quantity')}>{qty}</span>
                <button onClick={() => setQty((n) => Math.min(maxQty, n + 1))} disabled={qty >= maxQty} className="px-3.5 py-2.5 text-lg text-[#F5D76E] hover:bg-white/5 disabled:opacity-35" aria-label="Increase quantity">+</button>
              </div>
              <button onClick={() => onAdd(false)} disabled={!product.in_stock} className="btn btn-gold btn-lg flex-1 min-w-[160px]">{t('addToCart')}</button>
              <button onClick={() => onAdd(true)} disabled={!product.in_stock} className="btn btn-neon btn-lg flex-1 min-w-[140px]">{t('buyNow')}</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={whatsappLink(`ELU_XEE STORE — ${t('whatsappPrefill')} ${name} (${url})`)} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">💬 {t('askWhatsApp')}</a>
              <Link to={`/category/${product.category_slug}`} className="btn btn-ghost btn-sm">◈ {category ? pick(category.name_i18n) : t('categories')}</Link>
            </div>
            <p className="text-[11px] text-[#8b8574] leading-relaxed">🛡️ {t('verifyNote')}</p>
          </div>

          <div className="glass rounded-2xl p-5 lg:hidden">
            <div className="font-display font-bold text-[#F5D76E] text-sm mb-2">{t('deliveryInfo')}</div>
            <p className="text-xs text-[#d8d3c6] whitespace-pre-line leading-relaxed">{deliveryInfo}</p>
          </div>

          <div className="glass rounded-2xl p-5">
            <h2 className="font-display font-bold text-[#F5D76E] mb-3">{t('description')}</h2>
            <p className="text-sm md:text-[15px] text-[#d8d3c6] leading-relaxed whitespace-pre-line">{desc}</p>
          </div>

          {/* ---------- REVIEWS ---------- */}
          <div className="glass rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-[#F5D76E]">{t('reviews')}</h2>
              <span className="inline-flex items-center gap-2 text-xs text-[#a8a291]"><Stars rating={product.rating} /> ({product.review_count})</span>
            </div>
            {reviews.length === 0 && <p className="text-sm text-[#a8a291]">{t('noReviews')}</p>}
            <ul className="space-y-3">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-semibold text-white">{r.author}</span>
                    <span className="text-[#8b8574]">{String(r.created_at).slice(0, 10)}</span>
                  </div>
                  <Stars rating={r.rating} />
                  <p className="text-sm text-[#d8d3c6] mt-1.5 leading-relaxed whitespace-pre-wrap">{r.body}</p>
                </li>
              ))}
            </ul>
            {user ? (
              <form onSubmit={submitReview} className="rounded-xl border border-[#D4AF37]/25 bg-[#0b0b0b]/70 p-4 space-y-3">
                <div className="font-semibold text-sm text-white">{t('writeReview')}</div>
                <div className="flex items-center gap-1.5" role="radiogroup" aria-label={t('rating')}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button type="button" key={n} onClick={() => setReviewRating(n)} className={`text-2xl transition ${n <= reviewRating ? 'text-[#F5D76E]' : 'text-white/20'}`} aria-label={t('stars', { n })} aria-pressed={n === reviewRating}>★</button>
                  ))}
                  <span className="text-xs text-[#a8a291] ms-2">{t('stars', { n: reviewRating })}</span>
                </div>
                <textarea value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} className="input min-h-[84px]" placeholder={t('yourReview')} maxLength={600} required aria-label={t('yourReview')} />
                <div className="flex items-center gap-3">
                  <button type="submit" disabled={reviewBusy || reviewBody.trim().length < 3} className="btn btn-gold btn-sm">{reviewBusy ? t('loading') : t('submitReview')}</button>
                  {reviewMsg && <span className={`text-xs ${reviewMsg.kind === 'ok' ? 'text-[#7dff70]' : 'text-[#fca5a5]'}`}>{reviewMsg.text}</span>}
                </div>
              </form>
            ) : (
              <div className="text-sm text-[#a8a291]">{t('loginToReview')} <Link to="/login" className="text-[#F5D76E] underline">{t('login')}</Link></div>
            )}
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-12">
          <SectionHeading eyebrow={category ? pick(category.name_i18n) : ''} title={t('relatedProducts')} />
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  );
}
