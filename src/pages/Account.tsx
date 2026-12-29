import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, patch, post, type Coupon, type Notification, type Order, type User } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { EmptyState, ErrorBox, OrderStatusBadge, PaymentStatusBadge, Spinner } from '../components/ui';
import { LOCALE_LABELS } from '../lib/i18n';

type Tab = 'orders' | 'notifications' | 'coupons' | 'profile' | 'security';

export default function Account() {
  const { t, pick, money, user, setUser, refreshUser, authLoading, notify, locale, setLocale, currency, setCurrency, config } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  usePageTitle(t('account'));
  const tab = (params.get('tab') as Tab) || 'orders';
  const setTab = (x: Tab) => setParams(x === 'orders' ? {} : { tab: x });

  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);

  useEffect(() => { setName(user?.name || ''); setPhone(user?.phone || ''); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError(null);
    try {
      const [o, n, c] = await Promise.all([
        api<{ orders: Order[] }>('/me/orders'),
        api<{ notifications: Notification[] }>('/me/notifications'),
        api<{ coupons: Coupon[] }>('/me/coupons'),
      ]);
      setOrders(o.orders); setNotifications(n.notifications); setCoupons(c.coupons);
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setLoading(false); }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!authLoading && user) void load(); }, [authLoading, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (authLoading) return <Spinner />;
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-14 text-center space-y-4">
        <h1 className="font-display text-2xl font-black text-golden">{t('account')}</h1>
        <p className="text-sm text-[#a8a291]">{t('loginRequired')}</p>
        <Link to="/login?next=/account" className="btn btn-gold btn-md">{t('login')}</Link>
      </div>
    );
  }

  const vipLevel = (config?.vip_levels || []).find((l) => l.id === user.vip_level_id) || null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await patch<{ user: User }>('/auth/me', { name: name.trim(), phone: phone.trim() });
      setUser(res.user); notify(t('saved'));
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setSaving(false); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdBusy(true);
    try {
      await post('/auth/password', { current_password: curPwd, new_password: newPwd });
      setCurPwd(''); setNewPwd(''); notify(t('passwordChanged'));
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setPwdBusy(false); }
  };

  const markRead = async (id?: string) => {
    try {
      await post('/me/notifications/read', id ? { id } : {});
      setNotifications((list) => list.map((n) => (id ? (n.id === id ? { ...n, read: true, read_at: new Date().toISOString() } : n) : { ...n, read: true, read_at: new Date().toISOString() })));
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); }
  };

  const logout = async () => {
    try { await post('/auth/logout', {}); } catch { /* ignore */ }
    setUser(null); notify(t('loggedOut')); navigate('/', { replace: true });
  };

  const unread = notifications.filter((n) => !n.read && !n.read_at).length;
  const tabs: { id: Tab; label: string }[] = [
    { id: 'orders', label: `${t('myOrders')} (${orders.length})` },
    { id: 'notifications', label: `${t('notifications')}${unread ? ` (${unread})` : ''}` },
    { id: 'coupons', label: t('myCoupons') },
    { id: 'profile', label: t('profile') },
    { id: 'security', label: t('security') },
  ];

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8 space-y-6">
      <div className="glass-gold rounded-2xl p-5 md:p-6 flex flex-col md:flex-row md:items-center gap-4 justify-between">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#7a5f16] flex items-center justify-center font-display text-2xl font-black text-black shrink-0">{(user.name || 'U').slice(0, 1).toUpperCase()}</div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl md:text-2xl font-black text-white">{user.name}</h1>
              {vipLevel && <span className="badge badge-gold">👑 {vipLevel.name} · −{vipLevel.discount_percent}%</span>}
              {user.role === 'admin' && <span className="badge badge-neon">ADMIN</span>}
            </div>
            <div className="text-sm text-[#a8a291] mt-0.5 break-all">{user.email}</div>
            {vipLevel && <div className="text-xs text-[#F5D76E] mt-1">{pick(vipLevel.benefits) || t('vipBenefits')}</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.role === 'admin' && <Link to="/admin" className="btn btn-gold btn-sm">⚙️ {t('admin')}</Link>}
          <Link to="/track" className="btn btn-outline btn-sm">📦 {t('trackOrder')}</Link>
          <button onClick={() => void logout()} className="btn btn-ghost btn-sm">{t('logout')}</button>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap overflow-x-auto pb-1">
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className={`btn btn-sm ${tab === tb.id ? 'btn-gold' : 'btn-ghost'}`}>{tb.label}</button>
        ))}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading && tab !== 'profile' && tab !== 'security' && <Spinner />}

      {tab === 'orders' && !loading && (
        orders.length === 0 ? (
          <EmptyState title={t('noOrdersYet')}><Link to="/" className="btn btn-gold btn-md">{t('startShopping')}</Link></EmptyState>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const open = expanded === o.code;
              return (
                <div key={o.code} className="glass rounded-2xl p-4 md:p-5">
                  <button onClick={() => setExpanded(open ? null : o.code)} className="w-full flex flex-wrap items-center justify-between gap-3 text-start">
                    <div>
                      <div className="font-display font-bold text-[#F5D76E] tracking-wider">{o.code}</div>
                      <div className="text-xs text-[#a8a291] mt-0.5">{new Date(o.created_at).toLocaleString()} · {o.payment_method_name}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PaymentStatusBadge status={o.payment_status} />
                      <OrderStatusBadge status={o.status} />
                      <span className="font-display font-black text-golden">{money(o.total_cents)}</span>
                      <span className="text-[#a8a291]">{open ? '▲' : '▼'}</span>
                    </div>
                  </button>
                  {open && (
                    <div className="mt-4 pt-4 border-t border-white/5 space-y-3">
                      {o.items.map((it, idx) => {
                        const delivered = (o.delivery || []).find((d) => d.item_index === idx);
                        return (
                          <div key={idx} className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-3.5 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-white">{pick(it.name_i18n)} × {it.quantity}</span>
                              <span className={it.delivered || delivered ? 'badge badge-neon' : 'badge badge-muted'}>{(it.delivered || delivered) ? t('deliveredLabel') : t('pendingLabel')}</span>
                            </div>
                            {pick(it.delivery_instructions_i18n) && <div className="text-xs text-[#a8a291] mt-1.5 whitespace-pre-line">{pick(it.delivery_instructions_i18n)}</div>}
                            {(delivered || it.delivered_content) && (
                              <pre className="mt-2 rounded-lg bg-black/60 border border-[#39FF14]/30 p-3 text-xs text-[#c9ffc1] whitespace-pre-wrap break-words font-mono">{delivered?.content || it.delivered_content}</pre>
                            )}
                          </div>
                        );
                      })}
                      {o.payment_status !== 'verified' && o.payment_status !== 'failed' && o.status !== 'cancelled' && (
                        <Link to="/checkout" className="text-xs text-[#F5D76E] underline">{t('paymentInstructions')} →</Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'notifications' && !loading && (
        <div className="space-y-3">
          {notifications.length > 0 && <button onClick={() => void markRead()} className="btn btn-outline btn-sm">{t('markAllRead')}</button>}
          {notifications.length === 0 ? <EmptyState title={t('noNotifications')} /> : notifications.map((n) => (
            <div key={n.id} className={`rounded-2xl p-4 border ${n.read || n.read_at ? 'border-white/5 bg-[#0b0b0b]/70' : 'border-[#D4AF37]/40 bg-[#D4AF37]/8'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-white text-sm">{n.title}</div>
                  <div className="text-sm text-[#a8a291] mt-1">{n.body}</div>
                  <div className="text-[11px] text-[#8b8574] mt-1.5">{new Date(n.created_at).toLocaleString()}</div>
                </div>
                {!(n.read || n.read_at) && <button onClick={() => void markRead(n.id)} className="btn btn-ghost btn-sm shrink-0">{t('markRead')}</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'coupons' && !loading && (
        <div className="space-y-3">
          {coupons.length === 0 ? <EmptyState title={t('noCoupons')} /> : coupons.map((c) => (
            <div key={c.id || c.code} className="glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-[#F5D76E] tracking-wider">{c.code}</div>
                <div className="text-xs text-[#a8a291] mt-0.5">{c.type === 'percent' ? `${c.value}% ${t('discountOff')}` : `${money(c.value)} ${t('discountOff')}`}{c.min_subtotal_cents ? ` · ${t('minOrder')} ${money(c.min_subtotal_cents)}` : ''}{c.expires_at ? ` · ${t('expiresOn')} ${new Date(c.expires_at).toLocaleDateString()}` : ''}</div>
              </div>
              <Link to="/cart" className="btn btn-outline btn-sm">{t('useCoupon')}</Link>
            </div>
          ))}
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <form onSubmit={saveProfile} className="glass rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('profile')}</h2>
            <div><label className="lbl">{t('fullName')}</label><input value={name} onChange={(e) => setName(e.target.value)} className="input" required minLength={2} maxLength={80} /></div>
            <div><label className="lbl">{t('emailLabel')}</label><input value={user.email} className="input opacity-60" readOnly /></div>
            <div><label className="lbl">{t('phone')}</label><input value={phone} onChange={(e) => setPhone(e.target.value)} className="input" maxLength={40} /></div>
            <button type="submit" disabled={saving} className="btn btn-gold btn-md">{saving ? t('loading') : t('saveChanges')}</button>
          </form>
          <div className="glass rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('language')} & {t('currency')}</h2>
            <div>
              <label className="lbl">{t('language')}</label>
              <div className="flex flex-wrap gap-2">
                {(config?.locales || (['en', 'ar', 'fr', 'es'] as const)).map((l) => (
                  <button key={l} onClick={() => { setLocale(l); void patch('/auth/me', { locale: l }).then((r: any) => setUser(r.user)).catch(() => undefined); }} className={`btn btn-sm ${locale === l ? 'btn-gold' : 'btn-outline'}`}>{LOCALE_LABELS[l]}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="lbl">{t('currency')}</label>
              <div className="flex flex-wrap gap-2">
                {(config?.currencies.supported || (['EUR', 'MAD', 'USD'] as const)).map((c) => (
                  <button key={c} onClick={() => { setCurrency(c); void patch('/auth/me', { currency: c }).then((r: any) => setUser(r.user)).catch(() => undefined); }} className={`btn btn-sm ${currency === c ? 'btn-gold' : 'btn-outline'}`}>{c}</button>
                ))}
              </div>
            </div>
            <p className="text-xs text-[#8b8574]">{t('currencyNote')}</p>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <form onSubmit={changePassword} className="glass rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('changePassword')}</h2>
            <div><label className="lbl">{t('currentPassword')}</label><input type="password" value={curPwd} onChange={(e) => setCurPwd(e.target.value)} className="input" required autoComplete="current-password" /></div>
            <div><label className="lbl">{t('newPassword')}</label><input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="input" required minLength={8} autoComplete="new-password" /><p className="text-[11px] text-[#8b8574] mt-1">{t('passwordHint')}</p></div>
            <button type="submit" disabled={pwdBusy} className="btn btn-gold btn-md">{pwdBusy ? t('loading') : t('updatePassword')}</button>
          </form>
          <div className="glass rounded-2xl p-5 space-y-3 text-sm text-[#a8a291]">
            <h2 className="font-display font-bold text-[#F5D76E]">{t('security')}</h2>
            <p>🛡️ {t('securityNote1')}</p>
            <p>🔐 {t('securityNote2')}</p>
            <p>👤 {t('memberSince')}: {new Date(user.created_at).toLocaleDateString()}</p>
          </div>
        </div>
      )}
    </div>
  );
}
