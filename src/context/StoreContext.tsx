import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase } from '../lib/firebase.ts';
import { apiFetch, setInMemorySessionToken } from '../lib/api.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { validateProductForWhatsApp } from '../lib/whatsapp.ts';
import type {
  AuthUser,
  Category,
  PageRoute,
  Product,
  ProductDuration,
  SelectedCheckoutItem,
} from '../types/store.ts';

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
  user: AuthUser | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  signOutAll: () => Promise<void>;
  setAuthenticatedUser: (user: AuthUser, token?: string) => void;
  categories: Category[];
  products: Product[];
  settings: Record<string, string>;
  midtransMode: 'production' | 'sandbox' | 'simulation';
  midtransClientKey: string;
  supabaseConfigured: boolean;
  catalogLoading: boolean;
  catalogError: string | null;
  refreshCatalog: () => Promise<void>;
  checkoutItem: SelectedCheckoutItem | null;
  checkoutSessionKey: string;
  startDirectCheckout: (
    product: Product,
    selectedDuration?: ProductDuration | null,
    quantity?: number,
  ) => void;
  updateCheckoutQuantity: (qty: number) => void;
  clearCheckoutItem: () => void;
  pendingCheckoutOrderNumber: string | null;
  setPendingCheckoutOrderNumber: (orderNumber: string | null) => void;
  detailModalProduct: Product | null;
  setDetailModalProduct: (product: Product | null) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const CHECKOUT_STORAGE_KEY = 'mansyr_selected_checkout_v1';
const CHECKOUT_SESSION_KEY = 'mansyr_checkout_session_v1';
const THEME_STORAGE_KEY = 'mansyr_theme_v2';

