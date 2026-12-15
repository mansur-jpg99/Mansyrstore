import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Minus,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { formatIDR } from '../lib/format.ts';
import { validateProductForWhatsApp } from '../lib/whatsapp.ts';

export function ProductDetailPage() {
  const {
    products,
    categories,
    selectedProductSlug,
    navigate,
    startDirectCheckout,
    catalogLoading,
  } = useStore();

  const product = products.find((p) => p.slug === selectedProductSlug) || products[0];
  const category = product ? categories.find((c) => c.id === product.categoryId) : null;

  const [selectedMonths, setSelectedMonths] = useState<number>(1);
  const [quantity, setQuantity] = useState<number>(1);

  useEffect(() => {
    if (product?.durations?.length) {
      setSelectedMonths(product.durations[0].months);
      setQuantity(1);
    }
  }, [product?.id]);

  if (catalogLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <p className="text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
          Produk tidak ditemukan
        </p>
        <button
          type="button"
          onClick={() => navigate('catalog')}
          className="mt-4 px-5 py-2.5 rounded-xl bg-[#CDF22B] text-[#111111] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
        >
          Kembali ke Katalog
        </button>
      </div>
    );
  }

  const activeDuration =
    product.durations.find((d) => d.months === selectedMonths) || product.durations[0];

  const validation = validateProductForWhatsApp(product, activeDuration, quantity);
  const safeQuantity = Math.max(1, Math.min(validation.maxQuantity, quantity));

  const isDraft = validation.reason === 'draft' || validation.reason === 'inactive';
  const isAvailable = validation.isPurchasable;

  const updateQty = (next: number) => {
    if (!Number.isFinite(next)) {
      setQuantity(1);
      return;
    }
    setQuantity(Math.max(1, Math.min(validation.maxQuantity, Math.floor(next))));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <button
        type="button"
        onClick={() => navigate('catalog')}
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] mb-8 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Kembali ke Katalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Sticky Gallery Left */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-6">
          <div className="aspect-4/3 rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-zinc-800 bg-gradient-to-br from-[#1E45FB] via-[#1E45FB]/85 to-[#CDF22B]/80 p-10 flex items-center justify-center shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-3xl bg-[#FFFFFF] border-2 border-[#CDF22B] p-7 flex items-center justify-center shadow-2xl">
              <img
                src={product.imageUrl}
                alt={`Logo ${product.name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-2xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                <ShieldCheck className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                Informasi Garansi
              </div>
              <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {product.warrantyInfo}
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                <FileText className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                Syarat Penggunaan
              </div>
              <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {product.termsOfUse ||
                  'Gunakan akun sesuai batas perangkat resmi dan jangan mengubah kredensial utama apabila berlaku.'}
              </p>
            </div>
          </div>
        </div>

        {/* Contiguous Purchase Module Right */}
        <div className="lg:col-span-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-semibold text-[#1E45FB] dark:text-[#CDF22B]">
              {category?.name || 'Produk Digital'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{product.accountType || 'Paket Resmi'}</span>
            <span aria-hidden="true">·</span>
            <span>{validation.durationLabel}</span>
          </div>

          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
            {product.name}
          </h1>

          <div className="mt-4 flex items-baseline gap-3">
            {validation.unitPrice > 0 ? (
              <span className="font-mono text-3xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                {formatIDR(validation.unitPrice)}
              </span>
            ) : (
              <span className="text-lg font-bold text-zinc-500 dark:text-zinc-400">
                Harga belum ditentukan
              </span>
            )}
            {product.originalPrice &&
              product.originalPrice > validation.unitPrice &&
              validation.unitPrice > 0 && (
                <span className="font-mono text-sm line-through tabular-nums text-zinc-400">
                  {formatIDR(product.originalPrice)}
                </span>
              )}
          </div>

          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {product.description}
          </p>

          {/* Duration Selector */}
          <div className="mt-7 pt-6 border-t border-[#E5E5E5] dark:border-zinc-800">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                Durasi Langganan
              </span>
              <span
                className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded-md ${
                  isAvailable
                    ? 'bg-[#CDF22B] text-[#111111]'
                    : isDraft
                      ? 'bg-[#F4F4F4] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      : 'bg-red-600 text-[#FFFFFF]'
                }`}
              >
                {isAvailable
                  ? product.deliveryType === 'auto'
                    ? `Stok tersedia: ${validation.durationStock}`
                    : 'Tersedia'
                  : validation.statusLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {product.durations.map((dur) => {
                const durCheck = validateProductForWhatsApp(product, dur, 1);
                const selected = dur.months === activeDuration.months;
                return (
                  <button
                    key={dur.months}
                    type="button"
                    onClick={() => setSelectedMonths(dur.months)}
                    className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
                      selected
                        ? 'border-[#1E45FB] bg-[#1E45FB]/8 dark:border-[#CDF22B] dark:bg-[#CDF22B]/12 text-[#111111] dark:text-[#FFFFFF]'
                        : 'border-[#E5E5E5] dark:border-zinc-800 hover:border-[#1E45FB]/50 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">{dur.label}</span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[#1E45FB] dark:text-[#CDF22B]" />
                      )}
                    </div>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                      {durCheck.unitPrice > 0 ? formatIDR(durCheck.unitPrice) : 'Belum diatur'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity & Automatic Total Calculation */}
          <div className="mt-6 p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label
                htmlFor="pdp-quantity-input"
                className="text-sm font-bold text-[#111111] dark:text-zinc-200"
              >
                Jumlah Pembelian
              </label>
              <div className="inline-flex items-center rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] overflow-hidden">
                <button
                  type="button"
                  onClick={() => updateQty(safeQuantity - 1)}
                  disabled={safeQuantity <= 1}
                  aria-label="Kurangi jumlah pembelian"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="pdp-quantity-input"
                  type="number"
                  min={1}
                  max={validation.maxQuantity}
                  value={safeQuantity}
                  onChange={(e) => updateQty(Number(e.target.value))}
                  className="w-14 h-10 text-center font-mono text-sm font-extrabold tabular-nums bg-transparent text-[#111111] dark:text-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => updateQty(safeQuantity + 1)}
                  disabled={safeQuantity >= validation.maxQuantity}
                  aria-label="Tambah jumlah pembelian"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="sm:text-right">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                Total Harga ({safeQuantity} × {validation.unitPrice > 0 ? formatIDR(validation.unitPrice) : '-'})
              </span>
              <span className="font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
                {validation.totalPrice > 0 ? formatIDR(validation.totalPrice) : '-'}
              </span>
            </div>
          </div>

          {/* Primary Action: Beli Sekarang (Direct to Checkout) */}
          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            {isAvailable ? (
              <button
                type="button"
                onClick={() => startDirectCheckout(product, activeDuration, safeQuantity)}
                className="flex-1 h-12 px-6 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(205,242,43,0.4)] text-[#111111] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.97] whitespace-nowrap cursor-pointer"
              >
                <span>Beli Sekarang</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 h-12 px-6 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
              >
                <span>{validation.statusLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="h-12 px-6 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 hover:border-[#1E45FB] text-sm font-bold text-[#111111] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.97] whitespace-nowrap cursor-pointer"
            >
              <span>Kembali ke Katalog</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
