import crypto from 'crypto';
import { getPool } from './db.js';
import { getFallbackTable, insertFallbackRow, updateFallbackRow } from './fallbackDb.js';

export type WhatsAppModule = 'cari' | 'mutabakat' | 'teklif' | 'ariza' | 'personel' | 'genel';

export interface WhatsAppModuleTemplates {
  cari: string;
  mutabakat: string;
  teklif: string;
  ariza: string;
  personel: string;
}

export interface WhatsAppConfigRecord {
  vkn: string;
  enabled: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  displayPhone: string;
  businessName: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
  apiVersion: string;
  defaultCountryCode: string;
  autoSendMutabakat: boolean;
  autoSendTeklif: boolean;
  autoSendAriza: boolean;
  autoSendCari: boolean;
  autoSendPersonel: boolean;
  templates: WhatsAppModuleTemplates;
  updatedAt?: string;
}

export interface WhatsAppMessageRecord {
  id: string;
  vkn: string;
  direction: 'outbound' | 'inbound';
  module: WhatsAppModule;
  entityId?: string;
  recipientName: string;
  phone: string;
  messageType: 'text' | 'template' | 'document';
  templateName?: string;
  body: string;
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'received';
  waMessageId?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppModuleTemplates = {
  cari:
    'Sayın {AD}, {FIRMA} cari hesap bilgilendirmenizdir.\nGüncel Bakiyeniz: {BAKIYE} ({BAKIYE_TIPI})\nTarih: {TARIH}\nDetaylı bilgi için bizimle iletişime geçebilirsiniz.',
  mutabakat:
    'Sayın {AD}, {FIRMA} tarafından {DONEM} dönemi cari mutabakat bildirimi iletilmiştir.\nMutabakat Tutarı: {TUTAR} ({BAKIYE_TIPI})\nOnline onay/itiraz bağlantısı: {LINK}\nTeşekkür ederiz.',
  teklif:
    'Sayın {AD}, {FIRMA} olarak hazırladığımız {TEKLIF_NO} numaralı fiyat teklifimizi bilginize sunarız.\nToplam Tutar: {TUTAR}\nGeçerlilik Tarihi: {GECERLILIK}\nTeklifi görüntüle ve onayla: {LINK}',
  ariza:
    'Sayın {AD}, {SERVIS_NO} numaralı teknik servis / arıza kaydınız hakkında bilgilendirme.\nCihaz: {CIHAZ}\nGüncel Durum: {DURUM}\nTutar: {TUTAR}\n{NOT}\nSaygılarımızla, {FIRMA}',
  personel:
    'Sayın {AD}, {FIRMA} İnsan Kaynakları bilgilendirmesidir.\n{MESAJ}\nTarih: {TARIH}'
};

const GRAPH_API_HOST = 'https://graph.facebook.com';
const ALLOWED_API_VERSION_REGEX = /^v\d+\.\d+$/;

function isMysqlActive(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql'));
}

export function normalizeWhatsAppPhone(rawPhone: string, defaultCountryCode = '90'): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = String(defaultCountryCode || '90').replace(/\D/g, '') || '90';

  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  // Turkish mobile/landline: 05xxxxxxxxx (11 digits) -> 905xxxxxxxxx
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${cc}${digits.slice(1)}`;
  }
  // 10 digits without leading 0 (5xxxxxxxxx) -> 905xxxxxxxxx
  if (digits.length === 10 && !digits.startsWith(cc)) {
    return `${cc}${digits}`;
  }
  return digits;
}

export function isValidWhatsAppPhone(normalized: string): boolean {
  return /^\d{10,15}$/.test(normalized);
}

function safeApiVersion(version?: string): string {
  const v = String(version || 'v21.0').trim();
  return ALLOWED_API_VERSION_REGEX.test(v) ? v : 'v21.0';
}

function parseTemplatesJson(raw: any): WhatsAppModuleTemplates {
  if (!raw) return { ...DEFAULT_WHATSAPP_TEMPLATES };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      cari: String(parsed?.cari || DEFAULT_WHATSAPP_TEMPLATES.cari),
      mutabakat: String(parsed?.mutabakat || DEFAULT_WHATSAPP_TEMPLATES.mutabakat),
      teklif: String(parsed?.teklif || DEFAULT_WHATSAPP_TEMPLATES.teklif),
      ariza: String(parsed?.ariza || DEFAULT_WHATSAPP_TEMPLATES.ariza),
      personel: String(parsed?.personel || DEFAULT_WHATSAPP_TEMPLATES.personel)
    };
  } catch {
    return { ...DEFAULT_WHATSAPP_TEMPLATES };
  }
}

export function maskSecret(value: string): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

function getEnvDefaultConfig(vkn: string): WhatsAppConfigRecord {
  return {
    vkn,
    enabled: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN),
    phoneNumberId: String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    businessAccountId: String(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim(),
    displayPhone: '',
    businessName: '',
    accessToken: String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    verifyToken: String(process.env.WHATSAPP_VERIFY_TOKEN || `esila_wa_${vkn}`).trim(),
    appSecret: String(process.env.WHATSAPP_APP_SECRET || '').trim(),
    apiVersion: 'v21.0',
    defaultCountryCode: '90',
    autoSendMutabakat: false,
    autoSendTeklif: false,
    autoSendAriza: false,
    autoSendCari: false,
    autoSendPersonel: false,
    templates: { ...DEFAULT_WHATSAPP_TEMPLATES }
  };
}

function mapDbRowToConfig(row: any, vkn: string): WhatsAppConfigRecord {
  const envFallback = getEnvDefaultConfig(vkn);
  return {
    vkn,
    enabled: Boolean(row.enabled),
    phoneNumberId: String(row.phoneNumberId || envFallback.phoneNumberId || '').trim(),
    businessAccountId: String(row.businessAccountId || envFallback.businessAccountId || '').trim(),
    displayPhone: String(row.displayPhone || '').trim(),
    businessName: String(row.businessName || '').trim(),
    accessToken: String(row.accessToken || envFallback.accessToken || '').trim(),
    verifyToken: String(row.verifyToken || envFallback.verifyToken || `esila_wa_${vkn}`).trim(),
    appSecret: String(row.appSecret || envFallback.appSecret || '').trim(),
    apiVersion: safeApiVersion(row.apiVersion || 'v21.0'),
    defaultCountryCode: String(row.defaultCountryCode || '90').replace(/\D/g, '') || '90',
    autoSendMutabakat: Boolean(row.autoSendMutabakat),
    autoSendTeklif: Boolean(row.autoSendTeklif),
    autoSendAriza: Boolean(row.autoSendAriza),
    autoSendCari: Boolean(row.autoSendCari),
    autoSendPersonel: Boolean(row.autoSendPersonel),
    templates: parseTemplatesJson(row.templatesJson ?? row.templates),
    updatedAt: row.updatedAt ? String(row.updatedAt) : undefined
  };
}

export async function ensureWhatsAppTables(): Promise<void> {
  if (!isMysqlActive()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_config (
        vkn VARCHAR(50) PRIMARY KEY,
        enabled BOOLEAN DEFAULT FALSE,
        phoneNumberId VARCHAR(100),
        businessAccountId VARCHAR(100),
        displayPhone VARCHAR(50),
        businessName VARCHAR(255),
        accessToken TEXT,
        verifyToken VARCHAR(255),
        appSecret VARCHAR(255),
        apiVersion VARCHAR(20) DEFAULT 'v21.0',
        defaultCountryCode VARCHAR(10) DEFAULT '90',
        autoSendMutabakat BOOLEAN DEFAULT FALSE,
        autoSendTeklif BOOLEAN DEFAULT FALSE,
        autoSendAriza BOOLEAN DEFAULT FALSE,
        autoSendCari BOOLEAN DEFAULT FALSE,
        autoSendPersonel BOOLEAN DEFAULT FALSE,
        templatesJson LONGTEXT,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        direction VARCHAR(20) NOT NULL DEFAULT 'outbound',
        module VARCHAR(40) NOT NULL DEFAULT 'genel',
        entityId VARCHAR(120),
        recipientName VARCHAR(255),
        phone VARCHAR(40) NOT NULL,
        messageType VARCHAR(30) NOT NULL DEFAULT 'text',
        templateName VARCHAR(120),
        body TEXT,
        status VARCHAR(30) NOT NULL DEFAULT 'queued',
        waMessageId VARCHAR(180),
        errorMessage TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_wa_msg_vkn_created (vkn, createdAt),
        INDEX idx_wa_msg_wamid (waMessageId),
        INDEX idx_wa_msg_module (vkn, module)
      )
    `);
  } catch (err: any) {
    console.warn('ensureWhatsAppTables skipped:', err?.message || err);
  }
}

