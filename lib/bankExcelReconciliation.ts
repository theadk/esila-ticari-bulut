import * as XLSX from 'xlsx';
import type { BankAccount, CashTransaction, Customer, Order } from '../types';
import { formatIbanDisplay, normalizeIbanClient } from './ziraatMt940';

export interface TurkishBankInfo {
  code: string; // 5-digit IBAN bank code (e.g. '00010')
  name: string;
  shortName: string;
  patterns: RegExp[];
}

export const TURKISH_BANKS: TurkishBankInfo[] = [
  { code: '00010', name: 'T.C. Ziraat Bankası', shortName: 'Ziraat Bankası', patterns: [/ziraat\s*bank/i, /t\.c\.\s*ziraat/i] },
  { code: '00012', name: 'Türkiye Halk Bankası', shortName: 'Halkbank', patterns: [/halkbank/i, /halk\s*bank/i] },
  { code: '00015', name: 'Türkiye Vakıflar Bankası', shortName: 'VakıfBank', patterns: [/vak[ıi]f\s*bank/i, /vak[ıi]flar\s*bank/i] },
  { code: '00032', name: 'Türk Ekonomi Bankası (TEB)', shortName: 'TEB', patterns: [/\bteb\b/i, /t[üu]rk\s*ekonomi\s*bank/i] },
  { code: '00046', name: 'Akbank T.A.Ş.', shortName: 'Akbank', patterns: [/akbank/i] },
  { code: '00059', name: 'Şekerbank T.A.Ş.', shortName: 'Şekerbank', patterns: [/[şs]ekerbank/i] },
  { code: '00062', name: 'Garanti BBVA', shortName: 'Garanti BBVA', patterns: [/garanti/i, /bbva/i] },
  { code: '00064', name: 'Türkiye İş Bankası', shortName: 'İş Bankası', patterns: [/i[şs]\s*bank/i, /t[üu]rkiye\s*i[şs]/i] },
  { code: '00067', name: 'Yapı ve Kredi Bankası', shortName: 'Yapı Kredi', patterns: [/yap[ıi]\s*(ve\s*)?kredi/i] },
  { code: '00099', name: 'ING Bank A.Ş.', shortName: 'ING Bank', patterns: [/\bing\s*bank/i] },
  { code: '00103', name: 'Fibabanka A.Ş.', shortName: 'Fibabanka', patterns: [/fibabanka/i] },
  { code: '00111', name: 'QNB Bank A.Ş.', shortName: 'QNB Bank', patterns: [/\bqnb\b/i, /finansbank/i] },
  { code: '00123', name: 'HSBC Bank A.Ş.', shortName: 'HSBC', patterns: [/\bhsbc\b/i] },
  { code: '00124', name: 'Alternatif Bank A.Ş.', shortName: 'Alternatif Bank', patterns: [/alternatif\s*bank/i] },
  { code: '00125', name: 'Burgan Bank A.Ş.', shortName: 'Burgan Bank', patterns: [/burgan\s*bank/i] },
  { code: '00134', name: 'DenizBank A.Ş.', shortName: 'DenizBank', patterns: [/denizbank/i, /deniz\s*bank/i] },
  { code: '00135', name: 'Anadolubank A.Ş.', shortName: 'Anadolubank', patterns: [/anadolubank/i] },
  { code: '00143', name: 'Aktif Yatırım Bankası', shortName: 'Aktif Bank', patterns: [/aktif\s*bank/i] },
  { code: '00146', name: 'Odea Bank A.Ş.', shortName: 'Odeabank', patterns: [/odea\s*bank/i] },
  { code: '00157', name: 'Enpara Bank A.Ş.', shortName: 'Enpara.com', patterns: [/enpara/i] },
  { code: '00203', name: 'Albaraka Türk Katılım Bankası', shortName: 'Albaraka Türk', patterns: [/albaraka/i] },
  { code: '00205', name: 'Kuveyt Türk Katılım Bankası', shortName: 'Kuveyt Türk', patterns: [/kuveyt\s*t[üu]rk/i] },
  { code: '00206', name: 'Türkiye Finans Katılım Bankası', shortName: 'Türkiye Finans', patterns: [/t[üu]rkiye\s*finans/i] },
  { code: '00209', name: 'Ziraat Katılım Bankası', shortName: 'Ziraat Katılım', patterns: [/ziraat\s*kat[ıi]l[ıi]m/i] },
  { code: '00210', name: 'Vakıf Katılım Bankası', shortName: 'Vakıf Katılım', patterns: [/vak[ıi]f\s*kat[ıi]l[ıi]m/i] },
  { code: '00211', name: 'Türkiye Emlak Katılım Bankası', shortName: 'Emlak Katılım', patterns: [/emlak\s*kat[ıi]l[ıi]m/i] },
];

export interface ExcelColumnMapping {
  headerRowIndex: number;
  dateCol: number;
  descCol: number;
  typeCol: number;
  amountCol: number;
  creditCol: number;
  debitCol: number;
  directionCol: number;
  balanceCol: number;
  refCol: number;
  counterpartyCol: number;
  ibanCol: number;
}

export interface RawExcelSheetData {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  rows: string[][];
  detectedIban: string;
  detectedBankName: string;
  detectedBankCode: string;
  detectedCurrency: string;
  mapping: ExcelColumnMapping;
  headers: string[];
}

