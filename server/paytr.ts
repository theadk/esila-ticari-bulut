import crypto from 'crypto';
import { getPool, isMysqlConnected, isMysqlFailoverError } from './db.js';
import { getFallbackTable, insertFallbackRow, updateFallbackRow } from './fallbackDb.js';

export type PaytrModule = 'teklif' | 'hizlisatis' | 'ariza' | 'cari' | 'genel';
export type PaytrPaymentStatus = 'pending' | 'success' | 'failed' | 'cancelled';
export type PaytrCurrency = 'TL' | 'USD' | 'EUR' | 'GBP';

export interface PaytrConfigRecord {
  vkn: string;
  enabled: boolean;
  merchantId: string;
  merchantKey: string;
  merchantSalt: string;
  testMode: boolean;
  noInstallment: boolean;
  maxInstallment: number;
  currency: PaytrCurrency;
  defaultCashAccountId: string;
  usePaytrLinkApi: boolean;
  callbackUrlOverride: string;
  updatedAt?: string;
}

export interface PaytrBasketItem {
  name: string;
  price: number;
  quantity: number;
}

export interface PaytrPaymentRecord {
  id: string;
  vkn: string;
  linkId: string;
  merchantOid: string;
  module: PaytrModule;
  entityId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  title: string;
  description: string;
  amount: number;
  paidAmount: number;
  currency: PaytrCurrency;
  status: PaytrPaymentStatus;
  paymentType: string;
  installmentCount: number;
  paytrToken: string;
  paytrLinkId: string;
  paytrLinkUrl: string;
  hostedLinkUrl: string;
  basket: PaytrBasketItem[];
  failedReason: string;
  testMode: boolean;
  createdAt: string;
  paidAt: string;
  updatedAt: string;
  kasaPosted?: boolean;
  cariPosted?: boolean;
  kasaAccountId?: string;
}

export interface PaytrAccountingSyncResult {
  kasaPosted: boolean;
  kasaAlreadyPosted: boolean;
  kasaAccountId: string;
  cashTxId: string;
  cariPosted: boolean;
  cariAlreadyPosted: boolean;
  customerId: string;
  customerTxId: string;
  amount: number;
}

const PAYTR_IFRAME_ENDPOINT = 'https://www.paytr.com/odeme/api/get-token';
const PAYTR_LINK_CREATE_ENDPOINT = 'https://www.paytr.com/odeme/api/link/create';

function isMysqlActive(): boolean {
  return isMysqlConnected();
}

export function maskPaytrSecret(secret: string): string {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 2)}${'•'.repeat(Math.min(12, s.length - 4))}${s.slice(-2)}`;
}

export function normalizePaytrCurrency(raw?: string): PaytrCurrency {
  const c = String(raw || 'TL').trim().toUpperCase();
  if (c === 'TRY' || c === 'TL' || c === '₺') return 'TL';
  if (c === 'USD' || c === '$') return 'USD';
  if (c === 'EUR' || c === '€') return 'EUR';
  if (c === 'GBP' || c === '£') return 'GBP';
  return 'TL';
}

/**
 * Generates an alphanumeric PayTR-compliant merchant_oid (max 64 chars, only [A-Za-z0-9]).
 */
export function generateMerchantOid(module: PaytrModule, entityId?: string): string {
  const prefixMap: Record<PaytrModule, string> = {
    teklif: 'TKL',
    hizlisatis: 'POS',
    ariza: 'ARZ',
    cari: 'CAR',
    genel: 'PAY',
  };
  const cleanRef = String(entityId || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 14)
    .toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefixMap[module] || 'PAY'}${cleanRef}${ts}${rand}`.slice(0, 60);
}

export function generatePublicLinkId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function isPrivateIpv4(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '0.0.0.0') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

export function extractClientIpv4(
  reqIp?: string,
  forwardedFor?: string | string[],
  extraHeaders?: { cfConnectingIp?: string | string[]; realIp?: string | string[] }
): string {
  const rawSources = [
    extraHeaders?.cfConnectingIp,
    extraHeaders?.realIp,
    forwardedFor,
    reqIp,
  ];
  const candidates: string[] = [];
  for (const src of rawSources) {
    if (!src) continue;
    const list = Array.isArray(src) ? src : [src];
    for (const entry of list) {
      for (const part of String(entry).split(',')) {
        const cleaned = part.trim().replace(/^::ffff:/i, '');
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
          candidates.push(cleaned);
        }
      }
    }
  }
  const publicIp = candidates.find((ip) => !isPrivateIpv4(ip));
  if (publicIp) return publicIp;
  if (candidates.length > 0) return candidates[0];
  return '127.0.0.1';
}

export function resolveBaseUrl(req: any, callbackOverride?: string): string {
  if (callbackOverride && /^https?:\/\//i.test(callbackOverride.trim())) {
    return callbackOverride.trim().replace(/\/+$/, '');
  }
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL.trim())) {
    return process.env.APP_URL.trim().replace(/\/+$/, '');
  }
  const proto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function cleanPaytrCredential(raw?: unknown): string {
  return String(raw ?? '').replace(/\s+/g, '');
}

function getDefaultPaytrConfig(vkn: string): PaytrConfigRecord {
  const rawEnvId = cleanPaytrCredential(process.env.PAYTR_MERCHANT_ID);
  const envMerchantId = /^\d+$/.test(rawEnvId) ? rawEnvId : '';
  const envMerchantKey = envMerchantId ? cleanPaytrCredential(process.env.PAYTR_MERCHANT_KEY) : '';
  const envMerchantSalt = envMerchantId ? cleanPaytrCredential(process.env.PAYTR_MERCHANT_SALT) : '';
  const envTestMode = String(process.env.PAYTR_TEST_MODE ?? '1').trim() !== '0';

  return {
    vkn,
    enabled: Boolean(envMerchantId && envMerchantKey && envMerchantSalt),
    merchantId: envMerchantId,
    merchantKey: envMerchantKey,
    merchantSalt: envMerchantSalt,
    testMode: envTestMode,
    noInstallment: false,
    maxInstallment: 0,
    currency: 'TL',
    defaultCashAccountId: '',
    usePaytrLinkApi: true,
    callbackUrlOverride: '',
  };
}

