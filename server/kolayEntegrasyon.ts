import crypto from "crypto";
import zlib from "zlib";
import { XMLParser } from "fast-xml-parser";

export const KOLAY_ENDPOINTS = {
  invoice: "https://servis.kolayentegrasyon.net/InvoiceService/InvoiceWS",
  earchive: "https://servis.kolayentegrasyon.net/EArchiveInvoiceService/EArchiveInvoiceWS",
  query: "https://servis.kolayentegrasyon.net/QueryInvoiceService/QueryDocumentWS",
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
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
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
}

export interface UblInvoiceBuildInput {
  uuid?: string;
  documentId?: string;
  issueDate?: string;
  issueTime?: string;
  profileId?: string; // TEMELFATURA | TICARIFATURA | EARSIVFATURA
  invoiceTypeCode?: string; // SATIS | IADE | ISTISNA | TEVKIFAT
  currency?: string;
  exchangeRate?: number;
  notes?: string[];
  orderId?: string;
  orderDate?: string;
  exceptionCode?: string;
  exceptionReason?: string;
  pricesIncludeTax?: boolean;
  isEArchive?: boolean;
  supplier: UblPartyInfo;
  customer: UblPartyInfo;
  lines: UblInvoiceLineInput[];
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
  const u = String(unit || "Adet").trim().toLowerCase();
  if (u === "adet" || u === "ad" || u === "pcs" || u === "c62" || u === "niu") return "C62";
  if (u === "kg" || u === "kilogram" || u === "kgm") return "KGM";
  if (u === "gr" || u === "gram" || u === "grm") return "GRM";
  if (u === "m" || u === "mt" || u === "metre" || u === "mtr") return "MTR";
  if (u === "lt" || u === "l" || u === "litre" || u === "ltr") return "LTR";
  if (u === "kutu" || u === "bx") return "BX";
  if (u === "paket" || u === "pk") return "PK";
  if (u === "takım" || u === "takim" || u === "set") return "SET";
  if (u === "m2" || u === "m²" || u === "mtk") return "MTK";
  if (u === "m3" || u === "m³" || u === "mtq") return "MTQ";
  if (u === "saat" || u === "hur") return "HUR";
  if (u === "gün" || u === "gun" || u === "day") return "DAY";
  if (u === "ay" || u === "mon") return "MON";
  return "C62";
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
  const profileId = isEArchive
    ? "EARSIVFATURA"
    : input.profileId === "TICARIFATURA" || input.profileId === "Ticari Fatura"
      ? "TICARIFATURA"
      : "TEMELFATURA";

  const rawType = String(input.invoiceTypeCode || "SATIS").toUpperCase();
  const invoiceTypeCode = ["SATIS", "IADE", "ISTISNA", "TEVKIFAT", "OZELMATRAH", "IHRACKAYITLI"].includes(rawType)
    ? rawType
    : "SATIS";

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

  const taxBuckets = new Map<
    string,
    { percent: number; taxableAmount: number; taxAmount: number; exemptionCode?: string; exemptionReason?: string }
  >();

  let lineExtensionTotal = 0;
  let totalDiscount = 0;
  let totalTaxAmount = 0;

