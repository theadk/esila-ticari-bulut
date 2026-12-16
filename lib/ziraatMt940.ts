import type { CashTransaction, Customer } from '../types';

export type Mt940Channel =
  | 'FAST'
  | 'EFT'
  | 'Havale'
  | 'POS'
  | 'Komisyon'
  | 'Vergi / SGK'
  | 'Çek / Senet'
  | 'Maaş'
  | 'Kâr Payı'
  | 'Finansman'
  | 'Enpara Kart'
  | 'Birikim / Vadeli'
  | 'Ayın Enparalısı'
  | 'Fatura'
  | 'Diğer';

export type Mt940BankKey = 'ziraat' | 'vakifkatilim' | 'enpara';

export interface Mt940Balance {
  mark: 'C' | 'D';
  date: string;
  currency: string;
  amount: number;
  raw: string;
}

export interface ParsedMt940Transaction {
  fingerprint: string;
  statementRef: string;
  statementNo: string;
  accountIban: string;
  valueDate: string;
  entryDate: string;
  direction: 'Gelir' | 'Gider';
  dcMark: 'C' | 'D' | 'RC' | 'RD';
  currency: string;
  amount: number;
  swiftCode: string;
  customerRef: string;
  bankRef: string;
  narrative: string;
  channel: Mt940Channel;
  counterpartyName: string;
  counterpartyIban: string;
  counterpartyTaxId: string;
  suggestedCategory: CashTransaction['category'];
  alreadyImported?: boolean;
  importedCashTxId?: string;
}

export interface ParsedMt940Statement {
  transactionRef: string;
  accountIdRaw: string;
  accountIban: string;
  branchCode: string;
  accountNumber: string;
  isZiraatBank?: boolean;
  isVakifKatilim?: boolean;
  isEnpara?: boolean;
  statementNo: string;
  currency: string;
  openingBalance: Mt940Balance | null;
  closingBalance: Mt940Balance | null;
  availableBalance: Mt940Balance | null;
  totalInflow: number;
  totalOutflow: number;
  netChange: number;
  transactions: ParsedMt940Transaction[];
}

export interface ParseMt940Result {
  statements: ParsedMt940Statement[];
  transactions: ParsedMt940Transaction[];
  summary: {
    statementCount: number;
    transactionCount: number;
    newCount: number;
    duplicateCount: number;
    totalInflow: number;
    totalOutflow: number;
    netChange: number;
    openingBalance: number | null;
    closingBalance: number | null;
    currency: string;
    primaryIban: string;
    isZiraatDetected?: boolean;
    isVakifKatilimDetected?: boolean;
    isEnparaDetected?: boolean;
  };
  warnings: string[];
}

export interface ZiraatMt940ClientConfig {
  vkn: string;
  enabled: boolean;
  customerNo: string;
  institutionCode: string;
  username: string;
  hasPassword: boolean;
  passwordMasked: string;
  defaultIban: string;
  defaultBankAccountId: string;
  endpointUrl: string;
  autoSyncBalance: boolean;
  autoMatchCustomers: boolean;
  lastSyncAt: string;
  updatedAt?: string;
}

export interface ZiraatMt940ImportRecord {
  id: string;
  vkn: string;
  source: 'file' | 'paste' | 'webservice' | 'sample';
  fileName: string;
  accountIban: string;
  bankAccountId: string;
  statementNo: string;
  openingBalance: number | null;
  closingBalance: number | null;
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  totalInflow: number;
  totalOutflow: number;
  createdAt: string;
}

function getTenantHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
  };
}

export function normalizeIbanClient(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function formatIbanDisplay(raw: string): string {
  const norm = normalizeIbanClient(raw);
  if (!norm) return '-';
  return norm.replace(/(.{4})/g, '$1 ').trim();
}

export async function readMt940FileWithTurkishEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('windows-1254').decode(buffer);
    } catch {
      return new TextDecoder('iso-8859-9').decode(buffer);
    }
  }
}

export async function readBankStatementFile(file: File): Promise<string> {
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const XLSX = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', raw: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('Excel dosyasında geçerli çalışma sayfası bulunamadı.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    return XLSX.utils.sheet_to_csv(sheet, { FS: ';', RS: '\n', blankrows: false });
  }
  return readMt940FileWithTurkishEncoding(file);
}

function normalizeForMatch(str: string): string {
  return String(str || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'ltd',
  'sti',
  'san',
  'tic',
  'as',
  'anonim',
  'sirketi',
  'limited',
  've',
  'insaat',
  'gida',
  'tekstil',
  'turizm',
  'hizmetleri',
]);

