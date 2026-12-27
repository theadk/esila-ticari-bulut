import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { getPool } from './db.js';
import {
  getFallbackTable,
  insertFallbackRow,
  updateFallbackRow,
  deleteFallbackRow,
} from './fallbackDb.js';

export type BillingPeriod =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly'
  | 'unlimited'
  | 'custom';

export interface LicensePackage {
  id: string;
  code: string;
  name: string;
  description: string;
  price: number;
  currency: 'TRY' | 'USD' | 'EUR';
  billingPeriod: BillingPeriod;
  durationMonths: number;
  modules: string[];
  smsLimit: number;
  emailLimit: number;
  maxUsers: number;
  badgeText: string;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  tenantCount?: number;
}

export const VALID_MODULE_IDS = new Set([
  'dashboard',
  'hizlisatis',
  'cariler',
  'urunler',
  'satislar',
  'depo',
  'sayim',
  'kasa',
  'personel',
  'siparisler',
  'satinalma',
  'ceksenet',
  'efatura',
  'eirsaliye',
  'emustahsil',
  'teklif',
  'mutabakat',
  'raporlar',
  'ariza',
  'ajanda',
  'crm',
  'whatsapp',
  'uretim',
  'dokumanlar',
]);

const VALID_BILLING_PERIODS = new Set<BillingPeriod>([
  'monthly',
  'quarterly',
  'semiannual',
  'yearly',
  'unlimited',
  'custom',
]);

const VALID_CURRENCIES = new Set(['TRY', 'USD', 'EUR']);

const PERIOD_DEFAULT_MONTHS: Record<BillingPeriod, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  yearly: 12,
  unlimited: 1200,
  custom: 1,
};

const ALL_MODULES = Array.from(VALID_MODULE_IDS);
const LEGACY_ALL_MODULE_IDS = ALL_MODULES.filter((id) => id !== 'eirsaliye' && id !== 'emustahsil');
const STANDARD_MODULES = [
  'dashboard',
  'hizlisatis',
  'cariler',
  'urunler',
  'satislar',
  'siparisler',
  'kasa',
  'efatura',
  'eirsaliye',
  'emustahsil',
  'teklif',
  'ariza',
  'raporlar',
];

const DEFAULT_PACKAGES: Omit<LicensePackage, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'pkg-aylik',
    code: 'AYLIK',
    name: 'Aylık',
    description: 'Aylık yenilenen standart bulut ERP ve ticari yönetim lisansı',
    price: 1250,
    currency: 'TRY',
    billingPeriod: 'monthly',
    durationMonths: 1,
    modules: STANDARD_MODULES,
    smsLimit: 500,
    emailLimit: 2500,
    maxUsers: 5,
    badgeText: '',
    isFeatured: false,
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 'pkg-yillik',
    code: 'YILLIK',
    name: 'Yıllık',
    description: '12 ay kesintisiz kullanım, tüm modüller dahil avantajlı paket',
    price: 12000,
    currency: 'TRY',
    billingPeriod: 'yearly',
    durationMonths: 12,
    modules: ALL_MODULES,
    smsLimit: 2500,
    emailLimit: 10000,
    maxUsers: 15,
    badgeText: 'Avantajlı',
    isFeatured: true,
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 'pkg-kurumsal',
    code: 'KURUMSAL',
    name: 'Kurumsal',
    description: 'Büyüyen işletmeler için sınırsız kullanıcı, SMS ve e-posta kotası',
    price: 24000,
    currency: 'TRY',
    billingPeriod: 'yearly',
    durationMonths: 12,
    modules: ALL_MODULES,
    smsLimit: 0,
    emailLimit: 0,
    maxUsers: 0,
    badgeText: 'Sınırsız Kota',
    isFeatured: false,
    isActive: true,
    sortOrder: 3,
  },
];

function isMysqlActive(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql'));
}

// ============================================================
// SUPER ADMIN SERVER-SIDE AUTH & SESSION MANAGEMENT
// ============================================================

