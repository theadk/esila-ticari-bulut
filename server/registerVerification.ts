import crypto from "crypto";
import { getPool, isMysqlConnected, isMysqlFailoverError } from "./db.js";
import {
  getFallbackTable,
  insertFallbackRow,
  updateFallbackRow,
  deleteFallbackRow,
} from "./fallbackDb.js";

export interface OtpRecord {
  id?: string;
  email: string;
  vkn: string;
  codeSalt: string;
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  lastSentAt: number;
  attempts: number;
  maxAttempts: number;
  consumedAt?: number | null;
}

interface RateLimitBucket {
  timestamps: number[];
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_PER_EMAIL = 5;
const RATE_LIMIT_MAX_PER_IP = 15;

// Warm in-memory cache backed by persistent DB (MySQL or fallbackDb)
const otpStore = new Map<string, OtpRecord>();
const emailRateBuckets = new Map<string, RateLimitBucket>();
const ipRateBuckets = new Map<string, RateLimitBucket>();

let otpTableEnsured = false;

export function normalizeRegistrationEmail(email: string): string {
  return String(email || "")
    .trim()
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/\u0307/g, "");
}

function hashOtpWithSalt(email: string, code: string, salt: string): string {
  return crypto
    .createHash("sha256")
    .update(`${salt}:${normalizeRegistrationEmail(email)}:${String(code).replace(/\D/g, "")}`)
    .digest("hex");
}

function pruneExpiredRecords(now: number) {
  for (const [key, record] of otpStore.entries()) {
    if (record.expiresAt <= now || record.consumedAt) {
      otpStore.delete(key);
    }
  }
  for (const [key, bucket] of emailRateBuckets.entries()) {
    const fresh = bucket.timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) emailRateBuckets.delete(key);
    else bucket.timestamps = fresh;
  }
  for (const [key, bucket] of ipRateBuckets.entries()) {
    const fresh = bucket.timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) ipRateBuckets.delete(key);
    else bucket.timestamps = fresh;
  }
}

