import { eq, notInArray } from 'drizzle-orm';
import { createPool, db } from './index.ts';
import {
  categories,
  products,
  siteSettings,
  vouchers,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

interface SeedVariantDef {
  categorySlug: string;
  slug: string;
  name: string;
  shortDesc: string;
  description: string;
  imageUrl: string;
  durationLabel: string;
  durationMonths: number;
  price: number;
  skuSuffix: string;
  accountType: string;
  warrantyInfo: string;
  termsOfUse: string;
}

const CATEGORY_DEFS = [
  {
    slug: 'ai-kerja',
    name: 'AI & Kerja',
    description: 'Paket resmi asisten AI untuk riset, penulisan, analisis dokumen, dan pemrograman.',
    imageUrl: '/logos/chatgpt.svg',
    sortOrder: 1,
  },
  {
    slug: 'desain',
    name: 'Desain',
    description: 'Paket resmi aplikasi desain grafis, ilustrasi digital, dan editing video kreatif.',
    imageUrl: '/logos/canva.png',
    sortOrder: 2,
  },
  {
    slug: 'streaming',
    name: 'Streaming',
    description: 'Paket resmi layanan hiburan streaming film, serial, drama, dan video bebas iklan.',
    imageUrl: '/logos/netflix.svg',
    sortOrder: 3,
  },
  {
    slug: 'musik',
    name: 'Musik',
    description: 'Paket resmi layanan streaming musik bebas iklan dan unduhan offline.',
    imageUrl: '/logos/spotify.svg',
    sortOrder: 4,
  },
  {
    slug: 'produktivitas',
    name: 'Produktivitas',
    description: 'Paket resmi aplikasi kolaborasi rapat online dan produktivitas kerja tim.',
    imageUrl: '/logos/zoom.png',
    sortOrder: 5,
  },
];

// 26 Official Product Variants — seeded in Draft with official IDR prices and stock = 0
// until the store administrator sets stock and activates each variant.
const VARIANT_DEFS: SeedVariantDef[] = [
  // ========================
  // KATEGORI DESAIN (1–9)
  // ========================
  {
    categorySlug: 'desain',
    slug: 'capcut-pro-7-hari',
    name: 'CapCut Pro 7 Hari',
    shortDesc: 'Varian CapCut Pro durasi 7 hari untuk efek video, auto-caption, dan ekspor jernih.',
    description:
      'Varian paket resmi CapCut Pro masa aktif 7 hari. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum dipublikasikan ke katalog aktif.',
    imageUrl: '/logos/capcut.svg',
    durationLabel: '7 Hari',
    durationMonths: 1,
    price: 10000,
    skuSuffix: '7D',
    accountType: 'Paket Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat aktivasi dan ketentuan distribusi resmi yang ditetapkan toko.',
  },
  {
    categorySlug: 'desain',
    slug: 'capcut-pro-1-bulan',
    name: 'CapCut Pro 1 Bulan',
    shortDesc: 'Varian CapCut Pro durasi 1 bulan untuk editing video kreatif, transisi, dan filter Pro.',
    description:
      'Varian paket resmi CapCut Pro masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum dipublikasikan ke katalog aktif.',
    imageUrl: '/logos/capcut.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 28000,
    skuSuffix: '1M',
    accountType: 'Paket Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat aktivasi dan ketentuan distribusi resmi yang ditetapkan toko.',
  },
  {
    categorySlug: 'desain',
    slug: 'canva-pro-1-bulan',
    name: 'Canva Pro 1 Bulan',
    shortDesc: 'Varian Canva Pro durasi 1 bulan untuk template premium, Brand Kit, dan penghapus latar.',
    description:
      'Varian paket resmi Canva Pro masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum dipublikasikan ke katalog aktif.',
    imageUrl: '/logos/canva.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 8000,
    skuSuffix: '1M',
    accountType: 'Paket Pro Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat aktivasi dan ketentuan distribusi resmi yang ditetapkan toko.',
  },
  {
    categorySlug: 'desain',
    slug: 'canva-pro-3-bulan',
    name: 'Canva Pro 3 Bulan',
    shortDesc: 'Varian Canva Pro durasi 3 bulan untuk kebutuhan desain media sosial dan presentasi.',
    description:
      'Varian paket resmi Canva Pro masa aktif 3 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum dipublikasikan ke katalog aktif.',
    imageUrl: '/logos/canva.png',
    durationLabel: '3 Bulan',
    durationMonths: 3,
    price: 10000,
    skuSuffix: '3M',
    accountType: 'Paket Pro Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat aktivasi dan ketentuan distribusi resmi yang ditetapkan toko.',
  },
  {
    categorySlug: 'desain',
    slug: 'canva-edu-1-tahun',
    name: 'Canva Edu 1 Tahun',
    shortDesc: 'Varian Canva Edu durasi 1 tahun untuk aktivitas edukasi dan kolaborasi desain kelas.',
    description:
      'Varian paket Canva Edu masa aktif 1 tahun untuk kebutuhan pendidikan yang memenuhi ketentuan. Harga, stok, dan ketentuan ditetapkan administrator.',
    imageUrl: '/logos/canva.png',
    durationLabel: '1 Tahun',
    durationMonths: 12,
    price: 15000,
    skuSuffix: '1Y',
    accountType: 'Paket Edu Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Diperuntukkan sesuai ketentuan paket edukasi resmi dan verifikasi administrator.',
  },
  {
    categorySlug: 'desain',
    slug: 'canva-head-pro-3-bulan',
    name: 'Canva Head Pro 3 Bulan',
    shortDesc: 'Varian Canva Head Pro durasi 3 bulan dengan pengelolaan ruang kerja desain.',
    description:
      'Varian paket Canva Head Pro masa aktif 3 bulan. Harga, stok, dan ketentuan penggunaan ditetapkan administrator sesuai hak distribusi resmi.',
    imageUrl: '/logos/canva.png',
    durationLabel: '3 Bulan',
    durationMonths: 3,
    price: 13000,
    skuSuffix: 'HEAD3M',
    accountType: 'Paket Head Pro',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan pengelolaan tim dan lisensi resmi yang ditetapkan toko.',
  },
  {
    categorySlug: 'desain',
    slug: 'ibis-paint-premium-7-hari',
    name: 'Ibis Paint Premium 7 Hari',
    shortDesc: 'Varian ibisPaint Premium durasi 7 hari dengan kuas khusus, kanvas HD, dan bebas iklan.',
    description:
      'Varian paket resmi ibisPaint Premium masa aktif 7 hari untuk ilustrasi digital. Harga dan stok ditetapkan administrator sebelum diaktifkan.',
    imageUrl: '/logos/ibis-paint.png',
    durationLabel: '7 Hari',
    durationMonths: 1,
    price: 11000,
    skuSuffix: '7D',
    accountType: 'Paket Premium Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan aplikasi ibisPaint resmi sesuai perangkat yang didukung.',
  },
  {
    categorySlug: 'desain',
    slug: 'ibis-paint-premium-1-bulan',
    name: 'Ibis Paint Premium 1 Bulan',
    shortDesc: 'Varian ibisPaint Premium durasi 1 bulan untuk ilustrator digital dan kreator komik.',
    description:
      'Varian paket resmi ibisPaint Premium masa aktif 1 bulan dengan material premium dan penyimpanan cloud. Harga dan stok ditetapkan administrator.',
    imageUrl: '/logos/ibis-paint.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 14000,
    skuSuffix: '1M',
    accountType: 'Paket Premium Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan aplikasi ibisPaint resmi sesuai perangkat yang didukung.',
  },
  {
    categorySlug: 'desain',
    slug: 'ibis-paint-premium-1-tahun',
    name: 'Ibis Paint Premium 1 Tahun',
    shortDesc: 'Varian ibisPaint Premium durasi 1 tahun untuk produktivitas ilustrasi jangka panjang.',
    description:
      'Varian paket resmi ibisPaint Premium masa aktif 1 tahun. Harga, stok, dan detail aktivasi ditetapkan administrator sebelum ditayangkan.',
    imageUrl: '/logos/ibis-paint.png',
    durationLabel: '1 Tahun',
    durationMonths: 12,
    price: 39000,
    skuSuffix: '1Y',
    accountType: 'Paket Premium Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan aplikasi ibisPaint resmi sesuai perangkat yang didukung.',
  },

  // ========================
  // KATEGORI STREAMING (10–19)
  // ========================
  {
    categorySlug: 'streaming',
    slug: 'netflix-premium-1-hari',
    name: 'Netflix Premium 1 Hari',
    shortDesc: 'Varian Netflix Premium durasi 1 hari untuk akses film dan serial pilihan.',
    description:
      'Varian paket Netflix Premium masa aktif 1 hari. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum tersedia untuk pembelian.',
    imageUrl: '/logos/netflix.svg',
    durationLabel: '1 Hari',
    durationMonths: 1,
    price: 7000,
    skuSuffix: '1D',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi dan aturan penggunaan paket yang ditetapkan admin.',
  },
  {
    categorySlug: 'streaming',
    slug: 'netflix-premium-3-hari',
    name: 'Netflix Premium 3 Hari',
    shortDesc: 'Varian Netflix Premium durasi 3 hari untuk streaming serial dan film akhir pekan.',
    description:
      'Varian paket Netflix Premium masa aktif 3 hari. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum tersedia untuk pembelian.',
    imageUrl: '/logos/netflix.svg',
    durationLabel: '3 Hari',
    durationMonths: 1,
    price: 10000,
    skuSuffix: '3D',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi dan aturan penggunaan paket yang ditetapkan admin.',
  },
  {
    categorySlug: 'streaming',
    slug: 'netflix-premium-7-hari',
    name: 'Netflix Premium 7 Hari',
    shortDesc: 'Varian Netflix Premium durasi 7 hari untuk tontonan mingguan berkualitas jernih.',
    description:
      'Varian paket Netflix Premium masa aktif 7 hari. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum tersedia untuk pembelian.',
    imageUrl: '/logos/netflix.svg',
    durationLabel: '7 Hari',
    durationMonths: 1,
    price: 19000,
    skuSuffix: '7D',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi dan aturan penggunaan paket yang ditetapkan admin.',
  },
  {
    categorySlug: 'streaming',
    slug: 'netflix-premium-1-bulan',
    name: 'Netflix Premium 1 Bulan',
    shortDesc: 'Varian Netflix Premium durasi 1 bulan untuk streaming serial dan film penuh sebulan.',
    description:
      'Varian paket Netflix Premium masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum tersedia untuk pembelian.',
    imageUrl: '/logos/netflix.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 31000,
    skuSuffix: '1M',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi dan aturan penggunaan paket yang ditetapkan admin.',
  },
  {
    categorySlug: 'streaming',
    slug: 'youtube-premium-1-bulan',
    name: 'YouTube Premium 1 Bulan',
    shortDesc: 'Varian YouTube Premium durasi 1 bulan tanpa iklan dengan pemutaran latar belakang.',
    description:
      'Varian paket resmi YouTube Premium masa aktif 1 bulan. Harga, stok, dan metode aktivasi ditetapkan administrator sebelum tersedia di etalase.',
    imageUrl: '/logos/youtube-premium.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 13000,
    skuSuffix: '1M',
    accountType: 'Paket Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Diaktifkan sesuai ketentuan layanan Google / YouTube resmi.',
  },
  {
    categorySlug: 'streaming',
    slug: 'disney-plus-standard-1-bulan',
    name: 'Disney+ Standard 1 Bulan',
    shortDesc: 'Varian Disney+ Standard durasi 1 bulan untuk tayangan Disney, Pixar, dan Marvel.',
    description:
      'Varian paket Disney+ Standard masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum produk diaktifkan.',
    imageUrl: '/logos/disney-plus.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 11000,
    skuSuffix: 'STD1M',
    accountType: 'Paket Standard',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan paket Disney+ Standard resmi.',
  },
  {
    categorySlug: 'streaming',
    slug: 'disney-plus-premium-1-bulan',
    name: 'Disney+ Premium 1 Bulan',
    shortDesc: 'Varian Disney+ Premium durasi 1 bulan dengan dukungan resolusi tinggi dan multi-layar.',
    description:
      'Varian paket Disney+ Premium masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum produk diaktifkan.',
    imageUrl: '/logos/disney-plus.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 23000,
    skuSuffix: 'PREM1M',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan paket Disney+ Premium resmi.',
  },
  {
    categorySlug: 'streaming',
    slug: 'melolo-premium-1-bulan',
    name: 'Melolo Premium 1 Bulan',
    shortDesc: 'Varian Melolo Premium durasi 1 bulan untuk menikmati drama pendek pilihan tanpa jeda.',
    description:
      'Varian paket Melolo Premium masa aktif 1 bulan. Harga, stok, dan detail aktivasi ditetapkan administrator sebelum produk dipublikasikan.',
    imageUrl: '/logos/melolo.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 18000,
    skuSuffix: '1M',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi aplikasi Melolo.',
  },
  {
    categorySlug: 'streaming',
    slug: 'dramabox-premium-1-bulan',
    name: 'DramaBox Premium 1 Bulan',
    shortDesc: 'Varian DramaBox Premium durasi 1 bulan untuk streaming serial drama vertikal eksklusif.',
    description:
      'Varian paket DramaBox Premium masa aktif 1 bulan. Harga, stok, dan detail aktivasi ditetapkan administrator sebelum produk diaktifkan.',
    imageUrl: '/logos/dramabox.png',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 21000,
    skuSuffix: '1M',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi aplikasi DramaBox.',
  },
  {
    categorySlug: 'streaming',
    slug: 'dramabox-premium-3-bulan',
    name: 'DramaBox Premium 3 Bulan',
    shortDesc: 'Varian DramaBox Premium durasi 3 bulan untuk maraton drama pendek favorit.',
    description:
      'Varian paket DramaBox Premium masa aktif 3 bulan. Harga, stok, dan detail aktivasi ditetapkan administrator sebelum produk diaktifkan.',
    imageUrl: '/logos/dramabox.png',
    durationLabel: '3 Bulan',
    durationMonths: 3,
    price: 26000,
    skuSuffix: '3M',
    accountType: 'Paket Premium',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi aplikasi DramaBox.',
  },

  // ========================
  // KATEGORI AI & KERJA (20–23)
  // ========================
  {
    categorySlug: 'ai-kerja',
    slug: 'gemini-ai-plus-6-bulan',
    name: 'Gemini AI Plus 6 Bulan',
    shortDesc: 'Varian Google Gemini AI Plus durasi 6 bulan untuk produktivitas dan asisten AI harian.',
    description:
      'Varian paket Google Gemini AI Plus masa aktif 6 bulan. Harga, stok, dan mekanisme aktivasi ditetapkan administrator sebelum dipublikasikan.',
    imageUrl: '/logos/gemini.svg',
    durationLabel: '6 Bulan',
    durationMonths: 6,
    price: 15000,
    skuSuffix: '6M',
    accountType: 'Paket Plus Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Diaktifkan sesuai ketentuan layanan Google Gemini resmi.',
  },
  {
    categorySlug: 'ai-kerja',
    slug: 'gemini-ai-pro-3-bulan',
    name: 'Gemini AI Pro 3 Bulan',
    shortDesc: 'Varian Google Gemini AI Pro durasi 3 bulan untuk riset, dokumen, dan penalaran lanjut.',
    description:
      'Varian paket Google Gemini AI Pro masa aktif 3 bulan. Harga, stok, dan mekanisme aktivasi ditetapkan administrator sebelum dipublikasikan.',
    imageUrl: '/logos/gemini.svg',
    durationLabel: '3 Bulan',
    durationMonths: 3,
    price: 23000,
    skuSuffix: '3M',
    accountType: 'Paket Pro Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Diaktifkan sesuai ketentuan layanan Google Gemini Pro resmi.',
  },
  {
    categorySlug: 'ai-kerja',
    slug: 'chatgpt-plus-1-bulan',
    name: 'ChatGPT Plus 1 Bulan',
    shortDesc: 'Varian OpenAI ChatGPT Plus durasi 1 bulan untuk riset, coding, dan generasi gambar.',
    description:
      'Varian paket OpenAI ChatGPT Plus masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum ditayangkan.',
    imageUrl: '/logos/chatgpt.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 23000,
    skuSuffix: '1M',
    accountType: 'Paket Plus Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan penggunaan resmi OpenAI ChatGPT.',
  },
  {
    categorySlug: 'ai-kerja',
    slug: 'chatgpt-go-1-bulan',
    name: 'ChatGPT Go 1 Bulan',
    shortDesc: 'Varian OpenAI ChatGPT Go durasi 1 bulan untuk kebutuhan asisten percakapan ringkas.',
    description:
      'Varian paket OpenAI ChatGPT Go masa aktif 1 bulan. Harga, stok, dan ketentuan aktivasi ditetapkan administrator sebelum ditayangkan.',
    imageUrl: '/logos/chatgpt.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 17000,
    skuSuffix: 'GO1M',
    accountType: 'Paket Go Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan penggunaan resmi OpenAI ChatGPT.',
  },

  // ========================
  // KATEGORI MUSIK (24)
  // ========================
  {
    categorySlug: 'musik',
    slug: 'spotify-premium-1-bulan',
    name: 'Spotify Premium 1 Bulan',
    shortDesc: 'Varian Spotify Premium durasi 1 bulan untuk musik bebas iklan dan mode offline.',
    description:
      'Varian paket resmi Spotify Premium masa aktif 1 bulan. Harga, stok, dan kode/aktivasi resmi ditetapkan administrator sebelum ditayangkan.',
    imageUrl: '/logos/spotify.svg',
    durationLabel: '1 Bulan',
    durationMonths: 1,
    price: 18000,
    skuSuffix: '1M',
    accountType: 'Paket Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti syarat layanan resmi Spotify Indonesia.',
  },

  // ========================
  // KATEGORI PRODUKTIVITAS (25–26)
  // ========================
  {
    categorySlug: 'produktivitas',
    slug: 'zoom-premium-7-hari',
    name: 'Zoom Premium 7 Hari',
    shortDesc: 'Varian Zoom Premium durasi 7 hari untuk rapat video durasi panjang tanpa batas 40 menit.',
    description:
      'Varian paket Zoom Premium masa aktif 7 hari untuk meeting online, webinar tim, dan kelas daring. Harga dan stok ditetapkan administrator.',
    imageUrl: '/logos/zoom.png',
    durationLabel: '7 Hari',
    durationMonths: 1,
    price: 11000,
    skuSuffix: '7D',
    accountType: 'Paket Lisensi Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan lisensi resmi Zoom Video Communications.',
  },
  {
    categorySlug: 'produktivitas',
    slug: 'zoom-premium-14-hari',
    name: 'Zoom Premium 14 Hari',
    shortDesc: 'Varian Zoom Premium durasi 14 hari untuk konferensi video tim dan acara daring dua minggu.',
    description:
      'Varian paket Zoom Premium masa aktif 14 hari untuk kebutuhan rapat profesional. Harga, stok, dan aktivasi ditetapkan administrator.',
    imageUrl: '/logos/zoom.png',
    durationLabel: '14 Hari',
    durationMonths: 1,
    price: 16000,
    skuSuffix: '14D',
    accountType: 'Paket Lisensi Resmi',
    warrantyInfo: 'Ditetapkan admin saat aktif',
    termsOfUse: 'Mengikuti ketentuan lisensi resmi Zoom Video Communications.',
  },
];

async function upsertCategories() {
  for (const catDef of CATEGORY_DEFS) {
    await db
      .insert(categories)
      .values({
        slug: catDef.slug,
        name: catDef.name,
        description: catDef.description,
        imageUrl: catDef.imageUrl,
        sortOrder: catDef.sortOrder,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          name: catDef.name,
          description: catDef.description,
          imageUrl: catDef.imageUrl,
          sortOrder: catDef.sortOrder,
          isActive: true,
        },
      });
  }

  const allCats = await db.select().from(categories);
  return new Map(allCats.map((c) => [c.slug, c.id]));
}

