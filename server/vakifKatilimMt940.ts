import crypto from 'crypto';
import { getPool } from './db.js';
import { getFallbackTable, insertFallbackRow, updateFallbackRow } from './fallbackDb.js';
import {
  maskSecret,
  normalizeIban,
  parseZiraatMT940,
  type KasaCategory,
  type Mt940Channel,
  type ParseMt940Result,
  type ParsedMt940Transaction,
} from './ziraatMt940.js';

export type VakifKatilimChannel = Mt940Channel | 'Kâr Payı' | 'Finansman';

export interface VakifKatilimParsedTransaction extends Omit<ParsedMt940Transaction, 'channel'> {
  channel: VakifKatilimChannel;
}

export interface VakifKatilimParseResult extends Omit<ParseMt940Result, 'transactions' | 'statements' | 'summary'> {
  statements: Array<
    Omit<ParseMt940Result['statements'][number], 'transactions' | 'isZiraatBank'> & {
      isVakifKatilim: boolean;
      transactions: VakifKatilimParsedTransaction[];
    }
  >;
  transactions: VakifKatilimParsedTransaction[];
  summary: Omit<ParseMt940Result['summary'], 'isZiraatDetected'> & {
    isVakifKatilimDetected: boolean;
  };
}

export interface VakifKatilimMt940ConfigRecord {
  vkn: string;
  enabled: boolean;
  customerNo: string;
  institutionCode: string;
  username: string;
  password: string;
  defaultIban: string;
  defaultBankAccountId: string;
  endpointUrl: string;
  autoSyncBalance: boolean;
  autoMatchCustomers: boolean;
  lastSyncAt: string;
  updatedAt?: string;
}

export interface VakifKatilimMt940ImportRecord {
  id: string;
  vkn: string;
  source: 'file' | 'paste' | 'webservice' | 'sample';
  fileName: string;
  accountIban: string;
  bankAccountId: string;
  statementNo: string;
  openingBalance: number | null;
  closingBalance: number | null;
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  totalInflow: number;
  totalOutflow: number;
  createdAt: string;
}

export const DEFAULT_VAKIFKATILIM_MT940_ENDPOINT =
  'https://kurumsal.vakifkatilim.com.tr/HesapHareketleriServis/MT940Service.asmx';

const ALLOWED_VAKIFKATILIM_DOMAINS = ['vakifkatilim.com.tr'];

let tablesInitialized = false;

function isMysqlActive(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql'));
}

export function validateVakifKatilimEndpointUrl(rawUrl: string): {
  valid: boolean;
  url?: URL;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Vakıf Katılım web servis URL adresi zorunludur.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Geçersiz URL formatı.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Güvenlik gereği yalnızca HTTPS bağlantısına izin verilir.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL içinde kullanıcı adı veya şifre bulunamaz.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost') {
    return { valid: false, error: 'IP adresi veya yerel adresler kabul edilmez.' };
  }
  const allowed = ALLOWED_VAKIFKATILIM_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    return {
      valid: false,
      error: 'Yalnızca resmi Vakıf Katılım alan adlarına (*.vakifkatilim.com.tr) bağlanılabilir.',
    };
  }
  return { valid: true, url: parsed };
}

function normalizeTurkishUpper(text: string): string {
  return String(text || '')
    .replace(/i/g, 'İ')
    .replace(/ı/g, 'I')
    .toUpperCase();
}