async function ensureOtpTableMysql(): Promise<void> {
  if (otpTableEnsured || !isMysqlConnected()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS registration_otps (
        email VARCHAR(255) PRIMARY KEY,
        vkn VARCHAR(50),
        codeSalt VARCHAR(64) NOT NULL,
        codeHash VARCHAR(128) NOT NULL,
        expiresAt BIGINT NOT NULL,
        createdAt BIGINT NOT NULL,
        lastSentAt BIGINT NOT NULL,
        attempts INT DEFAULT 0,
        maxAttempts INT DEFAULT 5,
        consumedAt BIGINT NULL,
        INDEX idx_reg_otp_expires (expiresAt)
      )
    `);
    otpTableEnsured = true;
  } catch (err) {
    if (!isMysqlFailoverError(err)) {
      console.warn("[registration_otps] ensureTable warning:", err);
    }
  }
}

async function loadOtpRecord(email: string): Promise<OtpRecord | null> {
  const norm = normalizeRegistrationEmail(email);

  if (isMysqlConnected()) {
    try {
      await ensureOtpTableMysql();
      const pool = getPool();
      const [rows]: any = await pool.query(
        "SELECT email, vkn, codeSalt, codeHash, expiresAt, createdAt, lastSentAt, attempts, maxAttempts, consumedAt FROM registration_otps WHERE email = ? LIMIT 1",
        [norm]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const r = rows[0];
        const rec: OtpRecord = {
          id: norm,
          email: String(r.email),
          vkn: String(r.vkn || ""),
          codeSalt: String(r.codeSalt || ""),
          codeHash: String(r.codeHash || ""),
          expiresAt: Number(r.expiresAt || 0),
          createdAt: Number(r.createdAt || 0),
          lastSentAt: Number(r.lastSentAt || 0),
          attempts: Number(r.attempts || 0),
          maxAttempts: Number(r.maxAttempts || OTP_MAX_ATTEMPTS),
          consumedAt: r.consumedAt ? Number(r.consumedAt) : null,
        };
        otpStore.set(norm, rec);
        return rec;
      }
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.warn("[registration_otps] MySQL read fallback:", err);
      }
    }
  }

  // Check fallbackDb (survives dev/container restarts when MySQL is offline)
  try {
    const fbRows = getFallbackTable("registration_otps") || [];
    const found = fbRows.find(
      (r: any) => normalizeRegistrationEmail(r?.email || r?.id || "") === norm
    );
    if (found) {
      const rec: OtpRecord = {
        id: norm,
        email: norm,
        vkn: String(found.vkn || ""),
        codeSalt: String(found.codeSalt || ""),
        codeHash: String(found.codeHash || ""),
        expiresAt: Number(found.expiresAt || 0),
        createdAt: Number(found.createdAt || 0),
        lastSentAt: Number(found.lastSentAt || 0),
        attempts: Number(found.attempts || 0),
        maxAttempts: Number(found.maxAttempts || OTP_MAX_ATTEMPTS),
        consumedAt: found.consumedAt ? Number(found.consumedAt) : null,
      };
      otpStore.set(norm, rec);
      return rec;
    }
  } catch {
    // ignore fallback read errors
  }

  return otpStore.get(norm) || null;
}

async function saveOtpRecord(record: OtpRecord): Promise<void> {
  const norm = normalizeRegistrationEmail(record.email);
  const cleanRec: OtpRecord = { ...record, id: norm, email: norm };
  otpStore.set(norm, cleanRec);

  if (isMysqlConnected()) {
    try {
      await ensureOtpTableMysql();
      const pool = getPool();
      await pool.query(
        `INSERT INTO registration_otps
          (email, vkn, codeSalt, codeHash, expiresAt, createdAt, lastSentAt, attempts, maxAttempts, consumedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
          vkn = VALUES(vkn),
          codeSalt = VALUES(codeSalt),
          codeHash = VALUES(codeHash),
          expiresAt = VALUES(expiresAt),
          createdAt = VALUES(createdAt),
          lastSentAt = VALUES(lastSentAt),
          attempts = VALUES(attempts),
          maxAttempts = VALUES(maxAttempts),
          consumedAt = VALUES(consumedAt)`,
        [
          cleanRec.email,
          cleanRec.vkn,
          cleanRec.codeSalt,
          cleanRec.codeHash,
          cleanRec.expiresAt,
          cleanRec.createdAt,
          cleanRec.lastSentAt,
          cleanRec.attempts,
          cleanRec.maxAttempts,
          cleanRec.consumedAt ?? null,
        ]
      );
      return;
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.warn("[registration_otps] MySQL save fallback:", err);
      }
    }
  }

  try {
    const fbRows = getFallbackTable("registration_otps") || [];
    const exists = fbRows.find(
      (r: any) => normalizeRegistrationEmail(r?.email || r?.id || "") === norm
    );
    if (exists) {
      updateFallbackRow("registration_otps", exists.id || norm, "", cleanRec);
    } else {
      insertFallbackRow("registration_otps", cleanRec);
    }
  } catch (err) {
    console.warn("[registration_otps] fallback save warning:", err);
  }
}

async function deleteOtpRecord(email: string): Promise<void> {
  const norm = normalizeRegistrationEmail(email);
  otpStore.delete(norm);

  if (isMysqlConnected()) {
    try {
      await ensureOtpTableMysql();
      const pool = getPool();
      await pool.query("DELETE FROM registration_otps WHERE email = ?", [norm]);
    } catch (err) {
      if (!isMysqlFailoverError(err)) {
        console.warn("[registration_otps] MySQL delete warning:", err);
      }
    }
  }

  try {
    deleteFallbackRow("registration_otps", norm, "");
  } catch {
    // ignore
  }
}

export function escapeEmailHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function hashUserPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyUserPassword(plainPassword: string, storedHash: string): boolean {
  if (!plainPassword || !storedHash) return false;
  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const derived = crypto.scryptSync(plainPassword, salt, 64);
      const expected = Buffer.from(expectedHex, "hex");
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  // Backward-compatible constant-time comparison for pre-existing legacy rows
  const a = Buffer.from(plainPassword, "utf8");
  const b = Buffer.from(storedHash, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function createRegistrationOtp(
  rawEmail: string,
  vkn: string,
  clientIp: string
): Promise<
  | {
      ok: true;
      code: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
      retryAfterSeconds?: number;
    }
> {
  const now = Date.now();
  pruneExpiredRecords(now);

  const email = normalizeRegistrationEmail(rawEmail);
  const existing = await loadOtpRecord(email);
  if (
    existing &&
    !existing.consumedAt &&
    existing.expiresAt > now &&
    now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS
  ) {
    const waitSec = Math.max(
      1,
      Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000)
    );
    return {
      ok: false,
      statusCode: 429,
      error: `Yeni doğrulama kodu istemeden önce ${waitSec} saniye bekleyiniz.`,
      retryAfterSeconds: waitSec,
    };
  }

  const emailBucket = emailRateBuckets.get(email) || { timestamps: [] };
  emailBucket.timestamps = emailBucket.timestamps.filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (emailBucket.timestamps.length >= RATE_LIMIT_MAX_PER_EMAIL) {
    return {
      ok: false,
      statusCode: 429,
      error: "Bu e-posta adresine çok fazla doğrulama kodu gönderildi. Lütfen 15 dakika sonra tekrar deneyin.",
    };
  }

  const ipKey = String(clientIp || "unknown").slice(0, 64);
  const ipBucket = ipRateBuckets.get(ipKey) || { timestamps: [] };
  ipBucket.timestamps = ipBucket.timestamps.filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (ipBucket.timestamps.length >= RATE_LIMIT_MAX_PER_IP) {
    return {
      ok: false,
      statusCode: 429,
      error: "Çok fazla doğrulama isteği gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.",
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeSalt = crypto.randomBytes(16).toString("hex");
  const codeHash = hashOtpWithSalt(email, code, codeSalt);

  await saveOtpRecord({
    email,
    vkn: String(vkn || "").trim(),
    codeSalt,
    codeHash,
    expiresAt: now + OTP_TTL_MS,
    createdAt: now,
    lastSentAt: now,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    consumedAt: null,
  });

  emailBucket.timestamps.push(now);
  emailRateBuckets.set(email, emailBucket);
  ipBucket.timestamps.push(now);
  ipRateBuckets.set(ipKey, ipBucket);

  return {
    ok: true,
    code,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export async function clearRegistrationOtp(rawEmail: string): Promise<void> {
  await deleteOtpRecord(rawEmail);
}

export async function consumeRegistrationOtp(rawEmail: string): Promise<void> {
  await deleteOtpRecord(rawEmail);
}

export async function verifyRegistrationOtp(
  rawEmail: string,
  rawCode: string,
  options?: { consumeImmediately?: boolean }
): Promise<
  | { ok: true }
  | { ok: false; statusCode: number; error: string; remainingAttempts?: number }
> {
  const now = Date.now();
  pruneExpiredRecords(now);

  const email = normalizeRegistrationEmail(rawEmail);
  const cleanCode = String(rawCode || "").replace(/\D/g, "");

  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      statusCode: 400,
      error: "Lütfen e-posta adresinize gönderilen 6 haneli sayısal doğrulama kodunu eksiksiz giriniz.",
    };
  }

  const record = await loadOtpRecord(email);
  if (!record || record.consumedAt) {
    return {
      ok: false,
      statusCode: 400,
      error: "Doğrulama kodu bulunamadı veya süresi doldu. Lütfen yeni bir doğrulama kodu isteyiniz.",
    };
  }

  if (record.expiresAt <= now) {
    await deleteOtpRecord(email);
    return {
      ok: false,
      statusCode: 400,
      error: "Doğrulama kodunun süresi doldu. Lütfen yeni bir doğrulama kodu isteyiniz.",
    };
  }

  const candidateHash = hashOtpWithSalt(email, cleanCode, record.codeSalt);
  const expectedBuf = Buffer.from(record.codeHash, "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const isMatch =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!isMatch) {
    record.attempts += 1;
    const remaining = Math.max(0, record.maxAttempts - record.attempts);
    if (remaining === 0) {
      await deleteOtpRecord(email);
      return {
        ok: false,
        statusCode: 429,
        error: "Çok fazla hatalı kod girişi yapıldı. Güvenlik nedeniyle kod iptal edildi, lütfen yeni kod isteyiniz.",
        remainingAttempts: 0,
      };
    }
    await saveOtpRecord(record);
    return {
      ok: false,
      statusCode: 400,
      error: `Doğrulama kodu hatalı. Kalan deneme hakkınız: ${remaining}.`,
      remainingAttempts: remaining,
    };
  }

  if (options?.consumeImmediately !== false) {
    await deleteOtpRecord(email);
  }
  return { ok: true };
}

export function buildVerificationCodeEmailHtml(companyName: string, code: string): string {
  const safeName = escapeEmailHtml(companyName || "Değerli Kullanıcımız");
  const safeCode = escapeEmailHtml(code);

  return `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin-top: 0; margin-bottom: 12px;">
      Sayın ${safeName},
    </h2>
    <p style="margin-top: 0; margin-bottom: 18px; color: #334155; font-size: 14px;">
      Esila Ticari firma kaydınızı tamamlamak için aşağıdaki 6 haneli doğrulama kodunu kayıt ekranına giriniz:
    </p>
    <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 22px 16px; text-align: center; margin-bottom: 20px;">
      <div style="font-size: 12px; color: #047857; font-weight: 600; letter-spacing: 0.08em; margin-bottom: 8px;">
        E-POSTA DOĞRULAMA KODUNUZ
      </div>
      <div style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 10px; padding-left: 10px; color: #064e3b;">
        ${safeCode}
      </div>
    </div>
    <p style="margin-top: 0; margin-bottom: 10px; color: #475569; font-size: 13px;">
      Bu doğrulama kodu güvenliğiniz için <strong>10 dakika</strong> boyunca geçerlidir ve tek kullanımlıktır.
    </p>
    <p style="margin: 0; color: #64748b; font-size: 12px;">
      Bu işlemi siz başlatmadıysanız bu e-postayı güvenle dikkate almayabilirsiniz.
    </p>
  `;
}

export function buildInstantActivationEmailHtml(params: {
  companyName: string;
  vkn: string;
  email: string;
  plainPassword: string;
  packageName: string;
  isEsilaCustomer?: boolean;
  trialDays?: number;
  expirationDate?: string;
}): string {
  const safeName = escapeEmailHtml(params.companyName);
  const safeVkn = escapeEmailHtml(params.vkn);
  const safeEmail = escapeEmailHtml(params.email);
  const safePass = escapeEmailHtml(params.plainPassword);
  const safePkg = escapeEmailHtml(params.packageName || "Aylık");
  const isEsila = Boolean(params.isEsilaCustomer);
  const trialDays = params.trialDays || 14;
  const formattedExp = params.expirationDate
    ? escapeEmailHtml(
        new Date(params.expirationDate).toLocaleDateString("tr-TR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })
      )
    : "";

  const statusLabel = isEsila
    ? "Aktif (Esila Müşterisi)"
    : `Onay Bekliyor — ${trialDays} Günlük Deneme Hesabı`;
  const statusColor = isEsila ? "#059669" : "#d97706";

  const introHtml = isEsila
    ? `E-posta doğrulamanız başarıyla tamamlandı ve <strong>Esila Ticari</strong> hesabınız <strong>anında aktif edildi</strong>.`
    : `E-posta doğrulamanız başarıyla tamamlandı. Tam hesap aktivasyonunuz yönetici onayına alınmıştır; bu süre zarfında sistemi kesintisiz deneyebilmeniz için <strong>${trialDays} günlük deneme hesabınız</strong> açılmıştır${
        formattedExp ? ` (Geçerlilik: <strong>${formattedExp}</strong>)` : ""
      }.`;

  return `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin-top: 0; margin-bottom: 12px;">
      Hoş Geldiniz, ${safeName}!
    </h2>
    <p style="margin-top: 0; margin-bottom: 16px; color: #334155; font-size: 14px;">
      ${introHtml}
    </p>
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 42%;">Hesap Durumu</td>
          <td style="padding: 6px 0; color: ${statusColor}; font-weight: 700;">${statusLabel}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Seçilen Paket</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${safePkg}</td>
        </tr>
        ${
          formattedExp
            ? `<tr>
          <td style="padding: 6px 0; color: #64748b;">${isEsila ? "Lisans Bitiş Tarihi" : "Deneme Bitiş Tarihi"}</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${formattedExp}</td>
        </tr>`
            : ""
        }
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Kullanıcı Adı (VKN / TCKN)</td>
          <td style="padding: 6px 0; color: #0f172a; font-family: monospace; font-weight: 700;">${safeVkn}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">E-Posta ile Giriş</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${safeEmail}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Yönetici Şifreniz</td>
          <td style="padding: 6px 0; color: #0f172a; font-family: monospace; font-weight: 700;">${safePass}</td>
        </tr>
      </table>
    </div>
    <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; font-size: 13px; color: #065f46;">
      <strong>Ekli Sözleşmeler:</strong> <em>Kullanım Koşulları ve Hizmet Sözleşmesi</em> ile <em>Gizlilik Politikası</em> PDF belgeleri bu e-postanın ekinde tarafınıza iletilmiştir.
    </div>
    <p style="margin: 0; color: #475569; font-size: 13px;">
      Giriş yaptıktan sonra Ayarlar &gt; Kullanıcılar bölümünden şifrenizi dilediğiniz zaman değiştirebilirsiniz.
    </p>
  `;
}
