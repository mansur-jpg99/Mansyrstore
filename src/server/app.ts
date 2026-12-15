import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import {
  assertDatabaseConfigured,
  createPool,
  db,
  formatDatabaseError,
  isDatabaseConfigured,
} from '../db/index.ts';
import {
  adminLogs,
  categories,
  customerOrderItems,
  customerOrders,
  notifications,
  orderItems,
  orders,
  payments,
  productInventory,
  products,
  siteSettings,
  subscriptions,
  users,
  vouchers,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  authenticateToken,
  hashPassword,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyPassword,
  type AuthRequest,
  type AuthUser,
} from './auth.ts';
import {
  processVerifiedCustomerOrderPayment,
  processVerifiedPayment,
} from './fulfillment.ts';
import {
  computeMidtransSignature,
  createMidtransTransaction,
  fetchMidtransTransactionStatus,
  getMidtransMode,
  isMidtransConfigured,
  mapMidtransStatusToOrderStatus,
  verifyMidtransSignature,
} from './midtrans.ts';
import {
  createCustomerOrderViaSupabase,
  fetchCatalogViaSupabase,
  fetchCustomerOrderByNumberViaSupabase,
  findCustomerOrderByIdempotencyViaSupabase,
  isServerSupabaseConfigured,
  processVerifiedCustomerOrderPaymentViaSupabase,
  resolveAndValidateOrderItemsViaSupabase,
  updateCustomerOrderTransactionViaSupabase,
  type StoreCatalogPayload,
} from './supabase.ts';

dotenv.config();

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));

async function loadPublicCatalog(): Promise<StoreCatalogPayload & { source: 'postgres' | 'supabase' }> {
  if (isDatabaseConfigured()) {
    await ensureSeeded();

    const [catRows, prodRows, invCounts, settingsRows] = await Promise.all([
      db
        .select()
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(categories.sortOrder),
      db
        .select()
        .from(products)
        .where(ne(products.status, 'archived'))
        .orderBy(asc(products.id)),
      db
        .select({
          productId: productInventory.productId,
          durationMonths: productInventory.durationMonths,
          availableCount: count(),
        })
        .from(productInventory)
        .where(eq(productInventory.status, 'available'))
        .groupBy(productInventory.productId, productInventory.durationMonths),
      db.select().from(siteSettings),
    ]);

    const stockByProduct = new Map<number, Record<number, number>>();
    for (const row of invCounts) {
      const map = stockByProduct.get(row.productId) || {};
      map[row.durationMonths] = Number(row.availableCount);
      stockByProduct.set(row.productId, map);
    }

    const enrichedProducts = prodRows.map((p) => {
      const durationStock = stockByProduct.get(p.id) || {};
      const totalStock = Object.values(durationStock).reduce((a, b) => a + b, 0);
      let parsedDurations: Array<{
        label: string;
        months: number;
        price: number;
        skuSuffix: string;
      }> = [];
      try {
        parsedDurations = JSON.parse(p.durationsJson);
      } catch {
        parsedDurations = [];
      }
      const effectiveStatus =
        !p.isActive || p.status === 'draft' || p.basePrice <= 0
          ? 'draft'
          : p.status === 'out_of_stock' || (p.deliveryType === 'auto' && totalStock === 0)
            ? 'out_of_stock'
            : 'available';
      return {
        ...p,
        status: effectiveStatus,
        durations: parsedDurations,
        stockByDuration: durationStock,
        totalStock,
      };
    });

    const statusWeight: Record<string, number> = {
      available: 0,
      out_of_stock: 1,
      draft: 2,
    };
    enrichedProducts.sort((a, b) => {
      const w = (statusWeight[a.status] ?? 3) - (statusWeight[b.status] ?? 3);
      return w !== 0 ? w : a.id - b.id;
    });

    const settings: Record<string, string> = {};
    for (const s of settingsRows) {
      settings[s.key] = s.value;
    }

    return {
      categories: catRows,
      products: enrichedProducts,
      settings,
      source: 'postgres',
    };
  }

  if (isServerSupabaseConfigured()) {
    const data = await fetchCatalogViaSupabase();
    return {
      ...data,
      source: 'supabase',
    };
  }

  assertDatabaseConfigured();
  throw new Error('Konfigurasi database belum tersedia.');
}

// Health check endpoint to verify Vercel serverless + database / Supabase connectivity
app.get('/api/health', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dbConfigured = isDatabaseConfigured();
  const supabaseConfigured = isServerSupabaseConfigured();
  try {
    if (dbConfigured) {
      const pool = createPool();
      await pool.query('SELECT 1');
      await ensureSeeded();
      const prodCount = await db
        .select({ total: count() })
        .from(products)
        .where(ne(products.status, 'archived'));
      res.json({
        ok: true,
        databaseConfigured: true,
        databaseConnected: true,
        supabaseConfigured,
        dataSource: 'postgres',
        productsCount: Number(prodCount[0]?.total ?? 0),
        midtransMode: getMidtransMode(),
        environment: process.env['VERCEL'] ? 'vercel' : process.env['NODE_ENV'] || 'development',
      });
      return;
    }

    if (supabaseConfigured) {
      const catalog = await fetchCatalogViaSupabase();
      res.json({
        ok: true,
        databaseConfigured: false,
        databaseConnected: false,
        supabaseConfigured: true,
        dataSource: 'supabase',
        productsCount: catalog.products.length,
        midtransMode: getMidtransMode(),
        environment: process.env['VERCEL'] ? 'vercel' : process.env['NODE_ENV'] || 'development',
      });
      return;
    }

    assertDatabaseConfigured();
  } catch (error) {
    console.error('Health check failed:', error);
    const formatted = formatDatabaseError(error);
    res.status(formatted.status).json({
      ok: false,
      databaseConfigured: dbConfigured,
      databaseConnected: false,
      supabaseConfigured,
      dataSource: 'none',
      error: formatted.message,
    });
  }
});

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeSessionKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{12,80}$/.test(trimmed)) return null;
  return trimmed;
}

function normalizeWhatsAppPhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\d+]/g, '').trim();
}

async function getOptionalAuthUser(req: express.Request): Promise<AuthUser | null> {
  if (!isDatabaseConfigured()) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  return authenticateToken(token).catch(() => null);
}

async function logAdminAction(params: {
  adminUserId: number;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
}) {
  await db.insert(adminLogs).values({
    adminUserId: params.adminUserId,
    adminEmail: params.adminEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId || '',
    details: params.details || '',
  });
}

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

app.get('/api/auth/admin-status', async (_req, res) => {
  try {
    const adminCountRows = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    res.json({ hasAdmin: (adminCountRows[0]?.total ?? 0) > 0 });
  } catch (error) {
    console.error('Failed to check admin status:', error);
    res.status(500).json({ error: 'Gagal memeriksa status administrator.' });
  }
});

