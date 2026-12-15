import {
  GIB_INVOICE_TYPES,
  GibInvoiceTypeCode,
  calculateWithholdingFromTax,
  getInvoiceTypeDef,
} from './gibTaxCodes';
import type { Order } from '../types';

export type ReportChannel = 'E-Fatura' | 'E-Arşiv Fatura' | 'Gelen Fatura';
export type ReportDirection = 'outgoing' | 'incoming';

export interface InvoiceRateLine {
  rate: number;
  matrah: number;
  kdv: number;
}

export interface NormalizedTaxInvoice {
  id: string;
  orderId?: string;
  customerName: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  year: string; // YYYY
  direction: ReportDirection;
  channel: ReportChannel;
  invoiceType: GibInvoiceTypeCode;
  invoiceTypeLabel: string;
  scenario: string;
  status: string;
  isDraft: boolean;
  isExcludedStatus: boolean;
  isReturn: boolean;
  originalCurrency: string;
  exchangeRate: number;
  originalTotal: number;
  /** TRY-normalized figures */
  matrah: number;
  grossKdv: number;
  withholdingAmount: number;
  withholdingCode?: string;
  tecilTerkinKdv: number;
  /** Net KDV effective for KDV-1 (after withholding & export-registered deduction) */
  effectiveKdv: number;
  accommodationTax: number;
  exemptMatrah: number;
  grandTotal: number;
  rateLines: InvoiceRateLine[];
  returnInvoiceNumber?: string;
  exceptionCode?: string;
  raw: any;
}

export interface KdvRateSummaryRow {
  rate: number;
  rateLabel: string;
  outgoingEFaturaMatrah: number;
  outgoingEFaturaKdv: number;
  outgoingEArsivMatrah: number;
  outgoingEArsivKdv: number;
  outgoingTotalMatrah: number;
  outgoingTotalKdv: number;
  incomingMatrah: number;
  incomingKdv: number;
  netKdvDiff: number;
}

export interface ChannelSummaryRow {
  channel: ReportChannel;
  direction: ReportDirection;
  count: number;
  returnCount: number;
  matrah: number;
  grossKdv: number;
  withholdingAmount: number;
  tecilTerkinKdv: number;
  effectiveKdv: number;
  accommodationTax: number;
  grandTotal: number;
}

export interface InvoiceTypeSummaryRow {
  code: GibInvoiceTypeCode;
  label: string;
  outgoingCount: number;
  outgoingMatrah: number;
  outgoingKdv: number;
  outgoingTotal: number;
  incomingCount: number;
  incomingMatrah: number;
  incomingKdv: number;
  incomingTotal: number;
}

export interface MonthlyTaxSummary {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "Nisan 2026"
  shortLabel: string; // e.g. "Nis 26"
  outgoingCount: number;
  outgoingEFaturaCount: number;
  outgoingEArsivCount: number;
  incomingCount: number;
  outgoingMatrah: number;
  outgoingGrossKdv: number;
  outgoingWithholdingKdv: number;
  outgoingTecilTerkinKdv: number;
  outgoingReturnKdv: number;
  /** Net outgoing KDV (Hesaplanan KDV) */
  hesaplananKdv: number;
  outgoingTotal: number;
  incomingMatrah: number;
  incomingGrossKdv: number;
  incomingReturnKdv: number;
  /** Net incoming KDV (İndirilecek KDV) */
  indirilecekKdv: number;
  incomingTotal: number;
  /** Net KDV balance: hesaplananKdv - indirilecekKdv */
  netKdvBalance: number;
  /** Payable KDV-1 when hesaplananKdv > indirilecekKdv */
  odenecekKdv: number;
  /** Carried-forward KDV when indirilecekKdv > hesaplananKdv */
  devredenKdv: number;
  /** KDV-2 payable as responsible buyer on incoming withholding invoices */
  kdv2Tevkifat: number;
  /** Accommodation Tax (0059) payable on outgoing KONAKLAMAVERGISI invoices */
  konaklamaVergisi: number;
  /** Total payable tax burden = odenecekKdv + kdv2Tevkifat + konaklamaVergisi */
  toplamOdenecekVergi: number;
  /** Exempt & investment-incentive %0 matrah */
  istisnaMatrah: number;
}