function normalizeConfigRow(vkn: string, row: any): PaytrConfigRecord {
  const def = getDefaultPaytrConfig(vkn);
  if (!row) return def;
  const rowMerchantId = cleanPaytrCredential(row.merchantId);
  const rowMerchantKey = cleanPaytrCredential(row.merchantKey);
  const rowMerchantSalt = cleanPaytrCredential(row.merchantSalt);
  return {
    vkn,
    enabled: row.enabled === undefined ? true : Boolean(row.enabled),
    merchantId: rowMerchantId || def.merchantId,
    merchantKey: rowMerchantKey || def.merchantKey,
    merchantSalt: rowMerchantSalt || def.merchantSalt,
    testMode: row.testMode === undefined ? def.testMode : Boolean(row.testMode),
    noInstallment: Boolean(row.noInstallment),
    maxInstallment: Math.max(0, Math.min(12, Number(row.maxInstallment) || 0)),
    currency: normalizePaytrCurrency(row.currency),
    defaultCashAccountId: String(row.defaultCashAccountId || '').trim(),
    usePaytrLinkApi: row.usePaytrLinkApi === undefined ? true : Boolean(row.usePaytrLinkApi),
    callbackUrlOverride: String(row.callbackUrlOverride || '').trim(),
    updatedAt: row.updatedAt ? String(row.updatedAt) : undefined,
  };
}

export async function getPaytrConfig(vkn: string): Promise<PaytrConfigRecord> {
  let mysqlRow: any = null;
  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT * FROM paytr_configs WHERE vkn = ? LIMIT 1', [vkn]);
      if (Array.isArray(rows) && rows.length > 0) {
        mysqlRow = rows[0];
      }
    } catch {
      // Fallback below
    }
  }
  const fallbackRows = getFallbackTable('paytr_configs', vkn);
  const fbRow = fallbackRows.length > 0 ? fallbackRows[0] : null;

  if (mysqlRow) {
    const hasMysqlCreds = Boolean(
      cleanPaytrCredential(mysqlRow.merchantId) &&
        cleanPaytrCredential(mysqlRow.merchantKey) &&
        cleanPaytrCredential(mysqlRow.merchantSalt)
    );
    if (hasMysqlCreds || !fbRow) {
      return normalizeConfigRow(vkn, mysqlRow);
    }
    // If MySQL row is incomplete while fallbackDb holds saved credentials, merge them
    return normalizeConfigRow(vkn, {
      ...fbRow,
      ...mysqlRow,
      merchantId: cleanPaytrCredential(mysqlRow.merchantId) || fbRow.merchantId,
      merchantKey: cleanPaytrCredential(mysqlRow.merchantKey) || fbRow.merchantKey,
      merchantSalt: cleanPaytrCredential(mysqlRow.merchantSalt) || fbRow.merchantSalt,
    });
  }
  if (fbRow) {
    return normalizeConfigRow(vkn, fbRow);
  }
  return getDefaultPaytrConfig(vkn);
}

export async function savePaytrConfig(
  vkn: string,
  input: Partial<PaytrConfigRecord>
): Promise<PaytrConfigRecord> {
  const existing = await getPaytrConfig(vkn);

  // Preserve existing secrets if frontend submits empty or masked placeholder
  const rawKey = cleanPaytrCredential(input.merchantKey);
  const rawSalt = cleanPaytrCredential(input.merchantSalt);
  const nextKey = rawKey && !rawKey.includes('•') ? rawKey : existing.merchantKey;
  const nextSalt = rawSalt && !rawSalt.includes('•') ? rawSalt : existing.merchantSalt;

  const updated: PaytrConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    merchantId:
      input.merchantId !== undefined ? cleanPaytrCredential(input.merchantId) : existing.merchantId,
    merchantKey: nextKey,
    merchantSalt: nextSalt,
    testMode: input.testMode !== undefined ? Boolean(input.testMode) : existing.testMode,
    noInstallment:
      input.noInstallment !== undefined ? Boolean(input.noInstallment) : existing.noInstallment,
    maxInstallment:
      input.maxInstallment !== undefined
        ? Math.max(0, Math.min(12, Number(input.maxInstallment) || 0))
        : existing.maxInstallment,
    currency:
      input.currency !== undefined ? normalizePaytrCurrency(input.currency) : existing.currency,
    defaultCashAccountId:
      input.defaultCashAccountId !== undefined
        ? String(input.defaultCashAccountId).trim()
        : existing.defaultCashAccountId,
    usePaytrLinkApi:
      input.usePaytrLinkApi !== undefined
        ? Boolean(input.usePaytrLinkApi)
        : existing.usePaytrLinkApi,
    callbackUrlOverride:
      input.callbackUrlOverride !== undefined
        ? String(input.callbackUrlOverride).trim()
        : existing.callbackUrlOverride,
    updatedAt: new Date().toISOString(),
  };

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      await pool.query(
        `INSERT INTO paytr_configs
          (vkn, enabled, merchantId, merchantKey, merchantSalt, testMode, noInstallment, maxInstallment, currency, defaultCashAccountId, usePaytrLinkApi, callbackUrlOverride, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
          enabled = VALUES(enabled),
          merchantId = VALUES(merchantId),
          merchantKey = VALUES(merchantKey),
          merchantSalt = VALUES(merchantSalt),
          testMode = VALUES(testMode),
          noInstallment = VALUES(noInstallment),
          maxInstallment = VALUES(maxInstallment),
          currency = VALUES(currency),
          defaultCashAccountId = VALUES(defaultCashAccountId),
          usePaytrLinkApi = VALUES(usePaytrLinkApi),
          callbackUrlOverride = VALUES(callbackUrlOverride),
          updatedAt = VALUES(updatedAt)`,
        [
          updated.vkn,
          updated.enabled ? 1 : 0,
          updated.merchantId,
          updated.merchantKey,
          updated.merchantSalt,
          updated.testMode ? 1 : 0,
          updated.noInstallment ? 1 : 0,
          updated.maxInstallment,
          updated.currency,
          updated.defaultCashAccountId,
          updated.usePaytrLinkApi ? 1 : 0,
          updated.callbackUrlOverride,
          updated.updatedAt,
        ]
      );
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.error('savePaytrConfig MySQL error:', err);
      }
    }
  }

  // Always mirror into fallbackDb so config survives MySQL blips
  const existingFallback = getFallbackTable('paytr_configs', vkn);
  if (existingFallback.length > 0) {
    updateFallbackRow('paytr_configs', existingFallback[0].id || vkn, vkn, { ...updated, id: vkn });
  } else {
    insertFallbackRow('paytr_configs', { ...updated, id: vkn, vkn });
  }

  return updated;
}

export function sanitizePaytrConfigForClient(cfg: PaytrConfigRecord) {
  return {
    vkn: cfg.vkn,
    enabled: cfg.enabled,
    merchantId: cfg.merchantId,
    merchantKeyMasked: maskPaytrSecret(cfg.merchantKey),
    merchantSaltMasked: maskPaytrSecret(cfg.merchantSalt),
    hasMerchantKey: Boolean(cfg.merchantKey),
    hasMerchantSalt: Boolean(cfg.merchantSalt),
    isConfigured: Boolean(cfg.merchantId && cfg.merchantKey && cfg.merchantSalt),
    testMode: cfg.testMode,
    noInstallment: cfg.noInstallment,
    maxInstallment: cfg.maxInstallment,
    currency: cfg.currency,
    defaultCashAccountId: cfg.defaultCashAccountId,
    usePaytrLinkApi: cfg.usePaytrLinkApi,
    callbackUrlOverride: cfg.callbackUrlOverride,
    updatedAt: cfg.updatedAt,
  };
}