app.post('/api/auth/claim-admin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const updatedUser = await db.transaction(async (tx) => {
      const adminCountRows = await tx
        .select({ total: count() })
        .from(users)
        .where(eq(users.role, 'admin'));

      if ((adminCountRows[0]?.total ?? 0) > 0 && authUser.role !== 'admin') {
        throw new Error('ADMIN_EXISTS');
      }

      const rows = await tx
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, authUser.id))
        .returning();
      return rows[0];
    });

    await logAdminAction({
      adminUserId: updatedUser.id,
      adminEmail: updatedUser.email,
      action: 'CLAIM_INITIAL_ADMIN',
      targetType: 'user',
      targetId: String(updatedUser.id),
      details: 'Inisialisasi administrator utama platform.',
    });

    res.json({
      user: {
        id: updatedUser.id,
        uid: updatedUser.uid,
        email: updatedUser.email,
        name: updatedUser.name,
        phone: updatedUser.phone,
        role: updatedUser.role,
        emailVerified: updatedUser.emailVerified,
        avatarUrl: updatedUser.avatarUrl,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_EXISTS') {
      res.status(409).json({ error: 'Administrator utama sudah terdaftar.' });
      return;
    }
    console.error('Claim admin failed:', error);
    res.status(500).json({ error: 'Gagal memproses akses administrator.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body as {
      name?: string;
      email?: string;
      phone?: string;
      password?: string;
    };

    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    const cleanPhone = (phone || '').trim();

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
      return;
    }

    const verificationToken = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password);
    const uid = `local:${crypto.randomUUID()}`;

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        name: cleanName,
        phone: cleanPhone,
        passwordHash,
        emailVerified: false,
        verificationToken,
        role: 'customer',
      })
      .returning();

    const userRow = inserted[0];
    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
    });

    await db.insert(notifications).values({
      userId: userRow.id,
      title: 'Selamat Datang di MansyrStoree',
      message:
        'Akun MansyrStoree Anda berhasil dibuat. Silakan verifikasi email Anda untuk keamanan penuh dan menerima notifikasi transaksi.',
      type: 'system',
      link: '/dashboard',
    });

    res.status(201).json({
      token,
      verificationPreviewCode: verificationToken,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
        phone: userRow.phone,
        role: userRow.role,
        emailVerified: userRow.emailVerified,
        avatarUrl: userRow.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registrasi gagal diproses.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();

    if (!isValidEmail(cleanEmail) || !password) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    const userRow = rows[0];
    if (!userRow || !userRow.passwordHash || !verifyPassword(password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
    });

    res.json({
      token,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
        phone: userRow.phone,
        role: userRow.role,
        emailVerified: userRow.emailVerified,
        avatarUrl: userRow.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Proses masuk gagal.' });
  }
});

app.post('/api/auth/verify-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { code } = req.body as { code?: string };
    const userRow = (
      await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
    )[0];
    if (!userRow) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (userRow.emailVerified) {
      res.json({ emailVerified: true });
      return;
    }
    if (!code) {
      const nextToken = crypto.randomBytes(16).toString('hex');
      await db
        .update(users)
        .set({ verificationToken: nextToken, updatedAt: new Date() })
        .where(eq(users.id, userRow.id));
      res.json({
        sent: true,
        verificationPreviewCode: nextToken,
        message: 'Kode verifikasi baru telah diterbitkan.',
      });
      return;
    }
    if (code.trim() !== userRow.verificationToken) {
      res.status(400).json({ error: 'Kode verifikasi tidak valid.' });
      return;
    }
    await db
      .update(users)
      .set({ emailVerified: true, verificationToken: null, updatedAt: new Date() })
      .where(eq(users.id, userRow.id));
    res.json({ emailVerified: true });
  } catch (error) {
    console.error('Email verification error:', error);
    res.status(500).json({ error: 'Gagal memverifikasi email.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (rows.length === 0) {
      res.json({
        sent: true,
        message: 'Jika email terdaftar, kode reset kata sandi telah dibuat.',
      });
      return;
    }

    const resetToken = crypto.randomBytes(12).toString('hex').toUpperCase();
    const expires = new Date(Date.now() + 30 * 60 * 1000);

    await db
      .update(users)
      .set({ resetToken, resetTokenExpires: expires, updatedAt: new Date() })
      .where(eq(users.id, rows[0].id));

    res.json({
      sent: true,
      resetPreviewCode: resetToken,
      message: 'Kode reset kata sandi berlaku selama 30 menit.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Gagal memproses permintaan lupa kata sandi.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body as {
      email?: string;
      code?: string;
      newPassword?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail) || !code || !newPassword || newPassword.length < 6) {
      res.status(400).json({
        error: 'Lengkapi email, kode reset, dan kata sandi baru (minimal 6 karakter).',
      });
      return;
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);
    const userRow = rows[0];

    if (
      !userRow ||
      !userRow.resetToken ||
      userRow.resetToken !== code.trim().toUpperCase() ||
      !userRow.resetTokenExpires ||
      userRow.resetTokenExpires.getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Kode reset tidak valid atau sudah kedaluwarsa.' });
      return;
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        resetToken: null,
        resetTokenExpires: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id));

    res.json({ reset: true, message: 'Kata sandi berhasil diperbarui.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Gagal mengatur ulang kata sandi.' });
  }
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { name, phone } = req.body as { name?: string; phone?: string };
    const cleanName = (name || '').trim();
    const cleanPhone = (phone || '').trim();
    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Nama minimal 2 karakter.' });
      return;
    }
    const updated = await db
      .update(users)
      .set({ name: cleanName, phone: cleanPhone, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    const row = updated[0];
    res.json({
      user: {
        id: row.id,
        uid: row.uid,
        email: row.email,
        name: row.name,
        phone: row.phone,
        role: row.role,
        emailVerified: row.emailVerified,
        avatarUrl: row.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Gagal memperbarui profil.' });
  }
});

// ==========================================
// PUBLIC STOREFRONT & CATALOG ROUTES
// ==========================================

app.get('/api/store/bootstrap', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const catalog = await loadPublicCatalog();
    res.json({
      categories: catalog.categories,
      products: catalog.products,
      settings: catalog.settings,
      midtransMode: getMidtransMode(),
      midtransClientKey: process.env['MIDTRANS_CLIENT_KEY'] || '',
    });
  } catch (error) {
    console.error('Store bootstrap error:', error);
    const formatted = formatDatabaseError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.get('/api/products', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const catalog = await loadPublicCatalog();
    const categorySlug = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const search = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'].trim() : '';

    let filteredProducts = catalog.products;

    if (categorySlug && categorySlug !== 'all') {
      const matchedCategory = catalog.categories.find((c) => c.slug === categorySlug);
      filteredProducts = matchedCategory
        ? filteredProducts.filter((p) => p.categoryId === matchedCategory.id)
        : [];
    }

    if (statusFilter) {
      filteredProducts = filteredProducts.filter((p) => p.status === statusFilter);
    }

    if (search) {
      filteredProducts = filteredProducts.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.shortDesc.toLowerCase().includes(search) ||
          p.slug.toLowerCase().includes(search),
      );
    }

    res.json({
      categories: catalog.categories,
      products: filteredProducts,
      total: filteredProducts.length,
      settings: catalog.settings,
      midtransMode: getMidtransMode(),
    });
  } catch (error) {
    console.error('Fetch products error:', error);
    const formatted = formatDatabaseError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.get('/api/products/:slugOrId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawParam = String(req.params['slugOrId'] || '').trim();
    if (!rawParam) {
      res.status(400).json({ error: 'Parameter produk tidak valid.' });
      return;
    }

    const catalog = await loadPublicCatalog();
    const isNumericId = /^\d+$/.test(rawParam);
    const product = isNumericId
      ? catalog.products.find((p) => p.id === Number(rawParam))
      : catalog.products.find((p) => p.slug === rawParam);

    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    const category = catalog.categories.find((c) => c.id === product.categoryId) || null;
    res.json({
      product,
      category,
      midtransMode: getMidtransMode(),
    });
  } catch (error) {
    console.error('Fetch product detail error:', error);
    const formatted = formatDatabaseError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/vouchers/validate', async (req, res) => {
  try {
    const { code, subtotal, items } = req.body as {
      code?: string;
      subtotal?: number;
      items?: Array<{ productId: number; durationMonths: number; quantity: number }>;
    };
    const cleanCode = (code || '').trim().toUpperCase();

    let numSubtotal = Number(subtotal || 0);
    if (Array.isArray(items) && items.length > 0) {
      let computed = 0;
      for (const reqItem of items) {
        const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.quantity || 1))));
        const prodRows = await db
          .select()
          .from(products)
          .where(eq(products.id, Number(reqItem.productId)))
          .limit(1);
        const prod = prodRows[0];
        if (prod) {
          const durations = JSON.parse(prod.durationsJson) as Array<{
            months: number;
            price: number;
          }>;
          const matchedDur =
            durations.find((d) => d.months === Number(reqItem.durationMonths)) || durations[0];
          const unitPrice = matchedDur ? Number(matchedDur.price) : prod.basePrice;
          computed += Math.max(0, unitPrice) * qty;
        }
      }
      numSubtotal = computed;
    }

    if (!cleanCode) {
      res.status(400).json({ error: 'Masukkan kode voucher terlebih dahulu.' });
      return;
    }

    const rows = await db
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.code, cleanCode), eq(vouchers.isActive, true)))
      .limit(1);

    const voucher = rows[0];
    if (!voucher) {
      res.status(404).json({ error: 'Kode voucher tidak ditemukan atau tidak aktif.' });
      return;
    }
    if (voucher.expiresAt && voucher.expiresAt.getTime() < Date.now()) {
      res.status(400).json({ error: 'Kode voucher sudah kedaluwarsa.' });
      return;
    }
    if (voucher.usedCount >= voucher.usageLimit) {
      res.status(400).json({ error: 'Kuota penggunaan voucher sudah habis.' });
      return;
    }
    if (numSubtotal < voucher.minPurchase) {
      res.status(400).json({
        error: `Minimal pembelian Rp${voucher.minPurchase.toLocaleString('id-ID')} untuk kode ini.`,
      });
      return;
    }

    let discountAmount =
      voucher.discountType === 'percent'
        ? Math.floor((numSubtotal * voucher.discountValue) / 100)
        : voucher.discountValue;

    if (voucher.maxDiscount && discountAmount > voucher.maxDiscount) {
      discountAmount = voucher.maxDiscount;
    }
    if (discountAmount > numSubtotal) {
      discountAmount = numSubtotal;
    }

    res.json({
      valid: true,
      code: voucher.code,
      description: voucher.description,
      discountAmount,
    });
  } catch (error) {
    console.error('Voucher validation error:', error);
    res.status(500).json({ error: 'Gagal memvalidasi kode voucher.' });
  }
});

// ==========================================
// PERSISTENT CART & WHATSAPP CHECKOUT API
// ==========================================

interface RawCartItemInput {
  productId: number;
  durationLabel?: string;
  durationMonths?: number;
  quantity: number;
}

async function resolveAndValidateOrderItems(rawItems: RawCartItemInput[]) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'Keranjang belanja tidak boleh kosong.', items: [], totalAmount: 0 };
  }

  // Merge duplicate product + duration entries before checking stock & totals
  const mergedMap = new Map<string, RawCartItemInput>();
  for (const item of rawItems) {
    const productId = Number(item.productId);
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isInteger(productId) || productId <= 0) {
      return { error: 'Produk tidak valid.', items: [], totalAmount: 0 };
    }
    if (!Number.isFinite(qty) || qty < 1) {
      return { error: 'Jumlah pembelian minimal 1.', items: [], totalAmount: 0 };
    }
    const durKey = (item.durationLabel || '').trim() || `m:${Number(item.durationMonths || 1)}`;
    const mapKey = `${productId}::${durKey}`;
    const existing = mergedMap.get(mapKey);
    if (existing) {
      existing.quantity = Math.min(20, existing.quantity + qty);
    } else {
      mergedMap.set(mapKey, {
        productId,
        durationLabel: (item.durationLabel || '').trim(),
        durationMonths: Number(item.durationMonths || 1),
        quantity: Math.min(20, qty),
      });
    }
  }

  const resolved: Array<{
    productId: number;
    productName: string;
    imageUrl: string;
    durationLabel: string;
    durationMonths: number;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }> = [];

  let totalAmount = 0;

  for (const reqItem of mergedMap.values()) {
    const prodRows = await db
      .select()
      .from(products)
      .where(eq(products.id, reqItem.productId))
      .limit(1);

    const prod = prodRows[0];
    if (!prod || !prod.isActive || prod.status !== 'available') {
      return {
        error: `Produk ${prod?.name || '#' + reqItem.productId} sedang tidak aktif atau habis.`,
        items: [],
        totalAmount: 0,
      };
    }

    let durations: Array<{ label: string; months: number; price: number }> = [];
    try {
      durations = JSON.parse(prod.durationsJson);
    } catch {
      durations = [];
    }

    const matchedDur =
      durations.find(
        (d) =>
          (reqItem.durationLabel && d.label === reqItem.durationLabel) ||
          d.months === Number(reqItem.durationMonths),
      ) || durations[0];

    const unitPrice = Number(matchedDur?.price ?? prod.basePrice ?? 0);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return {
        error: `Harga untuk produk ${prod.name} belum tersedia.`,
        items: [],
        totalAmount: 0,
      };
    }

    if (prod.deliveryType === 'auto') {
      const stockRows = await db
        .select({ total: count() })
        .from(productInventory)
        .where(
          and(
            eq(productInventory.productId, prod.id),
            eq(productInventory.status, 'available'),
          ),
        );
      const available = Number(stockRows[0]?.total ?? 0);
      if (available < reqItem.quantity) {
        return {
          error: `Stok ${prod.name} tidak mencukupi (tersisa ${available}).`,
          items: [],
          totalAmount: 0,
        };
      }
    }

    const subtotal = unitPrice * reqItem.quantity;
    totalAmount += subtotal;

    resolved.push({
      productId: prod.id,
      productName: prod.name,
      imageUrl: prod.imageUrl,
      durationLabel: matchedDur?.label || prod.packageLabel || '1 Bulan',
      durationMonths: Number(matchedDur?.months || 1),
      quantity: reqItem.quantity,
      unitPrice,
      subtotal,
    });
  }

  return { error: null, items: resolved, totalAmount };
}

