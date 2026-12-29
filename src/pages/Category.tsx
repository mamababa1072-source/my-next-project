import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type Product } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { categoryIcon, EmptyState, ErrorBox, ProductGrid, Spinner } from '../components/ui';

interface ProductList { items: Product[]; total: number; limit: number; offset: number }
interface ProductRow { id: string }

const PAGE_SIZE = 24;

export default function CatalogPage({ mode }: { mode: 'category' | 'offers' }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { t, pick, config, locale, currency } = useApp();
  const [category, setCategory] = useState<string>(mode === 'offers' ? '' : (slug || ''));
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sort, setSort] = useState('newest');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [data, setData] = useState<ProductList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => { setCategory(mode === 'offers' ? '' : (slug || '')); setLimit(PAGE_SIZE); }, [slug, mode]);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);
  useEffect(() => { setLimit(PAGE_SIZE); }, [debouncedQ, sort, availableOnly, min, max, category]);

  const activeCategory = config?.categories.find((c) => c.slug === category);
  usePageTitle(mode === 'offers' ? t('offersTitle') : activeCategory ? pick(activeCategory.name_i18n) : t('categories'));

  useEffect(() => {
    if (mode === 'category' && !slug) { navigate('/offers', { replace: true }); return; }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (debouncedQ) params.set('q', debouncedQ);
    if (sort) params.set('sort', sort);
    if (availableOnly) params.set('available', '1');
    if (mode === 'offers') params.set('offer', '1');
    params.set('limit', String(limit));
    api<ProductList>(`/products?${params.toString()}`, { signal: ctrl.signal })
      .then((res) => setData(res))
      .catch((e) => { if (e?.name !== 'AbortError') setError(e?.message || t('errorGeneric')); })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [category, debouncedQ, sort, availableOnly, min, max, limit, mode, reloadKey, slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Price filter is applied client-side in base currency (cents) on top of fetched rows for responsiveness.
  const filtered = useMemo(() => {
    if (!data) return [];
    const minC = min ? Math.round(Number(min.replace(',', '.')) * 100) : null;
    const maxC = max ? Math.round(Number(max.replace(',', '.')) * 100) : null;
    return data.items.filter((p) => {
      const eur = p.price_cents / (config?.currencies.base === 'EUR' ? 1 : 1);
      if (minC !== null && Number.isFinite(minC) && eur < minC) return false;
      if (maxC !== null && Number.isFinite(maxC) && eur > maxC) return false;
      return true;
    });
  }, [data, min, max, config]);

  const accent = activeCategory?.accent || (mode === 'offers' ? '#F5D76E' : '#D4AF37');
  const resetFilters = () => { setQ(''); setSort('newest'); setAvailableOnly(false); setMin(''); setMax(''); setReloadKey((k) => k + 1); };
  const categories = config?.categories.filter((c) => c.is_active) || [];
  const title = mode === 'offers' ? t('offersTitle') : activeCategory ? pick(activeCategory.name_i18n) : t('categories');
  const description = mode === 'offers' ? t('offersHelp') : activeCategory ? pick(activeCategory.description_i18n) : '';

  const onCategoryChange = (value: string) => {
    if (mode === 'offers') { setCategory(value); return; }
    if (value === category) return;
    navigate(value ? `/category/${value}` : '/offers');
  };

  return (
    <div>
      {/* ---------- CATEGORY BANNER ---------- */}
      <section className="relative overflow-hidden border-b border-[#D4AF37]/15">
        <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse 70% 120% at 20% 0%, ${accent}30, transparent 60%), linear-gradient(180deg, #0a0a0a, #050505)` }} aria-hidden="true" />
        <div className="absolute inset-0 hero-grid opacity-35" aria-hidden="true" />
        <div className="relative max-w-[1400px] mx-auto px-4 md:px-6 py-10 md:py-14">
          <nav className="text-xs text-[#a8a291] mb-4 flex items-center gap-2" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-[#F5D76E]">{t('home')}</Link>
            <span className="opacity-50">/</span>
            <span className="text-[#F5D76E]">{title}</span>
          </nav>
          <div className="flex flex-col md:flex-row md:items-center gap-5">
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl flex items-center justify-center text-4xl shrink-0" style={{ background: `${accent}1c`, border: `1px solid ${accent}55`, boxShadow: `0 0 40px -12px ${accent}` }}>
              {activeCategory?.image ? <img src={activeCategory.image} alt="" className="w-full h-full object-cover rounded-2xl" /> : categoryIcon(activeCategory?.icon || (mode === 'offers' ? 'fire' : 'star'))}
            </div>
            <div className="space-y-2 flex-1">
              <div className="text-[11px] tracking-[0.3em] uppercase font-semibold" style={{ color: accent }}>{mode === 'offers' ? t('limitedTime') : t('categoryBanner')}</div>
              <h1 className="font-display text-3xl md:text-4xl font-black text-white">{title}</h1>
              <p className="text-sm md:text-base text-[#d8d3c6] max-w-3xl leading-relaxed">{description}</p>
            </div>
            {data && <div className="text-sm text-[#a8a291] shrink-0"><span className="font-display text-2xl font-bold" style={{ color: accent }}>{data.total}</span> {t('productsCount', { n: '' }).replace('{n} ', '')}</div>}
          </div>
          <div className="flex gap-2 mt-6 overflow-x-auto pb-1 -mx-1 px-1">
            {mode === 'offers' ? (
              <>
                <button onClick={() => setCategory('')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${category === '' ? 'bg-[#D4AF37] text-[#0a0a0a] border-[#D4AF37]' : 'border-[#D4AF37]/25 text-[#d8d3c6] hover:border-[#D4AF37]/60'}`}>{t('allCategoriesLabel')}</button>
                {categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.slug)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${category === c.slug ? 'text-[#0a0a0a]' : 'text-[#d8d3c6]'}`} style={category === c.slug ? { background: c.accent, borderColor: c.accent } : { borderColor: `${c.accent}40` }}>
                    {categoryIcon(c.icon)} {pick(c.name_i18n)}
                  </button>
                ))}
              </>
            ) : (
              <>
                {categories.map((c) => (
                  <Link key={c.id} to={`/category/${c.slug}`} className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${c.slug === category ? 'text-[#0a0a0a]' : 'text-[#d8d3c6] hover:bg-white/5'}`} style={c.slug === category ? { background: c.accent, borderColor: c.accent } : { borderColor: `${c.accent}40` }}>
                    {categoryIcon(c.icon)} {pick(c.name_i18n)}
                  </Link>
                ))}
                <Link to="/offers" className="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border border-[#39FF14]/40 text-[#7dff70]">🔥 {t('offers')}</Link>
              </>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-8">
        {/* ---------- TOOLBAR ---------- */}
        <div className="glass rounded-2xl p-4 mb-6 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-3">
            <div className="relative">
              <input value={q} onChange={(e) => setQ(e.target.value)} className="input !ps-10" placeholder={t('search')} aria-label={t('searchProducts')} maxLength={80} />
              <span className="absolute start-3 top-1/2 -translate-y-1/2 text-[#D4AF37]/70">🔍</span>
            </div>
            {mode === 'offers' && (
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="input md:!w-52" aria-label={t('allCategoriesLabel')}>
                <option value="">{t('allCategoriesLabel')}</option>
                {categories.map((c) => <option key={c.id} value={c.slug}>{pick(c.name_i18n)}</option>)}
              </select>
            )}
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="input md:!w-52" aria-label="Sort">
              <option value="newest">{t('sortNewest')}</option>
              <option value="price_asc">{t('sortPriceAsc')}</option>
              <option value="price_desc">{t('sortPriceDesc')}</option>
              <option value="rating">{t('sortRating')}</option>
              <option value="name">{t('sortName')}</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex items-center gap-2 text-xs text-[#d8d3c6] cursor-pointer">
              <input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} className="accent-[#D4AF37] w-4 h-4" /> {t('inStock')}
            </label>
            <div className="flex items-center gap-1.5 text-xs text-[#a8a291]">
              <span>{t('priceRange')} ({config?.currencies.base || 'EUR'}):</span>
              <input value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.,]/g, ''))} className="input !py-1.5 !px-2 !w-20 !text-xs" placeholder={t('min')} inputMode="decimal" aria-label={t('min')} />
              <span>–</span>
              <input value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d.,]/g, ''))} className="input !py-1.5 !px-2 !w-20 !text-xs" placeholder={t('max')} inputMode="decimal" aria-label={t('max')} />
            </div>
            <button onClick={resetFilters} className="btn btn-ghost btn-sm ms-auto">{t('clearFilters')}</button>
          </div>
        </div>

        {error && <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />}
        {loading && !data && <Spinner label={t('loading')} />}
        {data && !loading && filtered.length === 0 && (
          <EmptyState title={t('noProducts')}>
            <button onClick={resetFilters} className="btn btn-outline btn-sm">{t('clearFilters')}</button>
          </EmptyState>
        )}
        {data && filtered.length > 0 && (
          <>
            <div className={loading ? 'opacity-60 transition-opacity' : ''}><ProductGrid products={filtered} /></div>
            {data.items.length < data.total && (
              <div className="flex justify-center mt-8">
                <button onClick={() => setLimit((l) => l + PAGE_SIZE)} disabled={loading} className="btn btn-outline btn-md">{loading ? t('loading') : t('viewAll')}</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
