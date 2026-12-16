import crypto from 'crypto';
import { getPool, isMysqlConnected, isMysqlFailoverError } from './db.js';
import { getFallbackTable, insertFallbackRow } from './fallbackDb.js';

export interface BankExcelImportRecord {
  id: string;
  vkn: string;
  fileName: string;
  bankName: string;
  iban: string;
  bankAccountId: string;
  currency: string;
  totalRows: number;
  importedCount: number;
  matchedCount: number;
  matchedCariCount: number;
  totalInflow: number;
  totalOutflow: number;
  openingBalance: number | null;
  closingBalance: number | null;
  balanceVariance: number | null;
  createdAt: string;
}

export interface BankExcelCommitRowInput {
  fingerprint: string;
  cashTransactionId?: string;
  customerId?: string;
  date: string;
  direction: string;
  amount: number;
  category?: string;
  reference?: string;
  description?: string;
}

let tablesEnsured = false;

async function ensureTablesMysql(): Promise<void> {
  if (tablesEnsured || !isMysqlConnected()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bank_excel_imports (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        fileName VARCHAR(255) NOT NULL,
        bankName VARCHAR(120),
        iban VARCHAR(40),
        bankAccountId VARCHAR(100),
        currency VARCHAR(12) DEFAULT 'TRY',
        totalRows INT DEFAULT 0,
        importedCount INT DEFAULT 0,
        matchedCount INT DEFAULT 0,
        matchedCariCount INT DEFAULT 0,
        totalInflow DECIMAL(15,2) DEFAULT 0,
        totalOutflow DECIMAL(15,2) DEFAULT 0,
        openingBalance DECIMAL(15,2) NULL,
        closingBalance DECIMAL(15,2) NULL,
        balanceVariance DECIMAL(15,2) NULL,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_bx_imp_vkn_created (vkn, createdAt)
      )
    `);
    // Ensure newer columns exist on pre-existing tables
    for (const alterSql of [
      'ALTER TABLE bank_excel_imports ADD COLUMN matchedCariCount INT DEFAULT 0',
      'ALTER TABLE bank_excel_imports ADD COLUMN balanceVariance DECIMAL(15,2) NULL',
    ]) {
      try {
        await pool.query(alterSql);
      } catch (colErr: any) {
        if (colErr?.code !== 'ER_DUP_FIELDNAME' && colErr?.errno !== 1060) {
          // ignore duplicate column errors only
        }
      }
    }
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bank_excel_transactions (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        importId VARCHAR(100) NOT NULL,
        fingerprint VARCHAR(64) NOT NULL,
        bankAccountId VARCHAR(100),
        cashTransactionId VARCHAR(100),
        customerId VARCHAR(100),
        txDate VARCHAR(20),
        direction VARCHAR(20),
        amount DECIMAL(15,2) DEFAULT 0,
        category VARCHAR(80),
        reference VARCHAR(120),
        description TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_bx_tx_vkn_fp (vkn, fingerprint),
        INDEX idx_bx_tx_vkn_date (vkn, txDate)
      )
    `);
    tablesEnsured = true;
  } catch (err) {
    if (!isMysqlFailoverError(err)) {
      console.warn('[bank_excel] ensureTables warning:', err);
    }
  }
}

function mapImportRow(r: any, vkn: string): BankExcelImportRecord {
  return {
    id: String(r.id),
    vkn: String(r.vkn || vkn),
    fileName: String(r.fileName || ''),
    bankName: String(r.bankName || ''),
    iban: String(r.iban || ''),
    bankAccountId: String(r.bankAccountId || ''),
    currency: String(r.currency || 'TRY'),
    totalRows: Number(r.totalRows || 0),
    importedCount: Number(r.importedCount || 0),
    matchedCount: Number(r.matchedCount || 0),
    matchedCariCount: Number(r.matchedCariCount || 0),
    totalInflow: Number(r.totalInflow || 0),
    totalOutflow: Number(r.totalOutflow || 0),
    openingBalance:
      r.openingBalance !== null && r.openingBalance !== undefined
        ? Number(r.openingBalance)
        : null,
    closingBalance:
      r.closingBalance !== null && r.closingBalance !== undefined
        ? Number(r.closingBalance)
        : null,
    balanceVariance:
      r.balanceVariance !== null && r.balanceVariance !== undefined
        ? Number(r.balanceVariance)
        : null,
    createdAt:
      r.createdAt instanceof Date
        ? r.createdAt.toISOString()
        : String(r.createdAt || new Date().toISOString()),
  };
}

