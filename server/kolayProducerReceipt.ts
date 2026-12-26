import zlib from "zlib";
import { XMLParser } from "fast-xml-parser";
import {
  KolayCredentials,
  UblPartyInfo,
  escapeXml,
  generateUuidV4,
} from "./kolayEntegrasyon.js";
import { resolveGibUnitCode, getGibUnitDef } from "../lib/gibTaxCodes";

export const KOLAY_VOUCHER_ENDPOINT =
  "https://servis.kolayentegrasyon.net/EArchiveVoucherService/EArchiveVoucherWS";
export const KOLAY_VOUCHER_NAMESPACE =
  "http://earchivevoucherservice.entegrator.com/";

export interface UblProducerReceiptLineInput {
  name: string;
  code?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  gvStopajRate?: number; // 0003 Gelir Vergisi Stopajı (%) — e.g., 2 or 4 (zirai), 1 or 2 (hayvansal)
  sgkRate?: number;      // SGK_PRIM Bağ-Kur / SGK Prim Kesintisi (%) — e.g., 2
  borsaRate?: number;    // 8001 Borsa Tescil Ücreti (%) — e.g., 0.1 or 0.2
  meraRate?: number;     // 9040 Mera Fonu (%) — e.g., 0.1
}

export interface UblProducerReceiptBuildInput {
  uuid?: string;
  documentId?: string;
  issueDate?: string;    // YYYY-MM-DD
  issueTime?: string;    // HH:mm:ss
  deliveryDate?: string; // Mal teslim tarihi (YYYY-MM-DD)
  sendingType?: "ELEKTRONIK" | "KAGIT";
  currency?: string;
  exchangeRate?: number;
  notes?: string[];
  supplier: UblPartyInfo; // Makbuzu düzenleyen tüccar / şirket (AccountingSupplierParty)
  producer: UblPartyInfo; // Malı satan üretici / çiftçi (AccountingCustomerParty — TCKN)
  lines: UblProducerReceiptLineInput[];
}

export interface ParsedUblProducerReceiptLine {
  code: string;
  productName: string;
  name: string;
  quantity: number;
  unit: string;
  unitCode: string;
  unitPrice: number;
  grossAmount: number;
  gvStopajRate: number;
  gvStopajAmount: number;
  sgkRate: number;
  sgkAmount: number;
  borsaRate: number;
  borsaAmount: number;
  meraRate: number;
  meraAmount: number;
  totalDeduction: number;
  netAmount: number;
}

export interface ParsedUblProducerReceiptSummary {
  documentId: string;
  uuid: string;
  issueDate: string;
  issueTime: string;
  deliveryDate: string;
  sendingType: "ELEKTRONIK" | "KAGIT";
  currency: string;
  exchangeRate: number;
  producerName: string;
  producerTaxNumber: string;
  producerTaxOffice: string;
  producerAddress: string;
  producerCity: string;
  producerDistrict: string;
  producerPostalZone: string;
  producerPhone: string;
  producerEmail: string;
  grossTotal: number;
  gvStopajTotal: number;
  sgkTotal: number;
  borsaTotal: number;
  meraTotal: number;
  deductionTotal: number;
  netPayable: number;
  notes: string;
  items: ParsedUblProducerReceiptLine[];
}

const voucherXmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
});

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}

function formatAmount(n: number, decimals = 2): string {
  return (Number.isFinite(n) ? n : 0).toFixed(decimals);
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

function readXmlText(node: any): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    return decodeBasicXmlEntities(String(node)).trim();
  }
  if (Array.isArray(node)) return readXmlText(node[0]);
  if (typeof node === "object" && "#text" in node) {
    return decodeBasicXmlEntities(String(node["#text"] ?? "")).trim();
  }
  return "";
}

function readXmlNum(node: any, fallback = 0): number {
  const raw = readXmlText(node);
  if (!raw) return fallback;
  const n = Number(raw.replace(/\s+/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

function normalizePostalZone(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length >= 5) return digits.slice(0, 5);
  return "34000";
}

function numberToTurkishWords(amount: number, currency = "TRY"): string {
  const ones = ["", "BİR", "İKİ", "ÜÇ", "DÖRT", "BEŞ", "ALTI", "YEDİ", "SEKİZ", "DOKUZ"];
  const tens = ["", "ON", "YİRMİ", "OTUZ", "KIRK", "ELLİ", "ALTMIŞ", "YETMİŞ", "SEKSEN", "DOKSAN"];
  const groups = ["", "BİN", "MİLYON", "MİLYAR"];

  const intToWords = (num: number): string => {
    if (num === 0) return "SIFIR";
    let n = Math.floor(num);
    let idx = 0;
    const parts: string[] = [];
    while (n > 0 && idx < groups.length) {
      const chunk = n % 1000;
      if (chunk > 0) {
        const h = Math.floor(chunk / 100);
        const t = Math.floor((chunk % 100) / 10);
        const o = chunk % 10;
        const seg: string[] = [];
        if (h === 1) seg.push("YÜZ");
        else if (h > 1) seg.push(ones[h], "YÜZ");
        if (t > 0) seg.push(tens[t]);
        if (o > 0) {
          if (!(idx === 1 && chunk === 1)) seg.push(ones[o]);
        }
        if (groups[idx]) seg.push(groups[idx]);
        parts.unshift(seg.join(" "));
      }
      n = Math.floor(n / 1000);
      idx++;
    }
    return parts.join(" ");
  };

  const abs = Math.abs(Number(amount) || 0);
  const whole = Math.floor(abs);
  const frac = Math.round((abs - whole) * 100);
  const currMap: Record<string, [string, string]> = {
    TRY: ["TÜRK LİRASI", "KURUŞ"],
    TL: ["TÜRK LİRASI", "KURUŞ"],
    USD: ["AMERİKAN DOLARI", "SENT"],
    EUR: ["EURO", "SENT"],
    GBP: ["İNGİLİZ STERLİNİ", "PENİ"],
  };
  const [major, minor] = currMap[currency.toUpperCase()] || [currency.toUpperCase(), "KURUŞ"];
  return frac > 0
    ? `${intToWords(whole)} ${major} ${intToWords(frac)} ${minor}`
    : `${intToWords(whole)} ${major}`;
}

function splitPersonName(fullName: string): { firstName: string; familyName: string } {
  const parts = String(fullName || "Üretici").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: parts[0] || "Üretici", familyName: parts[0] || "Üretici" };
  }
  return {
    firstName: parts.slice(0, -1).join(" "),
    familyName: parts[parts.length - 1],
  };
}

