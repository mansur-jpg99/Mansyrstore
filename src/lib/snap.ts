export interface MidtransSnapResult {
  order_id?: string;
  transaction_status?: string;
  payment_type?: string;
  status_code?: string;
}

export interface MidtransSnapCallbacks {
  onSuccess?: (result: MidtransSnapResult) => void;
  onPending?: (result: MidtransSnapResult) => void;
  onError?: (result: MidtransSnapResult) => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    snap?: {
      pay: (snapToken: string, callbacks?: MidtransSnapCallbacks) => void;
    };
  }
}

let loadedClientKey = '';
let loadedScriptUrl = '';
let loadingPromise: Promise<boolean> | null = null;

export function loadMidtransSnapScript(
  clientKey: string,
  mode: 'production' | 'sandbox' | 'simulation',
): Promise<boolean> {
  if (!clientKey || mode === 'simulation') {
    return Promise.resolve(false);
  }

  const targetUrl =
    mode === 'production'
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';

  if (
    typeof window !== 'undefined' &&
    window.snap &&
    loadedClientKey === clientKey &&
    loadedScriptUrl === targetUrl
  ) {
    return Promise.resolve(true);
  }

  if (loadingPromise && loadedClientKey === clientKey && loadedScriptUrl === targetUrl) {
    return loadingPromise;
  }

  loadedClientKey = clientKey;
  loadedScriptUrl = targetUrl;

  loadingPromise = new Promise<boolean>((resolve) => {
    const existing = document.getElementById('midtrans-snap-script');
    if (existing) {
      existing.remove();
    }

    const script = document.createElement('script');
    script.id = 'midtrans-snap-script';
    script.src = targetUrl;
    script.setAttribute('data-client-key', clientKey);
    script.async = true;
    script.onload = () => {
      resolve(Boolean(window.snap));
    };
    script.onerror = () => {
      loadingPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return loadingPromise;
}
