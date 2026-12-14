export interface SendSmsOptions {
  iys?: '0' | '1';
  iysList?: 'BIREYSEL' | 'TACIR';
  sendDateTime?: string;
}

export interface SmsBalanceResult {
  success: boolean;
  amount?: number;
  sms?: number;
  message?: string;
  error?: string;
}

export const normalizeTurkishPhone = (raw: string): string | null => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('5')) {
    return `90${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('05')) {
    return `9${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('905')) {
    return digits;
  }
  if (digits.length === 14 && digits.startsWith('00905')) {
    return digits.slice(2);
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
};

export const sendSMS = async (
  settings: any,
  receivers: string[],
  messageText: string,
  options?: SendSmsOptions
) => {
  const apiKey = String(settings?.sms_api_key || '').trim();
  const apiHash = String(settings?.sms_api_hash || '').trim();
  const senderId = String(settings?.sms_sender_id || '').trim();

  if (!apiKey || !apiHash || !senderId) {
    throw new Error(
      'Lütfen Ayarlar > SMS Ayarları bölümünden İleti Merkezi API Key, API Hash ve Gönderici Başlığını doldurun.'
    );
  }

  const trimmedMessage = String(messageText || '').trim();
  if (!trimmedMessage) {
    throw new Error('Gönderilecek SMS metni boş olamaz.');
  }

  const cleanReceivers = Array.from(
    new Set(
      (receivers || [])
        .map((r) => normalizeTurkishPhone(r))
        .filter((r): r is string => Boolean(r))
    )
  );

  if (cleanReceivers.length === 0) {
    throw new Error('Geçerli bir cep telefonu numarası bulunamadı (Örn: 05XX XXX XX XX).');
  }

  const tenantId =
    (typeof window !== 'undefined' && localStorage.getItem('esila_tenant_id')) || '1111111111';

  const iys = options?.iys ?? (settings?.sms_iys === '1' ? '1' : '0');
  const iysList = options?.iysList ?? (settings?.sms_iys_list === 'TACIR' ? 'TACIR' : 'BIREYSEL');

  const response = await fetch('/api/send-sms', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tenantId,
    },
    body: JSON.stringify({
      receivers: cleanReceivers,
      message: trimmedMessage,
      sender: senderId,
      iys,
      iysList,
      sendDateTime: options?.sendDateTime || undefined,
      // Optional unsaved credentials override when testing before saving Settings
      apiKey,
      apiHash,
    }),
  });

  const rawText = await response.text();
  let result: any = null;
  try {
    result = JSON.parse(rawText);
  } catch {
    result = { success: false, error: rawText || 'Sunucudan geçersiz yanıt alındı.' };
  }

  if (!response.ok || result?.success === false) {
    const errMsg =
      result?.error ||
      result?.response?.status?.message ||
      `SMS gönderilemedi (HTTP ${response.status})`;
    throw new Error(errMsg);
  }

  const statusCode = result?.response?.status?.code;
  if (statusCode !== undefined && Number(statusCode) !== 200) {
    throw new Error(
      result?.error ||
        result?.response?.status?.message ||
        `İleti Merkezi SMS hatası (Kod: ${statusCode})`
    );
  }

  return result;
};

export const checkSmsBalance = async (settings?: any): Promise<SmsBalanceResult> => {
  const tenantId =
    (typeof window !== 'undefined' && localStorage.getItem('esila_tenant_id')) || '1111111111';

  const response = await fetch('/api/sms/balance', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tenantId,
    },
    body: JSON.stringify({
      apiKey: String(settings?.sms_api_key || '').trim() || undefined,
      apiHash: String(settings?.sms_api_hash || '').trim() || undefined,
    }),
  });

  const data = await response.json().catch(() => ({
    success: false,
    error: 'Sunucudan geçersiz yanıt alındı.',
  }));

  if (!response.ok || !data?.success) {
    return {
      success: false,
      error: data?.error || 'Bakiye sorgulanamadı.',
    };
  }

  return {
    success: true,
    amount: Number(data.amount ?? 0),
    sms: Number(data.sms ?? 0),
    message: data.message,
  };
};