function normalizePaymentRow(row: any): PaytrPaymentRecord {
  let basket: PaytrBasketItem[] = [];
  if (Array.isArray(row.basket)) {
    basket = row.basket;
  } else if (typeof row.basketJson === 'string' && row.basketJson.trim()) {
    try {
      const parsed = JSON.parse(row.basketJson);
      if (Array.isArray(parsed)) basket = parsed;
    } catch {
      basket = [];
    }
  }

  return {
    id: String(row.id || ''),
    vkn: String(row.vkn || ''),
    linkId: String(row.linkId || ''),
    merchantOid: String(row.merchantOid || ''),
    module: (row.module || 'genel') as PaytrModule,
    entityId: String(row.entityId || ''),
    customerId: String(row.customerId || ''),
    customerName: String(row.customerName || ''),
    customerEmail: String(row.customerEmail || ''),
    customerPhone: String(row.customerPhone || ''),
    customerAddress: String(row.customerAddress || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    amount: Number(row.amount) || 0,
    paidAmount: Number(row.paidAmount) || 0,
    currency: normalizePaytrCurrency(row.currency),
    status: (row.status || 'pending') as PaytrPaymentStatus,
    paymentType: String(row.paymentType || ''),
    installmentCount: Number(row.installmentCount) || 0,
    paytrToken: String(row.paytrToken || ''),
    paytrLinkId: String(row.paytrLinkId || ''),
    paytrLinkUrl: String(row.paytrLinkUrl || ''),
    hostedLinkUrl: String(row.hostedLinkUrl || ''),
    basket,
    failedReason: String(row.failedReason || ''),
    testMode: Boolean(row.testMode),
    createdAt: String(row.createdAt || new Date().toISOString()),
    paidAt: String(row.paidAt || ''),
    updatedAt: String(row.updatedAt || new Date().toISOString()),
  };
}

export async function savePaytrPayment(record: PaytrPaymentRecord): Promise<PaytrPaymentRecord> {
  const basketJson = JSON.stringify(record.basket || []);

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      await pool.query(
        `INSERT INTO paytr_payments
          (id, vkn, linkId, merchantOid, module, entityId, customerId, customerName, customerEmail, customerPhone, customerAddress, title, description, amount, paidAmount, currency, status, paymentType, installmentCount, paytrToken, paytrLinkId, paytrLinkUrl, hostedLinkUrl, basketJson, failedReason, testMode, createdAt, paidAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
          merchantOid = VALUES(merchantOid),
          customerId = VALUES(customerId),
          status = VALUES(status),
          paidAmount = VALUES(paidAmount),
          paymentType = VALUES(paymentType),
          installmentCount = VALUES(installmentCount),
          paytrToken = VALUES(paytrToken),
          paytrLinkId = VALUES(paytrLinkId),
          paytrLinkUrl = VALUES(paytrLinkUrl),
          hostedLinkUrl = VALUES(hostedLinkUrl),
          failedReason = VALUES(failedReason),
          paidAt = VALUES(paidAt),
          updatedAt = VALUES(updatedAt)`,
        [
          record.id,
          record.vkn,
          record.linkId,
          record.merchantOid,
          record.module,
          record.entityId,
          record.customerId,
          record.customerName,
          record.customerEmail,
          record.customerPhone,
          record.customerAddress,
          record.title,
          record.description,
          record.amount,
          record.paidAmount,
          record.currency,
          record.status,
          record.paymentType,
          record.installmentCount,
          record.paytrToken,
          record.paytrLinkId,
          record.paytrLinkUrl,
          record.hostedLinkUrl,
          basketJson,
          record.failedReason,
          record.testMode ? 1 : 0,
          record.createdAt,
          record.paidAt,
          record.updatedAt,
        ]
      );
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.error('savePaytrPayment MySQL error:', err);
      }
    }
  }

  const fbRow = { ...record, basketJson };
  const existing = getFallbackTable('paytr_payments', record.vkn).find(
    (r: any) => String(r.id) === String(record.id)
  );
  if (existing) {
    updateFallbackRow('paytr_payments', record.id, record.vkn, fbRow);
  } else {
    insertFallbackRow('paytr_payments', fbRow);
  }

  return record;
}

export async function listPaytrPayments(
  vkn: string,
  filters?: { module?: string; customerId?: string; entityId?: string; status?: string; limit?: number }
): Promise<PaytrPaymentRecord[]> {
  let rows: PaytrPaymentRecord[] = [];

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const where: string[] = ['vkn = ?'];
      const params: any[] = [vkn];
      if (filters?.module && filters.module !== 'all') {
        where.push('module = ?');
        params.push(filters.module);
      }
      if (filters?.customerId) {
        where.push('customerId = ?');
        params.push(filters.customerId);
      }
      if (filters?.entityId) {
        where.push('entityId = ?');
        params.push(filters.entityId);
      }
      if (filters?.status && filters.status !== 'all') {
        where.push('status = ?');
        params.push(filters.status);
      }
      const limit = Math.min(200, Math.max(1, Number(filters?.limit) || 100));
      params.push(limit);
      const [dbRows]: any = await pool.query(
        `SELECT * FROM paytr_payments WHERE ${where.join(' AND ')} ORDER BY createdAt DESC LIMIT ?`,
        params
      );
      if (Array.isArray(dbRows)) {
        return dbRows.map(normalizePaymentRow);
      }
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.error('listPaytrPayments MySQL error:', err);
      }
    }
  }

  rows = getFallbackTable('paytr_payments', vkn).map(normalizePaymentRow);
  if (filters?.module && filters.module !== 'all') {
    rows = rows.filter((r) => r.module === filters.module);
  }
  if (filters?.customerId) {
    rows = rows.filter((r) => String(r.customerId) === String(filters.customerId));
  }
  if (filters?.entityId) {
    rows = rows.filter((r) => String(r.entityId) === String(filters.entityId));
  }
  if (filters?.status && filters.status !== 'all') {
    rows = rows.filter((r) => r.status === filters.status);
  }
  rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return rows.slice(0, Math.min(200, Math.max(1, Number(filters?.limit) || 100)));
}

