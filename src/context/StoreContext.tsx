import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { getCanonicalCatalog } from '../data/catalogSeed.ts';
import type { Category, PageRoute, Product } from '../types/store.ts';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface StoreContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  route: PageRoute;
  selectedProductSlug: string | null;
  selectedCategorySlug: string;
  setSelectedCategorySlug: (slug: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  navigate: (
    nextRoute: PageRoute,
    options?: { productSlug?: string; categorySlug?: string; sectionId?: string },
  ) => void;
  categories: Category[];
  products: Product[];
  settings: Record<string, string>;
  detailModalProduct: Product | null;
  setDetailModalProduct: (product: Product | null) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const THEME_STORAGE_KEY = 'mansyr_theme_v2';
const INITIAL_CATALOG = getCanonicalCatalog();

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [route, setRoute] = useState<PageRoute>('home');
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(null);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [detailModalProduct, setDetailModalProduct] = useState<Product | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  // Clean up any legacy cart or checkout storage
  useEffect(() => {
    try {
      localStorage.removeItem('mansyr_cart_items_v1');
      localStorage.removeItem('mansyr_cart_session_v1');
      sessionStorage.removeItem('mansyr_selected_checkout_v1');
      sessionStorage.removeItem('mansyr_checkout_session_v1');
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const navigate = useCallback(
    (
      nextRoute: PageRoute,
      options?: { productSlug?: string; categorySlug?: string; sectionId?: string },
    ) => {
      if (options?.productSlug) {
        setSelectedProductSlug(options.productSlug);
      }
      if (options?.categorySlug !== undefined) {
        setSelectedCategorySlug(options.categorySlug);
      }
      setRoute(nextRoute);
      if (options?.sectionId) {
        setTimeout(() => {
          document
            .getElementById(options.sectionId!)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [],
  );

  return (
    <StoreContext.Provider
      value={{
        theme,
        toggleTheme,
        route,
        selectedProductSlug,
        selectedCategorySlug,
        setSelectedCategorySlug,
        searchQuery,
        setSearchQuery,
        navigate,
        categories: INITIAL_CATALOG.categories,
        products: INITIAL_CATALOG.products,
        settings: INITIAL_CATALOG.settings,
        detailModalProduct,
        setDetailModalProduct,
        showToast,
      }}
    >
      {children}
      {/* Interactive Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-semibold shadow-lg border transition-all duration-200 ${
              toast.type === 'success'
                ? 'bg-[#CDF22B] text-[#111111] border-[#b7dc19]'
                : toast.type === 'error'
                  ? 'bg-red-600 text-white border-red-500'
                  : 'bg-[#1E45FB] text-white border-[#1838d4]'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