  const lineXmlParts = rawLines.map((line, index) => {
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const taxRate = Number.isFinite(Number(line.taxRate)) ? Math.max(0, Number(line.taxRate)) : 20;
    const rawUnitPrice = Number(line.unitPrice) || 0;
    const netUnitPrice = input.pricesIncludeTax
      ? rawUnitPrice / (1 + taxRate / 100)
      : rawUnitPrice;

    const grossLine = netUnitPrice * qty;
    const discountRate = Number(line.discountRate) || 0;
    const discountAmt = Number(line.discountAmount) > 0
      ? Number(line.discountAmount)
      : discountRate > 0
        ? (grossLine * discountRate) / 100
        : 0;
    const netLine = Math.max(0, grossLine - discountAmt);
    const lineTax = (netLine * taxRate) / 100;

    lineExtensionTotal += netLine;
    totalDiscount += discountAmt;
    totalTaxAmount += lineTax;

    const exCode = line.exceptionCode || (taxRate === 0 ? input.exceptionCode : undefined);
    const exReason = line.exceptionReason || (taxRate === 0 ? input.exceptionReason : undefined);
    const bucketKey = `${taxRate}|${exCode || ""}`;
    const bucket = taxBuckets.get(bucketKey) || {
      percent: taxRate,
      taxableAmount: 0,
      taxAmount: 0,
      exemptionCode: exCode,
      exemptionReason: exReason,
    };
    bucket.taxableAmount += netLine;
    bucket.taxAmount += lineTax;
    taxBuckets.set(bucketKey, bucket);

    const unitCode = mapUnitToUblCode(line.unit);
    const allowanceXml = discountAmt > 0
      ? `
    <cac:AllowanceCharge>
      <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
      <cbc:MultiplierFactorNumeric>${(discountRate / 100).toFixed(4)}</cbc:MultiplierFactorNumeric>
      <cbc:Amount currencyID="${escapeXml(currency)}">${discountAmt.toFixed(2)}</cbc:Amount>
      <cbc:BaseAmount currencyID="${escapeXml(currency)}">${grossLine.toFixed(2)}</cbc:BaseAmount>
    </cac:AllowanceCharge>`
      : "";

    const exemptionXml = taxRate === 0 && exCode
      ? `
          <cbc:TaxExemptionReasonCode>${escapeXml(exCode)}</cbc:TaxExemptionReasonCode>
          <cbc:TaxExemptionReason>${escapeXml(exReason || "KDV İstisnası")}</cbc:TaxExemptionReason>`
      : "";

    const sellersIdXml = line.code
      ? `
      <cac:SellersItemIdentification>
        <cbc:ID>${escapeXml(line.code)}</cbc:ID>
      </cac:SellersItemIdentification>`
      : "";

    return `  <cac:InvoiceLine>
    <cbc:ID>${index + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${escapeXml(unitCode)}">${qty}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${netLine.toFixed(2)}</cbc:LineExtensionAmount>${allowanceXml}
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineTax.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${netLine.toFixed(2)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${lineTax.toFixed(2)}</cbc:TaxAmount>
        <cbc:CalculationSequenceNumeric>1</cbc:CalculationSequenceNumeric>
        <cbc:Percent>${taxRate}</cbc:Percent>
        <cac:TaxCategory>${exemptionXml}
          <cac:TaxScheme>
            <cbc:Name>KDV</cbc:Name>
            <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Name>${escapeXml(line.name || "Ürün / Hizmet")}</cbc:Name>${sellersIdXml}
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${escapeXml(currency)}">${netUnitPrice.toFixed(4)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`;
  });

  const roundedSubTotal = Number(lineExtensionTotal.toFixed(2));
  const roundedTaxTotal = Number(totalTaxAmount.toFixed(2));
  const roundedDiscount = Number(totalDiscount.toFixed(2));
  const payableAmount = Number((roundedSubTotal + roundedTaxTotal).toFixed(2));

