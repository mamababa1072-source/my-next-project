import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type TrackView } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { ErrorBox, OrderStatusBadge, PaymentStatusBadge, Spinner } from '../components/ui';

export default function Track() {
  const { t, pick, money, user } = useApp();
  usePageTitle(t('trackOrder'));
  const [params, setParams] = useSearchParams();
  const [email, setEmail] = useState(user?.email || '');
  const [code, setCode] = useState(params.get('code') || '');
  const [order, setOrder] = useState<TrackView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (c: string, e: string) => {
    if (!c.trim() || !e.trim()) return;
    setBusy(true); setError(null); setOrder(null);
    try {
      const res = await api<{ order: TrackView }>(`/orders/track?code=${encodeURIComponent(c.trim())}&email=${encodeURIComponent(e.trim())}`);
      setOrder(res.order);
    } catch (err: any) { setError(err?.message || t('errorGeneric')); } finally { setBusy(false); }
  };

  useEffect(() => {
    const c = params.get('code'); const e = params.get('email');
    if (c) setCode(c);
    if (e) setEmail(e);
    if (c && e) void search(c, e);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setParams({ code: code.trim().toUpperCase(), email: email.trim() });
    void search(code, email);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-6 py-8 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="font-display text-2xl md:text-3xl font-black text-golden">{t('trackOrder')}</h1>
        <p className="text-sm text-[#a8a291]">{t('trackHelp')}</p>
      </div>

      <form onSubmit={onSubmit} className="glass rounded-2xl p-5 grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
        <div><label className="lbl">{t('orderCodeLabel')}</label><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="input" placeholder="ELU-XXXXXX" required maxLength={20} /></div>
        <div><label className="lbl">{t('emailLabel')}</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required maxLength={140} /></div>
        <button type="submit" disabled={busy} className="btn btn-gold btn-md">{busy ? t('loading') : t('trackBtn')}</button>
      </form>

      {error && <ErrorBox message={error} />}
      {busy && <Spinner label={t('loading')} />}

      {order && (
        <div className="glass-gold rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[#a8a291]">{t('orderCode')}</div>
              <div className="font-display text-xl font-black text-[#F5D76E] tracking-wider">{order.code}</div>
            </div>
            <div className="flex flex-wrap gap-2"><OrderStatusBadge status={order.status} /><PaymentStatusBadge status={order.payment_status} /></div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4"><div className="text-xs text-[#a8a291] mb-1">{t('placedOn')}</div><div className="text-[#d8d3c6]">{new Date(order.created_at).toLocaleString()}</div></div>
            <div className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4"><div className="text-xs text-[#a8a291] mb-1">{t('paymentMethod')}</div><div className="text-[#d8d3c6]">{order.payment_method_name}</div></div>
            <div className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4"><div className="text-xs text-[#a8a291] mb-1">{t('total')}</div><div className="font-display font-bold text-golden">{money(order.total_cents)}</div></div>
          </div>

          {order.delivery_ready && (
            <div className="rounded-xl border border-[#39FF14]/40 bg-[#39FF14]/8 p-4 text-sm text-[#c9ffc1]">
              ⚡ {t('deliveryReady')} — <Link to={`/track?code=${encodeURIComponent(order.code)}&email=${encodeURIComponent(email)}`} className="underline">{t('account')}</Link>
            </div>
          )}

          <div>
            <h3 className="font-display font-bold text-[#F5D76E] mb-2">{t('items')}</h3>
            <ul className="space-y-2">
              {order.items.map((it, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-4 text-sm">
                  <div>
                    <div className="font-semibold text-white">{pick(it.name_i18n)} <span className="text-[#a8a291]">× {it.quantity}</span></div>
                    <div className="text-xs text-[#a8a291] mt-1">{it.delivery_method === 'automatic' ? `⚡ ${t('instantDelivery')}` : `◈ ${t('manualDelivery')}`}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={it.delivered ? 'badge badge-neon' : 'badge badge-muted'}>{it.delivered ? t('deliveredLabel') : t('pendingLabel')}</span>
                    <span className="text-[#d8d3c6]">{money(it.line_total_cents)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to={`/account`} className="btn btn-outline btn-sm">{t('myOrders')}</Link>
            <Link to="/contact" className="btn btn-ghost btn-sm">💬 {t('contact')}</Link>
          </div>
        </div>
      )}
    </div>
  );
}
