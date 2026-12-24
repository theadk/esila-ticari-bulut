import { XMLParser } from "fast-xml-parser";

export interface TcmbRateEntry {
  code: string;
  name: string;
  unit: number;
  forexBuying: number;
  forexSelling: number;
  banknoteBuying: number;
  banknoteSelling: number;
  /** Effective per-1-unit TRY exchange rate (prefers ForexSelling, falls back to ForexBuying / Banknote). */
  rate: number;
}

export interface TcmbRatesSnapshot {
  source: "TCMB";
  date: string;
  requestedDate: string;
  bulletinNo: string;
  fetchedAt: number;
  rates: Record<string, TcmbRateEntry>;
  rawXml: string;
}

export interface TcmbCurrencyRateResult {
  success: boolean;
  currency: string;
  rate: number;
  forexBuying: number;
  forexSelling: number;
  unit: number;
  date: string;
  bulletinNo: string;
  source: "TCMB" | "TRY";
  error?: string;
}

const TCMB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const snapshotCache = new Map<string, TcmbRatesSnapshot>();
let latestTodaySnapshot: TcmbRatesSnapshot | null = null;

const tcmbXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
});

export function normalizeCurrencyCode(raw?: string | null): string {
  const cleaned = String(raw || "TRY").trim().toUpperCase();
  if (!cleaned || cleaned === "TL" || cleaned === "₺") return "TRY";
  return cleaned;
}

