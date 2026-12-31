import { apiFetch } from './api';

export type PaytrModule = 'teklif' | 'hizlisatis' | 'ariza' | 'cari' | 'genel';

export interface PaytrBasketItemInput {
  name: string;
  price: number;
  quantity: number;
}

export interface PaytrConfigSummary {
  vkn: string;
  enabled: boolean;
  merchantId: string;
  merchantKeyMasked: string;
  merchantSaltMasked: string;
  hasMerchantKey: boolean;
  hasMerchantSalt: boolean;
  isConfigured: boolean;
  testMode: boolean;
  noInstallment: boolean;
  maxInstallment: number;
  currency: 'TL' | 'USD' | 'EUR' | 'GBP';
  defaultCashAccountId: string;
  usePaytrLinkApi: boolean;
  callbackUrlOverride: string;
  updatedAt?: string;
}

export interface PaytrPaymentItem {
  id: string;
  linkId: string;
  merchantOid: string;
  module: PaytrModule;
  entityId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  title: string;
  description: string;
  amount: number;
  paidAmount: number;
  currency: 'TL' | 'USD' | 'EUR' | 'GBP';
  status: 'pending' | 'success' | 'failed' | 'cancelled';
  paymentType: string;
  installmentCount: number;
  paytrLinkUrl: string;
  hostedLinkUrl: string;
  failedReason: string;
  testMode: boolean;
  createdAt: string;
  paidAt: string;
  kasaPosted?: boolean;
  cariPosted?: boolean;
  kasaAccountId?: string;
}

export interface PaytrAccountingSyncResult {
  kasaPosted: boolean;
  kasaAlreadyPosted: boolean;
  kasaAccountId: string;
  cashTxId: string;
  cariPosted: boolean;
  cariAlreadyPosted: boolean;
  customerId: string;
  customerTxId: string;
  amount: number;
}

export async function fetchPaytrConfig(): Promise<{
  success: boolean;
  config?: PaytrConfigSummary;
  callbackUrl?: string;
  okUrl?: string;
  failUrl?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/paytr/config');
  return res.json();
}

export async function savePaytrConfigClient(payload: {
  enabled: boolean;
  merchantId: string;
  merchantKey?: string;
  merchantSalt?: string;
  testMode: boolean;
  noInstallment: boolean;
  maxInstallment: number;
  currency: 'TL' | 'USD' | 'EUR' | 'GBP';
  defaultCashAccountId?: string;
  usePaytrLinkApi: boolean;
  callbackUrlOverride?: string;
}): Promise<{ success: boolean; config?: PaytrConfigSummary; callbackUrl?: string; error?: string }> {
  const res = await apiFetch('/api/paytr/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function testPaytrConnectionClient(payload?: {
  merchantId?: string;
  merchantKey?: string;
  merchantSalt?: string;
}): Promise<{ success: boolean; message?: string; error?: string }> {
  const res = await apiFetch('/api/paytr/test-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  return res.json();
}

export async function createPaytrIframe(payload: {
  module: PaytrModule;
  entityId?: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  title: string;
  description?: string;
  amount: number;
  currency?: string;
  basket?: PaytrBasketItemInput[];
  noInstallment?: boolean;
  maxInstallment?: number;
}): Promise<{
  success: boolean;
  token?: string;
  iframeUrl?: string;
  merchantOid?: string;
  linkId?: string;
  hostedLinkUrl?: string;
  testMode?: boolean;
  payment?: PaytrPaymentItem;
  error?: string;
  errorCode?: string;
  diagnostics?: {
    stage?: string;
    testMode?: boolean;
    httpStatus?: number;
    timestamp?: string;
  };
}> {
  const res = await apiFetch('/api/paytr/create-iframe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function createPaytrPaymentLink(payload: {
  module: PaytrModule;
  entityId?: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  title: string;
  description?: string;
  amount: number;
  currency?: string;
  maxInstallment?: number;
  basket?: PaytrBasketItemInput[];
}): Promise<{
  success: boolean;
  linkUrl?: string;
  hostedLinkUrl?: string;
  paytrLinkUrl?: string;
  paytrLinkWarning?: string;
  merchantOid?: string;
  linkId?: string;
  payment?: PaytrPaymentItem;
  error?: string;
}> {
  const res = await apiFetch('/api/paytr/create-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function sendPaytrPaymentLink(payload: {
  linkId?: string;
  merchantOid?: string;
  channel: 'email' | 'whatsapp' | 'both';
  email?: string;
  phone?: string;
  customMessage?: string;
}): Promise<{
  success: boolean;
  emailSent?: boolean;
  whatsappSent?: boolean;
  emailError?: string;
  whatsappError?: string;
  whatsappWebUrl?: string;
  messageText?: string;
  linkUrl?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/paytr/send-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchPaytrPayments(filters?: {
  module?: string;
  customerId?: string;
  entityId?: string;
  status?: string;
  limit?: number;
}): Promise<{ success: boolean; payments?: PaytrPaymentItem[]; error?: string }> {
  const params = new URLSearchParams();
  if (filters?.module) params.set('module', filters.module);
  if (filters?.customerId) params.set('customerId', filters.customerId);
  if (filters?.entityId) params.set('entityId', filters.entityId);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  const res = await apiFetch(`/api/paytr/payments${qs ? `?${qs}` : ''}`);
  return res.json();
}

export async function fetchPaytrPaymentStatus(
  merchantOid: string
): Promise<{ success: boolean; payment?: PaytrPaymentItem; error?: string }> {
  const res = await apiFetch(`/api/paytr/payments/${encodeURIComponent(merchantOid)}`);
  return res.json();
}

export async function syncPaytrPaymentAccounting(
  merchantOid: string
): Promise<{
  success: boolean;
  payment?: PaytrPaymentItem;
  accounting?: PaytrAccountingSyncResult;
  message?: string;
  error?: string;
}> {
  const res = await apiFetch(`/api/paytr/payments/${encodeURIComponent(merchantOid)}/sync-accounting`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return res.json();
}
