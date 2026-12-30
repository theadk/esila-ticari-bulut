import crypto from "crypto";
import zlib from "zlib";
import { XMLParser } from "fast-xml-parser";
import {
  getTevkifatByCode,
  getExceptionByCode,
  getSpecialBaseByCode,
  getExportRegisteredByCode,
  isValidGibInvoiceType,
  normalizeGibScenario,
  resolveGibUnitCode,
  getGibUnitDef,
} from "../lib/gibTaxCodes";

export const KOLAY_ENDPOINTS = {
  invoice: "https://service.smartdonusum.com/InvoiceService/InvoiceWS",
  earchive: "https://service.smartdonusum.com/EArchiveInvoiceService/EArchiveInvoiceWS",
  query: "https://service.smartdonusum.com/QueryInvoiceService/QueryDocumentWS",
} as const;

export const KOLAY_NAMESPACES = {
  invoice: "http://invoiceservice.entegrator.com/",
  earchive: "http://earchiveinvoiceservice.entegrator.com/",
  query: "http://queryinvoiceservice.entegrator.com/",
} as const;

export interface KolayCredentials {
  username: string;
  password: string;
  apiKey?: string;
}

export interface UblPartyInfo {
  name: string;
  taxNumber: string;
  taxOffice?: string;
  address?: string;
  city?: string;
  district?: string;
  postalZone?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  mersisNo?: string;
  ticaretSicilNo?: string;
}

export interface UblInvoiceLineInput {
  name: string;
  code?: string;
  quantity: number;
  unit?: string;
  unitPrice: number; // tax-exclusive OR tax-inclusive (controlled by pricesIncludeTax)
  taxRate: number;
  discountRate?: number;
  discountAmount?: number;
  exceptionCode?: string;
  exceptionReason?: string;
  serialId?: string;
  pharmaTrackingType?: string;
  pharmaTrackingCode?: string;
}

export interface UblInvoiceBuildInput {
  uuid?: string;
  documentId?: string;
  issueDate?: string;
  issueTime?: string;
  profileId?: string; // TEMELFATURA | TICARIFATURA | EARSIVFATURA | KAMU | IHRACAT | YOLCUBERABERFATURA | HKS | ENERJI | ILAC_TIBBICIHAZ | YATIRIMTESVIK
  invoiceTypeCode?: string; // SATIS | IADE | TEVKIFAT | TEVKIFATIADE | ISTISNA | OZELMATRAH | IHRACKAYITLI | KONAKLAMAVERGISI | SGK | KOMISYONCU | SARJ | SARJANLIK | ILAC_TIBBICIHAZ | YATIRIMTESVIK
  currency?: string;
  exchangeRate?: number;
  originalCurrency?: string;
  originalTotal?: number;
  exchangeRateDate?: string;
  notes?: string[];
  orderId?: string;
  orderDate?: string;
  exceptionCode?: string;
  exceptionReason?: string;
  returnInvoiceNumber?: string;
  returnInvoiceDate?: string;
  withholdingCode?: string;
  withholdingReason?: string;
  specialBaseCode?: string;
  specialBaseReason?: string;
  specialBaseAmount?: number;
  specialBaseTaxRate?: number;
  exportRegisteredCode?: string;
  exportRegisteredReason?: string;
  exportRegisteredDiibNo?: string;
  accommodationTaxRate?: number;
  sgkInvoiceType?: string;
  sgkPartyCode?: string;
  sgkPartyName?: string;
  sgkDocumentNo?: string;
  invoicePeriodStart?: string;
  invoicePeriodEnd?: string;
  halKunyeNo?: string;
  chargingStationId?: string;
  vehiclePlate?: string;
  pharmaTrackingType?: string;
  pharmaTrackingCode?: string;
  investmentIncentiveNo?: string;
  investmentIncentiveDate?: string;
  investmentIncentiveCode?: string;
  pricesIncludeTax?: boolean;
  isEArchive?: boolean;
  supplier: UblPartyInfo;
  customer: UblPartyInfo;
  lines: UblInvoiceLineInput[];
}

export function extractUblTypeFieldsFromInvoice(invoice: Record<string, any> | null | undefined): Partial<UblInvoiceBuildInput> {
  if (!invoice || typeof invoice !== "object") return {};
  return {
    exceptionCode: invoice.exceptionCode,
    exceptionReason: invoice.exceptionReason,
    returnInvoiceNumber: invoice.returnInvoiceNumber,
    returnInvoiceDate: invoice.returnInvoiceDate,
    withholdingCode: invoice.withholdingCode,
    withholdingReason: invoice.withholdingReason,
    specialBaseCode: invoice.specialBaseCode,
    specialBaseReason: invoice.specialBaseReason,
    specialBaseAmount: invoice.specialBaseAmount !== undefined ? Number(invoice.specialBaseAmount) : undefined,
    specialBaseTaxRate: invoice.specialBaseTaxRate !== undefined ? Number(invoice.specialBaseTaxRate) : undefined,
    exportRegisteredCode: invoice.exportRegisteredCode,
    exportRegisteredReason: invoice.exportRegisteredReason,
    exportRegisteredDiibNo: invoice.exportRegisteredDiibNo,
    accommodationTaxRate: invoice.accommodationTaxRate !== undefined ? Number(invoice.accommodationTaxRate) : undefined,
    sgkInvoiceType: invoice.sgkInvoiceType,
    sgkPartyCode: invoice.sgkPartyCode,
    sgkPartyName: invoice.sgkPartyName,
    sgkDocumentNo: invoice.sgkDocumentNo,
    invoicePeriodStart: invoice.invoicePeriodStart,
    invoicePeriodEnd: invoice.invoicePeriodEnd,
    halKunyeNo: invoice.halKunyeNo,
    chargingStationId: invoice.chargingStationId,
    vehiclePlate: invoice.vehiclePlate,
    pharmaTrackingType: invoice.pharmaTrackingType,
    pharmaTrackingCode: invoice.pharmaTrackingCode,
    investmentIncentiveNo: invoice.investmentIncentiveNo,
    investmentIncentiveDate: invoice.investmentIncentiveDate,
    investmentIncentiveCode: invoice.investmentIncentiveCode,
  };
}

export function escapeXml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeCdata(xml: string): string {
  return String(xml || "").replace(/\]\]>/g, "]]]]><![CDATA[>");
}

export function generateUuidV4(): string {
  return crypto.randomUUID();
}

function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function mapUnitToUblCode(unit?: string): string {
  return resolveGibUnitCode(unit);
}

function numberToTurkishWords(amount: number, currency = "TRY"): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);

  const ones = ["", "BİR", "İKİ", "ÜÇ", "DÖRT", "BEŞ", "ALTI", "YEDİ", "SEKİZ", "DOKUZ"];
  const tens = ["", "ON", "YİRMİ", "OTUZ", "KIRK", "ELLİ", "ALTMIŞ", "YETMİŞ", "SEKSEN", "DOKSAN"];
  const groups = ["", "BİN", "MİLYON", "MİLYAR", "TRİLYON"];

  const convertThreeDigits = (num: number): string => {
    const h = Math.floor(num / 100);
    const t = Math.floor((num % 100) / 10);
    const o = num % 10;
    const parts: string[] = [];
    if (h > 0) parts.push(h === 1 ? "YÜZ" : `${ones[h]} YÜZ`);
    if (t > 0) parts.push(tens[t]);
    if (o > 0) parts.push(ones[o]);
    return parts.join(" ");
  };

  const convertInteger = (n: number): string => {
    if (n === 0) return "SIFIR";
    let remaining = n;
    let groupIdx = 0;
    const parts: string[] = [];
    while (remaining > 0) {
      const chunk = remaining % 1000;
      if (chunk > 0) {
        if (groupIdx === 1 && chunk === 1) {
          parts.unshift("BİN");
        } else {
          const chunkWords = convertThreeDigits(chunk);
          parts.unshift(groups[groupIdx] ? `${chunkWords} ${groups[groupIdx]}` : chunkWords);
        }
      }
      remaining = Math.floor(remaining / 1000);
      groupIdx++;
    }
    return parts.join(" ");
  };

  const currMap: Record<string, [string, string]> = {
    TRY: ["TÜRK LİRASI", "KURUŞ"],
    TL: ["TÜRK LİRASI", "KURUŞ"],
    USD: ["AMERİKAN DOLARI", "SENT"],
    EUR: ["EURO", "SENT"],
    GBP: ["İNGİLİZ STERLİNİ", "PENİ"],
  };
  const [majorLabel, minorLabel] = currMap[currency.toUpperCase()] || [currency.toUpperCase(), "KURUŞ"];

  const wholeWords = convertInteger(whole);
  const centWords = cents > 0 ? ` ${convertInteger(cents)} ${minorLabel}` : "";
  return `YALNIZ ${wholeWords} ${majorLabel}${centWords}DİR.`;
}

function splitFullName(fullName: string): { firstName: string; familyName: string } {
  const clean = String(fullName || "Müşteri").trim().replace(/\s+/g, " ");
  const parts = clean.split(" ");
  if (parts.length === 1) return { firstName: parts[0], familyName: parts[0] };
  const familyName = parts.pop() || clean;
  return { firstName: parts.join(" "), familyName };
}