export interface TaxReportFilterOptions {
  year?: string; // 'ALL' or 'YYYY'
  monthKey?: string; // 'ALL' or 'YYYY-MM'
  channel?: 'ALL' | ReportChannel;
  invoiceType?: 'ALL' | GibInvoiceTypeCode;
  includeDrafts?: boolean;
  searchQuery?: string;
}

export interface TaxReportResult {
  allNormalizedCount: number;
  excludedDraftCount: number;
  excludedRejectedCount: number;
  availableYears: string[];
  availableMonths: { key: string; label: string }[];
  invoices: NormalizedTaxInvoice[];
  totals: MonthlyTaxSummary;
  channels: ChannelSummaryRow[];
  rateBreakdown: KdvRateSummaryRow[];
  typeBreakdown: InvoiceTypeSummaryRow[];
  monthlySeries: MonthlyTaxSummary[];
}

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const TR_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

const round2 = (n: number): number => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;

export function formatMonthLabel(monthKey: string): { full: string; short: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return { full: monthKey, short: monthKey };
  const year = match[1];
  const mIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  return {
    full: `${TR_MONTHS[mIdx]} ${year}`,
    short: `${TR_MONTHS_SHORT[mIdx]} ${year.slice(2)}`,
  };
}

function parseInvoiceDate(rawDate: any): { date: string; monthKey: string; year: string } {
  const fallback = new Date();
  const fallbackY = String(fallback.getFullYear());
  const fallbackM = String(fallback.getMonth() + 1).padStart(2, '0');
  const fallbackD = String(fallback.getDate()).padStart(2, '0');

  if (!rawDate) {
    return {
      date: `${fallbackY}-${fallbackM}-${fallbackD}`,
      monthKey: `${fallbackY}-${fallbackM}`,
      year: fallbackY,
    };
  }

  const str = String(rawDate).trim();

  // YYYY-MM-DD or ISO timestamp
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return { date: `${y}-${m}-${d}`, monthKey: `${y}-${m}`, year: y };
  }

  // DD.MM.YYYY or DD/MM/YYYY
  const trMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(str);
  if (trMatch) {
    const d = trMatch[1].padStart(2, '0');
    const m = trMatch[2].padStart(2, '0');
    const y = trMatch[3];
    return { date: `${y}-${m}-${d}`, monthKey: `${y}-${m}`, year: y };
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = String(parsed.getFullYear());
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, monthKey: `${y}-${m}`, year: y };
  }

  return {
    date: `${fallbackY}-${fallbackM}-${fallbackD}`,
    monthKey: `${fallbackY}-${fallbackM}`,
    year: fallbackY,
  };
}

function snapStandardTaxRate(rawRate: number): number {
  if (!Number.isFinite(rawRate) || rawRate <= 0) return 0;
  const standards = [0, 1, 8, 10, 18, 20];
  for (const s of standards) {
    if (Math.abs(rawRate - s) <= 0.45) return s;
  }
  return Math.round(rawRate * 100) / 100;
}

function detectChannelAndDirection(inv: any): { channel: ReportChannel; direction: ReportDirection } {
  const typeLower = String(inv?.type || '').toLowerCase();
  const scenarioUpper = String(inv?.scenario || '').toUpperCase();

  if (typeLower.includes('gelen')) {
    return { channel: 'Gelen Fatura', direction: 'incoming' };
  }
  if (
    typeLower.includes('arşiv') ||
    typeLower.includes('arsiv') ||
    scenarioUpper === 'EARSIVFATURA' ||
    scenarioUpper === 'E-ARSIV'
  ) {
    return { channel: 'E-Arşiv Fatura', direction: 'outgoing' };
  }
  return { channel: 'E-Fatura', direction: 'outgoing' };
}