export interface ParsedExcelBankRow {
  rowIndex: number;
  fingerprint: string;
  date: string; // YYYY-MM-DD
  direction: 'Gelir' | 'Gider';
  amount: number;
  runningBalance: number | null;
  currency: string;
  channel: string;
  reference: string;
  description: string;
  counterpartyName: string;
  counterpartyIban: string;
  counterpartyTaxId: string;
  suggestedCategory: CashTransaction['category'];
}

export type ReconciliationStatus =
  | 'matched_kasa' // Already recorded in Kasa / Banka (exact match or imported fingerprint)
  | 'possible_duplicate' // Similar amount & direction within ±7 days
  | 'new_matched_cari' // Not in Kasa yet, matched to a Customer (Cari)
  | 'new_unmatched'; // Not in Kasa yet, no Customer match

export interface ReconciledBankRow extends ParsedExcelBankRow {
  status: ReconciliationStatus;
  matchedCashTx?: CashTransaction;
  matchedCashReason?: string;
  matchedCustomerId?: string;
  matchedCustomerName?: string;
  matchedCustomerReason?: string;
  matchedDocHint?: string;
}

export interface ExcelReconciliationSummary {
  totalRows: number;
  matchedKasaCount: number;
  possibleDuplicateCount: number;
  newMatchedCariCount: number;
  newUnmatchedCount: number;
  totalInflow: number;
  totalOutflow: number;
  netChange: number;
  openingBalance: number | null;
  closingBalance: number | null;
  currency: string;
  iban: string;
  bankName: string;
}

export interface ExcelReconciliationHistoryItem {
  id: string;
  fileName: string;
  bankName: string;
  iban: string;
  bankAccountId: string;
  totalRows: number;
  importedCount: number;
  matchedKasaCount: number;
  matchedCariCount: number;
  totalInflow: number;
  totalOutflow: number;
  closingBalance: number | null;
  balanceVariance: number | null;
  createdAt: string;
}

function normalizeTurkishUpper(text: string): string {
  return String(text || '')
    .replace(/i/g, 'İ')
    .replace(/ı/g, 'I')
    .toUpperCase();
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
  'ltd', 'sti', 'san', 'tic', 'as', 'anonim', 'sirketi', 'limited',
  've', 'insaat', 'gida', 'tekstil', 'turizm', 'hizmetleri', 'bankasi', 'bank',
]);

export function detectBankFromIbanOrText(iban: string, headerText: string): {
  bankName: string;
  bankCode: string;
} {
  const norm = normalizeIbanClient(iban);
  if (norm.startsWith('TR') && norm.length === 26) {
    const code = norm.slice(4, 9);
    // Special case: 00111 can be Enpara or QNB
    if (code === '00111' && /enpara/i.test(headerText)) {
      return { bankName: 'Enpara Bank A.Ş.', bankCode: '00111' };
    }
    const found = TURKISH_BANKS.find((b) => b.code === code);
    if (found) return { bankName: found.name, bankCode: found.code };
  }

  for (const bank of TURKISH_BANKS) {
    if (bank.patterns.some((p) => p.test(headerText))) {
      return { bankName: bank.name, bankCode: bank.code };
    }
  }

  return { bankName: 'Banka Hesabı', bankCode: '' };
}

function parseExcelDateCell(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    if (y >= 2000 && y <= 2100) return `${y}-${m}-${d}`;
  }

  // Excel serial number (e.g. 46012)
  if (typeof raw === 'number' && raw > 35000 && raw < 75000) {
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const mm = Number(m);
    const dd = Number(d);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const trMatch = str.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
  if (trMatch) {
    const [, d, m, rawY] = trMatch;
    const year = rawY.length === 2 ? `20${rawY}` : rawY;
    const mm = Number(m);
    const dd = Number(d);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  return null;
}

export function parseTurkishNumberCell(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
  }

  let cleaned = String(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/TL|TRY|USD|EUR|GBP|₺|\$|€|£/gi, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return null;

  let negative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1).trim();
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1).trim();
  }
  if (cleaned.endsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(0, -1).trim();
  }

  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const fracLen = cleaned.length - lastComma - 1;
    normalized = fracLen <= 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  } else if (lastDot !== -1) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    const fracLen = cleaned.length - lastDot - 1;
    if (dotCount > 1 || fracLen === 3) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed * 100) / 100;
  return negative ? -Math.abs(rounded) : rounded;
}

