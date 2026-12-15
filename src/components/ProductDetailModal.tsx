import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  FileText,
  Layers,
  Minus,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { formatIDR } from '../lib/format.ts';
import { validateProductForWhatsApp } from '../lib/whatsapp.ts';

export function ProductDetailModal() {
  const {
    detailModalProduct,
    setDetailModalProduct,
    categories,
    startDirectCheckout,
    navigate,
  } = useStore();

  const [selectedMonths, setSelectedMonths] = useState<number>(1);
  const [quantity, setQuantity] = useState<number>(1);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (detailModalProduct?.durations?.length) {
      setSelectedMonths(detailModalProduct.durations[0].months);
      setQuantity(1);
      setImgError(false);
    }
  }, [detailModalProduct?.id]);

  if (!detailModalProduct) return null;

  const product = detailModalProduct;
  const category = categories.find((c) => c.id === product.categoryId);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#111111]/75 backdrop-blur-sm"
        onClick={() => setDetailModalProduct(null)}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdp-modal-title"
        className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-2xl"
      >
        {/* Top Visual Header with Consistent White Rounded Logo Box */}
        <div className="relative p-6 bg-gradient-to-r from-[#1E45FB] to-[#1636d4] text-[#FFFFFF] overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 rounded-full bg-[#CDF22B]/90"
          />
          <button
            type="button"
            onClick={() => setDetailModalProduct(null)}
            aria-label="Tutup detail produk"
            className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-[#111111]/75 text-[#FFFFFF] hover:bg-[#111111] inline-flex items-center justify-center transition-all active:scale-[0.95] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-10">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border-2 border-[#CDF22B] p-3 flex items-center justify-center shadow-lg shrink-0">
                {!imgError && product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={`Logo ${product.name}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-contain rounded-xl"
                  />
                ) : (
                  <Layers className="w-8 h-8 text-[#1E45FB]" />
                )}
              </div>
              <div>
                <p className="text-xs text-[#CDF22B] font-bold">
                  {category?.name || 'Produk Digital'} · {product.accountType}
                </p>
                <h2
                  id="pdp-modal-title"
                  className="mt-1 font-display text-2xl font-extrabold text-[#FFFFFF]"
                >
                  {product.name}
                </h2>
              </div>
            </div>

            <span
              className={`self-start sm:self-center px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap ${
                isAvailable
                  ? 'bg-[#CDF22B] text-[#111111]'
                  : isDraft
                    ? 'bg-[#111111]/85 text-[#FFFFFF]'
                    : 'bg-red-600 text-[#FFFFFF]'
              }`}
            >
              {isAvailable
                ? product.deliveryType === 'manual'
                  ? 'Tersedia'
                  : `Tersedia (${validation.durationStock})`
                : validation.statusLabel}
            </span>
          </div>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5">
          {/* Harga & Durasi Ringkas */}
          <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-[#E5E5E5] dark:border-zinc-800">
            <div>
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                Harga Satuan
              </span>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                {validation.unitPrice > 0 ? (
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                    {formatIDR(validation.unitPrice)}
                  </span>
                ) : (
                  <span className="text-base font-bold text-zinc-500 dark:text-zinc-400">
                    Harga belum ditentukan
                  </span>
                )}
                {product.originalPrice &&
                  product.originalPrice > validation.unitPrice &&
                  validation.unitPrice > 0 && (
                    <span className="font-mono text-xs line-through tabular-nums text-zinc-400">
                      {formatIDR(product.originalPrice)}
                    </span>
                  )}
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                Durasi Langganan
              </span>
              <span className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                {validation.durationLabel}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
                Informasi Produk
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDetailModalProduct(null);
                  navigate('product', { productSlug: product.slug });
                }}
                className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Buka Halaman Penuh</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">
              {product.description}
            </p>
          </div>

          {/* Pilihan Paket / Durasi */}
          <div>
            <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400 mb-2.5">
              Pilihan Paket & Durasi
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {product.durations.map((dur) => {
                const durCheck = validateProductForWhatsApp(product, dur, 1);
                const selected = dur.months === activeDuration.months;
                return (
                  <button
                    key={`${dur.label}-${dur.months}`}
                    type="button"
                    onClick={() => setSelectedMonths(dur.months)}
                    className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
                      selected
                        ? 'border-[#1E45FB] bg-[#1E45FB]/8 dark:border-[#CDF22B] dark:bg-[#CDF22B]/12 text-[#111111] dark:text-[#FFFFFF]'
                        : 'border-[#E5E5E5] dark:border-zinc-800 hover:border-[#1E45FB]/50 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{dur.label}</span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[#1E45FB] dark:text-[#CDF22B]" />
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="font-mono text-sm font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                        {durCheck.unitPrice > 0 ? formatIDR(durCheck.unitPrice) : 'Belum diatur'}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          durCheck.isPurchasable
                            ? 'text-emerald-700 dark:text-[#CDF22B]'
                            : durCheck.reason === 'draft' || durCheck.reason === 'inactive'
                              ? 'text-zinc-500 dark:text-zinc-400'
                              : 'text-red-500 dark:text-red-400'
                        }`}
                      >
                        {durCheck.isPurchasable
                          ? product.deliveryType === 'manual'
                            ? 'Tersedia'
                            : `Stok ${durCheck.durationStock}`
                          : durCheck.statusLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pilihan Jumlah Pembelian & Perhitungan Total Harga Otomatis */}
          <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF]">
                Jumlah Pembelian
              </span>
              <div className="inline-flex items-center rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] overflow-hidden">
                <button
                  type="button"
                  onClick={() => updateQty(safeQuantity - 1)}
                  disabled={safeQuantity <= 1}
                  aria-label="Kurangi jumlah pembelian"
                  className="w-9 h-9 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={validation.maxQuantity}
                  value={safeQuantity}
                  onChange={(e) => updateQty(Number(e.target.value))}
                  aria-label="Jumlah pembelian"
                  className="w-12 h-9 text-center font-mono text-sm font-extrabold tabular-nums bg-transparent text-[#111111] dark:text-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => updateQty(safeQuantity + 1)}
                  disabled={safeQuantity >= validation.maxQuantity}
                  aria-label="Tambah jumlah pembelian"
                  className="w-9 h-9 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="sm:text-right">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                Total Harga ({safeQuantity} × {validation.unitPrice > 0 ? formatIDR(validation.unitPrice) : '-'})
              </span>
              <span className="font-mono text-xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
                {validation.totalPrice > 0 ? formatIDR(validation.totalPrice) : '-'}
              </span>
            </div>
          </div>

          {/* Garansi & Ketentuan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111]">
              <p className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1E45FB] dark:text-[#CDF22B]" />
                Informasi Garansi
              </p>
              <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                {product.warrantyInfo}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111]">
              <p className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#1E45FB] dark:text-[#CDF22B]" />
                Ketentuan Penggunaan
              </p>
              <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                {product.termsOfUse || 'Gunakan akun sesuai ketentuan paket yang dipilih.'}
              </p>
            </div>
          </div>

          {/* Actions: Beli Sekarang (Direct to Checkout) & Tutup */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-zinc-800 flex flex-col sm:flex-row gap-2.5">
            {isAvailable ? (
              <button
                type="button"
                onClick={() => startDirectCheckout(product, activeDuration, safeQuantity)}
                className="flex-1 h-11 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(205,242,43,0.4)] text-[#111111] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.97] whitespace-nowrap cursor-pointer"
              >
                <span>Beli Sekarang</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 h-11 px-5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
              >
                <span>{validation.statusLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDetailModalProduct(null)}
              className="h-11 px-5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 hover:border-[#1E45FB] text-xs sm:text-sm font-bold text-[#111111] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.97] whitespace-nowrap cursor-pointer"
            >
              <span>Tutup</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
