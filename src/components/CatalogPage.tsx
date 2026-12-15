import { useMemo, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { matchesProductSearch } from '../lib/search.ts';
import { ProductCard } from './ProductCard.tsx';

export function CatalogPage() {
  const {
    categories,
    products,
    selectedCategorySlug,
    setSelectedCategorySlug,
    searchQuery,
    setSearchQuery,
    catalogLoading,
    catalogError,
    refreshCatalog,
  } = useStore();

  const [sortBy, setSortBy] = useState<'bestseller' | 'price_asc' | 'price_desc' | 'newest'>(
    'bestseller',
  );

  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const selectedCategory = categories.find((c) => c.slug === selectedCategorySlug);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (selectedCategorySlug !== 'all' && selectedCategory) {
        if (p.categoryId !== selectedCategory.id) {
          return false;
        }
      }
      const catName = categoryNameMap.get(p.categoryId) || '';
      return matchesProductSearch(p, catName, searchQuery);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') {
        const pa = a.basePrice > 0 ? a.basePrice : Number.MAX_SAFE_INTEGER;
        const pb = b.basePrice > 0 ? b.basePrice : Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      if (sortBy === 'price_desc') return b.basePrice - a.basePrice;
      if (sortBy === 'newest') return Number(b.isNew) - Number(a.isNew);
      return b.soldCount - a.soldCount;
    });
  }, [products, selectedCategorySlug, selectedCategory, searchQuery, sortBy, categoryNameMap]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E5E5E5] dark:border-zinc-800">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
            Katalog Produk Digital
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            Semua produk dilengkapi informasi jenis akun, masa aktif, garansi, dan status stok langsung.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari produk, kategori, durasi (7 Hari, 1 Bulan)..."
              className="w-full h-10 pl-10 pr-8 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-sm text-[#111111] dark:text-[#FFFFFF] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#1E45FB] transition-shadow"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#111111] dark:hover:text-[#FFFFFF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as 'bestseller' | 'price_asc' | 'price_desc' | 'newest',
              )
            }
            aria-label="Urutkan produk"
            className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB] transition-shadow"
          >
            <option value="bestseller">Terlaris</option>
            <option value="newest">Terbaru</option>
            <option value="price_asc">Harga Terendah</option>
            <option value="price_desc">Harga Tertinggi</option>
          </select>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setSelectedCategorySlug('all')}
          className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-[0.97] cursor-pointer ${
            selectedCategorySlug === 'all'
              ? 'bg-[#CDF22B] text-[#111111] shadow-[0_2px_10px_rgba(205,242,43,0.3)]'
              : 'bg-[#F4F4F4] dark:bg-[#1C1C1C] text-zinc-600 dark:text-zinc-300 hover:text-[#111111] dark:hover:text-[#FFFFFF] border border-[#E5E5E5] dark:border-zinc-800'
          }`}
        >
          Semua ({products.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCategorySlug(cat.slug)}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-[0.97] cursor-pointer ${
              selectedCategorySlug === cat.slug
                ? 'bg-[#CDF22B] text-[#111111] shadow-[0_2px_10px_rgba(205,242,43,0.3)]'
                : 'bg-[#F4F4F4] dark:bg-[#1C1C1C] text-zinc-600 dark:text-zinc-300 hover:text-[#111111] dark:hover:text-[#FFFFFF] border border-[#E5E5E5] dark:border-zinc-800'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Catalog Grid */}
      {catalogError ? (
        <div className="mt-10 p-8 rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/20 text-center">
          <p className="text-sm font-medium text-red-700 dark:text-red-300">{catalogError}</p>
          <button
            type="button"
            onClick={() => void refreshCatalog()}
            className="mt-4 px-4 py-2 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold inline-flex items-center gap-2 transition-all active:scale-[0.97] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Ulang Katalog
          </button>
        </div>
      ) : catalogLoading ? (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-72 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse"
            />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="mt-12 py-16 px-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] text-center">
          <p className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
            Produk tidak ditemukan
          </p>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            Coba ubah kata kunci pencarian atau pilih kategori lain.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategorySlug('all');
            }}
            className="mt-5 px-4 py-2 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              categoryName={categoryNameMap.get(product.categoryId) || 'Digital'}
            />
          ))}
        </div>
      )}
    </div>
  );
}
