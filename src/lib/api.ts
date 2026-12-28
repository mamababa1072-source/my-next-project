// Typed API client for the ELU_XEE STORE backend.
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const SESSION_STORAGE_KEY = 'elu_native_session';

async function nativeSessionToken(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const result = await Preferences.get({ key: SESSION_STORAGE_KEY });
  return result.value || null;
}

export async function clearNativeSession() {
  if (Capacitor.isNativePlatform()) await Preferences.remove({ key: SESSION_STORAGE_KEY });
}

export type Locale = 'en' | 'ar' | 'fr' | 'es';
export type Currency = 'EUR' | 'MAD' | 'USD';
export type I18n = Record<Locale, string>;

export interface Category {
  id: string; slug: string; name_i18n: I18n; description_i18n: I18n;
  image?: string | null; accent: string; icon: string; sort: number; is_active: boolean;
}

export interface Product {
  id: string; category_slug: string; sku: string; slug: string;
  name_i18n: I18n; description_i18n: I18n; images: string[];
  price_cents: number; compare_at_cents: number | null; currency: string;
  stock_quantity: number | null; track_inventory: boolean; delivery_method: 'automatic' | 'manual';
  delivery_instructions_i18n: I18n | null; is_featured: boolean; is_best_seller: boolean;
  is_exclusive_offer: boolean; is_active: boolean; in_stock: boolean; automatic_stock: number;
  rating: number; review_count: number; created_at: string; updated_at: string;
}

export interface AdminProduct extends Product {
  digital_storage_path: string; delivery_items: string[]; source: string; supabase_id: string | null;
}

export interface Review { id: string; author: string; rating: number; body: string; status?: string; created_at: string }

export interface PublicPaymentMethod {
  key: string; group: 'moroccan' | 'international' | 'digital'; name_i18n: I18n; provider: string;
  mode: 'manual' | 'api'; enabled: boolean; available: boolean; configured: boolean;
  integration: 'api' | 'manual'; instructions_i18n: I18n; reference_label_i18n: I18n | null;
  account: string | null; account_type: string | null; wallet_address: string | null;
}

export interface AdminPaymentMethod extends PublicPaymentMethod { missing_env: string[]; sort: number; config: Record<string, string> }

export interface Config {
  brand: { name: string; slogan: string; whatsapp: string; whatsappDisplay: string; email: string };
  currencies: { base: Currency; supported: Currency[]; rates: Record<Currency, number> };
  locales: Locale[];
  categories: Category[];
  payment_methods: PublicPaymentMethod[];
  homepage: {
    heroTitle_i18n: I18n; heroSubtitle_i18n: I18n; promoBanner_i18n: I18n; featuredTitle_i18n: I18n;
    sections: { id: string; type: string; enabled: boolean }[];
  };
  store: { deliveryInfo_i18n: I18n; policies_i18n: I18n; paymentVerifyNote_i18n: I18n };
  vip_levels: VipLevel[];
  ai: { customerEnabled: boolean; llmConfigured: boolean };
  adminConfigured: boolean;
}

export interface VipLevel { id: string; name: string; discount_percent: number; min_spend_cents: number; benefits: I18n }

export interface HomePayload {
  categories: Category[]; featured: Product[]; bestsellers: Product[]; offers: Product[];
  android: Product[]; homepage: Config['homepage']; promoBanner: I18n;
}

export interface User {
  id: string; email: string; name: string; role: 'customer' | 'admin'; phone?: string;
  locale?: Locale; currency?: Currency; vip_level_id: string | null; created_at: string;
}

export interface OrderItem {
  index?: number; product_id: string; slug: string; sku: string; name_i18n: I18n;
  price_cents: number; quantity: number; line_total_cents: number;
  delivery_method: string; delivery_instructions_i18n: I18n | null;
  delivered: boolean; delivered_at: string | null; delivered_content?: string | null;
}

export interface Order {
  id: string; code: string; user_id: string | null;
  customer: { name: string; email: string; phone: string; country: string; game_id: string | null };
  items: OrderItem[]; subtotal_cents: number; discount_cents: number; total_cents: number; currency: string;
  coupon: { code: string; type: string; value: number; discount_cents: number } | null;
  vip: { level_id: string; name: string; discount_percent: number; discount_cents: number } | null;
  payment_method: string; payment_method_name: string; payment_status: string; payment_ref: string | null;
  status: string; note: string | null; delivery: { id: string; item_index: number; content: string; created_at: string; delivered_by?: string }[];
  created_at: string; updated_at: string; payment_verified_at: string | null;
}

export interface Quote {
  items: OrderItem[]; subtotal_cents: number;
  coupon: { code: string; type: string; value: number; discount_cents: number } | null;
  vip: { level_id: string; name: string; discount_percent: number; discount_cents: number } | null;
  total_cents: number; currency: string;
}

export interface TrackView {
  code: string; status: string; payment_status: string; payment_method: string; payment_method_name: string;
  subtotal_cents: number; discount_cents: number; total_cents: number; currency: string;
  created_at: string; updated_at: string;
  items: { name_i18n: I18n; quantity: number; line_total_cents: number; delivery_method: string; delivered: boolean; delivered_at: string | null }[];
  delivery_ready: boolean;
}

export interface Coupon { id: string; code: string; type: 'percent' | 'fixed'; value: number; min_subtotal_cents: number; max_uses: number; uses: number; expires_at: string | null; is_active: boolean; vip_only: boolean; vip_level_id: string | null }
export interface Notification { id: string; type: string; title: string; body: string; read?: boolean; read_at?: string | null; created_at: string }
export interface Transaction { id: string; order_code: string; method: string; amount_cents: number; currency: string; status: string; provider_ref: string | null; created_at: string }

export interface AdminStats {
  totals: { orders: number; revenue_cents: number; verified_orders: number; pending_payment: number; pending_verification: number; customers: number; new_customers_week: number; products: number; active_products: number };
  top_products: { product_id: string; slug: string; name_i18n: I18n; units: number; revenue_cents: number }[];
  payment_stats: { method: string; orders: number; revenue_cents: number; verified: number }[];
  series: { date: string; orders: number; revenue_cents: number }[];
  ai?: { llmConfigured: boolean; provider: string };
  catalog?: { catalog: { source: string; supabase: { configured: boolean; url: string | null; lastSyncAt: string | null; lastError: string | null } } };
}

export class ApiError extends Error {
  code: string; status: number;
  constructor(message: string, code = 'error', status = 0) { super(message); this.code = code; this.status = status; }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const native = Capacitor.isNativePlatform();
  const token = await nativeSessionToken();
  const res = await fetch(`${API_BASE_URL}/api${path}`, {
    method: opts.method || 'GET',
    credentials: 'include',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(native ? { 'X-ELU-Mobile': '1' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
  const text = await res.text();
  let data: any = {};
  if (text) { try { data = JSON.parse(text); } catch { data = { error: text }; } }
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`, data?.code || 'error', res.status);
  if (native && typeof data?.session_token === 'string') {
    await Preferences.set({ key: SESSION_STORAGE_KEY, value: data.session_token });
  }
  if (native && path === '/auth/logout') await clearNativeSession();
  return data as T;
}

export const post = <T = unknown>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });
export const put = <T = unknown>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body: body ?? {} });
export const patch = <T = unknown>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body: body ?? {} });
export const del = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' });

export function pick(obj: I18n | null | undefined, locale: Locale): string {
  if (!obj) return '';
  return obj[locale] || obj.en || Object.values(obj).find(Boolean) || '';
}
