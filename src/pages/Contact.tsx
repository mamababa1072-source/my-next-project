import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { ProductCard } from '../components/ui';
import { api, type HomePayload } from '../lib/api';

export default function Contact() {
  const { t, pick, config, whatsappLink } = useApp();
  usePageTitle(t('contactTitle'));
  const brand = config?.brand;
  const [featured, setFeatured] = React.useState<Awaited<ReturnType<typeof api<HomePayload>>> extends never ? never : HomePayload['featured']>([]);
  React.useEffect(() => {
    api<HomePayload>('/home').then((d) => setFeatured(d.featured.slice(0, 4))).catch(() => undefined);
  }, []);
  const policies = pick(config?.store.policies_i18n) || '';
  const delivery = pick(config?.store.deliveryInfo_i18n) || '';

  const cards = [
    { icon: '💬', title: 'WhatsApp', value: brand?.whatsappDisplay || '+34 631 371 251', href: whatsappLink(t('whatsappPrefill')), cta: t('chatWhatsApp'), accent: '#39FF14' },
    { icon: '✉️', title: t('emailUs'), value: brand?.email || 'support@eluxee.store', href: `mailto:${brand?.email || 'support@eluxee.store'}`, cta: t('email'), accent: '#D4AF37' },
    { icon: '⏱️', title: t('responseTime'), value: t('responseTimeValue'), href: null, cta: null, accent: '#F5D76E' },
    { icon: '📦', title: t('trackOrder'), value: t('trackHelp'), href: '/track', cta: t('trackBtn'), accent: '#39FF14' },
  ];

  return (
    <div>
      <section className="relative overflow-hidden border-b border-[#D4AF37]/15">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 110% at 50% 0%, rgba(212,175,55,0.22), transparent 60%), #050505' }} aria-hidden="true" />
        <div className="absolute inset-0 hero-grid opacity-30" aria-hidden="true" />
        <div className="relative max-w-[1400px] mx-auto px-4 md:px-6 py-12 md:py-16 text-center">
          <div className="text-[11px] tracking-[0.3em] uppercase text-[#F5D76E]/80 mb-2">ELU_XEE STORE</div>
          <h1 className="font-display text-3xl md:text-4xl font-black text-golden">{t('contactTitle')}</h1>
          <p className="text-sm md:text-base text-[#d8d3c6] mt-3 max-w-2xl mx-auto">{t('contactHelp')}</p>
          <div className="gold-line w-28 mx-auto mt-4" />
        </div>
      </section>

      <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-10 space-y-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((c) => (
            <div key={c.title} className="glass card-hover rounded-2xl p-5 flex flex-col gap-3" style={{ borderColor: `${c.accent}35` }}>
              <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl" style={{ background: `${c.accent}18`, border: `1px solid ${c.accent}45` }}>{c.icon}</div>
              <div className="font-display font-bold text-white">{c.title}</div>
              <div className="text-sm text-[#d8d3c6] break-words leading-relaxed">{c.value}</div>
              {c.href && c.cta && (
                /^https?:|^mailto:/.test(c.href)
                  ? <a href={c.href} target="_blank" rel="noopener noreferrer" className="btn btn-sm mt-auto" style={{ background: c.accent, color: '#0a0a0a', borderColor: c.accent }}>{c.cta}</a>
                  : <Link to={c.href} className="btn btn-outline btn-sm mt-auto">{c.cta}</Link>
              )}
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="glass rounded-2xl p-6">
            <h2 className="font-display font-bold text-[#F5D76E] mb-3">{t('deliveryInfo')}</h2>
            <p className="text-sm text-[#d8d3c6] whitespace-pre-line leading-relaxed">{delivery || t('trustInstant')}</p>
            <h3 className="font-display font-bold text-[#F5D76E] mt-5 mb-2">{t('steps')}</h3>
            <ol className="space-y-2 text-sm text-[#d8d3c6]">
              <li><span className="neon-text font-semibold">01.</span> {t('step1')}</li>
              <li><span className="neon-text font-semibold">02.</span> {t('step2')}</li>
              <li><span className="neon-text font-semibold">03.</span> {t('step3')}</li>
            </ol>
          </div>
          <div className="glass-gold rounded-2xl p-6">
            <h2 className="font-display font-bold text-[#F5D76E] mb-3">{t('footerPolicies')}</h2>
            <p className="text-sm text-[#d8d3c6] whitespace-pre-line leading-relaxed">{policies || t('verifyNote')}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a href={whatsappLink(`${t('whatsappPrefill')} ${t('contact')}`)} target="_blank" rel="noopener noreferrer" className="btn btn-neon btn-md">💬 {t('chatWhatsApp')}</a>
              <Link to="/offers" className="btn btn-outline btn-md">🔥 {t('offers')}</Link>
            </div>
          </div>
        </div>

        {featured.length > 0 && (
          <div>
            <h2 className="font-display text-xl font-bold text-white mb-4">{t('featuredTitle')}</h2>
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
              {featured.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