export async function listBankExcelImports(
  vkn: string,
  limit = 60
): Promise<BankExcelImportRecord[]> {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 60));

  const readFallback = (): BankExcelImportRecord[] => {
    const rows = getFallbackTable('bank_excel_imports', vkn) || [];
    return [...rows]
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      )
      .slice(0, safeLimit)
      .map((r: any) => mapImportRow(r, vkn));
  };

  if (!isMysqlConnected()) {
    return readFallback();
  }

  try {
    await ensureTablesMysql();
    const pool = getPool();
    const [rows]: any = await pool.query(
      'SELECT * FROM bank_excel_imports WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
      [vkn, safeLimit]
    );
    return (Array.isArray(rows) ? rows : []).map((r: any) => mapImportRow(r, vkn));
  } catch (err) {
    if (isMysqlFailoverError(err)) {
      return readFallback();
    }
    throw err;
  }
}

export async function listBankExcelFingerprints(vkn: string, limit = 5000): Promise<string[]> {
  const safeLimit = Math.max(1, Math.min(10000, Number(limit) || 5000));

  const readFallback = (): string[] => {
    const rows = getFallbackTable('bank_excel_transactions', vkn) || [];
    return rows
      .slice(-safeLimit)
      .map((r: any) => String(r.fingerprint || ''))
      .filter(Boolean);
  };

  if (!isMysqlConnected()) {
    return readFallback();
  }

  try {
    await ensureTablesMysql();
    const pool = getPool();
    const [rows]: any = await pool.query(
      'SELECT fingerprint FROM bank_excel_transactions WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
      [vkn, safeLimit]
    );
    return (Array.isArray(rows) ? rows : [])
      .map((r: any) => String(r.fingerprint || ''))
      .filter(Boolean);
  } catch (err) {
    if (isMysqlFailoverError(err)) {
      return readFallback();
    }
    throw err;
  }
}

