import crypto from 'crypto';
import { getPool } from './db.js';
import { getFallbackTable, insertFallbackRow, updateFallbackRow } from './fallbackDb.js';

export type KasaCategory =
  | 'Cari Tahsilat'
  | 'Cari Ödeme'
  | 'Satış'
  | 'Alış'
  | 'Diğer Gelir'
  | 'Diğer Gider'
  | 'Fatura Ödemesi'
  | 'Personel Maaşı'
  | 'Personel Avans'
  | 'Kira Ödemesi'
  | 'Vergi Ödemesi';

export type Mt940Channel =
  | 'FAST'
  | 'EFT'
  | 'Havale'
  | 'POS'
  | 'Komisyon'
  | 'Vergi / SGK'
  | 'Çek / Senet'
  | 'Maaş'
  | 'Diğer';

export interface Mt940Balance {
  mark: 'C' | 'D';
  date: string; // YYYY-MM-DD
  currency: string;
  amount: number; // signed: C positive, D negative
  raw: string;
}

export interface ParsedMt940Transaction {
  fingerprint: string;
  statementRef: string;
  statementNo: string;
  accountIban: string;
  valueDate: string; // YYYY-MM-DD
  entryDate: string; // YYYY-MM-DD
  direction: 'Gelir' | 'Gider';
  dcMark: 'C' | 'D' | 'RC' | 'RD';
  currency: string;
  amount: number; // always positive
  swiftCode: string;
  customerRef: string;
  bankRef: string;
  narrative: string;
  channel: Mt940Channel;
  counterpartyName: string;
  counterpartyIban: string;
  counterpartyTaxId: string;
  suggestedCategory: KasaCategory;
  alreadyImported?: boolean;
  importedCashTxId?: string;
}

export interface ParsedMt940Statement {
  transactionRef: string; // :20:
  accountIdRaw: string; // :25:
  accountIban: string;
  branchCode: string;
  accountNumber: string;
  isZiraatBank: boolean;
  statementNo: string; // :28C:
  currency: string;
  openingBalance: Mt940Balance | null; // :60F: / :60M:
  closingBalance: Mt940Balance | null; // :62F: / :62M:
  availableBalance: Mt940Balance | null; // :64:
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
    isZiraatDetected: boolean;
  };
  warnings: string[];
}

export interface ZiraatMt940ConfigRecord {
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

export const DEFAULT_ZIRAAT_MT940_ENDPOINT =
  'https://kurumsal.ziraatbank.com.tr/HesapHareketleriServis/MT940Service.asmx';

const ALLOWED_ZIRAAT_DOMAINS = ['ziraatbank.com.tr', 'ziraatkatilim.com.tr'];
const MAX_MT940_CONTENT_BYTES = 5 * 1024 * 1024; // 5 MB

let tablesInitialized = false;

function isMysqlActive(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql'));
}

export function maskSecret(value: string): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `${trimmed.slice(0, 2)}${'•'.repeat(Math.min(10, trimmed.length - 4))}${trimmed.slice(-2)}`;
}

export function normalizeIban(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function formatIbanPretty(iban: string): string {
  const norm = normalizeIban(iban);
  if (!norm) return '';
  return norm.replace(/(.{4})/g, '$1 ').trim();
}

export function validateZiraatEndpointUrl(rawUrl: string): { valid: boolean; url?: URL; error?: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Ziraat Bankası web servis URL adresi zorunludur.' };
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
  // Reject IPv4/IPv6 literals or localhost
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost') {
    return { valid: false, error: 'IP adresi veya yerel adresler kabul edilmez.' };
  }
  const allowed = ALLOWED_ZIRAAT_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    return {
      valid: false,
      error: 'Yalnızca resmi Ziraat Bankası alan adlarına (*.ziraatbank.com.tr, *.ziraatkatilim.com.tr) bağlanılabilir.',
    };
  }
  return { valid: true, url: parsed };
}

function parseSwiftYYMMDD(yymmdd: string): string {
  const digits = String(yymmdd || '').replace(/\D/g, '');
  if (digits.length !== 6) return new Date().toISOString().slice(0, 10);
  const yy = Number(digits.slice(0, 2));
  const mm = digits.slice(2, 4);
  const dd = digits.slice(4, 6);
  const year = yy >= 70 ? 1900 + yy : 2000 + yy;
  const mNum = Number(mm);
  const dNum = Number(dd);
  if (mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31) {
    return new Date().toISOString().slice(0, 10);
  }
  return `${year}-${mm}-${dd}`;
}