export function buildUblTrInvoiceXml(input: UblInvoiceBuildInput): {
  xml: string;
  uuid: string;
  documentId: string;
  issueDate: string;
  invoiceTypeCode: string;
  currency: string;
  exchangeRate: number;
  subTotal: number;
  taxTotal: number;
  payableAmount: number;
} {
  const uuid = input.uuid && /^[0-9a-f-]{36}$/i.test(input.uuid) ? input.uuid : generateUuidV4();
  const now = new Date();
  const issueDate = input.issueDate && /^\d{4}-\d{2}-\d{2}/.test(input.issueDate)
    ? input.issueDate.slice(0, 10)
    : now.toISOString().slice(0, 10);
  const issueTime = input.issueTime && /^\d{2}:\d{2}:\d{2}/.test(input.issueTime)
    ? input.issueTime.slice(0, 8)
    : now.toTimeString().slice(0, 8);

  const isEArchive = Boolean(input.isEArchive || input.profileId === "EARSIVFATURA");
  const profileId = normalizeGibScenario(input.profileId, isEArchive);

  const rawType = String(input.invoiceTypeCode || "SATIS").trim().toUpperCase();
  let invoiceTypeCode = isValidGibInvoiceType(rawType) ? rawType : "SATIS";

  const currency = (input.currency || "TRY").toUpperCase() === "TL" ? "TRY" : (input.currency || "TRY").toUpperCase();
  const exchangeRate = Number(input.exchangeRate) || 1;
  const documentId = input.documentId || "";

  const supplierVkn = String(input.supplier.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
  const supplierScheme = supplierVkn.length === 11 ? "TCKN" : "VKN";

  const customerVknRaw = String(input.customer.taxNumber || "").replace(/\D/g, "");
  const customerVkn = customerVknRaw.length === 10 || customerVknRaw.length === 11 ? customerVknRaw : "11111111111";
  const customerScheme = customerVkn.length === 10 ? "VKN" : "TCKN";

  const rawLines = input.lines && input.lines.length > 0
    ? input.lines
    : [{ name: "Muhtelif Ürün / Hizmet", quantity: 1, unit: "Adet", unitPrice: 0, taxRate: 20 }];

  // KDV 0 ise SATIS faturasini otomatik olarak ISTISNA turune cevir (GIB Schematron uyumu)
  const allLinesZeroKdv =
    rawLines.length > 0 &&
    rawLines.every((l) => Number.isFinite(Number(l.taxRate)) && Number(l.taxRate) === 0);
  const anyLineZeroKdv = rawLines.some(
    (l) => Number.isFinite(Number(l.taxRate)) && Number(l.taxRate) === 0
  );
  let autoPromotedToIstisna = false;
  if (invoiceTypeCode === "SATIS" && (allLinesZeroKdv || anyLineZeroKdv)) {
    invoiceTypeCode = "ISTISNA";
    autoPromotedToIstisna = true;
  }

  const taxBuckets = new Map<
    string,
    {
      taxTypeCode: string;
      taxName: string;
      percent: number;
      taxableAmount: number;
      taxAmount: number;
      exemptionCode?: string;
      exemptionReason?: string;
    }
  >();

  let lineExtensionTotal = 0;
  let totalDiscount = 0;
  let totalKdvAmount = 0;
  let totalAccommodationTaxAmount = 0;
  let totalWithholdingAmount = 0;

  const isReturnType = invoiceTypeCode === "IADE" || invoiceTypeCode === "TEVKIFATIADE";
  const isWithholdingType = invoiceTypeCode === "TEVKIFAT" || invoiceTypeCode === "TEVKIFATIADE";
  const isExceptionType = invoiceTypeCode === "ISTISNA";
  const isSpecialBaseType = invoiceTypeCode === "OZELMATRAH";
  const isExportRegisteredType = invoiceTypeCode === "IHRACKAYITLI";
  const isAccommodationType = invoiceTypeCode === "KONAKLAMAVERGISI";
  const isSgkType = invoiceTypeCode === "SGK";
  const isKomisyoncuType = invoiceTypeCode === "KOMISYONCU";
  const isChargingType = invoiceTypeCode === "SARJ" || invoiceTypeCode === "SARJANLIK";
  const isPharmaType = invoiceTypeCode === "ILAC_TIBBICIHAZ";
  const isInvestmentIncentiveType = invoiceTypeCode === "YATIRIMTESVIK";

  const activeTevkifat = isWithholdingType ? getTevkifatByCode(input.withholdingCode) : undefined;
  const activeException = isExceptionType ? getExceptionByCode(input.exceptionCode) : undefined;
  const activeSpecialBase = isSpecialBaseType ? getSpecialBaseByCode(input.specialBaseCode) : undefined;
  const activeExportRegistered = isExportRegisteredType
    ? getExportRegisteredByCode(input.exportRegisteredCode || "701")
    : undefined;
  const accommodationRate = isAccommodationType
    ? Math.max(0, Number(input.accommodationTaxRate ?? 2) || 0)
    : 0;

  const forceZeroTaxRate = (isExceptionType && !autoPromotedToIstisna) || isInvestmentIncentiveType;

  // Pre-compute raw net lines first so special base (OZELMATRAH) can proportionally distribute if specified
  const preparedLines = rawLines.map((line) => {
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const baseTaxRate = Number.isFinite(Number(line.taxRate)) ? Math.max(0, Number(line.taxRate)) : 20;
    const effectiveTaxRate =
      forceZeroTaxRate
        ? 0
        : isSpecialBaseType && Number(input.specialBaseAmount || 0) > 0 && Number.isFinite(Number(input.specialBaseTaxRate))
          ? Math.max(0, Number(input.specialBaseTaxRate))
          : baseTaxRate;
    const rawUnitPrice = Number(line.unitPrice) || 0;
    const netUnitPrice = input.pricesIncludeTax && !isSpecialBaseType
      ? rawUnitPrice / (1 + effectiveTaxRate / 100)
      : rawUnitPrice;
    const grossLine = netUnitPrice * qty;
    const discountRate = Number(line.discountRate) || 0;
    const discountAmt = Number(line.discountAmount) > 0
      ? Number(line.discountAmount)
      : discountRate > 0
        ? (grossLine * discountRate) / 100
        : 0;
    const netLine = Math.max(0, grossLine - discountAmt);
    return {
      line,
      qty,
      taxRate: effectiveTaxRate,
      netUnitPrice,
      grossLine,
      discountRate,
      discountAmt,
      netLine,
    };
  });

  const sumNetLines = preparedLines.reduce((acc, p) => acc + p.netLine, 0);
  const specialBaseTotal = isSpecialBaseType && Number(input.specialBaseAmount || 0) > 0
    ? Math.min(sumNetLines > 0 ? sumNetLines : Number(input.specialBaseAmount), Math.max(0, Number(input.specialBaseAmount)))
    : 0;

  const lineXmlParts = preparedLines.map((p, index) => {
    const { line, qty, taxRate, netUnitPrice, grossLine, discountRate, discountAmt, netLine } = p;

    const roundedNetLine = Number(netLine.toFixed(2));
    const roundedDiscountAmt = Number(discountAmt.toFixed(2));
    const lineTaxableForKdv =
      isSpecialBaseType && specialBaseTotal > 0 && sumNetLines > 0
        ? Number(((roundedNetLine / sumNetLines) * specialBaseTotal).toFixed(2))
        : roundedNetLine;
    const lineTax = Number(((lineTaxableForKdv * taxRate) / 100).toFixed(2));
    const lineAccommodationTax =
      isAccommodationType && accommodationRate > 0
        ? Number(((roundedNetLine * accommodationRate) / 100).toFixed(2))
        : 0;

    lineExtensionTotal += roundedNetLine;
    totalDiscount += roundedDiscountAmt;
    totalKdvAmount += lineTax;
    totalAccommodationTaxAmount += lineAccommodationTax;

    // Resolve GİB TaxExemptionReasonCode & TaxExemptionReason per type
    let exCode: string | undefined;
    let exReason: string | undefined;
    if (isExceptionType && (!autoPromotedToIstisna || taxRate === 0 || lineTax === 0)) {
      exCode = String(line.exceptionCode || input.exceptionCode || "351").trim() || "351";
      const matchedEx = getExceptionByCode(exCode);
      exReason =
        String(line.exceptionReason || input.exceptionReason || activeException?.name || matchedEx?.name || "").trim() ||
        "KDV - İstisna Olmayan Diğer";
    } else if (isInvestmentIncentiveType) {
      exCode = String(input.investmentIncentiveCode || input.exceptionCode || "308").trim() || "308";
      exReason = String(input.exceptionReason || "").trim() || "13/d Teşvikli Yatırım Mallarının Teslimi";
    } else if (isSpecialBaseType) {
      exCode = String(input.specialBaseCode || "812").trim() || "812";
      exReason =
        String(input.specialBaseReason || activeSpecialBase?.name || "").trim() ||
        "Özel Matrah Şekline Tabi İşlem";
    } else if (isExportRegisteredType) {
      exCode = String(input.exportRegisteredCode || "701").trim() || "701";
      exReason =
        String(input.exportRegisteredReason || activeExportRegistered?.name || "").trim() ||
        "3065 s. KDV Kanununun 11/1-c Maddesi Kapsamındaki İhraç Kayıtlı Satışlar";
    } else if (taxRate === 0 || lineTax === 0) {
      // GİB UBL-TR Schematron: Vergi miktarı 0 olan 0015 KDV için TaxExemptionReasonCode & TaxExemptionReason zorunludur
      exCode = String(line.exceptionCode || input.exceptionCode || "351").trim() || "351";
      const matchedEx = getExceptionByCode(exCode);
      exReason =
        String(line.exceptionReason || input.exceptionReason || matchedEx?.name || "").trim() ||
        "KDV - İstisna Olmayan Diğer";
    }

    const kdvBucketKey = `0015|${taxRate}|${exCode || ""}`;
    const kdvBucket = taxBuckets.get(kdvBucketKey) || {
      taxTypeCode: "0015",
      taxName: "KDV",
      percent: taxRate,
      taxableAmount: 0,
      taxAmount: 0,
      exemptionCode: exCode,
      exemptionReason: exReason,
    };
    kdvBucket.taxableAmount += lineTaxableForKdv;
    kdvBucket.taxAmount += lineTax;
    taxBuckets.set(kdvBucketKey, kdvBucket);

    if (isAccommodationType && accommodationRate > 0) {
      const accKey = `0059|${accommodationRate}|`;
      const accBucket = taxBuckets.get(accKey) || {
        taxTypeCode: "0059",
        taxName: "KONAKLAMA VERGİSİ",
        percent: accommodationRate,
        taxableAmount: 0,
        taxAmount: 0,
      };
      accBucket.taxableAmount += roundedNetLine;
      accBucket.taxAmount += lineAccommodationTax;
      taxBuckets.set(accKey, accBucket);
    }

    const unitCode = mapUnitToUblCode(line.unit);
    const allowanceXml = roundedDiscountAmt > 0
      ? `
    <cac:AllowanceCharge>
      <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
      <cbc:MultiplierFactorNumeric>${(discountRate / 100).toFixed(4)}</cbc:MultiplierFactorNumeric>
      <cbc:Amount currencyID="${escapeXml(currency)}">${roundedDiscountAmt.toFixed(2)}</cbc:Amount>
      <cbc:BaseAmount currencyID="${escapeXml(currency)}">${(roundedNetLine + roundedDiscountAmt).toFixed(2)}</cbc:BaseAmount>
    </cac:AllowanceCharge>`
      : "";

    const shouldEmitExemption = Boolean(
      exCode && (taxRate === 0 || lineTax === 0 || isSpecialBaseType || isExportRegisteredType || isInvestmentIncentiveType)
    );
    const exemptionXml = shouldEmitExemption
      ? `
          <cbc:TaxExemptionReasonCode>${escapeXml(exCode)}</cbc:TaxExemptionReasonCode>
          <cbc:TaxExemptionReason>${escapeXml(exReason || "KDV - İstisna Olmayan Diğer")}</cbc:TaxExemptionReason>`
      : "";

    const sellersIdXml = line.code
      ? `
      <cac:SellersItemIdentification>
        <cbc:ID>${escapeXml(line.code)}</cbc:ID>
      </cac:SellersItemIdentification>`
      : "";

    const pharmaScheme = line.pharmaTrackingType || input.pharmaTrackingType || "ILAC";
    const pharmaCode = line.pharmaTrackingCode || input.pharmaTrackingCode || line.code || "";
    const additionalItemIdXml = isPharmaType && pharmaCode
      ? `
      <cac:AdditionalItemIdentification>
        <cbc:ID schemeID="${escapeXml(pharmaScheme)}">${escapeXml(pharmaCode)}</cbc:ID>
      </cac:AdditionalItemIdentification>`
      : "";

    const serialIdValue = line.serialId || input.chargingStationId || "";
    const itemInstanceXml = invoiceTypeCode === "SARJANLIK" && serialIdValue
      ? `
      <cac:ItemInstance>
        <cbc:SerialID>${escapeXml(serialIdValue)}</cbc:SerialID>
      </cac:ItemInstance>`
      : "";

    const lineAccommodationSubtotalXml =
      isAccommodationType && accommodationRate > 0
        ? `
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${roundedNetLine.toFixed(2)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineAccommodationTax.toFixed(2)}</cbc:TaxAmount>
        <cbc:CalculationSequenceNumeric>2</cbc:CalculationSequenceNumeric>
        <cbc:Percent>${accommodationRate}</cbc:Percent>
        <cac:TaxCategory>
          <cac:TaxScheme>
            <cbc:Name>KONAKLAMA VERGİSİ</cbc:Name>
            <cbc:TaxTypeCode>0059</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>`
        : "";

    const lineWithholdingAmt = activeTevkifat && lineTax > 0
      ? Number(((lineTax * activeTevkifat.numerator) / activeTevkifat.denominator).toFixed(2))
      : 0;
    totalWithholdingAmount += lineWithholdingAmt;

    const lineWithholdingXml = activeTevkifat && lineWithholdingAmt > 0
      ? `
    <cac:WithholdingTaxTotal>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineWithholdingAmt.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${lineTax.toFixed(2)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineWithholdingAmt.toFixed(2)}</cbc:TaxAmount>
        <cbc:CalculationSequenceNumeric>1</cbc:CalculationSequenceNumeric>
        <cbc:Percent>${activeTevkifat.percent}</cbc:Percent>
        <cac:TaxCategory>
          <cac:TaxScheme>
            <cbc:Name>${escapeXml(input.withholdingReason || activeTevkifat.name)}</cbc:Name>
            <cbc:TaxTypeCode>${escapeXml(activeTevkifat.code)}</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:WithholdingTaxTotal>`
      : "";

    const lineTotalTax = Number((lineTax + lineAccommodationTax).toFixed(2));

    return `  <cac:InvoiceLine>
    <cbc:ID>${index + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${escapeXml(unitCode)}">${qty}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${roundedNetLine.toFixed(2)}</cbc:LineExtensionAmount>${allowanceXml}
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineTotalTax.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${lineTaxableForKdv.toFixed(2)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineTax.toFixed(2)}</cbc:TaxAmount>
        <cbc:CalculationSequenceNumeric>1</cbc:CalculationSequenceNumeric>
        <cbc:Percent>${taxRate}</cbc:Percent>
        <cac:TaxCategory>${exemptionXml}
          <cac:TaxScheme>
            <cbc:Name>KDV</cbc:Name>
            <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>${lineAccommodationSubtotalXml}
    </cac:TaxTotal>${lineWithholdingXml}
    <cac:Item>
      <cbc:Name>${escapeXml(line.name || "Ürün / Hizmet")}</cbc:Name>${sellersIdXml}${additionalItemIdXml}${itemInstanceXml}
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${escapeXml(currency)}">${netUnitPrice.toFixed(4)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`;
  });

  const roundedSubTotal = Number(lineExtensionTotal.toFixed(2));
  const roundedKdvTotal = Number(totalKdvAmount.toFixed(2));
  const roundedAccommodationTotal = Number(totalAccommodationTaxAmount.toFixed(2));
  const roundedTaxTotal = Number((roundedKdvTotal + roundedAccommodationTotal).toFixed(2));
  const roundedDiscount = Number(totalDiscount.toFixed(2));
  const roundedWithholdingTotal = activeTevkifat
    ? Number(totalWithholdingAmount.toFixed(2))
    : 0;
  const taxInclusiveAmount = Number((roundedSubTotal + roundedTaxTotal).toFixed(2));
  // IHRACKAYITLI: KDV hesaplanır ancak alıcıdan tahsil edilmez (PayableAmount = matrah)
  // TEVKIFAT / TEVKIFATIADE: Tevkif edilen KDV ödenecek tutardan düşülür
  const payableAmount = isExportRegisteredType
    ? roundedSubTotal
    : Number(Math.max(0, taxInclusiveAmount - roundedWithholdingTotal).toFixed(2));

  const notesList: string[] = [
    ...(input.notes || []).filter((n) => n && n.trim()),
    ...(isReturnType && input.returnInvoiceNumber
      ? [`İade Edilen Fatura No: ${input.returnInvoiceNumber}${input.returnInvoiceDate ? ` · Tarih: ${input.returnInvoiceDate}` : ""}`]
      : []),
    ...(activeTevkifat && roundedWithholdingTotal > 0
      ? [`KDV Tevkifatı (${activeTevkifat.code} - ${activeTevkifat.ratioLabel}): ${roundedWithholdingTotal.toFixed(2)} ${currency}`]
      : []),
    ...(isSpecialBaseType
      ? [
          `Özel Matrah (${input.specialBaseCode || "812"}${activeSpecialBase ? ` - ${activeSpecialBase.name}` : ""})${
            specialBaseTotal > 0 ? ` · Özel Matrah Tutarı: ${specialBaseTotal.toFixed(2)} ${currency}` : ""
          }`,
        ]
      : []),
    ...(isExportRegisteredType
      ? [
          `3065 sayılı KDV Kanununun 11/1-c maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden KDV tahsil edilmemiştir. (${input.exportRegisteredCode || "701"})${
            input.exportRegisteredDiibNo ? ` · DİİB No: ${input.exportRegisteredDiibNo}` : ""
          }`,
        ]
      : []),
    ...(isAccommodationType && roundedAccommodationTotal > 0
      ? [`Konaklama Vergisi (%${accommodationRate} - Kod 0059): ${roundedAccommodationTotal.toFixed(2)} ${currency}`]
      : []),
    ...(isSgkType
      ? [
          `SGK Faturası${input.sgkInvoiceType ? ` · Tür: ${input.sgkInvoiceType}` : ""}${
            input.sgkPartyCode ? ` · Mükellef Kodu: ${input.sgkPartyCode}` : ""
          }${input.sgkDocumentNo ? ` · Döküm/Dosya No: ${input.sgkDocumentNo}` : ""}`,
        ]
      : []),
    ...(isKomisyoncuType && input.halKunyeNo ? [`Hal Künye No: ${input.halKunyeNo}`] : []),
    ...(isChargingType
      ? [
          `Elektrikli Araç Şarj Hizmeti${input.chargingStationId ? ` · İstasyon/Ünite: ${input.chargingStationId}` : ""}${
            input.vehiclePlate ? ` · Plaka: ${input.vehiclePlate}` : ""
          }`,
        ]
      : []),
    ...(isInvestmentIncentiveType && input.investmentIncentiveNo
      ? [
          `Yatırım Teşvik Belgesi No: ${input.investmentIncentiveNo}${
            input.investmentIncentiveDate ? ` · Tarih: ${input.investmentIncentiveDate}` : ""
          }`,
        ]
      : []),
    ...(() => {
      const hasRateNote = (input.notes || []).some((n) => /tcmb\s+döviz\s+kuru|\bkur\b/i.test(String(n || "")));
      if (hasRateNote) return [];
      const origCurrRaw = String(input.originalCurrency || "").trim().toUpperCase();
      const origCurr = origCurrRaw === "TL" ? "TRY" : origCurrRaw;
      const rawRateDate = String(input.exchangeRateDate || issueDate || "").trim();
      const isoDateMatch = rawRateDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
      const rateDateTr = isoDateMatch ? `${isoDateMatch[3]}.${isoDateMatch[2]}.${isoDateMatch[1]}` : rawRateDate;
      const rateFormatted = exchangeRate.toLocaleString("tr-TR", {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
      });

      if (origCurr && origCurr !== "TRY" && exchangeRate > 0) {
        const origAmt = Number(input.originalTotal || 0);
        const origPart = origAmt > 0
          ? ` | Orijinal Satış Tutarı: ${origAmt.toLocaleString("tr-TR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} ${origCurr} (TL Karşılığı: ${payableAmount.toLocaleString("tr-TR", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })} TL)`
          : "";
        return [`TCMB Döviz Kuru${rateDateTr ? ` (${rateDateTr})` : ""}: 1 ${origCurr} = ${rateFormatted} TL${origPart}`];
      }

      if (currency !== "TRY" && exchangeRate > 0) {
        return [`TCMB Döviz Kuru${rateDateTr ? ` (${rateDateTr})` : ""}: 1 ${currency} = ${rateFormatted} TL`];
      }

      return [];
    })(),
    numberToTurkishWords(payableAmount, currency),
  ];
  if (isEArchive) {
    notesList.push("Gönderim Şekli: ELEKTRONIK");
  }

  const notesXml = notesList
    .map((n) => `  <cbc:Note>${escapeXml(n)}</cbc:Note>`)
    .join("\n");

  const taxSubtotalsXml = Array.from(taxBuckets.values())
    .map((b, idx) => {
      const isZeroKdv = b.taxTypeCode === "0015" && (b.percent === 0 || Number(b.taxAmount.toFixed(2)) === 0);
      const showEx = Boolean(
        isZeroKdv ||
          (b.taxTypeCode === "0015" &&
            b.exemptionCode &&
            (isSpecialBaseType || isExportRegisteredType || isInvestmentIncentiveType))
      );
      const resolvedExCode = String(b.exemptionCode || "351").trim() || "351";
      const resolvedExReason =
        String(b.exemptionReason || getExceptionByCode(resolvedExCode)?.name || "").trim() ||
        "KDV - İstisna Olmayan Diğer";
      const exXml = showEx
        ? `
        <cbc:TaxExemptionReasonCode>${escapeXml(resolvedExCode)}</cbc:TaxExemptionReasonCode>
        <cbc:TaxExemptionReason>${escapeXml(resolvedExReason)}</cbc:TaxExemptionReason>`
        : "";
      return `    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${b.taxableAmount.toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${b.taxAmount.toFixed(2)}</cbc:TaxAmount>
      <cbc:CalculationSequenceNumeric>${idx + 1}</cbc:CalculationSequenceNumeric>
      <cbc:Percent>${b.percent}</cbc:Percent>
      <cac:TaxCategory>${exXml}
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(b.taxName)}</cbc:Name>
          <cbc:TaxTypeCode>${escapeXml(b.taxTypeCode)}</cbc:TaxTypeCode>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>`;
    })
    .join("\n");

  const exchangeRateXml = currency !== "TRY"
    ? `
  <cac:PricingExchangeRate>
    <cbc:SourceCurrencyCode>${escapeXml(currency)}</cbc:SourceCurrencyCode>
    <cbc:TargetCurrencyCode>TRY</cbc:TargetCurrencyCode>
    <cbc:CalculationRate>${exchangeRate.toFixed(4)}</cbc:CalculationRate>
    <cbc:Date>${escapeXml(issueDate)}</cbc:Date>
  </cac:PricingExchangeRate>`
    : "";

  const periodStart = input.invoicePeriodStart || (isChargingType || isSgkType ? issueDate : "");
  const periodEnd = input.invoicePeriodEnd || (isChargingType || isSgkType ? issueDate : "");
  const invoicePeriodXml =
    periodStart || periodEnd
      ? `
  <cac:InvoicePeriod>
    <cbc:StartDate>${escapeXml(periodStart || issueDate)}</cbc:StartDate>
    <cbc:EndDate>${escapeXml(periodEnd || periodStart || issueDate)}</cbc:EndDate>
  </cac:InvoicePeriod>`
      : "";

  const orderRefXml = input.orderId
    ? `
  <cac:OrderReference>
    <cbc:ID>${escapeXml(input.orderId)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(input.orderDate || issueDate)}</cbc:IssueDate>
  </cac:OrderReference>`
    : "";

  const billingRefXml =
    isReturnType && input.returnInvoiceNumber
      ? `
  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${escapeXml(input.returnInvoiceNumber)}</cbc:ID>
      <cbc:IssueDate>${escapeXml(input.returnInvoiceDate || issueDate)}</cbc:IssueDate>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>`
      : "";

  const additionalDocRefs: string[] = [];
  if (isEArchive) {
    additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>ELEKTRONIK</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>GONDERIM_SEKLI</cbc:DocumentTypeCode>
    <cbc:DocumentType>ELEKTRONIK</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
  }
  if (isExportRegisteredType && input.exportRegisteredDiibNo) {
    additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.exportRegisteredDiibNo)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>DIIB</cbc:DocumentTypeCode>
    <cbc:DocumentType>DAHILDE_ISLEME_IZIN_BELGESI</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
  }
  if (isSgkType) {
    if (input.sgkInvoiceType) {
      additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.sgkInvoiceType)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>SGK_TUR</cbc:DocumentTypeCode>
    <cbc:DocumentType>${escapeXml(input.sgkInvoiceType)}</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
    }
    if (input.sgkPartyCode) {
      additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.sgkPartyCode)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>SGK_MUKELLEF_KODU</cbc:DocumentTypeCode>
    <cbc:DocumentType>${escapeXml(input.sgkPartyName || "SGK_MUKELLEF")}</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
    }
    if (input.sgkDocumentNo) {
      additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.sgkDocumentNo)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>SGK_DOKUM_NO</cbc:DocumentTypeCode>
    <cbc:DocumentType>SGK_DOSYA_NO</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
    }
  }
  if (isKomisyoncuType && input.halKunyeNo) {
    additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.halKunyeNo)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>KUNYE</cbc:DocumentTypeCode>
    <cbc:DocumentType>HAL_KUNYE_NO</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
  }
  if (isChargingType) {
    if (input.chargingStationId) {
      additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.chargingStationId)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>SARJ_ISTASYON_NO</cbc:DocumentTypeCode>
    <cbc:DocumentType>SARJ_ISTASYONU</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
    }
    if (input.vehiclePlate) {
      additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.vehiclePlate)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>PLAKA</cbc:DocumentTypeCode>
    <cbc:DocumentType>ARAC_PLAKA</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
    }
  }
  if (isInvestmentIncentiveType && input.investmentIncentiveNo) {
    additionalDocRefs.push(`
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(input.investmentIncentiveNo)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(input.investmentIncentiveDate || issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>YATIRIM_TESVIK_BELGE_NO</cbc:DocumentTypeCode>
    <cbc:DocumentType>YATIRIM_TESVIK</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`);
  }

  const additionalDocRefsXml = additionalDocRefs.join("");

  const docWithholdingXml = activeTevkifat && roundedWithholdingTotal > 0
    ? `
  <cac:WithholdingTaxTotal>
    <cbc:TaxAmount currencyID="${escapeXml(currency)}">${roundedWithholdingTotal.toFixed(2)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${roundedKdvTotal.toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${roundedWithholdingTotal.toFixed(2)}</cbc:TaxAmount>
      <cbc:CalculationSequenceNumeric>1</cbc:CalculationSequenceNumeric>
      <cbc:Percent>${activeTevkifat.percent}</cbc:Percent>
      <cac:TaxCategory>
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(input.withholdingReason || activeTevkifat.name)}</cbc:Name>
          <cbc:TaxTypeCode>${escapeXml(activeTevkifat.code)}</cbc:TaxTypeCode>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:WithholdingTaxTotal>`
    : "";

  const supplierWebsiteXml = String(input.supplier.website || "").trim()
    ? `
      <cbc:WebsiteURI>${escapeXml(String(input.supplier.website).trim())}</cbc:WebsiteURI>`
    : "";

  const supplierContactParts: string[] = [];
  if (String(input.supplier.phone || "").trim()) {
    supplierContactParts.push(`        <cbc:Telephone>${escapeXml(String(input.supplier.phone).trim())}</cbc:Telephone>`);
  }
  if (String(input.supplier.email || "").trim()) {
    supplierContactParts.push(`        <cbc:ElectronicMail>${escapeXml(String(input.supplier.email).trim())}</cbc:ElectronicMail>`);
  }
  const supplierContactXml = supplierContactParts.length > 0
    ? `
      <cac:Contact>
${supplierContactParts.join("\n")}
      </cac:Contact>`
    : "";

  const customerTaxOfficeTrim = String(input.customer.taxOffice || "").trim();
  const customerTaxSchemeXml = customerTaxOfficeTrim
    ? `
      <cac:PartyTaxScheme>
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(customerTaxOfficeTrim)}</cbc:Name>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>`
    : "";

  const customerContactParts: string[] = [];
  if (String(input.customer.phone || "").trim()) {
    customerContactParts.push(`        <cbc:Telephone>${escapeXml(String(input.customer.phone).trim())}</cbc:Telephone>`);
  }
  if (String(input.customer.email || "").trim()) {
    customerContactParts.push(`        <cbc:ElectronicMail>${escapeXml(String(input.customer.email).trim())}</cbc:ElectronicMail>`);
  }
  const customerContactXml = customerContactParts.length > 0
    ? `
      <cac:Contact>
${customerContactParts.join("\n")}
      </cac:Contact>`
    : "";

  const supplierPersonXml = supplierScheme === "TCKN"
    ? (() => {
        const { firstName, familyName } = splitFullName(input.supplier.name);
        return `
      <cac:Person>
        <cbc:FirstName>${escapeXml(firstName)}</cbc:FirstName>
        <cbc:FamilyName>${escapeXml(familyName)}</cbc:FamilyName>
      </cac:Person>`;
      })()
    : "";

  const customerPersonXml = customerScheme === "TCKN"
    ? (() => {
        const { firstName, familyName } = splitFullName(input.customer.name);
        return `
      <cac:Person>
        <cbc:FirstName>${escapeXml(firstName)}</cbc:FirstName>
        <cbc:FamilyName>${escapeXml(familyName)}</cbc:FamilyName>
      </cac:Person>`;
      })()
    : "";

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
         xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"
         xmlns:ds="http://www.w3.org/2000/09/xmldsig#"
         xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2 UBL-Invoice-2.1.xsd">
  <ext:UBLExtensions>
    <ext:UBLExtension>
      <ext:ExtensionContent>
        <n4:auto-generated_for_wildcard xmlns:n4="http://www.altova.com/samplexml/other-namespace"/>
      </ext:ExtensionContent>
    </ext:UBLExtension>
  </ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>${escapeXml(profileId)}</cbc:ProfileID>
  <cbc:ID>${escapeXml(documentId)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${escapeXml(uuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(issueTime)}</cbc:IssueTime>
  <cbc:InvoiceTypeCode>${escapeXml(invoiceTypeCode)}</cbc:InvoiceTypeCode>
${notesXml}
  <cbc:DocumentCurrencyCode>${escapeXml(currency)}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${rawLines.length}</cbc:LineCountNumeric>${invoicePeriodXml}${orderRefXml}${billingRefXml}${additionalDocRefsXml}
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${escapeXml(supplierVkn)}</cbc:ID>
    <cac:SignatoryParty>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${supplierScheme}">${escapeXml(supplierVkn)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(input.supplier.address || "Merkez")}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(input.supplier.district || "Merkez")}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(input.supplier.city || "İstanbul")}</cbc:CityName>
        <cac:Country>
          <cbc:Name>${escapeXml(input.supplier.country || "Türkiye")}</cbc:Name>
        </cac:Country>
      </cac:PostalAddress>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment>
      <cac:ExternalReference>
        <cbc:URI>#Signature_${escapeXml(documentId || uuid)}</cbc:URI>
      </cac:ExternalReference>
    </cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:AccountingSupplierParty>
    <cac:Party>${supplierWebsiteXml}
      <cac:PartyIdentification>
        <cbc:ID schemeID="${supplierScheme}">${escapeXml(supplierVkn)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>${escapeXml(input.supplier.name || "Firma")}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(input.supplier.address || "Merkez")}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(input.supplier.district || "Merkez")}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(input.supplier.city || "İstanbul")}</cbc:CityName>
        <cac:Country>
          <cbc:Name>${escapeXml(input.supplier.country || "Türkiye")}</cbc:Name>
        </cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(input.supplier.taxOffice || "Vergi Dairesi")}</cbc:Name>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>${supplierContactXml}${supplierPersonXml}
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${customerScheme}">${escapeXml(customerVkn)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyName>
        <cbc:Name>${escapeXml(input.customer.name || "Müşteri")}</cbc:Name>
      </cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(input.customer.address || "Merkez")}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(input.customer.district || "Merkez")}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(input.customer.city || "İstanbul")}</cbc:CityName>
        <cac:Country>
          <cbc:Name>${escapeXml(input.customer.country || "Türkiye")}</cbc:Name>
        </cac:Country>
      </cac:PostalAddress>${customerTaxSchemeXml}${customerContactXml}${customerPersonXml}
    </cac:Party>
  </cac:AccountingCustomerParty>${exchangeRateXml}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${escapeXml(currency)}">${roundedTaxTotal.toFixed(2)}</cbc:TaxAmount>
