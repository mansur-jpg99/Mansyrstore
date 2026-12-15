import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return process.env['SESSION_SECRET']?.trim() || EPHEMERAL_SESSION_SECRET;
}

const INITIAL_ADMIN_EMAIL = 'arielmansur812@gmail.com';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: string;
  emailVerified: boolean;
  avatarUrl: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(payload: { userId: number; uid: string; email: string }): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `local.${body}.${sig}`;
}

export function verifySessionToken(
  token: string,
): { userId: number; uid: string; email: string } | null {
  if (!token.startsWith('local.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      userId: number;
      uid: string;
      email: string;
      exp: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { userId: parsed.userId, uid: parsed.uid, email: parsed.email };
  } catch {
    return null;
  }
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  name?: string;
  avatarUrl?: string;
  emailVerified?: boolean;
}): Promise<AuthUser> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const isInitialAdmin =
      normalizedEmail === INITIAL_ADMIN_EMAIL && Boolean(params.emailVerified);

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      const nextRole = isInitialAdmin ? 'admin' : current.role;
      const updated = await db
        .update(users)
        .set({
          uid: params.uid,
          name: current.name || params.name || normalizedEmail.split('@')[0] || 'Pelanggan',
          avatarUrl: current.avatarUrl || params.avatarUrl || '',
          emailVerified: current.emailVerified || Boolean(params.emailVerified),
          role: nextRole,
          updatedAt: new Date(),
        })
        .where(eq(users.id, current.id))
        .returning();
      const row = updated[0];
      return {
        id: row.id,
        uid: row.uid,
        email: row.email,
        name: row.name,
        phone: row.phone,
        role: row.role,
        emailVerified: row.emailVerified,
        avatarUrl: row.avatarUrl,
      };
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        name: params.name || normalizedEmail.split('@')[0] || 'Pelanggan',
        emailVerified: Boolean(params.emailVerified),
        role: isInitialAdmin ? 'admin' : 'customer',
        avatarUrl: params.avatarUrl || '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    const row = inserted[0];
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      name: row.name,
      phone: row.phone,
      role: row.role,
      emailVerified: row.emailVerified,
      avatarUrl: row.avatarUrl,
    };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Gagal memproses akun pengguna.', { cause: error });
  }
}

export async function authenticateToken(token: string): Promise<AuthUser | null> {
  if (!token) return null;

  if (token.startsWith('local.')) {
    const verified = verifySessionToken(token);
    if (!verified) return null;
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, verified.userId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      name: row.name,
      phone: row.phone,
      role: row.role,
      emailVerified: row.emailVerified,
      avatarUrl: row.avatarUrl,
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email;
    if (!email) return null;
    return await upsertFirebaseUser({
      uid: decoded.uid,
      email,
      name: decoded.name || '',
      avatarUrl: decoded.picture || '',
      emailVerified: Boolean(decoded.email_verified),
    });
  } catch (error) {
    console.error('Token verification failed:', error);
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = await authenticateToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
    return;
  }
  req.authUser = user;
  next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Hanya administrator yang diizinkan.' });
      return;
    }
    next();
  });
};