function parseSwiftAmount(rawAmount: string): number {
  const cleaned = String(rawAmount || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function parseBalanceTag(raw: string): Mt940Balance | null {
  const compact = String(raw || '').trim().replace(/\s+/g, '');
  // Format: [C|D] YYMMDD CCC amount (comma decimal)
  const match = compact.match(/^([CD])(\d{6})([A-Z]{3})(\d+(?:[.,]\d{0,2})?)$/);
  if (!match) return null;
  const mark = match[1] as 'C' | 'D';
  const date = parseSwiftYYMMDD(match[2]);
  const currency = match[3];
  const absAmount = parseSwiftAmount(match[4]);
  const signedAmount = mark === 'C' ? absAmount : -absAmount;
  return {
    mark,
    date,
    currency,
    amount: signedAmount,
    raw: compact,
  };
}

function parseAccountTag25(raw: string): {
  accountIban: string;
  branchCode: string;
  accountNumber: string;
  isZiraatBank: boolean;
} {
  const cleaned = String(raw || '').trim().replace(/^\/+/, '');
  const upper = cleaned.toUpperCase().replace(/\s+/g, '');
  const ibanMatch = upper.match(/TR\d{24}/);
  let accountIban = ibanMatch ? ibanMatch[0] : '';
  let branchCode = '';
  let accountNumber = cleaned;
  let isZiraatBank = false;

  if (accountIban) {
    // Turkish IBAN: TR (2) + Check (2) + Bank Code (5: 00010 for Ziraat, 00209 for Ziraat Katılım) + Reserve (1) + Account (16)
    const bankCode = accountIban.slice(4, 9);
    isZiraatBank = bankCode === '00010' || bankCode === '00209';
    // Ziraat 16-digit BBAN usually: 4-digit branch + 8-digit customer + 4-digit suffix
    const bban = accountIban.slice(10);
    branchCode = bban.slice(0, 4);
    accountNumber = bban;
  } else {
    // Non-IBAN format e.g., TCZBTR2A/0123-12345678-5001 or 0010/1234/567890
    if (/TCZB|ZIRAAT|^00?10\b/i.test(upper)) {
      isZiraatBank = true;
    }
    const parts = cleaned.split(/[\/\-]/).filter(Boolean);
    if (parts.length >= 2) {
      branchCode = parts[0].replace(/\D/g, '').slice(0, 5);
      accountNumber = parts.slice(1).join('-');
    }
  }

  return { accountIban, branchCode, accountNumber, isZiraatBank };
}

function extractStructured86Subfields(rawNarrative: string): Record<string, string> | null {
  // Detect MT940 structured :86: with ?XX delimiters (e.g. ?00, ?20-?29, ?30, ?31, ?32, ?33)
  if (!/\?\d{2}/.test(rawNarrative)) return null;
  const subfields: Record<string, string> = {};
  const regex = /\?(\d{2})([^?]*)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(rawNarrative)) !== null) {
    const code = m[1];
    const val = m[2].replace(/\r?\n/g, ' ').trim();
    subfields[code] = subfields[code] ? `${subfields[code]} ${val}`.trim() : val;
  }
  return Object.keys(subfields).length > 0 ? subfields : null;
}

function normalizeTurkishUpper(text: string): string {
  return String(text || '')
    .replace(/i/g, 'İ')
    .replace(/ı/g, 'I')
    .toUpperCase();
}

