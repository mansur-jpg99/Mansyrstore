import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigurationError';
  }
}

function getConnectionString(): string | undefined {
  const candidates = [
    process.env['DATABASE_URL'],
    process.env['POSTGRES_URL'],
    process.env['POSTGRES_PRISMA_URL'],
    process.env['POSTGRES_URL_NON_POOLING'],
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

export function isDatabaseConfigured(): boolean {
  if (getConnectionString()) return true;
  const host = process.env['SQL_HOST']?.trim();
  const dbName = process.env['SQL_DB_NAME']?.trim();
  const user = process.env['SQL_USER']?.trim();
  return Boolean(host && dbName && user);
}

export function assertDatabaseConfigured(): void {
  if (!isDatabaseConfigured()) {
    throw new DatabaseConfigurationError(
      'Konfigurasi database belum diatur. Tambahkan Environment Variable DATABASE_URL (atau SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) di pengaturan project Vercel lalu deploy ulang.',
    );
  }
}

function shouldUseSsl(connectionString?: string, host?: string): PoolConfig['ssl'] {
  const sqlSslEnv = process.env['SQL_SSL']?.trim().toLowerCase();
  const pgSslEnv = process.env['PGSSLMODE']?.trim().toLowerCase();

  if (sqlSslEnv === 'false' || pgSslEnv === 'disable') {
    return undefined;
  }

  if (connectionString) {
    const lower = connectionString.toLowerCase();
    if (lower.includes('sslmode=disable')) {
      return undefined;
    }
    const isLocalConn =
      lower.includes('localhost') || lower.includes('127.0.0.1') || lower.includes('::1');
    if (
      !isLocalConn ||
      lower.includes('sslmode=require') ||
      lower.includes('sslmode=verify-full') ||
      lower.includes('sslmode=no-verify') ||
      sqlSslEnv === 'true' ||
      pgSslEnv === 'require'
    ) {
      return { rejectUnauthorized: false };
    }
    return undefined;
  }

  if (sqlSslEnv === 'true' || pgSslEnv === 'require') {
    return { rejectUnauthorized: false };
  }

  // On Vercel with a remote SQL_HOST, default to SSL unless SQL_SSL=false
  if (
    process.env['VERCEL'] === '1' &&
    host &&
    host !== 'localhost' &&
    host !== '127.0.0.1' &&
    !host.startsWith('/cloudsql/')
  ) {
    return { rejectUnauthorized: false };
  }

  return undefined;
}

function buildPoolConfig(): PoolConfig {
  const connectionString = getConnectionString();
  const isServerless = Boolean(process.env['VERCEL'] || process.env['AWS_LAMBDA_FUNCTION_NAME']);
  const max = isServerless ? 5 : 10;

  if (connectionString) {
    const ssl = shouldUseSsl(connectionString);
    return {
      connectionString,
      ssl,
      max,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
    };
  }

  const host = process.env['SQL_HOST']?.trim();
  const user = process.env['SQL_USER']?.trim();
  const password = process.env['SQL_PASSWORD'];
  const database = process.env['SQL_DB_NAME']?.trim();
  const portRaw = process.env['SQL_PORT']?.trim();
  const port = portRaw && Number.isFinite(Number(portRaw)) ? Number(portRaw) : undefined;

  return {
    host: host || 'unconfigured-db-host',
    port,
    user,
    password,
    database,
    ssl: shouldUseSsl(undefined, host),
    max,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export function formatDatabaseError(error: unknown): { status: number; message: string } {
  if (error instanceof DatabaseConfigurationError) {
    return { status: 503, message: error.message };
  }

  const errObj = error as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = errObj?.code || errObj?.cause?.code || '';
  const rawOriginal = errObj?.message || errObj?.cause?.message || '';
  const rawMsg = rawOriginal.toLowerCase();

  const hasSupabaseEnv = Boolean(
    (process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'])?.trim() &&
      (
        process.env['SUPABASE_SERVICE_ROLE_KEY'] ||
        process.env['SUPABASE_ANON_KEY'] ||
        process.env['VITE_SUPABASE_ANON_KEY']
      )?.trim(),
  );

  if (!isDatabaseConfigured()) {
    if (hasSupabaseEnv) {
      if (rawMsg.includes('schema cache') || rawMsg.includes('does not exist') || rawMsg.includes('42p01')) {
        return {
          status: 503,
          message:
            'Koneksi Supabase terhubung, tetapi tabel katalog (categories / products) belum tersedia di Supabase. Pastikan skema tabel sudah dibuat dan data 26 produk telah di-seed.',
        };
      }
      if (rawMsg.includes('row-level security') || rawMsg.includes('permission denied') || rawMsg.includes('jwt')) {
        return {
          status: 503,
          message:
            'Koneksi Supabase terhubung, tetapi akses baca ditolak oleh kebijakan RLS Supabase. Pastikan policy SELECT publik aktif pada tabel categories dan products.',
        };
      }
      return {
        status: 503,
        message: rawOriginal || 'Gagal memuat katalog dari Supabase.',
      };
    }

    return {
      status: 503,
      message:
        'Konfigurasi database belum diatur. Atur VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY atau DATABASE_URL pada Environment Variables Vercel.',
    };
  }

  if (code === '28P01' || code === '28000' || rawMsg.includes('password authentication failed')) {
    return {
      status: 503,
      message:
        'Autentikasi database gagal. Periksa kembali username, password, atau DATABASE_URL pada Environment Variables Vercel.',
    };
  }

  if (code === '3D000' || (rawMsg.includes('database') && rawMsg.includes('does not exist'))) {
    return {
      status: 503,
      message:
        'Nama database tidak ditemukan di server PostgreSQL. Periksa kembali DATABASE_URL atau SQL_DB_NAME.',
    };
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    rawMsg.includes('timeout') ||
    rawMsg.includes('ssl')
  ) {
    return {
      status: 503,
      message:
        'Tidak dapat terhubung ke server database production. Pastikan server PostgreSQL dapat diakses dari Vercel, pengaturan SSL valid, dan Environment Variables sudah benar.',
    };
  }

  if (code === '42P01' || rawMsg.includes('does not exist')) {
    return {
      status: 503,
      message:
        'Tabel database belum tersedia di PostgreSQL production. Jalankan migrasi/push skema database atau pastikan user database memiliki izin inisialisasi tabel.',
    };
  }

  if (code === '42501' || rawMsg.includes('permission denied')) {
    return {
      status: 503,
      message:
        'Izin akses database tidak mencukupi untuk membaca atau menyiapkan tabel katalog. Periksa hak akses user database Anda.',
    };
  }

  return {
    status: 500,
    message:
      'Gagal memuat katalog produk dari database. Silakan coba Muat Ulang Katalog beberapa saat lagi.',
  };
}

const pool = createPool();
export const db = drizzle(pool, { schema });