export function normalizeInvoiceForTax(inv: any, ordersById: Map<string, Order>): NormalizedTaxInvoice {
  const { date, monthKey, year } = parseInvoiceDate(inv?.date || inv?.createdAt);
  const { channel, direction } = detectChannelAndDirection(inv);
  const typeDef = getInvoiceTypeDef(inv?.invoiceType || 'SATIS');
  const invoiceType = typeDef.code;
  const isReturn = invoiceType === 'IADE' || invoiceType === 'TEVKIFATIADE';

  const statusStr = String(inv?.status || 'Taslak').trim();
  const statusLower = statusStr.toLowerCase();
  const isDraft = statusLower === 'taslak' || statusLower === 'draft';
  const isExcludedStatus =
    statusLower.includes('reddedil') ||
    statusLower.includes('iptal') ||
    statusLower.includes('hatalı') ||
    statusLower.includes('hatali') ||
    statusLower.includes('başarısız') ||
    statusLower.includes('basarisiz') ||
    statusLower.includes('failed');

  const rawCurrency = String(inv?.currency || 'TRY').trim().toUpperCase();
  const originalCurrency = rawCurrency === 'TL' || !rawCurrency ? 'TRY' : rawCurrency;
  const rawRate = Number(inv?.exchangeRate);
  const exchangeRate = originalCurrency === 'TRY' ? 1 : rawRate > 0 ? rawRate : 1;

  const isZeroRatedType = invoiceType === 'ISTISNA' || invoiceType === 'YATIRIMTESVIK';

  // Resolve items (prefer invoice items, fallback to linked order items)
  const linkedOrder = inv?.orderId ? ordersById.get(String(inv.orderId)) : undefined;
  const rawItems: any[] =
    Array.isArray(inv?.items) && inv.items.length > 0
      ? inv.items
      : Array.isArray(linkedOrder?.items) && linkedOrder.items.length > 0
      ? linkedOrder.items
      : [];

  const rateMap = new Map<number, { matrah: number; kdv: number }>();
  let itemsMatrahOrig = 0;
  let itemsKdvOrig = 0;

  if (rawItems.length > 0) {
    for (const item of rawItems) {
      const qty = Math.max(0, Number(item?.quantity) || 0);
      const unitPrice = Math.max(0, Number(item?.unitPrice ?? item?.price) || 0);
      const discountRate = Math.max(0, Math.min(100, Number(item?.discountRate) || 0));
      const discountAmount = Number(item?.discountAmount);
      const grossLine = qty * unitPrice;
      const lineMatrah =
        Number.isFinite(Number(item?.lineTotal)) && Number(item?.lineTotal) > 0 && grossLine === 0
          ? Number(item.lineTotal)
          : Math.max(0, grossLine - (Number.isFinite(discountAmount) && discountAmount > 0 ? discountAmount : grossLine * (discountRate / 100)));

      const rawItemRate = isZeroRatedType
        ? 0
        : item?.taxRate !== undefined && item?.taxRate !== null && item?.taxRate !== ''
        ? Number(item.taxRate)
        : 20;
      const rate = snapStandardTaxRate(Number.isFinite(rawItemRate) ? rawItemRate : 20);
      const lineKdv = lineMatrah * (rate / 100);

      itemsMatrahOrig += lineMatrah;
      itemsKdvOrig += lineKdv;

      const existing = rateMap.get(rate) || { matrah: 0, kdv: 0 };
      existing.matrah += lineMatrah;
      existing.kdv += lineKdv;
      rateMap.set(rate, existing);
    }
  }

  const headerSubTotal = Number(inv?.subTotal);
  const headerTaxTotal = Number(inv?.taxTotal);
  const headerTotal = Number(inv?.total ?? inv?.amount);

  let matrahOrig = 0;
  let grossKdvOrig = 0;

  if (Number.isFinite(headerSubTotal) && headerSubTotal > 0) {
    matrahOrig = headerSubTotal;
    if (Number.isFinite(headerTaxTotal) && headerTaxTotal >= 0) {
      grossKdvOrig = isZeroRatedType ? 0 : headerTaxTotal;
    } else if (itemsKdvOrig > 0) {
      grossKdvOrig = itemsKdvOrig;
    } else if (Number.isFinite(headerTotal) && headerTotal >= headerSubTotal) {
      grossKdvOrig = isZeroRatedType ? 0 : headerTotal - headerSubTotal;
    }
  } else if (itemsMatrahOrig > 0) {
    matrahOrig = itemsMatrahOrig;
    grossKdvOrig = isZeroRatedType ? 0 : itemsKdvOrig;
  } else if (Number.isFinite(headerTotal) && headerTotal > 0) {
    if (isZeroRatedType) {
      matrahOrig = headerTotal;
      grossKdvOrig = 0;
    } else {
      matrahOrig = headerTotal / 1.2;
      grossKdvOrig = headerTotal - matrahOrig;
    }
  }

  // Handle Special Base (OZELMATRAH) if explicit specialBaseAmount is set
  const specialBaseOrig = Number(inv?.specialBaseAmount);
  if (invoiceType === 'OZELMATRAH' && Number.isFinite(specialBaseOrig) && specialBaseOrig > 0 && specialBaseOrig < matrahOrig) {
    const inferredRate = grossKdvOrig > 0 ? snapStandardTaxRate((grossKdvOrig / specialBaseOrig) * 100) : 20;
    rateMap.clear();
    rateMap.set(0, { matrah: matrahOrig - specialBaseOrig, kdv: 0 });
    rateMap.set(inferredRate, { matrah: specialBaseOrig, kdv: grossKdvOrig });
  }

  // If rateMap is empty (no items), create inferred rate bucket
  if (rateMap.size === 0 && (matrahOrig > 0 || grossKdvOrig > 0)) {
    const inferredRate =
      isZeroRatedType || grossKdvOrig <= 0
        ? 0
        : matrahOrig > 0
        ? snapStandardTaxRate((grossKdvOrig / matrahOrig) * 100)
        : 20;
    rateMap.set(inferredRate, { matrah: matrahOrig, kdv: grossKdvOrig });
  } else if (rateMap.size > 0 && itemsMatrahOrig > 0 && Math.abs(itemsMatrahOrig - matrahOrig) > 0.05) {
    // Re-scale rate buckets proportionally to match authoritative header totals
    const matrahScale = matrahOrig / itemsMatrahOrig;
    const kdvScale = itemsKdvOrig > 0 ? grossKdvOrig / itemsKdvOrig : 1;
    rateMap.forEach((bucket, rate) => {
      rateMap.set(rate, {
        matrah: bucket.matrah * matrahScale,
        kdv: bucket.kdv * kdvScale,
      });
    });
  }

  // Convert to TRY
  const matrah = round2(matrahOrig * exchangeRate);
  const grossKdv = round2(grossKdvOrig * exchangeRate);

  // Withholding (Tevkifat)
  let withholdingOrig = 0;
  if (Number.isFinite(Number(inv?.withholdingAmount)) && Number(inv.withholdingAmount) > 0) {
    withholdingOrig = Number(inv.withholdingAmount);
  } else if (
    (invoiceType === 'TEVKIFAT' || invoiceType === 'TEVKIFATIADE') &&
    inv?.withholdingCode &&
    grossKdvOrig > 0
  ) {
    withholdingOrig = calculateWithholdingFromTax(grossKdvOrig, inv.withholdingCode).withholdingAmount;
  } else if (
    (invoiceType === 'TEVKIFAT' || invoiceType === 'TEVKIFATIADE') &&
    Number(inv?.withholdingRate) > 0 &&
    grossKdvOrig > 0
  ) {
    withholdingOrig = grossKdvOrig * (Number(inv.withholdingRate) / 100);
  }
  const withholdingAmount = round2(Math.min(grossKdv, Math.max(0, withholdingOrig * exchangeRate)));

  // Export Registered (İhraç Kayıtlı - Tecil Terkin)
  const tecilTerkinKdv = invoiceType === 'IHRACKAYITLI' ? grossKdv : 0;

  // Accommodation Tax (Konaklama Vergisi - 0059)
  let accommodationTaxOrig = 0;
  if (Number.isFinite(Number(inv?.accommodationTaxAmount)) && Number(inv.accommodationTaxAmount) > 0) {
    accommodationTaxOrig = Number(inv.accommodationTaxAmount);
  } else if (invoiceType === 'KONAKLAMAVERGISI' && matrahOrig > 0) {
    const accRate = Number(inv?.accommodationTaxRate) > 0 ? Number(inv.accommodationTaxRate) : 2;
    accommodationTaxOrig = matrahOrig * (accRate / 100);
  }
  const accommodationTax = round2(Math.max(0, accommodationTaxOrig * exchangeRate));

  // Effective KDV (the KDV actually collected/deducted under KDV-1)
  const effectiveKdv =
    invoiceType === 'IHRACKAYITLI'
      ? 0
      : round2(Math.max(0, grossKdv - withholdingAmount));

  // Grand Total in TRY
  const computedGrandOrig = matrahOrig + (invoiceType === 'IHRACKAYITLI' ? 0 : Math.max(0, grossKdvOrig - withholdingOrig)) + accommodationTaxOrig;
  const originalTotal = round2(Number.isFinite(headerTotal) && headerTotal > 0 ? headerTotal : computedGrandOrig);
  const grandTotal = round2(originalTotal * exchangeRate);

  // Rate lines converted to TRY
  const rateLines: InvoiceRateLine[] = Array.from(rateMap.entries())
    .map(([rate, b]) => ({
      rate,
      matrah: round2(b.matrah * exchangeRate),
      kdv: round2(b.kdv * exchangeRate),
    }))
    .sort((a, b) => b.rate - a.rate);

  const zeroRateBucket = rateLines.find((r) => r.rate === 0);
  const exemptMatrah = isZeroRatedType
    ? matrah
    : zeroRateBucket
    ? zeroRateBucket.matrah
    : 0;

  return {
    id: String(inv?.id || ''),
    orderId: inv?.orderId ? String(inv.orderId) : undefined,
    customerName: String(inv?.customerName || 'Bilinmeyen Cari'),
    date,
    monthKey,
    year,
    direction,
    channel,
    invoiceType,
    invoiceTypeLabel: typeDef.shortLabel,
    scenario: String(inv?.scenario || (channel === 'E-Arşiv Fatura' ? 'EARSIVFATURA' : 'TICARIFATURA')),
    status: statusStr,
    isDraft,
    isExcludedStatus,
    isReturn,
    originalCurrency,
    exchangeRate,
    originalTotal,
    matrah,
    grossKdv,
    withholdingAmount,
    withholdingCode: inv?.withholdingCode ? String(inv.withholdingCode) : undefined,
    tecilTerkinKdv,
    effectiveKdv,
    accommodationTax,
    exemptMatrah,
    grandTotal,
    rateLines,
    returnInvoiceNumber: inv?.returnInvoiceNumber ? String(inv.returnInvoiceNumber) : undefined,
    exceptionCode: inv?.exceptionCode ? String(inv.exceptionCode) : undefined,
    raw: inv,
  };
}

