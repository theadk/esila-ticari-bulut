import crypto from "crypto";

export interface OtpRecord {
  email: string;
  vkn: string;
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  lastSentAt: number;
  attempts: number;
  maxAttempts: number;
}

interface RateLimitBucket {
  timestamps: number[];
}

// Per-process secret used only to HMAC-hash short-lived in-memory OTP codes
const OTP_HMAC_SECRET = crypto.randomBytes(32);

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_PER_EMAIL = 5;
const RATE_LIMIT_MAX_PER_IP = 15;

const otpStore = new Map<string, OtpRecord>();
const emailRateBuckets = new Map<string, RateLimitBucket>();
const ipRateBuckets = new Map<string, RateLimitBucket>();

function normalizeEmail(email: string): string {
  return String(email || "").trim().toLowerCase();
}

function hmacOtp(email: string, code: string): string {
  return crypto
    .createHmac("sha256", OTP_HMAC_SECRET)
    .update(`${normalizeEmail(email)}:${String(code).trim()}`)
    .digest("hex");
}

function pruneExpiredRecords(now: number) {
  for (const [key, record] of otpStore.entries()) {
    if (record.expiresAt <= now) {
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

export function createRegistrationOtp(
  rawEmail: string,
  vkn: string,
  clientIp: string
):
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
    } {
  const now = Date.now();
  pruneExpiredRecords(now);

  const email = normalizeEmail(rawEmail);
  const existing = otpStore.get(email);
  if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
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
  const codeHash = hmacOtp(email, code);

  otpStore.set(email, {
    email,
    vkn: String(vkn || "").trim(),
    codeHash,
    expiresAt: now + OTP_TTL_MS,
    createdAt: now,
    lastSentAt: now,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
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

export function clearRegistrationOtp(rawEmail: string): void {
  const email = normalizeEmail(rawEmail);
  otpStore.delete(email);
}

export function verifyRegistrationOtp(
  rawEmail: string,
  rawCode: string
):
  | { ok: true }
  | { ok: false; statusCode: number; error: string; remainingAttempts?: number } {
  const now = Date.now();
  pruneExpiredRecords(now);

  const email = normalizeEmail(rawEmail);
  const cleanCode = String(rawCode || "").replace(/\s+/g, "");

  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      statusCode: 400,
      error: "Lütfen e-posta adresinize gönderilen 6 haneli sayısal doğrulama kodunu eksiksiz giriniz.",
    };
  }

  const record = otpStore.get(email);
  if (!record) {
    return {
      ok: false,
      statusCode: 400,
      error: "Doğrulama kodu bulunamadı veya süresi doldu. Lütfen yeni bir doğrulama kodu isteyiniz.",
    };
  }

  if (record.expiresAt <= now) {
    otpStore.delete(email);
    return {
      ok: false,
      statusCode: 400,
      error: "Doğrulama kodunun süresi doldu. Lütfen yeni bir doğrulama kodu isteyiniz.",
    };
  }

  const candidateHash = hmacOtp(email, cleanCode);
  const expectedBuf = Buffer.from(record.codeHash, "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const isMatch =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!isMatch) {
    record.attempts += 1;
    const remaining = Math.max(0, record.maxAttempts - record.attempts);
    if (remaining === 0) {
      otpStore.delete(email);
      return {
        ok: false,
        statusCode: 429,
        error: "Çok fazla hatalı kod girişi yapıldı. Güvenlik nedeniyle kod iptal edildi, lütfen yeni kod isteyiniz.",
        remainingAttempts: 0,
      };
    }
    otpStore.set(email, record);
    return {
      ok: false,
      statusCode: 400,
      error: `Doğrulama kodu hatalı. Kalan deneme hakkınız: ${remaining}.`,
      remainingAttempts: remaining,
    };
  }

  // Single-use: consume OTP immediately on valid match
  otpStore.delete(email);
  return { ok: true };
}

export function buildVerificationCodeEmailHtml(companyName: string, code: string): string {
  const safeName = escapeEmailHtml(companyName || "Değerli Kullanıcımız");
  const safeCode = escapeEmailHtml(code);
  const spacedCode = safeCode.split("").join(" ");

  return `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin-top: 0; margin-bottom: 12px;">
      Sayın ${safeName},
    </h2>
    <p style="margin-top: 0; margin-bottom: 18px; color: #334155; font-size: 14px;">
      Esila Ticari firma kaydınızı tamamlamak ve hesabınızı <strong>anında aktif etmek</strong> için aşağıdaki 6 haneli doğrulama kodunu kayıt ekranına giriniz:
    </p>
    <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 22px 16px; text-align: center; margin-bottom: 20px;">
      <div style="font-size: 12px; color: #047857; font-weight: 600; letter-spacing: 0.08em; margin-bottom: 8px;">
        E-POSTA DOĞRULAMA KODUNUZ
      </div>
      <div style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #064e3b;">
        ${spacedCode}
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
}): string {
  const safeName = escapeEmailHtml(params.companyName);
  const safeVkn = escapeEmailHtml(params.vkn);
  const safeEmail = escapeEmailHtml(params.email);
  const safePass = escapeEmailHtml(params.plainPassword);
  const safePkg = escapeEmailHtml(params.packageName || "Aylık");

  return `
    <h2 style="color: #0f172a; font-size: 20px; font-weight: 700; margin-top: 0; margin-bottom: 12px;">
      Hoş Geldiniz, ${safeName}!
    </h2>
    <p style="margin-top: 0; margin-bottom: 16px; color: #334155; font-size: 14px;">
      E-posta doğrulamanız başarıyla tamamlandı ve <strong>Esila Ticari</strong> hesabınız <strong>anında aktif edildi</strong>.
    </p>
    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 42%;">Hesap Durumu</td>
          <td style="padding: 6px 0; color: #059669; font-weight: 700;">Aktif</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Seçilen Paket</td>
          <td style="padding: 6px 0; color: #0f172a; font-weight: 600;">${safePkg}</td>
        </tr>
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
    <p style="margin: 0; color: #475569; font-size: 13px;">
      Giriş yaptıktan sonra Ayarlar &gt; Kullanıcılar bölümünden şifrenizi dilediğiniz zaman değiştirebilirsiniz.
    </p>
  `;
}