${taxSubtotalsXml}
  </cac:TaxTotal>${docWithholdingXml}
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${(roundedSubTotal + roundedDiscount).toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${escapeXml(currency)}">${roundedSubTotal.toFixed(2)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${escapeXml(currency)}">${taxInclusiveAmount.toFixed(2)}</cbc:TaxInclusiveAmount>
    <cbc:AllowanceTotalAmount currencyID="${escapeXml(currency)}">${roundedDiscount.toFixed(2)}</cbc:AllowanceTotalAmount>
    <cbc:PayableAmount currencyID="${escapeXml(currency)}">${payableAmount.toFixed(2)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lineXmlParts.join("\n")}
</Invoice>`;

  return {
    xml,
    uuid,
    documentId,
    issueDate,
    invoiceTypeCode,
    currency,
    exchangeRate,
    subTotal: roundedSubTotal,
    taxTotal: roundedTaxTotal,
    payableAmount,
  };
}

const soapXmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
});

function extractSoapFault(parsed: any, rawText: string, httpStatus: number): string | null {
  const fault = parsed?.Envelope?.Body?.Fault;
  if (fault) {
    const reasonText =
      fault?.Reason?.Text?.["#text"] ||
      fault?.Reason?.Text ||
      fault?.faultstring?.["#text"] ||
      fault?.faultstring ||
      fault?.Detail ||
      "SOAP Hatası";
    return typeof reasonText === "string" ? reasonText : JSON.stringify(reasonText);
  }
  if (httpStatus >= 400) {
    const clean = rawText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    return clean || `HTTP ${httpStatus} hatası`;
  }
  return null;
}

export async function callKolaySoap(
  service: keyof typeof KOLAY_ENDPOINTS,
  methodName: string,
  innerBodyXml: string,
  creds: KolayCredentials,
  timeoutMs = 25000
): Promise<{ ok: boolean; status: number; rawXml: string; body: any; fault?: string }> {
  const endpoint = KOLAY_ENDPOINTS[service];
  const namespace = KOLAY_NAMESPACES[service];

  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tns="${namespace}">
  <soap:Header/>
  <soap:Body>
    <tns:${methodName}>${innerBodyXml}</tns:${methodName}>
  </soap:Body>
</soap:Envelope>`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/soap+xml;charset=UTF-8",
      Username: creds.username || "",
      Password: creds.password || "",
    };
    if (creds.apiKey) {
      headers["ApiKey"] = creds.apiKey;
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: envelope,
      signal: controller.signal,
    });

    const rawXml = await response.text();
    let parsed: any = null;
    try {
      parsed = soapXmlParser.parse(rawXml);
    } catch {
      parsed = null;
    }

    const fault = extractSoapFault(parsed, rawXml, response.status);
    if (fault) {
      return { ok: false, status: response.status, rawXml, body: parsed?.Envelope?.Body, fault };
    }

    const responseNode =
      parsed?.Envelope?.Body?.[`${methodName}Response`] ||
      parsed?.Envelope?.Body ||
      null;

    return {
      ok: true,
      status: response.status,
      rawXml,
      body: responseNode,
    };
  } catch (err: any) {
    const isAbort = err?.name === "AbortError";
    return {
      ok: false,
      status: 504,
      rawXml: "",
      body: null,
      fault: isAbort
        ? "Esila Efatura servisi yanıt vermedi (zaman aşımı)."
        : `Servise bağlanılamadı: ${err?.message || String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function decodeBase64DocumentContent(base64Content?: string): {
  rawBuffer?: Buffer;
  xmlText?: string;
  isZip: boolean;
  isPdf: boolean;
} {
  if (!base64Content || typeof base64Content !== "string") {
    return { isZip: false, isPdf: false };
  }
  const cleanB64 = base64Content.replace(/\s+/g, "");
  const buf = Buffer.from(cleanB64, "base64");
  if (buf.length === 0) return { isZip: false, isPdf: false };

  // PDF signature: %PDF
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return { rawBuffer: buf, isZip: false, isPdf: true };
  }

  // ZIP signature: PK\x03\x04
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    try {
      // Extract first file from ZIP local file header
      const compressionMethod = buf.readUInt16LE(8);
      const compressedSize = buf.readUInt32LE(18);
      const fileNameLength = buf.readUInt16LE(26);
      const extraLength = buf.readUInt16LE(28);
      const dataStart = 30 + fileNameLength + extraLength;
      if (dataStart < buf.length) {
        const sliceEnd = compressedSize > 0 ? Math.min(buf.length, dataStart + compressedSize) : buf.length;
        const payload = buf.subarray(dataStart, sliceEnd);
        if (compressionMethod === 0) {
          return { rawBuffer: buf, xmlText: payload.toString("utf-8"), isZip: true, isPdf: false };
        }
        if (compressionMethod === 8) {
          const inflated = zlib.inflateRawSync(payload, { maxOutputLength: 20 * 1024 * 1024 });
          return { rawBuffer: buf, xmlText: inflated.toString("utf-8"), isZip: true, isPdf: false };
        }
      }
    } catch {
      // ignore unzip failure and fall back
    }
    return { rawBuffer: buf, isZip: true, isPdf: false };
  }

  // GZIP signature: 0x1f 0x8b
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      const gunzipped = zlib.gunzipSync(buf, { maxOutputLength: 20 * 1024 * 1024 });
      return { rawBuffer: buf, xmlText: gunzipped.toString("utf-8"), isZip: true, isPdf: false };
    } catch {
      // ignore
    }
  }

  return { rawBuffer: buf, xmlText: buf.toString("utf-8"), isZip: false, isPdf: false };
}

export function isKolaySuccessCode(code: unknown, explanation?: unknown, cause?: unknown): boolean {
  const clean = String(code ?? "").trim().toUpperCase();
  if (/^0+$/.test(clean) || clean === "200" || clean === "OK" || clean === "SUCCESS") {
    return true;
  }
  const causeText = String(cause ?? "").trim();
  const expLower = String(explanation ?? "").trim().toLowerCase();
  if (
    !causeText &&
    expLower &&
    !expLower.includes("hata") &&
    !expLower.includes("başarısız") &&
    !expLower.includes("basarisiz") &&
    (expLower.includes("başarıyla alındı") ||
      expLower.includes("basariyla alindi") ||
      expLower.includes("başarıyla gönderildi") ||
      expLower.includes("basariyla gonderildi") ||
      expLower.includes("başarıyla kaydedildi") ||
      expLower.includes("başarıyla iptal edildi") ||
      expLower.includes("başarıyla tamamlandı"))
  ) {
    return true;
  }
  return false;
}

export function mapGibStatusCode(
  stateCode?: string | number,
  stateExplanation?: string,
  cancelled?: string,
  responseCode?: string
): "Taslak" | "Gönderildi" | "Bekliyor" | "Onaylandı" | "Reddedildi" | "Hatalı" {
  const codeStr = String(stateCode || "").trim();
  const expLower = String(stateExplanation || "").toLowerCase();
  const cancelLower = String(cancelled || "").toLowerCase();
  const respUpper = String(responseCode || "").toUpperCase();

  if (cancelLower === "iptal" || cancelLower === "true" || cancelLower === "1" || cancelLower === "yes") {
    return "Reddedildi";
  }
  if (respUpper === "RED" || respUpper === "REJECTED") {
    return "Reddedildi";
  }
  if (
    codeStr === "1300" ||
    /^0+$/.test(codeStr) ||
    respUpper === "KABUL" ||
    expLower.includes("başarıyla tamamlandı") ||
    expLower.includes("basariyla tamamlandi") ||
    expLower.includes("onaylandı") ||
    expLower.includes("raporlandı")
  ) {
    return "Onaylandı";
  }
  if (
    codeStr.startsWith("11") && codeStr !== "1100" && codeStr !== "1110" && codeStr !== "1120" && codeStr !== "1130"
  ) {
    return "Hatalı";
  }
  if (
    expLower.includes("hata") ||
    expLower.includes("geçersiz") ||
    expLower.includes("gecersiz") ||
    expLower.includes("şema") ||
    expLower.includes("schematron")
  ) {
    return "Hatalı";
  }
  if (codeStr === "1000" || codeStr === "1100" || codeStr === "1200" || codeStr === "1210" || codeStr === "1220") {
    return "Bekliyor";
  }
  return "Gönderildi";
}

function normalizeUrnAlias(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  return value;
}

function classifyAliasRole(alias: string, typeHint?: string): "GB" | "PK" | "UNKNOWN" {
  const hint = String(typeHint || "").trim().toUpperCase();
  const lower = alias.toLowerCase();
  if (hint === "GB" || hint.includes("GONDERICI") || hint.includes("GÖNDERİCİ") || hint.includes("SENDER")) {
    return "GB";
  }
  if (hint === "PK" || hint.includes("POSTA") || hint.includes("ALICI") || hint.includes("RECEIVER")) {
    return "PK";
  }
  if (lower.includes("defaultgb") || lower.includes(":gb") || lower.includes("_gb") || lower.includes("-gb") || /urn:mail:[^@]*gb@/i.test(lower)) {
    return "GB";
  }
  if (lower.includes("defaultpk") || lower.includes(":pk") || lower.includes("_pk") || lower.includes("-pk") || /urn:mail:[^@]*pk@/i.test(lower)) {
    return "PK";
  }
  return "UNKNOWN";
}

function pickPreferredAlias(aliases: string[], kind: "GB" | "PK"): string {
  if (!aliases.length) return "";
  const preferredToken = kind === "GB" ? "defaultgb" : "defaultpk";
  const exactPreferred = aliases.find((a) => a.toLowerCase().includes(preferredToken));
  return exactPreferred || aliases[0];
}

function extractAliasesFromUserQueryResponse(res: any): Array<{ alias: string; title?: string; type?: string; vkn?: string }> {
  const ret = res?.body?.return;
  if (!ret) return [];
  const items = toArray(ret.users || ret.user || ret.aliases || ret);
  const out: Array<{ alias: string; title?: string; type?: string; vkn?: string }> = [];
  for (const item of items) {
    if (typeof item === "string") {
      const cleaned = normalizeUrnAlias(item);
      if (cleaned.includes("urn:") || cleaned.includes("@")) {
        out.push({ alias: cleaned });
      }
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const alias = normalizeUrnAlias(item.etiket || item.alias || item.identifier || item.urn);
    if (!alias) continue;
    out.push({
      alias,
      title: item.unvan_ad ? String(item.unvan_ad) : (item.title ? String(item.title) : undefined),
      type: item.etiketKayitTuru ? String(item.etiketKayitTuru) : (item.tip ? String(item.tip) : undefined),
      vkn: item.vkn_tckn ? String(item.vkn_tckn).replace(/\D/g, "") : undefined,
    });
  }
  return out;
}

function extractAliasesFromUserAddressInfo(res: any): {
  gbList: string[];
  pkList: string[];
  vkn?: string;
} {
  const retList = toArray(res?.body?.return);
  const gbSet = new Set<string>();
  const pkSet = new Set<string>();
  let vkn: string | undefined;

  for (const item of retList) {
    if (!item || typeof item !== "object") continue;
    if (!vkn && item.vkn_tckn) {
      vkn = String(item.vkn_tckn).replace(/\D/g, "");
    }
    // Official KolayEntegrasyon InvoiceWS UserAddresInfo fields: gbList & pkList
    const rawGb = toArray(item.gbList || item.senderboxAliases || item.gbAliases);
    for (const entry of rawGb) {
      const a = normalizeUrnAlias(typeof entry === "string" ? entry : entry?.alias || entry?.etiket);
      if (a) gbSet.add(a);
    }
    const rawPk = toArray(item.pkList || item.receiverboxAliases || item.pkAliases || item.aliases);
    for (const entry of rawPk) {
      const a = normalizeUrnAlias(typeof entry === "string" ? entry : entry?.alias || entry?.etiket);
      if (a) pkSet.add(a);
    }
  }

  return {
    gbList: Array.from(gbSet),
    pkList: Array.from(pkSet),
    vkn,
  };
}

export async function fetchOwnAliasesFromKolay(creds: KolayCredentials, vkn?: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const hasValidVkn = cleanVkn.length === 10 || cleanVkn.length === 11;

  const calls: Array<Promise<{ ok: boolean; status: number; rawXml: string; body: any; fault?: string }>> = [
    callKolaySoap("invoice", "getCustomerGBList", "", creds),
    callKolaySoap("invoice", "getCustomerPKList", "", creds),
  ];

  if (hasValidVkn) {
    calls.push(
      callKolaySoap("invoice", "getUserAliases", `<vknTcknList>${escapeXml(cleanVkn)}</vknTcknList>`, creds),
      callKolaySoap("query", "GetPKList", `<vknTckn>${escapeXml(cleanVkn)}</vknTckn>`, creds)
    );
  }

  const results = await Promise.all(calls);
  const [gbRes, pkRes, userAliasRes, queryPkRes] = results;

  const anyOk = results.some((r) => r && r.ok);
  if (!anyOk) {
    return {
      success: false,
      gbAliases: [] as string[],
      pkAliases: [] as string[],
      defaultGbAlias: "",
      defaultPkAlias: "",
      error: gbRes?.fault || pkRes?.fault || userAliasRes?.fault || queryPkRes?.fault || "GB / PK etiketleri web servisten çekilemedi.",
    };
  }

  const gbSet = new Set<string>();
  const pkSet = new Set<string>();

  // 1. Direct customer GB list from InvoiceWS.getCustomerGBList
  if (gbRes?.ok) {
    for (const item of extractAliasesFromUserQueryResponse(gbRes)) {
      if (!hasValidVkn || !item.vkn || item.vkn === cleanVkn) {
        gbSet.add(item.alias);
      }
    }
    if (gbSet.size === 0) {
      for (const item of extractAliasesFromUserQueryResponse(gbRes)) {
        gbSet.add(item.alias);
      }
    }
  }

  // 2. Direct customer PK list from InvoiceWS.getCustomerPKList
  if (pkRes?.ok) {
    for (const item of extractAliasesFromUserQueryResponse(pkRes)) {
      if (!hasValidVkn || !item.vkn || item.vkn === cleanVkn) {
        pkSet.add(item.alias);
      }
    }
    if (pkSet.size === 0) {
      for (const item of extractAliasesFromUserQueryResponse(pkRes)) {
        pkSet.add(item.alias);
      }
    }
  }

  // 3. InvoiceWS.getUserAliases(vknTcknList) -> UserAddresInfo { gbList, pkList }
  if (userAliasRes?.ok) {
    const addrInfo = extractAliasesFromUserAddressInfo(userAliasRes);
    addrInfo.gbList.forEach((a) => gbSet.add(a));
    addrInfo.pkList.forEach((a) => pkSet.add(a));
  }

  // 4. QueryDocumentWS.GetPKList(vknTckn)
  if (queryPkRes?.ok) {
    for (const item of extractAliasesFromUserQueryResponse(queryPkRes)) {
      const role = classifyAliasRole(item.alias, item.type);
      if (role === "GB") gbSet.add(item.alias);
      else pkSet.add(item.alias);
    }
  }

  const gbAliases = Array.from(gbSet);
  const pkAliases = Array.from(pkSet);

  return {
    success: true,
    gbAliases,
    pkAliases,
    defaultGbAlias: pickPreferredAlias(gbAliases, "GB"),
    defaultPkAlias: pickPreferredAlias(pkAliases, "PK"),
  };
}

export interface KolayPrefixItem {
  prefix: string; // 3-char series code (e.g. "EAR", "ESL")
  rawKey: string; // raw key returned by webservice (e.g. "EAR" or "EAR2026")
  channel: "E-Fatura" | "E-Arşiv";
  active: boolean;
  lastInvoiceId?: string;
  lastInvoiceDate?: string;
  nextSequence?: number;
}

function parseRawPrefixDocs(
  res: any,
  defaultChannel: "E-Fatura" | "E-Arşiv"
): KolayPrefixItem[] {
  const ret = res?.body?.return;
  if (!ret) return [];
  const rawList = toArray(ret.documents || ret.prefixList || ret.prefixCodeList || ret);
  const items: KolayPrefixItem[] = [];
  const seen = new Set<string>();

  for (const entry of rawList) {
    if (!entry) continue;
    let rawKey = "";
    let typeHint = "";
    let active = true;

    if (typeof entry === "string") {
      rawKey = entry.trim();
    } else if (typeof entry === "object") {
      // Official KolayEntegrasyon DocumentQueryResponse -> ResponseDocument uses document_id (or prefixKey/prefix/code)
      rawKey = String(
        entry.document_id ||
          entry.prefixKey ||
          entry.prefix ||
          entry.code ||
          entry.reserved1 ||
          ""
      ).trim();
      typeHint = String(
        entry.prefixType ||
          entry.document_type_code ||
          entry.document_profile ||
          entry.reserved2 ||
          entry.state_explanation ||
          ""
      ).trim();

      const activeRaw = entry.active ?? entry.isOk ?? entry.state_code ?? entry.reserved3 ?? entry.cancelled;
      if (activeRaw !== undefined && activeRaw !== null && activeRaw !== "") {
        const s = String(activeRaw).trim().toLowerCase();
        if (s === "false" || s === "0" || s === "pasif" || s === "passive" || s === "iptal") {
          active = false;
        }
      }
      if (String(entry.cancelled || "").trim().toLowerCase() === "true") {
        active = false;
      }
    }

    if (!rawKey) continue;
    const cleaned = rawKey.toUpperCase().replace(/[^A-Z0-9]/g, "");
    // Valid GİB series prefix is 3 alphanumeric chars (e.g. "EAR") or 3 chars + 4-digit year (e.g. "EAR2026")
    if (cleaned.length < 3) continue;
    const prefix3 = cleaned.slice(0, 3);
    if (!/^[A-Z0-9]{3}$/.test(prefix3)) continue;

    let channel: "E-Fatura" | "E-Arşiv" = defaultChannel;
    const upperHint = typeHint.toUpperCase();
    if (upperHint.includes("EARSIV") || upperHint.includes("E-ARSIV") || upperHint.includes("ARSIV")) {
      channel = "E-Arşiv";
    } else if (upperHint.includes("EFATURA") || upperHint === "PREFIXCODE") {
      channel = "E-Fatura";
    } else if (
      upperHint.includes("DESPATCH") ||
      upperHint.includes("VOUCHER") ||
      upperHint.includes("RECEIPT") ||
      upperHint.includes("EXCHANGE") ||
      upperHint.includes("EXPENSE") ||
      upperHint.includes("SIGORTA")
    ) {
      // Skip non-invoice prefixes (e-İrsaliye, e-SMM, e-MM, etc.)
      continue;
    }

    const dedupeKey = `${channel}|${prefix3}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      prefix: prefix3,
      rawKey: cleaned,
      channel,
      active,
    });
  }

  // Active prefixes first
  items.sort((a, b) => Number(b.active) - Number(a.active));
  return items;
}

