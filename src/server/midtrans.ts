import crypto from 'crypto';

const SANDBOX_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');

export type CustomerOrderPaymentStatus =
  | 'MENUNGGU PEMBAYARAN'
  | 'BERHASIL DIBAYAR'
  | 'KADALUWARSA'
  | 'DIBATALKAN'
  | 'GAGAL';

export function isMidtransConfigured(): boolean {
  return Boolean(process.env['MIDTRANS_SERVER_KEY']?.trim());
}

export function getMidtransMode(): 'production' | 'sandbox' | 'simulation' {
  if (!isMidtransConfigured()) return 'simulation';
  return process.env['MIDTRANS_IS_PRODUCTION'] === 'true' ? 'production' : 'sandbox';
}

function getEffectiveSigningKey(): string {
  return process.env['MIDTRANS_SERVER_KEY']?.trim() || SANDBOX_FALLBACK_KEY;
}

export function mapMidtransStatusToOrderStatus(
  transactionStatus: string,
  fraudStatus?: string,
): CustomerOrderPaymentStatus {
  const status = (transactionStatus || '').toLowerCase().trim();
  const fraud = (fraudStatus || '').toLowerCase().trim();

  if (status === 'settlement' || (status === 'capture' && fraud !== 'challenge')) {
    return 'BERHASIL DIBAYAR';
  }
  if (status === 'expire') {
    return 'KADALUWARSA';
  }
  if (status === 'cancel') {
    return 'DIBATALKAN';
  }
  if (status === 'deny' || status === 'failure') {
    return 'GAGAL';
  }
  return 'MENUNGGU PEMBAYARAN';
}

export function computeMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
): string {
  const serverKey = getEffectiveSigningKey();
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');
}

export function verifyMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  receivedSignature: string,
): boolean {
  if (!receivedSignature || !orderId || !statusCode || !grossAmount) return false;
  const expected = computeMidtransSignature(orderId, statusCode, grossAmount);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(receivedSignature.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function createMidtransTransaction(params: {
  orderNumber: string;
  grossAmount: number;
  paymentMethod?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  items: Array<{ id: number; name: string; price: number; quantity: number }>;
}): Promise<{
  mode: 'production' | 'sandbox' | 'simulation';
  snapToken: string;
  snapRedirectUrl: string;
  vaNumber: string | null;
  qrString: string | null;
}> {
  const mode = getMidtransMode();
  const serverKey = process.env['MIDTRANS_SERVER_KEY']?.trim();
  const method = params.paymentMethod || 'midtrans_snap';

  const phoneDigits = params.customerPhone.replace(/\D/g, '');
  const safeEmail =
    params.customerEmail && params.customerEmail.includes('@')
      ? params.customerEmail.trim()
      : `${phoneDigits || 'buyer'}@customer.mansyrstore.id`;

  if (serverKey) {
    const baseUrl =
      mode === 'production'
        ? 'https://app.midtrans.com/snap/v1/transactions'
        : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

    const enabledPayments =
      method === 'midtrans_qris'
        ? ['gopay', 'shopeepay', 'other_qris']
        : method === 'midtrans_va_bca'
          ? ['bca_va']
          : method === 'midtrans_va_mandiri'
            ? ['echannel']
            : method === 'midtrans_va_other'
              ? ['bni_va', 'bri_va', 'permata_va']
              : undefined;

    const authHeader = Buffer.from(`${serverKey}:`).toString('base64');
    const bodyPayload: Record<string, unknown> = {
      transaction_details: {
        order_id: params.orderNumber,
        gross_amount: params.grossAmount,
      },
      customer_details: {
        first_name: params.customerName.slice(0, 60),
        email: safeEmail,
        phone: params.customerPhone || undefined,
      },
      item_details: params.items.map((item) => ({
        id: String(item.id),
        price: item.price,
        quantity: item.quantity,
        name: item.name.slice(0, 50),
      })),
    };

    if (enabledPayments) {
      bodyPayload['enabled_payments'] = enabledPayments;
    }

    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${authHeader}`,
      },
      body: JSON.stringify(bodyPayload),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.error('Midtrans Snap API error:', response.status, errBody);
      throw new Error('Gagal membuat sesi pembayaran Midtrans.');
    }

    const data = (await response.json()) as { token: string; redirect_url: string };
    return {
      mode,
      snapToken: data.token,
      snapRedirectUrl: data.redirect_url,
      vaNumber: null,
      qrString: null,
    };
  }

  // Simulation mode when MIDTRANS_SERVER_KEY is not configured yet
  const simToken = `SIM-SNAP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const isVa = method.includes('_va');
  const vaNumber = isVa ? `8808${Math.floor(1000000000 + Math.random() * 8999999999)}` : null;
  const qrString = !isVa
    ? `00020101021226590016ID.CO.MANSYR.STORE0215${params.orderNumber}5204573453033605406${params.grossAmount}5802ID5912MansyrStoree6007JAKARTA6304ABCD`
    : null;

  return {
    mode: 'simulation',
    snapToken: simToken,
    snapRedirectUrl: '',
    vaNumber,
    qrString,
  };
}

export interface MidtransStatusResponse {
  status_code: string;
  transaction_status: string;
  fraud_status?: string;
  payment_type?: string;
  gross_amount?: string;
  settlement_time?: string;
  transaction_id?: string;
}

export async function fetchMidtransTransactionStatus(
  orderNumber: string,
): Promise<MidtransStatusResponse | null> {
  const serverKey = process.env['MIDTRANS_SERVER_KEY']?.trim();
  if (!serverKey) return null;

  const mode = getMidtransMode();
  const baseUrl =
    mode === 'production'
      ? `https://api.midtrans.com/v2/${encodeURIComponent(orderNumber)}/status`
      : `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(orderNumber)}/status`;

  const authHeader = Buffer.from(`${serverKey}:`).toString('base64');
  try {
    const response = await fetch(baseUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${authHeader}`,
      },
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as MidtransStatusResponse;
    if (!data || !data.transaction_status) return null;
    return data;
  } catch (err) {
    console.error('Midtrans status lookup error:', err);
    return null;
  }
}
