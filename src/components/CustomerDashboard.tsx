import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Key,
  LayoutDashboard,
  MailCheck,
  PackageCheck,
  Receipt,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDateID, formatIDR, translateOrderStatus } from '../lib/format.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type {
  AuthUser,
  NotificationRecord,
  OrderRecord,
  SubscriptionRecord,
} from '../types/store.ts';
import { BrandMark } from './BrandMark.tsx';

type CustomerTab =
  | 'overview'
  | 'subscriptions'
  | 'orders'
  | 'notifications'
  | 'profile'
  | 'help';

export function CustomerDashboard() {
  const {
    user,
    navigate,
    refreshUser,
    setPendingCheckoutOrderNumber,
    setAuthenticatedUser,
    settings,
    showToast,
  } = useStore();

  const [tab, setTab] = useState<CustomerTab>('orders');
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});

  // Email Verification & Admin Bootstrap Status
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyPreview, setVerifyPreview] = useState<string | null>(null);
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);

  // Profile Form
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dash, adminStatus] = await Promise.all([
        apiFetch<{
          orders: OrderRecord[];
          subscriptions: SubscriptionRecord[];
          notifications: NotificationRecord[];
        }>('/api/customer/dashboard', { requireAuth: true }),
        apiFetch<{ hasAdmin: boolean }>('/api/auth/admin-status'),
      ]);
      setOrders(dash.orders);
      setSubscriptions(dash.subscriptions);
      setNotifications(dash.notifications);
      setHasAdmin(adminStatus.hasAdmin);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      setProfileName(user.name);
      setProfilePhone(user.phone);
      void loadDashboard();
    }
  }, [user?.id]);

  if (!user) {
    const handleQuickGoogle = async () => {
      try {
        const cred = await signInWithGoogle();
        const idToken = await cred.user.getIdToken();
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json()) as { user?: AuthUser; error?: string };
        if (!res.ok || !data.user) {
          throw new Error(data.error || 'Gagal masuk.');
        }
        setAuthenticatedUser(data.user);
        showToast(`Selamat datang, ${data.user.name}!`, 'success');
      } catch {
        navigate('auth');
      }
    };

    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
          Pesanan & Langganan Saya
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Masuk untuk melihat daftar pesanan, status pembayaran, dan kredensial produk digital Anda.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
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
            className="px-5 py-2.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] hover:border-[#1E45FB] hover:text-[#1E45FB] text-[#111111] dark:text-[#FFFFFF] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer"
          >
            Masuk dengan Email
          </button>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeSubs = subscriptions.filter((s) => s.computedStatus !== 'expired');

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text);
    showToast('Disalin ke clipboard.', 'success');
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiFetch('/api/customer/notifications/read', {
        method: 'POST',
        requireAuth: true,
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      showToast('Semua notifikasi ditandai telah dibaca.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui notifikasi.', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({ name: profileName, phone: profilePhone }),
      });
      await refreshUser();
      showToast('Profil berhasil diperbarui.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestVerifyCode = async () => {
    try {
      const res = await apiFetch<{ verificationPreviewCode?: string; message?: string }>(
        '/api/auth/verify-email',
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({}),
        },
      );
      if (res.verificationPreviewCode) {
        setVerifyPreview(res.verificationPreviewCode);
      }
      showToast('Kode verifikasi dikirim.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim kode.', 'error');
    }
  };

  const handleSubmitVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ code: verifyCode }),
      });
      await refreshUser();
      setVerifyPreview(null);
      setVerifyCode('');
      showToast('Email berhasil diverifikasi!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kode verifikasi tidak valid.', 'error');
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
      showToast('Akun Anda sekarang memiliki akses Administrator.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengklaim akses admin.', 'error');
    }
  };

  const navItems: Array<{ id: CustomerTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'orders', label: 'Daftar Pesanan', icon: Receipt },
    { id: 'subscriptions', label: 'Langganan Aktif', icon: Key },
    { id: 'overview', label: 'Ringkasan Akun', icon: LayoutDashboard },
    {
      id: 'notifications',
      label: unreadCount > 0 ? `Notifikasi (${unreadCount})` : 'Notifikasi',
      icon: Bell,
    },
    { id: 'profile', label: 'Pengaturan Profil', icon: UserCog },
    { id: 'help', label: 'Pusat Bantuan', icon: HelpCircle },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar Navigation */}
        <aside className="lg:w-64 shrink-0 space-y-6">
          <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
            <div className="flex items-center gap-2 pb-3 mb-3 border-b border-[#E5E5E5] dark:border-zinc-800">
              <BrandMark className="w-5 h-5" />
              <span className="font-display text-xs font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
                MansyrStoree
              </span>
            </div>
            <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF] truncate">
              {user.name}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
              {user.email}
            </p>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {user.emailVerified ? 'Email Terverifikasi' : 'Email Belum Diverifikasi'} ·{' '}
              <span className="font-semibold text-[#1E45FB] dark:text-[#CDF22B]">
                {user.role === 'admin' ? 'Administrator' : 'Pelanggan'}
              </span>
            </p>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => {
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

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:bg-[#1E45FB]/10 dark:hover:bg-[#CDF22B]/10 whitespace-nowrap shrink-0 transition-all active:scale-[0.98] cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Buka Analitik & Admin</span>
              </button>
            )}
          </nav>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* Email Verification Banner if not verified */}
          {!user.emailVerified && (
            <div className="p-4 rounded-2xl border border-[#1E45FB]/30 dark:border-[#7896FF]/35 bg-[#1E45FB]/8 dark:bg-[#1E45FB]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF] flex items-center gap-2">
                  <MailCheck className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                  Verifikasi Alamat Email Anda
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">
                  Amankan akun Anda untuk pemulihan akses dan penerimaan bukti transaksi.
                </p>
                {verifyPreview && (
                  <p className="mt-1.5 text-xs font-mono font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                    Kode verifikasi: {verifyPreview}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRequestVerifyCode()}
                  className="px-3 py-1.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#1C1C1C] text-xs font-bold text-[#111111] dark:text-zinc-200 hover:border-[#1E45FB] transition-all active:scale-[0.97] cursor-pointer"
                >
                  Kirim Kode
                </button>
                <form onSubmit={handleSubmitVerifyCode} className="flex gap-1.5">
                  <input
                    type="text"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="Kode verifikasi"
                    className="w-32 h-8 px-2.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                  />
                  <button
                    type="submit"
                    className="px-3 h-8 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                  >
                    Verifikasi
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* First-run Admin Bootstrap Notice when no admin exists */}
          {!hasAdmin && user.role !== 'admin' && (
            <div className="p-4 rounded-2xl border border-[#1E45FB]/30 bg-[#1E45FB]/8 dark:bg-[#1E45FB]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                  Pengaturan Awal Administrator
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                  Belum ada akun administrator terdaftar. Klaim akses administrator utama untuk mengelola katalog dan memverifikasi transaksi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleClaimInitialAdmin()}
                className="px-4 py-2 rounded-xl bg-[#1E45FB] hover:bg-[#1638d8] text-[#FFFFFF] text-xs font-bold whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer"
              >
                Klaim Akses Admin
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-28 rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
              <div className="h-64 rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] animate-pulse" />
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Langganan Aktif
                      </p>
                      <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
                        {activeSubs.length}
                      </p>
                    </div>
                    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Total Pesanan
                      </p>
                      <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#111111] dark:text-[#FFFFFF]">
                        {orders.length}
                      </p>
                    </div>
                    <div className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)]">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Notifikasi Belum Dibaca
                      </p>
                      <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#111111] dark:text-[#FFFFFF]">
                        {unreadCount}
                      </p>
                    </div>
                  </div>

                  {/* Quick View Active Subscriptions */}
                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
                        Produk & Langganan Terbaru
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('subscriptions')}
                        className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                      >
                        Lihat Semua →
                      </button>
                    </div>
                    {subscriptions.length === 0 ? (
                      <div className="py-10 text-center">
                        <p className="text-sm text-zinc-600 dark:text-zinc-400">
                          Anda belum memiliki langganan aktif.
                        </p>
                        <button
                          type="button"
                          onClick={() => navigate('catalog')}
                          className="mt-4 px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                        >
                          Jelajahi Katalog Produk
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                        {subscriptions.slice(0, 3).map((sub) => (
                          <div
                            key={sub.id}
                            className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                                {sub.productName}
                              </p>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                Paket {sub.durationLabel} · Berakhir {formatDateID(sub.expiresAt)}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-md bg-[#CDF22B] text-[#111111] font-mono text-xs font-bold tabular-nums self-start sm:self-auto">
                              Sisa {sub.daysLeft} hari
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'subscriptions' && (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6">
                  <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF] mb-5">
                    Produk yang Sudah Dibeli & Masa Aktif
                  </h2>
                  {subscriptions.length === 0 ? (
                    <div className="py-12 text-center">
                      <PackageCheck className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Belum ada produk digital yang dikirim ke akun Anda.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {subscriptions.map((sub) => {
                        const revealed = Boolean(revealedIds[sub.id]);
                        return (
                          <div
                            key={sub.id}
                            className="p-5 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <h3 className="text-base font-bold text-[#111111] dark:text-[#FFFFFF]">
                                  {sub.productName}
                                </h3>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  Durasi: {sub.durationLabel} · Aktif sejak{' '}
                                  {formatDateID(sub.startsAt)} · Berakhir{' '}
                                  {formatDateID(sub.expiresAt)}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                                <span
                                  className={`px-2.5 py-0.5 rounded-md font-bold ${
                                    sub.computedStatus === 'expired'
                                      ? 'bg-red-600 text-[#FFFFFF]'
                                      : sub.computedStatus === 'expiring_soon'
                                        ? 'bg-[#1E45FB] text-[#FFFFFF]'
                                        : 'bg-[#CDF22B] text-[#111111]'
                                  }`}
                                >
                                  {sub.computedStatus === 'expired'
                                    ? 'Kedaluwarsa'
                                    : `Aktif · ${sub.daysLeft} hari tersisa`}
                                </span>
                              </div>
                            </div>

                            <div className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C]">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                                  Kredensial / Lisensi
                                </span>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedIds((prev) => ({
                                        ...prev,
                                        [sub.id]: !prev[sub.id],
                                      }))
                                    }
                                    className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#111111] dark:hover:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {revealed ? (
                                      <>
                                        <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="w-3.5 h-3.5" /> Tampilkan
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void copyText(sub.credentials)}
                                    className="text-xs font-semibold text-[#1E45FB] dark:text-[#CDF22B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" /> Salin
                                  </button>
                                </div>
                              </div>
                              <pre className="text-xs font-mono text-[#111111] dark:text-zinc-200 whitespace-pre-wrap break-all">
                                {revealed
                                  ? sub.credentials
                                  : '••••••••••••••••••••••••••••••••••••••••'}
                              </pre>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'orders' && (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] overflow-hidden">
                  <div className="p-6 border-b border-[#E5E5E5] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                        Daftar Pesanan & Transaksi
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Pantau status pembayaran dan detail kredensial pesanan Anda.
                      </p>
                    </div>
                  </div>

                  {orders.length === 0 ? (
                    <div className="p-12 text-center">
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        Belum ada riwayat pesanan.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('home')}
                        className="mt-4 px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                      >
                        Belanja Produk Digital
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-xs text-zinc-600 dark:text-zinc-400">
                          <tr>
                            <th className="py-3 px-5 font-semibold">Nomor Pesanan</th>
                            <th className="py-3 px-5 font-semibold">Nama Produk</th>
                            <th className="py-3 px-5 font-semibold">Tanggal Pembelian</th>
                            <th className="py-3 px-5 font-semibold text-right">Total Pembayaran</th>
                            <th className="py-3 px-5 font-semibold">Status Pembayaran</th>
                            <th className="py-3 px-5 font-semibold">Status Pesanan</th>
                            <th className="py-3 px-5 font-semibold text-right">Detail</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                          {orders.map((ord) => {
                            const statusInfo = translateOrderStatus(ord.status);
                            const payStatusLabel =
                              ord.payment?.status === 'settlement' ||
                              ord.status === 'paid' ||
                              ord.status === 'completed'
                                ? 'Lunas'
                                : ord.status === 'failed' || ord.status === 'cancelled'
                                  ? 'Gagal / Batal'
                                  : 'Belum Dibayar';
                            return (
                              <tr
                                key={ord.id}
                                className="hover:bg-[#F4F4F4]/60 dark:hover:bg-zinc-800/30 transition-colors"
                              >
                                <td className="py-3.5 px-5 font-mono text-xs font-bold text-[#111111] dark:text-[#FFFFFF] whitespace-nowrap">
                                  {ord.orderNumber}
                                </td>
                                <td className="py-3.5 px-5 text-xs text-zinc-700 dark:text-zinc-200">
                                  {ord.items
                                    .map((i) => `${i.productName} (${i.durationLabel})`)
                                    .join(', ')}
                                </td>
                                <td className="py-3.5 px-5 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                                  {formatDateID(ord.createdAt)}
                                </td>
                                <td className="py-3.5 px-5 text-right font-mono text-xs font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF] whitespace-nowrap">
                                  {formatIDR(ord.totalAmount)}
                                </td>
                                <td className="py-3.5 px-5 text-xs whitespace-nowrap">
                                  <span
                                    className={
                                      payStatusLabel === 'Lunas'
                                        ? 'text-emerald-700 dark:text-[#CDF22B] font-bold'
                                        : payStatusLabel === 'Gagal / Batal'
                                          ? 'text-red-600 dark:text-red-400 font-bold'
                                          : 'text-[#1E45FB] dark:text-[#7896FF] font-bold'
                                    }
                                  >
                                    {payStatusLabel}
                                  </span>
                                </td>
                                <td className="py-3.5 px-5 text-xs whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1.5 font-semibold ${
                                      statusInfo.tone === 'success'
                                        ? 'text-emerald-700 dark:text-[#CDF22B]'
                                        : statusInfo.tone === 'danger'
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-[#1E45FB] dark:text-[#7896FF]'
                                    }`}
                                  >
                                    {statusInfo.tone === 'success' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Clock className="w-3.5 h-3.5" />
                                    )}
                                    {statusInfo.label}
                                  </span>
                                </td>
                                <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPendingCheckoutOrderNumber(ord.orderNumber);
                                      navigate('checkout');
                                    }}
                                    className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                                  >
                                    {ord.status === 'pending_payment'
                                      ? 'Bayar Sekarang'
                                      : 'Detail Transaksi'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {tab === 'notifications' && (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6">
                  <div className="flex items-center justify-between mb-5">
                    <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
                      Notifikasi Transaksi & Akun
                    </h2>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkNotificationsRead()}
                        className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                      >
                        Tandai semua dibaca
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-10 text-center text-sm text-zinc-500">
                      Belum ada notifikasi.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E5E5E5] dark:divide-zinc-800">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-4 flex items-start justify-between gap-4">
                          <div>
                            <p
                              className={`text-sm ${
                                n.isRead
                                  ? 'font-medium text-zinc-700 dark:text-zinc-300'
                                  : 'font-bold text-[#111111] dark:text-[#FFFFFF]'
                              }`}
                            >
                              {n.title}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                              {n.message}
                            </p>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                            {formatDateID(n.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'profile' && (
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6 max-w-xl space-y-4"
                >
                  <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
                    Pengaturan Profil
                  </h2>
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                      Email
                    </label>
                    <input
                      type="email"
                      disabled
                      value={user.email}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-zinc-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                      Nomor WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-5 py-2.5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-bold transition-all active:scale-[0.97] cursor-pointer disabled:opacity-50"
                  >
                    {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </form>
              )}

              {tab === 'help' && (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFFFFF]">
                    Pusat Bantuan & Garansi Pelanggan
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Apabila Anda mengalami kendala aktivasi, keterlambatan pengiriman stok manual, atau ingin mengajukan klaim garansi masa aktif, sertakan nomor pesanan (`MNS-...`) saat menghubungi tim dukungan MansyrStoree:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111]">
                      <p className="text-xs text-zinc-500">Email Dukungan</p>
                      <p className="text-sm font-bold text-[#1E45FB] dark:text-[#CDF22B] mt-1">
                        {settings['support_email'] || 'support@mansyrstore.id'}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111]">
                      <p className="text-xs text-zinc-500">WhatsApp Resmi</p>
                      <a
                        href="https://wa.me/6281459141989"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-sm font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline mt-1"
                      >
                        {settings['support_whatsapp'] || '+62 814-5914-1989'}
                      </a>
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