function extractSequenceFromInvoiceId(invoiceId?: string): number | undefined {
  const clean = String(invoiceId || "").trim().toUpperCase();
  const match = clean.match(/^[A-Z0-9]{3}\d{4}(\d{1,9})$/);
  if (!match) return undefined;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) ? num : undefined;
}

export async function fetchPrefixesFromKolay(creds: KolayCredentials, vkn?: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const hasValidVkn = cleanVkn.length === 10 || cleanVkn.length === 11;

  const [invPrefixRes, earPrefixRes] = await Promise.all([
    callKolaySoap("invoice", "getPrefixList", "", creds),
    callKolaySoap("earchive", "getPrefixList", "", creds),
  ]);

  if (!invPrefixRes.ok && !earPrefixRes.ok) {
    return {
      success: false,
      efaturaPrefixes: [] as KolayPrefixItem[],
      earsivPrefixes: [] as KolayPrefixItem[],
      defaultEfaturaPrefix: "",
      defaultEarsivPrefix: "",
      defaultEfaturaNextSeq: undefined as number | undefined,
      defaultEarsivNextSeq: undefined as number | undefined,
      prefixes: [] as string[],
      error: invPrefixRes.fault || earPrefixRes.fault || "Fatura seri ön ekleri web servisten çekilemedi.",
    };
  }

  const parsedInv = invPrefixRes.ok ? parseRawPrefixDocs(invPrefixRes, "E-Fatura") : [];
  const parsedEar = earPrefixRes.ok ? parseRawPrefixDocs(earPrefixRes, "E-Arşiv") : [];

  const efMap = new Map<string, KolayPrefixItem>();
  const eaMap = new Map<string, KolayPrefixItem>();

  for (const item of [...parsedInv, ...parsedEar]) {
    const targetMap = item.channel === "E-Arşiv" ? eaMap : efMap;
    if (!targetMap.has(item.prefix) || (item.active && !targetMap.get(item.prefix)?.active)) {
      targetMap.set(item.prefix, item);
    }
  }

  const efaturaPrefixes = Array.from(efMap.values()).sort((a, b) => Number(b.active) - Number(a.active));
  const earsivPrefixes = Array.from(eaMap.values()).sort((a, b) => Number(b.active) - Number(a.active));

  // Optionally enrich top prefixes with GetLastInvoiceIdAndDate when VKN is available
  if (hasValidVkn) {
    const yearStr = String(new Date().getFullYear());
    const buildPrefixQueryArgs = (list: KolayPrefixItem[]) =>
      list
        .slice(0, 10)
        .map((p) => `<documentIdPrefix>${escapeXml(`${p.prefix}${yearStr}`)}</documentIdPrefix>`)
        .join("");

    const lastCalls: Array<Promise<void>> = [];

    if (efaturaPrefixes.length > 0) {
      lastCalls.push(
        callKolaySoap(
          "query",
          "GetLastInvoiceIdAndDate",
          `<source_id>${escapeXml(cleanVkn)}</source_id>${buildPrefixQueryArgs(efaturaPrefixes)}`,
          creds,
          12000
        )
          .then((r) => {
            if (!r.ok) return;
            const docs = toArray(r.body?.return?.documents);
            for (const d of docs) {
              const docId = String(d?.document_id || "").trim().toUpperCase();
              const docDate = String(d?.document_issue_date || d?.system_creation_time || "").slice(0, 10);
              if (docId.length >= 3) {
                const matchItem = efaturaPrefixes.find((p) => p.prefix === docId.slice(0, 3));
                if (matchItem) {
                  matchItem.lastInvoiceId = docId;
                  if (docDate) matchItem.lastInvoiceDate = docDate;
                  const seq = extractSequenceFromInvoiceId(docId);
                  if (seq !== undefined) matchItem.nextSequence = seq + 1;
                }
              }
            }
          })
          .catch(() => {})
      );
    }

    if (earsivPrefixes.length > 0) {
      lastCalls.push(
        callKolaySoap(
          "earchive",
          "GetLastInvoiceIdAndDate",
          `<source_id>${escapeXml(cleanVkn)}</source_id>${buildPrefixQueryArgs(earsivPrefixes)}`,
          creds,
          12000
        )
          .then((r) => {
            if (!r.ok) return;
            const docs = toArray(r.body?.return?.documents);
            for (const d of docs) {
              const docId = String(d?.document_id || "").trim().toUpperCase();
              const docDate = String(d?.document_issue_date || d?.system_creation_time || "").slice(0, 10);
              if (docId.length >= 3) {
                const matchItem = earsivPrefixes.find((p) => p.prefix === docId.slice(0, 3));
                if (matchItem) {
                  matchItem.lastInvoiceId = docId;
                  if (docDate) matchItem.lastInvoiceDate = docDate;
                  const seq = extractSequenceFromInvoiceId(docId);
                  if (seq !== undefined) matchItem.nextSequence = seq + 1;
                }
              }
            }
          })
          .catch(() => {})
      );
    }

    if (lastCalls.length > 0) {
      await Promise.all(lastCalls);
    }
  }

  const defaultEf = efaturaPrefixes.find((p) => p.active) || efaturaPrefixes[0];
  const defaultEa = earsivPrefixes.find((p) => p.active) || earsivPrefixes[0];

  return {
    success: true,
    efaturaPrefixes,
    earsivPrefixes,
    defaultEfaturaPrefix: defaultEf?.prefix || "",
    defaultEarsivPrefix: defaultEa?.prefix || "",
    defaultEfaturaNextSeq: defaultEf?.nextSequence,
    defaultEarsivNextSeq: defaultEa?.nextSequence,
    prefixes: Array.from(
      new Set([
        ...efaturaPrefixes.map((p) => p.prefix),
        ...earsivPrefixes.map((p) => p.prefix),
      ])
    ),
  };
}