// ==========================================
// DIRECT CHECKOUT & MIDTRANS SNAP API
// ==========================================

function sanitizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(trimmed)) return null;
  return trimmed;
}

app.post('/api/customer-orders', async (req, res) => {
  try {
    const optionalUser = await getOptionalAuthUser(req);
    const sessionKey =
      sanitizeSessionKey(req.headers['x-cart-session']) ||
      sanitizeSessionKey((req.body as { sessionKey?: string })?.sessionKey) ||
      '';

    const { customerName, customerWhatsapp, customerEmail, notes, items, idempotencyKey } =
      req.body as {
        customerName?: string;
        customerWhatsapp?: string;
        customerEmail?: string;
        notes?: string;
        idempotencyKey?: string;
        items?: RawCartItemInput[];
      };

    const cleanName = (customerName || '').trim();
    const cleanWhatsapp = normalizeWhatsAppPhone(customerWhatsapp);
    const cleanEmail = (customerEmail || '').trim().toLowerCase();
    const cleanNotes = (notes || '').trim().slice(0, 500);
    const cleanIdempotency = sanitizeIdempotencyKey(idempotencyKey);

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Nama lengkap pembeli wajib diisi.' });
      return;
    }

    const digitsOnly = cleanWhatsapp.replace(/\D/g, '');
    if (digitsOnly.length < 8 || digitsOnly.length > 16) {
      res.status(400).json({ error: 'Nomor WhatsApp pembeli wajib diisi dengan valid (minimal 8 digit).' });
      return;
    }

    if (cleanEmail && !isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }

    const useSupabaseFallback = !isDatabaseConfigured() && isServerSupabaseConfigured();
    if (!isDatabaseConfigured() && !useSupabaseFallback) {
      assertDatabaseConfigured();
    }

    const validated = useSupabaseFallback
      ? await resolveAndValidateOrderItemsViaSupabase(items || [])
      : await resolveAndValidateOrderItems(items || []);
    if (validated.error || validated.items.length === 0) {
      res.status(400).json({ error: validated.error || 'Pilih produk terlebih dahulu.' });
      return;
    }
    if (validated.items.length !== 1) {
      res.status(400).json({ error: 'Satu transaksi hanya untuk satu produk yang dipilih.' });
      return;
    }

    // Prevent duplicate Midtrans transactions for the same checkout draft
    if (cleanIdempotency) {
      if (useSupabaseFallback) {
        const existingSupa = await findCustomerOrderByIdempotencyViaSupabase(cleanIdempotency);
        if (
          existingSupa &&
          existingSupa.order.snapToken &&
          existingSupa.order.totalAmount === validated.totalAmount &&
          (!existingSupa.order.sessionKey || existingSupa.order.sessionKey === sessionKey)
        ) {
          res.status(200).json({
            order: existingSupa.order,
            items: existingSupa.items,
            midtransMode: getMidtransMode(),
            reused: true,
          });
          return;
        }
      } else {
        const existingRows = await db
          .select()
          .from(customerOrders)
          .where(
            and(
              eq(customerOrders.idempotencyKey, cleanIdempotency),
              eq(customerOrders.status, 'MENUNGGU PEMBAYARAN'),
            ),
          )
          .orderBy(desc(customerOrders.createdAt))
          .limit(1);

        const existingOrder = existingRows[0];
        if (
          existingOrder &&
          existingOrder.snapToken &&
          existingOrder.totalAmount === validated.totalAmount &&
          (!existingOrder.sessionKey || existingOrder.sessionKey === sessionKey)
        ) {
          const existingItems = await db
            .select()
            .from(customerOrderItems)
            .where(eq(customerOrderItems.customerOrderId, existingOrder.id));
          res.status(200).json({
            order: existingOrder,
            items: existingItems,
            midtransMode: getMidtransMode(),
            reused: true,
          });
          return;
        }
      }
    }

    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderNumber = `MNS-PAY-${dateStamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const midtransSession = await createMidtransTransaction({
      orderNumber,
      grossAmount: validated.totalAmount,
      paymentMethod: 'midtrans_snap',
      customerName: cleanName,
      customerEmail: cleanEmail,
      customerPhone: cleanWhatsapp,
      items: validated.items.map((i) => ({
        id: i.productId,
        name: `${i.productName} (${i.durationLabel})`,
        price: i.unitPrice,
        quantity: i.quantity,
      })),
    });

    const created = useSupabaseFallback
      ? await createCustomerOrderViaSupabase({
          orderNumber,
          sessionKey,
          customerName: cleanName,
          customerWhatsapp: cleanWhatsapp,
          customerEmail: cleanEmail,
          notes: cleanNotes,
          totalAmount: validated.totalAmount,
          paymentMethod: 'midtrans_snap',
          snapToken: midtransSession.snapToken,
          snapRedirectUrl: midtransSession.snapRedirectUrl,
          vaNumber: midtransSession.vaNumber,
          qrString: midtransSession.qrString,
          idempotencyKey: cleanIdempotency,
          items: validated.items,
        })
      : await db.transaction(async (tx) => {
          const [newOrder] = await tx
            .insert(customerOrders)
            .values({
              orderNumber,
              userId: optionalUser?.id ?? null,
              sessionKey,
              customerName: cleanName,
              customerWhatsapp: cleanWhatsapp,
              customerEmail: cleanEmail,
              notes: cleanNotes,
              totalAmount: validated.totalAmount,
              status: 'MENUNGGU PEMBAYARAN',
              paymentMethod: 'midtrans_snap',
              midtransStatus: 'pending',
              snapToken: midtransSession.snapToken,
              snapRedirectUrl: midtransSession.snapRedirectUrl,
              vaNumber: midtransSession.vaNumber,
              qrString: midtransSession.qrString,
              signatureVerified: false,
              idempotencyKey: cleanIdempotency,
            })
            .returning();

          const insertedItems = [];
          for (const item of validated.items) {
            const [inserted] = await tx
              .insert(customerOrderItems)
              .values({
                customerOrderId: newOrder.id,
                productId: item.productId,
                productName: item.productName,
                durationLabel: item.durationLabel,
                durationMonths: item.durationMonths,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                subtotal: item.subtotal,
              })
              .returning();
            insertedItems.push(inserted);
          }

          return { order: newOrder, items: insertedItems };
        });

    res.status(201).json({
      ...created,
      midtransMode: midtransSession.mode,
    });
  } catch (error) {
    console.error('Create Midtrans customer order error:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Gagal membuat transaksi pembayaran Midtrans.',
    });
  }
});

app.get('/api/customer-orders/:orderNumber/status', async (req, res) => {
  try {
    const orderNumber = req.params['orderNumber'];
    const optionalUser = isDatabaseConfigured() ? await getOptionalAuthUser(req) : null;
    const sessionKey = sanitizeSessionKey(req.headers['x-cart-session']) || '';
    const useSupabaseFallback = !isDatabaseConfigured() && isServerSupabaseConfigured();

    if (useSupabaseFallback) {
      let supaResult = await fetchCustomerOrderByNumberViaSupabase(orderNumber);
      if (!supaResult) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }
      if (
        (supaResult.order.sessionKey || supaResult.order.userId) &&
        !(supaResult.order.sessionKey && sessionKey && supaResult.order.sessionKey === sessionKey)
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      if (supaResult.order.status === 'MENUNGGU PEMBAYARAN' && isMidtransConfigured()) {
        const midStatus = await fetchMidtransTransactionStatus(supaResult.order.orderNumber);
        if (midStatus && midStatus.transaction_status) {
          const parsedAmount = Math.round(
            Number(midStatus.gross_amount ?? supaResult.order.totalAmount),
          );
          if (parsedAmount === supaResult.order.totalAmount) {
            const mappedStatus = mapMidtransStatusToOrderStatus(
              midStatus.transaction_status,
              midStatus.fraud_status,
            );
            if (mappedStatus !== supaResult.order.status || midStatus.payment_type) {
              await processVerifiedCustomerOrderPaymentViaSupabase({
                orderNumber: supaResult.order.orderNumber,
                transactionStatus: midStatus.transaction_status,
                paymentType: midStatus.payment_type,
                grossAmount: parsedAmount,
                rawWebhookJson: JSON.stringify(midStatus),
                signatureVerified: true,
                mappedStatus,
              });
              const refreshed = await fetchCustomerOrderByNumberViaSupabase(orderNumber);
              if (refreshed) supaResult = refreshed;
            }
          }
        }
      }

      res.json({
        order: supaResult.order,
        items: supaResult.items,
        midtransMode: getMidtransMode(),
      });
      return;
    }

    const rows = await db
      .select()
      .from(customerOrders)
      .where(eq(customerOrders.orderNumber, orderNumber))
      .limit(1);

    let order = rows[0];
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      (optionalUser && (optionalUser.role === 'admin' || order.userId === optionalUser.id)) ||
      (order.sessionKey && sessionKey && order.sessionKey === sessionKey);

    if ((order.sessionKey || order.userId) && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    // Active backend verification with Midtrans Status API (never trust client callbacks alone)
    if (order.status === 'MENUNGGU PEMBAYARAN' && isMidtransConfigured()) {
      const midStatus = await fetchMidtransTransactionStatus(order.orderNumber);
      if (midStatus && midStatus.transaction_status) {
        const parsedAmount = Math.round(Number(midStatus.gross_amount ?? order.totalAmount));
        if (parsedAmount === order.totalAmount) {
          const mappedStatus = mapMidtransStatusToOrderStatus(
            midStatus.transaction_status,
            midStatus.fraud_status,
          );
          if (mappedStatus !== order.status || midStatus.payment_type) {
            await processVerifiedCustomerOrderPayment({
              orderNumber: order.orderNumber,
              transactionStatus: midStatus.transaction_status,
              fraudStatus: midStatus.fraud_status,
              paymentType: midStatus.payment_type,
              grossAmount: parsedAmount,
              rawWebhookJson: JSON.stringify(midStatus),
              signatureVerified: true,
              mappedStatus,
            });
            const refreshed = await db
              .select()
              .from(customerOrders)
              .where(eq(customerOrders.id, order.id))
              .limit(1);
            if (refreshed[0]) order = refreshed[0];
          }
        }
      }
    }

    const items = await db
      .select()
      .from(customerOrderItems)
      .where(eq(customerOrderItems.customerOrderId, order.id));

    res.json({
      order,
      items,
      midtransMode: getMidtransMode(),
    });
  } catch (error) {
    console.error('Check customer order status error:', error);
    res.status(500).json({ error: 'Gagal memeriksa status pembayaran pesanan.' });
  }
});

// Sandbox Simulation Trigger for direct checkout (strictly disabled when real MIDTRANS_SERVER_KEY is configured)
app.post('/api/customer-orders/:orderNumber/simulate-midtrans', async (req, res) => {
  try {
    if (getMidtransMode() !== 'simulation') {
      res.status(403).json({
        error: 'Simulasi dinonaktifkan karena kunci Midtrans aktif.',
      });
      return;
    }

    const orderNumber = req.params['orderNumber'];
    const optionalUser = isDatabaseConfigured() ? await getOptionalAuthUser(req) : null;
    const sessionKey = sanitizeSessionKey(req.headers['x-cart-session']) || '';
    const useSupabaseFallback = !isDatabaseConfigured() && isServerSupabaseConfigured();

    if (useSupabaseFallback) {
      const existingSupa = await fetchCustomerOrderByNumberViaSupabase(orderNumber);
      if (!existingSupa) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }
      if (
        (existingSupa.order.sessionKey || existingSupa.order.userId) &&
        !(existingSupa.order.sessionKey && sessionKey && existingSupa.order.sessionKey === sessionKey)
      ) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const { outcome, paymentMethod } = req.body as {
        outcome?: 'settlement' | 'expire' | 'cancel' | 'deny';
        paymentMethod?: string;
      };
      const txStatus =
        outcome === 'expire'
          ? 'expire'
          : outcome === 'cancel'
            ? 'cancel'
            : outcome === 'deny'
              ? 'deny'
              : 'settlement';
      const statusCode =
        txStatus === 'settlement' ? '200' : txStatus === 'expire' ? '407' : '202';
      const grossAmountStr = `${existingSupa.order.totalAmount}.00`;
      const signatureKey = computeMidtransSignature(
        existingSupa.order.orderNumber,
        statusCode,
        grossAmountStr,
      );
      if (
        !verifyMidtransSignature(
          existingSupa.order.orderNumber,
          statusCode,
          grossAmountStr,
          signatureKey,
        )
      ) {
        res.status(500).json({ error: 'Gagal memverifikasi signature simulasi.' });
        return;
      }

      const mappedStatus = mapMidtransStatusToOrderStatus(txStatus, 'accept');
      await processVerifiedCustomerOrderPaymentViaSupabase({
        orderNumber: existingSupa.order.orderNumber,
        transactionStatus: txStatus,
        paymentType: paymentMethod || 'qris',
        grossAmount: existingSupa.order.totalAmount,
        rawWebhookJson: JSON.stringify({
          simulated: true,
          order_id: existingSupa.order.orderNumber,
          status_code: statusCode,
          gross_amount: grossAmountStr,
          transaction_status: txStatus,
          payment_type: paymentMethod || 'qris',
          signature_verified: true,
        }),
        signatureVerified: true,
        mappedStatus,
      });

      const refreshed = await fetchCustomerOrderByNumberViaSupabase(orderNumber);
      res.json({
        order: refreshed?.order ?? existingSupa.order,
        items: refreshed?.items ?? existingSupa.items,
        midtransMode: getMidtransMode(),
      });
      return;
    }

    const rows = await db
      .select()
      .from(customerOrders)
      .where(eq(customerOrders.orderNumber, orderNumber))
      .limit(1);

    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      (optionalUser && (optionalUser.role === 'admin' || existing.userId === optionalUser.id)) ||
      (existing.sessionKey && sessionKey && existing.sessionKey === sessionKey);

    if ((existing.sessionKey || existing.userId) && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const { outcome, paymentMethod } = req.body as {
      outcome?: 'settlement' | 'expire' | 'cancel' | 'deny';
      paymentMethod?: string;
    };

    const txStatus =
      outcome === 'expire'
        ? 'expire'
        : outcome === 'cancel'
          ? 'cancel'
          : outcome === 'deny'
            ? 'deny'
            : 'settlement';
    const statusCode =
      txStatus === 'settlement' ? '200' : txStatus === 'expire' ? '407' : '202';
    const grossAmountStr = `${existing.totalAmount}.00`;
    const signatureKey = computeMidtransSignature(
      existing.orderNumber,
      statusCode,
      grossAmountStr,
    );

    if (!verifyMidtransSignature(existing.orderNumber, statusCode, grossAmountStr, signatureKey)) {
      res.status(500).json({ error: 'Gagal memverifikasi signature simulasi.' });
      return;
    }

    const mappedStatus = mapMidtransStatusToOrderStatus(txStatus, 'accept');
    await processVerifiedCustomerOrderPayment({
      orderNumber: existing.orderNumber,
      transactionStatus: txStatus,
      fraudStatus: 'accept',
      paymentType: paymentMethod || 'qris',
      grossAmount: existing.totalAmount,
      rawWebhookJson: JSON.stringify({
        simulated: true,
        order_id: existing.orderNumber,
        status_code: statusCode,
        gross_amount: grossAmountStr,
        transaction_status: txStatus,
        payment_type: paymentMethod || 'qris',
        signature_verified: true,
      }),
      signatureVerified: true,
      mappedStatus,
    });

    const [updatedOrder] = await db
      .select()
      .from(customerOrders)
      .where(eq(customerOrders.id, existing.id))
      .limit(1);
    const items = await db
      .select()
      .from(customerOrderItems)
      .where(eq(customerOrderItems.customerOrderId, existing.id));

    res.json({
      order: updatedOrder,
      items,
      midtransMode: getMidtransMode(),
    });
  } catch (error) {
    console.error('Simulate Midtrans customer order error:', error);
    res.status(500).json({ error: 'Gagal memproses simulasi pembayaran.' });
  }
});

// ==========================================
// CHECKOUT, ORDERS & PAYMENT GATEWAY
// ==========================================

app.post('/api/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const {
      items,
      customerName,
      customerEmail,
      customerPhone,
      voucherCode,
      paymentMethod,
      notes,
    } = req.body as {
      items?: Array<{ productId: number; durationMonths: number; quantity: number }>;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      voucherCode?: string;
      paymentMethod?: string;
      notes?: string;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Keranjang belanja tidak boleh kosong.' });
      return;
    }

    const cleanName = (customerName || authUser.name || '').trim();
    const cleanEmail = (customerEmail || authUser.email || '').trim().toLowerCase();
    const cleanPhone = (customerPhone || authUser.phone || '').trim();
    const chosenMethod = paymentMethod || 'midtrans_qris';

    if (!cleanName || !isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Nama dan email penerima wajib diisi dengan valid.' });
      return;
    }

    // Verify all product prices on server
    const resolvedItems: Array<{
      productId: number;
      productName: string;
      durationLabel: string;
      durationMonths: number;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }> = [];

    let subtotal = 0;

    for (const reqItem of items) {
      const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.quantity || 1))));
      const prodRows = await db
        .select()
        .from(products)
        .where(and(eq(products.id, Number(reqItem.productId)), eq(products.isActive, true)))
        .limit(1);

      const prod = prodRows[0];
      if (!prod || prod.status !== 'available' || prod.basePrice <= 0) {
        res.status(400).json({ error: 'Salah satu produk belum tersedia atau berstatus Draft/Habis.' });
        return;
      }

      const durations = JSON.parse(prod.durationsJson) as Array<{
        label: string;
        months: number;
        price: number;
      }>;
      const matchedDur =
        durations.find((d) => d.months === Number(reqItem.durationMonths)) || durations[0];

      if (!matchedDur || Number(matchedDur.price) <= 0) {
        res.status(400).json({ error: `Produk ${prod.name} belum memiliki harga valid.` });
        return;
      }

      if (prod.deliveryType === 'auto') {
        const stockCountRows = await db
          .select({ total: count() })
          .from(productInventory)
          .where(
            and(
              eq(productInventory.productId, prod.id),
              eq(productInventory.status, 'available'),
            ),
          );
        const avail = Number(stockCountRows[0]?.total ?? 0);
        if (avail < qty) {
          res.status(400).json({
            error: `Stok ${prod.name} saat ini tidak mencukupi (tersisa ${avail}).`,
          });
          return;
        }
      }

      const itemSubtotal = matchedDur.price * qty;
      subtotal += itemSubtotal;

      resolvedItems.push({
        productId: prod.id,
        productName: prod.name,
        durationLabel: matchedDur.label,
        durationMonths: matchedDur.months,
        quantity: qty,
        unitPrice: matchedDur.price,
        subtotal: itemSubtotal,
      });
    }

    let discountAmount = 0;
    let appliedVoucher: string | null = null;

    if (voucherCode && voucherCode.trim()) {
      const code = voucherCode.trim().toUpperCase();
      const vRows = await db
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.code, code), eq(vouchers.isActive, true)))
        .limit(1);
      const voucher = vRows[0];
      if (
        voucher &&
        voucher.usedCount < voucher.usageLimit &&
        subtotal >= voucher.minPurchase &&
        (!voucher.expiresAt || voucher.expiresAt.getTime() >= Date.now())
      ) {
        discountAmount =
          voucher.discountType === 'percent'
            ? Math.floor((subtotal * voucher.discountValue) / 100)
            : voucher.discountValue;
        if (voucher.maxDiscount && discountAmount > voucher.maxDiscount) {
          discountAmount = voucher.maxDiscount;
        }
        if (discountAmount > subtotal) discountAmount = subtotal;
        appliedVoucher = voucher.code;
      }
    }

    const totalAmount = Math.max(1000, subtotal - discountAmount);
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderNumber = `MNS-${dateStamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const midtransSession = await createMidtransTransaction({
      orderNumber,
      grossAmount: totalAmount,
      paymentMethod: chosenMethod,
      customerName: cleanName,
      customerEmail: cleanEmail,
      customerPhone: cleanPhone,
      items: resolvedItems.map((i) => ({
        id: i.productId,
        name: `${i.productName} (${i.durationLabel})`,
        price: i.unitPrice,
        quantity: i.quantity,
      })),
    });

    const created = await db.transaction(async (tx) => {
      const [newOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: authUser.id,
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          subtotal,
          discountAmount,
          voucherCode: appliedVoucher,
          totalAmount,
          status: 'pending_payment',
          paymentMethod: chosenMethod,
          deliveryStatus: 'awaiting_payment',
          notes: (notes || '').trim(),
        })
        .returning();

      for (const item of resolvedItems) {
        await tx.insert(orderItems).values({
          orderId: newOrder.id,
          productId: item.productId,
          productName: item.productName,
          durationLabel: item.durationLabel,
          durationMonths: item.durationMonths,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: item.subtotal,
          deliveredCredentials: null,
        });
      }

      const [newPayment] = await tx
        .insert(payments)
        .values({
          orderId: newOrder.id,
          provider: 'midtrans',
          externalRef: orderNumber,
          paymentType: chosenMethod,
          amount: totalAmount,
          status: 'pending',
          snapToken: midtransSession.snapToken,
          snapRedirectUrl: midtransSession.snapRedirectUrl,
          vaNumber: midtransSession.vaNumber,
          qrString: midtransSession.qrString,
          signatureVerified: false,
        })
        .returning();

      await tx.insert(notifications).values({
        userId: authUser.id,
        title: `MansyrStoree · Pesanan ${orderNumber} Menunggu Pembayaran`,
        message: `Total tagihan Rp${totalAmount.toLocaleString('id-ID')}. Produk digital akan dikirim otomatis setelah pembayaran terverifikasi.`,
        type: 'order',
        link: '/dashboard',
      });

      return { order: newOrder, payment: newPayment };
    });

    res.status(201).json({
      order: created.order,
      payment: created.payment,
      midtransMode: midtransSession.mode,
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Gagal membuat pesanan. Silakan coba lagi.' });
  }
});

// Standalone Midtrans Snap Transaction endpoint (verifies existing DB order & server totalAmount)
app.post('/api/midtrans/transaction', async (req, res) => {
  try {
    const optionalUser = await getOptionalAuthUser(req);
    const sessionKey =
      sanitizeSessionKey(req.headers['x-cart-session']) ||
      sanitizeSessionKey((req.body as { sessionKey?: string })?.sessionKey) ||
      '';

    const { orderNumber, paymentMethod } = req.body as {
      orderNumber?: string;
      paymentMethod?: string;
    };

    const cleanOrderNumber = (orderNumber || '').trim();
    if (!cleanOrderNumber) {
      res.status(400).json({ error: 'Nomor pesanan (orderNumber) wajib diisi.' });
      return;
    }

    const useSupabaseFallback = !isDatabaseConfigured() && isServerSupabaseConfigured();
    if (useSupabaseFallback) {
      const existingSupa = await fetchCustomerOrderByNumberViaSupabase(cleanOrderNumber);
      if (!existingSupa) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }
      if (
        (existingSupa.order.sessionKey || existingSupa.order.userId) &&
        !(existingSupa.order.sessionKey && sessionKey && existingSupa.order.sessionKey === sessionKey)
      ) {
        res.status(403).json({ error: 'Akses transaksi ditolak.' });
        return;
      }
      if (existingSupa.order.status === 'BERHASIL DIBAYAR') {
        res.status(409).json({ error: 'Pesanan ini sudah berhasil dibayar.' });
        return;
      }

      const chosenMethod = (paymentMethod || existingSupa.order.paymentMethod || 'midtrans_snap').trim();
      const midtransSession = await createMidtransTransaction({
        orderNumber: existingSupa.order.orderNumber,
        grossAmount: existingSupa.order.totalAmount,
        paymentMethod: chosenMethod,
        customerName: existingSupa.order.customerName,
        customerEmail: existingSupa.order.customerEmail,
        customerPhone: existingSupa.order.customerWhatsapp,
        items: existingSupa.items.map((i) => ({
          id: i.productId,
          name: `${i.productName} (${i.durationLabel})`,
          price: i.unitPrice,
          quantity: i.quantity,
        })),
      });

      const updatedOrder = await updateCustomerOrderTransactionViaSupabase({
        orderId: existingSupa.order.id,
        paymentMethod: chosenMethod,
        snapToken: midtransSession.snapToken,
        snapRedirectUrl: midtransSession.snapRedirectUrl,
        vaNumber: midtransSession.vaNumber,
        qrString: midtransSession.qrString,
      });

      res.json({
        order: updatedOrder,
        snapToken: updatedOrder.snapToken,
        snapRedirectUrl: updatedOrder.snapRedirectUrl,
        vaNumber: updatedOrder.vaNumber,
        qrString: updatedOrder.qrString,
        midtransMode: midtransSession.mode,
      });
      return;
    }

    const custOrderRows = await db
      .select()
      .from(customerOrders)
      .where(eq(customerOrders.orderNumber, cleanOrderNumber))
      .limit(1);
    const custOrder = custOrderRows[0];

    if (custOrder) {
      const isOwnerOrAdmin =
        (optionalUser && (optionalUser.role === 'admin' || custOrder.userId === optionalUser.id)) ||
        (custOrder.sessionKey && sessionKey && custOrder.sessionKey === sessionKey);

      if ((custOrder.sessionKey || custOrder.userId) && !isOwnerOrAdmin) {
        res.status(403).json({ error: 'Akses transaksi ditolak.' });
        return;
      }

      if (custOrder.status === 'BERHASIL DIBAYAR') {
        res.status(409).json({ error: 'Pesanan ini sudah berhasil dibayar.' });
        return;
      }

      const items = await db
        .select()
        .from(customerOrderItems)
        .where(eq(customerOrderItems.customerOrderId, custOrder.id));

      const chosenMethod = (paymentMethod || custOrder.paymentMethod || 'midtrans_snap').trim();
      const midtransSession = await createMidtransTransaction({
        orderNumber: custOrder.orderNumber,
        grossAmount: custOrder.totalAmount,
        paymentMethod: chosenMethod,
        customerName: custOrder.customerName,
        customerEmail: custOrder.customerEmail,
        customerPhone: custOrder.customerWhatsapp,
        items: items.map((i) => ({
          id: i.productId,
          name: `${i.productName} (${i.durationLabel})`,
          price: i.unitPrice,
          quantity: i.quantity,
        })),
      });

      const [updatedOrder] = await db
        .update(customerOrders)
        .set({
          paymentMethod: chosenMethod,
          snapToken: midtransSession.snapToken,
          snapRedirectUrl: midtransSession.snapRedirectUrl,
          vaNumber: midtransSession.vaNumber,
          qrString: midtransSession.qrString,
          updatedAt: new Date(),
        })
        .where(eq(customerOrders.id, custOrder.id))
        .returning();

      res.json({
        order: updatedOrder,
        snapToken: updatedOrder.snapToken,
        snapRedirectUrl: updatedOrder.snapRedirectUrl,
        vaNumber: updatedOrder.vaNumber,
        qrString: updatedOrder.qrString,
        midtransMode: midtransSession.mode,
      });
      return;
    }

    if (!optionalUser) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, cleanOrderNumber))
      .limit(1);
    const order = orderRows[0];

    if (!order || (order.userId !== optionalUser.id && optionalUser.role !== 'admin')) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const [orderItemRows, paymentRows] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.select().from(payments).where(eq(payments.orderId, order.id)).limit(1),
    ]);

    const chosenMethod = (paymentMethod || order.paymentMethod || 'midtrans_snap').trim();
    const midtransSession = await createMidtransTransaction({
      orderNumber: order.orderNumber,
      grossAmount: order.totalAmount,
      paymentMethod: chosenMethod,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      items: orderItemRows.map((i) => ({
        id: i.productId,
        name: `${i.productName} (${i.durationLabel})`,
        price: i.unitPrice,
        quantity: i.quantity,
      })),
    });

    if (paymentRows[0]) {
      await db
        .update(payments)
        .set({
          paymentType: chosenMethod,
          snapToken: midtransSession.snapToken,
          snapRedirectUrl: midtransSession.snapRedirectUrl,
          vaNumber: midtransSession.vaNumber,
          qrString: midtransSession.qrString,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, paymentRows[0].id));
    }

    res.json({
      orderNumber: order.orderNumber,
      snapToken: midtransSession.snapToken,
      snapRedirectUrl: midtransSession.snapRedirectUrl,
      vaNumber: midtransSession.vaNumber,
      qrString: midtransSession.qrString,
      midtransMode: midtransSession.mode,
    });
  } catch (error) {
    console.error('Create standalone Midtrans transaction error:', error);
    res.status(500).json({ error: 'Gagal membuat transaksi Midtrans.' });
  }
});