function classifyBankMovement(
  description: string,
  direction: 'Gelir' | 'Gider',
  rawType = ''
): { channel: string; category: CashTransaction['category'] } {
  const upper = normalizeTurkishUpper(`${rawType} ${description}`);

  if (/POS|ÜYE\s*[İI][ŞS]YER[İI]|UYE\s*ISYERI|HAKED[İI][ŞS]|PAYTR|IYZICO/.test(upper)) {
    return { channel: 'POS', category: direction === 'Gelir' ? 'Satış' : 'Diğer Gider' };
  }
  if (/VERG[İI]|SGK|BA[ĞG]KUR|G[İI]B|KDV|MUHTASAR|DAMGA|STOPAJ/.test(upper)) {
    return { channel: 'Vergi / SGK', category: 'Vergi Ödemesi' };
  }
  if (/MAA[ŞS]|PERSONEL|AVANS|BORDRO/.test(upper)) {
    return {
      channel: 'Maaş',
      category: /AVANS/.test(upper) ? 'Personel Avans' : 'Personel Maaşı',
    };
  }
  if (/K[İI]RA/.test(upper)) {
    return {
      channel: /FAST/.test(upper) ? 'FAST' : /EFT/.test(upper) ? 'EFT' : 'Havale',
      category: direction === 'Gider' ? 'Kira Ödemesi' : 'Diğer Gelir',
    };
  }
  if (/ELEKTR[İI]K|DO[ĞG]ALGAZ|SU\s*FATURA|TELEKOM|TURKCELL|VODAFONE|TURKNET|[İI]NTERNET|FATURA\s*[ÖO]DEME/.test(upper)) {
    return { channel: 'Fatura', category: 'Fatura Ödemesi' };
  }
  if (/KOM[İI]SYON|MASRAF|BSMV|[ÜU]CRET|HESAP\s*[İI][ŞS]LET[İI]M/.test(upper)) {
    return { channel: 'Komisyon', category: 'Diğer Gider' };
  }
  if (/K[AÂ]R\s*PAYI|FA[İI]Z|VADEL[İI]|B[İI]R[İI]K[İI]M|KATILMA/.test(upper)) {
    return {
      channel: 'Faiz / Kâr Payı',
      category: direction === 'Gelir' ? 'Diğer Gelir' : 'Diğer Gider',
    };
  }
  if (/KART|ENCARD|KRED[İI]\s*KART/.test(upper)) {
    return {
      channel: 'Kart',
      category: direction === 'Gider' ? 'Diğer Gider' : 'Diğer Gelir',
    };
  }
  if (/[ÇC]EK|SENET/.test(upper)) {
    return {
      channel: 'Çek / Senet',
      category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
    };
  }
  if (/FAST/.test(upper)) {
    return {
      channel: 'FAST',
      category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
    };
  }
  if (/EFT/.test(upper)) {
    return {
      channel: 'EFT',
      category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
    };
  }
  if (/HAVALE|V[İI]RMAN|TRANSFER/.test(upper)) {
    return {
      channel: 'Havale',
      category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
    };
  }

  return {
    channel: rawType || 'Banka',
    category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
  };
}

function extractCounterparty(description: string): {
  name: string;
  iban: string;
  taxId: string;
} {
  const ibanMatch = description.match(/\bTR\d{2}[\s\-]?(?:\d{4}[\s\-]?){5}\d{2}\b/i);
  const iban = ibanMatch ? normalizeIbanClient(ibanMatch[0]) : '';

  const vknMatch = description.match(/(?:VKN|TCKN|VERG[İI]\s*NO|TC)\s*[:=\-]?\s*(\d{10,11})/i);
  const taxId = vknMatch ? vknMatch[1] : '';

  const cleaned = description
    .replace(/\bTR\d{2}[\s\-]?(?:\d{4}[\s\-]?){5}\d{2}\b/gi, '')
    .replace(/(?:VKN|TCKN|VERG[İI]\s*NO)\s*[:=\-]?\s*\d{10,11}/gi, '')
    .replace(/^(?:FAST|EFT|HAVALE|GELEN|G[İI]DEN)\s*(?:GELEN|G[İI]DEN)?\s*[:\-–]?\s*/i, '')
    .trim();

  const parts = cleaned
    .split(/\s+[-–|]\s+|\s*\/\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  return {
    name: parts[0] ? parts[0].slice(0, 120) : '',
    iban,
    taxId,
  };
}

function makeSimpleFingerprint(
  iban: string,
  date: string,
  direction: 'Gelir' | 'Gider',
  amount: number,
  reference: string,
  description: string
): string {
  const raw = [
    'XLS',
    normalizeIbanClient(iban),
    date,
    direction,
    amount.toFixed(2),
    String(reference || '').trim().toUpperCase(),
    String(description || '').trim().toUpperCase().slice(0, 120),
  ].join('|');

  // Deterministic fast 64-bit FNV-1a dual hash (browser-safe, synchronous)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `xls_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function detectColumnMapping(rows: string[][]): {
  mapping: ExcelColumnMapping;
  headers: string[];
} {
  let headerRowIndex = 0;
  let bestScore = -1;

  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    const nonEmpty = row.filter((c) => String(c || '').trim().length > 0);
    if (nonEmpty.length < 3) continue;

    const joined = normalizeTurkishUpper(nonEmpty.join(' | '));
    let score = 0;
    if (/TAR[İI]H|VAL[ÖO]R/.test(joined)) score += 3;
    if (/A[ÇC]IKLAMA|DETAY|[İI][ŞS]LEM\s*B[İI]LG/.test(joined)) score += 3;
    if (/TUTAR|M[İI]KTAR|ALACAK|BOR[ÇC]/.test(joined)) score += 3;
    if (/BAK[İI]YE/.test(joined)) score += 2;
    if (/REFERANS|DEKONT|F[İI][ŞS]|KANAL|[İI][ŞS]LEM\s*T[ÜU]R/.test(joined)) score += 1;

    if (score > bestScore) {
      bestScore = score;
      headerRowIndex = i;
    }
  }

  const rawHeaders = (rows[headerRowIndex] || []).map((c, idx) =>
    String(c || '').trim() || `Sütun ${idx + 1}`
  );
  const upperHeaders = rawHeaders.map((h) => normalizeTurkishUpper(h));

  const findCol = (patterns: RegExp[], exclude?: RegExp): number =>
    upperHeaders.findIndex((h) => patterns.some((p) => p.test(h)) && (!exclude || !exclude.test(h)));

  const dateCol = findCol([/VAL[ÖO]R/, /[İI][ŞS]LEM\s*TAR[İI]H/, /TAR[İI]H/]);
  const descCol = findCol([/A[ÇC]IKLAMA/, /DETAY/, /[İI][ŞS]LEM\s*B[İI]LG/, /NOT/]);
  const typeCol = findCol([/[İI][ŞS]LEM\s*T[ÜU]R/, /HAREKET\s*T[İI]P/, /KANAL/, /T[ÜU]R/, /T[İI]P/], /BOR[ÇC]|ALACAK/);
  const amountCol = findCol([/[İI][ŞS]LEM\s*TUTAR/, /TUTAR/, /M[İI]KTAR/], /BAK[İI]YE|BOR[ÇC]|ALACAK/);
  const creditCol = findCol([/ALACAK/, /G[İI]R[İI][ŞS]/, /YATAN/], /BOR[ÇC]/);
  const debitCol = findCol([/BOR[ÇC]/, /[ÇC]IKI[ŞS]/, /[ÇC]EK[İI]LEN/], /ALACAK/);
  const directionCol = findCol([/BOR[ÇC]\s*\/\s*ALACAK/, /B\s*\/\s*A/, /Y[ÖO]N/, /HAREKET\s*Y[ÖO]N/]);
  const balanceCol = findCol([/BAK[İI]YE/]);
  const refCol = findCol([/REFERANS/, /DEKONT/, /F[İI][ŞS]\s*NO/, /BELGE\s*NO/, /REF/]);
  const counterpartyCol = findCol([/ALICI/, /G[ÖO]NDEREN/, /KAR[ŞS]I\s*TARAF/, /UNVAN/, /F[İI]RMA/]);
  const ibanCol = findCol([/IBAN/, /HESAP\s*NO/]);

  return {
    headers: rawHeaders,
    mapping: {
      headerRowIndex,
      dateCol,
      descCol,
      typeCol,
      amountCol,
      creditCol,
      debitCol,
      directionCol,
      balanceCol,
      refCol,
      counterpartyCol,
      ibanCol,
    },
  };
}

