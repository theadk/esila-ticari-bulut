import crypto from "crypto";
import zlib from "zlib";
import { XMLParser } from "fast-xml-parser";
import {
  KolayCredentials,
  UblPartyInfo,
  escapeXml,
  generateUuidV4,
} from "./kolayEntegrasyon.js";
import { resolveGibUnitCode } from "../lib/gibTaxCodes";

export const KOLAY_DESPATCH_ENDPOINTS = {
  despatch: "https://service.smartdonusum.com/DespatchService/DespatchWS",
  queryDespatch: "https://service.smartdonusum.com/QueryDespatchService/QueryDespatchWS",
} as const;

export const KOLAY_DESPATCH_NAMESPACES = {
  despatch: "http://despatchservice.entegrator.com/",
  queryDespatch: "http://querydespatchservice.entegrator.com/",
} as const;

export const GIB_VIRTUAL_DESPATCH_PK = "urn:mail:irsaliyepk@gib.gov.tr";

export interface UblDespatchLineInput {
  name: string;
  code?: string;
  quantity: number;
  unit?: string;
  unitPrice?: number;
  note?: string;
}

export interface UblDespatchDriverInput {
  firstName: string;
  familyName: string;
  nationalityId: string; // 11-digit TCKN
}

export interface UblDespatchCarrierInput {
  name: string;
  taxNumber: string; // 10-digit VKN or 11-digit TCKN
  taxOffice?: string;
  address?: string;
  city?: string;
  district?: string;
  country?: string;
}

export interface UblDespatchBuildInput {
  uuid?: string;
  documentId?: string;
  issueDate?: string; // YYYY-MM-DD
  issueTime?: string; // HH:mm:ss
  actualDespatchDate?: string; // YYYY-MM-DD
  actualDespatchTime?: string; // HH:mm:ss
  profileId?: string; // TEMELIRSALIYE
  despatchTypeCode?: string; // SEVK | MATBUDAN
  currency?: string;
  notes?: string[];
  orderId?: string;
  orderDate?: string;
  licensePlate?: string;
  trailerPlate?: string;
  drivers?: UblDespatchDriverInput[];
  carrier?: UblDespatchCarrierInput | null;
  deliveryAddress?: {
    street?: string;
    district?: string;
    city?: string;
    postalZone?: string;
    country?: string;
  };
  supplier: UblPartyInfo;
  customer: UblPartyInfo;
  lines: UblDespatchLineInput[];
}

export interface UblReceiptLineInput {
  lineId: string | number;
  itemName: string;
  unit?: string;
  receivedQuantity: number;
  rejectedQuantity?: number;
  rejectReason?: string;
  shortQuantity?: number;
  oversupplyQuantity?: number;
  note?: string;
}

export interface UblReceiptAdviceBuildInput {
  uuid?: string;
  documentId?: string;
  issueDate?: string;
  issueTime?: string;
  despatchId: string;
  despatchUuid: string;
  despatchIssueDate: string;
  actualDeliveryDate?: string;
  actualDeliveryTime?: string;
  notes?: string[];
  sender: UblPartyInfo;   // DeliveryCustomerParty (original receiver sending ReceiptAdvice)
  receiver: UblPartyInfo; // DespatchSupplierParty (original supplier)
  lines: UblReceiptLineInput[];
}

const soapXmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function escapeCdata(xml: string): string {
  return String(xml || "").replace(/\]\]>/g, "]]]]><![CDATA[>");
}

function mapUnitToUblCode(unit?: string): string {
  return resolveGibUnitCode(unit);
}

function splitFullName(fullName: string): { firstName: string; familyName: string } {
  const clean = String(fullName || "Müşteri").trim().replace(/\s+/g, " ");
  const parts = clean.split(" ");
  if (parts.length === 1) return { firstName: parts[0], familyName: parts[0] };
  const familyName = parts.pop() || clean;
  return { firstName: parts.join(" "), familyName };
}

const TURKISH_CITY_PLATE_MAP: Record<string, string> = {
  adana: "01", adiyaman: "02", afyon: "03", afyonkarahisar: "03", agri: "04", amasya: "05",
  ankara: "06", antalya: "07", artvin: "08", aydin: "09", balikesir: "10", bilecik: "11",
  bingol: "12", bitlis: "13", bolu: "14", burdur: "15", bursa: "16", canakkale: "17",
  cankiri: "18", corum: "19", denizli: "20", diyarbakir: "21", edirne: "22", elazig: "23",
  erzincan: "24", erzurum: "25", eskisehir: "26", gaziantep: "27", giresun: "28", gumushane: "29",
  hakkari: "30", hatay: "31", isparta: "32", mersin: "33", icel: "33", istanbul: "34",
  izmir: "35", kars: "36", kastamonu: "37", kayseri: "38", kirklareli: "39", kirsehir: "40",
  kocaeli: "41", izmit: "41", konya: "42", kutahya: "43", malatya: "44", manisa: "45",
  kahramanmaras: "46", maras: "46", mardin: "47", mugla: "48", mus: "49", nevsehir: "50",
  nigde: "51", ordu: "52", rize: "53", sakarya: "54", adapazari: "54", samsun: "55",
  siirt: "56", sinop: "57", sivas: "58", tekirdag: "59", tokat: "60", trabzon: "61",
  tunceli: "62", sanliurfa: "63", urfa: "63", usak: "64", van: "65", yozgat: "66",
  zonguldak: "67", aksaray: "68", bayburt: "69", karaman: "70", kirikkale: "71", batman: "72",
  sirnak: "73", bartin: "74", ardahan: "75", igdir: "76", yalova: "77", karabuk: "78",
  kilis: "79", osmaniye: "80", duzce: "81",
};

function normalizeCityKey(city?: string): string {
  return String(city || "")
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z]/g, "");
}

function isValidTurkishPostalCode(code: string): boolean {
  if (!/^\d{5}$/.test(code)) return false;
  const plate = Number(code.slice(0, 2));
  return plate >= 1 && plate <= 81;
}

export function resolveValidTurkishPostalZone(
  rawPostal?: string,
  city?: string,
  addressText?: string
): string {
  const explicitDigits = String(rawPostal || "").replace(/\D/g, "");
  if (isValidTurkishPostalCode(explicitDigits)) {
    return explicitDigits;
  }

  const addrMatches = String(addressText || "").match(/\b(\d{5})\b/g);
  if (addrMatches) {
    for (const m of addrMatches) {
      if (isValidTurkishPostalCode(m)) return m;
    }
  }

  const cityKey = normalizeCityKey(city);
  if (cityKey && TURKISH_CITY_PLATE_MAP[cityKey]) {
    return `${TURKISH_CITY_PLATE_MAP[cityKey]}000`;
  }
  if (cityKey) {
    for (const [k, plate] of Object.entries(TURKISH_CITY_PLATE_MAP)) {
      if (cityKey.includes(k) || k.includes(cityKey)) {
        return `${plate}000`;
      }
    }
  }

  const addrNorm = normalizeCityKey(addressText);
  if (addrNorm) {
    for (const [k, plate] of Object.entries(TURKISH_CITY_PLATE_MAP)) {
      if (k.length >= 4 && addrNorm.includes(k)) {
        return `${plate}000`;
      }
    }
  }

  return "34000";
}