function buildPartyXml(party: UblPartyInfo, forcePerson = false): string {
  const taxNo = String(party.taxNumber || "11111111111").replace(/\D/g, "") || "11111111111";
  const isTckn = forcePerson || taxNo.length === 11;
  const schemeId = isTckn ? "TCKN" : "VKN";
  const displayName = String(party.name || (isTckn ? "Üretici" : "Firma")).trim();
  const { firstName, familyName } = splitPersonName(displayName);
  const street = String(party.address || "Merkez").trim() || "Merkez";
  const district = String(party.district || "Merkez").trim() || "Merkez";
  const city = String(party.city || "İstanbul").trim() || "İstanbul";
  const country = String(party.country || "Türkiye").trim() || "Türkiye";
  const postalZone = normalizePostalZone((party as any).postalZone);

  return `
      <cac:Party>
        ${party.website ? `<cbc:WebsiteURI>${escapeXml(party.website)}</cbc:WebsiteURI>` : ""}
        <cac:PartyIdentification>
          <cbc:ID schemeID="${schemeId}">${escapeXml(taxNo)}</cbc:ID>
        </cac:PartyIdentification>
        ${
          !isTckn
            ? `<cac:PartyName><cbc:Name>${escapeXml(displayName)}</cbc:Name></cac:PartyName>`
            : ""
        }
        <cac:PostalAddress>
          <cbc:StreetName>${escapeXml(street)}</cbc:StreetName>
          <cbc:CitySubdivisionName>${escapeXml(district)}</cbc:CitySubdivisionName>
          <cbc:CityName>${escapeXml(city)}</cbc:CityName>
          <cbc:PostalZone>${escapeXml(postalZone)}</cbc:PostalZone>
          <cac:Country><cbc:Name>${escapeXml(country)}</cbc:Name></cac:Country>
        </cac:PostalAddress>
        ${
          party.taxOffice
            ? `<cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>${escapeXml(party.taxOffice)}</cbc:Name></cac:TaxScheme></cac:PartyTaxScheme>`
            : ""
        }
        ${
          party.phone || party.email
            ? `<cac:Contact>
                ${party.phone ? `<cbc:Telephone>${escapeXml(party.phone)}</cbc:Telephone>` : ""}
                ${party.email ? `<cbc:ElectronicMail>${escapeXml(party.email)}</cbc:ElectronicMail>` : ""}
              </cac:Contact>`
            : ""
        }
        ${
          isTckn
            ? `<cac:Person>
                <cbc:FirstName>${escapeXml(firstName)}</cbc:FirstName>
                <cbc:FamilyName>${escapeXml(familyName)}</cbc:FamilyName>
              </cac:Person>`
            : ""
        }
      </cac:Party>`;
}

interface DeductionTaxEntry {
  code: "0003" | "SGK_PRIM" | "8001" | "9040";
  name: string;
  rate: number;
  taxableAmount: number;
  taxAmount: number;
}

const MM_TAX_META: Record<DeductionTaxEntry["code"], string> = {
  "0003": "GV.STOPAJI",
  SGK_PRIM: "SGK PRİM KESİNTİSİ",
  "8001": "BORSA TESCİL ÜCRETİ",
  "9040": "MERA FONU",
};

/**
 * Builds a GİB UBL-TR 1.2 compliant e-Müstahsil Makbuzu (CreditNote / MUSTAHSILMAKBUZ) XML
 */