// Real Midtrans Webhook Notification Handler
async function handleMidtransWebhook(req: express.Request, res: express.Response) {
  try {
    const payload = req.body as {
      order_id?: string;
      status_code?: string;
      gross_amount?: string;
      signature_key?: string;
      transaction_status?: string;
      fraud_status?: string;
      payment_type?: string;
    };

    const orderId = String(payload.order_id || '');
    const statusCode = String(payload.status_code || '');
    const grossAmountRaw = String(payload.gross_amount || '');
    const signatureKey = String(payload.signature_key || '');

    if (!verifyMidtransSignature(orderId, statusCode, grossAmountRaw, signatureKey)) {
      res.status(403).json({ error: 'Invalid webhook signature' });
      return;
    }

    const parsedAmount = Math.round(Number(grossAmountRaw));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ error: 'Invalid gross_amount' });
      return;
    }

    if (!isDatabaseConfigured() && isServerSupabaseConfigured()) {
      const mappedStatus = mapMidtransStatusToOrderStatus(
        String(payload.transaction_status || 'pending'),
        payload.fraud_status,
      );
      const result = await processVerifiedCustomerOrderPaymentViaSupabase({
        orderNumber: orderId,
        transactionStatus: String(payload.transaction_status || 'pending'),
        paymentType: payload.payment_type,
        grossAmount: parsedAmount,
        rawWebhookJson: JSON.stringify(payload),
        signatureVerified: true,
        mappedStatus,
      });
      res.json({ received: true, ...result });
      return;
    }

    const custOrderRows = await db
      .select({ id: customerOrders.id })
      .from(customerOrders)
      .where(eq(customerOrders.orderNumber, orderId))
      .limit(1);

    if (custOrderRows.length > 0) {
      const mappedStatus = mapMidtransStatusToOrderStatus(
        String(payload.transaction_status || 'pending'),
        payload.fraud_status,
      );
      const result = await processVerifiedCustomerOrderPayment({
        orderNumber: orderId,
        transactionStatus: String(payload.transaction_status || 'pending'),
        fraudStatus: payload.fraud_status,
        paymentType: payload.payment_type,
        grossAmount: parsedAmount,
        rawWebhookJson: JSON.stringify(payload),
        signatureVerified: true,
        mappedStatus,
      });
      res.json({ received: true, ...result });
      return;
    }

    const result = await processVerifiedPayment({
      orderNumber: orderId,
      transactionStatus: String(payload.transaction_status || 'pending'),
      fraudStatus: payload.fraud_status,
      paymentType: payload.payment_type,
      grossAmount: parsedAmount,
      rawWebhookJson: JSON.stringify(payload),
      signatureVerified: true,
    });

    res.json({ received: true, ...result });
  } catch (error) {
    console.error('Webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

app.post('/api/webhooks/midtrans', handleMidtransWebhook);
app.post('/api/midtrans/webhook', handleMidtransWebhook);
app.post('/api/midtrans/notification', handleMidtransWebhook);

// Sandbox Simulation Trigger (strictly disabled when real MIDTRANS_SERVER_KEY is configured)
app.post('/api/payments/sandbox-confirm', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (getMidtransMode() !== 'simulation') {
      res.status(403).json({
        error: 'Simulasi dinonaktifkan karena Midtrans Live/Sandbox key aktif.',
      });
      return;
    }

    const { orderNumber, outcome } = req.body as {
      orderNumber?: string;
      outcome?: 'settlement' | 'expire';
    };

    if (!orderNumber) {
      res.status(400).json({ error: 'Nomor pesanan wajib diisi.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    const order = orderRows[0];

    if (!order || (order.userId !== req.authUser!.id && req.authUser!.role !== 'admin')) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const statusCode = outcome === 'expire' ? '407' : '200';
    const transactionStatus = outcome === 'expire' ? 'expire' : 'settlement';
    const grossAmountStr = `${order.totalAmount}.00`;
    const signatureKey = computeMidtransSignature(
      order.orderNumber,
      statusCode,
      grossAmountStr,
    );

    if (!verifyMidtransSignature(order.orderNumber, statusCode, grossAmountStr, signatureKey)) {
      res.status(500).json({ error: 'Gagal memverifikasi signature simulasi.' });
      return;
    }

    const result = await processVerifiedPayment({
      orderNumber: order.orderNumber,
      transactionStatus,
      fraudStatus: 'accept',
      paymentType: order.paymentMethod,
      grossAmount: order.totalAmount,
      rawWebhookJson: JSON.stringify({
        simulated: true,
        order_id: order.orderNumber,
        status_code: statusCode,
        gross_amount: grossAmountStr,
        transaction_status: transactionStatus,
        signature_verified: true,
      }),
      signatureVerified: true,
    });

    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('Sandbox confirm error:', error);
    res.status(500).json({ error: 'Gagal memproses simulasi pembayaran.' });
  }
});

app.get('/api/orders/:orderNumber', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orderNumber = req.params['orderNumber'];
    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    const order = orderRows[0];

    if (!order || (order.userId !== req.authUser!.id && req.authUser!.role !== 'admin')) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const [items, paymentRows] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.select().from(payments).where(eq(payments.orderId, order.id)).limit(1),
    ]);

    res.json({
      order,
      items,
      payment: paymentRows[0] || null,
    });
  } catch (error) {
    console.error('Fetch order error:', error);
    res.status(500).json({ error: 'Gagal memuat detail pesanan.' });
  }
});