function normalizeDespatchPrefix7(rawPrefix?: string, fallback3 = "IRS", documentDate?: string): string {
  const yearMatch = String(documentDate || "").match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const cleaned = String(rawPrefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[A-Z0-9]{3}20\d{2}$/.test(cleaned)) {
    return cleaned;
  }
  const fb3 = String(fallback3 || "IRS").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "X");
  const code3 = (cleaned.slice(0, 3) || fb3).padEnd(3, fb3[0] || "X").slice(0, 3);
  return `${code3}${year}`;
}

function isKolaySuccessCode(codeRaw: unknown, explanationRaw?: unknown, causeRaw?: unknown): boolean {
  const code = String(codeRaw ?? "").trim().toUpperCase();
  const explanation = String(explanationRaw ?? "").trim().toLowerCase();
  const cause = String(causeRaw ?? "").trim();

  if (code === "0" || /^0+$/.test(code) || code === "200" || code === "OK" || code === "SUCCESS") {
    return true;
  }
  if (
    !cause &&
    (explanation.includes("başarıyla") ||
      explanation.includes("basariyla") ||
      explanation.includes("belge başarıyla") ||
      explanation.includes("kuyruğa alındı") ||
      explanation.includes("kuyruga alindi") ||
      explanation.includes("geçerli") ||
      explanation.includes("gecerli"))
  ) {
    return true;
  }
  return false;
}

function extractSoapFault(parsed: any, rawXml: string, httpStatus: number): string | null {
  const body = parsed?.Envelope?.Body;
  const fault = body?.Fault;
  if (fault) {
    const reason =
      fault?.Reason?.Text?.["#text"] ||
      fault?.Reason?.Text ||
      fault?.faultstring ||
      fault?.Detail?.message ||
      JSON.stringify(fault);
    return String(reason);
  }
  if (httpStatus >= 400) {
    const textSnippet = rawXml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 260);
    return `HTTP ${httpStatus}: ${textSnippet || "Web servis hatası"}`;
  }
  return null;
}

export async function callKolayDespatchSoap(
  service: keyof typeof KOLAY_DESPATCH_ENDPOINTS,
  methodName: string,
  innerBodyXml: string,
  creds: KolayCredentials,
  timeoutMs = 25000
): Promise<{ ok: boolean; status: number; rawXml: string; body: any; fault?: string }> {
  const endpoint = KOLAY_DESPATCH_ENDPOINTS[service];
  const namespace = KOLAY_DESPATCH_NAMESPACES[service];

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
      status: 0,
      rawXml: "",
      body: null,
      fault: isAbort ? "Esila E-İrsaliye web servisi zaman aşımına uğradı." : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64DocumentContent(base64Content?: string): { xmlText?: string; rawBuffer?: Buffer; isPdf?: boolean } {
  if (!base64Content) return {};
  try {
    const buf = Buffer.from(base64Content.replace(/\s+/g, ""), "base64");
    if (buf.length >= 4 && buf.slice(0, 4).toString("ascii") === "%PDF") {
      return { rawBuffer: buf, isPdf: true };
    }
    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      try {
        const unzipped = zlib.gunzipSync(buf);
        return { xmlText: unzipped.toString("utf8"), rawBuffer: unzipped, isPdf: false };
      } catch {
        // fall through
      }
    }
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      const zipStr = buf.toString("binary");
      const xmlStart = zipStr.indexOf("<?xml");
      if (xmlStart !== -1) {
        const xmlEnd = zipStr.indexOf("</DespatchAdvice>", xmlStart);
        if (xmlEnd !== -1) {
          return { xmlText: buf.slice(xmlStart, xmlEnd + "</DespatchAdvice>".length).toString("utf8"), rawBuffer: buf };
        }
      }
      return { rawBuffer: buf };
    }
    const text = buf.toString("utf8");
    if (text.includes("<DespatchAdvice") || text.includes("<ReceiptAdvice") || text.includes("<?xml") || text.includes("<html")) {
      return { xmlText: text, rawBuffer: buf, isPdf: false };
    }
    return { rawBuffer: buf };
  } catch {
    return {};
  }
}

export function mapGibDespatchStatusCode(
  stateCode?: string | number,
  stateExplanation?: string,
  cancelled?: string,
  responseCode?: string
): "Taslak" | "Gönderildi" | "Bekliyor" | "Onaylandı" | "Kısmi Kabul" | "Reddedildi" | "Hatalı" {
  const code = String(stateCode ?? "").trim();
  const exp = String(stateExplanation || "").toLowerCase();
  const resp = String(responseCode || "").toUpperCase();

  if (String(cancelled || "").toUpperCase() === "YES" || String(cancelled || "").toUpperCase() === "TRUE") {
    return "Reddedildi";
  }
  if (resp === "RED" || resp === "REJECT") return "Reddedildi";
  if (resp === "KISMIKABUL") return "Kısmi Kabul";
  if (resp === "KABUL" || resp === "ACCEPT") return "Onaylandı";

  if (code === "1300" || exp.includes("başarıyla tamamlandı") || exp.includes("tamamlandı")) return "Onaylandı";
  if (code === "1200" || code === "1210" || code === "1220" || code === "1000" || code === "1100" || code === "0" || /^0+$/.test(code)) {
    return "Gönderildi";
  }
  if (
    code.startsWith("11") ||
    code === "1215" ||
    code === "1230" ||
    exp.includes("hata") ||
    exp.includes("geçersiz") ||
    exp.includes("red")
  ) {
    return "Hatalı";
  }
  if (exp.includes("bekl") || exp.includes("kuyruk")) return "Bekliyor";
  return "Gönderildi";
}

