import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Category, Product, ProductDuration } from '../types/store.ts';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

interface SupabaseCategoryRow {
  id: number;
  slug: string;
  name: string;
  description: string;
  image_url: string;
  sort_order: number;
  is_active: boolean;
}

interface SupabaseProductRow {
  id: number;
  category_id: number;
  slug: string;
  name: string;
  short_desc: string;
  description: string;
  image_url: string;
  base_price: number;
  original_price: number | null;
  durations_json: string;
  warranty_info: string;
  account_type: string;
  package_label: string;
  terms_of_use: string;
  delivery_type: 'auto' | 'manual';
  is_bestseller: boolean;
  is_new: boolean;
  is_active: boolean;
  status: string;
  sold_count: number;
}

export async function fetchPublicCatalogFromSupabase(): Promise<{
  categories: Category[];
  products: Product[];
  settings: Record<string, string>;
} | null> {
  if (!supabase) return null;

  const [catRes, prodRes, settingsRes] = await Promise.all([
    supabase
      .from('categories')
      .select('id, slug, name, description, image_url, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    supabase
      .from('products')
      .select(
        'id, category_id, slug, name, short_desc, description, image_url, base_price, original_price, durations_json, warranty_info, account_type, package_label, terms_of_use, delivery_type, is_bestseller, is_new, is_active, status, sold_count',
      )
      .neq('status', 'archived')
      .order('id', { ascending: true }),
    supabase.from('site_settings').select('key, value'),
  ]);

  if (catRes.error) {
    throw new Error(`Gagal memuat kategori dari Supabase: ${catRes.error.message}`);
  }
  if (prodRes.error) {
    throw new Error(`Gagal memuat produk dari Supabase: ${prodRes.error.message}`);
  }

  const mappedCategories: Category[] = ((catRes.data || []) as SupabaseCategoryRow[]).map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description || '',
    imageUrl: c.image_url || '',
    sortOrder: Number(c.sort_order ?? 0),
    isActive: Boolean(c.is_active),
  }));

  const mappedProducts: Product[] = ((prodRes.data || []) as SupabaseProductRow[]).map((p) => {
    let durations: ProductDuration[] = [];
    try {
      durations = JSON.parse(p.durations_json) as ProductDuration[];
    } catch {
      durations = [];
    }
    const effectiveStatus: Product['status'] =
      !p.is_active || p.status === 'draft' || p.base_price <= 0
        ? 'draft'
        : p.status === 'out_of_stock'
          ? 'out_of_stock'
          : 'available';

    return {
      id: p.id,
      categoryId: p.category_id,
      slug: p.slug,
      name: p.name,
      shortDesc: p.short_desc || '',
      description: p.description || '',
      imageUrl: p.image_url || '',
      basePrice: Number(p.base_price),
      originalPrice: p.original_price ?? null,
      durations,
      warrantyInfo: p.warranty_info || 'Garansi penuh selama masa aktif langganan.',
      accountType: p.account_type || 'Paket Resmi',
      packageLabel: p.package_label || durations[0]?.label || '1 Bulan',
      termsOfUse: p.terms_of_use || '',
      deliveryType: p.delivery_type || 'auto',
      isBestseller: Boolean(p.is_bestseller),
      isNew: Boolean(p.is_new),
      isActive: Boolean(p.is_active),
      status: effectiveStatus,
      soldCount: Number(p.sold_count ?? 0),
      stockByDuration: {},
      totalStock: p.delivery_type === 'manual' ? 99 : 10,
    };
  });

  const settings: Record<string, string> = {};
  if (!settingsRes.error && Array.isArray(settingsRes.data)) {
    for (const row of settingsRes.data as Array<{ key: string; value: string }>) {
      settings[row.key] = row.value;
    }
  }

  return {
    categories: mappedCategories,
    products: mappedProducts,
    settings,
  };
}