export async function findPaytrPaymentByOid(merchantOid: string): Promise<PaytrPaymentRecord | null> {
  const cleanOid = String(merchantOid || '').trim();
  if (!cleanOid) return null;

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM paytr_payments WHERE merchantOid = ? LIMIT 1',
        [cleanOid]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        return normalizePaymentRow(rows[0]);
      }
    } catch {
      // fallback
    }
  }

  const allFb = getFallbackTable('paytr_payments');
  const found = allFb.find((r: any) => String(r.merchantOid) === cleanOid);
  return found ? normalizePaymentRow(found) : null;
}

export async function findPaytrPaymentByLinkId(linkId: string): Promise<PaytrPaymentRecord | null> {
  const cleanId = String(linkId || '').trim();
  if (!cleanId) return null;

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM paytr_payments WHERE linkId = ? LIMIT 1',
        [cleanId]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        return normalizePaymentRow(rows[0]);
      }
    } catch {
      // fallback
    }
  }

  const allFb = getFallbackTable('paytr_payments');
  const found = allFb.find((r: any) => String(r.linkId) === cleanId);
  return found ? normalizePaymentRow(found) : null;
}

/**
 * Resolves a PayTR payment record from either PayTR Link API callbacks
 * (which send our merchantOid inside `callback_id` and PayTR's link id inside `id`)
 * or standard iFrame API callbacks (which send our merchantOid in `merchant_oid`).
 */
export async function findPaytrPaymentForCallback(params: {
  callbackId?: string;
  merchantOid?: string;
  paytrLinkId?: string;
}): Promise<PaytrPaymentRecord | null> {
  const callbackId = String(params.callbackId || '').trim();
  const merchantOid = String(params.merchantOid || '').trim();
  const paytrLinkId = String(params.paytrLinkId || '').trim();

  // 1. Link API sends our merchantOid in callback_id
  if (callbackId) {
    const byCallback = await findPaytrPaymentByOid(callbackId);
    if (byCallback) return byCallback;
  }

  // 2. Standard iFrame API sends our merchantOid in merchant_oid
  if (merchantOid && merchantOid !== callbackId) {
    const byOid = await findPaytrPaymentByOid(merchantOid);
    if (byOid) return byOid;
  }

  // 3. Fallback by PayTR's own link ID (paytrLinkId)
  const linkLookupIds = [paytrLinkId, callbackId].filter(Boolean);
  for (const lid of linkLookupIds) {
    if (isMysqlActive()) {
      try {
        const pool = getPool();
        const [rows]: any = await pool.query(
          'SELECT * FROM paytr_payments WHERE paytrLinkId = ? LIMIT 1',
          [lid]
        );
        if (Array.isArray(rows) && rows.length > 0) {
          return normalizePaymentRow(rows[0]);
        }
      } catch {
        // fallback below
      }
    }
    const allFb = getFallbackTable('paytr_payments');
    const found = allFb.find((r: any) => String(r.paytrLinkId || '') === lid);
    if (found) return normalizePaymentRow(found);
  }

  return null;
}

/**
 * Enriches PayTR payment records with real-time Kasa & Cari posting flags
 * derived from cash_transactions and customer_transactions.
 */
export async function attachPaytrAccountingStatus(
  vkn: string,
  payments: PaytrPaymentRecord[]
): Promise<PaytrPaymentRecord[]> {
  if (!Array.isArray(payments) || payments.length === 0) return payments;

  const cashById = new Map<string, string>();
  const ctxIds = new Set<string>();

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [cashRows]: any = await pool.query(
        `SELECT id, accountId FROM cash_transactions WHERE vkn = ? AND id LIKE 'PAYTR-CASH-%'`,
        [vkn]
      );
      if (Array.isArray(cashRows)) {
        for (const r of cashRows) {
          cashById.set(String(r.id), String(r.accountId || 'KASA'));
        }
      }
      const [ctxRows]: any = await pool.query(
        `SELECT id FROM customer_transactions WHERE vkn = ? AND id LIKE 'PAYTR-CTX-%'`,
        [vkn]
      );
      if (Array.isArray(ctxRows)) {
        for (const r of ctxRows) {
          ctxIds.add(String(r.id));
        }
      }
    } catch {
      // merge with fallback below
    }
  }

  for (const r of getFallbackTable('cash_transactions', vkn)) {
    const id = String(r?.id || '');
    if (id.startsWith('PAYTR-CASH-') && !cashById.has(id)) {
      cashById.set(id, String(r?.accountId || 'KASA'));
    }
  }
  for (const r of getFallbackTable('customer_transactions', vkn)) {
    const id = String(r?.id || '');
    if (id.startsWith('PAYTR-CTX-')) {
      ctxIds.add(id);
    }
  }

  return payments.map((p) => {
    const cashTxId = `PAYTR-CASH-${p.merchantOid}`.slice(0, 64);
    const custTxId = `PAYTR-CTX-${p.merchantOid}`.slice(0, 64);
    return {
      ...p,
      kasaPosted: cashById.has(cashTxId),
      kasaAccountId: cashById.get(cashTxId) || '',
      cariPosted: ctxIds.has(custTxId),
    };
  });
}

export interface PaytrErrorDiagnostics {
  stage: string;
  httpStatus?: number;
  paytrStatus?: string;
  rawReason?: string;
  merchantId?: string;
  testMode: boolean;
  currency: string;
  amountKurus: number;
  userIp: string;
  merchantOid: string;
  module?: string;
  entityId?: string;
  source?: string;
  timestamp: string;
}

export function formatPaytrFailureLog(reason: string, diag?: Partial<PaytrErrorDiagnostics>): string {
  const parts: string[] = [String(reason || 'PayTR işlemi başarısız').trim()];
  if (diag) {
    const meta: string[] = [];
    if (diag.stage) meta.push(`Aşama:${diag.stage}`);
    if (diag.merchantId) meta.push(`Mağaza:${diag.merchantId}`);
    if (diag.testMode !== undefined) meta.push(`Mod:${diag.testMode ? 'Test' : 'Canlı'}`);
    if (diag.httpStatus) meta.push(`HTTP:${diag.httpStatus}`);
    if (diag.userIp) meta.push(`IP:${diag.userIp}`);
    if (diag.amountKurus) meta.push(`Tutar:${(diag.amountKurus / 100).toFixed(2)} ${diag.currency || 'TL'}`);
    if (meta.length > 0) {
      parts.push(`[${meta.join(' · ')}]`);
    }
  }
  return parts.join(' ').slice(0, 500);
}

/**
 * Calls PayTR official iFrame API (`https://www.paytr.com/odeme/api/get-token`).
 */
