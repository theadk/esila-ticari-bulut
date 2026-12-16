import crypto from 'crypto';
import { getPool, isMysqlConnected } from './db.js';
import { getFallbackTable, insertFallbackRow, updateFallbackRow } from './fallbackDb.js';
import {
  maskSecret,
  normalizeIban,
  parseZiraatMT940,
  type KasaCategory,
  type Mt940Balance,
  type Mt940Channel,
  type ParseMt940Result,
  type ParsedMt940Statement,
  type ParsedMt940Transaction,
} from './ziraatMt940.js';

export type EnparaChannel =
  | Mt940Channel
  | 'Enpara Kart'
  | 'Birikim / Vadeli'
  | 'Ayın Enparalısı'
  | 'Fatura';

export interface EnparaParsedTransaction extends Omit<ParsedMt940Transaction, 'channel'> {
  channel: EnparaChannel;
}

export interface EnparaParseResult extends Omit<ParseMt940Result, 'transactions' | 'statements' | 'summary'> {
  statements: Array<
    Omit<ParsedMt940Statement, 'transactions' | 'isZiraatBank'> & {
      isEnpara: boolean;
      transactions: EnparaParsedTransaction[];
    }
  >;
  transactions: EnparaParsedTransaction[];
  summary: Omit<ParseMt940Result['summary'], 'isZiraatDetected'> & {
    isEnparaDetected: boolean;
  };
}

export interface EnparaMt940ConfigRecord {
  vkn: string;
  enabled: boolean;
  customerNo: string;
  institutionCode: string;
  username: string;
  password: string;
  defaultIban: string;
  defaultBankAccountId: string;
  endpointUrl: string;
  autoSyncBalance: boolean;
  autoMatchCustomers: boolean;
  lastSyncAt: string;
  updatedAt?: string;
}

export interface EnparaMt940ImportRecord {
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

export const DEFAULT_ENPARA_ENDPOINT =
  'https://sirketim.enpara.com/api/v1/hesap-hareketleri/mt940';

const ALLOWED_ENPARA_DOMAINS = [
  'enpara.com',
  'enparabank.com',
  'enparabank.com.tr',
  'qnb.com.tr',
  'qnbfinansbank.com',
];

let tablesInitialized = false;

function isMysqlActive(): boolean {
  return isMysqlConnected();
}

export function validateEnparaEndpointUrl(rawUrl: string): {
  valid: boolean;
  url?: URL;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Enpara web servis URL adresi zorunludur.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Geçersiz URL formatı.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Güvenlik gereği yalnızca HTTPS bağlantısına izin verilir.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL içinde kullanıcı adı veya şifre bulunamaz.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost') {
    return { valid: false, error: 'IP adresi veya yerel adresler kabul edilmez.' };
  }
  const allowed = ALLOWED_ENPARA_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    return {
      valid: false,
      error:
        'Yalnızca resmi Enpara / QNB alan adlarına (*.enpara.com, *.enparabank.com, *.qnb.com.tr, *.qnbfinansbank.com) bağlanılabilir.',
    };
  }
  return { valid: true, url: parsed };
}

function normalizeTurkishUpper(text: string): string {
  return String(text || '')
    .replace(/i/g, 'İ')
    .replace(/ı/g, 'I')
    .toUpperCase();
}

function classifyEnparaChannelAndCategory(
  narrative: string,
  direction: 'Gelir' | 'Gider',
  rawType = ''
): { channel: EnparaChannel; category: KasaCategory } {
  const upper = normalizeTurkishUpper(`${rawType} ${narrative}`);

  if (/AYIN\s*ENPARALISI|ENPARA\s*[İI]ADE|NAKIT\s*[ÖO]D[ÜU]L|CASHBACK/.test(upper)) {
    return { channel: 'Ayın Enparalısı', category: 'Diğer Gelir' };
  }
  if (/B[İI]R[İI]K[İI]M|VADEL[İI]|G[ÜU]NL[ÜU]K\s*FA[İI]Z|MEVDUAT\s*FA[İI]Z|STOPAJ/.test(upper)) {
    return {
      channel: 'Birikim / Vadeli',
      category: direction === 'Gelir' ? 'Diğer Gelir' : 'Diğer Gider',
    };
  }
  if (/ENCARD|ENPARA\.COM\s*KRED[İI]\s*KART|KRED[İI]\s*KARTI|KART\s*HARCAMA|SANAL\s*KART/.test(upper)) {
    return {
      channel: 'Enpara Kart',
      category: direction === 'Gider' ? 'Diğer Gider' : 'Diğer Gelir',
    };
  }
  if (/POS|ÜYE\s*[İI][ŞS]YER[İI]|UYE\s*ISYERI|HAKED[İI][ŞS]|SANAL\s*POS|PAYTR|IYZICO/.test(upper)) {
    return { channel: 'POS', category: direction === 'Gelir' ? 'Satış' : 'Diğer Gider' };
  }
  if (/VERG[İI]|SGK|BA[ĞG]KUR|G[İI]B|KDV|MUHTASAR|DAMGA|STOPAJ\s*[ÖO]DEME/.test(upper)) {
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
  if (/HAVALE|V[İI]RMAN|TRANSFER|ENPARA/.test(upper)) {
    return {
      channel: 'Havale',
      category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
    };
  }
  return {
    channel: 'Diğer',
    category: direction === 'Gelir' ? 'Cari Tahsilat' : 'Cari Ödeme',
  };
}

function refineEnparaTransaction(tx: ParsedMt940Transaction): EnparaParsedTransaction {
  const classified = classifyEnparaChannelAndCategory(tx.narrative, tx.direction);
  const channel: EnparaChannel =
    classified.channel !== 'Diğer' ? classified.channel : (tx.channel as EnparaChannel);
  const suggestedCategory: KasaCategory =
    classified.channel !== 'Diğer' ? classified.category : tx.suggestedCategory;

  return {
    ...tx,
    channel,
    suggestedCategory,
    narrative:
      tx.narrative === 'Ziraat Bankası MT940 Hareketi'
        ? 'Enpara.com Hesap Hareketi'
        : tx.narrative,
  };
}

function isEnparaAccount(iban: string, accountIdRaw: string, transactionRef: string): boolean {
  const norm = normalizeIban(iban);
  // Enpara Bank A.Ş. TCMB Bank Code: 0157 -> IBAN digits 4..9 = '00157'
  // Legacy Enpara.com (QNB Finansbank) TCMB Bank Code: 0111 -> IBAN digits 4..9 = '00111'
  if (norm.startsWith('TR') && norm.length === 26) {
    const bankCode = norm.slice(4, 9);
    if (bankCode === '00157' || bankCode === '00111') {
      return true;
    }
  }
  const combined = `${accountIdRaw} ${transactionRef}`.toUpperCase();
  return /ENPRTRIS|FNNBTRIS|ENPARA|QNB\s*ENPARA|\b0?157\b|\b0?111\b/.test(combined);
}

// =========================================================================
// ENPARA CSV / EXCEL EKSTRE AYRIŞTIRICI (Enpara.com & Enpara.com Şirketim)
// =========================================================================

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseTurkishDate(raw: string): string | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  // YYYY-MM-DD or YYYY-MM-DD HH:mm:ss
  const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD.MM.YYYY or DD/MM/YYYY (with optional time)
  const trMatch = cleaned.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
  if (trMatch) {
    const [, d, m, rawY] = trMatch;
    const year = rawY.length === 2 ? `20${rawY}` : rawY;
    const dd = Number(d);
    const mm = Number(m);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }
  return null;
}

