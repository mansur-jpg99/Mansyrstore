import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  FolderKanban,
  ImagePlus,
  KeyRound,
  Package,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { OFFICIAL_BRAND_LOGOS } from '../lib/brandLogos.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import {
  formatDateID,
  formatIDR,
  translateOrderStatus,
  translatePaymentMethod,
} from '../lib/format.ts';
import type {
  AdminLogRecord,
  AuthUser,
  Category,
  CustomerOrderRecord,
  InventoryRecord,
  OrderRecord,
  Product,
  ProductDuration,
  ProductStatus,
  VoucherRecord,
} from '../types/store.ts';
import { BrandMark } from './BrandMark.tsx';

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'orders'
  | 'vouchers'
  | 'users'
  | 'settings';

interface AdminUserRow {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  emailVerified: boolean;
  createdAt: string;
}

interface SalesBucket {
  label: string;
  revenue: number;
  orders: number;
}

interface AdminOverviewData {
  stats: {
    totalRevenue: number;
    totalTransactions: number;
    paidTransactions: number;
    totalUnitsSold: number;
    totalCustomers: number;
    activeProducts: number;
    availableStockCount: number;
    availableProductsCount: number;
    outOfStockProductsCount: number;
    bestsellerName: string;
    bestsellerSold: number;
  };
  dailySales: SalesBucket[];
  monthlySales: SalesBucket[];
  orders: OrderRecord[];
  customerOrders?: CustomerOrderRecord[];
  users: AdminUserRow[];
  products: Product[];
  archivedProducts?: Product[];
  categories: Category[];
  vouchers: VoucherRecord[];
  inventory: InventoryRecord[];
  logs: AdminLogRecord[];
  settings: Record<string, string>;
}