export async function getWhatsAppConfig(vkn: string): Promise<WhatsAppConfigRecord> {
  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT * FROM whatsapp_config WHERE vkn = ? LIMIT 1', [vkn]);
      if (Array.isArray(rows) && rows.length > 0) {
        return mapDbRowToConfig(rows[0], vkn);
      }
    }
  } catch (err: any) {
    console.warn('getWhatsAppConfig MySQL fallback:', err?.message || err);
  }

  const fbRows = getFallbackTable('whatsapp_config', vkn);
  if (Array.isArray(fbRows) && fbRows.length > 0) {
    return mapDbRowToConfig(fbRows[0], vkn);
  }
  return getEnvDefaultConfig(vkn);
}

export function sanitizeWhatsAppConfigForClient(cfg: WhatsAppConfigRecord) {
  return {
    vkn: cfg.vkn,
    enabled: cfg.enabled,
    phoneNumberId: cfg.phoneNumberId,
    businessAccountId: cfg.businessAccountId,
    displayPhone: cfg.displayPhone,
    businessName: cfg.businessName,
    hasAccessToken: Boolean(cfg.accessToken),
    accessTokenMasked: maskSecret(cfg.accessToken),
    verifyToken: cfg.verifyToken,
    hasAppSecret: Boolean(cfg.appSecret),
    appSecretMasked: maskSecret(cfg.appSecret),
    apiVersion: cfg.apiVersion,
    defaultCountryCode: cfg.defaultCountryCode,
    autoSendMutabakat: cfg.autoSendMutabakat,
    autoSendTeklif: cfg.autoSendTeklif,
    autoSendAriza: cfg.autoSendAriza,
    autoSendCari: cfg.autoSendCari,
    autoSendPersonel: cfg.autoSendPersonel,
    templates: cfg.templates,
    isConfigured: Boolean(cfg.enabled && cfg.phoneNumberId && cfg.accessToken),
    updatedAt: cfg.updatedAt
  };
}

