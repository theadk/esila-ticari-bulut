import crypto from "crypto";
import { getPool, isMysqlConnected } from "./db.js";
import { getFallbackTable, updateFallbackRow } from "./fallbackDb.js";
import {
  buildUblTrInvoiceXml,
  extractUblTypeFieldsFromInvoice,
  fetchOwnAliasesFromKolay,
  fetchPrefixesFromKolay,
  checkTaxpayerOnKolay,
  generateUuidV4,
  sendDocumentToKolay,
  KolayCredentials,
} from "./kolayEntegrasyon.js";
import { getTcmbRateForCurrency, normalizeCurrencyCode } from "./tcmbRates.js";

export type QueueJobStatus = "pending" | "processing" | "retry_wait" | "completed" | "failed" | "cancelled";

export interface InvoiceQueueJob {
  id: string;
  vkn: string;
  invoiceId: string;
  orderId?: string;
  customerName: string;
  channel: string;
  amount: number;
  currency: string;
  status: QueueJobStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string | null;
  officialDocumentId?: string | null;
  officialUuid?: string | null;
  nextRetryAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnqueueInvoiceInput {
  invoice: Record<string, any>;
  customer?: Record<string, any>;
  items?: Array<Record<string, any>>;
  channel?: "E-Fatura" | "E-Arşiv" | "AUTO";
  autoDetectChannel?: boolean;
  maxAttempts?: number;
}

const memoryQueue = new Map<string, InvoiceQueueJob & { payloadJson: string }>();
let tableEnsured = false;
let workerRunning = false;
let workerTimer: ReturnType<typeof setInterval> | null = null;

function isMySqlActive(): boolean {
  return isMysqlConnected();
}

function toMysqlDatetime(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

async function ensureQueueTable(): Promise<void> {
  if (tableEnsured || !isMySqlActive()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS e_invoice_queue (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        invoiceId VARCHAR(120) NOT NULL,
        orderId VARCHAR(120),
        customerName VARCHAR(255),
        channel VARCHAR(30) DEFAULT 'AUTO',
        amount DECIMAL(15,2) DEFAULT 0,
        currency VARCHAR(15) DEFAULT 'TRY',
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        maxAttempts INT NOT NULL DEFAULT 3,
        lastError TEXT,
        officialDocumentId VARCHAR(120),
        officialUuid VARCHAR(120),
        payloadJson LONGTEXT,
        nextRetryAt DATETIME NULL,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_eiq_vkn_status (vkn, status),
        INDEX idx_eiq_status_retry (status, nextRetryAt)
      )
    `);
    tableEnsured = true;
  } catch (err: any) {
    console.warn("ensureQueueTable warning:", err?.message || err);
  }
}

function sanitizeJobForClient(row: any): InvoiceQueueJob {
  return {
    id: String(row.id),
    vkn: String(row.vkn),
    invoiceId: String(row.invoiceId),
    orderId: row.orderId ? String(row.orderId) : "",
    customerName: String(row.customerName || "Müşteri"),
    channel: String(row.channel || "AUTO"),
    amount: Number(row.amount) || 0,
    currency: String(row.currency || "TRY"),
    status: (row.status || "pending") as QueueJobStatus,
    attempts: Number(row.attempts) || 0,
    maxAttempts: Number(row.maxAttempts) || 3,
    lastError: row.lastError ? String(row.lastError) : null,
    officialDocumentId: row.officialDocumentId ? String(row.officialDocumentId) : null,
    officialUuid: row.officialUuid ? String(row.officialUuid) : null,
    nextRetryAt: row.nextRetryAt ? new Date(row.nextRetryAt).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

async function loadTenantSettings(vkn: string): Promise<Record<string, any>> {
  let fbSettings: Record<string, any> = {};
  try {
    const fb = getFallbackTable("settings", vkn);
    if (Array.isArray(fb) && fb.length > 0) {
      fbSettings =
        fb.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
        fb[fb.length - 1] ||
        {};
    }
  } catch {
    fbSettings = {};
  }

  let dbSettings: Record<string, any> = {};
  if (isMySqlActive()) {
    try {
      const pool = getPool();
      const [rows]: any = await pool.query("SELECT * FROM settings WHERE vkn = ?", [vkn]);
      if (Array.isArray(rows) && rows.length > 0) {
        dbSettings =
          rows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
          rows[rows.length - 1] ||
          {};
      }
    } catch {
      // fall through to fallbackDb
    }
  }

  const merged: Record<string, any> = { ...fbSettings };
  for (const [k, val] of Object.entries(dbSettings)) {
    if (val !== null && val !== undefined && String(val).trim() !== "") {
      merged[k] = val;
    } else if (!(k in merged)) {
      merged[k] = val;
    }
  }
  return merged;
}

async function resolveInvoiceRelationsFromDb(
  vkn: string,
  invoice: Record<string, any>,
  suppliedCustomer?: Record<string, any>,
  suppliedItems?: Array<Record<string, any>>
): Promise<{ customer: Record<string, any>; items: Array<Record<string, any>> }> {
  let customer = suppliedCustomer && Object.keys(suppliedCustomer).length > 0 ? suppliedCustomer : {};
  let items = Array.isArray(suppliedItems) && suppliedItems.length > 0 ? suppliedItems : [];

  if (!items.length && invoice.items) {
    try {
      const parsed = typeof invoice.items === "string" ? JSON.parse(invoice.items) : invoice.items;
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      // ignore malformed JSON
    }
  }

  if (isMySqlActive()) {
    const pool = getPool();
    if (!items.length && invoice.orderId) {
      try {
        const [orderRows]: any = await pool.query(
          "SELECT items, customerId FROM orders WHERE vkn = ? AND id = ? LIMIT 1",
          [vkn, String(invoice.orderId)]
        );
        if (Array.isArray(orderRows) && orderRows.length > 0) {
          const rawItems = orderRows[0].items;
          const parsed = typeof rawItems === "string" ? JSON.parse(rawItems) : rawItems;
          if (Array.isArray(parsed)) items = parsed;
          if (!customer.taxNumber && orderRows[0].customerId) {
            const [cRows]: any = await pool.query(
              "SELECT * FROM customers WHERE vkn = ? AND id = ? LIMIT 1",
              [vkn, String(orderRows[0].customerId)]
            );
            if (Array.isArray(cRows) && cRows.length > 0) customer = cRows[0];
          }
        }
      } catch {
        // ignore lookup error
      }
    }

    if (!customer.taxNumber && invoice.customerName) {
      try {
        const [cRows]: any = await pool.query(
          "SELECT * FROM customers WHERE vkn = ? AND (name = ? OR companyName = ?) LIMIT 1",
          [vkn, String(invoice.customerName), String(invoice.customerName)]
        );
        if (Array.isArray(cRows) && cRows.length > 0) customer = cRows[0];
      } catch {
        // ignore lookup error
      }
    }
  }

  return { customer, items };
}

async function persistSentInvoiceToDb(
  vkn: string,
  oldInvoiceId: string,
  updatedRecord: Record<string, any>
): Promise<void> {
  if (!isMySqlActive()) return;
  try {
    const pool = getPool();
    const [colRows]: any = await pool.query("SHOW COLUMNS FROM e_invoices");
    const validCols = new Set((colRows || []).map((c: any) => String(c.Field).toLowerCase()));

    const data: Record<string, any> = {};
    for (const [k, v] of Object.entries(updatedRecord)) {
      if (k === "vkn") continue;
      if (!validCols.has(k.toLowerCase())) continue;
      if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
      if (v === undefined) continue;
      if (typeof v === "object" && v !== null) {
        data[k] = JSON.stringify(v);
      } else {
        data[k] = v;
      }
    }

    const keys = Object.keys(data);
    if (keys.length === 0) return;

    const backtick = "`";
    const fields = keys.map((k) => `${backtick}${k}${backtick}`).join(", ");
    const placeholders = keys.map(() => "?").join(", ");
    const updateClause =
      keys
        .filter((k) => k !== "id")
        .map((k) => `${backtick}${k}${backtick} = VALUES(${backtick}${k}${backtick})`)
        .join(", ") || "vkn = VALUES(vkn)";

    await pool.query(
      `INSERT INTO e_invoices (vkn, ${fields}) VALUES (?, ${placeholders}) ON DUPLICATE KEY UPDATE ${updateClause}`,
      [vkn, ...keys.map((k) => data[k])]
    );

    if (oldInvoiceId && String(oldInvoiceId) !== String(updatedRecord.id)) {
      await pool.query("DELETE FROM e_invoices WHERE vkn = ? AND id = ?", [vkn, String(oldInvoiceId)]);
    }
  } catch (err: any) {
    console.error("persistSentInvoiceToDb error:", err?.message || err);
  }
}

export async function listQueueJobs(vkn: string): Promise<{
  jobs: InvoiceQueueJob[];
  stats: {
    total: number;
    pending: number;
    processing: number;
    retryWait: number;
    completed: number;
    failed: number;
  };
}> {
  await ensureQueueTable();
  let jobs: InvoiceQueueJob[] = [];

  if (isMySqlActive()) {
    const pool = getPool();
    const [rows]: any = await pool.query(
      "SELECT id, vkn, invoiceId, orderId, customerName, channel, amount, currency, status, attempts, maxAttempts, lastError, officialDocumentId, officialUuid, nextRetryAt, createdAt, updatedAt FROM e_invoice_queue WHERE vkn = ? ORDER BY createdAt DESC LIMIT 200",
      [vkn]
    );
    jobs = (Array.isArray(rows) ? rows : []).map(sanitizeJobForClient);
  } else {
    jobs = Array.from(memoryQueue.values())
      .filter((j) => j.vkn === vkn)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(sanitizeJobForClient);
  }

  const stats = {
    total: jobs.length,
    pending: jobs.filter((j) => j.status === "pending").length,
    processing: jobs.filter((j) => j.status === "processing").length,
    retryWait: jobs.filter((j) => j.status === "retry_wait").length,
    completed: jobs.filter((j) => j.status === "completed").length,
    failed: jobs.filter((j) => j.status === "failed").length,
  };

  return { jobs, stats };
}

export async function enqueueInvoices(
  vkn: string,
  entries: EnqueueInvoiceInput[]
): Promise<{ enqueued: InvoiceQueueJob[]; skipped: number }> {
  await ensureQueueTable();
  const bounded = entries.slice(0, 100);
  const enqueued: InvoiceQueueJob[] = [];
  let skipped = 0;

  for (const entry of bounded) {
    const inv = entry.invoice || {};
    const invoiceId = String(inv.id || "").trim();
    if (!invoiceId) {
      skipped++;
      continue;
    }

    const maxAttempts = Math.min(5, Math.max(1, Number(entry.maxAttempts) || 3));
    const allowedChannels = new Set(["E-Fatura", "E-Arşiv", "AUTO"]);
    const channel = allowedChannels.has(String(entry.channel || "AUTO"))
      ? (String(entry.channel || "AUTO") as "E-Fatura" | "E-Arşiv" | "AUTO")
      : "AUTO";
    const customerName = String(
      entry.customer?.companyName || entry.customer?.name || inv.customerName || "Müşteri"
    ).slice(0, 250);
    const amount = Number(inv.total ?? inv.amount ?? 0) || 0;
    const currency = String(inv.currency || "TRY").slice(0, 10);
    const orderId = inv.orderId ? String(inv.orderId).slice(0, 100) : "";

    // Strip any accidental credential fields & bound line items; credentials are always resolved server-side per tenant
    const stripSecrets = (obj: Record<string, any>) => {
      const cleaned: Record<string, any> = {};
      for (const [k, v] of Object.entries(obj || {})) {
        if (/password|apikey|secret|token/i.test(k)) continue;
        cleaned[k] = v;
      }
      return cleaned;
    };

    const safePayload = JSON.stringify({
      invoice: stripSecrets(inv),
      customer: stripSecrets(entry.customer || {}),
      items: Array.isArray(entry.items) ? entry.items.slice(0, 500) : [],
      channel,
      autoDetectChannel: entry.autoDetectChannel !== false,
    });

    const jobId = `EIQ-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const nowIso = new Date().toISOString();

    if (isMySqlActive()) {
      const pool = getPool();
      const [existing]: any = await pool.query(
        "SELECT id FROM e_invoice_queue WHERE vkn = ? AND invoiceId = ? AND status IN ('pending', 'processing', 'retry_wait') LIMIT 1",
        [vkn, invoiceId]
      );
      if (Array.isArray(existing) && existing.length > 0) {
        skipped++;
        continue;
      }

      await pool.query(
        `INSERT INTO e_invoice_queue
          (id, vkn, invoiceId, orderId, customerName, channel, amount, currency, status, attempts, maxAttempts, payloadJson, nextRetryAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, NULL)`,
        [jobId, vkn, invoiceId, orderId, customerName, channel, amount, currency, maxAttempts, safePayload]
      );

      enqueued.push({
        id: jobId,
        vkn,
        invoiceId,
        orderId,
        customerName,
        channel,
        amount,
        currency,
        status: "pending",
        attempts: 0,
        maxAttempts,
        lastError: null,
        officialDocumentId: null,
        officialUuid: null,
        nextRetryAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else {
      const alreadyActive = Array.from(memoryQueue.values()).some(
        (j) =>
          j.vkn === vkn &&
          j.invoiceId === invoiceId &&
          (j.status === "pending" || j.status === "processing" || j.status === "retry_wait")
      );
      if (alreadyActive) {
        skipped++;
        continue;
      }

      const job: InvoiceQueueJob & { payloadJson: string } = {
        id: jobId,
        vkn,
        invoiceId,
        orderId,
        customerName,
        channel,
        amount,
        currency,
        status: "pending",
        attempts: 0,
        maxAttempts,
        lastError: null,
        officialDocumentId: null,
        officialUuid: null,
        nextRetryAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        payloadJson: safePayload,
      };
      memoryQueue.set(jobId, job);
      enqueued.push(sanitizeJobForClient(job));
    }
  }

  return { enqueued, skipped };
}

export async function enqueueAllDraftsForTenant(vkn: string): Promise<{ enqueued: InvoiceQueueJob[]; skipped: number }> {
  await ensureQueueTable();
  let drafts: any[] = [];

  if (isMySqlActive()) {
    const pool = getPool();
    const [rows]: any = await pool.query(
      "SELECT * FROM e_invoices WHERE vkn = ? AND status = 'Taslak' AND (type IS NULL OR type != 'Gelen Fatura') ORDER BY date ASC LIMIT 100",
      [vkn]
    );
    drafts = Array.isArray(rows) ? rows : [];
  } else {
    const fb = getFallbackTable("e_invoices", vkn);
    drafts = (Array.isArray(fb) ? fb : []).filter(
      (inv: any) => inv.status === "Taslak" && inv.type !== "Gelen Fatura"
    );
  }

  if (drafts.length === 0) return { enqueued: [], skipped: 0 };

  return enqueueInvoices(
    vkn,
    drafts.map((inv) => ({
      invoice: inv,
      autoDetectChannel: true,
      maxAttempts: 3,
    }))
  );
}

export async function retryFailedJobs(vkn: string, jobId?: string): Promise<number> {
  await ensureQueueTable();
  if (isMySqlActive()) {
    const pool = getPool();
    if (jobId) {
      const [res]: any = await pool.query(
        "UPDATE e_invoice_queue SET status = 'pending', attempts = 0, nextRetryAt = NULL, lastError = NULL WHERE vkn = ? AND id = ? AND status IN ('failed', 'retry_wait')",
        [vkn, jobId]
      );
      return Number(res?.affectedRows) || 0;
    }
    const [res]: any = await pool.query(
      "UPDATE e_invoice_queue SET status = 'pending', attempts = 0, nextRetryAt = NULL, lastError = NULL WHERE vkn = ? AND status IN ('failed', 'retry_wait')",
      [vkn]
    );
    return Number(res?.affectedRows) || 0;
  }

  let count = 0;
  for (const job of memoryQueue.values()) {
    if (job.vkn !== vkn) continue;
    if (jobId && job.id !== jobId) continue;
    if (job.status === "failed" || job.status === "retry_wait") {
      job.status = "pending";
      job.attempts = 0;
      job.nextRetryAt = null;
      job.lastError = null;
      job.updatedAt = new Date().toISOString();
      count++;
    }
  }
  return count;
}

export async function removeQueueJob(vkn: string, jobId: string): Promise<boolean> {
  await ensureQueueTable();
  if (isMySqlActive()) {
    const pool = getPool();
    const [res]: any = await pool.query(
      "DELETE FROM e_invoice_queue WHERE vkn = ? AND id = ? AND status != 'processing'",
      [vkn, jobId]
    );
    return (Number(res?.affectedRows) || 0) > 0;
  }

  const job = memoryQueue.get(jobId);
  if (job && job.vkn === vkn && job.status !== "processing") {
    memoryQueue.delete(jobId);
    return true;
  }
  return false;
}

export async function clearCompletedJobs(vkn: string): Promise<number> {
  await ensureQueueTable();
  if (isMySqlActive()) {
    const pool = getPool();
    const [res]: any = await pool.query(
      "DELETE FROM e_invoice_queue WHERE vkn = ? AND status IN ('completed', 'cancelled')",
      [vkn]
    );
    return Number(res?.affectedRows) || 0;
  }

  let count = 0;
  for (const [id, job] of memoryQueue.entries()) {
    if (job.vkn === vkn && (job.status === "completed" || job.status === "cancelled")) {
      memoryQueue.delete(id);
      count++;
    }
  }
  return count;
}

async function executeSingleQueueJob(jobRow: any): Promise<{ ok: boolean; error?: string }> {
  const vkn = String(jobRow.vkn);
  const jobId = String(jobRow.id);
  const nextAttempt = (Number(jobRow.attempts) || 0) + 1;
  const maxAttempts = Math.min(5, Math.max(1, Number(jobRow.maxAttempts) || 3));

  const markFailure = async (errMsg: string) => {
    const safeErr = String(errMsg || "Bilinmeyen gönderim hatası").slice(0, 1000);
    const shouldRetry = nextAttempt < maxAttempts;
    // Exponential backoff: 30s -> 120s -> 300s
    const delaySec = nextAttempt === 1 ? 30 : nextAttempt === 2 ? 120 : 300;
    const retryDate = new Date(Date.now() + delaySec * 1000);
    const nextStatus: QueueJobStatus = shouldRetry ? "retry_wait" : "failed";

    if (isMySqlActive()) {
      const pool = getPool();
      await pool.query(
        "UPDATE e_invoice_queue SET status = ?, attempts = ?, lastError = ?, nextRetryAt = ? WHERE id = ? AND vkn = ?",
        [nextStatus, nextAttempt, safeErr, shouldRetry ? toMysqlDatetime(retryDate) : null, jobId, vkn]
      );
    } else {
      const m = memoryQueue.get(jobId);
      if (m) {
        m.status = nextStatus;
        m.attempts = nextAttempt;
        m.lastError = safeErr;
        m.nextRetryAt = shouldRetry ? retryDate.toISOString() : null;
        m.updatedAt = new Date().toISOString();
      }
    }
    return { ok: false, error: safeErr };
  };

  try {
    const settings = await loadTenantSettings(vkn);
    const creds: KolayCredentials = {
      username: String(settings.efatura_username || "").trim(),
      password: String(settings.efatura_password || "").trim(),
      apiKey: String(settings.efatura_apikey || "").trim(),
    };

    if (!creds.username || !creds.password) {
      return await markFailure("Esila Efatura kullanıcı adı/şifresi ayarlanmamış.");
    }

    let payload: any = {};
    try {
      payload = typeof jobRow.payloadJson === "string" ? JSON.parse(jobRow.payloadJson) : jobRow.payloadJson || {};
    } catch {
      payload = {};
    }

    const invoice = payload.invoice || { id: jobRow.invoiceId, customerName: jobRow.customerName, amount: jobRow.amount };
    const { customer, items } = await resolveInvoiceRelationsFromDb(vkn, invoice, payload.customer, payload.items);

    const customerTaxNumber = String(customer.taxNumber || customer.tcNo || invoice.customerTaxNumber || "").replace(/\D/g, "");
    let channel: "E-Fatura" | "E-Arşiv" =
      payload.channel === "E-Fatura" || invoice.type === "E-Fatura" || invoice.type === "e-Fatura"
        ? "E-Fatura"
        : "E-Arşiv";
    let destinationUrn = String(invoice.destinationUrn || customer.pkAlias || "").trim();

    if ((payload.autoDetectChannel !== false || (channel === "E-Fatura" && !destinationUrn)) && (customerTaxNumber.length === 10 || customerTaxNumber.length === 11)) {
      const tp = await checkTaxpayerOnKolay(creds, customerTaxNumber);
      if (tp.success) {
        if (payload.autoDetectChannel !== false) {
          channel = tp.isEFaturaUser ? "E-Fatura" : "E-Arşiv";
        }
        if (channel === "E-Fatura" && !destinationUrn && tp.defaultPkAlias) {
          destinationUrn = tp.defaultPkAlias;
        }
      }
    }

    const isEArchive = channel === "E-Arşiv";
    let sourceUrn = String(invoice.sourceUrn || settings.efatura_gb_alias || "").trim();
    if (!isEArchive && !sourceUrn) {
      const ownAliases = await fetchOwnAliasesFromKolay(creds, String(settings.taxNumber || vkn || "").replace(/\D/g, ""));
      if (ownAliases.success && ownAliases.defaultGbAlias) {
        sourceUrn = ownAliases.defaultGbAlias;
        try {
          if (isMysqlConnected()) {
            const pool = getPool();
            const pkToSave = String(settings.efatura_pk_alias || ownAliases.defaultPkAlias || "").trim();
            await pool.query(
              "UPDATE settings SET efatura_gb_alias = ?, efatura_pk_alias = COALESCE(NULLIF(efatura_pk_alias, ''), ?) WHERE vkn = ?",
              [sourceUrn, pkToSave, vkn]
            );
          }
          const fbRow = getFallbackTable("settings", vkn)[0];
          updateFallbackRow("settings", String(fbRow?.id || 1), vkn, {
            ...(fbRow || {}),
            efatura_gb_alias: sourceUrn,
            efatura_pk_alias: String(fbRow?.efatura_pk_alias || ownAliases.defaultPkAlias || "").trim(),
            vkn,
          });
        } catch {
          // ignore settings cache persistence errors
        }
      }
    }
    const autoNumber = settings.efatura_auto_number !== false;
    const supplierVknForWs = String(settings.taxNumber || vkn || "").replace(/\D/g, "");
    let prefix = String(
      invoice.documentNoPrefix ||
        (isEArchive ? settings.prefix_earsiv : settings.prefix_efatura) ||
        ""
    ).trim();
    if (!prefix) {
      const fetched = await fetchPrefixesFromKolay(creds, supplierVknForWs);
      if (fetched.success) {
        prefix = (isEArchive ? fetched.defaultEarsivPrefix : fetched.defaultEfaturaPrefix) || "";
      }
    }
    if (!prefix) {
      prefix = isEArchive ? "EAR" : "ESL";
    }

    let xmlContent = String(invoice.xmlContent || "").trim();
    let documentUUID = String(invoice.uuid || invoice.documentUUID || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(documentUUID)) {
      documentUUID = generateUuidV4();
    }
    const rawDate = invoice.date ? new Date(invoice.date) : new Date();
    const issueDate = !isNaN(rawDate.getTime()) ? rawDate.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);

    const rawInvoiceCurrency = normalizeCurrencyCode(invoice.currency);
    const existingOriginalCurrency = invoice.originalCurrency
      ? normalizeCurrencyCode(invoice.originalCurrency)
      : "";
    const resolvedProfileId = isEArchive
      ? "EARSIVFATURA"
      : (invoice.scenario && invoice.scenario !== "EARSIVFATURA" ? invoice.scenario : "TICARIFATURA");
    const isExportScenario = String(resolvedProfileId).toUpperCase() === "IHRACAT";
    const shouldConvertForeignToTry =
      rawInvoiceCurrency !== "TRY" &&
      !isExportScenario &&
      invoice.convertToTry !== false;

    const resolvedCurrency = shouldConvertForeignToTry ? "TRY" : rawInvoiceCurrency;
    const resolvedOriginalCurrency = shouldConvertForeignToTry
      ? rawInvoiceCurrency
      : (existingOriginalCurrency && existingOriginalCurrency !== "TRY" ? existingOriginalCurrency : "");
    let resolvedOriginalTotal = Number(invoice.originalTotal || 0);
    let resolvedExchangeRate =
      rawInvoiceCurrency === "TRY" && !resolvedOriginalCurrency
        ? 1
        : Number(invoice.exchangeRate) || 0;
    let exchangeRateDate = String(invoice.exchangeRateDate || issueDate);

    if (rawInvoiceCurrency !== "TRY" && (!(resolvedExchangeRate > 0) || resolvedExchangeRate === 1)) {
      const tcmb = await getTcmbRateForCurrency(rawInvoiceCurrency, issueDate);
      if (tcmb.success && tcmb.rate > 0) {
        resolvedExchangeRate = tcmb.rate;
        exchangeRateDate = tcmb.date || issueDate;
      } else if (shouldConvertForeignToTry) {
        return await markFailure(`TCMB ${rawInvoiceCurrency} döviz kuru çekilemediği için fatura TL'ye çevrilemedi.`);
      } else if (!(resolvedExchangeRate > 0)) {
        resolvedExchangeRate = 1;
      }
    }

    let builtSubTotal: number | undefined;
    let builtTaxTotal: number | undefined;
    let builtPayableAmount: number | undefined;
    let convertedItemsForPersist: any[] | undefined;
    let appendedTcmbNote = "";

    if (!xmlContent.includes("<Invoice")) {
      const fallbackZeroTax =
        invoice.taxTotal !== undefined &&
        invoice.taxTotal !== null &&
        Number.isFinite(Number(invoice.taxTotal)) &&
        Number(invoice.taxTotal) === 0;

      const rateMultiplier = shouldConvertForeignToTry ? resolvedExchangeRate : 1;
      if (shouldConvertForeignToTry && !(resolvedOriginalTotal > 0)) {
        const origFallback = Number(invoice.total || invoice.amount || 0);
        if (origFallback > 0) {
          resolvedOriginalTotal = Math.round((origFallback + Number.EPSILON) * 100) / 100;
        }
      }

      const normalizedLines =
        items.length > 0
          ? items.map((it: any) => {
              const rawPrice = Number(it.price ?? it.unitPrice ?? 0);
              const convPrice = Math.round(((rawPrice * rateMultiplier) + Number.EPSILON) * 10000) / 10000;
              return {
                name: String(it.productName || it.name || "Ürün / Hizmet"),
                code: String(it.code || it.sku || ""),
                quantity: Number(it.quantity) || 1,
                unit: String(it.unit || "Adet"),
                unitPrice: convPrice,
                taxRate: Number.isFinite(Number(it.taxRate)) ? Number(it.taxRate) : (fallbackZeroTax ? 0 : 20),
                discountRate: Number(it.discount ?? it.discountRate) || 0,
                exceptionCode: it.exceptionCode || invoice.exceptionCode,
              };
            })
          : [
              {
                name: "Muhtelif Ürün / Hizmet Satışı",
                quantity: 1,
                unit: "Adet",
                unitPrice: Math.round(((Number(invoice.total || invoice.amount || 0) * rateMultiplier) + Number.EPSILON) * 100) / 100,
                taxRate: fallbackZeroTax ? 0 : 20,
                exceptionCode: invoice.exceptionCode,
              },
            ];

      if (shouldConvertForeignToTry && items.length > 0) {
        convertedItemsForPersist = items.map((it: any) => {
          const rawPrice = Number(it.price ?? it.unitPrice ?? 0);
          const convPrice = Math.round(((rawPrice * rateMultiplier) + Number.EPSILON) * 10000) / 10000;
          const rawNet = it.netPrice !== undefined && it.netPrice !== null ? Number(it.netPrice) : undefined;
          const convNet = rawNet !== undefined
            ? Math.round(((rawNet * rateMultiplier) + Number.EPSILON) * 10000) / 10000
            : undefined;
          return {
            ...it,
            price: convPrice,
            ...(it.unitPrice !== undefined ? { unitPrice: convPrice } : {}),
            ...(convNet !== undefined ? { netPrice: convNet } : {}),
          };
        });
      }

      const rawNotes = [invoice.note, invoice.notes, settings.invoiceTemplate_notes].filter(Boolean);
      const dedupedNotes = Array.from(new Set(rawNotes.map((n) => String(n).trim()).filter(Boolean)));

      const built = buildUblTrInvoiceXml({
        uuid: documentUUID,
        documentId: autoNumber ? "" : String(invoice.id || ""),
        issueDate,
        profileId: resolvedProfileId,
        invoiceTypeCode: invoice.invoiceType || (invoice.exceptionCode ? "ISTISNA" : "SATIS"),
        currency: resolvedCurrency,
        exchangeRate: resolvedExchangeRate,
        originalCurrency: resolvedOriginalCurrency || undefined,
        originalTotal: resolvedOriginalTotal > 0 ? resolvedOriginalTotal : undefined,
        exchangeRateDate,
        notes: dedupedNotes,
        orderId: invoice.orderId,
        ...extractUblTypeFieldsFromInvoice(invoice),
        pricesIncludeTax: true,
        isEArchive,
        supplier: {
          name: settings.companyName || "Firma",
          taxNumber: String(settings.taxNumber || vkn || "1111111111"),
          taxOffice: settings.taxOffice || "Vergi Dairesi",
          address: settings.address || "Merkez",
          city: settings.city || "İstanbul",
          district: settings.district || "Merkez",
          phone: settings.phone || "",
          email: settings.email || "",
          website: settings.website || "",
        },
        customer: {
          name: customer.companyName || customer.name || invoice.customerName || "Müşteri",
          taxNumber: customerTaxNumber || "11111111111",
          taxOffice: customer.taxOffice || "",
          address: customer.address || "Merkez",
          city: customer.city || "İstanbul",
          district: customer.district || "Merkez",
          phone: customer.phone || "",
          email: customer.email || "",
        },
        lines: normalizedLines,
      });

      xmlContent = built.xml;
      documentUUID = built.uuid;
      builtSubTotal = built.subTotal;
      builtTaxTotal = built.taxTotal;
      builtPayableAmount = built.payableAmount;

      if (resolvedOriginalCurrency && resolvedOriginalCurrency !== "TRY" && resolvedExchangeRate > 0) {
        const rateTr = resolvedExchangeRate.toLocaleString("tr-TR", {
          minimumFractionDigits: 4,
          maximumFractionDigits: 4,
        });
        const dm = String(exchangeRateDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        const dateTr = dm ? `${dm[3]}.${dm[2]}.${dm[1]}` : String(exchangeRateDate || "");
        const origPart = resolvedOriginalTotal > 0
          ? ` | Orijinal Satış Tutarı: ${resolvedOriginalTotal.toLocaleString("tr-TR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} ${resolvedOriginalCurrency} (TL Karşılığı: ${built.payableAmount.toLocaleString("tr-TR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} TL)`
          : "";
        appendedTcmbNote = `TCMB Döviz Kuru${dateTr ? ` (${dateTr})` : ""}: 1 ${resolvedOriginalCurrency} = ${rateTr} TL${origPart}`;
      }
    }

    const existingNoteText = String(invoice.notes || invoice.note || "").trim();
    const finalNoteText =
      appendedTcmbNote && !/TCMB\s+Döviz\s+Kuru/i.test(existingNoteText)
        ? (existingNoteText ? `${existingNoteText} | ${appendedTcmbNote}` : appendedTcmbNote)
        : existingNoteText;

    let sendRes = await sendDocumentToKolay(creds, {
      channel,
      documentUUID,
      xmlContent,
      sourceUrn,
      destinationUrn: isEArchive ? String(customer.email || destinationUrn || "") : destinationUrn,
      documentNoPrefix: prefix,
      localId: String(invoice.id || documentUUID),
      documentId: autoNumber ? "" : String(invoice.id || ""),
      documentDate: issueDate,
      note: finalNoteText,
      autoGenerateNumber: autoNumber,
      saveAsDraft: false,
    });

    if (!sendRes.success) {
      const errText = `${sendRes.explanation || ""} ${sendRes.cause || ""}`.toUpperCase();
      if (
        errText.includes("ÖN EK") ||
        errText.includes("ON EK") ||
        errText.includes("PREFIX") ||
        errText.includes("SERİ") ||
        errText.includes("SERI")
      ) {
        const fetched = await fetchPrefixesFromKolay(creds, supplierVknForWs);
        const portalPrefix = isEArchive ? fetched.defaultEarsivPrefix : fetched.defaultEfaturaPrefix;
        if (fetched.success && portalPrefix && portalPrefix.toUpperCase() !== prefix.slice(0, 3).toUpperCase()) {
          prefix = portalPrefix;
          try {
            if (isMysqlConnected()) {
              const pool = getPool();
              const col = isEArchive ? "prefix_earsiv" : "prefix_efatura";
              await pool.query(`UPDATE settings SET \`${col}\` = ? WHERE vkn = ?`, [prefix, vkn]);
            }
            const fbRow = getFallbackTable("settings", vkn)[0];
            updateFallbackRow("settings", String(fbRow?.id || 1), vkn, {
              ...(fbRow || {}),
              ...(isEArchive ? { prefix_earsiv: prefix } : { prefix_efatura: prefix }),
              vkn,
            });
          } catch {}
          sendRes = await sendDocumentToKolay(creds, {
            channel,
            documentUUID,
            xmlContent,
            sourceUrn,
            destinationUrn: isEArchive ? String(customer.email || destinationUrn || "") : destinationUrn,
            documentNoPrefix: prefix,
            localId: String(invoice.id || documentUUID),
            documentId: autoNumber ? "" : String(invoice.id || ""),
            documentDate: issueDate,
            note: finalNoteText,
            autoGenerateNumber: autoNumber,
            saveAsDraft: false,
          });
        }
      }
    }

    if (!sendRes.success) {
      const msg = sendRes.cause ? `${sendRes.explanation} (${sendRes.cause})` : sendRes.explanation;
      return await markFailure(msg || "Esila Efatura gönderim hatası");
    }

    const officialId = sendRes.documentID || String(invoice.id);
    const officialUuid = sendRes.documentUUID || documentUUID;
    const resolvedType = channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";

    await persistSentInvoiceToDb(vkn, String(invoice.id), {
      ...invoice,
      id: officialId,
      uuid: officialUuid,
      type: resolvedType,
      scenario: resolvedProfileId,
      currency: resolvedCurrency,
      exchangeRate: resolvedExchangeRate,
      ...(resolvedOriginalCurrency ? { originalCurrency: resolvedOriginalCurrency } : {}),
      ...(resolvedOriginalTotal > 0 ? { originalTotal: resolvedOriginalTotal } : {}),
      ...(exchangeRateDate ? { exchangeRateDate } : {}),
      ...(shouldConvertForeignToTry && builtPayableAmount !== undefined
        ? {
            amount: builtPayableAmount,
            total: builtPayableAmount,
            subTotal: builtSubTotal,
            taxTotal: builtTaxTotal,
            ...(convertedItemsForPersist ? { items: convertedItemsForPersist } : {}),
          }
        : {}),
      note: finalNoteText,
      notes: finalNoteText,
      status: "Gönderildi",
      xmlContent,
      destinationUrn,
      gibStatusCode: sendRes.code || "0",
      gibStatusExplanation: sendRes.explanation || "Otomatik kuyruk ile Esila Efatura'ya gönderildi.",
    });

    if (isMySqlActive()) {
      const pool = getPool();
      await pool.query(
        "UPDATE e_invoice_queue SET status = 'completed', channel = ?, attempts = ?, lastError = NULL, officialDocumentId = ?, officialUuid = ?, nextRetryAt = NULL WHERE id = ? AND vkn = ?",
        [resolvedType, nextAttempt, officialId, officialUuid, jobId, vkn]
      );
    } else {
      const m = memoryQueue.get(jobId);
      if (m) {
        m.status = "completed";
        m.channel = resolvedType;
        m.attempts = nextAttempt;
        m.lastError = null;
        m.officialDocumentId = officialId;
        m.officialUuid = officialUuid;
        m.nextRetryAt = null;
        m.updatedAt = new Date().toISOString();
      }
    }

    return { ok: true };
  } catch (err: any) {
    return await markFailure(err?.message || String(err));
  }
}

export async function processDueQueueJobs(
  filterVkn?: string,
  maxBatch = 10
): Promise<{ processed: number; succeeded: number; failed: number }> {
  if (workerRunning) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }
  workerRunning = true;
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  try {
    await ensureQueueTable();

    // Recover any stale 'processing' jobs left behind by an interrupted process (> 5 min)
    if (isMySqlActive()) {
      try {
        const pool = getPool();
        await pool.query(
          "UPDATE e_invoice_queue SET status = 'retry_wait', nextRetryAt = NOW() WHERE status = 'processing' AND updatedAt < DATE_SUB(NOW(), INTERVAL 5 MINUTE)"
        );
      } catch {
        // non-fatal
      }
    }

    // Auto-enqueue drafts for tenants with efatura_auto_queue enabled
    if (isMySqlActive()) {
      try {
        const pool = getPool();
        const [autoTenants]: any = filterVkn
          ? await pool.query(
              "SELECT vkn FROM settings WHERE vkn = ? AND efatura_auto_queue = 1 AND efatura_username IS NOT NULL AND efatura_username != ''",
              [filterVkn]
            )
          : await pool.query(
              "SELECT vkn FROM settings WHERE efatura_auto_queue = 1 AND efatura_username IS NOT NULL AND efatura_username != ''"
            );
        for (const row of Array.isArray(autoTenants) ? autoTenants : []) {
          if (row.vkn) {
            await enqueueAllDraftsForTenant(String(row.vkn));
          }
        }
      } catch {
        // column may not exist yet before first migration finishes
      }
    }

    let dueJobs: any[] = [];
    if (isMySqlActive()) {
      const pool = getPool();
      const [rows]: any = filterVkn
        ? await pool.query(
            `SELECT * FROM e_invoice_queue
             WHERE vkn = ? AND (status = 'pending' OR (status = 'retry_wait' AND (nextRetryAt IS NULL OR nextRetryAt <= NOW())))
             ORDER BY createdAt ASC LIMIT ?`,
            [filterVkn, Math.min(25, Math.max(1, maxBatch))]
          )
        : await pool.query(
            `SELECT * FROM e_invoice_queue
             WHERE status = 'pending' OR (status = 'retry_wait' AND (nextRetryAt IS NULL OR nextRetryAt <= NOW()))
             ORDER BY createdAt ASC LIMIT ?`,
            [Math.min(25, Math.max(1, maxBatch))]
          );
      dueJobs = Array.isArray(rows) ? rows : [];
    } else {
      const now = Date.now();
      dueJobs = Array.from(memoryQueue.values())
        .filter((j) => {
          if (filterVkn && j.vkn !== filterVkn) return false;
          if (j.status === "pending") return true;
          if (j.status === "retry_wait") {
            return !j.nextRetryAt || new Date(j.nextRetryAt).getTime() <= now;
          }
          return false;
        })
        .slice(0, maxBatch);
    }

    for (const job of dueJobs) {
      // Atomic claim to prevent duplicate execution
      if (isMySqlActive()) {
        const pool = getPool();
        const [claim]: any = await pool.query(
          "UPDATE e_invoice_queue SET status = 'processing' WHERE id = ? AND vkn = ? AND status IN ('pending', 'retry_wait')",
          [job.id, job.vkn]
        );
        if (!claim?.affectedRows) continue;
      } else {
        const m = memoryQueue.get(job.id);
        if (!m || (m.status !== "pending" && m.status !== "retry_wait")) continue;
        m.status = "processing";
        m.updatedAt = new Date().toISOString();
      }

      const res = await executeSingleQueueJob(job);
      processed++;
      if (res.ok) succeeded++;
      else failed++;
    }
  } finally {
    workerRunning = false;
  }

  return { processed, succeeded, failed };
}

export function startInvoiceQueueWorker(intervalMs = 15000): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    processDueQueueJobs(undefined, 10).catch((err) => {
      console.warn("Invoice queue worker tick error:", err?.message || err);
    });
  }, intervalMs);
  if (typeof workerTimer.unref === "function") {
    workerTimer.unref();
  }
}