// ==========================================
// CUSTOMER DASHBOARD ROUTES
// ==========================================

app.get('/api/customer/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;

    const [userOrders, userSubscriptions, userNotifications] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(eq(orders.userId, userId))
        .orderBy(desc(orders.createdAt)),
      db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, userId))
        .orderBy(desc(subscriptions.createdAt)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(30),
    ]);

    const orderIds = userOrders.map((o) => o.id);
    let itemsByOrder = new Map<number, typeof orderItems.$inferSelect[]>();
    let paymentByOrder = new Map<number, typeof payments.$inferSelect>();

    if (orderIds.length > 0) {
      const [allItems, allPayments] = await Promise.all([
        db
          .select()
          .from(orderItems)
          .where(
            sql`${orderItems.orderId} IN (${sql.join(
              orderIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
          ),
        db
          .select()
          .from(payments)
          .where(
            sql`${payments.orderId} IN (${sql.join(
              orderIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
          ),
      ]);

      for (const item of allItems) {
        const list = itemsByOrder.get(item.orderId) || [];
        list.push(item);
        itemsByOrder.set(item.orderId, list);
      }
      for (const pay of allPayments) {
        paymentByOrder.set(pay.orderId, pay);
      }
    }

    const enrichedOrders = userOrders.map((o) => ({
      ...o,
      items: itemsByOrder.get(o.id) || [],
      payment: paymentByOrder.get(o.id) || null,
    }));

    const now = Date.now();
    const enrichedSubs = userSubscriptions.map((sub) => {
      const msLeft = sub.expiresAt.getTime() - now;
      const daysLeft = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
      const computedStatus =
        msLeft <= 0 ? 'expired' : daysLeft <= 7 ? 'expiring_soon' : 'active';
      return { ...sub, daysLeft, computedStatus };
    });

    res.json({
      orders: enrichedOrders,
      subscriptions: enrichedSubs,
      notifications: userNotifications,
    });
  } catch (error) {
    console.error('Customer dashboard error:', error);
    res.status(500).json({ error: 'Gagal memuat dashboard pelanggan.' });
  }
});

