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
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };

  if (!res.ok) {
    throw new Error(data.error || `Terjadi kesalahan (HTTP ${res.status})`);
  }
  return data;
}
