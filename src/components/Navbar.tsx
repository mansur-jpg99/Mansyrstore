import { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { buildWhatsAppChatAdminUrl } from '../lib/whatsapp.ts';
import { BrandMark } from './BrandMark.tsx';
import { WhatsAppIcon } from './WhatsAppIcon.tsx';

export function Navbar() {
  const { theme, toggleTheme, route, navigate, settings } = useStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = settings['store_name'] || 'MansyrStoree';
  const supportUrl = buildWhatsAppChatAdminUrl();

  const isCatalogRoute = route === 'catalog' || route === 'product';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E5E5] dark:border-zinc-800 bg-[#FFFFFF]/95 dark:bg-[#111111]/95 backdrop-blur-md transition-colors duration-200 print:hidden">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Left: MansyrStoree Logo */}
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E45FB] rounded active:scale-[0.98] transition-transform duration-150"
        >
          <BrandMark className="w-7 h-7 shrink-0" />
          <span>{brandName}</span>
        </button>

        {/* Center: Clean Catalog Navigation */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-2 text-sm font-semibold">
          <button
            type="button"
            onClick={() => navigate('home')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
              route === 'home'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white'
            }`}
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => navigate('catalog')}
            className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
              isCatalogRoute
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white'
            }`}
          >
            Semua Produk
          </button>
          <button
            type="button"
            onClick={() => navigate('home', { sectionId: 'cara-kerja' })}
            className="px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white"
          >
            Cara Kerja
          </button>
          <button
            type="button"
            onClick={() => navigate('home', { sectionId: 'faq' })}
            className="px-3.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] text-[#111111]/75 dark:text-zinc-300 hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] hover:text-[#111111] dark:hover:text-white"
          >
            FAQ & Bantuan
          </button>
        </nav>

        {/* Right: Theme Toggle & Support Link */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-[#111111]/75 dark:text-zinc-300 hover:text-[#111111] dark:hover:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C] transition-all duration-150 active:scale-[0.96] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <a
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#1E45FB] hover:bg-[#1636d4] text-[#FFFFFF] transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 text-[#CDF22B]" />
            <span>Hubungi Bantuan</span>
          </a>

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
              route === 'home'
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]'
            }`}
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('catalog');
            }}
            className={`block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold ${
              isCatalogRoute
                ? 'bg-[#CDF22B] text-[#111111]'
                : 'text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]'
            }`}
          >
            Semua Produk
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('home', { sectionId: 'cara-kerja' });
            }}
            className="block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]"
          >
            Cara Kerja
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('home', { sectionId: 'faq' });
            }}
            className="block w-full text-left py-2.5 px-3 rounded-lg text-sm font-semibold text-[#111111] dark:text-white hover:bg-[#F4F4F4] dark:hover:bg-[#1C1C1C]"
          >
            FAQ & Bantuan
          </button>

          <div className="pt-3 border-t border-[#E5E5E5] dark:border-zinc-800">
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-bold bg-[#1E45FB] text-[#FFFFFF] inline-flex items-center justify-center gap-2"
            >
              <WhatsAppIcon className="w-4 h-4 text-[#CDF22B]" />
              <span>Hubungi Bantuan</span>
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