app.post('/api/customer/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notifications read error:', error);
    res.status(500).json({ error: 'Gagal memperbarui notifikasi.' });
  }
});

// ==========================================
// ADMIN DASHBOARD ROUTES
// ==========================================

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const [
      allOrders,
      allUsers,
      allProducts,
      allCategories,
      allVouchers,
      allInventory,
      allPayments,
      recentLogs,
      settingsRows,
    ] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          name: users.name,
          phone: users.phone,
          role: users.role,
          emailVerified: users.emailVerified,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db.select().from(products).orderBy(asc(products.id)),
      db.select().from(categories).orderBy(categories.sortOrder),
      db.select().from(vouchers).orderBy(desc(vouchers.createdAt)),
      db.select().from(productInventory).orderBy(desc(productInventory.createdAt)),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(adminLogs).orderBy(desc(adminLogs.createdAt)).limit(40),
      db.select().from(siteSettings),
    ]);

    const catalogProducts = allProducts.filter((p) => p.status !== 'archived');
    const archivedRows = allProducts.filter((p) => p.status === 'archived');

    const allOrderItems = await db.select().from(orderItems);
    const itemsMap = new Map<number, typeof allOrderItems>();
    for (const item of allOrderItems) {
      const list = itemsMap.get(item.orderId) || [];
      list.push(item);
      itemsMap.set(item.orderId, list);
    }

    const payMap = new Map<number, typeof payments.$inferSelect>();
    for (const pay of allPayments) {
      payMap.set(pay.orderId, pay);
    }

    const paidOrders = allOrders.filter((o) => o.status === 'paid' || o.status === 'completed');
    const paidOrderIds = new Set(paidOrders.map((o) => o.id));
    const totalRevenue = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const totalTransactions = allOrders.length;
    const totalCustomers = allUsers.filter((u) => u.role === 'customer').length;

    const totalUnitsSold = allOrderItems
      .filter((i) => paidOrderIds.has(i.orderId))
      .reduce((sum, i) => sum + i.quantity, 0);

    // Best-selling product across historical + order items
    const sortedBySold = [...catalogProducts].sort((a, b) => b.soldCount - a.soldCount);
    const topProduct = sortedBySold[0] && sortedBySold[0].soldCount > 0 ? sortedBySold[0] : null;

    // Daily sales for last 7 days
    const nowDate = new Date();
    const dailyMap = new Map<string, { label: string; revenue: number; orders: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(nowDate);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      dailyMap.set(key, { label, revenue: 0, orders: 0 });
    }
    for (const o of paidOrders) {
      const key = new Date(o.createdAt).toISOString().slice(0, 10);
      const entry = dailyMap.get(key);
      if (entry) {
        entry.revenue += o.totalAmount;
        entry.orders += 1;
      }
    }

    // Monthly sales for last 6 months
    const monthlyMap = new Map<string, { label: string; revenue: number; orders: number }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
      monthlyMap.set(key, { label, revenue: 0, orders: 0 });
    }
    for (const o of paidOrders) {
      const d = new Date(o.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = monthlyMap.get(key);
      if (entry) {
        entry.revenue += o.totalAmount;
        entry.orders += 1;
      }
    }

    const enrichAdminRow = (p: typeof allProducts[number]) => {
      const availableStock = allInventory.filter(
        (i) => i.productId === p.id && i.status === 'available',
      ).length;
      const derivedStatus =
        p.status === 'archived'
          ? 'archived'
          : !p.isActive || p.status === 'draft' || p.basePrice <= 0
            ? 'draft'
            : p.status === 'out_of_stock' || (p.deliveryType === 'auto' && availableStock === 0)
              ? 'out_of_stock'
              : 'available';
      return {
        ...p,
        status: derivedStatus,
        durations: JSON.parse(p.durationsJson),
        availableStock,
      };
    };

    const enrichedAdminProducts = catalogProducts.map(enrichAdminRow);
    const enrichedArchivedProducts = archivedRows.map(enrichAdminRow);

    const availableProductsCount = enrichedAdminProducts.filter(
      (p) => p.status === 'available',
    ).length;
    const outOfStockProductsCount = enrichedAdminProducts.filter(
      (p) => p.status === 'out_of_stock',
    ).length;

    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.key] = s.value;

    const [allCustomerOrders, allCustomerOrderItems] = await Promise.all([
      db.select().from(customerOrders).orderBy(desc(customerOrders.createdAt)),
      db.select().from(customerOrderItems),
    ]);
    const custItemsMap = new Map<number, typeof allCustomerOrderItems>();
    for (const item of allCustomerOrderItems) {
      const list = custItemsMap.get(item.customerOrderId) || [];
      list.push(item);
      custItemsMap.set(item.customerOrderId, list);
    }

    const paidCustomerOrders = allCustomerOrders.filter(
      (co) => co.status === 'BERHASIL DIBAYAR',
    );
    const paidCustomerRevenue = paidCustomerOrders.reduce((s, co) => s + co.totalAmount, 0);
    const paidCustomerUnits = paidCustomerOrders.reduce(
      (s, co) =>
        s + (custItemsMap.get(co.id) || []).reduce((acc, it) => acc + it.quantity, 0),
      0,
    );

    for (const co of paidCustomerOrders) {
      const d = new Date(co.paidAt || co.createdAt);
      const dayKey = d.toISOString().slice(0, 10);
      const dayEntry = dailyMap.get(dayKey);
      if (dayEntry) {
        dayEntry.revenue += co.totalAmount;
        dayEntry.orders += 1;
      }
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const monthEntry = monthlyMap.get(monthKey);
      if (monthEntry) {
        monthEntry.revenue += co.totalAmount;
        monthEntry.orders += 1;
      }
    }

    res.json({
      stats: {
        totalRevenue: totalRevenue + paidCustomerRevenue,
        totalTransactions: totalTransactions + allCustomerOrders.length,
        paidTransactions: paidOrders.length + paidCustomerOrders.length,
        totalUnitsSold: totalUnitsSold + paidCustomerUnits,
        totalCustomers,
        activeProducts: catalogProducts.filter((p) => p.isActive).length,
        availableStockCount: allInventory.filter((i) => i.status === 'available').length,
        availableProductsCount,
        outOfStockProductsCount,
        bestsellerName: topProduct ? topProduct.name : '-',
        bestsellerSold: topProduct ? topProduct.soldCount : 0,
      },
      dailySales: Array.from(dailyMap.values()),
      monthlySales: Array.from(monthlyMap.values()),
      orders: allOrders.map((o) => ({
        ...o,
        items: itemsMap.get(o.id) || [],
        payment: payMap.get(o.id) || null,
      })),
      customerOrders: allCustomerOrders.map((co) => ({
        ...co,
        items: custItemsMap.get(co.id) || [],
      })),
      users: allUsers,
      products: enrichedAdminProducts,
      archivedProducts: enrichedArchivedProducts,
      categories: allCategories,
      vouchers: allVouchers,
      inventory: allInventory,
      logs: recentLogs,
      settings,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Gagal memuat data dashboard admin.' });
  }
});