export async function requestPaytrIframeToken(params: {
  config: PaytrConfigRecord;
  merchantOid: string;
  userIp: string;
  email: string;
  amount: number;
  currency?: PaytrCurrency;
  userName: string;
  userAddress: string;
  userPhone: string;
  basket: PaytrBasketItem[];
  merchantOkUrl: string;
  merchantFailUrl: string;
  noInstallment?: boolean;
  maxInstallment?: number;
  timeoutLimit?: number;
  context?: {
    vkn?: string;
    module?: PaytrModule;
    entityId?: string;
    source?: string;
  };
}): Promise<{
  success: boolean;
  token?: string;
  iframeUrl?: string;
  error?: string;
  errorCode?: string;
  diagnostics?: PaytrErrorDiagnostics;
}> {
  const { config, context } = params;
  const merchantId = cleanPaytrCredential(config.merchantId);
  const merchantKey = cleanPaytrCredential(config.merchantKey);
  const merchantSalt = cleanPaytrCredential(config.merchantSalt);
  const currency = normalizePaytrCurrency(params.currency || config.currency);
  const paymentAmountKurus = Math.round(Number(params.amount) * 100);
  const nowIso = new Date().toISOString();

  const buildDiag = (stage: string, extra?: Partial<PaytrErrorDiagnostics>): PaytrErrorDiagnostics => ({
    stage,
    merchantId: merchantId || '(bos)',
    testMode: Boolean(config.testMode),
    currency,
    amountKurus: Number.isFinite(paymentAmountKurus) ? paymentAmountKurus : 0,
    userIp: params.userIp,
    merchantOid: params.merchantOid,
    module: context?.module,
    entityId: context?.entityId,
    source: context?.source,
    timestamp: nowIso,
    ...extra,
  });

  const logPaytrFailure = (errorCode: string, diag: PaytrErrorDiagnostics) => {
    console.error('[PayTR][iFrame Error]', JSON.stringify({
      errorCode,
      vkn: context?.vkn || config.vkn,
      ...diag,
    }));
  };

  if (!merchantId || !merchantKey || !merchantSalt) {
    const diag = buildDiag('credentials_missing', {
      rawReason: `missing:${[!merchantId ? 'merchantId' : '', !merchantKey ? 'merchantKey' : '', !merchantSalt ? 'merchantSalt' : ''].filter(Boolean).join(',')}`,
    });
    logPaytrFailure('PAYTR_CREDENTIALS_MISSING', diag);
    return {
      success: false,
      errorCode: 'PAYTR_CREDENTIALS_MISSING',
      diagnostics: diag,
      error: 'PayTR Mağaza No, Merchant Key ve Merchant Salt ayarları eksik. Ayarlar > PayTR Sanal POS sekmesinden bilgilerinizi kaydedin.',
    };
  }
  if (!/^\d+$/.test(merchantId)) {
    const diag = buildDiag('invalid_merchant_id', { rawReason: 'merchant_id_not_numeric' });
    logPaytrFailure('PAYTR_INVALID_MERCHANT_ID', diag);
    return {
      success: false,
      errorCode: 'PAYTR_INVALID_MERCHANT_ID',
      diagnostics: diag,
      error: 'PayTR Mağaza No (merchant_id) yalnızca rakamlardan oluşmalıdır. Ayarlar > PayTR Sanal POS sekmesinden kontrol edin.',
    };
  }

  if (!Number.isFinite(paymentAmountKurus) || paymentAmountKurus <= 0) {
    const diag = buildDiag('invalid_amount', { rawReason: `amount=${params.amount}` });
    logPaytrFailure('PAYTR_INVALID_AMOUNT', diag);
    return {
      success: false,
      errorCode: 'PAYTR_INVALID_AMOUNT',
      diagnostics: diag,
      error: 'Ödeme tutarı 0’dan büyük olmalıdır.',
    };
  }

  const noInstallmentStr = (params.noInstallment ?? config.noInstallment) ? '1' : '0';
  const maxInstallmentStr = String(
    Math.max(0, Math.min(12, params.maxInstallment ?? config.maxInstallment ?? 0))
  );
  const testModeStr = config.testMode ? '1' : '0';
  const debugOnStr = config.testMode ? '1' : '0';

  const validBasket = Array.isArray(params.basket)
    ? params.basket.filter((item) => item && Number.isFinite(Number(item.price)) && Number(item.price) >= 0)
    : [];
  const safeBasketItems =
    validBasket.length > 0
      ? validBasket.map((item) => [
          String(item.name || 'Ürün / Hizmet').trim().slice(0, 120) || 'Ürün / Hizmet',
          Math.max(0, Number(item.price) || 0).toFixed(2),
          Math.max(1, Math.round(Number(item.quantity) || 1)),
        ])
      : [['Ödeme / Tahsilat', Number(params.amount).toFixed(2), 1]];

  const userBasketB64 = Buffer.from(JSON.stringify(safeBasketItems), 'utf8').toString('base64');

  const safeEmail =
    params.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.email.trim())
      ? params.email.trim()
      : 'musteri@esila.com';
  const safeUserName = String(params.userName || 'Müşteri').trim().slice(0, 60) || 'Müşteri';
  const safeAddress = String(params.userAddress || 'Türkiye').trim().slice(0, 400) || 'Türkiye';
  const safePhone =
    String(params.userPhone || '05000000000')
      .replace(/[^0-9+]/g, '')
      .slice(0, 20) || '05000000000';

  const hashStr = `${merchantId}${params.userIp}${params.merchantOid}${safeEmail}${paymentAmountKurus}${userBasketB64}${noInstallmentStr}${maxInstallmentStr}${currency}${testModeStr}`;
  const paytrToken = crypto
    .createHmac('sha256', merchantKey)
    .update(`${hashStr}${merchantSalt}`)
    .digest('base64');

  const form = new URLSearchParams({
    merchant_id: merchantId,
    user_ip: params.userIp,
    merchant_oid: params.merchantOid,
    email: safeEmail,
    payment_amount: String(paymentAmountKurus),
    paytr_token: paytrToken,
    user_basket: userBasketB64,
    debug_on: debugOnStr,
    no_installment: noInstallmentStr,
    max_installment: maxInstallmentStr,
    user_name: safeUserName,
    user_address: safeAddress,
    user_phone: safePhone,
    merchant_ok_url: params.merchantOkUrl,
    merchant_fail_url: params.merchantFailUrl,
    timeout_limit: String(params.timeoutLimit || 30),
    currency,
    test_mode: testModeStr,
    lang: 'tr',
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(PAYTR_IFRAME_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const rawText = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      const diag = buildDiag('invalid_json_response', {
        httpStatus: response.status,
        rawReason: rawText.slice(0, 180),
      });
      logPaytrFailure('PAYTR_INVALID_RESPONSE', diag);
      return {
        success: false,
        errorCode: 'PAYTR_INVALID_RESPONSE',
        diagnostics: diag,
        error: `PayTR API beklenmeyen yanıt döndü (HTTP ${response.status}).`,
      };
    }

    if (data?.status === 'success' && data?.token) {
      return {
        success: true,
        token: String(data.token),
        iframeUrl: `https://www.paytr.com/odeme/guvenli/${encodeURIComponent(String(data.token))}`,
      };
    }

    const rawReason = String(data?.reason || 'PayTR iFrame token alınamadı.');
    const isMerchantInactive = /aktif değil|gecersiz istek|geçersiz istek/i.test(rawReason);
    const errorCode = isMerchantInactive ? 'PAYTR_MERCHANT_INACTIVE_OR_INVALID' : 'PAYTR_API_REJECTED';
    const diag = buildDiag('paytr_api_rejected', {
      httpStatus: response.status,
      paytrStatus: String(data?.status || 'failed'),
      rawReason,
    });
    logPaytrFailure(errorCode, diag);

    const friendlyReason = isMerchantInactive
      ? `${rawReason} — Ayarlar > PayTR Sanal POS bölümünden Mağaza No, Parola, Gizli Anahtar ve Test/Canlı mod ayarlarını kontrol edin; PayTR panelinde mağazanızın onaylı ve aktif olduğundan emin olun.`
      : rawReason;

    return {
      success: false,
      errorCode,
      diagnostics: diag,
      error: friendlyReason,
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    const errorCode = isTimeout ? 'PAYTR_TIMEOUT' : 'PAYTR_NETWORK_ERROR';
    const diag = buildDiag(isTimeout ? 'timeout' : 'network_error', {
      rawReason: String(err?.message || err).slice(0, 200),
    });
    logPaytrFailure(errorCode, diag);
    return {
      success: false,
      errorCode,
      diagnostics: diag,
      error: isTimeout
        ? 'PayTR sunucusuna bağlanılırken zaman aşımı oluştu.'
        : `PayTR bağlantı hatası: ${err?.message || err}`,
    };
  }
}

/**
 * Calls PayTR official Link API (`https://www.paytr.com/odeme/api/link/create`).
 */
export async function requestPaytrOfficialLink(params: {
  config: PaytrConfigRecord;
  name: string;
  amount: number;
  currency?: PaytrCurrency;
  maxInstallment?: number;
  linkType: 'product' | 'collection';
  email?: string;
  callbackLink: string;
  callbackId: string;
  expiryDate?: string;
}): Promise<{ success: boolean; id?: string; link?: string; error?: string }> {
  const { config } = params;
  if (!config.merchantId || !config.merchantKey || !config.merchantSalt) {
    return { success: false, error: 'PayTR mağaza bilgileri eksik.' };
  }

  const priceKurus = String(Math.round(Number(params.amount) * 100));
  const currency = normalizePaytrCurrency(params.currency || config.currency);
  const maxInstNum = Math.max(1, Math.min(12, params.maxInstallment || config.maxInstallment || 12));
  const maxInstallment = config.noInstallment ? '1' : String(maxInstNum);
  const lang = 'tr';
  const safeName = String(params.name || 'Ödeme Linki').trim().slice(0, 190);
  const paddedName = safeName.length < 4 ? `${safeName} Ödeme` : safeName;
  const safeEmail =
    params.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.email.trim())
      ? params.email.trim()
      : 'musteri@esila.com';

  const requiredSuffix = params.linkType === 'collection' ? safeEmail : '1';
  const required = `${paddedName}${priceKurus}${currency}${maxInstallment}${params.linkType}${lang}${requiredSuffix}`;
  const paytrToken = crypto
    .createHmac('sha256', config.merchantKey)
    .update(`${required}${config.merchantSalt}`)
    .digest('base64');

  const bodyParams: Record<string, string> = {
    merchant_id: config.merchantId,
    name: paddedName,
    price: priceKurus,
    currency,
    max_installment: maxInstallment,
    link_type: params.linkType,
    lang,
    max_count: '1',
    callback_link: params.callbackLink,
    callback_id: params.callbackId,
    debug_on: config.testMode ? '1' : '0',
    paytr_token: paytrToken,
  };

  if (params.linkType === 'collection') {
    bodyParams.email = safeEmail;
  } else {
    bodyParams.min_count = '1';
  }
  if (params.expiryDate) {
    bodyParams.expiry_date = params.expiryDate;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(PAYTR_LINK_CREATE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(bodyParams).toString(),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const rawText = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      return { success: false, error: `PayTR Link API geçersiz yanıt (HTTP ${response.status}).` };
    }

    if (data?.status === 'success' && data?.link) {
      return {
        success: true,
        id: String(data.id || ''),
        link: String(data.link),
      };
    }

    return {
      success: false,
      error: String(data?.reason || 'PayTR Link API link oluşturamadı.'),
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'PayTR Link API bağlantı hatası.',
    };
  }
}