export function findBestMatchingCustomer(
  tx: ParsedMt940Transaction,
  customers: Customer[]
): { customerId: string; matchReason: string } | null {
  if (!customers || customers.length === 0) return null;

  if (tx.counterpartyTaxId) {
    const cleanTxTax = tx.counterpartyTaxId.replace(/\D/g, '');
    const byTax = customers.find((c) => {
      const cTax = String(c.taxNumber || '').replace(/\D/g, '');
      return cTax && cTax === cleanTxTax;
    });
    if (byTax) return { customerId: byTax.id, matchReason: 'VKN/TCKN' };
  }

  const hay = normalizeForMatch(`${tx.counterpartyName} ${tx.narrative}`);
  if (!hay) return null;

  let bestCustomer: Customer | null = null;
  let bestScore = 0;

  for (const c of customers) {
    const label = normalizeForMatch(c.companyName || c.name || '');
    if (!label || label.length < 4) continue;

    if (hay.includes(label) && label.length >= 6) {
      return { customerId: c.id, matchReason: 'Unvan' };
    }

    const tokens = label
      .split(' ')
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
    if (tokens.length === 0) continue;

    let matchedTokens = 0;
    for (const token of tokens) {
      if (hay.includes(token)) matchedTokens++;
    }

    const ratio = matchedTokens / tokens.length;
    if ((tokens.length >= 2 && matchedTokens >= 2 && ratio >= 0.6) || (tokens.length === 1 && tokens[0].length >= 6 && matchedTokens === 1)) {
      const score = matchedTokens * 10 + ratio * 5;
      if (score > bestScore) {
        bestScore = score;
        bestCustomer = c;
      }
    }
  }

  if (bestCustomer) {
    return { customerId: bestCustomer.id, matchReason: 'Açıklama' };
  }
  return null;
}

export function createBankMt940Api(apiPrefix: string) {
  return {
    async getConfig(): Promise<{ success: boolean; config?: ZiraatMt940ClientConfig; error?: string }> {
      const res = await fetch(`${apiPrefix}/config`, {
        headers: getTenantHeaders(),
      });
      return res.json();
    },

    async saveConfig(
      payload: Partial<ZiraatMt940ClientConfig> & { password?: string }
    ): Promise<{ success: boolean; config?: ZiraatMt940ClientConfig; error?: string }> {
      const res = await fetch(`${apiPrefix}/config`, {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify(payload),
      });
      return res.json();
    },

    async parse(content: string): Promise<{ success: boolean; parsed?: ParseMt940Result; error?: string }> {
      const res = await fetch(`${apiPrefix}/parse`, {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({ content }),
      });
      return res.json();
    },

    async syncWebService(params: {
      startDate: string;
      endDate: string;
      iban?: string;
    }): Promise<{
      success: boolean;
      needsConfig?: boolean;
      parsed?: ParseMt940Result;
      rawMt940?: string;
      error?: string;
    }> {
      const res = await fetch(`${apiPrefix}/sync-webservice`, {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify(params),
      });
      return res.json();
    },

    async commit(payload: {
      source: 'file' | 'paste' | 'webservice' | 'sample';
      fileName: string;
      accountIban: string;
      bankAccountId: string;
      statementNo: string;
      openingBalance: number | null;
      closingBalance: number | null;
      totalRows: number;
      skippedCount: number;
      transactions: Array<{
        fingerprint: string;
        accountIban: string;
        bankAccountId: string;
        cashTransactionId: string;
        customerId?: string;
        valueDate: string;
        direction: 'Gelir' | 'Gider';
        amount: number;
        category: string;
        channel: string;
        bankRef: string;
        narrative: string;
      }>;
    }): Promise<{
      success: boolean;
      importRecord?: ZiraatMt940ImportRecord;
      committedFingerprints?: string[];
      skippedDuplicates?: number;
      error?: string;
    }> {
      const res = await fetch(`${apiPrefix}/commit`, {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify(payload),
      });
      return res.json();
    },

    async getHistory(limit = 30): Promise<{ success: boolean; imports: ZiraatMt940ImportRecord[]; error?: string }> {
      const res = await fetch(`${apiPrefix}/history?limit=${limit}`, {
        headers: getTenantHeaders(),
      });
      return res.json();
    },

    async getSample(
      iban?: string,
      format?: 'mt940' | 'csv'
    ): Promise<{ success: boolean; content?: string; format?: string; error?: string }> {
      const qs = new URLSearchParams();
      if (iban) qs.set('iban', iban);
      if (format) qs.set('format', format);
      const q = qs.toString() ? `?${qs.toString()}` : '';
      const res = await fetch(`${apiPrefix}/sample${q}`, {
        headers: getTenantHeaders(),
      });
      return res.json();
    },
  };
}

export const ziraatMt940Api = createBankMt940Api('/api/ziraat/mt940');
export const vakifKatilimMt940Api = createBankMt940Api('/api/vakifkatilim/mt940');
export const enparaMt940Api = createBankMt940Api('/api/enpara/mt940');
