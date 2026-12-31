import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Customer, CustomerTransaction, CashTransaction, Personnel, Order, OrderStatus, Proposal, ProposalStatus, Settings, Product, User, ServiceTicket, JobApplication, ReminderNote, BOM, WorkOrder, AppNotification, AttendanceRecord, SalaryAdjustment, PersonnelKPI, PersonnelTask, MeetingNote, Campaign, BankAccount, PayrollApproval, PerformanceScore, EDespatch, EProducerReceipt } from '../types';
import { primeApiCache, invalidateApiCache } from './api';
import { sanitizeClientPayload } from './securityGuard';
import { getTenantSessionToken } from './sessionToken';

const safeJSONParse = (val: any, defaultVal: any = []) => {
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch(e) { return defaultVal; }
  }
  return val || defaultVal;
};

function normalizeCustomerRecord(d: any): Customer {
  const rawType = String(d?.type || '').trim();
  let normalizedType: 'Alıcı' | 'Satıcı' = 'Alıcı';
  if (rawType === 'Satıcı' || rawType.toLowerCase() === 'tedarikçi' || rawType.toLowerCase() === 'satici') {
    normalizedType = 'Satıcı';
  } else if (rawType === 'Alıcı' || rawType.toLowerCase() === 'müşteri' || rawType.toLowerCase() === 'alici') {
    normalizedType = 'Alıcı';
  } else {
    const nameHint = `${d?.name || ''} ${d?.companyName || ''}`.toLowerCase();
    if (nameHint.includes('satıcı') || nameHint.includes('tedarik')) {
      normalizedType = 'Satıcı';
    }
  }
  return {
    ...d,
    type: normalizedType,
    customerType: d?.customerType === 'Tüzel' ? 'Tüzel' : 'Şahıs',
    status: d?.status === 'Pasif' ? 'Pasif' : 'Aktif',
    balance: Number(d?.balance) || 0,
    isLead: Boolean(d?.isLead),
    riskLimit: d?.riskLimit !== undefined && d?.riskLimit !== null && Number(d.riskLimit) > 0 ? Number(d.riskLimit) : undefined,
    installments: safeJSONParse(d?.installments, []),
  };
}

const PLACEHOLDER_COMPANY_VALUES: Record<string, Set<string>> = {
  companyName: new Set([
    'esila örnek şirket ltd. şti.',
    'esila ornek sirket ltd. sti.',
    'firma adı',
    'firma adi',
    'örnek şirket',
    'ornek sirket',
  ]),
  address: new Set([
    'örnek mah. atatürk cad. no:1, istanbul',
    'ornek mah. ataturk cad. no:1, istanbul',
  ]),
  phone: new Set(['0850 123 45 67', '08501234567']),
  email: new Set(['info@esila.com']),
  taxOffice: new Set(['marmara kurumlar v.d.', 'marmara kurumlar vd']),
  taxNumber: new Set(['1234567890']),
};

function isPlaceholderCompanyField(field: string, value: any): boolean {
  if (value === null || value === undefined) return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  const set = PLACEHOLDER_COMPANY_VALUES[field];
  return Boolean(set && set.has(trimmed.toLocaleLowerCase('tr-TR')));
}

function buildTenantAddressText(tenant: any): string {
  if (!tenant || typeof tenant !== 'object') return '';
  const addr = String(tenant.address || '').trim();
  const district = String(tenant.district || '').trim();
  const city = String(tenant.city || '').trim();
  if (!addr) {
    return [district, city].filter(Boolean).join(' / ');
  }
  const lowerAddr = addr.toLocaleLowerCase('tr-TR');
  const extras: string[] = [];
  if (district && !lowerAddr.includes(district.toLocaleLowerCase('tr-TR'))) {
    extras.push(district);
  }
  if (city && !lowerAddr.includes(city.toLocaleLowerCase('tr-TR'))) {
    extras.push(city);
  }
  return extras.length > 0 ? `${addr} - ${extras.join(' - ')}` : addr;
}

export function applyTenantFallbackToSettings(
  setting: Partial<Settings> | null | undefined,
  tenantInfo: any,
  tenantId?: string
): Partial<Settings> {
  const next: Record<string, any> = { ...(setting || {}) };
  const tenant = tenantInfo && typeof tenantInfo === 'object' ? tenantInfo : {};
  const tenantName = String(tenant.name || tenant.companyName || '').trim();
  const tenantVkn = String(tenant.vkn || tenantId || '').trim();
  const tenantEmail = String(tenant.email || '').trim();
  const tenantPhone = String(tenant.phone || '').trim();
  const tenantAddress = buildTenantAddressText(tenant);
  const tenantTaxOffice = String(tenant.taxOffice || '').trim();

  if (isPlaceholderCompanyField('companyName', next.companyName)) {
    next.companyName = tenantName || '';
  }
  if (isPlaceholderCompanyField('taxNumber', next.taxNumber)) {
    next.taxNumber = tenantVkn || '';
  }
  if (isPlaceholderCompanyField('email', next.email)) {
    next.email = tenantEmail || '';
  }
  if (isPlaceholderCompanyField('phone', next.phone)) {
    next.phone = tenantPhone || '';
  }
  if (isPlaceholderCompanyField('address', next.address)) {
    next.address = tenantAddress || '';
  }
  if (isPlaceholderCompanyField('taxOffice', next.taxOffice)) {
    next.taxOffice = tenantTaxOffice || '';
  }
  return next as Partial<Settings>;
}