export async function seedVariantCatalog(): Promise<void> {
  const catMap = await upsertCategories();
  const variantSlugs = VARIANT_DEFS.map((v) => v.slug);

  // Preserve all existing database records (do NOT delete legacy rows):
  // simply mark pre-v3 legacy rows as archived so the active catalog reflects the exact 26 variants.
  await db
    .update(products)
    .set({
      isActive: false,
      status: 'archived',
      updatedAt: new Date(),
    })
    .where(notInArray(products.slug, variantSlugs));

  const existingRows = await db.select().from(products);
  const bySlug = new Map(existingRows.map((p) => [p.slug, p]));

  for (const variant of VARIANT_DEFS) {
    const categoryId = catMap.get(variant.categorySlug)!;
    const durationsJson = JSON.stringify([
      {
        label: variant.durationLabel,
        months: variant.durationMonths,
        price: variant.price,
        skuSuffix: variant.skuSuffix,
      },
    ]);

    const payload = {
      categoryId,
      slug: variant.slug,
      name: variant.name,
      shortDesc: variant.shortDesc,
      description: variant.description,
      imageUrl: variant.imageUrl,
      basePrice: variant.price,
      originalPrice: null,
      durationsJson,
      warrantyInfo: variant.warrantyInfo,
      accountType: variant.accountType,
      packageLabel: variant.durationLabel,
      termsOfUse: variant.termsOfUse,
      deliveryType: 'manual' as const,
      status: 'available' as const,
      isBestseller: false,
      isNew: true,
      isActive: true,
      soldCount: 0,
      updatedAt: new Date(),
    };

    const existing = bySlug.get(variant.slug);
    if (existing) {
      await db
        .update(products)
        .set(payload)
        .where(eq(products.id, existing.id));
    } else {
      await db.insert(products).values(payload);
    }
  }
}

