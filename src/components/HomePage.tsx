import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { formatIDR } from '../lib/format.ts';
import { matchesProductSearch } from '../lib/search.ts';
import { validateProductForWhatsApp } from '../lib/whatsapp.ts';
import type { Product } from '../types/store.ts';
import { ProductCard } from './ProductCard.tsx';

const FAQS = [
  {
    q: 'Bagaimana proses pemesanan produk digital di MansyrStoree?',
    a: 'Klik tombol Beli Sekarang pada produk pilihan Anda untuk masuk ke halaman Checkout, isi nama dan nomor WhatsApp pembeli, periksa ringkasan pesanan, lalu klik Bayar Sekarang untuk membayar otomatis via Midtrans Snap.',
  },
  {
    q: 'Metode pembayaran apa saja yang tersedia di MansyrStoree?',
    a: 'Pembayaran diproses otomatis melalui Midtrans Snap yang mendukung QRIS, e-Wallet (GoPay, ShopeePay), dan Virtual Account bank secara aman dan terverifikasi otomatis.',
  },
  {
    q: 'Apakah produk di MansyrStoree memiliki garansi?',
    a: 'Setiap produk menampilkan informasi garansi secara transparan sesuai masa aktif paket yang dipilih. Kendala akses dapat dilaporkan langsung ke kontak bantuan resmi kami.',
  },
];