function refineVakifKatilimTransaction(tx: ParsedMt940Transaction): VakifKatilimParsedTransaction {
  const upper = normalizeTurkishUpper(tx.narrative);
  let channel: VakifKatilimChannel = tx.channel;
  let suggestedCategory: KasaCategory = tx.suggestedCategory;

  // Participation banking (Katılım Bankacılığı) specific narrative classification
  if (/K[AÂ]R\s*PAYI|KATILMA\s*HESABI|TEMETT[ÜU]|HAVUZ\s*DA[ĞG]ITIM/.test(upper)) {
    channel = 'Kâr Payı';
    if (tx.direction === 'Gelir') {
      suggestedCategory = 'Diğer Gelir';
    }
  } else if (/MURABAHA|F[İI]NANSMAN|TAK[SŞ][İI]T\s*[ÖO]DEME|KULLANDIRIM|T[İI]CAR[İI]\s*F[İI]NANSMAN/.test(upper)) {
    channel = 'Finansman';
    if (tx.direction === 'Gider') {
      suggestedCategory = 'Diğer Gider';
    }
  } else if (/KATILIM\s*POS|VAKIF\s*KATILIM\s*POS|TROY\s*POS/.test(upper)) {
    channel = 'POS';
    if (tx.direction === 'Gelir') {
      suggestedCategory = 'Satış';
    }
  }

  return {
    ...tx,
    channel,
    suggestedCategory,
    narrative: tx.narrative === 'Ziraat Bankası MT940 Hareketi' ? 'Vakıf Katılım MT940 Hareketi' : tx.narrative,
  };
}

function isVakifKatilimAccount(iban: string, accountIdRaw: string, transactionRef: string): boolean {
  const norm = normalizeIban(iban);
  // Turkish IBAN for Vakıf Katılım: TRxx 00210 ... (TCMB Bank Code 0210 -> 00210)
  if (norm.startsWith('TR') && norm.length === 26 && norm.slice(4, 9) === '00210') {
    return true;
  }
  const combined = `${accountIdRaw} ${transactionRef}`.toUpperCase();
  return /VAKFTRIS|VAKIF\s*KATILIM|VAKIFKATILIM|\b0?210\b/.test(combined);
}

export function parseVakifKatilimMT940(rawText: string, vkn = '1111111111'): VakifKatilimParseResult {
  const base = parseZiraatMT940(rawText, vkn);

  const statements = base.statements.map((st) => {
    const refinedTxs = st.transactions.map(refineVakifKatilimTransaction);
    const isVk = isVakifKatilimAccount(st.accountIban, st.accountIdRaw, st.transactionRef);
    const { isZiraatBank: _unused, ...rest } = st;
    return {
      ...rest,
      isVakifKatilim: isVk,
      transactions: refinedTxs,
    };
  });

  const transactions = statements.flatMap((s) => s.transactions);
  const { isZiraatDetected: _unusedSummary, ...summaryRest } = base.summary;

  return {
    statements,
    transactions,
    summary: {
      ...summaryRest,
      isVakifKatilimDetected: statements.some((s) => s.isVakifKatilim),
    },
    warnings: base.warnings,
  };
}

// =========================================================================
// DATABASE PERSISTENCE (MySQL + Fallback DB)
// =========================================================================