interface SuperAdminSession {
  username: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_ACTIVE_SESSIONS = 50;
const superAdminSessions = new Map<string, SuperAdminSession>();

const loginRateLimitMap = new Map<string, { attempts: number; lockoutUntil: number | null }>();

function getClientIp(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Keep constant-time comparison even when lengths differ
    const padded = Buffer.alloc(bufB.length);
    bufA.copy(padded, 0, 0, Math.min(bufA.length, bufB.length));
    crypto.timingSafeEqual(padded, bufB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

async function getStoredSuperAdminRecord(): Promise<{ username: string; passwordHash: string } | null> {
  try {
    if (isMysqlActive()) {
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT username, passwordHash FROM superadmin_auth WHERE id = ? LIMIT 1',
        ['primary']
      );
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.passwordHash) {
        return { username: String(rows[0].username || 'superadmin'), passwordHash: String(rows[0].passwordHash) };
      }
      return null;
    }
  } catch {
    // fall through to fallbackDb
  }
  const list = getFallbackTable('superadmin_auth') || [];
  const rec = list.find((r: any) => r.id === 'primary') || list[0];
  if (rec?.passwordHash) {
    return { username: String(rec.username || 'superadmin'), passwordHash: String(rec.passwordHash) };
  }
  return null;
}

async function saveSuperAdminRecord(username: string, passwordHash: string): Promise<void> {
  const now = new Date().toISOString();
  if (isMysqlActive()) {
    try {
      const pool = getPool();
      await pool.query(
        `INSERT INTO superadmin_auth (id, username, passwordHash, updatedAt)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE username = VALUES(username), passwordHash = VALUES(passwordHash), updatedAt = VALUES(updatedAt)`,
        ['primary', username, passwordHash, now]
      );
    } catch {
      // mirror to fallbackDb below
    }
  }
  updateFallbackRow('superadmin_auth', 'primary', '1111111111', {
    id: 'primary',
    username,
    passwordHash,
    updatedAt: now,
  });
}

function issueSuperAdminSession(username: string): string {
  const now = Date.now();
  // Prune expired sessions
  for (const [tok, sess] of superAdminSessions.entries()) {
    if (sess.expiresAt <= now) superAdminSessions.delete(tok);
  }
  // Cap active sessions
  if (superAdminSessions.size >= MAX_ACTIVE_SESSIONS) {
    const oldestKey = superAdminSessions.keys().next().value;
    if (oldestKey) superAdminSessions.delete(oldestKey);
  }
  const token = crypto.randomBytes(32).toString('hex');
  superAdminSessions.set(token, {
    username,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function extractBearerToken(req: Request): string {
  const header = String(req.headers.authorization || '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

export function hasValidSuperAdminAuth(req: Request): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  const session = superAdminSessions.get(token);
  if (!session) return false;
  if (session.expiresAt <= Date.now()) {
    superAdminSessions.delete(token);
    return false;
  }
  return true;
}

export function requireSuperAdminAuth(req: Request, res: Response, next: NextFunction) {
  if (!hasValidSuperAdminAuth(req)) {
    return res.status(401).json({
      error: 'Süper Admin oturumu geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.',
    });
  }
  next();
}

export function revokeSuperAdminToken(req: Request): void {
  const token = extractBearerToken(req);
  if (token) superAdminSessions.delete(token);
}

export async function getSuperAdminAuthStatus(): Promise<{
  needsSetup: boolean;
  envConfigured: boolean;
  defaultUsername: string;
}> {
  const envPass = String(process.env.SUPERADMIN_PASSWORD || '').trim();
  const defaultUsername = String(process.env.SUPERADMIN_USERNAME || 'superadmin').trim() || 'superadmin';
  if (envPass) {
    return { needsSetup: false, envConfigured: true, defaultUsername };
  }
  const stored = await getStoredSuperAdminRecord();
  return {
    needsSetup: !stored,
    envConfigured: false,
    defaultUsername: stored?.username || defaultUsername,
  };
}

let setupLock = false;

export async function setupInitialSuperAdmin(
  usernameInput: unknown,
  passwordInput: unknown
): Promise<{ ok: true; token: string; username: string } | { ok: false; status: number; error: string }> {
  if (setupLock) {
    return { ok: false, status: 409, error: 'Kurulum işlemi devam ediyor. Lütfen tekrar deneyin.' };
  }
  setupLock = true;
  try {
    const envPass = String(process.env.SUPERADMIN_PASSWORD || '').trim();
    if (envPass) {
      return { ok: false, status: 403, error: 'Süper Admin şifresi sunucu ortam değişkeni ile yapılandırılmış.' };
    }
    const existing = await getStoredSuperAdminRecord();
    if (existing) {
      return { ok: false, status: 403, error: 'Süper Admin hesabı zaten oluşturulmuş. Lütfen giriş yapın.' };
    }

    const username = String(usernameInput || 'superadmin').trim().slice(0, 64);
    const password = String(passwordInput || '');
    if (!username || username.length < 3) {
      return { ok: false, status: 400, error: 'Kullanıcı adı en az 3 karakter olmalıdır.' };
    }
    if (password.length < 8 || password.length > 128) {
      return { ok: false, status: 400, error: 'Şifre en az 8 karakter olmalıdır.' };
    }

    const hashed = hashPasswordScrypt(password);
    await saveSuperAdminRecord(username, hashed);
    const token = issueSuperAdminSession(username);
    return { ok: true, token, username };
  } finally {
    setupLock = false;
  }
}

export async function authenticateSuperAdmin(
  req: Request,
  usernameInput: unknown,
  passwordInput: unknown
): Promise<{ ok: true; token: string; username: string } | { ok: false; status: number; error: string; remainingAttempts?: number }> {
  const ip = getClientIp(req);
  const now = Date.now();
  const limitRec = loginRateLimitMap.get(ip);
  if (limitRec?.lockoutUntil && now < limitRec.lockoutUntil) {
    const remainingMin = Math.ceil((limitRec.lockoutUntil - now) / 60000);
    return {
      ok: false,
      status: 429,
      error: `Çok fazla hatalı giriş denemesi. Lütfen ${remainingMin} dakika bekleyin.`,
    };
  }
  if (limitRec?.lockoutUntil && now >= limitRec.lockoutUntil) {
    loginRateLimitMap.delete(ip);
  }

  const username = String(usernameInput || '').trim();
  const password = String(passwordInput || '');
  if (!username || !password) {
    return { ok: false, status: 400, error: 'Kullanıcı adı ve şifre zorunludur.' };
  }

  const envPass = String(process.env.SUPERADMIN_PASSWORD || '').trim();
  const envUser = String(process.env.SUPERADMIN_USERNAME || 'superadmin').trim() || 'superadmin';

  let authenticated = false;
  let resolvedUser = envUser;

  if (envPass) {
    const userOk = timingSafeCompareStrings(username, envUser);
    const passOk = timingSafeCompareStrings(password, envPass);
    authenticated = userOk && passOk;
  } else {
    const stored = await getStoredSuperAdminRecord();
    if (!stored) {
      return {
        ok: false,
        status: 409,
        error: 'Süper Admin hesabı henüz kurulmamış. Lütfen ilk kurulum ekranından şifrenizi belirleyin.',
      };
    }
    resolvedUser = stored.username;
    const userOk = timingSafeCompareStrings(username, stored.username);
    const passOk = verifyPasswordScrypt(password, stored.passwordHash);
    authenticated = userOk && passOk;
  }

  if (authenticated) {
    loginRateLimitMap.delete(ip);
    const token = issueSuperAdminSession(resolvedUser);
    return { ok: true, token, username: resolvedUser };
  }

  const currentAttempts = (loginRateLimitMap.get(ip)?.attempts || 0) + 1;
  if (currentAttempts >= 5) {
    loginRateLimitMap.set(ip, { attempts: currentAttempts, lockoutUntil: now + 5 * 60 * 1000 });
    return {
      ok: false,
      status: 429,
      error: 'Çok fazla hatalı giriş yaptınız. Hesabınız 5 dakika süreyle kilitlendi.',
      remainingAttempts: 0,
    };
  }

  loginRateLimitMap.set(ip, { attempts: currentAttempts, lockoutUntil: null });
  return {
    ok: false,
    status: 401,
    error: `Hatalı kullanıcı adı veya şifre. (${5 - currentAttempts} deneme hakkı kaldı)`,
    remainingAttempts: 5 - currentAttempts,
  };
}

// ============================================================
// LICENSE PACKAGES PERSISTENCE & VALIDATION
// ============================================================

function parseModules(raw: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const unique = new Set<string>();
  for (const item of list) {
    const id = String(item || '').trim();
    if (VALID_MODULE_IDS.has(id)) unique.add(id);
  }
  return Array.from(unique);
}

function normalizePackageRow(row: any): LicensePackage {
  const billingPeriod: BillingPeriod = VALID_BILLING_PERIODS.has(row?.billingPeriod)
    ? row.billingPeriod
    : 'monthly';
  const currency = VALID_CURRENCIES.has(row?.currency) ? row.currency : 'TRY';
  const durationMonths = Math.max(
    1,
    Math.min(1200, Math.round(Number(row?.durationMonths) || PERIOD_DEFAULT_MONTHS[billingPeriod] || 1))
  );
  const now = new Date().toISOString();

  return {
    id: String(row?.id || ''),
    code: String(row?.code || '').trim().toUpperCase(),
    name: String(row?.name || '').trim(),
    description: String(row?.description || '').trim(),
    price: Math.max(0, Number(row?.price) || 0),
    currency: currency as 'TRY' | 'USD' | 'EUR',
    billingPeriod,
    durationMonths,
    modules: parseModules(row?.modules),
    smsLimit: Math.max(0, Math.round(Number(row?.smsLimit) || 0)),
    emailLimit: Math.max(0, Math.round(Number(row?.emailLimit) || 0)),
    maxUsers: Math.max(0, Math.round(Number(row?.maxUsers) || 0)),
    badgeText: String(row?.badgeText || '').trim(),
    isFeatured: Boolean(Number(row?.isFeatured ?? 0) === 1 || row?.isFeatured === true),
    isActive: row?.isActive === undefined ? true : Boolean(Number(row.isActive) === 1 || row.isActive === true),
    sortOrder: Math.max(0, Math.round(Number(row?.sortOrder) || 0)),
    createdAt: String(row?.createdAt || now),
    updatedAt: String(row?.updatedAt || now),
  };
}

function slugifyCode(name: string): string {
  const trMap: Record<string, string> = {
    ç: 'C', Ç: 'C', ğ: 'G', Ğ: 'G', ı: 'I', İ: 'I', ö: 'O', Ö: 'O', ş: 'S', Ş: 'S', ü: 'U', Ü: 'U',
  };
  return name
    .split('')
    .map((ch) => trMap[ch] || ch)
    .join('')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28) || 'PAKET';
}

export function validatePackageInput(
  body: any
): { ok: true; data: Omit<LicensePackage, 'id' | 'createdAt' | 'updatedAt'> } | { ok: false; error: string } {
  const name = String(body?.name || '').trim().slice(0, 80);
  if (name.length < 2) {
    return { ok: false, error: 'Paket adı en az 2 karakter olmalıdır.' };
  }

  const rawCode = String(body?.code || '').trim();
  const code = slugifyCode(rawCode || name);

  const description = String(body?.description || '').trim().slice(0, 400);

  const priceNum = Number(body?.price);
  if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 100_000_000) {
    return { ok: false, error: 'Geçerli bir paket fiyatı giriniz (0 veya pozitif sayı).' };
  }

  const currencyRaw = String(body?.currency || 'TRY').toUpperCase();
  const currency = (VALID_CURRENCIES.has(currencyRaw) ? currencyRaw : 'TRY') as 'TRY' | 'USD' | 'EUR';

  const periodRaw = String(body?.billingPeriod || 'monthly') as BillingPeriod;
  const billingPeriod: BillingPeriod = VALID_BILLING_PERIODS.has(periodRaw) ? periodRaw : 'monthly';

  const durationInput = Number(body?.durationMonths);
  const durationMonths =
    billingPeriod === 'custom'
      ? Math.max(1, Math.min(1200, Math.round(Number.isFinite(durationInput) && durationInput > 0 ? durationInput : 1)))
      : PERIOD_DEFAULT_MONTHS[billingPeriod];

  const modules = parseModules(body?.modules);
  if (modules.length === 0) {
    return { ok: false, error: 'Paket için en az 1 modül seçilmelidir.' };
  }

  const smsLimit = Math.max(0, Math.min(10_000_000, Math.round(Number(body?.smsLimit) || 0)));
  const emailLimit = Math.max(0, Math.min(10_000_000, Math.round(Number(body?.emailLimit) || 0)));
  const maxUsers = Math.max(0, Math.min(100_000, Math.round(Number(body?.maxUsers) || 0)));
  const badgeText = String(body?.badgeText || '').trim().slice(0, 40);
  const isFeatured = Boolean(body?.isFeatured);
  const isActive = body?.isActive === undefined ? true : Boolean(body?.isActive);
  const sortOrder = Math.max(0, Math.min(9999, Math.round(Number(body?.sortOrder) || 0)));

  return {
    ok: true,
    data: {
      code,
      name,
      description,
      price: Math.round(priceNum * 100) / 100,
      currency,
      billingPeriod,
      durationMonths,
      modules,
      smsLimit,
      emailLimit,
      maxUsers,
      badgeText,
      isFeatured,
      isActive,
      sortOrder,
    },
  };
}

let hasSyncedNewModulesToPackages = false;

async function syncNewModulesToFullPackages(): Promise<void> {
  if (hasSyncedNewModulesToPackages) return;
  hasSyncedNewModulesToPackages = true;

  const fullPackageIds = new Set(['pkg-yillik', 'pkg-kurumsal']);
  const now = new Date().toISOString();

  const shouldUpgradeModules = (mods: string[]): string[] | null => {
    const set = new Set(mods);
    const hasAllLegacy = LEGACY_ALL_MODULE_IDS.every((id) => set.has(id));
    if (!hasAllLegacy) return null;
    if (set.has('eirsaliye') && set.has('emustahsil')) return null;
    set.add('eirsaliye');
    set.add('emustahsil');
    return Array.from(set);
  };

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT id, modules FROM license_packages WHERE id IN (?, ?)',
        ['pkg-yillik', 'pkg-kurumsal']
      );
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const parsed = parseModules(row?.modules);
          const upgraded = shouldUpgradeModules(parsed);
          if (upgraded) {
            await pool.query(
              'UPDATE license_packages SET modules = ?, updatedAt = ? WHERE id = ?',
              [JSON.stringify(upgraded), now, row.id]
            );
          }
        }
      }
    } catch {
      // ignore and sync fallback store below
    }
  }

  const fallbackRows = getFallbackTable('license_packages') || [];
  for (const row of fallbackRows) {
    if (!fullPackageIds.has(String(row?.id || ''))) continue;
    const parsed = parseModules(row?.modules);
    const upgraded = shouldUpgradeModules(parsed);
    if (upgraded) {
      updateFallbackRow('license_packages', String(row.id), '1111111111', {
        ...row,
        modules: upgraded,
        updatedAt: now,
      });
    }
  }
}

