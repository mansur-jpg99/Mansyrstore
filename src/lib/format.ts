export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateID(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function translateOrderStatus(status: string): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  switch (status) {
    case 'completed':
      return { label: 'Selesai', tone: 'success' };
    case 'processing':
      return { label: 'Diproses', tone: 'warning' };
    case 'paid':
      return { label: 'Dibayar', tone: 'success' };
    case 'pending_payment':
      return { label: 'Menunggu Pembayaran', tone: 'warning' };
    case 'failed':
    case 'cancelled':
      return { label: 'Dibatalkan', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function translatePaymentMethod(method: string): string {
  switch (method) {
    case 'midtrans_snap':
      return 'Midtrans Snap';
    case 'midtrans_qris':
    case 'qris':
    case 'other_qris':
      return 'QRIS';
    case 'gopay':
      return 'GoPay';
    case 'shopeepay':
      return 'ShopeePay';
    case 'dana':
      return 'DANA';
    case 'ovo':
      return 'OVO';
    case 'midtrans_va_bca':
    case 'bca_va':
      return 'BCA Virtual Account';
    case 'midtrans_va_mandiri':
    case 'echannel':
      return 'Mandiri Virtual Account';
    case 'midtrans_va_other':
    case 'bank_transfer':
      return 'Virtual Account Bank';
    case 'bni_va':
      return 'BNI Virtual Account';
    case 'bri_va':
      return 'BRI Virtual Account';
    case 'permata_va':
      return 'Permata Virtual Account';
    case 'credit_card':
      return 'Kartu Kredit / Debit';
    case 'cstore':
      return 'Gerai Retail (Alfamart / Indomaret)';
    default:
      return method || 'Midtrans Snap';
  }
}