function getOrCreateSessionKey(): string {
  try {
    const existing = sessionStorage.getItem(CHECKOUT_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,80}$/.test(existing)) {
      return existing;
    }
    const generated = `mansyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(CHECKOUT_SESSION_KEY, generated);
    return generated;
  } catch {
    return `mansyr_${Date.now().toString(36)}_fallback`;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [route, setRoute] = useState<PageRoute>('home');
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(null);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pendingCheckoutOrderNumber, setPendingCheckoutOrderNumber] = useState<string | null>(null);
  const [detailModalProduct, setDetailModalProduct] = useState<Product | null>(null);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [midtransMode, setMidtransMode] = useState<'production' | 'sandbox' | 'simulation'>(
    'simulation',
  );
  const [midtransClientKey, setMidtransClientKey] = useState<string>('');
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [checkoutSessionKey] = useState<string>(() => getOrCreateSessionKey());
  const [checkoutItem, setCheckoutItem] = useState<SelectedCheckoutItem | null>(() => {
    try {
      const raw = sessionStorage.getItem(CHECKOUT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SelectedCheckoutItem) : null;
    } catch {
      return null;
    }
  });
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

  useEffect(() => {
    try {
      if (checkoutItem) {
        sessionStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(checkoutItem));
      } else {
        sessionStorage.removeItem(CHECKOUT_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [checkoutItem]);

  // Clean up any legacy localStorage cart data
  useEffect(() => {
    try {
      localStorage.removeItem('mansyr_cart_items_v1');
      localStorage.removeItem('mansyr_cart_session_v1');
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

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const data = await apiFetch<{
        categories: Category[];
        products: Product[];
        settings: Record<string, string>;
        midtransMode: 'production' | 'sandbox' | 'simulation';
        midtransClientKey?: string;
      }>('/api/store/bootstrap', { cache: 'no-store' });

      const nextCategories = Array.isArray(data.categories) ? data.categories : [];
      const nextProducts = Array.isArray(data.products) ? data.products : [];
      setCategories(nextCategories);
      setProducts(nextProducts);
      setSettings(data.settings || {});
      setMidtransMode(data.midtransMode || 'simulation');
      setMidtransClientKey(data.midtransClientKey || '');

      // Keep selected checkout item synchronized with latest DB prices & availability
      setCheckoutItem((prev) => {
        if (!prev) return null;
        const dbProd = nextProducts.find((p) => p.id === prev.productId);
        if (!dbProd) return null;
        const dbDur =
          dbProd.durations.find(
            (d) => d.label === prev.durationLabel || d.months === prev.durationMonths,
          ) || dbProd.durations[0];
        const validation = validateProductForWhatsApp(dbProd, dbDur, prev.quantity);
        if (!validation.isPurchasable) {
          return null;
        }
        return {
          productId: dbProd.id,
          slug: dbProd.slug,
          name: dbProd.name,
          imageUrl: dbProd.imageUrl,
          durationLabel: validation.durationLabel,
          durationMonths: validation.durationMonths,
          unitPrice: validation.unitPrice,
          quantity: Math.max(1, Math.min(validation.maxQuantity, prev.quantity)),
          maxQuantity: validation.maxQuantity,
          warrantyInfo: dbProd.warrantyInfo,
          accountType: dbProd.accountType || 'Paket Resmi',
          deliveryType: dbProd.deliveryType,
        };
      });
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat katalog produk dari server. Periksa koneksi database dan coba lagi.',
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser }>('/api/auth/me', {
        requireAuth: true,
      });
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const data = await apiFetch<{ user: AuthUser }>('/api/auth/me', {
            requireAuth: true,
          });
          setUser(data.user);
        } catch {
          setUser(null);
        }
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const setAuthenticatedUser = useCallback((nextUser: AuthUser, token?: string) => {
    if (token) {
      setInMemorySessionToken(token);
    }
    setUser(nextUser);
  }, []);

  const signOutAll = useCallback(async () => {
    setInMemorySessionToken(null);
    await logOutFirebase().catch(() => undefined);
    setUser(null);
    setRoute('home');
    showToast('Anda telah keluar dari akun.', 'info');
  }, [showToast]);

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

  const startDirectCheckout = useCallback(
    (product: Product, selectedDuration?: ProductDuration | null, quantity = 1) => {
      const dbProd = products.find((p) => p.id === product.id) || product;
      const targetDuration =
        selectedDuration ||
        dbProd.durations[0] || {
          label: dbProd.packageLabel || '1 Bulan',
          months: 1,
          price: dbProd.basePrice,
          skuSuffix: '',
        };
      const validation = validateProductForWhatsApp(dbProd, targetDuration, quantity);

      if (!validation.isPurchasable) {
        showToast(
          `${dbProd.name} (${validation.statusLabel}) belum dapat dipesan.`,
          'error',
        );
        return;
      }

      const safeQty = Math.max(1, Math.min(validation.maxQuantity, Math.floor(quantity || 1)));
      setCheckoutItem({
        productId: dbProd.id,
        slug: dbProd.slug,
        name: dbProd.name,
        imageUrl: dbProd.imageUrl,
        durationLabel: validation.durationLabel,
        durationMonths: validation.durationMonths,
        unitPrice: validation.unitPrice,
        quantity: safeQty,
        maxQuantity: validation.maxQuantity,
        warrantyInfo: dbProd.warrantyInfo,
        accountType: dbProd.accountType || 'Paket Resmi',
        deliveryType: dbProd.deliveryType,
      });
      setDetailModalProduct(null);
      navigate('checkout');
    },
    [products, navigate, showToast],
  );

  const updateCheckoutQuantity = useCallback((qty: number) => {
    setCheckoutItem((prev) => {
      if (!prev) return null;
      const safe = Math.max(1, Math.min(prev.maxQuantity, Math.floor(Number(qty) || 1)));
      return { ...prev, quantity: safe };
    });
  }, []);

  const clearCheckoutItem = useCallback(() => {
    setCheckoutItem(null);
  }, []);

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
        user,
        authLoading,
        refreshUser,
        signOutAll,
        setAuthenticatedUser,
        categories,
        products,
        settings,
        midtransMode,
        midtransClientKey,
        supabaseConfigured: isSupabaseConfigured,
        catalogLoading,
        catalogError,
        refreshCatalog,
        checkoutItem,
        checkoutSessionKey,
        startDirectCheckout,
        updateCheckoutQuantity,
        clearCheckoutItem,
        pendingCheckoutOrderNumber,
        setPendingCheckoutOrderNumber,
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