async function seedDefaultPackagesIfEmpty(): Promise<void> {
  const now = new Date().toISOString();
  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT COUNT(*) AS cnt FROM license_packages');
      const count = Number(rows?.[0]?.cnt || 0);
      if (count === 0) {
        for (const pkg of DEFAULT_PACKAGES) {
          await pool.query(
            `INSERT IGNORE INTO license_packages
             (id, code, name, description, price, currency, billingPeriod, durationMonths, modules, smsLimit, emailLimit, maxUsers, badgeText, isFeatured, isActive, sortOrder, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              pkg.id,
              pkg.code,
              pkg.name,
              pkg.description,
              pkg.price,
              pkg.currency,
              pkg.billingPeriod,
              pkg.durationMonths,
              JSON.stringify(pkg.modules),
              pkg.smsLimit,
              pkg.emailLimit,
              pkg.maxUsers,
              pkg.badgeText,
              pkg.isFeatured ? 1 : 0,
              pkg.isActive ? 1 : 0,
              pkg.sortOrder,
              now,
              now,
            ]
          );
        }
      } else {
        await syncNewModulesToFullPackages();
      }
      return;
    } catch {
      // fall back to local store
    }
  }

  const existing = getFallbackTable('license_packages') || [];
  if (existing.length === 0) {
    for (const pkg of DEFAULT_PACKAGES) {
      insertFallbackRow('license_packages', { ...pkg, createdAt: now, updatedAt: now });
    }
  } else {
    await syncNewModulesToFullPackages();
  }
}

export async function listLicensePackages(options?: {
  includeInactive?: boolean;
  includeTenantCounts?: boolean;
}): Promise<LicensePackage[]> {
  await seedDefaultPackagesIfEmpty();

  let packages: LicensePackage[] = [];
  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const sql = options?.includeInactive
        ? 'SELECT * FROM license_packages ORDER BY sortOrder ASC, createdAt ASC'
        : 'SELECT * FROM license_packages WHERE isActive = 1 ORDER BY sortOrder ASC, createdAt ASC';
      const [rows]: any = await pool.query(sql);
      packages = Array.isArray(rows) ? rows.map(normalizePackageRow) : [];
    } catch {
      const rows = getFallbackTable('license_packages') || [];
      packages = rows.map(normalizePackageRow);
    }
  } else {
    const rows = getFallbackTable('license_packages') || [];
    packages = rows.map(normalizePackageRow);
  }

  if (!options?.includeInactive) {
    packages = packages.filter((p) => p.isActive);
  }

  packages.sort((a, b) => (a.sortOrder - b.sortOrder) || a.createdAt.localeCompare(b.createdAt));

  if (options?.includeTenantCounts) {
    let tenants: any[] = [];
    if (isMysqlActive()) {
      try {
        const pool = getPool();
        const [rows]: any = await pool.query('SELECT package FROM tenants');
        tenants = Array.isArray(rows) ? rows : [];
      } catch {
        tenants = getFallbackTable('tenants') || [];
      }
    } else {
      tenants = getFallbackTable('tenants') || [];
    }

    const countsByKey = new Map<string, number>();
    for (const t of tenants) {
      const key = String(t?.package || '').trim().toLowerCase();
      if (key) countsByKey.set(key, (countsByKey.get(key) || 0) + 1);
    }

    packages = packages.map((pkg) => ({
      ...pkg,
      tenantCount:
        (countsByKey.get(pkg.name.toLowerCase()) || 0) +
        (pkg.code.toLowerCase() !== pkg.name.toLowerCase()
          ? countsByKey.get(pkg.code.toLowerCase()) || 0
          : 0),
    }));
  }

  return packages;
}

export async function findPackageByNameOrCode(nameOrCode: string): Promise<LicensePackage | null> {
  const needle = String(nameOrCode || '').trim().toLowerCase();
  if (!needle) return null;
  const all = await listLicensePackages({ includeInactive: true });
  return (
    all.find(
      (p) =>
        p.name.toLowerCase() === needle ||
        p.code.toLowerCase() === needle ||
        p.id.toLowerCase() === needle
    ) || null
  );
}

export async function createLicensePackage(
  data: Omit<LicensePackage, 'id' | 'createdAt' | 'updatedAt'>
): Promise<LicensePackage> {
  const now = new Date().toISOString();
  const id = `pkg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const pkg: LicensePackage = {
    id,
    ...data,
    createdAt: now,
    updatedAt: now,
  };

  if (isMysqlActive()) {
    const pool = getPool();
    await pool.query(
      `INSERT INTO license_packages
       (id, code, name, description, price, currency, billingPeriod, durationMonths, modules, smsLimit, emailLimit, maxUsers, badgeText, isFeatured, isActive, sortOrder, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pkg.id,
        pkg.code,
        pkg.name,
        pkg.description,
        pkg.price,
        pkg.currency,
        pkg.billingPeriod,
        pkg.durationMonths,
        JSON.stringify(pkg.modules),
        pkg.smsLimit,
        pkg.emailLimit,
        pkg.maxUsers,
        pkg.badgeText,
        pkg.isFeatured ? 1 : 0,
        pkg.isActive ? 1 : 0,
        pkg.sortOrder,
        pkg.createdAt,
        pkg.updatedAt,
      ]
    );
  }
  insertFallbackRow('license_packages', pkg);
  return pkg;
}

export async function updateLicensePackage(
  id: string,
  data: Omit<LicensePackage, 'id' | 'createdAt' | 'updatedAt'>
): Promise<LicensePackage | null> {
  const existingAll = await listLicensePackages({ includeInactive: true });
  const current = existingAll.find((p) => p.id === id);
  if (!current) return null;

  const updated: LicensePackage = {
    ...current,
    ...data,
    id,
    updatedAt: new Date().toISOString(),
  };

  if (isMysqlActive()) {
    const pool = getPool();
    await pool.query(
      `UPDATE license_packages
       SET code = ?, name = ?, description = ?, price = ?, currency = ?, billingPeriod = ?, durationMonths = ?, modules = ?, smsLimit = ?, emailLimit = ?, maxUsers = ?, badgeText = ?, isFeatured = ?, isActive = ?, sortOrder = ?, updatedAt = ?
       WHERE id = ?`,
      [
        updated.code,
        updated.name,
        updated.description,
        updated.price,
        updated.currency,
        updated.billingPeriod,
        updated.durationMonths,
        JSON.stringify(updated.modules),
        updated.smsLimit,
        updated.emailLimit,
        updated.maxUsers,
        updated.badgeText,
        updated.isFeatured ? 1 : 0,
        updated.isActive ? 1 : 0,
        updated.sortOrder,
        updated.updatedAt,
        id,
      ]
    );
  }
  updateFallbackRow('license_packages', id, '1111111111', updated);
  return updated;
}

export async function deleteLicensePackage(id: string): Promise<boolean> {
  const existingAll = await listLicensePackages({ includeInactive: true });
  const current = existingAll.find((p) => p.id === id);
  if (!current) return false;

  if (isMysqlActive()) {
    const pool = getPool();
    await pool.query('DELETE FROM license_packages WHERE id = ?', [id]);
  }
  deleteFallbackRow('license_packages', id, '1111111111');
  return true;
}