const DEFAULT_SETTINGS: Settings = {
  companyName: '',
  address: '',
  phone: '',
  email: '',
  taxOffice: '',
  taxNumber: '',
  companyLogo: '',
  smtp_host: 'smtp.gmail.com',
  smtp_port: '587',
  smtp_user: 'bildirim@esila.com',
  smtp_pass: '',
  sms_token: 'A1B2-C3D4-E5F6',
  sms_sender_id: 'ESILA',
  printer_header_text: 'Esila Ticari',
  printer_footer_text: 'Bizi tercih ettiğiniz için teşekkürler!',
  
  prefix_customer: 'CAR',
  next_customer_id: 1001,
  prefix_order: 'SIP',
  next_order_id: 1001,
  prefix_offer: 'TEK',
  next_offer_id: 1001,
  prefix_product: 'URN',
  next_product_id: 1001,
  prefix_personnel: 'PER',
  next_personnel_id: 1001,
  sales_document_mode: 'bilgi_fisi',
  earsiv80_title: 'E-ARŞİV FATURA',
  earsiv80_subtitle: 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ',
  earsiv80_show_qr: true,
  earsiv80_show_ettn: true,
  earsiv80_show_kdv_breakdown: true,
  earsiv80_show_words_total: true,
  earsiv80_show_waybill_note: true,
  earsiv80_legal_note: "509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.",
  printer_connection_type: 'browser',
  printer_network_port: 9100,
  printer_char_width: 48,
  printer_codepage: 'CP857',
  printer_auto_cut: true,
  printer_open_drawer: false,
  printer_copies: 1,
  printer_auto_print_pos: true,
  plumbingChecklistTemplate: ['Filtre Kontrolü', 'Boru Sızıntı Kontrolü', 'Su Basıncı Testi', 'Vana Kontrolü', 'Ekipman Temizliği'],
};

let globalSettings: Settings = { ...DEFAULT_SETTINGS };

function loadCachedUser(): User[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem('esila_current_user');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.id) {
      return [{
        ...parsed,
        permissions: typeof parsed.permissions === 'string' ? safeJSONParse(parsed.permissions, {}) : parsed.permissions
      } as User];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function persistCachedUser(user: any) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !user) return;
    const { passwordHash: _ignored, ...safeUser } = user;
    localStorage.setItem('esila_current_user', JSON.stringify(safeUser));
  } catch {
    // ignore storage errors
  }
}

let globalWarehouses: any[] = [];
let globalCustomers: Customer[] = [];
let globalUsers: User[] = loadCachedUser();
let globalProducts: Product[] = [];
let globalTransactions: CustomerTransaction[] = [];
let globalCashTransactions: CashTransaction[] = [];
let globalBankAccounts: BankAccount[] = [];
let globalPersonnel: Personnel[] = [];
let globalJobApplications: JobApplication[] = [];
let globalServiceTickets: ServiceTicket[] = [];
let globalReminderNotes: ReminderNote[] = [];
let globalNotifications: AppNotification[] = [];
let globalAttendance: AttendanceRecord[] = [];
let globalPayrollApprovals: PayrollApproval[] = [];
let globalSalaryAdjustments: SalaryAdjustment[] = [];
let globalPersonnelTasks: PersonnelTask[] = [];
let globalPersonnelKPIs: PersonnelKPI[] = [];
let globalMeetingNotes: MeetingNote[] = [];
let globalChequeNotes: any[] = [];

let globalCampaigns: Campaign[] = [];
export interface SuspendedCart {
  id: string;
  name: string;
  date: string;
  items: { product: Product; quantity: number; discount: number }[];
  customerId: string;
}
let globalSuspendedCarts: SuspendedCart[] = [];
export interface Waybill {
  id: string;
  supplierId: string;
  documentNo: string;
  date: string;
  items: { productId: string; quantity: number; price: number }[];
  totalAmount: number;
}
let globalWaybills: Waybill[] = [];
let globalProposals: Proposal[] = [];
export interface EInvoice {
  id: string;
  uuid?: string;
  orderId: string;
  customerName: string;
  amount: number;
  type: string;
  invoiceType?: string;
  scenario: string;
  date: string;
  status: 'Taslak' | 'Gönderildi' | 'Hatalı' | 'Bekliyor' | 'Onaylandı' | 'Reddedildi';
  currency?: string;
  exchangeRate?: number;
  exceptionCode?: string;
  isProcessed?: boolean;
  notes?: string;
}
let globalEInvoices: EInvoice[] = [];
let globalEDespatches: EDespatch[] = [];
let globalEProducerReceipts: EProducerReceipt[] = [];
let globalOrders: Order[] = [];

let globalBoms: BOM[] = [];
let globalWorkOrders: WorkOrder[] = [];

let globalPurchaseRequests: any[] = [];
let globalDocuments: any[] = [];

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}


// ETag conditional GET cache to avoid re-downloading unchanged JSON payloads
const etagCache = new Map<string, { etag: string; bodyText: string }>();
const objectSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

// Track in-flight customer mutations so concurrent /api/bootstrap responses cannot overwrite newly added/edited customers
const pendingCustomerUpserts = new Map<string, Customer>();
const pendingCustomerDeletes = new Set<string>();

function invalidateEtagEntries(table?: string) {
  for (const key of Array.from(etagCache.keys())) {
    if (
      key.includes('/api/bootstrap') ||
      (table && key.includes(`/api/${table}`))
    ) {
      etagCache.delete(key);
    }
  }
}

