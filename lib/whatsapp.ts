export type WhatsAppModule = 'cari' | 'mutabakat' | 'teklif' | 'ariza' | 'personel' | 'genel';

export interface WhatsAppModuleTemplates {
  cari: string;
  mutabakat: string;
  teklif: string;
  ariza: string;
  personel: string;
}

export interface WhatsAppClientConfig {
  vkn: string;
  enabled: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  displayPhone: string;
  businessName: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  verifyToken: string;
  hasAppSecret: boolean;
  appSecretMasked: string;
  apiVersion: string;
  defaultCountryCode: string;
  autoSendMutabakat: boolean;
  autoSendTeklif: boolean;
  autoSendAriza: boolean;
  autoSendCari: boolean;
  autoSendPersonel: boolean;
  templates: WhatsAppModuleTemplates;
  isConfigured: boolean;
  updatedAt?: string;
}

export interface WhatsAppMessageLog {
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

export interface MetaApprovedTemplate {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  bodyPreview: string;
}

export interface WhatsAppRecipientItem {
  phone: string;
  recipientName: string;
  message: string;
  module: WhatsAppModule;
  entityId?: string;
  messageType?: 'text' | 'template' | 'document';
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
}

function getTenantHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111'
  };
}

export function normalizePhoneClient(raw: string, countryCode = '90'): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return `${countryCode}${digits.slice(1)}`;
  if (digits.length === 10 && !digits.startsWith(countryCode)) return `${countryCode}${digits}`;
  return digits;
}

export function formatPhoneDisplay(raw: string): string {
  const norm = normalizePhoneClient(raw);
  if (norm.length === 12 && norm.startsWith('90')) {
    return `+90 ${norm.slice(2, 5)} ${norm.slice(5, 8)} ${norm.slice(8, 10)} ${norm.slice(10, 12)}`;
  }
  return norm ? `+${norm}` : '';
}