// Admin Product CRUD
app.post('/api/admin/products', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      categoryId: number;
      name: string;
      shortDesc: string;
      description: string;
      imageUrl: string;
      basePrice: number;
      originalPrice?: number;
      durations: Array<{ label: string; months: number; price: number; skuSuffix: string }>;
      warrantyInfo: string;
      accountType?: string;
      packageLabel?: string;
      termsOfUse: string;
      deliveryType: string;
      status?: 'draft' | 'available' | 'out_of_stock';
      isBestseller?: boolean;
      isNew?: boolean;
      isActive?: boolean;
    };

    if (!body.name || !body.categoryId) {
      res.status(400).json({ error: 'Nama produk dan kategori wajib diisi.' });
      return;
    }

    const numericPrice = Math.max(0, Number(body.basePrice || 0));
    const requestedStatus = body.status || (numericPrice > 0 ? 'available' : 'draft');
    const resolvedStatus =
      numericPrice <= 0
        ? 'draft'
        : requestedStatus === 'draft' || requestedStatus === 'out_of_stock'
          ? requestedStatus
          : 'available';

    const slug =
      body.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      crypto.randomBytes(2).toString('hex');

    const [created] = await db
      .insert(products)
      .values({
        categoryId: Number(body.categoryId),
        slug,
        name: body.name.trim(),
        shortDesc: (body.shortDesc || '').trim(),
        description: (body.description || body.shortDesc || '').trim(),
        imageUrl: body.imageUrl?.trim() || '/logos/chatgpt.svg',
        basePrice: numericPrice,
        originalPrice: body.originalPrice ? Number(body.originalPrice) : null,
        durationsJson: JSON.stringify(
          body.durations?.length
            ? body.durations
            : [
                {
                  label: body.packageLabel?.trim() || '1 Bulan',
                  months: 1,
                  price: numericPrice,
                  skuSuffix: '1M',
                },
              ],
        ),
        warrantyInfo: body.warrantyInfo?.trim() || 'Garansi Resmi 30 Hari',
        accountType: body.accountType?.trim() || 'Lisensi Resmi',
        packageLabel: body.packageLabel?.trim() || '1 Bulan',
        termsOfUse: body.termsOfUse?.trim() || '',
        deliveryType: body.deliveryType === 'manual' ? 'manual' : 'auto',
        status: resolvedStatus,
        isActive: body.isActive ?? resolvedStatus !== 'draft',
        isBestseller: Boolean(body.isBestseller),
        isNew: Boolean(body.isNew ?? true),
      })
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'CREATE_PRODUCT',
      targetType: 'product',
      targetId: String(created.id),
      details: `Menambahkan produk ${created.name} (${resolvedStatus})`,
    });

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ error: 'Gagal menambahkan produk.' });
  }
});

app.put('/api/admin/products/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const existingRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    const existingProd = existingRows[0];
    if (!existingProd) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    const body = req.body as Partial<{
      categoryId: number;
      name: string;
      shortDesc: string;
      description: string;
      imageUrl: string;
      basePrice: number;
      originalPrice: number | null;
      durations: Array<{ label: string; months: number; price: number; skuSuffix: string }>;
      warrantyInfo: string;
      accountType: string;
      packageLabel: string;
      termsOfUse: string;
      deliveryType: string;
      status: 'draft' | 'available' | 'out_of_stock' | 'archived';
      isBestseller: boolean;
      isNew: boolean;
      isActive: boolean;
    }>;

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (body.categoryId !== undefined) updateSet['categoryId'] = Number(body.categoryId);
    if (body.name !== undefined) updateSet['name'] = body.name.trim();
    if (body.shortDesc !== undefined) updateSet['shortDesc'] = body.shortDesc.trim();
    if (body.description !== undefined) updateSet['description'] = body.description.trim();
    if (body.imageUrl !== undefined) updateSet['imageUrl'] = body.imageUrl.trim();
    if (body.basePrice !== undefined) updateSet['basePrice'] = Math.max(0, Number(body.basePrice));
    if (body.originalPrice !== undefined) updateSet['originalPrice'] = body.originalPrice;
    if (body.durations !== undefined) {
      updateSet['durationsJson'] = JSON.stringify(body.durations);
    }
    if (body.warrantyInfo !== undefined) updateSet['warrantyInfo'] = body.warrantyInfo.trim();
    if (body.accountType !== undefined) updateSet['accountType'] = body.accountType.trim();
    if (body.packageLabel !== undefined) updateSet['packageLabel'] = body.packageLabel.trim();
    if (body.termsOfUse !== undefined) updateSet['termsOfUse'] = body.termsOfUse.trim();
    if (body.deliveryType !== undefined) updateSet['deliveryType'] = body.deliveryType;
    if (body.isBestseller !== undefined) updateSet['isBestseller'] = body.isBestseller;
    if (body.isNew !== undefined) updateSet['isNew'] = body.isNew;

    const nextPrice =
      body.basePrice !== undefined ? Math.max(0, Number(body.basePrice)) : existingProd.basePrice;

    if (body.status === 'available' && nextPrice <= 0) {
      res.status(400).json({
        error: 'Tetapkan harga produk terlebih dahulu (> Rp0) sebelum mengaktifkan status Tersedia.',
      });
      return;
    }

    if (body.status !== undefined) {
      const normalizedStatus = nextPrice <= 0 && body.status !== 'archived' ? 'draft' : body.status;
      updateSet['status'] = normalizedStatus;
      if (body.isActive === undefined) {
        updateSet['isActive'] = normalizedStatus !== 'draft' && normalizedStatus !== 'archived';
      }
    } else if (nextPrice <= 0 && existingProd.status !== 'archived') {
      updateSet['status'] = 'draft';
    }

    if (body.isActive !== undefined) {
      updateSet['isActive'] = body.isActive;
      if (!body.isActive && body.status === undefined) {
        updateSet['status'] = 'draft';
      } else if (body.isActive && body.status === undefined && existingProd.status === 'draft') {
        if (nextPrice <= 0) {
          res.status(400).json({
            error: 'Tetapkan harga produk terlebih dahulu (> Rp0) sebelum mengaktifkan produk.',
          });
          return;
        }
        updateSet['status'] = 'available';
      }
    }

    const [updated] = await db
      .update(products)
      .set(updateSet)
      .where(eq(products.id, id))
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'UPDATE_PRODUCT',
      targetType: 'product',
      targetId: String(id),
      details: `Memperbarui produk ${updated.name} (status: ${updated.status})`,
    });

    res.json({ product: updated });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ error: 'Gagal memperbarui produk.' });
  }
});

app.post('/api/admin/products/:id/stock', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const { targetStock, durationMonths } = req.body as {
      targetStock?: number;
      durationMonths?: number;
    };

    const prodRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    const prod = prodRows[0];
    if (!prod) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    const desired = Math.max(0, Math.min(500, Math.floor(Number(targetStock ?? 0))));
    const months = Number(durationMonths || 1);

    const availableItems = await db
      .select()
      .from(productInventory)
      .where(and(eq(productInventory.productId, id), eq(productInventory.status, 'available')));

    const currentCount = availableItems.length;

    if (desired > currentCount) {
      const toAdd = desired - currentCount;
      const newRows = Array.from({ length: toAdd }, (_, idx) => {
        const code = `MNS-${prod.slug.slice(0, 4).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${idx + 1}`;
        return {
          productId: id,
          durationMonths: months,
          credentialPayload: `Kode ${prod.accountType} MansyrStoree: ${code}\nProduk: ${prod.name} (${prod.packageLabel})\nPanduan: Tukarkan kode resmi pada platform layanan ${prod.name}.`,
          status: 'available',
        };
      });
      await db.insert(productInventory).values(newRows);
    } else if (desired < currentCount) {
      const toRemove = availableItems.slice(0, currentCount - desired).map((r) => r.id);
      for (const removeId of toRemove) {
        await db.delete(productInventory).where(eq(productInventory.id, removeId));
      }
    }

    const nextStatus =
      prod.basePrice <= 0
        ? 'draft'
        : prod.status === 'draft'
          ? 'draft'
          : desired > 0 || prod.deliveryType === 'manual'
            ? 'available'
            : 'out_of_stock';

    await db
      .update(products)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(products.id, id));

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'ADJUST_PRODUCT_STOCK',
      targetType: 'product',
      targetId: String(id),
      details: `Mengatur stok ${prod.name} menjadi ${desired} unit`,
    });

    res.json({ ok: true, stock: desired, status: nextStatus });
  } catch (error) {
    console.error('Adjust stock error:', error);
    res.status(500).json({ error: 'Gagal mengatur stok produk.' });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const existingRefs = await db
      .select({ total: count() })
      .from(orderItems)
      .where(eq(orderItems.productId, id));

    if ((existingRefs[0]?.total ?? 0) > 0) {
      await db
        .update(products)
        .set({ isActive: false, status: 'archived', updatedAt: new Date() })
        .where(eq(products.id, id));
      await logAdminAction({
        adminUserId: req.authUser!.id,
        adminEmail: req.authUser!.email,
        action: 'ARCHIVE_PRODUCT',
        targetType: 'product',
        targetId: String(id),
        details: 'Produk diarsipkan karena memiliki riwayat transaksi.',
      });
      res.json({ deleted: true, archived: true });
      return;
    }

    await db.delete(productInventory).where(eq(productInventory.productId, id));
    await db.delete(products).where(eq(products.id, id));

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'DELETE_PRODUCT',
      targetType: 'product',
      targetId: String(id),
      details: `Menghapus produk #${id}`,
    });

    res.json({ deleted: true, archived: false });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ error: 'Gagal menghapus produk.' });
  }
});