// Use this for all API requests to pass the tenant context
async function apiFetch(input: RequestInfo, init?: RequestInit) {
  const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
  const userId = localStorage.getItem('esila_user_id') || '';
  const method = (init?.method || 'GET').toUpperCase();
  const url = typeof input === 'string' ? input : input.url;
  const cacheKey = `${tenantId}:${url}`;

  const headers = new Headers(init?.headers || {});
  headers.set('x-tenant-id', tenantId);
  if (userId) {
    headers.set('x-user-id', userId);
  }
  const sessionToken = getTenantSessionToken();
  if (sessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }

  if (method === 'GET') {
    const cached = etagCache.get(cacheKey);
    if (cached?.etag) {
      headers.set('If-None-Match', cached.etag);
    }
  }

  const response = await fetch(input, { ...init, headers, credentials: 'include' });

  if (method === 'GET') {
    const cached = etagCache.get(cacheKey);
    if (response.status === 304 && cached) {
      return new Response(cached.bodyText, {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (response.ok) {
      const etag = response.headers.get('ETag');
      if (etag) {
        try {
          const clonedText = await response.clone().text();
          etagCache.set(cacheKey, { etag, bodyText: clonedText });
        } catch (_e) {}
      }
    }
  }

  return response;
}

async function fetchWithSingleRetry(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await apiFetch(url, init);
    if (res.ok || (res.status >= 400 && res.status < 500)) {
      return res;
    }
  } catch {
    // network error -> retry once below
  }
  await new Promise((r) => setTimeout(r, 500));
  return apiFetch(url, init);
}

async function syncArray(table: string, oldArray: any[], newArray: any[]) {
  try {
    const oldIds = new Set(oldArray.map(x => String(x.id)));
    const newIds = new Set(newArray.map(x => String(x.id)));
    let mutated = false;
    
    // Deletes
    for (const item of oldArray) {
      const itemId = String(item.id);
      if (!newIds.has(itemId)) {
        mutated = true;
        if (table === 'customers') {
          pendingCustomerUpserts.delete(itemId);
          pendingCustomerDeletes.add(itemId);
        }
        fetchWithSingleRetry(`/api/${table}/${encodeURIComponent(itemId)}`, { method: 'DELETE' })
          .then((res) => {
            if (!res.ok) {
              console.error(`DELETE /api/${table}/${itemId} failed (${res.status})`);
            }
          })
          .catch(console.error)
          .finally(() => {
            if (table === 'customers') {
              pendingCustomerDeletes.delete(itemId);
            }
            invalidateEtagEntries(table);
          });
      }
    }
    
    // Inserts and Updates
    for (const item of newArray) {
      const itemId = String(item.id);
      if (!oldIds.has(itemId)) {
        mutated = true;
        const cleanItem = sanitizeClientPayload(item);
        if (table === 'customers') {
          pendingCustomerDeletes.delete(itemId);
          pendingCustomerUpserts.set(itemId, normalizeCustomerRecord(cleanItem));
        }
        fetchWithSingleRetry(`/api/${table}`, { 
          method: 'POST', 
          headers: { 'Content-Type': 'application/json' }, 
          body: JSON.stringify(cleanItem) 
        })
          .then(async (res) => {
            if (!res.ok) {
              const errText = await res.text().catch(() => '');
              console.error(`POST /api/${table} failed (${res.status}):`, errText);
              let parsedErr = '';
              try {
                const parsed = JSON.parse(errText);
                if (parsed?.error) parsedErr = String(parsed.error);
              } catch {}
              if (res.status === 400 && parsedErr) {
                toast.error(parsedErr);
              } else if (table === 'customers') {
                toast.error('Cari kaydı sunucuya yazılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
              }
            }
          })
          .catch((err) => {
            console.error(`POST /api/${table} network error:`, err);
            if (table === 'customers') {
              toast.error('Cari kaydedilirken bağlantı hatası oluştu.');
            }
          })
          .finally(() => {
            if (table === 'customers') {
              pendingCustomerUpserts.delete(itemId);
            }
            invalidateEtagEntries(table);
          });
      } else {
        const oldItem = oldArray.find(x => String(x.id) === itemId);
        if (JSON.stringify(oldItem) !== JSON.stringify(item)) {
          mutated = true;
          const cleanItem = sanitizeClientPayload(item);
          if (table === 'customers') {
            pendingCustomerDeletes.delete(itemId);
            pendingCustomerUpserts.set(itemId, normalizeCustomerRecord(cleanItem));
          }
          fetchWithSingleRetry(`/api/${table}/${encodeURIComponent(itemId)}`, { 
            method: 'PUT', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify(cleanItem) 
          })
            .then(async (res) => {
              if (!res.ok) {
                const errText = await res.text().catch(() => '');
                console.error(`PUT /api/${table}/${itemId} failed (${res.status}):`, errText);
                if (table === 'customers') {
                  toast.error('Cari güncellemesi sunucuya kaydedilemedi.');
                }
              }
            })
            .catch((err) => {
              console.error(`PUT /api/${table}/${itemId} network error:`, err);
            })
            .finally(() => {
              if (table === 'customers') {
                pendingCustomerUpserts.delete(itemId);
              }
              invalidateEtagEntries(table);
            });
        }
      }
    }

    if (mutated) {
      invalidateEtagEntries(table);
    }

    if (table === 'products' || table === 'warehouses' || table === 'categories' || table === 'brands') {
      invalidateApiCache(`/api/${table}`);
    }
  } catch (err) {
    console.error("Sync error:", err);
  }
}

async function syncObject(table: string, oldObj: any, newObj: any) {
  try {
    if (JSON.stringify(oldObj) !== JSON.stringify(newObj)) {
      const existingTimer = objectSyncTimers.get(table);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        objectSyncTimers.delete(table);
        const cleanObj = sanitizeClientPayload(newObj);
        const targetId = String((newObj as any)?.id || 1);
        invalidateEtagEntries(table);
        apiFetch(`/api/${table}/${encodeURIComponent(targetId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cleanObj)
        })
          .then(async (res) => {
            if (!res.ok) {
              const errData = await res.json().catch(() => ({}));
              console.error(`PUT /api/${table}/${targetId} failed:`, res.status, errData?.error || '');
            }
          })
          .catch(console.error)
          .finally(() => invalidateEtagEntries(table));
      }, 250);
      objectSyncTimers.set(table, timer);
    }
  } catch (err) {
    console.error("Sync object error:", err);
  }
}

export async function saveSettingsNow(newSettings: Settings): Promise<{ ok: boolean; error?: string }> {
  const existingTimer = objectSyncTimers.get('settings');
  if (existingTimer) {
    clearTimeout(existingTimer);
    objectSyncTimers.delete('settings');
  }
  globalSettings = { ...newSettings };
  emit();
  try {
    const cleanObj = sanitizeClientPayload(newSettings);
    const targetId = String((newSettings as any)?.id || 1);
    invalidateEtagEntries('settings');
    const res = await apiFetch(`/api/settings/${encodeURIComponent(targetId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanObj)
    });
    invalidateEtagEntries('settings');
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData?.error || `Sunucu hatası (${res.status})` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Sunucuya bağlanılamadı.' };
  }
}

let isInitialized = false;
let isCoreLoaded = false;
let activeBootstrapPromise: Promise<any> | null = null;
let cachedTenantInfo: any = null;
let lastBootstrappedTenantId: string | null = null;

export const getBootstrappedTenantInfo = () => cachedTenantInfo;

export function setLoggedInUser(user: any) {
  if (!user) return;
  const normalized: User = {
    ...user,
    permissions: typeof user.permissions === 'string' ? safeJSONParse(user.permissions, {}) : user.permissions
  };
  persistCachedUser(normalized);
  const existingIdx = globalUsers.findIndex(u => String(u.id) === String(normalized.id));
  if (existingIdx >= 0) {
    globalUsers = globalUsers.map((u, idx) => (idx === existingIdx ? normalized : u));
  } else {
    globalUsers = [normalized, ...globalUsers];
  }
  emit();
}

export function clearSessionStore() {
  isInitialized = false;
  isCoreLoaded = false;
  activeBootstrapPromise = null;
  cachedTenantInfo = null;
  lastBootstrappedTenantId = null;
  globalSettings = { ...DEFAULT_SETTINGS };
  globalUsers = [];
  globalCustomers = [];
  globalProducts = [];
  globalWarehouses = [];
  globalTransactions = [];
  globalCashTransactions = [];
  globalOrders = [];
  globalProposals = [];
  globalEInvoices = [];
  globalEDespatches = [];
  globalEProducerReceipts = [];
  etagCache.clear();
  invalidateApiCache();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem('esila_current_user');
    }
  } catch {}
  emit();
}

export const refreshProposalsFromServer = async () => {
  // Skip background polling when browser tab is hidden
  if (typeof document !== 'undefined' && document.hidden) return;
  try {
    const res = await apiFetch('/api/proposals');
    if (res.ok) {
      const data = await res.json();
      globalProposals = data.map((d: any) => {
        const parsedItems = safeJSONParse(d.items, []);
        const fixedItems = parsedItems.map((i: any) => ({
          ...i,
          price: Number(i.price !== undefined ? i.price : (i.unitPrice || 0))
        }));
        return { ...d, items: fixedItems, total: Number(d.total !== undefined ? d.total : (d.totalAmount || 0)) };
      });
      emit();
    }
  } catch (e) {
    console.error(e);
  }
};

export const refreshAccountingFromServer = async () => {
  try {
    invalidateApiCache();
    const [custRes, ctxRes, cashRes, bankRes] = await Promise.all([
      apiFetch('/api/customers'),
      apiFetch('/api/customer_transactions'),
      apiFetch('/api/cash_transactions'),
      apiFetch('/api/bank_accounts'),
    ]);

    if (custRes.ok) {
      const data = await custRes.json();
      if (Array.isArray(data)) {
        globalCustomers = data
          .map((d: any) => normalizeCustomerRecord(d))
          .filter((c: Customer) => !pendingCustomerDeletes.has(String(c.id)));
      }
    }
    if (ctxRes.ok) {
      const data = await ctxRes.json();
      if (Array.isArray(data)) {
        globalTransactions = data.map((d: any) => ({ ...d, amount: Number(d.amount) || 0 }));
      }
    }
    if (cashRes.ok) {
      const data = await cashRes.json();
      if (Array.isArray(data)) {
        globalCashTransactions = data.map((d: any) => ({ ...d, amount: Number(d.amount) || 0 }));
      }
    }
    if (bankRes.ok) {
      const data = await bankRes.json();
      if (Array.isArray(data)) {
        globalBankAccounts = data.map((b: any) => ({ ...b, balance: Number(b.balance) || 0 }));
      }
    }
    emit();
  } catch (e) {
    console.error('refreshAccountingFromServer error:', e);
  }
};

export async function initializeStore(force = false): Promise<any> {
  const currentTenantId = typeof window !== 'undefined' ? (localStorage.getItem('esila_tenant_id') || '1111111111') : '1111111111';
  const isTenantSwitch = Boolean(lastBootstrappedTenantId && lastBootstrappedTenantId !== currentTenantId);
  if (isTenantSwitch) {
    // Switching tenants: reset stale records from previous tenant while keeping logged-in user
    globalSettings = { ...DEFAULT_SETTINGS };
    globalCustomers = [];
    globalProducts = [];
    globalWarehouses = [];
    globalTransactions = [];
    globalCashTransactions = [];
    globalOrders = [];
    globalProposals = [];
    globalEInvoices = [];
    globalEDespatches = [];
    globalEProducerReceipts = [];
    etagCache.clear();
    invalidateApiCache();
    isInitialized = false;
    isCoreLoaded = false;
  }

  if (isInitialized && !force) return cachedTenantInfo;
  if (activeBootstrapPromise) return activeBootstrapPromise;
  isInitialized = true;
  lastBootstrappedTenantId = currentTenantId;

  activeBootstrapPromise = (async () => {
    try {
      const coreTables = [
        { name: 'users', ref: (data: any) => {
          const mapped = data.map((u: any) => ({
            ...u,
            permissions: typeof u.permissions === 'string' ? safeJSONParse(u.permissions, {}) : u.permissions
          }));
          if (mapped.length > 0) {
            globalUsers = mapped;
            const loggedInId = typeof window !== 'undefined' ? localStorage.getItem('esila_user_id') : null;
            const matched = mapped.find((u: any) => String(u.id) === String(loggedInId)) || mapped[0];
            if (matched) persistCachedUser(matched);
          }
        } },
        { name: 'settings', ref: (data: any) => { 
          const list = Array.isArray(data) ? data : [];
          const rawSetting =
            list.find((r: any) => String(r?.efatura_username || '').trim() && String(r?.efatura_password || '').trim()) ||
            list[list.length - 1] ||
            list[0] ||
            {};
          const setting = applyTenantFallbackToSettings(rawSetting, cachedTenantInfo, currentTenantId);
          const prevSameTenant = !isTenantSwitch ? globalSettings : ({} as Partial<Settings>);
          globalSettings = {
            ...DEFAULT_SETTINGS,
            ...setting,
            efatura_username: String(setting.efatura_username || '').trim() || String(prevSameTenant.efatura_username || '').trim() || '',
            efatura_password: String(setting.efatura_password || '').trim() || String(prevSameTenant.efatura_password || '').trim() || '',
            efatura_apikey: String(setting.efatura_apikey || '').trim() || String(prevSameTenant.efatura_apikey || '').trim() || '',
            efatura_gb_alias: String(setting.efatura_gb_alias || '').trim() || String(prevSameTenant.efatura_gb_alias || '').trim() || '',
            efatura_pk_alias: String(setting.efatura_pk_alias || '').trim() || String(prevSameTenant.efatura_pk_alias || '').trim() || '',
            plumbingChecklistTemplate: typeof setting.plumbingChecklistTemplate === 'string' ? safeJSONParse(setting.plumbingChecklistTemplate, ['Filtre Kontrolü', 'Boru Sızıntı Kontrolü', 'Su Basıncı Testi', 'Vana Kontrolü', 'Ekipman Temizliği']) : (setting.plumbingChecklistTemplate || ['Filtre Kontrolü', 'Boru Sızıntı Kontrolü', 'Su Basıncı Testi', 'Vana Kontrolü', 'Ekipman Temizliği'])
          };
        } },
        { name: 'customers', ref: (data: any) => {
          const serverNormalized = (data || [])
            .map((d: any) => normalizeCustomerRecord(d))
            .filter((c: Customer) => !pendingCustomerDeletes.has(String(c.id)));
          const byId = new Map<string, Customer>();
          for (const c of serverNormalized) {
            byId.set(String(c.id), c);
          }
          // Preserve any locally created/edited customers whose POST/PUT is still in flight
          for (const [id, pendingCust] of pendingCustomerUpserts.entries()) {
            byId.set(id, pendingCust);
          }
          globalCustomers = Array.from(byId.values());
        } },
        { name: 'products', ref: (data: any) => {
          const mapped = data.map((d: any) => ({
            ...d,
            status: d?.status === 'Pasif' ? 'Pasif' : 'Aktif',
            showInQuickSale: !!d.showInQuickSale,
            warehouseStocks: safeJSONParse(d.warehouseStocks, []),
            variants: safeJSONParse(d.variants, [])
          }));
          globalProducts = mapped;
          primeApiCache('/api/products', mapped);
        } },
        { name: 'categories', ref: (data: any) => { primeApiCache('/api/categories', data); } },
        { name: 'brands', ref: (data: any) => { primeApiCache('/api/brands', data); } },
        { name: 'warehouses', ref: (data: any) => {
          globalWarehouses = data;
          primeApiCache('/api/warehouses', data);
        } },
      ];

      const secondaryTables = [
        { name: 'customer_transactions', ref: (data: any) => { globalTransactions = data.map((d: any) => ({ ...d, amount: Number(d.amount) || 0 })); } },
        { name: 'cash_transactions', ref: (data: any) => { globalCashTransactions = data.map((d: any) => ({ ...d, amount: Number(d.amount) || 0 })); } },
        { name: 'boms', ref: (data: any) => { 
          globalBoms = data.map((d: any) => ({
            ...d,
            items: safeJSONParse(d.items, []),
            isActive: d.isActive == 1 || d.isActive === true
          })); 
        } },
        { name: 'work_orders', ref: (data: any) => { globalWorkOrders = data; } },
        { name: 'bank_accounts', ref: (data: any) => { globalBankAccounts = data.map((b: any) => ({ ...b, balance: Number(b.balance) || 0 })); } },
        { name: 'personnel', ref: (data: any) => { 
          globalPersonnel = data.map((p: any) => ({
            ...p,
            records: safeJSONParse(p.records, []),
            payrollRecords: safeJSONParse(p.payrollRecords, []),
            fixtures: safeJSONParse(p.fixtures, []),
            payrolls: safeJSONParse(p.payrolls, []),
            leaveRecords: safeJSONParse(p.leaveRecords, [])
          })); 
        } },
        { name: 'job_applications', ref: (data: any) => { globalJobApplications = data; } },
        { name: 'attendance', ref: (data: any) => { globalAttendance = data; } },
        { name: 'payroll_approvals', ref: (data: any) => { globalPayrollApprovals = data; } },
        { name: 'salary_adjustments', ref: (data: any) => { globalSalaryAdjustments = data; } },
        { name: 'personnel_tasks', ref: (data: any) => { globalPersonnelTasks = data; } },
        { name: 'documents', ref: (data: any) => {
          globalDocuments = data.map((d: any) => ({
            ...d,
            tags: safeJSONParse(d.tags, [])
          }));
        } },
        { name: 'orders', ref: (data: any) => { 
          globalOrders = data.map((d: any) => {
            const parsedItems = safeJSONParse(d.items, []);
            const fixedItems = parsedItems.map((i: any) => ({
              ...i,
              productName: i.productName || i.name || '',
              price: Number(i.price !== undefined ? i.price : (i.unitPrice || 0))
            }));
            return { ...d, items: fixedItems, total: Number(d.total !== undefined ? d.total : (d.totalAmount || 0)) };
          }); 
        } },
        { name: 'proposals', ref: (data: any) => { 
          globalProposals = data.map((d: any) => {
            const parsedItems = safeJSONParse(d.items, []);
            const fixedItems = parsedItems.map((i: any) => ({
              ...i, 
              price: Number(i.price !== undefined ? i.price : (i.unitPrice || 0))
            }));
            return { ...d, items: fixedItems, total: Number(d.total !== undefined ? d.total : (d.totalAmount || 0)) };
          }); 
        } },
        { name: 'e_invoices', ref: (data: any) => {
          globalEInvoices = data.map((d: any) => ({
            ...d,
            amount: Number(d.amount) || 0,
            subTotal: d.subTotal !== undefined && d.subTotal !== null ? Number(d.subTotal) : undefined,
            taxTotal: d.taxTotal !== undefined && d.taxTotal !== null ? Number(d.taxTotal) : undefined,
            total: d.total !== undefined && d.total !== null ? Number(d.total) : undefined,
            items: safeJSONParse(d.items, []),
            isProcessed: d.isProcessed == 1 || d.isProcessed === true || d.isProcessed === 'true'
          }));
        } },
        { name: 'e_despatches', ref: (data: any) => {
          globalEDespatches = (Array.isArray(data) ? data : []).map((d: any) => ({
            ...d,
            direction: d.direction === 'inbox' ? 'inbox' : 'outbox',
            totalQuantity: Number(d.totalQuantity) || 0,
            totalAmount: Number(d.totalAmount) || 0,
            items: safeJSONParse(d.items, []),
            drivers: safeJSONParse(d.drivers, []),
            carrier: typeof d.carrier === 'string' ? safeJSONParse(d.carrier, null) : (d.carrier || null),
            deliveryAddress: typeof d.deliveryAddress === 'string' ? safeJSONParse(d.deliveryAddress, undefined) : d.deliveryAddress,
            warehouseReceiptLines: safeJSONParse(d.warehouseReceiptLines, []),
            isGibVirtualPk: d.isGibVirtualPk == 1 || d.isGibVirtualPk === true || d.isGibVirtualPk === 'true',
          }));
        } },
        { name: 'e_producer_receipts', ref: (data: any) => {
          globalEProducerReceipts = (Array.isArray(data) ? data : []).map((d: any) => ({
            ...d,
            sendingType: d.sendingType === 'KAGIT' ? 'KAGIT' : 'ELEKTRONIK',
            currency: d.currency || 'TRY',
            exchangeRate: Number(d.exchangeRate) || 1,
            items: safeJSONParse(d.items, []),
            grossTotal: Number(d.grossTotal) || 0,
            gvStopajTotal: Number(d.gvStopajTotal) || 0,
            sgkTotal: Number(d.sgkTotal) || 0,
            borsaTotal: Number(d.borsaTotal) || 0,
            meraTotal: Number(d.meraTotal) || 0,
            deductionTotal: Number(d.deductionTotal) || 0,
            netPayable: Number(d.netPayable) || 0,
            isStockProcessed: d.isStockProcessed == 1 || d.isStockProcessed === true || d.isStockProcessed === 'true',
            isPurchaseRecorded: d.isPurchaseRecorded == 1 || d.isPurchaseRecorded === true || d.isPurchaseRecorded === 'true',
            isCariProcessed: d.isCariProcessed == 1 || d.isCariProcessed === true || d.isCariProcessed === 'true',
            isPaymentProcessed: d.isPaymentProcessed == 1 || d.isPaymentProcessed === true || d.isPaymentProcessed === 'true',
          }));
        } },
        { name: 'service_tickets', ref: (data: any) => {
          globalServiceTickets = data.map((d: any) => ({
            ...d,
            materialsUsed: safeJSONParse(d.materialsUsed, []),
            plumbingChecklist: safeJSONParse(d.plumbingChecklist, []),
            laborFee: Number(d.laborFee) || 0,
            taxRate: d.taxRate !== undefined && d.taxRate !== null ? Number(d.taxRate) : 20,
            totalCost: Number(d.totalCost) || 0,
            isConvertedToOrder: d.isConvertedToOrder == 1 || d.isConvertedToOrder === true || d.isConvertedToOrder === 'true',
          }));
        } },
        { name: 'reminder_notes', ref: (data: any) => {
          globalReminderNotes = data.map((d: any) => ({
            ...d,
            isCompleted: d.isCompleted == 1 || d.isCompleted === true
          }));
        } },
        { name: 'notifications', ref: (data: any) => {
          globalNotifications = data.map((d: any) => ({
            ...d,
            isRead: d.isRead == 1 || d.isRead === true
          }));
        } },
        { name: 'campaigns', ref: (data: any) => {
          globalCampaigns = data.map((d: any) => ({
            ...d,
            isActive: d.isActive == 1 || d.isActive === true
          }));
        } },
        { name: 'waybills', ref: (data: any) => {
          globalWaybills = data.map((d: any) => ({
            ...d,
            items: safeJSONParse(d.items, [])
          }));
        } },
        { name: 'purchase_requests', ref: (data: any) => { 
          globalPurchaseRequests = data.map((d: any) => ({
            ...d,
            items: safeJSONParse(d.items, [])
          }));
        } },
        { name: 'cheque_notes', ref: (data: any) => { globalChequeNotes = data; } },
        { name: 'suspended_carts', ref: (data: any) => { 
          globalSuspendedCarts = data.map((d: any) => ({
            ...d,
            items: safeJSONParse(d.items, [])
          }));
        } },
        { name: 'personnel_kpis', ref: (data: any) => { globalPersonnelKPIs = data; } },
        { name: 'meeting_notes', ref: (data: any) => {
          globalMeetingNotes = data;
        } }
      ];

      const applyPayload = (payload: Record<string, any>, tableList: { name: string; ref: (data: any) => void }[]) => {
        for (const t of tableList) {
          if (!Object.prototype.hasOwnProperty.call(payload, t.name)) continue;
          const data = payload[t.name];
          if (t.name === 'settings') {
            t.ref(Array.isArray(data) ? data : []);
          } else if (Array.isArray(data)) {
            t.ref(data);
          }
        }
      };

      // Phase 1 (FAST PATH): Fetch core tables (users, settings, customers, products, categories, brands, warehouses)
      // immediately without waiting for heavy tables like e_invoices, documents, or thousands of transactions.
      const coreRes = await apiFetch('/api/bootstrap?scope=core');
      if (coreRes.ok) {
        const corePayload = await coreRes.json();
        if (corePayload.tenantInfo) {
          cachedTenantInfo = corePayload.tenantInfo;
        }
        applyPayload(corePayload, coreTables);
        if (!Object.prototype.hasOwnProperty.call(corePayload, 'settings') && cachedTenantInfo) {
          globalSettings = {
            ...DEFAULT_SETTINGS,
            ...applyTenantFallbackToSettings(globalSettings, cachedTenantInfo, currentTenantId),
          };
        }
        isCoreLoaded = true;
        emit();

        // Phase 2 (BACKGROUND): Load remaining secondary tables without blocking Cariler/Ürünler UI
        apiFetch('/api/bootstrap?scope=secondary')
          .then(async (secRes) => {
            if (!secRes.ok) return;
            const secPayload = await secRes.json();
            applyPayload(secPayload, secondaryTables);
            if (Array.isArray(secPayload.stock_transfers)) {
              primeApiCache('/api/stock_transfers', secPayload.stock_transfers);
            }
            emit();
          })
          .catch((err) => console.error('Secondary bootstrap failed:', err));

        return cachedTenantInfo;
      }

      // Parallel fallback if /api/bootstrap is unavailable
      await Promise.all(
        coreTables.map(async (t) => {
          try {
            const res = await apiFetch(`/api/${t.name}`);
            if (res.ok) {
              const data = await res.json();
              if (Array.isArray(data)) t.ref(data);
            }
          } catch {}
        })
      );
      isCoreLoaded = true;
      emit();

      Promise.all(
        secondaryTables.map(async (t) => {
          try {
            const res = await apiFetch(`/api/${t.name}`);
            if (res.ok) {
              const data = await res.json();
              if (Array.isArray(data)) t.ref(data);
            }
          } catch {}
        })
      ).then(() => emit());

      return cachedTenantInfo;
    } catch (e) {
      console.error("Failed to initialize store", e);
      return null;
    } finally {
      activeBootstrapPromise = null;
    }
  })();

  return activeBootstrapPromise;
}

export const useAppStore = () => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick(t => t + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  return {
    get isCoreLoaded() { return isCoreLoaded; },
    get tenantInfo() { return cachedTenantInfo; },
    get users() { return globalUsers; },
    setUsers(updater: any) {
      const old = [...globalUsers];
      globalUsers = typeof updater === 'function' ? updater(globalUsers) : updater;
      syncArray('users', old, globalUsers);
      emit();
    },
    get customers() { return globalCustomers; },
    setCustomers(updater: any) {
      const old = [...globalCustomers];
      const nextRaw = typeof updater === 'function' ? updater(globalCustomers) : updater;
      globalCustomers = Array.isArray(nextRaw) ? nextRaw.map((c: any) => normalizeCustomerRecord(c)) : [];
      syncArray('customers', old, globalCustomers);
      emit();
    },
    hydrateCustomers(customersList: Customer[]) {
      globalCustomers = Array.isArray(customersList)
        ? customersList.map((c: any) => normalizeCustomerRecord(c))
        : [];
      invalidateEtagEntries('customers');
      emit();
    },
    get products() { return globalProducts; },
    setProducts(updater: any) {
      const old = [...globalProducts];
      const nextRaw = typeof updater === 'function' ? updater(globalProducts) : updater;
      globalProducts = Array.isArray(nextRaw)
        ? nextRaw.map((p: any) => ({ ...p, status: p?.status === 'Pasif' ? 'Pasif' : 'Aktif' }))
        : [];
      syncArray('products', old, globalProducts);
      emit();
    },
    hydrateProducts(productsList: Product[]) {
      globalProducts = Array.isArray(productsList)
        ? productsList.map((p: any) => ({ ...p, status: p?.status === 'Pasif' ? 'Pasif' : 'Aktif' }))
        : [];
      primeApiCache('/api/products', globalProducts);
      emit();
    },
    get warehouses() { return globalWarehouses; },
    setWarehouses(updater: any) {
      const old = [...globalWarehouses];
      globalWarehouses = typeof updater === 'function' ? updater(globalWarehouses) : updater;
      syncArray('warehouses', old, globalWarehouses);
      emit();
    },
    hydrateWarehouses(warehousesList: any[]) {
      globalWarehouses = Array.isArray(warehousesList) ? warehousesList : [];
      primeApiCache('/api/warehouses', globalWarehouses);
      emit();
    },
    get transactions() { return globalTransactions; },
    setTransactions(updater: any) {
      const old = [...globalTransactions];
      globalTransactions = typeof updater === 'function' ? updater(globalTransactions) : updater;
      syncArray('customer_transactions', old, globalTransactions);
      emit();
    },
    hydrateTransactions(transactionsList: CustomerTransaction[]) {
      globalTransactions = Array.isArray(transactionsList) ? transactionsList : [];
      emit();
    },
    get cashTransactions() { return globalCashTransactions; },
    setCashTransactions(updater: any) {
      const old = [...globalCashTransactions];
      globalCashTransactions = typeof updater === 'function' ? updater(globalCashTransactions) : updater;
      syncArray('cash_transactions', old, globalCashTransactions);
      emit();
    },
    get bankAccounts() { return globalBankAccounts; },
    setBankAccounts(updater: any) {
      const old = [...globalBankAccounts];
      globalBankAccounts = typeof updater === 'function' ? updater(globalBankAccounts) : updater;
      syncArray('bank_accounts', old, globalBankAccounts);
      emit();
    },
    get personnel() { return globalPersonnel; },
    setPersonnel(updater: any) {
      const old = [...globalPersonnel];
      globalPersonnel = typeof updater === 'function' ? updater(globalPersonnel) : updater;
      syncArray('personnel', old, globalPersonnel);
      emit();
    },
    get jobApplications() { return globalJobApplications; },
    setJobApplications(updater: any) {
      const old = [...globalJobApplications];
      globalJobApplications = typeof updater === 'function' ? updater(globalJobApplications) : updater;
      syncArray('job_applications', old, globalJobApplications);
      emit();
    },
    get orders() { return globalOrders; },
    setOrders(updater: any) {
      const old = [...globalOrders];
      globalOrders = typeof updater === 'function' ? updater(globalOrders) : updater;
      syncArray('orders', old, globalOrders);
      emit();
    },
    hydrateOrders(ordersList: Order[]) {
      globalOrders = Array.isArray(ordersList) ? ordersList : [];
      emit();
    },
    get proposals() { return globalProposals; },
    refreshProposals: refreshProposalsFromServer,
    refreshAccounting: refreshAccountingFromServer,
    setProposals(updater: any) {
      const old = [...globalProposals];
      globalProposals = typeof updater === 'function' ? updater(globalProposals) : updater;
      syncArray('proposals', old, globalProposals);
      emit();
    },
    get eInvoices() { return globalEInvoices; },
    setEInvoices(updater: any) {
      const old = [...globalEInvoices];
      globalEInvoices = typeof updater === 'function' ? updater(globalEInvoices) : updater;
      syncArray('e_invoices', old, globalEInvoices);
      emit();
    },
    hydrateEInvoices(eInvoicesList: EInvoice[]) {
      globalEInvoices = Array.isArray(eInvoicesList) ? eInvoicesList : [];
      emit();
    },
    get eDespatches() { return globalEDespatches; },
    setEDespatches(updater: any) {
      const old = [...globalEDespatches];
      globalEDespatches = typeof updater === 'function' ? updater(globalEDespatches) : updater;
      syncArray('e_despatches', old, globalEDespatches);
      emit();
    },
    hydrateEDespatches(eDespatchesList: EDespatch[]) {
      globalEDespatches = Array.isArray(eDespatchesList) ? eDespatchesList : [];
      emit();
    },
    get eProducerReceipts() { return globalEProducerReceipts; },
    setEProducerReceipts(updater: EProducerReceipt[] | ((prev: EProducerReceipt[]) => EProducerReceipt[])) {
      const old = [...globalEProducerReceipts];
      globalEProducerReceipts = typeof updater === 'function' ? updater(globalEProducerReceipts) : updater;
      syncArray('e_producer_receipts', old, globalEProducerReceipts);
      emit();
    },
    hydrateEProducerReceipts(list: EProducerReceipt[]) {
      globalEProducerReceipts = Array.isArray(list) ? list : [];
      emit();
    },
    get settings() { return globalSettings; },
    setSettings(updater: Settings | ((prev: Settings) => Settings)) {
      const old = globalSettings;
      globalSettings = typeof updater === 'function' ? updater(globalSettings) : updater;
      syncObject('settings', old, globalSettings);
      emit();
    },
    get serviceTickets() { return globalServiceTickets; },
    setServiceTickets(updater: any) {
      const old = [...globalServiceTickets];
      globalServiceTickets = typeof updater === 'function' ? updater(globalServiceTickets) : updater;
      syncArray('service_tickets', old, globalServiceTickets);
      emit();
    },
    get reminderNotes() { return globalReminderNotes; },
    setReminderNotes(updater: any) {
      const old = [...globalReminderNotes];
      globalReminderNotes = typeof updater === 'function' ? updater(globalReminderNotes) : updater;
      syncArray('reminder_notes', old, globalReminderNotes);
      emit();
    },
    hydrateReminderNotes(notesList: ReminderNote[]) {
      globalReminderNotes = Array.isArray(notesList) ? notesList : [];
      emit();
    },
    get notifications() { return globalNotifications; },
    setNotifications(updater: any) {
      const old = [...globalNotifications];
      globalNotifications = typeof updater === 'function' ? updater(globalNotifications) : updater;
      syncArray('notifications', old, globalNotifications);
      emit();
    },
    get boms() { return globalBoms; },
    setBoms(updater: any) {
      const old = [...globalBoms];
      globalBoms = typeof updater === 'function' ? updater(globalBoms) : updater;
      syncArray('boms', old, globalBoms);
      emit();
    },
    get workOrders() { return globalWorkOrders; },
    setWorkOrders(updater: any) {
      const old = [...globalWorkOrders];
      globalWorkOrders = typeof updater === 'function' ? updater(globalWorkOrders) : updater;
      syncArray('work_orders', old, globalWorkOrders);
      emit();
    },
    get suspendedCarts() { return globalSuspendedCarts; },
    setSuspendedCarts(updater: any) {
      const old = [...globalSuspendedCarts];
      globalSuspendedCarts = typeof updater === 'function' ? updater(globalSuspendedCarts) : updater;
      syncArray('suspended_carts', old, globalSuspendedCarts);
      emit();
    },
    get payrollApprovals() { return globalPayrollApprovals; },
    setPayrollApprovals(updater: any) {
      const old = [...globalPayrollApprovals];
      globalPayrollApprovals = typeof updater === 'function' ? updater(globalPayrollApprovals) : updater;
      syncArray('payroll_approvals', old, globalPayrollApprovals);
      emit();
    },
    get attendance() { return globalAttendance; },
    setAttendance(updater: any) {
      const old = [...globalAttendance];
      globalAttendance = typeof updater === 'function' ? updater(globalAttendance) : updater;
      syncArray('attendance', old, globalAttendance);
      emit();
    },
    get salaryAdjustments() { return globalSalaryAdjustments; },
    setSalaryAdjustments(updater: any) {
      const old = [...globalSalaryAdjustments];
      globalSalaryAdjustments = typeof updater === 'function' ? updater(globalSalaryAdjustments) : updater;
      syncArray('salary_adjustments', old, globalSalaryAdjustments);
      emit();
    },
    get personnelTasks() { return globalPersonnelTasks; },
    setPersonnelTasks(updater: any) {
      const old = [...globalPersonnelTasks];
      globalPersonnelTasks = typeof updater === 'function' ? updater(globalPersonnelTasks) : updater;
      syncArray('personnel_tasks', old, globalPersonnelTasks);
      emit();
    },
    get personnelKPIs() { return globalPersonnelKPIs; },
    setPersonnelKPIs(updater: any) {
      const old = [...globalPersonnelKPIs];
      globalPersonnelKPIs = typeof updater === 'function' ? updater(globalPersonnelKPIs) : updater;
      syncArray('personnel_kpis', old, globalPersonnelKPIs);
      emit();
    },
    get meetingNotes() { return globalMeetingNotes; },
    setMeetingNotes(updater: any) {
      const old = [...globalMeetingNotes];
      globalMeetingNotes = typeof updater === 'function' ? updater(globalMeetingNotes) : updater;
      syncArray('meeting_notes', old, globalMeetingNotes);
      emit();
    },
    get campaigns() { return globalCampaigns; },
    setCampaigns(updater: any) {
      const old = [...globalCampaigns];
      globalCampaigns = typeof updater === 'function' ? updater(globalCampaigns) : updater;
      syncArray('campaigns', old, globalCampaigns);
      emit();
    },
    get purchaseRequests() { return globalPurchaseRequests; },
    setPurchaseRequests(updater: any) {
      const old = [...globalPurchaseRequests];
      globalPurchaseRequests = typeof updater === 'function' ? updater(globalPurchaseRequests) : updater;
      syncArray('purchase_requests', old, globalPurchaseRequests);
      emit();
    },
    get documents() { return globalDocuments; },
    setDocuments(updater: any) {
      const old = [...globalDocuments];
      globalDocuments = typeof updater === 'function' ? updater(globalDocuments) : updater;
      syncArray('documents', old, globalDocuments);
      emit();
    },
    get chequeNotes() { return globalChequeNotes; },
    setChequeNotes(updater: any) {
      const old = [...globalChequeNotes];
      globalChequeNotes = typeof updater === 'function' ? updater(globalChequeNotes) : updater;
      syncArray('cheque_notes', old, globalChequeNotes);
      emit();
    },
    get waybills() { return globalWaybills; },
    setWaybills(updater: any) {
      const old = [...globalWaybills];
      globalWaybills = typeof updater === 'function' ? updater(globalWaybills) : updater;
      syncArray('waybills', old, globalWaybills);
      emit();
    }
  };
};
