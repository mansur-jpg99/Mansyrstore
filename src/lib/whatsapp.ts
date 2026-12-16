import type { Product, ProductDuration } from '../types/store.ts';

export const OFFICIAL_WHATSAPP_NUMBER = '6281459141989';
export const OFFICIAL_WHATSAPP_DISPLAY = '+62 814-5914-1989';
export const OFFICIAL_WHATSAPP_BASE_URL = `https://wa.me/${OFFICIAL_WHATSAPP_NUMBER}`;

export type PurchaseBlockReason =
  | 'ok'
  | 'inactive'
  | 'draft'
  | 'out_of_stock'
  | 'no_price'
  | 'invalid_quantity';

export interface ProductPurchaseValidation {
  isPurchasable: boolean;
  reason: PurchaseBlockReason;
  statusLabel: string;
  unitPrice: number;
  durationLabel: string;
  durationMonths: number;
  durationStock: number;
  quantity: number;
  totalPrice: number;
  maxQuantity: number;
}

export function formatWhatsAppIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rp${safe.toLocaleString('id-ID')}`;
}

export function validateProductForWhatsApp(
  product: Product | null | undefined,
  selectedDuration?: ProductDuration | null,
  rawQuantity = 1,
): ProductPurchaseValidation {
  if (!product) {
    return {
      isPurchasable: false,
      reason: 'inactive',
      statusLabel: 'Produk Tidak Tersedia',
      unitPrice: 0,
      durationLabel: '',
      durationMonths: 1,
      durationStock: 0,
      quantity: 1,
      totalPrice: 0,
      maxQuantity: 1,
    };
  }

  const activeDuration: ProductDuration = selectedDuration ||
    product.durations?.[0] || {
      label: product.packageLabel || '1 Bulan',
      months: 1,
      price: product.basePrice,
      skuSuffix: '',
    };

  const durationLabel = activeDuration.label || product.packageLabel || '1 Bulan';
  const durationMonths = activeDuration.months || 1;
  const rawPrice = Number(activeDuration.price ?? product.basePrice ?? 0);
  const unitPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0;
  const durationStock =
    product.stockByDuration?.[durationMonths] ?? product.totalStock ?? 99;

  const isAuto = product.deliveryType === 'auto';
  const maxQuantity = isAuto && durationStock > 0 ? Math.min(20, durationStock) : 20;

  const parsedQty = Number.isFinite(rawQuantity) ? Math.floor(rawQuantity) : 0;
  const quantity = parsedQty >= 1 ? parsedQty : 0;
  const totalPrice = unitPrice > 0 && quantity >= 1 ? unitPrice * quantity : 0;

  if (!product.isActive) {
    return {
      isPurchasable: false,
      reason: 'inactive',
      statusLabel: 'Produk Nonaktif',
      unitPrice,
      durationLabel,
      durationMonths,
      durationStock,
      quantity: Math.max(1, quantity),
      totalPrice: unitPrice * Math.max(1, quantity),
      maxQuantity,
    };
  }

  if (product.status === 'draft' || product.status === 'archived') {
    return {
      isPurchasable: false,
      reason: 'draft',
      statusLabel: 'Draft',
      unitPrice,
      durationLabel,
      durationMonths,
      durationStock,
      quantity: Math.max(1, quantity),
      totalPrice: unitPrice * Math.max(1, quantity),
      maxQuantity,
    };
  }

  if (product.status === 'out_of_stock' || product.status !== 'available') {
    return {
      isPurchasable: false,
      reason: 'out_of_stock',
      statusLabel: 'Habis',
      unitPrice,
      durationLabel,
      durationMonths,
      durationStock,
      quantity: Math.max(1, quantity),
      totalPrice: unitPrice * Math.max(1, quantity),
      maxQuantity,
    };
  }

  if (unitPrice <= 0) {
    return {
      isPurchasable: false,
      reason: 'no_price',
      statusLabel: 'Harga Belum Tersedia',
      unitPrice: 0,
      durationLabel,
      durationMonths,
      durationStock,
      quantity: Math.max(1, quantity),
      totalPrice: 0,
      maxQuantity,
    };
  }

  if (isAuto && durationStock <= 0) {
    return {
      isPurchasable: false,
      reason: 'out_of_stock',
      statusLabel: 'Stok Habis',
      unitPrice,
      durationLabel,
      durationMonths,
      durationStock: 0,
      quantity: Math.max(1, quantity),
      totalPrice: unitPrice * Math.max(1, quantity),
      maxQuantity: 1,
    };
  }

  if (quantity < 1) {
    return {
      isPurchasable: false,
      reason: 'invalid_quantity',
      statusLabel: 'Minimal 1',
      unitPrice,
      durationLabel,
      durationMonths,
      durationStock,
      quantity: 0,
      totalPrice: 0,
      maxQuantity,
    };
  }

  return {
    isPurchasable: true,
    reason: 'ok',
    statusLabel: 'Tersedia',
    unitPrice,
    durationLabel,
    durationMonths,
    durationStock,
    quantity,
    totalPrice,
    maxQuantity,
  };
}

export function buildProductPurchaseUrl(
  product: Product,
  selectedDuration?: ProductDuration | null,
  rawQuantity = 1,
): string {
  if (product.purchaseUrl && /^https?:\/\//i.test(product.purchaseUrl.trim())) {
    return product.purchaseUrl.trim();
  }

  const validation = validateProductForWhatsApp(product, selectedDuration, rawQuantity);
  const lines = [
    'Halo MansyrStoree,',
    '',
    'Saya tertarik untuk membeli produk berikut:',
    `• Produk: ${product.name}`,
    `• Paket: ${product.accountType || 'Paket Resmi'}`,
    `• Durasi: ${validation.durationLabel}`,
    `• Jumlah: ${validation.quantity}`,
    `• Harga Satuan: ${formatWhatsAppIDR(validation.unitPrice)}`,
    `• Total Estimasi: ${formatWhatsAppIDR(validation.totalPrice)}`,
    '',
    'Mohon informasi tautan/detail pembelian lebih lanjut. Terima kasih.',
  ];

  return `${OFFICIAL_WHATSAPP_BASE_URL}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildWhatsAppChatAdminUrl(
  product?: Product | null,
  durationLabel?: string,
): string {
  const message = product
    ? [
        'Halo Tim Bantuan MansyrStoree,',
        '',
        `Saya membutuhkan informasi terkait produk ${product.name}${durationLabel ? ` (${durationLabel})` : ''}.`,
        '',
        'Terima kasih.',
      ].join('\n')
    : [
        'Halo Tim Bantuan MansyrStoree,',
        '',
        'Saya ingin bertanya mengenai katalog produk dan informasi pembelian di MansyrStoree.',
        '',
        'Terima kasih.',
      ].join('\n');

  return `${OFFICIAL_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}
