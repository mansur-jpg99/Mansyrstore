import { auth } from './firebase.ts';

let inMemorySessionToken: string | null = null;

export function setInMemorySessionToken(token: string | null) {
  inMemorySessionToken = token;
}

export function hasInMemorySessionToken(): boolean {
  return Boolean(inMemorySessionToken);
}

export async function getAuthToken(): Promise<string | null> {
  if (inMemorySessionToken) {
    return inMemorySessionToken;
  }
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (currentUser) {
    return await currentUser.getIdToken();
  }
  return null;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { requireAuth?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = await getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (options.requireAuth) {
    throw new Error('Silakan masuk terlebih dahulu untuk melanjutkan.');
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson
    ? ((await res.json().catch(() => ({}))) as T & { error?: string })
    : ({} as T & { error?: string });

  if (!res.ok) {
    if (data.error) {
      throw new Error(data.error);
    }
    if (res.status === 404) {
      throw new Error(
        'Endpoint API tidak ditemukan (HTTP 404). Pastikan fungsi backend /api sudah aktif di Vercel.',
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `Layanan backend atau database sedang tidak tersedia (HTTP ${res.status}). Periksa Environment Variables database di Vercel.`,
      );
    }
    throw new Error(`Terjadi kesalahan (HTTP ${res.status})`);
  }

  if (!isJson) {
    throw new Error(
      'Server mengembalikan respons non-JSON untuk endpoint API. Pastikan routing /api/* di vercel.json mengarah ke backend.',
    );
  }

  return data;
}