/**
 * Constant-time HMAC-SHA256 verification for PayTR server-to-server callback webhooks.
 * Supports both:
 *  - PayTR iFrame API: Base64(HMAC-SHA256(merchant_oid + merchant_salt + status + total_amount, merchant_key))
 *  - PayTR Link API:   Base64(HMAC-SHA256(callback_id + merchant_oid + merchant_salt + status + total_amount, merchant_key))
 */
export function verifyPaytrCallbackHash(params: {
  merchantOid: string;
  callbackId?: string;
  merchantSalt: string;
  merchantKey: string;
  status: string;
  totalAmount: string;
  receivedHash: string;
}): boolean {
  const { merchantOid, callbackId, merchantSalt, merchantKey, status, totalAmount, receivedHash } = params;
  if ((!merchantOid && !callbackId) || !merchantSalt || !merchantKey || !status || !totalAmount || !receivedHash) {
    return false;
  }

  const receivedBuf = Buffer.from(String(receivedHash).trim(), 'utf8');
  const candidates: string[] = [];

  // PayTR Link API official callback signature: callback_id + merchant_oid + merchant_salt + status + total_amount
  if (callbackId && merchantOid) {
    candidates.push(`${callbackId}${merchantOid}${merchantSalt}${status}${totalAmount}`);
  }
  // PayTR iFrame API official callback signature: merchant_oid + merchant_salt + status + total_amount
  if (merchantOid) {
    candidates.push(`${merchantOid}${merchantSalt}${status}${totalAmount}`);
  }
  // Fallback when only callback_id is supplied without merchant_oid
  if (callbackId && !merchantOid) {
    candidates.push(`${callbackId}${merchantSalt}${status}${totalAmount}`);
  }

  for (const payload of candidates) {
    const expected = crypto
      .createHmac('sha256', merchantKey)
      .update(payload)
      .digest('base64');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
      return true;
    }
  }
  return false;
}

function normalizeDigits(raw?: string): string {
  return String(raw || '').replace(/\D+/g, '').slice(-10);
}

