import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedServerClient: SupabaseClient | null = null;
let cachedConfigSignature = '';

function getSupabaseServerCredentials(): { url: string; key: string } {
  const url = (
    process.env['SUPABASE_URL'] ||
    process.env['VITE_SUPABASE_URL'] ||
    ''
  ).trim();
  const key = (
    process.env['SUPABASE_SERVICE_ROLE_KEY'] ||
    process.env['SUPABASE_ANON_KEY'] ||
    process.env['VITE_SUPABASE_ANON_KEY'] ||
    ''
  ).trim();
  return { url, key };
}

export function isServerSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseServerCredentials();
  return Boolean(url && key);
}

export function getServerSupabaseClient(): SupabaseClient | null {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) return null;

  const sig = `${url}::${key.slice(0, 12)}`;
  if (!cachedServerClient || cachedConfigSignature !== sig) {
    cachedServerClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigSignature = sig;
  }
  return cachedServerClient;
}

export interface StoreCatalogPayload {
  categories: Array<{
    id: number;
    slug: string;
    name: string;
    description: string;
    imageUrl: string;
    sortOrder: number;
    isActive: boolean;
    createdAt?: string | Date;
  }>;
  products: Array<{
    id: number;
    categoryId: number;
    slug: string;
    name: string;
    shortDesc: string;
    description: string;
    imageUrl: string;
    basePrice: number;
    originalPrice: number | null;
    durationsJson: string;
    warrantyInfo: string;
    accountType: string;
    packageLabel: string;
    termsOfUse: string;
    deliveryType: string;
    isBestseller: boolean;
    isNew: boolean;
    isActive: boolean;
    status: string;
    soldCount: number;
    durations: Array<{
      label: string;
      months: number;
      price: number;
      skuSuffix: string;
    }>;
    stockByDuration: Record<number, number>;
    totalStock: number;
  }>;
  settings: Record<string, string>;
}

export async function fetchCatalogViaSupabase(): Promise<StoreCatalogPayload> {
  const client = getServerSupabaseClient();
  if (!client) {
    throw new Error(
      'Konfigurasi Supabase server belum lengkap. Atur SUPABASE_URL / VITE_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY / VITE_SUPABASE_ANON_KEY.',
    );
  }

  const [catRes, prodRes, invRes, settingsRes] = await Promise.all([
    client
      .from('categories')
      .select('id, slug, name, description, image_url, sort_order, is_active, created_at')
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    client
      .from('products')
      .select(
        'id, category_id, slug, name, short_desc, description, image_url, base_price, original_price, durations_json, warranty_info, account_type, package_label, terms_of_use, delivery_type, is_bestseller, is_new, is_active, status, sold_count',
      )
      .neq('status', 'archived')
      .order('id', { ascending: true }),
    client
      .from('product_inventory')
      .select('product_id, duration_months')
      .eq('status', 'available'),
    client.from('site_settings').select('key, value'),
  ]);

  if (catRes.error) {
    throw new Error(`Supabase categories error: ${catRes.error.message}`);
  }
  if (prodRes.error) {
    throw new Error(`Supabase products error: ${prodRes.error.message}`);
  }

  const stockByProduct = new Map<number, Record<number, number>>();
  if (!invRes.error && Array.isArray(invRes.data)) {
    for (const row of invRes.data as Array<{ product_id: number; duration_months: number }>) {
      const map = stockByProduct.get(row.product_id) || {};
      map[row.duration_months] = (map[row.duration_months] || 0) + 1;
      stockByProduct.set(row.product_id, map);
    }
  }

  const mappedCategories = (
    (catRes.data || []) as Array<{
      id: number;
      slug: string;
      name: string;
      description: string;
      image_url: string;
      sort_order: number;
      is_active: boolean;
      created_at?: string;
    }>
  ).map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description || '',
    imageUrl: c.image_url || '',
    sortOrder: Number(c.sort_order ?? 0),
    isActive: Boolean(c.is_active),
    createdAt: c.created_at,
  }));

  const hasInventoryRows = !invRes.error && Array.isArray(invRes.data) && invRes.data.length > 0;

  const enrichedProducts = (
    (prodRes.data || []) as Array<{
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
      delivery_type: string;
      is_bestseller: boolean;
      is_new: boolean;
      is_active: boolean;
      status: string;
      sold_count: number;
    }>
  ).map((p) => {
    const durationStock = stockByProduct.get(p.id) || {};
    const totalStock = Object.values(durationStock).reduce((a, b) => a + b, 0);
    let parsedDurations: Array<{
      label: string;
      months: number;
      price: number;
      skuSuffix: string;
    }> = [];
    try {
      parsedDurations = JSON.parse(p.durations_json);
    } catch {
      parsedDurations = [];
    }
    const effectiveStatus =
      !p.is_active || p.status === 'draft' || p.base_price <= 0
        ? 'draft'
        : p.status === 'out_of_stock' ||
            (hasInventoryRows && p.delivery_type === 'auto' && totalStock === 0)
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
      durationsJson: p.durations_json,
      warrantyInfo: p.warranty_info || 'Garansi penuh selama masa aktif langganan.',
      accountType: p.account_type || 'Paket Resmi',
      packageLabel: p.package_label || '1 Bulan',
      termsOfUse: p.terms_of_use || '',
      deliveryType: p.delivery_type || 'auto',
      isBestseller: Boolean(p.is_bestseller),
      isNew: Boolean(p.is_new),
      isActive: Boolean(p.is_active),
      status: effectiveStatus,
      soldCount: Number(p.sold_count ?? 0),
      durations: parsedDurations,
      stockByDuration: durationStock,
      totalStock: hasInventoryRows ? totalStock : p.delivery_type === 'manual' ? 99 : 10,
    };
  });

  const statusWeight: Record<string, number> = {
    available: 0,
    out_of_stock: 1,
    draft: 2,
  };
  enrichedProducts.sort((a, b) => {
    const w = (statusWeight[a.status] ?? 3) - (statusWeight[b.status] ?? 3);
    return w !== 0 ? w : a.id - b.id;
  });

  const settings: Record<string, string> = {};
  if (!settingsRes.error && Array.isArray(settingsRes.data)) {
    for (const s of settingsRes.data as Array<{ key: string; value: string }>) {
      settings[s.key] = s.value;
    }
  }

  return {
    categories: mappedCategories,
    products: enrichedProducts,
    settings,
  };
}