export function buildUblTrProducerReceiptXml(input: UblProducerReceiptBuildInput): {
  xml: string;
  uuid: string;
  grossTotal: number;
  gvStopajTotal: number;
  sgkTotal: number;
  borsaTotal: number;
  meraTotal: number;
  deductionTotal: number;
  netPayable: number;
  computedLines: ParsedUblProducerReceiptLine[];
} {
  const uuid = input.uuid || generateUuidV4();
  const now = new Date();
  const issueDate = (input.issueDate || now.toISOString().slice(0, 10)).slice(0, 10);
  const issueTime = (input.issueTime || now.toTimeString().slice(0, 8)).slice(0, 8);
  const deliveryDate = (input.deliveryDate || issueDate).slice(0, 10);
  const sendingType: "ELEKTRONIK" | "KAGIT" =
    input.sendingType === "KAGIT" ? "KAGIT" : "ELEKTRONIK";
  const currency = (input.currency || "TRY").toUpperCase();
  const exchangeRate =
    currency !== "TRY" && Number(input.exchangeRate) > 0
      ? Number(input.exchangeRate)
      : 1;

  const rawLines =
    Array.isArray(input.lines) && input.lines.length > 0
      ? input.lines
      : [{ name: "Zirai Ürün Alımı", quantity: 1, unit: "KGM", unitPrice: 0, gvStopajRate: 2 }];

  let grossTotal = 0;
  let gvStopajTotal = 0;
  let sgkTotal = 0;
  let borsaTotal = 0;
  let meraTotal = 0;

  const docTaxBuckets = new Map<string, DeductionTaxEntry>();
  const addToBucket = (entry: DeductionTaxEntry) => {
    const key = `${entry.code}_${entry.rate.toFixed(4)}`;
    const prev = docTaxBuckets.get(key);
    if (prev) {
      prev.taxableAmount = round2(prev.taxableAmount + entry.taxableAmount);
      prev.taxAmount = round2(prev.taxAmount + entry.taxAmount);
    } else {
      docTaxBuckets.set(key, { ...entry });
    }
  };

  const computedLines: ParsedUblProducerReceiptLine[] = [];
  const creditNoteLinesXml: string[] = [];

  rawLines.forEach((line, idx) => {
    const qty = Math.max(0.0001, Number(line.quantity) || 1);
    const unitCode = resolveGibUnitCode(line.unit || "KGM");
    const unitDef = getGibUnitDef(unitCode);
    const unitPrice = Math.max(0, Number(line.unitPrice) || 0);
    const grossAmount = round2(qty * unitPrice);

    const gvStopajRate = Math.max(0, Number(line.gvStopajRate) || 0);
    const sgkRate = Math.max(0, Number(line.sgkRate) || 0);
    const borsaRate = Math.max(0, Number(line.borsaRate) || 0);
    const meraRate = Math.max(0, Number(line.meraRate) || 0);

    const gvStopajAmount = round2((grossAmount * gvStopajRate) / 100);
    const sgkAmount = round2((grossAmount * sgkRate) / 100);
    const borsaAmount = round2((grossAmount * borsaRate) / 100);
    const meraAmount = round2((grossAmount * meraRate) / 100);
    const lineDeduction = round2(gvStopajAmount + sgkAmount + borsaAmount + meraAmount);
    const lineNet = round2(Math.max(0, grossAmount - lineDeduction));

    grossTotal = round2(grossTotal + grossAmount);
    gvStopajTotal = round2(gvStopajTotal + gvStopajAmount);
    sgkTotal = round2(sgkTotal + sgkAmount);
    borsaTotal = round2(borsaTotal + borsaAmount);
    meraTotal = round2(meraTotal + meraAmount);

    const lineTaxes: DeductionTaxEntry[] = [];
    // Always include 0003 Gelir Vergisi Stopajı subtotal (even if 0%) per GİB e-MM Schematron
    lineTaxes.push({
      code: "0003",
      name: MM_TAX_META["0003"],
      rate: gvStopajRate,
      taxableAmount: grossAmount,
      taxAmount: gvStopajAmount,
    });
    if (sgkRate > 0 || sgkAmount > 0) {
      lineTaxes.push({
        code: "SGK_PRIM",
        name: MM_TAX_META.SGK_PRIM,
        rate: sgkRate,
        taxableAmount: grossAmount,
        taxAmount: sgkAmount,
      });
    }
    if (borsaRate > 0 || borsaAmount > 0) {
      lineTaxes.push({
        code: "8001",
        name: MM_TAX_META["8001"],
        rate: borsaRate,
        taxableAmount: grossAmount,
        taxAmount: borsaAmount,
      });
    }
    if (meraRate > 0 || meraAmount > 0) {
      lineTaxes.push({
        code: "9040",
        name: MM_TAX_META["9040"],
        rate: meraRate,
        taxableAmount: grossAmount,
        taxAmount: meraAmount,
      });
    }

    for (const t of lineTaxes) addToBucket(t);

    const lineTaxSubtotalsXml = lineTaxes
      .map(
        (t, seqIdx) => `
        <cac:TaxSubtotal>
          <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${formatAmount(t.taxableAmount)}</cbc:TaxableAmount>
          <cbc:TaxAmount currencyID="${escapeXml(currency)}">${formatAmount(t.taxAmount)}</cbc:TaxAmount>
          <cbc:CalculationSequenceNumeric>${seqIdx + 1}</cbc:CalculationSequenceNumeric>
          <cbc:Percent>${formatAmount(t.rate, 2)}</cbc:Percent>
          <cac:TaxCategory>
            <cac:TaxScheme>
              <cbc:Name>${escapeXml(t.name)}</cbc:Name>
              <cbc:TaxTypeCode>${escapeXml(t.code)}</cbc:TaxTypeCode>
            </cac:TaxScheme>
          </cac:TaxCategory>
        </cac:TaxSubtotal>`
      )
      .join("");

    computedLines.push({
      code: String(line.code || "").trim(),
      productName: String(line.name || "Zirai Ürün").trim(),
      name: String(line.name || "Zirai Ürün").trim(),
      quantity: qty,
      unit: unitDef?.name || unitCode,
      unitCode,
      unitPrice: round4(unitPrice),
      grossAmount,
      gvStopajRate,
      gvStopajAmount,
      sgkRate,
      sgkAmount,
      borsaRate,
      borsaAmount,
      meraRate,
      meraAmount,
      totalDeduction: lineDeduction,
      netAmount: lineNet,
    });

    creditNoteLinesXml.push(`
    <cac:CreditNoteLine>
      <cbc:ID>${idx + 1}</cbc:ID>
      <cbc:CreditedQuantity unitCode="${escapeXml(unitCode)}">${qty}</cbc:CreditedQuantity>
      <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${formatAmount(grossAmount)}</cbc:LineExtensionAmount>
      <cac:TaxTotal>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${formatAmount(lineDeduction)}</cbc:TaxAmount>${lineTaxSubtotalsXml}
      </cac:TaxTotal>
      <cac:Item>
        <cbc:Name>${escapeXml(line.name || "Zirai Ürün")}</cbc:Name>
        ${
          line.code
            ? `<cac:SellersItemIdentification><cbc:ID>${escapeXml(line.code)}</cbc:ID></cac:SellersItemIdentification>`
            : ""
        }
      </cac:Item>
      <cac:Price>
        <cbc:PriceAmount currencyID="${escapeXml(currency)}">${formatAmount(unitPrice, 4)}</cbc:PriceAmount>
      </cac:Price>
    </cac:CreditNoteLine>`);
  });

  const deductionTotal = round2(gvStopajTotal + sgkTotal + borsaTotal + meraTotal);
  const netPayable = round2(Math.max(0, grossTotal - deductionTotal));

  const docTaxEntries = Array.from(docTaxBuckets.values());
  const docTaxSubtotalsXml = docTaxEntries
    .map(
      (t, seqIdx) => `
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${escapeXml(currency)}">${formatAmount(t.taxableAmount)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${escapeXml(currency)}">${formatAmount(t.taxAmount)}</cbc:TaxAmount>
        <cbc:CalculationSequenceNumeric>${seqIdx + 1}</cbc:CalculationSequenceNumeric>
        <cbc:Percent>${formatAmount(t.rate, 2)}</cbc:Percent>
        <cac:TaxCategory>
          <cac:TaxScheme>
            <cbc:Name>${escapeXml(t.name)}</cbc:Name>
            <cbc:TaxTypeCode>${escapeXml(t.code)}</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>`
    )
    .join("");

  const supplierTaxNo = String(input.supplier.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
  const supplierScheme = supplierTaxNo.length === 11 ? "TCKN" : "VKN";

  const notesList = [
    ...(input.notes || []).map((n) => String(n || "").trim()).filter(Boolean),
    `YALNIZ : ${numberToTurkishWords(netPayable, currency)}`,
  ];
  const notesXml = notesList
    .map((n) => `  <cbc:Note>${escapeXml(n)}</cbc:Note>`)
    .join("\n");

  const docIdXml = input.documentId
    ? `  <cbc:ID>${escapeXml(input.documentId)}</cbc:ID>\n`
    : `  <cbc:ID/>\n`;

  const exchangeRateXml =
    currency !== "TRY"
      ? `
  <cac:PricingExchangeRate>
    <cbc:SourceCurrencyCode>${escapeXml(currency)}</cbc:SourceCurrencyCode>
    <cbc:TargetCurrencyCode>TRY</cbc:TargetCurrencyCode>
    <cbc:CalculationRate>${formatAmount(exchangeRate, 4)}</cbc:CalculationRate>
  </cac:PricingExchangeRate>`
      : "";

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2 UBL-CreditNote-2.1.xsd">
  <ext:UBLExtensions>
    <ext:UBLExtension>
      <ext:ExtensionContent/>
    </ext:UBLExtension>
  </ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>EARSIVBELGE</cbc:ProfileID>
${docIdXml}  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${escapeXml(uuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(issueTime)}</cbc:IssueTime>
  <cbc:CreditNoteTypeCode>MUSTAHSILMAKBUZ</cbc:CreditNoteTypeCode>
${notesXml}
  <cbc:DocumentCurrencyCode>${escapeXml(currency)}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${computedLines.length}</cbc:LineCountNumeric>
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(sendingType)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>GONDERIM_SEKLI</cbc:DocumentTypeCode>
  </cac:AdditionalDocumentReference>
  <cac:AdditionalDocumentReference>
    <cbc:ID>${escapeXml(deliveryDate)}</cbc:ID>
    <cbc:IssueDate>${escapeXml(deliveryDate)}</cbc:IssueDate>
    <cbc:DocumentTypeCode>TESLIMTARIHI</cbc:DocumentTypeCode>
  </cac:AdditionalDocumentReference>
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${escapeXml(supplierTaxNo)}</cbc:ID>
    <cac:SignatoryParty>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${supplierScheme}">${escapeXml(supplierTaxNo)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(input.supplier.address || "Merkez")}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(input.supplier.district || "Merkez")}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(input.supplier.city || "İstanbul")}</cbc:CityName>
        <cbc:PostalZone>${escapeXml(normalizePostalZone((input.supplier as any).postalZone))}</cbc:PostalZone>
        <cac:Country><cbc:Name>${escapeXml(input.supplier.country || "Türkiye")}</cbc:Name></cac:Country>
      </cac:PostalAddress>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment>
      <cac:ExternalReference>
        <cbc:URI>#Signature_${escapeXml(uuid)}</cbc:URI>
      </cac:ExternalReference>
    </cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:AccountingSupplierParty>${buildPartyXml(input.supplier, false)}
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>${buildPartyXml(input.producer, true)}
  </cac:AccountingCustomerParty>${exchangeRateXml}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${escapeXml(currency)}">${formatAmount(deductionTotal)}</cbc:TaxAmount>${docTaxSubtotalsXml}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${formatAmount(grossTotal)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${escapeXml(currency)}">${formatAmount(grossTotal)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${escapeXml(currency)}">${formatAmount(grossTotal)}</cbc:TaxInclusiveAmount>
    <cbc:AllowanceTotalAmount currencyID="${escapeXml(currency)}">${formatAmount(deductionTotal)}</cbc:AllowanceTotalAmount>
    <cbc:PayableAmount currencyID="${escapeXml(currency)}">${formatAmount(netPayable)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${creditNoteLinesXml.join("")}
</CreditNote>`;

  return {
    xml,
    uuid,
    grossTotal,
    gvStopajTotal,
    sgkTotal,
    borsaTotal,
    meraTotal,
    deductionTotal,
    netPayable,
    computedLines,
  };
}

/**
 * Parses a UBL-TR CreditNote (e-Müstahsil Makbuzu) XML into structured items, deductions, and party metadata
 */
export function parseUblProducerReceiptXml(xmlText: string): ParsedUblProducerReceiptSummary | null {
  if (!xmlText || typeof xmlText !== "string" || !xmlText.includes("CreditNote")) return null;
  try {
    const parsed = voucherXmlParser.parse(xmlText);
    const cn =
      parsed?.CreditNote ||
      Object.values(parsed || {}).find(
        (v: any) => v && typeof v === "object" && (v.CreditNoteLine || v.CreditNoteTypeCode)
      );
    if (!cn || typeof cn !== "object") return null;

    const documentId = readXmlText(cn.ID);
    const uuid = readXmlText(cn.UUID);
    const issueDate = readXmlText(cn.IssueDate).slice(0, 10);
    const issueTime = readXmlText(cn.IssueTime).slice(0, 8);
    const currency = (readXmlText(cn.DocumentCurrencyCode) || "TRY").toUpperCase();
    const exchangeRate =
      readXmlNum(cn.PricingExchangeRate?.CalculationRate, 0) ||
      (currency === "TRY" ? 1 : 1);

    let deliveryDate = issueDate;
    let sendingType: "ELEKTRONIK" | "KAGIT" = "ELEKTRONIK";
    for (const ref of toArray(cn.AdditionalDocumentReference)) {
      const typeCode = readXmlText(ref?.DocumentTypeCode).toUpperCase();
      if (typeCode === "TESLIMTARIHI") {
        deliveryDate = (readXmlText(ref?.IssueDate) || readXmlText(ref?.ID) || issueDate).slice(0, 10);
      } else if (typeCode === "GONDERIM_SEKLI") {
        const val = readXmlText(ref?.ID).toUpperCase();
        sendingType = val === "KAGIT" ? "KAGIT" : "ELEKTRONIK";
      }
    }

    const notes = toArray(cn.Note)
      .map((n: any) => readXmlText(n))
      .filter((n) => n && !/^YALNIZ\s*:/i.test(n))
      .join(" | ");

    let gvStopajTotal = 0;
    let sgkTotal = 0;
    let borsaTotal = 0;
    let meraTotal = 0;

    const rawLines = toArray(cn.CreditNoteLine);
    const items: ParsedUblProducerReceiptLine[] = rawLines.map((line: any) => {
      const itemNode = line?.Item || {};
      const itemName =
        readXmlText(itemNode.Name) ||
        readXmlText(itemNode.Description) ||
        "Zirai Ürün";
      const code =
        readXmlText(itemNode.SellersItemIdentification?.ID) ||
        readXmlText(itemNode.BuyersItemIdentification?.ID) ||
        "";

      const qtyNode = line?.CreditedQuantity;
      const quantity = readXmlNum(qtyNode, 1) || 1;
      const unitCode = String(qtyNode?.["@_unitCode"] || "KGM").trim().toUpperCase();
      const unitDef = getGibUnitDef(unitCode);

      const grossAmount = round2(readXmlNum(line?.LineExtensionAmount, 0));
      let unitPrice = readXmlNum(line?.Price?.PriceAmount, 0);
      if (!unitPrice && quantity > 0 && grossAmount > 0) {
        unitPrice = grossAmount / quantity;
      }

      let gvStopajRate = 0;
      let gvStopajAmount = 0;
      let sgkRate = 0;
      let sgkAmount = 0;
      let borsaRate = 0;
      let borsaAmount = 0;
      let meraRate = 0;
      let meraAmount = 0;

      for (const tt of toArray(line?.TaxTotal)) {
        for (const sub of toArray(tt?.TaxSubtotal)) {
          const schemeCode = readXmlText(sub?.TaxCategory?.TaxScheme?.TaxTypeCode).toUpperCase();
          const schemeName = readXmlText(sub?.TaxCategory?.TaxScheme?.Name).toUpperCase();
          const amt = round2(readXmlNum(sub?.TaxAmount, 0));
          const pct = readXmlNum(sub?.Percent, 0) || readXmlNum(sub?.TaxCategory?.Percent, 0);

          if (schemeCode === "0003" || schemeName.includes("STOPAJ") || schemeName.includes("GELİR")) {
            gvStopajRate = pct;
            gvStopajAmount = round2(gvStopajAmount + amt);
          } else if (schemeCode === "SGK_PRIM" || schemeName.includes("SGK") || schemeName.includes("BAĞ")) {
            sgkRate = pct;
            sgkAmount = round2(sgkAmount + amt);
          } else if (schemeCode === "8001" || schemeName.includes("BORSA")) {
            borsaRate = pct;
            borsaAmount = round2(borsaAmount + amt);
          } else if (schemeCode === "9040" || schemeName.includes("MERA")) {
            meraRate = pct;
            meraAmount = round2(meraAmount + amt);
          }
        }
      }

      const totalDeduction = round2(gvStopajAmount + sgkAmount + borsaAmount + meraAmount);
      const netAmount = round2(Math.max(0, grossAmount - totalDeduction));

      gvStopajTotal = round2(gvStopajTotal + gvStopajAmount);
      sgkTotal = round2(sgkTotal + sgkAmount);
      borsaTotal = round2(borsaTotal + borsaAmount);
      meraTotal = round2(meraTotal + meraAmount);

      return {
        code,
        productName: itemName,
        name: itemName,
        quantity,
        unit: unitDef?.name || unitCode,
        unitCode,
        unitPrice: round4(unitPrice),
        grossAmount,
        gvStopajRate,
        gvStopajAmount,
        sgkRate,
        sgkAmount,
        borsaRate,
        borsaAmount,
        meraRate,
        meraAmount,
        totalDeduction,
        netAmount,
      };
    });

    // If line-level TaxTotals were absent, read doc-level TaxTotal
    if (gvStopajTotal + sgkTotal + borsaTotal + meraTotal === 0) {
      for (const tt of toArray(cn.TaxTotal)) {
        for (const sub of toArray(tt?.TaxSubtotal)) {
          const schemeCode = readXmlText(sub?.TaxCategory?.TaxScheme?.TaxTypeCode).toUpperCase();
          const schemeName = readXmlText(sub?.TaxCategory?.TaxScheme?.Name).toUpperCase();
          const amt = round2(readXmlNum(sub?.TaxAmount, 0));
          if (schemeCode === "0003" || schemeName.includes("STOPAJ")) gvStopajTotal = round2(gvStopajTotal + amt);
          else if (schemeCode === "SGK_PRIM" || schemeName.includes("SGK")) sgkTotal = round2(sgkTotal + amt);
          else if (schemeCode === "8001" || schemeName.includes("BORSA")) borsaTotal = round2(borsaTotal + amt);
          else if (schemeCode === "9040" || schemeName.includes("MERA")) meraTotal = round2(meraTotal + amt);
        }
      }
    }

    const lmt = cn.LegalMonetaryTotal || {};
    const grossTotal = round2(
      readXmlNum(lmt.LineExtensionAmount, 0) ||
        items.reduce((s, it) => s + it.grossAmount, 0)
    );
    const deductionTotal = round2(
      gvStopajTotal + sgkTotal + borsaTotal + meraTotal ||
        readXmlNum(lmt.AllowanceTotalAmount, 0)
    );
    const netPayable = round2(
      readXmlNum(lmt.PayableAmount, 0) || Math.max(0, grossTotal - deductionTotal)
    );

    const custParty = cn.AccountingCustomerParty?.Party || {};
    const personName = [
      readXmlText(custParty.Person?.FirstName),
      readXmlText(custParty.Person?.MiddleName),
      readXmlText(custParty.Person?.FamilyName),
    ]
      .filter(Boolean)
      .join(" ")
      .trim();
    const producerName = readXmlText(custParty.PartyName?.Name) || personName || "";

    let producerTaxNumber = "";
    for (const pid of toArray(custParty.PartyIdentification)) {
      const val = readXmlText(pid?.ID);
      const scheme = String(pid?.ID?.["@_schemeID"] || "").toUpperCase();
      if (scheme === "TCKN" || scheme === "VKN") {
        producerTaxNumber = val;
        break;
      }
      if (!producerTaxNumber && /^\d{10,11}$/.test(val)) producerTaxNumber = val;
    }

    const addr = custParty.PostalAddress || {};
    const producerAddress = [
      readXmlText(addr.StreetName),
      readXmlText(addr.BuildingName),
      readXmlText(addr.BuildingNumber),
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    return {
      documentId,
      uuid,
      issueDate,
      issueTime,
      deliveryDate,
      sendingType,
      currency,
      exchangeRate,
      producerName,
      producerTaxNumber,
      producerTaxOffice: readXmlText(custParty.PartyTaxScheme?.TaxScheme?.Name),
      producerAddress,
      producerCity: readXmlText(addr.CityName),
      producerDistrict: readXmlText(addr.CitySubdivisionName),
      producerPostalZone: readXmlText(addr.PostalZone),
      producerPhone: readXmlText(custParty.Contact?.Telephone),
      producerEmail: readXmlText(custParty.Contact?.ElectronicMail),
      grossTotal,
      gvStopajTotal,
      sgkTotal,
      borsaTotal,
      meraTotal,
      deductionTotal,
      netPayable,
      notes,
      items,
    };
  } catch {
    return null;
  }
}

function decodeBase64VoucherContent(base64Str?: string): { xmlText?: string; isPdf?: boolean; rawBuffer?: Buffer } {
  if (!base64Str || typeof base64Str !== "string") return {};
  try {
    const buf = Buffer.from(base64Str.trim(), "base64");
    if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
      return { isPdf: true, rawBuffer: buf };
    }
    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      const gunzipped = zlib.gunzipSync(buf).toString("utf8");
      return { xmlText: gunzipped, rawBuffer: buf };
    }
    const text = buf.toString("utf8");
    if (text.includes("<CreditNote") || text.includes("<?xml") || text.includes("<html") || text.includes("<HTML")) {
      return { xmlText: text, rawBuffer: buf };
    }
    return { rawBuffer: buf };
  } catch {
    return {};
  }
}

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

function isKolaySuccessCode(code?: string, explanation?: string, cause?: string): boolean {
  const cleanCode = String(code ?? "").trim();
  const combined = `${explanation || ""} ${cause || ""}`.toLowerCase();
  if (cleanCode === "0" || cleanCode === "200" || cleanCode === "000") return true;
  if (
    !cleanCode &&
    (combined.includes("başarı") || combined.includes("basari") || combined.includes("tamamlan"))
  ) {
    return true;
  }
  return false;
}

function mapMmStatusCode(
  stateCode?: string | number,
  stateExplanation?: string,
  cancelled?: string
): string {
  if (String(cancelled || "").toLowerCase() === "evet" || String(cancelled || "") === "1" || String(cancelled || "").toLowerCase() === "true") {
    return "İptal Edildi";
  }
  const code = String(stateCode ?? "").trim();
  const exp = String(stateExplanation || "").toLowerCase();
  if (exp.includes("iptal")) return "İptal Edildi";
  if (exp.includes("hata") || exp.includes("başarısız") || exp.includes("geçersiz")) return "Hatalı";
  if (code === "1300" || exp.includes("onaylan") || exp.includes("raporlan") || exp.includes("tamamlan")) {
    return "Onaylandı";
  }
  if (code === "1000" || code === "1100" || code === "1200" || exp.includes("kuyruk") || exp.includes("bekl")) {
    return "Bekliyor";
  }
  return "Gönderildi";
}

export async function callKolayVoucherSoap(
  methodName: string,
  innerBodyXml: string,
  creds: KolayCredentials,
  timeoutMs = 25000
): Promise<{ ok: boolean; status: number; rawXml: string; body: any; fault: string | null }> {
  const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tns="${KOLAY_VOUCHER_NAMESPACE}">
  <soap:Header/>
  <soap:Body>
    <tns:${methodName}>
      ${innerBodyXml}
    </tns:${methodName}>
  </soap:Body>
</soap:Envelope>`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(KOLAY_VOUCHER_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/soap+xml; charset=utf-8",
        Accept: "application/soap+xml, text/xml, */*",
        Username: creds.username,
        Password: creds.password,
      },
      body: envelope,
      signal: controller.signal,
    });

    const rawXml = await res.text();
    let parsed: any = null;
    try {
      parsed = voucherXmlParser.parse(rawXml);
    } catch {
      parsed = null;
    }

    const fault = extractSoapFault(parsed, rawXml, res.status);
    const body = parsed?.Envelope?.Body?.[`${methodName}Response`] || parsed?.Envelope?.Body || {};
    return { ok: res.ok && !fault, status: res.status, rawXml, body, fault };
  } catch (err: any) {
    const isAbort = err?.name === "AbortError";
    return {
      ok: false,
      status: 0,
      rawXml: "",
      body: {},
      fault: isAbort
        ? "Esila Efatura e-Müstahsil servisi zaman aşımına uğradı."
        : `Bağlantı hatası: ${err?.message || String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface MmPrefixOption {
  prefix: string;
  rawKey?: string;
  active: boolean;
  lastDocumentId?: string;
  lastDocumentDate?: string;
  nextSequence?: number;
  nextDocumentId?: string;
}

function extractSeqFromId(docId?: string): number | undefined {
  const clean = String(docId || "").trim().toUpperCase();
  const m = clean.match(/^[A-Z0-9]{3}\d{4}(\d{1,9})$/);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? n : undefined;
}

function formatNextMmId(prefix3: string, yearStr: string, nextSeq?: number): string | undefined {
  if (!prefix3 || !nextSeq || !Number.isFinite(nextSeq) || nextSeq <= 0) return undefined;
  return `${prefix3}${yearStr}${String(nextSeq).padStart(9, "0")}`;
}

export async function fetchMmPrefixesFromKolay(creds: KolayCredentials, vkn?: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const yearStr = String(new Date().getFullYear());
  const res = await callKolayVoucherSoap("getMMPrefixList", "", creds, 15000);
  if (!res.ok) {
    return {
      success: false,
      prefixes: [] as MmPrefixOption[],
      defaultPrefix: "",
      defaultNextSeq: undefined as number | undefined,
      defaultNextDocumentId: undefined as string | undefined,
      error: res.fault || "E-Müstahsil serileri web servisten alınamadı.",
    };
  }

  const ret = res.body?.return || {};
  const rawList = toArray(ret.documents || ret.prefixList || ret.prefixCodeList || ret);
  const byPrefix = new Map<string, MmPrefixOption>();

  for (const entry of rawList) {
    if (!entry) continue;
    let rawVal = "";
    let active = true;

    if (typeof entry === "string") {
      rawVal = entry.trim();
    } else if (typeof entry === "object") {
      rawVal = String(
        entry.document_id ||
          entry.prefixKey ||
          entry.prefix ||
          entry.code ||
          entry.reserved1 ||
          entry.reserved2 ||
          entry.local_id ||
          entry.document_profile ||
          ""
      ).trim();

      const activeRaw = entry.active ?? entry.isOk ?? entry.state_code ?? entry.reserved3;
      if (activeRaw !== undefined && activeRaw !== null && activeRaw !== "") {
        const s = String(activeRaw).trim().toLowerCase();
        if (s === "false" || s === "0" || s === "pasif" || s === "passive" || s === "iptal") {
          active = false;
        }
      }
      const cancelStr = String(entry.cancelled || "").trim().toLowerCase();
      if (cancelStr === "yes" || cancelStr === "true" || cancelStr === "1") {
        active = false;
      }
    }

    if (!rawVal) continue;
    const cleaned = rawVal.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const match = cleaned.match(/([A-Z0-9]{3})(?:20\d{2})?/);
    if (!match) continue;
    const prefix3 = match[1];
    if (!/^[A-Z0-9]{3}$/.test(prefix3)) continue;

    const existing = byPrefix.get(prefix3);
    if (!existing || (active && !existing.active)) {
      byPrefix.set(prefix3, { prefix: prefix3, rawKey: cleaned, active });
    }
  }

  const list = Array.from(byPrefix.values()).sort((a, b) => Number(b.active) - Number(a.active));

  // Enrich active prefixes with last document ID, date, and next sequence via getLastMMIdAndDate
  if (cleanVkn && list.length > 0) {
    const queryLastIds = async (useYearSuffix: boolean) => {
      const prefixArgs = list
        .slice(0, 10)
        .map((p) => {
          const arg = useYearSuffix ? `${p.prefix}${yearStr}` : p.prefix;
          return `<documentIdPrefix>${escapeXml(arg)}</documentIdPrefix>`;
        })
        .join("");

      const lastRes = await callKolayVoucherSoap(
        "getLastMMIdAndDate",
        `<source_id>${escapeXml(cleanVkn)}</source_id>${prefixArgs}`,
        creds,
        12000
      );
      let matchedAny = false;
      if (lastRes.ok) {
        for (const d of toArray(lastRes.body?.return?.documents)) {
          const docId = String(d?.document_id || "").trim().toUpperCase();
          const docDate = String(d?.document_issue_date || d?.system_creation_time || "").slice(0, 10);
          if (docId.length >= 3) {
            const match = list.find((p) => p.prefix === docId.slice(0, 3));
            if (match) {
              matchedAny = true;
              match.lastDocumentId = docId;
              if (docDate) match.lastDocumentDate = docDate;
              const seq = extractSeqFromId(docId);
              if (seq !== undefined) {
                match.nextSequence = seq + 1;
                match.nextDocumentId = formatNextMmId(match.prefix, yearStr, seq + 1);
              }
            }
          }
        }
      }
      return matchedAny;
    };

    try {
      const foundWithYear = await queryLastIds(true);
      if (!foundWithYear) {
        await queryLastIds(false);
      }
    } catch {
      // ignore enrichment error, prefix list itself is still valid
    }

    for (const p of list) {
      if (!p.nextSequence) {
        p.nextSequence = 1;
        p.nextDocumentId = formatNextMmId(p.prefix, yearStr, 1);
      }
    }
  }

  const def = list.find((p) => p.active) || list[0];
  return {
    success: true,
    prefixes: list,
    defaultPrefix: def?.prefix || "",
    defaultNextSeq: def?.nextSequence,
    defaultNextDocumentId: def?.nextDocumentId,
  };
}

export async function getMmCreditCountOnKolay(creds: KolayCredentials, vkn: string) {
  const cleanVkn = String(vkn || "").replace(/\D/g, "");
  const res = await callKolayVoucherSoap(
    "getCustomerCreditCount",
    `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`,
    creds,
    12000
  );
  if (!res.ok) {
    return { success: false, error: res.fault || "Kontör sorgulanamadı." };
  }
  const ret = res.body?.return || {};
  return {
    success: true,
    totalCredit: Number(ret.totalCredit) || 0,
    remainCredit: Number(ret.remainCredit) || 0,
    explanation: String(ret.explanation || ""),
  };
}

export async function controlMmXmlOnKolay(creds: KolayCredentials, xmlContent: string) {
  const res = await callKolayVoucherSoap(
    "controlXmlMm",
    `<voucherXml>${escapeXml(xmlContent)}</voucherXml>`,
    creds,
    20000
  );
  if (!res.ok) {
    return { success: false, code: "", explanation: res.fault || "XML kontrolü yapılamadı.", cause: "" };
  }
  const ret = toArray(res.body?.return)[0] || {};
  const code = String(ret.code ?? "").trim();
  const explanation = String(ret.explanation || "");
  const cause = String(ret.cause || "");
  const success = isKolaySuccessCode(code, explanation, cause);
  return {
    success,
    code,
    explanation: explanation || (success ? "e-Müstahsil XML Şematron doğrulamasından geçti." : "XML doğrulama hatası."),
    cause,
  };
}

export async function sendMmToKolay(
  creds: KolayCredentials,
  params: {
    documentUUID: string;
    xmlContent: string;
    sourceUrn?: string;
    destinationUrn?: string;
    documentNoPrefix?: string;
    localId?: string;
    documentId?: string;
    documentDate?: string;
    note?: string;
    autoGenerateNumber?: boolean;
    saveAsDraft?: boolean;
    isUpdate?: boolean;
  }
) {
  const issueDate = (params.documentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const year = issueDate.slice(0, 4) || String(new Date().getFullYear());
  const rawPrefix = String(params.documentNoPrefix || "EMM")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const prefix3 = (rawPrefix.slice(0, 3) || "EMM").padEnd(3, "A");
  const prefix7 = `${prefix3}${year}`;
  const methodName = params.isUpdate ? "updateMM" : "sendMM";

  const execute = async (usedPrefix: string) => {
    const innerXml = `
      <voucherXMLList>
        <documentUUID>${escapeXml(params.documentUUID)}</documentUUID>
        <xmlContent>${escapeXml(params.xmlContent)}</xmlContent>
        ${params.sourceUrn ? `<sourceUrn>${escapeXml(params.sourceUrn)}</sourceUrn>` : ""}
        ${params.destinationUrn ? `<destinationUrn>${escapeXml(params.destinationUrn)}</destinationUrn>` : ""}
        <documentNoPrefix>${escapeXml(usedPrefix)}</documentNoPrefix>
        <localId>${escapeXml(params.localId || params.documentUUID)}</localId>
        <documentId>${escapeXml(params.autoGenerateNumber ? "" : (params.documentId || ""))}</documentId>
        <submitForApproval>${params.saveAsDraft ? "true" : "false"}</submitForApproval>
        <documentDate>${escapeXml(issueDate)}</documentDate>
        <note>${escapeXml(params.note || "")}</note>
      </voucherXMLList>`;
    return callKolayVoucherSoap(methodName, innerXml, creds, 30000);
  };

  let res = await execute(prefix3);
  if (!res.ok) {
    return {
      success: false,
      code: "",
      explanation: res.fault || "e-Müstahsil Makbuzu gönderilemedi.",
      cause: "",
      documentUUID: params.documentUUID,
      documentID: params.documentId || "",
    };
  }

  let ret = toArray(res.body?.return)[0] || {};
  let code = String(ret.code ?? "").trim();
  let explanation = String(ret.explanation || "");
  let cause = String(ret.cause || "");
  let success = isKolaySuccessCode(code, explanation, cause);

  if (!success) {
    const errUpper = `${explanation} ${cause}`.toUpperCase();
    if (
      (errUpper.includes("ÖN EK") || errUpper.includes("ON EK") || errUpper.includes("PREFIX")) &&
      prefix7 !== prefix3
    ) {
      const retry = await execute(prefix7);
      if (retry.ok) {
        const retryRet = toArray(retry.body?.return)[0] || {};
        const rCode = String(retryRet.code ?? "").trim();
        const rExp = String(retryRet.explanation || "");
        const rCause = String(retryRet.cause || "");
        if (isKolaySuccessCode(rCode, rExp, rCause)) {
          res = retry;
          ret = retryRet;
          code = rCode;
          explanation = rExp;
          cause = rCause;
          success = true;
        }
      }
    }
  }

  return {
    success,
    code,
    explanation: explanation || (success ? "e-Müstahsil Makbuzu başarıyla kesildi." : "e-Müstahsil Makbuzu gönderilemedi."),
    cause,
    documentUUID: String(ret.documentUUID || params.documentUUID),
    documentID: String(ret.documentID || params.documentId || ""),
  };
}

export async function queryMmStatusFromKolay(
  creds: KolayCredentials,
  params: {
    uuid?: string;
    documentId?: string;
    withXML?: "NONE" | "XML" | "PDF" | "HTML";
  }
) {
  const paramType = params.uuid ? "UUID" : "ID";
  const parameter = params.uuid || params.documentId || "";
  const withXML = params.withXML || "NONE";
  if (!parameter) {
    return { success: false, error: "Sorgulanacak makbuz UUID veya Belge No eksik." };
  }

  const res = await callKolayVoucherSoap(
    "QueryVouchers",
    `<paramType>${escapeXml(paramType)}</paramType><parameter>${escapeXml(parameter)}</parameter><voucherType>MM</voucherType><withXML>${escapeXml(withXML)}</withXML>`,
    creds,
    25000
  );
  if (!res.ok) {
    return { success: false, error: res.fault || "Makbuz sorgulanamadı." };
  }

  const ret = res.body?.return || {};
  const docs = toArray(ret.documents);
  if (docs.length === 0) {
    return {
      success: false,
      error: ret.stateExplanation || "Entegratörde eşleşen e-Müstahsil kaydı bulunamadı.",
    };
  }

  const doc = docs[0];
  const mappedStatus = mapMmStatusCode(doc.state_code, doc.state_explanation, doc.cancelled);
  let decodedContent: { xmlText?: string; base64?: string; isPdf?: boolean } | undefined;
  if (doc.document_content) {
    const decoded = decodeBase64VoucherContent(String(doc.document_content));
    decodedContent = {
      xmlText: decoded.xmlText,
      base64: String(doc.document_content),
      isPdf: decoded.isPdf,
    };
  }

  const parsed = decodedContent?.xmlText ? parseUblProducerReceiptXml(decodedContent.xmlText) : null;

  return {
    success: true,
    status: mappedStatus,
    stateCode: String(doc.state_code || ""),
    stateExplanation: String(doc.state_explanation || ""),
    cause: String(doc.cause || ""),
    documentUUID: String(doc.document_uuid || params.uuid || ""),
    documentID: String(doc.document_id || params.documentId || ""),
    cancelled: String(doc.cancelled || ""),
    cancelReason: String(doc.cancelReason || ""),
    content: decodedContent,
    items: parsed?.items || [],
    parsed,
  };
}

export async function queryMmsByDateRange(
  creds: KolayCredentials,
  params: {
    startDate: string;
    endDate: string;
    withXML?: "XML" | "PDF" | "HTML" | "NONE";
  }
) {
  const rawStart = String(params.startDate || "").slice(0, 10);
  const rawEnd = String(params.endDate || "").slice(0, 10);
  let activeWithXml = params.withXML || "XML";
  let useTimeSuffix = true;

  const invokePage = async (minRecordId: number, withXmlVal: string, includeTime: boolean) => {
    const startVal = includeTime ? `${rawStart} 00:00:00` : rawStart;
    const endVal = includeTime ? `${rawEnd} 23:59:59` : rawEnd;
    return callKolayVoucherSoap(
      "QueryVouchersWithDocumentDate",
      `<startDate>${escapeXml(startVal)}</startDate><endDate>${escapeXml(endVal)}</endDate><voucherType>MM</voucherType><withXML>${escapeXml(withXmlVal)}</withXML><minRecordId>${escapeXml(String(minRecordId))}</minRecordId>`,
      creds,
      35000
    );
  };

  const allRawDocs: any[] = [];
  const seen = new Set<string>();
  let minRecordId = 0;

  for (let page = 0; page < 5; page++) {
    let res = await invokePage(minRecordId, activeWithXml, useTimeSuffix);
    const errText = `${res.fault || ""} ${res.body?.return?.stateExplanation || ""}`.trim();
    if (page === 0 && (!res.ok || Number(res.body?.return?.queryState) !== 0) && /startDate|endDate|tarih|date/i.test(errText) && useTimeSuffix) {
      const retry = await invokePage(minRecordId, activeWithXml, false);
      if (retry.ok) {
        useTimeSuffix = false;
        res = retry;
      }
    }

    if (!res.ok) {
      if (allRawDocs.length > 0) break;
      return { success: false, documents: [], error: res.fault || "e-Müstahsil makbuzları sorgulanamadı." };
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
      return { success: false, documents: [], error: explanation || "Makbuz sorgulama başarısız." };
    }

    for (const d of pageDocs) {
      const key = String(d.document_uuid || d.document_id || "");
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      allRawDocs.push(d);
    }

    const maxRec = Number(ret.maxRecordIdinList || 0);
    const count = Number(ret.documentsCount || pageDocs.length);
    if (pageDocs.length < 100 || count < 100 || !Number.isFinite(maxRec) || maxRec <= minRecordId) {
      break;
    }
    minRecordId = maxRec;
  }

  const docs = allRawDocs.map((doc: any) => {
    const decoded = doc.document_content ? decodeBase64VoucherContent(String(doc.document_content)) : null;
    const mappedStatus = mapMmStatusCode(doc.state_code, doc.state_explanation, doc.cancelled);
    const destPerson = [doc.customerPersonName, doc.customerPersonMiddleName, doc.customerPersonFamilyName]
      .filter(Boolean)
      .join(" ")
      .trim();

    const grossTotal = Number(doc.lineExtensionAmount || doc.taxExlusiveAmount || doc.invoice_total || 0) || 0;
    const deductionTotal = Number(doc.allowanceTotalAmount || 0) || 0;
    const netPayable = Number(doc.invoice_total || 0) || Math.max(0, grossTotal - deductionTotal);

    return {
      documentUUID: String(doc.document_uuid || ""),
      documentID: String(doc.document_id || ""),
      issueDate: String(doc.document_issue_date || doc.system_creation_time || "").slice(0, 10),
      deliveryDate: String(doc.document_issue_date || "").slice(0, 10),
      sendingType: (String(doc.sendingType || "").toUpperCase() === "KAGIT" ? "KAGIT" : "ELEKTRONIK") as "ELEKTRONIK" | "KAGIT",
      producerTaxNumber: String(doc.destination_id || ""),
      producerName: String(doc.destination_title || destPerson || doc.buyerCustomerPartyName || "").trim(),
      producerTaxOffice: "",
      producerAddress: "",
      producerCity: "",
      producerDistrict: "",
      producerPhone: String(doc.destinationMobile || ""),
      producerEmail: String(doc.destinationEmail || ""),
      currency: String(doc.currency_code || "TRY"),
      exchangeRate: 1,
      grossTotal,
      gvStopajTotal: 0,
      sgkTotal: 0,
      borsaTotal: 0,
      meraTotal: 0,
      deductionTotal,
      netPayable,
      notes: String(doc.notes || ""),
      status: mappedStatus,
      stateCode: String(doc.state_code || ""),
      stateExplanation: String(doc.state_explanation || ""),
      cancelled: String(doc.cancelled || ""),
      cancelReason: String(doc.cancelReason || ""),
      xmlContent: decoded?.xmlText || "",
      items: [] as ParsedUblProducerReceiptLine[],
    };
  });

  if (activeWithXml === "XML") {
    const missing = docs.filter((d) => !d.xmlContent && (d.documentUUID || d.documentID)).slice(0, 40);
    for (let i = 0; i < missing.length; i += 5) {
      await Promise.all(
        missing.slice(i, i + 5).map(async (d) => {
          try {
            const single = await queryMmStatusFromKolay(creds, {
              uuid: d.documentUUID || undefined,
              documentId: d.documentID || undefined,
              withXML: "XML",
            });
            if (single?.success && single.content?.xmlText) {
              d.xmlContent = single.content.xmlText;
            }
          } catch {}
        })
      );
    }

    for (const d of docs) {
      if (!d.xmlContent) continue;
      const p = parseUblProducerReceiptXml(d.xmlContent);
      if (!p) continue;
      if (p.items.length > 0) d.items = p.items;
      if (p.issueDate && !d.issueDate) d.issueDate = p.issueDate;
      if (p.deliveryDate) d.deliveryDate = p.deliveryDate;
      if (p.sendingType) d.sendingType = p.sendingType;
      if (p.currency) d.currency = p.currency;
      if (p.exchangeRate > 0) d.exchangeRate = p.exchangeRate;
      if (p.grossTotal > 0) d.grossTotal = p.grossTotal;
      d.gvStopajTotal = p.gvStopajTotal;
      d.sgkTotal = p.sgkTotal;
      d.borsaTotal = p.borsaTotal;
      d.meraTotal = p.meraTotal;
      d.deductionTotal = p.deductionTotal;
      if (p.netPayable > 0) d.netPayable = p.netPayable;
      if (p.notes) d.notes = p.notes;
      if (p.producerName && !d.producerName) d.producerName = p.producerName;
      if (p.producerTaxNumber && !d.producerTaxNumber) d.producerTaxNumber = p.producerTaxNumber;
      if (p.producerTaxOffice) d.producerTaxOffice = p.producerTaxOffice;
      if (p.producerAddress) d.producerAddress = p.producerAddress;
      if (p.producerCity) d.producerCity = p.producerCity;
      if (p.producerDistrict) d.producerDistrict = p.producerDistrict;
      if (p.producerPhone && !d.producerPhone) d.producerPhone = p.producerPhone;
      if (p.producerEmail && !d.producerEmail) d.producerEmail = p.producerEmail;
    }
  }

  return {
    success: true,
    count: docs.length,
    documents: docs,
  };
}

export async function cancelMmOnKolay(
  creds: KolayCredentials,
  params: { uuid: string; cancelReason?: string; cancelDate?: string }
) {
  if (!params.uuid) {
    return { success: false, error: "İptal edilecek e-Müstahsil Makbuzu UUID bilgisi eksik." };
  }
  const cancelDate = (params.cancelDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const res = await callKolayVoucherSoap(
    "cancelMM",
    `<voucher_uuid>${escapeXml(params.uuid)}</voucher_uuid><cancelReason>${escapeXml(params.cancelReason || "Müşteri / Üretici talebi ile iptal")}</cancelReason><cancelDate>${escapeXml(cancelDate)}</cancelDate>`,
    creds,
    20000
  );
  if (!res.ok) {
    return { success: false, error: res.fault || "e-Müstahsil Makbuzu iptal edilemedi." };
  }
  const ret = toArray(res.body?.return)[0] || {};
  const code = String(ret.code ?? "").trim();
  const success = isKolaySuccessCode(code, ret.explanation, ret.cause);
  return {
    success,
    code,
    explanation: String(ret.explanation || (success ? "e-Müstahsil Makbuzu iptal edildi." : "İptal başarısız.")),
    error: success ? undefined : String(ret.explanation || ret.cause || "İptal işlemi başarısız."),
  };
}