export async function commitBankExcelImport(
  vkn: string,
  payload: {
    fileName: string;
    bankName?: string;
    iban?: string;
    bankAccountId?: string;
    currency?: string;
    totalRows: number;
    matchedCount: number;
    matchedCariCount?: number;
    openingBalance?: number | null;
    closingBalance?: number | null;
    balanceVariance?: number | null;
    transactions: BankExcelCommitRowInput[];
  }
): Promise<{
  importRecord: BankExcelImportRecord;
  insertedCount: number;
  skippedDuplicates: number;
}> {
  const importId = `bx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const txs = Array.isArray(payload.transactions) ? payload.transactions : [];

  let totalInflow = 0;
  let totalOutflow = 0;
  for (const tx of txs) {
    const amt = Math.abs(Number(tx.amount) || 0);
    if (tx.direction === 'Gelir') totalInflow += amt;
    else totalOutflow += amt;
  }

  const importRecord: BankExcelImportRecord = {
    id: importId,
    vkn,
    fileName: String(payload.fileName || 'banka-ekstresi.xlsx').slice(0, 255),
    bankName: String(payload.bankName || '').slice(0, 120),
    iban: String(payload.iban || '').slice(0, 40),
    bankAccountId: String(payload.bankAccountId || 'KASA').slice(0, 100),
    currency: String(payload.currency || 'TRY').slice(0, 12),
    totalRows: Number(payload.totalRows || txs.length),
    importedCount: txs.length,
    matchedCount: Number(payload.matchedCount || 0),
    matchedCariCount: Number(payload.matchedCariCount || 0),
    totalInflow: Math.round(totalInflow * 100) / 100,
    totalOutflow: Math.round(totalOutflow * 100) / 100,
    openingBalance:
      payload.openingBalance !== null && payload.openingBalance !== undefined
        ? Number(payload.openingBalance)
        : null,
    closingBalance:
      payload.closingBalance !== null && payload.closingBalance !== undefined
        ? Number(payload.closingBalance)
        : null,
    balanceVariance:
      payload.balanceVariance !== null && payload.balanceVariance !== undefined
        ? Number(payload.balanceVariance)
        : null,
    createdAt,
  };

  const commitFallback = () => {
    const existingFps = new Set(
      (getFallbackTable('bank_excel_transactions', vkn) || []).map((r: any) =>
        String(r.fingerprint || '')
      )
    );
    let insertedCount = 0;
    let skippedDuplicates = 0;

    for (const tx of txs) {
      const fp = String(tx.fingerprint || '').slice(0, 64);
      if (!fp) continue;
      if (existingFps.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }
      existingFps.add(fp);
      insertFallbackRow('bank_excel_transactions', {
        id: `bxtx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        vkn,
        importId,
        fingerprint: fp,
        bankAccountId: importRecord.bankAccountId,
        cashTransactionId: String(tx.cashTransactionId || '').slice(0, 100),
        customerId: String(tx.customerId || '').slice(0, 100),
        txDate: String(tx.date || '').slice(0, 20),
        direction: String(tx.direction || 'Gelir').slice(0, 20),
        amount: Math.abs(Number(tx.amount) || 0),
        category: String(tx.category || '').slice(0, 80),
        reference: String(tx.reference || '').slice(0, 120),
        description: String(tx.description || '').slice(0, 1000),
        createdAt,
      });
      insertedCount += 1;
    }

    importRecord.importedCount = insertedCount;
    insertFallbackRow('bank_excel_imports', importRecord);
    return { importRecord, insertedCount, skippedDuplicates };
  };

  if (!isMysqlConnected()) {
    return commitFallback();
  }

  try {
    await ensureTablesMysql();
    const pool = getPool();
    let insertedCount = 0;
    let skippedDuplicates = 0;

    for (const tx of txs) {
      const fp = String(tx.fingerprint || '').slice(0, 64);
      if (!fp) continue;
      const [res]: any = await pool.query(
        `INSERT IGNORE INTO bank_excel_transactions
          (id, vkn, importId, fingerprint, bankAccountId, cashTransactionId, customerId, txDate, direction, amount, category, reference, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `bxtx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          vkn,
          importId,
          fp,
          importRecord.bankAccountId,
          String(tx.cashTransactionId || '').slice(0, 100),
          String(tx.customerId || '').slice(0, 100),
          String(tx.date || '').slice(0, 20),
          String(tx.direction || 'Gelir').slice(0, 20),
          Math.abs(Number(tx.amount) || 0),
          String(tx.category || '').slice(0, 80),
          String(tx.reference || '').slice(0, 120),
          String(tx.description || '').slice(0, 1000),
        ]
      );
      if (res && Number(res.affectedRows) > 0) insertedCount += 1;
      else skippedDuplicates += 1;
    }

    importRecord.importedCount = insertedCount;
    await pool.query(
      `INSERT INTO bank_excel_imports
        (id, vkn, fileName, bankName, iban, bankAccountId, currency, totalRows, importedCount, matchedCount, matchedCariCount, totalInflow, totalOutflow, openingBalance, closingBalance, balanceVariance)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        importRecord.id,
        importRecord.vkn,
        importRecord.fileName,
        importRecord.bankName,
        importRecord.iban,
        importRecord.bankAccountId,
        importRecord.currency,
        importRecord.totalRows,
        importRecord.importedCount,
        importRecord.matchedCount,
        importRecord.matchedCariCount,
        importRecord.totalInflow,
        importRecord.totalOutflow,
        importRecord.openingBalance,
        importRecord.closingBalance,
        importRecord.balanceVariance,
      ]
    );

    return { importRecord, insertedCount, skippedDuplicates };
  } catch (err) {
    if (isMysqlFailoverError(err)) {
      return commitFallback();
    }
    throw err;
  }
}