  const notesList: string[] = [
    ...(input.notes || []).filter((n) => n && n.trim()),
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
      const exXml = b.percent === 0 && b.exemptionCode
        ? `
        <cbc:TaxExemptionReasonCode>${escapeXml(b.exemptionCode)}</cbc:TaxExemptionReasonCode>
        <cbc:TaxExemptionReason>${escapeXml(b.exemptionReason || "KDV İstisnası")}</cbc:TaxExemptionReason>`
        : "";
      return `    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${b.taxableAmount.toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${escapeXml(currency)}">${b.taxAmount.toFixed(2)}</cbc:TaxAmount>
      <cbc:CalculationSequenceNumeric>${idx + 1}</cbc:CalculationSequenceNumeric>
      <cbc:Percent>${b.percent}</cbc:Percent>
      <cac:TaxCategory>${exXml}
        <cac:TaxScheme>
          <cbc:Name>KDV</cbc:Name>
          <cbc:TaxTypeCode>0015</cbc:TaxTypeCode>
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
  </cac:PricingExchangeRate>`
    : "";

  const orderRefXml = input.orderId
    ? `
  <cac:OrderReference>
    <cbc:ID>${escapeXml(input.orderId)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(input.orderDate || issueDate)}</cbc:IssueDate>
  </cac:OrderReference>`
    : "";

  const eArchiveRefXml = isEArchive
    ? `
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(uuid)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>SendingType</cbc:DocumentTypeCode>
    <cbc:DocumentType>ELEKTRONIK</cbc:DocumentType>
  </cac:AdditionalDocumentReference>`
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
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2 UBL-Invoice-2.1.xsd">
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
  <cbc:LineCountNumeric>${rawLines.length}</cbc:LineCountNumeric>${orderRefXml}${eArchiveRefXml}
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
    <cac:Party>
      <cbc:WebsiteURI>${escapeXml(input.supplier.website || "")}</cbc:WebsiteURI>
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
      </cac:PartyTaxScheme>
      <cac:Contact>
        <cbc:Telephone>${escapeXml(input.supplier.phone || "")}</cbc:Telephone>
        <cbc:ElectronicMail>${escapeXml(input.supplier.email || "")}</cbc:ElectronicMail>
      </cac:Contact>${supplierPersonXml}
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
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(input.customer.taxOffice || "")}</cbc:Name>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:Contact>
        <cbc:Telephone>${escapeXml(input.customer.phone || "")}</cbc:Telephone>
        <cbc:ElectronicMail>${escapeXml(input.customer.email || "")}</cbc:ElectronicMail>
      </cac:Contact>${customerPersonXml}
    </cac:Party>
  </cac:AccountingCustomerParty>${exchangeRateXml}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${escapeXml(currency)}">${roundedTaxTotal.toFixed(2)}</cbc:TaxAmount>
${taxSubtotalsXml}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${(roundedSubTotal + roundedDiscount).toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${escapeXml(currency)}">${roundedSubTotal.toFixed(2)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${escapeXml(currency)}">${payableAmount.toFixed(2)}</cbc:TaxInclusiveAmount>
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
    codeStr === "0" ||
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

export async function testKolayConnection(creds: KolayCredentials, vkn: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const [creditRes, gbRes, pkRes, prefixRes] = await Promise.all([
    callKolaySoap("invoice", "getCustomerCreditCount", `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
    callKolaySoap("invoice", "getCustomerGBList", "", creds),
    callKolaySoap("invoice", "getCustomerPKList", "", creds),
    callKolaySoap("invoice", "getPrefixList", "", creds),
  ]);

  if (!creditRes.ok) {
    return {
      success: false,
      error: creditRes.fault || "Esila Efatura bağlantısı kurulamadı.",
    };
  }

  const creditReturn = creditRes.body?.return || {};
  const code = String(creditReturn.code ?? "");
  if (code && code !== "0" && code !== "200") {
    return {
      success: false,
      code,
      error: creditReturn.explanation || "Yetkilendirme veya kontör sorgulama hatası.",
    };
  }

  const parseAliasList = (res: any): string[] => {
    const ret = res?.body?.return;
    if (!ret) return [];
    const items = toArray(ret.users || ret.user || ret.aliases || ret);
    const list: string[] = [];
    for (const item of items) {
      if (typeof item === "string" && item.includes("urn:")) list.push(item);
      else if (item?.etiket) list.push(String(item.etiket));
      else if (item?.alias) list.push(String(item.alias));
      else if (item?.identifier) list.push(String(item.identifier));
    }
    return Array.from(new Set(list));
  };

  const prefixes = toArray(prefixRes?.body?.return?.prefixList || prefixRes?.body?.return)
    .map((p: any) => (typeof p === "string" ? p : p?.prefix || p?.code || ""))
    .filter(Boolean);

  return {
    success: true,
    code: code || "0",
    explanation: creditReturn.explanation || "Esila Efatura servisine başarıyla bağlanıldı.",
    totalCredit: Number(creditReturn.totalCredit) || 0,
    remainCredit: Number(creditReturn.remainCredit) || 0,
    gbAliases: parseAliasList(gbRes),
    pkAliases: parseAliasList(pkRes),
    prefixes,
  };
}

export async function checkTaxpayerOnKolay(creds: KolayCredentials, vknTckn: string) {
  const cleanVkn = String(vknTckn || "").replace(/\D/g, "");
  if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
    return { success: false, isEFaturaUser: false, aliases: [], error: "Geçerli 10 veya 11 haneli VKN/TCKN giriniz." };
  }

  const [isUserRes, aliasRes, queryUserRes] = await Promise.all([
    callKolaySoap("earchive", "isEFaturaUser", `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
    callKolaySoap("invoice", "getUserAliases", `<vknTcknList>${escapeXml(cleanVkn)}</vknTcknList>`, creds),
    callKolaySoap("query", "QueryUsers", `<startdate></startdate><finishDate></finishDate><vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds),
  ]);

  if (!isUserRes.ok && !aliasRes.ok && !queryUserRes.ok) {
    return {
      success: false,
      isEFaturaUser: false,
      aliases: [],
      error: isUserRes.fault || aliasRes.fault || queryUserRes.fault || "Mükellef sorgulanamadı.",
    };
  }

  const aliases: Array<{ alias: string; title?: string; type?: string }> = [];

  // Extract from QueryUsers
  const qUsers = toArray(queryUserRes?.body?.return?.users);
  for (const u of qUsers) {
    if (u?.etiket) {
      aliases.push({
        alias: String(u.etiket),
        title: u.unvan_ad ? String(u.unvan_ad) : undefined,
        type: u.etiketKayitTuru ? String(u.etiketKayitTuru) : (u.tip ? String(u.tip) : undefined),
      });
    }
  }

  // Extract from getUserAliases if QueryUsers was empty
  if (aliases.length === 0 && aliasRes.ok) {
    const retList = toArray(aliasRes?.body?.return);
    for (const item of retList) {
      const pkList = toArray(item?.receiverboxAliases || item?.pkAliases || item?.aliases);
      for (const pk of pkList) {
        const a = typeof pk === "string" ? pk : pk?.alias || pk?.etiket;
        if (a) {
          aliases.push({
            alias: String(a),
            title: item?.title ? String(item.title) : undefined,
            type: "PK",
          });
        }
      }
    }
  }

  const isUserRaw = String(isUserRes?.body?.return ?? "").toLowerCase();
  const isEFaturaUser = isUserRaw === "true" || isUserRaw === "1" || aliases.length > 0;

  return {
    success: true,
    vknTckn: cleanVkn,
    isEFaturaUser,
    recommendedChannel: isEFaturaUser ? ("E-Fatura" as const) : ("E-Arşiv" as const),
    defaultPkAlias: aliases[0]?.alias || "",
    title: aliases[0]?.title || "",
    aliases,
  };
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
  const prefix = (params.documentNoPrefix || (isEArchive ? "EAR" : "ESL")).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || (isEArchive ? "EAR" : "ESL");

  const docXml = `
    <${listTag}>
      <documentUUID>${escapeXml(params.documentUUID)}</documentUUID>
      <xmlContent><![CDATA[${escapeCdata(params.xmlContent)}]]></xmlContent>
      <sourceUrn>${escapeXml(params.sourceUrn || "")}</sourceUrn>
      <destinationUrn>${escapeXml(params.destinationUrn || "")}</destinationUrn>
      <documentNoPrefix>${escapeXml(prefix)}</documentNoPrefix>
      <localId>${escapeXml(params.localId || params.documentId || params.documentUUID)}</localId>
      <documentId>${escapeXml(useAutoNumber ? "" : (params.documentId || ""))}</documentId>
      <submitForApproval>false</submitForApproval>
      <documentDate>${escapeXml(params.documentDate)}</documentDate>
      <note>${escapeXml(params.note || "")}</note>
    </${listTag}>`;

  let service: "invoice" | "earchive" = isEArchive ? "earchive" : "invoice";
  let method = "sendInvoice";
  if (params.saveAsDraft && !isEArchive) {
    method = "saveToTaslak";
  } else if (useAutoNumber) {
    method = isEArchive ? "sendInvoiceWithoutId" : "sendInvoiceWithoutDocumentId";
  }

  const res = await callKolaySoap(service, method, docXml, creds);
  if (!res.ok) {
    return {
      success: false,
      code: String(res.status),
      explanation: res.fault || "Esila Efatura gönderim hatası.",
      rawResponse: res.rawXml,
    };
  }

  const ret = toArray(res.body?.return)[0] || {};
  const code = String(ret.code ?? "");
  const explanation = String(ret.explanation || "");
  const cause = String(ret.cause || "");
  const success = code === "0" || code === "200";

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

export async function queryDocumentsByDateRange(
  creds: KolayCredentials,
  params: {
    direction: "inbox" | "outbox";
    channel: "E-Fatura" | "E-Arşiv";
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD
    withXML?: "YES" | "NO" | "NONE" | "XML" | "PDF";
  }
) {
  const start = `${params.startDate.slice(0, 10)} 00:00:00`;
  const end = `${params.endDate.slice(0, 10)} 23:59:59`;
  const withXML = params.withXML || (params.direction === "inbox" ? "YES" : "NO");

  let res;
  if (params.channel === "E-Arşiv") {
    res = await callKolaySoap(
      "earchive",
      "QueryInvoicesWithDocumentDate",
      `<startDate>${escapeXml(start)}</startDate><endDate>${escapeXml(end)}</endDate><withXML>${escapeXml(withXML)}</withXML><minRecordId>0</minRecordId>`,
      creds,
      35000
    );
  } else {
    const method = params.direction === "inbox"
      ? "QueryInboxDocumentsWithDocumentDate"
      : "QueryOutboxDocumentsWithDocumentDate";
    res = await callKolaySoap(
      "query",
      method,
      `<startDate>${escapeXml(start)}</startDate><endDate>${escapeXml(end)}</endDate><documentType>1</documentType><queried>ALL</queried><withXML>${escapeXml(withXML)}</withXML><takenFromEntegrator>ALL</takenFromEntegrator><minRecordId>0</minRecordId>`,
      creds,
      35000
    );
  }

  if (!res.ok) {
    return { success: false, documents: [], error: res.fault || "Faturalar sorgulanamadı." };
  }

  const ret = res.body?.return || {};
  const queryState = Number(ret.queryState);
  if (Number.isFinite(queryState) && queryState !== 0 && !toArray(ret.documents).length) {
    return {
      success: false,
      documents: [],
      error: ret.stateExplanation || "Belge sorgulama başarısız oldu.",
    };
  }

  const docs = toArray(ret.documents).map((doc: any) => {
    const decoded = doc.document_content ? decodeBase64DocumentContent(String(doc.document_content)) : null;
    const mappedStatus = mapGibStatusCode(doc.state_code, doc.state_explanation, doc.cancelled, doc.response_code);
    return {
      documentUUID: String(doc.document_uuid || ""),
      documentID: String(doc.document_id || ""),
      envelopeUUID: String(doc.envelope_uuid || ""),
      profile: String(doc.document_profile || (params.channel === "E-Arşiv" ? "EARSIVFATURA" : "TEMELFATURA")),
      invoiceType: String(doc.document_type_code || "SATIS"),
      issueDate: String(doc.document_issue_date || doc.system_creation_time || "").slice(0, 10),
      sourceId: String(doc.source_id || ""),
      sourceTitle: String(doc.source_title || ""),
      sourceUrn: String(doc.source_urn || ""),
      destinationId: String(doc.destination_id || ""),
      destinationTitle: String(doc.destination_title || ""),
      destinationUrn: String(doc.destination_urn || ""),
      currency: String(doc.currency_code || "TRY"),
      amount: Number(doc.invoice_total || doc.taxInclusiveAmount || 0) || 0,
      subTotal: Number(doc.taxExlusiveAmount || doc.lineExtensionAmount || 0) || 0,
      taxTotal: Number(doc.taxAmount0015 || 0) || 0,
      stateCode: String(doc.state_code || ""),
      stateExplanation: String(doc.state_explanation || ""),
      status: mappedStatus,
      cancelled: String(doc.cancelled || ""),
      responseCode: String(doc.response_code || ""),
      xmlContent: decoded?.xmlText || "",
      channel: params.channel,
    };
  });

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
  const code = String(ret.code ?? "");
  const success = code === "0" || code === "200";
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
  const code = String(ret.code ?? "");
  const success = code === "0" || code === "200";
  return {
    success,
    code,
    explanation: String(ret.explanation || (success ? `Ticari fatura yanıtı (${codeVal}) gönderildi.` : "Yanıt gönderilemedi.")),
    error: success ? undefined : String(ret.explanation || ret.cause || "Uygulama yanıtı gönderilemedi."),
  };
}