export const whatsappApi = {
  async getConfig(): Promise<{ success: boolean; config?: WhatsAppClientConfig; webhookUrl?: string; error?: string }> {
    const res = await fetch('/api/whatsapp/config', { headers: getTenantHeaders() });
    return res.json();
  },

  async saveConfig(payload: Record<string, any>): Promise<{ success: boolean; config?: WhatsAppClientConfig; error?: string }> {
    const res = await fetch('/api/whatsapp/config', {
      method: 'POST',
      headers: getTenantHeaders(),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async testConnection(payload?: {
    phoneNumberId?: string;
    accessToken?: string;
    apiVersion?: string;
  }): Promise<{
    success: boolean;
    verifiedName?: string;
    displayPhone?: string;
    qualityRating?: string;
    codeVerificationStatus?: string;
    error?: string;
  }> {
    const res = await fetch('/api/whatsapp/test', {
      method: 'POST',
      headers: getTenantHeaders(),
      body: JSON.stringify(payload || {})
    });
    return res.json();
  },

  async getMetaTemplates(): Promise<{ success: boolean; templates: MetaApprovedTemplate[]; error?: string }> {
    const res = await fetch('/api/whatsapp/meta-templates', { headers: getTenantHeaders() });
    return res.json();
  },

  async sendMessage(payload: WhatsAppRecipientItem): Promise<{
    success: boolean;
    needsConfig?: boolean;
    waMessageId?: string;
    messageRecord?: WhatsAppMessageLog;
    webFallbackUrl?: string;
    error?: string;
  }> {
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: getTenantHeaders(),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async sendBulk(items: WhatsAppRecipientItem[]): Promise<{
    success: boolean;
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
    error?: string;
  }> {
    const res = await fetch('/api/whatsapp/send-bulk', {
      method: 'POST',
      headers: getTenantHeaders(),
      body: JSON.stringify({ items })
    });
    return res.json();
  },

  async getMessages(params?: {
    module?: string;
    direction?: string;
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<{
    success: boolean;
    messages: WhatsAppMessageLog[];
    stats: {
      total: number;
      sent: number;
      delivered: number;
      read: number;
      failed: number;
      inbound: number;
    };
    error?: string;
  }> {
    const query = new URLSearchParams();
    if (params?.module) query.set('module', params.module);
    if (params?.direction) query.set('direction', params.direction);
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.limit) query.set('limit', String(params.limit));
    const res = await fetch(`/api/whatsapp/messages?${query.toString()}`, {
      headers: getTenantHeaders()
    });
    return res.json();
  }
};

export interface CariStatementTxInput {
  date: string;
  type: string;
  amount: number;
  description?: string;
}

export function buildCariStatementSummary(
  transactions: CariStatementTxInput[],
  maxItems = 5
): {
  recentSummary: string;
  totalDebit: number;
  totalCredit: number;
  transactionCount: number;
} {
  const sorted = [...(transactions || [])].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  let totalDebit = 0;
  let totalCredit = 0;
  for (const tx of sorted) {
    const amt = Math.abs(Number(tx.amount) || 0);
    if (tx.type === 'Satış' || tx.type === 'Ödeme') {
      totalDebit += amt;
    } else {
      totalCredit += amt;
    }
  }

  const lines = sorted.slice(0, maxItems).map((tx) => {
    const dateStr = tx.date ? new Date(tx.date).toLocaleDateString('tr-TR') : '-';
    const amtStr = Math.abs(Number(tx.amount) || 0).toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const desc = tx.description ? ` (${tx.description.slice(0, 32)})` : '';
    return `• ${dateStr} | ${tx.type}: ₺${amtStr}${desc}`;
  });

  return {
    recentSummary: lines.join('\n'),
    totalDebit,
    totalCredit,
    transactionCount: sorted.length
  };
}

export function buildCariWhatsAppMessage(params: {
  customerName: string;
  balance: number;
  companyName: string;
  mode?: 'bakiye' | 'hatirlatma' | 'tesekkur' | 'ekstre';
  recentSummary?: string;
  totalDebit?: number;
  totalCredit?: number;
  transactionCount?: number;
  bankName?: string;
  iban?: string;
}): string {
  const firma = params.companyName || 'Firmamız';
  const absVal = Math.abs(Number(params.balance) || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const bakiyeTipi = params.balance > 0 ? 'Borç' : params.balance < 0 ? 'Alacak' : 'Sıfır Bakiye';
  const today = new Date().toLocaleDateString('tr-TR');
  const paymentFooter =
    params.iban || params.bankName
      ? `\n\nÖdeme Bilgileri:\n${params.bankName ? `Banka: ${params.bankName}\n` : ''}${params.iban ? `IBAN: ${params.iban}\n` : ''}Alıcı: ${firma}`
      : '';

  if (params.mode === 'hatirlatma') {
    return `Sayın ${params.customerName},\n${firma} cari hesabınızda ${today} tarihi itibarıyla *₺${absVal}* (${bakiyeTipi}) bakiyeniz bulunmaktadır.\nÖdemenizi hatırlatır, iyi çalışmalar dileriz.${paymentFooter}\n\n${firma}`;
  }
  if (params.mode === 'tesekkur') {
    return `Sayın ${params.customerName},\nÖdemeniz hesabımıza işlenmiştir. Güncel cari bakiyeniz: *₺${absVal}* (${bakiyeTipi}).\nTeşekkür eder, iyi çalışmalar dileriz.\n\n${firma}`;
  }
  if (params.mode === 'ekstre') {
    const totalsBlock =
      typeof params.totalDebit === 'number' && typeof params.totalCredit === 'number'
        ? `Toplam Borç: ₺${params.totalDebit.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}\nToplam Alacak/Tahsilat: ₺${params.totalCredit.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}\n`
        : '';
    const txBlock = params.recentSummary
      ? `\nSon Hareketler:\n${params.recentSummary}`
      : '\nBu hesapta henüz kayıtlı hareket bulunmamaktadır.';
    return `Sayın ${params.customerName},\n${firma} *Cari Hesap Ekstresi* (${today})\n\n${totalsBlock}Güncel Bakiye: *₺${absVal}* (${bakiyeTipi})${txBlock}${paymentFooter}\n\nSaygılarımızla, ${firma}`;
  }
  return `Sayın ${params.customerName},\n${firma} cari hesap bilgilendirmenizdir.\nTarih: ${today}\nGüncel Bakiye: *₺${absVal}* (${bakiyeTipi})\nDetaylı bilgi için bizimle iletişime geçebilirsiniz.`;
}

export function buildMutabakatWhatsAppMessage(params: {
  customerName: string;
  period: string;
  amount: number;
  type: string;
  reconciliationId: string;
  companyName: string;
}): string {
  const vkn = localStorage.getItem('esila_tenant_id') || '';
  const approveUrl = `${window.location.origin}/mutabakat-onay/${params.reconciliationId}?vkn=${encodeURIComponent(vkn)}`;
  const formattedAmount = Math.abs(Number(params.amount) || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `Sayın ${params.customerName},\n${params.companyName || 'Firmamız'} tarafından ${params.period} dönemine ait cari mutabakat bildirimi iletilmiştir.\n\nMutabakat Tutarı: ₺${formattedAmount}\nDurum / Tip: ${params.type}\n\nOnline onay veya itiraz için tıklayın:\n${approveUrl}\n\nSaygılarımızla, ${params.companyName || ''}`.trim();
}

export function buildTeklifWhatsAppMessage(params: {
  customerName: string;
  proposalId: string;
  totalAmount: number;
  currency?: string;
  validUntil?: string;
  itemCount?: number;
  companyName: string;
}): string {
  const tenantId = localStorage.getItem('esila_tenant_id') || '';
  const publicUrl = `${window.location.origin}/teklif-onay/${params.proposalId}?tenantId=${encodeURIComponent(tenantId)}`;
  const symbol = params.currency === 'USD' ? '$' : params.currency === 'EUR' ? '€' : params.currency === 'GBP' ? '£' : '₺';
  const amountStr = (Number(params.totalAmount) || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const validStr = params.validUntil ? new Date(params.validUntil).toLocaleDateString('tr-TR') : '-';
  return `Sayın ${params.customerName},\n${params.companyName || 'Firmamız'} olarak hazırladığımız fiyat teklifimizi bilginize sunarız.\n\nTeklif No: #${params.proposalId}\n${params.itemCount ? `Kalem Sayısı: ${params.itemCount} ürün/hizmet\n` : ''}Toplam Tutar: ${symbol}${amountStr}\nGeçerlilik Tarihi: ${validStr}\n\nTeklifi görüntülemek ve onaylamak için:\n${publicUrl}`.trim();
}

export function buildArizaWhatsAppMessage(params: {
  customerName: string;
  ticketId: string;
  deviceType: string;
  status: string;
  cost?: number;
  issueDescription?: string;
  notes?: string;
  companyName: string;
  mode?: 'durum' | 'teslim' | 'bakim';
}): string {
  const firma = params.companyName || 'Teknik Servis';
  const costStr =
    Number(params.cost) > 0
      ? `₺${Number(params.cost).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'Ücretlendirme bekleniyor';

  if (params.mode === 'teslim') {
    return `Sayın ${params.customerName},\n#${params.ticketId} numaralı ${params.deviceType} teknik servis işleminiz TAMAMLANMIŞTIR ve teslimata hazırdır.\nServis Tutarı: ${costStr}\n${params.notes ? `Servis Notu: ${params.notes}\n` : ''}\nSaygılarımızla, ${firma}`;
  }
  if (params.mode === 'bakim') {
    return `Sayın ${params.customerName},\n${params.deviceType} cihazınızın periyodik bakım zamanı yaklaşmıştır.\nRandevu ve destek için bize dönüş yapabilirsiniz.\n\nSaygılarımızla, ${firma}`;
  }
  return `Sayın ${params.customerName},\n${firma} teknik servis / arıza kaydınız hakkında bilgilendirme:\n\nServis No: #${params.ticketId}\nCihaz: ${params.deviceType}\nDurum: ${params.status}\nTutar: ${costStr}${params.notes ? `\nNot: ${params.notes}` : ''}\n\nİyi günler dileriz.`;
}

export function buildPersonelWhatsAppMessage(params: {
  personnelName: string;
  role?: string;
  salary?: number;
  companyName: string;
  mode?: 'genel' | 'maas' | 'izin' | 'gorev';
}): string {
  const firma = params.companyName || 'İnsan Kaynakları';
  const today = new Date().toLocaleDateString('tr-TR');
  const monthLabel = new Date().toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const salaryStr = Number(params.salary)
    ? `₺${Number(params.salary).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '';

  if (params.mode === 'maas') {
    return `Sayın ${params.personnelName},\n${monthLabel} dönemi maaş / bordro bilgilendirmenizdir.${salaryStr ? `\nTanımlı Maaş: ${salaryStr}` : ''}\nBordro detaylarınız için muhasebe birimiyle iletişime geçebilirsiniz.\n\n${firma}`;
  }
  if (params.mode === 'izin') {
    return `Sayın ${params.personnelName},\nİzin talebiniz İnsan Kaynakları tarafından değerlendirilmiştir. Detaylar için sistem veya yöneticinizle görüşebilirsiniz.\n\n${firma} (${today})`;
  }
  if (params.mode === 'gorev') {
    return `Sayın ${params.personnelName},\n${today} tarihli saha / vardiya göreviniz hakkında bilgilendirmedir. Lütfen görev detaylarınızı kontrol ediniz.\n\n${firma}`;
  }
  return `Sayın ${params.personnelName},\n${firma} bilgilendirme mesajıdır (${today}).\n`;
}