async function resolvePaytrCustomerId(payment: PaytrPaymentRecord): Promise<string> {
  const vkn = payment.vkn;
  const directId = String(payment.customerId || '').trim();
  const email = String(payment.customerEmail || '').trim().toLowerCase();
  const phoneDigits = normalizeDigits(payment.customerPhone);
  const nameLower = String(payment.customerName || '').trim().toLowerCase();

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      if (directId) {
        const [rows]: any = await pool.query(
          'SELECT id FROM customers WHERE id = ? AND vkn = ? LIMIT 1',
          [directId, vkn]
        );
        if (Array.isArray(rows) && rows.length > 0) return String(rows[0].id);
      }
      if (email) {
        const [rows]: any = await pool.query(
          'SELECT id FROM customers WHERE vkn = ? AND LOWER(TRIM(email)) = ? LIMIT 2',
          [vkn, email]
        );
        if (Array.isArray(rows) && rows.length === 1) return String(rows[0].id);
      }
      if (phoneDigits.length >= 10) {
        const [rows]: any = await pool.query(
          'SELECT id, phone FROM customers WHERE vkn = ? AND phone IS NOT NULL AND phone <> ""',
          [vkn]
        );
        if (Array.isArray(rows)) {
          const matches = rows.filter((r: any) => normalizeDigits(r.phone) === phoneDigits);
          if (matches.length === 1) return String(matches[0].id);
        }
      }
      if (nameLower && nameLower !== 'müşteri' && nameLower !== 'perakende müşteri') {
        const [rows]: any = await pool.query(
          'SELECT id FROM customers WHERE vkn = ? AND (LOWER(TRIM(companyName)) = ? OR LOWER(TRIM(name)) = ?) LIMIT 2',
          [vkn, nameLower, nameLower]
        );
        if (Array.isArray(rows) && rows.length === 1) return String(rows[0].id);
      }
    } catch {
      // fallback below
    }
  }

  const fbCustomers = getFallbackTable('customers', vkn);
  if (directId) {
    const exact = fbCustomers.find((c: any) => String(c.id) === directId);
    if (exact) return String(exact.id);
    return directId;
  }
  if (email) {
    const matches = fbCustomers.filter((c: any) => String(c.email || '').trim().toLowerCase() === email);
    if (matches.length === 1) return String(matches[0].id);
  }
  if (phoneDigits.length >= 10) {
    const matches = fbCustomers.filter((c: any) => normalizeDigits(c.phone) === phoneDigits);
    if (matches.length === 1) return String(matches[0].id);
  }
  if (nameLower && nameLower !== 'müşteri' && nameLower !== 'perakende müşteri') {
    const matches = fbCustomers.filter(
      (c: any) =>
        String(c.companyName || '').trim().toLowerCase() === nameLower ||
        String(c.name || '').trim().toLowerCase() === nameLower
    );
    if (matches.length === 1) return String(matches[0].id);
  }
  return '';
}

/**
 * Applies accounting side-effects once a PayTR payment is verified as 'success':
 * 1. Cash / Bank register (Kasa / Banka) income transaction + bank_accounts balance update
 * 2. Customer ledger (Cari Tahsilat, negative amount) + Customer balance update
 * 3. Proposal approval (if module === 'teklif')
 * 4. Service ticket payment note (if module === 'ariza')
 *
 * Fully idempotent: deterministic IDs (PAYTR-CASH-* and PAYTR-CTX-*) prevent double-posting
 * across PayTR webhook retries and manual accounting syncs.
 */