export function HomePage() {
  const {
    categories,
    products,
    settings,
    selectedCategorySlug,
    setSelectedCategorySlug,
    searchQuery,
    setSearchQuery,
    setDetailModalProduct,
    startDirectCheckout,
    catalogLoading,
    catalogError,
    refreshCatalog,
  } = useStore();

  const [heroIndex, setHeroIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const isProductAvailable = (p: Product) =>
    validateProductForWhatsApp(p, p.durations[0], 1).isPurchasable;

  const heroSlides: Product[] = useMemo(() => {
    if (products.length === 0) return [];
    const availableFirst = [
      ...products.filter((p) => isProductAvailable(p)),
      ...products.filter((p) => !isProductAvailable(p)),
    ];
    return availableFirst.slice(0, Math.min(5, availableFirst.length));
  }, [products]);

  useEffect(() => {
    if (heroIndex >= heroSlides.length && heroSlides.length > 0) {
      setHeroIndex(0);
    }
  }, [heroIndex, heroSlides.length]);

  useEffect(() => {
    if (paused || heroSlides.length <= 1) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [paused, heroSlides.length]);

  const activeHero = heroSlides[heroIndex] || null;
  const activeHeroValidation = activeHero
    ? validateProductForWhatsApp(activeHero, activeHero.durations[0], 1)
    : null;
  const nextHero =
    heroSlides.length > 1
      ? heroSlides[(heroIndex + 1) % heroSlides.length]
      : activeHero;

  const selectedCategory = categories.find((c) => c.slug === selectedCategorySlug);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategorySlug !== 'all' && selectedCategory) {
        if (p.categoryId !== selectedCategory.id) return false;
      }
      const catName = categoryNameMap.get(p.categoryId) || '';
      return matchesProductSearch(p, catName, searchQuery);
    });
  }, [products, selectedCategorySlug, selectedCategory, searchQuery, categoryNameMap]);

  return (
    <div className="pb-16">
      {/* Top Announcement */}
      {settings['announcement_text'] && (
        <div className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#1C1C1C] py-2 px-4 text-center text-xs font-medium text-[#111111] dark:text-zinc-200">
          {settings['announcement_text']}
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* HERO SECTION: Lime Green + Electric Blue Featured Banner & White Recommendation Card */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 h-[320px] sm:h-[360px] rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
            <div className="lg:col-span-4 h-[320px] sm:h-[360px] rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
          </div>
        ) : activeHero ? (
          <section
            aria-label="Produk Unggulan"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
          >
            {/* Left: Main Featured Banner (Electric Blue + Lime Green Geometric Combination) */}
            <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-[#1E45FB]/20 bg-[#1E45FB] min-h-[320px] sm:min-h-[360px] flex flex-col justify-between p-6 sm:p-8 shadow-[0_12px_32px_rgba(30,69,251,0.16)]">
              {/* Geometric Decorative Elements (Lime & Deep Blue shapes) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-14 -top-14 w-64 h-64 rounded-full bg-[#CDF22B] opacity-90"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-24 -bottom-16 w-44 h-44 rounded-3xl rotate-12 bg-[#111111]/20"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-10 bottom-8 w-24 h-24 rounded-2xl -rotate-6 border-4 border-[#CDF22B]/70"
              />

              {/* Official Product Logo Box Framed on Right */}
              <div className="hidden sm:flex items-center justify-center absolute right-7 top-1/2 -translate-y-1/2 w-44 h-44 rounded-2xl border-2 border-[#CDF22B] shadow-xl bg-[#FFFFFF] p-6">
                <img
                  src={activeHero.imageUrl}
                  alt={`Logo ${activeHero.name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain transition-transform duration-500 hover:scale-105"
                />
              </div>

              {/* Top row: Category & Carousel Arrows */}
              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-md bg-[#CDF22B] text-[#111111] font-bold">
                    {categoryNameMap.get(activeHero.categoryId) || 'Unggulan'}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      isProductAvailable(activeHero)
                        ? 'bg-[#111111]/85 text-[#CDF22B]'
                        : activeHero.status === 'draft' || activeHero.basePrice <= 0
                          ? 'bg-[#111111]/85 text-white'
                          : 'bg-red-600 text-white'
                    }`}
                  >
                    {isProductAvailable(activeHero)
                      ? activeHero.deliveryType === 'manual'
                        ? 'Tersedia'
                        : `Tersedia (${activeHero.totalStock})`
                      : activeHero.status === 'draft' || activeHero.basePrice <= 0
                        ? 'Draft · Belum Tersedia'
                        : 'Habis'}
                  </span>
                </div>

                {heroSlides.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setHeroIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
                      }
                      aria-label="Produk sebelumnya"
                      className="w-8 h-8 rounded-lg bg-[#111111]/80 hover:bg-[#111111] text-white inline-flex items-center justify-center transition-all duration-150 active:scale-[0.94] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHeroIndex((prev) => (prev + 1) % heroSlides.length)}
                      aria-label="Produk berikutnya"
                      className="w-8 h-8 rounded-lg bg-[#111111]/80 hover:bg-[#111111] text-white inline-flex items-center justify-center transition-all duration-150 active:scale-[0.94] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Center: Bold Title, Short Desc & Metadata */}
              <div className="relative z-10 my-5 max-w-lg sm:pr-4">
                <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight text-balance">
                  {activeHero.name}
                </h1>
                <p className="mt-2.5 text-sm sm:text-base text-white/90 leading-relaxed line-clamp-2">
                  {activeHero.shortDesc}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                  <span>
                    Jenis Akun:{' '}
                    <strong className="text-white font-bold">
                      {activeHero.accountType || 'Private'}
                    </strong>
                  </span>
                  <span>
                    Paket:{' '}
                    <strong className="text-white font-bold">
                      {activeHero.packageLabel || activeHero.durations[0]?.label}
                    </strong>
                  </span>
                  <span>
                    Garansi:{' '}
                    <strong className="text-[#CDF22B] font-bold">
                      {activeHero.warrantyInfo}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Bottom: High-Contrast Price, Lime CTA Button & Indicators */}
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="px-3.5 py-1.5 rounded-xl bg-[#111111]/85">
                    <p className="text-[10px] font-medium text-white/75">Harga Mulai</p>
                    {(activeHero.durations[0]?.price ?? activeHero.basePrice) > 0 ? (
                      <p className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-[#CDF22B]">
                        {formatIDR(activeHero.durations[0]?.price ?? activeHero.basePrice)}
                      </p>
                    ) : (
                      <p className="text-sm sm:text-base font-bold text-[#CDF22B]">
                        Belum ditentukan
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 sm:ml-2">
                    {activeHeroValidation?.isPurchasable ? (
                      <button
                        type="button"
                        onClick={() =>
                          startDirectCheckout(activeHero, activeHero.durations[0], 1)
                        }
                        className="h-11 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(205,242,43,0.4)] text-[#111111] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all duration-200 active:scale-[0.97] shadow-sm whitespace-nowrap cursor-pointer"
                      >
                        <span>Beli Sekarang</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="h-11 px-5 rounded-xl bg-white/20 text-white/75 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-not-allowed whitespace-nowrap"
                      >
                        <span>
                          {activeHero.status === 'draft' || activeHero.basePrice <= 0
                            ? 'Belum Tersedia'
                            : 'Stok Habis'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailModalProduct(activeHero)}
                      className="h-11 px-4 rounded-xl border border-white/30 bg-[#111111]/30 hover:bg-[#111111]/60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap"
                    >
                      <Info className="w-4 h-4" />
                      Lihat Deskripsi Lengkap
                    </button>
                  </div>
                </div>

                {/* Carousel Indicators */}
                {heroSlides.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {heroSlides.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setHeroIndex(idx)}
                        aria-label={`Tampilkan ${slide.name}`}
                        className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                          idx === heroIndex
                            ? 'w-7 bg-[#CDF22B]'
                            : 'w-2 bg-white/40 hover:bg-white/75'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Kartu Rekomendasi Produk Berikutnya */}
            {nextHero && (
              <div className="lg:col-span-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] p-5 flex flex-col justify-between shadow-[0_2px_10px_rgba(17,17,17,0.04)] transition-all duration-200">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-zinc-800">
                    <span className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF]">
                      Rekomendasi Berikutnya
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        isProductAvailable(nextHero)
                          ? 'bg-[#CDF22B] text-[#111111]'
                          : nextHero.status === 'draft' || nextHero.basePrice <= 0
                            ? 'bg-[#F4F4F4] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                            : 'bg-red-500/15 text-red-600 dark:text-red-400'
                      }`}
                    >
                      {isProductAvailable(nextHero)
                        ? 'Tersedia'
                        : nextHero.status === 'draft' || nextHero.basePrice <= 0
                          ? 'Draft'
                          : 'Habis'}
                    </span>
                  </div>

                  <div className="mt-4 flex gap-3.5 items-start">
                    <div className="w-20 h-20 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-3 flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(17,17,17,0.05)]">
                      <img
                        src={nextHero.imageUrl}
                        alt={`Logo ${nextHero.name}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                        {categoryNameMap.get(nextHero.categoryId) || 'Digital'}
                      </p>
                      <h2 className="mt-0.5 font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF] line-clamp-1">
                        {nextHero.name}
                      </h2>
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        {nextHero.shortDesc}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#E5E5E5] dark:border-zinc-800 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-zinc-500 dark:text-zinc-400 block">Durasi</span>
                      <span className="font-bold text-[#111111] dark:text-white">
                        {nextHero.packageLabel || nextHero.durations[0]?.label}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 dark:text-zinc-400 block">Garansi</span>
                      <span className="font-bold text-[#111111] dark:text-white">
                        {nextHero.warrantyInfo}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E5E5E5] dark:border-zinc-800 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                      {nextHero.accountType || 'Paket Resmi'}
                    </span>
                    {(nextHero.durations[0]?.price ?? nextHero.basePrice) > 0 ? (
                      <span className="font-mono text-lg font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                        {formatIDR(nextHero.durations[0]?.price ?? nextHero.basePrice)}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Harga belum ditentukan
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailModalProduct(nextHero)}
                      className="h-9 px-3 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 text-xs font-semibold text-[#111111] dark:text-zinc-200 hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 transition-all duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      Detail
                    </button>
                    <button
                      type="button"
                      onClick={() => setHeroIndex((prev) => (prev + 1) % heroSlides.length)}
                      className="h-9 px-3.5 rounded-lg bg-[#1E45FB] hover:bg-[#1636d4] text-[#FFFFFF] text-xs font-bold transition-all duration-150 active:scale-[0.97] cursor-pointer"
                    >
                      Lihat Banner
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        ) : null}

        {/* CATEGORIES & SEARCH BAR */}
        <section
          aria-label="Filter Kategori dan Pencarian"
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 pb-4 border-b border-[#E5E5E5] dark:border-zinc-800"
        >
          {/* Horizontal Category Menu (Active = Lime Green, Inactive = Soft Gray) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategorySlug('all')}
              className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                selectedCategorySlug === 'all'
                  ? 'bg-[#CDF22B] text-[#111111]'
                  : 'bg-[#F4F4F4] dark:bg-[#1C1C1C] text-[#111111]/75 dark:text-zinc-300 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] border border-[#E5E5E5] dark:border-zinc-800'
              }`}
            >
              Semua
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategorySlug(cat.slug)}
                className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                  selectedCategorySlug === cat.slug
                    ? 'bg-[#CDF22B] text-[#111111]'
                    : 'bg-[#F4F4F4] dark:bg-[#1C1C1C] text-[#111111]/75 dark:text-zinc-300 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] border border-[#E5E5E5] dark:border-zinc-800'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Search Bar on Right */}
          <div className="relative w-full md:w-80 shrink-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari Netflix, ChatGPT, Canva..."
              aria-label="Cari produk digital"
              className="w-full h-10 pl-10 pr-8 rounded-lg border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs sm:text-sm text-[#111111] dark:text-[#FFFFFF] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus kata kunci"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#111111] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* 6-COLUMN CATALOG GRID */}
        <section aria-label="Katalog Produk Digital">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                Katalog Produk Digital
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                {catalogError
                  ? 'Koneksi katalog gagal · Gunakan tombol Muat Ulang Katalog di bawah'
                  : catalogLoading
                    ? 'Memuat daftar produk digital...'
                    : `Menampilkan ${filteredProducts.length} produk · Pengiriman otomatis setelah pembayaran`}
              </p>
            </div>
          </div>

          {catalogError ? (
            <div className="p-8 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 text-center">
              <p className="text-sm font-semibold text-red-600 dark:text-red-400">{catalogError}</p>
              <button
                type="button"
                disabled={catalogLoading}
                onClick={() => void refreshCatalog()}
                className="mt-4 px-4 py-2 rounded-lg bg-[#CDF22B] hover:bg-[#d8f64f] disabled:opacity-60 text-[#111111] text-xs font-bold inline-flex items-center gap-2 active:scale-[0.97] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} />
                {catalogLoading ? 'Memuat Ulang...' : 'Muat Ulang Katalog'}
              </button>
            </div>
          ) : catalogLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-72 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-center">
              <p className="font-display text-base font-bold text-[#111111] dark:text-[#FFFFFF]">
                Produk tidak ditemukan
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Coba kata kunci lain atau tampilkan semua kategori.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategorySlug('all');
                }}
                className="mt-4 px-4 py-2 rounded-lg bg-[#CDF22B] text-[#111111] text-xs font-bold active:scale-[0.97] cursor-pointer"
              >
                Tampilkan Semua Produk
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {filteredProducts.map((prod) => (
                <ProductCard
                  key={prod.id}
                  product={prod}
                  categoryName={categoryNameMap.get(prod.categoryId) || 'Digital'}
                />
              ))}
            </div>
          )}
        </section>

        {/* Compact Cara Kerja & FAQ */}
        <section
          id="cara-kerja"
          className="pt-8 border-t border-[#E5E5E5] dark:border-zinc-800 grid grid-cols-1 lg:grid-cols-12 gap-8"
        >
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-display text-lg font-extrabold text-[#111111] dark:text-[#FFFFFF]">
              Cara Kerja Otomatis
            </h2>
            <div className="space-y-2.5">
              <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C]">
                <p className="font-mono text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                  01 · PILIH PRODUK & BELI SEKARANG
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Pilih produk tersedia dan klik Beli Sekarang untuk masuk langsung ke halaman Checkout.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C]">
                <p className="font-mono text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                  02 · ISI DATA & PERIKSA RINGKASAN
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Lengkapi nama dan nomor WhatsApp pembeli, atur jumlah, lalu periksa ringkasan pesanan Anda.
                </p>
              </div>
              <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C]">
                <p className="font-mono text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                  03 · BAYAR OTOMATIS VIA MIDTRANS
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Klik Bayar Sekarang untuk membuka Midtrans Snap, lalu sistem memverifikasi pembayaran Anda secara otomatis.
                </p>
              </div>
            </div>
          </div>

          <div id="faq" className="lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold text-[#111111] dark:text-[#FFFFFF] mb-3">
              Pertanyaan Umum (FAQ)
            </h2>
            <div className="rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] divide-y divide-[#E5E5E5] dark:divide-zinc-800">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="px-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-xs sm:text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-3.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