export async function saveWhatsAppConfig(
  vkn: string,
  input: Partial<WhatsAppConfigRecord>
): Promise<WhatsAppConfigRecord> {
  const existing = await getWhatsAppConfig(vkn);

  const incomingToken = typeof input.accessToken === 'string' ? input.accessToken.trim() : '';
  const incomingSecret = typeof input.appSecret === 'string' ? input.appSecret.trim() : '';

  const merged: WhatsAppConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    phoneNumberId:
      input.phoneNumberId !== undefined ? String(input.phoneNumberId).trim() : existing.phoneNumberId,
    businessAccountId:
      input.businessAccountId !== undefined
        ? String(input.businessAccountId).trim()
        : existing.businessAccountId,
    displayPhone:
      input.displayPhone !== undefined ? String(input.displayPhone).trim() : existing.displayPhone,
    businessName:
      input.businessName !== undefined ? String(input.businessName).trim() : existing.businessName,
    accessToken:
      incomingToken && !incomingToken.includes('••••') ? incomingToken : existing.accessToken,
    verifyToken:
      input.verifyToken !== undefined && String(input.verifyToken).trim()
        ? String(input.verifyToken).trim()
        : existing.verifyToken || `esila_wa_${vkn}`,
    appSecret:
      incomingSecret && !incomingSecret.includes('••••') ? incomingSecret : existing.appSecret,
    apiVersion: safeApiVersion(input.apiVersion || existing.apiVersion),
    defaultCountryCode:
      String(input.defaultCountryCode || existing.defaultCountryCode || '90').replace(/\D/g, '') || '90',
    autoSendMutabakat:
      input.autoSendMutabakat !== undefined
        ? Boolean(input.autoSendMutabakat)
        : existing.autoSendMutabakat,
    autoSendTeklif:
      input.autoSendTeklif !== undefined ? Boolean(input.autoSendTeklif) : existing.autoSendTeklif,
    autoSendAriza:
      input.autoSendAriza !== undefined ? Boolean(input.autoSendAriza) : existing.autoSendAriza,
    autoSendCari:
      input.autoSendCari !== undefined ? Boolean(input.autoSendCari) : existing.autoSendCari,
    autoSendPersonel:
      input.autoSendPersonel !== undefined
        ? Boolean(input.autoSendPersonel)
        : existing.autoSendPersonel,
    templates: input.templates
      ? parseTemplatesJson({ ...existing.templates, ...input.templates })
      : existing.templates,
    updatedAt: new Date().toISOString()
  };

  const templatesJson = JSON.stringify(merged.templates);

  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO whatsapp_config (
          vkn, enabled, phoneNumberId, businessAccountId, displayPhone, businessName,
          accessToken, verifyToken, appSecret, apiVersion, defaultCountryCode,
          autoSendMutabakat, autoSendTeklif, autoSendAriza, autoSendCari, autoSendPersonel,
          templatesJson, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
          enabled = VALUES(enabled),
          phoneNumberId = VALUES(phoneNumberId),
          businessAccountId = VALUES(businessAccountId),
          displayPhone = VALUES(displayPhone),
          businessName = VALUES(businessName),
          accessToken = VALUES(accessToken),
          verifyToken = VALUES(verifyToken),
          appSecret = VALUES(appSecret),
          apiVersion = VALUES(apiVersion),
          defaultCountryCode = VALUES(defaultCountryCode),
          autoSendMutabakat = VALUES(autoSendMutabakat),
          autoSendTeklif = VALUES(autoSendTeklif),
          autoSendAriza = VALUES(autoSendAriza),
          autoSendCari = VALUES(autoSendCari),
          autoSendPersonel = VALUES(autoSendPersonel),
          templatesJson = VALUES(templatesJson),
          updatedAt = NOW()`,
        [
          merged.vkn,
          merged.enabled ? 1 : 0,
          merged.phoneNumberId,
          merged.businessAccountId,
          merged.displayPhone,
          merged.businessName,
          merged.accessToken,
          merged.verifyToken,
          merged.appSecret,
          merged.apiVersion,
          merged.defaultCountryCode,
          merged.autoSendMutabakat ? 1 : 0,
          merged.autoSendTeklif ? 1 : 0,
          merged.autoSendAriza ? 1 : 0,
          merged.autoSendCari ? 1 : 0,
          merged.autoSendPersonel ? 1 : 0,
          templatesJson
        ]
      );
    }
  } catch (err: any) {
    console.warn('saveWhatsAppConfig MySQL fallback:', err?.message || err);
  }

  insertFallbackRow('whatsapp_config', {
    id: merged.vkn,
    ...merged,
    templatesJson
  });

  return merged;
}

async function saveMessageLog(msg: WhatsAppMessageRecord): Promise<void> {
  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO whatsapp_messages (
          id, vkn, direction, module, entityId, recipientName, phone,
          messageType, templateName, body, status, waMessageId, errorMessage, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
          msg.id,
          msg.vkn,
          msg.direction,
          msg.module,
          msg.entityId || null,
          msg.recipientName,
          msg.phone,
          msg.messageType,
          msg.templateName || null,
          msg.body,
          msg.status,
          msg.waMessageId || null,
          msg.errorMessage || null
        ]
      );
    }
  } catch (err: any) {
    console.warn('saveMessageLog MySQL fallback:', err?.message || err);
  }

  insertFallbackRow('whatsapp_messages', msg);
}

export async function listWhatsAppMessages(
  vkn: string,
  filters?: {
    module?: string;
    direction?: string;
    status?: string;
    search?: string;
    limit?: number;
  }
): Promise<{
  messages: WhatsAppMessageRecord[];
  stats: {
    total: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    inbound: number;
  };
}> {
  const limit = Math.min(Math.max(Number(filters?.limit) || 150, 1), 500);
  let rows: WhatsAppMessageRecord[] = [];

  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      const [dbRows]: any = await pool.query(
        'SELECT * FROM whatsapp_messages WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
        [vkn, limit]
      );
      if (Array.isArray(dbRows)) {
        rows = dbRows.map((r: any) => ({
          id: String(r.id),
          vkn: String(r.vkn),
          direction: r.direction === 'inbound' ? 'inbound' : 'outbound',
          module: (r.module || 'genel') as WhatsAppModule,
          entityId: r.entityId ? String(r.entityId) : undefined,
          recipientName: String(r.recipientName || ''),
          phone: String(r.phone || ''),
          messageType: (r.messageType || 'text') as 'text' | 'template' | 'document',
          templateName: r.templateName ? String(r.templateName) : undefined,
          body: String(r.body || ''),
          status: (r.status || 'sent') as WhatsAppMessageRecord['status'],
          waMessageId: r.waMessageId ? String(r.waMessageId) : undefined,
          errorMessage: r.errorMessage ? String(r.errorMessage) : undefined,
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString()
        }));
      }
    } else {
      rows = (getFallbackTable('whatsapp_messages', vkn) as WhatsAppMessageRecord[]).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
  } catch {
    rows = (getFallbackTable('whatsapp_messages', vkn) as WhatsAppMessageRecord[]).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  const stats = {
    total: rows.length,
    sent: rows.filter((m) => m.direction === 'outbound' && m.status === 'sent').length,
    delivered: rows.filter((m) => m.status === 'delivered').length,
    read: rows.filter((m) => m.status === 'read').length,
    failed: rows.filter((m) => m.status === 'failed').length,
    inbound: rows.filter((m) => m.direction === 'inbound').length
  };

  let filtered = rows;
  if (filters?.module && filters.module !== 'all') {
    filtered = filtered.filter((m) => m.module === filters.module);
  }
  if (filters?.direction && filters.direction !== 'all') {
    filtered = filtered.filter((m) => m.direction === filters.direction);
  }
  if (filters?.status && filters.status !== 'all') {
    filtered = filtered.filter((m) => m.status === filters.status);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (m) =>
        m.recipientName.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        m.body.toLowerCase().includes(q)
    );
  }

  return { messages: filtered.slice(0, limit), stats };
}

export async function testWhatsAppConnection(
  vkn: string,
  override?: { phoneNumberId?: string; accessToken?: string; apiVersion?: string }
): Promise<{
  success: boolean;
  verifiedName?: string;
  displayPhone?: string;
  qualityRating?: string;
  codeVerificationStatus?: string;
  error?: string;
}> {
  const saved = await getWhatsAppConfig(vkn);
  const phoneNumberId = String(override?.phoneNumberId || saved.phoneNumberId || '').trim();
  const rawToken = String(override?.accessToken || '').trim();
  const accessToken = rawToken && !rawToken.includes('••••') ? rawToken : saved.accessToken;
  const apiVersion = safeApiVersion(override?.apiVersion || saved.apiVersion);

  if (!phoneNumberId || !accessToken) {
    return {
      success: false,
      error: 'Phone Number ID ve Kalıcı Erişim Anahtarı (Access Token) gereklidir.'
    };
  }

  if (!/^\d{5,30}$/.test(phoneNumberId)) {
    return {
      success: false,
      error: 'Phone Number ID yalnızca rakamlardan oluşmalıdır (Meta Developer Panelinden kopyalayın).'
    };
  }

  const endpoint = `${GRAPH_API_HOST}/${apiVersion}/${encodeURIComponent(
    phoneNumberId
  )}?fields=verified_name,display_phone_number,quality_rating,code_verification_status`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        success: false,
        error: data?.error?.message || `Meta API Hatası (HTTP ${response.status})`
      };
    }

    // Update display info automatically if we got verified metadata
    if (data.display_phone_number || data.verified_name) {
      await saveWhatsAppConfig(vkn, {
        displayPhone: data.display_phone_number || saved.displayPhone,
        businessName: data.verified_name || saved.businessName
      });
    }

    return {
      success: true,
      verifiedName: data.verified_name || '',
      displayPhone: data.display_phone_number || '',
      qualityRating: data.quality_rating || 'UNKNOWN',
      codeVerificationStatus: data.code_verification_status || ''
    };
  } catch (err: any) {
    return {
      success: false,
      error: `Meta sunucusuna bağlanılamadı: ${err?.message || String(err)}`
    };
  }
}

export async function fetchMetaMessageTemplates(vkn: string): Promise<{
  success: boolean;
  templates: Array<{
    id: string;
    name: string;
    status: string;
    category: string;
    language: string;
    bodyPreview: string;
  }>;
  error?: string;
}> {
  const cfg = await getWhatsAppConfig(vkn);
  if (!cfg.businessAccountId || !cfg.accessToken) {
    return {
      success: false,
      templates: [],
      error: 'Meta onaylı şablonları çekmek için Business Account ID (WABA ID) ve Access Token girilmelidir.'
    };
  }

  if (!/^\d{5,30}$/.test(cfg.businessAccountId)) {
    return {
      success: false,
      templates: [],
      error: 'Business Account ID yalnızca rakamlardan oluşmalıdır.'
    };
  }

  const endpoint = `${GRAPH_API_HOST}/${safeApiVersion(cfg.apiVersion)}/${encodeURIComponent(
    cfg.businessAccountId
  )}/message_templates?limit=50`;

  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${cfg.accessToken}` }
    });
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        success: false,
        templates: [],
        error: data?.error?.message || `Meta API Hatası (HTTP ${response.status})`
      };
    }

    const templates = (Array.isArray(data?.data) ? data.data : []).map((t: any) => {
      const bodyComp = Array.isArray(t.components)
        ? t.components.find((c: any) => c.type === 'BODY')
        : null;
      return {
        id: String(t.id || t.name),
        name: String(t.name || ''),
        status: String(t.status || 'UNKNOWN'),
        category: String(t.category || 'UTILITY'),
        language: String(t.language || 'tr'),
        bodyPreview: String(bodyComp?.text || '')
      };
    });

    return { success: true, templates };
  } catch (err: any) {
    return {
      success: false,
      templates: [],
      error: `Şablonlar alınamadı: ${err?.message || String(err)}`
    };
  }
}