export async function applyVerifiedPaytrPaymentEffects(
  payment: PaytrPaymentRecord,
  config: PaytrConfigRecord,
  paidAmountTry: number
): Promise<PaytrAccountingSyncResult> {
  const vkn = payment.vkn;
  const nowIso = new Date().toISOString();
  const mysqlDatetime = nowIso.slice(0, 19).replace('T', ' ');
  const amount = Number((paidAmountTry > 0 ? paidAmountTry : payment.amount).toFixed(2));
  const resolvedCustomerId = await resolvePaytrCustomerId(payment);

  // Persist resolved customerId back onto payment record if it was discovered via email/phone/name
  if (resolvedCustomerId && resolvedCustomerId !== payment.customerId) {
    payment.customerId = resolvedCustomerId;
    await savePaytrPayment({ ...payment, customerId: resolvedCustomerId, updatedAt: nowIso }).catch(() => {});
  }

  const moduleLabels: Record<PaytrModule, string> = {
    teklif: 'Teklif',
    hizlisatis: 'Hızlı Satış',
    ariza: 'Arıza / Servis',
    cari: 'Cari Tahsilat',
    genel: 'Online Tahsilat',
  };
  const label = moduleLabels[payment.module] || 'PayTR';
  const refSuffix = payment.entityId && payment.module !== 'cari' ? ` #${payment.entityId}` : '';
  const installmentNote = payment.installmentCount > 1 ? ` · ${payment.installmentCount} Taksit` : '';
  const desc = `PayTR Tahsilat (${label}${refSuffix}${installmentNote}) - ${payment.customerName || 'Müşteri'} [${payment.merchantOid}]`;

  // 1. Record Kasa / Banka (cash_transactions) income + update bank_accounts balance if a bank account is selected
  const targetAccountId =
    config.defaultCashAccountId && config.defaultCashAccountId !== 'default'
      ? config.defaultCashAccountId
      : 'KASA';
  const cashTxId = `PAYTR-CASH-${payment.merchantOid}`.slice(0, 64);
  const cashTxRow = {
    id: cashTxId,
    vkn,
    date: mysqlDatetime,
    type: 'Gelir',
    amount,
    description: desc,
    category: 'PayTR Sanal POS',
    documentNo: payment.merchantOid,
    accountId: targetAccountId,
    customerId: resolvedCustomerId || null,
  };

  let kasaInsertedNow = false;
  let kasaAlreadyPosted = false;

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [existingCash]: any = await pool.query(
        'SELECT id FROM cash_transactions WHERE id = ? AND vkn = ? LIMIT 1',
        [cashTxId, vkn]
      );
      if (Array.isArray(existingCash) && existingCash.length > 0) {
        kasaAlreadyPosted = true;
      } else {
        const [insCash]: any = await pool.query(
          `INSERT IGNORE INTO cash_transactions (id, vkn, date, type, amount, category, description, documentNo, accountId, customerId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cashTxRow.id,
            vkn,
            cashTxRow.date,
            cashTxRow.type,
            cashTxRow.amount,
            cashTxRow.category,
            cashTxRow.description,
            cashTxRow.documentNo,
            cashTxRow.accountId,
            cashTxRow.customerId,
          ]
        );
        if ((insCash?.affectedRows ?? 0) > 0) {
          kasaInsertedNow = true;
          if (targetAccountId !== 'KASA') {
            await pool.query(
              `UPDATE bank_accounts SET balance = COALESCE(balance, 0) + ? WHERE id = ? AND vkn = ?`,
              [amount, targetAccountId, vkn]
            );
          }
        } else {
          kasaAlreadyPosted = true;
        }
      }
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.error('PayTR cash_transactions insert error:', err);
      }
    }
  }

  const existingCashFb = getFallbackTable('cash_transactions', vkn).some(
    (r: any) => String(r.id) === cashTxId
  );
  if (!existingCashFb) {
    insertFallbackRow('cash_transactions', cashTxRow);
    if (!isMysqlActive()) {
      kasaInsertedNow = true;
    }
    if (targetAccountId !== 'KASA') {
      const bankFb = getFallbackTable('bank_accounts', vkn).find(
        (b: any) => String(b.id) === String(targetAccountId)
      );
      if (bankFb) {
        updateFallbackRow('bank_accounts', bankFb.id, vkn, {
          ...bankFb,
          balance: Number(((Number(bankFb.balance) || 0) + amount).toFixed(2)),
        });
      }
    }
  } else if (!isMysqlActive()) {
    kasaAlreadyPosted = true;
  }

  // 2. Customer ledger transaction (Cari Tahsilat) + balance update
  const custTxId = `PAYTR-CTX-${payment.merchantOid}`.slice(0, 64);
  let cariInsertedNow = false;
  let cariAlreadyPosted = false;

  if (resolvedCustomerId) {
    // Esila Ticari Cari convention: Tahsilat uses type='Tahsilat' and negative amount (-Math.abs(amount)), reducing customer.balance
    const custTxRow = {
      id: custTxId,
      vkn,
      customerId: resolvedCustomerId,
      date: mysqlDatetime,
      type: 'Tahsilat',
      amount: -Math.abs(amount),
      description: desc,
      documentNo: payment.merchantOid,
    };

    if (isMysqlActive()) {
      try {
        const pool = getPool();
        const [existingCtx]: any = await pool.query(
          'SELECT id FROM customer_transactions WHERE id = ? AND vkn = ? LIMIT 1',
          [custTxId, vkn]
        );
        if (Array.isArray(existingCtx) && existingCtx.length > 0) {
          cariAlreadyPosted = true;
        } else {
          const [insRes]: any = await pool.query(
            `INSERT IGNORE INTO customer_transactions (id, vkn, customerId, date, type, amount, description, documentNo)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              custTxRow.id,
              vkn,
              custTxRow.customerId,
              custTxRow.date,
              custTxRow.type,
              custTxRow.amount,
              custTxRow.description,
              custTxRow.documentNo,
            ]
          );
          if ((insRes?.affectedRows ?? 0) > 0) {
            cariInsertedNow = true;
            await pool.query(
              `UPDATE customers SET balance = COALESCE(balance, 0) - ? WHERE id = ? AND vkn = ?`,
              [amount, resolvedCustomerId, vkn]
            );
          } else {
            cariAlreadyPosted = true;
          }
        }
      } catch (err) {
        if (!isMysqlFailoverError(err)) {
          console.error('PayTR customer balance update error:', err);
        }
      }
    }

    const existingCtxFb = getFallbackTable('customer_transactions', vkn).some(
      (r: any) => String(r.id) === custTxId
    );
    if (!existingCtxFb) {
      insertFallbackRow('customer_transactions', custTxRow);
      if (!isMysqlActive()) {
        cariInsertedNow = true;
      }
      const custFb = getFallbackTable('customers', vkn).find(
        (c: any) => String(c.id) === String(resolvedCustomerId)
      );
      if (custFb) {
        updateFallbackRow(
          'customers',
          custFb.id,
          vkn,
          { ...custFb, balance: Number(((Number(custFb.balance) || 0) - amount).toFixed(2)) }
        );
      }
    } else if (!isMysqlActive()) {
      cariAlreadyPosted = true;
    }
  }

  // 3. Module-specific status updates
  if (payment.module === 'teklif' && payment.entityId) {
    if (isMysqlActive()) {
      try {
        const pool = getPool();
        await pool.query(
          `UPDATE proposals SET status = 'Onaylandı', updatedAt = ? WHERE id = ? AND vkn = ? AND status = 'Bekliyor'`,
          [mysqlDatetime, payment.entityId, vkn]
        );
      } catch (err) {
        if (!isMysqlFailoverError(err)) {
          console.error('PayTR proposal status update error:', err);
        }
      }
    }
    const propFb = getFallbackTable('proposals', vkn).find(
      (p: any) => String(p.id) === String(payment.entityId)
    );
    if (propFb && propFb.status === 'Bekliyor') {
      updateFallbackRow('proposals', propFb.id, vkn, { ...propFb, status: 'Onaylandı', updatedAt: nowIso });
    }
  }

  if (payment.module === 'ariza' && payment.entityId) {
    const payNote = `[PayTR Ödendi: ${amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺ · Ref: ${payment.merchantOid}]`;
    if (isMysqlActive()) {
      try {
        const pool = getPool();
        const [rows]: any = await pool.query(
          `SELECT resolutionNotes FROM service_tickets WHERE id = ? AND vkn = ? LIMIT 1`,
          [payment.entityId, vkn]
        );
        if (Array.isArray(rows) && rows.length > 0) {
          const prev = String(rows[0].resolutionNotes || '');
          if (!prev.includes(payment.merchantOid)) {
            const nextNotes = prev ? `${prev}\n${payNote}` : payNote;
            await pool.query(
              `UPDATE service_tickets SET resolutionNotes = ? WHERE id = ? AND vkn = ?`,
              [nextNotes, payment.entityId, vkn]
            );
          }
        }
      } catch (err) {
        if (!isMysqlFailoverError(err)) {
          console.error('PayTR service_ticket note update error:', err);
        }
      }
    }
    const tktFb = getFallbackTable('service_tickets', vkn).find(
      (t: any) => String(t.id) === String(payment.entityId)
    );
    if (tktFb && !String(tktFb.resolutionNotes || '').includes(payment.merchantOid)) {
      const nextNotes = tktFb.resolutionNotes ? `${tktFb.resolutionNotes}\n${payNote}` : payNote;
      updateFallbackRow('service_tickets', tktFb.id, vkn, { ...tktFb, resolutionNotes: nextNotes });
    }
  }

  return {
    kasaPosted: kasaInsertedNow || kasaAlreadyPosted,
    kasaAlreadyPosted,
    kasaAccountId: targetAccountId,
    cashTxId,
    cariPosted: cariInsertedNow || cariAlreadyPosted,
    cariAlreadyPosted,
    customerId: resolvedCustomerId,
    customerTxId: resolvedCustomerId ? custTxId : '',
    amount,
  };
}
