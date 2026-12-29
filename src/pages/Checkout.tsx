import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post, type Order, type PublicPaymentMethod, type Quote } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { ErrorBox, PaymentStatusBadge, Spinner } from '../components/ui';

interface CreateResult { order: Order; payment: { method: string; mode: string; provider: string; account: string | null; instructions_i18n: Record<string, string>; reference_label: Record<string, string> | null } }

const GROUPS: { id: PublicPaymentMethod['group']; labelKey: string }[] = [
  { id: 'moroccan', labelKey: 'moroccanPayments' },
  { id: 'international', labelKey: 'internationalPayments' },
  { id: 'digital', labelKey: 'digitalPayments' },
];

export default function Checkout() {
  const navigate = useNavigate();
  const { t, pick, money, cart, config, user, locale, notify, clearCart, reloadConfig, whatsappLink } = useApp();
  usePageTitle(t('checkout'));

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [country, setCountry] = useState('');
  const [gameId, setGameId] = useState('');
  const [note, setNote] = useState('');
  const [methodKey, setMethodKey] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [reference, setReference] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  const [refMessage, setRefMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [providerBusy, setProviderBusy] = useState(false);
  const [currentOrder, setCurrentOrder] = useState<Order | null>(null);

  const storedCoupon = useMemo(() => { try { return localStorage.getItem('elu_coupon') || ''; } catch { return ''; } }, []);
  const items = useMemo(() => cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity })), [cart]);

  useEffect(() => { void reloadConfig(); }, [reloadConfig]);
  useEffect(() => {
    if (!items.length) return;
    let cancelled = false;
    post<Quote>('/cart/quote', { items, coupon_code: storedCoupon || undefined })
      .then((q) => { if (!cancelled) { setQuote(q); setQuoteError(null); } })
      .catch((e) => { if (!cancelled) setQuoteError(e?.message || t('errorGeneric')); });
    return () => { cancelled = true; };
  }, [items, storedCoupon]); // eslint-disable-line react-hooks/exhaustive-deps

  const methods = config?.payment_methods || [];
  const grouped = GROUPS.map((g) => ({ ...g, methods: methods.filter((m) => m.group === g.id) })).filter((g) => g.methods.length > 0);
  const selected = methods.find((m) => m.key === methodKey) || null;

  useEffect(() => {
    if (!result && !methodKey && methods.length) {
      const first = methods.find((m) => m.key === 'paypal') || methods[0];
      if (first) setMethodKey(first.key);
    }
  }, [methods, methodKey, result]);

  // Poll order status after creation (for API redraws / verifications)
  useEffect(() => {
    if (!currentOrder || currentOrder.payment_status === 'verified' || currentOrder.status === 'delivered' || currentOrder.status === 'cancelled') return;
    const timer = setInterval(async () => {
      try {
        const res = await api<{ order: Order }>(`/me/orders/${encodeURIComponent(currentOrder.code)}`);
        setCurrentOrder(res.order);
        if (res.order.payment_status !== currentOrder.payment_status) notify(`${t('paymentStatus')}: ${t(`pay_${res.order.payment_status}`)}`);
        if (res.order.status === 'delivered' || res.order.payment_status === 'verified') setCurrentOrder(res.order);
      } catch { /* keep current state */ }
    }, 12000);
    return () => clearInterval(timer);
  }, [currentOrder?.code, currentOrder?.status, currentOrder?.payment_status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cart.length && !result && !currentOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 text-center">
        <h1 className="font-display text-2xl font-black text-white mb-4">{t('checkout')}</h1>
        <p className="text-[#a8a291] mb-5">{t('cartEmpty')}</p>
        <Link to="/" className="btn btn-gold btn-md">{t('continueShopping')}</Link>
      </div>
    );
  }

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selected) { setError(t('methodsUnavailable')); return; }
    setBusy(true);
    try {
      const res = await post<CreateResult>('/orders', {
        items,
        customer: { name, email, phone, country, game_id: gameId || undefined },
        payment_method: selected.key,
        coupon_code: storedCoupon || undefined,
        note: note || undefined,
      });
      setResult(res);
      setCurrentOrder(res.order);
      clearCart();
      try { localStorage.removeItem('elu_coupon'); } catch { /* noop */ }
      notify(`${t('orderCreated')}: ${res.order.code}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      // Auto-launch hosted providers
      if (selected.mode === 'api' && selected.provider === 'stripe') await startStripe(res.order.code);
    } catch (err: any) {
      setError(err?.message || t('errorGeneric'));
    } finally { setBusy(false); }
  };

  const startStripe = async (code: string) => {
    setProviderBusy(true); setError(null);
    try {
      const res = await post<{ url: string }>('/payments/stripe/checkout', { order_code: code, locale });
      if (res.url) window.location.href = res.url;
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setProviderBusy(false); }
  };

  const startPaypal = async (code: string) => {
    setProviderBusy(true); setError(null);
    try {
      const res = await post<{ paypal_order_id: string; url: string | null }>('/payments/paypal/create', { order_code: code, origin: window.location.origin });
      if (res.url) window.location.href = res.url;
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setProviderBusy(false); }
  };

  const startBinance = async (code: string) => {
    setProviderBusy(true); setError(null);
    try {
      const res = await post<{ checkout_url?: string; qrcode?: string; deeplink?: string }>('/payments/binance/create', { order_code: code });
      const url = res.checkout_url || res.qrcode || res.deeplink;
      if (url) window.location.href = url;
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setProviderBusy(false); }
  };

  const submitReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentOrder) return;
    setRefMessage(null); setRefBusy(true);
    try {
      const res = await post<{ order: Order }>(`/orders/${encodeURIComponent(currentOrder.code)}/payment-ref`, { email: currentOrder.customer.email, reference, note: note || undefined });
      setCurrentOrder(res.order);
      setRefMessage({ kind: 'ok', text: t('referenceSubmitted') });
      setReference('');
    } catch (err: any) { setRefMessage({ kind: 'err', text: err?.message || t('errorGeneric') }); } finally { setRefBusy(false); }
  };

  const copy = (text: string) => { navigator.clipboard?.writeText(text).then(() => notify(t('copied'))).catch(() => undefined); };

  // ---------- ORDER CREATED VIEW ----------
  if (result && currentOrder) {
    const payment = result.payment;
    const instructions = pick(payment.instructions_i18n as any) || '';
    const refLabel = payment.reference_label ? pick(payment.reference_label as any) : '';
    const isVerified = currentOrder.payment_status === 'verified' || currentOrder.status === 'delivered';
    return (
      <div className="max-w-4xl mx-auto px-4 md:px-6 py-8 space-y-5">
        <div className="glass-gold rounded-2xl p-6 text-center space-y-2">
          <div className="text-4xl">{isVerified ? '✅' : '🧾'}</div>
          <h1 className="font-display text-2xl font-black text-golden">{isVerified ? t('deliveryReady') : t('orderCreated')}</h1>
          <p className="text-sm text-[#d8d3c6]">{isVerified ? t('deliveredLabel') : t('nextStepPayment')}</p>
          <div className="inline-flex items-center gap-2 mt-2 rounded-xl border border-[#D4AF37]/40 bg-[#0b0b0b] px-4 py-2">
            <span className="text-xs text-[#a8a291]">{t('orderCode')}:</span>
            <span className="font-display font-bold text-[#F5D76E] tracking-wider">{currentOrder.code}</span>
            <button onClick={() => copy(currentOrder.code)} className="btn btn-ghost btn-sm !px-2">{t('copy')}</button>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-3">
            <PaymentStatusBadge status={currentOrder.payment_status} />
            <span className="badge badge-muted">{payment.method}</span>
          </div>
        </div>

        {error && <ErrorBox message={error} />}

        {!isVerified && (
          <div className="glass rounded-2xl p-6 space-y-4">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('paymentInstructions')}</h2>
            <div className="rounded-xl border border-[#D4AF37]/25 bg-[#0b0b0b]/80 p-4 text-sm text-[#d8d3c6] whitespace-pre-line leading-relaxed">{instructions}</div>
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4">
                <div className="text-xs text-[#a8a291] mb-1">{t('total')}</div>
                <div className="font-display text-xl font-black text-golden">{money(currentOrder.total_cents)}</div>
              </div>
              {payment.account && (
                <div className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4">
                  <div className="text-xs text-[#a8a291] mb-1">{t('payTo')}</div>
                  <div className="font-semibold text-white break-all">{payment.account}</div>
                  <button onClick={() => copy(payment.account as string)} className="text-xs text-[#F5D76E] hover:underline mt-1">{t('copy')}</button>
                </div>
              )}
            </div>

            {payment.mode === 'api' && (
              <div className="flex flex-wrap gap-2">
                {payment.provider === 'stripe' && <button onClick={() => void startStripe(currentOrder.code)} disabled={providerBusy} className="btn btn-gold btn-md">{providerBusy ? t('redirecting') : t('cardPayStripe')}</button>}
                {payment.provider === 'paypal' && <button onClick={() => void startPaypal(currentOrder.code)} disabled={providerBusy} className="btn btn-gold btn-md">{providerBusy ? t('redirecting') : t('payWithPayPal')}</button>}
                {payment.provider === 'binance_pay' && <button onClick={() => void startBinance(currentOrder.code)} disabled={providerBusy} className="btn btn-gold btn-md">{providerBusy ? t('redirecting') : t('payWithBinance')}</button>}
              </div>
            )}

            {!isVerified && (
              <form onSubmit={submitReference} className="space-y-3 border-t border-white/5 pt-4">
                <label className="text-sm font-semibold text-white block">{refLabel || t('paymentRefLabel')}</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input value={reference} onChange={(e) => setReference(e.target.value)} className="input flex-1" placeholder={t('paymentRefLabel')} maxLength={140} required />
                  <button type="submit" disabled={refBusy || reference.trim().length < 3} className="btn btn-neon btn-md shrink-0">{refBusy ? t('loading') : t('submitReference')}</button>
                </div>
                {refMessage && <div className={`text-xs ${refMessage.kind === 'ok' ? 'text-[#7dff70]' : 'text-[#fca5a5]'}`}>{refMessage.text}</div>}
                <p className="text-[11px] text-[#8b8574]">{t('verifyNote')}</p>
              </form>
            )}
          </div>
        )}

        <div className="glass rounded-2xl p-5 space-y-3">
          <h3 className="font-display font-bold text-[#F5D76E]">{t('orderSummary')}</h3>
          {currentOrder.items.map((it, i) => (
            <div key={`${it.product_id}-${i}`} className="flex justify-between text-sm text-[#d8d3c6]"><span>{pick(it.name_i18n)} × {it.quantity}</span><span>{money(it.line_total_cents)}</span></div>
          ))}
          <div className="gold-line" />
          <div className="flex justify-between font-semibold"><span className="text-white">{t('total')}</span><span className="text-golden">{money(currentOrder.total_cents)}</span></div>
        </div>

        <div className="flex flex-wrap gap-2 justify-center">
          <Link to="/checkout" className="btn btn-gold btn-md">{t('goToTrack')} <span className="rtl:rotate-180">→</span></Link>
          <a href={whatsappLink(`ELU_XEE STORE — ${t('whatsappPrefill')} ${t('orderCode')} ${currentOrder.code}`)} target="_blank" rel="noopener noreferrer" className="btn btn-neon btn-md">💬 {t('chatWhatsApp')}</a>
          <Link to="/account" className="btn btn-outline btn-md">{t('myOrders')}</Link>
        </div>
      </div>
    );
  }

  // ---------- CHECKOUT FORM ----------
  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8">
      <div className="flex items-center justify-between gap-3 mb-6">
        <h1 className="font-display text-2xl md:text-3xl font-black text-white">{t('secureCheckout')}</h1>
        <Link to="/cart" className="btn btn-ghost btn-sm"><span className="rtl:rotate-180">←</span> {t('backToCart')}</Link>
      </div>

      <form onSubmit={placeOrder} className="grid lg:grid-cols-[1.35fr_1fr] gap-6 items-start">
        <div className="space-y-5">
          <div className="glass rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('yourName')} & {t('contact')}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="lbl">{t('yourName')} *</label><input value={name} onChange={(e) => setName(e.target.value)} className="input" required minLength={2} maxLength={80} autoComplete="name" /></div>
              <div><label className="lbl">{t('emailLabel')} *</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required maxLength={140} autoComplete="email" readOnly={Boolean(user)} /></div>
              <div><label className="lbl">{t('phone')} *</label><input value={phone} onChange={(e) => setPhone(e.target.value)} className="input" required minLength={5} maxLength={40} autoComplete="tel" placeholder="+34 …" /></div>
              <div><label className="lbl">{t('country')} *</label><input value={country} onChange={(e) => setCountry(e.target.value)} className="input" required maxLength={60} autoComplete="country-name" /></div>
              <div className="sm:col-span-2"><label className="lbl">{t('gameId')}</label><input value={gameId} onChange={(e) => setGameId(e.target.value)} className="input" maxLength={80} /></div>
              <div className="sm:col-span-2"><label className="lbl">{t('orderNote')}</label><textarea value={note} onChange={(e) => setNote(e.target.value)} className="input min-h-[70px]" maxLength={400} /></div>
            </div>
            {!user && <p className="text-xs text-[#a8a291]">{t('haveAccount')} <Link to="/login" className="text-[#F5D76E] underline">{t('login')}</Link></p>}
          </div>

          <div className="glass rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('paymentMethod')}</h2>
            {methods.length === 0 && <p className="text-sm text-[#fca5a5]">{t('methodsUnavailable')}</p>}
            {grouped.map((g) => (
              <div key={g.id} className="space-y-2">
                <div className="text-[11px] tracking-[0.25em] uppercase text-[#F5D76E]/80 font-semibold">{t(g.labelKey)}</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {g.methods.map((m) => (
                    <label key={m.key} className={`relative flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition ${methodKey === m.key ? 'border-[#D4AF37] bg-[#D4AF37]/10 shadow-[0_0_24px_-10px_#D4AF37]' : 'border-white/8 bg-[#0b0b0b]/70 hover:border-[#D4AF37]/40'}`}>
                      <input type="radio" name="payment_method" value={m.key} checked={methodKey === m.key} onChange={() => setMethodKey(m.key)} className="mt-1 accent-[#D4AF37]" />
                      <span className="flex-1">
                        <span className="block font-semibold text-white text-sm">{pick(m.name_i18n)}</span>
                        <span className="block text-[11px] text-[#a8a291] mt-0.5">{m.mode === 'api' ? `⚡ ${t('deliveryAutomatic')}` : `◈ ${t('manualDelivery')}`}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-gold rounded-2xl p-5 space-y-4 lg:sticky lg:top-24">
          <h2 className="font-display font-bold text-[#F5D76E]">{t('orderSummary')}</h2>
          {quoteError && <ErrorBox message={quoteError} />}
          {!quote && !quoteError && <Spinner />}
          {quote && (
            <>
              <div className="space-y-2 max-h-[240px] overflow-auto pe-1">
                {quote.items.map((it, i) => (
                  <div key={`${it.product_id}-${i}`} className="flex justify-between gap-2 text-sm text-[#d8d3c6]"><span className="truncate">{pick(it.name_i18n)} × {it.quantity}</span><span className="shrink-0">{money(it.line_total_cents)}</span></div>
                ))}
              </div>
              <div className="gold-line" />
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#d8d3c6]"><span>{t('subtotal')}</span><span>{money(quote.subtotal_cents)}</span></div>
                {quote.coupon && <div className="flex justify-between text-[#7dff70]"><span>🎟️ {quote.coupon.code}</span><span>−{money(quote.coupon.discount_cents)}</span></div>}
                {quote.vip && <div className="flex justify-between text-[#F5D76E]"><span>👑 {quote.vip.name} ({quote.vip.discount_percent}%)</span><span>−{money(quote.vip.discount_cents)}</span></div>}
                <div className="flex justify-between items-center pt-1"><span className="font-semibold text-white">{t('total')}</span><span className="font-display text-2xl font-black text-golden">{money(quote.total_cents)}</span></div>
              </div>
            </>
          )}
          {selected && <p className="text-xs text-[#a8a291]">{t('paymentMethod')}: <span className="text-white font-semibold">{pick(selected.name_i18n)}</span></p>}
          {error && <ErrorBox message={error} />}
          <button type="submit" disabled={busy || !selected || !quote} className="btn btn-gold btn-lg w-full">{busy ? t('loading') : `🔒 ${t('placeOrder')}`}</button>
          <p className="text-[11px] text-[#8b8574] leading-relaxed">🛡️ {t('verifyNote')}</p>
        </div>
      </form>
    </div>
  );
}