export async function testKolayConnection(creds: KolayCredentials, vkn: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const [creditRes, ownAliases, prefixData] = await Promise.all([
    callKolaySoap("invoice", "getCustomerCreditCount", `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
    fetchOwnAliasesFromKolay(creds, cleanVkn),
    fetchPrefixesFromKolay(creds, cleanVkn),
  ]);

  if (!creditRes.ok) {
    return {
      success: false,
      error: creditRes.fault || "Esila Efatura bağlantısı kurulamadı.",
    };
  }

  const creditReturn = creditRes.body?.return || {};
  const code = String(creditReturn.code ?? "").trim();
  if (code && !isKolaySuccessCode(code, creditReturn.explanation)) {
    return {
      success: false,
      code,
      error: creditReturn.explanation || "Yetkilendirme veya kontör sorgulama hatası.",
    };
  }

  return {
    success: true,
    code: code || "0",
    explanation: creditReturn.explanation || "Esila Efatura servisine başarıyla bağlanıldı.",
    totalCredit: Number(creditReturn.totalCredit) || 0,
    remainCredit: Number(creditReturn.remainCredit) || 0,
    gbAliases: ownAliases.gbAliases,
    pkAliases: ownAliases.pkAliases,
    defaultGbAlias: ownAliases.defaultGbAlias,
    defaultPkAlias: ownAliases.defaultPkAlias,
    prefixes: prefixData.prefixes,
    efaturaPrefixes: prefixData.efaturaPrefixes,
    earsivPrefixes: prefixData.earsivPrefixes,
    defaultEfaturaPrefix: prefixData.defaultEfaturaPrefix,
    defaultEarsivPrefix: prefixData.defaultEarsivPrefix,
    defaultEfaturaNextSeq: prefixData.defaultEfaturaNextSeq,
    defaultEarsivNextSeq: prefixData.defaultEarsivNextSeq,
  };
}

export async function checkTaxpayerOnKolay(creds: KolayCredentials, vknTckn: string) {
  const cleanVkn = String(vknTckn || "").replace(/\D/g, "");
  if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
    return {
      success: false,
      isEFaturaUser: false,
      aliases: [],
      pkAliases: [],
      gbAliases: [],
      defaultPkAlias: "",
      defaultGbAlias: "",
      error: "Geçerli 10 veya 11 haneli VKN/TCKN giriniz.",
    };
  }

  const [isUserRes, aliasRes, getPkRes, queryUserRes] = await Promise.all([
    callKolaySoap("earchive", "isEFaturaUser", `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
    callKolaySoap("invoice", "getUserAliases", `<vknTcknList>${escapeXml(cleanVkn)}</vknTcknList>`, creds),
    callKolaySoap("query", "GetPKList", `<vknTckn>${escapeXml(cleanVkn)}</vknTckn>`, creds),
    callKolaySoap("query", "QueryUsers", `<startdate></startdate><finishDate></finishDate><vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
  ]);

  if (!isUserRes.ok && !aliasRes.ok && !getPkRes.ok && !queryUserRes.ok) {
    return {
      success: false,
      isEFaturaUser: false,
      aliases: [],
      pkAliases: [],
      gbAliases: [],
      defaultPkAlias: "",
      defaultGbAlias: "",
      error: isUserRes.fault || aliasRes.fault || getPkRes.fault || queryUserRes.fault || "Mükellef sorgulanamadı.",
    };
  }

  const pkMap = new Map<string, { alias: string; title?: string; type: string }>();
  const gbMap = new Map<string, { alias: string; title?: string; type: string }>();
  let resolvedTitle = "";

  const addPk = (alias: string, title?: string, type = "PK") => {
    const clean = normalizeUrnAlias(alias);
    if (!clean) return;
    if (title && !resolvedTitle) resolvedTitle = title;
    if (!pkMap.has(clean)) {
      pkMap.set(clean, { alias: clean, title: title || resolvedTitle || undefined, type });
    } else if (title && !pkMap.get(clean)?.title) {
      pkMap.set(clean, { ...pkMap.get(clean)!, title });
    }
  };

  const addGb = (alias: string, title?: string, type = "GB") => {
    const clean = normalizeUrnAlias(alias);
    if (!clean) return;
    if (title && !resolvedTitle) resolvedTitle = title;
    if (!gbMap.has(clean)) {
      gbMap.set(clean, { alias: clean, title: title || resolvedTitle || undefined, type });
    } else if (title && !gbMap.get(clean)?.title) {
      gbMap.set(clean, { ...gbMap.get(clean)!, title });
    }
  };

  // 1. InvoiceWS.getUserAliases -> authoritative separated pkList & gbList
  if (aliasRes.ok) {
    const addr = extractAliasesFromUserAddressInfo(aliasRes);
    addr.pkList.forEach((a) => addPk(a, undefined, "PK"));
    addr.gbList.forEach((a) => addGb(a, undefined, "GB"));
  }

  // 2. QueryDocumentWS.GetPKList -> PK aliases + company title
  if (getPkRes.ok) {
    for (const u of extractAliasesFromUserQueryResponse(getPkRes)) {
      if (u.title && !resolvedTitle) resolvedTitle = u.title;
      const role = classifyAliasRole(u.alias, u.type);
      if (role === "GB") addGb(u.alias, u.title, u.type || "GB");
      else addPk(u.alias, u.title, u.type || "PK");
    }
  }

  // 3. QueryDocumentWS.QueryUsers -> title + PK/GB aliases
  if (queryUserRes.ok) {
    for (const u of extractAliasesFromUserQueryResponse(queryUserRes)) {
      if (u.title && !resolvedTitle) resolvedTitle = u.title;
      const role = classifyAliasRole(u.alias, u.type);
      if (role === "GB") addGb(u.alias, u.title, u.type || "GB");
      else addPk(u.alias, u.title, u.type || "PK");
    }
  }

  // Fill title onto any entries parsed before QueryUsers/GetPKList ran
  if (resolvedTitle) {
    for (const [k, v] of pkMap.entries()) {
      if (!v.title) pkMap.set(k, { ...v, title: resolvedTitle });
    }
    for (const [k, v] of gbMap.entries()) {
      if (!v.title) gbMap.set(k, { ...v, title: resolvedTitle });
    }
  }

  const pkEntries = Array.from(pkMap.values());
  const gbEntries = Array.from(gbMap.values());
  const pkAliasStrings = pkEntries.map((e) => e.alias);
  const gbAliasStrings = gbEntries.map((e) => e.alias);

  // `aliases` stays backward-compatible for receiver PK dropdowns (PK aliases first)
  const aliases = pkEntries.length > 0 ? pkEntries : gbEntries;
  const defaultPkAlias = pickPreferredAlias(pkAliasStrings, "PK") || gbAliasStrings[0] || "";
  const defaultGbAlias = pickPreferredAlias(gbAliasStrings, "GB");

  const isUserRaw = String(isUserRes?.body?.return ?? "").toLowerCase();
  const isEFaturaUser = isUserRaw === "true" || isUserRaw === "1" || pkEntries.length > 0 || gbEntries.length > 0;

  return {
    success: true,
    vknTckn: cleanVkn,
    isEFaturaUser,
    recommendedChannel: isEFaturaUser ? ("E-Fatura" as const) : ("E-Arşiv" as const),
    defaultPkAlias,
    defaultGbAlias,
    title: resolvedTitle,
    aliases,
    pkAliases: pkAliasStrings,
    gbAliases: gbAliasStrings,
  };
}

function normalizeKolayDocumentNoPrefix(
  rawPrefix: string | undefined,
  documentDate: string | undefined,
  isEArchive: boolean
): { prefix3: string; prefixWithYear: string } {
  const fallback3 = isEArchive ? "EAR" : "ESL";
  const trMap: Record<string, string> = {
    ç: "C", Ç: "C", ğ: "G", Ğ: "G", ı: "I", İ: "I",
    ö: "O", Ö: "O", ş: "S", Ş: "S", ü: "U", Ü: "U",
  };
  const transliterated = String(rawPrefix || "")
    .trim()
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => trMap[ch] || ch)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  const yearMatch = String(documentDate || "").match(/^(\d{4})/);
  const invoiceYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());

  let prefix3 = transliterated.slice(0, 3);
  if (prefix3.length < 3) {
    prefix3 = (prefix3 + fallback3).slice(0, 3);
  }

  return {
    prefix3,
    prefixWithYear: `${prefix3}${invoiceYear}`,
  };
}

const UBL_EXTENSION_PLACEHOLDER =
  '<n4:auto-generated_for_wildcard xmlns:n4="http://www.altova.com/samplexml/other-namespace"/>';

function ensureUblTrExtensions(xml: string, isEArchive = false, issueDate?: string): string {
  let out = String(xml || "");
  if (!out || !/<Invoice[\s>]/i.test(out)) {
    return out;
  }
  if (!/UBLExtensions/i.test(out)) {
    out = out.replace(/<Invoice(\s[^>]*)?>/i, (openTag) => {
      let updatedOpenTag = openTag;
      if (!/xmlns:ext\s*=/i.test(updatedOpenTag)) {
        updatedOpenTag = updatedOpenTag.replace(
          />$/,
          ' xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">'
        );
      }
      return `${updatedOpenTag}\n  <ext:UBLExtensions>\n    <ext:UBLExtension>\n      <ext:ExtensionContent>\n        ${UBL_EXTENSION_PLACEHOLDER}\n      </ext:ExtensionContent>\n    </ext:UBLExtension>\n  </ext:UBLExtensions>`;
    });
  } else {
    // If an existing XML has an empty ExtensionContent tag, populate the required ##other wildcard element
    out = out.replace(
      /<([a-zA-Z0-9_-]+:)?ExtensionContent\s*\/>/g,
      (_m, pfx) => `<${pfx || "ext:"}ExtensionContent>${UBL_EXTENSION_PLACEHOLDER}</${pfx || "ext:"}ExtensionContent>`
    );
    out = out.replace(
      /<([a-zA-Z0-9_-]+:)?ExtensionContent(\s[^>]*)?>\s*<\/([a-zA-Z0-9_-]+:)?ExtensionContent>/g,
      (_m, pfx, attrs, closePfx) =>
        `<${pfx || "ext:"}ExtensionContent${attrs || ""}>${UBL_EXTENSION_PLACEHOLDER}</${closePfx || pfx || "ext:"}ExtensionContent>`
    );
  }

  // GİB E-Arşiv Schematron: EARSIVFATURA MUST have GONDERIM_SEKLI = ELEKTRONIK
  const looksLikeEArchive = isEArchive || /<cbc:ProfileID>\s*EARSIVFATURA\s*<\/cbc:ProfileID>/i.test(out);
  if (looksLikeEArchive) {
    // Upgrade legacy SendingType to GONDERIM_SEKLI
    out = out.replace(
      /<cbc:DocumentTypeCode>\s*SendingType\s*<\/cbc:DocumentTypeCode>/gi,
      "<cbc:DocumentTypeCode>GONDERIM_SEKLI</cbc:DocumentTypeCode>"
    );
    // Ensure GONDERIM_SEKLI always uses ELEKTRONIK for webservice invoices
    out = out.replace(
      /(<cbc:DocumentTypeCode>\s*GONDERIM_SEKLI\s*<\/cbc:DocumentTypeCode>\s*<cbc:DocumentType>)[^<]*(<\/cbc:DocumentType>)/gi,
      "$1ELEKTRONIK$2"
    );
    if (!/<cbc:DocumentTypeCode>\s*GONDERIM_SEKLI\s*<\/cbc:DocumentTypeCode>/i.test(out)) {
      const safeDate =
        (issueDate && /^\d{4}-\d{2}-\d{2}/.test(issueDate) ? issueDate.slice(0, 10) : "") ||
        (out.match(/<cbc:IssueDate>\s*(\d{4}-\d{2}-\d{2})\s*<\/cbc:IssueDate>/i)?.[1]) ||
        new Date().toISOString().slice(0, 10);
      const refXml = `  <cac:AdditionalDocumentReference>\n    <cbc:ID>ELEKTRONIK</cbc:ID>\n    <cbc:IssueDate>${escapeXml(safeDate)}</cbc:IssueDate>\n    <cbc:DocumentTypeCode>GONDERIM_SEKLI</cbc:DocumentTypeCode>\n    <cbc:DocumentType>ELEKTRONIK</cbc:DocumentType>\n  </cac:AdditionalDocumentReference>\n`;
      if (/<cac:Signature[\s>]/i.test(out)) {
        out = out.replace(/(\s*<cac:Signature[\s>])/i, `\n${refXml}$1`);
      } else if (/<cac:AccountingSupplierParty[\s>]/i.test(out)) {
        out = out.replace(/(\s*<cac:AccountingSupplierParty[\s>])/i, `\n${refXml}$1`);
      }
    }
  }

  // GİB UBL-TR Schematron: Vergi miktarı 0 olan 0015 KDV için TaxExemptionReasonCode & TaxExemptionReason zorunludur
  out = out.replace(/<cac:TaxSubtotal>[\s\S]*?<\/cac:TaxSubtotal>/g, (block) => {
    if (!/<cbc:TaxTypeCode>\s*0015\s*<\/cbc:TaxTypeCode>/i.test(block)) {
      return block;
    }
    const taxAmtMatch = block.match(/<cbc:TaxAmount\b[^>]*>\s*([^<\s]+)\s*<\/cbc:TaxAmount>/i);
    const pctMatch = block.match(/<cbc:Percent>\s*([^<\s]+)\s*<\/cbc:Percent>/i);
    const taxAmtVal = taxAmtMatch ? Number(String(taxAmtMatch[1]).replace(",", ".")) : NaN;
    const pctVal = pctMatch ? Number(String(pctMatch[1]).replace(",", ".")) : NaN;
    const isZeroKdv =
      (Number.isFinite(taxAmtVal) && Math.abs(taxAmtVal) < 0.0001) ||
      (Number.isFinite(pctVal) && pctVal === 0);
    if (!isZeroKdv) {
      return block;
    }
    let updated = block;
    updated = updated.replace(
      /<cbc:TaxExemptionReasonCode\s*\/>|<cbc:TaxExemptionReasonCode>\s*<\/cbc:TaxExemptionReasonCode>/gi,
      "<cbc:TaxExemptionReasonCode>351</cbc:TaxExemptionReasonCode>"
    );
    updated = updated.replace(
      /<cbc:TaxExemptionReason\s*\/>|<cbc:TaxExemptionReason>\s*<\/cbc:TaxExemptionReason>/gi,
      "<cbc:TaxExemptionReason>KDV - İstisna Olmayan Diğer</cbc:TaxExemptionReason>"
    );
    const hasCode = /<cbc:TaxExemptionReasonCode>\s*[^<\s]+[\s\S]*?<\/cbc:TaxExemptionReasonCode>/i.test(updated);
    const hasReason = /<cbc:TaxExemptionReason>\s*[^<\s]+[\s\S]*?<\/cbc:TaxExemptionReason>/i.test(updated);
    if (!hasCode && !hasReason) {
      updated = updated.replace(
        /(<cac:TaxScheme[\s>])/i,
        `<cbc:TaxExemptionReasonCode>351</cbc:TaxExemptionReasonCode>\n          <cbc:TaxExemptionReason>KDV - İstisna Olmayan Diğer</cbc:TaxExemptionReason>\n          $1`
      );
    } else if (!hasCode && hasReason) {
      updated = updated.replace(
        /(<cbc:TaxExemptionReason[\s>])/i,
        `<cbc:TaxExemptionReasonCode>351</cbc:TaxExemptionReasonCode>\n          $1`
      );
    } else if (hasCode && !hasReason) {
      updated = updated.replace(
        /(<cac:TaxScheme[\s>])/i,
        `<cbc:TaxExemptionReason>KDV - İstisna Olmayan Diğer</cbc:TaxExemptionReason>\n          $1`
      );
    }
    return updated;
  });

  return out;
}

export async function sendDocumentToKolay(
  creds: KolayCredentials,
  params: {
    channel: "E-Fatura" | "E-Arşiv";
    documentUUID: string;
    xmlContent: string;
    sourceUrn?: string;
    destinationUrn?: string;
    documentNoPrefix?: string;
    localId?: string;
    documentId?: string;
    documentDate: string;
    note?: string;
    autoGenerateNumber?: boolean;
    saveAsDraft?: boolean;
  }
) {
  const isEArchive = params.channel === "E-Arşiv";
  const hasOfficialDocId = Boolean(params.documentId && /^[A-Z0-9]{3}\d{13}$/i.test(params.documentId.trim()));
  const useAutoNumber = params.autoGenerateNumber || !hasOfficialDocId;

  const listTag = isEArchive ? "invoiceXMLList" : "inputDocumentList";
  const { prefix3, prefixWithYear } = normalizeKolayDocumentNoPrefix(
    params.documentNoPrefix,
    params.documentDate,
    isEArchive
  );

  // KolayEntegrasyon EArchiveInvoiceWS & InvoiceWS expect [ABCYYYY] format (e.g. EAR2026)
  const primaryPrefix = prefixWithYear;

  let service: "invoice" | "earchive" = isEArchive ? "earchive" : "invoice";
  let method = "sendInvoice";
  if (params.saveAsDraft && !isEArchive) {
    method = "saveToTaslak";
  } else if (useAutoNumber) {
    method = isEArchive ? "sendInvoiceWithoutId" : "sendInvoiceWithoutDocumentId";
  }

  const normalizedXmlContent = ensureUblTrExtensions(params.xmlContent, isEArchive, params.documentDate);

  const executeSend = async (prefixToSend: string) => {
    const docXml = `
    <${listTag}>
      <documentUUID>${escapeXml(params.documentUUID)}</documentUUID>
      <xmlContent><![CDATA[${escapeCdata(normalizedXmlContent)}]]></xmlContent>
      <sourceUrn>${escapeXml(params.sourceUrn || "")}</sourceUrn>
      <destinationUrn>${escapeXml(params.destinationUrn || "")}</destinationUrn>
      <documentNoPrefix>${escapeXml(prefixToSend)}</documentNoPrefix>
      <localId>${escapeXml(params.localId || params.documentId || params.documentUUID)}</localId>
      <documentId>${escapeXml(useAutoNumber ? "" : (params.documentId || ""))}</documentId>
      <submitForApproval>false</submitForApproval>
      <documentDate>${escapeXml(params.documentDate)}</documentDate>
      <note>${escapeXml(params.note || "")}</note>
    </${listTag}>`;

    return callKolaySoap(service, method, docXml, creds);
  };

  let res = await executeSend(primaryPrefix);
  if (!res.ok) {
    return {
      success: false,
      code: String(res.status),
      explanation: res.fault || "Esila Efatura gönderim hatası.",
      rawResponse: res.rawXml,
    };
  }

  let ret = toArray(res.body?.return)[0] || {};
  let code = String(ret.code ?? "").trim();
  let explanation = String(ret.explanation || "");
  let cause = String(ret.cause || "");
  let success = isKolaySuccessCode(code, explanation, cause);

  // Automatic format fallback: if an endpoint rejects 7-char [ABCYYYY] and expects 3-char [ABC], retry once
  if (!success) {
    const combinedErr = `${explanation} ${cause}`.toUpperCase();
    const isPrefixFormatErr =
      (combinedErr.includes("ÖN EK") || combinedErr.includes("ON EK") || combinedErr.includes("PREFIX")) &&
      !combinedErr.includes("2018") &&
      !/\[[A-Z]{3}\d{4}\]/i.test(combinedErr);
    if (isPrefixFormatErr && primaryPrefix !== prefix3) {
      const retryRes = await executeSend(prefix3);
      if (retryRes.ok) {
        const retryRet = toArray(retryRes.body?.return)[0] || {};
        const retryCode = String(retryRet.code ?? "").trim();
        const retryExp = String(retryRet.explanation || "");
        const retryCause = String(retryRet.cause || "");
        if (isKolaySuccessCode(retryCode, retryExp, retryCause)) {
          res = retryRes;
          ret = retryRet;
          code = retryCode;
          explanation = retryExp;
          cause = retryCause;
          success = true;
        }
      }
    }
  }

  return {
    success,
    code,
    explanation: explanation || (success ? "Belge başarıyla gönderildi." : "Belge gönderilemedi."),
    cause,
    documentUUID: String(ret.documentUUID || params.documentUUID),
    documentID: String(ret.documentID || params.documentId || ""),
    rawResponse: res.rawXml,
  };
}

export async function queryDocumentStatusFromKolay(
  creds: KolayCredentials,
  params: {
    channel: "E-Fatura" | "E-Arşiv";
    uuid?: string;
    documentId?: string;
    direction?: "outbox" | "inbox";
    withXML?: "NONE" | "XML" | "PDF" | "HTML";
  }
) {
  const paramType = params.uuid ? "UUID" : "ID";
  const parameter = params.uuid || params.documentId || "";
  const withXML = params.withXML || "NONE";

  if (!parameter) {
    return { success: false, error: "Sorgulanacak fatura UUID veya Belge No bulunamadı." };
  }

  let res;
  if (params.channel === "E-Arşiv") {
    res = await callKolaySoap(
      "earchive",
      "QueryInvoice",
      `<paramType>${escapeXml(paramType)}</paramType><parameter>${escapeXml(parameter)}</parameter><withXML>${escapeXml(withXML)}</withXML>`,
      creds
    );
  } else {
    const method = params.direction === "inbox" ? "QueryInboxDocument" : "QueryOutboxDocument";
    res = await callKolaySoap(
      "query",
      method,
      `<paramType>${escapeXml(paramType)}</paramType><parameter>${escapeXml(parameter)}</parameter><withXML>${escapeXml(withXML)}</withXML>`,
      creds
    );
  }

  if (!res.ok) {
    return { success: false, error: res.fault || "Durum sorgulanamadı." };
  }

  const ret = res.body?.return || {};
  const docs = toArray(ret.documents);
  if (docs.length === 0) {
    return {
      success: false,
      queryState: Number(ret.queryState) || 0,
      error: ret.stateExplanation || "Entegratörde eşleşen fatura kaydı bulunamadı.",
    };
  }

  const doc = docs[0];
  const mappedStatus = mapGibStatusCode(doc.state_code, doc.state_explanation, doc.cancelled, doc.response_code);

  let decodedContent: { xmlText?: string; base64?: string; isPdf?: boolean } | undefined;
  if (doc.document_content) {
    const decoded = decodeBase64DocumentContent(String(doc.document_content));
    decodedContent = {
      xmlText: decoded.xmlText,
      base64: String(doc.document_content),
      isPdf: decoded.isPdf,
    };
  }

  return {
    success: true,
    status: mappedStatus,
    stateCode: String(doc.state_code || ""),
    stateExplanation: String(doc.state_explanation || ""),
    cause: String(doc.cause || ""),
    documentUUID: String(doc.document_uuid || params.uuid || ""),
    documentID: String(doc.document_id || params.documentId || ""),
    envelopeUUID: String(doc.envelope_uuid || ""),
    cancelled: String(doc.cancelled || ""),
    responseCode: String(doc.response_code || ""),
    content: decodedContent,
  };
}

function decodeBasicXmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    });
}

function readXmlTextVal(node: any): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    return decodeBasicXmlEntities(String(node)).trim();
  }
  if (Array.isArray(node)) return readXmlTextVal(node[0]);
  if (typeof node === "object" && "#text" in node) {
    return decodeBasicXmlEntities(String(node["#text"] ?? "")).trim();
  }
  return "";
}

function readXmlNumVal(node: any, fallback = 0): number {
  const raw = readXmlTextVal(node);
  if (!raw) return fallback;
  const cleaned = raw.replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export interface ParsedUblInvoiceLine {
  code: string;
  barcode: string;
  productName: string;
  name: string;
  quantity: number;
  unit: string;
  unitCode: string;
  unitPrice: number;
  netPrice: number;
  price: number;
  taxRate: number;
  discountRate: number;
  discountAmount: number;
  lineExtensionAmount: number;
}

export interface ParsedUblInvoiceSummary {
  profile: string;
  invoiceType: string;
  issueDate: string;
  currency: string;
  exchangeRate: number;
  subTotal: number;
  taxTotal: number;
  amount: number;
  notes: string;
  exemptionCode: string;
  exemptionReason: string;
  customerName: string;
  customerTaxNumber: string;
  customerTaxOffice: string;
  customerAddress: string;
  customerCity: string;
  customerDistrict: string;
  customerPostalZone: string;
  customerPhone: string;
  customerEmail: string;
  supplierName: string;
  supplierTaxNumber: string;
  supplierTaxOffice: string;
  supplierAddress: string;
  supplierCity: string;
  supplierDistrict: string;
  supplierPostalZone: string;
  supplierPhone: string;
  supplierEmail: string;
  supplierFax: string;
  supplierWebsite: string;
  supplierMersisNo: string;
  supplierTicaretSicilNo: string;
  items: ParsedUblInvoiceLine[];
}

export function parseUblInvoiceLinesFromXml(xmlText: string): ParsedUblInvoiceSummary | null {
  if (!xmlText || typeof xmlText !== "string" || !xmlText.includes("Invoice")) return null;
  try {
    const parsed = soapXmlParser.parse(xmlText);
    const inv =
      parsed?.Invoice ||
      parsed?.StandardBusinessDocument?.Package?.Elements?.ElementList?.Invoice ||
      Object.values(parsed || {}).find(
        (v: any) => v && typeof v === "object" && (v.InvoiceLine || v.AccountingSupplierParty || v.LegalMonetaryTotal)
      );
    if (!inv || typeof inv !== "object") return null;

    const profile = readXmlTextVal(inv.ProfileID);
    const invoiceType = readXmlTextVal(inv.InvoiceTypeCode);
    const issueDate = readXmlTextVal(inv.IssueDate).slice(0, 10);
    const currency = (readXmlTextVal(inv.DocumentCurrencyCode) || "TRY").toUpperCase();
    const exchangeRate =
      readXmlNumVal(inv.PricingExchangeRate?.CalculationRate, 0) ||
      readXmlNumVal(inv.PaymentExchangeRate?.CalculationRate, 0) ||
      (currency === "TRY" ? 1 : 0);

    const notesList = toArray(inv.Note)
      .map((n: any) => readXmlTextVal(n))
      .filter((n) => n && !/^YALNIZ\s*:/i.test(n));
    const notes = notesList.join(" | ");

    let exemptionCode = "";
    let exemptionReason = "";

    const rawLines = toArray(inv.InvoiceLine);
    const items: ParsedUblInvoiceLine[] = rawLines.map((line: any) => {
      const itemNode = line?.Item || {};
      const itemName =
        readXmlTextVal(itemNode.Name) ||
        readXmlTextVal(itemNode.Description) ||
        "Ürün / Hizmet";
      const sellersId = readXmlTextVal(itemNode.SellersItemIdentification?.ID);
      const buyersId = readXmlTextVal(itemNode.BuyersItemIdentification?.ID);
      const standardId = readXmlTextVal(itemNode.StandardItemIdentification?.ID);
      const code = sellersId || buyersId || standardId || "";
      const barcode = standardId || sellersId || buyersId || "";

      const qtyNode = line?.InvoicedQuantity;
      const quantity = readXmlNumVal(qtyNode, 1) || 1;
      const rawUnitCode = String(qtyNode?.["@_unitCode"] || "C62").trim().toUpperCase();
      const unitDef = getGibUnitDef(rawUnitCode);
      const unit = unitDef?.name || rawUnitCode || "Adet";

      const lineExtensionAmount = readXmlNumVal(line?.LineExtensionAmount, 0);
      let netPrice = readXmlNumVal(line?.Price?.PriceAmount, 0);

      // Extract line-level discount AllowanceCharge (ChargeIndicator === false)
      let discountAmount = 0;
      let discountRate = 0;
      const allowances = toArray(line?.AllowanceCharge);
      for (const ac of allowances) {
        const chargeInd = readXmlTextVal(ac?.ChargeIndicator).toLowerCase();
        if (chargeInd === "false" || chargeInd === "0") {
          const amt = readXmlNumVal(ac?.Amount, 0);
          if (amt > 0) discountAmount += amt;
          const mult = readXmlNumVal(ac?.MultiplierFactorNumeric, 0);
          if (mult > 0) {
            discountRate = mult <= 1 ? Number((mult * 100).toFixed(4)) : Number(mult.toFixed(4));
          }
        }
      }

      if (!netPrice && quantity > 0) {
        const grossBeforeDiscount = lineExtensionAmount + discountAmount;
        if (grossBeforeDiscount > 0) {
          netPrice = grossBeforeDiscount / quantity;
        }
      }

      if (!discountRate && discountAmount > 0 && netPrice > 0 && quantity > 0) {
        const base = netPrice * quantity;
        if (base > 0) {
          discountRate = Number(((discountAmount / base) * 100).toFixed(4));
        }
      }

      let taxRate = 0;
      const lineTaxTotals = toArray(line?.TaxTotal);
      for (const ltt of lineTaxTotals) {
        const subtotals = toArray(ltt?.TaxSubtotal);
        for (const sub of subtotals) {
          const cat = sub?.TaxCategory || {};
          const taxTypeCode = readXmlTextVal(cat?.TaxScheme?.TaxTypeCode);
          if (taxTypeCode === "0059") continue; // Konaklama Vergisi (not KDV)

          const exCode = readXmlTextVal(cat?.TaxExemptionReasonCode);
          const exReason = readXmlTextVal(cat?.TaxExemptionReason);
          if (exCode && !exemptionCode) exemptionCode = exCode;
          if (exReason && !exemptionReason) exemptionReason = exReason;

          const catPct = readXmlNumVal(cat?.Percent, NaN);
          const subPct = readXmlNumVal(sub?.Percent, NaN);
          const resolved = Number.isFinite(catPct) ? catPct : subPct;
          if (Number.isFinite(resolved) && resolved >= 0) {
            taxRate = resolved;
            if (resolved > 0) break;
          }
        }
        if (taxRate > 0) break;
      }

      const roundedNet = Number(netPrice.toFixed(4));
      const taxInclusivePrice = Number((netPrice * (1 + taxRate / 100)).toFixed(4));

      return {
        code,
        barcode,
        productName: itemName,
        name: itemName,
        quantity,
        unit,
        unitCode: rawUnitCode,
        unitPrice: roundedNet,
        netPrice: roundedNet,
        price: Number.isFinite(taxInclusivePrice) ? taxInclusivePrice : 0,
        taxRate,
        discountRate: Number(discountRate.toFixed(2)),
        discountAmount: Number(discountAmount.toFixed(2)),
        lineExtensionAmount: Number(lineExtensionAmount.toFixed(2)),
      };
    });

    const lmt = inv.LegalMonetaryTotal || {};
    const subTotal =
      readXmlNumVal(lmt.TaxExclusiveAmount, 0) ||
      readXmlNumVal(lmt.LineExtensionAmount, 0);
    const taxInclusiveAmount = readXmlNumVal(lmt.TaxInclusiveAmount, 0);
    const payableAmount = readXmlNumVal(lmt.PayableAmount, 0);
    const amount = payableAmount || taxInclusiveAmount || 0;

    let taxTotal = 0;
    const docTaxTotals = toArray(inv.TaxTotal);
    for (const tt of docTaxTotals) {
      const subtotals = toArray(tt?.TaxSubtotal);
      const nonAccSubtotals = subtotals.filter(
        (sub: any) => readXmlTextVal(sub?.TaxCategory?.TaxScheme?.TaxTypeCode) !== "0059"
      );
      if (nonAccSubtotals.length > 0) {
        for (const sub of nonAccSubtotals) {
          taxTotal += readXmlNumVal(sub?.TaxAmount, 0);
          const cat = sub?.TaxCategory || {};
          const exCode = readXmlTextVal(cat?.TaxExemptionReasonCode);
          const exReason = readXmlTextVal(cat?.TaxExemptionReason);
          if (exCode && !exemptionCode) exemptionCode = exCode;
          if (exReason && !exemptionReason) exemptionReason = exReason;
        }
      } else {
        taxTotal += readXmlNumVal(tt?.TaxAmount, 0);
      }
    }
    if (!taxTotal && taxInclusiveAmount > subTotal && subTotal > 0) {
      taxTotal = Number((taxInclusiveAmount - subTotal).toFixed(2));
    }

    const extractPartyFromUbl = (partyWrapper: any) => {
      const party = partyWrapper?.Party || partyWrapper || {};
      const partyName =
        readXmlTextVal(party.PartyName?.Name) ||
        readXmlTextVal(party.PartyLegalEntity?.RegistrationName);
      const personName = [
        readXmlTextVal(party.Person?.FirstName),
        readXmlTextVal(party.Person?.MiddleName),
        readXmlTextVal(party.Person?.FamilyName),
      ]
        .filter(Boolean)
        .join(" ")
        .trim();
      const name = partyName || personName || "";

      const pids = toArray(party.PartyIdentification);
      let taxNumber = "";
      let mersisNo = "";
      let ticaretSicilNo = "";
      for (const pid of pids) {
        const idNode = pid?.ID;
        const scheme = String(idNode?.["@_schemeID"] || "").toUpperCase();
        const val = readXmlTextVal(idNode);
        if (!val) continue;
        if (scheme === "VKN" || scheme === "TCKN") {
          if (!taxNumber) taxNumber = val;
        } else if (scheme === "MERSISNO") {
          mersisNo = val;
        } else if (scheme === "TICARETSICILNO") {
          ticaretSicilNo = val;
        } else if (!taxNumber && /^\d{10,11}$/.test(val)) {
          taxNumber = val;
        }
      }
      if (!taxNumber) {
        for (const pts of toArray(party.PartyTaxScheme)) {
          const cmpId = readXmlTextVal(pts?.CompanyID);
          if (cmpId && /^\d{10,11}$/.test(cmpId.replace(/\D/g, ""))) {
            taxNumber = cmpId.replace(/\D/g, "");
            break;
          }
        }
      }

      let taxOffice = "";
      for (const pts of toArray(party.PartyTaxScheme)) {
        const office = readXmlTextVal(pts?.TaxScheme?.Name);
        if (office) {
          taxOffice = office;
          break;
        }
      }

      const addr = party.PostalAddress || {};
      const streetParts = [
        readXmlTextVal(addr.StreetName),
        readXmlTextVal(addr.AdditionalStreetName),
        readXmlTextVal(addr.BlockName),
        readXmlTextVal(addr.BuildingName),
        readXmlTextVal(addr.BuildingNumber),
        readXmlTextVal(addr.Room),
      ].filter(Boolean);
      const addressLineParts = toArray(addr.AddressLine)
        .map((al: any) => readXmlTextVal(al?.Line || al))
        .filter(Boolean);
      const city = readXmlTextVal(addr.CityName);
      const district = readXmlTextVal(addr.CitySubdivisionName);
      const postalZone = readXmlTextVal(addr.PostalZone);
      const region = readXmlTextVal(addr.Region);
      const address =
        streetParts.join(" ").trim() ||
        addressLineParts.join(" ").trim() ||
        [district, region, city].filter(Boolean).join(" / ").trim();

      const contact = party.Contact || {};
      const phone = readXmlTextVal(contact.Telephone);
      const fax = readXmlTextVal(contact.Telefax);
      const email = readXmlTextVal(contact.ElectronicMail);
      const website = readXmlTextVal(party.WebsiteURI);

      return {
        name,
        taxNumber,
        taxOffice,
        address,
        city,
        district,
        postalZone,
        phone,
        fax,
        email,
        website,
        mersisNo,
        ticaretSicilNo,
      };
    };

    const cust = extractPartyFromUbl(inv.AccountingCustomerParty);
    const supp = extractPartyFromUbl(inv.AccountingSupplierParty);

    return {
      profile,
      invoiceType,
      issueDate,
      currency,
      exchangeRate: exchangeRate || 1,
      subTotal: Number(subTotal.toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      amount: Number(amount.toFixed(2)),
      notes,
      exemptionCode,
      exemptionReason,
      customerName: cust.name,
      customerTaxNumber: cust.taxNumber,
      customerTaxOffice: cust.taxOffice,
      customerAddress: cust.address,
      customerCity: cust.city,
      customerDistrict: cust.district,
      customerPostalZone: cust.postalZone,
      customerPhone: cust.phone,
      customerEmail: cust.email,
      supplierName: supp.name,
      supplierTaxNumber: supp.taxNumber,
      supplierTaxOffice: supp.taxOffice,
      supplierAddress: supp.address,
      supplierCity: supp.city,
      supplierDistrict: supp.district,
      supplierPostalZone: supp.postalZone,
      supplierPhone: supp.phone,
      supplierEmail: supp.email,
      supplierFax: supp.fax,
      supplierWebsite: supp.website,
      supplierMersisNo: supp.mersisNo,
      supplierTicaretSicilNo: supp.ticaretSicilNo,
      items,
    };
  } catch {
    return null;
  }
}

export async function queryDocumentsByDateRange(
  creds: KolayCredentials,
  params: {
    direction: "inbox" | "outbox";
    channel: "E-Fatura" | "E-Arşiv";
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD
    withXML?: "YES" | "NO" | "NONE" | "XML" | "PDF" | "HTML";
  }
) {
  const rawStartDate = String(params.startDate || "").slice(0, 10);
  const rawEndDate = String(params.endDate || "").slice(0, 10);

  // Normalize withXML to canonical {XML, PDF, HTML, NONE} accepted across EArchiveInvoiceWS & QueryDocumentWS
  const normalizeWithXml = (val?: string): string => {
    const upper = String(val || "").trim().toUpperCase();
    if (upper === "XML" || upper === "PDF" || upper === "HTML" || upper === "NONE") return upper;
    if (upper === "YES") return "XML";
    if (upper === "NO") return "NONE";
    return "XML";
  };

  let activeWithXml = normalizeWithXml(params.withXML);
  let useTimeSuffix = true;

  const invokePage = async (minRecordId: number, withXmlVal: string, includeTime: boolean) => {
    const startVal = includeTime ? `${rawStartDate} 00:00:00` : rawStartDate;
    const endVal = includeTime ? `${rawEndDate} 23:59:59` : rawEndDate;

    if (params.channel === "E-Arşiv") {
      return callKolaySoap(
        "earchive",
        "QueryInvoicesWithDocumentDate",
        `<startDate>${escapeXml(startVal)}</startDate><endDate>${escapeXml(endVal)}</endDate><withXML>${escapeXml(withXmlVal)}</withXML><minRecordId>${escapeXml(String(minRecordId))}</minRecordId>`,
        creds,
        35000
      );
    }

    if (params.direction === "inbox") {
      // Live WSDL QueryInboxDocumentsWithDocumentDate sequence:
      // startDate, endDate, documentType, queried, withXML, takenFromEntegrator, minRecordId
      return callKolaySoap(
        "query",
        "QueryInboxDocumentsWithDocumentDate",
        `<startDate>${escapeXml(startVal)}</startDate><endDate>${escapeXml(endVal)}</endDate><documentType>1</documentType><queried>ALL</queried><withXML>${escapeXml(withXmlVal)}</withXML><takenFromEntegrator>ALL</takenFromEntegrator><minRecordId>${escapeXml(String(minRecordId))}</minRecordId>`,
        creds,
        35000
      );
    }

    // Live WSDL QueryOutboxDocumentsWithDocumentDate sequence (NO takenFromEntegrator!):
    // startDate, endDate, documentType, queried, withXML, minRecordId
    return callKolaySoap(
      "query",
      "QueryOutboxDocumentsWithDocumentDate",
      `<startDate>${escapeXml(startVal)}</startDate><endDate>${escapeXml(endVal)}</endDate><documentType>1</documentType><queried>ALL</queried><withXML>${escapeXml(withXmlVal)}</withXML><minRecordId>${escapeXml(String(minRecordId))}</minRecordId>`,
      creds,
      35000
    );
  };

  const allRawDocs: any[] = [];
  const seenKeys = new Set<string>();
  let minRecordId = 0;

  for (let page = 0; page < 5; page++) {
    let res = await invokePage(minRecordId, activeWithXml, useTimeSuffix);

    // Inspect error for withXML or date-format fallback on first page
    const extractErrText = (r: typeof res) =>
      `${r.fault || ""} ${r.body?.return?.stateExplanation || ""}`.trim();

    if (page === 0) {
      let errText = extractErrText(res);
      if ((!res.ok || Number(res.body?.return?.queryState) !== 0) && /withXML/i.test(errText)) {
        const altWithXml =
          activeWithXml === "NONE" ? "NO" : activeWithXml === "XML" ? "YES" : activeWithXml === "NO" ? "NONE" : "XML";
        const retryRes = await invokePage(minRecordId, altWithXml, useTimeSuffix);
        if (retryRes.ok && !/withXML/i.test(extractErrText(retryRes))) {
          activeWithXml = altWithXml;
          res = retryRes;
          errText = extractErrText(res);
        }
      }
      if ((!res.ok || Number(res.body?.return?.queryState) !== 0) && /startDate|endDate|tarih|date/i.test(errText) && useTimeSuffix) {
        const retryRes = await invokePage(minRecordId, activeWithXml, false);
        if (retryRes.ok && !/startDate|endDate|tarih|date/i.test(extractErrText(retryRes))) {
          useTimeSuffix = false;
          res = retryRes;
        }
      }
    }

    if (!res.ok) {
      if (allRawDocs.length > 0) break;
      return { success: false, documents: [], error: res.fault || "Faturalar sorgulanamadı." };
    }

    const ret = res.body?.return || {};
    const pageDocs = toArray(ret.documents);
    const queryState = Number(ret.queryState);
    const explanation = String(ret.stateExplanation || "").trim();

    if (Number.isFinite(queryState) && queryState !== 0 && pageDocs.length === 0) {
      if (
        allRawDocs.length > 0 ||
        /bulunamad|kayıt\s*yok|kayit\s*yok|belge\s*yok|no\s*document|not\s*found/i.test(explanation)
      ) {
        break;
      }
      return {
        success: false,
        documents: [],
        error: explanation || "Belge sorgulama başarısız oldu.",
      };
    }

    for (const doc of pageDocs) {
      const key = String(doc.document_uuid || doc.document_id || "");
      if (key && seenKeys.has(key)) continue;
      if (key) seenKeys.add(key);
      allRawDocs.push(doc);
    }

    const maxRecId = Number(ret.maxRecordIdinList || 0);
    const docsCount = Number(ret.documentsCount || pageDocs.length);
    if (pageDocs.length < 100 || docsCount < 100 || !Number.isFinite(maxRecId) || maxRecId <= minRecordId) {
      break;
    }
    minRecordId = maxRecId;
  }

  const docs = allRawDocs.map((doc: any) => {
    const decoded = doc.document_content ? decodeBase64DocumentContent(String(doc.document_content)) : null;
    const mappedStatus = mapGibStatusCode(doc.state_code, doc.state_explanation, doc.cancelled, doc.response_code);

    const sourcePerson = [doc.suplierPersonName, doc.supplierPersonMiddleName, doc.supplierPersonFamilyName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const destPerson = [doc.customerPersonName, doc.customerPersonMiddleName, doc.customerPersonFamilyName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const buyerPerson = [doc.buyerCustomerPersonName, doc.buyerCustomerPersonFamilyName]
      .filter(Boolean)
      .join(" ")
      .trim();

    const amount = Number(doc.invoice_total || doc.taxInclusiveAmount || 0) || 0;
    const subTotal = Number(doc.taxExlusiveAmount || doc.lineExtensionAmount || 0) || 0;
    const taxInfoSum = toArray(doc.taxInfo).reduce((sum, t: any) => sum + (Number(t?.taxAmount || 0) || 0), 0);
    const taxTotal =
      Number(doc.taxAmount0015 || 0) ||
      taxInfoSum ||
      (subTotal > 0 && amount >= subTotal ? Number((amount - subTotal).toFixed(2)) : 0);

    return {
      documentUUID: String(doc.document_uuid || ""),
      documentID: String(doc.document_id || ""),
      envelopeUUID: String(doc.envelope_uuid || ""),
      profile: String(doc.document_profile || (params.channel === "E-Arşiv" ? "EARSIVFATURA" : "TICARIFATURA")),
      invoiceType: String(doc.document_type_code || "SATIS"),
      issueDate: String(doc.document_issue_date || doc.system_creation_time || "").slice(0, 10),
      sourceId: String(doc.source_id || ""),
      sourceTitle: String(doc.source_title || sourcePerson || "").trim(),
      sourceUrn: String(doc.source_urn || ""),
      destinationId: String(doc.destination_id || ""),
      destinationTitle: String(doc.destination_title || destPerson || doc.buyerCustomerPartyName || buyerPerson || "").trim(),
      destinationUrn: String(doc.destination_urn || ""),
      currency: String(doc.currency_code || "TRY"),
      exchangeRate: 1,
      amount,
      subTotal,
      taxTotal,
      notes: "",
      exemptionCode: "",
      exemptionReason: "",
      customerTaxOffice: "",
      customerAddress: "",
      customerCity: "",
      customerDistrict: "",
      customerPostalZone: "",
      customerPhone: "",
      customerEmail: "",
      supplierName: String(doc.source_title || sourcePerson || "").trim(),
      supplierTaxNumber: String(doc.source_id || ""),
      supplierTaxOffice: "",
      supplierAddress: "",
      supplierCity: "",
      supplierDistrict: "",
      supplierPostalZone: "",
      supplierPhone: "",
      supplierEmail: "",
      supplierFax: "",
      supplierWebsite: "",
      supplierMersisNo: "",
      supplierTicaretSicilNo: "",
      stateCode: String(doc.state_code || ""),
      stateExplanation: String(doc.state_explanation || ""),
      status: mappedStatus,
      cancelled: String(doc.cancelled || ""),
      responseCode: String(doc.response_code || ""),
      xmlContent: decoded?.xmlText || "",
      items: [] as ParsedUblInvoiceLine[],
      channel: params.channel,
    };
  });

  // If XML was requested but the list endpoint omitted document_content (common on outbox queries),
  // hydrate individual XML documents in small parallel batches so every invoice includes all line items.
  if (activeWithXml === "XML" || activeWithXml === "YES") {
    const missingXmlDocs = docs.filter((d) => !d.xmlContent && (d.documentUUID || d.documentID)).slice(0, 40);
    const batchSize = 5;
    for (let i = 0; i < missingXmlDocs.length; i += batchSize) {
      const batch = missingXmlDocs.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (d) => {
          try {
            const single = await queryDocumentStatusFromKolay(creds, {
              channel: params.channel,
              uuid: d.documentUUID || undefined,
              documentId: d.documentID || undefined,
              direction: params.direction,
              withXML: "XML",
            });
            if (single?.success && single.content?.xmlText) {
              d.xmlContent = single.content.xmlText;
            }
          } catch {
            // Keep metadata-only record if individual fetch fails
          }
        })
      );
    }

    // Parse all UBL InvoiceLines & header fields from XML so consumers never fall back to "Muhtelif Ürün"
    for (const d of docs) {
      if (!d.xmlContent) continue;
      const parsedUbl = parseUblInvoiceLinesFromXml(d.xmlContent);
      if (!parsedUbl) continue;
      if (parsedUbl.items.length > 0) {
        d.items = parsedUbl.items;
      }
      if (parsedUbl.profile) d.profile = parsedUbl.profile;
      if (parsedUbl.invoiceType) d.invoiceType = parsedUbl.invoiceType;
      if (parsedUbl.issueDate && !d.issueDate) d.issueDate = parsedUbl.issueDate;
      if (parsedUbl.currency) d.currency = parsedUbl.currency;
      if (parsedUbl.exchangeRate > 0) d.exchangeRate = parsedUbl.exchangeRate;
      if (parsedUbl.subTotal > 0 && !d.subTotal) d.subTotal = parsedUbl.subTotal;
      if (parsedUbl.taxTotal > 0 && !d.taxTotal) d.taxTotal = parsedUbl.taxTotal;
      if (parsedUbl.amount > 0 && !d.amount) d.amount = parsedUbl.amount;
      if (parsedUbl.notes) d.notes = parsedUbl.notes;
      if (parsedUbl.exemptionCode) d.exemptionCode = parsedUbl.exemptionCode;
      if (parsedUbl.exemptionReason) d.exemptionReason = parsedUbl.exemptionReason;
      if (parsedUbl.customerName && !d.destinationTitle) d.destinationTitle = parsedUbl.customerName;
      if (parsedUbl.customerTaxNumber && !d.destinationId) d.destinationId = parsedUbl.customerTaxNumber;
      if (parsedUbl.customerTaxOffice) d.customerTaxOffice = parsedUbl.customerTaxOffice;
      if (parsedUbl.customerAddress) d.customerAddress = parsedUbl.customerAddress;
      if (parsedUbl.customerCity) d.customerCity = parsedUbl.customerCity;
      if (parsedUbl.customerDistrict) d.customerDistrict = parsedUbl.customerDistrict;
      if (parsedUbl.customerPostalZone) d.customerPostalZone = parsedUbl.customerPostalZone;
      if (parsedUbl.customerPhone) d.customerPhone = parsedUbl.customerPhone;
      if (parsedUbl.customerEmail) d.customerEmail = parsedUbl.customerEmail;

      if (parsedUbl.supplierName) {
        d.supplierName = parsedUbl.supplierName;
        if (!d.sourceTitle) d.sourceTitle = parsedUbl.supplierName;
      }
      if (parsedUbl.supplierTaxNumber) {
        d.supplierTaxNumber = parsedUbl.supplierTaxNumber;
        if (!d.sourceId) d.sourceId = parsedUbl.supplierTaxNumber;
      }
      if (parsedUbl.supplierTaxOffice) d.supplierTaxOffice = parsedUbl.supplierTaxOffice;
      if (parsedUbl.supplierAddress) d.supplierAddress = parsedUbl.supplierAddress;
      if (parsedUbl.supplierCity) d.supplierCity = parsedUbl.supplierCity;
      if (parsedUbl.supplierDistrict) d.supplierDistrict = parsedUbl.supplierDistrict;
      if (parsedUbl.supplierPostalZone) d.supplierPostalZone = parsedUbl.supplierPostalZone;
      if (parsedUbl.supplierPhone) d.supplierPhone = parsedUbl.supplierPhone;
      if (parsedUbl.supplierEmail) d.supplierEmail = parsedUbl.supplierEmail;
      if (parsedUbl.supplierFax) d.supplierFax = parsedUbl.supplierFax;
      if (parsedUbl.supplierWebsite) d.supplierWebsite = parsedUbl.supplierWebsite;
      if (parsedUbl.supplierMersisNo) d.supplierMersisNo = parsedUbl.supplierMersisNo;
      if (parsedUbl.supplierTicaretSicilNo) d.supplierTicaretSicilNo = parsedUbl.supplierTicaretSicilNo;
    }
  }

  return {
    success: true,
    count: docs.length,
    documents: docs,
  };
}

export async function cancelDocumentOnKolay(
  creds: KolayCredentials,
  params: { channel: "E-Fatura" | "E-Arşiv"; uuid: string; cancelReason?: string; cancelDate?: string }
) {
  if (!params.uuid) return { success: false, error: "İptal edilecek faturanın UUID bilgisi eksik." };

  let res;
  if (params.channel === "E-Arşiv") {
    const cancelDate = (params.cancelDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    res = await callKolaySoap(
      "earchive",
      "cancelInvoice",
      `<invoice_uuid>${escapeXml(params.uuid)}</invoice_uuid><cancelReason>${escapeXml(params.cancelReason || "Müşteri talebi ile iptal")}</cancelReason><cancelDate>${escapeXml(cancelDate)}</cancelDate>`,
      creds
    );
  } else {
    res = await callKolaySoap(
      "invoice",
      "cancelInvoice",
      `<invoiceUUID>${escapeXml(params.uuid)}</invoiceUUID>`,
      creds
    );
  }

  if (!res.ok) {
    return { success: false, error: res.fault || "Fatura iptal edilemedi." };
  }
  const ret = res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const success = isKolaySuccessCode(code, ret.explanation, ret.cause);
  return {
    success,
    code,
    explanation: String(ret.explanation || (success ? "Fatura başarıyla iptal edildi." : "İptal işlemi başarısız.")),
    error: success ? undefined : String(ret.explanation || ret.cause || "Fatura iptal edilemedi."),
  };
}

export async function sendApplicationResponseOnKolay(
  creds: KolayCredentials,
  params: { uuid: string; responseCode: "KABUL" | "RED"; responseExplanation?: string }
) {
  if (!params.uuid) return { success: false, error: "Yanıt verilecek faturanın UUID bilgisi eksik." };
  const codeVal = params.responseCode === "RED" ? "RED" : "KABUL";

  const res = await callKolaySoap(
    "invoice",
    "sendAppResponse",
    `<invoiceUUID>${escapeXml(params.uuid)}</invoiceUUID><responseCode>${escapeXml(codeVal)}</responseCode><responseExplanation>${escapeXml(params.responseExplanation || (codeVal === "KABUL" ? "Fatura kabul edildi." : "Fatura reddedildi."))}</responseExplanation>`,
    creds
  );

  if (!res.ok) {
    return { success: false, error: res.fault || "Uygulama yanıtı gönderilemedi." };
  }
  const ret = res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const success = isKolaySuccessCode(code, ret.explanation, ret.cause);
  return {
    success,
    code,
    explanation: String(ret.explanation || (success ? `Ticari fatura yanıtı (${codeVal}) gönderildi.` : "Yanıt gönderilemedi.")),
    error: success ? undefined : String(ret.explanation || ret.cause || "Uygulama yanıtı gönderilemedi."),
  };
}
