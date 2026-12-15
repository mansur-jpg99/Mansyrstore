import { useState } from 'react';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser } from '../types/store.ts';
import { BrandMark } from './BrandMark.tsx';

export function Navbar() {
  const {
    theme,
    toggleTheme,
    route,
    navigate,
    user,
    setAuthenticatedUser,
    signOutAll,
    settings,
    showToast,
  } = useStore();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);

  const brandName = settings['store_name'] || 'MansyrStoree';

  const handleGoogleSignIn = async () => {
    setSigningInGoogle(true);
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
    } catch {
      navigate('auth');
    } finally {
      setSigningInGoogle(false);
    }
  };

  const isCatalogActive = route === 'home' || route === 'catalog' || route === 'product';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF]/95 dark:bg-[#111111]/95 backdrop-blur-md transition-colors duration-200 print:hidden">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Left: MansyrStoree Logo (Black in light mode, White in dark mode) */}
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E45FB] rounded active:scale-[0.98] transition-transform duration-150"
        >
          <BrandMark className="w-7 h-7 shrink-0" />
          <span>{brandName}</span>
        </button>

        {/* Center: Katalog · Pesanan · Analitik (Active uses Lime Green #CDF22B) */}
        <nav className="hidden md:flex items-center gap-2 text-sm font-semibold">
          <button
            type="button"
            onClick={() => navigate('home')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
              isCatalogActive
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white'
            }`}
          >
            Katalog
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
              route === 'dashboard'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white'
            }`}
          >
            Pesanan
          </button>
          <button
            type="button"
            onClick={() => navigate('admin')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
              route === 'admin'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white'
            }`}
          >
            Analitik
          </button>
        </nav>

        {/* Right: Dark/Light Toggle, Cart, Masuk Google (Electric Blue #1E45FB) */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-[#111111]/75 dark:text-zinc-300 hover:text-[#111111] dark:hover:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] transition-all duration-150 active:scale-[0.96] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#1E45FB] hover:bg-[#1636d4] text-[#FFFFFF] transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-[#CDF22B]" />
                <span className="max-w-[120px] truncate">{user.name || 'Akun'}</span>
              </button>

              {accountMenuOpen && (
                <div
                  onMouseLeave={() => setAccountMenuOpen(false)}
                  className="absolute right-0 mt-2 w-56 rounded-xl border border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#1C1C1C] shadow-xl py-1.5 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-[#E5E5E5] dark:border-zinc-800">
                    <p className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF] truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('dashboard');
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs text-[#111111] dark:text-zinc-200 hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#1E45FB] dark:text-[#CDF22B]" />
                    Pesanan & Langganan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('admin');
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs text-[#1E45FB] dark:text-[#CDF22B] hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer font-bold"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Analitik & Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      void signOutAll();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs text-red-600 dark:text-red-400 hover:bg-[#F4F4F4] dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer border-t border-[#E5E5E5] dark:border-zinc-800"
                  >
                    <LogOut className="w-4 h-4" />
                    Keluar
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={signingInGoogle}
              onClick={() => void handleGoogleSignIn()}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#1E45FB] hover:bg-[#1636d4] text-[#FFFFFF] transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              {signingInGoogle ? 'Menghubungkan...' : 'Masuk Google'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Menu navigasi"
            className="md:hidden w-10 h-10 inline-flex items-center justify-center rounded-lg text-[#111111] dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-[#111111] px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('home');
            }}
            className={`block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold ${
              isCatalogActive
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]'
            }`}
          >
            Katalog
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('dashboard');
            }}
            className={`block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold ${
              route === 'dashboard'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]'
            }`}
          >
            Pesanan
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('admin');
            }}
            className={`block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold ${
              route === 'admin'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]'
            }`}
          >
            Analitik
          </button>

          <div className="pt-3 border-t border-[#E5E5E5] dark:border-zinc-800 flex flex-col gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void signOutAll();
                }}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold border border-[#E5E5E5] dark:border-zinc-700 text-red-600 dark:text-red-400 text-center"
              >
                Keluar ({user.name})
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void handleGoogleSignIn();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg text-sm font-bold bg-[#1E45FB] text-[#FFFFFF] text-center"
                >
                  Masuk Google
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('auth');
                  }}
                  className="w-full py-2 px-4 rounded-lg text-xs font-semibold border border-[#E5E5E5] dark:border-zinc-700 text-[#111111] dark:text-zinc-300 text-center"
                >
                  Masuk / Daftar Email
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
