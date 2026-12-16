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

export function extractClientIpv4(reqIp?: string, forwardedFor?: string | string[]): string {
  const raw = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor || reqIp || '';
  const first = String(raw).split(',')[0].trim();
  const cleaned = first.replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
    return cleaned;
  }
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

function getDefaultPaytrConfig(vkn: string): PaytrConfigRecord {
  const envMerchantId = String(process.env.PAYTR_MERCHANT_ID || '').trim();
  const envMerchantKey = String(process.env.PAYTR_MERCHANT_KEY || '').trim();
  const envMerchantSalt = String(process.env.PAYTR_MERCHANT_SALT || '').trim();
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
  return {
    vkn,
    enabled: Boolean(row.enabled),
    merchantId: String(row.merchantId || def.merchantId || '').trim(),
    merchantKey: String(row.merchantKey || def.merchantKey || '').trim(),
    merchantSalt: String(row.merchantSalt || def.merchantSalt || '').trim(),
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
  if (isMysqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT * FROM paytr_configs WHERE vkn = ? LIMIT 1', [vkn]);
      if (Array.isArray(rows) && rows.length > 0) {
        return normalizeConfigRow(vkn, rows[0]);
      }
    } catch {
      // Fallback below
    }
  }
  const fallbackRows = getFallbackTable('paytr_configs', vkn);
  if (fallbackRows.length > 0) {
    return normalizeConfigRow(vkn, fallbackRows[0]);
  }
  return getDefaultPaytrConfig(vkn);
}

