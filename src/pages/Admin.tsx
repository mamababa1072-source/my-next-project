import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api, del, patch, post, put,
  type AdminPaymentMethod, type AdminProduct, type AdminStats, type Category, type Coupon,
  type I18n, type Locale, type Order, type Review, type Transaction, type User, type VipLevel,
} from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { EmptyState, ErrorBox, Modal, OrderStatusBadge, PaymentStatusBadge, Spinner } from '../components/ui';
import { LOCALE_LABELS } from '../lib/i18n';

const LOCALES: Locale[] = ['en', 'ar', 'fr', 'es'];
const emptyI18n = (): I18n => ({ en: '', ar: '', fr: '', es: '' });
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const toCents = (v: string | number) => Math.round(Number(v) * 100);
const fromCents = (c: number | null | undefined) => (c ? String(c / 100) : '');

function I18nEditor({ label, value, onChange, textarea = false, rows = 3 }: {
  label: string; value: I18n | null | undefined; onChange: (v: I18n) => void; textarea?: boolean; rows?: number;
}) {
  const v = value || emptyI18n();
  return (
    <div>
      <label className="lbl">{label}</label>
      <div className="grid sm:grid-cols-2 gap-2">
        {LOCALES.map((l) => (textarea ? (
          <textarea key={l} className="input" rows={rows} dir={l === 'ar' ? 'rtl' : undefined} placeholder={LOCALE_LABELS[l]}
            value={v[l] || ''} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
        ) : (
          <input key={l} className="input" dir={l === 'ar' ? 'rtl' : undefined} placeholder={LOCALE_LABELS[l]}
            value={v[l] || ''} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
        )))}
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-[#cbc5b4] cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#D4AF37]" />
      {label}
    </label>
  );
}

/* ------------------------------------------------------------------ dashboard */

function Dashboard({ onJump }: { onJump: (tab: string) => void }) {
  const { t, money } = useApp();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setStats(await api<AdminStats>('/admin/stats')); }
    catch (e: any) { setError(e?.message || t('errorGeneric')); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!stats) return null;
  const tot = (stats.totals || {}) as any;
  const cards: { label: string; value: string; tone?: string; tab?: string }[] = [
    { label: 'Revenue (verified)', value: money(tot.revenue_cents || 0), tone: 'gold' },
    { label: 'Orders', value: String(tot.orders || 0), tab: 'orders' },
    { label: 'Awaiting payment', value: String(tot.pending_payment || 0), tab: 'orders' },
    { label: 'Payments to verify', value: String(tot.pending_verification || 0), tab: 'orders' },
    { label: 'Customers', value: String(tot.customers || 0), tab: 'customers' },
    { label: 'New customers (7d)', value: String(tot.new_customers_7d ?? tot.new_customers_week ?? 0), tab: 'customers' },
    { label: 'Active products', value: `${tot.active_products || 0} / ${tot.products || 0}`, tab: 'products' },
    { label: 'Today revenue', value: money(tot.today_revenue_cents || 0) },
    { label: 'Average order', value: money(tot.average_order_cents || 0) },
  ];
  const series = stats.series || [];
  const maxRev = Math.max(1, ...series.map((s) => s.revenue_cents));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map((c) => (
          <button key={c.label} onClick={() => c.tab && onJump(c.tab)} className={`glass rounded-2xl p-4 text-start ${c.tab ? 'hover:border-[#D4AF37]/50' : ''} ${c.tone === 'gold' ? 'glass-gold' : ''}`}>
            <div className="text-[11px] uppercase tracking-wider text-[#a8a291]">{c.label}</div>
            <div className={`font-display text-xl md:text-2xl font-black mt-1 ${c.tone === 'gold' ? 'text-golden' : 'text-white'}`}>{c.value}</div>
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="glass rounded-2xl p-5">
          <h3 className="font-display font-bold text-[#F5D76E] mb-3">Revenue — last 14 days</h3>
          <div className="flex items-end gap-1.5 h-36">
            {series.map((s) => (
              <div key={s.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${s.date}: ${s.orders} orders · ${money(s.revenue_cents)}`}>
                <div className="w-full rounded-t bg-gradient-to-t from-[#D4AF37]/40 to-[#F5D76E]" style={{ height: `${Math.max(2, Math.round((s.revenue_cents / maxRev) * 100))}%` }} />
                <div className="text-[9px] text-[#8b8574] mt-1 rotate-45 origin-center">{s.date.slice(5)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="glass rounded-2xl p-5">
          <h3 className="font-display font-bold text-[#F5D76E] mb-3">Top products</h3>
          {(stats.top_products || []).length === 0 ? <p className="text-sm text-[#a8a291]">No paid orders yet.</p> : (
            <div className="space-y-2">
              {(stats.top_products || []).map((p: any) => (
                <div key={p.product_id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[#e9e4d4] truncate">{p.name_i18n?.en || p.slug}</span>
                  <span className="text-[#F5D76E] shrink-0">{p.units} × · {money(p.revenue_cents)}</span>
                </div>
              ))}
            </div>
          )}
          <h3 className="font-display font-bold text-[#F5D76E] mt-5 mb-2">Payments</h3>
          {(stats.payment_stats || []).length === 0 ? <p className="text-sm text-[#a8a291]">No payment activity yet.</p> : (
            <div className="space-y-1.5">
              {(stats.payment_stats || []).map((p: any) => (
                <div key={p.method} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[#e9e4d4]">{p.method}</span>
                  <span className="text-[#a8a291]">{p.orders} orders · {money(p.revenue_cents)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="glass rounded-2xl p-5 text-sm space-y-1.5">
        <h3 className="font-display font-bold text-[#F5D76E] mb-2">System status</h3>
        <div>AI: {stats.ai?.llmConfigured ? <span className="badge badge-neon">LLM configured ({stats.ai.provider})</span> : <span className="badge badge-muted">Rules engine (no LLM key)</span>}</div>
        <div>Catalog source: <span className="badge badge-muted">{(stats.catalog as any)?.catalog?.source || 'local'}</span>{(stats.catalog as any)?.catalog?.supabase?.configured ? <span className="badge badge-neon ms-2">Supabase connected</span> : <span className="badge badge-muted ms-2">Supabase not configured</span>}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ orders */

function OrderRow({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { t, money } = useApp();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [content, setContent] = useState<Record<number, string>>({});
  const [status, setStatus] = useState(order.status);

  const loadDetail = useCallback(async () => {
    try { setDetail(await api(`/admin/orders/${order.code}`)); }
    catch { setDetail({ order, internal: {}, delivery_log: order.delivery || [] }); }
  }, [order.code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (open && !detail) void loadDetail(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try { await fn(); await loadDetail(); onChanged(); }
    catch (e: any) { alert(e?.message || t('errorGeneric')); }
    finally { setBusy(false); }
  };

  return (
    <div className="glass rounded-2xl overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex flex-wrap items-center justify-between gap-3 p-4 text-start">
        <div className="min-w-0">
          <div className="font-display font-bold text-[#F5D76E] tracking-wider">{order.code}</div>
          <div className="text-xs text-[#a8a291] truncate">{order.customer?.name} · {order.customer?.email} · {new Date(order.created_at).toLocaleString()}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PaymentStatusBadge status={order.payment_status} />
          <OrderStatusBadge status={order.status} />
          <span className="font-display font-black text-golden">{money(order.total_cents)}</span>
          <span className="text-[#a8a291]">{open ? '▲' : '▼'}</span>
        </div>
      </button>
      {open && (
        <div className="border-t border-white/5 p-4 space-y-4">
          {!detail ? <Spinner /> : (
            <>
              <div className="grid md:grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-black/40 border border-white/5 p-3 space-y-1">
                  <div className="text-[#a8a291] text-xs uppercase tracking-wider mb-1">Customer</div>
                  <div>{order.customer?.name}</div>
                  <div className="text-[#a8a291] break-all">{order.customer?.email}</div>
                  <div className="text-[#a8a291]">{order.customer?.phone} · {order.customer?.country}</div>
                  {order.customer?.game_id && <div className="text-[#a8a291]">Game ID: {order.customer.game_id}</div>}
                </div>
                <div className="rounded-xl bg-black/40 border border-white/5 p-3 space-y-1">
                  <div className="text-[#a8a291] text-xs uppercase tracking-wider mb-1">Payment</div>
                  <div>{order.payment_method_name}</div>
                  <div className="text-[#a8a291]">Ref: {order.payment_ref || '—'}</div>
                  {detail?.internal?.payment_note && <div className="text-[#a8a291]">Note: {detail.internal.payment_note}</div>}
                  {order.note && <div className="text-[#a8a291]">Customer note: {order.note}</div>}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs uppercase tracking-wider text-[#a8a291]">Items & digital delivery</div>
                {order.items.map((it, idx) => {
                  const dl = (detail?.order?.delivery || order.delivery || []).find((d: any) => d.item_index === idx) || (order.delivery || []).find((d) => d.item_index === idx);
                  const done = it.delivered || Boolean(dl);
                  return (
                    <div key={idx} className="rounded-xl border border-white/5 bg-[#0b0b0b]/70 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-white">{it.name_i18n?.en} × {it.quantity}</span>
                        <span className={done ? 'badge badge-neon' : 'badge badge-muted'}>{done ? 'delivered' : `${it.delivery_method} · pending`}</span>
                      </div>
                      {(dl?.content || it.delivered_content) && (
                        <pre className="rounded-lg bg-black/60 border border-[#39FF14]/30 p-2.5 text-xs text-[#c9ffc1] whitespace-pre-wrap break-words font-mono">{dl?.content || it.delivered_content}</pre>
                      )}
                      {!done && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <textarea className="input flex-1" rows={2} placeholder="Delivery content delivered to the customer (credentials, key, instructions…)" value={content[idx] || ''} onChange={(e) => setContent({ ...content, [idx]: e.target.value })} />
                          <button disabled={busy || !(content[idx] || '').trim()} onClick={() => void act(() => post(`/admin/orders/${order.code}/deliver`, { item_index: idx, content: (content[idx] || '').trim() }), 'delivered')} className="btn btn-neon btn-sm self-start">Deliver</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                {order.payment_status !== 'verified' && (
                  <div className="rounded-xl border border-[#D4AF37]/25 p-3 space-y-2">
                    <div className="text-xs uppercase tracking-wider text-[#a8a291]">Verify payment</div>
                    <input className="input" placeholder="Verification note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                    <div className="flex gap-2 flex-wrap">
                      <button disabled={busy} onClick={() => void act(() => post(`/admin/orders/${order.code}/verify`, { payment_note: note }), 'verified')} className="btn btn-gold btn-sm">✔ Verify & mark paid</button>
                      <button disabled={busy} onClick={() => { if (reason.trim()) void act(() => post(`/admin/orders/${order.code}/reject`, { reason: reason.trim().slice(0, 200) }), 'rejected'); }} className="btn btn-outline btn-sm">✖ Reject</button>
                      <input className="input sm:flex-1" placeholder="Rejection reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                    </div>
                  </div>
                )}
                <div className="rounded-xl border border-white/10 p-3 space-y-2">
                  <div className="text-xs uppercase tracking-wider text-[#a8a291]">Order status</div>
                  <div className="flex gap-2">
                    <select className="input flex-1" value={status} onChange={(e) => setStatus(e.target.value as any)}>
                      {['pending_payment', 'paid', 'delivered', 'cancelled'].map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}
                    </select>
                    <button disabled={busy || status === order.status} onClick={() => void act(() => post(`/admin/orders/${order.code}/status`, { status }), 'status')} className="btn btn-outline btn-sm">Set status</button>
                  </div>
                  <button disabled={busy || order.status === 'cancelled'} onClick={() => { const r = prompt('Reason for cancellation?') || 'Cancelled by administrator'; void act(() => post(`/admin/orders/${order.code}/cancel`, { reason: r }), 'cancelled'); }} className="btn btn-ghost btn-sm text-red-300">Cancel order</button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OrdersPanel() {
  const { t } = useApp();
  const [data, setData] = useState<{ total: number; items: Order[] } | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [pay, setPay] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (status) qs.set('status', status);
      if (pay) qs.set('payment_status', pay);
      setData(await api<{ total: number; items: Order[] }>(`/admin/orders?${qs.toString()}`));
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setLoading(false); }
  }, [q, status, pay]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [status, pay]);
  useEffect(() => { const tm = setTimeout(() => void load(), 300); return () => clearTimeout(tm); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 flex flex-col md:flex-row gap-2">
        <input className="input flex-1" placeholder="Search code, name, email, payment ref…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input md:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('allOrders')}</option>
          {['pending_payment', 'paid', 'delivered', 'cancelled'].map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}
        </select>
        <select className="input md:w-52" value={pay} onChange={(e) => setPay(e.target.value)}>
          <option value="">All payment statuses</option>
          {['awaiting', 'pending_verification', 'verified', 'failed'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
        <button onClick={() => void load()} className="btn btn-outline btn-sm">{t('searchProducts')}</button>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading && !data ? <Spinner /> : data && data.items.length === 0 ? <EmptyState title="No orders match." /> : (
        <div className="space-y-3">
          {data?.items.map((o) => <OrderRow key={o.code} order={o} onChanged={() => void load()} />)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ products */

interface ProductDraft {
  id?: string; name_i18n: I18n; description_i18n: I18n; category_slug: string; sku: string;
  price: string; compare_at: string; images: string; stock_quantity: string; track_inventory: boolean;
  delivery_method: 'manual' | 'automatic'; delivery_items: string; delivery_instructions_i18n: I18n;
  digital_storage_path: string; is_featured: boolean; is_best_seller: boolean; is_exclusive_offer: boolean; is_active: boolean;
}

function blankProduct(categorySlug: string): ProductDraft {
  return {
    name_i18n: emptyI18n(), description_i18n: emptyI18n(), category_slug: categorySlug, sku: '', price: '', compare_at: '',
    images: '', stock_quantity: '0', track_inventory: false, delivery_method: 'manual', delivery_items: '',
    delivery_instructions_i18n: emptyI18n(), digital_storage_path: '', is_featured: false, is_best_seller: false,
    is_exclusive_offer: false, is_active: true,
  };
}

function productToDraft(p: AdminProduct): ProductDraft {
  return {
    id: p.id, name_i18n: { ...emptyI18n(), ...(p.name_i18n || {}) }, description_i18n: { ...emptyI18n(), ...(p.description_i18n || {}) },
    category_slug: p.category_slug, sku: p.sku || '', price: String(p.price_cents / 100), compare_at: fromCents(p.compare_at_cents),
    images: (p.images || []).join('\n'), stock_quantity: String(p.stock_quantity ?? 0), track_inventory: Boolean(p.track_inventory),
    delivery_method: p.delivery_method === 'automatic' ? 'automatic' : 'manual', delivery_items: (p.delivery_items || []).join('\n'),
    delivery_instructions_i18n: { ...emptyI18n(), ...(p.delivery_instructions_i18n || {}) }, digital_storage_path: p.digital_storage_path || '',
    is_featured: Boolean(p.is_featured), is_best_seller: Boolean(p.is_best_seller), is_exclusive_offer: Boolean(p.is_exclusive_offer), is_active: Boolean(p.is_active),
  };
}

function ProductsPanel({ categories }: { categories: Category[] }) {
  const { t, money, notify } = useApp();
  const [items, setItems] = useState<AdminProduct[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AdminProduct | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await api<any>(`/admin/products?limit=500${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
      setItems(res.products || res.items || []);
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setLoading(false); }
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const set = <K extends keyof ProductDraft>(k: K, v: ProductDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      const payload: any = {
        name_i18n: draft.name_i18n, description_i18n: draft.description_i18n, category_slug: draft.category_slug, sku: draft.sku,
        price_cents: toCents(draft.price), compare_at_cents: draft.compare_at.trim() ? toCents(draft.compare_at) : null,
        images: lines(draft.images), stock_quantity: Math.max(0, parseInt(draft.stock_quantity || '0', 10) || 0),
        track_inventory: draft.track_inventory, delivery_method: draft.delivery_method, delivery_items: lines(draft.delivery_items),
        delivery_instructions_i18n: draft.delivery_instructions_i18n, digital_storage_path: draft.digital_storage_path,
        is_featured: draft.is_featured, is_best_seller: draft.is_best_seller, is_exclusive_offer: draft.is_exclusive_offer, is_active: draft.is_active,
      };
      if (!Number.isFinite(payload.price_cents) || payload.price_cents <= 0) throw new Error('Price must be a positive amount in EUR.');
      if (!Object.values(draft.name_i18n).some((x) => x.trim())) throw new Error('Product name (at least one language) is required.');
      if (draft.id) await put(`/admin/products/${draft.id}`, payload); else await post('/admin/products', payload);
      setDraft(null); notify(draft.id ? 'Product updated' : 'Product created'); await load();
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try { await del(`/admin/products/${confirmDelete.id}`); setConfirmDelete(null); notify('Product deleted'); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const toggleActive = async (p: AdminProduct) => {
    try { await put(`/admin/products/${p.id}`, { is_active: !p.is_active }); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <input className="input flex-1" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void load()} />
        <button onClick={() => void load()} className="btn btn-outline btn-sm">{t('searchProducts')}</button>
        <button onClick={() => setDraft(blankProduct(categories.find((c) => c.is_active)?.slug || categories[0]?.slug || ''))} className="btn btn-gold btn-sm">+ New product</button>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading ? <Spinner /> : items.length === 0 ? <EmptyState title="No products yet." /> : (
        <div className="space-y-2">
          <div className="hidden md:grid md:grid-cols-[1fr_120px_110px_90px_120px] gap-3 px-4 text-[11px] uppercase tracking-wider text-[#a8a291]">
            <span>Product</span><span>Price</span><span>Stock</span><span>Status</span><span className="text-end">Actions</span>
          </div>
          {items.map((p) => (
            <div key={p.id} className="glass rounded-xl p-3 md:grid md:grid-cols-[1fr_120px_110px_90px_120px] md:items-center gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-white text-sm truncate">{p.name_i18n?.en || Object.values(p.name_i18n || {}).find(Boolean) || p.slug}</div>
                <div className="text-[11px] text-[#a8a291] truncate">{p.sku} · {p.category_slug} · {p.delivery_method}{p.is_featured ? ' · featured' : ''}{p.is_best_seller ? ' · bestseller' : ''}{p.is_exclusive_offer ? ' · offer' : ''}</div>
              </div>
              <div className="font-display font-bold text-golden text-sm">{money(p.price_cents)}</div>
              <div className="text-xs text-[#a8a291]">{p.track_inventory ? `${p.stock_quantity} / auto ${p.automatic_stock ?? 0}` : 'untracked'}</div>
              <div><span className={`badge ${p.is_active ? 'badge-neon' : 'badge-muted'}`}>{p.is_active ? 'active' : 'inactive'}</span></div>
              <div className="flex gap-1.5 md:justify-end flex-wrap">
                <button onClick={() => setDraft(productToDraft(p))} className="btn btn-outline btn-xs px-2 py-1 text-xs">Edit</button>
                <button onClick={() => void toggleActive(p)} className="btn btn-ghost btn-xs px-2 py-1 text-xs">{p.is_active ? 'Hide' : 'Show'}</button>
                <button onClick={() => setConfirmDelete(p)} className="btn btn-ghost text-red-300 px-2 py-1 text-xs">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? 'Edit product' : 'New product'} wide>
        {draft && (
          <form onSubmit={save} className="space-y-3 max-h-[70vh] overflow-y-auto pe-1">
            <I18nEditor label="Name" value={draft.name_i18n} onChange={(v) => set('name_i18n', v)} />
            <I18nEditor label="Description" textarea rows={3} value={draft.description_i18n} onChange={(v) => set('description_i18n', v)} />
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="lbl">Category</label>
                <select className="input" value={draft.category_slug} onChange={(e) => set('category_slug', e.target.value)}>
                  {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name_i18n?.en || c.slug}</option>)}
                </select>
              </div>
              <div><label className="lbl">SKU</label><input className="input" value={draft.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Auto-generated if empty" /></div>
              <div><label className="lbl">Price (EUR)</label><input className="input" type="number" step="0.01" min="0.01" required value={draft.price} onChange={(e) => set('price', e.target.value)} /></div>
              <div><label className="lbl">Compare-at price (EUR, optional)</label><input className="input" type="number" step="0.01" min="0" value={draft.compare_at} onChange={(e) => set('compare_at', e.target.value)} /></div>
              <div><label className="lbl">Stock quantity</label><input className="input" type="number" min="0" value={draft.stock_quantity} onChange={(e) => set('stock_quantity', e.target.value)} /></div>
              <div>
                <label className="lbl">Delivery method</label>
                <select className="input" value={draft.delivery_method} onChange={(e) => set('delivery_method', e.target.value as any)}>
                  <option value="manual">{t('deliveryManual')} (admin delivers)</option>
                  <option value="automatic">{t('deliveryAutomatic')} (auto from stock pool)</option>
                </select>
              </div>
            </div>
            <div><label className="lbl">Images (one URL per line)</label><textarea className="input" rows={2} value={draft.images} onChange={(e) => set('images', e.target.value)} placeholder="https://…" /></div>
            <div><label className="lbl">Automatic delivery pool (one item per line — each line is delivered to one buyer)</label><textarea className="input" rows={3} value={draft.delivery_items} onChange={(e) => set('delivery_items', e.target.value)} /></div>
            <I18nEditor label="Delivery instructions (shown to the customer)" textarea rows={2} value={draft.delivery_instructions_i18n} onChange={(v) => set('delivery_instructions_i18n', v)} />
            <div><label className="lbl">Private storage path (reference only, never public)</label><input className="input" value={draft.digital_storage_path} onChange={(e) => set('digital_storage_path', e.target.value)} placeholder="e.g. private/products/xxx.zip" /></div>
            <div className="flex flex-wrap gap-4">
              <Toggle checked={draft.is_active} onChange={(v) => set('is_active', v)} label="Active (visible in store)" />
              <Toggle checked={draft.is_featured} onChange={(v) => set('is_featured', v)} label={t('featured')} />
              <Toggle checked={draft.is_best_seller} onChange={(v) => set('is_best_seller', v)} label={t('bestSeller')} />
              <Toggle checked={draft.is_exclusive_offer} onChange={(v) => set('is_exclusive_offer', v)} label={t('exclusiveOffer')} />
              <Toggle checked={draft.track_inventory} onChange={(v) => set('track_inventory', v)} label="Track inventory (hide when out of stock)" />
            </div>
            <div className="flex gap-2 justify-end sticky bottom-0 bg-[#0d0d0d] pt-3">
              <button type="button" onClick={() => setDraft(null)} className="btn btn-ghost btn-sm">{t('cancel')}</button>
              <button type="submit" disabled={busy} className="btn btn-gold btn-sm">{busy ? t('loading') : t('saveChanges')}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => setConfirmDelete(null)} title="Delete product">
        <p className="text-sm text-[#cbc5b4]">Delete <b className="text-white">{confirmDelete?.name_i18n?.en || confirmDelete?.slug}</b> permanently? Existing orders keep their own copy of the item.</p>
        <div className="flex gap-2 justify-end mt-4">
          <button onClick={() => setConfirmDelete(null)} className="btn btn-ghost btn-sm">{t('cancel')}</button>
          <button onClick={() => void remove()} disabled={busy} className="btn btn-outline btn-sm text-red-300">Delete permanently</button>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ categories */

function CategoriesPanel({ onChanged }: { onChanged: () => void }) {
  const { t, notify } = useApp();
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await api<{ categories: Category[] }>('/admin/categories');
      setItems(res.categories);
    } catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      const payload = {
        name_i18n: draft.name_i18n, description_i18n: draft.description_i18n, slug: draft.slug || undefined, icon: draft.icon,
        accent: draft.accent, image: draft.image || '', sort: Number(draft.sort) || 0, is_active: Boolean(draft.is_active),
      };
      if (draft.id) await put(`/admin/categories/${draft.id}`, payload); else await post('/admin/categories', payload);
      setDraft(null); notify('Category saved'); await load(); onChanged();
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const remove = async (c: Category) => {
    if (!confirm(`Delete category "${c.name_i18n?.en || c.slug}"?`)) return;
    try { await del(`/admin/categories/${c.id}`); notify('Category deleted'); await load(); onChanged(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button onClick={() => setDraft({ name_i18n: emptyI18n(), description_i18n: emptyI18n(), slug: '', icon: 'sparkle', accent: '#D4AF37', image: '', sort: items.length + 1, is_active: true })} className="btn btn-gold btn-sm">+ New category</button></div>
      <div className="space-y-2">
        {items.map((c) => (
          <div key={c.id} className="glass rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-white text-sm">{c.name_i18n?.en} <span className="text-[#a8a291] font-normal">/ {c.slug}</span></div>
              <div className="text-[11px] text-[#a8a291] truncate">{c.description_i18n?.en}</div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="h-5 w-5 rounded-full border border-white/20" style={{ background: c.accent }} />
              <span className={`badge ${c.is_active ? 'badge-neon' : 'badge-muted'}`}>{c.is_active ? 'active' : 'hidden'}</span>
              <span className="text-xs text-[#a8a291]">#{c.sort}</span>
              <button onClick={() => setDraft({ ...c, name_i18n: { ...emptyI18n(), ...c.name_i18n }, description_i18n: { ...emptyI18n(), ...c.description_i18n }, image: c.image || '' })} className="btn btn-outline btn-sm">Edit</button>
              <button onClick={() => void remove(c)} className="btn btn-ghost btn-sm text-red-300">Delete</button>
            </div>
          </div>
        ))}
      </div>
      <Modal open={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? 'Edit category' : 'New category'} wide>
        {draft && (
          <form onSubmit={save} className="space-y-3">
            <I18nEditor label="Name" value={draft.name_i18n} onChange={(v) => setDraft({ ...draft, name_i18n: v })} />
            <I18nEditor label="Description" textarea rows={2} value={draft.description_i18n} onChange={(v) => setDraft({ ...draft, description_i18n: v })} />
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="lbl">Slug (URL)</label><input className="input" value={draft.slug || ''} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="free-fire" /></div>
              <div><label className="lbl">Icon</label><input className="input" value={draft.icon || ''} onChange={(e) => setDraft({ ...draft, icon: e.target.value })} placeholder="gamepad / android / share / phone / sparkle" /></div>
              <div><label className="lbl">Accent colour</label><input className="input" value={draft.accent || '#D4AF37'} onChange={(e) => setDraft({ ...draft, accent: e.target.value })} /></div>
              <div><label className="lbl">Sort order</label><input className="input" type="number" value={draft.sort ?? 0} onChange={(e) => setDraft({ ...draft, sort: e.target.value })} /></div>
            </div>
            <div><label className="lbl">Banner image URL (optional)</label><input className="input" value={draft.image || ''} onChange={(e) => setDraft({ ...draft, image: e.target.value })} /></div>
            <Toggle checked={Boolean(draft.is_active)} onChange={(v) => setDraft({ ...draft, is_active: v })} label="Active (visible in store)" />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setDraft(null)} className="btn btn-ghost btn-sm">{t('cancel')}</button>
              <button type="submit" disabled={busy} className="btn btn-gold btn-sm">{busy ? t('loading') : t('saveChanges')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ coupons */

function CouponsPanel({ vipLevels }: { vipLevels: VipLevel[] }) {
  const { t, money, notify } = useApp();
  const [items, setItems] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ code: '', type: 'percent', value: '', min: '', max_uses: '', expires_at: '', vip_only: false, vip_level_id: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setItems((await api<{ coupons: Coupon[] }>('/admin/coupons')).coupons); }
    catch (e: any) { setError(e?.message || t('errorGeneric')); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post('/admin/coupons', {
        code: form.code.trim().toUpperCase(), type: form.type,
        value: form.type === 'percent' ? Number(form.value) : toCents(form.value),
        min_subtotal_cents: form.min ? toCents(form.min) : 0,
        max_uses: Number(form.max_uses) || 0,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
        vip_only: form.vip_only, vip_level_id: form.vip_only ? form.vip_level_id || null : null,
      });
      setForm({ code: '', type: 'percent', value: '', min: '', max_uses: '', expires_at: '', vip_only: false, vip_level_id: '' });
      notify('Coupon created'); await load();
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const toggle = async (c: Coupon) => {
    try { await patch(`/admin/coupons/${c.id}`, { is_active: !c.is_active }); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };
  const remove = async (c: Coupon) => {
    if (!confirm(`Delete coupon ${c.code}?`)) return;
    try { await del(`/admin/coupons/${c.id}`); notify('Coupon deleted'); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="glass rounded-2xl p-4 grid md:grid-cols-4 gap-3 items-end">
        <div><label className="lbl">Code</label><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="WELCOME10" /></div>
        <div><label className="lbl">Type</label><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="percent">Percent (%)</option><option value="fixed">Fixed (EUR)</option></select></div>
        <div><label className="lbl">{form.type === 'percent' ? 'Percent off' : 'Amount off (EUR)'}</label><input className="input" type="number" step="0.01" min="0.01" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
        <div><label className="lbl">Min. order (EUR, optional)</label><input className="input" type="number" step="0.01" min="0" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} /></div>
        <div><label className="lbl">Max uses (0 = unlimited)</label><input className="input" type="number" min="0" value={form.max_uses} onChange={(e) => setForm({ ...form, max_uses: e.target.value })} /></div>
        <div><label className="lbl">Expires (optional)</label><input className="input" type="datetime-local" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} /></div>
        <div className="flex items-center gap-3">
          <Toggle checked={form.vip_only} onChange={(v) => setForm({ ...form, vip_only: v })} label="VIP only" />
          {form.vip_only && <select className="input" value={form.vip_level_id} onChange={(e) => setForm({ ...form, vip_level_id: e.target.value })}><option value="">Choose VIP…</option>{vipLevels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
        </div>
        <button type="submit" disabled={busy} className="btn btn-gold btn-md">{busy ? t('loading') : '+ Create coupon'}</button>
      </form>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading ? <Spinner /> : items.length === 0 ? <EmptyState title="No coupons yet." /> : (
        <div className="space-y-2">
          {items.map((c) => (
            <div key={c.id || c.code} className="glass rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-[#F5D76E] tracking-wider">{c.code} {c.vip_only && <span className="badge badge-gold ms-1">VIP {c.vip_level_id}</span>}</div>
                <div className="text-xs text-[#a8a291]">{c.type === 'percent' ? `${c.value}%` : money(c.value)} off{c.min_subtotal_cents ? ` · min ${money(c.min_subtotal_cents)}` : ''} · used {c.uses}{c.max_uses ? `/${c.max_uses}` : ''}{c.expires_at ? ` · expires ${new Date(c.expires_at).toLocaleDateString()}` : ''}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`badge ${c.is_active ? 'badge-neon' : 'badge-muted'}`}>{c.is_active ? 'active' : 'disabled'}</span>
                <button onClick={() => void toggle(c)} className="btn btn-outline btn-sm">{c.is_active ? 'Disable' : 'Enable'}</button>
                <button onClick={() => void remove(c)} className="btn btn-ghost btn-sm text-red-300">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ reviews */

function ReviewsPanel() {
  const { t, notify } = useApp();
  const [items, setItems] = useState<Review[]>([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await api<{ reviews: Review[] }>(`/admin/reviews${filter ? `?status=${filter}` : ''}`)).reviews); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setLoading(false); }
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [filter]);

  const moderate = async (r: Review, status: string) => {
    try { await put(`/admin/reviews/${r.id}`, { status }); notify(`Review ${status}`); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {['pending', 'approved', 'rejected', ''].map((s) => (
          <button key={s || 'all'} onClick={() => setFilter(s)} className={`btn btn-sm ${filter === s ? 'btn-gold' : 'btn-ghost'}`}>{s || t('all')}</button>
        ))}
      </div>
      {loading ? <Spinner /> : items.length === 0 ? <EmptyState title="No reviews in this view." /> : (
        <div className="space-y-2">
          {items.map((r) => (
            <div key={r.id} className="glass rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-white">{r.author || 'Customer'} <span className="text-[#F5D76E]">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></div>
                <div className="flex gap-1.5">
                  {r.status !== 'approved' && <button onClick={() => void moderate(r, 'approved')} className="btn btn-neon btn-sm">Approve</button>}
                  {r.status !== 'rejected' && <button onClick={() => void moderate(r, 'rejected')} className="btn btn-outline btn-sm">Reject</button>}
                  <button onClick={() => void moderate(r, 'delete')} className="btn btn-ghost btn-sm text-red-300">Delete</button>
                </div>
              </div>
              <p className="text-sm text-[#cbc5b4] mt-1.5">{r.body}</p>
              <div className="text-[11px] text-[#8b8574] mt-1">{new Date(r.created_at).toLocaleString()} · {r.status}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ customers */

function CustomersPanel({ vipLevels }: { vipLevels: VipLevel[] }) {
  const { t, money, notify } = useApp();
  const [items, setItems] = useState<User[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await api<{ customers: User[] }>(`/admin/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)).customers); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setLoading(false); }
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const tm = setTimeout(() => void load(), 300); return () => clearTimeout(tm); }, [q]);

  const setVip = async (u: User, level: string) => {
    try { await put(`/admin/customers/${u.id}`, { vip_level_id: level || null }); notify('VIP status updated'); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); }
  };

  return (
    <div className="space-y-4">
      <input className="input max-w-md" placeholder="Search customers…" value={q} onChange={(e) => setQ(e.target.value)} />
      {loading ? <Spinner /> : items.length === 0 ? <EmptyState title="No customers found." /> : (
        <div className="space-y-2">
          {items.map((u: any) => (
            <div key={u.id} className="glass rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">{u.name} {u.role === 'admin' && <span className="badge badge-neon ms-1">admin</span>}</div>
                <div className="text-xs text-[#a8a291] truncate">{u.email} · joined {new Date(u.created_at).toLocaleDateString()}</div>
                <div className="text-xs text-[#a8a291]">{u.orders ?? 0} orders · {u.verified_orders ?? 0} verified · spent {money(u.total_spent_cents || 0)}</div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#a8a291]">{t('vipLevelLabel')}</label>
                <select className="input w-40" value={u.vip_level_id || ''} onChange={(e) => void setVip(u, e.target.value)}>
                  <option value="">— none —</option>
                  {vipLevels.map((l) => <option key={l.id} value={l.id}>{l.name} (−{l.discount_percent}%)</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ payments */

function PaymentsPanel() {
  const { t, money, notify } = useApp();
  const [methods, setMethods] = useState<AdminPaymentMethod[]>([]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AdminPaymentMethod | null>(null);
  const [cfg, setCfg] = useState({ account: '', wallet_address: '', accountType: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, tx]: any[] = await Promise.all([api<{ methods: AdminPaymentMethod[] }>('/admin/payments/methods'), api<any>('/admin/payments/transactions?limit=100')]);
      setMethods(m.methods || []); setTxs(tx.items || tx.transactions || []);
    } catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const toggle = async (m: AdminPaymentMethod, enabled: boolean) => {
    setBusy(true);
    try { await patch(`/admin/payments/methods/${m.key}`, { enabled }); notify(`${m.key} ${enabled ? 'enabled' : 'disabled'}`); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const openEdit = (m: AdminPaymentMethod) => {
    setEditing(m);
    setCfg({ account: m.account || m.config?.account || '', wallet_address: m.wallet_address || m.config?.wallet_address || '', accountType: m.account_type || m.config?.accountType || '' });
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const config: any = {};
      if (editing.group === 'digital') config.wallet_address = cfg.wallet_address;
      else { config.account = cfg.account; config.accountType = cfg.accountType; }
      await patch(`/admin/payments/methods/${editing.key}`, { config });
      setEditing(null); notify('Payment method updated'); await load();
    } catch (err: any) { notify(err?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const refreshRates = async () => {
    setBusy(true);
    try { const r: any = await post('/admin/payments/rates/refresh', {}); notify(r?.note || 'Exchange rates refreshed'); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  const groups: { id: AdminPaymentMethod['group']; label: string }[] = [
    { id: 'moroccan', label: t('moroccanPayments') },
    { id: 'international', label: t('internationalPayments') },
    { id: 'digital', label: t('digitalPayments') },
  ];

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.id} className="space-y-2">
          <h3 className="font-display font-bold text-[#F5D76E]">{g.label}</h3>
          <div className="space-y-2">
            {methods.filter((m) => m.group === g.id).map((m) => (
              <div key={m.key} className="glass rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">{m.name_i18n?.en || m.key} <span className="text-[#a8a291] font-normal">({m.key})</span></div>
                  <div className="text-[11px] text-[#a8a291]">
                    {m.provider} · {m.mode === 'api' ? 'API integration' : 'manual verification'}
                    {(m.account || m.wallet_address) ? ` · ${m.wallet_address || m.account}` : ''}
                    {m.account_type ? ` (${m.account_type})` : ''}
                  </div>
                  {!m.configured && m.missing_env?.length > 0 && <div className="text-[11px] text-amber-300">Missing configuration: {m.missing_env.join(', ')}</div>}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`badge ${m.available ? 'badge-neon' : m.enabled ? 'badge-red' : 'badge-muted'}`}>{m.available ? 'available' : m.enabled ? 'enabled · not configured' : 'disabled'}</span>
                  <button onClick={() => openEdit(m)} className="btn btn-outline btn-sm">Configure</button>
                  <button disabled={busy} onClick={() => void toggle(m, !m.enabled)} className={`btn btn-sm ${m.enabled ? 'btn-ghost' : 'btn-gold'}`}>{m.enabled ? 'Disable' : 'Enable'}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Configure ${editing?.name_i18n?.en || editing?.key}`}>
        {editing && (
          <form onSubmit={saveEdit} className="space-y-3">
            {editing.group === 'digital' ? (
              <div><label className="lbl">Wallet address</label><input className="input" value={cfg.wallet_address} onChange={(e) => setCfg({ ...cfg, wallet_address: e.target.value })} /></div>
            ) : (
              <>
                <div><label className="lbl">Receiving account (phone, IBAN, email or merchant ID)</label><input className="input" value={cfg.account} onChange={(e) => setCfg({ ...cfg, account: e.target.value })} /></div>
                <div><label className="lbl">Account type / note</label><input className="input" value={cfg.accountType} onChange={(e) => setCfg({ ...cfg, accountType: e.target.value })} /></div>
              </>
            )}
            <p className="text-xs text-[#8b8574]">Secret API keys are configured only as server environment variables, never in the browser.</p>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditing(null)} className="btn btn-ghost btn-sm">{t('cancel')}</button>
              <button type="submit" disabled={busy} className="btn btn-gold btn-sm">{busy ? t('loading') : t('saveChanges')}</button>
            </div>
          </form>
        )}
      </Modal>

      <div className="glass rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-[#F5D76E]">Transactions (latest 100)</h3>
          <button disabled={busy} onClick={() => void refreshRates()} className="btn btn-outline btn-sm">↻ Refresh exchange rates</button>
        </div>
        {txs.length === 0 ? <p className="text-sm text-[#a8a291]">No transactions recorded yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead><tr className="text-[11px] uppercase tracking-wider text-[#a8a291]"><th className="text-start p-2">Order</th><th className="text-start p-2">Method</th><th className="text-start p-2">Amount</th><th className="text-start p-2">Status</th><th className="text-start p-2">Date</th></tr></thead>
              <tbody>
                {txs.map((x: any) => (
                  <tr key={x.id || `${x.order_code}-${x.created_at}`} className="border-t border-white/5">
                    <td className="p-2 font-mono text-[#F5D76E]">{x.order_code}</td>
                    <td className="p-2">{x.method}</td>
                    <td className="p-2">{money(x.amount_cents || 0)}</td>
                    <td className="p-2">{x.status}</td>
                    <td className="p-2 text-[#a8a291]">{new Date(x.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ content/settings */

interface AdminContent {
  brand: any; homepage: any; store: any;
  currencies: { supported: string[]; rates: Record<string, number>; autoUpdate?: boolean; ratesSource?: string; ratesUpdatedAt?: string };
  vip_levels: VipLevel[];
}

function ContentPanel() {
  const { t, notify } = useApp();
  const [data, setData] = useState<AdminContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api<AdminContent>('/admin/content')); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const save = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const res: any = await put('/admin/content', {
        brand: { name: data.brand.name, slogan: data.brand.slogan, whatsapp: data.brand.whatsapp, whatsappDisplay: data.brand.whatsappDisplay, email: data.brand.email },
        homepage: {
          heroTitle_i18n: data.homepage.heroTitle_i18n, heroSubtitle_i18n: data.homepage.heroSubtitle_i18n,
          promoBanner_i18n: data.homepage.promoBanner_i18n, featuredTitle_i18n: data.homepage.featuredTitle_i18n,
          sections: data.homepage.sections,
        },
        store: { deliveryInfo_i18n: data.store.deliveryInfo_i18n, policies_i18n: data.store.policies_i18n, paymentVerifyNote_i18n: data.store.paymentVerifyNote_i18n },
        currencies: { supported: data.currencies.supported, rates: data.currencies.rates, autoUpdate: Boolean(data.currencies.autoUpdate) },
        vip_levels: data.vip_levels,
      });
      notify('Content saved');
      if (res?.brand) setData((d) => (d ? { ...d, ...res } : d));
    } catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  if (loading || !data) return <Spinner />;
  const d = data;
  const setBrand = (k: string, v: string) => setData({ ...d, brand: { ...d.brand, [k]: v } });
  const setHome = (k: string, v: any) => setData({ ...d, homepage: { ...d.homepage, [k]: v } });
  const setStoreF = (k: string, v: I18n) => setData({ ...d, store: { ...d.store, [k]: v } });
  const toggleSection = (id: string) => setData({ ...d, homepage: { ...d.homepage, sections: d.homepage.sections.map((s: any) => (s.id === id ? { ...s, enabled: !s.enabled } : s)) } });
  const toggleCurrency = (code: string) => setData({ ...d, currencies: { ...d.currencies, supported: d.currencies.supported.includes(code) ? d.currencies.supported.filter((c) => c !== code) : [...d.currencies.supported, code] } });
  const setRate = (code: string, v: string) => setData({ ...d, currencies: { ...d.currencies, rates: { ...d.currencies.rates, [code]: Number(v) } } });
  const setVipLevel = (i: number, patch: Partial<VipLevel>) => setData({ ...d, vip_levels: d.vip_levels.map((l, idx) => (idx === i ? { ...l, ...patch } : l)) });

  return (
    <div className="space-y-5">
      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">Brand & contact</h3>
        <div className="grid md:grid-cols-2 gap-3">
          <div><label className="lbl">Store name</label><input className="input" value={d.brand.name || ''} onChange={(e) => setBrand('name', e.target.value)} /></div>
          <div><label className="lbl">Slogan</label><input className="input" value={d.brand.slogan || ''} onChange={(e) => setBrand('slogan', e.target.value)} /></div>
          <div><label className="lbl">WhatsApp number (digits / +)</label><input className="input" value={d.brand.whatsapp || ''} onChange={(e) => setBrand('whatsapp', e.target.value)} /></div>
          <div><label className="lbl">WhatsApp display</label><input className="input" value={d.brand.whatsappDisplay || ''} onChange={(e) => setBrand('whatsappDisplay', e.target.value)} /></div>
          <div><label className="lbl">Contact email</label><input className="input" value={d.brand.email || ''} onChange={(e) => setBrand('email', e.target.value)} /></div>
        </div>
      </div>

      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">Homepage content</h3>
        <I18nEditor label="Hero title" value={d.homepage.heroTitle_i18n} onChange={(v) => setHome('heroTitle_i18n', v)} />
        <I18nEditor label="Hero subtitle" textarea rows={2} value={d.homepage.heroSubtitle_i18n} onChange={(v) => setHome('heroSubtitle_i18n', v)} />
        <I18nEditor label="Promotional banner" textarea rows={2} value={d.homepage.promoBanner_i18n} onChange={(v) => setHome('promoBanner_i18n', v)} />
        <I18nEditor label="Featured section title" value={d.homepage.featuredTitle_i18n} onChange={(v) => setHome('featuredTitle_i18n', v)} />
        <div>
          <label className="lbl">Homepage sections</label>
          <div className="flex flex-wrap gap-4">
            {(d.homepage.sections || []).map((s: any) => (
              <Toggle key={s.id} checked={Boolean(s.enabled)} onChange={() => toggleSection(s.id)} label={`${s.id}${s.type ? ` (${s.type})` : ''}`} />
            ))}
          </div>
        </div>
      </div>

      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">Store policies & delivery information</h3>
        <I18nEditor label="Delivery information" textarea rows={2} value={d.store.deliveryInfo_i18n} onChange={(v) => setStoreF('deliveryInfo_i18n', v)} />
        <I18nEditor label="Policies" textarea rows={3} value={d.store.policies_i18n} onChange={(v) => setStoreF('policies_i18n', v)} />
        <I18nEditor label="Payment verification note" textarea rows={2} value={d.store.paymentVerifyNote_i18n} onChange={(v) => setStoreF('paymentVerifyNote_i18n', v)} />
      </div>

      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">Currencies (base EUR)</h3>
        <div className="flex flex-wrap gap-4">
          {['EUR', 'MAD', 'USD'].map((code) => (
            <Toggle key={code} checked={d.currencies.supported.includes(code)} onChange={() => toggleCurrency(code)} label={`${code} supported`} />
          ))}
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          {['EUR', 'MAD', 'USD'].map((code) => (
            <div key={code}><label className="lbl">1 EUR = {code}</label><input className="input" type="number" step="0.0001" min="0.0001" disabled={code === 'EUR'} value={d.currencies.rates?.[code] ?? ''} onChange={(e) => setRate(code, e.target.value)} /></div>
          ))}
        </div>
        <Toggle checked={Boolean(d.currencies.autoUpdate)} onChange={(v) => setData({ ...d, currencies: { ...d.currencies, autoUpdate: v } })} label="Automatic exchange-rate updates (server-side provider)" />
        {d.currencies.ratesUpdatedAt && <p className="text-xs text-[#8b8574]">Rates last updated {new Date(d.currencies.ratesUpdatedAt).toLocaleString()} · source: {d.currencies.ratesSource || 'n/a'}</p>}
      </div>

      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">VIP levels</h3>
        {d.vip_levels.map((l, i) => (
          <div key={l.id || i} className="rounded-xl border border-white/10 p-3 space-y-2">
            <div className="grid sm:grid-cols-4 gap-2">
              <div><label className="lbl">Name</label><input className="input" value={l.name || ''} onChange={(e) => setVipLevel(i, { name: e.target.value })} /></div>
              <div><label className="lbl">Discount %</label><input className="input" type="number" min="0" max="90" value={l.discount_percent ?? 0} onChange={(e) => setVipLevel(i, { discount_percent: Number(e.target.value) })} /></div>
              <div><label className="lbl">Min. spend (EUR)</label><input className="input" type="number" min="0" step="0.01" value={(l.min_spend_cents ?? 0) / 100} onChange={(e) => setVipLevel(i, { min_spend_cents: toCents(e.target.value) })} /></div>
              <div><label className="lbl">Level ID</label><input className="input" value={l.id || ''} onChange={(e) => setVipLevel(i, { id: e.target.value })} placeholder={`level_${i + 1}`} /></div>
            </div>
            <I18nEditor label="Benefits" value={l.benefits} onChange={(v) => setVipLevel(i, { benefits: v })} />
          </div>
        ))}
      </div>

      <div className="sticky bottom-4 flex justify-end">
        <button onClick={() => void save()} disabled={busy} className="btn btn-gold btn-md shadow-xl">{busy ? t('loading') : t('saveChanges')}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ AI ADMIN */

interface AiMsg { role: 'user' | 'assistant'; content: string }

function AIPanel() {
  const { t, locale } = useApp();
  const [messages, setMessages] = useState<AiMsg[]>([{ role: 'assistant', content: t('aiAdminHello') }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ token: string; name: string; args: any; label: string } | null>(null);
  const [engine, setEngine] = useState<any>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { api<any>('/admin/ai/status').then(setEngine).catch(() => undefined); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, busy]);

  const send = async (text: string, confirm: any = null) => {
    const trimmed = text.trim();
    if (!trimmed && !confirm) return;
    const history: AiMsg[] = confirm ? messages : [...messages, { role: 'user', content: trimmed }];
    if (!confirm) { setMessages(history); setInput(''); }
    setBusy(true);
    try {
      const res = await post<any>('/admin/ai', { messages: history, locale, confirm });
      setPending(res.needs_confirmation || null);
      const extra = res.actions?.length ? `\n\n${res.actions.map((a: any) => `${a.ok ? '✔' : '✖'} ${a.name}${a.ok ? '' : `: ${a.error || ''}`}`).join('\n')}` : '';
      setMessages([...history, { role: 'assistant', content: `${res.reply}${extra}${res.degraded_note ? `\n\n⚠ ${res.degraded_note}` : ''}` }]);
    } catch (e: any) {
      setMessages([...history, { role: 'assistant', content: `${t('aiError')} (${e?.message || 'error'})` }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="glass rounded-2xl flex flex-col" style={{ minHeight: '60vh' }}>
      <div className="p-4 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-[#F5D76E]">{t('aiAdminName')}</h3>
          <p className="text-xs text-[#a8a291]">Real authorized operations on products, categories, coupons, orders, payments and store health. Destructive actions require confirmation.</p>
        </div>
        {engine && <span className={`badge ${engine.llmConfigured ? 'badge-neon' : 'badge-muted'}`}>{engine.llmConfigured ? `LLM · ${engine.llmModel || 'configured'}` : 'Command engine (no LLM key)'}</span>}
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[55vh]">
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[92%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap break-words ${m.role === 'user' ? 'ms-auto bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#f7f2e2]' : 'bg-[#111]/80 border border-white/10 text-[#e9e4d4]'}`}>{m.content}</div>
        ))}
        {pending && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm space-y-2">
            <div className="text-amber-200">⚠ Confirmation required: <span className="font-mono">{pending.label}</span></div>
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => void send('', { token: pending.token, name: pending.name, args: pending.args })} className="btn btn-gold btn-sm">{t('confirm')}</button>
              <button disabled={busy} onClick={() => { setPending(null); setMessages((list) => [...list, { role: 'assistant', content: t('cancel') + ' — action not executed.' }]); }} className="btn btn-ghost btn-sm">{t('cancel')}</button>
            </div>
          </div>
        )}
        {busy && <Spinner label={t('thinking')} />}
        <div ref={endRef} />
      </div>
      <div className="p-3 border-t border-white/5 flex flex-wrap gap-2">
        {['Show me today’s orders', 'Analyze the sales', 'Check the database connection', 'List products with low stock', 'Create a coupon code'].map((s) => (
          <button key={s} onClick={() => setInput(s)} className="btn btn-ghost btn-sm text-xs">{s}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="p-3 border-t border-white/5 flex gap-2">
        <input className="input flex-1" placeholder={t('aiAdminPlaceholder')} value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
        <button type="submit" disabled={busy || !input.trim()} className="btn btn-gold btn-md">{t('send')}</button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ health */

function HealthPanel() {
  const { t, notify } = useApp();
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setStatus(await api<any>('/admin/catalog/sync-status')); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);

  const sync = async () => {
    setBusy(true);
    try { const r: any = await post('/admin/catalog/sync', {}); notify(r?.message || r?.note || 'Catalog sync finished'); await load(); }
    catch (e: any) { notify(e?.message || t('errorGeneric'), 'error'); } finally { setBusy(false); }
  };

  if (loading) return <Spinner />;
  const sb = status?.supabase || status?.catalog?.supabase || {};
  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-5 space-y-3">
        <h3 className="font-display font-bold text-[#F5D76E]">Database & catalog</h3>
        <div className="text-sm space-y-1.5">
          <div>Catalog source: <span className="badge badge-muted">{status?.catalog?.source || status?.source || 'local'}</span></div>
          <div>Supabase configured: {sb.configured ? <span className="badge badge-neon">yes</span> : <span className="badge badge-muted">no</span>}</div>
          {sb.url && <div className="text-[#a8a291] break-all">Project URL: {sb.url}</div>}
          <div className="text-[#a8a291]">Last sync: {sb.lastSyncAt ? new Date(sb.lastSyncAt).toLocaleString() : 'never'}</div>
          {sb.lastError && <div className="text-red-300">Last error: {sb.lastError}</div>}
        </div>
        <button disabled={busy} onClick={() => void sync()} className="btn btn-gold btn-sm">{busy ? t('loading') : '↻ Sync catalog with Supabase'}</button>
        <p className="text-xs text-[#8b8574]">The `public.products` table is the source of truth for catalog items. Local edits are stored in the app database; Supabase sync mirrors them when credentials are configured.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ shell */

type AdminTab = 'dashboard' | 'orders' | 'products' | 'categories' | 'coupons' | 'reviews' | 'customers' | 'payments' | 'content' | 'ai' | 'health';

export default function Admin() {
  const { t, user, refreshUser, authLoading } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as AdminTab) || 'dashboard';
  const setTab = (x: string) => setParams(x === 'dashboard' ? {} : { tab: x });
  usePageTitle(`${t('admin')} — ${t('aiAdminName')}`);

  const [categories, setCategories] = useState<Category[]>([]);
  const [vipLevels, setVipLevels] = useState<VipLevel[]>([]);

  const loadMeta = useCallback(async () => {
    try {
      const c: any = await api('/admin/categories');
      setCategories(c.categories || []);
      const content: any = await api('/admin/content');
      setVipLevels(content.vip_levels || []);
    } catch { /* surfaced in panels */ }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (user) void refreshUser();
  }, [authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadMeta();
    }
  }, [user?.id, user?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!authLoading && !user) window.location.replace('/admin/login?next=/admin'); }, [authLoading, user]);

  if (authLoading) return <Spinner />;
  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto px-4 py-14 text-center space-y-4">
        <h1 className="font-display text-2xl font-black text-golden">{t('admin')}</h1>
        <p className="text-sm text-[#a8a291]">{t('adminNeeded')}</p>
        <Link to="/admin/login?next=/admin" className="btn btn-gold btn-md">{t('adminLoginTitle')}</Link>
      </div>
    );
  }

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'dashboard', label: '📊 Dashboard' },
    { id: 'orders', label: '🧾 Orders' },
    { id: 'products', label: '📦 Products' },
    { id: 'categories', label: '🗂 Categories' },
    { id: 'coupons', label: '🎟 Coupons' },
    { id: 'reviews', label: '⭐ Reviews' },
    { id: 'customers', label: '👥 Customers' },
    { id: 'payments', label: '💳 ELU Payment Center' },
    { id: 'content', label: '🎨 Content & Settings' },
    { id: 'ai', label: '🤖 ELU AI ADMIN' },
    { id: 'health', label: '🩺 Health' },
  ];

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.25em] text-[#39FF14]">ELU_XEE STORE · Control Center</div>
          <h1 className="font-display text-3xl md:text-4xl font-black text-golden mt-1">Admin Dashboard</h1>
          <p className="text-sm text-[#a8a291] mt-1">Signed in as {user.name} ({user.email})</p>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">← Back to store</Link>
      </div>

      <div className="flex gap-2 flex-wrap overflow-x-auto pb-1 border-b border-white/5">
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)} className={`btn btn-sm whitespace-nowrap ${tab === tb.id ? 'btn-gold' : 'btn-ghost'}`}>{tb.label}</button>
        ))}
      </div>

      {tab === 'dashboard' && <Dashboard onJump={setTab} />}
      {tab === 'orders' && <OrdersPanel />}
      {tab === 'products' && <ProductsPanel categories={categories} />}
      {tab === 'categories' && <CategoriesPanel onChanged={() => void loadMeta()} />}
      {tab === 'coupons' && <CouponsPanel vipLevels={vipLevels} />}
      {tab === 'reviews' && <ReviewsPanel />}
      {tab === 'customers' && <CustomersPanel vipLevels={vipLevels} />}
      {tab === 'payments' && <PaymentsPanel />}
      {tab === 'content' && <ContentPanel />}
      {tab === 'ai' && <AIPanel />}
      {tab === 'health' && <HealthPanel />}
    </div>
  );
}