export async function readBankExcelWorkbook(
  file: File,
  preferredSheet?: string
): Promise<RawExcelSheetData> {
  const lower = (file.name || '').toLowerCase();
  const buffer = await file.arrayBuffer();

  let workbook: XLSX.WorkBook;
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder('windows-1254').decode(buffer);
    }
    workbook = XLSX.read(text, { type: 'string', raw: false });
  } else {
    workbook = XLSX.read(buffer, { type: 'array', cellDates: true, raw: false });
  }

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('Excel dosyasında okunabilir çalışma sayfası bulunamadı.');
  }

  const activeSheet =
    preferredSheet && sheetNames.includes(preferredSheet) ? preferredSheet : sheetNames[0];
  const sheet = workbook.Sheets[activeSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  });

  const rows: string[][] = matrix.map((r) =>
    Array.isArray(r) ? r.map((cell) => (cell instanceof Date ? parseExcelDateCell(cell) || '' : String(cell ?? '').trim())) : []
  );

  // Extract metadata from top rows
  const topText = rows
    .slice(0, 20)
    .map((r) => r.join(' '))
    .join('\n');

  const ibanMatch = topText.match(/\bTR\d{2}[\s\-]?(?:\d{4}[\s\-]?){5}\d{2}\b/i);
  const detectedIban = ibanMatch ? normalizeIbanClient(ibanMatch[0]) : '';
  const { bankName: detectedBankName, bankCode: detectedBankCode } = detectBankFromIbanOrText(
    detectedIban,
    `${file.name} ${topText}`
  );

  let detectedCurrency = 'TRY';
  if (/\bUSD\b|\$/i.test(topText)) detectedCurrency = 'USD';
  else if (/\bEUR\b|€/i.test(topText)) detectedCurrency = 'EUR';
  else if (/\bGBP\b|£/i.test(topText)) detectedCurrency = 'GBP';

  const { mapping, headers } = detectColumnMapping(rows);

  return {
    fileName: file.name,
    sheetNames,
    activeSheet,
    rows,
    detectedIban,
    detectedBankName,
    detectedBankCode,
    detectedCurrency,
    mapping,
    headers,
  };
}

