import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, type Category, type Config, type Currency, type I18n, type Locale, type Product, type User } from './api';
import { configFallback, getConfig } from './config';
import { isRtl, translate } from './i18n';

export interface CartItem {
  product_id: string; slug: string; name_i18n: I18n; price_cents: number; image: string | null;
  delivery_method: string; quantity: number; in_stock: boolean;
}

export interface Toast { id: number; message: string; kind: 'success' | 'error' | 'info' }

interface AppContextValue {
  config: Config | null; configError: string | null; reloadConfig: () => Promise<void>;
  locale: Locale; setLocale: (l: Locale) => void; t: (key: string, params?: Record<string, string | number>) => string;
  pick: (obj: I18n | null | undefined) => string;
  currency: Currency; setCurrency: (c: Currency) => void; money: (cents: number, fromCurrency?: string) => string;
  cart: CartItem[]; cartCount: number; addToCart: (p: Product, qty?: number) => void; setQty: (id: string, qty: number) => void; removeFromCart: (id: string) => void; clearCart: () => void;
  cartSubtotalCents: number;
  user: User | null; setUser: (u: User | null) => void; refreshUser: () => Promise<void>; authLoading: boolean;
  toasts: Toast[]; notify: (message: string, kind?: Toast['kind']) => void; dismissToast: (id: number) => void;
  whatsappLink: (message?: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

const CART_KEY = 'elu_cart_v1';
const LOCALE_KEY = 'elu_locale';
const CURRENCY_KEY = 'elu_currency';
const VALID_LOCALES: Locale[] = ['en', 'ar', 'fr', 'es'];
const VALID_CURRENCIES: Currency[] = ['EUR', 'MAD', 'USD'];

function readStored<T>(key: string, fallback: T, validate?: (v: unknown) => boolean): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch { return fallback; }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<Locale>(() => {
    const stored = localStorage.getItem(LOCALE_KEY) as Locale | null;
    if (stored && VALID_LOCALES.includes(stored)) return stored;
    const nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
    return (VALID_LOCALES.includes(nav as Locale) ? nav : 'en') as Locale;
  });
  const [currency, setCurrencyState] = useState<Currency>(() => {
    const stored = localStorage.getItem(CURRENCY_KEY) as Currency | null;
    return stored && VALID_CURRENCIES.includes(stored) ? stored : 'EUR';
  });
  const [cart, setCart] = useState<CartItem[]>(() => readStored<CartItem[]>(CART_KEY, [], Array.isArray));
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const notify = useCallback((message: string, kind: Toast['kind'] = 'success') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((list) => [...list.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 4200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((x) => x.id !== id)), []);

  const reloadConfig = useCallback(async () => {
    try {
      const next = await getConfig();
      setConfig(next);
      setConfigError(null);
    } catch (err: any) {
      setConfigError(err?.message || 'Could not load store configuration.');
    }
  }, []);

  useEffect(() => { void reloadConfig(); }, [reloadConfig]);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api<{ user: User | null }>('/auth/me');
      setUser(data.user);
    } catch { setUser(null); }
    finally { setAuthLoading(false); }
  }, []);

  useEffect(() => { void refreshUser(); }, [refreshUser]);

  // Locale side-effects (html lang / dir)
  useEffect(() => {
    localStorage.setItem(LOCALE_KEY, locale);
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? 'rtl' : 'ltr';
  }, [locale]);

  useEffect(() => { localStorage.setItem(CURRENCY_KEY, currency); }, [currency]);
  useEffect(() => { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }, [cart]);

  const setLocale = useCallback((l: Locale) => { if (VALID_LOCALES.includes(l)) setLocaleState(l); }, []);
  const setCurrency = useCallback((c: Currency) => { if (VALID_CURRENCIES.includes(c)) setCurrencyState(c); }, []);

  // Ensure selected currency is supported by config
  useEffect(() => {
    if (config && !config.currencies.supported.includes(currency)) setCurrencyState(config.currencies.base || 'EUR');
  }, [config, currency]);

  const t = useCallback((key: string, params?: Record<string, string | number>) => translate(locale, key, params), [locale]);

  const pick = useCallback((obj: I18n | null | undefined): string => {
    if (!obj) return '';
    return obj[locale] || obj.en || '';
  }, [locale]);

  const rates = config?.currencies.rates || { EUR: 1, MAD: 10.8, USD: 1.08 };

  const money = useCallback((cents: number | null | undefined, fromCurrency: string = 'EUR') => {
    const safeCents = typeof cents === 'number' && Number.isFinite(cents) ? cents : 0;
    const baseEur = safeCents / 100;
    const rate = rates[currency] ?? 1;
    const amount = baseEur * (fromCurrency === 'EUR' ? rate : rate / (rates[fromCurrency as Currency] ?? 1));
    try {
      return new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : locale === 'fr' ? 'fr-FR' : locale === 'es' ? 'es-ES' : 'en-IE', {
        style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
      }).format(amount).replace(/\u00a0/g, ' ');
    } catch {
      return `${amount.toFixed(2)} ${currency}`;
    }
  }, [currency, locale, rates]);

  const addToCart = useCallback((p: Product, qty = 1) => {
    setCart((list) => {
      const found = list.find((i) => i.product_id === p.id);
      if (found) {
        const max = p.track_inventory && p.stock_quantity !== null ? Math.min(p.stock_quantity, 99) : 99;
        return list.map((i) => i.product_id === p.id ? { ...i, quantity: Math.min(max, i.quantity + qty) } : i);
      }
      return [...list, { product_id: p.id, slug: p.slug, name_i18n: p.name_i18n, price_cents: p.price_cents, image: p.images?.[0] || null, delivery_method: p.delivery_method, quantity: qty, in_stock: p.in_stock }];
    });
  }, []);

  const setQty = useCallback((id: string, qty: number) => {
    setCart((list) => qty <= 0 ? list.filter((i) => i.product_id !== id) : list.map((i) => i.product_id === id ? { ...i, quantity: Math.min(99, Math.max(1, Math.round(qty))) } : i));
  }, []);
  const removeFromCart = useCallback((id: string) => setCart((list) => list.filter((i) => i.product_id !== id)), []);
  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = useMemo(() => cart.reduce((sum, i) => sum + i.quantity, 0), [cart]);
  const cartSubtotalCents = useMemo(() => cart.reduce((sum, i) => sum + i.price_cents * i.quantity, 0), [cart]);

  const whatsappLink = useCallback((message?: string) => {
    const number = (config?.brand.whatsapp || '+34631371251').replace(/[^\d]/g, '');
    const text = message || '';
    return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  }, [config]);

  const value: AppContextValue = {
    config, configError, reloadConfig, locale, setLocale, t, pick, currency, setCurrency, money,
    cart, cartCount, addToCart, setQty, removeFromCart, clearCart, cartSubtotalCents,
    user, setUser, refreshUser, authLoading, toasts, notify, dismissToast, whatsappLink,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

/** Group public payment methods by section. */
export function groupPaymentMethods(methods: Config['payment_methods']) {
  return {
    moroccan: methods.filter((m) => m.group === 'moroccan'),
    international: methods.filter((m) => m.group === 'international'),
    digital: methods.filter((m) => m.group === 'digital'),
  };
}

export function whatsappProductMessage(p: Product, locale: Locale, url: string) {
  const name = p.name_i18n[locale] || p.name_i18n.en;
  return `ELU_XEE STORE — Product inquiry\n${name} (SKU ${p.sku})\n${url}`;
}

export type { Category };
