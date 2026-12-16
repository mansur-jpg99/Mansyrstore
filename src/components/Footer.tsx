import { useStore } from '../context/StoreContext.tsx';
import {
  OFFICIAL_WHATSAPP_DISPLAY,
  buildWhatsAppChatAdminUrl,
} from '../lib/whatsapp.ts';
import { BrandMark } from './BrandMark.tsx';

export function Footer() {
  const { navigate, settings } = useStore();
  const brandName = settings['store_name'] || 'MansyrStoree';
  const tagline = settings['store_tagline'] || 'YOUR DIGITAL NEEDS, ONE SMART STORE.';

  return (
    <footer className="mt-20 border-t border-[#E5E5E5] dark:border-zinc-800 bg-[#F4F4F4] dark:bg-[#111111] print:hidden transition-colors duration-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2">
          <div className="inline-flex items-center gap-2.5">
            <BrandMark className="w-7 h-7" />
            <p className="font-display text-lg font-extrabold tracking-tight text-[#111111] dark:text-[#FFFFFF]">
              {brandName}
            </p>
          </div>
          <p className="mt-2.5 text-xs font-bold tracking-wider text-[#1E45FB] dark:text-[#CDF22B]">
            {tagline}
          </p>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-sm leading-relaxed">
            Katalog dan promosi produk digital resmi Indonesia dengan informasi harga transparan, detail durasi paket, serta tautan pembelian langsung tanpa perlu login.
          </p>
        </div>

        <div>
          <p className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF] mb-3">
            Navigasi
          </p>
          <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
            <li>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="hover:text-[#1E45FB] dark:hover:text-[#CDF22B] transition-colors cursor-pointer"
              >
                Beranda
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('catalog')}
                className="hover:text-[#1E45FB] dark:hover:text-[#CDF22B] transition-colors cursor-pointer"
              >
                Katalog Produk
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('home', { sectionId: 'cara-kerja' })}
                className="hover:text-[#1E45FB] dark:hover:text-[#CDF22B] transition-colors cursor-pointer"
              >
                Cara Kerja
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('home', { sectionId: 'faq' })}
                className="hover:text-[#1E45FB] dark:hover:text-[#CDF22B] transition-colors cursor-pointer"
              >
                FAQ
              </button>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-xs font-bold text-[#111111] dark:text-[#FFFFFF] mb-3">
            Kontak & Bantuan
          </p>
          <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
            <li>Email: {settings['support_email'] || 'support@mansyrstore.id'}</li>
            <li>
              WhatsApp:{' '}
              <a
                href={buildWhatsAppChatAdminUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#1E45FB] dark:text-[#CDF22B] hover:underline"
              >
                {settings['support_whatsapp'] || OFFICIAL_WHATSAPP_DISPLAY}
              </a>
            </li>
            <li>Jam Layanan: 08.00 – 22.00 WIB</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#E5E5E5] dark:border-zinc-800 py-5 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
        <p>© {new Date().getFullYear()} {brandName}. Seluruh hak cipta dilindungi.</p>
        <p>Katalog Produk Digital Resmi · Tautan Pembelian Langsung</p>
      </div>
    </footer>
  );
}