export function parseExcelRowsWithMapping(
  sheetData: RawExcelSheetData,
  mapping: ExcelColumnMapping
): {
  parsedRows: ParsedExcelBankRow[];
  openingBalance: number | null;
  closingBalance: number | null;
} {
  const parsedRows: ParsedExcelBankRow[] = [];
  const balanceEntries: Array<{ date: string; balance: number; signedAmount: number }> = [];

  for (let i = mapping.headerRowIndex + 1; i < sheetData.rows.length; i++) {
    const row = sheetData.rows[i] || [];
    const date = mapping.dateCol >= 0 ? parseExcelDateCell(row[mapping.dateCol]) : null;
    if (!date) continue;

    let signedAmount: number | null = null;
    if (mapping.amountCol >= 0 && row[mapping.amountCol]) {
      signedAmount = parseTurkishNumberCell(row[mapping.amountCol]);
    }
    if (signedAmount === null && (mapping.creditCol >= 0 || mapping.debitCol >= 0)) {
      const creditVal = mapping.creditCol >= 0 ? parseTurkishNumberCell(row[mapping.creditCol]) : null;
      const debitVal = mapping.debitCol >= 0 ? parseTurkishNumberCell(row[mapping.debitCol]) : null;
      if (creditVal && Math.abs(creditVal) > 0) {
        signedAmount = Math.abs(creditVal);
      } else if (debitVal && Math.abs(debitVal) > 0) {
        signedAmount = -Math.abs(debitVal);
      }
    }

    if (signedAmount === null || signedAmount === 0) continue;

    // Optional Borç/Alacak direction column overrides sign when amounts are positive
    if (mapping.directionCol >= 0 && row[mapping.directionCol]) {
      const dirTxt = normalizeTurkishUpper(row[mapping.directionCol]);
      if (/^B$|BOR[ÇC]|^D$|[ÇC]IKI[ŞS]|G[İI]DER/.test(dirTxt)) {
        signedAmount = -Math.abs(signedAmount);
      } else if (/^A$|ALACAK|^C$|G[İI]R[İI][ŞS]|GEL[İI]R/.test(dirTxt)) {
        signedAmount = Math.abs(signedAmount);
      }
    }

    const direction: 'Gelir' | 'Gider' = signedAmount > 0 ? 'Gelir' : 'Gider';
    const amount = Math.round(Math.abs(signedAmount) * 100) / 100;
    const rawType = mapping.typeCol >= 0 ? String(row[mapping.typeCol] || '').trim() : '';
    const rawDesc = mapping.descCol >= 0 ? String(row[mapping.descCol] || '').trim() : '';
    const rawCounterparty = mapping.counterpartyCol >= 0 ? String(row[mapping.counterpartyCol] || '').trim() : '';
    const rawIban = mapping.ibanCol >= 0 ? normalizeIbanClient(row[mapping.ibanCol] || '') : '';
    const reference =
      mapping.refCol >= 0 && row[mapping.refCol]
        ? String(row[mapping.refCol]).trim()
        : `XLS-${i + 1}`;
    const runningBalance =
      mapping.balanceCol >= 0 ? parseTurkishNumberCell(row[mapping.balanceCol]) : null;

    const descParts = [rawType, rawCounterparty, rawDesc].filter(Boolean);
    const description = (descParts.join(' - ') || `${sheetData.detectedBankName} Hareketi`).slice(0, 500);
    const extracted = extractCounterparty(description);
    const classified = classifyBankMovement(description, direction, rawType);

    if (runningBalance !== null) {
      balanceEntries.push({ date, balance: runningBalance, signedAmount });
    }

    parsedRows.push({
      rowIndex: i + 1,
      fingerprint: makeSimpleFingerprint(
        sheetData.detectedIban,
        date,
        direction,
        amount,
        reference,
        description
      ),
      date,
      direction,
      amount,
      runningBalance,
      currency: sheetData.detectedCurrency,
      channel: classified.channel,
      reference,
      description,
      counterpartyName: rawCounterparty || extracted.name,
      counterpartyIban:
        rawIban && rawIban !== sheetData.detectedIban ? rawIban : extracted.iban,
      counterpartyTaxId: extracted.taxId,
      suggestedCategory: classified.category,
    });
  }

  let openingBalance: number | null = null;
  let closingBalance: number | null = null;
  if (balanceEntries.length > 0) {
    const first = balanceEntries[0];
    const last = balanceEntries[balanceEntries.length - 1];
    const isDesc = first.date > last.date;
    const newest = isDesc ? first : last;
    const oldest = isDesc ? last : first;
    openingBalance = Math.round((oldest.balance - oldest.signedAmount) * 100) / 100;
    closingBalance = newest.balance;
  }

  return { parsedRows, openingBalance, closingBalance };
}

function dayDiffAbs(dateA: string, dateB: string): number {
  const a = new Date(`${String(dateA || '').slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${String(dateB || '').slice(0, 10)}T00:00:00Z`).getTime();
  if (isNaN(a) || isNaN(b)) return 9999;
  return Math.abs(Math.round((a - b) / 86400000));
}

