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
      'Konfigurasi Supabase belum lengkap. Pastikan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sudah terpasang.',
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

interface SupabaseCustomerOrderRow {
  id: number;
  order_number: string;
  user_id: number | null;
  session_key: string;
  customer_name: string;
  customer_whatsapp: string;
  customer_email: string;
  notes: string;
  total_amount: number;
  status: string;
  payment_method: string;
  midtrans_status: string;
  snap_token: string | null;
  snap_redirect_url: string | null;
  va_number: string | null;
  qr_string: string | null;
  signature_verified: boolean;
  raw_webhook_json: string | null;
  idempotency_key: string | null;
  paid_at: string | null;
  whatsapp_opened: boolean;
  created_at: string;
  updated_at: string;
}

interface SupabaseCustomerOrderItemRow {
  id: number;
  customer_order_id: number;
  product_id: number;
  product_name: string;
  duration_label: string;
  duration_months: number;
  quantity: number;
  unit_price: number;
  subtotal: number;
  created_at: string;
}

function mapSupabaseCustomerOrder(row: SupabaseCustomerOrderRow) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    sessionKey: row.session_key || '',
    customerName: row.customer_name,
    customerWhatsapp: row.customer_whatsapp,
    customerEmail: row.customer_email || '',
    notes: row.notes || '',
    totalAmount: Number(row.total_amount),
    status: row.status,
    paymentMethod: row.payment_method,
    midtransStatus: row.midtrans_status,
    snapToken: row.snap_token,
    snapRedirectUrl: row.snap_redirect_url,
    vaNumber: row.va_number,
    qrString: row.qr_string,
    signatureVerified: Boolean(row.signature_verified),
    rawWebhookJson: row.raw_webhook_json,
    idempotencyKey: row.idempotency_key,
    paidAt: row.paid_at,
    whatsappOpened: Boolean(row.whatsapp_opened),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSupabaseCustomerOrderItem(row: SupabaseCustomerOrderItemRow) {
  return {
    id: row.id,
    customerOrderId: row.customer_order_id,
    productId: row.product_id,
    productName: row.product_name,
    durationLabel: row.duration_label,
    durationMonths: Number(row.duration_months),
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price),
    subtotal: Number(row.subtotal),
    createdAt: row.created_at,
  };
}

export async function resolveAndValidateOrderItemsViaSupabase(
  rawItems: Array<{
    productId: number;
    durationLabel?: string;
    durationMonths?: number;
    quantity: number;
  }>,
) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'Keranjang belanja tidak boleh kosong.', items: [], totalAmount: 0 };
  }

  const catalog = await fetchCatalogViaSupabase();
  const productMap = new Map(catalog.products.map((p) => [p.id, p]));

  const resolved: Array<{
    productId: number;
    productName: string;
    imageUrl: string;
    durationLabel: string;
    durationMonths: number;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }> = [];

  let totalAmount = 0;

  for (const reqItem of rawItems) {
    const productId = Number(reqItem.productId);
    const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.quantity))));
    const prod = productMap.get(productId);
    if (!prod || !prod.isActive || prod.status !== 'available') {
      return {
        error: `Produk ${prod?.name || '#' + productId} sedang tidak aktif atau habis.`,
        items: [],
        totalAmount: 0,
      };
    }

    const matchedDur =
      prod.durations.find(
        (d) =>
          (reqItem.durationLabel && d.label === reqItem.durationLabel.trim()) ||
          d.months === Number(reqItem.durationMonths),
      ) || prod.durations[0];

    const unitPrice = Number(matchedDur?.price ?? prod.basePrice ?? 0);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return {
        error: `Harga untuk produk ${prod.name} belum tersedia.`,
        items: [],
        totalAmount: 0,
      };
    }

    const subtotal = unitPrice * qty;
    totalAmount += subtotal;

    resolved.push({
      productId: prod.id,
      productName: prod.name,
      imageUrl: prod.imageUrl,
      durationLabel: matchedDur?.label || prod.packageLabel || '1 Bulan',
      durationMonths: Number(matchedDur?.months || 1),
      quantity: qty,
      unitPrice,
      subtotal,
    });
  }

  return { error: null, items: resolved, totalAmount };
}

export async function findCustomerOrderByIdempotencyViaSupabase(idempotencyKey: string) {
  const client = getServerSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('customer_orders')
    .select('*')
    .eq('idempotency_key', idempotencyKey)
    .eq('status', 'MENUNGGU PEMBAYARAN')
    .order('created_at', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) return null;
  const order = mapSupabaseCustomerOrder(data[0] as SupabaseCustomerOrderRow);

  const { data: itemRows } = await client
    .from('customer_order_items')
    .select('*')
    .eq('customer_order_id', order.id);

  return {
    order,
    items: ((itemRows || []) as SupabaseCustomerOrderItemRow[]).map(mapSupabaseCustomerOrderItem),
  };
}