export async function ensureVakifKatilimMt940Tables(): Promise<void> {
  if (tablesInitialized || !isMysqlActive()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_config (
        vkn VARCHAR(50) PRIMARY KEY,
        enabled BOOLEAN DEFAULT FALSE,
        customerNo VARCHAR(100),
        institutionCode VARCHAR(100),
        username VARCHAR(150),
        password TEXT,
        defaultIban VARCHAR(40),
        defaultBankAccountId VARCHAR(100),
        endpointUrl VARCHAR(500),
        autoSyncBalance BOOLEAN DEFAULT TRUE,
        autoMatchCustomers BOOLEAN DEFAULT TRUE,
        lastSyncAt VARCHAR(50),
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_imports (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        source VARCHAR(30) NOT NULL DEFAULT 'file',
        fileName VARCHAR(255),
        accountIban VARCHAR(40),
        bankAccountId VARCHAR(100),
        statementNo VARCHAR(80),
        openingBalance DECIMAL(15,2) NULL,
        closingBalance DECIMAL(15,2) NULL,
        totalRows INT DEFAULT 0,
        importedCount INT DEFAULT 0,
        skippedCount INT DEFAULT 0,
        totalInflow DECIMAL(15,2) DEFAULT 0,
        totalOutflow DECIMAL(15,2) DEFAULT 0,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_vk_imp_vkn_created (vkn, createdAt)
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_transactions (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        importId VARCHAR(100) NOT NULL,
        fingerprint VARCHAR(64) NOT NULL,
        accountIban VARCHAR(40),
        bankAccountId VARCHAR(100),
        cashTransactionId VARCHAR(100),
        customerId VARCHAR(100),
        valueDate VARCHAR(20),
        direction VARCHAR(20),
        amount DECIMAL(15,2) DEFAULT 0,
        category VARCHAR(80),
        channel VARCHAR(40),
        bankRef VARCHAR(120),
        narrative TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_vk_tx_vkn_fp (vkn, fingerprint),
        INDEX idx_vk_tx_vkn_date (vkn, valueDate)
      )
    `);
    tablesInitialized = true;
  } catch (err) {
    console.warn('ensureVakifKatilimMt940Tables warning:', err);
  }
}

export async function getVakifKatilimConfig(vkn: string): Promise<VakifKatilimMt940ConfigRecord> {
  const defaults: VakifKatilimMt940ConfigRecord = {
    vkn,
    enabled: false,
    customerNo: String(process.env.VAKIFKATILIM_MT940_CUSTOMER_NO || ''),
    institutionCode: '',
    username: String(process.env.VAKIFKATILIM_MT940_USERNAME || ''),
    password: String(process.env.VAKIFKATILIM_MT940_PASSWORD || ''),
    defaultIban: '',
    defaultBankAccountId: '',
    endpointUrl: String(process.env.VAKIFKATILIM_MT940_ENDPOINT || DEFAULT_VAKIFKATILIM_MT940_ENDPOINT),
    autoSyncBalance: true,
    autoMatchCustomers: true,
    lastSyncAt: '',
  };

  if (isMysqlActive()) {
    try {
      await ensureVakifKatilimMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM vakif_katilim_mt940_config WHERE vkn = ? LIMIT 1',
        [vkn]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const r = rows[0];
        return {
          vkn,
          enabled: Boolean(r.enabled),
          customerNo: String(r.customerNo || defaults.customerNo),
          institutionCode: String(r.institutionCode || ''),
          username: String(r.username || defaults.username),
          password: String(r.password || defaults.password),
          defaultIban: String(r.defaultIban || ''),
          defaultBankAccountId: String(r.defaultBankAccountId || ''),
          endpointUrl: String(r.endpointUrl || defaults.endpointUrl),
          autoSyncBalance: r.autoSyncBalance !== undefined ? Boolean(r.autoSyncBalance) : true,
          autoMatchCustomers: r.autoMatchCustomers !== undefined ? Boolean(r.autoMatchCustomers) : true,
          lastSyncAt: String(r.lastSyncAt || ''),
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
        };
      }
      return defaults;
    } catch (err) {
      console.warn('getVakifKatilimConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('vakif_katilim_mt940_config') || []) as any[];
  const found = rows.find((r) => String(r.vkn) === vkn);
  if (!found) return defaults;
  return {
    ...defaults,
    ...found,
    enabled: Boolean(found.enabled),
    autoSyncBalance: found.autoSyncBalance !== undefined ? Boolean(found.autoSyncBalance) : true,
    autoMatchCustomers: found.autoMatchCustomers !== undefined ? Boolean(found.autoMatchCustomers) : true,
  };
}

export async function saveVakifKatilimConfig(
  vkn: string,
  input: Partial<VakifKatilimMt940ConfigRecord>
): Promise<VakifKatilimMt940ConfigRecord> {
  const existing = await getVakifKatilimConfig(vkn);

  const candidateEndpoint = String(
    input.endpointUrl !== undefined
      ? input.endpointUrl
      : existing.endpointUrl || DEFAULT_VAKIFKATILIM_MT940_ENDPOINT
  ).trim();
  if (candidateEndpoint) {
    const check = validateVakifKatilimEndpointUrl(candidateEndpoint);
    if (!check.valid) {
      throw new Error(check.error || 'Geçersiz Vakıf Katılım servis URL adresi.');
    }
  }

  const incomingPassword = typeof input.password === 'string' ? input.password.trim() : '';
  const finalPassword =
    incomingPassword && !incomingPassword.includes('•') ? incomingPassword : existing.password;

  const merged: VakifKatilimMt940ConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    customerNo: String(input.customerNo !== undefined ? input.customerNo : existing.customerNo).trim().slice(0, 100),
    institutionCode: String(
      input.institutionCode !== undefined ? input.institutionCode : existing.institutionCode
    )
      .trim()
      .slice(0, 100),
    username: String(input.username !== undefined ? input.username : existing.username).trim().slice(0, 150),
    password: finalPassword,
    defaultIban: normalizeIban(input.defaultIban !== undefined ? input.defaultIban : existing.defaultIban).slice(0, 34),
    defaultBankAccountId: String(
      input.defaultBankAccountId !== undefined ? input.defaultBankAccountId : existing.defaultBankAccountId
    )
      .trim()
      .slice(0, 100),
    endpointUrl: candidateEndpoint || DEFAULT_VAKIFKATILIM_MT940_ENDPOINT,
    autoSyncBalance: input.autoSyncBalance !== undefined ? Boolean(input.autoSyncBalance) : existing.autoSyncBalance,
    autoMatchCustomers:
      input.autoMatchCustomers !== undefined ? Boolean(input.autoMatchCustomers) : existing.autoMatchCustomers,
    lastSyncAt: String(input.lastSyncAt !== undefined ? input.lastSyncAt : existing.lastSyncAt || ''),
    updatedAt: new Date().toISOString(),
  };

  if (isMysqlActive()) {
    try {
      await ensureVakifKatilimMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO vakif_katilim_mt940_config
          (vkn, enabled, customerNo, institutionCode, username, password, defaultIban, defaultBankAccountId, endpointUrl, autoSyncBalance, autoMatchCustomers, lastSyncAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
          enabled = VALUES(enabled),
          customerNo = VALUES(customerNo),
          institutionCode = VALUES(institutionCode),
          username = VALUES(username),
          password = VALUES(password),
          defaultIban = VALUES(defaultIban),
          defaultBankAccountId = VALUES(defaultBankAccountId),
          endpointUrl = VALUES(endpointUrl),
          autoSyncBalance = VALUES(autoSyncBalance),
          autoMatchCustomers = VALUES(autoMatchCustomers),
          lastSyncAt = VALUES(lastSyncAt)`,
        [
          merged.vkn,
          merged.enabled ? 1 : 0,
          merged.customerNo,
          merged.institutionCode,
          merged.username,
          merged.password,
          merged.defaultIban,
          merged.defaultBankAccountId,
          merged.endpointUrl,
          merged.autoSyncBalance ? 1 : 0,
          merged.autoMatchCustomers ? 1 : 0,
          merged.lastSyncAt,
        ]
      );
      return merged;
    } catch (err) {
      console.warn('saveVakifKatilimConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('vakif_katilim_mt940_config') || []) as any[];
  const exists = rows.find((r) => String(r.vkn) === vkn);
  if (exists) {
    updateFallbackRow('vakif_katilim_mt940_config', exists.id || vkn, vkn, { ...merged, id: exists.id || vkn });
  } else {
    insertFallbackRow('vakif_katilim_mt940_config', { id: vkn, ...merged });
  }
  return merged;
}

export function sanitizeVakifKatilimConfigForClient(cfg: VakifKatilimMt940ConfigRecord) {
  return {
    vkn: cfg.vkn,
    enabled: cfg.enabled,
    customerNo: cfg.customerNo,
    institutionCode: cfg.institutionCode,
    username: cfg.username,
    hasPassword: Boolean(cfg.password),
    passwordMasked: maskSecret(cfg.password),
    defaultIban: cfg.defaultIban,
    defaultBankAccountId: cfg.defaultBankAccountId,
    endpointUrl: cfg.endpointUrl || DEFAULT_VAKIFKATILIM_MT940_ENDPOINT,
    autoSyncBalance: cfg.autoSyncBalance,
    autoMatchCustomers: cfg.autoMatchCustomers,
    lastSyncAt: cfg.lastSyncAt,
    updatedAt: cfg.updatedAt,
  };
}

export async function getVakifKatilimImportedFingerprints(
  vkn: string,
  fingerprints: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = Array.from(new Set(fingerprints.filter(Boolean)));
  if (unique.length === 0) return result;

  if (isMysqlActive()) {
    try {
      await ensureVakifKatilimMt940Tables();
      const pool = getPool();
      for (let i = 0; i < unique.length; i += 200) {
        const chunk = unique.slice(i, i + 200);
        const placeholders = chunk.map(() => '?').join(',');
        const [rows]: any = await pool.query(
          `SELECT fingerprint, cashTransactionId FROM vakif_katilim_mt940_transactions WHERE vkn = ? AND fingerprint IN (${placeholders})`,
          [vkn, ...chunk]
        );
        if (Array.isArray(rows)) {
          for (const row of rows) {
            result.set(String(row.fingerprint), String(row.cashTransactionId || ''));
          }
        }
      }
      return result;
    } catch (err) {
      console.warn('getVakifKatilimImportedFingerprints MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('vakif_katilim_mt940_transactions') || []) as any[];
  const set = new Set(unique);
  for (const row of fbRows) {
    if (String(row.vkn) === vkn && set.has(String(row.fingerprint))) {
      result.set(String(row.fingerprint), String(row.cashTransactionId || ''));
    }
  }
  return result;
}

export async function markVakifKatilimDuplicates(
  vkn: string,
  parsed: VakifKatilimParseResult
): Promise<VakifKatilimParseResult> {
  const existing = await getVakifKatilimImportedFingerprints(
    vkn,
    parsed.transactions.map((t) => t.fingerprint)
  );

  let duplicateCount = 0;
  for (const tx of parsed.transactions) {
    if (existing.has(tx.fingerprint)) {
      tx.alreadyImported = true;
      tx.importedCashTxId = existing.get(tx.fingerprint) || '';
      duplicateCount++;
    } else {
      tx.alreadyImported = false;
    }
  }

  parsed.summary.duplicateCount = duplicateCount;
  parsed.summary.newCount = Math.max(0, parsed.transactions.length - duplicateCount);
  return parsed;
}

export interface CommitVakifKatilimTransactionInput {
  fingerprint: string;
  accountIban: string;
  bankAccountId: string;
  cashTransactionId: string;
  customerId?: string;
  valueDate: string;
  direction: 'Gelir' | 'Gider';
  amount: number;
  category: string;
  channel: string;
  bankRef: string;
  narrative: string;
}

export async function commitVakifKatilimImportBatch(
  vkn: string,
  payload: {
    source: 'file' | 'paste' | 'webservice' | 'sample';
    fileName: string;
    accountIban: string;
    bankAccountId: string;
    statementNo: string;
    openingBalance: number | null;
    closingBalance: number | null;
    totalRows: number;
    skippedCount: number;
    transactions: CommitVakifKatilimTransactionInput[];
  }
): Promise<{
  importRecord: VakifKatilimMt940ImportRecord;
  committedFingerprints: string[];
  skippedDuplicates: number;
}> {
  const importId = `VKMT-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const existing = await getVakifKatilimImportedFingerprints(
    vkn,
    payload.transactions.map((t) => t.fingerprint)
  );

  const toInsert = payload.transactions.filter((t) => t.fingerprint && !existing.has(t.fingerprint));
  const skippedDuplicates = payload.transactions.length - toInsert.length;

  const totalInflow = Math.round(
    toInsert.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + Number(t.amount || 0), 0) * 100
  ) / 100;
  const totalOutflow = Math.round(
    toInsert.filter((t) => t.direction === 'Gider').reduce((s, t) => s + Number(t.amount || 0), 0) * 100
  ) / 100;

  const importRecord: VakifKatilimMt940ImportRecord = {
    id: importId,
    vkn,
    source: payload.source || 'file',
    fileName: String(payload.fileName || 'vakifkatilim-ekstre.mt940').slice(0, 255),
    accountIban: normalizeIban(payload.accountIban).slice(0, 40),
    bankAccountId: String(payload.bankAccountId || 'KASA').slice(0, 100),
    statementNo: String(payload.statementNo || '').slice(0, 80),
    openingBalance: payload.openingBalance,
    closingBalance: payload.closingBalance,
    totalRows: Number(payload.totalRows || payload.transactions.length),
    importedCount: toInsert.length,
    skippedCount: Number(payload.skippedCount || 0) + skippedDuplicates,
    totalInflow,
    totalOutflow,
    createdAt,
  };

  if (isMysqlActive()) {
    try {
      await ensureVakifKatilimMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO vakif_katilim_mt940_imports
          (id, vkn, source, fileName, accountIban, bankAccountId, statementNo, openingBalance, closingBalance, totalRows, importedCount, skippedCount, totalInflow, totalOutflow)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          importRecord.id,
          importRecord.vkn,
          importRecord.source,
          importRecord.fileName,
          importRecord.accountIban,
          importRecord.bankAccountId,
          importRecord.statementNo,
          importRecord.openingBalance,
          importRecord.closingBalance,
          importRecord.totalRows,
          importRecord.importedCount,
          importRecord.skippedCount,
          importRecord.totalInflow,
          importRecord.totalOutflow,
        ]
      );

      for (const tx of toInsert) {
        const txRowId = `VKTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        await pool.query(
          `INSERT IGNORE INTO vakif_katilim_mt940_transactions
            (id, vkn, importId, fingerprint, accountIban, bankAccountId, cashTransactionId, customerId, valueDate, direction, amount, category, channel, bankRef, narrative)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            txRowId,
            vkn,
            importRecord.id,
            tx.fingerprint,
            normalizeIban(tx.accountIban).slice(0, 40),
            String(tx.bankAccountId || 'KASA').slice(0, 100),
            String(tx.cashTransactionId || '').slice(0, 100),
            String(tx.customerId || '').slice(0, 100),
            String(tx.valueDate || '').slice(0, 20),
            tx.direction,
            Number(tx.amount || 0),
            String(tx.category || '').slice(0, 80),
            String(tx.channel || '').slice(0, 40),
            String(tx.bankRef || '').slice(0, 120),
            String(tx.narrative || '').slice(0, 2000),
          ]
        );
      }

      return {
        importRecord,
        committedFingerprints: toInsert.map((t) => t.fingerprint),
        skippedDuplicates,
      };
    } catch (err) {
      console.warn('commitVakifKatilimImportBatch MySQL fallback:', err);
    }
  }

  insertFallbackRow('vakif_katilim_mt940_imports', importRecord);
  for (const tx of toInsert) {
    insertFallbackRow('vakif_katilim_mt940_transactions', {
      id: `VKTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      vkn,
      importId: importRecord.id,
      ...tx,
      createdAt,
    });
  }

  return {
    importRecord,
    committedFingerprints: toInsert.map((t) => t.fingerprint),
    skippedDuplicates,
  };
}

export async function listVakifKatilimImports(
  vkn: string,
  limit = 30
): Promise<VakifKatilimMt940ImportRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));

  if (isMysqlActive()) {
    try {
      await ensureVakifKatilimMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM vakif_katilim_mt940_imports WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
        [vkn, safeLimit]
      );
      if (Array.isArray(rows)) {
        return rows.map((r: any) => ({
          id: String(r.id),
          vkn: String(r.vkn),
          source: (r.source || 'file') as any,
          fileName: String(r.fileName || ''),
          accountIban: String(r.accountIban || ''),
          bankAccountId: String(r.bankAccountId || ''),
          statementNo: String(r.statementNo || ''),
          openingBalance:
            r.openingBalance !== null && r.openingBalance !== undefined ? Number(r.openingBalance) : null,
          closingBalance:
            r.closingBalance !== null && r.closingBalance !== undefined ? Number(r.closingBalance) : null,
          totalRows: Number(r.totalRows || 0),
          importedCount: Number(r.importedCount || 0),
          skippedCount: Number(r.skippedCount || 0),
          totalInflow: Number(r.totalInflow || 0),
          totalOutflow: Number(r.totalOutflow || 0),
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        }));
      }
    } catch (err) {
      console.warn('listVakifKatilimImports MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('vakif_katilim_mt940_imports') || []) as any[];
  return fbRows
    .filter((r) => String(r.vkn) === vkn)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, safeLimit);
}

// =========================================================================
// VAKIF KATILIM KURUMSAL MT940 WEB SERVİSİ İSTEMCİSİ (HTTPS + ALLOWLIST)
// =========================================================================

function escapeXmlValue(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractMt940FromServiceResponse(bodyText: string): string | null {
  const trimmed = String(bodyText || '').trim();
  if (!trimmed) return null;

  if (/:20:/.test(trimmed) && (/:60F:|:60M:|:61:/.test(trimmed))) {
    return trimmed;
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const candidate =
        parsed?.mt940 ||
        parsed?.MT940 ||
        parsed?.content ||
        parsed?.ekstre ||
        parsed?.value?.mt940 ||
        parsed?.data?.mt940 ||
        parsed?.data?.content;
      if (typeof candidate === 'string' && candidate.trim()) {
        if (/:20:/.test(candidate)) return candidate;
        const decoded = Buffer.from(candidate, 'base64').toString('utf8');
        if (/:20:/.test(decoded)) return decoded;
      }
    } catch {
      // ignore
    }
  }

  const xmlTagMatch = trimmed.match(
    /<(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)>/i
  );
  if (xmlTagMatch && xmlTagMatch[1]) {
    const inner = xmlTagMatch[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();
    if (/:20:/.test(inner)) return inner;
    try {
      const decoded = Buffer.from(inner, 'base64').toString('utf8');
      if (/:20:/.test(decoded)) return decoded;
    } catch {
      // ignore
    }
  }

  return null;
}

export async function syncVakifKatilimWebService(
  vkn: string,
  params: {
    startDate: string;
    endDate: string;
    iban?: string;
  }
): Promise<{
  success: boolean;
  needsConfig?: boolean;
  parsed?: VakifKatilimParseResult;
  rawMt940?: string;
  error?: string;
  httpStatus?: number;
}> {
  const cfg = await getVakifKatilimConfig(vkn);
  if (!cfg.username || !cfg.password || !cfg.customerNo) {
    return {
      success: false,
      needsConfig: true,
      error:
        'Vakıf Katılım Kurumsal Web Servis bilgileri eksik. Lütfen Web Servis Ayarları sekmesinden Müşteri No, Kullanıcı Adı ve Parola bilgilerinizi kaydedin.',
    };
  }

  const urlCheck = validateVakifKatilimEndpointUrl(cfg.endpointUrl || DEFAULT_VAKIFKATILIM_MT940_ENDPOINT);
  if (!urlCheck.valid || !urlCheck.url) {
    return {
      success: false,
      error: urlCheck.error || 'Geçersiz Vakıf Katılım servis adresi.',
    };
  }

  const targetIban = normalizeIban(params.iban || cfg.defaultIban);
  const startDate = String(params.startDate || '').slice(0, 10);
  const endDate = String(params.endDate || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return { success: false, error: 'Başlangıç ve bitiş tarihleri YYYY-AA-GG formatında olmalıdır.' };
  }

  const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetMT940Statement xmlns="http://tempuri.org/">
      <KurumKodu>${escapeXmlValue(cfg.institutionCode)}</KurumKodu>
      <MusteriNo>${escapeXmlValue(cfg.customerNo)}</MusteriNo>
      <KullaniciAdi>${escapeXmlValue(cfg.username)}</KullaniciAdi>
      <Sifre>${escapeXmlValue(cfg.password)}</Sifre>
      <IBAN>${escapeXmlValue(targetIban)}</IBAN>
      <BaslangicTarihi>${escapeXmlValue(startDate)}</BaslangicTarihi>
      <BitisTarihi>${escapeXmlValue(endDate)}</BitisTarihi>
    </GetMT940Statement>
  </soap:Body>
</soap:Envelope>`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(urlCheck.url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"http://tempuri.org/GetMT940Statement"',
        Accept: 'text/xml, application/xml, text/plain, application/json',
      },
      body: soapEnvelope,
      signal: controller.signal,
    });

    const responseText = await response.text();
    if (!response.ok) {
      return {
        success: false,
        httpStatus: response.status,
        error: `Vakıf Katılım servisi HTTP ${response.status} döndürdü. Sunucu IP tanımlaması veya kurumsal BOA/MT940 yetkilerinizi Vakıf Katılım şubenizden doğrulayın.`,
      };
    }

    const extractedMt940 = extractMt940FromServiceResponse(responseText);
    if (!extractedMt940) {
      const faultMatch = responseText.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i);
      const faultMsg = faultMatch ? faultMatch[1].trim() : '';
      return {
        success: false,
        httpStatus: response.status,
        error:
          faultMsg ||
          'Vakıf Katılım yanıtında MT940 ekstre verisi bulunamadı. Seçilen tarih aralığında hareket olmayabilir veya servis kimlik bilgileri reddedilmiş olabilir.',
      };
    }

    const parsed = await markVakifKatilimDuplicates(vkn, parseVakifKatilimMT940(extractedMt940, vkn));
    await saveVakifKatilimConfig(vkn, { lastSyncAt: new Date().toISOString() });

    return {
      success: true,
      parsed,
      rawMt940: extractedMt940,
      httpStatus: response.status,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      success: false,
      error: isAbort
        ? 'Vakıf Katılım web servisi zaman aşımına uğradı (20 sn). Lütfen tekrar deneyin veya MT940 dosyasını manuel yükleyin.'
        : `Vakıf Katılım sunucusuna bağlanılamadı: ${String(err?.message || err).slice(0, 180)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function generateSampleVakifKatilimMT940(customIban?: string): string {
  const today = new Date();
  const fmtYYMMDD = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}${mm}${dd}`;
  };
  const fmtMMDD = (daysAgo: number) => fmtYYMMDD(daysAgo).slice(2);
  const iban = normalizeIban(customIban || '') || 'TR560021000000048291500001';

  return [
    `:20:VAKFTRIS${fmtYYMMDD(0)}01`,
    `:25:${iban}`,
    `:28C:00087/001`,
    `:60F:C${fmtYYMMDD(2)}TRY92400,00`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY31250,00NTRFFAST2026101//VK44812091`,
    `:86:FAST GELEN - MARMARA INSAAT VE YAPI LTD. STI. - TR120021000000099112200001 - VKN:4567890123 CARI TAHSILAT`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY14620,80NMSCPOS2026102//VK44812118`,
    `:86:VAKIF KATILIM POS UYE ISYERI HAKEDIS AKTARIMI - GUN SONU SATIS TAHSILATI`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY1845,20NINTKAR2026103//VK44812145`,
    `:86:KATILMA HESABI KAR PAYI DAGITIMI - VADE SONU GETIRISI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY12400,00NTRFMUR2026104//VK44812202`,
    `:86:TICARI FINANSMAN MURABAHA TAKSIT ODEMESI - 04/12 TAKSIT`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY9750,00NTRFEFT2026105//VK44812239`,
    `:86:EFT GIDEN - OZKAN LOJISTIK SAN. TIC. A.S. - TR880001000234567890125001 - VKN:7654321098 NAKLIYE ODEMESI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY11,50FCHGKOM2026106//VK44812240`,
    `:86:EFT MASRAFI VE BSMV UCRETI`,
    `:62F:C${fmtYYMMDD(0)}TRY117954,50`,
    `:64:C${fmtYYMMDD(0)}TRY117954,50`,
    `-`,
  ].join('\n');
}
