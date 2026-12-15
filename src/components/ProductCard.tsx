import { useState } from 'react';
import { ArrowRight, Info, Layers } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { formatIDR } from '../lib/format.ts';
import { validateProductForWhatsApp } from '../lib/whatsapp.ts';
import type { Product } from '../types/store.ts';

export function ProductCard({
  product,
  categoryName,
}: {
  product: Product;
  categoryName: string;
}) {
  const { setDetailModalProduct, startDirectCheckout } = useStore();
  const [imgError, setImgError] = useState(false);

  const firstDuration = product.durations[0] || {
    label: product.packageLabel || '1 Bulan',
    months: 1,
    price: product.basePrice,
    skuSuffix: '',
  };

  const validation = validateProductForWhatsApp(product, firstDuration, 1);
  const isDraft = validation.reason === 'draft' || validation.reason === 'inactive';
  const isBuyable = validation.isPurchasable;

  const handleBuyNow = () => {
    if (!isBuyable) return;
    startDirectCheckout(product, firstDuration, 1);
  };

  return (
    <article
      data-product-slug={product.slug}
      className="group flex flex-col rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(30,69,251,0.1)] hover:border-[#1E45FB]/45 dark:hover:border-[#CDF22B]/50"
    >
      {/* Logo Aplikasi + Kategori + Status */}
      <button
        type="button"
        onClick={() => setDetailModalProduct(product)}
        className="w-full p-3.5 pb-3 bg-gradient-to-br from-[#1E45FB]/8 via-[#F4F4F4] to-[#CDF22B]/25 dark:from-[#1E45FB]/20 dark:via-[#141414] dark:to-[#CDF22B]/12 border-b border-[#E5E5E5] dark:border-zinc-800 flex items-start justify-between gap-2.5 text-left cursor-pointer"
      >
        <div className="w-14 h-14 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-2.5 flex items-center justify-center shadow-[0_2px_8px_rgba(17,17,17,0.05)] shrink-0">
          {!imgError && product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={`Logo ${product.name}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-contain rounded-lg transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <Layers className="w-6 h-6 text-[#1E45FB]" />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col items-end gap-1.5">
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
              isBuyable
                ? 'bg-[#CDF22B] text-[#111111]'
                : isDraft
                  ? 'bg-[#F4F4F4] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-[#E5E5E5] dark:border-zinc-700'
                  : 'bg-red-600 text-[#FFFFFF]'
            }`}
          >
            {isBuyable ? 'Tersedia' : validation.statusLabel}
          </span>
          <span className="text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B] truncate max-w-full text-right">
            {categoryName}
          </span>
        </div>
      </button>

      {/* Card Body */}
      <div className="p-3.5 flex-1 flex flex-col">
        <button
          type="button"
          onClick={() => setDetailModalProduct(product)}
          className="text-left cursor-pointer"
        >
          <h3 className="font-display text-sm font-extrabold text-[#111111] dark:text-[#FFFFFF] group-hover:text-[#1E45FB] dark:group-hover:text-[#CDF22B] transition-colors line-clamp-2 min-h-[40px]">
            {product.name}
          </h3>
        </button>

        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 min-h-[32px]">
          {product.shortDesc}
        </p>

        {/* Durasi & Garansi */}
        <div className="mt-3 pt-2.5 border-t border-[#E5E5E5] dark:border-zinc-800 space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center justify-between gap-2">
            <span>Durasi</span>
            <span className="font-semibold text-[#111111] dark:text-zinc-200 truncate">
              {validation.durationLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Paket</span>
            <span className="font-semibold text-[#111111] dark:text-zinc-200 truncate">
              {product.accountType || 'Paket Resmi'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Garansi</span>
            <span className="font-semibold text-[#111111] dark:text-zinc-200 truncate">
              {product.warrantyInfo}
            </span>
          </div>
        </div>

        {/* Harga, Status Stok, Beli Sekarang (menuju Checkout), & Lihat Detail */}
        <div className="mt-auto pt-3 border-t border-[#E5E5E5] dark:border-zinc-800 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            {validation.unitPrice > 0 ? (
              <div className="min-w-0">
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block leading-none">
                  Harga
                </span>
                <span className="font-mono text-sm font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                  {formatIDR(validation.unitPrice)}
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                Harga belum ditentukan
              </span>
            )}
            <span
              className={`font-mono text-[10px] tabular-nums font-semibold shrink-0 ${
                isBuyable
                  ? 'text-zinc-600 dark:text-zinc-300'
                  : isDraft
                    ? 'text-zinc-500 dark:text-zinc-400'
                    : 'text-red-600 dark:text-red-400'
              }`}
            >
              {isDraft
                ? 'Belum aktif'
                : isBuyable
                  ? product.deliveryType === 'manual'
                    ? 'Siap Order'
                    : `Stok ${validation.durationStock}`
                  : 'Stok 0'}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {isBuyable ? (
              <button
                type="button"
                onClick={handleBuyNow}
                aria-label={`Beli Sekarang ${product.name}`}
                className="w-full h-9 px-3 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(205,242,43,0.45)] text-[#111111] text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-[0.97] whitespace-nowrap cursor-pointer"
              >
                <span>Beli Sekarang</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled
                className={`w-full h-9 px-3 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-not-allowed ${
                  isDraft
                    ? 'bg-[#F4F4F4] dark:bg-zinc-800 border border-[#E5E5E5] dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                    : 'bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400'
                }`}
              >
                <span>{validation.statusLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDetailModalProduct(product)}
              className="w-full h-8 px-2.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4]/70 dark:bg-zinc-900/50 text-[11px] font-semibold text-[#111111] dark:text-zinc-200 hover:border-[#1E45FB] hover:text-[#1E45FB] dark:hover:border-[#CDF22B] dark:hover:text-[#CDF22B] inline-flex items-center justify-center gap-1 transition-all duration-200 active:scale-[0.97] cursor-pointer whitespace-nowrap"
            >
              <Info className="w-3 h-3 shrink-0" />
              <span>Lihat Detail</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