function matchCustomerForExcelRow(
  row: ParsedExcelBankRow,
  customers: Customer[],
  orders: Order[]
): { customerId: string; customerName: string; reason: string; docHint?: string } | null {
  if (!customers || customers.length === 0) return null;

  // 1. Exact IBAN match
  if (row.counterpartyIban) {
    const byIban = customers.find(
      (c) => c.iban && normalizeIbanClient(c.iban) === row.counterpartyIban
    );
    if (byIban) {
      return {
        customerId: byIban.id,
        customerName: byIban.companyName || byIban.name,
        reason: 'IBAN',
        docHint: findMatchingOrderHint(byIban.id, row.amount, orders),
      };
    }
  }

  // 2. Exact VKN / TCKN match
  if (row.counterpartyTaxId) {
    const cleanTax = row.counterpartyTaxId.replace(/\D/g, '');
    const byTax = customers.find(
      (c) => String(c.taxNumber || '').replace(/\D/g, '') === cleanTax && cleanTax.length >= 10
    );
    if (byTax) {
      return {
        customerId: byTax.id,
        customerName: byTax.companyName || byTax.name,
        reason: 'VKN/TCKN',
        docHint: findMatchingOrderHint(byTax.id, row.amount, orders),
      };
    }
  }

  // 3. Fuzzy name / company name match
  const hay = normalizeForMatch(`${row.counterpartyName} ${row.description}`);
  if (hay) {
    let best: Customer | null = null;
    let bestScore = 0;

    for (const c of customers) {
      const label = normalizeForMatch(c.companyName || c.name || '');
      if (!label || label.length < 4) continue;

      if (hay.includes(label) && label.length >= 6) {
        return {
          customerId: c.id,
          customerName: c.companyName || c.name,
          reason: 'Firma Unvanı',
          docHint: findMatchingOrderHint(c.id, row.amount, orders),
        };
      }

      const tokens = label.split(' ').filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
      if (tokens.length === 0) continue;

      let matched = 0;
      for (const t of tokens) {
        if (hay.includes(t)) matched++;
      }
      const ratio = matched / tokens.length;
      if (
        (tokens.length >= 2 && matched >= 2 && ratio >= 0.6) ||
        (tokens.length === 1 && tokens[0].length >= 6 && matched === 1)
      ) {
        const score = matched * 10 + ratio * 5;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }

    if (best) {
      return {
        customerId: best.id,
        customerName: best.companyName || best.name,
        reason: 'Açıklama',
        docHint: findMatchingOrderHint(best.id, row.amount, orders),
      };
    }
  }

  // 4. Exact open order amount match (unique match only)
  if (row.direction === 'Gelir' && orders && orders.length > 0) {
    const exactOrders = orders.filter(
      (o) => Math.abs((Number(o.total) || 0) - row.amount) <= 0.01
    );
    if (exactOrders.length === 1) {
      const o = exactOrders[0];
      const cust = customers.find((c) => c.id === o.customerId);
      if (cust) {
        return {
          customerId: cust.id,
          customerName: cust.companyName || cust.name,
          reason: 'Tutar / Sipariş',
          docHint: `Sipariş #${o.id}`,
        };
      }
    }
  }

  return null;
}

function findMatchingOrderHint(
  customerId: string,
  amount: number,
  orders: Order[]
): string | undefined {
  if (!orders || orders.length === 0) return undefined;
  const hit = orders.find(
    (o) =>
      String(o.customerId) === String(customerId) &&
      Math.abs((Number(o.total) || 0) - amount) <= 0.01
  );
  return hit ? `Sipariş #${hit.id}` : undefined;
}

export function reconcileExcelStatement(params: {
  parsedRows: ParsedExcelBankRow[];
  openingBalance: number | null;
  closingBalance: number | null;
  currency: string;
  iban: string;
  bankName: string;
  targetAccountId: string;
  cashTransactions: CashTransaction[];
  customers: Customer[];
  orders: Order[];
  importedFingerprints: Set<string>;
}): {
  rows: ReconciledBankRow[];
  summary: ExcelReconciliationSummary;
} {
  const {
    parsedRows,
    openingBalance,
    closingBalance,
    currency,
    iban,
    bankName,
    targetAccountId,
    cashTransactions,
    customers,
    orders,
    importedFingerprints,
  } = params;

  const usedCashIds = new Set<string>();
  const rows: ReconciledBankRow[] = [];

  let matchedKasaCount = 0;
  let possibleDuplicateCount = 0;
  let newMatchedCariCount = 0;
  let newUnmatchedCount = 0;

  for (const row of parsedRows) {
    // 1. Check imported fingerprints or exact reference match in existing CashTransactions
    const refToken = row.reference && !row.reference.startsWith('XLS-') ? row.reference : '';
    let matchedCash: CashTransaction | undefined;
    let matchedCashReason = '';

    if (importedFingerprints.has(row.fingerprint)) {
      matchedCash = (cashTransactions || []).find(
        (ct) =>
          !usedCashIds.has(ct.id) &&
          ct.type === row.direction &&
          Math.abs((Number(ct.amount) || 0) - row.amount) <= 0.01 &&
          dayDiffAbs(ct.date, row.date) <= 2
      );
      matchedCashReason = 'Daha önce Excel ile aktarıldı';
    }

    if (!matchedCash && refToken) {
      matchedCash = (cashTransactions || []).find(
        (ct) =>
          !usedCashIds.has(ct.id) &&
          ct.type === row.direction &&
          Math.abs((Number(ct.amount) || 0) - row.amount) <= 0.01 &&
          String(ct.description || '').includes(refToken)
      );
      if (matchedCash) matchedCashReason = `Referans eşleşti (${refToken})`;
    }

    // 2. Exact account + direction + amount + ±2 day window
    if (!matchedCash) {
      matchedCash = (cashTransactions || []).find(
        (ct) =>
          !usedCashIds.has(ct.id) &&
          (!targetAccountId || targetAccountId === 'KASA' || ct.accountId === targetAccountId) &&
          ct.type === row.direction &&
          Math.abs((Number(ct.amount) || 0) - row.amount) <= 0.01 &&
          dayDiffAbs(ct.date, row.date) <= 2
      );
      if (matchedCash) matchedCashReason = 'Kasa/Banka kaydıyla birebir eşleşti';
    }

    const cariMatch = matchCustomerForExcelRow(row, customers, orders);

    if (matchedCash || importedFingerprints.has(row.fingerprint)) {
      if (matchedCash) usedCashIds.add(matchedCash.id);
      matchedKasaCount++;
      rows.push({
        ...row,
        status: 'matched_kasa',
        matchedCashTx: matchedCash,
        matchedCashReason,
        matchedCustomerId: matchedCash?.customerId || cariMatch?.customerId,
        matchedCustomerName: cariMatch?.customerName,
        matchedCustomerReason: cariMatch?.reason,
        matchedDocHint: cariMatch?.docHint,
      });
      continue;
    }

    // 3. Possible duplicate within ±7 days across any account
    const possibleDup = (cashTransactions || []).find(
      (ct) =>
        !usedCashIds.has(ct.id) &&
        ct.type === row.direction &&
        Math.abs((Number(ct.amount) || 0) - row.amount) <= 0.01 &&
        dayDiffAbs(ct.date, row.date) <= 7
    );

    if (possibleDup) {
      possibleDuplicateCount++;
      rows.push({
        ...row,
        status: 'possible_duplicate',
        matchedCashTx: possibleDup,
        matchedCashReason: `${new Date(possibleDup.date).toLocaleDateString('tr-TR')} tarihli benzer tutar`,
        matchedCustomerId: cariMatch?.customerId,
        matchedCustomerName: cariMatch?.customerName,
        matchedCustomerReason: cariMatch?.reason,
        matchedDocHint: cariMatch?.docHint,
      });
      continue;
    }

    if (cariMatch) {
      newMatchedCariCount++;
      rows.push({
        ...row,
        status: 'new_matched_cari',
        matchedCustomerId: cariMatch.customerId,
        matchedCustomerName: cariMatch.customerName,
        matchedCustomerReason: cariMatch.reason,
        matchedDocHint: cariMatch.docHint,
      });
    } else {
      newUnmatchedCount++;
      rows.push({
        ...row,
        status: 'new_unmatched',
      });
    }
  }

  const totalInflow =
    Math.round(
      parsedRows.filter((r) => r.direction === 'Gelir').reduce((s, r) => s + r.amount, 0) * 100
    ) / 100;
  const totalOutflow =
    Math.round(
      parsedRows.filter((r) => r.direction === 'Gider').reduce((s, r) => s + r.amount, 0) * 100
    ) / 100;

  return {
    rows,
    summary: {
      totalRows: parsedRows.length,
      matchedKasaCount,
      possibleDuplicateCount,
      newMatchedCariCount,
      newUnmatchedCount,
      totalInflow,
      totalOutflow,
      netChange: Math.round((totalInflow - totalOutflow) * 100) / 100,
      openingBalance,
      closingBalance,
      currency,
      iban,
      bankName,
    },
  };
}

export function buildSampleBankExcelFile(
  customers: Customer[],
  bankAccounts: BankAccount[]
): File {
  const today = new Date();
  const fmtDate = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  };

  const firstBank = bankAccounts?.[0];
  const sampleIban =
    firstBank?.iban || 'TR44 0006 2000 0000 0062 9854 10';
  const sampleBankName = firstBank?.bankName || 'Garanti BBVA';

  const c1 = customers?.[0];
  const c2 = customers?.[1];
  const c1Label = c1 ? `${c1.companyName || c1.name}${c1.taxNumber ? ` - VKN:${c1.taxNumber}` : ''}` : 'ANADOLU YAPI MALZEMELERI LTD. STI. - VKN:3216549870';
  const c2Label = c2 ? `${c2.companyName || c2.name}${c2.taxNumber ? ` - VKN:${c2.taxNumber}` : ''}` : 'EGE LOJISTIK SAN. TIC. A.S. - VKN:6549873210';

  const aoa = [
    ['Banka Adı', sampleBankName],
    ['Hesap IBAN', sampleIban],
    ['Para Birimi', 'TRY'],
    ['Tarih', 'İşlem Türü', 'Açıklama', 'Referans No', 'İşlem Tutarı', 'Bakiye'],
    [fmtDate(3), 'FAST', `FAST GELEN - ${c1Label} FATURA TAHSILATI`, 'BNK202601', '34.500,00', '184.500,00'],
    [fmtDate(2), 'POS', 'POS UYE ISYERI GUN SONU HAKEDIS AKTARIMI', 'BNK202602', '12.840,50', '197.340,50'],
    [fmtDate(2), 'EFT', `EFT GIDEN - ${c2Label} TEDARIK ODEMESI`, 'BNK202603', '-18.250,00', '179.090,50'],
    [fmtDate(1), 'Fatura', 'FATURA ODEMESI - CK ELEKTRIK DAGITIM A.S.', 'BNK202604', '-2.460,00', '176.630,50'],
    [fmtDate(0), 'Vergi / SGK', 'GIB VERGI ODEMESI - KDV TAHAKKUK', 'BNK202605', '-8.920,00', '167.710,50'],
    [fmtDate(0), 'Komisyon', 'EFT / HAVALE ISLEM MASRAFI VE BSMV', 'BNK202606', '-18,50', '167.692,00'],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 52 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Banka Ekstresi');

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new File([arrayBuffer], 'ornek-banka-ekstresi.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportReconciliationReportToExcel(params: {
  fileName: string;
  bankName: string;
  iban: string;
  summary: ExcelReconciliationSummary;
  systemBalance: number | null;
  projectedBalance: number | null;
  rows: ReconciledBankRow[];
  rowEdits: Record<string, { selected: boolean; category: string; customerId: string }>;
  customers: Customer[];
}) {
  const {
    fileName,
    bankName,
    iban,
    summary,
    systemBalance,
    projectedBalance,
    rows,
    rowEdits,
    customers,
  } = params;

  const statusLabels: Record<ReconciliationStatus, string> = {
    matched_kasa: 'Mutabık (Sistemde Kayıtlı)',
    possible_duplicate: 'Olası Mükerrer',
    new_matched_cari: 'Yeni - Cari Eşleşti',
    new_unmatched: 'Yeni - Eşleşmedi',
  };

  const summaryRows = [
    ['BANKA EKSTRE & MUTABAKAT RAPORU', ''],
    ['Rapor Tarihi', new Date().toLocaleString('tr-TR')],
    ['Kaynak Dosya', fileName],
    ['Banka', bankName],
    ['IBAN', formatIbanDisplay(iban)],
    ['Para Birimi', summary.currency],
    ['', ''],
    ['Toplam Hareket Sayısı', summary.totalRows],
    ['Sistemde Mutabık (Kayıtlı)', summary.matchedKasaCount],
    ['Yeni - Cari Eşleşen', summary.newMatchedCariCount],
    ['Yeni - Eşleşmeyen', summary.newUnmatchedCount],
    ['Olası Mükerrer', summary.possibleDuplicateCount],
    ['', ''],
    ['Açılış Bakiyesi', summary.openingBalance ?? ''],
    ['Toplam Giriş (+)', summary.totalInflow],
    ['Toplam Çıkış (-)', summary.totalOutflow],
    ['Net Değişim', summary.netChange],
    ['Ekstre Kapanış Bakiyesi', summary.closingBalance ?? ''],
    ['Sistem Mevcut Bakiyesi', systemBalance ?? ''],
    ['Aktarım Sonrası Beklenen Bakiye', projectedBalance ?? ''],
    [
      'Mutabakat Farkı',
      summary.closingBalance !== null && projectedBalance !== null
        ? Math.round((summary.closingBalance - projectedBalance) * 100) / 100
        : '',
    ],
  ];

  const detailHeaders = [
    'Satır',
    'Tarih',
    'Durum',
    'Yön',
    'Tutar',
    'Para Birimi',
    'Kanal',
    'Referans',
    'Açıklama',
    'Kategori',
    'Eşleşen Cari',
    'Eşleşme Notu',
    'Bakiye',
  ];

  const detailRows = rows.map((r) => {
    const edit = rowEdits[r.fingerprint];
    const custId = edit?.customerId || r.matchedCustomerId || '';
    const cust = customers.find((c) => c.id === custId);
    return [
      r.rowIndex,
      r.date,
      statusLabels[r.status],
      r.direction,
      r.direction === 'Gelir' ? r.amount : -r.amount,
      r.currency,
      r.channel,
      r.reference,
      r.description,
      edit?.category || r.suggestedCategory,
      cust ? cust.companyName || cust.name : r.matchedCustomerName || '',
      r.matchedCashReason || r.matchedDocHint || r.matchedCustomerReason || '',
      r.runningBalance ?? '',
    ];
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 32 }, { wch: 38 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Mutabakat Özeti');

  const wsDetails = XLSX.utils.aoa_to_sheet([detailHeaders, ...detailRows]);
  wsDetails['!cols'] = [
    { wch: 7 }, { wch: 12 }, { wch: 24 }, { wch: 8 }, { wch: 14 }, { wch: 10 },
    { wch: 14 }, { wch: 16 }, { wch: 46 }, { wch: 18 }, { wch: 26 }, { wch: 26 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Hareket Detayı');

  const safeSlug = bankName.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'banka';
  XLSX.writeFile(wb, `mutabakat-${safeSlug}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function getExcelTenantHeaders(): Record<string, string> {
  const vkn =
    typeof window !== 'undefined'
      ? localStorage.getItem('esila_tenant_id') || '1111111111'
      : '1111111111';
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': vkn,
  };
}

function mapServerHistoryRow(r: any): ExcelReconciliationHistoryItem {
  return {
    id: String(r.id),
    fileName: String(r.fileName || ''),
    bankName: String(r.bankName || ''),
    iban: String(r.iban || ''),
    bankAccountId: String(r.bankAccountId || 'KASA'),
    totalRows: Number(r.totalRows || 0),
    importedCount: Number(r.importedCount || 0),
    matchedKasaCount: Number(r.matchedCount || 0),
    matchedCariCount: Number(r.matchedCariCount || 0),
    totalInflow: Number(r.totalInflow || 0),
    totalOutflow: Number(r.totalOutflow || 0),
    closingBalance:
      r.closingBalance !== null && r.closingBalance !== undefined
        ? Number(r.closingBalance)
        : null,
    balanceVariance:
      r.balanceVariance !== null && r.balanceVariance !== undefined
        ? Number(r.balanceVariance)
        : null,
    createdAt: String(r.createdAt || new Date().toISOString()),
  };
}

export async function fetchExcelReconciliationHistoryFromServer(): Promise<
  ExcelReconciliationHistoryItem[]
> {
  const res = await fetch('/api/bank-excel/history', {
    headers: getExcelTenantHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.imports)) {
    throw new Error(data.error || 'Excel mutabakat geçmişi sunucudan yüklenemedi.');
  }
  return data.imports.map(mapServerHistoryRow);
}

export async function fetchExcelFingerprintsFromServer(): Promise<Set<string>> {
  const res = await fetch('/api/bank-excel/fingerprints', {
    headers: getExcelTenantHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.fingerprints)) {
    throw new Error(data.error || 'Mükerrer kontrol izleri sunucudan yüklenemedi.');
  }
  return new Set(data.fingerprints.map(String));
}

export async function commitExcelReconciliationToServer(payload: {
  fileName: string;
  bankName: string;
  iban: string;
  bankAccountId: string;
  currency: string;
  totalRows: number;
  matchedCount: number;
  matchedCariCount: number;
  openingBalance: number | null;
  closingBalance: number | null;
  balanceVariance: number | null;
  transactions: Array<{
    fingerprint: string;
    cashTransactionId?: string;
    customerId?: string;
    date: string;
    direction: string;
    amount: number;
    category?: string;
    reference?: string;
    description?: string;
  }>;
}): Promise<{
  importRecord: ExcelReconciliationHistoryItem;
  insertedCount: number;
  skippedDuplicates: number;
}> {
  const res = await fetch('/api/bank-excel/commit', {
    method: 'POST',
    headers: getExcelTenantHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.importRecord) {
    throw new Error(data.error || 'Excel mutabakat kaydı veritabanına yazılamadı.');
  }
  return {
    importRecord: mapServerHistoryRow(data.importRecord),
    insertedCount: Number(data.insertedCount || 0),
    skippedDuplicates: Number(data.skippedDuplicates || 0),
  };
}


