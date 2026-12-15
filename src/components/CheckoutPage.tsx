import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatDateID, formatIDR, translatePaymentMethod } from '../lib/format.ts';
import { loadMidtransSnapScript } from '../lib/snap.ts';
import { OFFICIAL_WHATSAPP_DISPLAY, buildWhatsAppChatAdminUrl } from '../lib/whatsapp.ts';
import type { CustomerOrderRecord, OrderRecord } from '../types/store.ts';
import { BrandMark } from './BrandMark.tsx';

type CheckoutStep = 'form' | 'confirm' | 'payment';

function makeIdempotencyKey(): string {
  return `idem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getPaymentStatusBadgeClass(status: string): string {
  switch (status) {
    case 'BERHASIL DIBAYAR':
      return 'bg-[#CDF22B] text-[#111111] border-[#b7dc19]';
    case 'KADALUWARSA':
    case 'DIBATALKAN':
    case 'GAGAL':
      return 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30';
    default:
      return 'bg-[#1E45FB]/12 text-[#1E45FB] dark:text-[#7896FF] border-[#1E45FB]/30';
  }
}

export function CheckoutPage() {
  const {
    user,
    checkoutItem,
    checkoutSessionKey,
    updateCheckoutQuantity,
    clearCheckoutItem,
    navigate,
    pendingCheckoutOrderNumber,
    setPendingCheckoutOrderNumber,
    midtransMode,
    midtransClientKey,
    refreshCatalog,
    showToast,
  } = useStore();

  const [step, setStep] = useState<CheckoutStep>('form');
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerWhatsapp, setCustomerWhatsapp] = useState(user?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [simulatingOutcome, setSimulatingOutcome] = useState<string | null>(null);
  const [simMethod, setSimMethod] = useState<'qris' | 'bca_va' | 'gopay'>('qris');
  const [savedOrder, setSavedOrder] = useState<CustomerOrderRecord | null>(null);
  const [activeMidtransMode, setActiveMidtransMode] = useState<
    'production' | 'sandbox' | 'simulation'
  >(midtransMode);
  const [snapReady, setSnapReady] = useState(false);

  // Legacy authenticated order viewer if opened from customer dashboard
  const [legacyOrder, setLegacyOrder] = useState<OrderRecord | null>(null);

  const submittingLockRef = useRef(false);

  useEffect(() => {
    setActiveMidtransMode(midtransMode);
  }, [midtransMode]);

  useEffect(() => {
    if (midtransClientKey && midtransMode !== 'simulation') {
      void loadMidtransSnapScript(midtransClientKey, midtransMode).then((ok) => {
        setSnapReady(ok);
      });
    } else {
      setSnapReady(false);
    }
  }, [midtransClientKey, midtransMode]);

  useEffect(() => {
    if (user) {
      if (!customerName) setCustomerName(user.name);
      if (!customerWhatsapp) setCustomerWhatsapp(user.phone);
      if (!customerEmail) setCustomerEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    setImgError(false);
    setIdempotencyKey(makeIdempotencyKey());
    if (checkoutItem && step === 'payment') {
      setStep('form');
      setSavedOrder(null);
    }
  }, [checkoutItem?.productId, checkoutItem?.durationLabel, checkoutItem?.quantity]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    if (pendingCheckoutOrderNumber && user) {
      void (async () => {
        try {
          const data = await apiFetch<{
            order: OrderRecord;
            items: OrderRecord['items'];
            payment: OrderRecord['payment'];
          }>(`/api/orders/${pendingCheckoutOrderNumber}`, { requireAuth: true });
          setLegacyOrder({
            ...data.order,
            items: data.items,
            payment: data.payment,
          });
        } catch {
          // ignore
        } finally {
          setPendingCheckoutOrderNumber(null);
        }
      })();
    }
  }, [pendingCheckoutOrderNumber, user, setPendingCheckoutOrderNumber]);

  const pollOrderStatus = useCallback(
    async (orderNumber: string, silent = false) => {
      if (!silent) setCheckingStatus(true);
      try {
        const res = await fetch(
          `/api/customer-orders/${encodeURIComponent(orderNumber)}/status`,
          {
            headers: {
              'x-cart-session': checkoutSessionKey,
            },
          },
        );
        const data = (await res.json()) as {
          order?: CustomerOrderRecord;
          items?: CustomerOrderRecord['items'];
          midtransMode?: 'production' | 'sandbox' | 'simulation';
          error?: string;
        };
        if (res.ok && data.order && data.items) {
          setSavedOrder({ ...data.order, items: data.items });
          if (data.midtransMode) setActiveMidtransMode(data.midtransMode);
          if (!silent) {
            if (data.order.status === 'BERHASIL DIBAYAR') {
              showToast('Pembayaran berhasil diverifikasi!', 'success');
              void refreshCatalog();
            } else {
              showToast(`Status saat ini: ${data.order.status}`, 'info');
            }
          }
        }
      } catch {
        if (!silent) {
          showToast('Gagal memeriksa status pembayaran.', 'error');
        }
      } finally {
        if (!silent) setCheckingStatus(false);
      }
    },
    [checkoutSessionKey, refreshCatalog, showToast],
  );

  // Auto-poll backend status while waiting for Midtrans webhook / verification
  useEffect(() => {
    if (
      step !== 'payment' ||
      !savedOrder ||
      savedOrder.status !== 'MENUNGGU PEMBAYARAN'
    ) {
      return;
    }

    const timer = setInterval(() => {
      void pollOrderStatus(savedOrder.orderNumber, true);
    }, 4500);

    return () => clearInterval(timer);
  }, [step, savedOrder?.orderNumber, savedOrder?.status, pollOrderStatus]);

  const openSnapPopup = useCallback(
    async (order: CustomerOrderRecord, mode: 'production' | 'sandbox' | 'simulation') => {
      if (!order.snapToken || mode === 'simulation') return false;

      let ready = snapReady && Boolean(window.snap);
      if (!ready && midtransClientKey) {
        ready = await loadMidtransSnapScript(midtransClientKey, mode);
        setSnapReady(ready);
      }

      if (!ready || !window.snap) {
        return false;
      }

      window.snap.pay(order.snapToken, {
        onSuccess: () => {
          showToast(
            'Pembayaran diterima. Memverifikasi status dengan server...',
            'info',
          );
          // NEVER mark order paid on client; verify strictly via backend API/webhook
          void pollOrderStatus(order.orderNumber, false);
        },
        onPending: () => {
          showToast(
            'Menunggu penyelesaian pembayaran Anda. Status akan diperbarui otomatis.',
            'info',
          );
          void pollOrderStatus(order.orderNumber, true);
        },
        onError: () => {
          showToast('Terjadi kendala pada proses pembayaran Midtrans.', 'error');
          void pollOrderStatus(order.orderNumber, true);
        },
        onClose: () => {
          void pollOrderStatus(order.orderNumber, true);
        },
      });
      return true;
    },
    [midtransClientKey, pollOrderStatus, showToast, snapReady],
  );

  const totalAmount = checkoutItem ? checkoutItem.unitPrice * checkoutItem.quantity : 0;

  const validateCheckoutInputs = (): string | null => {
    if (!checkoutItem) {
      return 'Silakan pilih produk terlebih dahulu.';
    }
    if (checkoutItem.quantity < 1 || checkoutItem.unitPrice <= 0) {
      return `Produk ${checkoutItem.name} belum memiliki harga atau jumlah yang valid.`;
    }
    if (customerName.trim().length < 2) {
      return 'Nama lengkap wajib diisi.';
    }
    const digits = customerWhatsapp.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 16) {
      return 'Nomor WhatsApp pembeli wajib diisi dengan valid (minimal 8 digit).';
    }
    if (customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      return 'Format email tidak valid.';
    }
    return null;
  };

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCheckoutInputs();
    if (err) {
      setFormError(err);
      showToast(err, 'error');
      return;
    }
    setFormError(null);
    setIdempotencyKey(makeIdempotencyKey());
    setStep('confirm');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePayWithMidtrans = async () => {
    if (submittingLockRef.current) return;
    const err = validateCheckoutInputs();
    if (err || !checkoutItem) {
      setFormError(err || 'Pilih produk terlebih dahulu.');
      setStep('form');
      showToast(err || 'Pilih produk terlebih dahulu.', 'error');
      return;
    }

    submittingLockRef.current = true;
    setSubmittingPayment(true);
    try {
      const res = await fetch('/api/customer-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cart-session': checkoutSessionKey,
        },
        body: JSON.stringify({
          sessionKey: checkoutSessionKey,
          idempotencyKey,
          customerName: customerName.trim(),
          customerWhatsapp: customerWhatsapp.trim(),
          customerEmail: customerEmail.trim(),
          notes: notes.trim(),
          items: [
            {
              productId: checkoutItem.productId,
              durationLabel: checkoutItem.durationLabel,
              durationMonths: checkoutItem.durationMonths,
              quantity: checkoutItem.quantity,
            },
          ],
        }),
      });

      const data = (await res.json()) as {
        order?: CustomerOrderRecord;
        items?: CustomerOrderRecord['items'];
        midtransMode?: 'production' | 'sandbox' | 'simulation';
        error?: string;
      };

      if (!res.ok || !data.order || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'Gagal membuat transaksi pembayaran.');
      }

      const fullOrder: CustomerOrderRecord = {
        ...data.order,
        items: data.items,
      };
      const nextMode = data.midtransMode || midtransMode;

      setSavedOrder(fullOrder);
      setActiveMidtransMode(nextMode);
      setStep('payment');
      clearCheckoutItem();

      if (nextMode !== 'simulation') {
        const opened = await openSnapPopup(fullOrder, nextMode);
        if (!opened) {
          showToast(
            'Sesi pembayaran Midtrans siap. Klik tombol Buka Pembayaran Midtrans untuk melanjutkan.',
            'info',
          );
        }
      } else {
        showToast(
          `Transaksi ${fullOrder.orderNumber} dibuat (Sandbox Simulation).`,
          'success',
        );
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal membuat transaksi pembayaran.',
        'error',
      );
    } finally {
      submittingLockRef.current = false;
      setSubmittingPayment(false);
    }
  };

  const handleSimulateMidtrans = async (
    outcome: 'settlement' | 'expire' | 'cancel' | 'deny',
  ) => {
    if (!savedOrder) return;
    setSimulatingOutcome(outcome);
    try {
      const res = await fetch(
        `/api/customer-orders/${encodeURIComponent(savedOrder.orderNumber)}/simulate-midtrans`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-cart-session': checkoutSessionKey,
          },
          body: JSON.stringify({
            outcome,
            paymentMethod: simMethod,
          }),
        },
      );
      const data = (await res.json()) as {
        order?: CustomerOrderRecord;
        items?: CustomerOrderRecord['items'];
        error?: string;
      };
      if (!res.ok || !data.order || !data.items) {
        throw new Error(data.error || 'Gagal memproses simulasi pembayaran.');
      }
      setSavedOrder({ ...data.order, items: data.items });
      if (data.order.status === 'BERHASIL DIBAYAR') {
        showToast('Pembayaran terverifikasi (BERHASIL DIBAYAR)!', 'success');
        void refreshCatalog();
      } else {
        showToast(`Status transaksi: ${data.order.status}`, 'info');
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Simulasi pembayaran gagal.',
        'error',
      );
    } finally {
      setSimulatingOutcome(null);
    }
  };

  if (legacyOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
              Detail Pesanan {legacyOrder.orderNumber}
            </h1>
            <button
              type="button"
              onClick={() => {
                setLegacyOrder(null);
                navigate('dashboard');
              }}
              className="px-4 py-2 rounded-xl bg-[#CDF22B] text-[#111111] text-xs font-bold cursor-pointer"
            >
              Kembali ke Pesanan
            </button>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Total: <strong className="font-mono">{formatIDR(legacyOrder.totalAmount)}</strong>
          </p>
        </div>
      </div>
    );
  }

  // STEP 3: MIDTRANS SNAP PAYMENT & VERIFIED STATUS VIEW
  if (step === 'payment' && savedOrder) {
    const orderedItem = savedOrder.items[0];
    const isPaid = savedOrder.status === 'BERHASIL DIBAYAR';
    const isPending = savedOrder.status === 'MENUNGGU PEMBAYARAN';
    const isTerminalFailure =
      savedOrder.status === 'KADALUWARSA' ||
      savedOrder.status === 'DIBATALKAN' ||
      savedOrder.status === 'GAGAL';

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_12px_rgba(17,17,17,0.05)] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5E5E5] dark:border-zinc-800">
            <div>
              <div className="inline-flex items-center gap-2 mb-2">
                <BrandMark className="w-6 h-6" />
                <span className="font-display text-sm font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                  MansyrStoree
                </span>
                <span className="text-zinc-400">·</span>
                <span className="font-mono text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                  {savedOrder.orderNumber}
                </span>
              </div>
              <h1 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#FFFFFF] flex items-center gap-2.5">
                {isPaid ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-[#CDF22B] shrink-0" />
                ) : isTerminalFailure ? (
                  <XCircle className="w-6 h-6 text-red-600 dark:text-red-400 shrink-0" />
                ) : (
                  <Clock className="w-6 h-6 text-[#1E45FB] dark:text-[#CDF22B] shrink-0" />
                )}
                <span>
                  {isPaid
                    ? 'Pembayaran Berhasil Diverifikasi'
                    : isTerminalFailure
                      ? `Transaksi ${savedOrder.status}`
                      : 'Menunggu Pembayaran Midtrans'}
                </span>
              </h1>
              <p className="mt-1 text-xs font-mono text-zinc-500 dark:text-zinc-400">
                Dibuat: {formatDateID(savedOrder.createdAt)}
                {savedOrder.paidAt ? ` · Dibayar: ${formatDateID(savedOrder.paidAt)}` : ''}
              </p>
            </div>

            <span
              className={`self-start px-3.5 py-1.5 rounded-lg border text-xs font-extrabold whitespace-nowrap ${getPaymentStatusBadgeClass(
                savedOrder.status,
              )}`}
            >
              {savedOrder.status}
            </span>
          </div>

          {/* Pending Payment Action Box */}
          {isPending && (
            <div className="p-5 rounded-2xl border border-[#1E45FB]/25 bg-[#1E45FB]/6 dark:bg-[#1E45FB]/15 space-y-4">
              {activeMidtransMode !== 'simulation' ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF]">
                      Selesaikan Pembayaran melalui Midtrans Snap (
                      {activeMidtransMode === 'production' ? 'Live' : 'Sandbox'})
                    </p>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                      Pilih QRIS, GoPay, Virtual Account, atau metode pembayaran yang tersedia di jendela Midtrans Snap. Status hanya akan berubah setelah verifikasi server.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openSnapPopup(savedOrder, activeMidtransMode)}
                      className="h-11 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-xs font-extrabold inline-flex items-center gap-2 transition-all active:scale-[0.97] cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Buka Pembayaran Midtrans</span>
                    </button>
                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => void pollOrderStatus(savedOrder.orderNumber, false)}
                      className="h-11 px-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] text-xs font-bold text-[#111111] dark:text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>Cek Status</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF] flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                        Midtrans Sandbox Simulation Mode
                      </p>
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                        `MIDTRANS_SERVER_KEY` belum disetel pada environment. Gunakan simulasi terverifikasi SHA-512 di bawah untuk menguji status pembayaran Sandbox secara end-to-end.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 mr-1">
                      Saluran Simulasi:
                    </span>
                    {(
                      [
                        { id: 'qris', label: 'QRIS' },
                        { id: 'gopay', label: 'GoPay' },
                        { id: 'bca_va', label: 'BCA Virtual Account' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSimMethod(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          simMethod === m.id
                            ? 'bg-[#1E45FB] text-[#FFFFFF] border-[#1E45FB]'
                            : 'bg-[#FFFFFF] dark:bg-[#111111] text-[#111111] dark:text-zinc-200 border-[#E5E5E5] dark:border-zinc-700'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={Boolean(simulatingOutcome)}
                      onClick={() => void handleSimulateMidtrans('settlement')}
                      className="h-11 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] disabled:opacity-50 text-[#111111] text-xs font-extrabold inline-flex items-center gap-2 transition-all active:scale-[0.97] cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {simulatingOutcome === 'settlement'
                          ? 'Memverifikasi Webhook...'
                          : 'Simulasi Bayar Berhasil'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(simulatingOutcome)}
                      onClick={() => void handleSimulateMidtrans('expire')}
                      className="h-11 px-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] hover:border-red-400 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                    >
                      Simulasi Kadaluwarsa
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(simulatingOutcome)}
                      onClick={() => void handleSimulateMidtrans('cancel')}
                      className="h-11 px-4 rounded-xl border border-red-500/30 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                    >
                      Batalkan Transaksi
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Paid Confirmation Banner */}
          {isPaid && (
            <div className="p-5 rounded-2xl border border-[#CDF22B] bg-[#CDF22B]/20 dark:bg-[#CDF22B]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                  Pembayaran Lunas & Terverifikasi Server
                </p>
                <p className="text-xs text-zinc-700 dark:text-zinc-300">
                  Terima kasih, {savedOrder.customerName}! Transaksi Anda sebesar{' '}
                  <strong className="font-mono">{formatIDR(savedOrder.totalAmount)}</strong> telah berhasil dibayar melalui{' '}
                  <strong>{translatePaymentMethod(savedOrder.paymentMethod)}</strong>. Tim kami segera mengirimkan akses produk ke kontak Anda.
                </p>
              </div>
              <a
                href={buildWhatsAppChatAdminUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 rounded-xl border border-[#111111]/20 dark:border-zinc-700 bg-[#FFFFFF] dark:bg-[#111111] text-xs font-bold text-[#111111] dark:text-[#FFFFFF] hover:border-[#1E45FB] inline-flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Butuh Bantuan? ({OFFICIAL_WHATSAPP_DISPLAY})
              </a>
            </div>
          )}

          {/* Terminal Failure Banner */}
          {isTerminalFailure && (
            <div className="p-4 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 flex items-start gap-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Transaksi berstatus {savedOrder.status}.</p>
                <p className="mt-0.5">
                  Silakan pilih produk kembali dari katalog untuk membuat transaksi pembayaran baru.
                </p>
              </div>
            </div>
          )}

          {/* Order Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] space-y-1.5">
              <p className="font-bold text-[#111111] dark:text-[#FFFFFF] mb-2">DATA PEMBELI</p>
              <p>
                <span className="text-zinc-500">Nama:</span>{' '}
                <strong className="text-[#111111] dark:text-white">{savedOrder.customerName}</strong>
              </p>
              <p>
                <span className="text-zinc-500">WhatsApp:</span>{' '}
                <strong className="font-mono text-[#111111] dark:text-white">
                  {savedOrder.customerWhatsapp}
                </strong>
              </p>
              {savedOrder.customerEmail && (
                <p>
                  <span className="text-zinc-500">Email:</span>{' '}
                  <strong className="text-[#111111] dark:text-white">
                    {savedOrder.customerEmail}
                  </strong>
                </p>
              )}
              {savedOrder.notes && (
                <p>
                  <span className="text-zinc-500">Catatan:</span>{' '}
                  <strong className="text-[#111111] dark:text-white">{savedOrder.notes}</strong>
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] space-y-1.5">
              <p className="font-bold text-[#111111] dark:text-[#FFFFFF] mb-2">
                RINCIAN PEMBAYARAN
              </p>
              {orderedItem && (
                <p className="text-[#111111] dark:text-zinc-200 font-semibold">
                  {orderedItem.productName} ({orderedItem.durationLabel}) · {orderedItem.quantity} ×{' '}
                  {formatIDR(orderedItem.unitPrice)}
                </p>
              )}
              <p className="font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
                {formatIDR(savedOrder.totalAmount)}
              </p>
              <p className="text-zinc-500 dark:text-zinc-400">
                Metode:{' '}
                <strong className="text-[#111111] dark:text-zinc-200">
                  {translatePaymentMethod(savedOrder.paymentMethod)}
                </strong>
                {' · '}Status:{' '}
                <strong className="text-[#111111] dark:text-zinc-200">{savedOrder.status}</strong>
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E5E5] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setSavedOrder(null);
                setStep('form');
                navigate('home');
              }}
              className="h-11 px-5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 text-xs font-bold text-[#111111] dark:text-[#FFFFFF] hover:border-[#1E45FB] cursor-pointer"
            >
              Kembali ke Katalog
            </button>

            <a
              href={buildWhatsAppChatAdminUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-zinc-500 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] hover:underline"
            >
              Kontak Bantuan: {OFFICIAL_WHATSAPP_DISPLAY}
            </a>
          </div>
        </div>
      </div>
    );
  }

  // EMPTY STATE: NO PRODUCT SELECTED
  if (!checkoutItem) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F4F4F4] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-zinc-800 flex items-center justify-center text-[#1E45FB] dark:text-[#CDF22B]">
          <ShoppingBag className="w-7 h-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
          Belum Ada Produk Dipilih
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Pilih produk dari katalog dan klik tombol Beli Sekarang untuk melanjutkan ke pembayaran Midtrans.
        </p>
        <button
          type="button"
          onClick={() => navigate('home')}
          className="mt-6 h-11 px-6 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-extrabold transition-all active:scale-[0.97] cursor-pointer"
        >
          Pilih Produk di Katalog
        </button>
      </div>
    );
  }

  // STEP 2: RINGKASAN PESANAN & TOMBOL BAYAR SEKARANG (MIDTRANS SNAP)
  if (step === 'confirm') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <button
          type="button"
          onClick={() => setStep('form')}
          className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] mb-6 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali Edit Pesanan
        </button>

        <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_12px_rgba(17,17,17,0.05)] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E5E5] dark:border-zinc-800">
            <div>
              <p className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B]">
                Langkah 2 dari 2 · Ringkasan & Pembayaran Otomatis
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-[#FFFFFF]">
                Ringkasan Pesanan
              </h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Periksa kembali detail produk dan data pembeli sebelum membuka pembayaran Midtrans Snap.
              </p>
            </div>

            <span className="self-start px-3 py-1 rounded-lg bg-[#1E45FB]/10 dark:bg-[#1E45FB]/20 border border-[#1E45FB]/25 text-[11px] font-bold text-[#1E45FB] dark:text-[#7896FF] whitespace-nowrap">
              Midtrans Snap ({activeMidtransMode === 'production' ? 'Live' : 'Sandbox'})
            </span>
          </div>

          {/* Data Pembeli Summary */}
          <div className="p-5 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                Nama Pembeli
              </span>
              <span className="font-bold text-[#111111] dark:text-[#FFFFFF]">
                {customerName.trim()}
              </span>
            </div>
            <div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                Nomor WhatsApp
              </span>
              <span className="font-mono font-bold text-[#111111] dark:text-[#FFFFFF]">
                {customerWhatsapp.trim()}
              </span>
            </div>
            {customerEmail.trim() && (
              <div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                  Email
                </span>
                <span className="font-semibold text-[#111111] dark:text-[#FFFFFF]">
                  {customerEmail.trim()}
                </span>
              </div>
            )}
            {notes.trim() && (
              <div className="sm:col-span-2">
                <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                  Catatan Pesanan
                </span>
                <span className="font-medium text-[#111111] dark:text-[#FFFFFF]">
                  {notes.trim()}
                </span>
              </div>
            )}
          </div>

          {/* Produk Dipilih */}
          <div>
            <h2 className="text-sm font-bold text-[#111111] dark:text-[#FFFFFF] mb-3">
              Produk yang Dipesan
            </h2>
            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#111111] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-2.5 flex items-center justify-center shrink-0">
                  {!imgError && checkoutItem.imageUrl ? (
                    <img
                      src={checkoutItem.imageUrl}
                      alt={`Logo ${checkoutItem.name}`}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Layers className="w-6 h-6 text-[#1E45FB]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-[#111111] dark:text-[#FFFFFF] truncate">
                    {checkoutItem.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Durasi:{' '}
                    <strong className="text-[#111111] dark:text-zinc-200">
                      {checkoutItem.durationLabel}
                    </strong>{' '}
                    · Harga:{' '}
                    <strong className="font-mono text-[#111111] dark:text-zinc-200">
                      {formatIDR(checkoutItem.unitPrice)}
                    </strong>{' '}
                    · Jumlah:{' '}
                    <strong className="font-mono text-[#111111] dark:text-zinc-200">
                      {checkoutItem.quantity}
                    </strong>
                  </p>
                </div>
              </div>

              <span className="font-mono text-lg font-extrabold tabular-nums text-[#1E45FB] dark:text-[#7896FF] shrink-0">
                {formatIDR(totalAmount)}
              </span>
            </div>
          </div>

          {/* Total Pembayaran */}
          <div className="p-5 rounded-xl bg-[#1E45FB]/6 dark:bg-[#1E45FB]/15 border border-[#1E45FB]/20 flex items-center justify-between gap-4">
            <div>
              <span className="text-base font-bold text-[#111111] dark:text-[#FFFFFF] block">
                Total Pembayaran
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                QRIS, e-Wallet & Virtual Account via Midtrans Snap
              </span>
            </div>
            <span className="font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
              {formatIDR(totalAmount)}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-zinc-800 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={submittingPayment}
              onClick={() => setStep('form')}
              className="h-12 px-5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 hover:border-[#1E45FB] text-sm font-bold text-[#111111] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-2 transition-all active:scale-[0.97] cursor-pointer disabled:opacity-50"
            >
              <Edit3 className="w-4 h-4" />
              <span>Kembali Edit Pesanan</span>
            </button>

            <button
              type="button"
              disabled={submittingPayment}
              onClick={() => void handlePayWithMidtrans()}
              className="flex-1 h-12 px-6 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(205,242,43,0.4)] disabled:opacity-50 text-[#111111] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.97] cursor-pointer"
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>
                {submittingPayment
                  ? 'Membuat Sesi Midtrans...'
                  : 'Bayar Sekarang'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STEP 1: CHECKOUT FORM (DATA PEMBELI + PRODUK DIPILIH)
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <button
        type="button"
        onClick={() => navigate('home')}
        className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#1E45FB] dark:hover:text-[#CDF22B] mb-6 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Kembali ke Katalog
      </button>

      <div className="mb-8">
        <p className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B]">
          Langkah 1 dari 2 · Formulir Checkout
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
          Checkout Pesanan
        </h1>
      </div>

      <form
        onSubmit={handleProceedToConfirm}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
      >
        {/* Left: Formulir Data Pembeli */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] space-y-5">
            <h2 className="font-display text-lg font-extrabold text-[#111111] dark:text-[#FFFFFF]">
              Data Pembeli
            </h2>

            {formError && (
              <div className="p-3.5 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-xs font-semibold text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="checkout-name"
                  className="block text-xs font-bold text-[#111111] dark:text-zinc-200 mb-1.5"
                >
                  Nama Lengkap <span className="text-red-500">*</span>
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>

              <div>
                <label
                  htmlFor="checkout-wa"
                  className="block text-xs font-bold text-[#111111] dark:text-zinc-200 mb-1.5"
                >
                  Nomor WhatsApp Pembeli <span className="text-red-500">*</span>
                </label>
                <input
                  id="checkout-wa"
                  type="tel"
                  required
                  value={customerWhatsapp}
                  onChange={(e) => setCustomerWhatsapp(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm font-mono text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="checkout-email"
                className="block text-xs font-bold text-[#111111] dark:text-zinc-200 mb-1.5"
              >
                Email (Opsional)
              </label>
              <input
                id="checkout-email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-notes"
                className="block text-xs font-bold text-[#111111] dark:text-zinc-200 mb-1.5"
              >
                Catatan Pesanan (Opsional)
              </label>
              <textarea
                id="checkout-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Mohon proses ke email saya, atau catatan khusus lainnya."
                className="w-full p-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
              />
            </div>
          </div>
        </div>

        {/* Right: Produk Dipilih, Jumlah, & Total Harga */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-[0_2px_10px_rgba(17,17,17,0.04)] p-6 space-y-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-[#111111] dark:text-[#FFFFFF]">
              Produk Dipilih
            </h2>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="text-xs font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
            >
              Ganti Produk
            </button>
          </div>

          <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl bg-[#FFFFFF] border border-[#E5E5E5] p-2.5 flex items-center justify-center shrink-0">
              {!imgError && checkoutItem.imageUrl ? (
                <img
                  src={checkoutItem.imageUrl}
                  alt={`Logo ${checkoutItem.name}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Layers className="w-6 h-6 text-[#1E45FB]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-base font-extrabold text-[#111111] dark:text-[#FFFFFF] truncate">
                {checkoutItem.name}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {checkoutItem.accountType} · {checkoutItem.warrantyInfo}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-sm pt-2 border-t border-[#E5E5E5] dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">Durasi Produk</span>
              <span className="font-bold text-[#111111] dark:text-[#FFFFFF]">
                {checkoutItem.durationLabel}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-zinc-400">Harga Satuan</span>
              <span className="font-mono font-bold tabular-nums text-[#111111] dark:text-[#FFFFFF]">
                {formatIDR(checkoutItem.unitPrice)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label
                htmlFor="checkout-qty-input"
                className="text-zinc-600 dark:text-zinc-400 font-medium"
              >
                Jumlah Pembelian
              </label>
              <div className="inline-flex items-center rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] overflow-hidden">
                <button
                  type="button"
                  onClick={() => updateCheckoutQuantity(checkoutItem.quantity - 1)}
                  disabled={checkoutItem.quantity <= 1}
                  aria-label="Kurangi jumlah pembelian"
                  className="w-9 h-9 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#E5E5E5]/60 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  id="checkout-qty-input"
                  type="number"
                  min={1}
                  max={checkoutItem.maxQuantity}
                  value={checkoutItem.quantity}
                  onChange={(e) => updateCheckoutQuantity(Number(e.target.value))}
                  className="w-12 h-9 text-center font-mono text-sm font-extrabold tabular-nums bg-transparent text-[#111111] dark:text-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => updateCheckoutQuantity(checkoutItem.quantity + 1)}
                  disabled={checkoutItem.quantity >= checkoutItem.maxQuantity}
                  aria-label="Tambah jumlah pembelian"
                  className="w-9 h-9 inline-flex items-center justify-center text-[#111111] dark:text-[#FFFFFF] hover:bg-[#E5E5E5]/60 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E5E5E5] dark:border-zinc-800 flex justify-between items-baseline">
            <span className="font-bold text-[#111111] dark:text-[#FFFFFF]">
              Total Harga
            </span>
            <span className="font-mono text-2xl font-extrabold tabular-nums text-[#1E45FB] dark:text-[#CDF22B]">
              {formatIDR(totalAmount)}
            </span>
          </div>

          <button
            type="submit"
            className="w-full h-12 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] text-[#111111] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.97] cursor-pointer"
          >
            <span>Lanjut ke Ringkasan Pesanan</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
            Pembayaran diproses otomatis dan aman melalui Midtrans Snap.
          </p>
        </div>
      </form>
    </div>
  );
}
