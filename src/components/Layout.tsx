import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { post, type Product } from '../lib/api';
import { LOCALE_LABELS } from '../lib/i18n';
import { useApp } from '../lib/state';
import { categoryIcon } from './ui';

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 group shrink-0" aria-label="ELU_XEE STORE — Home">
      <span className="relative w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br from-[#D4AF37] to-[#8a6d1f] text-[#0a0a0a] font-display font-black text-lg shadow-[0_0_22px_-6px_rgba(212,175,55,0.8)]">
        E
        <span className="absolute -bottom-1 -end-1 w-3 h-3 rounded-full bg-[#39FF14] shadow-[0_0_10px_#39FF14]" />
      </span>
      <span className="leading-tight">
        <span className="block font-display font-black text-[15px] md:text-lg tracking-wider text-golden">ELU_XEE</span>
        <span className="block text-[8px] md:text-[9px] tracking-[0.3em] text-[#39FF14]/80 font-semibold">STORE</span>
      </span>
    </Link>
  );
}

function LanguageCurrency() {
  const { locale, setLocale, currency, setCurrency, config, t } = useApp();
  const currencies = config?.currencies.supported || ['EUR', 'MAD', 'USD'];
  return (
    <div className="flex items-center gap-1.5">
      <select value={locale} onChange={(e) => setLocale(e.target.value as any)} className="input !py-1.5 !px-2 !text-xs !w-auto min-w-[74px]" aria-label={t('language')} title={t('language')}>
        <option value="en">🇬🇧 EN</option>
        <option value="ar">🇲🇦 AR</option>
        <option value="fr">🇫🇷 FR</option>
        <option value="es">🇪🇸 ES</option>
      </select>
      <select value={currency} onChange={(e) => setCurrency(e.target.value as any)} className="input !py-1.5 !px-2 !text-xs !w-auto min-w-[70px]" aria-label={t('currency')} title={currency}>
        {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </div>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="fixed bottom-24 md:bottom-6 inset-x-0 z-[90] flex flex-col items-center gap-2 pointer-events-none px-4">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          onClick={() => dismissToast(toast.id)}
          className={`pointer-events-auto max-w-sm w-full md:w-auto text-sm px-4 py-2.5 rounded-xl shadow-2xl border backdrop-blur-md text-start ${
            toast.kind === 'error' ? 'bg-red-950/90 border-red-400/50 text-red-100'
              : toast.kind === 'info' ? 'bg-[#151515]/95 border-[#D4AF37]/40 text-[#F5D76E]'
              : 'bg-[#0f1a0c]/95 border-[#39FF14]/45 text-[#c9ffc1]'
          }`}
        >
          {toast.message}
        </button>
      ))}
    </div>
  );
}

// ---------- ELU AI CUSTOMER (floating on every page) ----------
interface ChatMsg { role: 'user' | 'assistant'; content: string }

