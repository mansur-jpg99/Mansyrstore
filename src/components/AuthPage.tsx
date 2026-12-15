import { useState } from 'react';
import { ArrowRight, KeyRound, MailCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser } from '../types/store.ts';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthPage() {
  const { setAuthenticatedUser, navigate, showToast, checkoutItem } = useStore();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [previewHint, setPreviewHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const afterLoginRoute = checkoutItem ? 'checkout' : 'dashboard';

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Gagal menyinkronkan akun Google.');
      }
      setAuthenticatedUser(data.user);
      showToast(`Selamat datang, ${data.user.name}!`, 'success');
      navigate(afterLoginRoute);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login Google dibatalkan atau gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthenticatedUser(res.user, res.token);
        showToast(`Selamat datang kembali, ${res.user.name}.`, 'success');
        navigate(afterLoginRoute);
      } else if (mode === 'register') {
        const res = await apiFetch<{
          token: string;
          user: AuthUser;
          verificationPreviewCode?: string;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, phone, password }),
        });
        setAuthenticatedUser(res.user, res.token);
        if (res.verificationPreviewCode) {
          showToast(
            `Akun dibuat! Kode verifikasi email Anda: ${res.verificationPreviewCode}`,
            'success',
          );
        } else {
          showToast('Akun berhasil dibuat.', 'success');
        }
        navigate('dashboard');
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string; resetPreviewCode?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          },
        );
        setPreviewHint(
          res.resetPreviewCode
            ? `Kode reset Anda (preview): ${res.resetPreviewCode}`
            : res.message,
        );
        setMode('reset');
        showToast(res.message, 'info');
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword }),
        });
        showToast(res.message, 'success');
        setPreviewHint(null);
        setMode('login');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14 sm:py-20">
      <div className="rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] p-6 sm:p-8 shadow-[0_6px_28px_rgba(17,17,17,0.06)]">
        <div className="mb-6">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
            {mode === 'login' && 'Masuk ke Akun Anda'}
            {mode === 'register' && 'Buat Akun Baru'}
            {mode === 'forgot' && 'Lupa Kata Sandi'}
            {mode === 'reset' && 'Atur Ulang Kata Sandi'}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            {mode === 'login' && 'Kelola pesanan, langganan aktif, dan akses produk digital Anda.'}
            {mode === 'register' && 'Daftar dengan email untuk mulai memesan secara otomatis.'}
            {mode === 'forgot' && 'Masukkan email terdaftar untuk menerima kode reset sandi.'}
            {mode === 'reset' && 'Masukkan kode verifikasi dan kata sandi baru Anda.'}
          </p>
        </div>

        {(mode === 'login' || mode === 'register') && (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleLogin}
              className="w-full h-11 px-4 rounded-xl bg-[#1E45FB] hover:bg-[#1638d8] text-sm font-bold text-[#FFFFFF] inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.97] shadow-[0_4px_14px_rgba(30,69,251,0.22)] cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              Masuk dengan Google
            </button>

            <div className="my-6 flex items-center gap-3 text-xs text-zinc-400">
              <div className="flex-1 h-px bg-[#E5E5E5] dark:bg-zinc-800" />
              <span>atau dengan email</span>
              <div className="flex-1 h-px bg-[#E5E5E5] dark:bg-zinc-800" />
            </div>
          </>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {previewHint && (
          <div className="mb-4 p-3 rounded-xl border border-[#1E45FB]/30 bg-[#1E45FB]/10 text-xs font-mono text-[#1E45FB] dark:text-[#7896FF] flex items-center gap-2">
            <MailCheck className="w-4 h-4 shrink-0" />
            <span>{previewHint}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                  Nomor WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
              Alamat Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
            />
          </div>

          {(mode === 'login' || mode === 'register') && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300">
                  Kata Sandi
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-semibold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
              />
            </div>
          )}

          {mode === 'reset' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                  Kode Reset
                </label>
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="Masukkan kode reset"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] font-mono text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111111] dark:text-zinc-300 mb-1.5">
                  Kata Sandi Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5E5E5] dark:border-zinc-700 bg-[#F4F4F4] dark:bg-[#111111] text-sm text-[#111111] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#1E45FB]"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 px-5 rounded-xl bg-[#CDF22B] hover:bg-[#d8f64f] disabled:opacity-50 text-sm font-bold text-[#111111] inline-flex items-center justify-center gap-2 transition-all active:scale-[0.97] cursor-pointer"
          >
            {submitting ? (
              'Memproses...'
            ) : (
              <>
                {mode === 'login' && 'Masuk'}
                {mode === 'register' && 'Daftar Sekarang'}
                {mode === 'forgot' && 'Kirim Kode Reset'}
                {mode === 'reset' && 'Simpan Kata Sandi Baru'}
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E5E5E5] dark:border-zinc-800 text-center text-xs text-zinc-600 dark:text-zinc-400">
          {mode === 'login' ? (
            <>
              Belum punya akun?{' '}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode('register');
                }}
                className="font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline cursor-pointer"
              >
                Daftar sekarang
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setMode('login');
              }}
              className="font-bold text-[#1E45FB] dark:text-[#CDF22B] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Kembali ke halaman masuk
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