async function compressImageToDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file SVG.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
        resolve(canvas.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function SalesBarChart({
  title,
  subtitle,
  buckets,
}: {
  title: string;
  subtitle: string;
  buckets: SalesBucket[];
}) {
  const maxRevenue = Math.max(1, ...buckets.map((b) => b.revenue));

  return (
    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
      <div className="flex items-start justify-between gap-2 mb-5">
        <div>
          <h3 className="font-display text-sm font-extrabold text-[#111111] dark:text-[#FFFFFF]">
            {title}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
        <span className="font-mono text-xs font-extrabold text-[#1E45FB] dark:text-[#CDF22B] tabular-nums">
          {formatIDR(buckets.reduce((s, b) => s + b.revenue, 0))}
        </span>
      </div>

      <div className="h-44 flex items-end gap-2 sm:gap-3 pt-4">
        {buckets.map((bucket) => {
          const pct = bucket.revenue > 0 ? Math.max(8, Math.round((bucket.revenue / maxRevenue) * 100)) : 4;
          return (
            <div
              key={bucket.label}
              className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group min-w-0"
            >
              <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity truncate max-w-full">
                {bucket.orders} trx
              </span>
              <div className="w-full flex-1 flex items-end">
                <div
                  title={`${bucket.label}: ${formatIDR(bucket.revenue)} (${bucket.orders} transaksi)`}
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t-md transition-all ${
                    bucket.revenue > 0
                      ? 'bg-[#1E45FB] group-hover:bg-[#CDF22B]'
                      : 'bg-[#F4F4F4] dark:bg-zinc-800'
                  }`}
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate max-w-full">
                {bucket.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const { user, refreshUser, setAuthenticatedUser, navigate, refreshCatalog, showToast } =
    useStore();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [data, setData] = useState<AdminOverviewData | null>(null);

  // Add/Edit Product Form State
  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingProdId, setEditingProdId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState<number>(1);
  const [prodPrice, setProdPrice] = useState<string>('0');
  const [prodPackageLabel, setProdPackageLabel] = useState('1 Bulan');
  const [prodAccountType, setProdAccountType] = useState('Paket Resmi');
  const [prodWarranty, setProdWarranty] = useState('Ditetapkan admin saat aktif');
  const [prodShortDesc, setProdShortDesc] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodTerms, setProdTerms] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('/logos/chatgpt.svg');
  const [prodDelivery, setProdDelivery] = useState<'auto' | 'manual'>('auto');
  const [prodStatus, setProdStatus] = useState<ProductStatus>('draft');
  const [prodDurations, setProdDurations] = useState<ProductDuration[]>([
    { label: '1 Bulan', months: 1, price: 0, skuSuffix: '1M' },
  ]);
  const [prodBestseller, setProdBestseller] = useState(false);
  const [prodIsNew, setProdIsNew] = useState(true);
  const [showLogoLibrary, setShowLogoLibrary] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Price edit inline, stock edit inline, search & status filter, delete confirm state
  const [editingPriceId, setEditingPriceId] = useState<number | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState<string>('');
  const [editingStockId, setEditingStockId] = useState<number | null>(null);
  const [editingStockValue, setEditingStockValue] = useState<string>('');
  const [prodSearch, setProdSearch] = useState('');
  const [prodStatusFilter, setProdStatusFilter] = useState<'all' | ProductStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Add Category Form State
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Add Inventory Bulk Form State
  const [invProdId, setInvProdId] = useState<number>(1);
  const [invDurationMonths, setInvDurationMonths] = useState<number>(1);
  const [invPayloadsText, setInvPayloadsText] = useState('');

  // Add Voucher Form State
  const [vCode, setVCode] = useState('');
  const [vType, setVType] = useState<'percent' | 'fixed'>('percent');
  const [vValue, setVValue] = useState('15');
  const [vMinPurchase, setVMinPurchase] = useState('10000');
  const [vDesc, setVDesc] = useState('');

  // Manual Delivery State
  const [manualDeliverTarget, setManualDeliverTarget] = useState<{
    orderNumber: string;
    itemId: number;
    productName: string;
  } | null>(null);
  const [manualCredentials, setManualCredentials] = useState('');

  // Website Settings State
  const [siteForm, setSiteForm] = useState<Record<string, string>>({});

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverviewData>('/api/admin/overview', {
        requireAuth: true,
      });
      setData(res);
      setSiteForm(res.settings);
      if (res.categories.length > 0 && !editingProdId) setProdCatId(res.categories[0].id);
      if (res.products.length > 0) setInvProdId(res.products[0].id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data analitik.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch<{ hasAdmin: boolean }>('/api/auth/admin-status')
      .then((res) => setHasAdmin(res.hasAdmin))
      .catch(() => undefined);
  }, [user?.id]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadOverview();
    }
  }, [user?.id, user?.role]);

  const handleQuickGoogle = async () => {
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const json = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !json.user) throw new Error(json.error || 'Gagal masuk.');
      setAuthenticatedUser(json.user);
      showToast(`Selamat datang, ${json.user.name}!`, 'success');
    } catch {
      navigate('auth');
    }
  };

  const handleClaimInitialAdmin = async () => {
    try {
      await apiFetch('/api/auth/claim-admin', {
        method: 'POST',
        requireAuth: true,
      });
      await refreshUser();
      setHasAdmin(true);
      showToast('Akses Administrator berhasil diaktifkan!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengklaim akses admin.', 'error');
    }
  };

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="p-8 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_6px_28px_rgba(17,17,17,0.06)]">
          <ShieldCheck className="w-10 h-10 text-[#1E45FB] dark:text-[#CDF22B] mx-auto mb-3" />
          <h1 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
            Analitik & Konsol Administrator
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {!user
              ? 'Masuk dengan akun administrator Google untuk melihat statistik penjualan dan mengelola katalog produk.'
              : !hasAdmin
                ? 'Belum ada akun administrator utama yang terdaftar. Anda dapat mengaktifkan akses admin untuk akun Anda sekarang.'
                : 'Halaman ini terbatas untuk akun dengan peran administrator.'}
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleQuickGoogle()}
                  className="px-5 py-2.5 rounded-xl bg-[#1E45FB] hover:bg-[#1638d8] text-[#FFFFFF] text-sm font-bold transition-all active:scale-[0.97] shadow-[0_4px_14px_rgba(30,69,251,0.22)] cursor-pointer"
                >
                  Masuk Google
                </button>
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="px-5 py-2.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] hover:border-[#1E45FB] hover:text-[#1E45FB] text-[#111111] dark:text-[#FFFFFF] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
                >
                  Masuk Email
                </button>
              </>
            ) : !hasAdmin ? (
              <button
                type="button"
                onClick={() => void handleClaimInitialAdmin()}
                className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
              >
                Aktifkan Akses Administrator Utama
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
              >
                Kembali ke Katalog
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const resetProductForm = () => {
    setEditingProdId(null);
    setProdName('');
    setProdPrice('0');
    setProdPackageLabel('1 Bulan');
    setProdAccountType('Paket Resmi');
    setProdWarranty('Ditetapkan admin saat aktif');
    setProdShortDesc('');
    setProdDesc('');
    setProdTerms('');
    setProdImageUrl('/logos/chatgpt.svg');
    setProdDelivery('auto');
    setProdStatus('draft');
    setProdDurations([{ label: '1 Bulan', months: 1, price: 0, skuSuffix: '1M' }]);
    setProdBestseller(false);
    setProdIsNew(true);
    setShowLogoLibrary(false);
    if (data?.categories[0]) setProdCatId(data.categories[0].id);
  };

  const startEditProduct = (prod: Product) => {
    setEditingProdId(prod.id);
    setProdName(prod.name);
    setProdCatId(prod.categoryId);
    setProdPrice(String(prod.basePrice));
    setProdPackageLabel(prod.packageLabel || prod.durations[0]?.label || '1 Bulan');
    setProdAccountType(prod.accountType || 'Lisensi Resmi');
    setProdWarranty(prod.warrantyInfo || 'Garansi Resmi 30 Hari');
    setProdShortDesc(prod.shortDesc);
    setProdDesc(prod.description);
    setProdTerms(prod.termsOfUse || '');
    setProdImageUrl(prod.imageUrl);
    setProdDelivery(prod.deliveryType === 'manual' ? 'manual' : 'auto');
    setProdStatus(prod.status || (prod.isActive ? 'available' : 'draft'));
    setProdDurations(
      prod.durations?.length
        ? prod.durations
        : [
            {
              label: prod.packageLabel || '1 Bulan',
              months: 1,
              price: prod.basePrice,
              skuSuffix: '1M',
            },
          ],
    );
    setProdBestseller(prod.isBestseller);
    setProdIsNew(prod.isNew);
    setShowLogoLibrary(false);
    setTab('products');
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setProdImageUrl(dataUrl);
      showToast('Logo produk siap disimpan.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses logo.', 'error');
    }
  };

  const handleQuickLogoUpload = async (
    prod: Product,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({ imageUrl: dataUrl }),
      });
      showToast(`Logo "${prod.name}" diperbarui.`, 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengganti logo.', 'error');
    }
  };

  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const numericBasePrice = Math.max(0, Number(prodPrice || 0));
      const cleanDurations = (
        prodDurations.length > 0
          ? prodDurations
          : [
              {
                label: prodPackageLabel.trim() || '1 Bulan',
                months: 1,
                price: numericBasePrice,
                skuSuffix: '1M',
              },
            ]
      ).map((d, idx) => ({
        label: d.label.trim() || `${d.months} Bulan`,
        months: Math.max(1, Number(d.months || 1)),
        price: idx === 0 ? Math.max(0, Number(d.price ?? numericBasePrice)) : Math.max(0, Number(d.price || 0)),
        skuSuffix: d.skuSuffix || `${d.months || 1}M`,
      }));

      const primaryPrice = cleanDurations[0]?.price ?? numericBasePrice;
      const finalStatus: ProductStatus = primaryPrice <= 0 ? 'draft' : prodStatus;

      const payload = {
        categoryId: prodCatId,
        name: prodName,
        shortDesc: prodShortDesc || prodDesc,
        description: prodDesc || prodShortDesc,
        imageUrl: prodImageUrl.trim() || '/logos/chatgpt.svg',
        basePrice: primaryPrice,
        packageLabel: cleanDurations[0]?.label || prodPackageLabel.trim() || '1 Bulan',
        accountType: prodAccountType.trim() || 'Lisensi Resmi',
        warrantyInfo: prodWarranty.trim() || 'Garansi Resmi 30 Hari',
        termsOfUse: prodTerms.trim(),
        durations: cleanDurations,
        deliveryType: prodDelivery,
        status: finalStatus,
        isActive: finalStatus !== 'draft',
        isBestseller: prodBestseller,
        isNew: prodIsNew,
      };

      if (editingProdId) {
        await apiFetch(`/api/admin/products/${editingProdId}`, {
          method: 'PUT',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast(`Produk "${prodName}" berhasil diperbarui.`, 'success');
      } else {
        await apiFetch('/api/admin/products', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Produk baru berhasil ditambahkan.', 'success');
      }

      resetProductForm();
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan produk.', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prodId: number) => {
    try {
      const res = await apiFetch<{ deleted: boolean; archived: boolean }>(
        `/api/admin/products/${prodId}`,
        {
          method: 'DELETE',
          requireAuth: true,
        },
      );
      setConfirmDeleteId(null);
      showToast(
        res.archived
          ? 'Produk diarsipkan karena sudah memiliki riwayat pesanan.'
          : 'Produk dihapus dari katalog.',
        'info',
      );
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus produk.', 'error');
    }
  };

  const handleSavePrice = async (prod: Product) => {
    const nextPrice = Math.max(0, Number(editingPriceValue || 0));
    try {
      const updatedDurations = prod.durations.map((d, idx) =>
        idx === 0 ? { ...d, price: nextPrice } : d,
      );
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({
          basePrice: nextPrice,
          durations: updatedDurations,
          status: nextPrice <= 0 ? 'draft' : prod.status,
        }),
      });
      setEditingPriceId(null);
      showToast('Harga produk diperbarui.', 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui harga.', 'error');
    }
  };

  const handleSaveStock = async (prod: Product) => {
    const targetStock = Math.max(0, Number(editingStockValue || 0));
    try {
      await apiFetch(`/api/admin/products/${prod.id}/stock`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          targetStock,
          durationMonths: prod.durations[0]?.months || 1,
        }),
      });
      setEditingStockId(null);
      showToast(`Stok "${prod.name}" diperbarui menjadi ${targetStock}.`, 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui stok.', 'error');
    }
  };

  const handleChangeProductStatus = async (prod: Product, nextStatus: ProductStatus) => {
    if (nextStatus !== 'draft' && nextStatus !== 'archived' && prod.basePrice <= 0) {
      setEditingPriceId(prod.id);
      setEditingPriceValue('');
      showToast('Tetapkan harga produk terlebih dahulu (> Rp0) sebelum mengaktifkan varian.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({
          status: nextStatus,
          isActive: nextStatus !== 'draft' && nextStatus !== 'archived',
        }),
      });
      showToast(
        `Status "${prod.name}" diubah ke ${
          nextStatus === 'available'
            ? 'Tersedia'
            : nextStatus === 'out_of_stock'
              ? 'Habis'
              : nextStatus === 'archived'
                ? 'Arsip'
                : 'Draft'
        }.`,
        'success',
      );
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status produk.', 'error');
    }
  };

  const handleToggleProductActive = async (prod: Product) => {
    const nextActive = !prod.isActive;
    if (nextActive && prod.basePrice <= 0) {
      setEditingPriceId(prod.id);
      setEditingPriceValue('');
      showToast('Isi harga produk terlebih dahulu sebelum mengaktifkan varian.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({
          isActive: nextActive,
          status: !nextActive
            ? 'draft'
            : (prod.availableStock ?? 0) > 0 || prod.deliveryType === 'manual'
              ? 'available'
              : 'out_of_stock',
        }),
      });
      showToast(
        nextActive ? `"${prod.name}" diaktifkan.` : `"${prod.name}" dinonaktifkan (Draft).`,
        'info',
      );
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status produk.', 'error');
    }
  };

  const handleExportCSV = () => {
    if (!data) return;
    const headers = [
      'OrderNumber',
      'CustomerName',
      'CustomerEmail',
      'Subtotal',
      'Discount',
      'TotalAmount',
      'Status',
      'PaymentMethod',
      'CreatedAt',
    ];
    const rows = data.orders.map((o) =>
      [
        o.orderNumber,
        `"${o.customerName.replace(/"/g, '""')}"`,
        o.customerEmail,
        o.subtotal,
        o.discountAmount,
        o.totalAmount,
        o.status,
        o.paymentMethod,
        o.createdAt,
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-penjualan-mansyr-store-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Laporan penjualan CSV diunduh.', 'success');
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ name: newCatName, description: newCatDesc }),
      });
      setNewCatName('');
      setNewCatDesc('');
      showToast('Kategori ditambahkan.', 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah kategori.', 'error');
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    const payloads = invPayloadsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (payloads.length === 0) return;
    try {
      const res = await apiFetch<{ added: number }>('/api/admin/inventory', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          productId: invProdId,
          durationMonths: invDurationMonths,
          payloads,
        }),
      });
      setInvPayloadsText('');
      showToast(`${res.added} stok digital berhasil ditambahkan.`, 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah stok.', 'error');
    }
  };

  const handleVerifyOrder = async (orderNumber: string) => {
    try {
      const res = await apiFetch<{ orderStatus: string; deliveryStatus: string }>(
        `/api/admin/orders/${orderNumber}/verify-payment`,
        {
          method: 'POST',
          requireAuth: true,
        },
      );
      showToast(
        `Pesanan ${orderNumber} diverifikasi (${res.deliveryStatus}).`,
        'success',
      );
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memverifikasi pesanan.', 'error');
    }
  };

  const handleUpdateCustomerOrderStatus = async (orderNumber: string, status: string) => {
    try {
      await apiFetch(`/api/admin/customer-orders/${orderNumber}/status`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({ status }),
      });
      showToast(`Status pesanan ${orderNumber} diperbarui ke ${status}.`, 'success');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui status pesanan.', 'error');
    }
  };

  const handleManualDeliver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualDeliverTarget) return;
    try {
      await apiFetch(`/api/admin/orders/${manualDeliverTarget.orderNumber}/deliver`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({
          itemId: manualDeliverTarget.itemId,
          credentials: manualCredentials,
        }),
      });
      setManualDeliverTarget(null);
      setManualCredentials('');
      showToast('Kredensial dikirim ke pelanggan.', 'success');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim kredensial.', 'error');
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/vouchers', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          code: vCode,
          discountType: vType,
          discountValue: Number(vValue),
          minPurchase: Number(vMinPurchase),
          description: vDesc,
        }),
      });
      setVCode('');
      setVDesc('');
      showToast('Voucher baru dibuat.', 'success');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat voucher.', 'error');
    }
  };

  const handleToggleVoucher = async (v: VoucherRecord) => {
    try {
      await apiFetch(`/api/admin/vouchers/${v.id}`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({ isActive: !v.isActive }),
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah voucher.', 'error');
    }
  };

  const handleToggleUserRole = async (u: AdminUserRow) => {
    const nextRole = u.role === 'admin' ? 'customer' : 'admin';
    try {
      await apiFetch(`/api/admin/users/${u.id}/role`, {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({ role: nextRole }),
      });
      showToast(`Peran ${u.email} diubah menjadi ${nextRole}.`, 'success');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah peran.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify(siteForm),
      });
      showToast('Pengaturan website disimpan.', 'success');
      await Promise.all([loadOverview(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    }
  };

  const sidebarItems: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Analitik Penjualan', icon: BarChart3 },
    { id: 'products', label: 'Produk, Harga & Gambar', icon: Package },
    { id: 'inventory', label: 'Stok Digital', icon: KeyRound },
    { id: 'orders', label: 'Pesanan & Verifikasi', icon: ReceiptText },
    { id: 'categories', label: 'Kategori', icon: FolderKanban },
    { id: 'vouchers', label: 'Voucher Diskon', icon: Tag },
    { id: 'users', label: 'Pengguna', icon: Users },
    { id: 'settings', label: 'Pengaturan & Log', icon: Settings },
  ];

  const availableProductsList =
    data?.products.filter((p) => p.status === 'available') || [];
  const outOfStockProductsList =
    data?.products.filter((p) => p.status === 'out_of_stock') || [];
  const filteredAdminProducts = (data?.products || []).filter((p) => {
    if (prodStatusFilter !== 'all' && p.status !== prodStatusFilter) return false;
    if (prodSearch.trim()) {
      const q = prodSearch.trim().toLowerCase();
      const catName = data?.categories.find((c) => c.id === p.categoryId)?.name || '';
      const hay = `${p.name} ${catName} ${p.accountType} ${p.packageLabel} ${p.warrantyInfo}`.toLowerCase();
      if (!hay.includes(q)) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5E5E5] dark:border-zinc-800">
        <div>
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            MansyrStoree Analitik & Admin /{' '}
            <span className="text-[#1E45FB] dark:text-[#CDF22B] font-semibold">
              {sidebarItems.find((i) => i.id === tab)?.label}
            </span>
          </p>
          <div className="mt-1 flex items-center gap-2.5">
            <BrandMark className="w-6 h-6" />
            <h1 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
              Analitik & Manajemen Toko
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          disabled={!data}
          className="px-4 py-2 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs font-bold text-[#111111] dark:text-zinc-100 hover:border-[#1E45FB] hover:text-[#1E45FB] dark:hover:border-[#CDF22B] dark:hover:text-[#CDF22B] inline-flex items-center gap-2 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download Laporan CSV
        </button>
      </div>

      <div className="mt-8 flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-60 shrink-0">
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 transition-all active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'bg-[#CDF22B] text-[#111111] shadow-[0_2px_10px_rgba(205,242,43,0.28)]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Panel */}
        <div className="flex-1 min-w-0 space-y-6">
          {loading || !data ? (
            <div className="space-y-4">
              <div className="h-28 rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
              <div className="h-72 rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-6">
                  {/* 6 Analytics KPI Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Pendapatan</p>
                      <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                        {formatIDR(data.stats.totalRevenue)}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Penjualan</p>
                      <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-[#111111] dark:text-[#FFFFFF]">
                        {data.stats.totalUnitsSold} unit
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Jumlah Transaksi</p>
                      <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-[#111111] dark:text-[#FFFFFF]">
                        {data.stats.totalTransactions}{' '}
                        <span className="text-xs font-semibold text-emerald-700 dark:text-[#CDF22B]">
                          ({data.stats.paidTransactions} lunas)
                        </span>
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Produk Terlaris</p>
                      <p className="mt-1.5 text-sm font-extrabold text-[#111111] dark:text-[#FFFFFF] truncate">
                        {data.stats.bestsellerName}
                      </p>
                      <p className="text-[11px] font-mono font-bold text-[#1E45FB] dark:text-[#CDF22B] tabular-nums">
                        {data.stats.bestsellerSold} terjual
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Produk Tersedia</p>
                      <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-emerald-700 dark:text-[#CDF22B]">
                        {data.stats.availableProductsCount} produk
                      </p>
                      <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {data.stats.availableStockCount} unit stok
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Produk Habis</p>
                      <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-red-600 dark:text-red-400">
                        {data.stats.outOfStockProductsCount} produk
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Perlu restok
                      </p>
                    </div>
                  </div>

                  {/* Daily & Monthly Sales Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <SalesBarChart
                      title="Grafik Penjualan Harian"
                      subtitle="7 hari terakhir (transaksi terverifikasi)"
                      buckets={data.dailySales}
                    />
                    <SalesBarChart
                      title="Grafik Penjualan Bulanan"
                      subtitle="6 bulan terakhir (pendapatan lunas)"
                      buckets={data.monthlySales}
                    />
                  </div>

                  {/* Available vs Out-of-Stock Product Breakdown */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-display text-sm font-extrabold text-emerald-700 dark:text-[#CDF22B]">
                          Daftar Produk Tersedia ({availableProductsList.length})
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('products')}
                          className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                        >
                          Kelola →
                        </button>
                      </div>
                      <div className="divide-y divide-[#E5E5E5] dark:divide-zinc-800 text-xs">
                        {availableProductsList.map((p) => (
                          <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#111111] dark:text-[#FFFFFF] truncate">
                              {p.name}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#CDF22B] text-[#111111] font-mono text-[11px] font-bold tabular-nums shrink-0">
                              {p.deliveryType === 'manual' ? 'Aktif · Instan' : `Stok ${p.availableStock ?? 0}`}
                            </span>
                          </div>
                        ))}
                        {availableProductsList.length === 0 && (
                          <p className="py-4 text-zinc-500">Tidak ada produk tersedia.</p>
                        )}
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-display text-sm font-extrabold text-red-600 dark:text-red-400">
                          Daftar Produk Habis ({outOfStockProductsList.length})
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('inventory')}
                          className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                        >
                          Tambah Stok →
                        </button>
                      </div>
                      <div className="divide-y divide-[#E5E5E5] dark:divide-zinc-800 text-xs">
                        {outOfStockProductsList.map((p) => (
                          <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#111111] dark:text-[#FFFFFF] truncate">
                              {p.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setInvProdId(p.id);
                                setTab('inventory');
                              }}
                              className="font-mono font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer shrink-0"
                            >
                              + Restok
                            </button>
                          </div>
                        ))}
                        {outOfStockProductsList.length === 0 && (
                          <p className="py-4 text-emerald-700 dark:text-[#CDF22B] font-semibold">
                            Semua produk memiliki stok.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Recent Transactions */}
                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="p-5 border-b border-[#E5E5E5] dark:border-zinc-800 flex items-center justify-between">
                      <h2 className="font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                        Transaksi Terbaru
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('orders')}
                        className="text-xs text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer font-bold"
                      >
                        Kelola Semua →
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Order ID</th>
                            <th className="py-3 px-4 font-semibold">Pelanggan</th>
                            <th className="py-3 px-4 font-semibold text-right">Nominal</th>
                            <th className="py-3 px-4 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {(data.customerOrders || []).slice(0, 6).map((co) => (
                            <tr key={`co-${co.id}`}>
                              <td className="py-3 px-4 font-mono font-bold text-[#111111] dark:text-[#FFFFFF]">
                                {co.orderNumber}
                              </td>
                              <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                                {co.customerName} · {translatePaymentMethod(co.paymentMethod)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1E45FB] dark:text-[#7896FF] font-bold">
                                {formatIDR(co.totalAmount)}
                              </td>
                              <td className="py-3 px-4 font-bold">{co.status}</td>
                            </tr>
                          ))}
                          {data.orders.slice(0, 4).map((o) => {
                            const st = translateOrderStatus(o.status);
                            return (
                              <tr key={o.id}>
                                <td className="py-3 px-4 font-mono font-bold text-[#111111] dark:text-[#FFFFFF]">
                                  {o.orderNumber}
                                </td>
                                <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                                  {o.customerName} ({o.customerEmail})
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1E45FB] dark:text-[#7896FF] font-bold">
                                  {formatIDR(o.totalAmount)}
                                </td>
                                <td className="py-3 px-4 font-medium">{st.label}</td>
                              </tr>
                            );
                          })}
                          {(data.customerOrders?.length ?? 0) === 0 && data.orders.length === 0 && (
                            <tr>
                              <td colSpan={4} className="py-8 text-center text-zinc-500">
                                Belum ada transaksi tercatat.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'products' && (
                <div className="space-y-6">
                  <form
                    ref={formRef}
                    onSubmit={handleSaveProductForm}
                    className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-5"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                          {editingProdId ? `Edit Varian: ${prodName}` : 'Tambah Varian Produk Baru'}
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Setiap durasi dikelola terpisah. Varian Draft / harga Rp0 tampil sebagai Draft dan tidak dapat dibeli sebelum diaktifkan admin.
                        </p>
                      </div>
                      {editingProdId && (
                        <button
                          type="button"
                          onClick={resetProductForm}
                          className="text-xs text-zinc-500 hover:text-[#111111] dark:hover:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Batal Edit
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Nama Produk
                        </label>
                        <input
                          type="text"
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="Contoh: ChatGPT Plus"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Kategori
                        </label>
                        <select
                          value={prodCatId}
                          onChange={(e) => setProdCatId(Number(e.target.value))}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        >
                          {data.categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Status Katalog
                        </label>
                        <select
                          value={prodStatus}
                          onChange={(e) => setProdStatus(e.target.value as ProductStatus)}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        >
                          <option value="available">Tersedia</option>
                          <option value="out_of_stock">Habis</option>
                          <option value="draft">Draft (Sembunyikan)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Jenis Paket Resmi
                        </label>
                        <input
                          type="text"
                          value={prodAccountType}
                          onChange={(e) => setProdAccountType(e.target.value)}
                          placeholder="Lisensi Resmi / Voucher Resmi / Gift Card"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Garansi
                        </label>
                        <input
                          type="text"
                          value={prodWarranty}
                          onChange={(e) => setProdWarranty(e.target.value)}
                          placeholder="Garansi Resmi 30 Hari"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Metode Pengiriman
                        </label>
                        <select
                          value={prodDelivery}
                          onChange={(e) =>
                            setProdDelivery(e.target.value as 'auto' | 'manual')
                          }
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        >
                          <option value="auto">Pengiriman Otomatis (Stok)</option>
                          <option value="manual">Aktivasi Manual</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Harga Dasar (IDR — isi 0 untuk Draft)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={prodPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProdPrice(val);
                            const num = Math.max(0, Number(val || 0));
                            setProdDurations((prev) =>
                              prev.map((d, i) => (i === 0 ? { ...d, price: num } : d)),
                            );
                          }}
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                    </div>

                    {/* Multi-Duration & Pricing Editor */}
                    <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF]">
                          Opsi Durasi & Harga Paket
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProdDurations((prev) => [
                              ...prev,
                              {
                                label: '3 Bulan',
                                months: 3,
                                price: Math.max(10000, Number(prodPrice || 0) * 3),
                                skuSuffix: '3M',
                              },
                            ])
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#1E45FB] text-[#FFFFFF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Tambah Durasi
                        </button>
                      </div>
                      <div className="space-y-2">
                        {prodDurations.map((dur, idx) => (
                          <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={dur.label}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (idx === 0) setProdPackageLabel(val);
                                setProdDurations((prev) =>
                                  prev.map((d, i) => (i === idx ? { ...d, label: val } : d)),
                                );
                              }}
                              placeholder="Label (mis. 1 Bulan)"
                              className="col-span-5 h-9 px-2.5 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs"
                            />
                            <input
                              type="number"
                              min={1}
                              value={dur.months}
                              onChange={(e) => {
                                const months = Math.max(1, Number(e.target.value || 1));
                                setProdDurations((prev) =>
                                  prev.map((d, i) =>
                                    i === idx ? { ...d, months, skuSuffix: `${months}M` } : d,
                                  ),
                                );
                              }}
                              placeholder="Bln"
                              className="col-span-2 h-9 px-2 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] font-mono text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              value={dur.price}
                              onChange={(e) => {
                                const price = Math.max(0, Number(e.target.value || 0));
                                if (idx === 0) setProdPrice(String(price));
                                setProdDurations((prev) =>
                                  prev.map((d, i) => (i === idx ? { ...d, price } : d)),
                                );
                              }}
                              placeholder="Harga IDR"
                              className="col-span-4 h-9 px-2.5 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] font-mono text-xs"
                            />
                            {prodDurations.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setProdDurations((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label="Hapus durasi"
                                className="col-span-1 h-9 inline-flex items-center justify-center text-red-500 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Upload Logo Aplikasi & Galeri Logo Resmi */}
                    <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                        <div className="sm:col-span-5 flex items-center gap-3">
                          <div className="w-14 h-14 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-2 flex items-center justify-center shadow-xs shrink-0">
                            {prodImageUrl ? (
                              <img
                                src={prodImageUrl}
                                alt="Preview Logo"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <ImagePlus className="w-5 h-5 text-zinc-400" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <label className="px-3 py-2 rounded-xl bg-[#1E45FB] hover:bg-[#1638d8] text-[#FFFFFF] text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.97]">
                              <ImagePlus className="w-3.5 h-3.5 text-[#CDF22B]" />
                              Unggah Logo
                              <input
                                type="file"
                                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                                onChange={(e) => void handleImageFileChange(e)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setShowLogoLibrary((v) => !v)}
                              className="px-3 py-2 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs font-bold text-[#111111] dark:text-[#FFFFFF] hover:border-[#1E45FB] cursor-pointer whitespace-nowrap"
                            >
                              {showLogoLibrary ? 'Tutup Galeri' : 'Pilih Logo Resmi'}
                            </button>
                          </div>
                        </div>

                        <div className="sm:col-span-7">
                          <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                            Atau URL Logo Produk (SVG / PNG transparan disarankan)
                          </label>
                          <input
                            type="text"
                            value={prodImageUrl}
                            onChange={(e) => setProdImageUrl(e.target.value)}
                            placeholder="/logos/chatgpt.svg atau https://..."
                            className="w-full h-9 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                          />
                        </div>
                      </div>

                      {showLogoLibrary && (
                        <div className="pt-3 border-t border-[#E5E5E5] dark:border-zinc-800 grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-12 gap-2">
                          {OFFICIAL_BRAND_LOGOS.map((logo) => (
                            <button
                              key={logo.url}
                              type="button"
                              onClick={() => {
                                setProdImageUrl(logo.url);
                                setShowLogoLibrary(false);
                              }}
                              title={logo.label}
                              className={`p-2 rounded-xl bg-[#FFFFFF] border flex flex-col items-center gap-1 cursor-pointer transition-all hover:scale-105 ${
                                prodImageUrl === logo.url
                                  ? 'border-[#1E45FB] ring-2 ring-[#1E45FB]/30'
                                  : 'border-[#E5E5E5]'
                              }`}
                            >
                              <img
                                src={logo.url}
                                alt={logo.label}
                                className="w-7 h-7 object-contain"
                              />
                              <span className="text-[9px] font-semibold text-[#111111] truncate max-w-full">
                                {logo.label.split(' ')[0]}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Deskripsi Singkat (Tampil di Kartu)
                        </label>
                        <input
                          type="text"
                          required
                          value={prodShortDesc}
                          onChange={(e) => setProdShortDesc(e.target.value)}
                          placeholder="Ringkasan fitur utama produk"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                          Ketentuan Penggunaan
                        </label>
                        <input
                          type="text"
                          value={prodTerms}
                          onChange={(e) => setProdTerms(e.target.value)}
                          placeholder="Ketentuan aktivasi lisensi / voucher resmi"
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                        Deskripsi Lengkap (Tampil di Modal Detail)
                      </label>
                      <textarea
                        rows={2}
                        value={prodDesc}
                        onChange={(e) => setProdDesc(e.target.value)}
                        placeholder="Penjelasan detail paket, fitur, dan cara aktivasi..."
                        className="w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                      <div className="flex items-center gap-5 text-xs text-zinc-600 dark:text-zinc-400">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={prodBestseller}
                            onChange={(e) => setProdBestseller(e.target.checked)}
                            className="accent-[#1E45FB] dark:accent-[#CDF22B]"
                          />
                          Produk Terlaris
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={prodIsNew}
                            onChange={(e) => setProdIsNew(e.target.checked)}
                            className="accent-[#1E45FB] dark:accent-[#CDF22B]"
                          />
                          Produk Baru
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={savingProduct}
                        className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {savingProduct
                          ? 'Menyimpan...'
                          : editingProdId
                            ? 'Simpan Perubahan Produk'
                            : 'Tambah Produk'}
                      </button>
                    </div>
                  </form>

                  {/* Product Management Filter & Table */}
                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="p-4 border-b border-[#E5E5E5] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 overflow-x-auto">
                        {(
                          [
                            { id: 'all', label: `Semua (${data.products.length})` },
                            {
                              id: 'available',
                              label: `Tersedia (${data.products.filter((p) => p.status === 'available').length})`,
                            },
                            {
                              id: 'out_of_stock',
                              label: `Habis (${data.products.filter((p) => p.status === 'out_of_stock').length})`,
                            },
                            {
                              id: 'draft',
                              label: `Draft (${data.products.filter((p) => p.status === 'draft').length})`,
                            },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setProdStatusFilter(f.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                              prodStatusFilter === f.id
                                ? 'bg-[#CDF22B] text-[#111111]'
                                : 'bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={prodSearch}
                        onChange={(e) => setProdSearch(e.target.value)}
                        placeholder="Filter produk..."
                        className="h-9 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Produk & Logo</th>
                            <th className="py-3 px-4 font-semibold">Paket & Garansi</th>
                            <th className="py-3 px-4 font-semibold text-right">Stok</th>
                            <th className="py-3 px-4 font-semibold text-right">Harga</th>
                            <th className="py-3 px-4 font-semibold">Status</th>
                            <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {filteredAdminProducts.map((prod) => (
                            <tr key={prod.id}>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <label
                                    title="Klik untuk ganti logo"
                                    className="w-10 h-10 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-1.5 flex items-center justify-center shrink-0 cursor-pointer hover:border-[#1E45FB] transition-colors"
                                  >
                                    <img
                                      src={prod.imageUrl}
                                      alt={`Logo ${prod.name}`}
                                      className="w-full h-full object-contain"
                                    />
                                    <input
                                      type="file"
                                      accept="image/png,image/svg+xml,image/webp,image/jpeg"
                                      onChange={(e) => void handleQuickLogoUpload(prod, e)}
                                      className="hidden"
                                    />
                                  </label>
                                  <div className="min-w-0">
                                    <span className="font-bold text-[#111111] dark:text-[#FFFFFF] block truncate">
                                      {prod.name}
                                    </span>
                                    <span className="text-[11px] text-zinc-500">
                                      {data.categories.find((c) => c.id === prod.categoryId)?.name || 'Digital'}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400">
                                <span className="font-semibold text-[#111111] dark:text-zinc-200 block">
                                  {prod.accountType} · {prod.durations.length} opsi
                                </span>
                                <span className="text-[11px]">
                                  {prod.packageLabel} · {prod.warrantyInfo}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                {editingStockId === prod.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      value={editingStockValue}
                                      onChange={(e) => setEditingStockValue(e.target.value)}
                                      className="w-16 h-7 px-2 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveStock(prod)}
                                      className="px-2 py-1 rounded-lg bg-[#CDF22B] text-[#111111] text-[11px] font-bold cursor-pointer"
                                    >
                                      OK
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingStockId(prod.id);
                                        setEditingStockValue(String(prod.availableStock ?? 0));
                                      }}
                                      title="Klik untuk atur jumlah stok"
                                      className={`font-bold hover:underline decoration-dotted cursor-pointer ${
                                        (prod.availableStock ?? 0) > 0
                                          ? 'text-emerald-700 dark:text-[#CDF22B]'
                                          : 'text-red-600 dark:text-red-400'
                                      }`}
                                    >
                                      {prod.availableStock ?? 0}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setInvProdId(prod.id);
                                        setTab('inventory');
                                      }}
                                      className="text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                                    >
                                      +Kode
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                {editingPriceId === prod.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      value={editingPriceValue}
                                      onChange={(e) => setEditingPriceValue(e.target.value)}
                                      className="w-24 h-7 px-2 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleSavePrice(prod)}
                                      className="px-2 py-1 rounded-lg bg-[#CDF22B] text-[#111111] text-[11px] font-bold cursor-pointer"
                                    >
                                      Simpan
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPriceId(prod.id);
                                      setEditingPriceValue(String(prod.basePrice));
                                    }}
                                    className={`hover:underline decoration-dotted cursor-pointer font-bold ${
                                      prod.basePrice > 0
                                        ? 'text-[#1E45FB] dark:text-[#7896FF]'
                                        : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {prod.basePrice > 0 ? formatIDR(prod.basePrice) : 'Belum diatur'}
                                  </button>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2">
                                  <select
                                    value={prod.status}
                                    onChange={(e) =>
                                      void handleChangeProductStatus(
                                        prod,
                                        e.target.value as ProductStatus,
                                      )
                                    }
                                    aria-label={`Status ${prod.name}`}
                                    className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer focus:outline-none ${
                                      prod.status === 'available'
                                        ? 'bg-[#CDF22B] text-[#111111] border-[#b7dc19]'
                                        : prod.status === 'out_of_stock'
                                          ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                                          : 'bg-[#F4F4F4] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-[#E5E5E5] dark:border-zinc-700'
                                    }`}
                                  >
                                    <option value="available">Tersedia</option>
                                    <option value="out_of_stock">Habis</option>
                                    <option value="draft">Draft</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleProductActive(prod)}
                                    className="text-[11px] font-semibold text-zinc-500 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] cursor-pointer"
                                  >
                                    {prod.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => startEditProduct(prod)}
                                  className="px-2.5 py-1 rounded-lg border border-[#E5E5E5] dark:border-zinc-700 hover:border-[#1E45FB] hover:text-[#1E45FB] dark:hover:border-[#CDF22B] dark:hover:text-[#CDF22B] text-[#111111] dark:text-zinc-200 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                {confirmDeleteId === prod.id ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteProduct(prod.id)}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-[#FFFFFF] font-bold cursor-pointer"
                                  >
                                    Yakin Hapus?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(prod.id)}
                                    aria-label={`Hapus ${prod.name}`}
                                    className="px-2 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Archived Legacy Products Reference (Preserved in DB without deleting old data) */}
                  {data.archivedProducts && data.archivedProducts.length > 0 && (
                    <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                          Arsip Data Katalog Lama ({data.archivedProducts.length} item dipertahankan di database)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowArchived((v) => !v)}
                          className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                        >
                          {showArchived ? 'Sembunyikan' : 'Lihat Arsip'}
                        </button>
                      </div>
                      {showArchived && (
                        <div className="mt-3 pt-3 border-t border-[#E5E5E5] dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                          {data.archivedProducts.map((ap) => (
                            <div
                              key={ap.id}
                              className="p-2.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-[#111111] dark:text-[#FFFFFF] truncate">
                                {ap.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleChangeProductStatus(ap, 'draft')}
                                className="text-[11px] font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline shrink-0 cursor-pointer"
                              >
                                Pulihkan ke Draft
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {tab === 'orders' && (
                <div className="space-y-6">
                  {manualDeliverTarget && (
                    <form
                      onSubmit={handleManualDeliver}
                      className="p-5 rounded-2xl border border-[#1E45FB]/30 bg-[#1E45FB]/8 dark:bg-[#1E45FB]/15 space-y-3"
                    >
                      <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                        Kirim Kredensial Manual — {manualDeliverTarget.orderNumber} (
                        {manualDeliverTarget.productName})
                      </p>
                      <textarea
                        required
                        rows={3}
                        value={manualCredentials}
                        onChange={(e) => setManualCredentials(e.target.value)}
                        placeholder="Masukkan email akun / kode lisensi / tautan aktivasi..."
                        className="w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                        >
                          Kirim Sekarang
                        </button>
                        <button
                          type="button"
                          onClick={() => setManualDeliverTarget(null)}
                          className="px-4 py-2 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Daftar Pesanan Midtrans (customer_orders) */}
                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="p-5 border-b border-[#E5E5E5] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                          Daftar Pesanan Midtrans ({data.customerOrders?.length ?? 0})
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Transaksi checkout otomatis melalui Midtrans Snap beserta status verifikasi pembayaran.
                        </p>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Pesanan & Waktu Transaksi</th>
                            <th className="py-3 px-4 font-semibold">Nama Pelanggan</th>
                            <th className="py-3 px-4 font-semibold">Produk yang Dibeli</th>
                            <th className="py-3 px-4 font-semibold text-right">Total Pembayaran</th>
                            <th className="py-3 px-4 font-semibold">Metode Pembayaran</th>
                            <th className="py-3 px-4 font-semibold">Status Pembayaran</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {(data.customerOrders || []).map((co) => (
                            <tr key={co.id}>
                              <td className="py-3.5 px-4 align-top whitespace-nowrap">
                                <span className="font-mono font-bold text-[#111111] dark:text-[#FFFFFF] block">
                                  {co.orderNumber}
                                </span>
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                                  Dibuat: {formatDateID(co.createdAt)}
                                </span>
                                {co.paidAt && (
                                  <span className="text-[11px] text-emerald-700 dark:text-[#CDF22B] font-semibold block">
                                    Dibayar: {formatDateID(co.paidAt)}
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 align-top">
                                <p className="font-bold text-[#111111] dark:text-zinc-100">
                                  {co.customerName}
                                </p>
                                <p className="font-mono text-[#1E45FB] dark:text-[#7896FF]">
                                  {co.customerWhatsapp}
                                </p>
                                {co.customerEmail && (
                                  <p className="text-zinc-500 dark:text-zinc-400">
                                    {co.customerEmail}
                                  </p>
                                )}
                                {co.notes && (
                                  <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400 italic max-w-xs">
                                    Catatan: {co.notes}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 align-top text-zinc-700 dark:text-zinc-300 space-y-1">
                                {co.items.map((item) => (
                                  <div key={item.id} className="whitespace-nowrap">
                                    <span className="font-semibold text-[#111111] dark:text-zinc-100">
                                      {item.productName}
                                    </span>{' '}
                                    ({item.durationLabel}) ×{item.quantity}{' '}
                                    <span className="font-mono text-[11px] text-zinc-500">
                                      = {formatIDR(item.subtotal)}
                                    </span>
                                  </div>
                                ))}
                              </td>
                              <td className="py-3.5 px-4 align-top text-right font-mono font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF] whitespace-nowrap">
                                {formatIDR(co.totalAmount)}
                              </td>
                              <td className="py-3.5 px-4 align-top whitespace-nowrap">
                                <span className="font-semibold text-[#111111] dark:text-zinc-100 block">
                                  {translatePaymentMethod(co.paymentMethod)}
                                </span>
                                {co.signatureVerified && (
                                  <span className="mt-1 inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#CDF22B]/35 text-[#111111] dark:text-[#CDF22B]">
                                    Webhook Terverifikasi
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 align-top whitespace-nowrap">
                                <select
                                  value={co.status}
                                  onChange={(e) =>
                                    void handleUpdateCustomerOrderStatus(
                                      co.orderNumber,
                                      e.target.value,
                                    )
                                  }
                                  aria-label={`Status pembayaran ${co.orderNumber}`}
                                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer focus:outline-none ${
                                    co.status === 'BERHASIL DIBAYAR'
                                      ? 'bg-[#CDF22B] text-[#111111] border-[#b7dc19]'
                                      : co.status === 'KADALUWARSA' ||
                                          co.status === 'DIBATALKAN' ||
                                          co.status === 'GAGAL'
                                        ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                                        : 'bg-[#1E45FB]/10 text-[#1E45FB] dark:text-[#7896FF] border-[#1E45FB]/30'
                                  }`}
                                >
                                  <option value="MENUNGGU PEMBAYARAN">
                                    MENUNGGU PEMBAYARAN
                                  </option>
                                  <option value="BERHASIL DIBAYAR">
                                    BERHASIL DIBAYAR
                                  </option>
                                  <option value="KADALUWARSA">KADALUWARSA</option>
                                  <option value="DIBATALKAN">DIBATALKAN</option>
                                  <option value="GAGAL">GAGAL</option>
                                </select>
                              </td>
                            </tr>
                          ))}
                          {(!data.customerOrders || data.customerOrders.length === 0) && (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-zinc-500">
                                Belum ada transaksi Midtrans tercatat.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="p-5 border-b border-[#E5E5E5] dark:border-zinc-800">
                      <h2 className="font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                        Manajemen Pesanan & Verifikasi Transaksi
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Order</th>
                            <th className="py-3 px-4 font-semibold">Pelanggan</th>
                            <th className="py-3 px-4 font-semibold">Item</th>
                            <th className="py-3 px-4 font-semibold text-right">Total</th>
                            <th className="py-3 px-4 font-semibold">Status & Pengiriman</th>
                            <th className="py-3 px-4 font-semibold text-right">Tindakan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {data.orders.map((ord) => {
                            const st = translateOrderStatus(ord.status);
                            return (
                              <tr key={ord.id}>
                                <td className="py-3.5 px-4 font-mono font-bold text-[#111111] dark:text-[#FFFFFF] whitespace-nowrap">
                                  {ord.orderNumber}
                                </td>
                                <td className="py-3.5 px-4">
                                  <p className="font-semibold text-[#111111] dark:text-zinc-100">
                                    {ord.customerName}
                                  </p>
                                  <p className="text-zinc-500">{ord.customerEmail}</p>
                                </td>
                                <td className="py-3.5 px-4 text-zinc-700 dark:text-zinc-300">
                                  {ord.items.map((i) => (
                                    <div key={i.id}>
                                      {i.productName} ({i.durationLabel}) ×{i.quantity}
                                    </div>
                                  ))}
                                </td>
                                <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-[#1E45FB] dark:text-[#7896FF]">
                                  {formatIDR(ord.totalAmount)}
                                </td>
                                <td className="py-3.5 px-4">
                                  <p className="font-semibold">{st.label}</p>
                                  <p className="text-zinc-500">
                                    Pengiriman: {ord.deliveryStatus}
                                  </p>
                                </td>
                                <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                                  {ord.status === 'pending_payment' && (
                                    <button
                                      type="button"
                                      onClick={() => void handleVerifyOrder(ord.orderNumber)}
                                      className="px-3 py-1.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] font-bold transition-all active:scale-[0.97] cursor-pointer"
                                    >
                                      Verifikasi Pembayaran
                                    </button>
                                  )}
                                  {ord.status === 'paid' &&
                                    ord.deliveryStatus !== 'delivered' &&
                                    ord.items[0] && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setManualDeliverTarget({
                                            orderNumber: ord.orderNumber,
                                            itemId: ord.items[0].id,
                                            productName: ord.items[0].productName,
                                          })
                                        }
                                        className="px-3 py-1.5 rounded-xl bg-[#1E45FB] hover:bg-[#1638d8] text-[#FFFFFF] font-bold transition-all active:scale-[0.97] cursor-pointer"
                                      >
                                        Kirim Manual
                                      </button>
                                    )}
                                  {ord.status === 'completed' && (
                                    <span className="text-emerald-700 dark:text-[#CDF22B] font-bold inline-flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5" /> Terkirim
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'inventory' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleAddInventory}
                    className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-4"
                  >
                    <h2 className="font-display text-base font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                      Tambah Stok Digital Otomatis (1 baris = 1 unit lisensi/akun)
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        value={invProdId}
                        onChange={(e) => setInvProdId(Number(e.target.value))}
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      >
                        {data.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (Stok: {p.availableStock ?? 0})
                          </option>
                        ))}
                      </select>
                      <select
                        value={invDurationMonths}
                        onChange={(e) => setInvDurationMonths(Number(e.target.value))}
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      >
                        <option value={1}>Durasi 1 Bulan</option>
                        <option value={3}>Durasi 3 Bulan</option>
                        <option value={6}>Durasi 6 Bulan</option>
                        <option value={12}>Durasi 12 Bulan / Token</option>
                      </select>
                    </div>
                    <textarea
                      rows={4}
                      required
                      value={invPayloadsText}
                      onChange={(e) => setInvPayloadsText(e.target.value)}
                      placeholder="Contoh:&#10;email1@mansyrstore.id | pass: Mansyr123!&#10;email2@mansyrstore.id | pass: Mansyr456!"
                      className="w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                    />
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                    >
                      Simpan Stok ke Database
                    </button>
                  </form>

                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="p-5 border-b border-[#E5E5E5] dark:border-zinc-800">
                      <h3 className="font-display text-sm font-extrabold">
                        Daftar Inventori ({data.inventory.length} item)
                      </h3>
                    </div>
                    <div className="overflow-x-auto max-h-96">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-2.5 px-4 font-semibold">ID Produk</th>
                            <th className="py-2.5 px-4 font-semibold">Durasi</th>
                            <th className="py-2.5 px-4 font-semibold">Payload</th>
                            <th className="py-2.5 px-4 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {data.inventory.slice(0, 40).map((inv) => (
                            <tr key={inv.id}>
                              <td className="py-2.5 px-4 font-mono">#{inv.productId}</td>
                              <td className="py-2.5 px-4 font-mono">{inv.durationMonths} bln</td>
                              <td className="py-2.5 px-4 font-mono truncate max-w-xs">
                                {inv.credentialPayload}
                              </td>
                              <td className="py-2.5 px-4 font-semibold">{inv.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'categories' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateCategory}
                    className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-4"
                  >
                    <h2 className="font-display text-base font-extrabold">Tambah Kategori</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="Nama kategori"
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                      <input
                        type="text"
                        value={newCatDesc}
                        onChange={(e) => setNewCatDesc(e.target.value)}
                        placeholder="Deskripsi kategori"
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                    >
                      Simpan Kategori
                    </button>
                  </form>

                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                    {data.categories.map((cat) => (
                      <div key={cat.id} className="p-4 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-bold">{cat.name}</p>
                          <p className="text-xs text-zinc-500">{cat.description}</p>
                        </div>
                        <span className="text-xs font-mono text-[#1E45FB] dark:text-[#CDF22B] font-semibold">
                          {cat.slug}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'vouchers' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateVoucher}
                    className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-4"
                  >
                    <h2 className="font-display text-base font-extrabold">Buat Kode Voucher</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={vCode}
                        onChange={(e) => setVCode(e.target.value.toUpperCase())}
                        placeholder="KODE (mis. PROMO15)"
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                      <select
                        value={vType}
                        onChange={(e) => setVType(e.target.value as 'percent' | 'fixed')}
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      >
                        <option value="percent">Persentase (%)</option>
                        <option value="fixed">Nominal Tetap (IDR)</option>
                      </select>
                      <input
                        type="number"
                        required
                        value={vValue}
                        onChange={(e) => setVValue(e.target.value)}
                        placeholder="Nilai diskon"
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                      <input
                        type="number"
                        value={vMinPurchase}
                        onChange={(e) => setVMinPurchase(e.target.value)}
                        placeholder="Min. belanja (IDR)"
                        className="h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>
                    <input
                      type="text"
                      value={vDesc}
                      onChange={(e) => setVDesc(e.target.value)}
                      placeholder="Keterangan voucher"
                      className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                    />
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                    >
                      Terbitkan Voucher
                    </button>
                  </form>

                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                    {data.vouchers.map((v) => (
                      <div key={v.id} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-mono text-sm font-extrabold text-[#1E45FB] dark:text-[#CDF22B]">
                            {v.code}
                          </p>
                          <p className="text-xs text-zinc-500 mt-0.5">
                            {v.discountType === 'percent'
                              ? `${v.discountValue}%`
                              : formatIDR(v.discountValue)}{' '}
                            · Min. {formatIDR(v.minPurchase)} · Terpakai {v.usedCount}/
                            {v.usageLimit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleVoucher(v)}
                          className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                        >
                          {v.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'users' && (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                  <div className="p-5 border-b border-[#E5E5E5] dark:border-zinc-800">
                    <h2 className="font-display text-base font-extrabold">
                      Manajemen Pengguna ({data.users.length})
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-zinc-600 dark:text-zinc-400">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Nama</th>
                          <th className="py-3 px-4 font-semibold">Email</th>
                          <th className="py-3 px-4 font-semibold">Peran</th>
                          <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                        {data.users.map((u) => (
                          <tr key={u.id}>
                            <td className="py-3 px-4 font-semibold">{u.name}</td>
                            <td className="py-3 px-4">{u.email}</td>
                            <td className="py-3 px-4 font-mono">{u.role}</td>
                            <td className="py-3 px-4 text-right">
                              {u.id !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleUserRole(u)}
                                  className="font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                                >
                                  {u.role === 'admin' ? 'Jadikan Pelanggan' : 'Jadikan Admin'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'settings' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSaveSettings}
                    className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-4"
                  >
                    <h2 className="font-display text-base font-extrabold">
                      Pengaturan Identitas Website
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-zinc-500 mb-1">
                          Nama Toko
                        </label>
                        <input
                          type="text"
                          value={siteForm['store_name'] || ''}
                          onChange={(e) =>
                            setSiteForm((p) => ({ ...p, store_name: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-zinc-500 mb-1">
                          Email Dukungan
                        </label>
                        <input
                          type="email"
                          value={siteForm['support_email'] || ''}
                          onChange={(e) =>
                            setSiteForm((p) => ({ ...p, support_email: e.target.value }))
                          }
                          className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-500 mb-1">
                        Tagline Utama
                      </label>
                      <input
                        type="text"
                        value={siteForm['store_tagline'] || ''}
                        onChange={(e) =>
                          setSiteForm((p) => ({ ...p, store_tagline: e.target.value }))
                        }
                        className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-500 mb-1">
                        Teks Pengumuman Atas
                      </label>
                      <input
                        type="text"
                        value={siteForm['announcement_text'] || ''}
                        onChange={(e) =>
                          setSiteForm((p) => ({ ...p, announcement_text: e.target.value }))
                        }
                        className="w-full h-10 px-3 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                    >
                      Simpan Pengaturan
                    </button>
                  </form>

                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <Activity className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                      <h3 className="font-display text-sm font-extrabold">
                        Log Aktivitas Administrator
                      </h3>
                    </div>
                    <div className="divide-y divide-[#E5E5E5] dark:divide-zinc-800 text-xs">
                      {data.logs.map((log) => (
                        <div key={log.id} className="py-2.5 flex justify-between gap-4">
                          <div>
                            <span className="font-mono font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                              {log.action}
                            </span>{' '}
                            · <span>{log.details}</span>
                          </div>
                          <span className="font-mono text-zinc-400 whitespace-nowrap">
                            {formatDateID(log.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
