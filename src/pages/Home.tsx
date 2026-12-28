import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type HomePayload } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { CategoryCard, ErrorBox, ProductGrid, SectionHeading, Spinner } from '../components/ui';

export default function Home() {
  const { t, pick, config, whatsappLink } = useApp();
  const [data, setData] = useState<HomePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  usePageTitle('');

  const load = () => {
    setError(null);
    api<HomePayload>('/home').then(setData).catch((e) => setError(e?.message || t('errorGeneric')));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="max-w-3xl mx-auto px-4 py-16"><ErrorBox message={error} onRetry={load} /></div>;
  if (!data) return <div className="max-w-3xl mx-auto px-4"><Spinner label={t('loading')} /></div>;

  const sections = Object.fromEntries((data.homepage.sections || []).map((s) => [s.type, s.enabled]));
  const on = (key: string, fallback = true) => (sections[key] === undefined ? fallback : Boolean(sections[key]));
  const heroTitle = pick(data.homepage.heroTitle_i18n) || 'ELU_XEE STORE';
  const heroSubtitle = pick(data.homepage.heroSubtitle_i18n) || t('slogan');
  const promo = pick(data.promoBanner) || pick(data.homepage.promoBanner_i18n);
  const featuredTitle = pick(data.homepage.featuredTitle_i18n) || t('featuredTitle');

  return (
    <div>
      {/* ---------- CINEMATIC HERO ---------- */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 hero-grid opacity-60" aria-hidden="true" />
        <div className="absolute -top-40 start-1/4 w-[560px] h-[560px] rounded-full bg-[#D4AF37]/20 blur-[130px]" aria-hidden="true" />
        <div className="absolute top-1/3 -end-32 w-[420px] h-[420px] rounded-full bg-[#39FF14]/10 blur-[120px]" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#050505]" aria-hidden="true" />
        <div className="relative max-w-[1400px] mx-auto px-4 md:px-6 pt-14 md:pt-24 pb-16 md:pb-24 grid lg:grid-cols-[1.15fr_0.85fr] gap-10 items-center">
          <div className="space-y-6 text-center lg:text-start">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#39FF14]/45 bg-[#39FF14]/8 text-[11px] tracking-[0.25em] font-semibold text-[#7dff70]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#39FF14] shadow-[0_0_8px_#39FF14]" /> {t('heroBadge')}
            </div>
            <h1 className="font-display font-black leading-[1.05] text-4xl sm:text-5xl lg:text-6xl text-golden drop-shadow-[0_0_30px_rgba(212,175,55,0.25)]">
              {heroTitle}
            </h1>
            <p className="text-base md:text-lg text-[#d8d3c6] max-w-2xl mx-auto lg:mx-0 leading-relaxed whitespace-pre-line">{heroSubtitle}</p>
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
              <a href="#categories" className="btn btn-gold btn-lg w-full sm:w-auto">{t('explore')} <span className="rtl:rotate-180">→</span></a>
              <Link to="/offers" className="btn btn-outline btn-lg w-full sm:w-auto">🔥 {t('offers')}</Link>
              <a href={whatsappLink(`${t('whatsappPrefill')} ${t('home')}`)} target="_blank" rel="noopener noreferrer" className="btn btn-neon btn-lg w-full sm:w-auto">💬 WhatsApp</a>
            </div>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-[#a8a291] pt-2">
              <span>🛡️ {t('trustSecure')}</span>
              <span>⚡ {t('trustInstant')}</span>
              <span>🌍 {t('trustMultilingual')}</span>
            </div>
          </div>

          {/* 3D-inspired floating panels */}
          <div className="relative hidden lg:block h-[420px]" aria-hidden="true">
            <div className="absolute inset-0 flex items-center justify-center [perspective:1200px]">
              <div className="relative w-[340px] h-[380px] [transform-style:preserve-3d] [transform:rotateY(-18deg)_rotateX(8deg)] animate-float">
                <div className="absolute inset-0 rounded-3xl border border-[#D4AF37]/45 bg-gradient-to-br from-[#1a1508] via-[#0d0d0d] to-[#060606] shadow-[0_30px_80px_-20px_rgba(212,175,55,0.45)] p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs tracking-[0.3em] text-[#F5D76E]">ELU_XEE</span>
                    <span className="badge badge-neon">LIVE</span>
                  </div>
                  <div className="font-mono text-[10px] leading-5 text-[#39FF14]/80 overflow-hidden h-24">
                    {['> unlock android.bootloader', '> flash magisk.module ✓', '> freefire.diamonds 1100 ✓', '> social.boost.campaign ✓', '> topup.mobile 50 MAD ✓', '> payment.verify --secure'].map((l) => <div key={l}>{l}</div>)}
                  </div>
                  <div className="mt-auto grid grid-cols-2 gap-3">
                    {['🔥 Free Fire', '🤖 Android', '📣 Social', '⚡ Top-up'].map((x, i) => (
                      <div key={x} className={`rounded-xl border px-3 py-3 text-xs font-semibold ${i % 2 === 0 ? 'border-[#D4AF37]/40 text-[#F5D76E] bg-[#D4AF37]/8' : 'border-[#39FF14]/35 text-[#7dff70] bg-[#39FF14]/6'}`}>{x}</div>
                    ))}
                  </div>
                </div>
                <div className="absolute -bottom-6 -start-8 rounded-2xl border border-[#39FF14]/45 bg-[#0c140a]/95 px-4 py-3 text-xs text-[#c9ffc1] shadow-[0_0_30px_-8px_#39FF14] [transform:translateZ(60px)]">⚡ {t('instantDelivery')}</div>
                <div className="absolute -top-5 -end-6 rounded-2xl border border-[#D4AF37]/50 bg-[#151208]/95 px-4 py-3 text-xs text-[#F5D76E] shadow-[0_0_30px_-8px_#D4AF37] [transform:translateZ(80px)]">👑 {t('slogan')}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- PROMO BANNER ---------- */}
      {promo && on('promo_banner') && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 -mt-2 mb-12">
          <div className="glass-gold rounded-2xl px-5 md:px-8 py-4 flex flex-col md:flex-row items-center justify-between gap-4 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-[#D4AF37]/12 via-transparent to-[#39FF14]/10" aria-hidden="true" />
            <p className="relative text-sm md:text-base font-semibold text-[#F5D76E] text-center md:text-start">{promo}</p>
            <Link to="/offers" className="relative btn btn-gold btn-sm shrink-0">{t('viewAll')} <span className="rtl:rotate-180">→</span></Link>
          </div>
        </section>
      )}

      {/* ---------- CATEGORIES ---------- */}
      {on('categories', true) && (
        <section id="categories" className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14 scroll-mt-24">
          <SectionHeading eyebrow={t('heroBadge')} title={t('allCategories')} subtitle={t('trustSecure')} />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.categories.filter((c) => c.is_active).map((c) => <CategoryCard key={c.id} category={c} />)}
          </div>
        </section>
      )}

      {/* ---------- FEATURED ---------- */}
      {on('featured') && data.featured.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14">
          <SectionHeading eyebrow={t('featured')} title={featuredTitle} action={<Link to="/offers" className="btn btn-outline btn-sm">{t('viewAll')}</Link>} />
          <ProductGrid products={data.featured} />
        </section>
      )}

      {/* ---------- HOW IT WORKS ---------- */}
      {on('steps', true) && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14">
          <div className="glass rounded-2xl p-6 md:p-8">
            <h2 className="font-display text-xl font-bold text-white mb-6 text-center">{t('steps')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { n: '01', t1: t('step1'), icon: '🛒' },
                { n: '02', t1: t('step2'), icon: '💳' },
                { n: '03', t1: t('step3'), icon: '⚡' },
              ].map((s) => (
                <div key={s.n} className="rounded-xl border border-[#D4AF37]/20 bg-[#0b0b0b]/70 p-5 flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/40 flex items-center justify-center text-xl shrink-0">{s.icon}</div>
                  <div><div className="font-display text-[11px] tracking-[0.25em] text-[#39FF14]/80">{s.n}</div><div className="font-semibold text-white mt-0.5">{s.t1}</div></div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- ANDROID & TECH ---------- */}
      {on('android') && data.android.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14">
          <SectionHeading eyebrow="Android" title={t('androidTitle')} action={<Link to="/category/android-tech" className="btn btn-outline btn-sm">{t('viewCategory')}</Link>} />
          <ProductGrid products={data.android} />
        </section>
      )}

      {/* ---------- BESTSELLERS ---------- */}
      {on('bestsellers') && data.bestsellers.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14">
          <SectionHeading eyebrow={t('bestSeller')} title={t('bestsellersTitle')} />
          <ProductGrid products={data.bestsellers} />
        </section>
      )}

      {/* ---------- OFFERS ---------- */}
      {on('offers') && data.offers.length > 0 && (
        <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-14">
          <SectionHeading eyebrow={t('limitedTime')} title={t('offersTitle')} action={<Link to="/offers" className="btn btn-gold btn-sm">🔥 {t('offers')}</Link>} />
          <ProductGrid products={data.offers} />
        </section>
      )}

      {/* ---------- PAYMENT SLIDE STRIP ---------- */}
      <section className="max-w-[1400px] mx-auto px-4 md:px-6 mb-6">
        <div className="glass rounded-2xl p-6 md:p-8 text-center">
          <div className="font-display text-sm font-bold tracking-[0.3em] text-[#F5D76E] mb-2">{t('paymentCenter')}</div>
          <p className="text-sm text-[#a8a291] mb-5">{t('verifyNote')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {['CMI', 'Payzone', 'Visa · Mastercard', 'Bank Transfer', 'Orange Money', 'inwi money', 'PayPal', 'Stripe', 'Apple Pay', 'Google Pay', 'RedotPay', 'Binance Pay', 'USDT', 'USDC', 'Bitcoin', 'Ethereum'].map((m) => (
              <span key={m} className="px-3 py-1.5 rounded-lg border border-[#D4AF37]/25 bg-[#0d0d0d] text-xs text-[#d8d3c6]">{m}</span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