export interface SendWhatsAppRequest {
  phone: string;
  recipientName?: string;
  message: string;
  module?: WhatsAppModule;
  entityId?: string;
  messageType?: 'text' | 'template' | 'document';
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  documentUrl?: string;
  documentFilename?: string;
}

export async function sendWhatsAppBusinessMessage(
  vkn: string,
  req: SendWhatsAppRequest
): Promise<{
  success: boolean;
  needsConfig?: boolean;
  messageRecord?: WhatsAppMessageRecord;
  waMessageId?: string;
  webFallbackUrl?: string;
  error?: string;
}> {
  const cfg = await getWhatsAppConfig(vkn);
  const normalizedPhone = normalizeWhatsAppPhone(req.phone, cfg.defaultCountryCode);

  if (!isValidWhatsAppPhone(normalizedPhone)) {
    return {
      success: false,
      error: 'Geçerli bir telefon numarası giriniz (Örn: 0532 123 45 67).'
    };
  }

  const bodyText = String(req.message || '').trim();
  const messageType = req.messageType || 'text';
  if (messageType === 'text' && !bodyText) {
    return { success: false, error: 'Mesaj içeriği boş olamaz.' };
  }

  const webFallbackUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(bodyText)}`;
  const nowIso = new Date().toISOString();
  const recordId = `wa_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const safeModule: WhatsAppModule = ['cari', 'mutabakat', 'teklif', 'ariza', 'personel', 'genel'].includes(
    String(req.module || 'genel')
  )
    ? (req.module as WhatsAppModule)
    : 'genel';

  if (!cfg.enabled || !cfg.phoneNumberId || !cfg.accessToken) {
    return {
      success: false,
      needsConfig: true,
      webFallbackUrl,
      error:
        'WhatsApp Business Cloud API henüz aktif değil. Ayarlar > WhatsApp Business bölümünden Phone Number ID ve Access Token bilgilerinizi kaydedin.'
    };
  }

  if (!/^\d{5,30}$/.test(cfg.phoneNumberId)) {
    return {
      success: false,
      needsConfig: true,
      webFallbackUrl,
      error: 'Geçersiz Phone Number ID yapılandırması.'
    };
  }

  let graphPayload: Record<string, any>;
  if (messageType === 'template' && req.templateName) {
    const components: any[] = [];
    if (Array.isArray(req.templateParams) && req.templateParams.length > 0) {
      components.push({
        type: 'body',
        parameters: req.templateParams.map((p) => ({ type: 'text', text: String(p) }))
      });
    }
    graphPayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'template',
      template: {
        name: String(req.templateName).trim(),
        language: { code: String(req.templateLanguage || 'tr').trim() },
        ...(components.length > 0 ? { components } : {})
      }
    };
  } else if (messageType === 'document' && req.documentUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.documentUrl);
      if (parsedUrl.protocol !== 'https:') {
        throw new Error('Yalnızca HTTPS belge bağlantıları desteklenir.');
      }
    } catch {
      return { success: false, error: 'Geçersiz belge bağlantısı (HTTPS gereklidir).' };
    }
    graphPayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'document',
      document: {
        link: parsedUrl.toString(),
        caption: bodyText || undefined,
        filename: req.documentFilename || 'belge.pdf'
      }
    };
  } else {
    graphPayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizedPhone,
      type: 'text',
      text: {
        preview_url: true,
        body: bodyText
      }
    };
  }

  const endpoint = `${GRAPH_API_HOST}/${safeApiVersion(cfg.apiVersion)}/${encodeURIComponent(
    cfg.phoneNumberId
  )}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(graphPayload)
    });

    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errMsg = data?.error?.message || `Meta Graph API Hatası (HTTP ${response.status})`;
      const failedRecord: WhatsAppMessageRecord = {
        id: recordId,
        vkn,
        direction: 'outbound',
        module: safeModule,
        entityId: req.entityId,
        recipientName: String(req.recipientName || normalizedPhone),
        phone: normalizedPhone,
        messageType,
        templateName: req.templateName,
        body: bodyText || `[Şablon: ${req.templateName}]`,
        status: 'failed',
        errorMessage: errMsg,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await saveMessageLog(failedRecord);
      return {
        success: false,
        messageRecord: failedRecord,
        webFallbackUrl,
        error: errMsg
      };
    }

    const waMessageId = String(data?.messages?.[0]?.id || '');
    const sentRecord: WhatsAppMessageRecord = {
      id: recordId,
      vkn,
      direction: 'outbound',
      module: safeModule,
      entityId: req.entityId,
      recipientName: String(req.recipientName || normalizedPhone),
      phone: normalizedPhone,
      messageType,
      templateName: req.templateName,
      body: bodyText || `[Şablon: ${req.templateName}]`,
      status: 'sent',
      waMessageId,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await saveMessageLog(sentRecord);

    return {
      success: true,
      messageRecord: sentRecord,
      waMessageId,
      webFallbackUrl
    };
  } catch (err: any) {
    const errMsg = `WhatsApp Business API bağlantı hatası: ${err?.message || String(err)}`;
    const failedRecord: WhatsAppMessageRecord = {
      id: recordId,
      vkn,
      direction: 'outbound',
      module: safeModule,
      entityId: req.entityId,
      recipientName: String(req.recipientName || normalizedPhone),
      phone: normalizedPhone,
      messageType,
      templateName: req.templateName,
      body: bodyText || `[Şablon: ${req.templateName}]`,
      status: 'failed',
      errorMessage: errMsg,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await saveMessageLog(failedRecord);
    return {
      success: false,
      messageRecord: failedRecord,
      webFallbackUrl,
      error: errMsg
    };
  }
}

export async function sendWhatsAppBulkMessages(
  vkn: string,
  items: SendWhatsAppRequest[]
): Promise<{
  total: number;
  sent: number;
  failed: number;
  needsConfig: boolean;
  results: Array<{
    phone: string;
    recipientName?: string;
    success: boolean;
    waMessageId?: string;
    error?: string;
  }>;
}> {
  const results: Array<{
    phone: string;
    recipientName?: string;
    success: boolean;
    waMessageId?: string;
    error?: string;
  }> = [];
  let sent = 0;
  let failed = 0;
  let needsConfig = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const res = await sendWhatsAppBusinessMessage(vkn, item);
    if (res.needsConfig) {
      needsConfig = true;
      failed += items.length - i;
      results.push({
        phone: item.phone,
        recipientName: item.recipientName,
        success: false,
        error: res.error
      });
      break;
    }
    if (res.success) {
      sent++;
    } else {
      failed++;
    }
    results.push({
      phone: item.phone,
      recipientName: item.recipientName,
      success: res.success,
      waMessageId: res.waMessageId,
      error: res.error
    });
    // Polite spacing to respect Meta Cloud API throughput limits
    if (i < items.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  return {
    total: items.length,
    sent,
    failed,
    needsConfig,
    results
  };
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret) return true; // Only enforce when appSecret is configured
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');
  const received = signatureHeader.slice(7).trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function findTenantByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConfigRecord | null> {
  const cleanId = String(phoneNumberId || '').trim();
  if (!cleanId) return null;

  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM whatsapp_config WHERE phoneNumberId = ? LIMIT 1',
        [cleanId]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        return mapDbRowToConfig(rows[0], String(rows[0].vkn));
      }
    }
  } catch {
    // fallback below
  }

  const allFb = getFallbackTable('whatsapp_config');
  const matched = allFb.find((r: any) => String(r.phoneNumberId || '') === cleanId);
  if (matched) return mapDbRowToConfig(matched, String(matched.vkn));
  return null;
}

export async function verifyWebhookChallengeToken(token: string): Promise<boolean> {
  const incoming = String(token || '').trim();
  if (!incoming) return false;

  const envToken = String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  if (envToken) {
    const a = Buffer.from(envToken);
    const b = Buffer.from(incoming);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }

  try {
    if (isMysqlActive()) {
      await ensureWhatsAppTables();
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT verifyToken FROM whatsapp_config WHERE verifyToken IS NOT NULL');
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const candidate = String(r.verifyToken || '').trim();
          if (!candidate) continue;
          const a = Buffer.from(candidate);
          const b = Buffer.from(incoming);
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
        }
      }
    }
  } catch {
    // check fallback
  }

  const fbRows = getFallbackTable('whatsapp_config');
  for (const r of fbRows) {
    const candidate = String(r.verifyToken || '').trim();
    if (!candidate) continue;
    const a = Buffer.from(candidate);
    const b = Buffer.from(incoming);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }

  return false;
}

export async function processMetaWebhookPayload(payload: any): Promise<{
  statusUpdates: number;
  inboundMessages: number;
}> {
  let statusUpdates = 0;
  let inboundMessages = 0;
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      if (!value) continue;

      const phoneNumberId = String(value?.metadata?.phone_number_id || '');
      const tenantCfg = await findTenantByPhoneNumberId(phoneNumberId);
      const vkn = tenantCfg?.vkn || '1111111111';

      // 1. Delivery / Read Status Updates
      const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
      for (const st of statuses) {
        const waMessageId = String(st?.id || '');
        const rawStatus = String(st?.status || '').toLowerCase();
        if (!waMessageId) continue;

        const mappedStatus: WhatsAppMessageRecord['status'] =
          rawStatus === 'read'
            ? 'read'
            : rawStatus === 'delivered'
            ? 'delivered'
            : rawStatus === 'failed'
            ? 'failed'
            : 'sent';
        const errMsg = st?.errors?.[0]?.title || st?.errors?.[0]?.message || null;

        try {
          if (isMysqlActive()) {
            const pool = getPool();
            await pool.query(
              'UPDATE whatsapp_messages SET status = ?, errorMessage = COALESCE(?, errorMessage), updatedAt = NOW() WHERE waMessageId = ?',
              [mappedStatus, errMsg, waMessageId]
            );
          }
        } catch {
          // ignore
        }

        const fbMessages = getFallbackTable('whatsapp_messages', vkn);
        const target = fbMessages.find((m: any) => m.waMessageId === waMessageId);
        if (target) {
          updateFallbackRow('whatsapp_messages', target.id, vkn, {
            status: mappedStatus,
            errorMessage: errMsg || target.errorMessage,
            updatedAt: new Date().toISOString()
          });
        }
        statusUpdates++;
      }

      // 2. Inbound Customer / Personnel Replies
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
      for (const msg of messages) {
        const fromPhone = String(msg?.from || '');
        const contact = contacts.find((c: any) => c.wa_id === fromPhone);
        const senderName = String(contact?.profile?.name || fromPhone);
        const textBody =
          msg?.text?.body ||
          msg?.button?.text ||
          msg?.interactive?.button_reply?.title ||
          msg?.interactive?.list_reply?.title ||
          `[${msg?.type || 'medya'} mesajı]`;

        const nowIso = new Date().toISOString();
        const record: WhatsAppMessageRecord = {
          id: `wa_in_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          vkn,
          direction: 'inbound',
          module: 'genel',
          recipientName: senderName,
          phone: fromPhone,
          messageType: 'text',
          body: String(textBody),
          status: 'received',
          waMessageId: String(msg?.id || ''),
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await saveMessageLog(record);
        inboundMessages++;
      }
    }
  }

  return { statusUpdates, inboundMessages };
}
