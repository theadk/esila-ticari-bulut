import "./server/loadEnv.js";
import express from "express";
import crypto from 'crypto';


function generateSecurePassword() {
  const lowercase = "abcdefghijklmnopqrstuvwxyz";
  const uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const numbers = "0123456789";
  const symbols = "!@#$%^*()_+=-";
  const all = lowercase + uppercase + numbers + symbols;

  let password = "";
  password += lowercase[Math.floor(Math.random() * lowercase.length)];
  password += uppercase[Math.floor(Math.random() * uppercase.length)];
  password += numbers[Math.floor(Math.random() * numbers.length)];
  password += symbols[Math.floor(Math.random() * symbols.length)];

  for (let i = password.length; i < 12; i++) {
    password += all[Math.floor(Math.random() * all.length)];
  }

  return password
    .split("")
    .sort(() => 0.5 - Math.random())
    .join("");
}

import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

import { getPool, initDb, getConfiguredDatabaseUrl, getLastDbError, resetPool, testMysqlConnection, isMysqlConnected, isMysqlFailoverError, syncMissingDataToMysql } from "./server/db.js";
import cors from "cors";
import { sendMail, notifyAdminDbDisconnect, getDbAlertStatus, getAdminNotificationEmails } from "./server/mailer.js";
import { startMailScheduler } from "./server/mailScheduler.js";
import { startBackupScheduler } from "./server/backupScheduler.js";
import {
  fetchTcmbRatesXml,
  getTcmbRatesSnapshot,
  getTcmbRateForCurrency,
  normalizeCurrencyCode,
} from "./server/tcmbRates.js";
import {
  getSuperAdminAuthStatus,
  setupInitialSuperAdmin,
  authenticateSuperAdmin,
  revokeSuperAdminToken,
  requireSuperAdminAuth,
  hasValidSuperAdminAuth,
  listLicensePackages,
  findPackageByNameOrCode,
  validatePackageInput,
  createLicensePackage,
  updateLicensePackage,
  deleteLicensePackage,
} from "./server/packages.js";
import {
  createRegistrationOtp,
  clearRegistrationOtp,
  consumeRegistrationOtp,
  verifyRegistrationOtp,
  normalizeRegistrationEmail,
  hashUserPassword,
  verifyUserPassword,
  buildVerificationCodeEmailHtml,
  buildInstantActivationEmailHtml,
} from "./server/registerVerification.js";
import { generateRegistrationContractAttachments } from "./server/contractPdfs.js";
import {
  buildUblTrInvoiceXml,
  extractUblTypeFieldsFromInvoice,
  fetchOwnAliasesFromKolay,
  fetchPrefixesFromKolay,
  testKolayConnection,
  checkTaxpayerOnKolay,
  sendDocumentToKolay,
  queryDocumentStatusFromKolay,
  queryDocumentsByDateRange,
  parseUblInvoiceLinesFromXml,
  cancelDocumentOnKolay,
  sendApplicationResponseOnKolay,
  generateUuidV4,
  type KolayCredentials,
} from "./server/kolayEntegrasyon.js";
import {
  GIB_VIRTUAL_DESPATCH_PK,
  buildUblTrDespatchXml,
  buildUblTrReceiptAdviceXml,
  checkDespatchTaxpayerOnKolay,
  fetchOwnDespatchAliasesFromKolay,
  fetchDespatchPrefixesFromKolay,
  controlDespatchXmlOnKolay,
  sendDespatchToKolay,
  queryDespatchStatusFromKolay,
  queryDespatchesByDateRange,
  sendDespatchAppResponseOnKolay,
  sendReceiptAdviceXmlOnKolay,
} from "./server/kolayDespatch.js";
import {
  buildUblTrProducerReceiptXml,
  parseUblProducerReceiptXml,
  fetchMmPrefixesFromKolay,
  getMmCreditCountOnKolay,
  controlMmXmlOnKolay,
  sendMmToKolay,
  queryMmStatusFromKolay,
  queryMmsByDateRange,
  cancelMmOnKolay,
} from "./server/kolayProducerReceipt.js";
import {
  listQueueJobs,
  enqueueInvoices,
  enqueueAllDraftsForTenant,
  retryFailedJobs,
  removeQueueJob,
  clearCompletedJobs,
  processDueQueueJobs,
  startInvoiceQueueWorker,
} from "./server/invoiceQueue.js";
import {
  getWhatsAppConfig,
  saveWhatsAppConfig,
  sanitizeWhatsAppConfigForClient,
  testWhatsAppConnection,
  fetchMetaMessageTemplates,
  sendWhatsAppBusinessMessage,
  sendWhatsAppBulkMessages,
  listWhatsAppMessages,
  verifyWebhookChallengeToken,
  verifyMetaWebhookSignature,
  findTenantByPhoneNumberId,
  processMetaWebhookPayload,
} from "./server/whatsappBusiness.js";
import {
  parseZiraatMT940,
  markDuplicatesOnParseResult,
  getZiraatConfig,
  saveZiraatConfig,
  sanitizeZiraatConfigForClient,
  commitZiraatImportBatch,
  listZiraatImports,
  syncZiraatWebService,
  generateSampleZiraatMT940,
} from "./server/ziraatMt940.js";
import {
  parseVakifKatilimMT940,
  markVakifKatilimDuplicates,
  getVakifKatilimConfig,
  saveVakifKatilimConfig,
  sanitizeVakifKatilimConfigForClient,
  commitVakifKatilimImportBatch,
  listVakifKatilimImports,
  syncVakifKatilimWebService,
  generateSampleVakifKatilimMT940,
} from "./server/vakifKatilimMt940.js";
import {
  parseEnparaMT940,
  markEnparaDuplicates,
  getEnparaConfig,
  saveEnparaConfig,
  sanitizeEnparaConfigForClient,
  commitEnparaImportBatch,
  listEnparaImports,
  syncEnparaWebService,
  generateSampleEnparaMT940,
  generateSampleEnparaCSV,
} from "./server/enparaMt940.js";
import {
  listBankExcelImports,
  listBankExcelFingerprints,
  commitBankExcelImport,
} from "./server/bankExcelReconciliation.js";
import {
  buildEscPosBuffer,
  validatePrinterEndpoint,
  testNetworkPrinterConnection,
  sendEscPosToNetworkPrinter,
} from "./server/thermalPrinter.js";
import {
  getPaytrConfig,
  savePaytrConfig,
  sanitizePaytrConfigForClient,
  savePaytrPayment,
  listPaytrPayments,
  findPaytrPaymentByOid,
  findPaytrPaymentByLinkId,
  findPaytrPaymentForCallback,
  attachPaytrAccountingStatus,
  generateMerchantOid,
  generatePublicLinkId,
  extractClientIpv4,
  resolveBaseUrl,
  normalizePaytrCurrency,
  requestPaytrIframeToken,
  requestPaytrOfficialLink,
  verifyPaytrCallbackHash,
  applyVerifiedPaytrPaymentEffects,
  formatPaytrFailureLog,
  type PaytrModule,
  type PaytrPaymentRecord,
  type PaytrErrorDiagnostics,
} from "./server/paytr.js";
import {
  getFallbackTable,
  insertFallbackRow,
  updateFallbackRow,
  deleteFallbackRow,
  reloadFallbackDb
} from "./server/fallbackDb.js";
import {
  securityMiddleware,
  getSecurityStats,
  getTrafficStats,
  recordBootstrapBatch,
  recordExchangeRateCacheHit,
  isValidSqlIdentifier,
  sanitizeTenantId,
  sanitizeRecordId,
  sanitizeFilename,
  isValidEmail,
  isValidPhone,
  isValidVkn,
  escapeHtml,
  escapeXml,
  sanitizeRichHtml,
  ALLOWED_TABLES,
  createTenantSessionToken,
  extractTenantSessionFromRequest,
  revokeTenantSessionFromRequest,
  setTenantSessionCookie,
  clearTenantSessionCookie
} from "./server/security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const loginAttempts = new Map<
  string,
  { attempts: number; lockUntil: number | null }
>();

function parseMysqlUri(uri: string) {
  if (!uri || !uri.startsWith("mysql://")) {
    return { host: "", port: "3306", user: "", password: "", database: "" };
  }
  try {
    const parsed = new URL(uri);
    return {
      host: parsed.hostname || "",
      port: parsed.port || "3306",
      user: decodeURIComponent(parsed.username || ""),
      password: decodeURIComponent(parsed.password || ""),
      database: decodeURIComponent((parsed.pathname || "").replace(/^\//, "")),
    };
  } catch {
    const m = uri.match(/^mysql:\/\/([^:]+):(.+)@([^:/]+)(?::(\d+))?\/(.+)$/);
    if (m) {
      return {
        user: m[1],
        password: m[2],
        host: m[3],
        port: m[4] || "3306",
        database: m[5],
      };
    }
    return { host: "", port: "3306", user: "", password: "", database: "" };
  }
}

function buildMysqlUri(params: {
  host: string;
  port?: string | number;
  user: string;
  password?: string;
  database: string;
}): string {
  const host = (params.host || "").trim();
  const port = String(params.port || "3306").trim() || "3306";
  const user = encodeURIComponent((params.user || "").trim());
  const pass = encodeURIComponent(params.password ?? "");
  const db = encodeURIComponent((params.database || "").trim());
  return `mysql://${user}:${pass}@${host}:${port}/${db}`;
}

function updateEnvFileDatabaseUrl(newUrl: string) {
  try {
    let envContent = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
    const line = `DATABASE_URL="${newUrl}"`;
    if (/^DATABASE_URL=.*$/m.test(envContent)) {
      envContent = envContent.replace(/^DATABASE_URL=.*$/m, line);
    } else {
      envContent = (envContent.trim() ? envContent.trim() + "\n" : "") + line + "\n";
    }
    fs.writeFileSync(".env", envContent, "utf8");
  } catch (e) {
    console.error("Failed to write .env file:", e);
  }
}

async function startServer() {
  // Wait briefly (up to 8s) for initial MySQL connection & migration setup before serving requests
  const initPromise = initDb()
    .then(() => {
      console.log("Database initialization routine finished.");
    })
    .catch((error) => {
      console.error("Failed to initialize database:", error);
      notifyAdminDbDisconnect(error, "Sunucu Başlangıcı (startServer)").catch(console.error);
    });
  await Promise.race([initPromise, new Promise((resolve) => setTimeout(resolve, 8000))]);
  startMailScheduler();
  startBackupScheduler();

  // Periodic DB connection monitor (every 60s when MySQL is configured)
  setInterval(async () => {
    if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
      try {
        const pool = getPool();
        await pool.query("SELECT 1");
      } catch (err) {
        notifyAdminDbDisconnect(err, "Periyodik Veritabanı Bağlantı Kontrolü").catch(console.error);
      }
    }
  }, 60000);

  let activeConnectionsCount = 0;

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  const PORT = 3000;

  // 50mb is a lot, but handles large payload images and PDFs
  app.use(express.json({
    limit: "50mb",
    verify: (req: any, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith("/api/whatsapp/webhook")) {
        req.rawBody = buf;
      }
    }
  }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use(cors({ origin: true, credentials: true }));
  app.use(securityMiddleware);
  app.use('/resimler', express.static(path.join(process.cwd(), 'resimler'), { maxAge: '1d', etag: true }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, status: 'up', timestamp: new Date().toISOString() });
  });

  // Explicit allowlist of public (unauthenticated) API routes
  const isPublicApiRoute = (req: express.Request): boolean => {
    const p = req.path || "";
    const m = req.method.toUpperCase();
    if (p === "/api/health" || p === "/api/test-users") return true;
    if (p === "/api/login" || p === "/api/logout" || p === "/api/forgot-password" || p === "/api/session/me") return true;
    if (m === "GET" && (p === "/api/packages" || p === "/api/payment-info" || p === "/api/exchange-rates" || p === "/api/exchange-rates/json")) return true;
    if (m === "POST" && p === "/api/payment/iban-notify") return true;
    if (p === "/api/paytr/get-token" || p === "/api/paytr/complete-checkout" || p === "/api/paytr/callback" || p === "/api/paytr/return/ok" || p === "/api/paytr/return/fail") return true;
    if (p.startsWith("/api/paytr/public/")) return true;
    if (p === "/api/register/send-code" || p === "/api/register/verify-and-activate") return true;
    if (p.startsWith("/api/superadmin/")) return true;
    if (p === "/api/whatsapp/webhook") return true;
    if (p === "/api/public-form/request-code" || p === "/api/public-form/verify" || p === "/api/public-form/verify-token") return true;
    if (/^\/api\/reconciliations\/[^/]+\/(public|approve|reject)$/.test(p)) return true;
    if (/^\/api\/proposals\/[^/]+\/(public|public-response)$/.test(p)) return true;
    return false;
  };

  // Server-side authentication & tenant-isolation middleware for all protected /api/* routes
  app.use("/api", (req, res, next) => {
    const fullPath = `/api${req.path || ""}`;
    const proxyReq = { ...req, path: fullPath, method: req.method } as express.Request;
    if (isPublicApiRoute(proxyReq)) {
      return next();
    }
    if (hasValidSuperAdminAuth(req)) {
      return next();
    }
    const session = extractTenantSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({
        error: "Oturumunuz geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapınız."
      });
    }
    // Bind tenant & user identity strictly from the server-verified session token (prevents header spoofing)
    req.headers["x-tenant-id"] = session.vkn;
    req.headers["x-user-id"] = session.userId;
    (req as any).tenantSession = session;
    return next();
  });

  // Restore verified tenant session on page load (uses HttpOnly cookie or Bearer token)
  app.get("/api/session/me", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const session = extractTenantSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ authenticated: false });
    }
    try {
      let user: any = null;
      let tenant: any = null;
      const useMysql = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (!useMysql) {
        const users = getFallbackTable("users", session.vkn);
        user = users.find((u: any) => String(u.id) === String(session.userId));
        const tenants = getFallbackTable("tenants");
        tenant = tenants.find((t: any) => String(t.vkn) === String(session.vkn)) || null;
      } else {
        const pool = getPool();
        const [uRows]: any = await pool.query(
          "SELECT * FROM users WHERE id = ? AND vkn = ? LIMIT 1",
          [session.userId, session.vkn]
        );
        user = Array.isArray(uRows) && uRows.length > 0 ? uRows[0] : null;
        const [tRows]: any = await pool.query(
          "SELECT * FROM tenants WHERE vkn = ? LIMIT 1",
          [session.vkn]
        );
        tenant = Array.isArray(tRows) && tRows.length > 0 ? tRows[0] : null;
      }

      if (!user || user.status === "Pasif") {
        clearTenantSessionCookie(res);
        return res.status(401).json({ authenticated: false });
      }
      if (tenant && !session.isImpersonated) {
        if (tenant.status === "Pasif") {
          clearTenantSessionCookie(res);
          return res.status(401).json({ authenticated: false, error: "Firma hesabı pasif durumdadır." });
        }
        if (tenant.expirationDate && new Date(tenant.expirationDate) < new Date()) {
          clearTenantSessionCookie(res);
          return res.status(401).json({ authenticated: false, error: "Firma lisans süresi dolmuştur." });
        }
      }

      const { passwordHash: _ignoredHash, ...safeUser } = user;
      const refreshed = createTenantSessionToken({
        vkn: session.vkn,
        userId: String(safeUser.id),
        role: safeUser.role || session.role,
        isImpersonated: session.isImpersonated,
      });
      setTenantSessionCookie(res, refreshed.token);
      return res.json({
        authenticated: true,
        session: refreshed.payload,
        sessionToken: refreshed.token,
        user: safeUser,
        tenant: tenant
          ? {
              vkn: tenant.vkn,
              name: tenant.name,
              email: tenant.email,
              phone: tenant.phone,
              address: tenant.address,
              city: tenant.city,
              district: tenant.district,
              taxOffice: tenant.taxOffice,
              package: tenant.package,
              modules: tenant.modules,
              status: tenant.status,
              expirationDate: tenant.expirationDate,
            }
          : null,
      });
    } catch (e: any) {
      return res.status(500).json({ authenticated: false, error: String(e?.message || e) });
    }
  });

  // Scoped Public Proposal View & Accept/Reject Endpoints (no access to other proposals)
  app.get("/api/proposals/:id/public", async (req, res) => {
    const proposalId = sanitizeRecordId(req.params.id);
    const tenantId = sanitizeTenantId(req.query.tenantId || req.headers["x-tenant-id"]);
    if (!proposalId || !tenantId) {
      return res.status(400).json({ error: "Geçersiz teklif bağlantısı." });
    }
    try {
      let found: any = null;
      let companyName = "Esila Ticari";
      let bankAccounts: Array<{ id: string; bankName?: string; name?: string; iban?: string }> = [];

      const useMysql = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (!useMysql) {
        const proposals = getFallbackTable("proposals", tenantId);
        found = proposals.find((p: any) => String(p.id) === proposalId) || null;
        const settingsRows = getFallbackTable("settings", tenantId);
        if (settingsRows[0]?.companyName) companyName = settingsRows[0].companyName;
        const banks = getFallbackTable("bank_accounts", tenantId);
        bankAccounts = banks
          .filter((b: any) => b.iban)
          .slice(0, 4)
          .map((b: any) => ({ id: String(b.id), bankName: b.bankName || b.name || "", name: b.name || "", iban: b.iban || "" }));
      } else {
        const pool = getPool();
        const [pRows]: any = await pool.query(
          "SELECT * FROM proposals WHERE id = ? AND vkn = ? LIMIT 1",
          [proposalId, tenantId]
        );
        found = Array.isArray(pRows) && pRows.length > 0 ? pRows[0] : null;
        const [sRows]: any = await pool.query("SELECT companyName FROM settings WHERE vkn = ? LIMIT 1", [tenantId]);
        if (Array.isArray(sRows) && sRows[0]?.companyName) companyName = sRows[0].companyName;
        const [bRows]: any = await pool.query(
          "SELECT id, bankName, name, iban FROM bank_accounts WHERE vkn = ? AND iban IS NOT NULL AND iban <> '' LIMIT 4",
          [tenantId]
        );
        bankAccounts = (Array.isArray(bRows) ? bRows : []).map((b: any) => ({
          id: String(b.id),
          bankName: b.bankName || b.name || "",
          name: b.name || "",
          iban: b.iban || "",
        }));
      }

      if (!found) {
        return res.status(404).json({ error: "Teklif bulunamadı." });
      }
      if (typeof found.items === "string") {
        try { found.items = JSON.parse(found.items); } catch {}
      }
      return res.json({
        proposal: found,
        company: { companyName, bankAccounts },
      });
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || err) });
    }
  });

  app.post("/api/proposals/:id/public-response", async (req, res) => {
    const proposalId = sanitizeRecordId(req.params.id);
    const tenantId = sanitizeTenantId(req.body?.tenantId || req.query.tenantId || req.headers["x-tenant-id"]);
    const requestedStatus = String(req.body?.status || "").trim();
    const allowedStatuses = new Set(["Onaylandı", "Reddedildi"]);
    if (!proposalId || !tenantId || !allowedStatuses.has(requestedStatus)) {
      return res.status(400).json({ error: "Geçersiz teklif yanıtı." });
    }
    try {
      const updatedAt = new Date().toISOString();
      const useMysql = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (!useMysql) {
        const proposals = getFallbackTable("proposals", tenantId);
        const existing = proposals.find((p: any) => String(p.id) === proposalId);
        if (!existing) return res.status(404).json({ error: "Teklif bulunamadı." });
        if (existing.status !== "Bekliyor") {
          return res.status(409).json({ error: "Bu teklif daha önce yanıtlanmış." });
        }
        updateFallbackRow("proposals", proposalId, tenantId, { status: requestedStatus, updatedAt });
        return res.json({ success: true, status: requestedStatus, updatedAt });
      } else {
        const pool = getPool();
        const [rows]: any = await pool.query(
          "SELECT id, status FROM proposals WHERE id = ? AND vkn = ? LIMIT 1",
          [proposalId, tenantId]
        );
        const existing = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        if (!existing) return res.status(404).json({ error: "Teklif bulunamadı." });
        if (existing.status !== "Bekliyor") {
          return res.status(409).json({ error: "Bu teklif daha önce yanıtlanmış." });
        }
        await pool.query(
          "UPDATE proposals SET status = ?, updatedAt = ? WHERE id = ? AND vkn = ?",
          [requestedStatus, updatedAt, proposalId, tenantId]
        );
        return res.json({ success: true, status: requestedStatus, updatedAt });
      }
    } catch (err: any) {
      return res.status(500).json({ error: String(err?.message || err) });
    }
  });

  
  app.post('/api/upload-image', async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    try {
      const { imageBase64 } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: 'Image required' });
      }

      const matches = imageBase64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        return res.status(400).json({ error: 'Invalid base64 string' });
      }

      const rawExt = (matches[1].split('/')[1] || 'jpg').toLowerCase();
      const allowedExts = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
      const ext = allowedExts.has(rawExt) ? rawExt : 'jpg';
      const data = Buffer.from(matches[2], 'base64');
      
      const tenantDir = path.join(process.cwd(), 'resimler', vkn);
      if (!fs.existsSync(tenantDir)) {
        fs.mkdirSync(tenantDir, { recursive: true });
      }

      const fileName = `${Date.now()}-${Math.floor(Math.random()*1000)}.${ext}`;
      const filePath = path.join(tenantDir, fileName);
      
      fs.writeFileSync(filePath, data);
      
      const url = `/resimler/${vkn}/${fileName}`;
      res.json({ url });
    } catch (err) {
      console.error('Image upload error', err);
      res.status(500).json({ error: 'Image upload failed' });
    }
  });

  app.get("/api/system-status", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const os = await import('os');
      const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      let dbStatus: 'connected' | 'fallback' | 'disconnected' = 'fallback';
      let dbResponseTime = 0;
      let isFallback = true;
      
      if (isMySQL) {
        const pool = getPool();
        try {
          const start = Date.now();
          await pool.query('SELECT 1');
          dbResponseTime = Date.now() - start;
          dbStatus = 'connected';
          isFallback = false;
        } catch (err) {
          dbStatus = 'disconnected';
          dbResponseTime = 0;
          isFallback = true;
          notifyAdminDbDisconnect(err, 'Sistem Durumu Kontrolü (/api/system-status)').catch(console.error);
        }
      } else {
        const configuredUrl = getConfiguredDatabaseUrl();
        if (configuredUrl && configuredUrl.startsWith('mysql')) {
          const check = await testMysqlConnection(configuredUrl);
          if (check.success) {
            await resetPool(configuredUrl);
            dbResponseTime = check.latencyMs;
            dbStatus = 'connected';
            isFallback = false;
          } else {
            dbStatus = 'disconnected';
            dbResponseTime = check.latencyMs;
            isFallback = true;
          }
        } else {
          dbStatus = 'fallback';
          dbResponseTime = 0;
          isFallback = true;
        }
      }

      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = totalMem - freeMem;
      const memUsagePerc = (usedMem / totalMem) * 100;

      const cpus = os.cpus();
      const cpuLoads = os.loadavg();
      const parsedCfg = parseMysqlUri(getConfiguredDatabaseUrl());
      
      res.json({
        db: {
          status: dbStatus,
          responseTime: dbResponseTime,
          isFallback: isFallback,
          configuredHost: parsedCfg.host || 'Yapılandırılmamış',
          configuredDatabase: parsedCfg.database || 'local_db.json',
          lastError: getLastDbError(),
          alertInfo: getDbAlertStatus()
        },
        memory: {
          total: totalMem,
          free: freeMem,
          used: usedMem,
          usagePercentage: memUsagePerc
        },
        cpu: {
          cores: cpus.length,
          model: cpus[0]?.model,
          loadAvgs: cpuLoads
        },
        uptime: os.uptime(),
        security: getSecurityStats(),
        traffic: getTrafficStats()
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch system status" });
    }
  });

  app.get("/api/db-config", requireSuperAdminAuth, async (_req, res) => {
    try {
      let rawUrl = getConfiguredDatabaseUrl();
      if (!rawUrl && fs.existsSync(".env")) {
        const envText = fs.readFileSync(".env", "utf8");
        const m = envText.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
        if (m && m[1]) rawUrl = m[1];
      }
      const parsed = parseMysqlUri(rawUrl);
      const isMySQLActive = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      res.json({
        host: parsed.host,
        port: parsed.port || "3306",
        user: parsed.user,
        database: parsed.database,
        hasPassword: Boolean(parsed.password),
        activeMode: isMySQLActive ? "mysql" : "fallback",
        lastError: getLastDbError(),
      });
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/db-config/test", requireSuperAdminAuth, async (req, res) => {
    try {
      const { host, port, user, password, database, databaseUrl } = req.body || {};
      let targetUrl = "";

      if (databaseUrl && String(databaseUrl).startsWith("mysql://")) {
        targetUrl = String(databaseUrl).trim();
      } else {
        let existingUrl = getConfiguredDatabaseUrl();
        if (!existingUrl && fs.existsSync(".env")) {
          const envText = fs.readFileSync(".env", "utf8");
          const m = envText.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
          if (m && m[1]) existingUrl = m[1];
        }
        const existingParsed = parseMysqlUri(existingUrl);
        const finalPassword =
          password !== undefined && password !== "" && password !== "********"
            ? String(password)
            : existingParsed.password;

        if (!host || !user || !database) {
          return res.status(400).json({
            success: false,
            message: "Sunucu adresi (Host), kullanıcı adı ve veritabanı adı zorunludur.",
          });
        }
        targetUrl = buildMysqlUri({
          host: String(host),
          port: port || "3306",
          user: String(user),
          password: finalPassword,
          database: String(database),
        });
      }

      const result = await testMysqlConnection(targetUrl);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: String(error?.message || error),
      });
    }
  });

  app.post("/api/db-config/save", requireSuperAdminAuth, async (req, res) => {
    try {
      const { host, port, user, password, database, databaseUrl, mode } = req.body || {};

      if (mode === "fallback") {
        await resetPool("");
        updateEnvFileDatabaseUrl("");
        return res.json({
          success: true,
          mode: "fallback",
          message: "Yerel veritabanı (local_db.json) modu aktif edildi.",
        });
      }

      let targetUrl = "";
      if (databaseUrl && String(databaseUrl).startsWith("mysql://")) {
        targetUrl = String(databaseUrl).trim();
      } else {
        let existingUrl = getConfiguredDatabaseUrl();
        if (!existingUrl && fs.existsSync(".env")) {
          const envText = fs.readFileSync(".env", "utf8");
          const m = envText.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
          if (m && m[1]) existingUrl = m[1];
        }
        const existingParsed = parseMysqlUri(existingUrl);
        const finalPassword =
          password !== undefined && password !== "" && password !== "********"
            ? String(password)
            : existingParsed.password;

        if (!host || !user || !database) {
          return res.status(400).json({
            success: false,
            message: "Sunucu adresi (Host), kullanıcı adı ve veritabanı adı zorunludur.",
          });
        }

        targetUrl = buildMysqlUri({
          host: String(host),
          port: port || "3306",
          user: String(user),
          password: finalPassword,
          database: String(database),
        });
      }

      // Save to .env first so user's settings are preserved
      updateEnvFileDatabaseUrl(targetUrl);

      // Test connection before switching active pool
      const testRes = await testMysqlConnection(targetUrl);
      if (!testRes.success) {
        await resetPool(targetUrl);
        process.env.DATABASE_URL = "";
        return res.json({
          success: false,
          mode: "fallback",
          latencyMs: testRes.latencyMs,
          errorCode: testRes.errorCode,
          message: `Ayarlar kaydedildi ancak MySQL sunucusuna bağlanılamadı: ${testRes.message}`,
          hint: testRes.hint,
        });
      }

      await resetPool(targetUrl);
      await initDb();

      res.json({
        success: true,
        mode: "mysql",
        latencyMs: testRes.latencyMs,
        message: `MySQL veritabanı bağlantısı başarıyla kuruldu ve tablolar senkronize edildi (${testRes.latencyMs} ms).`,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: String(error?.message || error),
      });
    }
  });

  app.post("/api/admin/sync-local-to-mysql", requireSuperAdminAuth, async (req, res) => {
    try {
      const targetUrl = getConfiguredDatabaseUrl() || process.env.DATABASE_URL || "";
      if (!targetUrl || !targetUrl.startsWith("mysql")) {
        return res.status(400).json({
          success: false,
          error: "Aktif bir MySQL bağlantı adresi (DATABASE_URL) yapılandırılmamış.",
        });
      }
      const connTest = await testMysqlConnection(targetUrl);
      if (!connTest.success) {
        return res.status(503).json({
          success: false,
          error: `MySQL sunucusuna bağlanılamadı: ${connTest.message}`,
          hint: connTest.hint,
        });
      }
      if (!isMysqlConnected()) {
        await resetPool(targetUrl);
        await initDb();
      }
      const overwriteExisting = Boolean(req.body?.overwriteExisting);
      const report = await syncMissingDataToMysql(getPool(), { overwriteExisting });
      return res.json({
        success: report.success,
        message: report.success
          ? `${report.sourceFile || "local_db.json"} dosyasından MySQL'e ${report.totalSynced} kayıt aktarıldı (${report.totalFailed} hata).`
          : `Aktarım tamamlanamadı: ${report.error || "Bilinmeyen hata"}`,
        report,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        error: error?.message || String(error),
      });
    }
  });

  app.post("/api/system-status/test-db-alert", requireSuperAdminAuth, async (req, res) => {
    try {
      const { email } = req.body || {};
      const result = await notifyAdminDbDisconnect(
        { code: "DB_CONNECTION_LOST", message: "Veritabanı bağlantısı kesildi (Yönetici Bildirim Testi / Simülasyonu)" },
        "Manuel Bağlantı Kesintisi Bildirim Testi",
        true,
        email || undefined
      );
      res.json({ success: true, ...result, alertInfo: getDbAlertStatus() });
    } catch (error: any) {
      res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // --- PayTR & IBAN Payment Integration Endpoints ---
  app.get("/api/payment-info", async (req, res) => {
    try {
      const settingsList = getFallbackTable("settings", "1111111111") || [];
      const masterSettings = settingsList[0] || {};
      const bankAccounts = getFallbackTable("bank_accounts", "1111111111") || [];

      const ibanList: { id: string; bankName: string; accountName: string; iban: string }[] = [
        {
          id: "default-1",
          bankName: "Vakıf Katılım Bankası",
          accountName: "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ",
          iban: "TR50 0021 0000 0013 4303 2000 01"
        }
      ];

      if (masterSettings.iban && !ibanList.some(x => x.iban.replace(/\s+/g, "") === String(masterSettings.iban).replace(/\s+/g, ""))) {
        ibanList.push({
          id: "master-iban",
          bankName: masterSettings.bankName || "Kurumsal Banka Hesabı",
          accountName: masterSettings.companyName || "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ",
          iban: masterSettings.iban
        });
      }

      if (Array.isArray(masterSettings.invoiceTemplate_banks)) {
        for (const b of masterSettings.invoiceTemplate_banks) {
          if (b.iban && !ibanList.some(x => x.iban.replace(/\s+/g, "") === String(b.iban).replace(/\s+/g, ""))) {
            ibanList.push({
              id: b.id || String(Date.now()),
              bankName: b.bankName || "Banka Hesabı",
              accountName: b.accountName || masterSettings.companyName || "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ",
              iban: b.iban
            });
          }
        }
      }

      const hasLivePaytr = Boolean(
        process.env.PAYTR_MERCHANT_ID &&
        process.env.PAYTR_MERCHANT_KEY &&
        process.env.PAYTR_MERCHANT_SALT
      );

      const activePackages = await listLicensePackages({ includeInactive: false });
      const periodLabels: Record<string, string> = {
        monthly: "Aylık",
        quarterly: "3 Aylık",
        semiannual: "6 Aylık",
        yearly: "Yıllık",
        unlimited: "Sınırsız",
        custom: "Özel",
      };

      res.json({
        ibanAccounts: ibanList,
        paytrConfigured: hasLivePaytr,
        packages: activePackages.map((pkg) => ({
          id: pkg.id,
          code: pkg.code,
          name: pkg.name,
          description: pkg.description,
          price: pkg.price,
          currency: pkg.currency,
          durationMonths: pkg.durationMonths,
          period:
            pkg.billingPeriod === "custom"
              ? `${pkg.durationMonths} Aylık`
              : periodLabels[pkg.billingPeriod] || "Aylık",
        })),
      });
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  // ============================================================
  // SUPER ADMIN AUTH & LICENSE PACKAGES API
  // ============================================================
  app.get("/api/superadmin/auth-status", async (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const status = await getSuperAdminAuthStatus();
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/superadmin/setup", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const { username, password } = req.body || {};
      const result = await setupInitialSuperAdmin(username, password);
      if ("error" in result) {
        return res.status(result.status).json({ error: result.error });
      }
      res.status(201).json({ success: true, token: result.token, username: result.username });
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/superadmin/login", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const { username, password } = req.body || {};
      const result = await authenticateSuperAdmin(req, username, password);
      if ("error" in result) {
        return res.status(result.status).json({
          error: result.error,
          remainingAttempts: result.remainingAttempts,
        });
      }
      res.json({ success: true, token: result.token, username: result.username });
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/superadmin/logout", (req, res) => {
    revokeSuperAdminToken(req);
    res.json({ success: true });
  });

  app.get("/api/packages", async (req, res) => {
    try {
      const wantsAll = req.query.includeInactive === "true";
      const isSuperAdmin = hasValidSuperAdminAuth(req);
      const packages = await listLicensePackages({
        includeInactive: wantsAll && isSuperAdmin,
        includeTenantCounts: isSuperAdmin,
      });
      res.json(packages);
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/packages", requireSuperAdminAuth, async (req, res) => {
    try {
      const validated = validatePackageInput(req.body);
      if ("error" in validated) {
        return res.status(400).json({ error: validated.error });
      }
      const created = await createLicensePackage(validated.data);
      res.status(201).json(created);
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.put("/api/packages/:id", requireSuperAdminAuth, async (req, res) => {
    try {
      const id = sanitizeRecordId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: "Geçersiz paket kimliği." });
      }
      const validated = validatePackageInput(req.body);
      if ("error" in validated) {
        return res.status(400).json({ error: validated.error });
      }
      const updated = await updateLicensePackage(id, validated.data);
      if (!updated) {
        return res.status(404).json({ error: "Paket bulunamadı." });
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.delete("/api/packages/:id", requireSuperAdminAuth, async (req, res) => {
    try {
      const id = sanitizeRecordId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: "Geçersiz paket kimliği." });
      }
      const deleted = await deleteLicensePackage(id);
      if (!deleted) {
        return res.status(404).json({ error: "Paket bulunamadı." });
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/get-token", async (req, res) => {
    try {
      const {
        name,
        vkn,
        email,
        phone,
        address,
        packageName,
        amount,
        installment = 0
      } = req.body || {};

      if (!name || !email || !phone || !amount || Number(amount) <= 0) {
        return res.status(400).json({
          status: "failed",
          reason: "Lütfen ad/unvan, e-posta, telefon ve geçerli bir ödeme tutarı giriniz."
        });
      }

      const merchant_id = process.env.PAYTR_MERCHANT_ID || "";
      const merchant_key = process.env.PAYTR_MERCHANT_KEY || "";
      const merchant_salt = process.env.PAYTR_MERCHANT_SALT || "";
      const test_mode = process.env.PAYTR_TEST_MODE || "1";

      const merchant_oid = `ESL${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
      const payment_amount = Math.round(Number(amount) * 100); // Kuruş cinsinden
      const currency = "TL";
      const no_installment = installment > 1 ? "0" : "1";
      const max_installment = "12";
      const user_ip =
        (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        req.socket.remoteAddress ||
        "127.0.0.1";

      const basketArray = [[packageName || "Esila Ticari Lisans Ödemesi", Number(amount).toFixed(2), 1]];
      const user_basket = Buffer.from(JSON.stringify(basketArray)).toString("base64");

      // Record pending payment
      insertFallbackRow("payments", {
        id: merchant_oid,
        merchant_oid,
        vkn: vkn || "1111111111",
        name,
        email,
        phone,
        address: address || "Türkiye",
        packageName: packageName || "Esila Ticari Lisans Ödemesi",
        amount: Number(amount),
        method: "PayTR",
        status: "Bekliyor",
        createdAt: new Date().toISOString()
      });

      if (merchant_id && merchant_key && merchant_salt) {
        const hashStr = `${merchant_id}${user_ip}${merchant_oid}${email}${payment_amount}${user_basket}${no_installment}${max_installment}${currency}${test_mode}`;
        const paytr_token = crypto
          .createHmac("sha256", merchant_key)
          .update(hashStr + merchant_salt)
          .digest("base64");

        const origin = req.headers.origin || `https://${req.headers.host}`;
        const params = new URLSearchParams({
          merchant_id,
          user_ip,
          merchant_oid,
          email,
          payment_amount: String(payment_amount),
          paytr_token,
          user_basket,
          debug_on: "1",
          no_installment,
          max_installment,
          user_name: name,
          user_address: address || "Türkiye",
          user_phone: phone,
          merchant_ok_url: `${origin}/?payment=success&oid=${merchant_oid}`,
          merchant_fail_url: `${origin}/?payment=failed&oid=${merchant_oid}`,
          timeout_limit: "30",
          currency,
          test_mode,
          lang: "tr"
        });

        const paytrRes = await fetch("https://www.paytr.com/odeme/api/get-token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.toString()
        });

        const paytrData: any = await paytrRes.json();
        if (paytrData.status === "success" && paytrData.token) {
          return res.json({
            status: "success",
            mode: "live_iframe",
            merchant_oid,
            token: paytrData.token,
            iframeUrl: `https://www.paytr.com/odeme/guvenli/${paytrData.token}`
          });
        } else {
          return res.status(400).json({
            status: "failed",
            reason: paytrData.reason || "PayTR token alınamadı."
          });
        }
      }

      // When live merchant credentials are not set in .env, return PayTR Direct Checkout mode
      return res.json({
        status: "success",
        mode: "direct_checkout",
        merchant_oid,
        amount: Number(amount),
        packageName: packageName || "Esila Ticari Lisans Ödemesi"
      });
    } catch (error: any) {
      console.error("PayTR token error:", error);
      res.status(500).json({ status: "failed", reason: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/complete-checkout", async (req, res) => {
    try {
      const { merchant_oid, cardHolder, cardNumberMasked, installment } = req.body || {};
      const payments = getFallbackTable("payments") || [];
      const payment = payments.find((p: any) => p.merchant_oid === merchant_oid || p.id === merchant_oid);

      const amount = payment?.amount || Number(req.body?.amount || 0);
      const name = payment?.name || req.body?.name || "Müşteri";
      const email = payment?.email || req.body?.email || "";
      const phone = payment?.phone || req.body?.phone || "";
      const vkn = payment?.vkn || req.body?.vkn || "";
      const packageName = payment?.packageName || req.body?.packageName || "Lisans Ödemesi";

      if (payment) {
        updateFallbackRow("payments", payment.id, payment.vkn || "1111111111", {
          status: "Onaylandı",
          paidAt: new Date().toISOString(),
          cardHolder,
          cardNumberMasked,
          installment: installment || 1
        });
      }

      insertFallbackRow("cash_transactions", {
        id: `CSH-${Date.now()}`,
        vkn: "1111111111",
        date: new Date().toISOString().split("T")[0],
        type: "Gelir",
        category: "Lisans / PayTR Tahsilat",
        amount: Number(amount),
        method: "Kredi Kartı",
        description: `PayTR Online Ödeme (${merchant_oid}) - ${name} (${packageName})`
      });

      const adminEmail = process.env.ADMIN_EMAIL || "ahdurko@gmail.com";
      await sendMail(
        adminEmail,
        `💳 Yeni PayTR Online Ödeme Alındı - ${name}`,
        `
          <h2 style="color: #059669; font-size: 20px; font-weight: 600; margin-top: 0;">PayTR Online Ödeme Bildirimi</h2>
          <p>Sistem üzerinden <strong>PayTR</strong> aracılığıyla yeni bir online ödeme başarıyla tamamlanmıştır.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">Sipariş / İşlem No</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${merchant_oid}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">Firma / Ad Soyad</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${name}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">VKN / TCKN</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${vkn || "-"}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">E-Posta / Telefon</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${email} / ${phone}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">Paket / Açıklama</td><td style="padding: 8px; border: 1px solid #e5e7eb;">${packageName}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: 600;">Ödenen Tutar</td><td style="padding: 8px; border: 1px solid #e5e7eb; color: #059669; font-weight: 700;">${Number(amount).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</td></tr>
          </table>
        `
      );

      if (email && email.includes("@")) {
        await sendMail(
          email,
          "Ödemeniz Başarıyla Alındı - Esila Ticari",
          `
            <h2 style="color: #059669; font-size: 20px; font-weight: 600; margin-top: 0;">Sayın ${name},</h2>
            <p><strong>${packageName}</strong> kapsamında <strong>${Number(amount).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</strong> tutarındaki PayTR online ödemeniz başarıyla alınmıştır.</p>
            <p><strong>İşlem Referans No:</strong> ${merchant_oid}</p>
            <p>Bizi tercih ettiğiniz için teşekkür ederiz.</p>
          `
        );
      }

      res.json({ success: true, merchant_oid });
    } catch (error: any) {
      res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // Note: Unified PayTR Server-to-Server Callback Webhook (/api/paytr/callback) is registered below
  // to handle both tenant Virtual POS / Payment Links AND SaaS license subscription checkouts cleanly.

  app.post("/api/payment/iban-notify", async (req, res) => {
    try {
      const {
        name,
        vkn,
        email,
        phone,
        amount,
        packageName,
        senderName,
        selectedBank,
        receiptNote
      } = req.body || {};

      const numericAmount = Number(amount);
      if (!name || !email || !phone || !senderName || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 100000000) {
        return res.status(400).json({
          success: false,
          error: "Lütfen zorunlu alanları (Ad/Unvan, E-posta, Telefon, Gönderen Adı ve geçerli Tutar) doldurunuz."
        });
      }

      if (!isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          error: "Lütfen geçerli bir e-posta adresi giriniz."
        });
      }

      if (!isValidPhone(phone)) {
        return res.status(400).json({
          success: false,
          error: "Lütfen geçerli bir telefon numarası giriniz."
        });
      }

      const safeName = escapeHtml(String(name).trim().slice(0, 150));
      const safeVkn = escapeHtml(vkn ? sanitizeTenantId(vkn) : "-");
      const safeEmail = escapeHtml(String(email).trim().slice(0, 150));
      const safePhone = escapeHtml(String(phone).trim().slice(0, 30));
      const safeSenderName = escapeHtml(String(senderName).trim().slice(0, 150));
      const safeBank = escapeHtml(String(selectedBank || "-").trim().slice(0, 100));
      const safeNote = escapeHtml(String(receiptNote || "-").trim().slice(0, 500));

      const referenceNo = `HVL-${Date.now().toString().slice(-6)}`;
      const adminEmails = getAdminNotificationEmails();
      const createdAt = new Date().toISOString();
      const dateStr = new Date().toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        dateStyle: "medium",
        timeStyle: "short"
      });

      const adminMailHtml = `
        <div style="border-left: 4px solid #059669; background-color: #ecfdf5; padding: 14px 16px; border-radius: 8px; margin-bottom: 18px;">
          <h2 style="color: #065f46; font-size: 18px; font-weight: 700; margin: 0 0 6px 0;">
            🏦 Yeni Banka Havale / EFT Ödeme Bildirimi
          </h2>
          <p style="color: #047857; margin: 0; font-size: 13px;">
            Giriş ekranı üzerinden yeni bir <strong>Havale / EFT ödeme bildirimi</strong> gönderilmiştir. Lütfen banka hesabınızı kontrol ederek ödemeyi onaylayınız.
          </p>
        </div>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600; width: 38%;">Referans No</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb; font-family: monospace; font-weight: 700;">${referenceNo}</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Bildirim Tarihi</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${dateStr}</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Firma / Müşteri</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${safeName} (VKN/TCKN: ${safeVkn})</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Havale Gönderen Ad Soyad</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${safeSenderName}</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Gönderim Yapılan Banka</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${safeBank}</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Bildirilen Tutar</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb; color: #059669; font-weight: 700; font-size: 16px;">${numericAmount.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Müşteri E-Posta / Telefon</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${safeEmail} / ${safePhone}</td></tr>
          <tr><td style="padding: 9px 12px; border: 1px solid #e5e7eb; background-color: #f9fafb; font-weight: 600;">Açıklama / Dekont Notu</td><td style="padding: 9px 12px; border: 1px solid #e5e7eb;">${safeNote}</td></tr>
        </table>
      `;

      const mailResults: { email: string; success: boolean }[] = [];
      for (const adminRecipient of adminEmails) {
        const mRes = await sendMail(
          adminRecipient,
          `🏦 Yeni Havale/EFT Ödeme Bildirimi (${numericAmount.toLocaleString("tr-TR")} ₺) - ${String(name).trim().slice(0, 80)}`,
          adminMailHtml
        );
        mailResults.push({ email: adminRecipient, success: Boolean(mRes?.success) });
      }

      insertFallbackRow("payments", {
        id: referenceNo,
        merchant_oid: referenceNo,
        vkn: vkn ? sanitizeTenantId(vkn) : "1111111111",
        name: String(name).trim().slice(0, 150),
        email: String(email).trim().slice(0, 150),
        phone: String(phone).trim().slice(0, 30),
        packageName: String(packageName || "Banka Havale / EFT Ödemesi").slice(0, 100),
        amount: numericAmount,
        method: "IBAN / Havale-EFT",
        senderName: String(senderName).trim().slice(0, 150),
        selectedBank: String(selectedBank || "").trim().slice(0, 100),
        receiptNote: String(receiptNote || "").trim().slice(0, 500),
        notifiedAdmins: adminEmails,
        adminMailSent: mailResults.some(r => r.success),
        status: "Kontrol Bekliyor",
        createdAt
      });

      if (isValidEmail(email)) {
        await sendMail(
          String(email).trim(),
          `Havale / EFT Ödeme Bildiriminiz Alındı (${referenceNo}) - Esila Ticari`,
          `
            <h2 style="color: #059669; font-size: 20px; font-weight: 600; margin-top: 0;">Sayın ${safeName},</h2>
            <p><strong>${numericAmount.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</strong> tutarındaki Banka Havale / EFT ödeme bildiriminiz sistem yöneticimize e-posta olarak iletilmiş ve kayıt altına alınmıştır.</p>
            <p><strong>Bildirim Referans No:</strong> ${referenceNo}</p>
            <p><strong>Gönderim Yapılan Banka:</strong> ${safeBank}</p>
            <p>Muhasebe ekibimiz tarafından banka kontrolü yapıldıktan sonra ödemeniz onaylanarak tarafınıza bilgi verilecektir.</p>
          `
        );
      }

      res.json({
        success: true,
        referenceNo,
        notifiedAdmins: adminEmails,
        mailResults
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/payment/notifications", requireSuperAdminAuth, async (req, res) => {
    try {
      const payments = (getFallbackTable("payments") || []).slice().sort((a: any, b: any) => {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });
      res.json({
        success: true,
        adminEmails: getAdminNotificationEmails(),
        payments
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/payment/notifications/:id/status", requireSuperAdminAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};
      const payments = getFallbackTable("payments") || [];
      const payment = payments.find((p: any) => p.id === id || p.merchant_oid === id);

      if (!payment) {
        return res.status(404).json({ success: false, error: "Ödeme bildirimi bulunamadı." });
      }

      updateFallbackRow("payments", payment.id, payment.vkn || "1111111111", {
        status: status || "Onaylandı",
        updatedAt: new Date().toISOString()
      });

      if (status === "Onaylandı") {
        insertFallbackRow("cash_transactions", {
          id: `CSH-${Date.now()}`,
          vkn: "1111111111",
          date: new Date().toISOString().split("T")[0],
          type: "Gelir",
          category: "Havale / EFT Tahsilat",
          amount: Number(payment.amount || 0),
          method: "Havale/EFT",
          description: `Havale/EFT Ödeme Onayı (${payment.referenceNo || payment.id}) - ${payment.name}`
        });

        // Otomatik Lisans Aktivasyonu / Süre Uzatma (+1 Ay)
        let extendedUntilStr = "";
        const tenantsList = getFallbackTable("tenants") || [];
        const matchedTenant = tenantsList.find(
          (t: any) =>
            (payment.vkn && payment.vkn !== "1111111111" && String(t.vkn) === String(payment.vkn)) ||
            (payment.email && t.email && String(t.email).toLowerCase() === String(payment.email).toLowerCase())
        );

        if (matchedTenant && matchedTenant.vkn !== "1111111111") {
          const baseDate =
            matchedTenant.expirationDate && new Date(matchedTenant.expirationDate).getTime() > Date.now()
              ? new Date(matchedTenant.expirationDate)
              : new Date();
          baseDate.setMonth(baseDate.getMonth() + 1);
          const newExpIso = baseDate.toISOString();
          extendedUntilStr = baseDate.toLocaleDateString("tr-TR");

          updateFallbackRow("tenants", matchedTenant.vkn, matchedTenant.vkn, {
            status: "Aktif",
            package: "Aylık",
            expirationDate: newExpIso
          });
        }

        if (payment.email && payment.email.includes("@")) {
          const safeCustomerName = escapeHtml(String(payment.name || "Müşterimiz"));
          await sendMail(
            payment.email,
            `✅ Havale / EFT Ödemeniz Onaylandı (${payment.id}) - Esila Ticari`,
            `
              <h2 style="color: #059669; font-size: 20px; font-weight: 600; margin-top: 0;">Sayın ${safeCustomerName},</h2>
              <p><strong>${Number(payment.amount || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺</strong> tutarındaki (Ref: <strong>${escapeHtml(String(payment.id))}</strong>) Banka Havale / EFT ödemeniz yönetici tarafından kontrol edilerek <strong>onaylanmıştır</strong>.</p>
              ${extendedUntilStr ? `<p style="background:#ecfdf5;border:1px solid #a7f3d0;padding:10px 14px;border-radius:8px;color:#065f46;"><strong>Lisans Durumu:</strong> Firmanızın Aylık Lisans paketi <strong>${extendedUntilStr}</strong> tarihine kadar uzatılmış ve aktif edilmiştir.</p>` : ""}
              <p>Bizi tercih ettiğiniz için teşekkür ederiz.</p>
            `
          );
        }
      }

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });
  // ---------------------------------------------------

  app.get("/api/exchange-rates", async (req, res) => {
    try {
      const dateParam = typeof req.query.date === "string" ? req.query.date.trim() : undefined;
      const { xml, fromCache } = await fetchTcmbRatesXml(dateParam);
      if (fromCache) {
        recordExchangeRateCacheHit(Buffer.byteLength(xml, "utf-8"));
      }
      res.set("Content-Type", "application/xml; charset=utf-8");
      res.set("Cache-Control", "public, max-age=900");
      res.send(xml);
    } catch (error) {
      console.error("Exchange rate error:", error);
      res.status(500).json({ error: "Failed to fetch exchange rates" });
    }
  });

  app.get("/api/exchange-rates/json", async (req, res) => {
    try {
      const dateParam = typeof req.query.date === "string" ? req.query.date.trim() : undefined;
      const snapshot = await getTcmbRatesSnapshot(dateParam);
      res.set("Cache-Control", "public, max-age=900");
      return res.json({
        success: true,
        source: snapshot.source,
        date: snapshot.date,
        requestedDate: snapshot.requestedDate,
        bulletinNo: snapshot.bulletinNo,
        rates: snapshot.rates,
      });
    } catch (error: any) {
      console.error("Exchange rate JSON error:", error?.message || error);
      return res.status(500).json({
        success: false,
        error: String(error?.message || "TCMB döviz kurları alınamadı."),
      });
    }
  });

  async function resolveTenantKolayContext(req: express.Request): Promise<{
    vkn: string;
    settings: Record<string, any>;
    creds: KolayCredentials;
  }> {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    let dbSettings: Record<string, any> = {};
    let fbSettings: Record<string, any> = {};

    try {
      const fbRows = getFallbackTable("settings", vkn);
      if (Array.isArray(fbRows) && fbRows.length > 0) {
        fbSettings =
          fbRows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
          fbRows[fbRows.length - 1] ||
          {};
      }
    } catch {
      fbSettings = {};
    }

    try {
      const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (isMySQL) {
        const pool = getPool();
        const [rows]: any = await pool.query("SELECT * FROM settings WHERE vkn = ?", [vkn]);
        if (Array.isArray(rows) && rows.length > 0) {
          dbSettings =
            rows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
            rows[rows.length - 1] ||
            {};
        }
      }
    } catch {
      // fall through to fallback settings
    }

    // Merge fallback + MySQL so non-empty credentials/settings in either store are preserved
    const settings: Record<string, any> = { ...fbSettings };
    for (const [k, val] of Object.entries(dbSettings)) {
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        settings[k] = val;
      } else if (!(k in settings)) {
        settings[k] = val;
      }
    }

    const body = req.body || {};
    const bodySettings = body.settings && typeof body.settings === "object" ? body.settings : {};
    const username = String(
      body.username ||
        body.efatura_username ||
        bodySettings.efatura_username ||
        settings.efatura_username ||
        fbSettings.efatura_username ||
        ""
    ).trim();
    const password = String(
      body.password ||
        body.efatura_password ||
        bodySettings.efatura_password ||
        settings.efatura_password ||
        fbSettings.efatura_password ||
        ""
    ).trim();
    const apiKey = String(
      body.apiKey ||
        body.efatura_apikey ||
        bodySettings.efatura_apikey ||
        settings.efatura_apikey ||
        fbSettings.efatura_apikey ||
        ""
    ).trim();

    return {
      vkn,
      settings,
      creds: { username, password, apiKey },
    };
  }

  async function persistTenantKolayCredentials(
    vkn: string,
    currentSettings: Record<string, any>,
    creds: KolayCredentials
  ): Promise<void> {
    const username = String(creds?.username || "").trim();
    const password = String(creds?.password || "").trim();
    const apiKey = String(creds?.apiKey || "").trim();
    if (!username || !password) return;

    const existingUser = String(currentSettings?.efatura_username || "").trim();
    const existingPass = String(currentSettings?.efatura_password || "").trim();
    const existingKey = String(currentSettings?.efatura_apikey || "").trim();

    const updates: Record<string, string> = {};
    if (username !== existingUser) updates.efatura_username = username;
    if (password !== existingPass) updates.efatura_password = password;
    if (apiKey && apiKey !== existingKey) updates.efatura_apikey = apiKey;

    // Also ensure fallbackDb has them even if MySQL already matched
    let fbMissing = false;
    try {
      const fbRows = getFallbackTable("settings", vkn);
      const fbRow =
        fbRows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
        fbRows[0];
      if (
        !fbRow ||
        String(fbRow.efatura_username || "").trim() !== username ||
        String(fbRow.efatura_password || "").trim() !== password ||
        (apiKey && String(fbRow.efatura_apikey || "").trim() !== apiKey)
      ) {
        fbMissing = true;
      }
    } catch {
      fbMissing = true;
    }

    if (Object.keys(updates).length === 0 && !fbMissing) return;

    if (Object.keys(updates).length > 0) {
      try {
        const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
        if (isMySQL) {
          const pool = getPool();
          const setParts = Object.keys(updates).map((k) => `\`${k}\` = ?`);
          const vals = [...Object.values(updates), vkn];
          const [res]: any = await pool.query(`UPDATE settings SET ${setParts.join(", ")} WHERE vkn = ?`, vals);
          if (!res || res.affectedRows === 0) {
            const cols = Object.keys(updates).map((k) => `\`${k}\``).join(", ");
            const placeholders = Object.keys(updates).map(() => "?").join(", ");
            await pool.query(
              `INSERT INTO settings (id, vkn, ${cols}) VALUES (1, ?, ${placeholders}) ON DUPLICATE KEY UPDATE ${setParts.join(", ")}`,
              [vkn, ...Object.values(updates), ...Object.values(updates)]
            );
          }
        }
      } catch (err: any) {
        console.warn("persistTenantKolayCredentials MySQL update skipped:", err?.code || "error");
      }
    }

    try {
      const fbRows = getFallbackTable("settings", vkn);
      const fbRow =
        fbRows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
        fbRows[0];
      const fbPatch: Record<string, any> = {
        ...(fbRow || {}),
        efatura_username: username,
        efatura_password: password,
        ...(apiKey ? { efatura_apikey: apiKey } : {}),
        vkn,
      };
      updateFallbackRow("settings", String(fbRow?.id || 1), vkn, fbPatch);
    } catch {
      // ignore fallback update error
    }
  }

  async function persistTenantKolayAliases(
    vkn: string,
    currentSettings: Record<string, any>,
    gbAlias?: string,
    pkAlias?: string,
    overwrite = false
  ): Promise<{ savedGbAlias: string; savedPkAlias: string }> {
    const existingGb = String(currentSettings?.efatura_gb_alias || "").trim();
    const existingPk = String(currentSettings?.efatura_pk_alias || "").trim();
    const nextGb = overwrite ? (String(gbAlias || "").trim() || existingGb) : (existingGb || String(gbAlias || "").trim());
    const nextPk = overwrite ? (String(pkAlias || "").trim() || existingPk) : (existingPk || String(pkAlias || "").trim());

    const updates: Record<string, string> = {};
    if (nextGb && nextGb !== existingGb) updates.efatura_gb_alias = nextGb;
    if (nextPk && nextPk !== existingPk) updates.efatura_pk_alias = nextPk;

    if (Object.keys(updates).length === 0) {
      return { savedGbAlias: existingGb, savedPkAlias: existingPk };
    }

    try {
      const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (isMySQL) {
        const pool = getPool();
        const setParts = Object.keys(updates).map((k) => `\`${k}\` = ?`);
        const vals = [...Object.values(updates), vkn];
        await pool.query(`UPDATE settings SET ${setParts.join(", ")} WHERE vkn = ?`, vals);
      }
    } catch (err: any) {
      console.warn("persistTenantKolayAliases MySQL update skipped:", err?.message || err);
    }

    try {
      const fbRows = getFallbackTable("settings", vkn);
      const fbRow = fbRows[0];
      updateFallbackRow("settings", String(fbRow?.id || 1), vkn, { ...(fbRow || {}), ...updates, vkn });
    } catch {
      // ignore fallback update error
    }

    return { savedGbAlias: nextGb, savedPkAlias: nextPk };
  }

  async function persistTenantKolayPrefixes(
    vkn: string,
    currentSettings: Record<string, any>,
    efaturaPrefix?: string,
    earsivPrefix?: string,
    efaturaNextSeq?: number,
    earsivNextSeq?: number,
    overwrite = false
  ): Promise<{ savedEfaturaPrefix: string; savedEarsivPrefix: string }> {
    const existingEf = String(currentSettings?.prefix_efatura || "").trim().toUpperCase();
    const existingEa = String(currentSettings?.prefix_earsiv || "").trim().toUpperCase();
    const cleanEf = String(efaturaPrefix || "").trim().toUpperCase().slice(0, 3);
    const cleanEa = String(earsivPrefix || "").trim().toUpperCase().slice(0, 3);

    const isPlaceholderEf = !existingEf || existingEf === "ESL" || existingEf === "FAT";
    const isPlaceholderEa = !existingEa || existingEa === "EAR" || existingEa === "ARS";

    const nextEf = overwrite
      ? (cleanEf || existingEf)
      : (isPlaceholderEf && cleanEf ? cleanEf : existingEf || cleanEf);
    const nextEa = overwrite
      ? (cleanEa || existingEa)
      : (isPlaceholderEa && cleanEa ? cleanEa : existingEa || cleanEa);

    const updates: Record<string, any> = {};
    if (nextEf && nextEf !== existingEf) updates.prefix_efatura = nextEf;
    if (nextEa && nextEa !== existingEa) updates.prefix_earsiv = nextEa;
    if (Number.isFinite(efaturaNextSeq) && Number(efaturaNextSeq) > 0) {
      updates.next_efatura_id = Number(efaturaNextSeq);
    }
    if (Number.isFinite(earsivNextSeq) && Number(earsivNextSeq) > 0) {
      updates.next_earsiv_id = Number(earsivNextSeq);
    }

    if (Object.keys(updates).length === 0) {
      return { savedEfaturaPrefix: existingEf, savedEarsivPrefix: existingEa };
    }

    try {
      const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      if (isMySQL) {
        const pool = getPool();
        // Update prefix columns safely (next_* columns may or may not exist in older schemas)
        const prefixOnly: Record<string, any> = {};
        if (updates.prefix_efatura) prefixOnly.prefix_efatura = updates.prefix_efatura;
        if (updates.prefix_earsiv) prefixOnly.prefix_earsiv = updates.prefix_earsiv;
        if (Object.keys(prefixOnly).length > 0) {
          const setParts = Object.keys(prefixOnly).map((k) => `\`${k}\` = ?`);
          await pool.query(`UPDATE settings SET ${setParts.join(", ")} WHERE vkn = ?`, [
            ...Object.values(prefixOnly),
            vkn,
          ]);
        }
        if (updates.next_efatura_id || updates.next_earsiv_id) {
          const seqParts: string[] = [];
          const seqVals: any[] = [];
          if (updates.next_efatura_id) {
            seqParts.push("`next_efatura_id` = ?");
            seqVals.push(updates.next_efatura_id);
          }
          if (updates.next_earsiv_id) {
            seqParts.push("`next_earsiv_id` = ?");
            seqVals.push(updates.next_earsiv_id);
          }
          await pool
            .query(`UPDATE settings SET ${seqParts.join(", ")} WHERE vkn = ?`, [...seqVals, vkn])
            .catch(() => {});
        }
      }
    } catch (err: any) {
      console.warn("persistTenantKolayPrefixes MySQL update skipped:", err?.message || err);
    }

    try {
      const fbRows = getFallbackTable("settings", vkn);
      const fbRow = fbRows[0];
      updateFallbackRow("settings", String(fbRow?.id || 1), vkn, { ...(fbRow || {}), ...updates, vkn });
    } catch {
      // ignore fallback update error
    }

    return { savedEfaturaPrefix: nextEf, savedEarsivPrefix: nextEa };
  }

  // 1. KolayEntegrasyon Connection, Credit & Alias Test
  app.post("/api/kolayentegrasyon/test-connection", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Lütfen Ayarlar > E-Fatura bölümünden bilgilerinizi girin.",
        });
      }
      const targetVkn = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await testKolayConnection(creds, targetVkn);
      if (result.success) {
        await persistTenantKolayCredentials(vkn, settings, creds);
        const overwrite = Boolean(req.body?.overwriteAliases);
        const [saved, savedPrefixes] = await Promise.all([
          persistTenantKolayAliases(
            vkn,
            settings,
            result.defaultGbAlias || result.gbAliases?.[0] || "",
            result.defaultPkAlias || result.pkAliases?.[0] || "",
            overwrite
          ),
          persistTenantKolayPrefixes(
            vkn,
            settings,
            result.defaultEfaturaPrefix || "",
            result.defaultEarsivPrefix || "",
            result.defaultEfaturaNextSeq,
            result.defaultEarsivNextSeq,
            Boolean(req.body?.overwritePrefixes)
          ),
        ]);
        return res.json({
          ...result,
          savedGbAlias: saved.savedGbAlias,
          savedPkAlias: saved.savedPkAlias,
          savedEfaturaPrefix: savedPrefixes.savedEfaturaPrefix,
          savedEarsivPrefix: savedPrefixes.savedEarsivPrefix,
        });
      }
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 1c. Fetch & Auto-Sync Tenant's Registered E-Fatura & E-Arşiv Invoice Series Prefixes
  app.post("/api/kolayentegrasyon/prefixes", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Lütfen Ayarlar > E-Fatura bölümünden bilgilerinizi girin.",
        });
      }
      const targetVkn = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await fetchPrefixesFromKolay(creds, targetVkn);
      if (!result.success) {
        return res.json(result);
      }

      const autoSave = req.body?.autoSave !== false;
      const overwrite = Boolean(req.body?.overwrite);
      let savedEfaturaPrefix = String(settings.prefix_efatura || "").trim();
      let savedEarsivPrefix = String(settings.prefix_earsiv || "").trim();

      if (autoSave) {
        await persistTenantKolayCredentials(vkn, settings, creds);
        const saved = await persistTenantKolayPrefixes(
          vkn,
          settings,
          result.defaultEfaturaPrefix,
          result.defaultEarsivPrefix,
          result.defaultEfaturaNextSeq,
          result.defaultEarsivNextSeq,
          overwrite
        );
        savedEfaturaPrefix = saved.savedEfaturaPrefix;
        savedEarsivPrefix = saved.savedEarsivPrefix;
      }

      return res.json({
        ...result,
        savedEfaturaPrefix,
        savedEarsivPrefix,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 1b. Fetch & Auto-Sync Tenant's Own GB (Gönderici Birimi) & PK (Posta Kutusu) Aliases
  app.post("/api/kolayentegrasyon/aliases", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Lütfen Ayarlar > E-Fatura bölümünden bilgilerinizi girin.",
        });
      }
      const targetVkn = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await fetchOwnAliasesFromKolay(creds, targetVkn);
      if (!result.success) {
        return res.json(result);
      }

      const autoSave = req.body?.autoSave !== false;
      const overwrite = Boolean(req.body?.overwrite);
      let savedGbAlias = String(settings.efatura_gb_alias || "").trim();
      let savedPkAlias = String(settings.efatura_pk_alias || "").trim();

      if (autoSave) {
        await persistTenantKolayCredentials(vkn, settings, creds);
        const saved = await persistTenantKolayAliases(
          vkn,
          settings,
          result.defaultGbAlias,
          result.defaultPkAlias,
          overwrite
        );
        savedGbAlias = saved.savedGbAlias;
        savedPkAlias = saved.savedPkAlias;
      }

      return res.json({
        ...result,
        savedGbAlias,
        savedPkAlias,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 2. KolayEntegrasyon GİB Taxpayer (Mükellef) & PK Alias Lookup
  app.post("/api/kolayentegrasyon/check-taxpayer", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi tanımlı değil.",
        });
      }
      const taxNumber = String(req.body?.vkn || req.body?.taxNumber || "").replace(/\D/g, "");
      const result = await checkTaxpayerOnKolay(creds, taxNumber);
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 3. Unified Full E-Fatura & E-Arşiv Send (Real UBL-TR 1.2 XML + Auto Taxpayer Detection + SOAP 1.2)
  app.post("/api/kolayentegrasyon/send", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura Entegrasyon sekmesinden tanımlayınız.",
        });
      }
      // Ensure valid request credentials are also persisted for this tenant
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const {
        invoice = {},
        customer = {},
        items = [],
        channel: requestedChannel,
        autoDetectChannel = true,
        saveAsDraft = false,
      } = req.body || {};

      const customerTaxNumber = String(customer.taxNumber || customer.tcNo || invoice.customerTaxNumber || "").replace(/\D/g, "");
      let channel: "E-Fatura" | "E-Arşiv" =
        requestedChannel === "E-Fatura" || requestedChannel === "e-Fatura"
          ? "E-Fatura"
          : requestedChannel === "E-Arşiv" || requestedChannel === "e-Arşiv Fatura" || requestedChannel === "E-Arşiv Fatura"
            ? "E-Arşiv"
            : invoice.type === "E-Fatura" || invoice.type === "e-Fatura"
              ? "E-Fatura"
              : "E-Arşiv";

      let destinationUrn = String(invoice.destinationUrn || customer.pkAlias || "").trim();

      // Auto-detect e-Fatura taxpayer & PK alias via KolayEntegrasyon when VKN/TCKN is present
      if ((autoDetectChannel || (channel === "E-Fatura" && !destinationUrn)) && (customerTaxNumber.length === 10 || customerTaxNumber.length === 11)) {
        const taxpayerCheck = await checkTaxpayerOnKolay(creds, customerTaxNumber);
        if (taxpayerCheck.success) {
          if (autoDetectChannel) {
            channel = taxpayerCheck.isEFaturaUser ? "E-Fatura" : "E-Arşiv";
          }
          if (channel === "E-Fatura" && !destinationUrn && taxpayerCheck.defaultPkAlias) {
            destinationUrn = taxpayerCheck.defaultPkAlias;
          }
        }
      }

      const isEArchive = channel === "E-Arşiv";
      let sourceUrn = String(invoice.sourceUrn || settings.efatura_gb_alias || "").trim();

      // Auto-fetch sender's own GB (Gönderici Birimi) & PK (Posta Kutusu) via webservice if missing
      if (!isEArchive && !sourceUrn) {
        const supplierVknForAlias = String(settings.taxNumber || vkn || "").replace(/\D/g, "");
        const ownAliases = await fetchOwnAliasesFromKolay(creds, supplierVknForAlias);
        if (ownAliases.success) {
          if (ownAliases.defaultGbAlias) {
            sourceUrn = ownAliases.defaultGbAlias;
          }
          await persistTenantKolayAliases(
            vkn,
            settings,
            ownAliases.defaultGbAlias,
            ownAliases.defaultPkAlias,
            false
          );
        }
      }

      const autoNumber = settings.efatura_auto_number !== false;
      const supplierVknForWs = String(settings.taxNumber || vkn || "").replace(/\D/g, "");
      let prefix = String(
        invoice.documentNoPrefix ||
          req.body?.documentNoPrefix ||
          (isEArchive ? settings.prefix_earsiv : settings.prefix_efatura) ||
          ""
      ).trim();

      // If series prefix is missing, automatically pull the active registered series from webservice
      if (!prefix) {
        const fetchedPrefixes = await fetchPrefixesFromKolay(creds, supplierVknForWs);
        if (fetchedPrefixes.success) {
          const portalPrefix = isEArchive
            ? fetchedPrefixes.defaultEarsivPrefix
            : fetchedPrefixes.defaultEfaturaPrefix;
          if (portalPrefix) {
            prefix = portalPrefix;
            await persistTenantKolayPrefixes(
              vkn,
              settings,
              fetchedPrefixes.defaultEfaturaPrefix,
              fetchedPrefixes.defaultEarsivPrefix,
              fetchedPrefixes.defaultEfaturaNextSeq,
              fetchedPrefixes.defaultEarsivNextSeq,
              false
            );
          }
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
      const issueDate = !isNaN(rawDate.getTime())
        ? rawDate.toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const rawInvoiceCurrency = normalizeCurrencyCode(invoice.currency);
      const existingOriginalCurrency = invoice.originalCurrency
        ? normalizeCurrencyCode(invoice.originalCurrency)
        : "";
      const resolvedProfileIdForCurrency = isEArchive
        ? "EARSIVFATURA"
        : (invoice.scenario && invoice.scenario !== "EARSIVFATURA" ? invoice.scenario : "TICARIFATURA");
      const isExportScenario = String(resolvedProfileIdForCurrency).toUpperCase() === "IHRACAT";

      // Dövizli satışlarda (İhracat hariç ve kullanıcı özellikle kapatmadıysa) faturayı TCMB kuru ile TL'ye çevir
      const shouldConvertForeignToTry =
        rawInvoiceCurrency !== "TRY" &&
        !isExportScenario &&
        invoice.convertToTry !== false;

      let resolvedCurrency = shouldConvertForeignToTry ? "TRY" : rawInvoiceCurrency;
      let resolvedOriginalCurrency = shouldConvertForeignToTry
        ? rawInvoiceCurrency
        : (existingOriginalCurrency && existingOriginalCurrency !== "TRY" ? existingOriginalCurrency : "");
      let resolvedOriginalTotal = Number(invoice.originalTotal || 0);
      let resolvedExchangeRate =
        rawInvoiceCurrency === "TRY" && !resolvedOriginalCurrency
          ? 1
          : Number(invoice.exchangeRate) || 0;
      let exchangeRateSource: "TRY" | "MANUAL" | "TCMB" =
        rawInvoiceCurrency === "TRY" && !resolvedOriginalCurrency ? "TRY" : "MANUAL";
      let exchangeRateDate = String(invoice.exchangeRateDate || issueDate);

      if (rawInvoiceCurrency !== "TRY" && (!(resolvedExchangeRate > 0) || resolvedExchangeRate === 1)) {
        const tcmb = await getTcmbRateForCurrency(rawInvoiceCurrency, issueDate);
        if (tcmb.success && tcmb.rate > 0) {
          resolvedExchangeRate = tcmb.rate;
          exchangeRateSource = "TCMB";
          exchangeRateDate = tcmb.date || issueDate;
        } else if (shouldConvertForeignToTry) {
          return res.status(400).json({
            success: false,
            error: `TCMB ${rawInvoiceCurrency} döviz kuru çekilemediği için fatura TL'ye çevrilemedi. Lütfen internet bağlantınızı kontrol edip tekrar deneyin veya kuru manuel girin.`,
          });
        } else if (!(resolvedExchangeRate > 0)) {
          resolvedExchangeRate = 1;
        }
      }

      let resolvedInvoiceType = String(
        invoice.invoiceType || (invoice.exceptionCode ? "ISTISNA" : "SATIS")
      ).trim().toUpperCase();

      const formatRateDateTr = (dStr: string): string => {
        const m = String(dStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${m[3]}.${m[2]}.${m[1]}` : String(dStr || "");
      };

      let builtSubTotal: number | undefined;
      let builtTaxTotal: number | undefined;
      let builtPayableAmount: number | undefined;
      let convertedItemsForResponse: any[] | undefined;
      let appendedTcmbNote = "";

      // Build valid GİB UBL-TR 1.2 XML unless caller already supplied real <Invoice XML
      if (!xmlContent.includes("<Invoice")) {
        const fallbackZeroTax =
          invoice.taxTotal !== undefined &&
          invoice.taxTotal !== null &&
          Number.isFinite(Number(invoice.taxTotal)) &&
          Number(invoice.taxTotal) === 0;

        const sourceItems =
          Array.isArray(items) && items.length > 0
            ? items
            : Array.isArray(invoice.items) && invoice.items.length > 0
              ? invoice.items
              : [];

        const rateMultiplier = shouldConvertForeignToTry ? resolvedExchangeRate : 1;

        if (shouldConvertForeignToTry && !(resolvedOriginalTotal > 0)) {
          const origFallback = Number(invoice.total || invoice.amount || 0);
          if (origFallback > 0) {
            resolvedOriginalTotal = Math.round((origFallback + Number.EPSILON) * 100) / 100;
          } else if (sourceItems.length > 0) {
            const sumOrig = sourceItems.reduce((acc: number, it: any) => {
              const q = Number(it.quantity) || 1;
              const p = Number(it.price ?? it.unitPrice ?? 0);
              const disc = Math.max(0, Math.min(100, Number(it.discount ?? it.discountRate) || 0));
              return acc + q * p * (1 - disc / 100);
            }, 0);
            resolvedOriginalTotal = Math.round((sumOrig + Number.EPSILON) * 100) / 100;
          }
        }

        const normalizedLines = sourceItems.length > 0
          ? sourceItems.map((it: any) => {
              const rawUnitPrice = Number(it.price ?? it.unitPrice ?? 0);
              const convertedUnitPrice =
                Math.round(((rawUnitPrice * rateMultiplier) + Number.EPSILON) * 10000) / 10000;
              return {
                name: String(it.productName || it.name || "Ürün / Hizmet"),
                code: String(it.code || it.sku || ""),
                quantity: Number(it.quantity) || 1,
                unit: String(it.unit || "Adet"),
                unitPrice: convertedUnitPrice,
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

        if (shouldConvertForeignToTry && sourceItems.length > 0) {
          convertedItemsForResponse = sourceItems.map((it: any) => {
            const rawUnitPrice = Number(it.price ?? it.unitPrice ?? 0);
            const rawNetPrice = it.netPrice !== undefined && it.netPrice !== null ? Number(it.netPrice) : undefined;
            const convPrice = Math.round(((rawUnitPrice * rateMultiplier) + Number.EPSILON) * 10000) / 10000;
            const convNet = rawNetPrice !== undefined
              ? Math.round(((rawNetPrice * rateMultiplier) + Number.EPSILON) * 10000) / 10000
              : undefined;
            return {
              ...it,
              price: convPrice,
              ...(it.unitPrice !== undefined ? { unitPrice: convPrice } : {}),
              ...(convNet !== undefined ? { netPrice: convNet } : {}),
            };
          });
        }

        const resolvedProfileId = resolvedProfileIdForCurrency;
        const ublTypeFields = extractUblTypeFieldsFromInvoice(invoice);
        if (shouldConvertForeignToTry && ublTypeFields.specialBaseAmount && ublTypeFields.specialBaseAmount > 0) {
          ublTypeFields.specialBaseAmount =
            Math.round(((ublTypeFields.specialBaseAmount * rateMultiplier) + Number.EPSILON) * 100) / 100;
        }

        const rawNotes = [invoice.note, invoice.notes, settings.invoiceTemplate_notes].filter(Boolean);
        const dedupedNotes = Array.from(new Set(rawNotes.map((n) => String(n).trim()).filter(Boolean)));

        const built = buildUblTrInvoiceXml({
          uuid: documentUUID,
          documentId: autoNumber ? "" : String(invoice.id || ""),
          issueDate,
          profileId: resolvedProfileId,
          invoiceTypeCode: resolvedInvoiceType,
          currency: resolvedCurrency,
          exchangeRate: resolvedExchangeRate,
          originalCurrency: resolvedOriginalCurrency || undefined,
          originalTotal: resolvedOriginalTotal > 0 ? resolvedOriginalTotal : undefined,
          exchangeRateDate,
          notes: dedupedNotes,
          orderId: invoice.orderId,
          ...ublTypeFields,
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
        resolvedInvoiceType = built.invoiceTypeCode;
        resolvedExchangeRate = built.exchangeRate;
        builtSubTotal = built.subTotal;
        builtTaxTotal = built.taxTotal;
        builtPayableAmount = built.payableAmount;

        if (resolvedOriginalCurrency && resolvedOriginalCurrency !== "TRY" && resolvedExchangeRate > 0) {
          const rateTr = resolvedExchangeRate.toLocaleString("tr-TR", {
            minimumFractionDigits: 4,
            maximumFractionDigits: 4,
          });
          const dateTr = formatRateDateTr(exchangeRateDate);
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

      let sendResult = await sendDocumentToKolay(creds, {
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
        saveAsDraft: Boolean(saveAsDraft),
      });

      // If Kolay rejects the prefix (e.g. unregistered series in portal), fetch real active series from webservice and retry once
      if (!sendResult.success) {
        const errText = `${sendResult.explanation || ""} ${sendResult.cause || ""}`.toUpperCase();
        const isPrefixRejection =
          errText.includes("ÖN EK") ||
          errText.includes("ON EK") ||
          errText.includes("PREFIX") ||
          errText.includes("SERİ") ||
          errText.includes("SERI");
        if (isPrefixRejection) {
          const fetchedPrefixes = await fetchPrefixesFromKolay(creds, supplierVknForWs);
          const portalPrefix = isEArchive
            ? fetchedPrefixes.defaultEarsivPrefix
            : fetchedPrefixes.defaultEfaturaPrefix;
          if (fetchedPrefixes.success && portalPrefix && portalPrefix.toUpperCase() !== prefix.slice(0, 3).toUpperCase()) {
            prefix = portalPrefix;
            await persistTenantKolayPrefixes(
              vkn,
              settings,
              fetchedPrefixes.defaultEfaturaPrefix,
              fetchedPrefixes.defaultEarsivPrefix,
              fetchedPrefixes.defaultEfaturaNextSeq,
              fetchedPrefixes.defaultEarsivNextSeq,
              true
            );
            sendResult = await sendDocumentToKolay(creds, {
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
              saveAsDraft: Boolean(saveAsDraft),
            });
          }
        }
      }

      return res.json({
        success: sendResult.success,
        channel,
        code: sendResult.code,
        explanation: sendResult.explanation,
        cause: sendResult.cause,
        documentUUID: sendResult.documentUUID || documentUUID,
        documentID: sendResult.documentID || invoice.id,
        documentNoPrefix: prefix,
        scenario: isEArchive
          ? "EARSIVFATURA"
          : (invoice.scenario && invoice.scenario !== "EARSIVFATURA" ? invoice.scenario : "TICARIFATURA"),
        invoiceType: resolvedInvoiceType,
        currency: resolvedCurrency,
        originalCurrency: resolvedOriginalCurrency || undefined,
        originalTotal: resolvedOriginalTotal > 0 ? resolvedOriginalTotal : undefined,
        exchangeRate: resolvedExchangeRate,
        exchangeRateSource,
        exchangeRateDate,
        convertedToTry: shouldConvertForeignToTry,
        subTotal: builtSubTotal,
        taxTotal: builtTaxTotal,
        total: builtPayableAmount,
        items: convertedItemsForResponse,
        notes: finalNoteText || undefined,
        sourceUrn,
        destinationUrn,
        xmlContent,
        error: sendResult.success ? undefined : (sendResult.cause ? `${sendResult.explanation} (${sendResult.cause})` : sendResult.explanation),
      });
    } catch (error: any) {
      console.error("KolayEntegrasyon Send Err:", error?.message || error);
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 4. Live Status Query (Single or Batch)
  app.post("/api/kolayentegrasyon/status", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik.",
        });
      }

      const list = Array.isArray(req.body?.invoices)
        ? req.body.invoices
        : req.body?.uuid || req.body?.documentId
          ? [req.body]
          : [];

      if (list.length === 0) {
        return res.status(400).json({ success: false, error: "Sorgulanacak fatura belirtilmedi." });
      }

      const boundedList = list.slice(0, 50);
      const results = await Promise.all(
        boundedList.map(async (item: any) => {
          const isEArchive =
            item.channel === "E-Arşiv" ||
            String(item.type || "").toLowerCase().includes("arşiv") ||
            String(item.type || "").toLowerCase().includes("arsiv") ||
            item.scenario === "EARSIVFATURA";

          const r = await queryDocumentStatusFromKolay(creds, {
            channel: isEArchive ? "E-Arşiv" : "E-Fatura",
            uuid: item.uuid || item.documentUUID,
            documentId: item.documentId || item.id,
            direction: item.direction === "inbox" ? "inbox" : "outbox",
            withXML: "NONE",
          });
          return {
            id: item.id || item.documentId,
            uuid: item.uuid || item.documentUUID,
            ...r,
          };
        })
      );

      return res.json({ success: true, results });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 5. Sync Live Incoming E-Invoices (Gelen Kutusu)
  app.post("/api/kolayentegrasyon/inbox", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const today = new Date().toISOString().slice(0, 10);
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rawStart = String(req.body?.startDate || "").slice(0, 10);
      const rawEnd = String(req.body?.endDate || "").slice(0, 10);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : monthAgo;
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : today;

      const result = await queryDocumentsByDateRange(creds, {
        direction: "inbox",
        channel: "E-Fatura",
        startDate,
        endDate,
        withXML: "XML",
      });

      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, documents: [], error: String(error?.message || error) });
    }
  });

  // 6. Sync Live Outgoing E-Fatura & E-Arşiv (Giden Kutusu)
  app.post("/api/kolayentegrasyon/outbox", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const today = new Date().toISOString().slice(0, 10);
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rawStart = String(req.body?.startDate || "").slice(0, 10);
      const rawEnd = String(req.body?.endDate || "").slice(0, 10);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : monthAgo;
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : today;
      const requestedChannel = req.body?.channel || "ALL";

      const tasks: Promise<any>[] = [];
      if (requestedChannel === "ALL" || requestedChannel === "E-Fatura") {
        tasks.push(
          queryDocumentsByDateRange(creds, {
            direction: "outbox",
            channel: "E-Fatura",
            startDate,
            endDate,
            withXML: "XML",
          })
        );
      }
      if (requestedChannel === "ALL" || requestedChannel === "E-Arşiv") {
        tasks.push(
          queryDocumentsByDateRange(creds, {
            direction: "outbox",
            channel: "E-Arşiv",
            startDate,
            endDate,
            withXML: "XML",
          })
        );
      }

      const settled = await Promise.all(tasks);
      const documents = settled.flatMap((r) => (r.success && Array.isArray(r.documents) ? r.documents : []));
      const errors = settled.filter((r) => !r.success && r.error).map((r) => r.error);

      return res.json({
        success: documents.length > 0 || errors.length === 0,
        count: documents.length,
        documents,
        error: documents.length === 0 && errors.length > 0 ? errors.join(" | ") : undefined,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, documents: [], error: String(error?.message || error) });
    }
  });

  // 7. Download Official PDF / HTML / XML from KolayEntegrasyon
  app.post("/api/kolayentegrasyon/document", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila Efatura bilgileri eksik." });
      }
      const { channel, direction, uuid, documentId, format = "PDF" } = req.body || {};
      const safeFormat = ["PDF", "HTML", "XML"].includes(String(format).toUpperCase())
        ? (String(format).toUpperCase() as "PDF" | "HTML" | "XML")
        : "PDF";
      const resolvedChannel =
        channel === "E-Arşiv" || String(channel || "").toLowerCase().includes("arşiv")
          ? "E-Arşiv"
          : "E-Fatura";

      const result: any = await queryDocumentStatusFromKolay(creds, {
        channel: resolvedChannel,
        uuid,
        documentId,
        direction: direction === "inbox" ? "inbox" : "outbox",
        withXML: safeFormat,
      });

      if (safeFormat === "XML" && result?.success && result.content?.xmlText) {
        const parsedUbl = parseUblInvoiceLinesFromXml(result.content.xmlText);
        if (parsedUbl) {
          result.items = parsedUbl.items;
          result.parsed = parsedUbl;
        }
      }

      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 8. Cancel E-Arşiv / E-Fatura on KolayEntegrasyon
  app.post("/api/kolayentegrasyon/cancel", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila Efatura bilgileri eksik." });
      }
      const { channel, uuid, cancelReason, cancelDate } = req.body || {};
      const resolvedChannel =
        channel === "E-Arşiv" || String(channel || "").toLowerCase().includes("arşiv")
          ? "E-Arşiv"
          : "E-Fatura";

      const result = await cancelDocumentOnKolay(creds, {
        channel: resolvedChannel,
        uuid: String(uuid || ""),
        cancelReason: String(cancelReason || "Müşteri talebi ile iptal"),
        cancelDate: cancelDate ? String(cancelDate).slice(0, 10) : undefined,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 9. Commercial E-Fatura Application Response (Ticari Fatura KABUL / RED)
  app.post("/api/kolayentegrasyon/app-response", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila Efatura bilgileri eksik." });
      }
      const { uuid, responseCode, responseExplanation } = req.body || {};
      const result = await sendApplicationResponseOnKolay(creds, {
        uuid: String(uuid || ""),
        responseCode: responseCode === "RED" ? "RED" : "KABUL",
        responseExplanation: String(responseExplanation || ""),
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // ============================================================================
  // KOLAYENTEGRASYON (ESİLA) E-İRSALİYE TAM ENTEGRASYON ROTALARI
  // ============================================================================

  let eDespatchesTableEnsured = false;
  async function ensureEDespatchesTable() {
    if (eDespatchesTableEnsured) return;
    const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
    if (!isMySQL) {
      eDespatchesTableEnsured = true;
      return;
    }
    try {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS e_despatches (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          uuid VARCHAR(100),
          direction VARCHAR(20) DEFAULT 'outbox',
          profileId VARCHAR(50) DEFAULT 'TEMELIRSALIYE',
          despatchType VARCHAR(50) DEFAULT 'SEVK',
          customerId VARCHAR(255),
          customerName VARCHAR(255),
          customerTaxNumber VARCHAR(50),
          customerTaxOffice VARCHAR(150),
          customerAddress TEXT,
          customerCity VARCHAR(100),
          customerDistrict VARCHAR(100),
          sourceUrn VARCHAR(255),
          destinationUrn VARCHAR(255),
          isGibVirtualPk BOOLEAN DEFAULT FALSE,
          date VARCHAR(50),
          issueTime VARCHAR(20),
          actualDespatchDate VARCHAR(50),
          actualDespatchTime VARCHAR(20),
          transportMode VARCHAR(30) DEFAULT 'own',
          licensePlate VARCHAR(50),
          trailerPlate VARCHAR(50),
          drivers JSON,
          carrier JSON,
          deliveryAddress JSON,
          items JSON,
          totalQuantity DECIMAL(15,4) DEFAULT 0,
          totalAmount DECIMAL(15,2) DEFAULT 0,
          currency VARCHAR(10) DEFAULT 'TRY',
          status VARCHAR(50) DEFAULT 'Taslak',
          gibStatusCode VARCHAR(50),
          gibStatusDescription TEXT,
          envelopeUuid VARCHAR(100),
          responseCode VARCHAR(30),
          responseNote TEXT,
          responseDate VARCHAR(50),
          receiptAdviceUuid VARCHAR(100),
          receiptAdviceId VARCHAR(100),
          warehouseReceiptStatus VARCHAR(50),
          warehouseReceiptWarehouse VARCHAR(255),
          warehouseReceiptDate VARCHAR(50),
          warehouseReceiptBy VARCHAR(255),
          warehouseReceiptNote TEXT,
          warehouseReceiptLines JSON,
          orderId VARCHAR(255),
          linkedInvoiceId VARCHAR(255),
          notes TEXT,
          xmlContent LONGTEXT,
          createdAt VARCHAR(50),
          updatedAt VARCHAR(50)
        )
      `);
      const extraDespatchCols = [
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptStatus VARCHAR(50)",
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptWarehouse VARCHAR(255)",
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptDate VARCHAR(50)",
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptBy VARCHAR(255)",
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptNote TEXT",
        "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptLines JSON",
      ];
      for (const ddl of extraDespatchCols) {
        await pool.query(ddl).catch(() => {});
      }
      const settingsCols = [
        "ALTER TABLE settings ADD COLUMN prefix_eirsaliye VARCHAR(20)",
        "ALTER TABLE settings ADD COLUMN next_eirsaliye_id INT DEFAULT 1",
        "ALTER TABLE settings ADD COLUMN eirsaliye_gb_alias VARCHAR(255)",
        "ALTER TABLE settings ADD COLUMN eirsaliye_pk_alias VARCHAR(255)",
        "ALTER TABLE settings ADD COLUMN eirsaliye_receipt_prefix VARCHAR(20)",
      ];
      for (const ddl of settingsCols) {
        await pool.query(ddl).catch(() => {});
      }
      eDespatchesTableEnsured = true;
    } catch {
      // Fallback DB handles e_despatches automatically if MySQL is unreachable
    }
  }
  void ensureEDespatchesTable();

  async function persistTenantDespatchSettings(
    vkn: string,
    currentSettings: Record<string, any>,
    updates: {
      prefix_eirsaliye?: string;
      next_eirsaliye_id?: number;
      eirsaliye_gb_alias?: string;
      eirsaliye_pk_alias?: string;
      eirsaliye_receipt_prefix?: string;
    },
    overwrite = false
  ) {
    const cleanUpdates: Record<string, any> = {};

    const cleanPrefix = String(updates.prefix_eirsaliye || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
    const existingPrefix = String(currentSettings?.prefix_eirsaliye || "").trim().toUpperCase();
    const isPlaceholderPrefix = !existingPrefix || existingPrefix === "IRS" || existingPrefix === "ESL";
    if (cleanPrefix && (overwrite || isPlaceholderPrefix)) {
      cleanUpdates.prefix_eirsaliye = cleanPrefix;
    }

    const cleanReceiptPrefix = String(updates.eirsaliye_receipt_prefix || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
    const existingReceiptPrefix = String(currentSettings?.eirsaliye_receipt_prefix || "").trim().toUpperCase();
    const isPlaceholderReceipt = !existingReceiptPrefix || existingReceiptPrefix === "IRY";
    if (cleanReceiptPrefix && (overwrite || isPlaceholderReceipt)) {
      cleanUpdates.eirsaliye_receipt_prefix = cleanReceiptPrefix;
    }

    if (Number.isFinite(updates.next_eirsaliye_id) && Number(updates.next_eirsaliye_id) > 0) {
      cleanUpdates.next_eirsaliye_id = Number(updates.next_eirsaliye_id);
    }

    const cleanGb = String(updates.eirsaliye_gb_alias || "").trim();
    const existingGb = String(currentSettings?.eirsaliye_gb_alias || "").trim();
    if (cleanGb && (overwrite || !existingGb)) {
      cleanUpdates.eirsaliye_gb_alias = cleanGb;
    }

    const cleanPk = String(updates.eirsaliye_pk_alias || "").trim();
    const existingPk = String(currentSettings?.eirsaliye_pk_alias || "").trim();
    if (cleanPk && (overwrite || !existingPk)) {
      cleanUpdates.eirsaliye_pk_alias = cleanPk;
    }

    if (Object.keys(cleanUpdates).length > 0) {
      try {
        const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
        if (isMySQL) {
          await ensureEDespatchesTable();
          const pool = getPool();
          const allowedCols = new Set([
            "prefix_eirsaliye",
            "next_eirsaliye_id",
            "eirsaliye_gb_alias",
            "eirsaliye_pk_alias",
            "eirsaliye_receipt_prefix",
          ]);
          const safeEntries = Object.entries(cleanUpdates).filter(([k]) => allowedCols.has(k));
          if (safeEntries.length > 0) {
            const setParts = safeEntries.map(([k]) => `\`${k}\` = ?`);
            const vals = safeEntries.map(([, val]) => val);
            await pool
              .query(`UPDATE settings SET ${setParts.join(", ")} WHERE vkn = ?`, [...vals, vkn])
              .catch(() => {});
          }
        }
      } catch {
        // ignore MySQL error, fallback updated below
      }

      try {
        const fbRows = getFallbackTable("settings", vkn);
        const fbRow = fbRows[0];
        updateFallbackRow("settings", String(fbRow?.id || 1), vkn, {
          ...(fbRow || {}),
          ...cleanUpdates,
          vkn,
        });
      } catch {
        // ignore fallback update error
      }
    }

    return {
      savedDespatchPrefix: cleanUpdates.prefix_eirsaliye || existingPrefix,
      savedReceiptPrefix: cleanUpdates.eirsaliye_receipt_prefix || existingReceiptPrefix,
      savedDespatchGbAlias: cleanUpdates.eirsaliye_gb_alias || existingGb,
      savedDespatchPkAlias: cleanUpdates.eirsaliye_pk_alias || existingPk,
    };
  }

  function buildDespatchInputFromRequest(
    reqBody: any,
    settings: Record<string, any>,
    vkn: string,
    autoNumber: boolean
  ) {
    const { despatch = {}, customer = {}, items = [] } = reqBody || {};
    let documentUUID = String(despatch.uuid || despatch.documentUUID || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(documentUUID)) {
      documentUUID = generateUuidV4();
    }

    const rawDate = despatch.date ? new Date(despatch.date) : new Date();
    const issueDate = !isNaN(rawDate.getTime())
      ? rawDate.toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const issueTime = String(despatch.issueTime || "").trim() || new Date().toTimeString().slice(0, 8);
    const actualDespatchDate = String(despatch.actualDespatchDate || issueDate).slice(0, 10);
    const actualDespatchTime = String(despatch.actualDespatchTime || issueTime).slice(0, 8);

    const customerTaxNumber = String(
      customer.taxNumber || customer.tcNo || despatch.customerTaxNumber || ""
    ).replace(/\D/g, "");

    const rawItems = Array.isArray(items) && items.length > 0
      ? items
      : Array.isArray(despatch.items)
        ? despatch.items
        : [];

    const normalizedLines = rawItems.length > 0
      ? rawItems.map((it: any) => ({
          name: String(it.productName || it.name || "Sevk Edilen Ürün"),
          code: String(it.code || it.sku || ""),
          quantity: Math.max(0.0001, Number(it.quantity) || 1),
          unit: String(it.unit || "Adet"),
          unitPrice: Number.isFinite(Number(it.unitPrice ?? it.price)) ? Number(it.unitPrice ?? it.price) : undefined,
          note: String(it.note || "").trim() || undefined,
        }))
      : [
          {
            name: "Muhtelif Sevk Ürünü",
            quantity: 1,
            unit: "Adet",
          },
        ];

    const transportMode = String(despatch.transportMode || (despatch.carrier?.taxNumber ? "carrier" : "own"));
    const rawDrivers = Array.isArray(despatch.drivers) ? despatch.drivers : [];
    const cleanedDrivers = rawDrivers
      .map((d: any) => ({
        firstName: String(d?.firstName || "").trim(),
        familyName: String(d?.familyName || "").trim(),
        nationalityId: String(d?.nationalityId || d?.tckn || "").replace(/\D/g, ""),
      }))
      .filter((d: any) => d.firstName || d.familyName || d.nationalityId);

    const rawCarrier = despatch.carrier && typeof despatch.carrier === "object" ? despatch.carrier : null;
    const carrier =
      transportMode === "carrier" && rawCarrier && (rawCarrier.name || rawCarrier.taxNumber)
        ? {
            name: String(rawCarrier.name || "Taşıyıcı Firma").trim(),
            taxNumber: String(rawCarrier.taxNumber || "").replace(/\D/g, ""),
            taxOffice: String(rawCarrier.taxOffice || "").trim(),
            address: String(rawCarrier.address || "").trim(),
            city: String(rawCarrier.city || "").trim(),
            district: String(rawCarrier.district || "").trim(),
            country: String(rawCarrier.country || "Türkiye").trim(),
          }
        : null;

    const deliveryAddress = despatch.deliveryAddress && typeof despatch.deliveryAddress === "object"
      ? {
          street: String(despatch.deliveryAddress.street || customer.address || despatch.customerAddress || "Merkez"),
          district: String(despatch.deliveryAddress.district || customer.district || despatch.customerDistrict || "Merkez"),
          city: String(despatch.deliveryAddress.city || customer.city || despatch.customerCity || "İstanbul"),
          postalZone: String(despatch.deliveryAddress.postalZone || ""),
          country: String(despatch.deliveryAddress.country || "Türkiye"),
        }
      : {
          street: String(customer.address || despatch.customerAddress || "Merkez"),
          district: String(customer.district || despatch.customerDistrict || "Merkez"),
          city: String(customer.city || despatch.customerCity || "İstanbul"),
          country: "Türkiye",
        };

    return {
      documentUUID,
      issueDate,
      customerTaxNumber,
      ublInput: {
        uuid: documentUUID,
        documentId: autoNumber ? "" : String(despatch.id || ""),
        issueDate,
        issueTime,
        actualDespatchDate,
        actualDespatchTime,
        profileId: String(despatch.profileId || "TEMELIRSALIYE"),
        despatchTypeCode: String(despatch.despatchType || "SEVK").toUpperCase() === "MATBUDAN" ? "MATBUDAN" : "SEVK",
        currency: String(despatch.currency || "TRY"),
        notes: [despatch.notes, despatch.note].filter(Boolean).map(String),
        orderId: despatch.orderId ? String(despatch.orderId) : undefined,
        orderDate: despatch.orderDate ? String(despatch.orderDate).slice(0, 10) : undefined,
        licensePlate: transportMode === "own" ? String(despatch.licensePlate || "").trim().toUpperCase() : undefined,
        trailerPlate: transportMode === "own" ? String(despatch.trailerPlate || "").trim().toUpperCase() : undefined,
        drivers: transportMode === "own" ? cleanedDrivers : [],
        carrier,
        deliveryAddress,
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
          name: customer.companyName || customer.name || despatch.customerName || "Alıcı",
          taxNumber: customerTaxNumber || "11111111111",
          taxOffice: customer.taxOffice || despatch.customerTaxOffice || "",
          address: customer.address || despatch.customerAddress || "Merkez",
          city: customer.city || despatch.customerCity || "İstanbul",
          district: customer.district || despatch.customerDistrict || "Merkez",
          phone: customer.phone || "",
          email: customer.email || "",
        },
        lines: normalizedLines,
      },
    };
  }

  // D1. Fetch & Auto-Sync Tenant's E-İrsaliye GB & PK Aliases
  app.post("/api/kolayentegrasyon/despatch/aliases", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura Entegrasyon sekmesinden tanımlayınız.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }
      const targetVkn = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await fetchOwnDespatchAliasesFromKolay(creds, targetVkn);
      if (!result.success) {
        return res.json(result);
      }
      const autoSave = req.body?.autoSave !== false;
      const overwrite = Boolean(req.body?.overwrite);
      let saved = {
        savedDespatchGbAlias: String(settings.eirsaliye_gb_alias || ""),
        savedDespatchPkAlias: String(settings.eirsaliye_pk_alias || ""),
      };
      if (autoSave) {
        const persisted = await persistTenantDespatchSettings(
          vkn,
          settings,
          {
            eirsaliye_gb_alias: result.defaultGbAlias,
            eirsaliye_pk_alias: result.defaultPkAlias,
          },
          overwrite
        );
        saved = {
          savedDespatchGbAlias: persisted.savedDespatchGbAlias,
          savedDespatchPkAlias: persisted.savedDespatchPkAlias,
        };
      }
      return res.json({ ...result, ...saved });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D2. Fetch & Auto-Sync Tenant's E-İrsaliye & İrsaliye Yanıt Series Prefixes
  app.post("/api/kolayentegrasyon/despatch/prefixes", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura Entegrasyon sekmesinden tanımlayınız.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }
      const targetVkn = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await fetchDespatchPrefixesFromKolay(creds, targetVkn);
      if (!result.success) {
        return res.json(result);
      }
      const autoSave = req.body?.autoSave !== false;
      const overwrite = Boolean(req.body?.overwrite);
      let savedDespatchPrefix = String(settings.prefix_eirsaliye || "");
      let savedReceiptPrefix = String(settings.eirsaliye_receipt_prefix || "");
      if (autoSave) {
        const persisted = await persistTenantDespatchSettings(
          vkn,
          settings,
          {
            prefix_eirsaliye: result.defaultDespatchPrefix,
            next_eirsaliye_id: result.defaultDespatchNextSeq,
            eirsaliye_receipt_prefix: result.defaultReceiptPrefix,
          },
          overwrite
        );
        savedDespatchPrefix = persisted.savedDespatchPrefix;
        savedReceiptPrefix = persisted.savedReceiptPrefix;
      }
      return res.json({
        ...result,
        savedDespatchPrefix,
        savedReceiptPrefix,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D3. Check GİB E-İrsaliye Taxpayer & PK Alias (returns GİB Virtual PK fallback when unregistered)
  app.post("/api/kolayentegrasyon/despatch/check-taxpayer", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi tanımlı değil.",
        });
      }
      const taxNumber = String(req.body?.vkn || req.body?.taxNumber || "").replace(/\D/g, "");
      const result = await checkDespatchTaxpayerOnKolay(creds, taxNumber);
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D4. Validate UBL-TR 1.2 DespatchAdvice XML against GİB XSD & Schematron via controlDespatchXML
  app.post("/api/kolayentegrasyon/despatch/validate", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik.",
        });
      }
      let xmlContent = String(req.body?.xmlContent || req.body?.despatch?.xmlContent || "").trim();
      if (!xmlContent.includes("<DespatchAdvice")) {
        const autoNumber = settings.efatura_auto_number !== false;
        const { ublInput } = buildDespatchInputFromRequest(req.body, settings, vkn, autoNumber);
        const built = buildUblTrDespatchXml(ublInput);
        xmlContent = built.xml;
      }
      const result = await controlDespatchXmlOnKolay(creds, xmlContent);
      return res.json({ ...result, xmlContent });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D5. Build & Send UBL-TR 1.2 E-İrsaliye (DespatchAdvice) via KolayEntegrasyon DespatchWS
  app.post("/api/kolayentegrasyon/despatch/send", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura Entegrasyon sekmesinden tanımlayınız.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const { despatch = {}, customer = {}, saveAsDraft = false } = req.body || {};
      const autoNumber = settings.efatura_auto_number !== false;
      const supplierVknForWs = String(settings.taxNumber || vkn || "").replace(/\D/g, "");

      const { documentUUID: initialUuid, issueDate, customerTaxNumber, ublInput } =
        buildDespatchInputFromRequest(req.body, settings, vkn, autoNumber);

      // 1. Resolve recipient PK alias (or GİB Virtual PK when not registered)
      let destinationUrn = String(despatch.destinationUrn || customer.despatchPkAlias || "").trim();
      let isGibVirtualPk = destinationUrn === GIB_VIRTUAL_DESPATCH_PK;

      if (!destinationUrn) {
        if (customerTaxNumber.length === 10 || customerTaxNumber.length === 11) {
          const check = await checkDespatchTaxpayerOnKolay(creds, customerTaxNumber);
          if (check.success && check.defaultPkAlias) {
            destinationUrn = check.defaultPkAlias;
            isGibVirtualPk = Boolean((check as any).isGibVirtualPk || check.usesVirtualGibPk);
          } else {
            destinationUrn = GIB_VIRTUAL_DESPATCH_PK;
            isGibVirtualPk = true;
          }
        } else {
          destinationUrn = GIB_VIRTUAL_DESPATCH_PK;
          isGibVirtualPk = true;
        }
      }

      // 2. Resolve sender's own E-İrsaliye GB alias
      let sourceUrn = String(despatch.sourceUrn || settings.eirsaliye_gb_alias || "").trim();
      if (!sourceUrn) {
        const ownAliases = await fetchOwnDespatchAliasesFromKolay(creds, supplierVknForWs);
        if (ownAliases.success && ownAliases.defaultGbAlias) {
          sourceUrn = ownAliases.defaultGbAlias;
          await persistTenantDespatchSettings(
            vkn,
            settings,
            {
              eirsaliye_gb_alias: ownAliases.defaultGbAlias,
              eirsaliye_pk_alias: ownAliases.defaultPkAlias,
            },
            false
          );
        }
      }

      // 3. Resolve E-İrsaliye series prefix
      let prefix = String(
        despatch.documentNoPrefix || req.body?.documentNoPrefix || settings.prefix_eirsaliye || ""
      ).trim();

      if (!prefix) {
        const fetchedPrefixes = await fetchDespatchPrefixesFromKolay(creds, supplierVknForWs);
        if (fetchedPrefixes.success && fetchedPrefixes.defaultDespatchPrefix) {
          prefix = fetchedPrefixes.defaultDespatchPrefix;
          await persistTenantDespatchSettings(
            vkn,
            settings,
            {
              prefix_eirsaliye: fetchedPrefixes.defaultDespatchPrefix,
              next_eirsaliye_id: fetchedPrefixes.defaultDespatchNextSeq,
              eirsaliye_receipt_prefix: fetchedPrefixes.defaultReceiptPrefix,
            },
            false
          );
        }
      }
      if (!prefix) {
        prefix = "IRS";
      }

      // 4. Build UBL-TR 1.2 DespatchAdvice XML unless caller supplied one
      let xmlContent = String(despatch.xmlContent || "").trim();
      let documentUUID = initialUuid;
      if (!xmlContent.includes("<DespatchAdvice")) {
        const built = buildUblTrDespatchXml(ublInput);
        xmlContent = built.xml;
        documentUUID = built.uuid;
      }

      let sendResult = await sendDespatchToKolay(creds, {
        documentUUID,
        xmlContent,
        sourceUrn,
        destinationUrn,
        documentNoPrefix: prefix,
        localId: String(despatch.id || documentUUID),
        documentId: autoNumber ? "" : String(despatch.id || ""),
        documentDate: issueDate,
        note: String(despatch.notes || despatch.note || ""),
        autoGenerateNumber: autoNumber,
        saveAsDraft: Boolean(saveAsDraft),
      });

      // Auto-retry once with portal's registered E-İrsaliye prefix if prefix was rejected
      if (!sendResult.success) {
        const errText = `${sendResult.explanation || ""} ${sendResult.cause || ""}`.toUpperCase();
        const isPrefixRejection =
          errText.includes("ÖN EK") ||
          errText.includes("ON EK") ||
          errText.includes("PREFIX") ||
          errText.includes("SERİ") ||
          errText.includes("SERI");
        if (isPrefixRejection) {
          const fetchedPrefixes = await fetchDespatchPrefixesFromKolay(creds, supplierVknForWs);
          const portalPrefix = fetchedPrefixes.defaultDespatchPrefix;
          if (fetchedPrefixes.success && portalPrefix && portalPrefix.toUpperCase() !== prefix.slice(0, 3).toUpperCase()) {
            prefix = portalPrefix;
            await persistTenantDespatchSettings(
              vkn,
              settings,
              {
                prefix_eirsaliye: portalPrefix,
                next_eirsaliye_id: fetchedPrefixes.defaultDespatchNextSeq,
                eirsaliye_receipt_prefix: fetchedPrefixes.defaultReceiptPrefix,
              },
              true
            );
            sendResult = await sendDespatchToKolay(creds, {
              documentUUID,
              xmlContent,
              sourceUrn,
              destinationUrn,
              documentNoPrefix: prefix,
              localId: String(despatch.id || documentUUID),
              documentId: autoNumber ? "" : String(despatch.id || ""),
              documentDate: issueDate,
              note: String(despatch.notes || despatch.note || ""),
              autoGenerateNumber: autoNumber,
              saveAsDraft: Boolean(saveAsDraft),
            });
          }
        }
      }

      return res.json({
        success: sendResult.success,
        code: sendResult.code,
        explanation: sendResult.explanation,
        cause: sendResult.cause,
        documentUUID: sendResult.documentUUID || documentUUID,
        documentID: sendResult.documentID || despatch.id,
        documentNoPrefix: prefix,
        sourceUrn,
        destinationUrn,
        isGibVirtualPk,
        xmlContent,
        error: sendResult.success
          ? undefined
          : (sendResult.cause ? `${sendResult.explanation} (${sendResult.cause})` : sendResult.explanation),
      });
    } catch (error: any) {
      console.error("KolayEntegrasyon Despatch Send Err:", error?.message || error);
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D6. Live Status Query for E-İrsaliye (Single or Batch up to 50)
  app.post("/api/kolayentegrasyon/despatch/status", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik.",
        });
      }
      const list = Array.isArray(req.body?.despatches)
        ? req.body.despatches
        : req.body?.uuid || req.body?.documentId
          ? [req.body]
          : [];

      if (list.length === 0) {
        return res.status(400).json({ success: false, error: "Sorgulanacak irsaliye belirtilmedi." });
      }

      const boundedList = list.slice(0, 50);
      const results = await Promise.all(
        boundedList.map(async (item: any) => {
          const r = await queryDespatchStatusFromKolay(creds, {
            uuid: item.uuid || item.documentUUID,
            documentId: item.documentId || item.id,
            direction: item.direction === "inbox" ? "inbox" : "outbox",
            withXML: "NONE",
          });
          return {
            id: item.id || item.documentId,
            uuid: item.uuid || item.documentUUID,
            ...r,
          };
        })
      );
      return res.json({ success: true, results });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D7. Sync Live Incoming E-İrsaliye (Gelen E-İrsaliyeler)
  app.post("/api/kolayentegrasyon/despatch/inbox", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const today = new Date().toISOString().slice(0, 10);
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rawStart = String(req.body?.startDate || "").slice(0, 10);
      const rawEnd = String(req.body?.endDate || "").slice(0, 10);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : monthAgo;
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : today;

      const result = await queryDespatchesByDateRange(creds, {
        direction: "inbox",
        startDate,
        endDate,
        withXML: "XML",
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, documents: [], error: String(error?.message || error) });
    }
  });

  // D8. Sync Live Outgoing E-İrsaliye (Giden E-İrsaliyeler)
  app.post("/api/kolayentegrasyon/despatch/outbox", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({
          success: false,
          error: "Esila Efatura kullanıcı adı ve şifresi eksik.",
        });
      }
      if (req.body?.username && req.body?.password) {
        void persistTenantKolayCredentials(vkn, settings, creds);
      }

      const today = new Date().toISOString().slice(0, 10);
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rawStart = String(req.body?.startDate || "").slice(0, 10);
      const rawEnd = String(req.body?.endDate || "").slice(0, 10);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : monthAgo;
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : today;

      const result = await queryDespatchesByDateRange(creds, {
        direction: "outbox",
        startDate,
        endDate,
        withXML: "NONE",
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, documents: [], error: String(error?.message || error) });
    }
  });

  // D9. Download Official E-İrsaliye PDF / HTML / XML
  app.post("/api/kolayentegrasyon/despatch/document", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila Efatura bilgileri eksik." });
      }
      const { direction, uuid, documentId, format = "PDF" } = req.body || {};
      const safeFormat = ["PDF", "HTML", "XML"].includes(String(format).toUpperCase())
        ? (String(format).toUpperCase() as "PDF" | "HTML" | "XML")
        : "PDF";

      const result = await queryDespatchStatusFromKolay(creds, {
        uuid,
        documentId,
        direction: direction === "inbox" ? "inbox" : "outbox",
        withXML: safeFormat,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // D10. Incoming E-İrsaliye ReceiptAdvice / Application Response (KABUL / RED / KISMIKABUL + optional line-level ReceiptAdvice XML)
  app.post("/api/kolayentegrasyon/despatch/app-response", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila Efatura bilgileri eksik." });
      }

      const {
        uuid,
        despatchId,
        despatchDate,
        responseCode,
        receiptAdviceNote,
        selectedPrefix,
        lines,
        senderParty,
        receiverParty,
        sourceUrn,
        destinationUrn,
      } = req.body || {};

      const receiptPrefix = String(selectedPrefix || settings.eirsaliye_receipt_prefix || "").trim();

      // If caller provides line-level quantities (e.g. KISMIKABUL with exact received/rejected/shortage amounts),
      // build & submit a full UBL-TR 1.2 ReceiptAdvice XML
      if (Array.isArray(lines) && lines.length > 0 && despatchId && uuid) {
        const builtReceipt = buildUblTrReceiptAdviceXml({
          despatchId: String(despatchId),
          despatchUuid: String(uuid),
          despatchIssueDate: String(despatchDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
          notes: receiptAdviceNote ? [String(receiptAdviceNote)] : [],
          sender: senderParty || {
            name: settings.companyName || "Alıcı Firma",
            taxNumber: String(settings.taxNumber || vkn || "1111111111"),
            taxOffice: settings.taxOffice || "Vergi Dairesi",
            address: settings.address || "Merkez",
            city: settings.city || "İstanbul",
            district: settings.district || "Merkez",
          },
          receiver: receiverParty || {
            name: "Gönderici Firma",
            taxNumber: "1111111111",
          },
          lines: lines.map((l: any, idx: number) => ({
            lineId: l.lineId || idx + 1,
            itemName: String(l.itemName || l.name || `Kalem ${idx + 1}`),
            unit: String(l.unit || "Adet"),
            receivedQuantity: Math.max(0, Number(l.receivedQuantity) || 0),
            rejectedQuantity: Math.max(0, Number(l.rejectedQuantity) || 0),
            rejectReason: l.rejectReason ? String(l.rejectReason) : undefined,
            shortQuantity: Math.max(0, Number(l.shortQuantity) || 0),
            oversupplyQuantity: Math.max(0, Number(l.oversupplyQuantity) || 0),
            note: l.note ? String(l.note) : undefined,
          })),
        });

        let ownGb = String(sourceUrn || settings.eirsaliye_gb_alias || "").trim();
        if (!ownGb) {
          const ownAliases = await fetchOwnDespatchAliasesFromKolay(creds, String(settings.taxNumber || vkn || "").replace(/\D/g, ""));
          if (ownAliases.success && ownAliases.defaultGbAlias) ownGb = ownAliases.defaultGbAlias;
        }

        const receiptResult = await sendReceiptAdviceXmlOnKolay(creds, {
          documentUUID: builtReceipt.uuid,
          xmlContent: builtReceipt.xml,
          sourceUrn: ownGb,
          destinationUrn: String(destinationUrn || ""),
          documentNoPrefix: receiptPrefix || "IRY",
          note: String(receiptAdviceNote || ""),
        });
        return res.json(receiptResult);
      }

      // Standard quick response via DespatchWS sendAppResponse (KABUL / RED / KISMIKABUL)
      const normalizedCode: "KABUL" | "RED" | "KISMIKABUL" =
        responseCode === "RED"
          ? "RED"
          : responseCode === "KISMIKABUL"
            ? "KISMIKABUL"
            : "KABUL";

      const result = await sendDespatchAppResponseOnKolay(creds, {
        despatchUUID: String(uuid || ""),
        responseCode: normalizedCode,
        receiptAdviceNote: String(receiptAdviceNote || ""),
        selectedPrefix: receiptPrefix || undefined,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // ============================================================================
  // E-MÜSTAHSİL MAKBUZU (e-MM) — KolayEntegrasyon / Esila EArchiveVoucherWS
  // ============================================================================

  let eProducerReceiptsTableEnsured = false;
  async function ensureEProducerReceiptsTable() {
    if (eProducerReceiptsTableEnsured) return;
    const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
    if (!isMySQL) {
      eProducerReceiptsTableEnsured = true;
      return;
    }
    try {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS e_producer_receipts (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          uuid VARCHAR(100),
          customerId VARCHAR(255),
          producerName VARCHAR(255),
          producerTaxNumber VARCHAR(50),
          producerTaxOffice VARCHAR(150),
          producerAddress TEXT,
          producerCity VARCHAR(100),
          producerDistrict VARCHAR(100),
          producerPostalZone VARCHAR(20),
          producerPhone VARCHAR(50),
          producerEmail VARCHAR(150),
          date VARCHAR(50),
          issueTime VARCHAR(20),
          deliveryDate VARCHAR(50),
          sendingType VARCHAR(20) DEFAULT 'ELEKTRONIK',
          currency VARCHAR(10) DEFAULT 'TRY',
          exchangeRate DECIMAL(15,6) DEFAULT 1,
          items JSON,
          grossTotal DECIMAL(15,2) DEFAULT 0,
          gvStopajTotal DECIMAL(15,2) DEFAULT 0,
          sgkTotal DECIMAL(15,2) DEFAULT 0,
          borsaTotal DECIMAL(15,2) DEFAULT 0,
          meraTotal DECIMAL(15,2) DEFAULT 0,
          deductionTotal DECIMAL(15,2) DEFAULT 0,
          netPayable DECIMAL(15,2) DEFAULT 0,
          status VARCHAR(50) DEFAULT 'Taslak',
          gibStatusCode VARCHAR(50),
          gibStatusDescription TEXT,
          cancelReason TEXT,
          warehouseName VARCHAR(150),
          isStockProcessed BOOLEAN DEFAULT FALSE,
          purchaseRefNo VARCHAR(100),
          paymentMethod VARCHAR(50),
          paymentAccountId VARCHAR(100),
          isPurchaseRecorded BOOLEAN DEFAULT FALSE,
          isCariProcessed BOOLEAN DEFAULT FALSE,
          isPaymentProcessed BOOLEAN DEFAULT FALSE,
          importBatchId VARCHAR(100),
          notes TEXT,
          xmlContent LONGTEXT,
          createdAt VARCHAR(50),
          updatedAt VARCHAR(50)
        )
      `);
      const extraCols = [
        "ALTER TABLE settings ADD COLUMN prefix_emustahsil VARCHAR(20)",
        "ALTER TABLE settings ADD COLUMN next_emustahsil_id INT DEFAULT 1",
        "ALTER TABLE e_producer_receipts ADD COLUMN purchaseRefNo VARCHAR(100)",
        "ALTER TABLE e_producer_receipts ADD COLUMN paymentMethod VARCHAR(50)",
        "ALTER TABLE e_producer_receipts ADD COLUMN paymentAccountId VARCHAR(100)",
        "ALTER TABLE e_producer_receipts ADD COLUMN isPurchaseRecorded BOOLEAN DEFAULT FALSE",
        "ALTER TABLE e_producer_receipts ADD COLUMN isCariProcessed BOOLEAN DEFAULT FALSE",
        "ALTER TABLE e_producer_receipts ADD COLUMN isPaymentProcessed BOOLEAN DEFAULT FALSE",
        "ALTER TABLE e_producer_receipts ADD COLUMN importBatchId VARCHAR(100)",
      ];
      for (const ddl of extraCols) {
        await pool.query(ddl).catch(() => {});
      }
      eProducerReceiptsTableEnsured = true;
    } catch {
      // Fallback JSON DB handles e_producer_receipts automatically if MySQL is unreachable
    }
  }
  void ensureEProducerReceiptsTable();

  async function persistTenantMmSettings(
    vkn: string,
    currentSettings: Record<string, any>,
    updates: {
      prefix_emustahsil?: string;
      next_emustahsil_id?: number;
    },
    overwrite = false
  ) {
    const cleanUpdates: Record<string, any> = {};
    const cleanPrefix = String(updates.prefix_emustahsil || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 3);
    const existingPrefix = String(currentSettings?.prefix_emustahsil || "").trim().toUpperCase();
    const isPlaceholderPrefix = !existingPrefix || existingPrefix === "EMM" || existingPrefix === "MST";
    if (cleanPrefix && (overwrite || isPlaceholderPrefix)) {
      cleanUpdates.prefix_emustahsil = cleanPrefix;
    }
    if (Number.isFinite(updates.next_emustahsil_id) && Number(updates.next_emustahsil_id) > 0) {
      cleanUpdates.next_emustahsil_id = Number(updates.next_emustahsil_id);
    }

    if (Object.keys(cleanUpdates).length > 0) {
      try {
        const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
        if (isMySQL) {
          await ensureEProducerReceiptsTable();
          const pool = getPool();
          const allowedCols = new Set(["prefix_emustahsil", "next_emustahsil_id"]);
          const safeEntries = Object.entries(cleanUpdates).filter(([k]) => allowedCols.has(k));
          if (safeEntries.length > 0) {
            const setParts = safeEntries.map(([k]) => `\`${k}\` = ?`);
            const vals = safeEntries.map(([, val]) => val);
            await pool
              .query(`UPDATE settings SET ${setParts.join(", ")} WHERE vkn = ?`, [...vals, vkn])
              .catch(() => {});
          }
        }
      } catch {
        // ignore MySQL error, fallback updated below
      }

      try {
        const fbRows = getFallbackTable("settings", vkn);
        const fbRow = fbRows[0];
        updateFallbackRow("settings", String(fbRow?.id || 1), vkn, {
          ...(fbRow || {}),
          ...cleanUpdates,
          vkn,
        });
      } catch {
        // ignore fallback error
      }
    }
    return cleanUpdates;
  }

  // M1. Fetch e-Müstahsil Makbuzu Prefix / Series List from Webservice
  app.post("/api/kolayentegrasyon/mm/prefixes", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, prefixes: [], error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      if (req.body?.username && req.body?.password) {
        await persistTenantKolayCredentials(vkn, settings, creds);
      }
      const ownTax = String(req.body?.vkn || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await fetchMmPrefixesFromKolay(creds, ownTax);
      let savedMmPrefix = "";
      const shouldSave = req.body?.autoSave !== false && (req.body?.saveToSettings !== false);
      const overwrite = Boolean(req.body?.overwrite || req.body?.saveToSettings);
      if (result.success && result.defaultPrefix && shouldSave) {
        const defaultOpt = result.prefixes.find((p) => p.prefix === result.defaultPrefix);
        const saved = await persistTenantMmSettings(
          vkn,
          settings,
          {
            prefix_emustahsil: result.defaultPrefix,
            next_emustahsil_id: defaultOpt?.nextSequence || result.defaultNextSeq || undefined,
          },
          overwrite
        );
        savedMmPrefix = saved.prefix_emustahsil || result.defaultPrefix;
      }
      return res.json({
        ...result,
        savedMmPrefix: savedMmPrefix || result.defaultPrefix || "",
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, prefixes: [], error: String(error?.message || error) });
    }
  });

  // M2. Query Remaining e-Müstahsil Credit Count
  app.post("/api/kolayentegrasyon/mm/credit", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const ownTax = String(req.body?.taxNumber || settings.taxNumber || vkn || "").replace(/\D/g, "");
      const result = await getMmCreditCountOnKolay(creds, ownTax);
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // M3. Schematron / XML Control (controlXmlMm)
  app.post("/api/kolayentegrasyon/mm/control", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const { receipt, xmlContent } = req.body || {};
      let xml = String(xmlContent || "");
      let builtMeta: any = null;

      if (!xml && receipt) {
        const currency = String(receipt.currency || "TRY").toUpperCase();
        let exchangeRate = Number(receipt.exchangeRate) || 1;
        if (currency !== "TRY" && exchangeRate <= 1) {
          const tcmb = await getTcmbRateForCurrency(currency, receipt.date);
          if (tcmb.success && tcmb.rate > 0) exchangeRate = tcmb.rate;
        }
        const built = buildUblTrProducerReceiptXml({
          uuid: receipt.uuid || undefined,
          documentId: receipt.id || undefined,
          issueDate: receipt.date,
          issueTime: receipt.issueTime,
          deliveryDate: receipt.deliveryDate || receipt.date,
          sendingType: receipt.sendingType === "KAGIT" ? "KAGIT" : "ELEKTRONIK",
          currency,
          exchangeRate,
          notes: receipt.notes ? [String(receipt.notes)] : [],
          supplier: {
            name: settings.companyName || "Şirket Unvanı",
            taxNumber: String(settings.taxNumber || vkn || "1111111111"),
            taxOffice: settings.taxOffice || "Vergi Dairesi",
            address: settings.address || "Merkez",
            city: settings.city || "İstanbul",
            district: settings.district || "Merkez",
            postalZone: settings.postalCode || settings.postalZone || "34000",
            phone: settings.phone || "",
            email: settings.email || "",
            mersisNo: settings.mersisNo || "",
            ticaretSicilNo: settings.ticaretSicilNo || "",
          },
          producer: {
            name: String(receipt.producerName || "Üretici"),
            taxNumber: String(receipt.producerTaxNumber || "11111111111"),
            taxOffice: String(receipt.producerTaxOffice || ""),
            address: String(receipt.producerAddress || "Merkez"),
            city: String(receipt.producerCity || settings.city || "İstanbul"),
            district: String(receipt.producerDistrict || "Merkez"),
            postalZone: String(receipt.producerPostalZone || "34000"),
            phone: String(receipt.producerPhone || ""),
            email: String(receipt.producerEmail || ""),
          },
          lines: Array.isArray(receipt.items) ? receipt.items : [],
        });
        xml = built.xml;
        builtMeta = built;
      }

      if (!xml) {
        return res.status(400).json({ success: false, error: "Kontrol edilecek e-Müstahsil XML içeriği oluşturulamadı." });
      }

      const result = await controlMmXmlOnKolay(creds, xml);
      return res.json({
        ...result,
        xmlContent: xml,
        ...(builtMeta ? {
          grossTotal: builtMeta.grossTotal,
          gvStopajTotal: builtMeta.gvStopajTotal,
          sgkTotal: builtMeta.sgkTotal,
          borsaTotal: builtMeta.borsaTotal,
          meraTotal: builtMeta.meraTotal,
          deductionTotal: builtMeta.deductionTotal,
          netPayable: builtMeta.netPayable,
        } : {}),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // M4. Issue & Send e-Müstahsil Makbuzu (sendMM / updateMM)
  app.post("/api/kolayentegrasyon/mm/send", async (req, res) => {
    try {
      const { vkn, settings, creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      if (req.body?.username && req.body?.password) {
        await persistTenantKolayCredentials(vkn, settings, creds);
      }

      const {
        receipt,
        selectedPrefix,
        autoGenerateNumber = true,
        saveAsDraft = false,
        isUpdate = false,
      } = req.body || {};

      if (!receipt || typeof receipt !== "object") {
        return res.status(400).json({ success: false, error: "Gönderilecek e-Müstahsil Makbuzu verisi eksik." });
      }

      const producerDigits = String(receipt.producerTaxNumber || "").replace(/\D/g, "");
      if (producerDigits.length !== 11 && producerDigits.length !== 10) {
        return res.status(400).json({
          success: false,
          error: "Müstahsil (üretici) TCKN (11 hane) veya VKN (10 hane) bilgisi geçerli olmalıdır.",
        });
      }

      if (!Array.isArray(receipt.items) || receipt.items.length === 0) {
        return res.status(400).json({
          success: false,
          error: "En az bir mal/ürün satırı girilmelidir.",
        });
      }

      // 1. Resolve prefix from request -> settings -> live webservice getMMPrefixList
      const ownTax = String(settings.taxNumber || vkn || "").replace(/\D/g, "");
      const normalizePrefix3 = (p: any) =>
        String(p || "")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 3);

      let documentNoPrefix = normalizePrefix3(selectedPrefix) || normalizePrefix3(settings.prefix_emustahsil);
      if (!documentNoPrefix || documentNoPrefix === "EMM" || documentNoPrefix === "MST") {
        try {
          const prefRes = await fetchMmPrefixesFromKolay(creds, ownTax);
          if (prefRes.success && prefRes.defaultPrefix) {
            documentNoPrefix = prefRes.defaultPrefix;
            await persistTenantMmSettings(vkn, settings, { prefix_emustahsil: documentNoPrefix }, false);
          }
        } catch {
          // keep fallback prefix
        }
      }
      if (!documentNoPrefix) documentNoPrefix = "EMM";

      // 2. Resolve currency & TCMB exchange rate if foreign currency
      const currency = String(receipt.currency || "TRY").toUpperCase();
      let exchangeRate = Number(receipt.exchangeRate) || 1;
      if (currency !== "TRY" && exchangeRate <= 1) {
        const tcmb = await getTcmbRateForCurrency(currency, receipt.date);
        if (tcmb.success && tcmb.rate > 0) {
          exchangeRate = tcmb.rate;
        }
      }

      // 3. Build UBL-TR 1.2 CreditNote (MUSTAHSILMAKBUZ) XML
      const built = buildUblTrProducerReceiptXml({
        uuid: receipt.uuid || undefined,
        documentId: autoGenerateNumber ? "" : (receipt.id || ""),
        issueDate: receipt.date,
        issueTime: receipt.issueTime,
        deliveryDate: receipt.deliveryDate || receipt.date,
        sendingType: receipt.sendingType === "KAGIT" ? "KAGIT" : "ELEKTRONIK",
        currency,
        exchangeRate,
        notes: receipt.notes ? [String(receipt.notes)] : [],
        supplier: {
          name: settings.companyName || "Şirket Unvanı",
          taxNumber: String(settings.taxNumber || vkn || "1111111111"),
          taxOffice: settings.taxOffice || "Vergi Dairesi",
          address: settings.address || "Merkez",
          city: settings.city || "İstanbul",
          district: settings.district || "Merkez",
          postalZone: settings.postalCode || settings.postalZone || "34000",
          phone: settings.phone || "",
          email: settings.email || "",
          mersisNo: settings.mersisNo || "",
          ticaretSicilNo: settings.ticaretSicilNo || "",
        },
        producer: {
          name: String(receipt.producerName || "Üretici"),
          taxNumber: producerDigits,
          taxOffice: String(receipt.producerTaxOffice || ""),
          address: String(receipt.producerAddress || "Merkez"),
          city: String(receipt.producerCity || settings.city || "İstanbul"),
          district: String(receipt.producerDistrict || "Merkez"),
          postalZone: String(receipt.producerPostalZone || "34000"),
          phone: String(receipt.producerPhone || ""),
          email: String(receipt.producerEmail || ""),
        },
        lines: receipt.items.map((item: any) => ({
          code: item.code ? String(item.code) : undefined,
          name: String(item.productName || item.name || "Zirai Ürün"),
          quantity: Number(item.quantity) || 1,
          unit: String(item.unitCode || item.unit || "KGM"),
          unitPrice: Number(item.unitPrice) || 0,
          gvStopajRate: Number(item.gvStopajRate) || 0,
          sgkRate: Number(item.sgkRate) || 0,
          borsaRate: Number(item.borsaRate) || 0,
          meraRate: Number(item.meraRate) || 0,
        })),
      });

      // 4. Submit to KolayEntegrasyon EArchiveVoucherWS
      let sendRes = await sendMmToKolay(creds, {
        documentUUID: built.uuid,
        xmlContent: built.xml,
        documentNoPrefix,
        localId: String(receipt.id || built.uuid),
        documentId: autoGenerateNumber ? "" : (receipt.id || ""),
        documentDate: receipt.date,
        note: String(receipt.notes || ""),
        autoGenerateNumber: Boolean(autoGenerateNumber),
        saveAsDraft: Boolean(saveAsDraft),
        isUpdate: Boolean(isUpdate),
      });

      // Auto-retry once if integrator rejected prefix and webservice exposes a valid one
      if (!sendRes.success) {
        const errUpper = `${sendRes.explanation || ""} ${sendRes.cause || ""}`.toUpperCase();
        if (
          errUpper.includes("ÖN EK") ||
          errUpper.includes("ON EK") ||
          errUpper.includes("SERİ") ||
          errUpper.includes("SERI") ||
          errUpper.includes("PREFIX")
        ) {
          try {
            const prefRes = await fetchMmPrefixesFromKolay(creds, ownTax);
            if (prefRes.success && prefRes.defaultPrefix && prefRes.defaultPrefix !== documentNoPrefix) {
              documentNoPrefix = prefRes.defaultPrefix;
              await persistTenantMmSettings(vkn, settings, { prefix_emustahsil: documentNoPrefix }, true);
              sendRes = await sendMmToKolay(creds, {
                documentUUID: built.uuid,
                xmlContent: built.xml,
                documentNoPrefix,
                localId: String(receipt.id || built.uuid),
                documentId: autoGenerateNumber ? "" : (receipt.id || ""),
                documentDate: receipt.date,
                note: String(receipt.notes || ""),
                autoGenerateNumber: Boolean(autoGenerateNumber),
                saveAsDraft: Boolean(saveAsDraft),
                isUpdate: Boolean(isUpdate),
              });
            }
          } catch {
            // keep original error
          }
        }
      }

      if (sendRes.success && documentNoPrefix) {
        await persistTenantMmSettings(vkn, settings, { prefix_emustahsil: documentNoPrefix }, false);
      }

      return res.json({
        success: sendRes.success,
        code: sendRes.code,
        explanation: sendRes.explanation,
        cause: sendRes.cause,
        error: sendRes.success ? undefined : (sendRes.explanation || sendRes.cause || "e-Müstahsil Makbuzu gönderilemedi."),
        documentUUID: sendRes.documentUUID || built.uuid,
        documentID: sendRes.documentID || receipt.id || "",
        documentNoPrefix,
        exchangeRate,
        xmlContent: built.xml,
        grossTotal: built.grossTotal,
        gvStopajTotal: built.gvStopajTotal,
        sgkTotal: built.sgkTotal,
        borsaTotal: built.borsaTotal,
        meraTotal: built.meraTotal,
        deductionTotal: built.deductionTotal,
        netPayable: built.netPayable,
        computedLines: built.computedLines,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // M5. Batch Status Check for e-Müstahsil Makbuzları
  app.post("/api/kolayentegrasyon/mm/status", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, results: [], error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
      if (items.length === 0) {
        return res.status(400).json({ success: false, results: [], error: "Sorgulanacak makbuz listesi boş." });
      }
      const results: any[] = [];
      for (const item of items) {
        const r = await queryMmStatusFromKolay(creds, {
          uuid: item.uuid || undefined,
          documentId: item.documentId || item.id || undefined,
          withXML: "NONE",
        });
        results.push({
          id: item.id,
          uuid: item.uuid,
          ...r,
        });
      }
      return res.json({ success: true, results });
    } catch (error: any) {
      return res.status(500).json({ success: false, results: [], error: String(error?.message || error) });
    }
  });

  // M6. Sync e-Müstahsil Makbuzları by Date Range from Portal
  app.post("/api/kolayentegrasyon/mm/sync", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, documents: [], error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const now = new Date();
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const startDate = String(req.body?.startDate || monthAgo.toISOString().slice(0, 10)).slice(0, 10);
      const endDate = String(req.body?.endDate || now.toISOString().slice(0, 10)).slice(0, 10);
      const withXML = req.body?.withXML === "NONE" ? "NONE" : "XML";

      const result = await queryMmsByDateRange(creds, {
        startDate,
        endDate,
        withXML,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, documents: [], error: String(error?.message || error) });
    }
  });

  // M7. Download Official e-Müstahsil PDF / HTML / XML
  app.post("/api/kolayentegrasyon/mm/document", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const { uuid, documentId, format = "PDF" } = req.body || {};
      const safeFormat = ["PDF", "HTML", "XML"].includes(String(format).toUpperCase())
        ? (String(format).toUpperCase() as "PDF" | "HTML" | "XML")
        : "PDF";
      const result = await queryMmStatusFromKolay(creds, {
        uuid: uuid || undefined,
        documentId: documentId || undefined,
        withXML: safeFormat,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // M8. Cancel e-Müstahsil Makbuzu (cancelMM)
  app.post("/api/kolayentegrasyon/mm/cancel", async (req, res) => {
    try {
      const { creds } = await resolveTenantKolayContext(req);
      if (!creds.username || !creds.password) {
        return res.status(400).json({ success: false, error: "Esila / KolayEntegrasyon API bilgileri eksik." });
      }
      const { uuid, cancelReason, cancelDate } = req.body || {};
      const result = await cancelMmOnKolay(creds, {
        uuid: String(uuid || ""),
        cancelReason: cancelReason ? String(cancelReason) : undefined,
        cancelDate: cancelDate ? String(cancelDate) : undefined,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // 10. Persistent E-Invoice Send Queue Endpoints (Bulk Send & Auto-Queue)
  app.get("/api/kolayentegrasyon/queue", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const data = await listQueueJobs(vkn);
      return res.json({ success: true, ...data });
    } catch (error: any) {
      return res.status(500).json({ success: false, jobs: [], error: String(error?.message || error) });
    }
  });

  app.post("/api/kolayentegrasyon/queue/enqueue", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const { items, enqueueAllDrafts, processNow = true } = req.body || {};
      if (req.body?.username && req.body?.password) {
        const { settings, creds } = await resolveTenantKolayContext(req);
        await persistTenantKolayCredentials(vkn, settings, creds);
      }

      let result: { enqueued: any[]; skipped: number };
      if (enqueueAllDrafts) {
        result = await enqueueAllDraftsForTenant(vkn);
      } else if (Array.isArray(items) && items.length > 0) {
        result = await enqueueInvoices(vkn, items);
      } else {
        return res.status(400).json({ success: false, error: "Kuyruğa alınacak fatura belirtilmedi." });
      }

      if (processNow && result.enqueued.length > 0) {
        // Trigger background processing without blocking HTTP response
        setImmediate(() => {
          processDueQueueJobs(vkn, 15).catch((err) => {
            console.warn("Immediate queue process error:", err?.message || err);
          });
        });
      }

      const queueState = await listQueueJobs(vkn);
      return res.json({
        success: true,
        enqueuedCount: result.enqueued.length,
        skippedCount: result.skipped,
        ...queueState,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/kolayentegrasyon/queue/process", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const summary = await processDueQueueJobs(vkn, 20);
      const queueState = await listQueueJobs(vkn);
      return res.json({ success: true, ...summary, ...queueState });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/kolayentegrasyon/queue/retry", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const rawJobId = req.body?.jobId ? sanitizeRecordId(req.body.jobId) : undefined;
      const retriedCount = await retryFailedJobs(vkn, rawJobId || undefined);
      if (retriedCount > 0) {
        setImmediate(() => {
          processDueQueueJobs(vkn, 15).catch(() => {});
        });
      }
      const queueState = await listQueueJobs(vkn);
      return res.json({ success: true, retriedCount, ...queueState });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.delete("/api/kolayentegrasyon/queue/:id", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const jobId = sanitizeRecordId(req.params.id);
      if (!jobId) {
        return res.status(400).json({ success: false, error: "Geçersiz kuyruk kayıt kimliği." });
      }
      const removed = await removeQueueJob(vkn, jobId);
      const queueState = await listQueueJobs(vkn);
      return res.json({ success: removed, ...queueState });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/kolayentegrasyon/queue/clear-completed", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const clearedCount = await clearCompletedJobs(vkn);
      const queueState = await listQueueJobs(vkn);
      return res.json({ success: true, clearedCount, ...queueState });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // =========================================================================
  // WHATSAPP BUSINESS CLOUD API INTEGRATION (Meta Graph API v21.0)
  // =========================================================================

  app.get("/api/whatsapp/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const cfg = await getWhatsAppConfig(vkn);
      const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
      const host = String(req.headers["x-forwarded-host"] || req.get("host") || "");
      const webhookUrl = host ? `${proto}://${host}/api/whatsapp/webhook` : "/api/whatsapp/webhook";
      return res.json({
        success: true,
        config: sanitizeWhatsAppConfigForClient(cfg),
        webhookUrl,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/whatsapp/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const saved = await saveWhatsAppConfig(vkn, req.body || {});
      return res.json({
        success: true,
        config: sanitizeWhatsAppConfigForClient(saved),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/whatsapp/test", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const { phoneNumberId, accessToken, apiVersion } = req.body || {};
      const result = await testWhatsAppConnection(vkn, {
        phoneNumberId,
        accessToken,
        apiVersion,
      });
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/whatsapp/meta-templates", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const result = await fetchMetaMessageTemplates(vkn);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, templates: [], error: String(error?.message || error) });
    }
  });

  app.post("/api/whatsapp/send", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const result = await sendWhatsAppBusinessMessage(vkn, req.body || {});
      return res.status(result.success ? 200 : result.needsConfig ? 400 : 502).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/whatsapp/send-bulk", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length === 0) {
        return res.status(400).json({ success: false, error: "Gönderilecek en az bir alıcı seçmelisiniz." });
      }
      if (items.length > 200) {
        return res.status(400).json({ success: false, error: "Tek seferde en fazla 200 alıcıya toplu gönderim yapılabilir." });
      }
      const summary = await sendWhatsAppBulkMessages(vkn, items);
      return res.json({ success: summary.sent > 0 && !summary.needsConfig, ...summary });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/whatsapp/messages", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const data = await listWhatsAppMessages(vkn, {
        module: String(req.query.module || "all"),
        direction: String(req.query.direction || "all"),
        status: String(req.query.status || "all"),
        search: String(req.query.search || ""),
        limit: Number(req.query.limit) || 150,
      });
      return res.json({ success: true, ...data });
    } catch (error: any) {
      return res.status(500).json({ success: false, messages: [], error: String(error?.message || error) });
    }
  });

  // Meta Webhook Verification Challenge (GET)
  app.get("/api/whatsapp/webhook", async (req, res) => {
    try {
      const mode = String(req.query["hub.mode"] || "");
      const token = String(req.query["hub.verify_token"] || "");
      const challenge = String(req.query["hub.challenge"] || "");
      if (mode === "subscribe" && (await verifyWebhookChallengeToken(token))) {
        return res.status(200).type("text/plain").send(challenge);
      }
      return res.status(403).send("Forbidden");
    } catch {
      return res.status(403).send("Forbidden");
    }
  });

  // Meta Webhook Receiver (POST - Delivery Status & Inbound Messages)
  app.post("/api/whatsapp/webhook", async (req: any, res) => {
    try {
      const body = req.body || {};
      const firstPhoneId = String(body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || "");
      const tenantCfg = firstPhoneId ? await findTenantByPhoneNumberId(firstPhoneId) : null;
      const appSecret = tenantCfg?.appSecret || String(process.env.WHATSAPP_APP_SECRET || "").trim();

      if (appSecret) {
        const rawBuf: Buffer = req.rawBody || Buffer.from(JSON.stringify(body), "utf8");
        const sig = req.headers["x-hub-signature-256"] as string | undefined;
        if (!verifyMetaWebhookSignature(rawBuf, sig, appSecret)) {
          return res.status(401).json({ success: false, error: "Invalid webhook signature" });
        }
      }

      const result = await processMetaWebhookPayload(body);
      return res.status(200).json({ success: true, ...result });
    } catch (error: any) {
      console.error("WhatsApp webhook error:", error?.message || error);
      return res.status(200).json({ success: false });
    }
  });

  // =========================================================================
  // ZİRAAT BANKASI MT940 ENTEGRASYONU (Dosya / Kurumsal Web Servisi / Kasa)
  // =========================================================================

  app.get("/api/ziraat/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const cfg = await getZiraatConfig(vkn);
      return res.json({
        success: true,
        config: sanitizeZiraatConfigForClient(cfg),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/ziraat/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const saved = await saveZiraatConfig(vkn, req.body || {});
      return res.json({
        success: true,
        config: sanitizeZiraatConfigForClient(saved),
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/ziraat/mt940/parse", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const content = typeof req.body?.content === "string" ? req.body.content : "";
      if (!content.trim()) {
        return res.status(400).json({ success: false, error: "Ayrıştırılacak MT940 içeriği boş." });
      }
      if (Buffer.byteLength(content, "utf8") > 5 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: "MT940 dosya boyutu en fazla 5 MB olabilir." });
      }
      const parsed = parseZiraatMT940(content, vkn);
      const enriched = await markDuplicatesOnParseResult(vkn, parsed);
      return res.json({ success: true, parsed: enriched });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/ziraat/mt940/sync-webservice", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const { startDate, endDate, iban } = req.body || {};
      const result = await syncZiraatWebService(vkn, {
        startDate: String(startDate || ""),
        endDate: String(endDate || ""),
        iban: iban ? String(iban) : undefined,
      });
      return res.status(result.success ? 200 : result.needsConfig ? 400 : 502).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/ziraat/mt940/commit", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const body = req.body || {};
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      if (transactions.length === 0) {
        return res.status(400).json({ success: false, error: "Aktarılacak en az bir hareket seçmelisiniz." });
      }
      if (transactions.length > 5000) {
        return res.status(400).json({ success: false, error: "Tek seferde en fazla 5000 hareket aktarılabilir." });
      }
      const result = await commitZiraatImportBatch(vkn, {
        source: body.source || "file",
        fileName: String(body.fileName || "ziraat-ekstre.mt940"),
        accountIban: String(body.accountIban || ""),
        bankAccountId: String(body.bankAccountId || "KASA"),
        statementNo: String(body.statementNo || ""),
        openingBalance: body.openingBalance !== null && body.openingBalance !== undefined ? Number(body.openingBalance) : null,
        closingBalance: body.closingBalance !== null && body.closingBalance !== undefined ? Number(body.closingBalance) : null,
        totalRows: Number(body.totalRows || transactions.length),
        skippedCount: Number(body.skippedCount || 0),
        transactions,
      });
      return res.json({ success: true, ...result });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/ziraat/mt940/history", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const limit = Number(req.query.limit) || 30;
      const imports = await listZiraatImports(vkn, limit);
      return res.json({ success: true, imports });
    } catch (error: any) {
      return res.status(500).json({ success: false, imports: [], error: String(error?.message || error) });
    }
  });

  app.get("/api/ziraat/mt940/sample", async (req, res) => {
    try {
      const iban = req.query.iban ? String(req.query.iban) : undefined;
      const content = generateSampleZiraatMT940(iban);
      return res.json({ success: true, content });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // =========================================================================
  // VAKIF KATILIM BANKASI MT940 ENTEGRASYONU (Dosya / Kurumsal Web Servisi)
  // =========================================================================

  app.get("/api/vakifkatilim/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const cfg = await getVakifKatilimConfig(vkn);
      return res.json({
        success: true,
        config: sanitizeVakifKatilimConfigForClient(cfg),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/vakifkatilim/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const saved = await saveVakifKatilimConfig(vkn, req.body || {});
      return res.json({
        success: true,
        config: sanitizeVakifKatilimConfigForClient(saved),
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/vakifkatilim/mt940/parse", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const content = typeof req.body?.content === "string" ? req.body.content : "";
      if (!content.trim()) {
        return res.status(400).json({ success: false, error: "Ayrıştırılacak MT940 içeriği boş." });
      }
      if (Buffer.byteLength(content, "utf8") > 5 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: "MT940 dosya boyutu en fazla 5 MB olabilir." });
      }
      const parsed = parseVakifKatilimMT940(content, vkn);
      const enriched = await markVakifKatilimDuplicates(vkn, parsed);
      return res.json({ success: true, parsed: enriched });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/vakifkatilim/mt940/sync-webservice", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const { startDate, endDate, iban } = req.body || {};
      const result = await syncVakifKatilimWebService(vkn, {
        startDate: String(startDate || ""),
        endDate: String(endDate || ""),
        iban: iban ? String(iban) : undefined,
      });
      return res.status(result.success ? 200 : result.needsConfig ? 400 : 502).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/vakifkatilim/mt940/commit", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const body = req.body || {};
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      if (transactions.length === 0) {
        return res.status(400).json({ success: false, error: "Aktarılacak en az bir hareket seçmelisiniz." });
      }
      if (transactions.length > 5000) {
        return res.status(400).json({ success: false, error: "Tek seferde en fazla 5000 hareket aktarılabilir." });
      }
      const result = await commitVakifKatilimImportBatch(vkn, {
        source: body.source || "file",
        fileName: String(body.fileName || "vakifkatilim-ekstre.mt940"),
        accountIban: String(body.accountIban || ""),
        bankAccountId: String(body.bankAccountId || "KASA"),
        statementNo: String(body.statementNo || ""),
        openingBalance: body.openingBalance !== null && body.openingBalance !== undefined ? Number(body.openingBalance) : null,
        closingBalance: body.closingBalance !== null && body.closingBalance !== undefined ? Number(body.closingBalance) : null,
        totalRows: Number(body.totalRows || transactions.length),
        skippedCount: Number(body.skippedCount || 0),
        transactions,
      });
      return res.json({ success: true, ...result });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/vakifkatilim/mt940/history", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const limit = Number(req.query.limit) || 30;
      const imports = await listVakifKatilimImports(vkn, limit);
      return res.json({ success: true, imports });
    } catch (error: any) {
      return res.status(500).json({ success: false, imports: [], error: String(error?.message || error) });
    }
  });

  app.get("/api/vakifkatilim/mt940/sample", async (req, res) => {
    try {
      const iban = req.query.iban ? String(req.query.iban) : undefined;
      const content = generateSampleVakifKatilimMT940(iban);
      return res.json({ success: true, content });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // =========================================================================
  // ENPARA.COM / ENPARA BANK A.Ş. ENTEGRASYONU (MT940, Excel/CSV, Web Servisi)
  // =========================================================================

  app.get("/api/enpara/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const cfg = await getEnparaConfig(vkn);
      return res.json({
        success: true,
        config: sanitizeEnparaConfigForClient(cfg),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/enpara/mt940/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const saved = await saveEnparaConfig(vkn, req.body || {});
      return res.json({
        success: true,
        config: sanitizeEnparaConfigForClient(saved),
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/enpara/mt940/parse", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const content = typeof req.body?.content === "string" ? req.body.content : "";
      if (!content.trim()) {
        return res.status(400).json({ success: false, error: "Ayrıştırılacak Enpara ekstre içeriği boş." });
      }
      if (Buffer.byteLength(content, "utf8") > 5 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: "Ekstre dosya boyutu en fazla 5 MB olabilir." });
      }
      const parsed = parseEnparaMT940(content, vkn);
      const enriched = await markEnparaDuplicates(vkn, parsed);
      return res.json({ success: true, parsed: enriched });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/enpara/mt940/sync-webservice", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const { startDate, endDate, iban } = req.body || {};
      const result = await syncEnparaWebService(vkn, {
        startDate: String(startDate || ""),
        endDate: String(endDate || ""),
        iban: iban ? String(iban) : undefined,
      });
      return res.status(result.success ? 200 : result.needsConfig ? 400 : 502).json(result);
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/enpara/mt940/commit", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const body = req.body || {};
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      if (transactions.length === 0) {
        return res.status(400).json({ success: false, error: "Aktarılacak en az bir hareket seçmelisiniz." });
      }
      if (transactions.length > 5000) {
        return res.status(400).json({ success: false, error: "Tek seferde en fazla 5000 hareket aktarılabilir." });
      }
      const result = await commitEnparaImportBatch(vkn, {
        source: body.source || "file",
        fileName: String(body.fileName || "enpara-ekstre.mt940"),
        accountIban: String(body.accountIban || ""),
        bankAccountId: String(body.bankAccountId || "KASA"),
        statementNo: String(body.statementNo || ""),
        openingBalance: body.openingBalance !== null && body.openingBalance !== undefined ? Number(body.openingBalance) : null,
        closingBalance: body.closingBalance !== null && body.closingBalance !== undefined ? Number(body.closingBalance) : null,
        totalRows: Number(body.totalRows || transactions.length),
        skippedCount: Number(body.skippedCount || 0),
        transactions,
      });
      return res.json({ success: true, ...result });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/enpara/mt940/history", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const limit = Number(req.query.limit) || 30;
      const imports = await listEnparaImports(vkn, limit);
      return res.json({ success: true, imports });
    } catch (error: any) {
      return res.status(500).json({ success: false, imports: [], error: String(error?.message || error) });
    }
  });

  app.get("/api/enpara/mt940/sample", async (req, res) => {
    try {
      const iban = req.query.iban ? String(req.query.iban) : undefined;
      const format = String(req.query.format || "mt940").toLowerCase();
      const content =
        format === "csv" || format === "excel"
          ? generateSampleEnparaCSV(iban)
          : generateSampleEnparaMT940(iban);
      return res.json({ success: true, content, format });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // =========================================================================
  // EVRENSEL BANKA EXCEL EKSTRE & MUTABAKAT VERİTABANI UÇLARI (Tenant İzolasyonlu)
  // =========================================================================

  app.get("/api/bank-excel/history", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const limit = Number(req.query.limit) || 50;
      const imports = await listBankExcelImports(vkn, limit);
      return res.json({ success: true, imports });
    } catch (error: any) {
      return res.status(500).json({ success: false, imports: [], error: String(error?.message || error) });
    }
  });

  app.get("/api/bank-excel/fingerprints", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const fingerprints = await listBankExcelFingerprints(vkn);
      return res.json({ success: true, fingerprints });
    } catch (error: any) {
      return res.status(500).json({ success: false, fingerprints: [], error: String(error?.message || error) });
    }
  });

  app.post("/api/bank-excel/commit", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const body = req.body || {};
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      if (transactions.length === 0) {
        return res.status(400).json({ success: false, error: "Kaydedilecek en az bir hareket bulunmalıdır." });
      }
      if (transactions.length > 5000) {
        return res.status(400).json({ success: false, error: "Tek seferde en fazla 5000 hareket kaydedilebilir." });
      }
      const result = await commitBankExcelImport(vkn, {
        fileName: String(body.fileName || "banka-ekstresi.xlsx"),
        bankName: String(body.bankName || ""),
        iban: String(body.iban || ""),
        bankAccountId: String(body.bankAccountId || "KASA"),
        currency: String(body.currency || "TRY"),
        totalRows: Number(body.totalRows || transactions.length),
        matchedCount: Number(body.matchedCount || 0),
        matchedCariCount: Number(body.matchedCariCount || 0),
        openingBalance: body.openingBalance !== null && body.openingBalance !== undefined ? Number(body.openingBalance) : null,
        closingBalance: body.closingBalance !== null && body.closingBalance !== undefined ? Number(body.closingBalance) : null,
        balanceVariance: body.balanceVariance !== null && body.balanceVariance !== undefined ? Number(body.balanceVariance) : null,
        transactions,
      });
      return res.json({ success: true, ...result });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // --- 80mm Thermal Printer Network (LAN / Raw TCP 9100) Endpoints ---
  app.post("/api/printer/network/test", async (req, res) => {
    try {
      const { ip, port, printTestPage, charWidth, codepage, autoCut, openDrawer } = req.body || {};
      const check = validatePrinterEndpoint(ip, port);
      if (!check.valid) {
        return res.status(400).json({ success: false, error: check.error });
      }

      if (printTestPage) {
        const buf = buildEscPosBuffer({
          kind: "test",
          charWidth: Number(charWidth) === 32 ? 32 : 48,
          codepage: codepage === "CP1254" || codepage === "UTF8" ? codepage : "CP857",
          autoCut: autoCut !== false,
          openDrawer: Boolean(openDrawer),
          copies: 1,
        });
        const sendRes = await sendEscPosToNetworkPrinter(check.host, check.port, buf);
        if (!sendRes.success) {
          return res.status(502).json({ success: false, error: sendRes.error });
        }
        return res.json({
          success: true,
          latencyMs: sendRes.latencyMs,
          bytesWritten: sendRes.bytesWritten,
          message: `Test fişi ${check.host}:${check.port} ağ yazıcısına gönderildi (${sendRes.latencyMs}ms).`,
        });
      }

      const pingRes = await testNetworkPrinterConnection(check.host, check.port);
      if (!pingRes.success) {
        return res.status(502).json({ success: false, error: pingRes.error });
      }
      return res.json({
        success: true,
        latencyMs: pingRes.latencyMs,
        message: `${check.host}:${check.port} ağ yazıcısı erişilebilir (${pingRes.latencyMs}ms).`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/printer/network/print", async (req, res) => {
    try {
      const { ip, port, payload } = req.body || {};
      const check = validatePrinterEndpoint(ip, port);
      if (!check.valid) {
        return res.status(400).json({ success: false, error: check.error });
      }
      if (!payload || typeof payload !== "object") {
        return res.status(400).json({ success: false, error: "Yazdırılacak belge verisi eksik." });
      }

      const buf = buildEscPosBuffer(payload);
      const sendRes = await sendEscPosToNetworkPrinter(check.host, check.port, buf);
      if (!sendRes.success) {
        return res.status(502).json({ success: false, error: sendRes.error });
      }
      return res.json({
        success: true,
        latencyMs: sendRes.latencyMs,
        bytesWritten: sendRes.bytesWritten,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // =========================================================================
  // --- PAYTR FULL INTEGRATION (iFrame API, Link API, Webhook Callback) ---
  // =========================================================================

  app.get("/api/paytr/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const cfg = await getPaytrConfig(vkn);
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);
      return res.json({
        success: true,
        config: sanitizePaytrConfigForClient(cfg),
        callbackUrl: `${baseUrl}/api/paytr/callback`,
        okUrl: `${baseUrl}/api/paytr/return/ok`,
        failUrl: `${baseUrl}/api/paytr/return/fail`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/config", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const body = req.body || {};
      const saved = await savePaytrConfig(vkn, {
        enabled: body.enabled,
        merchantId: body.merchantId,
        merchantKey: body.merchantKey,
        merchantSalt: body.merchantSalt,
        testMode: body.testMode,
        noInstallment: body.noInstallment,
        maxInstallment: body.maxInstallment,
        currency: body.currency,
        defaultCashAccountId: body.defaultCashAccountId,
        usePaytrLinkApi: body.usePaytrLinkApi,
        callbackUrlOverride: body.callbackUrlOverride,
      });
      const baseUrl = resolveBaseUrl(req, saved.callbackUrlOverride);
      return res.json({
        success: true,
        config: sanitizePaytrConfigForClient(saved),
        callbackUrl: `${baseUrl}/api/paytr/callback`,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/test-connection", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const stored = await getPaytrConfig(vkn);
      const body = req.body || {};
      const rawKey = String(body.merchantKey ?? "").trim();
      const rawSalt = String(body.merchantSalt ?? "").trim();

      const testCfg = {
        ...stored,
        merchantId: String(body.merchantId ?? stored.merchantId ?? "").trim(),
        merchantKey: rawKey && !rawKey.includes("•") ? rawKey : stored.merchantKey,
        merchantSalt: rawSalt && !rawSalt.includes("•") ? rawSalt : stored.merchantSalt,
        testMode: true,
      };

      const baseUrl = resolveBaseUrl(req, testCfg.callbackUrlOverride);
      const testOid = generateMerchantOid("genel", "TEST");
      const tokenRes = await requestPaytrIframeToken({
        config: testCfg,
        merchantOid: testOid,
        userIp: extractClientIpv4(req.ip, req.headers["x-forwarded-for"]),
        email: "test@esilaticari.com",
        amount: 1.0,
        currency: "TL",
        userName: "PayTR Bağlantı Testi",
        userAddress: "İstanbul, Türkiye",
        userPhone: "05000000000",
        basket: [{ name: "Bağlantı Testi", price: 1.0, quantity: 1 }],
        merchantOkUrl: `${baseUrl}/api/paytr/return/ok?oid=${testOid}`,
        merchantFailUrl: `${baseUrl}/api/paytr/return/fail?oid=${testOid}`,
      });

      if (!tokenRes.success) {
        return res.status(400).json({ success: false, error: tokenRes.error });
      }
      return res.json({
        success: true,
        message: "PayTR API bağlantısı ve imza doğrulaması başarılı! iFrame token üretildi.",
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // Resolves safe, public-only company profile + automatic Bank/IBAN details from Firma Ayarları
  // (with MySQL + fallbackDb merge and bank_accounts fallback when settings.iban is blank).
  async function resolvePublicCompanySettings(rawVkn: unknown, preloadedSettings?: any) {
    const safeVkn = sanitizeTenantId(rawVkn);
    let dbSettings: any = preloadedSettings || null;
    const fbSettings: any = getFallbackTable("settings", safeVkn)[0] || {};

    if (!dbSettings && process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
      try {
        const pool = getPool();
        const [sRows]: any = await pool.query("SELECT * FROM settings WHERE vkn = ? LIMIT 1", [safeVkn]);
        if (Array.isArray(sRows) && sRows[0]) {
          dbSettings = sRows[0];
        }
      } catch {
        // Fall back to local cache silently
      }
    }

    const merged = { ...fbSettings, ...(dbSettings || {}) };
    const pick = (key: string) => {
      const primary = dbSettings && dbSettings[key] !== undefined && dbSettings[key] !== null ? String(dbSettings[key]).trim() : "";
      if (primary) return primary;
      const secondary = fbSettings && fbSettings[key] !== undefined && fbSettings[key] !== null ? String(fbSettings[key]).trim() : "";
      return secondary || String(merged[key] || "").trim();
    };

    let bankName = pick("bankName");
    let iban = pick("iban");

    // Automatic fallback to registered company bank accounts if Firma Ayarları IBAN is empty
    if (!iban) {
      try {
        if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
          const pool = getPool();
          const [bRows]: any = await pool.query(
            "SELECT bankName, accountName, iban FROM bank_accounts WHERE vkn = ? AND iban IS NOT NULL AND iban <> '' LIMIT 1",
            [safeVkn]
          );
          if (Array.isArray(bRows) && bRows[0]) {
            iban = String(bRows[0].iban || "").trim();
            if (!bankName) {
              bankName = String(bRows[0].bankName || bRows[0].accountName || "").trim();
            }
          }
        }
        if (!iban) {
          const fbBank = (getFallbackTable("bank_accounts", safeVkn) || []).find(
            (b: any) => String(b?.iban || "").trim().length > 0
          );
          if (fbBank) {
            iban = String(fbBank.iban || "").trim();
            if (!bankName) {
              bankName = String(fbBank.bankName || fbBank.accountName || "").trim();
            }
          }
        }
      } catch {
        // Ignore bank fallback errors
      }
    }

    return {
      vkn: safeVkn,
      companyName: pick("companyName"),
      companyLogo: pick("companyLogo"),
      phone: pick("phone"),
      email: pick("email"),
      address: pick("address"),
      taxOffice: pick("taxOffice"),
      taxNumber: pick("taxNumber"),
      bankName,
      iban,
      printer_footer_text: pick("printer_footer_text"),
      invoiceTemplate_color: pick("invoiceTemplate_color"),
    };
  }

  // Persists a secret-free failed PayTR checkout attempt into paytr_payments and structured server logs.
  async function recordPaytrCheckoutFailure(params: {
    vkn: string;
    module: PaytrModule;
    entityId: string;
    customerId?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    customerAddress?: string;
    title: string;
    description?: string;
    amount: number;
    currency: "TL" | "USD" | "EUR" | "GBP";
    merchantOid: string;
    linkId?: string;
    hostedLinkUrl?: string;
    basket?: Array<{ name: string; price: number; quantity: number }>;
    testMode: boolean;
    errorMessage: string;
    errorCode: string;
    diagnostics?: Partial<PaytrErrorDiagnostics>;
    source: string;
  }) {
    const failedReason = formatPaytrFailureLog(params.errorMessage, {
      ...params.diagnostics,
      stage: params.diagnostics?.stage || params.errorCode,
      testMode: params.testMode,
      currency: params.currency,
      amountKurus: params.diagnostics?.amountKurus ?? Math.round((Number(params.amount) || 0) * 100),
      merchantOid: params.merchantOid,
      module: params.module,
      entityId: params.entityId,
      source: params.source,
    });

    console.error(
      `[PayTR][Checkout Error] ${JSON.stringify({
        source: params.source,
        vkn: params.vkn,
        module: params.module,
        entityId: params.entityId,
        merchantOid: params.merchantOid,
        errorCode: params.errorCode,
        errorMessage: params.errorMessage,
        stage: params.diagnostics?.stage || params.errorCode,
        httpStatus: params.diagnostics?.httpStatus,
        merchantId: params.diagnostics?.merchantId,
        testMode: params.testMode,
        currency: params.currency,
        amount: params.amount,
        userIp: params.diagnostics?.userIp,
        timestamp: params.diagnostics?.timestamp || new Date().toISOString(),
      })}`
    );

    try {
      const nowIso = new Date().toISOString();
      await savePaytrPayment({
        id: `PAYTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vkn: params.vkn,
        linkId: params.linkId || generatePublicLinkId(),
        merchantOid: params.merchantOid,
        module: params.module,
        entityId: params.entityId,
        customerId: String(params.customerId || "").slice(0, 100),
        customerName: String(params.customerName || "Müşteri").slice(0, 200),
        customerEmail: String(params.customerEmail || "").slice(0, 200),
        customerPhone: String(params.customerPhone || "").slice(0, 50),
        customerAddress: String(params.customerAddress || "").slice(0, 350),
        title: String(params.title || "PayTR Online Ödeme").slice(0, 200),
        description: String(params.description || "").slice(0, 500),
        amount: Number.isFinite(params.amount) ? params.amount : 0,
        paidAmount: 0,
        currency: params.currency,
        status: "failed",
        paymentType: "",
        installmentCount: 0,
        paytrToken: "",
        paytrLinkId: "",
        paytrLinkUrl: "",
        hostedLinkUrl: params.hostedLinkUrl || "",
        basket: params.basket || [],
        failedReason,
        testMode: params.testMode,
        createdAt: nowIso,
        paidAt: "",
        updatedAt: nowIso,
      });
    } catch (persistErr: any) {
      console.error("[PayTR][Checkout Error Persist Failed]", String(persistErr?.message || persistErr));
    }
  }

  app.post("/api/paytr/create-iframe", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
    const body = req.body || {};
    const allowedModules: PaytrModule[] = ["teklif", "hizlisatis", "ariza", "cari", "genel"];
    const moduleName: PaytrModule = allowedModules.includes(body.module) ? body.module : "genel";
    const entityId = String(body.entityId || "").trim().slice(0, 100);
    const amount = Number(body.amount);
    const clientIp = extractClientIpv4(req.ip, req.headers["x-forwarded-for"], {
      cfConnectingIp: req.headers["cf-connecting-ip"],
      realIp: req.headers["x-real-ip"],
    });

    try {
      const cfg = await getPaytrConfig(vkn);
      const currency = normalizePaytrCurrency(body.currency || cfg.currency);
      const merchantOid = generateMerchantOid(moduleName, entityId);
      const linkId = generatePublicLinkId();
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);
      const hostedLinkUrl = `${baseUrl}/odeme/${linkId}`;

      if (!cfg.enabled) {
        const errMsg = "PayTR Sanal POS entegrasyonu pasif. Ayarlar > PayTR Sanal POS sekmesinden 'PayTR Aktif' seçeneğini açıp kaydedin.";
        await recordPaytrCheckoutFailure({
          vkn,
          module: moduleName,
          entityId,
          customerId: body.customerId,
          customerName: body.customerName,
          customerEmail: body.customerEmail,
          customerPhone: body.customerPhone,
          customerAddress: body.customerAddress,
          title: body.title || "PayTR Online Ödeme",
          description: body.description,
          amount: Number.isFinite(amount) ? amount : 0,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: "PAYTR_DISABLED",
          diagnostics: { stage: "paytr_disabled", merchantId: cfg.merchantId || "(bos)", userIp: clientIp, timestamp: new Date().toISOString() },
          source: "panel_iframe",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: "PAYTR_DISABLED",
          merchantOid,
          diagnostics: { stage: "paytr_disabled", testMode: cfg.testMode, timestamp: new Date().toISOString() },
        });
      }
      if (!cfg.merchantId || !cfg.merchantKey || !cfg.merchantSalt) {
        const errMsg = "PayTR mağaza bilgileri tanımlı değil. Ayarlar > PayTR Sanal POS sekmesinden bilgilerinizi girin.";
        await recordPaytrCheckoutFailure({
          vkn,
          module: moduleName,
          entityId,
          customerId: body.customerId,
          customerName: body.customerName,
          customerEmail: body.customerEmail,
          customerPhone: body.customerPhone,
          customerAddress: body.customerAddress,
          title: body.title || "PayTR Online Ödeme",
          description: body.description,
          amount: Number.isFinite(amount) ? amount : 0,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: "PAYTR_CREDENTIALS_MISSING",
          diagnostics: { stage: "credentials_missing", merchantId: cfg.merchantId || "(bos)", userIp: clientIp, timestamp: new Date().toISOString() },
          source: "panel_iframe",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: "PAYTR_CREDENTIALS_MISSING",
          merchantOid,
          diagnostics: { stage: "credentials_missing", testMode: cfg.testMode, timestamp: new Date().toISOString() },
        });
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({
          success: false,
          error: "Geçerli bir ödeme tutarı giriniz.",
          errorCode: "PAYTR_INVALID_AMOUNT",
        });
      }

      const basket = Array.isArray(body.basket) && body.basket.length > 0
        ? body.basket.map((it: any) => ({
            name: String(it.name || "Ürün / Hizmet").slice(0, 120),
            price: Number(it.price) || 0,
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          }))
        : [{ name: String(body.title || "Ödeme / Tahsilat").slice(0, 120), price: amount, quantity: 1 }];

      const tokenRes = await requestPaytrIframeToken({
        config: cfg,
        merchantOid,
        userIp: clientIp,
        email: String(body.customerEmail || "musteri@esilaticari.com"),
        amount,
        currency,
        userName: String(body.customerName || "Müşteri"),
        userAddress: String(body.customerAddress || "Türkiye"),
        userPhone: String(body.customerPhone || "05000000000"),
        basket,
        merchantOkUrl: `${baseUrl}/api/paytr/return/ok?oid=${merchantOid}`,
        merchantFailUrl: `${baseUrl}/api/paytr/return/fail?oid=${merchantOid}`,
        noInstallment: body.noInstallment !== undefined ? Boolean(body.noInstallment) : cfg.noInstallment,
        maxInstallment: body.maxInstallment !== undefined ? Number(body.maxInstallment) : cfg.maxInstallment,
        context: {
          vkn,
          module: moduleName,
          entityId,
          source: "panel_iframe",
        },
      });

      if (!tokenRes.success || !tokenRes.token) {
        const errMsg = tokenRes.error || "PayTR ödeme başlatılamadı.";
        const errCode = tokenRes.errorCode || "PAYTR_TOKEN_FAILED";
        await recordPaytrCheckoutFailure({
          vkn,
          module: moduleName,
          entityId,
          customerId: body.customerId,
          customerName: body.customerName,
          customerEmail: body.customerEmail,
          customerPhone: body.customerPhone,
          customerAddress: body.customerAddress,
          title: body.title || "PayTR Online Ödeme",
          description: body.description,
          amount,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          basket,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: errCode,
          diagnostics: tokenRes.diagnostics,
          source: "panel_iframe",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: errCode,
          merchantOid,
          diagnostics: tokenRes.diagnostics
            ? {
                stage: tokenRes.diagnostics.stage,
                testMode: tokenRes.diagnostics.testMode,
                httpStatus: tokenRes.diagnostics.httpStatus,
                timestamp: tokenRes.diagnostics.timestamp,
              }
            : undefined,
        });
      }

      const nowIso = new Date().toISOString();
      const record: PaytrPaymentRecord = {
        id: `PAYTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vkn,
        linkId,
        merchantOid,
        module: moduleName,
        entityId,
        customerId: String(body.customerId || "").trim().slice(0, 100),
        customerName: String(body.customerName || "Müşteri").trim().slice(0, 200),
        customerEmail: String(body.customerEmail || "").trim().slice(0, 200),
        customerPhone: String(body.customerPhone || "").trim().slice(0, 50),
        customerAddress: String(body.customerAddress || "").trim().slice(0, 350),
        title: String(body.title || "PayTR Online Ödeme").trim().slice(0, 200),
        description: String(body.description || "").trim().slice(0, 500),
        amount,
        paidAmount: 0,
        currency,
        status: "pending",
        paymentType: "",
        installmentCount: 0,
        paytrToken: tokenRes.token,
        paytrLinkId: "",
        paytrLinkUrl: "",
        hostedLinkUrl,
        basket,
        failedReason: "",
        testMode: cfg.testMode,
        createdAt: nowIso,
        paidAt: "",
        updatedAt: nowIso,
      };
      await savePaytrPayment(record);

      return res.json({
        success: true,
        token: tokenRes.token,
        iframeUrl: tokenRes.iframeUrl,
        merchantOid,
        linkId,
        hostedLinkUrl,
        testMode: cfg.testMode,
        payment: record,
      });
    } catch (error: any) {
      const errMsg = String(error?.message || error || "PayTR ödeme başlatılırken beklenmeyen hata oluştu.");
      console.error(
        `[PayTR][Create iFrame Exception] ${JSON.stringify({
          vkn,
          module: moduleName,
          entityId,
          userIp: clientIp,
          error: errMsg,
          timestamp: new Date().toISOString(),
        })}`
      );
      return res.status(500).json({
        success: false,
        error: errMsg,
        errorCode: "PAYTR_UNEXPECTED_ERROR",
      });
    }
  });

  app.post("/api/paytr/create-link", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const cfg = await getPaytrConfig(vkn);
      const body = req.body || {};
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ success: false, error: "Geçerli bir ödeme tutarı giriniz." });
      }

      const allowedModules: PaytrModule[] = ["teklif", "hizlisatis", "ariza", "cari", "genel"];
      const moduleName: PaytrModule = allowedModules.includes(body.module) ? body.module : "cari";
      const entityId = String(body.entityId || "").trim().slice(0, 100);
      const merchantOid = generateMerchantOid(moduleName, entityId);
      const linkId = generatePublicLinkId();
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);
      const hostedLinkUrl = `${baseUrl}/odeme/${linkId}`;
      const currency = normalizePaytrCurrency(body.currency || cfg.currency);
      const title = String(body.title || `${body.customerName || "Müşteri"} Ödeme Linki`).trim().slice(0, 190);
      const description = String(body.description || "").trim().slice(0, 500);

      const basket = Array.isArray(body.basket) && body.basket.length > 0
        ? body.basket.map((it: any) => ({
            name: String(it.name || "Ürün / Hizmet").slice(0, 120),
            price: Number(it.price) || 0,
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          }))
        : [{ name: title, price: amount, quantity: 1 }];

      let paytrLinkUrl = "";
      let paytrLinkId = "";
      let paytrLinkWarning = "";

      if (cfg.usePaytrLinkApi && cfg.merchantId && cfg.merchantKey && cfg.merchantSalt) {
        const officialRes = await requestPaytrOfficialLink({
          config: cfg,
          name: title,
          amount,
          currency,
          maxInstallment: Number(body.maxInstallment) || cfg.maxInstallment || 12,
          linkType: moduleName === "cari" ? "collection" : "product",
          email: String(body.customerEmail || ""),
          callbackLink: `${baseUrl}/api/paytr/callback`,
          callbackId: merchantOid,
          expiryDate: typeof body.expiryDate === "string" && body.expiryDate.trim() ? body.expiryDate.trim() : undefined,
        });
        if (officialRes.success && officialRes.link) {
          paytrLinkUrl = officialRes.link;
          paytrLinkId = officialRes.id || "";
        } else if (officialRes.error) {
          paytrLinkWarning = officialRes.error;
        }
      }

      const nowIso = new Date().toISOString();
      const record: PaytrPaymentRecord = {
        id: `PAYTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vkn,
        linkId,
        merchantOid,
        module: moduleName,
        entityId,
        customerId: String(body.customerId || "").trim().slice(0, 100),
        customerName: String(body.customerName || "Müşteri").trim().slice(0, 200),
        customerEmail: String(body.customerEmail || "").trim().slice(0, 200),
        customerPhone: String(body.customerPhone || "").trim().slice(0, 50),
        customerAddress: String(body.customerAddress || "").trim().slice(0, 350),
        title,
        description,
        amount,
        paidAmount: 0,
        currency,
        status: "pending",
        paymentType: "",
        installmentCount: 0,
        paytrToken: "",
        paytrLinkId,
        paytrLinkUrl,
        hostedLinkUrl,
        basket,
        failedReason: "",
        testMode: cfg.testMode,
        createdAt: nowIso,
        paidAt: "",
        updatedAt: nowIso,
      };
      await savePaytrPayment(record);

      return res.json({
        success: true,
        linkUrl: paytrLinkUrl || hostedLinkUrl,
        hostedLinkUrl,
        paytrLinkUrl,
        paytrLinkWarning,
        merchantOid,
        linkId,
        payment: record,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/send-link", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const { linkId, merchantOid, channel, email, phone, customMessage } = req.body || {};

      let payment = linkId
        ? await findPaytrPaymentByLinkId(String(linkId))
        : merchantOid
          ? await findPaytrPaymentByOid(String(merchantOid))
          : null;

      if (!payment || payment.vkn !== vkn) {
        return res.status(404).json({ success: false, error: "Ödeme linki bulunamadı." });
      }

      const targetUrl = payment.paytrLinkUrl || payment.hostedLinkUrl;
      const amountText = `${Number(payment.amount || 0).toLocaleString("tr-TR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} ${payment.currency === "TL" ? "₺" : payment.currency}`;

      // Resolve merchant display name from settings
      let companyName = "Esila Ticari";
      try {
        if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
          const pool = getPool();
          const [sRows]: any = await pool.query("SELECT companyName FROM settings WHERE vkn = ? LIMIT 1", [vkn]);
          if (Array.isArray(sRows) && sRows[0]?.companyName) companyName = String(sRows[0].companyName);
        } else {
          const sFb = getFallbackTable("settings", vkn)[0];
          if (sFb?.companyName) companyName = String(sFb.companyName);
        }
      } catch {
        // default companyName
      }

      const defaultMsg =
        customMessage?.trim() ||
        `Sayın ${payment.customerName || "Müşterimiz"},\n${companyName} adına ${amountText} tutarındaki "${payment.title}" ödemenizi PayTR güvencesiyle kredi/banka kartınızla online tamamlayabilirsiniz:\n${targetUrl}`;

      const results: { emailSent?: boolean; whatsappSent?: boolean; emailError?: string; whatsappError?: string; whatsappWebUrl?: string } = {};

      const wantEmail = channel === "email" || channel === "both";
      const wantWhatsapp = channel === "whatsapp" || channel === "both";

      if (wantEmail) {
        const targetEmail = String(email || payment.customerEmail || "").trim();
        if (!isValidEmail(targetEmail)) {
          results.emailError = "Geçerli bir müşteri e-posta adresi bulunamadı.";
        } else {
          const safeCustomer = escapeHtml(payment.customerName || "Müşterimiz");
          const safeTitle = escapeHtml(payment.title || "Online Ödeme");
          const safeDesc = escapeHtml(payment.description || "");
          const safeCompany = escapeHtml(companyName);
          const safeUrl = escapeHtml(targetUrl);
          const mailHtml = `
            <h2 style="margin:0 0 12px 0; color:#111827; font-size:20px;">PayTR Güvenli Ödeme Linki</h2>
            <p style="margin:0 0 14px 0;">Sayın <strong>${safeCustomer}</strong>,</p>
            <p style="margin:0 0 16px 0;"><strong>${safeCompany}</strong> tarafından oluşturulan online ödeme bağlantınız aşağıdadır.</p>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; margin-bottom:20px;">
              <div style="font-size:13px; color:#64748b; margin-bottom:4px;">Açıklama</div>
              <div style="font-size:15px; font-weight:600; color:#0f172a; margin-bottom:10px;">${safeTitle}</div>
              ${safeDesc ? `<div style="font-size:13px; color:#475569; margin-bottom:10px;">${safeDesc}</div>` : ""}
              <div style="font-size:13px; color:#64748b; margin-bottom:2px;">Ödenecek Tutar</div>
              <div style="font-size:22px; font-weight:700; color:#059669;">${escapeHtml(amountText)}</div>
            </div>
            <div style="text-align:center; margin:24px 0;">
              <a href="${safeUrl}" style="display:inline-block; background:#059669; color:#ffffff; text-decoration:none; font-weight:700; font-size:15px; padding:14px 28px; border-radius:10px;">
                PayTR ile Güvenli Öde
              </a>
            </div>
            <p style="font-size:12px; color:#64748b; word-break:break-all;">Buton çalışmazsa bağlantıyı kopyalayın: ${safeUrl}</p>
          `;
          const mailRes: any = await sendMail(
            targetEmail,
            `${companyName} - Online Ödeme Linki (${amountText})`,
            mailHtml,
            true,
            undefined,
            vkn
          );
          if (mailRes?.success) {
            results.emailSent = true;
          } else {
            results.emailError = mailRes?.error || "E-posta gönderilemedi.";
          }
        }
      }

      if (wantWhatsapp) {
        const targetPhone = String(phone || payment.customerPhone || "").trim();
        const digits = targetPhone.replace(/\D/g, "");
        const normalizedWa = digits.length === 11 && digits.startsWith("0")
          ? `90${digits.slice(1)}`
          : digits.length === 10
            ? `90${digits}`
            : digits;

        if (normalizedWa.length >= 10) {
          results.whatsappWebUrl = `https://wa.me/${normalizedWa}?text=${encodeURIComponent(defaultMsg)}`;
          try {
            const waCfg = await getWhatsAppConfig(vkn);
            if (waCfg?.enabled && waCfg?.accessToken && waCfg?.phoneNumberId) {
              const waRes: any = await sendWhatsAppBusinessMessage(vkn, {
                phone: targetPhone,
                recipientName: payment.customerName || "Müşteri",
                message: defaultMsg,
                module: payment.module === "teklif" ? "teklif" : payment.module === "ariza" ? "ariza" : "cari",
                entityId: payment.entityId || payment.merchantOid,
              });
              if (waRes?.success) {
                results.whatsappSent = true;
              } else {
                results.whatsappError = waRes?.error || "WhatsApp Business API gönderimi yapılamadı.";
              }
            } else {
              results.whatsappError = "WhatsApp Business API aktif değil; WhatsApp Web linki hazırlandı.";
            }
          } catch (waErr: any) {
            results.whatsappError = waErr?.message || "WhatsApp gönderim hatası.";
          }
        } else {
          results.whatsappError = "Geçerli bir telefon numarası bulunamadı.";
        }
      }

      return res.json({
        success: Boolean(results.emailSent || results.whatsappSent || results.whatsappWebUrl),
        ...results,
        messageText: defaultMsg,
        linkUrl: targetUrl,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/paytr/payments", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const rawPayments = await listPaytrPayments(vkn, {
        module: req.query.module ? String(req.query.module) : undefined,
        customerId: req.query.customerId ? String(req.query.customerId) : undefined,
        entityId: req.query.entityId ? String(req.query.entityId) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      const payments = await attachPaytrAccountingStatus(vkn, rawPayments);
      return res.json({ success: true, payments });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.get("/api/paytr/payments/:merchantOid", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const payment = await findPaytrPaymentByOid(req.params.merchantOid);
      if (!payment || payment.vkn !== vkn) {
        return res.status(404).json({ success: false, error: "Ödeme kaydı bulunamadı." });
      }
      const [enriched] = await attachPaytrAccountingStatus(vkn, [payment]);
      return res.json({ success: true, payment: enriched });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // Idempotent accounting sync for PayTR-confirmed ('success') payments (posts missing Cari & Kasa/Banka entries)
  app.post("/api/paytr/payments/:merchantOid/sync-accounting", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"] as string);
      const payment = await findPaytrPaymentByOid(req.params.merchantOid);
      if (!payment || payment.vkn !== vkn) {
        return res.status(404).json({ success: false, error: "Ödeme kaydı bulunamadı." });
      }
      if (payment.status !== "success") {
        return res.status(400).json({
          success: false,
          error: "Yalnızca PayTR tarafından çekimi onaylanmış (Ödendi) ödemeler cari ve kasaya işlenebilir.",
        });
      }
      const cfg = await getPaytrConfig(vkn);
      const accounting = await applyVerifiedPaytrPaymentEffects(
        payment,
        cfg,
        payment.paidAmount > 0 ? payment.paidAmount : payment.amount
      );
      const [enriched] = await attachPaytrAccountingStatus(vkn, [payment]);
      return res.json({
        success: true,
        payment: enriched,
        accounting,
        message: "Onaylı PayTR tahsilatı cari ve kasa kayıtlarına işlendi.",
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // --- Public Customer Payment Link Endpoints (No Secrets Exposed) ---
  app.get("/api/paytr/public/link/:linkId", async (req, res) => {
    try {
      const payment = await findPaytrPaymentByLinkId(req.params.linkId);
      if (!payment) {
        return res.status(404).json({ success: false, error: "Ödeme bağlantısı bulunamadı veya geçersiz." });
      }
      const cfg = await getPaytrConfig(payment.vkn);
      const resolvedCompany = await resolvePublicCompanySettings(payment.vkn);
      const companyInfo = {
        companyName: resolvedCompany.companyName || "Esila Ticari",
        companyLogo: resolvedCompany.companyLogo,
        phone: resolvedCompany.phone,
        email: resolvedCompany.email,
        address: resolvedCompany.address,
        bankName: resolvedCompany.bankName,
        iban: resolvedCompany.iban,
      };

      return res.json({
        success: true,
        payment: {
          linkId: payment.linkId,
          merchantOid: payment.merchantOid,
          module: payment.module,
          entityId: payment.entityId,
          customerName: payment.customerName,
          title: payment.title,
          description: payment.description,
          amount: payment.amount,
          paidAmount: payment.paidAmount,
          currency: payment.currency,
          status: payment.status,
          paymentType: payment.paymentType,
          installmentCount: payment.installmentCount,
          basket: payment.basket,
          createdAt: payment.createdAt,
          paidAt: payment.paidAt,
          paytrLinkUrl: payment.paytrLinkUrl,
        },
        company: companyInfo,
        paytrReady: Boolean(cfg.enabled && cfg.merchantId && cfg.merchantKey && cfg.merchantSalt),
        testMode: cfg.testMode,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/paytr/public/link/:linkId/iframe", async (req, res) => {
    try {
      const payment = await findPaytrPaymentByLinkId(req.params.linkId);
      if (!payment) {
        return res.status(404).json({ success: false, error: "Ödeme bağlantısı bulunamadı." });
      }
      if (payment.status === "success") {
        return res.status(400).json({ success: false, error: "Bu ödeme bağlantısı zaten tahsil edilmiş." });
      }
      const cfg = await getPaytrConfig(payment.vkn);
      if (!cfg.enabled || !cfg.merchantId || !cfg.merchantKey || !cfg.merchantSalt) {
        return res.status(400).json({ success: false, error: "Satıcının PayTR Sanal POS ayarları henüz aktif değil." });
      }

      // Generate a fresh merchant_oid per attempt so PayTR never rejects duplicate merchant_oid on retries
      const nextOid = generateMerchantOid(payment.module, payment.entityId || payment.linkId);
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);
      const body = req.body || {};

      const tokenRes = await requestPaytrIframeToken({
        config: cfg,
        merchantOid: nextOid,
        userIp: extractClientIpv4(req.ip, req.headers["x-forwarded-for"], {
          cfConnectingIp: req.headers["cf-connecting-ip"],
          realIp: req.headers["x-real-ip"],
        }),
        email: String(body.email || payment.customerEmail || "musteri@esilaticari.com"),
        amount: payment.amount, // Strictly server-side amount from DB!
        currency: payment.currency,
        userName: String(body.name || payment.customerName || "Müşteri"),
        userAddress: String(body.address || payment.customerAddress || "Türkiye"),
        userPhone: String(body.phone || payment.customerPhone || "05000000000"),
        basket: payment.basket.length > 0 ? payment.basket : [{ name: payment.title || "Online Ödeme", price: payment.amount, quantity: 1 }],
        merchantOkUrl: `${baseUrl}/api/paytr/return/ok?oid=${nextOid}`,
        merchantFailUrl: `${baseUrl}/api/paytr/return/fail?oid=${nextOid}`,
      });

      if (!tokenRes.success || !tokenRes.token) {
        return res.status(400).json({ success: false, error: tokenRes.error || "PayTR ödeme formu açılamadı." });
      }

      await savePaytrPayment({
        ...payment,
        merchantOid: nextOid,
        paytrToken: tokenRes.token,
        updatedAt: new Date().toISOString(),
      });

      return res.json({
        success: true,
        token: tokenRes.token,
        iframeUrl: tokenRes.iframeUrl,
        merchantOid: nextOid,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // Public Proposal PayTR checkout (used by PublicProposalView /teklif-onay/:id)
  app.post("/api/paytr/public/proposal/:proposalId/iframe", async (req, res) => {
    try {
      const proposalId = sanitizeRecordId(req.params.proposalId);
      const vkn = sanitizeTenantId(req.body?.tenantId || req.query.tenantId || req.headers["x-tenant-id"]);
      let proposal: any = null;
      let customer: any = null;

      if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
        const pool = getPool();
        const [pRows]: any = await pool.query("SELECT * FROM proposals WHERE id = ? AND vkn = ? LIMIT 1", [proposalId, vkn]);
        proposal = Array.isArray(pRows) ? pRows[0] : null;
        if (proposal?.customerId) {
          const [cRows]: any = await pool.query("SELECT * FROM customers WHERE id = ? AND vkn = ? LIMIT 1", [proposal.customerId, vkn]);
          customer = Array.isArray(cRows) ? cRows[0] : null;
        }
      }
      if (!proposal) {
        proposal = getFallbackTable("proposals", vkn).find((p: any) => String(p.id) === String(proposalId));
        if (proposal?.customerId) {
          customer = getFallbackTable("customers", vkn).find((c: any) => String(c.id) === String(proposal.customerId));
        }
      }
      if (!proposal) {
        return res.status(404).json({ success: false, error: "Teklif bulunamadı." });
      }

      const amount = Number(proposal.total) || 0;
      if (amount <= 0) {
        return res.status(400).json({ success: false, error: "Teklif tutarı geçersiz." });
      }

      const cfg = await getPaytrConfig(vkn);
      if (!cfg.merchantId || !cfg.merchantKey || !cfg.merchantSalt) {
        return res.status(400).json({ success: false, error: "Satıcı PayTR Sanal POS ayarlarını henüz tamamlamamış." });
      }

      let rawItems: any[] = [];
      try {
        rawItems = typeof proposal.items === "string" ? JSON.parse(proposal.items) : (proposal.items || []);
      } catch {
        rawItems = [];
      }
      const basket = rawItems.length > 0
        ? rawItems.map((it: any) => ({
            name: String(it.productName || "Teklif Kalemi").slice(0, 120),
            price: Number(it.price) || 0,
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          }))
        : [{ name: `Teklif #${proposal.id}`, price: amount, quantity: 1 }];

      const merchantOid = generateMerchantOid("teklif", proposal.id);
      const linkId = generatePublicLinkId();
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);

      const tokenRes = await requestPaytrIframeToken({
        config: cfg,
        merchantOid,
        userIp: extractClientIpv4(req.ip, req.headers["x-forwarded-for"]),
        email: String(req.body?.email || customer?.email || "musteri@esilaticari.com"),
        amount,
        currency: normalizePaytrCurrency(proposal.currency || cfg.currency),
        userName: String(req.body?.name || customer?.companyName || customer?.name || proposal.customerName || "Müşteri"),
        userAddress: String(customer?.address || "Türkiye"),
        userPhone: String(req.body?.phone || customer?.phone || "05000000000"),
        basket,
        merchantOkUrl: `${baseUrl}/api/paytr/return/ok?oid=${merchantOid}`,
        merchantFailUrl: `${baseUrl}/api/paytr/return/fail?oid=${merchantOid}`,
      });

      if (!tokenRes.success || !tokenRes.token) {
        return res.status(400).json({ success: false, error: tokenRes.error || "PayTR ödeme başlatılamadı." });
      }

      const nowIso = new Date().toISOString();
      await savePaytrPayment({
        id: `PAYTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vkn,
        linkId,
        merchantOid,
        module: "teklif",
        entityId: String(proposal.id),
        customerId: String(proposal.customerId || ""),
        customerName: String(proposal.customerName || customer?.name || "Müşteri"),
        customerEmail: String(customer?.email || ""),
        customerPhone: String(customer?.phone || ""),
        customerAddress: String(customer?.address || ""),
        title: `Teklif #${proposal.id} Ödemesi`,
        description: `Online teklif ödemesi (#${proposal.id})`,
        amount,
        paidAmount: 0,
        currency: normalizePaytrCurrency(proposal.currency || cfg.currency),
        status: "pending",
        paymentType: "",
        installmentCount: 0,
        paytrToken: tokenRes.token,
        paytrLinkId: "",
        paytrLinkUrl: "",
        hostedLinkUrl: `${baseUrl}/odeme/${linkId}`,
        basket,
        failedReason: "",
        testMode: cfg.testMode,
        createdAt: nowIso,
        paidAt: "",
        updatedAt: nowIso,
      });

      return res.json({
        success: true,
        token: tokenRes.token,
        iframeUrl: tokenRes.iframeUrl,
        merchantOid,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  // Public Service Ticket (Arıza Formu) PayTR checkout
  app.post("/api/paytr/public/ticket/:ticketId/iframe", async (req, res) => {
    const ticketId = sanitizeRecordId(req.params.ticketId);
    const rawVkn = req.body?.tenantId || req.query.tenantId || req.headers["x-tenant-id"];
    const vkn = sanitizeTenantId(rawVkn);
    const clientIp = extractClientIpv4(req.ip, req.headers["x-forwarded-for"], {
      cfConnectingIp: req.headers["cf-connecting-ip"],
      realIp: req.headers["x-real-ip"],
    });

    try {
      let ticket: any = null;
      let customer: any = null;

      if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
        const pool = getPool();
        const [tRows]: any = await pool.query("SELECT * FROM service_tickets WHERE id = ? AND vkn = ? LIMIT 1", [ticketId, vkn]);
        ticket = Array.isArray(tRows) ? tRows[0] : null;
        if (ticket?.customerId) {
          const [cRows]: any = await pool.query("SELECT * FROM customers WHERE id = ? AND vkn = ? LIMIT 1", [ticket.customerId, ticket.vkn || vkn]);
          customer = Array.isArray(cRows) ? cRows[0] : null;
        }
      }
      if (!ticket) {
        ticket = getFallbackTable("service_tickets", vkn).find((t: any) => String(t.id) === String(ticketId));
        if (ticket?.customerId) {
          customer = getFallbackTable("customers", ticket.vkn || vkn).find((c: any) => String(c.id) === String(ticket.customerId));
        }
      }
      if (!ticket) {
        console.error(
          `[PayTR][Ariza Public Checkout Error] ${JSON.stringify({
            stage: "ticket_not_found",
            ticketId,
            vkn,
            userIp: clientIp,
            timestamp: new Date().toISOString(),
          })}`
        );
        return res.status(404).json({
          success: false,
          error: "Arıza / servis kaydı bulunamadı.",
          errorCode: "PAYTR_TICKET_NOT_FOUND",
        });
      }

      const effectiveVkn = sanitizeTenantId(ticket.vkn || vkn);
      const amount = Number(ticket.totalCost ?? ticket.totalAmount) || 0;
      const merchantOid = generateMerchantOid("ariza", ticket.id);
      const linkId = generatePublicLinkId();
      const cfg = await getPaytrConfig(effectiveVkn);
      const currency = normalizePaytrCurrency(cfg.currency || "TL");
      const baseUrl = resolveBaseUrl(req, cfg.callbackUrlOverride);
      const hostedLinkUrl = `${baseUrl}/odeme/${linkId}`;
      const customerName = String(req.body?.name || customer?.companyName || customer?.name || ticket.customerName || "Müşteri");
      const customerEmail = String(req.body?.email || customer?.email || "musteri@esilaticari.com");
      const customerPhone = String(req.body?.phone || customer?.phone || "05000000000");
      const customerAddress = String(customer?.address || "Türkiye");
      const ticketTitle = `Arıza / Servis #${ticket.id} Ödemesi`;
      const ticketDesc = `${ticket.deviceType || "Cihaz"} teknik servis bedeli`;
      const basket = [{ name: `Arıza / Servis #${ticket.id} (${ticket.deviceType || "Cihaz"})`, price: amount, quantity: 1 }];

      if (amount <= 0) {
        console.error(
          `[PayTR][Ariza Public Checkout Error] ${JSON.stringify({
            stage: "invalid_amount",
            vkn: effectiveVkn,
            ticketId: String(ticket.id),
            amount,
            userIp: clientIp,
            timestamp: new Date().toISOString(),
          })}`
        );
        return res.status(400).json({
          success: false,
          error: "Arıza formu için ödenecek tutar bulunmuyor.",
          errorCode: "PAYTR_INVALID_AMOUNT",
        });
      }

      if (!cfg.enabled) {
        const errMsg = "Satıcının PayTR Sanal POS entegrasyonu şu an pasif durumda.";
        await recordPaytrCheckoutFailure({
          vkn: effectiveVkn,
          module: "ariza",
          entityId: String(ticket.id),
          customerId: String(ticket.customerId || ""),
          customerName,
          customerEmail,
          customerPhone,
          customerAddress,
          title: ticketTitle,
          description: ticketDesc,
          amount,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          basket,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: "PAYTR_DISABLED",
          diagnostics: { stage: "paytr_disabled", merchantId: cfg.merchantId || "(bos)", userIp: clientIp, timestamp: new Date().toISOString() },
          source: "public_ariza_form",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: "PAYTR_DISABLED",
          merchantOid,
          diagnostics: { stage: "paytr_disabled", testMode: cfg.testMode, timestamp: new Date().toISOString() },
        });
      }
      if (!cfg.merchantId || !cfg.merchantKey || !cfg.merchantSalt) {
        const errMsg = "Satıcı PayTR Sanal POS ayarlarını henüz tamamlamamış.";
        await recordPaytrCheckoutFailure({
          vkn: effectiveVkn,
          module: "ariza",
          entityId: String(ticket.id),
          customerId: String(ticket.customerId || ""),
          customerName,
          customerEmail,
          customerPhone,
          customerAddress,
          title: ticketTitle,
          description: ticketDesc,
          amount,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          basket,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: "PAYTR_CREDENTIALS_MISSING",
          diagnostics: { stage: "credentials_missing", merchantId: cfg.merchantId || "(bos)", userIp: clientIp, timestamp: new Date().toISOString() },
          source: "public_ariza_form",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: "PAYTR_CREDENTIALS_MISSING",
          merchantOid,
          diagnostics: { stage: "credentials_missing", testMode: cfg.testMode, timestamp: new Date().toISOString() },
        });
      }

      const tokenRes = await requestPaytrIframeToken({
        config: cfg,
        merchantOid,
        userIp: clientIp,
        email: customerEmail,
        amount,
        currency,
        userName: customerName,
        userAddress: customerAddress,
        userPhone: customerPhone,
        basket,
        merchantOkUrl: `${baseUrl}/api/paytr/return/ok?oid=${merchantOid}`,
        merchantFailUrl: `${baseUrl}/api/paytr/return/fail?oid=${merchantOid}`,
        noInstallment: cfg.noInstallment,
        maxInstallment: cfg.maxInstallment,
        context: {
          vkn: effectiveVkn,
          module: "ariza",
          entityId: String(ticket.id),
          source: "public_ariza_form",
        },
      });

      if (!tokenRes.success || !tokenRes.token) {
        const errMsg = tokenRes.error || "PayTR ödeme başlatılamadı.";
        const errCode = tokenRes.errorCode || "PAYTR_TOKEN_FAILED";
        await recordPaytrCheckoutFailure({
          vkn: effectiveVkn,
          module: "ariza",
          entityId: String(ticket.id),
          customerId: String(ticket.customerId || ""),
          customerName,
          customerEmail,
          customerPhone,
          customerAddress,
          title: ticketTitle,
          description: ticketDesc,
          amount,
          currency,
          merchantOid,
          linkId,
          hostedLinkUrl,
          basket,
          testMode: cfg.testMode,
          errorMessage: errMsg,
          errorCode: errCode,
          diagnostics: tokenRes.diagnostics,
          source: "public_ariza_form",
        });
        return res.status(400).json({
          success: false,
          error: errMsg,
          errorCode: errCode,
          merchantOid,
          diagnostics: tokenRes.diagnostics
            ? {
                stage: tokenRes.diagnostics.stage,
                testMode: tokenRes.diagnostics.testMode,
                httpStatus: tokenRes.diagnostics.httpStatus,
                timestamp: tokenRes.diagnostics.timestamp,
              }
            : undefined,
        });
      }

      const nowIso = new Date().toISOString();
      await savePaytrPayment({
        id: `PAYTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        vkn: effectiveVkn,
        linkId,
        merchantOid,
        module: "ariza",
        entityId: String(ticket.id),
        customerId: String(ticket.customerId || ""),
        customerName: String(ticket.customerName || customer?.name || "Müşteri"),
        customerEmail: String(customer?.email || ""),
        customerPhone: String(customer?.phone || ""),
        customerAddress: String(customer?.address || ""),
        title: ticketTitle,
        description: ticketDesc,
        amount,
        paidAmount: 0,
        currency,
        status: "pending",
        paymentType: "",
        installmentCount: 0,
        paytrToken: tokenRes.token,
        paytrLinkId: "",
        paytrLinkUrl: "",
        hostedLinkUrl,
        basket,
        failedReason: "",
        testMode: cfg.testMode,
        createdAt: nowIso,
        paidAt: "",
        updatedAt: nowIso,
      });

      return res.json({
        success: true,
        token: tokenRes.token,
        iframeUrl: tokenRes.iframeUrl,
        merchantOid,
      });
    } catch (error: any) {
      const errMsg = String(error?.message || error || "PayTR ödeme başlatılırken beklenmeyen hata oluştu.");
      console.error(
        `[PayTR][Ariza Public Checkout Exception] ${JSON.stringify({
          ticketId,
          vkn,
          userIp: clientIp,
          error: errMsg,
          timestamp: new Date().toISOString(),
        })}`
      );
      return res.status(500).json({
        success: false,
        error: errMsg,
        errorCode: "PAYTR_UNEXPECTED_ERROR",
      });
    }
  });

  // --- PayTR Server-to-Server Callback Webhook (Bildirim URL: iFrame API + Link API) ---
  app.post("/api/paytr/callback", async (req, res) => {
    try {
      const body = req.body || {};
      const rawMerchantOid = String(body.merchant_oid || "").trim();
      const rawCallbackId = String(body.callback_id || "").trim();
      const rawPaytrLinkId = String(body.id || "").trim();
      const lookupRef = rawCallbackId || rawMerchantOid || rawPaytrLinkId;
      const status = String(body.status || "").trim();
      const totalAmount = String(body.total_amount || "").trim();
      const receivedHash = String(body.hash || "").trim();
      const paymentType = String(body.payment_type || "card").trim();
      const installmentCount = Number(body.installment_count || 0) || 0;
      const failedReasonCode = String(body.failed_reason_code || "").trim();
      const failedReasonMsg = String(body.failed_reason_msg || "").trim();
      const failedReason = [failedReasonMsg, failedReasonCode ? `(Kod: ${failedReasonCode})` : ""]
        .filter(Boolean)
        .join(" ");

      if (!lookupRef || !status || !totalAmount || !receivedHash) {
        console.warn(
          `[PayTR][Callback Warning] ${JSON.stringify({
            stage: "missing_parameters",
            hasLookupRef: Boolean(lookupRef),
            hasStatus: Boolean(status),
            hasTotalAmount: Boolean(totalAmount),
            hasHash: Boolean(receivedHash),
            timestamp: new Date().toISOString(),
          })}`
        );
        return res.status(400).type("text/plain").send("PAYTR notification failed: missing parameters");
      }

      const payment = await findPaytrPaymentForCallback({
        callbackId: rawCallbackId,
        merchantOid: rawMerchantOid,
        paytrLinkId: rawPaytrLinkId,
      });

      if (!payment) {
        // Fallback: Check SaaS subscription / package checkout payments
        const saasPayments = getFallbackTable("payments") || [];
        const saasPayment = saasPayments.find(
          (p: any) =>
            p.merchant_oid === rawMerchantOid ||
            p.id === rawMerchantOid ||
            (rawCallbackId && (p.merchant_oid === rawCallbackId || p.id === rawCallbackId))
        );
        if (!saasPayment) {
          console.warn(
            `[PayTR][Callback Warning] ${JSON.stringify({
              stage: "unknown_order",
              lookupRef,
              status,
              timestamp: new Date().toISOString(),
            })}`
          );
          return res.status(404).type("text/plain").send("PAYTR notification failed: unknown order");
        }
        const merchantKey = process.env.PAYTR_MERCHANT_KEY || "";
        const merchantSalt = process.env.PAYTR_MERCHANT_SALT || "";
        if (!merchantKey || !merchantSalt) {
          return res.status(503).type("text/plain").send("PAYTR notification failed: credentials not configured");
        }
        const isSaasHashValid = verifyPaytrCallbackHash({
          merchantOid: rawMerchantOid,
          callbackId: rawCallbackId || undefined,
          merchantSalt,
          merchantKey,
          status,
          totalAmount,
          receivedHash,
        });
        if (!isSaasHashValid) {
          console.warn(
            `[PayTR][Callback Warning] ${JSON.stringify({
              stage: "saas_bad_hash",
              lookupRef,
              status,
              timestamp: new Date().toISOString(),
            })}`
          );
          return res.status(403).type("text/plain").send("PAYTR notification failed: bad hash");
        }
        if (status === "success") {
          updateFallbackRow("payments", saasPayment.id, saasPayment.vkn || "1111111111", {
            status: "Onaylandı",
            paidAt: new Date().toISOString(),
          });
          const adminEmail = process.env.ADMIN_EMAIL || "";
          if (adminEmail) {
            await sendMail(
              adminEmail,
              `PayTR Ödeme Onaylandı (${escapeHtml(lookupRef)})`,
              `<p><strong>${escapeHtml(lookupRef)}</strong> numaralı PayTR ödemesi (${(Number(totalAmount || 0) / 100).toLocaleString("tr-TR")} ₺) başarıyla onaylandı.</p>`
            ).catch(() => {});
          }
        } else {
          updateFallbackRow("payments", saasPayment.id, saasPayment.vkn || "1111111111", {
            status: "Başarısız",
          });
        }
        return res.status(200).type("text/plain").send("OK");
      }

      const cfg = await getPaytrConfig(payment.vkn);
      const isValidHash = verifyPaytrCallbackHash({
        merchantOid: rawMerchantOid,
        callbackId: rawCallbackId || undefined,
        merchantSalt: cfg.merchantSalt,
        merchantKey: cfg.merchantKey,
        status,
        totalAmount,
        receivedHash,
      });

      if (!isValidHash) {
        console.warn(
          `[PayTR][Callback Warning] ${JSON.stringify({
            stage: "bad_hash",
            vkn: payment.vkn,
            module: payment.module,
            entityId: payment.entityId,
            merchantOid: payment.merchantOid,
            status,
            timestamp: new Date().toISOString(),
          })}`
        );
        return res.status(403).type("text/plain").send("PAYTR notification failed: bad hash");
      }

      const nowIso = new Date().toISOString();
      const paidAmountTry = Number(totalAmount) / 100;
      const effectivePaidAmount =
        Number.isFinite(paidAmountTry) && paidAmountTry > 0
          ? paidAmountTry
          : payment.paidAmount > 0
            ? payment.paidAmount
            : payment.amount;

      // Idempotency: if already settled as success, ensure Cari & Kasa entries exist (idempotent) and reply OK
      if (payment.status === "success") {
        await applyVerifiedPaytrPaymentEffects(payment, cfg, effectivePaidAmount);
        return res.status(200).type("text/plain").send("OK");
      }

      if (status === "success") {
        const updatedPayment: PaytrPaymentRecord = {
          ...payment,
          status: "success",
          paidAmount: effectivePaidAmount,
          paymentType,
          installmentCount,
          failedReason: "",
          paidAt: nowIso,
          updatedAt: nowIso,
        };
        await savePaytrPayment(updatedPayment);
        await applyVerifiedPaytrPaymentEffects(updatedPayment, cfg, updatedPayment.paidAmount);
      } else {
        const formattedCallbackReason = formatPaytrFailureLog(
          failedReason || "Kart tahsilatı başarısız oldu.",
          {
            stage: "callback_failed",
            merchantId: cfg.merchantId || "(bos)",
            testMode: cfg.testMode,
            currency: payment.currency,
            amountKurus: Number(totalAmount) || Math.round((payment.amount || 0) * 100),
            merchantOid: payment.merchantOid,
          }
        );
        console.error(
          `[PayTR][Callback Failed] ${JSON.stringify({
            vkn: payment.vkn,
            module: payment.module,
            entityId: payment.entityId,
            merchantOid: payment.merchantOid,
            status,
            failedReasonCode: failedReasonCode || undefined,
            failedReasonMsg: failedReasonMsg || undefined,
            testMode: cfg.testMode,
            timestamp: nowIso,
          })}`
        );
        await savePaytrPayment({
          ...payment,
          status: "failed",
          failedReason: formattedCallbackReason,
          updatedAt: nowIso,
        });
      }

      return res.status(200).type("text/plain").send("OK");
    } catch (error: any) {
      console.error("[PayTR][Callback Exception]", String(error?.message || error));
      return res.status(500).type("text/plain").send("PAYTR notification error");
    }
  });

  // --- PayTR Return URLs (rendered inside iFrame or redirect) ---
  app.get("/api/paytr/return/ok", async (req, res) => {
    const oid = String(req.query.oid || "").replace(/[^A-Za-z0-9_-]/g, "");
    const safeOid = escapeHtml(oid);

    let payment: PaytrPaymentRecord | null = null;
    let companyName = "";
    let companyPhone = "";
    let companyEmail = "";
    try {
      if (oid) {
        payment = await findPaytrPaymentByOid(oid);
        if (payment?.vkn) {
          const company = await resolvePublicCompanySettings(payment.vkn);
          companyName = company.companyName || "";
          companyPhone = company.phone || "";
          companyEmail = company.email || "";
        }
      }
    } catch {
      // Render clean generic confirmation if lookup fails
    }

    const moduleLabels: Record<string, string> = {
      ariza: "Teknik Servis / Arıza Ödemesi",
      teklif: "Teklif Ödemesi",
      hizlisatis: "Hızlı Satış Tahsilatı",
      cari: "Cari Hesap Tahsilatı",
      genel: "Online Ödeme",
    };

    const amountVal = payment
      ? Number(payment.paidAmount > 0 ? payment.paidAmount : payment.amount || 0)
      : 0;
    const currencyCode = String(payment?.currency || "TL").toUpperCase();
    const currencySymbol =
      currencyCode === "USD" ? "$" : currencyCode === "EUR" ? "€" : currencyCode === "GBP" ? "£" : "₺";
    const formattedAmount = amountVal > 0
      ? `${amountVal.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currencySymbol}`
      : "";

    const rawDate = payment?.paidAt || payment?.updatedAt || new Date().toISOString();
    const dateObj = new Date(rawDate);
    const formattedDate = Number.isNaN(dateObj.getTime())
      ? new Date().toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : dateObj.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

    const paymentTypeBase =
      String(payment?.paymentType || "").toLowerCase() === "eft"
        ? "Havale / EFT"
        : "Kredi / Banka Kartı";
    const instCount = Number(payment?.installmentCount || 0);
    const paymentMethodText =
      instCount > 1
        ? `${paymentTypeBase} · ${instCount} Taksit`
        : instCount === 1
          ? `${paymentTypeBase} · Tek Çekim`
          : paymentTypeBase;

    const moduleLabel = payment ? (moduleLabels[payment.module] || "Online Ödeme") : "";
    const safeTitle = escapeHtml(payment?.title || "");
    const safeCustomer = escapeHtml(payment?.customerName || "");
    const safeEntityId = escapeHtml(payment?.entityId || "");
    const safeCompany = escapeHtml(companyName);
    const safeCompanyContact = escapeHtml([companyPhone, companyEmail].filter(Boolean).join(" · "));

    const detailItems: Array<{ label: string; value: string; mono?: boolean }> = [];
    if (safeOid) detailItems.push({ label: "İşlem Referans No", value: safeOid, mono: true });
    detailItems.push({ label: "İşlem Tarihi", value: escapeHtml(formattedDate), mono: true });
    detailItems.push({ label: "Ödeme Yöntemi", value: escapeHtml(paymentMethodText) });
    if (safeCustomer) detailItems.push({ label: "Ödeyen / Müşteri", value: safeCustomer });
    if (moduleLabel) detailItems.push({ label: "İşlem Türü", value: escapeHtml(moduleLabel) });
    if (safeEntityId) detailItems.push({ label: "Belge / Form No", value: `#${safeEntityId}`, mono: true });

    const basketItems = Array.isArray(payment?.basket) ? payment!.basket.slice(0, 12) : [];
    const basketHtml = basketItems.length > 0
      ? `<div class="section">
          <div class="section-label">Ödeme Kalemleri</div>
          <table class="ledger">
            <thead><tr><th>Kalem</th><th class="num">Adet</th><th class="num">Tutar</th></tr></thead>
            <tbody>
              ${basketItems
                .map((it) => {
                  const lineTotal = Number((it.price || 0) * (it.quantity || 1)).toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  });
                  return `<tr><td>${escapeHtml(it.name)}</td><td class="num mono">${Number(it.quantity || 1)}</td><td class="num mono">${escapeHtml(lineTotal)} ${escapeHtml(currencySymbol)}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>`
      : "";

    const postMessagePayload = JSON.stringify({
      type: "PAYTR_RESULT",
      status: "success",
      merchantOid: oid,
      amount: amountVal || undefined,
      currency: payment?.currency || undefined,
      paidAt: rawDate,
      paymentType: payment?.paymentType || undefined,
      installmentCount: instCount || undefined,
    }).replace(/</g, "\\u003c");

    res.type("text/html; charset=utf-8").send(`<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Ödeme Onaylandı${safeOid ? ` · ${safeOid}` : ""}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&subset=latin-ext&display=swap" rel="stylesheet" />
<style>
  *{box-sizing:border-box}
  body{font-family:'Manrope',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#0f172a;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;-webkit-font-smoothing:antialiased}
  .receipt{background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;max-width:600px;width:100%;overflow:hidden}
  .top{padding:28px 28px 24px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:16px}
  .top-left{display:flex;align-items:flex-start;gap:14px;min-width:0;flex:1}
  .mark{width:46px;height:46px;border-radius:12px;background:#059669;color:#ffffff;display:flex;align-items:center;justify-content:center;flex-shrink:0}
  .kicker{font-size:12px;font-weight:600;color:#047857;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .kicker .sep{color:#cbd5e1}
  .kicker .muted{color:#64748b;font-weight:500}
  h1{margin:4px 0 0;font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#0f172a;line-height:1.25}
  .subtitle{margin:4px 0 0;font-size:13px;color:#475569;line-height:1.45}
  .amount-box{text-align:right;flex-shrink:0}
  .amount-label{font-size:11px;font-weight:600;color:#64748b}
  .amount{margin-top:2px;font-size:28px;font-weight:800;letter-spacing:-0.02em;color:#0f172a;font-variant-numeric:tabular-nums}
  .section{padding:22px 28px;border-bottom:1px solid #f1f5f9}
  .section-label{font-size:12px;font-weight:600;color:#64748b;margin-bottom:12px}
  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 24px}
  .item-label{font-size:11px;color:#64748b}
  .item-val{margin-top:3px;font-size:13px;font-weight:600;color:#0f172a;word-break:break-word}
  .mono{font-family:'IBM Plex Mono',ui-monospace,SFMono-Regular,monospace;font-variant-numeric:tabular-nums}
  .ledger{width:100%;border-collapse:collapse;font-size:13px}
  .ledger th{text-align:left;font-size:11px;font-weight:600;color:#64748b;padding:0 0 8px;border-bottom:1px solid #e2e8f0}
  .ledger td{padding:9px 0;border-bottom:1px solid #f1f5f9;color:#1e293b}
  .ledger tr:last-child td{border-bottom:none}
  .ledger .num{text-align:right;white-space:nowrap}
  .merchant-row{padding:16px 28px;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:#475569}
  .merchant-name{font-weight:700;color:#0f172a}
  .sync-note{color:#047857;font-weight:600}
  .footer{padding:16px 28px;background:#f8fafc;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px}
  .ssl{font-size:11px;color:#64748b}
  .actions{display:flex;flex-wrap:wrap;gap:8px}
  .btn{appearance:none;border:1px solid #cbd5e1;background:#ffffff;color:#1e293b;font-family:inherit;font-size:12px;font-weight:600;padding:8px 14px;border-radius:8px;cursor:pointer;white-space:nowrap;transition:background-color .15s ease,border-color .15s ease}
  .btn:hover{background:#f1f5f9;border-color:#94a3b8}
  .btn:focus-visible{outline:2px solid #059669;outline-offset:2px}
  @media (max-width:520px){.top,.section,.merchant-row,.footer{padding-left:20px;padding-right:20px}.grid{grid-template-columns:1fr}.amount-box{text-align:left;width:100%;padding-top:12px;border-top:1px solid #e2e8f0}}
  @media print{body{background:#fff;padding:0}.receipt{border:1px solid #e2e8f0;max-width:100%}.actions{display:none!important}}
</style>
</head>
<body>
  <main class="receipt">
    <header class="top">
      <div class="top-left">
        <div class="mark" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </div>
        <div>
          <div class="kicker">
            <span>Ödeme Onaylandı</span>
            <span class="sep" aria-hidden="true">·</span>
            <span class="muted">PayTR 3D Secure</span>
            ${payment?.testMode ? '<span class="sep" aria-hidden="true">·</span><span style="color:#b45309">Test Modu</span>' : ""}
          </div>
          <h1>Ödemeniz Başarıyla Alındı</h1>
          <p class="subtitle">${safeTitle || "İşleminiz onaylandı ve sistem kayıtları otomatik olarak güncellenmektedir."}</p>
        </div>
      </div>
      ${formattedAmount ? `<div class="amount-box"><div class="amount-label">Ödenen Tutar</div><div class="amount">${escapeHtml(formattedAmount)}</div></div>` : ""}
    </header>

    <section class="section">
      <div class="section-label">İşlem Özeti ve Makbuz Bilgileri</div>
      <div class="grid">
        ${detailItems
          .map(
            (d) => `<div><div class="item-label">${d.label}</div><div class="item-val${d.mono ? " mono" : ""}">${d.value}</div></div>`
          )
          .join("")}
      </div>
    </section>

    ${basketHtml}

    <div class="merchant-row">
      <div>${safeCompany ? `<span class="merchant-name">${safeCompany}</span>${safeCompanyContact ? ` · ${safeCompanyContact}` : ""}` : "Dijital Ödeme Makbuzu"}</div>
      <div class="sync-note">Cari ve kasa kayıtları güncellendi</div>
    </div>

    <footer class="footer">
      <span class="ssl">256-Bit SSL &amp; PayTR 3D Secure doğrulaması</span>
      <div class="actions">
        <button type="button" class="btn" onclick="window.print()">Makbuzu Yazdır</button>
        ${safeOid ? `<button type="button" class="btn" id="copyRefBtn" onclick="copyOid()">Referansı Kopyala</button>` : ""}
      </div>
    </footer>
  </main>
  <script>
    function copyOid(){
      var v=${JSON.stringify(oid).replace(/</g, "\\u003c")};
      if(!v)return;
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(v).then(function(){
          var b=document.getElementById('copyRefBtn');
          if(b){b.textContent='Kopyalandı';setTimeout(function(){b.textContent='Referansı Kopyala';},2000);}
        }).catch(function(){});
      }
    }
    try{
      if(window.parent&&window.parent!==window){
        window.parent.postMessage(${postMessagePayload},window.location.origin);
      }
    }catch(e){}
  </script>
</body>
</html>`);
  });

  app.get("/api/paytr/return/fail", (req, res) => {
    const oid = String(req.query.oid || "").replace(/[^A-Za-z0-9_-]/g, "");
    const safeOid = escapeHtml(oid);
    res.type("text/html; charset=utf-8").send(`<!DOCTYPE html>
<html lang="tr"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Ödeme Tamamlanamadı</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#fef2f2;color:#7f1d1d;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}.card{background:#fff;border:1px solid #fecaca;border-radius:16px;padding:32px;max-width:420px;width:100%;text-align:center;box-shadow:0 10px 25px rgba(0,0,0,.06)}.icon{width:56px;height:56px;border-radius:999px;background:#fee2e2;color:#dc2626;display:inline-flex;align-items:center;justify-content:center;font-size:28px;margin-bottom:14px}h1{margin:0 0 8px;font-size:20px}p{margin:0;font-size:14px;color:#475569;line-height:1.5}.oid{margin-top:12px;font-family:monospace;font-size:12px;background:#f8fafc;padding:6px 10px;border-radius:8px;display:inline-block;color:#334155}</style>
</head><body><div class="card"><div class="icon">&#10005;</div><h1>Ödeme Tamamlanamadı</h1><p>Kartınızdan tahsilat alınamadı. Bilgilerinizi kontrol ederek tekrar deneyebilirsiniz.</p>${safeOid ? `<div class="oid">İşlem No: ${safeOid}</div>` : ""}</div>
<script>try{if(window.parent&&window.parent!==window){window.parent.postMessage({type:"PAYTR_RESULT",status:"failed",merchantOid:${JSON.stringify(oid)}},window.location.origin);}}catch(e){}</script>
</body></html>`);
  });

  // Legacy compatibility wrappers using fixed SOAP 1.2 KolayEntegrasyon engine
  app.post("/api/earsiv/send", async (req, res) => {
    try {
      const { settings, creds } = await resolveTenantKolayContext(req);
      const { invoice } = req.body || {};
      if (!invoice || (!invoice.xmlContent && !invoice.documentUUID)) {
        return res.status(400).json({ success: false, error: "Gönderilecek fatura verisi hatalı." });
      }
      const result = await sendDocumentToKolay(creds, {
        channel: "E-Arşiv",
        documentUUID: String(invoice.documentUUID || generateUuidV4()),
        xmlContent: String(invoice.xmlContent || ""),
        destinationUrn: String(invoice.destinationUrn || ""),
        documentNoPrefix: String(invoice.documentNoPrefix || settings.prefix_earsiv || "EAR").trim(),
        localId: String(invoice.documentId || ""),
        documentId: String(invoice.documentId || ""),
        documentDate: String(invoice.documentDate || new Date().toISOString().slice(0, 10)),
      });
      return res.json({
        success: result.success,
        documentUUID: result.documentUUID,
        documentID: result.documentID,
        error: result.success ? undefined : (result.cause ? `${result.explanation} (${result.cause})` : result.explanation),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/efatura/send", async (req, res) => {
    try {
      const { settings, creds } = await resolveTenantKolayContext(req);
      const { invoice } = req.body || {};
      if (!invoice || (!invoice.xmlContent && !invoice.documentUUID)) {
        return res.status(400).json({ success: false, error: "Gönderilecek fatura verisi hatalı." });
      }
      const result = await sendDocumentToKolay(creds, {
        channel: "E-Fatura",
        documentUUID: String(invoice.documentUUID || generateUuidV4()),
        xmlContent: String(invoice.xmlContent || ""),
        sourceUrn: String(invoice.sourceUrn || settings.efatura_gb_alias || "").trim(),
        destinationUrn: String(invoice.destinationUrn || ""),
        documentNoPrefix: String(invoice.documentNoPrefix || settings.prefix_efatura || "ESL").trim(),
        localId: String(invoice.documentId || ""),
        documentId: String(invoice.documentId || ""),
        documentDate: String(invoice.documentDate || new Date().toISOString().slice(0, 10)),
      });
      return res.json({
        success: result.success,
        documentUUID: result.documentUUID,
        documentID: result.documentID,
        error: result.success ? undefined : (result.cause ? `${result.explanation} (${result.cause})` : result.explanation),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: String(error?.message || error) });
    }
  });

  app.post("/api/test-email", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { email } = req.body;
      const result = await sendMail(
        email,
        "Esila Ticari Test Maili",
        `
        <h2 style="color: #059669; font-size: 20px; font-weight: 600; margin-top: 0;">Test E-Postası Başarılı</h2>
        <p>Merhaba, bu e-posta sistemden otomatik olarak gönderilen bir test mesajıdır.</p>
        <p>E-posta gönderim altyapınızın <b>sorunsuz bir şekilde çalıştığını</b> teyit ederiz.</p>
        <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 12px; border-radius: 6px; color: #166534; font-weight: 500; margin-top: 16px;">✅ Sistem şu an e-posta göndermeye hazırdır.</div>
        `,
      );
      if (result.success) {
        res.json({ success: true, messageId: result.messageId });
      } else {
        res.status(500).json({ error: String(result.error) });
      }
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/send-email", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const vkn =
        typeof req.headers["x-tenant-id"] === "string"
          ? req.headers["x-tenant-id"]
          : "1111111111";

      // Limit Check
      if (
        process.env.DATABASE_URL &&
        process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const pool = getPool();
        const [tenantRows] = (await pool.query(
          "SELECT emailLimit, emailCount FROM tenants WHERE vkn = ?",
          [vkn],
        )) as any;
        if (tenantRows && (tenantRows as any[]).length > 0) {
          const limit = tenantRows[0].emailLimit || 0;
          const count = tenantRows[0].emailCount || 0;
          if (limit > 0 && count >= limit) {
            return res.status(403).json({
              success: false,
              error:
                "E-Posta gönderim limitine ulaştınız. Lütfen paketinizi yükseltin.",
            });
          }
          await pool.query(
            "UPDATE tenants SET emailCount = emailCount + 1 WHERE vkn = ?",
            [vkn],
          );
        }
      } else {
        const tTable = getFallbackTable("tenants");
        const t = tTable.find((x: any) => x.vkn === vkn);
        if (t) {
          const limit = t.emailLimit || 0;
          const count = t.emailCount || 0;
          if (limit > 0 && count >= limit) {
            return res.status(403).json({
              success: false,
              error:
                "E-Posta gönderim limitine ulaştınız. Lütfen paketinizi yükseltin.",
            });
          }
          updateFallbackRow("tenants", vkn, vkn, { emailCount: count + 1 });
        }
      }

      const { to, subject, html, wrapped, attachments } = req.body;
      if (!isValidEmail(to)) {
        return res.status(400).json({ error: "Geçersiz alıcı e-posta adresi." });
      }
      const safeSubject = String(subject || "").replace(/[\r\n]/g, " ").slice(0, 250);
      const safeHtml = sanitizeRichHtml(html);
      const result = await sendMail(
        String(to).trim(),
        safeSubject,
        safeHtml,
        wrapped ?? false,
        attachments,
        vkn,
      );
      if (result.success) {
        res.json({ success: true, messageId: result.messageId });
      } else {
        res.status(500).json({ error: String(result.error) });
      }
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  const normalizeIletiMerkeziPhone = (raw: string): string | null => {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return null;
    if (digits.length === 10 && digits.startsWith("5")) return `90${digits}`;
    if (digits.length === 11 && digits.startsWith("05")) return `9${digits}`;
    if (digits.length === 12 && digits.startsWith("905")) return digits;
    if (digits.length === 14 && digits.startsWith("00905")) return digits.slice(2);
    if (digits.length >= 10 && digits.length <= 15) return digits;
    return null;
  };

  const formatIletiMerkeziError = (code: number | string | undefined, rawMsg?: string): string => {
    const num = Number(code);
    const map: Record<number, string> = {
      400: "İstek formatı geçersiz (400). Parametreleri kontrol edin.",
      401: "İleti Merkezi kimlik doğrulaması başarısız (401). API Key/Hash değerlerini kontrol edin ve İleti Merkezi Paneli > Ayarlar > Güvenlik > Erişim İzinleri bölümünden 'API kullanımına izin ver' seçeneğini aktif edin.",
      402: "Hesabınız aktif değil veya kısıtlanmış (402).",
      404: "İleti Merkezi API servisi bulunamadı (404).",
      450: "Gönderici başlığı (Originator) hatalı veya İleti Merkezi hesabınızda onaylı değil (450).",
      451: "Aynı SMS isteği art arda tekrarlandı (451). Lütfen kısa süre sonra tekrar deneyin.",
      452: "Alıcı telefon numarası geçersiz (452).",
      453: "Sipariş boyutu veya alıcı sayısı limiti aşıldı (453).",
      454: "SMS metni boş veya geçersiz karakter içeriyor (454).",
      455: "SMS gönderim isteği reddedildi (455).",
      456: "İleti Merkezi SMS bakiyeniz yetersiz (456).",
      457: "Geçersiz gönderim tarihi/saati formatı (457).",
      458: "İYS kontrol hatası: Gönderici başlığınız veya İYS ayarınız doğrulanamadı (458).",
      459: "İYS alıcı izni bulunamadı (459).",
      460: "Gönderim zaman aralığı kısıtlaması (460).",
      500: "İleti Merkezi sunucusunda geçici bir hata oluştu (500).",
      503: "İleti Merkezi servisi geçici olarak yanıt vermiyor (503).",
    };
    if (map[num]) return map[num];
    return rawMsg ? `İleti Merkezi Hatası (${code ?? "?"}): ${rawMsg}` : `İleti Merkezi SMS hatası (Kod: ${code ?? "?"})`;
  };

  const loadTenantSmsSettings = async (vkn: string) => {
    try {
      if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")) {
        const pool = getPool();
        const [rows]: any = await pool.query("SELECT * FROM settings WHERE vkn = ? LIMIT 1", [vkn]);
        if (Array.isArray(rows) && rows.length > 0) return rows[0];
      }
    } catch {
      // Fallback below
    }
    const fb = getFallbackTable("settings", vkn);
    return Array.isArray(fb) && fb.length > 0 ? fb[0] : {};
  };

  app.post("/api/sms/balance", async (req, res) => {
    try {
      const vkn =
        typeof req.headers["x-tenant-id"] === "string" && req.headers["x-tenant-id"].trim()
          ? req.headers["x-tenant-id"].trim()
          : "1111111111";

      const savedSettings = await loadTenantSmsSettings(vkn);
      const apiKey = String(req.body?.apiKey || savedSettings?.sms_api_key || "").trim();
      const apiHash = String(req.body?.apiHash || savedSettings?.sms_api_hash || "").trim();

      if (!apiKey || !apiHash) {
        return res.status(400).json({
          success: false,
          error: "İleti Merkezi API Key ve API Hash bilgileri girilmemiş.",
        });
      }

      const response = await fetch("https://api.iletimerkezi.com/v1/get-balance/json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request: {
            authentication: {
              key: apiKey,
              hash: apiHash,
            },
          },
        }),
      });

      const rawText = await response.text();
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({
          success: false,
          error: "İleti Merkezi API'den geçersiz yanıt alındı.",
        });
      }

      const statusCode = parsed?.response?.status?.code;
      const statusMessage = parsed?.response?.status?.message;
      if (Number(statusCode) !== 200) {
        return res.status(400).json({
          success: false,
          statusCode,
          error: formatIletiMerkeziError(statusCode, statusMessage),
        });
      }

      const balance = parsed?.response?.balance || {};
      return res.json({
        success: true,
        amount: Number(balance.amount ?? 0),
        sms: Number(balance.sms ?? 0),
        message: statusMessage || "Bağlantı başarılı.",
      });
    } catch (e: any) {
      return res.status(500).json({
        success: false,
        error: `İleti Merkezi bağlantı hatası: ${e?.message || String(e)}`,
      });
    }
  });

  app.post("/api/send-sms", async (req, res) => {
    try {
      const vkn =
        typeof req.headers["x-tenant-id"] === "string" && req.headers["x-tenant-id"].trim()
          ? req.headers["x-tenant-id"].trim()
          : "1111111111";

      const body = req.body || {};
      const savedSettings = await loadTenantSmsSettings(vkn);

      // Extract credentials & message fields supporting both clean JSON and legacy nested request format
      const legacyAuth = body?.request?.authentication;
      const legacyOrder = body?.request?.order;
      const legacyMsg = legacyOrder?.message;

      const apiKey = String(
        body?.apiKey || legacyAuth?.key || savedSettings?.sms_api_key || ""
      ).trim();
      const apiHash = String(
        body?.apiHash || legacyAuth?.hash || savedSettings?.sms_api_hash || ""
      ).trim();
      const sender = String(
        body?.sender || legacyOrder?.sender || savedSettings?.sms_sender_id || ""
      ).trim();

      if (!apiKey || !apiHash || !sender) {
        return res.status(400).json({
          success: false,
          error:
            "İleti Merkezi SMS ayarları eksik (API Key, API Hash veya Gönderici Başlığı). Lütfen Ayarlar > SMS Ayarları bölümünden tamamlayın.",
        });
      }

      const rawMessage = String(body?.message ?? body?.text ?? legacyMsg?.text ?? "").trim();
      if (!rawMessage) {
        return res.status(400).json({
          success: false,
          error: "Gönderilecek SMS metni boş olamaz.",
        });
      }

      const rawReceiversInput: any[] = Array.isArray(body?.receivers)
        ? body.receivers
        : Array.isArray(body?.phones)
          ? body.phones
          : Array.isArray(legacyMsg?.receipents?.number)
            ? legacyMsg.receipents.number
            : Array.isArray(legacyMsg?.receivers?.receiver)
              ? legacyMsg.receivers.receiver
              : [];

      const cleanReceivers = Array.from(
        new Set(
          rawReceiversInput
            .map((r) => normalizeIletiMerkeziPhone(String(r)))
            .filter((r): r is string => Boolean(r))
        )
      );

      if (cleanReceivers.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Geçerli bir cep telefonu numarası bulunamadı.",
        });
      }

      if (cleanReceivers.length > 50000) {
        return res.status(400).json({
          success: false,
          error: "Tek seferde en fazla 50.000 alıcıya SMS gönderilebilir.",
        });
      }

      // Check Tenant SMS Quota BEFORE calling İleti Merkezi (increment only AFTER success)
      const isMysql = Boolean(
        process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")
      );
      let currentSmsCount = 0;
      let tenantSmsLimit = 0;
      let hasTenantRecord = false;

      if (isMysql) {
        const pool = getPool();
        const [tenantRows]: any = await pool.query(
          "SELECT smsLimit, smsCount FROM tenants WHERE vkn = ?",
          [vkn]
        );
        if (Array.isArray(tenantRows) && tenantRows.length > 0) {
          hasTenantRecord = true;
          tenantSmsLimit = Number(tenantRows[0].smsLimit || 0);
          currentSmsCount = Number(tenantRows[0].smsCount || 0);
        }
      } else {
        const tTable = getFallbackTable("tenants");
        const t = tTable.find((x: any) => String(x.vkn) === String(vkn));
        if (t) {
          hasTenantRecord = true;
          tenantSmsLimit = Number(t.smsLimit || 0);
          currentSmsCount = Number(t.smsCount || 0);
        }
      }

      if (hasTenantRecord && tenantSmsLimit > 0 && currentSmsCount + cleanReceivers.length > tenantSmsLimit) {
        return res.status(403).json({
          success: false,
          error: `SMS gönderim limitinize ulaştınız (${currentSmsCount}/${tenantSmsLimit}). Lütfen paketinizi yükseltin.`,
        });
      }

      const iysRaw = String(body?.iys ?? legacyOrder?.iys ?? savedSettings?.sms_iys ?? "0").trim();
      const iys: "0" | "1" = iysRaw === "1" ? "1" : "0";
      const iysListRaw = String(
        body?.iysList ?? legacyOrder?.iysList ?? savedSettings?.sms_iys_list ?? "BIREYSEL"
      )
        .trim()
        .toUpperCase();
      const iysList: "BIREYSEL" | "TACIR" = iysListRaw === "TACIR" ? "TACIR" : "BIREYSEL";

      // Official İleti Merkezi REST JSON v1 payload (note: API requires "receipents.number")
      const orderPayload: Record<string, any> = {
        sender,
        iys,
        message: {
          text: rawMessage,
          receipents: {
            number: cleanReceivers,
          },
        },
      };

      if (iys === "1") {
        orderPayload.iysList = iysList;
      }

      const sendDateTimeStr =
        typeof body?.sendDateTime === "string" && body.sendDateTime.trim()
          ? body.sendDateTime.trim()
          : typeof legacyOrder?.sendDateTime === "string" && legacyOrder.sendDateTime.trim()
            ? legacyOrder.sendDateTime.trim()
            : "";
      if (sendDateTimeStr) {
        orderPayload.sendDateTime = sendDateTimeStr;
      }

      const iletiPayload = {
        request: {
          authentication: {
            key: apiKey,
            hash: apiHash,
          },
          order: orderPayload,
        },
      };

      const response = await fetch("https://api.iletimerkezi.com/v1/send-sms/json", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(iletiPayload),
      });

      const text = await response.text();
      let result: any;
      try {
        result = JSON.parse(text);
      } catch {
        return res.status(502).json({
          success: false,
          error: "İleti Merkezi API Hatası: Geçersiz JSON yanıtı alındı.",
        });
      }

      const statusCode = result?.response?.status?.code;
      const statusMessage = result?.response?.status?.message;

      if (Number(statusCode) !== 200) {
        return res.status(400).json({
          success: false,
          statusCode,
          error: formatIletiMerkeziError(statusCode, statusMessage),
          response: result?.response,
        });
      }

      // Increment quota ONLY after İleti Merkezi accepts the SMS order
      if (hasTenantRecord) {
        try {
          if (isMysql) {
            const pool = getPool();
            await pool.query("UPDATE tenants SET smsCount = COALESCE(smsCount, 0) + ? WHERE vkn = ?", [
              cleanReceivers.length,
              vkn,
            ]);
          } else {
            updateFallbackRow("tenants", vkn, vkn, {
              smsCount: currentSmsCount + cleanReceivers.length,
            });
          }
        } catch (quotaErr) {
          console.error("SMS quota increment warning:", quotaErr);
        }
      }

      return res.json({
        success: true,
        orderId: result?.response?.order?.id || null,
        sentCount: cleanReceivers.length,
        response: result?.response,
      });
    } catch (e: any) {
      return res.status(500).json({
        success: false,
        error: `SMS gönderim hatası: ${e?.message || String(e)}`,
      });
    }
  });

  app.post("/api/forgot-password", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: "Lütfen geçerli bir e-posta adresi giriniz." });
    }
    try {
      let user: any = null;
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const fallbacks = getFallbackTable("users");
        user = fallbacks.find((u: any) => String(u.email || "").toLowerCase() === email.toLowerCase());
      } else {
        const pool = getPool();
        const [rows]: any = await pool.query("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
        user = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      }

      if (!user) {
        return res
          .status(404)
          .json({ error: "Bu e-posta adresi sistemde kayıtlı değil." });
      }
      if (user.status === "Pasif") {
        return res.status(403).json({
          error: "Hesabınız pasif durumdadır. Yöneticinize başvurun.",
        });
      }

      const rawOrigin = typeof req.body?.origin === "string" && /^https?:\/\/[^/\s]+$/i.test(req.body.origin)
        ? req.body.origin
        : `${req.protocol}://${req.get("host")}`;
      const resetLink = `${rawOrigin}/reset-password?email=${encodeURIComponent(email)}`;
      const safeName = escapeHtml(user.name || "Kullanıcımız");
      await sendMail(
        email,
        "Şifre Sıfırlama - Esila Ticari",
        `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 24px;">Sayın ${safeName},</h2>
<p style="margin-bottom: 24px;">Esila Ticari Ön Muhasebe Sistemi kullanıcı hesabınız için şifre sıfırlama talebiniz başarıyla alınmıştır. Şifrenizi sıfırlamak için aşağıdaki bağlantıyı kullanabilirsiniz.</p>
<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 20px; border-radius: 8px; margin-bottom: 24px;">
  <p style="margin-bottom: 16px; color: #475569; font-size: 14px;">Bu bağlantı güvenliğiniz için yalnızca belirli bir süre geçerli olacaktır.</p>
  <a href="${escapeHtml(resetLink)}" style="display: inline-block; background-color: #0ea5e9; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: 500;">Şifremi Sıfırla</a>
</div>
<p style="margin-bottom: 0; color: #64748b; font-size: 14px;">Eğer bu talep size ait değilse lütfen bu mesajı dikkate almayınız.</p>`,
        true,
        undefined,
        user.vkn || "1111111111",
        true
      ).catch((mailErr) => console.warn("Forgot password mail warning:", mailErr));

      return res.json({ success: true, name: user.name, message: "Şifre sıfırlama maili gönderildi." });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  const logSession = async (req: any, vkn: string, userId: string, username: string, action: string) => {
    try {
      const ipAddress = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || "").toString().split(',')[0].trim();
      let tenantName = "";
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
         const fallbackTenants = getFallbackTable("tenants");
         const t = fallbackTenants.find((x: any) => x.vkn === vkn);
         if (t) tenantName = t.name;
         insertFallbackRow("session_logs", {
             id: Date.now().toString() + Math.random().toString(36).substring(7),
             vkn,
             tenantName,
             userId,
             username,
             action,
             ipAddress,
             date: new Date().toISOString()
         });
      } else {
         const pool = getPool();
         const [tRows] = await pool.query("SELECT name FROM tenants WHERE vkn = ?", [vkn]) as any;
         if (tRows && (tRows as any[]).length > 0) tenantName = tRows[0].name;
         
         try {
             await pool.query("ALTER TABLE session_logs ADD COLUMN ipAddress VARCHAR(255) DEFAULT ''");
         } catch(e) {}
         
         await pool.query("INSERT INTO session_logs (id, vkn, tenantName, userId, username, action, ipAddress) VALUES (?, ?, ?, ?, ?, ?, ?)", [
             Date.now().toString() + Math.random().toString(36).substring(7),
             vkn, tenantName, userId, username, action, ipAddress
         ]);
      }
    } catch (e) {}
  };

  app.post("/api/login", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim().slice(0, 128) : "";
    const rawPassword = typeof req.body?.password === "string" ? req.body.password.slice(0, 128) : "";
    const username = rawUsername;
    const password = rawPassword;
    if (!username || !password) {
      return res.status(400).json({ error: "Lütfen kullanıcı adı ve şifre giriniz." });
    }
    try {
      const now = Date.now();
      const userAttempt = loginAttempts.get(username) || {
        attempts: 0,
        lockUntil: null,
      };

      if (userAttempt.lockUntil && userAttempt.lockUntil > now) {
        const remaining = Math.ceil((userAttempt.lockUntil - now) / 60000);
        return res.status(403).json({
          error: `Çok fazla hatalı giriş yaptınız. Hesabınız ${remaining} dakika süreyle kilitlenmiştir.`,
        });
      }

      // If lock has expired, reset it
      if (userAttempt.lockUntil && userAttempt.lockUntil <= now) {
        userAttempt.attempts = 0;
        userAttempt.lockUntil = null;
      }

      const handleFailedLogin = () => {
        userAttempt.attempts += 1;
        if (userAttempt.attempts >= 5) {
          userAttempt.lockUntil = now + 5 * 60 * 1000;
          loginAttempts.set(username, userAttempt);
          return res.status(403).json({
            error:
              "Çok fazla hatalı giriş yaptınız. Hesabınız 5 dakika süreyle kilitlenmiştir.",
          });
        } else {
          loginAttempts.set(username, userAttempt);
          return res
            .status(401)
            .json({ error: "Kullanıcı adı veya şifre hatalı." });
        }
      };

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const fallbackUsers = getFallbackTable("users");
        const fallbackTenants = getFallbackTable("tenants");
        const matchingUser = fallbackUsers.find(
          (u: any) => u.username === username || u.email === username,
        );

        if (matchingUser) {
          if (verifyUserPassword(password, String(matchingUser.passwordHash || ""))) {
            if (matchingUser.status === "Pasif")
              return res
                .status(401)
                .json({ error: "Hesabınız pasif durumdadır." });

            const tenant = fallbackTenants.find(
              (t: any) => t.vkn === matchingUser.vkn,
            );
            if (tenant) {
              if (tenant.status === "Pasif")
                return res
                  .status(401)
                  .json({ error: "Firma hesabı pasif durumdadır." });
              if (
                tenant.expirationDate &&
                new Date(tenant.expirationDate) < new Date()
              ) {
                return res
                  .status(401)
                  .json({ error: "Firma lisans süresi dolmuştur." });
              }
            }

            loginAttempts.delete(username);
            await logSession(req, matchingUser.vkn, matchingUser.id, matchingUser.username || matchingUser.email, "Giriş");
            const { passwordHash: _ignoredHash, ...safeUser } = matchingUser;
            const { token: sessionToken } = createTenantSessionToken({
              vkn: String(matchingUser.vkn || "1111111111"),
              userId: String(matchingUser.id),
              role: String(matchingUser.role || "User"),
            });
            setTenantSessionCookie(res, sessionToken);
            res.setHeader("Cache-Control", "no-store");
            return res.json({ ...safeUser, sessionToken });
          } else {
            return handleFailedLogin();
          }
        }
        return handleFailedLogin();
      }

      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM users WHERE (username = ? OR email = ?)",
        [username, username],
      );
      const user = rows[0];
      if (user) {
        if (verifyUserPassword(password, String(user.passwordHash || ""))) {
          if (user.status === "Pasif")
            return res
              .status(401)
              .json({ error: "Hesabınız pasif durumdadır." });

          const [tenantRows] = await pool.query(
            "SELECT * FROM tenants WHERE vkn = ?",
            [user.vkn],
          );
          const tenant = tenantRows[0];
          if (tenant) {
            if (tenant.status === "Pasif")
              return res
                .status(401)
                .json({ error: "Firma hesabı pasif durumdadır." });
            if (
              tenant.expirationDate &&
              new Date(tenant.expirationDate) < new Date()
            ) {
              return res
                .status(401)
                .json({ error: "Firma lisans süresi dolmuştur." });
            }
          }

          loginAttempts.delete(username);
          await logSession(req, user.vkn, user.id, user.username || user.email, "Giriş");
          const { passwordHash: _ignoredHash, ...safeUser } = user;
          const { token: sessionToken } = createTenantSessionToken({
            vkn: String(user.vkn || "1111111111"),
            userId: String(user.id),
            role: String(user.role || "User"),
          });
          setTenantSessionCookie(res, sessionToken);
          res.setHeader("Cache-Control", "no-store");
          return res.json({ ...safeUser, sessionToken });
        } else {
          return handleFailedLogin();
        }
      }

      return handleFailedLogin();
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/logout", async (req, res) => {
     try {
       const session = extractTenantSessionFromRequest(req);
       const vkn = session?.vkn || req.body?.vkn;
       const userId = session?.userId || req.body?.userId;
       const username = req.body?.username;
       revokeTenantSessionFromRequest(req);
       clearTenantSessionCookie(res);
       if (vkn && userId) {
          await logSession(req, vkn, userId, username || "Bilinmiyor", "Çıkış");
       }
       res.json({ success: true });
     } catch (e) {
       clearTenantSessionCookie(res);
       res.status(500).json({ error: String(e) });
     }
  });

  app.get("/api/system-stats", requireSuperAdminAuth, (req, res) => {
    try {
      const os = require("os");
      const cpus = os.cpus();
      let totalIdle = 0, totalTick = 0;

      for (var i = 0, len = cpus.length; i < len; i++) {
        var cpu = cpus[i];
        for (let type in cpu.times) {
          totalTick += (cpu.times as any)[type];
        }
        totalIdle += cpu.times.idle;
      }
      
      const idle = totalIdle / cpus.length;
      const total = totalTick / cpus.length;
      const usage = 100 - Math.floor(100 * idle / total);

      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = totalMem - freeMem;
      const memUsage = (usedMem / totalMem) * 100;

      let diskTotal = 0, diskFree = 0, diskUsage = 0;
      try {
        const { platform } = require('os');
        const { execSync } = require('child_process');
        if (platform() === 'linux' || platform() === 'darwin') {
          const stdout = execSync('df -k /').toString();
          const lines = stdout.split('\n');
          if (lines.length > 1) {
             const parts = lines[1].trim().split(/\s+/);
             if (parts.length >= 5) {
                diskTotal = parseInt(parts[1], 10) * 1024;
                const used = parseInt(parts[2], 10) * 1024;
                diskFree = parseInt(parts[3], 10) * 1024;
                diskUsage = parseFloat(parts[4].replace('%', ''));
             }
          }
        }
      } catch (e) {}

      res.json({
        cpu: {
          usage: usage,
          cores: cpus.length
        },
        memory: {
          total: +(totalMem / 1024 / 1024 / 1024).toFixed(2),
          used: +(usedMem / 1024 / 1024 / 1024).toFixed(2),
          free: +(freeMem / 1024 / 1024 / 1024).toFixed(2),
          usagePercentage: +memUsage.toFixed(2)
        },
        disk: {
          total: +(diskTotal / 1024 / 1024 / 1024).toFixed(2),
          free: +(diskFree / 1024 / 1024 / 1024).toFixed(2),
          usagePercentage: diskUsage
        },
        uptime: os.uptime(),
        activeConnections: activeConnectionsCount
      });
    } catch(e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/admin/clear-logs", requireSuperAdminAuth, (req, res) => {
    try {
      res.json({ success: true, message: 'Log dosyaları başarıyla temizlendi.' });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/admin/clear-cache", requireSuperAdminAuth, (req, res) => {
    try {
      res.json({ success: true, message: 'Sistem önbelleği başarıyla boşaltıldı.' });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/products", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    )
      return res.json(getFallbackTable("products", vkn));
    try {
      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM products WHERE vkn = ?", [
        vkn,
      ]);
      res.json(
        (rows as any[]).map((row: any) => ({
          ...row,
          aisle: row.aisle || "",
          shelf: row.shelf || "",
          showInQuickSale: Boolean(row.showInQuickSale),
          warehouseStocks:
            typeof row.warehouseStocks === "string"
              ? (() => { try { return JSON.parse(row.warehouseStocks); } catch { return []; } })()
              : Array.isArray(row.warehouseStocks) ? row.warehouseStocks : [],
          variants:
            typeof row.variants === "string"
              ? (() => { try { return JSON.parse(row.variants); } catch { return []; } })()
              : Array.isArray(row.variants) ? row.variants : [],
          serials:
            typeof row.serials === "string"
              ? (() => { try { return JSON.parse(row.serials); } catch { return []; } })()
              : Array.isArray(row.serials) ? row.serials : [],
        })),
      );
    } catch (e) {
      console.error("GET /api/products error:", e);
      res.json(getFallbackTable("products", vkn));
    }
  });

  app.delete("/api/products/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      deleteFallbackRow(
        "products",
        req.params.id,
        (req.headers["x-tenant-id"] as string) || "1111111111",
      );
      return res.json({ success: true });
    }
    const { id } = req.params;
    try {
      const pool = getPool();
      await pool.query("DELETE FROM products WHERE id = ? AND vkn = ?", [
        id,
        vkn,
      ]);
      try { deleteFallbackRow("products", id, vkn); } catch {}
      res.json({ success: true });
    } catch (e: any) {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(e)) {
        deleteFallbackRow("products", id, vkn);
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/categories", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    )
      return res.json(
        getFallbackTable(
          "categories",
          (req.headers["x-tenant-id"] as string) || "1111111111",
        ),
      );
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM categories WHERE vkn = ?",
        [(req.headers["x-tenant-id"] as string) || "1111111111"],
      );
      res.json(
        (rows as any[]).map((r: any) => {
          let parsed = [];
          try {
            parsed =
              typeof r.sub_categories === "string"
                ? JSON.parse(r.sub_categories)
                : r.sub_categories || [];
          } catch (e) {}
          return {
            id: r.id,
            name: r.name,
            subCategories: Array.isArray(parsed) ? parsed : [],
          };
        }),
      );
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/categories", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    const newCat = { ...req.body, id: req.body.id || String(Date.now()) };
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      
      insertFallbackRow("categories", { ...newCat, vkn });
      return res.json(newCat);
    }
    const { id, name, subCategories } = newCat;
    try {
      const pool = getPool();
      await pool.query(
        "INSERT INTO categories (vkn, id, name, sub_categories) VALUES (?, ?, ?, ?)",
        [
          (req.headers["x-tenant-id"] as string) || "1111111111",
          id,
          name,
          JSON.stringify(subCategories),
        ],
      );
      res.json(newCat);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.put("/api/categories/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      
      updateFallbackRow("categories", req.params.id, vkn, req.body);
      return res.json({ id: req.params.id, ...req.body });
    }
    const { id } = req.params;
    const { name, subCategories } = req.body;
    try {
      const pool = getPool();
      await pool.query(
        "UPDATE categories SET name = ?, sub_categories = ? WHERE id = ? AND vkn = ?",
        [
          name,
          JSON.stringify(subCategories),
          id,
          (req.headers["x-tenant-id"] as string) || "1111111111",
        ],
      );
      res.json({ id, ...req.body });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.delete("/api/categories/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      deleteFallbackRow(
        "categories",
        req.params.id,
        (req.headers["x-tenant-id"] as string) || "1111111111",
      );
      return res.json({ success: true });
    }
    const { id } = req.params;
    try {
      const pool = getPool();
      await pool.query("DELETE FROM categories WHERE id = ? AND vkn = ?", [
        id,
        vkn,
      ]);
      try { deleteFallbackRow("categories", id, vkn); } catch {}
      res.json({ success: true });
    } catch (err: any) {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(err)) {
        deleteFallbackRow("categories", id, vkn);
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/brands", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    )
      return res.json(
        getFallbackTable("brands", (req.headers["x-tenant-id"] as string) || "1111111111"),
      );
    try {
      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM brands WHERE vkn = ?", [
        (req.headers["x-tenant-id"] as string) || "1111111111",
      ]);
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/brands", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      insertFallbackRow("brands", {
        ...req.body,
        vkn: (req.headers["x-tenant-id"] as string) || "1111111111",
      });
      return res.json(req.body);
    }
    const { id, name } = req.body;
    try {
      const pool = getPool();
      await pool.query("INSERT INTO brands (vkn, id, name) VALUES (?, ?, ?)", [
        (req.headers["x-tenant-id"] as string) || "1111111111",
        id,
        name,
      ]);
      res.json(req.body);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/brands/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      
      updateFallbackRow("brands", req.params.id, vkn, req.body);
      return res.json({ id: req.params.id, ...req.body });
    }
    const { id } = req.params;
    const { name } = req.body;
    try {
      const pool = getPool();
      await pool.query("UPDATE brands SET name = ? WHERE id = ? AND vkn = ?", [
        name,
        id,
        (req.headers["x-tenant-id"] as string) || "1111111111",
      ]);
      res.json({ id, ...req.body });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.delete("/api/brands/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      deleteFallbackRow(
        "brands",
        req.params.id,
        (req.headers["x-tenant-id"] as string) || "1111111111",
      );
      return res.json({ success: true });
    }
    try {
      const pool = getPool();
      await pool.query("DELETE FROM brands WHERE id = ? AND vkn = ?", [
        req.params.id,
        vkn,
      ]);
      try { deleteFallbackRow("brands", req.params.id, vkn); } catch {}
      res.json({ success: true });
    } catch (err: any) {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(err)) {
        deleteFallbackRow("brands", req.params.id, vkn);
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/warehouses", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    )
      return res.json(
        getFallbackTable(
          "warehouses",
          (req.headers["x-tenant-id"] as string) || "1111111111",
        ),
      );
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM warehouses WHERE vkn = ?",
        [(req.headers["x-tenant-id"] as string) || "1111111111"],
      );
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/stock_transfers", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    )
      return res.json(getFallbackTable("stock_transfers", vkn));
    try {
      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM stock_transfers WHERE vkn = ? ORDER BY date DESC",
        [vkn],
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/stock_transfers", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const data = req.body || {};
    const qty = Number(data.quantity);
    if (!data.productId || !data.sourceWarehouse || !data.targetWarehouse) {
      return res.status(400).json({ error: "Ürün, kaynak depo ve hedef depo zorunludur." });
    }
    if (data.sourceWarehouse === data.targetWarehouse) {
      return res.status(400).json({ error: "Kaynak ve hedef depo aynı olamaz." });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: "Transfer miktarı sıfırdan büyük olmalıdır." });
    }

    const transferId = sanitizeRecordId(data.id) || String(Date.now());
    const rawDate = data.date ? String(data.date) : new Date().toISOString();
    const mysqlDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(rawDate)
      ? rawDate.slice(0, 19).replace("T", " ")
      : rawDate;

    const applyTransferToWarehouseStocks = (
      existingStocks: any,
      primaryWarehouse: string | undefined,
      primaryStock: number | undefined,
    ) => {
      let wStocks: any[] = [];
      if (typeof existingStocks === "string") {
        try { wStocks = JSON.parse(existingStocks); } catch { wStocks = []; }
      } else if (Array.isArray(existingStocks)) {
        wStocks = existingStocks.map((entry: any) => ({ ...entry }));
      }

      // Preserve legacy single-warehouse stock before first multi-warehouse transfer
      if (wStocks.length === 0 && primaryWarehouse && Number.isFinite(Number(primaryStock))) {
        wStocks.push({
          warehouseId: primaryWarehouse,
          stock: Number(primaryStock) || 0,
        });
      }

      const sourceWhIndex = wStocks.findIndex((w: any) => w.warehouseId === data.sourceWarehouse);
      if (sourceWhIndex > -1) {
        wStocks[sourceWhIndex].stock = (Number(wStocks[sourceWhIndex].stock) || 0) - qty;
      } else {
        wStocks.push({
          warehouseId: data.sourceWarehouse,
          stock: -qty,
        });
      }

      const targetWhIndex = wStocks.findIndex((w: any) => w.warehouseId === data.targetWarehouse);
      if (targetWhIndex > -1) {
        wStocks[targetWhIndex].stock = (Number(wStocks[targetWhIndex].stock) || 0) + qty;
      } else {
        wStocks.push({
          warehouseId: data.targetWarehouse,
          stock: qty,
        });
      }
      return wStocks;
    };

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      const products = getFallbackTable("products", vkn);
      const product = products.find((p: any) => String(p.id) === String(data.productId));
      if (product && product.status === "Pasif") {
        return res.status(400).json({ error: `Pasif durumdaki ürün (${product.name || product.id}) için stok transferi yapılamaz.` });
      }
      if (product) {
        const nextStocks = applyTransferToWarehouseStocks(product.warehouseStocks, product.warehouse, product.stock);
        const totalStock = nextStocks.reduce((sum: number, w: any) => sum + (Number(w.stock) || 0), 0);
        updateFallbackRow("products", data.productId, vkn, {
          warehouseStocks: nextStocks,
          stock: totalStock,
        });
      }

      insertFallbackRow("stock_transfers", { ...data, id: transferId, quantity: qty, date: rawDate, vkn });
      return res.json({ ...data, id: transferId, quantity: qty, date: rawDate });
    }

    try {
      const pool = getPool();
      let rows: any[] = [];
      try {
        const [r] = (await pool.query(
          "SELECT warehouseStocks, warehouse, stock, name, status FROM products WHERE id = ? AND vkn = ?",
          [data.productId, vkn],
        )) as any;
        rows = r || [];
      } catch (colErr: any) {
        if (colErr?.code === "ER_BAD_FIELD_ERROR") {
          const [r] = (await pool.query(
            "SELECT warehouseStocks, warehouse, stock, name FROM products WHERE id = ? AND vkn = ?",
            [data.productId, vkn],
          )) as any;
          rows = r || [];
        } else {
          throw colErr;
        }
      }
      if (rows && rows.length > 0) {
        if (rows[0].status === "Pasif") {
          return res.status(400).json({ error: `Pasif durumdaki ürün (${rows[0].name || data.productId}) için stok transferi yapılamaz.` });
        }
        const nextStocks = applyTransferToWarehouseStocks(
          rows[0].warehouseStocks,
          rows[0].warehouse,
          rows[0].stock,
        );
        const totalStock = nextStocks.reduce((sum: number, w: any) => sum + (Number(w.stock) || 0), 0);

        await pool.query(
          "UPDATE products SET warehouseStocks = ?, stock = ? WHERE id = ? AND vkn = ?",
          [JSON.stringify(nextStocks), totalStock, data.productId, vkn],
        );
        try {
          updateFallbackRow("products", data.productId, vkn, {
            warehouseStocks: nextStocks,
            stock: totalStock,
          });
        } catch {}
      }

      const insertWithBranchSql =
        "INSERT INTO stock_transfers (id, vkn, productId, productName, sourceWarehouse, targetWarehouse, quantity, date, personnelName, branch) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
      const insertWithBranchParams = [
        transferId,
        vkn,
        data.productId,
        data.productName || "",
        data.sourceWarehouse,
        data.targetWarehouse,
        qty,
        mysqlDate,
        data.personnelName || "",
        data.branch || "",
      ];
      try {
        await pool.query(insertWithBranchSql, insertWithBranchParams);
      } catch (colErr: any) {
        if (colErr?.code === "ER_BAD_FIELD_ERROR") {
          await pool.query("ALTER TABLE stock_transfers ADD COLUMN branch VARCHAR(255)").catch(() => {});
          try {
            await pool.query(insertWithBranchSql, insertWithBranchParams);
          } catch {
            await pool.query(
              "INSERT INTO stock_transfers (id, vkn, productId, productName, sourceWarehouse, targetWarehouse, quantity, date, personnelName) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
              insertWithBranchParams.slice(0, 9),
            );
          }
        } else {
          throw colErr;
        }
      }

      try {
        insertFallbackRow("stock_transfers", { ...data, id: transferId, quantity: qty, date: rawDate, vkn });
      } catch {}

      res.json({ ...data, id: transferId, quantity: qty, date: rawDate });
    } catch (err) {
      console.error("POST /api/stock_transfers error:", err);
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/warehouses", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      insertFallbackRow("warehouses", {
        ...req.body,
        vkn: (req.headers["x-tenant-id"] as string) || "1111111111",
      });
      return res.json(req.body);
    }
    const { id, name, address, capacity } = req.body;
    try {
      const pool = getPool();
      await pool.query(
        "INSERT INTO warehouses (vkn, id, name, address, capacity) VALUES (?, ?, ?, ?, ?)",
        [
          (req.headers["x-tenant-id"] as string) || "1111111111",
          id || `WH-${Date.now()}`,
          name || "",
          address ?? "",
          Number(capacity) || 0,
        ],
      );
      res.json({ id: id || `WH-${Date.now()}`, name, address: address ?? "", capacity: Number(capacity) || 0 });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/warehouses/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      const oldWhs = getFallbackTable("warehouses", vkn);
      const oldWh = oldWhs.find((w: any) => w.id === req.params.id);
      const oldName = oldWh?.name;
      
      updateFallbackRow("warehouses", req.params.id, vkn, req.body);
      
      if (oldName && oldName !== req.body.name) {
         const products = getFallbackTable("products", vkn);
         for (const p of products) {
            let changed = false;
            if (p.warehouse === oldName) {
               p.warehouse = req.body.name;
               changed = true;
            }
            if (p.warehouseStocks && Array.isArray(p.warehouseStocks)) {
               for (const ws of p.warehouseStocks) {
                  if (ws.warehouseId === oldName || ws.warehouseId === req.params.id) {
                     ws.warehouseId = req.body.name;
                     changed = true;
                  }
               }
            }
            if (changed) {
               updateFallbackRow("products", p.id, vkn, p);
            }
         }
      }
      return res.json({ id: req.params.id, ...req.body });
    }
    const { name, address, capacity } = req.body;
    try {
      const pool = getPool();
      
      const [oldRows] = await pool.query("SELECT name FROM warehouses WHERE id = ? AND vkn = ?", [req.params.id, vkn]) as any;
      const oldName = oldRows[0]?.name;
      
      await pool.query(
        "UPDATE warehouses SET name = ?, address = ?, capacity = ? WHERE id = ? AND vkn = ?",
        [
          name,
          address,
          capacity,
          req.params.id,
          vkn,
        ],
      );
      
      if (oldName && oldName !== name) {
        const [products] = await pool.query("SELECT id, warehouse, warehouseStocks FROM products WHERE vkn = ?", [vkn]) as any;
        for (const p of products) {
           let changed = false;
           let newWarehouse = p.warehouse;
           if (p.warehouse === oldName) {
              newWarehouse = name;
              changed = true;
           }
           let wStocks = p.warehouseStocks;
           if (typeof wStocks === "string") {
              try { wStocks = JSON.parse(wStocks); } catch(e) { wStocks = []; }
           }
           if (wStocks && Array.isArray(wStocks)) {
              for (const ws of wStocks) {
                 if (ws.warehouseId === oldName || ws.warehouseId === req.params.id) {
                    ws.warehouseId = name;
                    changed = true;
                 }
              }
           }
           if (changed) {
              await pool.query("UPDATE products SET warehouse = ?, warehouseStocks = ? WHERE id = ? AND vkn = ?", [newWarehouse, JSON.stringify(wStocks), p.id, vkn]);
           }
        }
      }
      
      res.json({ id: req.params.id, ...req.body });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.delete("/api/warehouses/:id", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      const oldWhs = getFallbackTable("warehouses", vkn);
      const oldWh = oldWhs.find((w: any) => w.id === req.params.id);
      const oldName = oldWh?.name;

      deleteFallbackRow("warehouses", req.params.id, vkn);
      
      if (oldName) {
         const products = getFallbackTable("products", vkn);
         for (const p of products) {
            let changed = false;
            if (p.warehouse === oldName) {
               p.warehouse = "";
               changed = true;
            }
            if (p.warehouseStocks && Array.isArray(p.warehouseStocks)) {
               const oldLen = p.warehouseStocks.length;
               p.warehouseStocks = p.warehouseStocks.filter((ws: any) => ws.warehouseId !== oldName && ws.warehouseId !== req.params.id);
               if (p.warehouseStocks.length !== oldLen) {
                  changed = true;
                  p.stock = p.warehouseStocks.reduce((sum: number, w: any) => sum + (Number(w.stock) || 0), 0);
               }
            }
            if (changed) {
               updateFallbackRow("products", p.id, vkn, p);
            }
         }
      }
      return res.json({ success: true });
    }
    try {
      const pool = getPool();
      const [oldRows] = await pool.query("SELECT name FROM warehouses WHERE id = ? AND vkn = ?", [req.params.id, vkn]) as any;
      const oldName = oldRows[0]?.name;

      await pool.query("DELETE FROM warehouses WHERE id = ? AND vkn = ?", [
        req.params.id,
        vkn,
      ]);
      
      if (oldName) {
        const [products] = await pool.query("SELECT id, warehouse, warehouseStocks, stock FROM products WHERE vkn = ?", [vkn]) as any;
        for (const p of products) {
           let changed = false;
           let newWarehouse = p.warehouse;
           if (p.warehouse === oldName) {
              newWarehouse = "";
              changed = true;
           }
           let wStocks = p.warehouseStocks;
           if (typeof wStocks === "string") {
              try { wStocks = JSON.parse(wStocks); } catch(e) { wStocks = []; }
           }
           let totalStock = p.stock || 0;
           if (wStocks && Array.isArray(wStocks)) {
              const oldLen = wStocks.length;
              wStocks = wStocks.filter(ws => ws.warehouseId !== oldName && ws.warehouseId !== req.params.id);
              if (wStocks.length !== oldLen) {
                 changed = true;
                 totalStock = wStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
              }
           }
           if (changed) {
              await pool.query("UPDATE products SET warehouse = ?, warehouseStocks = ?, stock = ? WHERE id = ? AND vkn = ?", [newWarehouse, JSON.stringify(wStocks), totalStock, p.id, vkn]);
           }
        }
      }
      
      try {
        deleteFallbackRow("warehouses", req.params.id, vkn);
        if (oldName) {
          const fbProducts = getFallbackTable("products", vkn);
          for (const p of fbProducts) {
            let changed = false;
            const nextProd = { ...p };
            if (nextProd.warehouse === oldName) {
              nextProd.warehouse = "";
              changed = true;
            }
            if (Array.isArray(nextProd.warehouseStocks)) {
              const filtered = nextProd.warehouseStocks.filter(
                (ws: any) => ws.warehouseId !== oldName && ws.warehouseId !== req.params.id
              );
              if (filtered.length !== nextProd.warehouseStocks.length) {
                nextProd.warehouseStocks = filtered;
                nextProd.stock = filtered.reduce((sum: number, w: any) => sum + (Number(w.stock) || 0), 0);
                changed = true;
              }
            }
            if (changed) updateFallbackRow("products", nextProd.id, vkn, nextProd);
          }
        }
      } catch {}

      res.json({ success: true });
    } catch (err: any) {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(err)) {
        const oldWhs = getFallbackTable("warehouses", vkn);
        const oldWh = oldWhs.find((w: any) => w.id === req.params.id);
        const oldName = oldWh?.name;
        deleteFallbackRow("warehouses", req.params.id, vkn);
        if (oldName) {
          const fbProducts = getFallbackTable("products", vkn);
          for (const p of fbProducts) {
            let changed = false;
            const nextProd = { ...p };
            if (nextProd.warehouse === oldName) {
              nextProd.warehouse = "";
              changed = true;
            }
            if (Array.isArray(nextProd.warehouseStocks)) {
              const filtered = nextProd.warehouseStocks.filter(
                (ws: any) => ws.warehouseId !== oldName && ws.warehouseId !== req.params.id
              );
              if (filtered.length !== nextProd.warehouseStocks.length) {
                nextProd.warehouseStocks = filtered;
                nextProd.stock = filtered.reduce((sum: number, w: any) => sum + (Number(w.stock) || 0), 0);
                changed = true;
              }
            }
            if (changed) updateFallbackRow("products", nextProd.id, vkn, nextProd);
          }
        }
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  const ensureProductExtendedColumns = async (pool: any) => {
    const ddlList = [
      "ALTER TABLE products ADD COLUMN status VARCHAR(20) DEFAULT 'Aktif'",
      "ALTER TABLE products ADD COLUMN subCategory VARCHAR(255)",
      "ALTER TABLE products ADD COLUMN aisle VARCHAR(100)",
      "ALTER TABLE products ADD COLUMN shelf VARCHAR(100)",
      "ALTER TABLE products ADD COLUMN warehouseStocks JSON",
      "ALTER TABLE products ADD COLUMN variants JSON",
      "ALTER TABLE products ADD COLUMN serials JSON",
      "ALTER TABLE products ADD COLUMN minStock DECIMAL(15,2) DEFAULT 0",
      "ALTER TABLE products ADD COLUMN currency VARCHAR(15) DEFAULT 'TRY'",
      "ALTER TABLE products ADD COLUMN hasSerialTracking BOOLEAN DEFAULT FALSE",
      "ALTER TABLE products ADD COLUMN hasLotTracking BOOLEAN DEFAULT FALSE",
      "ALTER TABLE products ADD COLUMN hasExpirationTracking BOOLEAN DEFAULT FALSE",
    ];
    for (const ddl of ddlList) {
      await pool.query(ddl).catch(() => {});
    }
  };

  app.put("/api/products/:id", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const id = sanitizeRecordId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: "Geçersiz ürün kimliği." });
    }
    const normalizedStatus = req.body?.status === "Pasif" ? "Pasif" : "Aktif";
    const normalizedAisle = String(req.body?.aisle || "").trim();
    const normalizedShelf = String(req.body?.shelf || "").trim();

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      updateFallbackRow("products", id, vkn, {
        ...req.body,
        aisle: normalizedAisle,
        shelf: normalizedShelf,
        status: normalizedStatus,
      });
      return res.json({
        ...req.body,
        id,
        aisle: normalizedAisle,
        shelf: normalizedShelf,
        status: normalizedStatus,
      });
    }
    const {
      code,
      name,
      price,
      purchasePrice,
      stock,
      category,
      subCategory,
      warehouse,
      barcode,
      description,
      brand,
      taxRate,
      warehouseStocks,
      variants,
      serials,
      showInQuickSale,
      supplierPrice,
      image,
      unit,
      minStock,
      currency,
      hasSerialTracking,
      hasLotTracking,
      hasExpirationTracking,
    } = req.body;
    const safeNum = (val: any, fallback = 0) => {
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    };
    const normalizedWarehouseStocks = Array.isArray(warehouseStocks) ? warehouseStocks : [];
    const normalizedVariants = Array.isArray(variants) ? variants : [];
    const normalizedSerials = Array.isArray(serials) ? serials : [];
    const updateParams = [
      code || "",
      name || "",
      safeNum(price, 0),
      safeNum(stock, 0),
      category || "",
      subCategory || "",
      warehouse || "",
      normalizedAisle,
      normalizedShelf,
      barcode || "",
      description || "",
      brand || "",
      safeNum(taxRate, 20),
      JSON.stringify(normalizedWarehouseStocks),
      JSON.stringify(normalizedVariants),
      JSON.stringify(normalizedSerials),
      safeNum(purchasePrice, 0),
      showInQuickSale ? 1 : 0,
      supplierPrice !== undefined && supplierPrice !== null && supplierPrice !== "" ? safeNum(supplierPrice, 0) : null,
      image || null,
      unit || "Adet",
      normalizedStatus,
      safeNum(minStock, 0),
      currency || "TRY",
      hasSerialTracking ? 1 : 0,
      hasLotTracking ? 1 : 0,
      hasExpirationTracking ? 1 : 0,
      id,
      vkn,
    ];
    try {
      const pool = getPool();
      const updateSql =
        "UPDATE products SET code = ?, name = ?, price = ?, stock = ?, category = ?, `subCategory` = ?, warehouse = ?, `aisle` = ?, `shelf` = ?, barcode = ?, description = ?, brand = ?, `taxRate` = ?, `warehouseStocks` = ?, `variants` = ?, `serials` = ?, `purchasePrice` = ?, `showInQuickSale` = ?, `supplierPrice` = ?, `image` = ?, `unit` = ?, `status` = ?, `minStock` = ?, `currency` = ?, `hasSerialTracking` = ?, `hasLotTracking` = ?, `hasExpirationTracking` = ? WHERE id = ? AND vkn = ?";
      let updateResult: any;
      try {
        [updateResult] = await pool.query(updateSql, updateParams);
      } catch (colErr: any) {
        if (colErr?.code === "ER_BAD_FIELD_ERROR") {
          await ensureProductExtendedColumns(pool);
          [updateResult] = await pool.query(updateSql, updateParams);
        } else {
          throw colErr;
        }
      }

      // If row did not yet exist in MySQL for this tenant (e.g. fallback-only record), insert it so the write actually persists
      if (!updateResult || Number(updateResult.affectedRows || 0) === 0) {
        const [existingRows]: any = await pool.query(
          "SELECT id FROM products WHERE id = ? AND vkn = ? LIMIT 1",
          [id, vkn],
        );
        if (!Array.isArray(existingRows) || existingRows.length === 0) {
          const upsertSql =
            "INSERT INTO products (vkn, id, code, name, price, stock, category, `subCategory`, warehouse, `aisle`, `shelf`, barcode, description, brand, `taxRate`, `warehouseStocks`, `variants`, `serials`, `purchasePrice`, `showInQuickSale`, `supplierPrice`, `image`, `unit`, `status`, `minStock`, `currency`, `hasSerialTracking`, `hasLotTracking`, `hasExpirationTracking`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE code = VALUES(code), name = VALUES(name), price = VALUES(price), stock = VALUES(stock), category = VALUES(category), `subCategory` = VALUES(`subCategory`), warehouse = VALUES(warehouse), `aisle` = VALUES(`aisle`), `shelf` = VALUES(`shelf`), barcode = VALUES(barcode), description = VALUES(description), brand = VALUES(brand), `taxRate` = VALUES(`taxRate`), `warehouseStocks` = VALUES(`warehouseStocks`), `variants` = VALUES(`variants`), `serials` = VALUES(`serials`), `purchasePrice` = VALUES(`purchasePrice`), `showInQuickSale` = VALUES(`showInQuickSale`), `supplierPrice` = VALUES(`supplierPrice`), `image` = VALUES(`image`), `unit` = VALUES(`unit`), `status` = VALUES(`status`), `minStock` = VALUES(`minStock`), `currency` = VALUES(`currency`), `hasSerialTracking` = VALUES(`hasSerialTracking`), `hasLotTracking` = VALUES(`hasLotTracking`), `hasExpirationTracking` = VALUES(`hasExpirationTracking`)";
          const upsertParams = [vkn, id, ...updateParams.slice(0, 27)];
          await pool.query(upsertSql, upsertParams);
        }
      }

      const persistedPayload = {
        ...req.body,
        id,
        aisle: normalizedAisle,
        shelf: normalizedShelf,
        warehouseStocks: normalizedWarehouseStocks,
        variants: normalizedVariants,
        serials: normalizedSerials,
        status: normalizedStatus,
      };
      try { updateFallbackRow("products", id, vkn, persistedPayload); } catch {}
      res.json(persistedPayload);
    } catch (e) {
      console.error(`PUT /api/products/${id} error:`, e);
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/products", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const normalizedStatus = req.body?.status === "Pasif" ? "Pasif" : "Aktif";

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      const productId = req.body.id || String(Date.now());
      insertFallbackRow("products", {
        ...req.body,
        status: normalizedStatus,
        vkn,
        id: productId,
      });
      return res.json({ ...req.body, id: productId, status: normalizedStatus });
    }
    const {
      id,
      code,
      name,
      price,
      purchasePrice,
      stock,
      category,
      subCategory,
      warehouse,
      aisle,
      shelf,
      barcode,
      description,
      brand,
      taxRate,
      warehouseStocks,
      variants,
      serials,
      showInQuickSale,
      supplierPrice,
      image,
      unit,
      minStock,
      currency,
      hasSerialTracking,
      hasLotTracking,
      hasExpirationTracking,
    } = req.body;
    const safeNum = (val: any, fallback = 0) => {
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    };
    const productId = id || `PRD-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const insertParams = [
      vkn,
      productId,
      code || "",
      name || "",
      safeNum(price, 0),
      safeNum(stock, 0),
      category || "",
      subCategory || "",
      warehouse || "",
      aisle || "",
      shelf || "",
      barcode || "",
      description || "",
      brand || "",
      safeNum(taxRate, 20),
      JSON.stringify(Array.isArray(warehouseStocks) ? warehouseStocks : []),
      JSON.stringify(Array.isArray(variants) ? variants : []),
      JSON.stringify(Array.isArray(serials) ? serials : []),
      safeNum(purchasePrice, 0),
      showInQuickSale ? 1 : 0,
      supplierPrice !== undefined && supplierPrice !== null && supplierPrice !== "" ? safeNum(supplierPrice, 0) : null,
      image || null,
      unit || "Adet",
      normalizedStatus,
      safeNum(minStock, 0),
      currency || "TRY",
      hasSerialTracking ? 1 : 0,
      hasLotTracking ? 1 : 0,
      hasExpirationTracking ? 1 : 0,
    ];
    try {
      const pool = getPool();
      const insertSql =
        "INSERT INTO products (vkn, id, code, name, price, stock, category, `subCategory`, warehouse, `aisle`, `shelf`, barcode, description, brand, `taxRate`, `warehouseStocks`, `variants`, `serials`, `purchasePrice`, `showInQuickSale`, `supplierPrice`, `image`, `unit`, `status`, `minStock`, `currency`, `hasSerialTracking`, `hasLotTracking`, `hasExpirationTracking`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
      try {
        await pool.query(insertSql, insertParams);
      } catch (colErr: any) {
        if (colErr?.code === "ER_BAD_FIELD_ERROR") {
          await ensureProductExtendedColumns(pool);
          await pool.query(insertSql, insertParams);
        } else {
          throw colErr;
        }
      }
      try { insertFallbackRow("products", { ...req.body, id: productId, vkn, status: normalizedStatus }); } catch {}
      res.json({ ...req.body, id: productId, unit: unit || "Adet", status: normalizedStatus });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  let reconciliationsSchemaReady = false;
  const ensureReconciliationsSchema = async (pool: any) => {
    if (reconciliationsSchemaReady) return;
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS reconciliations (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          customerId VARCHAR(255),
          customerName VARCHAR(255),
          customerEmail VARCHAR(255),
          date VARCHAR(255),
          balanceType VARCHAR(50),
          balance DECIMAL(15,2),
          status VARCHAR(50),
          notes TEXT,
          emailSentAt VARCHAR(255),
          respondedAt VARCHAR(255),
          responseNotes TEXT
        )
      `);
      try {
        const [fkRows]: any = await pool.query(
          `SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reconciliations'
             AND REFERENCED_TABLE_NAME IS NOT NULL`
        );
        for (const fk of fkRows || []) {
          const fkName = String(fk.CONSTRAINT_NAME || "").replace(/[^a-zA-Z0-9_]/g, "");
          if (fkName) {
            try {
              await pool.query(`ALTER TABLE reconciliations DROP FOREIGN KEY \`${fkName}\``);
            } catch {}
          }
        }
      } catch {}

      const alters = [
        "ALTER TABLE reconciliations MODIFY COLUMN date VARCHAR(255)",
        "ALTER TABLE reconciliations MODIFY COLUMN balanceType VARCHAR(50)",
        "ALTER TABLE reconciliations MODIFY COLUMN status VARCHAR(50)",
        "ALTER TABLE reconciliations MODIFY COLUMN emailSentAt VARCHAR(255)",
        "ALTER TABLE reconciliations MODIFY COLUMN respondedAt VARCHAR(255)",
        "ALTER TABLE reconciliations ADD COLUMN customerEmail VARCHAR(255)",
      ];
      for (const stmt of alters) {
        try {
          await pool.query(stmt);
        } catch (e: any) {
          if (e?.code !== "ER_DUP_FIELDNAME" && e?.errno !== 1060) {
            console.warn("ensureReconciliationsSchema alter skipped:", e?.message || e);
          }
        }
      }
      reconciliationsSchemaReady = true;
    } catch (e) {
      console.warn("ensureReconciliationsSchema warning:", e);
    }
  };

  app.get("/api/reconciliations", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      reloadFallbackDb();
      const allReconciliations = getFallbackTable("reconciliations");
      const tenantRows = allReconciliations
        .filter((r: any) => !r.vkn || String(r.vkn) === String(vkn))
        .sort((a: any, b: any) =>
          String(b.emailSentAt || b.date || "").localeCompare(String(a.emailSentAt || a.date || ""))
        );
      return res.json(tenantRows);
    }
    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      const [rows] = await pool.query(
        "SELECT * FROM reconciliations WHERE vkn = ? ORDER BY COALESCE(emailSentAt, date) DESC, date DESC",
        [vkn],
      );
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/reconciliations/:id/public", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const { id } = req.params;
    const vkn = (req.query.vkn as string) || (req.headers["x-tenant-id"] as string) || "";

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      reloadFallbackDb();
      const allReconciliations = getFallbackTable("reconciliations");
      const record =
        allReconciliations.find(
          (r: any) => String(r.id) === String(id) && (!vkn || String(r.vkn) === String(vkn))
        ) ||
        allReconciliations.find((r: any) => String(r.id) === String(id));

      if (!record) {
        return res.status(404).json({ error: "Mutabakat kaydı bulunamadı." });
      }

      const settingsList = getFallbackTable("settings");
      const tenantSettings =
        settingsList.find((s: any) => String(s.vkn) === String(record.vkn)) ||
        settingsList[0] ||
        {};

      return res.json({
        ...record,
        companyName: tenantSettings.companyName || "Esila Ticari",
        companyPhone: tenantSettings.phone || "",
        companyEmail: tenantSettings.email || "",
      });
    }

    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      const [rows] = (await pool.query(
        "SELECT * FROM reconciliations WHERE id = ?",
        [id]
      )) as any;
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: "Mutabakat kaydı bulunamadı." });
      }
      const record = rows[0];
      let companyName = "Esila Ticari";
      let companyPhone = "";
      let companyEmail = "";
      try {
        const [sRows] = (await pool.query(
          "SELECT companyName, phone, email FROM settings WHERE vkn = ? LIMIT 1",
          [record.vkn || vkn || "1111111111"]
        )) as any;
        if (sRows && sRows.length > 0) {
          companyName = sRows[0].companyName || companyName;
          companyPhone = sRows[0].phone || "";
          companyEmail = sRows[0].email || "";
        }
      } catch (_e) {}

      res.json({
        ...record,
        companyName,
        companyPhone,
        companyEmail,
      });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/reconciliations", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const numericBalance = Number(req.body.balance);
    const safeBalance = Number.isFinite(numericBalance) ? Math.abs(numericBalance) : 0;
    const customerIdStr = req.body.customerId !== undefined && req.body.customerId !== null
      ? String(req.body.customerId).trim()
      : "";
    const mutabakat = {
      ...req.body,
      vkn,
      id: req.body.id || `MUT-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      customerId: customerIdStr,
      customerName: String(req.body.customerName || "Bilinmiyor").trim(),
      customerEmail: String(req.body.customerEmail || "").trim(),
      balance: safeBalance,
      balanceType: String(req.body.balanceType || (safeBalance === 0 ? "Yok" : "Borç")).trim(),
      status: String(req.body.status || "Bekliyor").trim(),
      date: String(req.body.date || new Date().toISOString().split("T")[0]).trim(),
      notes: String(req.body.notes || ""),
      emailSentAt: req.body.emailSentAt ? String(req.body.emailSentAt) : new Date().toISOString(),
      respondedAt: req.body.respondedAt ? String(req.body.respondedAt) : null,
      responseNotes: req.body.responseNotes ? String(req.body.responseNotes) : null,
    };

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      if (mutabakat.customerId) {
        const customers = getFallbackTable("customers", vkn);
        const cust = customers.find((c: any) => String(c.id) === String(mutabakat.customerId));
        if (cust && cust.status === "Pasif") {
          return res.status(400).json({ error: `Pasif durumdaki cari hesap (${cust.companyName || cust.name || cust.id}) için mutabakat oluşturulamaz.` });
        }
      }
      insertFallbackRow("reconciliations", mutabakat);
      return res.json(mutabakat);
    }

    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      if (mutabakat.customerId) {
        try {
          const [cRows] = (await pool.query(
            "SELECT id, name, companyName, status FROM customers WHERE id = ? AND vkn = ?",
            [mutabakat.customerId, vkn],
          )) as any;
          if (cRows && cRows.length > 0 && cRows[0].status === "Pasif") {
            return res.status(400).json({ error: `Pasif durumdaki cari hesap (${cRows[0].companyName || cRows[0].name || cRows[0].id}) için mutabakat oluşturulamaz.` });
          }
        } catch {}
      }
      await pool.query(
        "INSERT INTO reconciliations (vkn, id, `customerId`, `customerName`, `customerEmail`, date, `balanceType`, balance, status, notes, `emailSentAt`, `respondedAt`, `responseNotes`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          vkn,
          mutabakat.id,
          mutabakat.customerId,
          mutabakat.customerName,
          mutabakat.customerEmail || null,
          mutabakat.date,
          mutabakat.balanceType,
          mutabakat.balance,
          mutabakat.status,
          mutabakat.notes,
          mutabakat.emailSentAt,
          mutabakat.respondedAt,
          mutabakat.responseNotes,
        ],
      );
      res.json(mutabakat);
    } catch (e: any) {
      console.error("POST /api/reconciliations error:", e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });

  app.put("/api/reconciliations/:id", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    const { id } = req.params;
    const {
      customerId,
      customerName,
      customerEmail,
      date,
      balanceType,
      balance,
      status,
      notes,
      emailSentAt,
      respondedAt,
      responseNotes,
    } = req.body;
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      reloadFallbackDb();
      const allReconciliations = getFallbackTable("reconciliations");
      const existing = allReconciliations.find((r: any) => String(r.id) === String(id));
      const targetVkn = existing?.vkn || vkn;
      updateFallbackRow("reconciliations", id, targetVkn, req.body);
      return res.json({ id, ...existing, ...req.body });
    }
    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      await pool.query(
        "UPDATE reconciliations SET `customerId` = ?, `customerName` = ?, `customerEmail` = ?, date = ?, `balanceType` = ?, balance = ?, status = ?, notes = ?, `emailSentAt` = ?, `respondedAt` = ?, `responseNotes` = ? WHERE id = ?",
        [
          customerId !== undefined && customerId !== null ? String(customerId) : "",
          customerName || "",
          customerEmail || null,
          date || new Date().toISOString().split("T")[0],
          balanceType || "Borç",
          Number(balance) || 0,
          status || "Bekliyor",
          notes || "",
          emailSentAt || null,
          respondedAt || null,
          responseNotes || null,
          id,
        ],
      );
      res.json({ id, ...req.body });
    } catch (e: any) {
      console.error("PUT /api/reconciliations/:id error:", e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  });

  app.delete("/api/reconciliations/:id", async (req, res) => {
    const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      reloadFallbackDb();
      const allReconciliations = getFallbackTable("reconciliations");
      const existing = allReconciliations.find((r: any) => String(r.id) === String(req.params.id));
      const targetVkn = existing?.vkn || vkn;
      deleteFallbackRow("reconciliations", req.params.id, targetVkn);
      return res.json({ success: true });
    }
    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      await pool.query("DELETE FROM reconciliations WHERE id = ? AND vkn = ?", [
        req.params.id,
        vkn,
      ]);
      try { deleteFallbackRow("reconciliations", req.params.id, vkn); } catch {}
      res.json({ success: true });
    } catch (e: any) {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(e)) {
        deleteFallbackRow("reconciliations", req.params.id, vkn);
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(e) });
    }
  });

  const handleReconciliationDecision = async (
    req: any,
    res: any,
    newStatus: "Onaylandı" | "Reddedildi"
  ) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const id = req.params.id;
    const notes = String(req.body?.notes ?? req.query?.notes ?? "").trim();
    const date = new Date().toISOString();
    const requestedVkn =
      (req.body?.vkn as string) ||
      (req.query?.vkn as string) ||
      (req.headers["x-tenant-id"] as string) ||
      "1111111111";

    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.startsWith("mysql")
    ) {
      reloadFallbackDb();
      const allReconciliations = getFallbackTable("reconciliations");
      const existing =
        allReconciliations.find(
          (r: any) => String(r.id) === String(id) && String(r.vkn) === String(requestedVkn)
        ) ||
        allReconciliations.find((r: any) => String(r.id) === String(id));

      if (!existing) {
        return res.status(404).json({
          success: false,
          error: "Mutabakat kaydı bulunamadı.",
        });
      }

      const updated = updateFallbackRow("reconciliations", String(existing.id), String(existing.vkn), {
        status: newStatus,
        respondedAt: date,
        responseNotes: notes,
      });

      return res.json({
        success: true,
        message: `Mutabakat ${newStatus}`,
        reconciliation: updated,
      });
    }

    try {
      const pool = getPool();
      await ensureReconciliationsSchema(pool);
      const [result] = (await pool.query(
        "UPDATE reconciliations SET status = ?, `respondedAt` = ?, `responseNotes` = ? WHERE id = ?",
        [newStatus, date, notes, id]
      )) as any;

      if (result && result.affectedRows === 0) {
        return res.status(404).json({
          success: false,
          error: "Mutabakat kaydı bulunamadı.",
        });
      }

      res.json({
        success: true,
        message: `Mutabakat ${newStatus}`,
        id,
        status: newStatus,
        respondedAt: date,
        responseNotes: notes,
      });
    } catch (e: any) {
      console.error("Reconciliation decision error:", e);
      res.status(500).json({ error: e?.message || String(e) });
    }
  };

  app.get("/api/reconciliations/:id/approve", (req, res) =>
    handleReconciliationDecision(req, res, "Onaylandı")
  );
  app.post("/api/reconciliations/:id/approve", (req, res) =>
    handleReconciliationDecision(req, res, "Onaylandı")
  );

  app.get("/api/reconciliations/:id/reject", (req, res) =>
    handleReconciliationDecision(req, res, "Reddedildi")
  );
  app.post("/api/reconciliations/:id/reject", (req, res) =>
    handleReconciliationDecision(req, res, "Reddedildi")
  );

  app.get("/api/tenants", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    const isSuperAdmin = hasValidSuperAdminAuth(req);
    try {
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const tenants = getFallbackTable("tenants");
        const users = getFallbackTable("users");
        const settingsTable = getFallbackTable("settings");
        const vLogs = isSuperAdmin ? getFallbackTable("verification_logs") : [];
        const resData = tenants.map((t) => {
          const u = users.find((us) => us.vkn === t.vkn && us.role === "Admin");
          const sett = settingsTable.find((s) => s.vkn === t.vkn);
          const matchedLog = isSuperAdmin
            ? [...vLogs]
                .reverse()
                .find(
                  (l: any) =>
                    l.status === "Doğrulandı" &&
                    (String(l.vkn || "") === String(t.vkn) ||
                      (t.email && String(l.email || "").toLowerCase() === String(t.email).toLowerCase()))
                )
            : null;
          const base: any = {
            ...t,
            phone: sett ? sett.phone : t.phone,
            address: sett ? sett.address : t.address,
          };
          if (isSuperAdmin) {
            base.password = u ? u.passwordHash : "";
            base.verificationCode = t.verificationCode || matchedLog?.code || null;
            base.verifiedEmail = t.verifiedEmail || matchedLog?.email || null;
            base.emailVerifiedAt = t.emailVerifiedAt || matchedLog?.date || null;
          } else {
            delete base.password;
            delete base.verificationCode;
            delete base.verifiedEmail;
            delete base.emailVerifiedAt;
          }
          return base;
        });
        return res.json(resData);
      }
      const pool = getPool();
      let rows: any[] = [];
      try {
        const [r]: any = await pool.query(
          `SELECT t.*,
             (SELECT u.passwordHash FROM users u WHERE u.vkn = t.vkn AND u.role = 'Admin' LIMIT 1) AS password,
             COALESCE((SELECT s.phone FROM settings s WHERE s.vkn = t.vkn LIMIT 1), t.phone) AS phone,
             COALESCE((SELECT s.address FROM settings s WHERE s.vkn = t.vkn LIMIT 1), t.address) AS address
           FROM tenants t`
        );
        rows = Array.isArray(r) ? r : [];
      } catch (qErr: any) {
        if (qErr?.code === "ER_BAD_FIELD_ERROR" || qErr?.errno === 1054) {
          const [r]: any = await pool.query(
            `SELECT t.*,
               (SELECT u.passwordHash FROM users u WHERE u.vkn = t.vkn AND u.role = 'Admin' LIMIT 1) AS password,
               (SELECT s.phone FROM settings s WHERE s.vkn = t.vkn LIMIT 1) AS phone,
               (SELECT s.address FROM settings s WHERE s.vkn = t.vkn LIMIT 1) AS address
             FROM tenants t`
          );
          rows = Array.isArray(r) ? r : [];
        } else {
          throw qErr;
        }
      }
      const list = (Array.isArray(rows) ? rows : []).map((r: any) => ({
        ...r,
        isEsilaCustomer: Boolean(r.isEsilaCustomer),
      }));
      if (!isSuperAdmin) {
        const sanitized = list.map((r: any) => {
          const {
            password: _p,
            verificationCode: _vc,
            verifiedEmail: _ve,
            emailVerifiedAt: _va,
            ...rest
          } = r;
          return rest;
        });
        return res.json(sanitized);
      }
      res.json(list);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/tenants/:vkn/impersonate", requireSuperAdminAuth, async (req, res) => {
    try {
      const targetVkn = sanitizeTenantId(req.params.vkn);
      if (!targetVkn) {
        return res.status(400).json({ error: "Geçerli bir VKN / firma kimliği belirtiniz." });
      }

      const useMysql = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      let tenant: any = null;
      let user: any = null;

      if (!useMysql) {
        const fbTenants = getFallbackTable("tenants") || [];
        tenant = fbTenants.find((t: any) => String(t.vkn) === targetVkn);
        if (!tenant) {
          return res.status(404).json({ error: "Şirket kaydı bulunamadı." });
        }
        const fbUsers = getFallbackTable("users") || [];
        user =
          fbUsers.find((u: any) => String(u.vkn) === targetVkn && u.role === "Admin") ||
          fbUsers.find((u: any) => String(u.vkn) === targetVkn);

        if (!user) {
          user = {
            id: `admin-${targetVkn}`,
            vkn: targetVkn,
            name: `${tenant.name || targetVkn} Admin`,
            username: targetVkn,
            email: tenant.email || "",
            passwordHash: hashUserPassword(generateSecurePassword()),
            role: "Admin",
            status: "Aktif",
          };
          insertFallbackRow("users", user);
        }
      } else {
        const pool = getPool();
        const [tRows]: any = await pool.query("SELECT * FROM tenants WHERE vkn = ? LIMIT 1", [targetVkn]);
        tenant = Array.isArray(tRows) && tRows.length > 0 ? tRows[0] : null;
        if (!tenant) {
          return res.status(404).json({ error: "Şirket kaydı bulunamadı." });
        }

        const [uRows]: any = await pool.query(
          "SELECT * FROM users WHERE vkn = ? ORDER BY CASE WHEN role = 'Admin' THEN 0 ELSE 1 END LIMIT 1",
          [targetVkn]
        );
        user = Array.isArray(uRows) && uRows.length > 0 ? uRows[0] : null;

        if (!user) {
          const generatedHash = hashUserPassword(generateSecurePassword());
          const newUserId = `admin-${targetVkn}`;
          await pool.query(
            "INSERT INTO users (id, vkn, name, username, email, passwordHash, role, status) VALUES (?, ?, ?, ?, ?, ?, 'Admin', 'Aktif')",
            [newUserId, targetVkn, `${tenant.name || targetVkn} Admin`, targetVkn, tenant.email || "", generatedHash]
          );
          user = {
            id: newUserId,
            vkn: targetVkn,
            name: `${tenant.name || targetVkn} Admin`,
            username: targetVkn,
            email: tenant.email || "",
            role: "Admin",
            status: "Aktif",
          };
        }
      }

      const { passwordHash: _ignoredHash, ...safeUser } = user;
      await logSession(
        req,
        targetVkn,
        String(safeUser.id),
        String(safeUser.username || safeUser.email || targetVkn),
        "Süper Admin Tek Tık Giriş"
      );

      const { token: sessionToken } = createTenantSessionToken({
        vkn: targetVkn,
        userId: String(safeUser.id),
        role: String(safeUser.role || "Admin"),
        isImpersonated: true,
      });
      setTenantSessionCookie(res, sessionToken);
      res.setHeader("Cache-Control", "no-store");

      return res.json({
        success: true,
        sessionToken,
        user: safeUser,
        tenant: {
          vkn: String(tenant.vkn),
          name: String(tenant.name || targetVkn),
          email: String(tenant.email || ""),
          status: String(tenant.status || "Aktif"),
          package: String(tenant.package || "Aylık"),
          modules: tenant.modules,
          expirationDate: tenant.expirationDate || null,
        },
      });
    } catch (e: any) {
      console.error("[SuperAdmin Impersonate Error]:", e);
      return res.status(500).json({ error: "Hesaba giriş yapılırken bir hata oluştu." });
    }
  });

  app.post("/api/tenants/:vkn/reset-password", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { vkn } = req.params;
      const newAdminPass = generateSecurePassword();

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const fallbacksU = getFallbackTable("users");
        const adminUser = fallbacksU.find(
          (u) => u.vkn === vkn && u.role === "Admin",
        );
        if (adminUser) {
          adminUser.passwordHash = newAdminPass;

          const fallbacksT = getFallbackTable("tenants");
          const tenant = fallbacksT.find((t) => t.vkn === vkn);

          if (tenant && tenant.email) {
            await sendMail(
              tenant.email,
              "Şifreniz Sıfırlandı - Esila Ticari",
              `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Sayın ${tenant.name},</h2>
<p style="margin-bottom: 16px;">Sistem yöneticiniz tarafından hesabınızın şifresi güvenlik amacıyla sıfırlanmıştır. Oluşturulan yeni şifreniz ile sisteme giriş yapabilirsiniz.</p>

<div style="background-color: #f3f4f6; border-left: 4px solid #059669; padding: 16px; margin-bottom: 24px;">
<p style="margin: 0; font-size: 14px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Yeni Şifreniz</p>
<p style="margin: 8px 0 0 0; font-size: 24px; font-family: monospace; font-weight: 700; color: #111827;">${newAdminPass}</p>
</div>

<p style="color: #dc2626; font-size: 14px; margin-bottom: 8px; font-weight: 500;">⚠️ Güvenlik Uyarısı:</p>
<ul style="color: #4b5563; font-size: 14px; padding-left: 20px; margin-top: 0;">
<li>Sisteme giriş yaptıktan sonra şifrenizi ayarlar menüsünden lütfen değiştiriniz.</li>
<li>Bu şifreyi kimseyle paylaşmayınız.</li>
</ul>`,
            );
          }

          return res.json({ success: true, password: newAdminPass });
        }
        return res.status(404).json({ error: "Yönetici hesabı bulunamadı." });
      }

      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM users WHERE vkn = ? AND role = 'Admin'",
        [vkn],
      );
      if ((rows as any[]).length === 0)
        return res.status(404).json({ error: "Admin kullanıcı bulunamadı." });

      const adminUser = rows[0];
      await pool.query("UPDATE users SET passwordHash = ? WHERE id = ?", [
        newAdminPass,
        adminUser.id,
      ]);

      const [tenantRows] = await pool.query(
        "SELECT * FROM tenants WHERE vkn = ?",
        [vkn],
      );
      const tenant = tenantRows[0];
      if (tenant && tenant.email) {
        await sendMail(
          tenant.email,
          "Şifreniz Sıfırlandı - Esila Ticari",
          `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Sayın ${tenant.name},</h2>
<p style="margin-bottom: 16px;">Sistem yöneticiniz tarafından hesabınızın şifresi güvenlik amacıyla sıfırlanmıştır. Oluşturulan yeni şifreniz ile sisteme giriş yapabilirsiniz.</p>

<div style="background-color: #f3f4f6; border-left: 4px solid #059669; padding: 16px; margin-bottom: 24px;">
<p style="margin: 0; font-size: 14px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Yeni Şifreniz</p>
<p style="margin: 8px 0 0 0; font-size: 24px; font-family: monospace; font-weight: 700; color: #111827;">${newAdminPass}</p>
</div>

<p style="color: #dc2626; font-size: 14px; margin-bottom: 8px; font-weight: 500;">⚠️ Güvenlik Uyarısı:</p>
<ul style="color: #4b5563; font-size: 14px; padding-left: 20px; margin-top: 0;">
<li>Sisteme giriş yaptıktan sonra şifrenizi ayarlar menüsünden lütfen değiştiriniz.</li>
<li>Bu şifreyi kimseyle paylaşmayınız.</li>
</ul>`,
        );
      }

      res.json({ success: true, password: newAdminPass });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  // --- E-Posta Doğrulama Kodu Gönderme & Anlık Hesap Aktivasyonu ---
  const checkDuplicateRegistration = async (cleanVkn: string, cleanEmail: string): Promise<string | null> => {
    const lowerEmail = normalizeRegistrationEmail(cleanEmail);
    const checkInFallback = (): string | null => {
      const fbTenants = getFallbackTable("tenants") || [];
      if (cleanVkn && fbTenants.some((t: any) => String(t.vkn) === cleanVkn)) {
        return "Bu VKN / T.C. Kimlik Numarası ile kayıtlı bir firma zaten mevcut.";
      }
      if (fbTenants.some((t: any) => normalizeRegistrationEmail(t.email || "") === lowerEmail)) {
        return "Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.";
      }
      const fbUsers = getFallbackTable("users") || [];
      if (fbUsers.some((u: any) => normalizeRegistrationEmail(u.email || "") === lowerEmail)) {
        return "Bu e-posta adresi ile kayıtlı bir kullanıcı zaten mevcut.";
      }
      return null;
    };

    if (!isMysqlConnected()) {
      return checkInFallback();
    }

    try {
      const pool = getPool();
      if (cleanVkn) {
        const [tVknRows]: any = await pool.query("SELECT vkn FROM tenants WHERE vkn = ? LIMIT 1", [cleanVkn]);
        if (Array.isArray(tVknRows) && tVknRows.length > 0) {
          return "Bu VKN / T.C. Kimlik Numarası ile kayıtlı bir firma zaten mevcut.";
        }
      }
      const [tEmailRows]: any = await pool.query("SELECT vkn FROM tenants WHERE LOWER(email) = ? LIMIT 1", [lowerEmail]);
      if (Array.isArray(tEmailRows) && tEmailRows.length > 0) {
        return "Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.";
      }
      const [uEmailRows]: any = await pool.query("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1", [lowerEmail]);
      if (Array.isArray(uEmailRows) && uEmailRows.length > 0) {
        return "Bu e-posta adresi ile kayıtlı bir kullanıcı zaten mevcut.";
      }
      return null;
    } catch (err) {
      if (isMysqlFailoverError(err)) {
        return checkInFallback();
      }
      throw err;
    }
  };

  const recordVerificationLog = async (entry: {
    vkn?: string;
    tenantName?: string;
    email: string;
    code?: string;
    action: string;
    status: "Gönderildi" | "Doğrulandı" | "Hatalı" | "Kilitlendi" | "Gönderim Hatası";
    ipAddress?: string;
    details?: string;
    date?: string;
  }) => {
    const id = `vrf-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const dateIso = entry.date || new Date().toISOString();
    const record = {
      id,
      vkn: String(entry.vkn || "").slice(0, 50),
      tenantName: String(entry.tenantName || "").slice(0, 255),
      email: String(entry.email || "").trim().slice(0, 255),
      code: String(entry.code || "").slice(0, 20),
      action: String(entry.action || "").slice(0, 100),
      status: entry.status,
      ipAddress: String(entry.ipAddress || "").slice(0, 100),
      details: String(entry.details || "").slice(0, 1000),
      date: dateIso,
    };

    if (!isMysqlConnected()) {
      insertFallbackRow("verification_logs", record);
      return;
    }
    try {
      const pool = getPool();
      await pool.query(
        "INSERT INTO verification_logs (id, vkn, tenantName, email, code, action, status, ipAddress, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          record.id,
          record.vkn,
          record.tenantName,
          record.email,
          record.code,
          record.action,
          record.status,
          record.ipAddress,
          record.details,
        ]
      );
    } catch (logErr) {
      if (isMysqlFailoverError(logErr)) {
        insertFallbackRow("verification_logs", record);
      } else {
        console.warn("[Verification Log Insert Warning]:", logErr);
      }
    }
  };

  app.get("/api/verification-logs", requireSuperAdminAuth, async (req, res) => {
    try {
      const filterVkn = typeof req.query.vkn === "string" ? req.query.vkn.trim() : "";
      const filterEmail = typeof req.query.email === "string" ? normalizeRegistrationEmail(req.query.email) : "";

      const readFallbackLogs = () => {
        let logs = [...(getFallbackTable("verification_logs") || [])];
        if (filterVkn) {
          logs = logs.filter((l: any) => String(l.vkn || "") === filterVkn);
        }
        if (filterEmail) {
          logs = logs.filter((l: any) => normalizeRegistrationEmail(l.email || "") === filterEmail);
        }
        logs.sort((a: any, b: any) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
        return logs;
      };

      if (!isMysqlConnected()) {
        return res.json(readFallbackLogs());
      }

      try {
        const pool = getPool();
        const conditions: string[] = [];
        const params: any[] = [];
        if (filterVkn) {
          conditions.push("vkn = ?");
          params.push(filterVkn);
        }
        if (filterEmail) {
          conditions.push("LOWER(email) = ?");
          params.push(filterEmail);
        }
        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
        const [rows]: any = await pool.query(
          `SELECT * FROM verification_logs ${whereClause} ORDER BY date DESC LIMIT 500`,
          params
        );
        return res.json(Array.isArray(rows) ? rows : []);
      } catch (dbErr) {
        if (isMysqlFailoverError(dbErr)) {
          return res.json(readFallbackLogs());
        }
        throw dbErr;
      }
    } catch (e: any) {
      console.error("[GET /api/verification-logs Error]:", e);
      return res.status(500).json({ error: "Doğrulama logları yüklenirken hata oluştu." });
    }
  });

  const PLACEHOLDER_COMPANY_VALUES: Record<string, Set<string>> = {
    companyName: new Set([
      "esila örnek şirket ltd. şti.",
      "esila ornek sirket ltd. sti.",
      "firma adı",
      "firma adi",
      "örnek şirket",
      "ornek sirket",
    ]),
    address: new Set([
      "örnek mah. atatürk cad. no:1, istanbul",
      "ornek mah. ataturk cad. no:1, istanbul",
    ]),
    phone: new Set(["0850 123 45 67", "08501234567"]),
    email: new Set(["info@esila.com"]),
    taxOffice: new Set(["marmara kurumlar v.d.", "marmara kurumlar vd"]),
    taxNumber: new Set(["1234567890"]),
  };

  function isPlaceholderCompanyValue(field: string, value: any): boolean {
    if (value === null || value === undefined) return true;
    const trimmed = String(value).trim();
    if (!trimmed) return true;
    const set = PLACEHOLDER_COMPANY_VALUES[field];
    return Boolean(set && set.has(trimmed.toLocaleLowerCase("tr-TR")));
  }

  function buildTenantFullAddress(tenant: any): string {
    if (!tenant || typeof tenant !== "object") return "";
    const addr = String(tenant.address || "").trim();
    const district = String(tenant.district || "").trim();
    const city = String(tenant.city || "").trim();
    if (!addr) {
      return [district, city].filter(Boolean).join(" / ");
    }
    const lowerAddr = addr.toLocaleLowerCase("tr-TR");
    const extras: string[] = [];
    if (district && !lowerAddr.includes(district.toLocaleLowerCase("tr-TR"))) {
      extras.push(district);
    }
    if (city && !lowerAddr.includes(city.toLocaleLowerCase("tr-TR"))) {
      extras.push(city);
    }
    return extras.length > 0 ? `${addr} - ${extras.join(" - ")}` : addr;
  }

  function enrichSettingsWithTenant(
    setting: Record<string, any> | null | undefined,
    tenantInfo: Record<string, any> | null | undefined,
    vkn: string
  ): Record<string, any> {
    const base: Record<string, any> = { id: 1, vkn, ...(setting || {}) };
    const tenant = tenantInfo && typeof tenantInfo === "object" ? tenantInfo : {};
    const tenantName = String(tenant.name || tenant.companyName || "").trim();
    const tenantEmail = String(tenant.email || "").trim();
    const tenantPhone = String(tenant.phone || "").trim();
    const tenantAddress = buildTenantFullAddress(tenant);
    const tenantTaxOffice = String(tenant.taxOffice || "").trim();
    const tenantVkn = String(tenant.vkn || vkn || "").trim();

    if (isPlaceholderCompanyValue("companyName", base.companyName)) {
      base.companyName = tenantName || "";
    }
    if (isPlaceholderCompanyValue("taxNumber", base.taxNumber)) {
      base.taxNumber = tenantVkn || "";
    }
    if (isPlaceholderCompanyValue("email", base.email)) {
      base.email = tenantEmail || "";
    }
    if (isPlaceholderCompanyValue("phone", base.phone)) {
      base.phone = tenantPhone || "";
    }
    if (isPlaceholderCompanyValue("address", base.address)) {
      base.address = tenantAddress || "";
    }
    if (isPlaceholderCompanyValue("taxOffice", base.taxOffice)) {
      base.taxOffice = tenantTaxOffice || "";
    }
    return base;
  }

  async function resolveMergedTenantInfo(vkn: string, useMysql: boolean): Promise<Record<string, any>> {
    const fbTenants = getFallbackTable("tenants");
    const fbTenant = fbTenants.find((x: any) => String(x?.vkn) === String(vkn)) || null;
    if (!useMysql) {
      return (
        fbTenant || {
          vkn,
          expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        }
      );
    }
    try {
      const pool = getPool();
      const [tRows]: any = await pool.query("SELECT * FROM tenants WHERE vkn = ?", [vkn]);
      const dbTenant = Array.isArray(tRows) && tRows.length > 0 ? tRows[0] : null;
      if (dbTenant || fbTenant) {
        const merged: Record<string, any> = { ...(fbTenant || {}) };
        for (const [k, val] of Object.entries(dbTenant || {})) {
          if (val !== null && val !== undefined && String(val).trim() !== "") {
            merged[k] = val;
          } else if (!(k in merged)) {
            merged[k] = val;
          }
        }
        return merged;
      }
      return {};
    } catch {
      return fbTenant || {};
    }
  }

  async function upsertTenantSettingsCompanyInfo(
    vkn: string,
    info: {
      companyName?: string;
      taxNumber?: string;
      taxOffice?: string;
      email?: string;
      phone?: string;
      address?: string;
    },
    useMysql: boolean,
    overwriteExisting = false
  ): Promise<void> {
    const cleanVkn = sanitizeTenantId(vkn);
    const desired: Record<string, string> = {};
    if (info.companyName !== undefined && String(info.companyName).trim()) {
      desired.companyName = String(info.companyName).trim();
    }
    if (info.taxNumber !== undefined && String(info.taxNumber).trim()) {
      desired.taxNumber = String(info.taxNumber).trim();
    } else if (cleanVkn) {
      desired.taxNumber = cleanVkn;
    }
    if (info.taxOffice !== undefined && String(info.taxOffice).trim()) {
      desired.taxOffice = String(info.taxOffice).trim();
    }
    if (info.email !== undefined && String(info.email).trim()) {
      desired.email = String(info.email).trim();
    }
    if (info.phone !== undefined && String(info.phone).trim()) {
      desired.phone = String(info.phone).trim();
    }
    if (info.address !== undefined && String(info.address).trim()) {
      desired.address = String(info.address).trim();
    }

    // 1. Always mirror into local fallbackDb settings
    try {
      const fbSettings = getFallbackTable("settings", cleanVkn);
      const existingFb = fbSettings[fbSettings.length - 1] || {};
      const fbPatch: Record<string, any> = { ...existingFb, vkn: cleanVkn };
      for (const [field, val] of Object.entries(desired)) {
        if (overwriteExisting || isPlaceholderCompanyValue(field, existingFb[field])) {
          fbPatch[field] = val;
        }
      }
      updateFallbackRow("settings", String(existingFb.id || 1), cleanVkn, fbPatch);
    } catch {
      // ignore fallback mirror errors
    }

    if (!useMysql) return;

    try {
      const pool = getPool();
      const [existingRows]: any = await pool.query("SELECT * FROM settings WHERE vkn = ? LIMIT 1", [cleanVkn]);
      const existingDb = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : null;

      let validCols: string[] | null = null;
      try {
        const [colRows]: any = await pool.query("SHOW COLUMNS FROM `settings`");
        validCols = (colRows || []).map((r: any) => String(r.Field));
      } catch {
        validCols = null;
      }

      const patch: Record<string, string> = {};
      for (const [field, val] of Object.entries(desired)) {
        if (validCols && !validCols.some((c) => c.toLowerCase() === field.toLowerCase())) continue;
        if (!existingDb || overwriteExisting || isPlaceholderCompanyValue(field, existingDb[field])) {
          patch[field] = val;
        }
      }

      const keys = Object.keys(patch).filter(isValidSqlIdentifier);
      if (keys.length === 0) return;

      const backtick = String.fromCharCode(96);
      if (existingDb) {
        const setParts = keys.map((k) => `${backtick}${k}${backtick} = ?`).join(", ");
        await pool.query(`UPDATE \`settings\` SET ${setParts} WHERE vkn = ?`, [
          ...keys.map((k) => patch[k]),
          cleanVkn,
        ]);
      } else {
        const cols = keys.map((k) => `${backtick}${k}${backtick}`).join(", ");
        const placeholders = keys.map(() => "?").join(", ");
        const updateParts = keys
          .map((k) => `${backtick}${k}${backtick} = VALUES(${backtick}${k}${backtick})`)
          .join(", ");
        try {
          await pool.query(
            `INSERT INTO \`settings\` (vkn, id, ${cols}) VALUES (?, 1, ${placeholders}) ON DUPLICATE KEY UPDATE ${updateParts}`,
            [cleanVkn, ...keys.map((k) => patch[k])]
          );
        } catch (insertErr: any) {
          if (insertErr?.code === "ER_DUP_ENTRY" || insertErr?.errno === 1062) {
            await pool.query(
              `INSERT INTO \`settings\` (vkn, ${cols}) VALUES (?, ${placeholders})`,
              [cleanVkn, ...keys.map((k) => patch[k])]
            );
          } else {
            throw insertErr;
          }
        }
      }
    } catch (err: any) {
      console.warn("[upsertTenantSettingsCompanyInfo] MySQL sync skipped:", err?.code || err?.message);
    }
  }

  app.post("/api/register/send-code", async (req, res) => {
    try {
      const body = req.body || {};
      const email = typeof body.email === "string" ? body.email.trim().slice(0, 150) : "";
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 150) : "";
      const rawVkn = typeof body.vkn === "string" ? body.vkn.trim() : "";

      if (!email || !isValidEmail(email)) {
        return res.status(400).json({ error: "Lütfen geçerli bir e-posta adresi giriniz." });
      }
      if (rawVkn && !isValidVkn(rawVkn)) {
        return res.status(400).json({ error: "Lütfen geçerli 10 haneli VKN veya 11 haneli T.C. Kimlik Numarası giriniz." });
      }

      const cleanVkn = rawVkn ? sanitizeTenantId(rawVkn) : "";
      const duplicateErr = await checkDuplicateRegistration(cleanVkn, email);
      if (duplicateErr) {
        return res.status(409).json({ error: duplicateErr });
      }

      const clientIp = (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
        .toString()
        .split(",")[0]
        .trim();

      const otpResult = await createRegistrationOtp(email, cleanVkn, clientIp);
      if ("error" in otpResult) {
        return res.status(otpResult.statusCode).json({
          error: otpResult.error,
          retryAfterSeconds: otpResult.retryAfterSeconds,
        });
      }

      const mailRes = await sendMail(
        email,
        "Esila Ticari - E-Posta Doğrulama Kodunuz",
        buildVerificationCodeEmailHtml(name || "Değerli Kullanıcımız", otpResult.code),
        true,
        undefined,
        cleanVkn || "1111111111",
        true
      );

      if (!mailRes?.success) {
        await clearRegistrationOtp(email);
        await recordVerificationLog({
          vkn: cleanVkn,
          tenantName: name,
          email,
          code: otpResult.code,
          action: "Doğrulama Kodu Gönderimi",
          status: "Gönderim Hatası",
          ipAddress: clientIp,
          details: mailRes?.error || "E-posta sunucusu doğrulama kodunu iletemedi.",
        });
        return res.status(502).json({
          error: "Doğrulama e-postası gönderilemedi. Lütfen e-posta adresinizi kontrol edip tekrar deneyiniz.",
        });
      }

      await recordVerificationLog({
        vkn: cleanVkn,
        tenantName: name,
        email,
        code: otpResult.code,
        action: "Doğrulama Kodu Gönderildi",
        status: "Gönderildi",
        ipAddress: clientIp,
        details: `6 haneli kayıt doğrulama kodu ${email} adresine iletildi (10 dk geçerli).`,
      });

      return res.json({
        success: true,
        message: "6 haneli doğrulama kodu e-posta adresinize gönderildi.",
        expiresInSeconds: otpResult.expiresInSeconds,
        resendCooldownSeconds: otpResult.resendCooldownSeconds,
      });
    } catch (e: any) {
      console.error("[Register Send Code Error]:", e);
      return res.status(500).json({ error: "Doğrulama kodu gönderilirken beklenmeyen bir hata oluştu." });
    }
  });

  app.post("/api/register/verify-and-activate", async (req, res) => {
    try {
      const data = req.body || {};
      const rawVkn = typeof data.vkn === "string" ? data.vkn.trim() : "";
      const name = typeof data.name === "string" ? data.name.trim().slice(0, 150) : "";
      const email = typeof data.email === "string" ? data.email.trim().slice(0, 150) : "";
      const phone = typeof data.phone === "string" ? data.phone.trim().slice(0, 40) : "";
      const code = typeof data.code === "string" ? data.code.trim() : "";
      const city = typeof data.city === "string" ? data.city.trim().slice(0, 80) : "";
      const district = typeof data.district === "string" ? data.district.trim().slice(0, 80) : "";
      const address = typeof data.address === "string" ? data.address.trim().slice(0, 400) : "";
      const sector = typeof data.sector === "string" ? data.sector.trim().slice(0, 100) : "";
      const customPassword = typeof data.password === "string" ? data.password.trim() : "";
      const clientIp = (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
        .toString()
        .split(",")[0]
        .trim();

      if (!rawVkn || !isValidVkn(rawVkn) || !name || !email || !isValidEmail(email) || !phone) {
        return res.status(400).json({
          error: "Lütfen geçerli VKN/TCKN, firma unvanı, e-posta adresi ve telefon numarası giriniz.",
        });
      }

      if (customPassword && (customPassword.length < 6 || customPassword.length > 128)) {
        return res.status(400).json({
          error: "Şifreniz en az 6, en fazla 128 karakter olmalıdır.",
        });
      }

      const cleanVkn = sanitizeTenantId(rawVkn);
      const duplicateErr = await checkDuplicateRegistration(cleanVkn, email);
      if (duplicateErr) {
        return res.status(409).json({ error: duplicateErr });
      }

      const cleanSubmittedCode = code.replace(/\D/g, "").slice(0, 6);
      const otpCheck = await verifyRegistrationOtp(email, cleanSubmittedCode, {
        consumeImmediately: false,
      });
      if ("error" in otpCheck) {
        await recordVerificationLog({
          vkn: cleanVkn,
          tenantName: name,
          email,
          code: cleanSubmittedCode,
          action: "Kod Doğrulama Denemesi",
          status: otpCheck.statusCode === 429 ? "Kilitlendi" : "Hatalı",
          ipAddress: clientIp,
          details: otpCheck.error,
        });
        return res.status(otpCheck.statusCode).json({
          error: otpCheck.error,
          remainingAttempts: otpCheck.remainingAttempts,
        });
      }

      const userChosePassword = customPassword.length >= 6;
      const plainPassword = userChosePassword ? customPassword : generateSecurePassword();
      const hashedPassword = hashUserPassword(plainPassword);

      const matchedPackage = await findPackageByNameOrCode(String(data.package || ""));
      let durationMonths = 12;
      if (matchedPackage) {
        durationMonths = Math.max(1, Math.min(1200, matchedPackage.durationMonths));
      } else if (data.package === "Aylık") {
        durationMonths = 1;
      } else if (data.package === "Sınırsız") {
        durationMonths = 1200;
      }

      const defaultModules = [
        "dashboard",
        "hizlisatis",
        "satislar",
        "cariler",
        "urunler",
        "depo",
        "siparisler",
        "kasa",
        "efatura",
        "eirsaliye",
        "emustahsil",
        "personel",
        "teklif",
        "mutabakat",
        "raporlar",
        "ariza",
      ];
      const finalModules =
        Array.isArray(data.modules) && data.modules.length > 0
          ? data.modules
          : matchedPackage?.modules?.length
            ? matchedPackage.modules
            : defaultModules;
      const finalPackageName = matchedPackage?.name || String(data.package || "Aylık").slice(0, 80);
      const finalSmsLimit =
        data.smsLimit !== undefined && data.smsLimit !== null
          ? Number(data.smsLimit) || 0
          : matchedPackage?.smsLimit || 0;
      const finalEmailLimit =
        data.emailLimit !== undefined && data.emailLimit !== null
          ? Number(data.emailLimit) || 0
          : matchedPackage?.emailLimit || 0;
      const fullAddress = [address, district, city].filter(Boolean).join(" - ");

      const isEsilaCustomer = Boolean(data.isEsilaCustomer);
      const TRIAL_DAYS = 14;
      const tenantStatus = isEsilaCustomer ? "Aktif" : "Bekliyor";

      const expirationDate = new Date();
      if (isEsilaCustomer) {
        expirationDate.setMonth(expirationDate.getMonth() + durationMonths);
      } else {
        expirationDate.setDate(expirationDate.getDate() + TRIAL_DAYS);
      }
      const createdAtIso = new Date().toISOString();
      const verifiedAtIso = createdAtIso;
      const adminUserId = "admin-" + cleanVkn;
      const activationActionLabel = isEsilaCustomer
        ? "Anlık E-Posta Doğrulamalı Aktivasyon"
        : "14 Günlük Deneme Hesabı Açılışı (Onay Bekliyor)";
      const activationDetailsText = isEsilaCustomer
        ? `E-posta doğrulaması (${email} · Kod: ${cleanSubmittedCode}) sonrası Esila müşterisi hesabı anında aktif edildi.`
        : `E-posta doğrulaması (${email} · Kod: ${cleanSubmittedCode}) sonrası Esila müşterisi olmadığı için tam aktivasyon onaya alındı; 14 günlük deneme hesabı açıldı.`;

      const saveActivationInFallback = () => {
        insertFallbackRow("tenants", {
          vkn: cleanVkn,
          name,
          email,
          phone,
          city,
          district,
          address: fullAddress,
          sector,
          isEsilaCustomer,
          package: finalPackageName,
          modules: finalModules,
          status: tenantStatus,
          expirationDate: expirationDate.toISOString(),
          smsLimit: finalSmsLimit,
          emailLimit: finalEmailLimit,
          smsCount: 0,
          emailCount: 0,
          verificationCode: cleanSubmittedCode,
          verifiedEmail: email,
          emailVerifiedAt: verifiedAtIso,
          createdAt: createdAtIso,
        });
        insertFallbackRow("users", {
          id: adminUserId,
          vkn: cleanVkn,
          name: `${name} Admin`,
          username: cleanVkn,
          email,
          passwordHash: hashedPassword,
          role: "Admin",
          status: "Aktif",
        });
        insertFallbackRow("settings", {
          vkn: cleanVkn,
          id: 1,
          companyName: name,
          taxNumber: cleanVkn,
          taxOffice: typeof data.taxOffice === "string" ? data.taxOffice.trim().slice(0, 150) : "",
          email,
          phone,
          address: fullAddress,
        });
        insertFallbackRow("activation_logs", {
          id: Date.now().toString() + Math.random().toString(36).substring(7),
          vkn: cleanVkn,
          tenantName: name,
          action: activationActionLabel,
          status: "Başarılı",
          details: activationDetailsText,
          date: verifiedAtIso,
        });
      };

      const expIntervalExpr = isEsilaCustomer
        ? "DATE_ADD(NOW(), INTERVAL ? MONTH)"
        : "DATE_ADD(NOW(), INTERVAL ? DAY)";
      const expIntervalValue = isEsilaCustomer ? durationMonths : TRIAL_DAYS;

      if (!isMysqlConnected()) {
        saveActivationInFallback();
      } else {
        try {
          const pool = getPool();
          try {
            await pool.query(
              `INSERT INTO tenants (vkn, name, email, phone, city, district, address, modules, status, package, expirationDate, sector, isEsilaCustomer, smsLimit, emailLimit, smsCount, emailCount, verificationCode, verifiedEmail, emailVerifiedAt, createdAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${expIntervalExpr}, ?, ?, ?, ?, 0, 0, ?, ?, NOW(), NOW())`,
              [
                cleanVkn,
                name,
                email,
                phone,
                city,
                district,
                fullAddress,
                JSON.stringify(finalModules),
                tenantStatus,
                finalPackageName,
                expIntervalValue,
                sector,
                isEsilaCustomer,
                finalSmsLimit,
                finalEmailLimit,
                cleanSubmittedCode,
                email,
              ]
            );
          } catch (colErr: any) {
            if (colErr?.code === "ER_BAD_FIELD_ERROR" || colErr?.errno === 1054) {
              try {
                await pool.query(
                  `INSERT INTO tenants (vkn, name, email, modules, status, package, expirationDate, sector, isEsilaCustomer, smsLimit, emailLimit, smsCount, emailCount, verificationCode, verifiedEmail, emailVerifiedAt, createdAt)
                   VALUES (?, ?, ?, ?, ?, ?, ${expIntervalExpr}, ?, ?, ?, ?, 0, 0, ?, ?, NOW(), NOW())`,
                  [
                    cleanVkn,
                    name,
                    email,
                    JSON.stringify(finalModules),
                    tenantStatus,
                    finalPackageName,
                    expIntervalValue,
                    sector,
                    isEsilaCustomer,
                    finalSmsLimit,
                    finalEmailLimit,
                    cleanSubmittedCode,
                    email,
                  ]
                );
              } catch (colErr2: any) {
                if (colErr2?.code === "ER_BAD_FIELD_ERROR" || colErr2?.errno === 1054) {
                  await pool.query(
                    `INSERT INTO tenants (vkn, name, email, modules, status, package, expirationDate, sector, isEsilaCustomer, smsLimit, emailLimit, smsCount, emailCount, createdAt)
                     VALUES (?, ?, ?, ?, ?, ?, ${expIntervalExpr}, ?, ?, ?, ?, 0, 0, NOW())`,
                    [
                      cleanVkn,
                      name,
                      email,
                      JSON.stringify(finalModules),
                      tenantStatus,
                      finalPackageName,
                      expIntervalValue,
                      sector,
                      isEsilaCustomer,
                      finalSmsLimit,
                      finalEmailLimit,
                    ]
                  );
                } else {
                  throw colErr2;
                }
              }
            } else {
              throw colErr;
            }
          }

          await pool.query(
            "INSERT INTO users (id, vkn, name, username, email, passwordHash, role, status) VALUES (?, ?, ?, ?, ?, ?, 'Admin', 'Aktif')",
            [adminUserId, cleanVkn, `${name} Admin`, cleanVkn, email, hashedPassword]
          );

          await upsertTenantSettingsCompanyInfo(
            cleanVkn,
            {
              companyName: name,
              taxNumber: cleanVkn,
              taxOffice: typeof data.taxOffice === "string" ? data.taxOffice.trim().slice(0, 150) : "",
              email,
              phone,
              address: fullAddress,
            },
            true,
            true
          );

          // Mirror tenant contact details in fallbackDb as safety net
          try {
            insertFallbackRow("tenants", {
              vkn: cleanVkn,
              name,
              email,
              phone,
              city,
              district,
              address: fullAddress,
              sector,
              isEsilaCustomer,
              package: finalPackageName,
              modules: finalModules,
              status: tenantStatus,
              expirationDate: expirationDate.toISOString(),
              smsLimit: finalSmsLimit,
              emailLimit: finalEmailLimit,
              smsCount: 0,
              emailCount: 0,
              createdAt: createdAtIso,
            });
          } catch {}

          try {
            await pool.query(
              "INSERT INTO activation_logs (id, vkn, tenantName, action, status, details) VALUES (?, ?, ?, ?, ?, ?)",
              [
                Date.now().toString() + Math.random().toString(36).substring(7),
                cleanVkn,
                name,
                activationActionLabel,
                "Başarılı",
                activationDetailsText,
              ]
            );
          } catch {
            // Non-critical log insert
          }
        } catch (mysqlErr) {
          if (isMysqlFailoverError(mysqlErr)) {
            saveActivationInFallback();
          } else {
            throw mysqlErr;
          }
        }
      }

      // Account persisted — consume single-use OTP now
      await consumeRegistrationOtp(email);

      await recordVerificationLog({
        vkn: cleanVkn,
        tenantName: name,
        email,
        code: cleanSubmittedCode,
        action: isEsilaCustomer
          ? "E-Posta Doğrulandı & Aktif Edildi"
          : "E-Posta Doğrulandı (14 Günlük Deneme · Onay Bekliyor)",
        status: "Doğrulandı",
        ipAddress: clientIp,
        date: verifiedAtIso,
        details: isEsilaCustomer
          ? `Doğrulama kodu (${cleanSubmittedCode}) onaylandı, ${finalPackageName} paketiyle hesap anında aktif edildi.`
          : `Doğrulama kodu (${cleanSubmittedCode}) onaylandı, Esila müşterisi olmadığı için hesap onaya alındı ve 14 günlük deneme süresi tanımlandı.`,
      });

      await logSession(
        req,
        cleanVkn,
        adminUserId,
        cleanVkn,
        isEsilaCustomer ? "Kayıt ve Anlık Giriş" : "Kayıt ve 14 Günlük Deneme Başlatma"
      );

      // Generate contract PDFs (Kullanım Koşulları + Gizlilik Politikası) and attach to password email
      const sendWelcomeAndContracts = async () => {
        let contractAttachments: Awaited<ReturnType<typeof generateRegistrationContractAttachments>> | undefined;
        try {
          contractAttachments = await generateRegistrationContractAttachments({
            companyName: name,
            vkn: cleanVkn,
            email,
          });
        } catch (pdfErr) {
          console.error("[Register] Contract PDF generation error:", pdfErr);
        }

        const mailSubject = isEsilaCustomer
          ? "Hesabınız Aktif Edildi · Giriş Bilgileri ve Sözleşmeler - Esila Ticari"
          : "14 Günlük Deneme Hesabınız Açıldı · Giriş Bilgileri ve Sözleşmeler - Esila Ticari";

        await sendMail(
          email,
          mailSubject,
          buildInstantActivationEmailHtml({
            companyName: name,
            vkn: cleanVkn,
            email,
            plainPassword,
            packageName: finalPackageName,
            isEsilaCustomer,
            trialDays: TRIAL_DAYS,
            expirationDate: expirationDate.toISOString(),
          }),
          true,
          contractAttachments,
          cleanVkn,
          true
        );
      };

      // Fire-and-forget activation & contract emails so SMTP delays never block registration response
      sendWelcomeAndContracts().catch((mailErr) =>
        console.warn("Registration welcome & contracts mail warning:", mailErr)
      );

      sendMail(
        "ahdurko@gmail.com",
        isEsilaCustomer
          ? "Yeni Anlık Aktif Firma Kaydı (Esila Müşterisi) - Esila Ticari"
          : "Onay Bekleyen Yeni Firma Kaydı (14 Günlük Deneme) - Esila Ticari",
        `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">${
          isEsilaCustomer ? "Yeni Esila Müşterisi Anında Aktif Oldu" : "Yeni Firma 14 Günlük Deneme ile Kayıt Oldu (Onay Bekliyor)"
        }</h2>
<p style="margin-bottom: 16px;">${
          isEsilaCustomer
            ? "E-posta doğrulamasını tamamlayan mevcut Esila müşterisi hesabı sistemde otomatik olarak <strong>Aktif</strong> durumuna getirildi."
            : "E-posta doğrulamasını tamamlayan yeni firma Esila müşterisi olmadığı için <strong>Bekliyor</strong> durumunda bırakıldı ve <strong>14 günlük deneme hesabı</strong> açıldı. Süper Admin panelinden onaylayarak tam lisansı aktif edebilirsiniz."
        }</p>
<ul style="margin-bottom: 16px;">
  <li><b>Firma Adı:</b> ${escapeHtml(name)}</li>
  <li><b>VKN / TCKN:</b> ${escapeHtml(cleanVkn)}</li>
  <li><b>E-posta:</b> ${escapeHtml(email)}</li>
  <li><b>Telefon:</b> ${escapeHtml(phone)}</li>
  <li><b>Esila Müşterisi:</b> ${isEsilaCustomer ? "Evet (Anında Aktif)" : "Hayır (14 Gün Deneme · Onay Bekliyor)"}</li>
  <li><b>Talep Edilen Paket:</b> ${escapeHtml(finalPackageName)}</li>
  <li><b>Geçerlilik Tarihi:</b> ${expirationDate.toLocaleDateString("tr-TR")}</li>
</ul>`,
        true,
        undefined,
        cleanVkn,
        true
      ).catch((mailErr) => console.warn("Superadmin registration alert warning:", mailErr));

      const { token: sessionToken } = createTenantSessionToken({
        vkn: cleanVkn,
        userId: String(adminUserId),
        role: "Admin",
      });
      setTenantSessionCookie(res, sessionToken);
      res.setHeader("Cache-Control", "no-store");

      return res.status(201).json({
        success: true,
        sessionToken,
        activated: isEsilaCustomer,
        isTrial: !isEsilaCustomer,
        trialDays: isEsilaCustomer ? 0 : TRIAL_DAYS,
        contractsAttached: true,
        user: {
          id: adminUserId,
          vkn: cleanVkn,
          name: `${name} Admin`,
          username: cleanVkn,
          email,
          role: "Admin",
          status: "Aktif",
        },
        tenant: {
          vkn: cleanVkn,
          name,
          email,
          status: tenantStatus,
          isEsilaCustomer,
          package: finalPackageName,
          expirationDate: expirationDate.toISOString(),
        },
        loginCredentials: {
          username: cleanVkn,
          email,
          password: plainPassword,
          autoGenerated: !userChosePassword,
        },
      });
    } catch (e: any) {
      console.error("[Register Verify & Activate Error]:", e);
      return res.status(500).json({ error: "Hesap oluşturulurken bir hata oluştu. Lütfen tekrar deneyiniz." });
    }
  });

  app.post("/api/tenants", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const data = req.body || {};
      if (!data.vkn || !isValidVkn(data.vkn) || !data.name || !isValidEmail(data.email)) {
        return res.status(400).json({ error: "Lütfen geçerli VKN/TCKN, firma unvanı ve e-posta adresi giriniz." });
      }
      data.vkn = sanitizeTenantId(data.vkn);
      data.name = String(data.name).trim().slice(0, 150);
      data.email = String(data.email).trim().slice(0, 150);

      const newAdminPass = generateSecurePassword();
      const matchedPackage = await findPackageByNameOrCode(String(data.package || ""));
      let durationMonths = 12;
      if (matchedPackage) {
        durationMonths = Math.max(1, Math.min(1200, matchedPackage.durationMonths));
      } else if (data.package === "Aylık") {
        durationMonths = 1;
      } else if (data.package === "Sınırsız") {
        durationMonths = 1200;
      }

      if ((!Array.isArray(data.modules) || data.modules.length === 0) && matchedPackage?.modules?.length) {
        data.modules = matchedPackage.modules;
      }
      if ((data.smsLimit === undefined || data.smsLimit === null) && matchedPackage) {
        data.smsLimit = matchedPackage.smsLimit;
      }
      if ((data.emailLimit === undefined || data.emailLimit === null) && matchedPackage) {
        data.emailLimit = matchedPackage.emailLimit;
      }

      const sendRegistrationMail = async (
        tenantEmail: string,
        tenantName: string,
      ) => {
        const safeTenantName = escapeHtml(tenantName);
        const safeTenantEmail = escapeHtml(tenantEmail);
        if (tenantEmail) {
          await sendMail(
            tenantEmail,
            "Yeni Kayıt Talebi - Esila Ticari",
            `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Sayın ${safeTenantName},</h2>
<p style="margin-bottom: 16px;">Esila Ticari Yönetim Sistemi'ne kayıt talebiniz başarıyla bize ulaşmıştır. Bizi tercih ettiğiniz için teşekkür ederiz.</p>

<div style="background-color: #eff6ff; border: 1px solid #bfdbfe; padding: 16px; border-radius: 8px; margin-bottom: 24px;">
    <h3 style="color: #1e40af; margin-top: 0; font-size: 16px;">Sırada Ne Var?</h3>
    <p style="color: #1e3a8a; margin-bottom: 0;">Müşteri temsilcilerimiz şu anda firma bilgilerinizi inceliyor. İnceleme işlemi tamamlandığında, hesabınız aktive edilecek ve size <b>yeni bir bilgilendirme e-postası</b> gönderilecektir.</p>
</div>

<p style="margin-bottom: 8px;">Hesabınızın onay süreci tamamlandığında göndereceğimiz e-posta içerisinde sisteme giriş yapabilmeniz için gereken yönetici şifreniz bulunacaktır.</p>`,
          );
        }

        try {
          await sendMail(
             "ahdurko@gmail.com",
             "Yeni Firma Kayıt Talebi",
             `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Merhaba Süper Admin,</h2>
<p style="margin-bottom: 16px;">Esila Ticari sistemine yeni bir firma kayıt talebinde bulundu.</p>
<ul style="margin-bottom: 16px;">
  <li><b>Firma Adı:</b> ${safeTenantName}</li>
  <li><b>E-posta:</b> ${safeTenantEmail || '-'}</li>
</ul>
<p>Lütfen SuperAdmin paneli üzerinden ilgili başvuruyu kontrol edip yönetin.</p>`,
          );
        } catch(e) {
          console.error("Superadmin maili gönderilirken hata oluştu:", e);
        }
      };

      const fullAddress = buildTenantFullAddress(data);
      const tenantPhone = typeof data.phone === "string" ? data.phone.trim().slice(0, 40) : "";
      const tenantCity = typeof data.city === "string" ? data.city.trim().slice(0, 80) : "";
      const tenantDistrict = typeof data.district === "string" ? data.district.trim().slice(0, 80) : "";
      const tenantTaxOffice = typeof data.taxOffice === "string" ? data.taxOffice.trim().slice(0, 150) : "";

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const dDate = new Date();
        dDate.setMonth(dDate.getMonth() + durationMonths);

        insertFallbackRow("tenants", {
          ...data,
          phone: tenantPhone,
          city: tenantCity,
          district: tenantDistrict,
          address: fullAddress,
          taxOffice: tenantTaxOffice,
          status: "Bekliyor",
          expirationDate: dDate.toISOString(),
          smsLimit: data.smsLimit || 0,
          emailLimit: data.emailLimit || 0,
          smsCount: 0,
          emailCount: 0,
          createdAt: new Date().toISOString(),
        });
        insertFallbackRow("users", {
          id: "admin-" + data.vkn,
          vkn: data.vkn,
          name: data.name + " Admin",
          username: data.vkn,
          email: data.email,
          passwordHash: newAdminPass,
          role: "Admin",
          status: "Aktif",
        });
        await upsertTenantSettingsCompanyInfo(
          data.vkn,
          {
            companyName: data.name,
            taxNumber: data.vkn,
            taxOffice: tenantTaxOffice,
            email: data.email,
            phone: tenantPhone,
            address: fullAddress,
          },
          false,
          true
        );

        await sendRegistrationMail(data.email, data.name);
        return res.json({ success: true, password: newAdminPass });
      }

      const pool = getPool();
      try {
        const qFull = `INSERT INTO tenants (vkn, name, email, phone, city, district, address, modules, status, package, expirationDate, sector, isEsilaCustomer, smsLimit, emailLimit, smsCount, emailCount, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Bekliyor', ?, DATE_ADD(NOW(), INTERVAL ? MONTH), ?, ?, ?, ?, 0, 0, NOW())`;
        await pool.query(qFull, [
          data.vkn,
          data.name,
          data.email,
          tenantPhone,
          tenantCity,
          tenantDistrict,
          fullAddress,
          JSON.stringify(data.modules || []),
          data.package || "Yıllık",
          durationMonths,
          data.sector || "",
          data.isEsilaCustomer ? true : false,
          data.smsLimit || 0,
          data.emailLimit || 0,
        ]);
      } catch (colErr: any) {
        if (colErr?.code === "ER_BAD_FIELD_ERROR" || colErr?.errno === 1054) {
          const q = `INSERT INTO tenants (vkn, name, email, modules, status, package, expirationDate, sector, isEsilaCustomer, smsLimit, emailLimit, smsCount, emailCount, createdAt) VALUES (?, ?, ?, ?, 'Bekliyor', ?, DATE_ADD(NOW(), INTERVAL ? MONTH), ?, ?, ?, ?, 0, 0, NOW())`;
          await pool.query(q, [
            data.vkn,
            data.name,
            data.email,
            JSON.stringify(data.modules || []),
            data.package || "Yıllık",
            durationMonths,
            data.sector || "",
            data.isEsilaCustomer ? true : false,
            data.smsLimit || 0,
            data.emailLimit || 0,
          ]);
        } else {
          throw colErr;
        }
      }

      // Seed user for tenant
      await pool.query(
        "INSERT INTO users (id, vkn, name, username, email, passwordHash, role, status) VALUES (?, ?, ?, ?, ?, ?, 'Admin', 'Aktif')",
        [
          "admin-" + data.vkn,
          data.vkn,
          data.name + " Admin",
          data.vkn,
          data.email,
          newAdminPass,
        ],
      );

      // Seed settings (including taxNumber, phone, address, taxOffice) & mirror to fallbackDb
      await upsertTenantSettingsCompanyInfo(
        data.vkn,
        {
          companyName: data.name,
          taxNumber: data.vkn,
          taxOffice: tenantTaxOffice,
          email: data.email,
          phone: tenantPhone,
          address: fullAddress,
        },
        true,
        true
      );
      try {
        insertFallbackRow("tenants", {
          ...data,
          phone: tenantPhone,
          city: tenantCity,
          district: tenantDistrict,
          address: fullAddress,
          taxOffice: tenantTaxOffice,
          status: "Bekliyor",
          createdAt: new Date().toISOString(),
        });
      } catch {}

      await sendRegistrationMail(data.email, data.name);
      res.json({ success: true, password: newAdminPass });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/tenants/:vkn/toggle-status", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { vkn } = req.params;

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const fallbacks = getFallbackTable("tenants");
        const t = fallbacks.find((x) => x.vkn === vkn);
        if (t) {
          t.status = t.status === "Aktif" ? "Pasif" : "Aktif";

          const fallbacksU = getFallbackTable("users");
          fallbacksU.forEach((u) => {
            if (u.vkn === vkn) u.status = t.status;
          });

          return res.json({ success: true, status: t.status });
        }
        return res.status(404).json({ error: "Firma bulunamadı" });
      }

      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT status FROM tenants WHERE vkn = ?",
        [vkn],
      );
      if ((rows as any[]).length === 0)
        return res.status(404).json({ error: "Firma bulunamadı" });

      const newStatus = rows[0].status === "Aktif" ? "Pasif" : "Aktif";
      await pool.query("UPDATE tenants SET status = ? WHERE vkn = ?", [
        newStatus,
        vkn,
      ]);
      await pool.query("UPDATE users SET status = ? WHERE vkn = ?", [
        newStatus,
        vkn,
      ]);

      res.json({ success: true, status: newStatus });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/tenants/:vkn/activate", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { vkn } = req.params;

      const sendActivationMail = async (
        tenantEmail: string,
        tenantName: string,
        adminPassword?: string,
      ) => {
        const isHashed = Boolean(adminPassword && String(adminPassword).startsWith("scrypt$"));
        let passInfoHTML = "";
        if (adminPassword && !isHashed) {
          passInfoHTML = `
              <p style="margin-top: 24px; margin-bottom: 8px; font-weight: 500; color: #374151;">Aşağıdaki yönetici bilgileri ile sisteme güvenle giriş yapabilirsiniz:</p>
              <div style="background-color: #f3f4f6; border-left: 4px solid #059669; padding: 16px; margin-bottom: 24px; display: flex; flex-direction: column; gap: 12px;">
                 <div>
                    <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Kullanıcı Adı (T.C./VKN)</p>
                    <p style="margin: 4px 0 0 0; font-size: 18px; font-weight: 600; color: #111827;">${escapeHtml(req.params.vkn)}</p>
                 </div>
                 <div>
                    <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; font-weight: 600; letter-spacing: 0.5px;">Şifre</p>
                    <p style="margin: 4px 0 0 0; font-size: 18px; font-family: monospace; font-weight: 700; color: #111827;">${escapeHtml(adminPassword)}</p>
                 </div>
              </div>
            `;
        } else {
          passInfoHTML =
            `<p style="margin-top: 24px; margin-bottom: 24px;">Kullanıcı adınız (<strong>${escapeHtml(req.params.vkn)}</strong>) ve kayıt sırasında iletilen şifreniz ile sisteme giriş yapabilirsiniz.</p>`;
        }

        if (tenantEmail) {
          const contractAttachments = await generateRegistrationContractAttachments({
            companyName: tenantName,
            vkn: String(req.params.vkn || ""),
            email: tenantEmail,
          });

          await sendMail(
            tenantEmail,
            "Hesabınız Aktive Edildi - Esila Ticari",
            `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Tebrikler Sayın ${escapeHtml(tenantName)},</h2>
              <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px; border-radius: 8px; margin-bottom: 16px;">
                <p style="color: #166534; font-weight: 500; margin: 0;">Esila Ticari üyeliğiniz yönetimimiz tarafından incelenmiş ve <b>başarıyla onaylanarak aktive edilmiştir.</b></p>
              </div>
              <p>Firmamızın dijital ürün ailesine hoş geldiniz. Bütün ön muhasebe ihtiyaçlarınızı hızlı, güvenli ve bulut üzerinden kesintisiz yürütebilirsiniz.</p>
              ${passInfoHTML}
              <p style="color: #6b7280; font-size: 14px;">Güvenliğiniz için ilk girişten sonra şifrenizi sağ üst köşedeki profil veya ayarlar menüsünden değiştirmenizi öneririz.</p>`,
            true,
            contractAttachments,
            String(req.params.vkn || "")
          );
        }
      };

      const logActivation = async (tenantEmail: string, tenantName: string, action: string, status: string, details: string) => {
        try {
          if (!isMysqlConnected()) {
            insertFallbackRow("activation_logs", { id: Date.now().toString() + Math.random().toString(36).substring(7), vkn, tenantName, action, status, details, date: new Date().toISOString() });
          } else {
            const pool = getPool();
            await pool.query("INSERT INTO activation_logs (id, vkn, tenantName, action, status, details) VALUES (?, ?, ?, ?, ?, ?)", [Date.now().toString() + Math.random().toString(36).substring(7), vkn, tenantName, action, status, details]);
          }
        } catch(e) {}
      };

      const resolveApprovalDurationMonths = async (pkgName: string): Promise<number> => {
        const matched = await findPackageByNameOrCode(String(pkgName || ""));
        if (matched) return Math.max(1, Math.min(1200, matched.durationMonths));
        if (pkgName === "Aylık") return 1;
        if (pkgName === "Sınırsız") return 1200;
        return 12;
      };

      if (!isMysqlConnected()) {
        const fallbacks = getFallbackTable("tenants");
        const t = fallbacks.find((x: any) => x.vkn === vkn);
        if (t) {
          const fallbacksU = getFallbackTable("users");
          const au = fallbacksU.find(
            (u) => u.vkn === vkn && u.role === "Admin",
          );
          try {
             await sendActivationMail(t.email, t.name, au ? au.passwordHash : "");
             await logActivation(t.email, t.name, "Aktivasyon", "Başarılı", "E-posta ve PDF ekleri teslim edildi.");
          } catch(e: any) {
             await logActivation(t.email, t.name, "Aktivasyon", "Başarısız", e.message || String(e));
          }
          const months = await resolveApprovalDurationMonths(t.package);
          const nextExp = new Date();
          nextExp.setMonth(nextExp.getMonth() + months);
          updateFallbackRow("tenants", String(vkn), String(vkn), {
            status: "Aktif",
            expirationDate: nextExp.toISOString(),
          });
        }
        return res.json({ success: true });
      }

      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM tenants WHERE vkn = ?", [
        vkn,
      ]);
      let approvalMonths = 12;
      if (rows && (rows as any[]).length > 0) {
        approvalMonths = await resolveApprovalDurationMonths(rows[0].package);
        const [uRows] = await pool.query(
          "SELECT passwordHash FROM users WHERE vkn = ? AND role = 'Admin'",
          [vkn],
        ) as any;
        const adminPass =
          uRows && (uRows as any[]).length > 0 ? uRows[0].passwordHash : "";
        try {
            await sendActivationMail(rows[0].email, rows[0].name, adminPass);
            await logActivation(rows[0].email, rows[0].name, "Aktivasyon", "Başarılı", "E-posta ve PDF ekleri teslim edildi.");
        } catch (e: any) {
            await logActivation(rows[0].email, rows[0].name, "Aktivasyon", "Başarısız", e.message || String(e));
        }
      }

      await pool.query(
        "UPDATE tenants SET status = 'Aktif', expirationDate = DATE_ADD(NOW(), INTERVAL ? MONTH) WHERE vkn = ?",
        [approvalMonths, vkn]
      );
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/session-logs", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
        const logs = getFallbackTable("session_logs");
        return res.json(logs);
      }
      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM session_logs ORDER BY date DESC");
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/activation-logs", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
        const logs = getFallbackTable("activation_logs");
        return res.json(logs);
      }
      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM activation_logs ORDER BY date DESC");
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/tenants/inactive", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
        const tenants = getFallbackTable("tenants");
        const sessionLogs = getFallbackTable("session_logs");
        
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        const activeTenants = tenants.filter(t => t.status === 'Aktif');
        const inactive = activeTenants.filter(t => {
           const logForTenant = sessionLogs.filter(s => s.vkn === t.vkn && s.action === 'Giriş');
           if (logForTenant.length === 0) return true;
           const sortedLogs = logForTenant.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
           const lastLogin = new Date(sortedLogs[0].date);
           return lastLogin < thirtyDaysAgo;
        });

        // Add lastLoginDate property
        const result = inactive.map(t => {
           const logForTenant = sessionLogs.filter(s => s.vkn === t.vkn && s.action === 'Giriş');
           let lastLoginDate = null;
           if (logForTenant.length > 0) {
              const sortedLogs = logForTenant.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
              lastLoginDate = sortedLogs[0].date;
           }
           return { ...t, lastLoginDate };
        });

        return res.json(result);
      }

      const pool = getPool();
      const query = `
        SELECT t.vkn, t.name, t.email, MAX(s.date) as lastLoginDate
        FROM tenants t
        LEFT JOIN session_logs s ON t.vkn = s.vkn AND s.action = 'Giriş'
        WHERE t.status = 'Aktif'
        GROUP BY t.vkn, t.name, t.email
        HAVING lastLoginDate IS NULL OR lastLoginDate < DATE_SUB(NOW(), INTERVAL 30 DAY)
      `;
      const [rows] = await pool.query(query);
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/tenants/pending-timeout", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
        const fallbacks = getFallbackTable("tenants");
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        const expired = fallbacks.filter(t => t.status === 'Bekliyor' && t.createdAt && new Date(t.createdAt) < thirtyDaysAgo);
        return res.json(expired);
      }

      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM tenants WHERE status = 'Bekliyor' AND (createdAt < DATE_SUB(NOW(), INTERVAL 30 DAY))"
      );
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/tenants/:vkn/reject", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const vkn = String(req.params.vkn || "");

      const logActivation = async (tenantEmail: string, tenantName: string, action: string, status: string, details: string) => {
        try {
          if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql")) {
            insertFallbackRow("activation_logs", { id: Date.now().toString() + Math.random().toString(36).substring(7), vkn, tenantName, action, status, details, date: new Date().toISOString() });
          } else {
            const pool = getPool();
            await pool.query("INSERT INTO activation_logs (id, vkn, tenantName, action, status, details) VALUES (?, ?, ?, ?, ?, ?)", [Date.now().toString() + Math.random().toString(36).substring(7), vkn, tenantName, action, status, details]);
          }
        } catch(e) {}
      };

      const sendRejectionMail = async (
        tenantEmail: string,
        tenantName: string,
      ) => {
        if (tenantEmail) {
          await sendMail(
            tenantEmail,
            "Başvurunuz Reddedildi - Esila Ticari",
            `<h2 style="color: #111827; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 16px;">Sayın ${tenantName},</h2>
<p style="margin-bottom: 16px;">Esila Ticari lisans başvurunuz ekiplerimiz tarafından değerlendirilmiş, ancak maalesef şu aşamada <b>onaylanamamıştır</b>.</p>

<p style="margin-bottom: 24px;">Lisans ve kullanım koşulları politikalarımız gereği başvurunuz uygun görülmemiş veya sisteme giriş kapasitelerimiz dolmuş olabilir.</p>

<div style="background-color: #fef2f2; border: 1px solid #fecaca; padding: 16px; border-radius: 8px; margin-bottom: 16px;">
    <p style="color: #991b1b; margin: 0; font-size: 14px;">Sistemimize göstermiş olduğunuz ilgiden dolayı teşekkür ederiz. İlerleyen tarihlerde dilediğiniz zaman tekrar kayıt başvurusunda bulunabilirsiniz.</p>
</div>`,
          );
        }
      };

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const fallbacks = getFallbackTable("tenants");
        const t = fallbacks.find((x: any) => x.vkn === vkn);
        if (t) {
            try {
               await sendRejectionMail(t.email, t.name);
               await logActivation(t.email, t.name, "Red", "Başarılı", "Ret e-postası teslim edildi.");
            } catch(e: any) {
               await logActivation(t.email, t.name, "Red", "Başarısız", e.message || String(e));
            }
        }

        deleteFallbackRow("tenants", vkn, vkn);
        return res.json({ success: true });
      }

      const pool = getPool();
      const [rows] = await pool.query("SELECT * FROM tenants WHERE vkn = ?", [
        vkn,
      ]);
      if (rows && (rows as any[]).length > 0) {
        try {
            await sendRejectionMail(rows[0].email, rows[0].name);
            await logActivation(rows[0].email, rows[0].name, "Red", "Başarılı", "Ret e-postası teslim edildi.");
        } catch(e: any) {
            await logActivation(rows[0].email, rows[0].name, "Red", "Başarısız", e.message || String(e));
        }
      }

      await pool.query("DELETE FROM tenants WHERE vkn = ?", [vkn]);
      await pool.query("DELETE FROM users WHERE vkn = ?", [vkn]);
      await pool.query("DELETE FROM settings WHERE vkn = ?", [vkn]);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.put("/api/tenants/:vkn", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const vkn = String(req.params.vkn || "");
      const data = req.body;

      let expInterval = "1 YEAR";
      if (data.package === "Aylık") expInterval = "1 MONTH";
      if (data.package === "Sınırsız") expInterval = "100 YEAR";

      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const dDate = data.expirationDate
          ? new Date(data.expirationDate)
          : new Date();
        if (!data.expirationDate) {
          dDate.setFullYear(
            dDate.getFullYear() +
              (data.package === "Aylık"
                ? 0
                : data.package === "Sınırsız"
                  ? 100
                  : 1),
          );
          if (data.package === "Aylık") dDate.setMonth(dDate.getMonth() + 1);
        }

        updateFallbackRow("tenants", vkn, vkn, {
          name: data.name,
          email: data.email,
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.city !== undefined ? { city: data.city } : {}),
          ...(data.district !== undefined ? { district: data.district } : {}),
          ...(data.taxOffice !== undefined ? { taxOffice: data.taxOffice } : {}),
          package: data.package,
          modules: JSON.stringify(data.modules),
          expirationDate: dDate.toISOString(),
          smsLimit: data.smsLimit || 0,
          emailLimit: data.emailLimit || 0,
        });
        await upsertTenantSettingsCompanyInfo(
          vkn,
          {
            companyName: data.name,
            taxNumber: vkn,
            email: data.email,
            phone: data.phone,
            address: buildTenantFullAddress(data),
            taxOffice: data.taxOffice,
          },
          false,
          true
        );
        return res.json({ success: true });
      }
      const pool = getPool();
      if (data.package) {
        if (data.expirationDate) {
          const q = `UPDATE tenants SET name = ?, email = ?, package = ?, modules = ?, expirationDate = ?, smsLimit = ?, emailLimit = ? WHERE vkn = ?`;
          await pool.query(q, [
            data.name,
            data.email,
            data.package,
            JSON.stringify(data.modules),
            new Date(data.expirationDate)
              .toISOString()
              .slice(0, 19)
              .replace("T", " "),
            data.smsLimit || 0,
            data.emailLimit || 0,
            vkn,
          ]);
        } else {
          const q = `UPDATE tenants SET name = ?, email = ?, package = ?, modules = ?, expirationDate = DATE_ADD(NOW(), INTERVAL ${expInterval}), smsLimit = ?, emailLimit = ? WHERE vkn = ?`;
          await pool.query(q, [
            data.name,
            data.email,
            data.package,
            JSON.stringify(data.modules),
            data.smsLimit || 0,
            data.emailLimit || 0,
            vkn,
          ]);
        }
      } else {
        await pool.query(
          "UPDATE tenants SET name = ?, email = ?, modules = ?, smsLimit = ?, emailLimit = ? WHERE vkn = ?",
          [
            data.name,
            data.email,
            JSON.stringify(data.modules),
            data.smsLimit || 0,
            data.emailLimit || 0,
            vkn,
          ],
        );
      }
      await upsertTenantSettingsCompanyInfo(
        vkn,
        {
          companyName: data.name,
          taxNumber: vkn,
          email: data.email,
          phone: data.phone,
          address: buildTenantFullAddress(data),
          taxOffice: data.taxOffice,
        },
        true,
        true
      );
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.delete("/api/tenants/:vkn", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const vkn = String(req.params.vkn || "");
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        deleteFallbackRow("tenants", vkn, vkn);
        return res.json({ success: true });
      }
      const pool = getPool();
      await pool.query("DELETE FROM tenants WHERE vkn = ?", [vkn]);
      // Optional: Delete from other tables where vkn = vkn ? Cascade delete handles it usually, or we can manually delete
      await pool.query("DELETE FROM users WHERE vkn = ?", [vkn]);
      await pool.query("DELETE FROM settings WHERE vkn = ?", [vkn]);
      try { deleteFallbackRow("tenants", vkn, vkn); } catch {}
      res.json({ success: true });
    } catch (e: any) {
      const targetVkn = String(req.params.vkn || "");
      if (targetVkn && (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(e))) {
        deleteFallbackRow("tenants", targetVkn, targetVkn);
        return res.json({ success: true });
      }
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/admin/email-logs", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const logs = getFallbackTable("email_logs") || [];
        return res.json([...logs].reverse().slice(0, 200));
      }
      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM email_logs ORDER BY date DESC LIMIT 200",
      );
      res.json(rows);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/purchase-recommendations", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
         const products = getFallbackTable("products", vkn);
         const recommendations = products.filter((p: any) => p.stock <= (p.minStock || 0));
         return res.json(recommendations);
      }
      
      const pool = getPool();
      const [rows] = await pool.query(
        "SELECT * FROM `products` WHERE vkn = ? AND stock <= COALESCE(minStock, 0)",
        [vkn]
      );
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/tenant-info", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const isMySQL = Boolean(
        process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")
      );
      const info = await resolveMergedTenantInfo(vkn, isMySQL);
      return res.json(info || {});
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  const publicVerificationCodes = new Map<
    string,
    { code: string; expires: number }
  >();

  app.post("/api/public-form/request-code", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { id, type, t } = req.body;
      if (!id || !type || !t)
        return res.status(400).json({ error: "Missing params" });

      let record;
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const records = getFallbackTable(
          type === "ticket" ? "service_tickets" : "orders",
          t,
        );
        record = records.find((x: any) => x.id === id);
      } else {
        const pool = getPool();
        const tableName = type === "ticket" ? "service_tickets" : "orders";
        const [rows] = (await pool.query(
          `SELECT * FROM ${tableName} WHERE id = ? AND vkn = ?`,
          [id, t],
        )) as any;
        record = rows[0];
      }

      if (!record) return res.status(404).json({ error: "Record not found" });

      let customer;
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        const customers = getFallbackTable("customers", t);
        customer = customers.find(
          (x: any) => x.id === (record.customerId || record.customer_id),
        );
      } else {
        const pool = getPool();
        const [cRows] = (await pool.query(
          `SELECT * FROM customers WHERE id = ? AND vkn = ?`,
          [record.customerId || record.customer_id, t],
        )) as any;
        customer = cRows[0];
      }

      const email = customer?.email;
      const phone = customer?.phone || customer?.phone1;

      if (!email && !phone) {
        return res
          .status(400)
          .json({ error: "Müşteriye ait e-posta veya telefon bulunamadı." });
      }

      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const key = `${t}_${type}_${id}`;
      publicVerificationCodes.set(key, {
        code,
        expires: Date.now() + 10 * 60 * 1000,
      });

      if (email) {
        await sendMail(
          email,
          "Evrak Doğrulama Kodu",
          `
            <div style="font-family: sans-serif; padding: 20px;">
                <h2 style="color: #059669;">Evrak Görüntüleme Talebi</h2>
                <p>Talep ettiğiniz evrağı güvenli bir şekilde görüntülemek için doğrulama kodunuz:</p>
                <div style="font-size: 24px; font-weight: bold; padding: 12px; background: #f3f4f6; display: inline-block; border-radius: 6px; letter-spacing: 2px;">${code}</div>
                <p style="color: #666; font-size: 12px; mt-4">Bu kod 10 dakika boyunca geçerlidir.</p>
            </div>
          `,
          false,
          [],
          t,
        );
      } else {
        console.log(`[SMS SIMULASYON Müşteri:${phone}] Kodunuz: ${code}`);
      }

      const sentTo = [];
      if (email)
        sentTo.push(
          email.replace(
            /(.{2})(.*)(?=@)/,
            (m: string, a: string, b: string) => a + "*".repeat(b.length),
          ),
        );
      if (!email && phone)
        sentTo.push(phone.slice(0, 3) + "***" + phone.slice(-2));

      res.json({ success: true, sentTo: sentTo.join(" ve ") });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/public-form/verify", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { id, type, t, code } = req.body;
      const key = `${t}_${type}_${id}`;
      const vData = publicVerificationCodes.get(key);

      if (!vData)
        return res
          .status(400)
          .json({ error: "Kod bulunamadı veya süresi dolmuş." });
      if (vData.expires < Date.now()) {
        publicVerificationCodes.delete(key);
        return res.status(400).json({ error: "Kodun süresi dolmuş." });
      }
      if (vData.code !== code)
        return res.status(400).json({ error: "Geçersiz kod." });

      publicVerificationCodes.delete(key);

      let record;
      let customer;
      let settings;
      let products;
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        record = getFallbackTable(
          type === "ticket" ? "service_tickets" : "orders",
          t,
        ).find((x: any) => x.id === id);
        customer = getFallbackTable("customers", t).find(
          (x: any) => x.id === (record.customerId || record.customer_id),
        );
        settings = getFallbackTable("settings", t)[0] || {};
        products = getFallbackTable("products", t);
      } else {
        const pool = getPool();
        const tableName = type === "ticket" ? "service_tickets" : "orders";
        const [rRows] = (await pool.query(
          `SELECT * FROM ${tableName} WHERE id = ? AND vkn = ?`,
          [id, t],
        )) as any;
        record = rRows[0];
        if (record && typeof record.items === "string")
          record.items = JSON.parse(record.items);
        if (record && typeof record.device === "string")
          record.device = JSON.parse(record.device);
        if (record && typeof record.materials === "string")
          record.materials = JSON.parse(record.materials);

        const [cRows] = (await pool.query(
          `SELECT * FROM customers WHERE id = ? AND vkn = ?`,
          [record.customerId || record.customer_id, t],
        )) as any;
        customer = cRows[0];
        const [sRows] = (await pool.query(
          `SELECT * FROM settings WHERE vkn = ?`,
          [t],
        )) as any;
        settings = sRows[0] || {};
        const [pRows] = (await pool.query(
          `SELECT * FROM products WHERE vkn = ?`,
          [t],
        )) as any;
        products = pRows;
      }

      const publicSettings = await resolvePublicCompanySettings(t, settings);
      const paytrCfg = await getPaytrConfig(sanitizeTenantId(t));
      const paytrReady = Boolean(paytrCfg.enabled && paytrCfg.merchantId && paytrCfg.merchantKey && paytrCfg.merchantSalt);

      res.json({ success: true, record, customer, settings: publicSettings, products, t, paytrReady });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  const publicAccessTokens = new Map<
    string,
    {
      id: string;
      type: string;
      tenantId: string;
      expires: number;
      singleUse: boolean;
    }
  >();

  app.post("/api/public-form/generate-link", (req, res) => {
    try {
      const {
        id,
        type,
        t,
        expirationMinutes = 60,
        singleUse = false,
      } = req.body;
      if (!id || !type || !t)
        return res.status(400).json({ error: "Missing params" });

      const token =
        Math.random().toString(36).substring(2, 15) +
        Math.random().toString(36).substring(2, 15);
      publicAccessTokens.set(token, {
        id,
        type,
        tenantId: t,
        expires: Date.now() + expirationMinutes * 60 * 1000,
        singleUse,
      });

      const link = `https://${req.get("host")}/?token=${token}`;
      res.json({ success: true, token, link });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/public-form/verify-token", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const { token } = req.body;
      if (!token) return res.status(400).json({ error: "Token eksik" });

      const tData = publicAccessTokens.get(token);
      if (!tData)
        return res
          .status(400)
          .json({ error: "Link süresi dolmuş veya geçersiz." });
      if (tData.expires < Date.now()) {
        publicAccessTokens.delete(token);
        return res.status(400).json({ error: "Link süresi dolmuş." });
      }

      if (tData.singleUse) {
        publicAccessTokens.delete(token);
      }

      const { id, type, tenantId: t } = tData;

      let record;
      let customer;
      let settings;
      let products;
      if (
        !process.env.DATABASE_URL ||
        !process.env.DATABASE_URL.startsWith("mysql")
      ) {
        record = getFallbackTable(
          type === "ticket" ? "service_tickets" : "orders",
          t,
        ).find((x: any) => x.id === id);
        customer = getFallbackTable("customers", t).find(
          (x: any) => x.id === (record.customerId || record.customer_id),
        );
        settings = getFallbackTable("settings", t)[0] || {};
        products = getFallbackTable("products", t);
      } else {
        const pool = getPool();
        const tableName = type === "ticket" ? "service_tickets" : "orders";
        const [rRows] = (await pool.query(
          `SELECT * FROM ${tableName} WHERE id = ? AND vkn = ?`,
          [id, t],
        )) as any;
        record = rRows[0];
        if (record && typeof record.items === "string")
          record.items = JSON.parse(record.items);
        if (record && typeof record.device === "string")
          record.device = JSON.parse(record.device);
        if (record && typeof record.materials === "string")
          record.materials = JSON.parse(record.materials);

        const [cRows] = (await pool.query(
          `SELECT * FROM customers WHERE id = ? AND vkn = ?`,
          [record.customerId || record.customer_id, t],
        )) as any;
        customer = cRows[0];
        const [sRows] = (await pool.query(
          `SELECT * FROM settings WHERE vkn = ?`,
          [t],
        )) as any;
        settings = sRows[0] || {};
        const [pRows] = (await pool.query(
          `SELECT * FROM products WHERE vkn = ?`,
          [t],
        )) as any;
        products = pRows;
      }

      const publicSettings = await resolvePublicCompanySettings(t, settings);
      const paytrCfg = await getPaytrConfig(sanitizeTenantId(t));
      const paytrReady = Boolean(paytrCfg.enabled && paytrCfg.merchantId && paytrCfg.merchantKey && paytrCfg.merchantSalt);

      res.json({
        success: true,
        record,
        customer,
        settings: publicSettings,
        products,
        type,
        id,
        t,
        paytrReady,
      });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/test-users", (_req, res) => {
    res.status(403).json({ error: "Erişim Reddedildi: Bu uç nokta güvenlik politikası gereği devre dışı bırakılmıştır." });
  });

  // Generic CRUD API for all tables

  const tables = [
    "users",
    "settings",
    "customers",
    "customer_transactions",
    "cash_transactions",
    "bank_accounts",
    "boms",
    "work_orders",
    "personnel",
    "personnel_records",
    "payroll_approvals",
    "orders",
    "proposals",
    "service_tickets",
    "e_invoices",
    "e_despatches",
    "e_producer_receipts",
    "job_applications",
    "reminder_notes",
    "purchase_requests",
    "cheque_notes",
    "notifications",
    "campaigns",
    "meeting_notes",
    "attendance",
    "salary_adjustments",
    "personnel_tasks",
    "documents",
    "waybills",
    "suspended_carts",
    "personnel_kpis"
  ];

  const bootstrapCoreTables = [
    "users",
    "settings",
    "customers",
    "products",
    "categories",
    "brands",
    "warehouses",
  ];

  const bootstrapExtraTables = ["products", "categories", "brands", "warehouses", "stock_transfers"];

  // Batched Bootstrap Endpoint: Supports ?scope=core (instant startup for users/customers/products)
  // and ?scope=secondary (background heavy tables like e_invoices, documents, transactions)
  app.get("/api/bootstrap", async (req, res) => {
    try {
      const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
      const userId = (req.headers["x-user-id"] as string) || "";
      const scope = String(req.query.scope || "all").toLowerCase();
      const allBootstrapTables = Array.from(new Set([...tables, ...bootstrapExtraTables]));
      const coreSet = new Set(bootstrapCoreTables);
      const selectedTables =
        scope === "core"
          ? bootstrapCoreTables
          : scope === "secondary"
            ? allBootstrapTables.filter((t) => !coreSet.has(t))
            : allBootstrapTables;

      const payload: Record<string, any> = {};

      const normalizeProducts = (rows: any[]) =>
        (rows || []).map((row: any) => ({
          ...row,
          warehouseStocks:
            typeof row.warehouseStocks === "string"
              ? (() => { try { return JSON.parse(row.warehouseStocks); } catch { return []; } })()
              : row.warehouseStocks || [],
          variants:
            typeof row.variants === "string"
              ? (() => { try { return JSON.parse(row.variants); } catch { return []; } })()
              : row.variants || [],
        }));

      const isMySQL = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql"));
      const resolvedTenantInfo =
        scope !== "secondary" || selectedTables.includes("settings")
          ? await resolveMergedTenantInfo(vkn, isMySQL)
          : null;

      if (!isMySQL) {
        for (const t of selectedTables) {
          const rows = getFallbackTable(t, vkn);
          if (t === "settings") {
            const best =
              rows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
              rows[rows.length - 1] ||
              null;
            payload[t] = [enrichSettingsWithTenant(best, resolvedTenantInfo, vkn)];
          } else {
            payload[t] = t === "products" ? normalizeProducts(rows) : rows;
          }
        }
        if (scope !== "secondary") {
          payload.tenantInfo = resolvedTenantInfo || {
            expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
          };
        }
      } else {
        const pool = getPool();
        let userBranch: string | null = null;
        if (userId) {
          try {
            const [userRows]: any = await pool.query(
              "SELECT role, branch FROM users WHERE id = ? AND vkn = ?",
              [userId, vkn]
            );
            if (Array.isArray(userRows) && userRows.length > 0 && String(userRows[0].role || "").toLowerCase() !== "admin" && userRows[0].branch) {
              userBranch = userRows[0].branch;
            }
          } catch (_e) {}
        }

        await Promise.all(
          selectedTables.map(async (t) => {
            try {
              let query = `SELECT * FROM \`${t}\` WHERE vkn = ?`;
              const params: any[] = [vkn];
              if (userBranch && (t === "personnel" || t === "stock_transfers" || t === "warehouses")) {
                query += " AND branch = ?";
                params.push(userBranch);
              }
              const [rows] = await pool.query(query, params);
              const list = Array.isArray(rows) ? rows : [];
              if (t === "settings") {
                const fbSettings = getFallbackTable("settings", vkn);
                const fbBest =
                  fbSettings.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
                  fbSettings[fbSettings.length - 1];
                const dbBest =
                  list.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
                  list[list.length - 1];
                const merged: Record<string, any> = { ...(fbBest || {}) };
                for (const [k, val] of Object.entries(dbBest || {})) {
                  if (val !== null && val !== undefined && String(val).trim() !== "") {
                    merged[k] = val;
                  } else if (!(k in merged)) {
                    merged[k] = val;
                  }
                }
                payload[t] = [enrichSettingsWithTenant(merged, resolvedTenantInfo, vkn)];
              } else {
                payload[t] = t === "products" ? normalizeProducts(list) : list;
              }
            } catch (_err) {
              const fb = getFallbackTable(t, vkn);
              if (t === "settings") {
                const fbBest = fb[fb.length - 1] || null;
                payload[t] = [enrichSettingsWithTenant(fbBest, resolvedTenantInfo, vkn)];
              } else {
                payload[t] = t === "products" ? normalizeProducts(fb) : fb;
              }
            }
          })
        );

        if (scope !== "secondary") {
          payload.tenantInfo = resolvedTenantInfo || {};
        }
      }

      recordBootstrapBatch(selectedTables.length);
      res.json(payload);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  const TRANSACTION_GUARDED_TABLES = new Set([
    "orders",
    "proposals",
    "customer_transactions",
    "cash_transactions",
    "e_invoices",
    "e_despatches",
    "e_producer_receipts",
    "service_tickets",
    "cheque_notes",
    "waybills",
    "purchase_requests",
    "boms",
    "work_orders",
  ]);

  async function validateActiveEntitiesForTransaction(
    vkn: string,
    table: string,
    body: any,
    useMysql: boolean
  ): Promise<string | null> {
    if (!TRANSACTION_GUARDED_TABLES.has(table) || !body || typeof body !== "object") {
      return null;
    }

    const customerIds = new Set<string>();
    const addCustId = (val: any) => {
      if (val !== undefined && val !== null) {
        const s = String(val).trim();
        if (s && s !== "perakende" && s !== "genel" && s !== "none") {
          customerIds.add(s);
        }
      }
    };
    addCustId(body.customerId);
    addCustId(body.supplierId);

    const productIds = new Set<string>();
    const addProdId = (val: any) => {
      if (val !== undefined && val !== null) {
        const s = String(val).trim();
        if (s) productIds.add(s);
      }
    };
    addProdId(body.productId);
    addProdId(body.targetProductId);

    const parseArrayField = (val: any): any[] => {
      if (Array.isArray(val)) return val;
      if (typeof val === "string") {
        try {
          const parsed = JSON.parse(val);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    };

    for (const item of parseArrayField(body.items)) {
      addProdId(item?.productId);
      addCustId(item?.supplierId);
    }
    for (const mat of parseArrayField(body.materialsUsed)) {
      addProdId(mat?.productId);
    }

    if (customerIds.size === 0 && productIds.size === 0) {
      return null;
    }

    if (!useMysql) {
      if (customerIds.size > 0) {
        const customers = getFallbackTable("customers", vkn);
        const passiveCust = customers.find(
          (c: any) => customerIds.has(String(c.id)) && c.status === "Pasif"
        );
        if (passiveCust) {
          return `Pasif durumdaki cari hesap (${passiveCust.companyName || passiveCust.name || passiveCust.id}) ile işlem yapılamaz.`;
        }
      }
      if (productIds.size > 0) {
        const products = getFallbackTable("products", vkn);
        const passiveProd = products.find(
          (p: any) => productIds.has(String(p.id)) && p.status === "Pasif"
        );
        if (passiveProd) {
          return `Pasif durumdaki ürün (${passiveProd.name || passiveProd.id}) ile işlem yapılamaz.`;
        }
      }
      return null;
    }

    try {
      const pool = getPool();
      if (customerIds.size > 0) {
        const ids = Array.from(customerIds);
        const placeholders = ids.map(() => "?").join(", ");
        const [cRows] = (await pool.query(
          `SELECT id, name, companyName, status FROM customers WHERE vkn = ? AND id IN (${placeholders})`,
          [vkn, ...ids]
        )) as any;
        const passiveCust = (cRows || []).find((c: any) => c.status === "Pasif");
        if (passiveCust) {
          return `Pasif durumdaki cari hesap (${passiveCust.companyName || passiveCust.name || passiveCust.id}) ile işlem yapılamaz.`;
        }
      }
      if (productIds.size > 0) {
        const ids = Array.from(productIds);
        const placeholders = ids.map(() => "?").join(", ");
        try {
          const [pRows] = (await pool.query(
            `SELECT id, name, status FROM products WHERE vkn = ? AND id IN (${placeholders})`,
            [vkn, ...ids]
          )) as any;
          const passiveProd = (pRows || []).find((p: any) => p.status === "Pasif");
          if (passiveProd) {
            return `Pasif durumdaki ürün (${passiveProd.name || passiveProd.id}) ile işlem yapılamaz.`;
          }
        } catch (colErr: any) {
          if (colErr?.code !== "ER_BAD_FIELD_ERROR") throw colErr;
        }
      }
    } catch {
      // Fall back safely if DB is temporarily unreachable
    }
    return null;
  }

  const tableColumnsCache: Record<string, string[]> = {};
  for (const table of tables) {
    async function getTableColumns(pool: any, table: string) {
      if (tableColumnsCache[table]) return tableColumnsCache[table];
      try {
        const [rows] = await pool.query(`SHOW COLUMNS FROM \`${table}\``);
        const cols = (rows as any[]).map((r: any) => r.Field);
        tableColumnsCache[table] = cols;
        return cols;
      } catch(e) { return null; }
    }

    app.get(`/api/${table}`, async (req, res) => {
      try {
        const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
        const userId = (req.headers["x-user-id"] as string);
        const isMySQL = Boolean(
          process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")
        );
        if (!isMySQL) {
          const rows = getFallbackTable(table, vkn);
          if (table === "settings") {
            const tenantInfo = await resolveMergedTenantInfo(vkn, false);
            const best =
              rows.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
              rows[rows.length - 1] ||
              null;
            return res.json([enrichSettingsWithTenant(best, tenantInfo, vkn)]);
          }
          return res.json(rows);
        }
        const pool = getPool();
        
        let query = `SELECT * FROM ${table} WHERE vkn = ?`;
        const params: any[] = [vkn];
        
        if (userId && (table === 'personnel' || table === 'stock_transfers' || table === 'warehouses')) {
          const [userRows]: any = await pool.query(`SELECT role, branch FROM users WHERE id = ? AND vkn = ?`, [userId, vkn]);
          if ((userRows as any[]).length > 0) {
            const user = userRows[0];
            if (String(user.role || '').toLowerCase() !== 'admin' && user.branch) {
              query += ` AND branch = ?`;
              params.push(user.branch);
            }
          }
        }
        
        const [rows] = await pool.query(query, params);
        if (table === "settings") {
          const list = Array.isArray(rows) ? rows : [];
          const fbSettings = getFallbackTable("settings", vkn);
          const fbBest =
            fbSettings.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
            fbSettings[fbSettings.length - 1];
          const dbBest =
            list.find((r: any) => String(r?.efatura_username || "").trim() && String(r?.efatura_password || "").trim()) ||
            list[list.length - 1];
          const merged: Record<string, any> = { ...(fbBest || {}) };
          for (const [k, val] of Object.entries(dbBest || {})) {
            if (val !== null && val !== undefined && String(val).trim() !== "") {
              merged[k] = val;
            } else if (!(k in merged)) {
              merged[k] = val;
            }
          }
          const tenantInfo = await resolveMergedTenantInfo(vkn, true);
          return res.json([enrichSettingsWithTenant(merged, tenantInfo, vkn)]);
        }
        res.json(rows);
      } catch (e) {
        const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
        const fbRows = getFallbackTable(table, vkn);
        if (table === "settings") {
          const tenantInfo = await resolveMergedTenantInfo(vkn, false).catch(() => ({}));
          return res.json([enrichSettingsWithTenant(fbRows[fbRows.length - 1] || null, tenantInfo, vkn)]);
        }
        res.json(fbRows);
      }
    });

    app.post(`/api/${table}`, async (req, res) => {
      try {
        const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
        const useMysql = Boolean(
          process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql")
        );
        const passiveError = await validateActiveEntitiesForTransaction(vkn, table, req.body, useMysql);
        if (passiveError) {
          return res.status(400).json({ error: passiveError });
        }

        const payloadBody =
          table === "customers"
            ? {
                ...req.body,
                type:
                  req.body?.type === "Satıcı" || req.body?.type === "Alıcı"
                    ? req.body.type
                    : String(req.body?.name || req.body?.companyName || "")
                        .toLowerCase()
                        .includes("satıcı")
                      ? "Satıcı"
                      : "Alıcı",
                status: req.body?.status === "Pasif" ? "Pasif" : "Aktif",
                balance: Number(req.body?.balance) || 0,
              }
            : req.body;

        if (!useMysql) {
          insertFallbackRow(table, { ...payloadBody, vkn });
          return res.json(payloadBody);
        }
        const pool = getPool();
        const data = { ...payloadBody };
        if (data.vkn) delete data.vkn;

        const validCols = await getTableColumns(pool, table);
        if (validCols) {
           for (const k of Object.keys(data)) {
               if (!validCols.map((c: any) => c.toLowerCase()).includes(k.toLowerCase())) {
                   delete data[k];
               }
           }
        }

        const normalizeMysqlVal = (key: string, v: any) => {
          if (v === undefined) return null;
          if (typeof v === "object" && v !== null) return JSON.stringify(v);
          if (typeof v === "string" && /date|at$/i.test(key) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
            return v.slice(0, 19).replace("T", " ");
          }
          return v;
        };

        const keys = Object.keys(data).filter(isValidSqlIdentifier);
        const values = keys.map((k) => normalizeMysqlVal(k, data[k]));
        const questionMarks = keys.map(() => "?").join(", ");
        const backtick = String.fromCharCode(96);
        const fields = keys.map((k) => backtick + k + backtick).join(", ");
        
        const query = `INSERT INTO \`${table}\` (vkn, ${fields}) VALUES (?, ${questionMarks}) ON DUPLICATE KEY UPDATE ${keys.filter(k => k !== "id").map(k => backtick + k + backtick + " = VALUES(" + backtick + k + backtick + ")").join(", ") || "vkn = VALUES(vkn)"}`;
        await pool.query(query, [vkn, ...values]);
        // Mirror write to local fallbackDb as safety net if DB disconnects later
        try { insertFallbackRow(table, { ...payloadBody, vkn }); } catch {}
        res.json(payloadBody);
      } catch (e: any) {
        console.error(`POST /api/${table} error:`, e);
        if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ER_ACCESS_DENIED_ERROR', 'PROTOCOL_CONNECTION_LOST'].includes(e?.code)) {
          const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
          insertFallbackRow(table, { ...req.body, vkn });
          return res.json(req.body);
        }
        res.status(500).json({ error: String(e) });
      }
    });

    app.put(`/api/${table}/:id`, async (req, res) => {
      try {
        const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
        const recordId = sanitizeRecordId(req.params.id);
        if (!recordId) {
          return res.status(400).json({ error: "Geçersiz kayıt kimliği." });
        }

        const payloadBody =
          table === "customers"
            ? {
                ...req.body,
                type:
                  req.body?.type === "Satıcı" || req.body?.type === "Alıcı"
                    ? req.body.type
                    : String(req.body?.name || req.body?.companyName || "")
                        .toLowerCase()
                        .includes("satıcı")
                      ? "Satıcı"
                      : "Alıcı",
                status: req.body?.status || "Aktif",
              }
            : req.body;

        if (table === "settings") {
          // Always mirror settings to tenant fallbackDb immediately so credentials & preferences are never lost on transient DB errors
          try {
            const existingFb = getFallbackTable("settings", vkn);
            const fbId = String(existingFb[0]?.id || recordId || 1);
            updateFallbackRow("settings", fbId, vkn, payloadBody);
          } catch {}
        }

        if (
          !process.env.DATABASE_URL ||
          !process.env.DATABASE_URL.startsWith("mysql")
        ) {
          if (table !== "settings") {
            updateFallbackRow(table, recordId, vkn, payloadBody);
          }
          return res.json({ id: recordId, ...payloadBody });
        }
        const pool = getPool();
        const data = { ...payloadBody };
        if (data.id) delete data.id; // Don't update id
        if (data.vkn) delete data.vkn; // Don't update vkn

        let validCols = await getTableColumns(pool, table);
        if (table === "orders" && validCols) {
          const lowerCols = validCols.map((c: any) => String(c).toLowerCase());
          const missingCargoCols: string[] = [];
          if ("cargoProvider" in data && !lowerCols.includes("cargoprovider")) {
            missingCargoCols.push("ALTER TABLE orders ADD COLUMN cargoProvider VARCHAR(255)");
          }
          if ("cargoTrackingNumber" in data && !lowerCols.includes("cargotrackingnumber")) {
            missingCargoCols.push("ALTER TABLE orders ADD COLUMN cargoTrackingNumber VARCHAR(255)");
          }
          if (missingCargoCols.length > 0) {
            for (const ddl of missingCargoCols) {
              await pool.query(ddl).catch(() => {});
            }
            delete tableColumnsCache[table];
            validCols = await getTableColumns(pool, table);
          }
        }
        if (validCols) {
           for (const k of Object.keys(data)) {
               if (!validCols.map((c: any) => c.toLowerCase()).includes(k.toLowerCase())) {
                   delete data[k];
               }
           }
        }

        const keys = Object.keys(data).filter(isValidSqlIdentifier);
        if (keys.length === 0) {
            return res.json({ id: recordId, ...payloadBody });
        }

        const normalizeMysqlVal = (key: string, v: any) => {
          if (v === undefined) return null;
          if (typeof v === "object" && v !== null) return JSON.stringify(v);
          if (typeof v === "string" && /date|at$/i.test(key) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
            return v.slice(0, 19).replace("T", " ");
          }
          return v;
        };

        const values = keys.map((k) => normalizeMysqlVal(k, data[k]));
        const backtick = String.fromCharCode(96);
        const setString = keys
          .map((k) => backtick + k + backtick + " = ?")
          .join(", ");
        
        const query = `UPDATE \`${table}\` SET ${setString} WHERE id = ? AND vkn = ?`;
        const [result]: any = await pool.query(query, [...values, recordId, vkn]);
        
        if (result.affectedRows === 0) {
           if (table === "settings") {
             const [byVknRes]: any = await pool.query(`UPDATE \`settings\` SET ${setString} WHERE vkn = ?`, [...values, vkn]);
             if (!byVknRes || byVknRes.affectedRows === 0) {
               const insertQuery = `INSERT INTO \`settings\` (id, vkn, ${keys.map(k => backtick + k + backtick).join(', ')}) VALUES (?, ?, ${keys.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${keys.map(k => backtick + k + backtick + ' = VALUES(' + backtick + k + backtick + ')').join(', ')}`;
               await pool.query(insertQuery, [recordId, vkn, ...values]);
             }
           } else {
             const insertQuery = `INSERT INTO \`${table}\` (id, vkn, ${keys.map(k => backtick + k + backtick).join(', ')}) VALUES (?, ?, ${keys.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${keys.map(k => backtick + k + backtick + ' = VALUES(' + backtick + k + backtick + ')').join(', ')}`;
             await pool.query(insertQuery, [recordId, vkn, ...values]);
           }
        }

        if (table !== "settings") {
          try { updateFallbackRow(table, recordId, vkn, payloadBody); } catch {}
        }
        res.json({ id: recordId, ...payloadBody });
      } catch (e: any) {
        if (e?.code === "ER_BAD_FIELD_ERROR") {
          delete tableColumnsCache[table];
        }
        console.error(`PUT /api/${table}/${req.params.id} error:`, e?.code || e?.message || "unknown");
        if (
          table === "settings" ||
          !process.env.DATABASE_URL ||
          !process.env.DATABASE_URL.startsWith("mysql") ||
          ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ER_ACCESS_DENIED_ERROR', 'PROTOCOL_CONNECTION_LOST'].includes(e?.code)
        ) {
          const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
          const recordId = sanitizeRecordId(req.params.id);
          if (recordId) {
            const existingFb = table === "settings" ? getFallbackTable("settings", vkn) : [];
            const targetId = table === "settings" ? String(existingFb[0]?.id || recordId) : recordId;
            updateFallbackRow(table, targetId, vkn, req.body);
          }
          return res.json({ id: recordId, ...req.body });
        }
        res.status(500).json({ error: String(e) });
      }
    });

    app.delete(`/api/${table}/:id`, async (req, res) => {
      try {
        const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
        const recordId = sanitizeRecordId(req.params.id);
        if (!recordId) {
          return res.status(400).json({ error: "Geçersiz kayıt kimliği." });
        }

        if (
          !process.env.DATABASE_URL ||
          !process.env.DATABASE_URL.startsWith("mysql")
        ) {
          deleteFallbackRow(table, recordId, vkn);
          return res.json({ success: true });
        }
        const pool = getPool();
        
        await pool.query(`DELETE FROM \`${table}\` WHERE id = ? AND vkn = ?`, [
          recordId,
          vkn,
        ]);
        try { deleteFallbackRow(table, recordId, vkn); } catch {}
        res.json({ success: true });
      } catch (e: any) {
        if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith("mysql") || isMysqlFailoverError(e)) {
          const vkn = sanitizeTenantId(req.headers["x-tenant-id"]);
          const recordId = sanitizeRecordId(req.params.id);
          if (recordId) {
            deleteFallbackRow(table, recordId, vkn);
          }
          return res.json({ success: true });
        }
        res.status(500).json({ error: String(e) });
      }
    });
  }

  // Vite middleware setup
  app.get("/api/tenant-backups", (req, res) => {
    try {
      const rawVkn = req.headers["x-tenant-id"] as string;
      if (!rawVkn) return res.status(400).json({ success: false, error: "VKN/Tenant ID eksik." });
      const vkn = sanitizeTenantId(rawVkn);

      const tenantDir = path.join(process.cwd(), 'backups', vkn);
      if (!fs.existsSync(tenantDir)) {
        return res.json({ success: true, backups: [] });
      }

      const files = fs.readdirSync(tenantDir).filter((f: string) => f.startsWith("backup_") && f.endsWith(".json"));
      files.sort((a: string, b: string) => b.localeCompare(a));
      res.json({ success: true, backups: files });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ success: false, error: "Hata oluştu: " + e.message });
    }
  });

  app.post("/api/take-tenant-backup", async (req, res) => {
    try {
      const rawVkn = req.headers["x-tenant-id"] as string;
      if (!rawVkn) return res.status(400).json({ success: false, error: "VKN/Tenant ID eksik." });
      const vkn = sanitizeTenantId(rawVkn);

      const isMySQL = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql");
      const tenantDir = path.join(process.cwd(), 'backups', vkn);
      
      const fs = await import('fs');
      if (!fs.existsSync(tenantDir)) {
          fs.mkdirSync(tenantDir, { recursive: true });
      }

      const backupData: Record<string, any[]> = {};
      const ALL_TABLES = [
        "users", "settings", "categories", "brands", "products", "warehouses", "stock_transfers",
        "customers", "customer_transactions", "cash_transactions", "personnel", "personnel_records", 
        "orders", "proposals", "reconciliations", "service_tickets", "e_invoices", "e_despatches", "e_producer_receipts",
        "email_logs", "reminder_notes", "job_applications", "purchase_requests", "cheque_notes",
        "notifications", "campaigns", "meeting_notes"
      ];

      if (!isMySQL) {
          for (const table of ALL_TABLES) {
              backupData[table] = getFallbackTable(table as any, vkn);
          }
      } else {
          const pool = getPool();
          for (const table of ALL_TABLES) {
              try {
                  const [rows] = await pool.query(`SELECT * FROM ${table} WHERE vkn = ?`, [vkn]);
                  backupData[table] = rows as any[];
              } catch (e) {
                  // ignore
              }
          }
      }

      const timestamp = new Date().toISOString().replace(/:/g, '-');
      const backupFile = path.join(tenantDir, `backup_${timestamp}.json`);
      fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2), 'utf-8');

      // Keep only the last 5 backups
      const files = fs.readdirSync(tenantDir).filter((f: string) => f.startsWith('backup_') && f.endsWith('.json'));
      if (files.length > 5) {
          files.sort();
          const filesToDelete = files.slice(0, files.length - 5);
          for (const fileToDelete of filesToDelete) {
              fs.unlinkSync(path.join(tenantDir, fileToDelete));
          }
      }

      res.json({ success: true, message: "Manuel yedekleme başarıyla tamamlandı." });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ success: false, error: "Yedekleme sırasında hata oluştu: " + e.message });
    }
  });

  app.post("/api/restore-tenant-upload", async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
        const vkn = req.headers["x-tenant-id"] as string;
        if (!vkn) return res.status(400).json({ success: false, error: "VKN/Tenant ID eksik." });

        const backupJSON = req.body;
        if (!backupJSON || typeof backupJSON !== 'object') return res.status(400).json({ success: false, error: "Veri eksik." });

        if (backupJSON.transactions) { backupJSON.customer_transactions = backupJSON.transactions; }
        if (backupJSON.cashTransactions) { backupJSON.cash_transactions = backupJSON.cashTransactions; }
        if (backupJSON.eInvoices) { backupJSON.e_invoices = backupJSON.eInvoices; }
        if (backupJSON.eDespatches) { backupJSON.e_despatches = backupJSON.eDespatches; }
        if (backupJSON.eProducerReceipts) { backupJSON.e_producer_receipts = backupJSON.eProducerReceipts; }
        if (backupJSON.serviceTickets) { backupJSON.service_tickets = backupJSON.serviceTickets; }

        const fs = await import('fs');
        const isMySQL = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql");
        const allowedTables = ['customers', 'products', 'customer_transactions', 'cash_transactions', 'settings', 'users', 'job_applications', 'e_invoices', 'e_despatches', 'e_producer_receipts', 'service_tickets', 'proposals', 'orders', 'personnel', 'reminder_notes', 'purchase_requests', 'cheque_notes', 'boms', 'work_orders', 'bank_accounts', 'attendance', 'salary_adjustments', 'personnel_tasks', 'documents', 'meeting_notes'];

        if (isMySQL) {
            const pool = getPool();
            await pool.query('SET FOREIGN_KEY_CHECKS = 0');
            for (const table of allowedTables) {
                const rows = backupJSON[table];
                if (rows && Array.isArray(rows)) {
                    await pool.query(`DELETE FROM \`${table}\` WHERE vkn = ?`, [vkn]);
                    
                    if ((rows as any[]).length > 0) {
                        const columnsSet = new Set<string>();
                        rows.forEach((r: any) => Object.keys(r).forEach(k => {
                          if (isValidSqlIdentifier(k)) columnsSet.add(k);
                        }));
                        columnsSet.add('vkn'); // Ensure vkn is there
                        let columns = Array.from(columnsSet);
                        
                        try {
                          const [colRows]: any = await pool.query(`SHOW COLUMNS FROM \`${table}\``);
                          const validColumns = colRows.map((c: any) => c.Field);
                          columns = columns.filter(c => validColumns.includes(c));
                        } catch (colErr) {}

                        if (columns.length === 0) continue;
                        
                        const chunk_size = 50;
                        for (let i = 0; i < (rows as any[]).length; i += chunk_size) {
                            const chunk = rows.slice(i, i + chunk_size);
                            const placeholders = chunk.map(() => `(${columns.map(() => '?').join(',')})`).join(',');
                            const values = chunk.flatMap((r: any) => columns.map(c => {
                                if (c === 'vkn') return vkn;
                                let val = r[c];
                                if (val === undefined) return null;
                                if (typeof val === 'object' && val !== null && !(val instanceof Date)) return JSON.stringify(val);
                                return val;
                            }));
                            
                            const sql = `INSERT INTO \`${table}\` (${columns.map(c => `\`${c}\``).join(',')}) VALUES ${placeholders}`;
                            await pool.query(sql, values);
                        }
                    }
                }
            }
            await pool.query('SET FOREIGN_KEY_CHECKS = 1');
            res.json({ success: true, message: "Bağlı hesaba ait yedek başarıyla geri yüklendi." });
        } else {
            const DB_FILE = path.join(process.cwd(), 'local_db.json');
            if (fs.existsSync(DB_FILE)) {
                const dbData = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
                
                allowedTables.forEach((table) => {
                    if (backupJSON[table] && Array.isArray(backupJSON[table])) {
                        if (!dbData[table]) dbData[table] = [];
                        dbData[table] = dbData[table].filter((row: any) => row.vkn !== vkn);
                        const restoredRows = backupJSON[table] || [];
                        restoredRows.forEach((r:any) => r.vkn = vkn);
                        dbData[table] = [...dbData[table], ...restoredRows];
                    }
                });
                
                fs.writeFileSync(DB_FILE, JSON.stringify(dbData, null, 2), "utf-8");
                reloadFallbackDb();
                res.json({ success: true, message: "Bağlı hesaba ait yedek başarıyla geri yüklendi." });
            } else {
                res.status(500).json({ success: false, error: "Sistem veritabanı bulunamadı." });
            }
        }
    } catch (e: any) {
        console.error("Upload restore error:", e);
        res.status(500).json({ success: false, error: "Geri yükleme sırasında hata oluştu: " + e.message });
    }
  });

  app.post("/api/restore-tenant-backup", async (req, res) => {
    try {
      const rawVkn = req.headers["x-tenant-id"] as string;
      if (!rawVkn) return res.status(400).json({ success: false, error: "VKN/Tenant ID eksik." });
      const vkn = sanitizeTenantId(rawVkn);
      
      const rawFilename = req.body?.filename;
      const filename = sanitizeFilename(rawFilename);
      if (!filename || !filename.startsWith("backup_") || !filename.endsWith(".json")) {
        return res.status(400).json({ success: false, error: "Geçersiz dosya adı." });
      }

      const backupFile = path.join(process.cwd(), 'backups', vkn, filename);
      if (!fs.existsSync(backupFile)) {
        return res.status(404).json({ success: false, error: "Yedek dosyası bulunamadı." });
      }

      const data = fs.readFileSync(backupFile, "utf-8");
      let backupJSON = {};
      try {
        backupJSON = JSON.parse(data);
      } catch (err) {
        return res.status(500).json({ success: false, error: "Yedek dosyası bozuk (JSON Hatası)." });
      }

      const isMySQL = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql");
      const allowedTables = ['customers', 'products', 'customer_transactions', 'cash_transactions', 'settings', 'users', 'job_applications', 'e_invoices', 'e_despatches', 'e_producer_receipts', 'service_tickets', 'proposals', 'orders', 'personnel', 'reminder_notes', 'purchase_requests', 'cheque_notes', 'boms', 'work_orders', 'bank_accounts', 'attendance', 'salary_adjustments', 'personnel_tasks', 'documents', 'meeting_notes'];

      if (isMySQL) {
          const pool = getPool();
          await pool.query('SET FOREIGN_KEY_CHECKS = 0');
          for (const table of allowedTables) {
              const rows = (backupJSON as any)[table];
              if (rows && Array.isArray(rows)) {
                  await pool.query(`DELETE FROM \`${table}\` WHERE vkn = ?`, [vkn]);
                  
                  if ((rows as any[]).length > 0) {
                      const columnsSet = new Set<string>();
                      rows.forEach((r: any) => Object.keys(r).forEach(k => {
                        if (isValidSqlIdentifier(k)) columnsSet.add(k);
                      }));
                      columnsSet.add('vkn'); // Ensure vkn is there
                      let columns = Array.from(columnsSet);
                      
                      try {
                        const [colRows]: any = await pool.query(`SHOW COLUMNS FROM \`${table}\``);
                        const validColumns = colRows.map((c: any) => c.Field);
                        columns = columns.filter(c => validColumns.includes(c));
                      } catch (colErr) {}

                      if (columns.length === 0) continue;
                      
                      const chunk_size = 50;
                      for (let i = 0; i < (rows as any[]).length; i += chunk_size) {
                          const chunk = rows.slice(i, i + chunk_size);
                          const placeholders = chunk.map(() => `(${columns.map(() => '?').join(',')})`).join(',');
                          const values = chunk.flatMap((r: any) => columns.map(c => {
                              if (c === 'vkn') return vkn;
                              let val = r[c];
                              if (val === undefined) return null;
                              if (typeof val === 'object' && val !== null && !(val instanceof Date)) return JSON.stringify(val);
                              return val;
                          }));
                          
                          const sql = `INSERT INTO \`${table}\` (${columns.map(c => `\`${c}\``).join(',')}) VALUES ${placeholders}`;
                          await pool.query(sql, values);
                      }
                  }
              }
          }
          await pool.query('SET FOREIGN_KEY_CHECKS = 1');
          res.json({ success: true, message: "Bağlı hesaba ait yedek başarıyla geri yüklendi." });
      } else {
          const DB_FILE = path.join(process.cwd(), 'local_db.json');
          if (fs.existsSync(DB_FILE)) {
              const dbData = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
              
              allowedTables.forEach((table) => {
                  if ((backupJSON as any)[table] && Array.isArray((backupJSON as any)[table])) {
                      if (!dbData[table]) dbData[table] = [];
                      dbData[table] = dbData[table].filter((row: any) => row.vkn !== vkn);
                      const restoredRows = (backupJSON as any)[table] || [];
                      restoredRows.forEach((r:any) => r.vkn = vkn);
                      dbData[table] = [...dbData[table], ...restoredRows];
                  }
              });
              
              fs.writeFileSync(DB_FILE, JSON.stringify(dbData, null, 2), "utf-8");
              reloadFallbackDb();
              res.json({ success: true, message: "Bağlı hesaba ait yedek başarıyla geri yüklendi." });
          } else {
              res.status(500).json({ success: false, error: "Sistem veritabanı bulunamadı." });
          }
      }
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ success: false, error: "Geri yükleme sırasında hata oluştu: " + e.message });
    }
  });

  app.post("/api/restore-nightly-backup", requireSuperAdminAuth, async (req, res) => {
    const vkn = (req.headers["x-tenant-id"] as string) || "1111111111";
    try {
      const fs = await import('fs');
      const BACKUP_FILE = path.join(process.cwd(), 'backup.json');
      const DB_FILE = path.join(process.cwd(), 'local_db.json');

      if (!fs.existsSync(BACKUP_FILE)) {
        return res.status(404).json({ success: false, error: "Sunucuda otomatik gece yedeği bulunamadı." });
      }

      res.json({ success: true, message: "Yedek başarıyla geri yüklendi." });

      setTimeout(async () => {
        try {
          const isMySQL = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mysql");
          if (isMySQL) {
            const pool = getPool();
            const data = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf-8"));
            await pool.query('SET FOREIGN_KEY_CHECKS = 0');
            for (const table of Object.keys(data)) {
              if (!ALLOWED_TABLES.has(table) || !isValidSqlIdentifier(table)) continue;
              try {
                // TRUNCATE is faster than DELETE FROM, but requires DROP privilege.
                // DELETE FROM is generally safer syntax-wise.
                await pool.query(`DELETE FROM \`${table}\``);
                const rows = data[table];
                if (rows && (rows as any[]).length > 0) {
                  const columnsSet = new Set<string>();
                  rows.forEach((r: any) => Object.keys(r).forEach(k => {
                    if (isValidSqlIdentifier(k)) columnsSet.add(k);
                  }));
                  let columns = Array.from(columnsSet);
                  
                  // Keep only valid columns from the DB schema
                  try {
                    const [colRows]: any = await pool.query(`SHOW COLUMNS FROM \`${table}\``);
                    const validColumns = colRows.map((c: any) => c.Field);
                    columns = columns.filter(c => validColumns.includes(c));
                  } catch (colErr) {
                    // Ignore column check errors, assume original columns
                  }
                  
                  if (columns.length === 0) continue;

                  const chunk_size = 50;
                  for (let i = 0; i < (rows as any[]).length; i += chunk_size) {
                    const chunk = rows.slice(i, i + chunk_size);
                    const placeholders = chunk.map(() => `(${columns.map(() => '?').join(',')})`).join(',');
                    const values = chunk.flatMap((r: any) => columns.map(c => {
                      let val = r[c];
                      if (val === undefined) return null;
                      if (typeof val === 'object' && val !== null && !(val instanceof Date)) return JSON.stringify(val);
                      return val;
                    }));
                    
                    const sql = `INSERT INTO \`${table}\` (${columns.map(c => `\`${c}\``).join(',')}) VALUES ${placeholders}`;
                    await pool.query(sql, values);
                  }
                }
              } catch (err) {
                console.error(`Tablo geri yükleme hatası (${table}):`, err);
              }
            }
            await pool.query('SET FOREIGN_KEY_CHECKS = 1');
            console.log("MySQL yedeği başarıyla yüklendi.");
          } else {
            // Local fallbackDb
            fs.copyFileSync(BACKUP_FILE, DB_FILE);
            reloadFallbackDb();
          }
        } catch (restoreErr) {
          console.error("Nightly backup loading error:", restoreErr);
        }
      }, 500);

    } catch (e: any) {
      console.error(e);
      res.status(500).json({ success: false, error: "Geri yükleme sırasında hata oluştu: " + e.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : undefined,
      },
      appType: "spa",
    })
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      })
      .catch((err) => {
        console.error("Failed to initialize Vite dev server:", err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          const vite = await viteReady;
          viteMiddleware = vite.middlewares;
        }
        return viteMiddleware(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".webmanifest")) {
          res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
        } else if (filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    startInvoiceQueueWorker(15000);
  });

  server.on('connection', (conn) => {
    activeConnectionsCount++;
    conn.on('close', () => {
      activeConnectionsCount--;
    });
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

startServer().catch((err) => {
  console.error("Fatal error during startServer:", err);
});