function buildUblPartyBlock(party: UblPartyInfo): string {
  const cleanTax = String(party.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
  const isTckn = cleanTax.length === 11;
  const schemeId = isTckn ? "TCKN" : "VKN";
  const partyName = String(party.name || "Firma").trim() || "Firma";
  const street = String(party.address || "Merkez").trim() || "Merkez";
  const district = String(party.district || "Merkez").trim() || "Merkez";
  const city = String(party.city || "İstanbul").trim() || "İstanbul";
  const country = String(party.country || "Türkiye").trim() || "Türkiye";
  const taxOffice = String(party.taxOffice || "").trim();

  let personXml = "";
  if (isTckn) {
    const { firstName, familyName } = splitFullName(partyName);
    personXml = `
      <cac:Person>
        <cbc:FirstName>${escapeXml(firstName)}</cbc:FirstName>
        <cbc:FamilyName>${escapeXml(familyName)}</cbc:FamilyName>
      </cac:Person>`;
  }

  const taxSchemeXml = taxOffice
    ? `
      <cac:PartyTaxScheme>
        <cac:TaxScheme>
          <cbc:Name>${escapeXml(taxOffice)}</cbc:Name>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>`
    : "";

  const contactParts: string[] = [];
  if (party.phone?.trim()) contactParts.push(`<cbc:Telephone>${escapeXml(party.phone.trim())}</cbc:Telephone>`);
  if (party.email?.trim()) contactParts.push(`<cbc:ElectronicMail>${escapeXml(party.email.trim())}</cbc:ElectronicMail>`);
  const contactXml = contactParts.length
    ? `
      <cac:Contact>
        ${contactParts.join("\n        ")}
      </cac:Contact>`
    : "";

  return `<cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${schemeId}">${escapeXml(cleanTax)}</cbc:ID>
      </cac:PartyIdentification>${
        !isTckn
          ? `
      <cac:PartyName>
        <cbc:Name>${escapeXml(partyName)}</cbc:Name>
      </cac:PartyName>`
          : ""
      }
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(street)}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(district)}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(city)}</cbc:CityName>
        <cbc:PostalZone>${escapeXml(resolveValidTurkishPostalZone(undefined, city, street))}</cbc:PostalZone>
        <cac:Country>
          <cbc:Name>${escapeXml(country)}</cbc:Name>
        </cac:Country>
      </cac:PostalAddress>${taxSchemeXml}${contactXml}${personXml}
    </cac:Party>`;
}

/**
 * Generates a GİB UBL-TR 1.2 compliant DespatchAdvice XML (E-İrsaliye)
 */
export function buildUblTrDespatchXml(input: UblDespatchBuildInput): {
  xml: string;
  uuid: string;
  documentId: string;
  issueDate: string;
  actualDespatchDate: string;
  totalAmount: number;
} {
  const uuid = input.uuid || generateUuidV4();
  const now = new Date();
  const issueDate = (input.issueDate || now.toISOString().slice(0, 10)).slice(0, 10);
  const issueTime = input.issueTime || now.toTimeString().slice(0, 8);
  const actualDespatchDate = (input.actualDespatchDate || issueDate).slice(0, 10);
  const actualDespatchTime = input.actualDespatchTime || issueTime;
  const profileId = String(input.profileId || "TEMELIRSALIYE").trim().toUpperCase();
  const despatchTypeCode = String(input.despatchTypeCode || "SEVK").trim().toUpperCase() === "MATBUDAN" ? "MATBUDAN" : "SEVK";
  const currency = String(input.currency || "TRY").toUpperCase();
  const rawDocId = String(input.documentId || "").trim();
  const documentId = rawDocId || `IRS${issueDate.slice(0, 4)}000000001`;

  const supplierTax = String(input.supplier.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
  const supplierScheme = supplierTax.length === 11 ? "TCKN" : "VKN";

  const lines = (input.lines && input.lines.length > 0
    ? input.lines
    : [{ name: "Sevk Edilen Malzeme", quantity: 1, unit: "Adet", unitPrice: 0 }]
  ).map((line, idx) => {
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const unitPrice = Number(line.unitPrice) > 0 ? Number(line.unitPrice) : 0;
    const lineTotal = Number((qty * unitPrice).toFixed(2));
    return {
      idx: idx + 1,
      name: String(line.name || `Ürün #${idx + 1}`).trim(),
      code: String(line.code || "").trim(),
      quantity: qty,
      unitCode: mapUnitToUblCode(line.unit),
      unitPrice,
      lineTotal,
      note: String(line.note || "").trim(),
    };
  });

  const totalAmount = Number(lines.reduce((acc, l) => acc + l.lineTotal, 0).toFixed(2));

  const notesXml = (input.notes || [])
    .filter((n) => String(n || "").trim().length > 0)
    .map((n) => `  <cbc:Note>${escapeXml(String(n).trim())}</cbc:Note>`)
    .join("\n");

  const orderRefXml = input.orderId
    ? `
  <cac:OrderReference>
    <cbc:ID>${escapeXml(input.orderId)}</cbc:ID>
    <cbc:IssueDate>${escapeXml((input.orderDate || issueDate).slice(0, 10))}</cbc:IssueDate>
  </cac:OrderReference>`
    : "";

  // Shipment Stage: Vehicle License Plate + Drivers
  const plateClean = String(input.licensePlate || "").trim().toUpperCase();
  const drivers = (input.drivers || []).filter(
    (d) => d && (String(d.firstName || "").trim() || String(d.familyName || "").trim() || String(d.nationalityId || "").trim())
  );

  let shipmentStageXml = "";
  if (plateClean || drivers.length > 0) {
    const transportMeansXml = plateClean
      ? `
      <cac:TransportMeans>
        <cac:RoadTransport>
          <cbc:LicensePlateID schemeID="PLAKA">${escapeXml(plateClean)}</cbc:LicensePlateID>
        </cac:RoadTransport>
      </cac:TransportMeans>`
      : "";

    const driversXml = drivers
      .map((d) => {
        const cleanTckn = String(d.nationalityId || "11111111111").replace(/\D/g, "").slice(0, 11) || "11111111111";
        return `
      <cac:DriverPerson>
        <cbc:FirstName>${escapeXml(String(d.firstName || "Şoför").trim())}</cbc:FirstName>
        <cbc:FamilyName>${escapeXml(String(d.familyName || "Sürücü").trim())}</cbc:FamilyName>
        <cbc:NationalityID>${escapeXml(cleanTckn)}</cbc:NationalityID>
      </cac:DriverPerson>`;
      })
      .join("");

    shipmentStageXml = `
    <cac:ShipmentStage>${transportMeansXml}${driversXml}
    </cac:ShipmentStage>`;
  }

  // Delivery Address & Carrier Party
  const delAddr = input.deliveryAddress || {};
  const delStreet = String(delAddr.street || input.customer.address || "Merkez").trim() || "Merkez";
  const delDistrict = String(delAddr.district || input.customer.district || "Merkez").trim() || "Merkez";
  const delCity = String(delAddr.city || input.customer.city || "İstanbul").trim() || "İstanbul";
  const delCountry = String(delAddr.country || input.customer.country || "Türkiye").trim() || "Türkiye";
  const delPostalZone = resolveValidTurkishPostalZone(
    delAddr.postalZone,
    delCity,
    `${delStreet} ${delDistrict} ${delCity}`
  );

  let carrierPartyXml = "";
  if (input.carrier && (String(input.carrier.name || "").trim() || String(input.carrier.taxNumber || "").trim())) {
    const carrierTax = String(input.carrier.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
    const carrierScheme = carrierTax.length === 11 ? "TCKN" : "VKN";
    const carrierName = String(input.carrier.name || "Taşıyıcı Firma").trim();
    const carrierStreet = String(input.carrier.address || delStreet).trim() || "Merkez";
    const carrierDistrict = String(input.carrier.district || delDistrict).trim() || "Merkez";
    const carrierCity = String(input.carrier.city || delCity).trim() || "İstanbul";
    const carrierCountry = String(input.carrier.country || "Türkiye").trim() || "Türkiye";
    const carrierPersonXml =
      carrierScheme === "TCKN"
        ? (() => {
            const p = splitFullName(carrierName);
            return `
        <cac:Person>
          <cbc:FirstName>${escapeXml(p.firstName)}</cbc:FirstName>
          <cbc:FamilyName>${escapeXml(p.familyName)}</cbc:FamilyName>
        </cac:Person>`;
          })()
        : "";
    carrierPartyXml = `
      <cac:CarrierParty>
        <cac:PartyIdentification>
          <cbc:ID schemeID="${carrierScheme}">${escapeXml(carrierTax)}</cbc:ID>
        </cac:PartyIdentification>${
          carrierScheme === "VKN"
            ? `
        <cac:PartyName>
          <cbc:Name>${escapeXml(carrierName)}</cbc:Name>
        </cac:PartyName>`
            : ""
        }
        <cac:PostalAddress>
          <cbc:StreetName>${escapeXml(carrierStreet)}</cbc:StreetName>
          <cbc:CitySubdivisionName>${escapeXml(carrierDistrict)}</cbc:CitySubdivisionName>
          <cbc:CityName>${escapeXml(carrierCity)}</cbc:CityName>
          <cac:Country>
            <cbc:Name>${escapeXml(carrierCountry)}</cbc:Name>
          </cac:Country>
        </cac:PostalAddress>${carrierPersonXml}
      </cac:CarrierParty>`;
  }

  // Optional trailer plate
  const trailerClean = String(input.trailerPlate || "").trim().toUpperCase();
  const trailerXml = trailerClean
    ? `
    <cac:TransportHandlingUnit>
      <cac:TransportEquipment>
        <cbc:ID schemeID="DORSEPLAKA">${escapeXml(trailerClean)}</cbc:ID>
      </cac:TransportEquipment>
    </cac:TransportHandlingUnit>`
    : "";

  const goodsItemValueXml =
    totalAmount > 0
      ? `
    <cac:GoodsItem>
      <cbc:ValueAmount currencyID="${escapeXml(currency)}">${totalAmount.toFixed(2)}</cbc:ValueAmount>
    </cac:GoodsItem>`
      : "";

  const linesXml = lines
    .map((l) => {
      const sellerItemIdXml = l.code
        ? `
      <cac:SellersItemIdentification>
        <cbc:ID>${escapeXml(l.code)}</cbc:ID>
      </cac:SellersItemIdentification>`
        : "";
      const noteXml = l.note ? `\n    <cbc:Note>${escapeXml(l.note)}</cbc:Note>` : "";
      const lineShipmentXml =
        l.unitPrice > 0
          ? `
    <cac:Shipment>
      <cbc:ID>${l.idx}</cbc:ID>
      <cac:GoodsItem>
        <cac:InvoiceLine>
          <cbc:ID>${l.idx}</cbc:ID>
          <cbc:InvoicedQuantity unitCode="${escapeXml(l.unitCode)}">${l.quantity}</cbc:InvoicedQuantity>
          <cbc:LineExtensionAmount currencyID="${escapeXml(currency)}">${l.lineTotal.toFixed(2)}</cbc:LineExtensionAmount>
          <cac:Item>
            <cbc:Name>${escapeXml(l.name)}</cbc:Name>
          </cac:Item>
          <cac:Price>
            <cbc:PriceAmount currencyID="${escapeXml(currency)}">${l.unitPrice.toFixed(4)}</cbc:PriceAmount>
          </cac:Price>
        </cac:InvoiceLine>
      </cac:GoodsItem>
    </cac:Shipment>`
          : "";

      return `  <cac:DespatchLine>
    <cbc:ID>${l.idx}</cbc:ID>${noteXml}
    <cbc:DeliveredQuantity unitCode="${escapeXml(l.unitCode)}">${l.quantity}</cbc:DeliveredQuantity>
    <cac:OrderLineReference>
      <cbc:LineID>${l.idx}</cbc:LineID>
    </cac:OrderLineReference>
    <cac:Item>
      <cbc:Name>${escapeXml(l.name)}</cbc:Name>${sellerItemIdXml}
    </cac:Item>${lineShipmentXml}
  </cac:DespatchLine>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ccts="urn:un:unece:uncefact:documentation:2"
  xmlns:ds="http://www.w3.org/2000/09/xmldsig#"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"
  xmlns:qdt="urn:oasis:names:specification:ubl:schema:xsd:QualifiedDatatypes-2"
  xmlns:ubltr="urn:oasis:names:specification:ubl:schema:xsd:TurkishCustomizationExtensionComponents"
  xmlns:udt="urn:un:unece:uncefact:data:specification:UnqualifiedDataTypesSchemaModule:2"
  xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <ext:UBLExtensions>
    <ext:UBLExtension>
      <ext:ExtensionContent>
        <n4:auto-generated_for_wildcard xmlns:n4="http://www.altova.com/samplexml/other-namespace"/>
      </ext:ExtensionContent>
    </ext:UBLExtension>
  </ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2.1</cbc:CustomizationID>
  <cbc:ProfileID>${escapeXml(profileId)}</cbc:ProfileID>
  <cbc:ID>${escapeXml(documentId)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${escapeXml(uuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(issueTime)}</cbc:IssueTime>
  <cbc:DespatchAdviceTypeCode>${escapeXml(despatchTypeCode)}</cbc:DespatchAdviceTypeCode>
${notesXml}
  <cbc:LineCountNumeric>${lines.length}</cbc:LineCountNumeric>${orderRefXml}
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${escapeXml(supplierTax)}</cbc:ID>
    <cac:SignatoryParty>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${supplierScheme}">${escapeXml(supplierTax)}</cbc:ID>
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
        <cbc:URI>#Signature_${escapeXml(documentId)}</cbc:URI>
      </cac:ExternalReference>
    </cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:DespatchSupplierParty>
    ${buildUblPartyBlock(input.supplier)}
  </cac:DespatchSupplierParty>
  <cac:DeliveryCustomerParty>
    ${buildUblPartyBlock(input.customer)}
  </cac:DeliveryCustomerParty>
  <cac:Shipment>
    <cbc:ID>1</cbc:ID>${goodsItemValueXml}${shipmentStageXml}
    <cac:Delivery>
      <cac:DeliveryAddress>
        <cbc:StreetName>${escapeXml(delStreet)}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(delDistrict)}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(delCity)}</cbc:CityName>
        <cbc:PostalZone>${escapeXml(delPostalZone)}</cbc:PostalZone>
        <cac:Country>
          <cbc:Name>${escapeXml(delCountry)}</cbc:Name>
        </cac:Country>
      </cac:DeliveryAddress>${carrierPartyXml}
      <cac:Despatch>
        <cbc:ActualDespatchDate>${escapeXml(actualDespatchDate)}</cbc:ActualDespatchDate>
        <cbc:ActualDespatchTime>${escapeXml(actualDespatchTime)}</cbc:ActualDespatchTime>
      </cac:Despatch>
    </cac:Delivery>${trailerXml}
  </cac:Shipment>
${linesXml}
</DespatchAdvice>`;

  return { xml, uuid, documentId, issueDate, actualDespatchDate, totalAmount };
}

/**
 * Generates a GİB UBL-TR 1.2 ReceiptAdvice XML (İrsaliye Yanıtı — Tam/Kısmi Kabul veya Red)
 */
export function buildUblTrReceiptAdviceXml(input: UblReceiptAdviceBuildInput): {
  xml: string;
  uuid: string;
  documentId: string;
} {
  const uuid = input.uuid || generateUuidV4();
  const now = new Date();
  const issueDate = (input.issueDate || now.toISOString().slice(0, 10)).slice(0, 10);
  const issueTime = input.issueTime || now.toTimeString().slice(0, 8);
  const actualDeliveryDate = (input.actualDeliveryDate || issueDate).slice(0, 10);
  const actualDeliveryTime = input.actualDeliveryTime || issueTime;
  const documentId = String(input.documentId || `IRY${issueDate.slice(0, 4)}000000001`).trim();

  const senderTax = String(input.sender.taxNumber || "1111111111").replace(/\D/g, "") || "1111111111";
  const senderScheme = senderTax.length === 11 ? "TCKN" : "VKN";

  const notesXml = (input.notes || [])
    .filter((n) => String(n || "").trim().length > 0)
    .map((n) => `  <cbc:Note>${escapeXml(String(n).trim())}</cbc:Note>`)
    .join("\n");

  const receiptLinesXml = (input.lines || [])
    .map((line, idx) => {
      const id = String(line.lineId || idx + 1);
      const unitCode = mapUnitToUblCode(line.unit);
      const received = Math.max(0, Number(line.receivedQuantity) || 0);
      const rejected = Math.max(0, Number(line.rejectedQuantity) || 0);
      const shortQty = Math.max(0, Number(line.shortQuantity) || 0);
      const overQty = Math.max(0, Number(line.oversupplyQuantity) || 0);

      const parts: string[] = [
        `    <cbc:ID>${escapeXml(id)}</cbc:ID>`,
        ...(line.note ? [`    <cbc:Note>${escapeXml(line.note)}</cbc:Note>`] : []),
        `    <cbc:ReceivedQuantity unitCode="${escapeXml(unitCode)}">${received}</cbc:ReceivedQuantity>`,
      ];
      if (shortQty > 0) {
        parts.push(`    <cbc:ShortQuantity unitCode="${escapeXml(unitCode)}">${shortQty}</cbc:ShortQuantity>`);
      }
      if (rejected > 0) {
        parts.push(`    <cbc:RejectedQuantity unitCode="${escapeXml(unitCode)}">${rejected}</cbc:RejectedQuantity>`);
        parts.push(`    <cbc:RejectReason>${escapeXml(line.rejectReason || "Teslim alınmadı / Red")}</cbc:RejectReason>`);
      }
      if (overQty > 0) {
        parts.push(`    <cbc:OversupplyQuantity unitCode="${escapeXml(unitCode)}">${overQty}</cbc:OversupplyQuantity>`);
      }
      parts.push(`    <cac:OrderLineReference><cbc:LineID>${escapeXml(id)}</cbc:LineID></cac:OrderLineReference>`);
      parts.push(`    <cac:DespatchLineReference><cbc:LineID>${escapeXml(id)}</cbc:LineID></cac:DespatchLineReference>`);
      parts.push(`    <cac:Item><cbc:Name>${escapeXml(line.itemName || `Ürün #${id}`)}</cbc:Name></cac:Item>`);
      return `  <cac:ReceiptLine>\n${parts.join("\n")}\n  </cac:ReceiptLine>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ReceiptAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:ReceiptAdvice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ds="http://www.w3.org/2000/09/xmldsig#"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"
  xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <ext:UBLExtensions>
    <ext:UBLExtension>
      <ext:ExtensionContent>
        <n4:auto-generated_for_wildcard xmlns:n4="http://www.altova.com/samplexml/other-namespace"/>
      </ext:ExtensionContent>
    </ext:UBLExtension>
  </ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2.1</cbc:CustomizationID>
  <cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>
  <cbc:ID>${escapeXml(documentId)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${escapeXml(uuid)}</cbc:UUID>
  <cbc:IssueDate>${escapeXml(issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${escapeXml(issueTime)}</cbc:IssueTime>
  <cbc:ReceiptAdviceTypeCode>SEVK</cbc:ReceiptAdviceTypeCode>
${notesXml}
  <cbc:LineCountNumeric>${(input.lines || []).length}</cbc:LineCountNumeric>
  <cac:DespatchDocumentReference>
    <cbc:ID>${escapeXml(input.despatchId)}</cbc:ID>
    <cbc:IssueDate>${escapeXml((input.despatchIssueDate || issueDate).slice(0, 10))}</cbc:IssueDate>
  </cac:DespatchDocumentReference>
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${escapeXml(senderTax)}</cbc:ID>
    <cac:SignatoryParty>
      <cac:PartyIdentification>
        <cbc:ID schemeID="${senderScheme}">${escapeXml(senderTax)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PostalAddress>
        <cbc:StreetName>${escapeXml(input.sender.address || "Merkez")}</cbc:StreetName>
        <cbc:CitySubdivisionName>${escapeXml(input.sender.district || "Merkez")}</cbc:CitySubdivisionName>
        <cbc:CityName>${escapeXml(input.sender.city || "İstanbul")}</cbc:CityName>
        <cac:Country><cbc:Name>${escapeXml(input.sender.country || "Türkiye")}</cbc:Name></cac:Country>
      </cac:PostalAddress>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment>
      <cac:ExternalReference>
        <cbc:URI>#Signature_${escapeXml(documentId)}</cbc:URI>
      </cac:ExternalReference>
    </cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:DeliveryCustomerParty>
    ${buildUblPartyBlock(input.sender)}
  </cac:DeliveryCustomerParty>
  <cac:DespatchSupplierParty>
    ${buildUblPartyBlock(input.receiver)}
  </cac:DespatchSupplierParty>
  <cac:Shipment>
    <cbc:ID>1</cbc:ID>
    <cac:Delivery>
      <cbc:ActualDeliveryDate>${escapeXml(actualDeliveryDate)}</cbc:ActualDeliveryDate>
      <cbc:ActualDeliveryTime>${escapeXml(actualDeliveryTime)}</cbc:ActualDeliveryTime>
    </cac:Delivery>
  </cac:Shipment>
${receiptLinesXml}
</ReceiptAdvice>`;

  return { xml, uuid, documentId };
}

/**
 * Checks whether a VKN/TCKN is a registered GİB E-İrsaliye taxpayer and returns PK aliases.
 * If not registered, returns GİB Virtual PK (urn:mail:irsaliyepk@gib.gov.tr) per GİB regulation.
 */
export async function checkDespatchTaxpayerOnKolay(creds: KolayCredentials, vknTckn: string) {
  const cleanVkn = String(vknTckn || "").replace(/\D/g, "");
  if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
    return {
      success: false,
      isEDespatchUser: false,
      vkn: cleanVkn,
      aliases: [] as string[],
      defaultPkAlias: GIB_VIRTUAL_DESPATCH_PK,
      error: "Geçerli bir 10 haneli VKN veya 11 haneli TCKN giriniz.",
    };
  }

  const res = await callKolayDespatchSoap(
    "queryDespatch",
    "QueryUsers",
    `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`,
    creds
  );

  if (!res.ok) {
    return {
      success: false,
      isEDespatchUser: false,
      vkn: cleanVkn,
      aliases: [] as string[],
      defaultPkAlias: GIB_VIRTUAL_DESPATCH_PK,
      error: res.fault || "E-İrsaliye mükellef sorgusu başarısız oldu.",
    };
  }

  const ret = res.body?.return || {};
  const users = toArray(ret.users);
  const pkUsers = users.filter((u: any) => {
    const tip = String(u.etiketKayitTuru || u.tip || "").toUpperCase();
    const alias = String(u.etiket || "").toLowerCase();
    return tip.includes("PK") || alias.includes("pk") || (!tip.includes("GB") && !alias.includes("gb"));
  });

  const aliases = (pkUsers.length ? pkUsers : users)
    .map((u: any) => String(u.etiket || "").trim())
    .filter(Boolean);
  const uniqueAliases = Array.from(new Set(aliases));
  const title = String(users[0]?.unvan_ad || "").trim();
  const isEDespatchUser = uniqueAliases.length > 0;

  return {
    success: true,
    isEDespatchUser,
    vkn: cleanVkn,
    title,
    aliases: uniqueAliases,
    defaultPkAlias: uniqueAliases[0] || GIB_VIRTUAL_DESPATCH_PK,
    usesVirtualGibPk: !isEDespatchUser,
    firstRegistrationTime: String(users[0]?.ilkKayitZamani || ""),
  };
}

/**
 * Fetches tenant's own E-İrsaliye GB (Gönderici Birimi) and PK (Posta Kutusu) aliases
 */
export async function fetchOwnDespatchAliasesFromKolay(creds: KolayCredentials, vknTckn?: string) {
  const cleanVkn = String(vknTckn || "").replace(/\D/g, "");
  const [gbRes, pkRes, queryRes] = await Promise.all([
    callKolayDespatchSoap("despatch", "getCustomerGBList", "", creds),
    callKolayDespatchSoap("despatch", "getCustomerPKList", "", creds),
    cleanVkn.length === 10 || cleanVkn.length === 11
      ? callKolayDespatchSoap("queryDespatch", "QueryUsers", `<vkn_tckn>${escapeXml(cleanVkn)}</vkn_tckn>`, creds)
      : Promise.resolve({ ok: false, status: 0, rawXml: "", body: null, fault: undefined }),
  ]);

  const gbSet = new Set<string>();
  const pkSet = new Set<string>();

  if (gbRes.ok) {
    for (const u of toArray(gbRes.body?.return?.users)) {
      const etiket = String(u?.etiket || "").trim();
      if (etiket) gbSet.add(etiket);
    }
  }
  if (pkRes.ok) {
    for (const u of toArray(pkRes.body?.return?.users)) {
      const etiket = String(u?.etiket || "").trim();
      if (etiket) pkSet.add(etiket);
    }
  }
  if (queryRes.ok) {
    for (const u of toArray(queryRes.body?.return?.users)) {
      const etiket = String(u?.etiket || "").trim();
      if (!etiket) continue;
      const tip = String(u?.etiketKayitTuru || u?.tip || "").toUpperCase();
      if (tip.includes("GB") || etiket.toLowerCase().includes("gb")) {
        gbSet.add(etiket);
      } else {
        pkSet.add(etiket);
      }
    }
  }

  const gbAliases = Array.from(gbSet);
  const pkAliases = Array.from(pkSet);
  const anyOk = gbRes.ok || pkRes.ok || queryRes.ok;

  if (!anyOk) {
    return {
      success: false,
      gbAliases: [] as string[],
      pkAliases: [] as string[],
      defaultGbAlias: "",
      defaultPkAlias: "",
      error: gbRes.fault || pkRes.fault || "E-İrsaliye GB / PK etiketleri alınamadı.",
    };
  }

  return {
    success: true,
    gbAliases,
    pkAliases,
    defaultGbAlias: gbAliases[0] || "",
    defaultPkAlias: pkAliases[0] || "",
  };
}

/**
 * Fetches active E-İrsaliye & İrsaliye Yanıtı series prefixes from DespatchWS
 */
export async function fetchDespatchPrefixesFromKolay(creds: KolayCredentials, vknTckn?: string) {
  const cleanVkn = String(vknTckn || "").replace(/\D/g, "");
  const [despatchPrefixRes, receiptPrefixRes, allPrefixRes] = await Promise.all([
    callKolayDespatchSoap("despatch", "getPrefixList", `<documentType>DespatchPrefixCode</documentType>`, creds),
    callKolayDespatchSoap("despatch", "getPrefixList", `<documentType>ReceiptAdvicePrefixCode</documentType>`, creds),
    callKolayDespatchSoap("despatch", "getPrefixList", "", creds),
  ]);

  const extractPrefixCodes = (res: any): Array<{ prefix: string; rawKey: string; active: boolean }> => {
    if (!res?.ok) return [];
    const ret = res.body?.return || {};
    const docs = toArray(ret.documents);
    const out: Array<{ prefix: string; rawKey: string; active: boolean }> = [];
    const seen = new Set<string>();

    for (const d of docs) {
      const raw = String(
        d?.document_id || d?.reserved1 || d?.reserved2 || d?.local_id || d?.document_profile || ""
      ).trim().toUpperCase();
      const match = raw.match(/([A-Z0-9]{3})(?:20\d{2})?/);
      if (!match) continue;
      const p3 = match[1];
      if (seen.has(p3)) continue;
      seen.add(p3);
      const isCancelled = String(d?.cancelled || "").toUpperCase() === "YES";
      out.push({ prefix: p3, rawKey: raw, active: !isCancelled });
    }
    return out;
  };

  let despatchPrefixes = extractPrefixCodes(despatchPrefixRes);
  let receiptPrefixes = extractPrefixCodes(receiptPrefixRes);
  if (despatchPrefixes.length === 0) {
    despatchPrefixes = extractPrefixCodes(allPrefixRes);
  }

  // Enrich active prefix with last document ID & next sequence via GetLastDepatchIdAndDate
  let defaultDespatchNextSeq: number | undefined;
  const enrichedDespatch = await Promise.all(
    despatchPrefixes.slice(0, 6).map(async (item) => {
      if (!cleanVkn) return item;
      const prefix7 = normalizeDespatchPrefix7(item.prefix);
      const lastRes = await callKolayDespatchSoap(
        "queryDespatch",
        "GetLastDepatchIdAndDate",
        `<source_id>${escapeXml(cleanVkn)}</source_id><documentIdPrefix>${escapeXml(prefix7)}</documentIdPrefix>`,
        creds,
        12000
      );
      if (lastRes.ok) {
        const doc = toArray(lastRes.body?.return?.documents)[0];
        const lastId = String(doc?.document_id || "").trim();
        const lastDate = String(doc?.document_issue_date || "").slice(0, 10);
        const seqMatch = lastId.match(/(\d{9})$/);
        const nextSequence = seqMatch ? Number(seqMatch[1]) + 1 : undefined;
        return { ...item, lastDocumentId: lastId || undefined, lastDocumentDate: lastDate || undefined, nextSequence };
      }
      return item;
    })
  );

  const primaryDespatch = enrichedDespatch.find((p) => p.active) || enrichedDespatch[0];
  if (primaryDespatch && "nextSequence" in primaryDespatch && primaryDespatch.nextSequence) {
    defaultDespatchNextSeq = Number(primaryDespatch.nextSequence);
  }

  const anyOk = despatchPrefixRes.ok || receiptPrefixRes.ok || allPrefixRes.ok;
  return {
    success: anyOk,
    despatchPrefixes: enrichedDespatch,
    receiptPrefixes,
    defaultDespatchPrefix: primaryDespatch?.prefix || "",
    defaultReceiptPrefix: (receiptPrefixes.find((p) => p.active) || receiptPrefixes[0])?.prefix || "",
    defaultDespatchNextSeq,
    error: anyOk ? undefined : despatchPrefixRes.fault || allPrefixRes.fault || "E-İrsaliye seri ön ekleri alınamadı.",
  };
}

/**
 * Pre-validates a UBL-TR DespatchAdvice XML against GİB XSD + Schematron via KolayEntegrasyon
 */
export async function controlDespatchXmlOnKolay(creds: KolayCredentials, xmlContent: string) {
  const res = await callKolayDespatchSoap(
    "despatch",
    "controlDespatchXML",
    `<despatchXML><![CDATA[${escapeCdata(xmlContent)}]]></despatchXML>`,
    creds
  );

  if (!res.ok) {
    return { success: false, code: "SOAP_FAULT", explanation: res.fault || "XML doğrulama başarısız oldu." };
  }

  const ret = res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const explanation = String(ret.explanation || "").trim();
  const cause = String(ret.cause || "").trim();
  const success = isKolaySuccessCode(code, explanation, cause);

  return {
    success,
    code,
    explanation: explanation || (success ? "E-İrsaliye XML GİB şema ve şematron doğrulamasından geçti." : "XML doğrulama hatası."),
    cause,
  };
}

/**
 * Sends a UBL-TR 1.2 DespatchAdvice to KolayEntegrasyon DespatchWS
 */
export async function sendDespatchToKolay(
  creds: KolayCredentials,
  params: {
    documentUUID: string;
    xmlContent: string;
    sourceUrn: string;
    destinationUrn: string;
    documentNoPrefix?: string;
    localId?: string;
    documentId?: string;
    documentDate?: string;
    note?: string;
    autoGenerateNumber?: boolean;
    saveAsDraft?: boolean;
  }
) {
  const autoGen = params.autoGenerateNumber !== false;
  const docDate = (params.documentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const formattedPrefix = normalizeDespatchPrefix7(params.documentNoPrefix, "IRS", docDate);
  const method = autoGen ? "sendDespatchWithoutDocumentId" : "sendDespatch";

  const fieldsXml = [
    `<documentUUID>${escapeXml(params.documentUUID)}</documentUUID>`,
    `<xmlContent><![CDATA[${escapeCdata(params.xmlContent)}]]></xmlContent>`,
    params.sourceUrn ? `<sourceUrn>${escapeXml(params.sourceUrn)}</sourceUrn>` : "",
    params.destinationUrn ? `<destinationUrn>${escapeXml(params.destinationUrn)}</destinationUrn>` : "",
    `<documentNoPrefix>${escapeXml(formattedPrefix)}</documentNoPrefix>`,
    params.localId ? `<localId>${escapeXml(params.localId)}</localId>` : "",
    !autoGen && params.documentId ? `<documentId>${escapeXml(params.documentId)}</documentId>` : "",
    `<submitForApproval>${params.saveAsDraft ? "true" : "false"}</submitForApproval>`,
    `<documentDate>${escapeXml(docDate)}</documentDate>`,
    params.note ? `<note>${escapeXml(params.note)}</note>` : "",
  ]
    .filter(Boolean)
    .join("");

  const res = await callKolayDespatchSoap(
    "despatch",
    method,
    `<inputDocumentList>${fieldsXml}</inputDocumentList>`,
    creds,
    35000
  );

  if (!res.ok) {
    return {
      success: false,
      code: "SOAP_FAULT",
      explanation: res.fault || "E-İrsaliye web servisine gönderilemedi.",
      cause: "",
      documentUUID: params.documentUUID,
      documentID: params.documentId || "",
    };
  }

  const retList = toArray(res.body?.return);
  const ret = retList[0] || res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const explanation = String(ret.explanation || "").trim();
  const cause = String(ret.cause || "").trim();
  const success = isKolaySuccessCode(code, explanation, cause);

  return {
    success,
    code,
    explanation: explanation || (success ? "E-İrsaliye başarıyla gönderildi." : "E-İrsaliye gönderilemedi."),
    cause,
    documentUUID: String(ret.documentUUID || params.documentUUID),
    documentID: String(ret.documentID || params.documentId || ""),
  };
}

/**
 * Queries single E-İrsaliye status or downloads official PDF/XML/HTML
 */
export async function queryDespatchStatusFromKolay(
  creds: KolayCredentials,
  params: {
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
    return { success: false, error: "Sorgulanacak irsaliye UUID veya Belge No bulunamadı." };
  }

  const method = params.direction === "inbox" ? "QueryInboxDocument" : "QueryOutboxDocument";
  const res = await callKolayDespatchSoap(
    "queryDespatch",
    method,
    `<paramType>${escapeXml(paramType)}</paramType><parameter>${escapeXml(parameter)}</parameter><withXML>${escapeXml(withXML)}</withXML>`,
    creds
  );

  if (!res.ok) {
    return { success: false, error: res.fault || "E-İrsaliye durumu sorgulanamadı." };
  }

  const ret = res.body?.return || {};
  const docs = toArray(ret.documents);
  if (docs.length === 0) {
    return {
      success: false,
      queryState: Number(ret.queryState) || 0,
      error: ret.stateExplanation || "Entegratörde eşleşen E-İrsaliye kaydı bulunamadı.",
    };
  }

  const doc = docs[0];
  const mappedStatus = mapGibDespatchStatusCode(doc.state_code, doc.state_explanation, doc.cancelled, doc.response_code);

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

/**
 * Syncs incoming or outgoing E-İrsaliye documents by date range (WSDL-exact with pagination)
 */
export async function queryDespatchesByDateRange(
  creds: KolayCredentials,
  params: {
    direction: "inbox" | "outbox";
    startDate: string;
    endDate: string;
    withXML?: "NONE" | "XML" | "PDF" | "HTML" | "YES" | "NO";
  }
) {
  const rawStartDate = String(params.startDate || "").slice(0, 10);
  const rawEndDate = String(params.endDate || "").slice(0, 10);

  const normalizeWithXml = (val?: string): string => {
    const upper = String(val || "").trim().toUpperCase();
    if (upper === "XML" || upper === "PDF" || upper === "HTML" || upper === "NONE") return upper;
    if (upper === "YES") return "XML";
    if (upper === "NO") return "NONE";
    return params.direction === "inbox" ? "XML" : "NONE";
  };

  let activeWithXml = normalizeWithXml(params.withXML);
  let useTimeSuffix = true;

  const invokePage = async (minRecordId: number, withXmlVal: string, includeTime: boolean) => {
    const startVal = includeTime ? `${rawStartDate} 00:00:00` : rawStartDate;
    const endVal = includeTime ? `${rawEndDate} 23:59:59` : rawEndDate;

    if (params.direction === "inbox") {
      // Live WSDL QueryInboxDocumentWithDocumentDate (singular Document + takenFromEntegrator):
      return callKolayDespatchSoap(
        "queryDespatch",
        "QueryInboxDocumentWithDocumentDate",
        `<startDate>${escapeXml(startVal)}</startDate><endDate>${escapeXml(endVal)}</endDate><documentType>1</documentType><queried>ALL</queried><withXML>${escapeXml(withXmlVal)}</withXML><takenFromEntegrator>ALL</takenFromEntegrator><minRecordId>${escapeXml(String(minRecordId))}</minRecordId>`,
        creds,
        35000
      );
    }

    // Live WSDL QueryOutboxDocumentWithDocumentDate (singular Document, NO takenFromEntegrator):
    return callKolayDespatchSoap(
      "queryDespatch",
      "QueryOutboxDocumentWithDocumentDate",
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

    const extractErrText = (r: typeof res) =>
      `${r.fault || ""} ${r.body?.return?.stateExplanation || ""}`.trim();

    if (page === 0) {
      let errText = extractErrText(res);
      if ((!res.ok || Number(res.body?.return?.queryState) !== 0) && /withXML/i.test(errText)) {
        const altWithXml = activeWithXml === "NONE" ? "NO" : activeWithXml === "XML" ? "YES" : "NONE";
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
      return { success: false, documents: [], error: res.fault || "E-İrsaliyeler sorgulanamadı." };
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
        error: explanation || "E-İrsaliye sorgulama başarısız oldu.",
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
    const mappedStatus = mapGibDespatchStatusCode(doc.state_code, doc.state_explanation, doc.cancelled, doc.response_code);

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

    return {
      documentUUID: String(doc.document_uuid || ""),
      documentID: String(doc.document_id || ""),
      envelopeUUID: String(doc.envelope_uuid || ""),
      profile: String(doc.document_profile || "TEMELIRSALIYE"),
      despatchType: String(doc.document_type_code || "SEVK"),
      issueDate: String(doc.document_issue_date || doc.system_creation_time || "").slice(0, 10),
      sourceId: String(doc.source_id || ""),
      sourceTitle: String(doc.source_title || sourcePerson || "").trim(),
      sourceUrn: String(doc.source_urn || ""),
      destinationId: String(doc.destination_id || ""),
      destinationTitle: String(doc.destination_title || destPerson || doc.buyerCustomerPartyName || buyerPerson || "").trim(),
      destinationUrn: String(doc.destination_urn || ""),
      currency: String(doc.currency_code || "TRY"),
      amount: Number(doc.invoice_total || doc.taxInclusiveAmount || doc.lineExtensionAmount || 0) || 0,
      stateCode: String(doc.state_code || ""),
      stateExplanation: String(doc.state_explanation || ""),
      status: mappedStatus,
      cancelled: String(doc.cancelled || ""),
      responseCode: String(doc.response_code || ""),
      xmlContent: decoded?.xmlText || "",
    };
  });

  return {
    success: true,
    count: docs.length,
    documents: docs,
  };
}

/**
 * Sends a quick ReceiptAdvice / AppResponse (KABUL / RED / KISMIKABUL) for an incoming E-İrsaliye
 */
export async function sendDespatchAppResponseOnKolay(
  creds: KolayCredentials,
  params: {
    despatchUUID: string;
    responseCode: "KABUL" | "RED" | "KISMIKABUL";
    receiptAdviceNote?: string;
    selectedPrefix?: string;
  }
) {
  if (!params.despatchUUID) {
    return { success: false, error: "Yanıt verilecek E-İrsaliye UUID bilgisi eksik." };
  }
  const codeVal: "KABUL" | "RED" | "KISMIKABUL" =
    params.responseCode === "RED"
      ? "RED"
      : params.responseCode === "KISMIKABUL"
        ? "KISMIKABUL"
        : "KABUL";

  const prefix7 = params.selectedPrefix ? normalizeDespatchPrefix7(params.selectedPrefix, "IRY") : "";
  const bodyXml = [
    `<despatchUUID>${escapeXml(params.despatchUUID)}</despatchUUID>`,
    `<responseCode>${escapeXml(codeVal)}</responseCode>`,
    `<receiptAdviceNote>${escapeXml(params.receiptAdviceNote || (codeVal === "KABUL" ? "Ürünler eksiksiz teslim alındı." : codeVal === "KISMIKABUL" ? "Kısmi kabul yapıldı." : "İrsaliye reddedildi."))}</receiptAdviceNote>`,
    prefix7 ? `<selectedPrefix>${escapeXml(prefix7)}</selectedPrefix>` : "",
  ]
    .filter(Boolean)
    .join("");

  const res = await callKolayDespatchSoap("despatch", "sendAppResponse", bodyXml, creds);
  if (!res.ok) {
    return { success: false, error: res.fault || "İrsaliye yanıtı gönderilemedi." };
  }

  const ret = res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const explanation = String(ret.explanation || "").trim();
  const cause = String(ret.cause || "").trim();
  const success = isKolaySuccessCode(code, explanation, cause);

  return {
    success,
    code,
    documentUUID: String(ret.documentUUID || ""),
    documentID: String(ret.documentID || ""),
    explanation: explanation || (success ? `İrsaliye yanıtı (${codeVal}) GİB'e iletildi.` : "İrsaliye yanıtı gönderilemedi."),
    error: success ? undefined : (cause ? `${explanation} (${cause})` : explanation || "İrsaliye yanıtı gönderilemedi."),
  };
}

/**
 * Sends a detailed line-level UBL-TR 1.2 ReceiptAdvice XML (Kısmi Kabul / Eksik / Fazla / Red miktarlarıyla)
 */
export async function sendReceiptAdviceXmlOnKolay(
  creds: KolayCredentials,
  params: {
    documentUUID: string;
    xmlContent: string;
    sourceUrn: string;
    destinationUrn: string;
    documentNoPrefix?: string;
    documentDate?: string;
    note?: string;
  }
) {
  const docDate = (params.documentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const formattedPrefix = normalizeDespatchPrefix7(params.documentNoPrefix, "IRY", docDate);

  const fieldsXml = [
    `<documentUUID>${escapeXml(params.documentUUID)}</documentUUID>`,
    `<xmlContent><![CDATA[${escapeCdata(params.xmlContent)}]]></xmlContent>`,
    params.sourceUrn ? `<sourceUrn>${escapeXml(params.sourceUrn)}</sourceUrn>` : "",
    params.destinationUrn ? `<destinationUrn>${escapeXml(params.destinationUrn)}</destinationUrn>` : "",
    `<documentNoPrefix>${escapeXml(formattedPrefix)}</documentNoPrefix>`,
    `<submitForApproval>false</submitForApproval>`,
    `<documentDate>${escapeXml(docDate)}</documentDate>`,
    params.note ? `<note>${escapeXml(params.note)}</note>` : "",
  ]
    .filter(Boolean)
    .join("");

  const res = await callKolayDespatchSoap(
    "despatch",
    "sendReceiptAdviceWithoutDocumentId",
    `<inputDocumentList>${fieldsXml}</inputDocumentList>`,
    creds,
    35000
  );

  if (!res.ok) {
    return { success: false, error: res.fault || "İrsaliye yanıt belgesi gönderilemedi." };
  }

  const retList = toArray(res.body?.return);
  const ret = retList[0] || res.body?.return || {};
  const code = String(ret.code ?? "").trim();
  const explanation = String(ret.explanation || "").trim();
  const cause = String(ret.cause || "").trim();
  const success = isKolaySuccessCode(code, explanation, cause);

  return {
    success,
    code,
    documentUUID: String(ret.documentUUID || params.documentUUID),
    documentID: String(ret.documentID || ""),
    explanation: explanation || (success ? "İrsaliye yanıt belgesi (ReceiptAdvice) gönderildi." : "İrsaliye yanıtı gönderilemedi."),
    error: success ? undefined : (cause ? `${explanation} (${cause})` : explanation || "İrsaliye yanıtı gönderilemedi."),
  };
}