function parseTurkishMoney(raw: string): number | null {
  let cleaned = String(raw || '')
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
      // 12.450,75 -> Turkish format
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // 12,450.75 -> US format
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

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num * 100) / 100;
  return negative ? -Math.abs(rounded) : rounded;
}

function extractCounterpartyInfo(narrative: string): {
  counterpartyName: string;
  counterpartyIban: string;
  counterpartyTaxId: string;
} {
  const ibanMatch = narrative.match(/\bTR\d{2}\s?(?:\d{4}\s?){5}\d{2}\b/i);
  const counterpartyIban = ibanMatch ? normalizeIban(ibanMatch[0]) : '';

  const vknMatch = narrative.match(/(?:VKN|TCKN|VERG[İI]\s*NO|TC)\s*[:=\-]?\s*(\d{10,11})/i);
  const counterpartyTaxId = vknMatch ? vknMatch[1] : '';

  let counterpartyName = '';
  const cleaned = narrative
    .replace(/\bTR\d{2}\s?(?:\d{4}\s?){5}\d{2}\b/gi, '')
    .replace(/(?:VKN|TCKN|VERG[İI]\s*NO)\s*[:=\-]?\s*\d{10,11}/gi, '')
    .replace(/^(?:FAST|EFT|HAVALE|GELEN|G[İI]DEN|ENPARA)\s*(?:GELEN|G[İI]DEN)?\s*[:\-–]?\s*/i, '')
    .trim();

  const parts = cleaned
    .split(/\s+[-–|]\s+|\s*\/\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  if (parts.length > 0) {
    counterpartyName = parts[0].slice(0, 120);
  }

  return { counterpartyName, counterpartyIban, counterpartyTaxId };
}

function makeEnparaFingerprint(
  vkn: string,
  iban: string,
  valueDate: string,
  direction: 'Gelir' | 'Gider',
  amount: number,
  bankRef: string,
  narrative: string
): string {
  const payload = [
    'ENP',
    vkn,
    normalizeIban(iban),
    valueDate,
    direction,
    amount.toFixed(2),
    String(bankRef || '').trim().toUpperCase(),
    String(narrative || '').trim().toUpperCase().slice(0, 160),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function parseEnparaDelimitedStatement(
  rawText: string,
  vkn = '1111111111'
): EnparaParseResult {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '');
  const rawLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    throw new Error('Enpara ekstre dosyası geçerli başlık ve hareket satırları içermiyor.');
  }

  // Detect primary IBAN & currency from metadata header lines (e.g. "Hesap IBAN;TR64 0015 7...")
  let detectedIban = '';
  let detectedCurrency = 'TRY';
  let detectedStatementNo = '';
  for (const line of rawLines.slice(0, 15)) {
    const ibanMatch = line.match(/\bTR\d{2}[\s\-]?(?:\d{4}[\s\-]?){5}\d{2}\b/i);
    if (ibanMatch && !detectedIban) {
      detectedIban = normalizeIban(ibanMatch[0]);
    }
    if (/\bUSD\b/i.test(line)) detectedCurrency = 'USD';
    else if (/\bEUR\b/i.test(line)) detectedCurrency = 'EUR';
    else if (/\bGBP\b/i.test(line)) detectedCurrency = 'GBP';
    const stmtMatch = line.match(/(?:EKSTRE\s*NO|HESAP\s*NO)\s*[:;,\t]\s*([A-Z0-9\-\/]+)/i);
    if (stmtMatch && !detectedStatementNo) {
      detectedStatementNo = stmtMatch[1].trim();
    }
  }

  // Find header row index & delimiter (; , or \t)
  let delimiter = ';';
  let headerIdx = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rawLines.length, 25); i++) {
    const line = rawLines[i];
    const candidates = [';', '\t', ','];
    for (const delim of candidates) {
      const cols = parseDelimitedLine(line, delim);
      if (cols.length < 3) continue;
      const joined = normalizeTurkishUpper(cols.join(' | '));
      const hasDateCol = /TAR[İI]H|VAL[ÖO]R/.test(joined);
      const hasAmountCol = /TUTAR|ALACAK|BOR[ÇC]|M[İI]KTAR/.test(joined);
      if (hasDateCol && hasAmountCol) {
        delimiter = delim;
        headerIdx = i;
        headers = cols.map((c) => normalizeTurkishUpper(c));
        break;
      }
    }
    if (headerIdx !== -1) break;
  }

  if (headerIdx === -1) {
    throw new Error(
      'Enpara ekstre başlık satırı (Tarih, Açıklama, Tutar) bulunamadı. Lütfen Enpara.com / Şirketim Excel, CSV veya MT940 dosyasını yükleyin.'
    );
  }

  const findCol = (patterns: RegExp[], exclude?: RegExp): number =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)) && (!exclude || !exclude.test(h)));

  const dateCol = findCol([/VAL[ÖO]R/, /[İI][ŞS]LEM\s*TAR[İI]H/, /TAR[İI]H/]);
  const typeCol = findCol([/[İI][ŞS]LEM\s*T[ÜU]R/, /HAREKET\s*T[İI]P/, /KANAL/, /T[ÜU]R/]);
  const descCol = findCol([/A[ÇC]IKLAMA/, /DETAY/, /[İI][ŞS]LEM\s*B[İI]LG/]);
  const counterpartyCol = findCol([/ALICI/, /G[ÖO]NDEREN/, /KAR[ŞS]I\s*TARAF/, /UNVAN/]);
  const ibanCol = findCol([/IBAN/]);
  const refCol = findCol([/REFERANS/, /DEKONT/, /F[İI][ŞS]\s*NO/, /REF/]);
  const amountCol = findCol([/[İI][ŞS]LEM\s*TUTAR/, /TUTAR/, /M[İI]KTAR/], /BAK[İI]YE/);
  const creditCol = findCol([/ALACAK/, /G[İI]R[İI][ŞS]/]);
  const debitCol = findCol([/BOR[ÇC]/, /[ÇC]IKI[ŞS]/]);
  const balanceCol = findCol([/BAK[İI]YE/]);
  const currencyCol = findCol([/PARA\s*B[İI]R[İI]M/, /D[ÖO]V[İI]Z/, /KUR/]);

  const transactions: EnparaParsedTransaction[] = [];
  const warnings: string[] = [];
  const rowBalances: Array<{ date: string; balance: number; signedAmount: number }> = [];

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cols = parseDelimitedLine(rawLines[i], delimiter);
    if (cols.length < 3) continue;

    const valueDate = dateCol >= 0 ? parseTurkishDate(cols[dateCol]) : null;
    if (!valueDate) continue;

    let signedAmount: number | null = null;
    if (amountCol >= 0 && cols[amountCol]) {
      signedAmount = parseTurkishMoney(cols[amountCol]);
    }
    if (signedAmount === null && (creditCol >= 0 || debitCol >= 0)) {
      const creditVal = creditCol >= 0 ? parseTurkishMoney(cols[creditCol]) : null;
      const debitVal = debitCol >= 0 ? parseTurkishMoney(cols[debitCol]) : null;
      if (creditVal && Math.abs(creditVal) > 0) {
        signedAmount = Math.abs(creditVal);
      } else if (debitVal && Math.abs(debitVal) > 0) {
        signedAmount = -Math.abs(debitVal);
      }
    }

    if (signedAmount === null || signedAmount === 0) continue;

    const direction: 'Gelir' | 'Gider' = signedAmount > 0 ? 'Gelir' : 'Gider';
    const amount = Math.round(Math.abs(signedAmount) * 100) / 100;
    const rawType = typeCol >= 0 ? String(cols[typeCol] || '').trim() : '';
    const rawDesc = descCol >= 0 ? String(cols[descCol] || '').trim() : '';
    const explicitCounterparty = counterpartyCol >= 0 ? String(cols[counterpartyCol] || '').trim() : '';
    const rowIban = ibanCol >= 0 ? normalizeIban(cols[ibanCol] || '') : '';
    const bankRef = refCol >= 0 ? String(cols[refCol] || '').trim() : `ENP-${i}`;
    const rowCurrencyRaw = currencyCol >= 0 ? String(cols[currencyCol] || '').trim().toUpperCase() : '';
    const currency =
      rowCurrencyRaw === 'TL' || !rowCurrencyRaw
        ? detectedCurrency
        : /^[A-Z]{3}$/.test(rowCurrencyRaw)
        ? rowCurrencyRaw
        : detectedCurrency;

    const narrativeParts = [rawType, explicitCounterparty, rawDesc].filter(Boolean);
    const narrative = (narrativeParts.join(' - ') || 'Enpara.com Hesap Hareketi').slice(0, 600);
    const extracted = extractCounterpartyInfo(narrative);
    const classified = classifyEnparaChannelAndCategory(narrative, direction, rawType);
    const acctIban = detectedIban || (isEnparaAccount(rowIban, '', '') ? rowIban : '');

    const rowBal = balanceCol >= 0 ? parseTurkishMoney(cols[balanceCol]) : null;
    if (rowBal !== null) {
      rowBalances.push({ date: valueDate, balance: rowBal, signedAmount });
    }

    const fingerprint = makeEnparaFingerprint(
      vkn,
      acctIban,
      valueDate,
      direction,
      amount,
      bankRef,
      narrative
    );

    transactions.push({
      fingerprint,
      statementRef: detectedStatementNo || `ENPARA-${valueDate}`,
      statementNo: detectedStatementNo || valueDate.slice(0, 7),
      accountIban: acctIban,
      valueDate,
      entryDate: valueDate,
      direction,
      dcMark: direction === 'Gelir' ? 'C' : 'D',
      currency,
      amount,
      swiftCode: 'NTRF',
      customerRef: bankRef,
      bankRef,
      narrative,
      channel: classified.channel,
      counterpartyName: explicitCounterparty || extracted.counterpartyName,
      counterpartyIban:
        rowIban && rowIban !== acctIban ? rowIban : extracted.counterpartyIban,
      counterpartyTaxId: extracted.counterpartyTaxId,
      suggestedCategory: classified.category,
    });
  }

  if (transactions.length === 0) {
    warnings.push('Dosyada geçerli tarih ve tutar içeren Enpara hesap hareketi bulunamadı.');
  }

  const totalInflow =
    Math.round(
      transactions.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;
  const totalOutflow =
    Math.round(
      transactions.filter((t) => t.direction === 'Gider').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;
  const netChange = Math.round((totalInflow - totalOutflow) * 100) / 100;

  // Derive opening & closing balances from running balance column (handle both asc & desc order)
  let openingBalance: Mt940Balance | null = null;
  let closingBalance: Mt940Balance | null = null;
  if (rowBalances.length > 0) {
    const first = rowBalances[0];
    const last = rowBalances[rowBalances.length - 1];
    const isDescending = first.date > last.date;
    const newest = isDescending ? first : last;
    const oldest = isDescending ? last : first;
    const openAmt = Math.round((oldest.balance - oldest.signedAmount) * 100) / 100;

    openingBalance = {
      mark: openAmt >= 0 ? 'C' : 'D',
      date: oldest.date,
      currency: detectedCurrency,
      amount: openAmt,
      raw: String(openAmt),
    };
    closingBalance = {
      mark: newest.balance >= 0 ? 'C' : 'D',
      date: newest.date,
      currency: detectedCurrency,
      amount: newest.balance,
      raw: String(newest.balance),
    };
  }

  const isEnp =
    isEnparaAccount(detectedIban, cleanText.slice(0, 400), detectedStatementNo) ||
    /ENPARA/i.test(cleanText.slice(0, 800));

  const branchCode = detectedIban.length === 26 ? detectedIban.slice(9, 14) : '';
  const accountNumber = detectedIban.length === 26 ? detectedIban.slice(14) : detectedStatementNo;

  const statement = {
    transactionRef: detectedStatementNo || `ENPARA-${new Date().toISOString().slice(0, 10)}`,
    accountIdRaw: detectedIban || 'ENPARA',
    accountIban: detectedIban,
    branchCode,
    accountNumber,
    isEnpara: isEnp,
    statementNo: detectedStatementNo || 'CSV/Excel',
    currency: detectedCurrency,
    openingBalance,
    closingBalance,
    availableBalance: closingBalance,
    totalInflow,
    totalOutflow,
    netChange,
    transactions,
  };

  return {
    statements: [statement],
    transactions,
    summary: {
      statementCount: 1,
      transactionCount: transactions.length,
      newCount: transactions.length,
      duplicateCount: 0,
      totalInflow,
      totalOutflow,
      netChange,
      openingBalance: openingBalance ? openingBalance.amount : null,
      closingBalance: closingBalance ? closingBalance.amount : null,
      currency: detectedCurrency,
      primaryIban: detectedIban,
      isEnparaDetected: isEnp,
    },
    warnings,
  };
}

export function parseEnparaMT940(rawText: string, vkn = '1111111111'): EnparaParseResult {
  const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();
  // Auto-detect MT940 vs Enpara CSV/Excel text
  const looksLikeMt940 = /:20:/.test(trimmed) || /:60F:|:60M:|:61:/.test(trimmed);

  if (!looksLikeMt940) {
    return parseEnparaDelimitedStatement(trimmed, vkn);
  }

  const base = parseZiraatMT940(trimmed, vkn);

  const statements = base.statements.map((st) => {
    const refinedTxs = st.transactions.map(refineEnparaTransaction);
    const isEnp = isEnparaAccount(st.accountIban, st.accountIdRaw, st.transactionRef);
    const { isZiraatBank: _unused, ...rest } = st;
    return {
      ...rest,
      isEnpara: isEnp,
      transactions: refinedTxs,
    };
  });

  const transactions = statements.flatMap((s) => s.transactions);
  const { isZiraatDetected: _unusedSummary, ...summaryRest } = base.summary;

  return {
    statements,
    transactions,
    summary: {
      ...summaryRest,
      isEnparaDetected: statements.some((s) => s.isEnpara),
    },
    warnings: base.warnings,
  };
}

// =========================================================================
// DATABASE PERSISTENCE (MySQL + Fallback DB)
// =========================================================================

export async function ensureEnparaMt940Tables(): Promise<void> {
  if (tablesInitialized || !isMysqlActive()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS enpara_mt940_config (
        vkn VARCHAR(50) PRIMARY KEY,
        enabled BOOLEAN DEFAULT FALSE,
        customerNo VARCHAR(100),
        institutionCode VARCHAR(100),
        username VARCHAR(150),
        password TEXT,
        defaultIban VARCHAR(40),
        defaultBankAccountId VARCHAR(100),
        endpointUrl VARCHAR(500),
        autoSyncBalance BOOLEAN DEFAULT TRUE,
        autoMatchCustomers BOOLEAN DEFAULT TRUE,
        lastSyncAt VARCHAR(50),
        updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS enpara_mt940_imports (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        source VARCHAR(30) NOT NULL DEFAULT 'file',
        fileName VARCHAR(255),
        accountIban VARCHAR(40),
        bankAccountId VARCHAR(100),
        statementNo VARCHAR(80),
        openingBalance DECIMAL(15,2) NULL,
        closingBalance DECIMAL(15,2) NULL,
        totalRows INT DEFAULT 0,
        importedCount INT DEFAULT 0,
        skippedCount INT DEFAULT 0,
        totalInflow DECIMAL(15,2) DEFAULT 0,
        totalOutflow DECIMAL(15,2) DEFAULT 0,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_enp_imp_vkn_created (vkn, createdAt)
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS enpara_mt940_transactions (
        id VARCHAR(100) PRIMARY KEY,
        vkn VARCHAR(50) NOT NULL,
        importId VARCHAR(100) NOT NULL,
        fingerprint VARCHAR(64) NOT NULL,
        accountIban VARCHAR(40),
        bankAccountId VARCHAR(100),
        cashTransactionId VARCHAR(100),
        customerId VARCHAR(100),
        valueDate VARCHAR(20),
        direction VARCHAR(20),
        amount DECIMAL(15,2) DEFAULT 0,
        category VARCHAR(80),
        channel VARCHAR(40),
        bankRef VARCHAR(120),
        narrative TEXT,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_enp_tx_vkn_fp (vkn, fingerprint),
        INDEX idx_enp_tx_vkn_date (vkn, valueDate)
      )
    `);
    tablesInitialized = true;
  } catch (err) {
    console.warn('ensureEnparaMt940Tables warning:', err);
  }
}

export async function getEnparaConfig(vkn: string): Promise<EnparaMt940ConfigRecord> {
  const defaults: EnparaMt940ConfigRecord = {
    vkn,
    enabled: false,
    customerNo: String(process.env.ENPARA_MT940_CUSTOMER_NO || ''),
    institutionCode: '',
    username: String(process.env.ENPARA_MT940_USERNAME || ''),
    password: String(process.env.ENPARA_MT940_PASSWORD || ''),
    defaultIban: '',
    defaultBankAccountId: '',
    endpointUrl: String(process.env.ENPARA_MT940_ENDPOINT || DEFAULT_ENPARA_ENDPOINT),
    autoSyncBalance: true,
    autoMatchCustomers: true,
    lastSyncAt: '',
  };

  if (isMysqlActive()) {
    try {
      await ensureEnparaMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM enpara_mt940_config WHERE vkn = ? LIMIT 1',
        [vkn]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const r = rows[0];
        return {
          vkn,
          enabled: Boolean(r.enabled),
          customerNo: String(r.customerNo || defaults.customerNo),
          institutionCode: String(r.institutionCode || ''),
          username: String(r.username || defaults.username),
          password: String(r.password || defaults.password),
          defaultIban: String(r.defaultIban || ''),
          defaultBankAccountId: String(r.defaultBankAccountId || ''),
          endpointUrl: String(r.endpointUrl || defaults.endpointUrl),
          autoSyncBalance: r.autoSyncBalance !== undefined ? Boolean(r.autoSyncBalance) : true,
          autoMatchCustomers: r.autoMatchCustomers !== undefined ? Boolean(r.autoMatchCustomers) : true,
          lastSyncAt: String(r.lastSyncAt || ''),
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
        };
      }
      return defaults;
    } catch (err) {
      console.warn('getEnparaConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('enpara_mt940_config') || []) as any[];
  const found = rows.find((r) => String(r.vkn) === vkn);
  if (!found) return defaults;
  return {
    ...defaults,
    ...found,
    enabled: Boolean(found.enabled),
    autoSyncBalance: found.autoSyncBalance !== undefined ? Boolean(found.autoSyncBalance) : true,
    autoMatchCustomers: found.autoMatchCustomers !== undefined ? Boolean(found.autoMatchCustomers) : true,
  };
}

export async function saveEnparaConfig(
  vkn: string,
  input: Partial<EnparaMt940ConfigRecord>
): Promise<EnparaMt940ConfigRecord> {
  const existing = await getEnparaConfig(vkn);

  const candidateEndpoint = String(
    input.endpointUrl !== undefined
      ? input.endpointUrl
      : existing.endpointUrl || DEFAULT_ENPARA_ENDPOINT
  ).trim();
  if (candidateEndpoint) {
    const check = validateEnparaEndpointUrl(candidateEndpoint);
    if (!check.valid) {
      throw new Error(check.error || 'Geçersiz Enpara servis URL adresi.');
    }
  }

  const incomingPassword = typeof input.password === 'string' ? input.password.trim() : '';
  const finalPassword =
    incomingPassword && !incomingPassword.includes('•') ? incomingPassword : existing.password;

  const merged: EnparaMt940ConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    customerNo: String(input.customerNo !== undefined ? input.customerNo : existing.customerNo)
      .trim()
      .slice(0, 100),
    institutionCode: String(
      input.institutionCode !== undefined ? input.institutionCode : existing.institutionCode
    )
      .trim()
      .slice(0, 100),
    username: String(input.username !== undefined ? input.username : existing.username)
      .trim()
      .slice(0, 150),
    password: finalPassword,
    defaultIban: normalizeIban(
      input.defaultIban !== undefined ? input.defaultIban : existing.defaultIban
    ).slice(0, 34),
    defaultBankAccountId: String(
      input.defaultBankAccountId !== undefined
        ? input.defaultBankAccountId
        : existing.defaultBankAccountId
    )
      .trim()
      .slice(0, 100),
    endpointUrl: candidateEndpoint || DEFAULT_ENPARA_ENDPOINT,
    autoSyncBalance:
      input.autoSyncBalance !== undefined ? Boolean(input.autoSyncBalance) : existing.autoSyncBalance,
    autoMatchCustomers:
      input.autoMatchCustomers !== undefined
        ? Boolean(input.autoMatchCustomers)
        : existing.autoMatchCustomers,
    lastSyncAt: String(input.lastSyncAt !== undefined ? input.lastSyncAt : existing.lastSyncAt || ''),
    updatedAt: new Date().toISOString(),
  };

  if (isMysqlActive()) {
    try {
      await ensureEnparaMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO enpara_mt940_config
          (vkn, enabled, customerNo, institutionCode, username, password, defaultIban, defaultBankAccountId, endpointUrl, autoSyncBalance, autoMatchCustomers, lastSyncAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
          enabled = VALUES(enabled),
          customerNo = VALUES(customerNo),
          institutionCode = VALUES(institutionCode),
          username = VALUES(username),
          password = VALUES(password),
          defaultIban = VALUES(defaultIban),
          defaultBankAccountId = VALUES(defaultBankAccountId),
          endpointUrl = VALUES(endpointUrl),
          autoSyncBalance = VALUES(autoSyncBalance),
          autoMatchCustomers = VALUES(autoMatchCustomers),
          lastSyncAt = VALUES(lastSyncAt)`,
        [
          merged.vkn,
          merged.enabled ? 1 : 0,
          merged.customerNo,
          merged.institutionCode,
          merged.username,
          merged.password,
          merged.defaultIban,
          merged.defaultBankAccountId,
          merged.endpointUrl,
          merged.autoSyncBalance ? 1 : 0,
          merged.autoMatchCustomers ? 1 : 0,
          merged.lastSyncAt,
        ]
      );
      return merged;
    } catch (err) {
      console.warn('saveEnparaConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('enpara_mt940_config') || []) as any[];
  const exists = rows.find((r) => String(r.vkn) === vkn);
  if (exists) {
    updateFallbackRow('enpara_mt940_config', exists.id || vkn, vkn, {
      ...merged,
      id: exists.id || vkn,
    });
  } else {
    insertFallbackRow('enpara_mt940_config', { id: vkn, ...merged });
  }
  return merged;
}

export function sanitizeEnparaConfigForClient(cfg: EnparaMt940ConfigRecord) {
  return {
    vkn: cfg.vkn,
    enabled: cfg.enabled,
    customerNo: cfg.customerNo,
    institutionCode: cfg.institutionCode,
    username: cfg.username,
    hasPassword: Boolean(cfg.password),
    passwordMasked: maskSecret(cfg.password),
    defaultIban: cfg.defaultIban,
    defaultBankAccountId: cfg.defaultBankAccountId,
    endpointUrl: cfg.endpointUrl || DEFAULT_ENPARA_ENDPOINT,
    autoSyncBalance: cfg.autoSyncBalance,
    autoMatchCustomers: cfg.autoMatchCustomers,
    lastSyncAt: cfg.lastSyncAt,
    updatedAt: cfg.updatedAt,
  };
}

export async function getEnparaImportedFingerprints(
  vkn: string,
  fingerprints: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = Array.from(new Set(fingerprints.filter(Boolean)));
  if (unique.length === 0) return result;

  if (isMysqlActive()) {
    try {
      await ensureEnparaMt940Tables();
      const pool = getPool();
      for (let i = 0; i < unique.length; i += 200) {
        const chunk = unique.slice(i, i + 200);
        const placeholders = chunk.map(() => '?').join(',');
        const [rows]: any = await pool.query(
          `SELECT fingerprint, cashTransactionId FROM enpara_mt940_transactions WHERE vkn = ? AND fingerprint IN (${placeholders})`,
          [vkn, ...chunk]
        );
        if (Array.isArray(rows)) {
          for (const row of rows) {
            result.set(String(row.fingerprint), String(row.cashTransactionId || ''));
          }
        }
      }
      return result;
    } catch (err) {
      console.warn('getEnparaImportedFingerprints MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('enpara_mt940_transactions') || []) as any[];
  const set = new Set(unique);
  for (const row of fbRows) {
    if (String(row.vkn) === vkn && set.has(String(row.fingerprint))) {
      result.set(String(row.fingerprint), String(row.cashTransactionId || ''));
    }
  }
  return result;
}

export async function markEnparaDuplicates(
  vkn: string,
  parsed: EnparaParseResult
): Promise<EnparaParseResult> {
  const existing = await getEnparaImportedFingerprints(
    vkn,
    parsed.transactions.map((t) => t.fingerprint)
  );

  let duplicateCount = 0;
  for (const tx of parsed.transactions) {
    if (existing.has(tx.fingerprint)) {
      tx.alreadyImported = true;
      tx.importedCashTxId = existing.get(tx.fingerprint) || '';
      duplicateCount++;
    } else {
      tx.alreadyImported = false;
    }
  }

  parsed.summary.duplicateCount = duplicateCount;
  parsed.summary.newCount = Math.max(0, parsed.transactions.length - duplicateCount);
  return parsed;
}

export interface CommitEnparaTransactionInput {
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
}

export async function commitEnparaImportBatch(
  vkn: string,
  payload: {
    source: 'file' | 'paste' | 'webservice' | 'sample';
    fileName: string;
    accountIban: string;
    bankAccountId: string;
    statementNo: string;
    openingBalance: number | null;
    closingBalance: number | null;
    totalRows: number;
    skippedCount: number;
    transactions: CommitEnparaTransactionInput[];
  }
): Promise<{
  importRecord: EnparaMt940ImportRecord;
  committedFingerprints: string[];
  skippedDuplicates: number;
}> {
  const importId = `ENPMT-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const existing = await getEnparaImportedFingerprints(
    vkn,
    payload.transactions.map((t) => t.fingerprint)
  );

  const toInsert = payload.transactions.filter(
    (t) => t.fingerprint && !existing.has(t.fingerprint) && Number.isFinite(Number(t.amount))
  );
  const skippedDuplicates = payload.transactions.length - toInsert.length;

  const totalInflow =
    Math.round(
      toInsert.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + Number(t.amount || 0), 0) *
        100
    ) / 100;
  const totalOutflow =
    Math.round(
      toInsert.filter((t) => t.direction === 'Gider').reduce((s, t) => s + Number(t.amount || 0), 0) *
        100
    ) / 100;

  const importRecord: EnparaMt940ImportRecord = {
    id: importId,
    vkn,
    source: payload.source || 'file',
    fileName: String(payload.fileName || 'enpara-ekstre.mt940').slice(0, 255),
    accountIban: normalizeIban(payload.accountIban).slice(0, 40),
    bankAccountId: String(payload.bankAccountId || 'KASA').slice(0, 100),
    statementNo: String(payload.statementNo || '').slice(0, 80),
    openingBalance: payload.openingBalance,
    closingBalance: payload.closingBalance,
    totalRows: Number(payload.totalRows || payload.transactions.length),
    importedCount: toInsert.length,
    skippedCount: Number(payload.skippedCount || 0) + skippedDuplicates,
    totalInflow,
    totalOutflow,
    createdAt,
  };

  if (isMysqlActive()) {
    try {
      await ensureEnparaMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO enpara_mt940_imports
          (id, vkn, source, fileName, accountIban, bankAccountId, statementNo, openingBalance, closingBalance, totalRows, importedCount, skippedCount, totalInflow, totalOutflow)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          importRecord.id,
          importRecord.vkn,
          importRecord.source,
          importRecord.fileName,
          importRecord.accountIban,
          importRecord.bankAccountId,
          importRecord.statementNo,
          importRecord.openingBalance,
          importRecord.closingBalance,
          importRecord.totalRows,
          importRecord.importedCount,
          importRecord.skippedCount,
          importRecord.totalInflow,
          importRecord.totalOutflow,
        ]
      );

      for (const tx of toInsert) {
        const txRowId = `ENPTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        await pool.query(
          `INSERT IGNORE INTO enpara_mt940_transactions
            (id, vkn, importId, fingerprint, accountIban, bankAccountId, cashTransactionId, customerId, valueDate, direction, amount, category, channel, bankRef, narrative)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            txRowId,
            vkn,
            importRecord.id,
            tx.fingerprint,
            normalizeIban(tx.accountIban).slice(0, 40),
            String(tx.bankAccountId || 'KASA').slice(0, 100),
            String(tx.cashTransactionId || '').slice(0, 100),
            String(tx.customerId || '').slice(0, 100),
            String(tx.valueDate || '').slice(0, 20),
            tx.direction,
            Number(tx.amount || 0),
            String(tx.category || '').slice(0, 80),
            String(tx.channel || '').slice(0, 40),
            String(tx.bankRef || '').slice(0, 120),
            String(tx.narrative || '').slice(0, 2000),
          ]
        );
      }

      return {
        importRecord,
        committedFingerprints: toInsert.map((t) => t.fingerprint),
        skippedDuplicates,
      };
    } catch (err) {
      console.warn('commitEnparaImportBatch MySQL fallback:', err);
    }
  }

  insertFallbackRow('enpara_mt940_imports', importRecord);
  for (const tx of toInsert) {
    insertFallbackRow('enpara_mt940_transactions', {
      id: `ENPTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      vkn,
      importId: importRecord.id,
      ...tx,
      createdAt,
    });
  }

  return {
    importRecord,
    committedFingerprints: toInsert.map((t) => t.fingerprint),
    skippedDuplicates,
  };
}

export async function listEnparaImports(
  vkn: string,
  limit = 30
): Promise<EnparaMt940ImportRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));

  if (isMysqlActive()) {
    try {
      await ensureEnparaMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM enpara_mt940_imports WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
        [vkn, safeLimit]
      );
      if (Array.isArray(rows)) {
        return rows.map((r: any) => ({
          id: String(r.id),
          vkn: String(r.vkn),
          source: (r.source || 'file') as any,
          fileName: String(r.fileName || ''),
          accountIban: String(r.accountIban || ''),
          bankAccountId: String(r.bankAccountId || ''),
          statementNo: String(r.statementNo || ''),
          openingBalance:
            r.openingBalance !== null && r.openingBalance !== undefined
              ? Number(r.openingBalance)
              : null,
          closingBalance:
            r.closingBalance !== null && r.closingBalance !== undefined
              ? Number(r.closingBalance)
              : null,
          totalRows: Number(r.totalRows || 0),
          importedCount: Number(r.importedCount || 0),
          skippedCount: Number(r.skippedCount || 0),
          totalInflow: Number(r.totalInflow || 0),
          totalOutflow: Number(r.totalOutflow || 0),
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        }));
      }
    } catch (err) {
      console.warn('listEnparaImports MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('enpara_mt940_imports') || []) as any[];
  return fbRows
    .filter((r) => String(r.vkn) === vkn)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, safeLimit);
}

// =========================================================================
// ENPARA.COM ŞİRKETİM / AÇIK BANKACILIK WEB SERVİSİ İSTEMCİSİ (HTTPS + ALLOWLIST)
// =========================================================================

function escapeXmlValue(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseJsonTransactionsPayload(
  json: any,
  vkn: string,
  fallbackIban: string
): EnparaParseResult | null {
  const list =
    (Array.isArray(json) && json) ||
    (Array.isArray(json?.transactions) && json.transactions) ||
    (Array.isArray(json?.hareketler) && json.hareketler) ||
    (Array.isArray(json?.data?.transactions) && json.data.transactions) ||
    (Array.isArray(json?.data?.hareketler) && json.data.hareketler) ||
    (Array.isArray(json?.result?.transactions) && json.result.transactions) ||
    null;

  if (!list) return null;

  const accountIban = normalizeIban(
    json?.iban || json?.accountIban || json?.data?.iban || fallbackIban
  );
  const currency = String(json?.currency || json?.paraBirimi || 'TRY').toUpperCase();
  const transactions: EnparaParsedTransaction[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i] || {};
    const rawDate =
      item.valueDate || item.transactionDate || item.valorTarihi || item.islemTarihi || item.tarih || '';
    const valueDate = parseTurkishDate(String(rawDate)) || new Date().toISOString().slice(0, 10);

    const rawAmt =
      item.amount !== undefined
        ? Number(item.amount)
        : item.tutar !== undefined
        ? parseTurkishMoney(String(item.tutar))
        : null;
    if (rawAmt === null || !Number.isFinite(rawAmt) || rawAmt === 0) continue;

    const dirHint = String(item.direction || item.borcAlacak || item.creditDebit || '').toUpperCase();
    const isCredit =
      dirHint === 'C' || dirHint === 'CRDT' || dirHint === 'A' || dirHint === 'GELIR'
        ? true
        : dirHint === 'D' || dirHint === 'DBIT' || dirHint === 'B' || dirHint === 'GIDER'
        ? false
        : rawAmt > 0;

    const direction: 'Gelir' | 'Gider' = isCredit ? 'Gelir' : 'Gider';
    const amount = Math.round(Math.abs(rawAmt) * 100) / 100;
    const rawType = String(item.transactionType || item.islemTuru || item.channel || '').trim();
    const narrative = String(
      item.description || item.aciklama || item.narrative || rawType || 'Enpara.com Hesap Hareketi'
    )
      .trim()
      .slice(0, 600);
    const bankRef = String(
      item.referenceNo || item.referansNo || item.refNo || item.id || `ENPWS-${i}`
    ).trim();
    const extracted = extractCounterpartyInfo(narrative);
    const classified = classifyEnparaChannelAndCategory(narrative, direction, rawType);

    transactions.push({
      fingerprint: makeEnparaFingerprint(
        vkn,
        accountIban,
        valueDate,
        direction,
        amount,
        bankRef,
        narrative
      ),
      statementRef: String(json?.statementNo || `ENPWS-${valueDate}`),
      statementNo: String(json?.statementNo || valueDate.slice(0, 7)),
      accountIban,
      valueDate,
      entryDate: valueDate,
      direction,
      dcMark: direction === 'Gelir' ? 'C' : 'D',
      currency: String(item.currency || item.paraBirimi || currency).toUpperCase() || 'TRY',
      amount,
      swiftCode: 'NTRF',
      customerRef: bankRef,
      bankRef,
      narrative,
      channel: classified.channel,
      counterpartyName: String(item.counterpartyName || item.karsiTaraf || extracted.counterpartyName || ''),
      counterpartyIban: normalizeIban(
        String(item.counterpartyIban || item.karsiIban || extracted.counterpartyIban || '')
      ),
      counterpartyTaxId: String(item.counterpartyTaxId || extracted.counterpartyTaxId || ''),
      suggestedCategory: classified.category,
    });
  }

  const totalInflow =
    Math.round(
      transactions.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;
  const totalOutflow =
    Math.round(
      transactions.filter((t) => t.direction === 'Gider').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;

  const openVal =
    json?.openingBalance !== undefined && json?.openingBalance !== null
      ? Number(json.openingBalance)
      : null;
  const closeVal =
    json?.closingBalance !== undefined && json?.closingBalance !== null
      ? Number(json.closingBalance)
      : json?.balance !== undefined && json?.balance !== null
      ? Number(json.balance)
      : null;

  const today = new Date().toISOString().slice(0, 10);
  const openingBalance: Mt940Balance | null =
    openVal !== null && Number.isFinite(openVal)
      ? { mark: openVal >= 0 ? 'C' : 'D', date: today, currency, amount: openVal, raw: String(openVal) }
      : null;
  const closingBalance: Mt940Balance | null =
    closeVal !== null && Number.isFinite(closeVal)
      ? { mark: closeVal >= 0 ? 'C' : 'D', date: today, currency, amount: closeVal, raw: String(closeVal) }
      : null;

  const isEnp = isEnparaAccount(accountIban, 'ENPARA', '');

  return {
    statements: [
      {
        transactionRef: `ENPWS-${today}`,
        accountIdRaw: accountIban || 'ENPARA',
        accountIban,
        branchCode: accountIban.length === 26 ? accountIban.slice(9, 14) : '',
        accountNumber: accountIban.length === 26 ? accountIban.slice(14) : '',
        isEnpara: isEnp,
        statementNo: String(json?.statementNo || 'API'),
        currency,
        openingBalance,
        closingBalance,
        availableBalance: closingBalance,
        totalInflow,
        totalOutflow,
        netChange: Math.round((totalInflow - totalOutflow) * 100) / 100,
        transactions,
      },
    ],
    transactions,
    summary: {
      statementCount: 1,
      transactionCount: transactions.length,
      newCount: transactions.length,
      duplicateCount: 0,
      totalInflow,
      totalOutflow,
      netChange: Math.round((totalInflow - totalOutflow) * 100) / 100,
      openingBalance: openingBalance ? openingBalance.amount : null,
      closingBalance: closingBalance ? closingBalance.amount : null,
      currency,
      primaryIban: accountIban,
      isEnparaDetected: isEnp,
    },
    warnings: [],
  };
}

function extractMt940FromServiceResponse(bodyText: string): string | null {
  const trimmed = String(bodyText || '').trim();
  if (!trimmed) return null;

  if (/:20:/.test(trimmed) && /:60F:|:60M:|:61:/.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const candidate =
        parsed?.mt940 ||
        parsed?.MT940 ||
        parsed?.content ||
        parsed?.ekstre ||
        parsed?.value?.mt940 ||
        parsed?.data?.mt940 ||
        parsed?.data?.content;
      if (typeof candidate === 'string' && candidate.trim()) {
        if (/:20:/.test(candidate)) return candidate;
        const decoded = Buffer.from(candidate, 'base64').toString('utf8');
        if (/:20:/.test(decoded)) return decoded;
      }
    } catch {
      // ignore
    }
  }

  const xmlTagMatch = trimmed.match(
    /<(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)>/i
  );
  if (xmlTagMatch && xmlTagMatch[1]) {
    const inner = xmlTagMatch[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();
    if (/:20:/.test(inner)) return inner;
    try {
      const decoded = Buffer.from(inner, 'base64').toString('utf8');
      if (/:20:/.test(decoded)) return decoded;
    } catch {
      // ignore
    }
  }

  return null;
}

export async function syncEnparaWebService(
  vkn: string,
  params: {
    startDate: string;
    endDate: string;
    iban?: string;
  }
): Promise<{
  success: boolean;
  needsConfig?: boolean;
  parsed?: EnparaParseResult;
  rawMt940?: string;
  error?: string;
  httpStatus?: number;
}> {
  const cfg = await getEnparaConfig(vkn);
  if (!cfg.username || !cfg.password || !cfg.customerNo) {
    return {
      success: false,
      needsConfig: true,
      error:
        'Enpara.com Şirketim Web Servis bilgileri eksik. Lütfen Web Servis Ayarları sekmesinden Müşteri No / VKN, API Kullanıcı Adı ve API Anahtarı / Parola bilgilerinizi kaydedin.',
    };
  }

  const urlCheck = validateEnparaEndpointUrl(cfg.endpointUrl || DEFAULT_ENPARA_ENDPOINT);
  if (!urlCheck.valid || !urlCheck.url) {
    return {
      success: false,
      error: urlCheck.error || 'Geçersiz Enpara servis adresi.',
    };
  }

  const targetIban = normalizeIban(params.iban || cfg.defaultIban);
  const startDate = String(params.startDate || '').slice(0, 10);
  const endDate = String(params.endDate || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return { success: false, error: 'Başlangıç ve bitiş tarihleri YYYY-AA-GG formatında olmalıdır.' };
  }

  const isSoapEndpoint = /\.(asmx|svc)(\?|$)/i.test(urlCheck.url.pathname);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    let response: Response;

    if (isSoapEndpoint) {
      const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetMT940Statement xmlns="http://tempuri.org/">
      <KurumKodu>${escapeXmlValue(cfg.institutionCode)}</KurumKodu>
      <MusteriNo>${escapeXmlValue(cfg.customerNo)}</MusteriNo>
      <KullaniciAdi>${escapeXmlValue(cfg.username)}</KullaniciAdi>
      <Sifre>${escapeXmlValue(cfg.password)}</Sifre>
      <IBAN>${escapeXmlValue(targetIban)}</IBAN>
      <BaslangicTarihi>${escapeXmlValue(startDate)}</BaslangicTarihi>
      <BitisTarihi>${escapeXmlValue(endDate)}</BitisTarihi>
    </GetMT940Statement>
  </soap:Body>
</soap:Envelope>`;

      response = await fetch(urlCheck.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: '"http://tempuri.org/GetMT940Statement"',
          Accept: 'text/xml, application/xml, text/plain, application/json',
        },
        body: soapEnvelope,
        signal: controller.signal,
      });
    } else {
      const basicAuth = Buffer.from(`${cfg.username}:${cfg.password}`, 'utf8').toString('base64');
      response = await fetch(urlCheck.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json, text/plain, text/xml',
          Authorization: `Basic ${basicAuth}`,
          ...(cfg.institutionCode ? { 'X-Institution-Code': cfg.institutionCode } : {}),
        },
        body: JSON.stringify({
          customerNo: cfg.customerNo,
          institutionCode: cfg.institutionCode || undefined,
          iban: targetIban || undefined,
          startDate,
          endDate,
          format: 'MT940',
        }),
        signal: controller.signal,
      });
    }

    const responseText = await response.text();
    if (!response.ok) {
      return {
        success: false,
        httpStatus: response.status,
        error: `Enpara servisi HTTP ${response.status} döndürdü. Enpara.com Şirketim / Açık Bankacılık API yetkilerinizi ve sunucu IP tanımlamanızı doğrulayın.`,
      };
    }

    // 1. Try MT940 extraction (plain text, SOAP XML, or JSON-wrapped MT940)
    const extractedMt940 = extractMt940FromServiceResponse(responseText);
    if (extractedMt940) {
      const parsed = await markEnparaDuplicates(vkn, parseEnparaMT940(extractedMt940, vkn));
      await saveEnparaConfig(vkn, { lastSyncAt: new Date().toISOString() });
      return {
        success: true,
        parsed,
        rawMt940: extractedMt940,
        httpStatus: response.status,
      };
    }

    // 2. Try JSON REST transaction array payload
    if (responseText.trim().startsWith('{') || responseText.trim().startsWith('[')) {
      try {
        const jsonBody = JSON.parse(responseText);
        const parsedJson = parseJsonTransactionsPayload(jsonBody, vkn, targetIban);
        if (parsedJson) {
          const marked = await markEnparaDuplicates(vkn, parsedJson);
          await saveEnparaConfig(vkn, { lastSyncAt: new Date().toISOString() });
          return {
            success: true,
            parsed: marked,
            httpStatus: response.status,
          };
        }
      } catch {
        // fall through to error message
      }
    }

    const faultMatch = responseText.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i);
    const faultMsg = faultMatch ? faultMatch[1].trim() : '';
    return {
      success: false,
      httpStatus: response.status,
      error:
        faultMsg ||
        'Enpara yanıtında MT940 veya hesap hareketi verisi bulunamadı. Seçilen tarih aralığında hareket olmayabilir veya servis kimlik bilgileri reddedilmiş olabilir.',
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      success: false,
      error: isAbort
        ? 'Enpara web servisi zaman aşımına uğradı (20 sn). Lütfen tekrar deneyin veya Enpara Excel/CSV/MT940 ekstresini manuel yükleyin.'
        : `Enpara sunucusuna bağlanılamadı: ${String(err?.message || err).slice(0, 180)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function generateSampleEnparaMT940(customIban?: string): string {
  const today = new Date();
  const fmtYYMMDD = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}${mm}${dd}`;
  };
  const fmtMMDD = (daysAgo: number) => fmtYYMMDD(daysAgo).slice(2);
  // Enpara Bank A.Ş. IBAN (Bank code 0157 -> 00157)
  const iban = normalizeIban(customIban || '') || 'TR640015700000000094825101';

  return [
    `:20:ENPRTRIS${fmtYYMMDD(0)}01`,
    `:25:${iban}`,
    `:28C:00112/001`,
    `:60F:C${fmtYYMMDD(2)}TRY148500,00`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY42800,00NTRFFAST2026301//ENP88412011`,
    `:86:FAST GELEN - ANADOLU YAPI MALZEMELERI LTD. STI. - TR330015700000000044112201 - VKN:3216549870 FATURA TAHSILATI`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY18940,50NMSCPOS2026302//ENP88412044`,
    `:86:ENPARA.COM SIRKETIM POS UYE ISYERI HAKEDIS AKTARIMI - GUN SONU SATIS`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY625,40NINTBIR2026303//ENP88412078`,
    `:86:ENPARA BIRIKIM HESABI GUNLUK FAIZ GETIRISI AKTARIMI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY15400,00NTRFEFT2026304//ENP88412105`,
    `:86:EFT GIDEN - EGE TEDARIK VE LOJISTIK A.S. - TR720006200000000629874512 - VKN:6549873210 MAL ALIM ODEMESI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY3850,00NMSCENC2026305//ENP88412132`,
    `:86:ENCARD HARCAMA - OFIS MALZEME VE YAKIT ALIMI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY1420,90NTRFFAT2026306//ENP88412169`,
    `:86:FATURA ODEMESI - CK BOGAZICI ELEKTRIK ABONE NO 4021983`,
    `:62F:C${fmtYYMMDD(0)}TRY190195,00`,
    `:64:C${fmtYYMMDD(0)}TRY190195,00`,
    `-`,
  ].join('\n');
}

export function generateSampleEnparaCSV(customIban?: string): string {
  const today = new Date();
  const fmtTR = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  };
  const iban = normalizeIban(customIban || '') || 'TR640015700000000094825101';

  return [
    `Banka;Enpara Bank A.Ş. (Enpara.com Şirketim)`,
    `Hesap IBAN;${iban}`,
    `Para Birimi;TRY`,
    `Tarih;İşlem Türü;Açıklama;Referans No;İşlem Tutarı;Bakiye`,
    `${fmtTR(2)};FAST;FAST GELEN - KUZEY TEKNOLOJI A.S. - VKN:1234567890 CARI TAHSILAT;ENPCSV001;28.500,00;177.000,00`,
    `${fmtTR(1)};POS;ENPARA SIRKETIM POS UYE ISYERI HAKEDIS;ENPCSV002;11.240,50;188.240,50`,
    `${fmtTR(1)};Fatura;FATURA ODEMESI - TURKCELL KURUMSAL TELEKOM;ENPCSV003;-1.680,00;186.560,50`,
    `${fmtTR(0)};EFT;EFT GIDEN - YILDIZ AMBALAJ SAN. TIC. LTD. STI. - VKN:9876543210;ENPCSV004;-9.450,00;177.110,50`,
    `${fmtTR(0)};Ayın Enparalısı;AYIN ENPARALISI NAKIT IADE ODULU;ENPCSV005;250,00;177.360,50`,
  ].join('\n');
}