function analyzeNarrative86(
  rawNarrative: string,
  direction: 'Gelir' | 'Gider',
  swiftCode: string,
  ownIban: string
): {
  cleanNarrative: string;
  channel: Mt940Channel;
  counterpartyName: string;
  counterpartyIban: string;
  counterpartyTaxId: string;
  suggestedCategory: KasaCategory;
} {
  const flat = String(rawNarrative || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');

  const subfields = extractStructured86Subfields(flat);
  let cleanNarrative = flat;
  let counterpartyName = '';
  let counterpartyIban = '';

  if (subfields) {
    const nameParts = [subfields['32'], subfields['33']].filter(Boolean).join(' ').trim();
    if (nameParts) counterpartyName = nameParts;
    const ibanCandidate = normalizeIban(subfields['31'] || '');
    if (/^TR\d{24}$/.test(ibanCandidate) && ibanCandidate !== ownIban) {
      counterpartyIban = ibanCandidate;
    }
    const purposeParts = [
      subfields['00'],
      subfields['20'],
      subfields['21'],
      subfields['22'],
      subfields['23'],
      subfields['24'],
      subfields['25'],
      subfields['26'],
      subfields['27'],
      subfields['28'],
      subfields['29'],
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    cleanNarrative = [nameParts, purposeParts].filter(Boolean).join(' - ') || flat;
  } else {
    // Check /ORDP/ or /BENM/ or /REMI/ tags
    const ordp = flat.match(/\/(?:ORDP|BENM)\/([^/]+)/i);
    if (ordp && ordp[1]) {
      counterpartyName = ordp[1].trim();
    }
  }

  // Extract Turkish IBAN if not found yet
  if (!counterpartyIban) {
    const ibanMatches = flat.toUpperCase().replace(/\s+/g, '').match(/TR\d{24}/g) || [];
    const otherIban = ibanMatches.find((ib) => ib !== ownIban);
    if (otherIban) counterpartyIban = otherIban;
  }

  // Extract VKN (10 digits) or TCKN (11 digits)
  let counterpartyTaxId = '';
  const taxMatch = flat.match(/(?:VKN|TCKN|TCK|VN|VERG[İI]\s*NO)\s*[:=\-#]?\s*(\d{10,11})/i);
  if (taxMatch) {
    counterpartyTaxId = taxMatch[1];
  }

  // Try extracting counterparty name from common Ziraat narrative patterns if still empty
  if (!counterpartyName) {
    // Pattern 1: "GELEN FAST - FIRMA ADI - ..." or "EFT GIDEN - FIRMA ADI - ..."
    const dashParts = cleanNarrative.split(/\s+-\s+|\s+\/\s+/).map((p) => p.trim()).filter(Boolean);
    if (dashParts.length >= 2) {
      const candidate = dashParts[1];
      if (
        candidate.length >= 3 &&
        !/^TR\d{10,}/.test(candidate.replace(/\s+/g, '')) &&
        !/^\d+$/.test(candidate) &&
        !/^(FATURA|ODEME|ÖDEME|TAHSILAT|TAHSİLAT|ACIKLAMA|AÇIKLAMA)/i.test(candidate)
      ) {
        counterpartyName = candidate.slice(0, 120);
      }
    }
  }
  if (!counterpartyName) {
    const fromToMatch = cleanNarrative.match(
      /(?:G[ÖO]NDEREN|ALICI|M[ÜU][ŞS]TER[İI]|F[İI]RMA)\s*[:\-]\s*([^\/\-|;]{3,80})/i
    );
    if (fromToMatch) {
      counterpartyName = fromToMatch[1].trim();
    }
  }

  const upper = normalizeTurkishUpper(cleanNarrative);
  const code = String(swiftCode || '').toUpperCase();

  // Channel classification (check bank fees/commissions first so "EFT MASRAFI" maps to Komisyon)
  let channel: Mt940Channel = 'Diğer';
  if (
    code === 'FCHG' ||
    code === 'FCOM' ||
    code === 'NCOM' ||
    /KOM[İI]SYON|MASRAF|BSMV|HESAP\s*[İI][ŞS]LET[İI]M|[İI][ŞS]LEM\s*[ÜU]CRET/.test(upper)
  ) {
    channel = 'Komisyon';
  } else if (/\bFAST\b/.test(upper)) {
    channel = 'FAST';
  } else if (/\bEFT\b/.test(upper)) {
    channel = 'EFT';
  } else if (/HAVALE|V[İI]RMAN/.test(upper)) {
    channel = 'Havale';
  } else if (/\bPOS\b|[ÜU]YE\s*[İI][ŞS]YER[İI]|KART\s*HAKED[İI][ŞS]|SANAL\s*POS/.test(upper)) {
    channel = 'POS';
  } else if (
    code === 'NTAX' ||
    /VERG[İI]|G[İI]B|SGK|PR[İI]M|KDV|MUHTASAR|STOPAJ|DAMGA|MTV/.test(upper)
  ) {
    channel = 'Vergi / SGK';
  } else if (code === 'NCHK' || /[ÇC]EK|SENET/.test(upper)) {
    channel = 'Çek / Senet';
  } else if (/MAA[ŞS]|PERSONEL|AVANS|[ÜU]CRET\s*[ÖO]DEME/.test(upper)) {
    channel = 'Maaş';
  }

  // Suggested Kasa Category
  let suggestedCategory: KasaCategory = direction === 'Gelir' ? 'Diğer Gelir' : 'Diğer Gider';
  if (direction === 'Gelir') {
    if (channel === 'POS' || /SATI[ŞS]|PERAKENDE/.test(upper)) {
      suggestedCategory = 'Satış';
    } else if (channel === 'FAST' || channel === 'EFT' || channel === 'Havale' || channel === 'Çek / Senet') {
      suggestedCategory = 'Cari Tahsilat';
    } else {
      suggestedCategory = 'Diğer Gelir';
    }
  } else {
    if (channel === 'Vergi / SGK') {
      suggestedCategory = 'Vergi Ödemesi';
    } else if (channel === 'Maaş') {
      suggestedCategory = /AVANS/.test(upper) ? 'Personel Avans' : 'Personel Maaşı';
    } else if (/K[İI]RA/.test(upper)) {
      suggestedCategory = 'Kira Ödemesi';
    } else if (/ELEKTR[İI]K|SU\s*FATURA|DO[ĞG]ALGAZ|[İI]NTERNET|TELEKOM|TURKCELL|VODAFONE|TURKNET|FATURA\s*[ÖO]DEME/.test(upper)) {
      suggestedCategory = 'Fatura Ödemesi';
    } else if (channel === 'Komisyon') {
      suggestedCategory = 'Diğer Gider';
    } else if (channel === 'FAST' || channel === 'EFT' || channel === 'Havale' || channel === 'Çek / Senet') {
      suggestedCategory = 'Cari Ödeme';
    } else {
      suggestedCategory = 'Diğer Gider';
    }
  }

  return {
    cleanNarrative: cleanNarrative || 'Ziraat Bankası MT940 Hareketi',
    channel,
    counterpartyName,
    counterpartyIban,
    counterpartyTaxId,
    suggestedCategory,
  };
}

export function computeMt940Fingerprint(parts: {
  vkn: string;
  accountIban: string;
  statementNo: string;
  valueDate: string;
  direction: string;
  amount: number;
  swiftCode: string;
  bankRef: string;
  customerRef: string;
  narrative: string;
  occurrenceIndex: number;
}): string {
  const payload = [
    parts.vkn,
    normalizeIban(parts.accountIban),
    String(parts.statementNo || '').trim(),
    parts.valueDate,
    parts.direction,
    parts.amount.toFixed(2),
    String(parts.swiftCode || '').trim(),
    String(parts.bankRef || '').trim(),
    String(parts.customerRef || '').trim(),
    String(parts.narrative || '').trim().toUpperCase().slice(0, 200),
    String(parts.occurrenceIndex),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

interface RawTagEntry {
  tag: string;
  value: string;
}

function splitIntoStatementBlocks(rawText: string): string[] {
  const normalized = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // Remove SWIFT envelope markers like {1:...}{2:...}{4: and trailing -}
  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let current: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    // SWIFT block delimiter
    if (line.trim() === '-' || line.trim() === '-}') {
      if (current.some((l) => /^:\d{2}[A-Z]?:/.test(l))) {
        blocks.push(current.join('\n'));
      }
      current = [];
      continue;
    }
    // New :20: tag starts a new statement if current already has :20: or :62F:/:62M:
    if (/^:20:/.test(line) && current.some((l) => /^:20:/.test(l))) {
      blocks.push(current.join('\n'));
      current = [line];
      continue;
    }
    // Strip inline {4: header if glued before :20:
    const strippedHeader = line.replace(/^\{[0-9]:.*?\}\{4:\s*/, '');
    current.push(strippedHeader);
  }

  if (current.some((l) => /^:\d{2}[A-Z]?:/.test(l))) {
    blocks.push(current.join('\n'));
  }

  return blocks;
}

function extractTagsFromBlock(blockText: string): RawTagEntry[] {
  const tags: RawTagEntry[] = [];
  const lines = blockText.split('\n');
  const tagRegex = /^:(\d{2}[A-Z]?):(.*)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '-' || trimmed === '-}' || /^\{[0-9]:/.test(trimmed)) {
      continue;
    }
    const m = line.match(tagRegex);
    if (m) {
      tags.push({ tag: m[1], value: m[2] });
    } else if (tags.length > 0) {
      tags[tags.length - 1].value += `\n${line}`;
    }
  }
  return tags;
}

function parseTag61Line(rawValue: string): {
  valueDate: string;
  entryDate: string;
  dcMark: 'C' | 'D' | 'RC' | 'RD';
  direction: 'Gelir' | 'Gider';
  amount: number;
  swiftCode: string;
  customerRef: string;
  bankRef: string;
  supplementary: string;
} | null {
  const lines = String(rawValue || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  const mainLine = lines[0];
  const supplementary = lines.slice(1).join(' ');

  // SWIFT :61: pattern:
  // YYMMDD [MMDD] (RC|RD|C|D) [FundsCode: 1 alpha] Amount(digits with , or .) SwiftCode(4 alnum) CustomerRef [//BankRef]
  const regex =
    /^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?(\d+(?:[.,]\d{0,2})?)([A-Z][A-Z0-9]{3})([^\r\n/]{0,34})(?:\/\/([^\r\n]*))?$/;

  const m = mainLine.match(regex);
  if (!m) {
    // Fallback slightly looser pattern (spaces inside ref or missing 4-char swift code)
    const fallback = mainLine.match(
      /^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?(\d+(?:[.,]\d{0,2})?)([A-Z0-9]{3,4})?(.*)$/
    );
    if (!fallback) return null;
    const valueDate = parseSwiftYYMMDD(fallback[1]);
    const entryDate = fallback[2]
      ? `${valueDate.slice(0, 4)}-${fallback[2].slice(0, 2)}-${fallback[2].slice(2, 4)}`
      : valueDate;
    const dcMark = fallback[3] as 'C' | 'D' | 'RC' | 'RD';
    const direction: 'Gelir' | 'Gider' = dcMark === 'C' || dcMark === 'RD' ? 'Gelir' : 'Gider';
    const amount = parseSwiftAmount(fallback[5]);
    const swiftCode = fallback[6] || 'NMSC';
    const rest = (fallback[7] || '').trim();
    const [custRef, bRef] = rest.split('//');
    return {
      valueDate,
      entryDate,
      dcMark,
      direction,
      amount,
      swiftCode,
      customerRef: (custRef || 'NONREF').trim(),
      bankRef: (bRef || '').trim(),
      supplementary,
    };
  }

  const valueDate = parseSwiftYYMMDD(m[1]);
  let entryDate = valueDate;
  if (m[2]) {
    const valYear = Number(valueDate.slice(0, 4));
    const valMonth = Number(valueDate.slice(5, 7));
    const entMonth = Number(m[2].slice(0, 2));
    const entDay = m[2].slice(2, 4);
    let entYear = valYear;
    // Handle Dec/Jan year rollover
    if (valMonth === 12 && entMonth === 1) entYear = valYear + 1;
    else if (valMonth === 1 && entMonth === 12) entYear = valYear - 1;
    if (entMonth >= 1 && entMonth <= 12) {
      entryDate = `${entYear}-${m[2].slice(0, 2)}-${entDay}`;
    }
  }

  const dcMark = m[3] as 'C' | 'D' | 'RC' | 'RD';
  const direction: 'Gelir' | 'Gider' = dcMark === 'C' || dcMark === 'RD' ? 'Gelir' : 'Gider';
  const amount = parseSwiftAmount(m[5]);
  const swiftCode = m[6];
  const customerRef = (m[7] || 'NONREF').trim();
  const bankRef = (m[8] || '').trim();

  return {
    valueDate,
    entryDate,
    dcMark,
    direction,
    amount,
    swiftCode,
    customerRef,
    bankRef,
    supplementary,
  };
}

export function parseZiraatMT940(rawText: string, vkn = '1111111111'): ParseMt940Result {
  const warnings: string[] = [];
  const byteSize = Buffer.byteLength(String(rawText || ''), 'utf8');
  if (!rawText || !String(rawText).trim()) {
    return {
      statements: [],
      transactions: [],
      summary: {
        statementCount: 0,
        transactionCount: 0,
        newCount: 0,
        duplicateCount: 0,
        totalInflow: 0,
        totalOutflow: 0,
        netChange: 0,
        openingBalance: null,
        closingBalance: null,
        currency: 'TRY',
        primaryIban: '',
        isZiraatDetected: false,
      },
      warnings: ['MT940 içeriği boş.'],
    };
  }

  if (byteSize > MAX_MT940_CONTENT_BYTES) {
    throw new Error('MT940 dosya boyutu 5 MB sınırını aşıyor.');
  }

  const blocks = splitIntoStatementBlocks(rawText);
  if (blocks.length === 0) {
    warnings.push('Geçerli SWIFT MT940 etiketi (:20:, :25:, :60F:, :61:) bulunamadı.');
  }

  const statements: ParsedMt940Statement[] = [];
  const allTransactions: ParsedMt940Transaction[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const tags = extractTagsFromBlock(blocks[bIdx]);
    let transactionRef = '';
    let accountIdRaw = '';
    let statementNo = '';
    let openingBalance: Mt940Balance | null = null;
    let closingBalance: Mt940Balance | null = null;
    let availableBalance: Mt940Balance | null = null;

    // First pass for header/balance metadata
    for (const entry of tags) {
      if (entry.tag === '20') transactionRef = entry.value.trim();
      else if (entry.tag === '25') accountIdRaw = entry.value.trim();
      else if (entry.tag === '28C' || entry.tag === '28') statementNo = entry.value.trim();
      else if (entry.tag === '60F' || entry.tag === '60M') {
        const parsed = parseBalanceTag(entry.value);
        if (parsed) openingBalance = parsed;
      } else if (entry.tag === '62F' || entry.tag === '62M') {
        const parsed = parseBalanceTag(entry.value);
        if (parsed) closingBalance = parsed;
      } else if (entry.tag === '64') {
        const parsed = parseBalanceTag(entry.value);
        if (parsed) availableBalance = parsed;
      }
    }

    const acctInfo = parseAccountTag25(accountIdRaw);
    const currency = openingBalance?.currency || closingBalance?.currency || 'TRY';
    const stmtTransactions: ParsedMt940Transaction[] = [];
    const seenBaseKeys = new Map<string, number>();

    // Second pass for :61: + optional following :86:
    for (let i = 0; i < tags.length; i++) {
      const entry = tags[i];
      if (entry.tag !== '61') continue;

      const parsed61 = parseTag61Line(entry.value);
      if (!parsed61) {
        warnings.push(`Ekstre #${bIdx + 1}: :61: satırı ayrıştırılamadı (${entry.value.slice(0, 40)}).`);
        continue;
      }

      // Look ahead for immediately following :86:
      let raw86 = '';
      if (i + 1 < tags.length && tags[i + 1].tag === '86') {
        raw86 = tags[i + 1].value;
      } else if (parsed61.supplementary) {
        raw86 = parsed61.supplementary;
      }

      const info86 = analyzeNarrative86(raw86, parsed61.direction, parsed61.swiftCode, acctInfo.accountIban);

      // Dedupe occurrence counter for identical lines within the same statement
      const baseKey = `${parsed61.valueDate}|${parsed61.direction}|${parsed61.amount.toFixed(2)}|${parsed61.bankRef}|${info86.cleanNarrative.slice(0, 80)}`;
      const occIdx = seenBaseKeys.get(baseKey) || 0;
      seenBaseKeys.set(baseKey, occIdx + 1);

      const fingerprint = computeMt940Fingerprint({
        vkn,
        accountIban: acctInfo.accountIban || accountIdRaw,
        statementNo: statementNo || transactionRef,
        valueDate: parsed61.valueDate,
        direction: parsed61.direction,
        amount: parsed61.amount,
        swiftCode: parsed61.swiftCode,
        bankRef: parsed61.bankRef,
        customerRef: parsed61.customerRef,
        narrative: info86.cleanNarrative,
        occurrenceIndex: occIdx,
      });

      const tx: ParsedMt940Transaction = {
        fingerprint,
        statementRef: transactionRef,
        statementNo,
        accountIban: acctInfo.accountIban,
        valueDate: parsed61.valueDate,
        entryDate: parsed61.entryDate,
        direction: parsed61.direction,
        dcMark: parsed61.dcMark,
        currency,
        amount: parsed61.amount,
        swiftCode: parsed61.swiftCode,
        customerRef: parsed61.customerRef,
        bankRef: parsed61.bankRef,
        narrative: info86.cleanNarrative,
        channel: info86.channel,
        counterpartyName: info86.counterpartyName,
        counterpartyIban: info86.counterpartyIban,
        counterpartyTaxId: info86.counterpartyTaxId,
        suggestedCategory: info86.suggestedCategory,
      };

      stmtTransactions.push(tx);
      allTransactions.push(tx);
    }

    const totalInflow = Math.round(
      stmtTransactions.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;
    const totalOutflow = Math.round(
      stmtTransactions.filter((t) => t.direction === 'Gider').reduce((s, t) => s + t.amount, 0) * 100
    ) / 100;

    // Reconciliation check when both :60F: and :62F: exist
    if (openingBalance && closingBalance) {
      const expectedClosing = Math.round((openingBalance.amount + totalInflow - totalOutflow) * 100) / 100;
      const diff = Math.abs(expectedClosing - closingBalance.amount);
      if (diff > 0.05) {
        warnings.push(
          `Ekstre ${statementNo || bIdx + 1}: Açılış + Hareketler (${expectedClosing.toFixed(2)}) ile :62F: Kapanış Bakiyesi (${closingBalance.amount.toFixed(2)}) arasında ${diff.toFixed(2)} ${currency} fark var.`
        );
      }
    }

    statements.push({
      transactionRef,
      accountIdRaw,
      accountIban: acctInfo.accountIban,
      branchCode: acctInfo.branchCode,
      accountNumber: acctInfo.accountNumber,
      isZiraatBank: acctInfo.isZiraatBank || /ZIRAAT|TCZB/i.test(transactionRef),
      statementNo,
      currency,
      openingBalance,
      closingBalance,
      availableBalance,
      totalInflow,
      totalOutflow,
      netChange: Math.round((totalInflow - totalOutflow) * 100) / 100,
      transactions: stmtTransactions,
    });
  }

  const totalInflow = Math.round(statements.reduce((s, st) => s + st.totalInflow, 0) * 100) / 100;
  const totalOutflow = Math.round(statements.reduce((s, st) => s + st.totalOutflow, 0) * 100) / 100;
  const firstStmt = statements[0];
  const lastStmt = statements[statements.length - 1];

  return {
    statements,
    transactions: allTransactions,
    summary: {
      statementCount: statements.length,
      transactionCount: allTransactions.length,
      newCount: allTransactions.length,
      duplicateCount: 0,
      totalInflow,
      totalOutflow,
      netChange: Math.round((totalInflow - totalOutflow) * 100) / 100,
      openingBalance: firstStmt?.openingBalance ? firstStmt.openingBalance.amount : null,
      closingBalance: lastStmt?.closingBalance ? lastStmt.closingBalance.amount : null,
      currency: firstStmt?.currency || 'TRY',
      primaryIban: firstStmt?.accountIban || '',
      isZiraatDetected: statements.some((s) => s.isZiraatBank),
    },
    warnings,
  };
}

// =========================================================================
// DATABASE PERSISTENCE (MySQL + Fallback DB)
// =========================================================================

export async function ensureZiraatMt940Tables(): Promise<void> {
  if (tablesInitialized || !isMysqlActive()) return;
  try {
    const pool = getPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ziraat_mt940_config (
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
      CREATE TABLE IF NOT EXISTS ziraat_mt940_imports (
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
        INDEX idx_ziraat_imp_vkn_created (vkn, createdAt)
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ziraat_mt940_transactions (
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
        UNIQUE KEY uniq_ziraat_tx_vkn_fp (vkn, fingerprint),
        INDEX idx_ziraat_tx_vkn_date (vkn, valueDate)
      )
    `);
    tablesInitialized = true;
  } catch (err) {
    console.warn('ensureZiraatMt940Tables warning:', err);
  }
}

export async function getZiraatConfig(vkn: string): Promise<ZiraatMt940ConfigRecord> {
  const defaults: ZiraatMt940ConfigRecord = {
    vkn,
    enabled: false,
    customerNo: String(process.env.ZIRAAT_MT940_CUSTOMER_NO || ''),
    institutionCode: '',
    username: String(process.env.ZIRAAT_MT940_USERNAME || ''),
    password: String(process.env.ZIRAAT_MT940_PASSWORD || ''),
    defaultIban: '',
    defaultBankAccountId: '',
    endpointUrl: String(process.env.ZIRAAT_MT940_ENDPOINT || DEFAULT_ZIRAAT_MT940_ENDPOINT),
    autoSyncBalance: true,
    autoMatchCustomers: true,
    lastSyncAt: '',
  };

  if (isMysqlActive()) {
    try {
      await ensureZiraatMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query('SELECT * FROM ziraat_mt940_config WHERE vkn = ? LIMIT 1', [vkn]);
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
      console.warn('getZiraatConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('ziraat_mt940_config') || []) as any[];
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

export async function saveZiraatConfig(
  vkn: string,
  input: Partial<ZiraatMt940ConfigRecord>
): Promise<ZiraatMt940ConfigRecord> {
  const existing = await getZiraatConfig(vkn);

  const candidateEndpoint = String(
    input.endpointUrl !== undefined ? input.endpointUrl : existing.endpointUrl || DEFAULT_ZIRAAT_MT940_ENDPOINT
  ).trim();
  if (candidateEndpoint) {
    const check = validateZiraatEndpointUrl(candidateEndpoint);
    if (!check.valid) {
      throw new Error(check.error || 'Geçersiz Ziraat Bankası servis URL adresi.');
    }
  }

  // Keep existing secret if incoming password is empty or masked
  const incomingPassword = typeof input.password === 'string' ? input.password.trim() : '';
  const finalPassword =
    incomingPassword && !incomingPassword.includes('•') ? incomingPassword : existing.password;

  const merged: ZiraatMt940ConfigRecord = {
    vkn,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
    customerNo: String(input.customerNo !== undefined ? input.customerNo : existing.customerNo).trim().slice(0, 100),
    institutionCode: String(
      input.institutionCode !== undefined ? input.institutionCode : existing.institutionCode
    )
      .trim()
      .slice(0, 100),
    username: String(input.username !== undefined ? input.username : existing.username).trim().slice(0, 150),
    password: finalPassword,
    defaultIban: normalizeIban(input.defaultIban !== undefined ? input.defaultIban : existing.defaultIban).slice(0, 34),
    defaultBankAccountId: String(
      input.defaultBankAccountId !== undefined ? input.defaultBankAccountId : existing.defaultBankAccountId
    )
      .trim()
      .slice(0, 100),
    endpointUrl: candidateEndpoint || DEFAULT_ZIRAAT_MT940_ENDPOINT,
    autoSyncBalance: input.autoSyncBalance !== undefined ? Boolean(input.autoSyncBalance) : existing.autoSyncBalance,
    autoMatchCustomers:
      input.autoMatchCustomers !== undefined ? Boolean(input.autoMatchCustomers) : existing.autoMatchCustomers,
    lastSyncAt: String(input.lastSyncAt !== undefined ? input.lastSyncAt : existing.lastSyncAt || ''),
    updatedAt: new Date().toISOString(),
  };

  if (isMysqlActive()) {
    try {
      await ensureZiraatMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO ziraat_mt940_config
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
      console.warn('saveZiraatConfig MySQL fallback:', err);
    }
  }

  const rows = (getFallbackTable('ziraat_mt940_config') || []) as any[];
  const exists = rows.find((r) => String(r.vkn) === vkn);
  if (exists) {
    updateFallbackRow('ziraat_mt940_config', exists.id || vkn, vkn, { ...merged, id: exists.id || vkn });
  } else {
    insertFallbackRow('ziraat_mt940_config', { id: vkn, ...merged });
  }
  return merged;
}

export function sanitizeZiraatConfigForClient(cfg: ZiraatMt940ConfigRecord) {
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
    endpointUrl: cfg.endpointUrl || DEFAULT_ZIRAAT_MT940_ENDPOINT,
    autoSyncBalance: cfg.autoSyncBalance,
    autoMatchCustomers: cfg.autoMatchCustomers,
    lastSyncAt: cfg.lastSyncAt,
    updatedAt: cfg.updatedAt,
  };
}

export async function getImportedFingerprints(
  vkn: string,
  fingerprints: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = Array.from(new Set(fingerprints.filter(Boolean)));
  if (unique.length === 0) return result;

  if (isMysqlActive()) {
    try {
      await ensureZiraatMt940Tables();
      const pool = getPool();
      // Chunk IN queries to max 200 items
      for (let i = 0; i < unique.length; i += 200) {
        const chunk = unique.slice(i, i + 200);
        const placeholders = chunk.map(() => '?').join(',');
        const [rows]: any = await pool.query(
          `SELECT fingerprint, cashTransactionId FROM ziraat_mt940_transactions WHERE vkn = ? AND fingerprint IN (${placeholders})`,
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
      console.warn('getImportedFingerprints MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('ziraat_mt940_transactions') || []) as any[];
  const set = new Set(unique);
  for (const row of fbRows) {
    if (String(row.vkn) === vkn && set.has(String(row.fingerprint))) {
      result.set(String(row.fingerprint), String(row.cashTransactionId || ''));
    }
  }
  return result;
}

export async function markDuplicatesOnParseResult(
  vkn: string,
  parsed: ParseMt940Result
): Promise<ParseMt940Result> {
  const allFps = parsed.transactions.map((t) => t.fingerprint);
  const existing = await getImportedFingerprints(vkn, allFps);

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

export interface CommitZiraatTransactionInput {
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

export async function commitZiraatImportBatch(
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
    transactions: CommitZiraatTransactionInput[];
  }
): Promise<{ importRecord: ZiraatMt940ImportRecord; committedFingerprints: string[]; skippedDuplicates: number }> {
  const importId = `ZMT-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const existing = await getImportedFingerprints(
    vkn,
    payload.transactions.map((t) => t.fingerprint)
  );

  const toInsert = payload.transactions.filter((t) => t.fingerprint && !existing.has(t.fingerprint));
  const skippedDuplicates = payload.transactions.length - toInsert.length;

  const totalInflow = Math.round(
    toInsert.filter((t) => t.direction === 'Gelir').reduce((s, t) => s + Number(t.amount || 0), 0) * 100
  ) / 100;
  const totalOutflow = Math.round(
    toInsert.filter((t) => t.direction === 'Gider').reduce((s, t) => s + Number(t.amount || 0), 0) * 100
  ) / 100;

  const importRecord: ZiraatMt940ImportRecord = {
    id: importId,
    vkn,
    source: payload.source || 'file',
    fileName: String(payload.fileName || 'ziraat-ekstre.mt940').slice(0, 255),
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
      await ensureZiraatMt940Tables();
      const pool = getPool();
      await pool.query(
        `INSERT INTO ziraat_mt940_imports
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
        const txRowId = `ZTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        await pool.query(
          `INSERT IGNORE INTO ziraat_mt940_transactions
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
      console.warn('commitZiraatImportBatch MySQL fallback:', err);
    }
  }

  insertFallbackRow('ziraat_mt940_imports', importRecord);
  for (const tx of toInsert) {
    insertFallbackRow('ziraat_mt940_transactions', {
      id: `ZTX-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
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

export async function listZiraatImports(vkn: string, limit = 30): Promise<ZiraatMt940ImportRecord[]> {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));

  if (isMysqlActive()) {
    try {
      await ensureZiraatMt940Tables();
      const pool = getPool();
      const [rows]: any = await pool.query(
        'SELECT * FROM ziraat_mt940_imports WHERE vkn = ? ORDER BY createdAt DESC LIMIT ?',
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
          openingBalance: r.openingBalance !== null && r.openingBalance !== undefined ? Number(r.openingBalance) : null,
          closingBalance: r.closingBalance !== null && r.closingBalance !== undefined ? Number(r.closingBalance) : null,
          totalRows: Number(r.totalRows || 0),
          importedCount: Number(r.importedCount || 0),
          skippedCount: Number(r.skippedCount || 0),
          totalInflow: Number(r.totalInflow || 0),
          totalOutflow: Number(r.totalOutflow || 0),
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        }));
      }
    } catch (err) {
      console.warn('listZiraatImports MySQL fallback:', err);
    }
  }

  const fbRows = (getFallbackTable('ziraat_mt940_imports') || []) as any[];
  return fbRows
    .filter((r) => String(r.vkn) === vkn)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, safeLimit);
}

// =========================================================================
// ZİRAAT BANKASI KURUMSAL MT940 WEB SERVİSİ İSTEMCİSİ (HTTPS + ALLOWLIST)
// =========================================================================

function escapeXmlValue(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractMt940FromServiceResponse(bodyText: string): string | null {
  const trimmed = String(bodyText || '').trim();
  if (!trimmed) return null;

  // Direct MT940 plain text
  if (/:20:/.test(trimmed) && (/:60F:|:60M:|:61:/.test(trimmed))) {
    return trimmed;
  }

  // JSON wrapper
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const candidate =
        parsed?.mt940 ||
        parsed?.MT940 ||
        parsed?.content ||
        parsed?.ekstre ||
        parsed?.data?.mt940 ||
        parsed?.data?.content;
      if (typeof candidate === 'string' && candidate.trim()) {
        if (/:20:/.test(candidate)) return candidate;
        const decoded = Buffer.from(candidate, 'base64').toString('utf8');
        if (/:20:/.test(decoded)) return decoded;
      }
    } catch {
      // ignore JSON parse failure
    }
  }

  // SOAP / XML wrapper: look for <MT940>...</MT940> or <Ekstre> or <Result> or CDATA
  const xmlTagMatch = trimmed.match(
    /<(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?(?:MT940|Mt940|Ekstre|Statement|FileContent|Data|Result)>/i
  );
  if (xmlTagMatch && xmlTagMatch[1]) {
    let inner = xmlTagMatch[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();
    if (/:20:/.test(inner)) return inner;
    // Try base64 decoding
    try {
      const decoded = Buffer.from(inner, 'base64').toString('utf8');
      if (/:20:/.test(decoded)) return decoded;
    } catch {
      // ignore
    }
  }

  return null;
}

export async function syncZiraatWebService(
  vkn: string,
  params: {
    startDate: string;
    endDate: string;
    iban?: string;
  }
): Promise<{
  success: boolean;
  needsConfig?: boolean;
  parsed?: ParseMt940Result;
  rawMt940?: string;
  error?: string;
  httpStatus?: number;
}> {
  const cfg = await getZiraatConfig(vkn);
  if (!cfg.username || !cfg.password || !cfg.customerNo) {
    return {
      success: false,
      needsConfig: true,
      error:
        'Ziraat Bankası Kurumsal Web Servis bilgileri eksik. Lütfen Web Servis Ayarları sekmesinden Müşteri No, Kullanıcı Adı ve Parola bilgilerinizi kaydedin.',
    };
  }

  const urlCheck = validateZiraatEndpointUrl(cfg.endpointUrl || DEFAULT_ZIRAAT_MT940_ENDPOINT);
  if (!urlCheck.valid || !urlCheck.url) {
    return {
      success: false,
      error: urlCheck.error || 'Geçersiz Ziraat Bankası servis adresi.',
    };
  }

  const targetIban = normalizeIban(params.iban || cfg.defaultIban);
  const startDate = String(params.startDate || '').slice(0, 10);
  const endDate = String(params.endDate || '').slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return { success: false, error: 'Başlangıç ve bitiş tarihleri YYYY-AA-GG formatında olmalıdır.' };
  }

  // Ziraat Bankası Kurumsal MT940 SOAP 1.1 request envelope
  const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetMT940 xmlns="http://tempuri.org/">
      <KurumKodu>${escapeXmlValue(cfg.institutionCode)}</KurumKodu>
      <MusteriNo>${escapeXmlValue(cfg.customerNo)}</MusteriNo>
      <KullaniciAdi>${escapeXmlValue(cfg.username)}</KullaniciAdi>
      <Sifre>${escapeXmlValue(cfg.password)}</Sifre>
      <IBAN>${escapeXmlValue(targetIban)}</IBAN>
      <BaslangicTarihi>${escapeXmlValue(startDate)}</BaslangicTarihi>
      <BitisTarihi>${escapeXmlValue(endDate)}</BitisTarihi>
    </GetMT940>
  </soap:Body>
</soap:Envelope>`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(urlCheck.url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"http://tempuri.org/GetMT940"',
        Accept: 'text/xml, application/xml, text/plain, application/json',
      },
      body: soapEnvelope,
      signal: controller.signal,
    });

    const responseText = await response.text();
    if (!response.ok) {
      return {
        success: false,
        httpStatus: response.status,
        error: `Ziraat Bankası servisi HTTP ${response.status} döndürdü. Sunucu IP tanımlaması veya kurumsal servis yetkilerinizi Ziraat şubenizden doğrulayın.`,
      };
    }

    const extractedMt940 = extractMt940FromServiceResponse(responseText);
    if (!extractedMt940) {
      const faultMatch = responseText.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i);
      const faultMsg = faultMatch ? faultMatch[1].trim() : '';
      return {
        success: false,
        httpStatus: response.status,
        error:
          faultMsg ||
          'Ziraat Bankası yanıtında MT940 ekstre verisi bulunamadı. Seçilen tarih aralığında hareket olmayabilir veya servis kimlik bilgileri reddedilmiş olabilir.',
      };
    }

    const parsed = await markDuplicatesOnParseResult(vkn, parseZiraatMT940(extractedMt940, vkn));
    await saveZiraatConfig(vkn, { lastSyncAt: new Date().toISOString() });

    return {
      success: true,
      parsed,
      rawMt940: extractedMt940,
      httpStatus: response.status,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      success: false,
      error: isAbort
        ? 'Ziraat Bankası web servisi zaman aşımına uğradı (20 sn). Lütfen tekrar deneyin veya MT940 dosyasını manuel yükleyin.'
        : `Ziraat Bankası sunucusuna bağlanılamadı: ${String(err?.message || err).slice(0, 180)}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function generateSampleZiraatMT940(customIban?: string): string {
  const today = new Date();
  const fmtYYMMDD = (daysAgo: number) => {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}${mm}${dd}`;
  };
  const fmtMMDD = (daysAgo: number) => fmtYYMMDD(daysAgo).slice(2);
  const iban = normalizeIban(customIban || '') || 'TR420001001234567890125001';

  return [
    `:20:TCZB${fmtYYMMDD(0)}0001`,
    `:25:${iban}`,
    `:28C:00142/001`,
    `:60F:C${fmtYYMMDD(2)}TRY148250,00`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY24500,00NTRFFAST2026001//ZR90128471`,
    `:86:FAST GELEN - ANADOLU YAPI MALZEMELERI LTD. STI. - TR180001000456789012345002 - VKN:1234567890 FATURA TAHSILATI`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}CY11840,50NMSCPOS2026002//ZR90128499`,
    `:86:POS UYE ISYERI HAKEDIS AKTARIMI - ZIRAAT POS GUN SONU TAHSILATI`,
    `:61:${fmtYYMMDD(1)}${fmtMMDD(1)}DY8650,00NTRFEFT2026003//ZR90128512`,
    `:86:EFT GIDEN - MEGA TEDARIK SAN. TIC. A.S. - TR640006200012340006299881 - VKN:9876543210 MAL ALIS ODEMESI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY14200,00NTRFHVL2026004//ZR90128605`,
    `:86:HAVALE GIDEN - ISYERI KIRA ODEMESI - MEHMET KAYA`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY4320,75NTAXGIB2026005//ZR90128640`,
    `:86:VERGI ODEMESI - GIB KDV VE MUHTASAR BEYANNAME TAHSILATI`,
    `:61:${fmtYYMMDD(0)}${fmtMMDD(0)}DY14,80FCHGKOM2026006//ZR90128641`,
    `:86:EFT ISLEM UCRETI VE BSMV KOMISYONU`,
    `:62F:C${fmtYYMMDD(0)}TRY157404,95`,
    `:64:C${fmtYYMMDD(0)}TRY157404,95`,
    `-`,
  ].join('\n');
}