function createEmptyMonthSummary(monthKey: string): MonthlyTaxSummary {
  const labels = monthKey === 'TOPLAM' ? { full: 'Seçili Dönem Toplamı', short: 'Toplam' } : formatMonthLabel(monthKey);
  return {
    monthKey,
    monthLabel: labels.full,
    shortLabel: labels.short,
    outgoingCount: 0,
    outgoingEFaturaCount: 0,
    outgoingEArsivCount: 0,
    incomingCount: 0,
    outgoingMatrah: 0,
    outgoingGrossKdv: 0,
    outgoingWithholdingKdv: 0,
    outgoingTecilTerkinKdv: 0,
    outgoingReturnKdv: 0,
    hesaplananKdv: 0,
    outgoingTotal: 0,
    incomingMatrah: 0,
    incomingGrossKdv: 0,
    incomingReturnKdv: 0,
    indirilecekKdv: 0,
    incomingTotal: 0,
    netKdvBalance: 0,
    odenecekKdv: 0,
    devredenKdv: 0,
    kdv2Tevkifat: 0,
    konaklamaVergisi: 0,
    toplamOdenecekVergi: 0,
    istisnaMatrah: 0,
  };
}

function accumulateIntoMonth(target: MonthlyTaxSummary, inv: NormalizedTaxInvoice): void {
  const sign = inv.isReturn ? -1 : 1;

  if (inv.direction === 'outgoing') {
    target.outgoingCount += 1;
    if (inv.channel === 'E-Fatura') target.outgoingEFaturaCount += 1;
    if (inv.channel === 'E-Arşiv Fatura') target.outgoingEArsivCount += 1;

    target.outgoingMatrah = round2(target.outgoingMatrah + sign * inv.matrah);
    target.outgoingTotal = round2(target.outgoingTotal + sign * inv.grandTotal);
    target.istisnaMatrah = round2(target.istisnaMatrah + sign * inv.exemptMatrah);

    if (inv.isReturn) {
      target.outgoingReturnKdv = round2(target.outgoingReturnKdv + inv.effectiveKdv);
      target.hesaplananKdv = round2(target.hesaplananKdv - inv.effectiveKdv);
      target.outgoingWithholdingKdv = round2(target.outgoingWithholdingKdv - inv.withholdingAmount);
      target.konaklamaVergisi = round2(target.konaklamaVergisi - inv.accommodationTax);
    } else {
      target.outgoingGrossKdv = round2(target.outgoingGrossKdv + inv.grossKdv);
      target.outgoingWithholdingKdv = round2(target.outgoingWithholdingKdv + inv.withholdingAmount);
      target.outgoingTecilTerkinKdv = round2(target.outgoingTecilTerkinKdv + inv.tecilTerkinKdv);
      target.hesaplananKdv = round2(target.hesaplananKdv + inv.effectiveKdv);
      target.konaklamaVergisi = round2(target.konaklamaVergisi + inv.accommodationTax);
    }
  } else {
    target.incomingCount += 1;
    target.incomingMatrah = round2(target.incomingMatrah + sign * inv.matrah);
    target.incomingTotal = round2(target.incomingTotal + sign * inv.grandTotal);

    if (inv.isReturn) {
      target.incomingReturnKdv = round2(target.incomingReturnKdv + inv.effectiveKdv);
      target.indirilecekKdv = round2(target.indirilecekKdv - inv.effectiveKdv);
      target.kdv2Tevkifat = round2(target.kdv2Tevkifat - inv.withholdingAmount);
    } else {
      target.incomingGrossKdv = round2(target.incomingGrossKdv + inv.grossKdv);
      // On incoming invoices, buyer can deduct full KDV (both paid to seller + KDV-2 paid to tax office)
      target.indirilecekKdv = round2(target.indirilecekKdv + inv.grossKdv);
      // Buyer pays withholding KDV via KDV-2 return (Sorumlu Sıfatıyla KDV-2)
      target.kdv2Tevkifat = round2(target.kdv2Tevkifat + inv.withholdingAmount);
    }
  }
}

