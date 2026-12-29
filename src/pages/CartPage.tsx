import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post, type Quote } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { EmptyState, ErrorBox, ProductImage, Spinner } from '../components/ui';

export default function CartPage() {
  const { t, pick, money, cart, setQty, removeFromCart, clearCart, cartCount, user } = useApp();
  const navigate = useNavigate();
  usePageTitle(t('cart'));
  const [coupon, setCoupon] = useState(() => { try { return localStorage.getItem('elu_coupon') || ''; } catch { return ''; } });
  const [appliedCoupon, setAppliedCoupon] = useState(() => { try { return localStorage.getItem('elu_coupon') || ''; } catch { return ''; } });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [couponMessage, setCouponMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const items = useMemo(() => cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity })), [cart]);

  useEffect(() => {
    if (!items.length) { setQuote(null); setError(null); return; }
    let cancelled = false;
    setLoading(true); setError(null);
    post<Quote>('/cart/quote', { items, coupon_code: appliedCoupon || undefined })
      .then((res) => { if (!cancelled) { setQuote(res); if (appliedCoupon && !res.coupon) { setAppliedCoupon(''); setCoupon(''); try { localStorage.removeItem('elu_coupon'); } catch { /* noop */ } } } })
      .catch((e) => { if (!cancelled) setError(e?.message || t('errorGeneric')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [items, appliedCoupon, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    setCouponMessage(null);
    if (!code) return;
    try {
      const res = await post<Quote>('/cart/quote', { items, coupon_code: code });
      if (!res.coupon) { setCouponMessage({ kind: 'err', text: t('couponInvalid') }); return; }
      setAppliedCoupon(code); setQuote(res);
      localStorage.setItem('elu_coupon', code);
      setCouponMessage({ kind: 'ok', text: t('couponApplied') });
    } catch (e: any) { setCouponMessage({ kind: 'err', text: e?.message || t('couponInvalid') }); }
  };
  const removeCoupon = () => { setAppliedCoupon(''); setCoupon(''); setCouponMessage(null); localStorage.removeItem('elu_coupon'); };

  if (!cart.length) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14">
        <h1 className="font-display text-2xl font-black text-white mb-6">{t('cart')}</h1>
        <EmptyState title={t('cartEmpty')}><Link to="/" className="btn btn-gold btn-md">{t('continueShopping')}</Link></EmptyState>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8">
      <div className="flex items-center justify-between gap-3 mb-6">
        <h1 className="font-display text-2xl md:text-3xl font-black text-white">{t('cart')} <span className="gold-text text-lg">({cartCount})</span></h1>
        <button onClick={() => { clearCart(); removeCoupon(); }} className="btn btn-ghost btn-sm">{t('remove')} {t('all').toLowerCase()}</button>
      </div>

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
        <div className="space-y-3">
          {cart.map((item) => (
            <div key={item.product_id} className="glass rounded-2xl p-4 flex gap-4 items-center">
              <Link to={`/product/${item.slug}`} className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden border border-[#D4AF37]/25 shrink-0 bg-[#0b0b0b]">
                {item.image ? <img src={item.image} alt={pick(item.name_i18n)} className="w-full h-full object-cover" /> : <ProductImage product={{ images: [] } as any} />}
              </Link>
              <div className="flex-1 min-w-0">
                <Link to={`/product/${item.slug}`} className="font-semibold text-white hover:text-[#F5D76E] block truncate">{pick(item.name_i18n)}</Link>
                <div className="text-xs text-[#a8a291] mt-1">{item.delivery_method === 'automatic' ? `⚡ ${t('instantDelivery')}` : `◈ ${t('manualDelivery')}`}</div>
                <div className="flex items-center justify-between gap-3 mt-3 flex-wrap">
                  <div className="inline-flex items-center rounded-xl border border-[#D4AF37]/35 overflow-hidden">
                    <button onClick={() => setQty(item.product_id, Math.max(1, item.quantity - 1))} className="px-3 py-1.5 text-[#F5D76E] hover:bg-white/5" aria-label="Decrease">−</button>
                    <span className="px-3 py-1.5 text-sm font-semibold min-w-[36px] text-center">{item.quantity}</span>
                    <button onClick={() => setQty(item.product_id, Math.min(20, item.quantity + 1))} className="px-3 py-1.5 text-[#F5D76E] hover:bg-white/5" aria-label="Increase">+</button>
                  </div>
                  <button onClick={() => removeFromCart(item.product_id)} className="text-xs text-[#fca5a5] hover:underline">{t('remove')}</button>
                </div>
              </div>
              <div className="text-end shrink-0">
                <div className="font-display font-bold text-golden">{money(item.price_cents * item.quantity)}</div>
                <div className="text-[11px] text-[#8b8574] mt-0.5">{money(item.price_cents)} × {item.quantity}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="glass-gold rounded-2xl p-5 space-y-4 lg:sticky lg:top-24">
          <h2 className="font-display font-bold text-[#F5D76E]">{t('orderSummary')}</h2>
          {error && <ErrorBox message={error} onRetry={() => setAppliedCoupon((c) => c)} />}

          <div className="space-y-2">
            <label className="text-xs text-[#a8a291]">{t('promoCode')}</label>
            {appliedCoupon ? (
              <div className="flex items-center justify-between rounded-xl border border-[#39FF14]/40 bg-[#39FF14]/8 px-3 py-2.5">
                <span className="text-sm font-semibold text-[#7dff70]">🎟️ {appliedCoupon}</span>
                <button onClick={removeCoupon} className="text-xs text-[#fca5a5] hover:underline">{t('removeCoupon')}</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} className="input !py-2 flex-1" placeholder={t('couponCode')} maxLength={32} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void applyCoupon(); } }} />
                <button onClick={() => void applyCoupon()} disabled={!coupon.trim()} className="btn btn-outline btn-sm">{t('apply')}</button>
              </div>
            )}
            {couponMessage && <div className={`text-xs ${couponMessage.kind === 'ok' ? 'text-[#7dff70]' : 'text-[#fca5a5]'}`}>{couponMessage.text}</div>}
          </div>

          {loading && !quote ? <Spinner /> : quote && (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-[#d8d3c6]"><span>{t('subtotal')}</span><span>{money(quote.subtotal_cents)}</span></div>
              {quote.coupon && <div className="flex justify-between text-[#7dff70]"><span>🎟️ {t('couponApplied')} · {quote.coupon.code}</span><span>−{money(quote.coupon.discount_cents)}</span></div>}
              {quote.vip && <div className="flex justify-between text-[#F5D76E]"><span>👑 {quote.vip.name} · {t('vipDiscount')} ({quote.vip.discount_percent}%)</span><span>−{money(quote.vip.discount_cents)}</span></div>}
              <div className="gold-line my-2" />
              <div className="flex justify-between items-center"><span className="font-semibold text-white">{t('total')}</span><span className="font-display text-xl font-black text-golden">{money(quote.total_cents)}</span></div>
              <div className="text-[11px] text-[#8b8574]">{t('verifyNote')}</div>
            </div>
          )}

          <button onClick={() => navigate('/checkout')} disabled={Boolean(error) || !quote} className="btn btn-gold btn-lg w-full">{t('proceedCheckout')} <span className="rtl:rotate-180">→</span></button>
          <Link to="/" className="btn btn-ghost btn-sm w-full">{t('continueShopping')}</Link>
        </div>
      </div>
    </div>
  );
}