function CustomerAI() {
  const { t, locale, user } = useApp();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && messages.length === 0) setMessages([{ role: 'assistant', content: t('aiHello') }]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages, busy]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError(null);
    try {
      const res = await post<{ reply: string }>('/ai/customer', { messages: next.filter((m, i) => !(i === 0 && m.role === 'assistant' && messages.length === 1)).slice(-12), locale });
      setMessages([...next, { role: 'assistant', content: res.reply }]);
    } catch (err: any) {
      setError(err?.status === 429 ? t('errorGeneric') : t('aiError'));
    } finally { setBusy(false); }
  };

  const suggestions = locale === 'ar'
    ? ['ما هي المنتجات المتوفرة؟', 'ما طرق الدفع؟', 'كيف أطلب؟']
    : locale === 'fr' ? ['Quels produits avez-vous ?', 'Quels moyens de paiement ?', 'Comment commander ?']
      : locale === 'es' ? ['¿Qué productos tienen?', '¿Métodos de pago?', '¿Cómo hago un pedido?']
        : ['What products do you have?', 'What payment methods?', 'How do I order?'];

  return (
    <>
      {open && (
        <div className="fixed z-[85] bottom-36 md:bottom-24 end-3 md:end-5 w-[calc(100vw-1.5rem)] sm:w-[380px] max-h-[62vh] md:max-h-[560px] glass-gold rounded-2xl flex flex-col overflow-hidden shadow-[0_20px_60px_-15px_rgba(212,175,55,0.5)]" dir="auto">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#D4AF37]/25 bg-[#0b0b0b]/80">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[#39FF14]/15 border border-[#39FF14]/40 flex items-center justify-center text-sm">🤖</span>
              <div>
                <div className="font-display text-sm font-bold text-[#F5D76E]">{t('aiCustomerName')}</div>
                <div className="text-[10px] text-[#39FF14]/90">● online · real catalog data</div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="btn btn-ghost btn-sm px-2" aria-label={t('close')}>✕</button>
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[180px]">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] text-[13px] leading-relaxed px-3 py-2 rounded-xl whitespace-pre-wrap break-words ${
                  m.role === 'user' ? 'bg-gradient-to-br from-[#D4AF37] to-[#a8871f] text-[#0a0a0a] rounded-br-sm' : 'bg-[#151515]/95 border border-[#D4AF37]/25 text-[#ebe6d8] rounded-bl-sm'
                }`}>{m.content}</div>
              </div>
            ))}
            {busy && <div className="text-xs text-[#b9b29f] px-1">{t('thinking')}</div>}
            {error && <div className="text-xs text-[#fca5a5] px-1">{error}</div>}
          </div>
          <div className="px-3 pb-2 flex gap-1.5 flex-wrap">
            {suggestions.map((s) => (
              <button key={s} onClick={() => void send(s)} disabled={busy} className="text-[11px] px-2.5 py-1 rounded-full border border-[#D4AF37]/35 text-[#F5D76E] hover:bg-[#D4AF37]/15 transition">{s}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="p-3 border-t border-[#D4AF37]/20 flex gap-2 bg-[#0a0a0a]/80">
            <input value={input} onChange={(e) => setInput(e.target.value)} className="input !py-2 !text-[13px]" placeholder={t('aiPlaceholder')} aria-label={t('aiPlaceholder')} maxLength={500} />
            <button type="submit" disabled={busy || !input.trim()} className="btn btn-gold btn-sm px-3">{t('send')}</button>
          </form>
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        className="fixed z-[86] bottom-20 end-3 md:bottom-5 md:end-5 h-12 px-4 md:h-14 md:px-5 rounded-2xl btn-gold border border-[#F5D76E]/60 font-display font-bold text-sm flex items-center gap-2 shadow-[0_10px_30px_-8px_rgba(245,215,110,0.7)] hover:scale-105 transition-transform"
        aria-label={open ? t('close') : t('aiAssistant')}
      >
        <span className="text-lg">🤖</span><span className="hidden sm:inline">{open ? t('close') : t('aiAssistant')}</span>
      </button>
    </>
  );
}

function WhatsAppFloat() {
  const { t, whatsappLink } = useApp();
  return (
    <a
      href={whatsappLink(t('whatsappPrefill'))}
      target="_blank" rel="noopener noreferrer"
      className="fixed z-[86] bottom-5 start-3 md:start-5 w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-[#0f1a0c]/95 border border-[#39FF14]/60 flex items-center justify-center text-2xl shadow-[0_0_24px_-4px_rgba(57,255,20,0.75)] hover:scale-105 transition-transform animate-pulseGlow"
      aria-label={t('chatWhatsApp')} title={t('whatsappDisplay')}
    >
      <svg viewBox="0 0 24 24" className="w-6 h-6 md:w-7 md:h-7 fill-[#39FF14]" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.4A10 10 0 1 0 12 2Zm0 18.1a8.1 8.1 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.1 8.1 0 1 1 12 20.1Zm4.5-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.3 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5v-.5c0-.1-.5-1.3-.7-1.7-.2-.5-.4-.4-.5-.4h-.4a.8.8 0 0 0-.6.3 2.6 2.6 0 0 0-.8 1.9 4.5 4.5 0 0 0 1 2.4 9.8 9.8 0 0 0 4.2 3.7c1.6.6 2.2.6 3 .5a2.5 2.5 0 0 0 1.7-1.2 2 2 0 0 0 .1-1.2c-.1-.1-.2-.2-.4-.3Z" /></svg>
    </a>
  );
}

function Header() {
  const { t, pick, cartCount, config, user, locale } = useApp();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname]);

  const navLink = (to: string, label: string, end = false) => (
    <NavLink
      to={to} end={end}
      className={({ isActive }) => `px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${isActive ? 'text-[#0a0a0a] bg-gradient-to-r from-[#D4AF37] to-[#F5D76E] font-semibold' : 'text-[#d8d3c6] hover:text-[#F5D76E] hover:bg-white/5'}`}
    >{label}</NavLink>
  );

  const categories = (config?.categories || []).filter((c) => c.is_active);

  return (
    <header className="sticky top-0 z-[70] border-b border-[#D4AF37]/20 bg-[#050505]/88 backdrop-blur-xl">
      <div className="max-w-[1400px] mx-auto px-3 md:px-6">
        <div className="flex items-center justify-between gap-3 h-16">
          <Logo />
          <nav className="hidden xl:flex items-center gap-0.5" aria-label="Main navigation">
            {navLink('/', t('home'), true)}
            {categories.map((c) => navLink(`/category/${c.slug}`, pick(c.name_i18n).replace(/ (Services|& Technology|& Top-Up)$/i, '')))}
            {navLink('/offers', `🔥 ${t('offers')}`)}
            {navLink('/contact', t('contact'))}
          </nav>
          <div className="flex items-center gap-1.5 md:gap-2">
            <div className="hidden md:block"><LanguageCurrency /></div>
            <NavLink to="/cart" className="relative btn btn-outline btn-sm h-9 px-2.5" aria-label={t('cart')}>
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6" /><circle cx="10" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /></svg>
              <span className="hidden sm:inline">{t('cart')}</span>
              {cartCount > 0 && <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] rounded-full bg-[#39FF14] text-[#051505] text-[10px] font-bold flex items-center justify-center px-1">{cartCount}</span>}
            </NavLink>
            {!user && <NavLink to="/login" className="hidden md:inline-flex btn btn-gold btn-sm h-9">{t('login')}</NavLink>}
            {user && (
              <NavLink to="/account" className="hidden md:inline-flex btn btn-ghost btn-sm h-9 gap-1.5" aria-label={t('account')}>
                <span className="w-6 h-6 rounded-full bg-[#D4AF37]/25 border border-[#D4AF37]/50 flex items-center justify-center text-[11px] text-[#F5D76E] font-bold">{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
                <span className="max-w-[90px] truncate">{user.name?.split(' ')[0] || t('account')}</span>
              </NavLink>
            )}
            {user?.role === 'admin' && <NavLink to="/admin" className="hidden md:inline-flex btn btn-neon btn-sm h-9">{t('admin')}</NavLink>}
            <button onClick={() => setOpen((v) => !v)} className="xl:hidden btn btn-ghost btn-sm h-9 px-2.5" aria-label={t('menu')} aria-expanded={open}>
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current stroke-2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="xl:hidden border-t border-[#D4AF37]/20 bg-[#070707]/98 backdrop-blur-xl max-h-[80vh] overflow-y-auto">
          <div className="px-4 py-4 space-y-3">
            <div className="flex items-center justify-between gap-3 md:hidden"><LanguageCurrency /></div>
            <nav className="grid grid-cols-2 gap-2" aria-label="Mobile navigation">
              <NavLink to="/" end onClick={() => setOpen(false)} className="glass rounded-xl px-3 py-3 text-sm font-medium text-center">🏠 {t('home')}</NavLink>
              {categories.map((c) => (
                <Link key={c.id} to={`/category/${c.slug}`} onClick={() => setOpen(false)} className="glass rounded-xl px-3 py-3 text-sm font-medium flex items-center gap-2" style={{ borderColor: `${c.accent}35` }}>
                  <span>{categoryIcon(c.icon)}</span><span className="truncate">{pick(c.name_i18n)}</span>
                </Link>
              ))}
              <Link to="/offers" onClick={() => setOpen(false)} className="glass rounded-xl px-3 py-3 text-sm font-medium text-center">🔥 {t('offers')}</Link>
              <Link to="/contact" onClick={() => setOpen(false)} className="glass rounded-xl px-3 py-3 text-sm font-medium text-center">💬 {t('contact')}</Link>
              <Link to="/track" onClick={() => setOpen(false)} className="glass rounded-xl px-3 py-3 text-sm font-medium text-center">📦 {t('track')}</Link>
            </nav>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {user ? (
                <>
                  <Link to="/account" onClick={() => setOpen(false)} className="btn btn-outline btn-md">{t('account')}</Link>
                  <Link to="/cart" onClick={() => setOpen(false)} className="btn btn-gold btn-md">{t('cart')} ({cartCount})</Link>
                  {user.role === 'admin' && <Link to="/admin" onClick={() => setOpen(false)} className="btn btn-neon btn-md col-span-2">{t('admin')}</Link>}
                </>
              ) : (
                <>
                  <Link to="/login" onClick={() => setOpen(false)} className="btn btn-outline btn-md">{t('login')}</Link>
                  <Link to="/register" onClick={() => setOpen(false)} className="btn btn-gold btn-md">{t('register')}</Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { t, pick, config, whatsappLink, user } = useApp();
  const categories = config?.categories || [];
  return (
    <footer className="mt-16 border-t border-[#D4AF37]/20 bg-[#060606]">
      <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="space-y-4">
          <Logo />
          <p className="text-xs tracking-[0.2em] text-[#F5D76E]/85 font-display">{t('slogan')}</p>
          <p className="text-sm text-[#a8a291] leading-relaxed">{localeBrandText(config?.brand.name)} — {t('trustSecure')}.</p>
          <div className="flex gap-2">
            <a href={whatsappLink(t('whatsappPrefill'))} target="_blank" rel="noopener noreferrer" className="btn btn-neon btn-sm">💬 WhatsApp</a>
            <a href={`mailto:${config?.brand.email || 'support@eluxee.store'}`} className="btn btn-ghost btn-sm">✉️ Email</a>
          </div>
        </div>
        <div>
          <h4 className="font-display text-sm font-bold text-[#F5D76E] mb-4 uppercase tracking-wider">{t('categories')}</h4>
          <ul className="space-y-2 text-sm text-[#b9b29f]">
            {categories.map((c) => (
              <li key={c.id}><Link to={`/category/${c.slug}`} className="hover:text-[#F5D76E] transition-colors">{categoryIcon(c.icon)} {pick(c.name_i18n)}</Link></li>
            ))}
            <li><Link to="/offers" className="hover:text-[#F5D76E] transition-colors">🔥 {t('offers')}</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display text-sm font-bold text-[#F5D76E] mb-4 uppercase tracking-wider">{t('account')}</h4>
          <ul className="space-y-2 text-sm text-[#b9b29f]">
            <li><Link to="/track" className="hover:text-[#F5D76E] transition-colors">{t('trackOrder')}</Link></li>
            <li><Link to="/cart" className="hover:text-[#F5D76E] transition-colors">{t('cart')}</Link></li>
            <li><Link to="/account" className="hover:text-[#F5D76E] transition-colors">{t('accountOverview')}</Link></li>
            <li><Link to="/contact" className="hover:text-[#F5D76E] transition-colors">{t('contact')}</Link></li>
            {user?.role === 'admin' && <li><Link to="/admin" className="hover:text-[#39FF14] transition-colors">{t('admin')}</Link></li>}
          </ul>
        </div>
        <div>
          <h4 className="font-display text-sm font-bold text-[#F5D76E] mb-4 uppercase tracking-wider">{t('paymentCenter')}</h4>
          <p className="text-sm text-[#a8a291] leading-relaxed mb-3">{t('trustInstant')} · {t('trustMultilingual')}</p>
          <div className="flex flex-wrap gap-1.5">
            {['CMI', 'Payzone', 'Visa', 'Mastercard', 'PayPal', 'Stripe', 'Binance Pay', 'USDT', 'BTC', 'ETH'].map((m) => (
              <span key={m} className="badge badge-muted !text-[10px]">{m}</span>
            ))}
          </div>
          <p className="text-[11px] text-[#8b8574] mt-3">{t('verifyNote')}</p>
        </div>
      </div>
      <div className="border-t border-[#D4AF37]/10 py-5 px-4 text-center text-xs text-[#8b8574] space-y-1">
        <p>© {new Date().getFullYear()} {config?.brand.name || 'ELU_XEE STORE'} — {t('footerRights')}</p>
        <p>{t('slogan')} · WhatsApp: {config?.brand.whatsappDisplay || '+34 631 371 251'}</p>
      </div>
    </footer>
  );
}

function localeBrandText(name?: string) { return name || 'ELU_XEE STORE'; }

export function Layout() {
  const location = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, [location.pathname]);
  return (
    <div className="min-h-screen flex flex-col bg-cinematic">
      <Header />
      <main className="flex-1"><Outlet /></main>
      <Footer />
      <WhatsAppFloat />
      <CustomerAI />
      <Toasts />
    </div>
  );
}

export function usePageTitle(title?: string) {
  useEffect(() => {
    if (title) document.title = title ? `${title} — ELU_XEE STORE` : 'ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED.';
    return () => { document.title = 'ELU_XEE STORE — YOUR DIGITAL WORLD. UNLOCKED.'; };
  }, [title]);
}

export { Logo };
export type { Product };