function finalizeMonthSummary(summary: MonthlyTaxSummary): MonthlyTaxSummary {
  summary.kdv2Tevkifat = round2(Math.max(0, summary.kdv2Tevkifat));
  summary.konaklamaVergisi = round2(Math.max(0, summary.konaklamaVergisi));
  summary.netKdvBalance = round2(summary.hesaplananKdv - summary.indirilecekKdv);
  summary.odenecekKdv = round2(Math.max(0, summary.netKdvBalance));
  summary.devredenKdv = round2(Math.max(0, -summary.netKdvBalance));
  summary.toplamOdenecekVergi = round2(
    summary.odenecekKdv + summary.kdv2Tevkifat + summary.konaklamaVergisi
  );
  return summary;
}

export function buildInvoiceTaxReport(
  rawInvoices: any[],
  orders: Order[] = [],
  options: TaxReportFilterOptions = {}
): TaxReportResult {
  const ordersById = new Map<string, Order>();
  for (const o of orders || []) {
    if (o?.id) ordersById.set(String(o.id), o);
  }

  const allNormalized = (rawInvoices || []).map((inv) => normalizeInvoiceForTax(inv, ordersById));

  let excludedDraftCount = 0;
  let excludedRejectedCount = 0;

  const eligibleStatusInvoices: NormalizedTaxInvoice[] = [];
  for (const inv of allNormalized) {
    if (inv.isExcludedStatus) {
      excludedRejectedCount += 1;
      continue;
    }
    if (inv.isDraft && !options.includeDrafts) {
      excludedDraftCount += 1;
      continue;
    }
    eligibleStatusInvoices.push(inv);
  }

  // Collect available years & months from eligible invoices
  const yearSet = new Set<string>();
  const monthSet = new Set<string>();
  const currentYear = String(new Date().getFullYear());
  yearSet.add(currentYear);

  for (const inv of eligibleStatusInvoices) {
    yearSet.add(inv.year);
    monthSet.add(inv.monthKey);
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  const selectedYear = options.year && options.year !== 'ALL' ? options.year : 'ALL';

  const availableMonths = Array.from(monthSet)
    .filter((mk) => selectedYear === 'ALL' || mk.startsWith(`${selectedYear}-`))
    .sort((a, b) => b.localeCompare(a))
    .map((key) => ({ key, label: formatMonthLabel(key).full }));

  // Build monthly series for the selected year (respecting channel/type/search filters, independent of monthKey so user can compare months!)
  const searchLower = String(options.searchQuery || '').trim().toLowerCase();
  const matchesNonMonthFilters = (inv: NormalizedTaxInvoice): boolean => {
    if (selectedYear !== 'ALL' && inv.year !== selectedYear) return false;
    if (options.channel && options.channel !== 'ALL' && inv.channel !== options.channel) return false;
    if (options.invoiceType && options.invoiceType !== 'ALL' && inv.invoiceType !== options.invoiceType) return false;
    if (searchLower) {
      const hay = `${inv.id} ${inv.customerName} ${inv.invoiceType} ${inv.invoiceTypeLabel} ${inv.channel}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  };

  const yearFilteredInvoices = eligibleStatusInvoices.filter(matchesNonMonthFilters);

  const monthMap = new Map<string, MonthlyTaxSummary>();
  for (const inv of yearFilteredInvoices) {
    const bucket = monthMap.get(inv.monthKey) || createEmptyMonthSummary(inv.monthKey);
    accumulateIntoMonth(bucket, inv);
    monthMap.set(inv.monthKey, bucket);
  }

  const monthlySeries = Array.from(monthMap.values())
    .map(finalizeMonthSummary)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  // Filter invoices for active period (year + optional monthKey)
  const selectedMonth = options.monthKey && options.monthKey !== 'ALL' ? options.monthKey : 'ALL';
  const periodInvoices = yearFilteredInvoices
    .filter((inv) => selectedMonth === 'ALL' || inv.monthKey === selectedMonth)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  // Overall Totals for active period
  const totals = createEmptyMonthSummary('TOPLAM');
  for (const inv of periodInvoices) {
    accumulateIntoMonth(totals, inv);
  }
  finalizeMonthSummary(totals);

  // Channel Breakdown
  const channelOrder: { channel: ReportChannel; direction: ReportDirection }[] = [
    { channel: 'E-Fatura', direction: 'outgoing' },
    { channel: 'E-Arşiv Fatura', direction: 'outgoing' },
    { channel: 'Gelen Fatura', direction: 'incoming' },
  ];
  const channelMap = new Map<ReportChannel, ChannelSummaryRow>();
  for (const c of channelOrder) {
    channelMap.set(c.channel, {
      channel: c.channel,
      direction: c.direction,
      count: 0,
      returnCount: 0,
      matrah: 0,
      grossKdv: 0,
      withholdingAmount: 0,
      tecilTerkinKdv: 0,
      effectiveKdv: 0,
      accommodationTax: 0,
      grandTotal: 0,
    });
  }

  for (const inv of periodInvoices) {
    const row = channelMap.get(inv.channel);
    if (!row) continue;
    const sign = inv.isReturn ? -1 : 1;
    row.count += 1;
    if (inv.isReturn) row.returnCount += 1;
    row.matrah = round2(row.matrah + sign * inv.matrah);
    row.grossKdv = round2(row.grossKdv + sign * inv.grossKdv);
    row.withholdingAmount = round2(row.withholdingAmount + sign * inv.withholdingAmount);
    row.tecilTerkinKdv = round2(row.tecilTerkinKdv + sign * inv.tecilTerkinKdv);
    row.effectiveKdv = round2(row.effectiveKdv + sign * (inv.direction === 'incoming' ? inv.grossKdv : inv.effectiveKdv));
    row.accommodationTax = round2(row.accommodationTax + sign * inv.accommodationTax);
    row.grandTotal = round2(row.grandTotal + sign * inv.grandTotal);
  }
  const channels = channelOrder.map((c) => channelMap.get(c.channel)!);

  // KDV Rate Breakdown (always include standard rates %20, %10, %1, %0 if any data exists or present)
  const rateBreakdownMap = new Map<number, KdvRateSummaryRow>();
  const ensureRateRow = (rate: number): KdvRateSummaryRow => {
    let row = rateBreakdownMap.get(rate);
    if (!row) {
      row = {
        rate,
        rateLabel: `%${rate}`,
        outgoingEFaturaMatrah: 0,
        outgoingEFaturaKdv: 0,
        outgoingEArsivMatrah: 0,
        outgoingEArsivKdv: 0,
        outgoingTotalMatrah: 0,
        outgoingTotalKdv: 0,
        incomingMatrah: 0,
        incomingKdv: 0,
        netKdvDiff: 0,
      };
      rateBreakdownMap.set(rate, row);
    }
    return row;
  };

  for (const inv of periodInvoices) {
    const sign = inv.isReturn ? -1 : 1;
    // Scale line KDV if withholding or export-registered reduces outgoing effective KDV
    const outgoingKdvFactor =
      inv.direction === 'outgoing' && inv.grossKdv > 0 ? inv.effectiveKdv / inv.grossKdv : 1;

    for (const line of inv.rateLines) {
      const row = ensureRateRow(line.rate);
      if (inv.direction === 'outgoing') {
        const lineKdvEff = round2(line.kdv * outgoingKdvFactor);
        if (inv.channel === 'E-Fatura') {
          row.outgoingEFaturaMatrah = round2(row.outgoingEFaturaMatrah + sign * line.matrah);
          row.outgoingEFaturaKdv = round2(row.outgoingEFaturaKdv + sign * lineKdvEff);
        } else {
          row.outgoingEArsivMatrah = round2(row.outgoingEArsivMatrah + sign * line.matrah);
          row.outgoingEArsivKdv = round2(row.outgoingEArsivKdv + sign * lineKdvEff);
        }
        row.outgoingTotalMatrah = round2(row.outgoingTotalMatrah + sign * line.matrah);
        row.outgoingTotalKdv = round2(row.outgoingTotalKdv + sign * lineKdvEff);
      } else {
        row.incomingMatrah = round2(row.incomingMatrah + sign * line.matrah);
        row.incomingKdv = round2(row.incomingKdv + sign * line.kdv);
      }
    }
  }

  const rateBreakdown = Array.from(rateBreakdownMap.values())
    .map((r) => ({
      ...r,
      netKdvDiff: round2(r.outgoingTotalKdv - r.incomingKdv),
    }))
    .sort((a, b) => b.rate - a.rate);

  // Invoice Type Breakdown
  const typeMap = new Map<GibInvoiceTypeCode, InvoiceTypeSummaryRow>();
  for (const inv of periodInvoices) {
    let row = typeMap.get(inv.invoiceType);
    if (!row) {
      const def = GIB_INVOICE_TYPES.find((t) => t.code === inv.invoiceType);
      row = {
        code: inv.invoiceType,
        label: def ? def.shortLabel : inv.invoiceType,
        outgoingCount: 0,
        outgoingMatrah: 0,
        outgoingKdv: 0,
        outgoingTotal: 0,
        incomingCount: 0,
        incomingMatrah: 0,
        incomingKdv: 0,
        incomingTotal: 0,
      };
      typeMap.set(inv.invoiceType, row);
    }
    if (inv.direction === 'outgoing') {
      row.outgoingCount += 1;
      row.outgoingMatrah = round2(row.outgoingMatrah + inv.matrah);
      row.outgoingKdv = round2(row.outgoingKdv + inv.effectiveKdv);
      row.outgoingTotal = round2(row.outgoingTotal + inv.grandTotal);
    } else {
      row.incomingCount += 1;
      row.incomingMatrah = round2(row.incomingMatrah + inv.matrah);
      row.incomingKdv = round2(row.incomingKdv + inv.grossKdv);
      row.incomingTotal = round2(row.incomingTotal + inv.grandTotal);
    }
  }

  const typeBreakdown = Array.from(typeMap.values()).sort(
    (a, b) => b.outgoingTotal + b.incomingTotal - (a.outgoingTotal + a.incomingTotal)
  );

  return {
    allNormalizedCount: allNormalized.length,
    excludedDraftCount,
    excludedRejectedCount,
    availableYears,
    availableMonths,
    invoices: periodInvoices,
    totals,
    channels,
    rateBreakdown,
    typeBreakdown,
    monthlySeries,
  };
}