export async function createCustomerOrderViaSupabase(params: {
  orderNumber: string;
  sessionKey: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  notes: string;
  totalAmount: number;
  paymentMethod: string;
  snapToken: string;
  snapRedirectUrl: string;
  vaNumber: string | null;
  qrString: string | null;
  idempotencyKey: string | null;
  items: Array<{
    productId: number;
    productName: string;
    durationLabel: string;
    durationMonths: number;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
}) {
  const client = getServerSupabaseClient();
  if (!client) throw new Error('Supabase client tidak tersedia.');

  const { data: orderData, error: orderError } = await client
    .from('customer_orders')
    .insert({
      order_number: params.orderNumber,
      user_id: null,
      session_key: params.sessionKey,
      customer_name: params.customerName,
      customer_whatsapp: params.customerWhatsapp,
      customer_email: params.customerEmail,
      notes: params.notes,
      total_amount: params.totalAmount,
      status: 'MENUNGGU PEMBAYARAN',
      payment_method: params.paymentMethod,
      midtrans_status: 'pending',
      snap_token: params.snapToken,
      snap_redirect_url: params.snapRedirectUrl,
      va_number: params.vaNumber,
      qr_string: params.qrString,
      signature_verified: false,
      idempotency_key: params.idempotencyKey,
    })
    .select('*')
    .single();

  if (orderError || !orderData) {
    throw new Error(`Gagal menyimpan pesanan ke Supabase: ${orderError?.message || 'Unknown error'}`);
  }

  const mappedOrder = mapSupabaseCustomerOrder(orderData as SupabaseCustomerOrderRow);

  const { data: itemRows, error: itemsError } = await client
    .from('customer_order_items')
    .insert(
      params.items.map((item) => ({
        customer_order_id: mappedOrder.id,
        product_id: item.productId,
        product_name: item.productName,
        duration_label: item.durationLabel,
        duration_months: item.durationMonths,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        subtotal: item.subtotal,
      })),
    )
    .select('*');

  if (itemsError) {
    throw new Error(`Gagal menyimpan item pesanan ke Supabase: ${itemsError.message}`);
  }

  return {
    order: mappedOrder,
    items: ((itemRows || []) as SupabaseCustomerOrderItemRow[]).map(mapSupabaseCustomerOrderItem),
  };
}

export async function fetchCustomerOrderByNumberViaSupabase(orderNumber: string) {
  const client = getServerSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('customer_orders')
    .select('*')
    .eq('order_number', orderNumber)
    .limit(1);

  if (error || !data || data.length === 0) return null;
  const order = mapSupabaseCustomerOrder(data[0] as SupabaseCustomerOrderRow);

  const { data: itemRows } = await client
    .from('customer_order_items')
    .select('*')
    .eq('customer_order_id', order.id);

  return {
    order,
    items: ((itemRows || []) as SupabaseCustomerOrderItemRow[]).map(mapSupabaseCustomerOrderItem),
  };
}

export async function updateCustomerOrderTransactionViaSupabase(params: {
  orderId: number;
  paymentMethod: string;
  snapToken: string;
  snapRedirectUrl: string;
  vaNumber: string | null;
  qrString: string | null;
}) {
  const client = getServerSupabaseClient();
  if (!client) throw new Error('Supabase client tidak tersedia.');

  const { data, error } = await client
    .from('customer_orders')
    .update({
      payment_method: params.paymentMethod,
      snap_token: params.snapToken,
      snap_redirect_url: params.snapRedirectUrl,
      va_number: params.vaNumber,
      qr_string: params.qrString,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.orderId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Gagal memperbarui transaksi di Supabase: ${error?.message || 'Unknown error'}`);
  }

  return mapSupabaseCustomerOrder(data as SupabaseCustomerOrderRow);
}

export async function processVerifiedCustomerOrderPaymentViaSupabase(params: {
  orderNumber: string;
  transactionStatus: string;
  paymentType?: string;
  grossAmount: number;
  rawWebhookJson: string;
  signatureVerified: boolean;
  mappedStatus: string;
}) {
  const client = getServerSupabaseClient();
  if (!client) throw new Error('Supabase client tidak tersedia.');

  const existing = await fetchCustomerOrderByNumberViaSupabase(params.orderNumber);
  if (!existing) {
    throw new Error('Pesanan tidak ditemukan.');
  }
  if (existing.order.totalAmount !== params.grossAmount) {
    throw new Error('Nominal pembayaran tidak sesuai dengan total pesanan.');
  }
  if (existing.order.status === 'BERHASIL DIBAYAR') {
    return {
      alreadyProcessed: true,
      orderNumber: existing.order.orderNumber,
      orderStatus: existing.order.status,
      deliveryStatus: 'paid',
    };
  }

  const nowIso = new Date().toISOString();
  const isPaid = params.mappedStatus === 'BERHASIL DIBAYAR';

  const { error } = await client
    .from('customer_orders')
    .update({
      status: params.mappedStatus,
      midtrans_status: params.transactionStatus,
      payment_method: params.paymentType || existing.order.paymentMethod,
      signature_verified: params.signatureVerified,
      raw_webhook_json: params.rawWebhookJson,
      paid_at: isPaid ? nowIso : existing.order.paidAt,
      updated_at: nowIso,
    })
    .eq('id', existing.order.id);

  if (error) {
    throw new Error(`Gagal memperbarui status pembayaran di Supabase: ${error.message}`);
  }

  return {
    alreadyProcessed: false,
    orderNumber: existing.order.orderNumber,
    orderStatus: params.mappedStatus,
    deliveryStatus: isPaid ? 'paid' : 'pending',
  };
}