async function ensureSchema(): Promise<void> {
  const pool = createPool();
  const check = await pool.query<{
    has_products: string | null;
    has_categories: string | null;
    has_customer_orders: string | null;
  }>(
    `SELECT
      to_regclass('public.products')::text AS has_products,
      to_regclass('public.categories')::text AS has_categories,
      to_regclass('public.customer_orders')::text AS has_customer_orders`,
  );
  const row = check.rows[0];
  if (row?.has_products && row?.has_categories && row?.has_customer_orders) {
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      verification_token TEXT,
      reset_token TEXT,
      reset_token_expires TIMESTAMP,
      role TEXT NOT NULL DEFAULT 'customer',
      avatar_url TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_desc TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      base_price INTEGER NOT NULL,
      original_price INTEGER,
      durations_json TEXT NOT NULL,
      warranty_info TEXT NOT NULL DEFAULT 'Garansi penuh selama masa aktif langganan.',
      account_type TEXT NOT NULL DEFAULT 'Private',
      package_label TEXT NOT NULL DEFAULT '1 Bulan',
      terms_of_use TEXT NOT NULL DEFAULT '',
      delivery_type TEXT NOT NULL DEFAULT 'auto',
      is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
      is_new BOOLEAN NOT NULL DEFAULT FALSE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      status TEXT NOT NULL DEFAULT 'available',
      sold_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS product_inventory (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id),
      duration_months INTEGER NOT NULL DEFAULT 1,
      credential_payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      order_item_id INTEGER,
      delivered_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS vouchers (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      discount_type TEXT NOT NULL DEFAULT 'percent',
      discount_value INTEGER NOT NULL,
      min_purchase INTEGER NOT NULL DEFAULT 0,
      max_discount INTEGER,
      usage_limit INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      expires_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      subtotal INTEGER NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      voucher_code TEXT,
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_payment',
      payment_method TEXT NOT NULL DEFAULT 'midtrans_qris',
      delivery_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      duration_months INTEGER NOT NULL DEFAULT 1,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL,
      subtotal INTEGER NOT NULL,
      delivered_credentials TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      provider TEXT NOT NULL DEFAULT 'midtrans',
      external_ref TEXT NOT NULL UNIQUE,
      payment_type TEXT NOT NULL DEFAULT 'qris',
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      snap_token TEXT,
      snap_redirect_url TEXT,
      va_number TEXT,
      qr_string TEXT,
      signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
      raw_webhook_json TEXT,
      paid_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      order_id INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      credentials TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      starts_at TIMESTAMP NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'order',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      link TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS admin_logs (
      id SERIAL PRIMARY KEY,
      admin_user_id INTEGER NOT NULL REFERENCES users(id),
      admin_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS carts (
      id SERIAL PRIMARY KEY,
      session_key TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id),
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS cart_items (
      id SERIAL PRIMARY KEY,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      duration_label TEXT NOT NULL,
      duration_months INTEGER NOT NULL DEFAULT 1,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS customer_orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id),
      session_key TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL,
      customer_whatsapp TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'MENUNGGU PEMBAYARAN',
      payment_method TEXT NOT NULL DEFAULT 'midtrans_snap',
      midtrans_status TEXT NOT NULL DEFAULT 'pending',
      snap_token TEXT,
      snap_redirect_url TEXT,
      va_number TEXT,
      qr_string TEXT,
      signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
      raw_webhook_json TEXT,
      idempotency_key TEXT,
      paid_at TIMESTAMP,
      whatsapp_opened BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS customer_order_items (
      id SERIAL PRIMARY KEY,
      customer_order_id INTEGER NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      duration_months INTEGER NOT NULL DEFAULT 1,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL,
      subtotal INTEGER NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}

async function runSeed(): Promise<void> {
  await ensureSchema();

  const migrationFlag = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, 'catalog_v3_variants_migrated'))
    .limit(1);

  if (migrationFlag.length === 0) {
    await seedVariantCatalog();

    await db
      .insert(vouchers)
      .values([
        {
          code: 'MANSYR10',
          description: 'Diskon 10% untuk semua voucher & lisensi digital resmi MansyrStoree.',
          discountType: 'percent',
          discountValue: 10,
          minPurchase: 10000,
          maxDiscount: 50000,
          usageLimit: 500,
          usedCount: 0,
          isActive: true,
        },
        {
          code: 'HEMAT5K',
          description: 'Potongan langsung Rp5.000 untuk transaksi minimal Rp20.000.',
          discountType: 'fixed',
          discountValue: 5000,
          minPurchase: 20000,
          maxDiscount: 5000,
          usageLimit: 300,
          usedCount: 0,
          isActive: true,
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(siteSettings)
      .values([
        { key: 'store_name', value: 'MansyrStoree' },
        { key: 'store_tagline', value: 'YOUR DIGITAL NEEDS, ONE SMART STORE.' },
        { key: 'support_email', value: 'support@mansyrstore.id' },
        { key: 'support_whatsapp', value: '+62 814-5914-1989' },
        {
          key: 'announcement_text',
          value: 'MansyrStoree · YOUR DIGITAL NEEDS, ONE SMART STORE.',
        },
        { key: 'catalog_v3_variants_migrated', value: 'true' },
      ])
      .onConflictDoNothing();

    await db
      .insert(siteSettings)
      .values({ key: 'catalog_v3_variants_migrated', value: 'true' })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value: 'true', updatedAt: new Date() },
      });
  }
}