export async function savePaytrConfig(
  vkn: string,
  input: Partial<PaytrConfigRecord>
): Promise<PaytrConfigRecord> {
  const existing = await getPaytrConfig(vkn);

  // Preserve existing secrets if frontend submits empty or masked placeholder
  const rawKey = String(input.merchantKey ?? '').trim();
  const rawSalt = String(input.merchantSalt ?? '').trim();
  const nextKey = rawKey && !rawKey.includes('•') ? rawKey : existing.merchantKey;
  const nextSalt = rawSalt && !rawSalt.includes('•') ? rawSalt : existing.merchantSalt;

  const updated: PaytrConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    merchantId:
      input.merchantId !== undefined ? String(input.merchantId).trim() : existing.merchantId,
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
}): Promise<{ success: boolean; token?: string; iframeUrl?: string; error?: string }> {
  const { config } = params;
  if (!config.merchantId || !config.merchantKey || !config.merchantSalt) {
    return {
      success: false,
      error: 'PayTR Mağaza No, Merchant Key ve Merchant Salt ayarları eksik. Ayarlar > PayTR Sanal POS sekmesinden bilgilerinizi kaydedin.',
    };
  }

  const paymentAmountKurus = Math.round(Number(params.amount) * 100);
  if (!Number.isFinite(paymentAmountKurus) || paymentAmountKurus <= 0) {
    return { success: false, error: 'Ödeme tutarı 0’dan büyük olmalıdır.' };
  }

  const currency = normalizePaytrCurrency(params.currency || config.currency);
  const noInstallmentStr = (params.noInstallment ?? config.noInstallment) ? '1' : '0';
  const maxInstallmentStr = String(
    Math.max(0, Math.min(12, params.maxInstallment ?? config.maxInstallment ?? 0))
  );
  const testModeStr = config.testMode ? '1' : '0';
  const debugOnStr = config.testMode ? '1' : '0';

  const safeBasketItems =
    Array.isArray(params.basket) && params.basket.length > 0
      ? params.basket.map((item) => [
          String(item.name || 'Ürün / Hizmet').slice(0, 120),
          (Number(item.price) || 0).toFixed(2),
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

  const hashStr = `${config.merchantId}${params.userIp}${params.merchantOid}${safeEmail}${paymentAmountKurus}${userBasketB64}${noInstallmentStr}${maxInstallmentStr}${currency}${testModeStr}`;
  const paytrToken = crypto
    .createHmac('sha256', config.merchantKey)
    .update(`${hashStr}${config.merchantSalt}`)
    .digest('base64');

  const form = new URLSearchParams({
    merchant_id: config.merchantId,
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
      return {
        success: false,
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

    return {
      success: false,
      error: String(data?.reason || 'PayTR iFrame token alınamadı.'),
    };
  } catch (err: any) {
    return {
      success: false,
      error:
        err?.name === 'AbortError'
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
 * Formula: Base64(HMAC-SHA256(merchant_oid + merchant_salt + status + total_amount, merchant_key))
 */
export function verifyPaytrCallbackHash(params: {
  merchantOid: string;
  merchantSalt: string;
  merchantKey: string;
  status: string;
  totalAmount: string;
  receivedHash: string;
}): boolean {
  const { merchantOid, merchantSalt, merchantKey, status, totalAmount, receivedHash } = params;
  if (!merchantOid || !merchantSalt || !merchantKey || !status || !totalAmount || !receivedHash) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', merchantKey)
    .update(`${merchantOid}${merchantSalt}${status}${totalAmount}`)
    .digest('base64');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(receivedHash).trim(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Applies accounting side-effects once a PayTR payment is verified as 'success':
 * 1. Cash register (Kasa) income transaction
 * 2. Customer ledger (Cari Alacak/Tahsilat) + Customer balance update
 * 3. Proposal approval (if module === 'teklif')
 * 4. Service ticket payment note (if module === 'ariza')
 */
export async function applyVerifiedPaytrPaymentEffects(
  payment: PaytrPaymentRecord,
  config: PaytrConfigRecord,
  paidAmountTry: number
): Promise<void> {
  const vkn = payment.vkn;
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const amount = paidAmountTry > 0 ? paidAmountTry : payment.amount;

  const moduleLabels: Record<PaytrModule, string> = {
    teklif: 'Teklif',
    hizlisatis: 'Hızlı Satış',
    ariza: 'Arıza / Servis',
    cari: 'Cari Tahsilat',
    genel: 'Online Tahsilat',
  };
  const label = moduleLabels[payment.module] || 'PayTR';
  const refSuffix = payment.entityId ? ` #${payment.entityId}` : '';
  const desc = `PayTR Online Tahsilat (${label}${refSuffix}) - ${payment.customerName || 'Müşteri'} [${payment.merchantOid}]`;

  // 1. Record Kasa (cash_transactions) income
  const cashTxId = `PAYTR-CASH-${payment.merchantOid}`.slice(0, 64);
  const cashTxRow = {
    id: cashTxId,
    vkn,
    date: nowIso,
    type: 'Gelir',
    amount,
    description: desc,
    category: 'PayTR Sanal POS',
    paymentMethod: 'Kredi Kartı (PayTR)',
    accountId: config.defaultCashAccountId || 'default',
    customerId: payment.customerId || null,
    customerName: payment.customerName || null,
  };

  if (isMysqlActive()) {
    try {
      const pool = getPool();
      await pool.query(
        `INSERT IGNORE INTO cash_transactions (id, vkn, date, type, amount, description, category, paymentMethod, accountId)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          cashTxRow.id,
          vkn,
          cashTxRow.date,
          cashTxRow.type,
          cashTxRow.amount,
          cashTxRow.description,
          cashTxRow.category,
          cashTxRow.paymentMethod,
          cashTxRow.accountId,
        ]
      );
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
  }

  // 2. Customer ledger transaction + balance update (if linked to a Cari)
  if (payment.customerId) {
    const custTxId = `PAYTR-CTX-${payment.merchantOid}`.slice(0, 64);
    const custTxRow = {
      id: custTxId,
      vkn,
      customerId: payment.customerId,
      date: todayStr,
      type: 'Alacak',
      amount,
      description: desc,
    };

    if (isMysqlActive()) {
      try {
        const pool = getPool();
        const [insRes]: any = await pool.query(
          `INSERT IGNORE INTO customer_transactions (id, vkn, customerId, date, type, amount, description)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            custTxRow.id,
            vkn,
            custTxRow.customerId,
            custTxRow.date,
            custTxRow.type,
            custTxRow.amount,
            custTxRow.description,
          ]
        );
        if (insRes?.affectedRows > 0) {
          await pool.query(
            `UPDATE customers SET balance = COALESCE(balance, 0) - ? WHERE id = ? AND vkn = ?`,
            [amount, payment.customerId, vkn]
          );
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
      const custFb = getFallbackTable('customers', vkn).find(
        (c: any) => String(c.id) === String(payment.customerId)
      );
      if (custFb) {
        updateFallbackRow(
          'customers',
          custFb.id,
          vkn,
          { ...custFb, balance: Number(((Number(custFb.balance) || 0) - amount).toFixed(2)) }
        );
      }
    }
  }

  // 3. Module-specific status updates
  if (payment.module === 'teklif' && payment.entityId) {
    if (isMysqlActive()) {
      try {
        const pool = getPool();
        await pool.query(
          `UPDATE proposals SET status = 'Onaylandı', updatedAt = ? WHERE id = ? AND vkn = ? AND status = 'Bekliyor'`,
          [nowIso, payment.entityId, vkn]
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
}