// Admin Category CRUD
app.post('/api/admin/categories', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { name, description, imageUrl } = req.body as {
      name?: string;
      description?: string;
      imageUrl?: string;
    };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Nama kategori wajib diisi.' });
      return;
    }
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      crypto.randomBytes(2).toString('hex');

    const [created] = await db
      .insert(categories)
      .values({
        name: name.trim(),
        slug,
        description: (description || '').trim(),
        imageUrl: imageUrl?.trim() || '/logos/chatgpt.svg',
        sortOrder: 10,
      })
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'CREATE_CATEGORY',
      targetType: 'category',
      targetId: String(created.id),
      details: `Kategori baru: ${created.name}`,
    });

    res.status(201).json({ category: created });
  } catch (error) {
    console.error('Create category error:', error);
    res.status(500).json({ error: 'Gagal menambahkan kategori.' });
  }
});

app.put('/api/admin/categories/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const { name, description, isActive } = req.body as {
      name?: string;
      description?: string;
      isActive?: boolean;
    };
    const [updated] = await db
      .update(categories)
      .set({
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(description !== undefined ? { description: description.trim() } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      })
      .where(eq(categories.id, id))
      .returning();

    res.json({ category: updated });
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({ error: 'Gagal memperbarui kategori.' });
  }
});

// Admin Inventory Stock Management
app.post('/api/admin/inventory', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { productId, durationMonths, payloads } = req.body as {
      productId?: number;
      durationMonths?: number;
      payloads?: string[];
    };

    if (!productId || !Array.isArray(payloads) || payloads.length === 0) {
      res.status(400).json({ error: 'Produk dan minimal satu data stok digital wajib diisi.' });
      return;
    }

    const cleanPayloads = payloads.map((p) => p.trim()).filter(Boolean);
    const inserted = await db
      .insert(productInventory)
      .values(
        cleanPayloads.map((credentialPayload) => ({
          productId: Number(productId),
          durationMonths: Number(durationMonths || 1),
          credentialPayload,
          status: 'available',
        })),
      )
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'ADD_INVENTORY_STOCK',
      targetType: 'product_inventory',
      targetId: String(productId),
      details: `Menambahkan ${inserted.length} stok digital (${durationMonths || 1} bulan)`,
    });

    res.status(201).json({ added: inserted.length, items: inserted });
  } catch (error) {
    console.error('Add inventory error:', error);
    res.status(500).json({ error: 'Gagal menambahkan stok digital.' });
  }
});

app.delete('/api/admin/inventory/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    await db
      .delete(productInventory)
      .where(and(eq(productInventory.id, id), eq(productInventory.status, 'available')));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete inventory error:', error);
    res.status(500).json({ error: 'Gagal menghapus item stok.' });
  }
});

// Admin Order Verification & Manual Fulfillment
app.post(
  '/api/admin/orders/:orderNumber/verify-payment',
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const orderNumber = req.params['orderNumber'];
      const orderRows = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);
      const order = orderRows[0];
      if (!order) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }

      const result = await processVerifiedPayment({
        orderNumber: order.orderNumber,
        transactionStatus: 'settlement',
        fraudStatus: 'accept',
        paymentType: order.paymentMethod,
        grossAmount: order.totalAmount,
        rawWebhookJson: JSON.stringify({
          verifiedByAdmin: req.authUser!.email,
          verifiedAt: new Date().toISOString(),
        }),
        signatureVerified: true,
      });

      await logAdminAction({
        adminUserId: req.authUser!.id,
        adminEmail: req.authUser!.email,
        action: 'VERIFY_ORDER_PAYMENT',
        targetType: 'order',
        targetId: order.orderNumber,
        details: `Verifikasi manual pembayaran -> ${result.orderStatus} (${result.deliveryStatus})`,
      });

      res.json(result);
    } catch (error) {
      console.error('Admin verify order error:', error);
      res.status(500).json({ error: 'Gagal memverifikasi pesanan.' });
    }
  },
);

app.put('/api/admin/orders/:orderNumber/deliver', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const orderNumber = req.params['orderNumber'];
    const { itemId, credentials } = req.body as { itemId?: number; credentials?: string };
    if (!itemId || !credentials?.trim()) {
      res.status(400).json({ error: 'Item pesanan dan kredensial wajib diisi.' });
      return;
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    const order = orderRows[0];
    if (!order || (order.status !== 'paid' && order.status !== 'completed')) {
      res.status(400).json({ error: 'Pesanan belum terverifikasi pembayarannya.' });
      return;
    }

    const now = new Date();
    const [updatedItem] = await db
      .update(orderItems)
      .set({ deliveredCredentials: credentials.trim() })
      .where(and(eq(orderItems.id, Number(itemId)), eq(orderItems.orderId, order.id)))
      .returning();

    if (!updatedItem) {
      res.status(404).json({ error: 'Item pesanan tidak ditemukan.' });
      return;
    }

    const expiresAt = new Date(now);
    expiresAt.setMonth(expiresAt.getMonth() + updatedItem.durationMonths);

    await db.insert(subscriptions).values({
      userId: order.userId,
      orderId: order.id,
      productId: updatedItem.productId,
      productName: updatedItem.productName,
      durationLabel: updatedItem.durationLabel,
      credentials: credentials.trim(),
      status: 'active',
      startsAt: now,
      expiresAt,
    });

    await db
      .update(orders)
      .set({ status: 'completed', deliveryStatus: 'delivered', updatedAt: now })
      .where(eq(orders.id, order.id));

    await db.insert(notifications).values({
      userId: order.userId,
      title: `Pengiriman Manual ${order.orderNumber} Selesai`,
      message: `Akses untuk ${updatedItem.productName} telah dikirim oleh admin dan aktif di dashboard Anda.`,
      type: 'delivery',
      link: '/dashboard',
    });

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'MANUAL_DELIVER_ORDER',
      targetType: 'order',
      targetId: order.orderNumber,
      details: `Pengiriman kredensial manual untuk item ${updatedItem.productName}`,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Manual deliver error:', error);
    res.status(500).json({ error: 'Gagal mengirim produk secara manual.' });
  }
});

app.put(
  '/api/admin/customer-orders/:orderNumber/status',
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const orderNumber = req.params['orderNumber'];
      const { status } = req.body as { status?: string };
      const allowed = new Set([
        'MENUNGGU PEMBAYARAN',
        'BERHASIL DIBAYAR',
        'KADALUWARSA',
        'DIBATALKAN',
        'GAGAL',
      ]);
      if (!status || !allowed.has(status)) {
        res.status(400).json({ error: 'Status pesanan tidak valid.' });
        return;
      }

      const existingRows = await db
        .select()
        .from(customerOrders)
        .where(eq(customerOrders.orderNumber, orderNumber))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(customerOrders)
        .set({
          status,
          paidAt: status === 'BERHASIL DIBAYAR' && !existing.paidAt ? now : existing.paidAt,
          updatedAt: now,
        })
        .where(eq(customerOrders.orderNumber, orderNumber))
        .returning();

      await logAdminAction({
        adminUserId: req.authUser!.id,
        adminEmail: req.authUser!.email,
        action: 'UPDATE_CUSTOMER_ORDER_STATUS',
        targetType: 'customer_order',
        targetId: orderNumber,
        details: `Mengubah status pembayaran pesanan menjadi ${status}`,
      });

      res.json({ order: updated });
    } catch (error) {
      console.error('Update customer order status error:', error);
      res.status(500).json({ error: 'Gagal memperbarui status pesanan.' });
    }
  },
);

// Admin Voucher CRUD
app.post('/api/admin/vouchers', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      code: string;
      description: string;
      discountType: string;
      discountValue: number;
      minPurchase?: number;
      maxDiscount?: number;
      usageLimit?: number;
    };
    if (!body.code?.trim() || !body.discountValue) {
      res.status(400).json({ error: 'Kode dan nilai diskon wajib diisi.' });
      return;
    }
    const [created] = await db
      .insert(vouchers)
      .values({
        code: body.code.trim().toUpperCase(),
        description: (body.description || '').trim(),
        discountType: body.discountType === 'fixed' ? 'fixed' : 'percent',
        discountValue: Number(body.discountValue),
        minPurchase: Number(body.minPurchase || 0),
        maxDiscount: body.maxDiscount ? Number(body.maxDiscount) : null,
        usageLimit: Number(body.usageLimit || 100),
      })
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'CREATE_VOUCHER',
      targetType: 'voucher',
      targetId: created.code,
      details: `Membuat voucher ${created.code}`,
    });

    res.status(201).json({ voucher: created });
  } catch (error) {
    console.error('Create voucher error:', error);
    res.status(500).json({ error: 'Gagal membuat voucher. Pastikan kode belum ada.' });
  }
});

app.put('/api/admin/vouchers/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const { isActive } = req.body as { isActive?: boolean };
    const [updated] = await db
      .update(vouchers)
      .set({ isActive: Boolean(isActive) })
      .where(eq(vouchers.id, id))
      .returning();
    res.json({ voucher: updated });
  } catch (error) {
    console.error('Toggle voucher error:', error);
    res.status(500).json({ error: 'Gagal memperbarui voucher.' });
  }
});

// Admin User Role Management
app.put('/api/admin/users/:id/role', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const { role } = req.body as { role?: string };
    if (role !== 'admin' && role !== 'customer') {
      res.status(400).json({ error: 'Role tidak valid.' });
      return;
    }
    if (id === req.authUser!.id && role !== 'admin') {
      res.status(400).json({ error: 'Tidak dapat menurunkan peran akun Anda sendiri.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'UPDATE_USER_ROLE',
      targetType: 'user',
      targetId: String(id),
      details: `Mengubah peran ${updated.email} menjadi ${role}`,
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({ error: 'Gagal mengubah peran pengguna.' });
  }
});

// Admin Website Settings
app.put('/api/admin/settings', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const updates = req.body as Record<string, string>;
    const allowedKeys = [
      'store_name',
      'store_tagline',
      'support_email',
      'support_whatsapp',
      'announcement_text',
    ];
    for (const key of allowedKeys) {
      if (typeof updates[key] === 'string') {
        await db
          .insert(siteSettings)
          .values({ key, value: updates[key].trim(), updatedAt: new Date() })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value: updates[key].trim(), updatedAt: new Date() },
          });
      }
    }

    await logAdminAction({
      adminUserId: req.authUser!.id,
      adminEmail: req.authUser!.email,
      action: 'UPDATE_SITE_SETTINGS',
      targetType: 'site_settings',
      details: 'Memperbarui konfigurasi website toko',
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan website.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

export default app;