function parseDecimal(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const str = String(val).trim().replace(",", ".");
  if (!str) return 0;
  const num = Number(str);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function getTodayIsoTurkey(): string {
  try {
    // Turkey is UTC+3 year-round
    const nowTr = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return nowTr.toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function buildArchiveUrlForIsoDate(isoDate: string): string {
  const [yyyy, mm, dd] = isoDate.split("-");
  return `https://www.tcmb.gov.tr/kurlar/${yyyy}${mm}/${dd}${mm}${yyyy}.xml`;
}

function parseTcmbXml(xmlText: string, requestedDate: string): TcmbRatesSnapshot {
  const parsed = tcmbXmlParser.parse(xmlText);
  const root = parsed?.Tarih_Date || {};

  const rawDateAttr = String(root["@_Date"] || root["@_Tarih"] || "").trim();
  let resolvedDate = requestedDate || getTodayIsoTurkey();
  // TCMB @_Tarih is DD.MM.YYYY, @_Date is MM/DD/YYYY
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(String(root["@_Tarih"] || ""))) {
    const [dd, mm, yyyy] = String(root["@_Tarih"]).split(".");
    resolvedDate = `${yyyy}-${mm}-${dd}`;
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(rawDateAttr)) {
    const [mm, dd, yyyy] = rawDateAttr.split("/");
    resolvedDate = `${yyyy}-${mm}-${dd}`;
  }

  const bulletinNo = String(root["@_Bulten_No"] || "").trim();
  const rawCurrencies = Array.isArray(root.Currency)
    ? root.Currency
    : root.Currency
      ? [root.Currency]
      : [];

  const rates: Record<string, TcmbRateEntry> = {};

  for (const item of rawCurrencies) {
    const code = normalizeCurrencyCode(item?.["@_CurrencyCode"] || item?.["@_Kod"]);
    if (!code || code === "TRY") continue;

    const unit = Math.max(1, parseDecimal(item?.Unit) || 1);
    const rawForexBuying = parseDecimal(item?.ForexBuying);
    const rawForexSelling = parseDecimal(item?.ForexSelling);
    const rawBanknoteBuying = parseDecimal(item?.BanknoteBuying);
    const rawBanknoteSelling = parseDecimal(item?.BanknoteSelling);

    const forexBuying = rawForexBuying > 0 ? Number((rawForexBuying / unit).toFixed(6)) : 0;
    const forexSelling = rawForexSelling > 0 ? Number((rawForexSelling / unit).toFixed(6)) : 0;
    const banknoteBuying = rawBanknoteBuying > 0 ? Number((rawBanknoteBuying / unit).toFixed(6)) : 0;
    const banknoteSelling = rawBanknoteSelling > 0 ? Number((rawBanknoteSelling / unit).toFixed(6)) : 0;

    const rate = forexSelling || forexBuying || banknoteSelling || banknoteBuying;
    if (rate <= 0) continue;

    rates[code] = {
      code,
      name: String(item?.Isim || item?.CurrencyName || code).trim(),
      unit,
      forexBuying,
      forexSelling,
      banknoteBuying,
      banknoteSelling,
      rate: Number(rate.toFixed(4)),
    };
  }

  return {
    source: "TCMB",
    date: resolvedDate,
    requestedDate: requestedDate || resolvedDate,
    bulletinNo,
    fetchedAt: Date.now(),
    rates,
    rawXml: xmlText,
  };
}

async function fetchXmlWithTimeout(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "EsilaERP/1.0 (+TCMB-ExchangeRates)",
        Accept: "application/xml, text/xml, */*",
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || !text.includes("<Tarih_Date")) return null;
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getTcmbRatesSnapshot(date?: string): Promise<TcmbRatesSnapshot> {
  const todayIso = getTodayIsoTurkey();
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? date.trim() : "";
  const isHistorical = Boolean(validDate && validDate < todayIso);
  const cacheKey = isHistorical ? validDate : "today";

  const cached = snapshotCache.get(cacheKey);
  const now = Date.now();
  // Historical rates never change; cache them for 12 hours, today's rates for 30 min
  const ttl = isHistorical ? 12 * 60 * 60 * 1000 : TCMB_TTL_MS;
  if (cached && now - cached.fetchedAt < ttl) {
    return cached;
  }

  let xmlText: string | null = null;
  if (isHistorical) {
    // Walk back up to 5 days to handle weekends / public holidays when TCMB does not publish
    for (let offset = 0; offset <= 5; offset++) {
      const candidateDate = shiftIsoDate(validDate, -offset);
      const url = buildArchiveUrlForIsoDate(candidateDate);
      xmlText = await fetchXmlWithTimeout(url);
      if (xmlText) break;
    }
  }

  // Always fall back to today.xml if historical lookup failed or today was requested
  if (!xmlText) {
    xmlText = await fetchXmlWithTimeout("https://www.tcmb.gov.tr/kurlar/today.xml");
  }

  if (!xmlText) {
    if (cached) return cached;
    if (latestTodaySnapshot) return latestTodaySnapshot;
    throw new Error("TCMB döviz kurları servisine ulaşılamadı.");
  }

  const snapshot = parseTcmbXml(xmlText, validDate || todayIso);
  snapshotCache.set(cacheKey, snapshot);
  if (!isHistorical) {
    latestTodaySnapshot = snapshot;
  }
  return snapshot;
}

export async function fetchTcmbRatesXml(date?: string): Promise<{
  xml: string;
  fromCache: boolean;
}> {
  const todayIso = getTodayIsoTurkey();
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? date.trim() : "";
  const isHistorical = Boolean(validDate && validDate < todayIso);
  const cacheKey = isHistorical ? validDate : "today";
  const ttl = isHistorical ? 12 * 60 * 60 * 1000 : TCMB_TTL_MS;

  const existing = snapshotCache.get(cacheKey);
  if (existing && Date.now() - existing.fetchedAt < ttl) {
    return { xml: existing.rawXml, fromCache: true };
  }

  const snap = await getTcmbRatesSnapshot(validDate || undefined);
  return { xml: snap.rawXml, fromCache: false };
}

export async function getTcmbRateForCurrency(
  currency: string,
  date?: string
): Promise<TcmbCurrencyRateResult> {
  const code = normalizeCurrencyCode(currency);
  const todayIso = getTodayIsoTurkey();
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? date.trim() : todayIso;

  if (code === "TRY") {
    return {
      success: true,
      currency: "TRY",
      rate: 1,
      forexBuying: 1,
      forexSelling: 1,
      unit: 1,
      date: validDate,
      bulletinNo: "",
      source: "TRY",
    };
  }

  try {
    const snapshot = await getTcmbRatesSnapshot(validDate);
    const entry = snapshot.rates[code];
    if (!entry || entry.rate <= 0) {
      return {
        success: false,
        currency: code,
        rate: 0,
        forexBuying: 0,
        forexSelling: 0,
        unit: 1,
        date: snapshot.date,
        bulletinNo: snapshot.bulletinNo,
        source: "TCMB",
        error: `TCMB kurlarında ${code} para birimi bulunamadı.`,
      };
    }

    return {
      success: true,
      currency: code,
      rate: entry.rate,
      forexBuying: entry.forexBuying,
      forexSelling: entry.forexSelling,
      unit: entry.unit,
      date: snapshot.date,
      bulletinNo: snapshot.bulletinNo,
      source: "TCMB",
    };
  } catch (err: any) {
    return {
      success: false,
      currency: code,
      rate: 0,
      forexBuying: 0,
      forexSelling: 0,
      unit: 1,
      date: validDate,
      bulletinNo: "",
      source: "TCMB",
      error: String(err?.message || "TCMB kuru çekilemedi."),
    };
  }
}
