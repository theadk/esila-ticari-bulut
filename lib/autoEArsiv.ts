import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { QRCodeSVG } from 'qrcode.react';
import { Customer, Settings } from '../types';
import { apiFetch, invalidateApiCache } from './api';
import {
  fetchTcmbRateForCurrency,
  normalizeCurrencyCode,
  formatTcmbConversionNote,
  roundCurrency2,
  roundUnitPrice4,
} from './currency';
import {
  generate80mmEArsivHtml,
  generateThermalReceiptHtml,
  numberToTurkishWords,
  printHtml,
} from './printUtils';
import {
  dispatchThermalPrint,
  EscPosClientPayload,
} from './thermalPrinterClient';

const recentThermalPayloads = new Map<string, EscPosClientPayload>();

function cacheThermalPayload(html: string, payload: EscPosClientPayload) {
  recentThermalPayloads.set(html, payload);
  if (recentThermalPayloads.size > 8) {
    const firstKey = recentThermalPayloads.keys().next().value;
    if (firstKey) recentThermalPayloads.delete(firstKey);
  }
}

/**
 * Reprints a previously generated 80mm thermal document using the active printer port
 * (USB WebUSB / Network TCP 9100 / Browser driver).
 */
export function reprintThermalHtml(html: string, settings: Settings): void {
  const payload = recentThermalPayloads.get(html);
  if (payload) {
    void dispatchThermalPrint(html, payload, settings);
  } else {
    void printHtml(html);
  }
}

export interface AutoEArsivLineInput {
  productId?: string;
  productName: string;
  quantity: number;
  unit?: string;
  /** Unit price (KDV-inclusive if pricesIncludeTax=true, KDV-exclusive if pricesIncludeTax=false) */
  unitPrice: number;
  taxRate?: number;
  /** Percentage discount 0-100 */
  discountPercent?: number;
}

export interface IssueAutoEArsivParams {
  source: 'hizli_satis' | 'siparis';
  orderId: string;
  customer?: Customer | null;
  customerName?: string;
  items: AutoEArsivLineInput[];
  total?: number;
  subTotal?: number;
  taxTotal?: number;
  currency?: string;
  exchangeRate?: number;
  paymentMethod?: string;
  notes?: string;
  pricesIncludeTax: boolean;
  settings: Settings;
  existingEInvoices: any[];
  hydrateEInvoices: (list: any[]) => void;
}

export interface IssueAutoEArsivResult {
  success: boolean;
  documentID?: string;
  documentUUID?: string;
  invoiceRecord?: any;
  error?: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function generateDraftEArsivId(settings: Settings): string {
  const prefix =
    String(settings.prefix_earsiv || 'EAR')
      .trim()
      .toUpperCase()
      .slice(0, 3) || 'EAR';
  const year = new Date().getFullYear();
  const seq = String(Date.now()).slice(-7);
  return `${prefix}${year}00${seq}`;
}

/**
 * Checks whether Settings has auto E-Arşiv mode active for Hızlı Satış & Siparişler.
 */
export function isAutoEArsivEnabled(settings?: Settings | null): boolean {
  return settings?.sales_document_mode === 'earsiv';
}

/**
 * Directly issues a GİB E-Arşiv Fatura via Esila Efatura integration (/api/kolayentegrasyon/send)
 * and persists the resulting record into /api/e_invoices + client store.
 */
export async function issueAutoEArsivInvoice(
  params: IssueAutoEArsivParams
): Promise<IssueAutoEArsivResult> {
  const {
    source,
    orderId,
    customer,
    items,
    currency = 'TRY',
    exchangeRate = 1,
    paymentMethod,
    notes,
    pricesIncludeTax,
    settings,
    existingEInvoices,
    hydrateEInvoices,
  } = params;

  if (!settings?.efatura_username?.trim() || !settings?.efatura_password?.trim()) {
    return {
      success: false,
      error:
        'Esila Efatura web servis bilgileri eksik. Lütfen Ayarlar > E-Fatura sekmesinden kullanıcı adı ve şifrenizi kaydedin.',
    };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return {
      success: false,
      error: 'Fatura kesilecek ürün satırı bulunamadı.',
    };
  }

  const issueDate = new Date().toISOString().slice(0, 10);
  const normalizedCurrency = normalizeCurrencyCode(currency);
  let resolvedExchangeRate = normalizedCurrency === 'TRY' ? 1 : Number(exchangeRate) || 0;
  let resolvedExchangeRateDate = issueDate;

  if (normalizedCurrency !== 'TRY') {
    const tcmb = await fetchTcmbRateForCurrency(normalizedCurrency, issueDate);
    if (tcmb.success && tcmb.rate > 0) {
      resolvedExchangeRate = tcmb.rate;
      resolvedExchangeRateDate = tcmb.date || issueDate;
    } else if (!(resolvedExchangeRate > 0) || resolvedExchangeRate === 1) {
      return {
        success: false,
        error:
          tcmb.error ||
          `TCMB ${normalizedCurrency} döviz kuru çekilemediği için fatura TL'ye çevrilemedi.`,
      };
    }
  }

  const isForeignSale = normalizedCurrency !== 'TRY' && resolvedExchangeRate > 0;
  const rateMultiplier = isForeignSale ? resolvedExchangeRate : 1;

  // Normalize lines into KDV-inclusive prices in TRY for /api/kolayentegrasyon/send (which uses pricesIncludeTax: true)
  let calcSubTotal = 0;
  let calcTaxTotal = 0;
  let calcTotal = 0;
  let calcOriginalTotal = 0;

  const normalizedItems = items.map((line) => {
    const qty = Number(line.quantity) || 1;
    const taxRate = Number(line.taxRate ?? 20);
    const discountPct = Math.max(0, Math.min(100, Number(line.discountPercent || 0)));
    const rawPriceOrig = Number(line.unitPrice) || 0;

    // Apply percentage discount to unit price so line total sent to UBL matches exactly
    const discountedUnitOrig = rawPriceOrig * (1 - discountPct / 100);
    const origLineGross = pricesIncludeTax
      ? roundCurrency2(discountedUnitOrig * qty)
      : roundCurrency2(discountedUnitOrig * qty * (1 + taxRate / 100));
    calcOriginalTotal += origLineGross;

    const discountedUnitTry = discountedUnitOrig * rateMultiplier;

    let grossUnitPrice: number;
    let netLineTotal: number;
    let grossLineTotal: number;
    let lineTax: number;

    if (pricesIncludeTax) {
      grossUnitPrice = roundUnitPrice4(discountedUnitTry);
      grossLineTotal = roundCurrency2(grossUnitPrice * qty);
      netLineTotal = roundCurrency2(grossLineTotal / (1 + taxRate / 100));
      lineTax = roundCurrency2(grossLineTotal - netLineTotal);
    } else {
      netLineTotal = roundCurrency2(discountedUnitTry * qty);
      lineTax = roundCurrency2(netLineTotal * (taxRate / 100));
      grossLineTotal = roundCurrency2(netLineTotal + lineTax);
      grossUnitPrice = roundUnitPrice4(grossLineTotal / qty);
    }

    calcSubTotal += netLineTotal;
    calcTaxTotal += lineTax;
    calcTotal += grossLineTotal;

    return {
      productId: line.productId || '',
      productName: line.productName || 'Ürün / Hizmet',
      quantity: qty,
      unit: line.unit || 'Adet',
      price: grossUnitPrice,
      taxRate,
      discountRate: 0,
    };
  });

  const originalTotal = roundCurrency2(params.total ?? calcOriginalTotal);
  const finalSubTotal = isForeignSale
    ? roundCurrency2(params.subTotal !== undefined ? Number(params.subTotal) * rateMultiplier : calcSubTotal)
    : roundCurrency2(params.subTotal ?? calcSubTotal);
  const finalTaxTotal = isForeignSale
    ? roundCurrency2(params.taxTotal !== undefined ? Number(params.taxTotal) * rateMultiplier : calcTaxTotal)
    : roundCurrency2(params.taxTotal ?? calcTaxTotal);
  const finalTotal = isForeignSale
    ? roundCurrency2(params.total !== undefined ? Number(params.total) * rateMultiplier : calcTotal)
    : roundCurrency2(params.total ?? calcTotal);

  const resolvedCustomerName =
    customer?.companyName ||
    customer?.name ||
    params.customerName ||
    'Perakende Müşteri';

  const draftId = generateDraftEArsivId(settings);

  const isZeroKdvInvoice =
    finalTaxTotal === 0 || normalizedItems.some((it) => Number(it.taxRate) === 0);
  const resolvedInvoiceType = isZeroKdvInvoice ? 'ISTISNA' : 'SATIS';

  const tcmbNote = isForeignSale
    ? formatTcmbConversionNote({
        originalCurrency: normalizedCurrency,
        exchangeRate: resolvedExchangeRate,
        exchangeRateDate: resolvedExchangeRateDate,
        originalTotal,
        tryTotal: finalTotal,
      })
    : '';

  const sourceLabel = source === 'hizli_satis' ? 'Hızlı Satış' : 'Sipariş';
  const noteParts = [
    notes?.trim(),
    `${sourceLabel} Belge No: ${orderId}`,
    paymentMethod ? `Ödeme Yöntemi: ${paymentMethod}` : '',
    tcmbNote,
  ].filter(Boolean);
  const fullNote = noteParts.join(' | ');

  const baseInvoice = {
    id: draftId,
    orderId,
    customerName: resolvedCustomerName,
    amount: finalTotal,
    subTotal: finalSubTotal,
    taxTotal: finalTaxTotal,
    total: finalTotal,
    currency: 'TRY',
    exchangeRate: resolvedExchangeRate,
    ...(isForeignSale
      ? {
          originalCurrency: normalizedCurrency,
          originalTotal,
          exchangeRateDate: resolvedExchangeRateDate,
        }
      : {}),
    type: 'E-Arşiv Fatura',
    scenario: 'EARSIVFATURA',
    invoiceType: resolvedInvoiceType,
    exceptionCode: isZeroKdvInvoice ? '351' : '',
    exceptionReason: isZeroKdvInvoice ? 'KDV - İstisna Olmayan Diğer' : '',
    destinationUrn: '',
    date: issueDate,
    note: fullNote,
    notes: fullNote,
    items: normalizedItems,
    status: 'Taslak' as const,
  };

  const customerPayload = customer
    ? {
        name: customer.name || resolvedCustomerName,
        companyName: customer.companyName || customer.name || resolvedCustomerName,
        taxNumber: customer.taxNumber || '11111111111',
        taxOffice: customer.taxOffice || '',
        address: customer.address || '',
        city: customer.city || 'İstanbul',
        district: customer.district || 'Merkez',
        phone: customer.phone || '',
        email: customer.email || '',
      }
    : {
        name: resolvedCustomerName,
        companyName: resolvedCustomerName,
        taxNumber: '11111111111',
        taxOffice: '',
        address: '',
        city: 'İstanbul',
        district: 'Merkez',
      };

  try {
    const res = await apiFetch('/api/kolayentegrasyon/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoice: baseInvoice,
        customer: customerPayload,
        items: normalizedItems,
        channel: 'E-Arşiv',
        autoDetectChannel: false,
        username: settings.efatura_username || '',
        password: settings.efatura_password || '',
        apiKey: settings.efatura_apikey || '',
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return {
        success: false,
        error:
          data.error ||
          data.explanation ||
          'Esila Efatura E-Arşiv gönderimi başarısız oldu.',
      };
    }

    const officialId = data.documentID || draftId;
    const officialUuid = data.documentUUID || '';

    const sentInvoice = {
      ...baseInvoice,
      id: officialId,
      uuid: officialUuid,
      type: 'E-Arşiv Fatura',
      scenario: 'EARSIVFATURA',
      invoiceType: data.invoiceType || baseInvoice.invoiceType,
      currency: data.currency || baseInvoice.currency,
      exchangeRate: data.exchangeRate || baseInvoice.exchangeRate,
      ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
      ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
      ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
      ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
      destinationUrn: data.destinationUrn || '',
      xmlContent: data.xmlContent || '',
      status: 'Gönderildi' as const,
      gibStatusCode: data.code || '0',
      gibStatusExplanation: data.explanation || 'Esila Efatura üzerinden GİB E-Arşiv olarak iletildi.',
    };

    try {
      const saveRes = await apiFetch('/api/e_invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sentInvoice),
      });
      if (saveRes.ok) {
        invalidateApiCache();
      }
    } catch (persistErr) {
      console.error('E-Arşiv veritabanına kayıt uyarısı:', persistErr);
    }

    hydrateEInvoices([
      sentInvoice,
      ...(existingEInvoices || []).filter((i: any) => String(i.id) !== String(sentInvoice.id)),
    ]);

    return {
      success: true,
      documentID: officialId,
      documentUUID: officialUuid,
      invoiceRecord: sentInvoice,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Esila Efatura servisine ulaşılamadı.',
    };
  }
}

function buildGibEArsivQrSvg(payload: Record<string, string | number>): string {
  if (typeof document === 'undefined') return '';
  try {
    const container = document.createElement('div');
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        React.createElement(QRCodeSVG, {
          value: JSON.stringify(payload),
          size: 96,
          level: 'M',
          bgColor: '#ffffff',
          fgColor: '#000000',
        })
      );
    });
    const svgMarkup = container.innerHTML;
    setTimeout(() => {
      try {
        root.unmount();
      } catch {
        // Ignore cleanup errors
      }
    }, 0);
    return svgMarkup;
  } catch {
    return '';
  }
}

/**
 * Generates and prints an authentic 80mm thermal GİB E-Arşiv Fatura (same roll format as a POS bilgi fişi,
 * complete with Seller/Buyer VKN/TCKN, Fatura No, ETTN, KDV breakdown, Turkish amount-in-words, and GİB QR code).
 * Returns the generated HTML so callers can cache it for 1-click reprinting.
 */
export function printEArsivThermalCopy(options: {
  settings: Settings;
  documentID: string;
  documentUUID?: string;
  orderId?: string;
  customer?: Customer | null;
  customerName: string;
  paymentMethod?: string;
  date?: string;
  items: {
    name: string;
    quantity: number;
    unit?: string;
    price: number;
    total: number;
    taxRate?: number;
    discount?: number;
  }[];
  subTotal?: number;
  taxTotal?: number;
  total: number;
  currency?: string;
  invoiceType?: string;
  exchangeRateNote?: string;
  pricesIncludeTax?: boolean;
  /** Default true — triggers immediate thermal printing */
  autoPrint?: boolean;
}): string {
  const {
    settings,
    documentID,
    documentUUID,
    orderId,
    customer,
    customerName,
    paymentMethod,
    date,
    items,
    subTotal,
    taxTotal,
    total,
    currency = 'TRY',
    invoiceType,
    exchangeRateNote,
    pricesIncludeTax = true,
    autoPrint = true,
  } = options;

  const sellerVkn = String(settings.taxNumber || localStorage.getItem('esila_tenant_id') || '1111111111').replace(/\D/g, '');
  const buyerVkn = String(customer?.taxNumber || '').replace(/\D/g, '') || '11111111111';
  const issueDateIso = (() => {
    const d = date ? new Date(date) : new Date();
    return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
  })();

  const computedSub = typeof subTotal === 'number' ? subTotal : round2(total / 1.2);
  const computedTax = typeof taxTotal === 'number' ? taxTotal : round2(total - computedSub);
  const resolvedQrTip = invoiceType || (computedTax === 0 ? 'ISTISNA' : 'SATIS');
  const resolvedQrCurrency = normalizeCurrencyCode(currency);

  const qrPayloadObj = {
    vkntckn: sellerVkn,
    avkntckn: buyerVkn,
    senaryo: 'EARSIVFATURA',
    tip: resolvedQrTip,
    tarih: issueDateIso,
    no: documentID,
    ettn: documentUUID || '',
    parabirimi: resolvedQrCurrency,
    malhizmettoplam: computedSub.toFixed(2),
    kdvmatrah: computedSub.toFixed(2),
    hesaplanankdv: computedTax.toFixed(2),
    vergidahil: round2(total).toFixed(2),
    odenecek: round2(total).toFixed(2),
  };

  const showQr = settings.earsiv80_show_qr !== false;
  const qrSvgMarkup = showQr ? buildGibEArsivQrSvg(qrPayloadObj) : '';
  const resolvedFooter =
    settings.earsiv80_footer_text ||
    settings.printer_footer_text ||
    'Bizi tercih ettiğiniz için teşekkür ederiz.';
  const resolvedCustomerName =
    customer?.companyName || customer?.name || customerName || 'Perakende Müşteri';
  const resolvedDate = date || new Date().toISOString();

  const html = generate80mmEArsivHtml({
    storeName: settings.companyName || 'Esila Ticari',
    storeAddress: settings.address || '',
    storePhone: settings.phone || '',
    taxOffice: settings.taxOffice || '',
    taxNumber: settings.taxNumber || sellerVkn,
    companyLogo: settings.companyLogo || '',
    documentID,
    documentUUID,
    orderId,
    date: resolvedDate,
    customerName: resolvedCustomerName,
    customerTaxNumber: buyerVkn,
    customerTaxOffice: customer?.taxOffice || '',
    customerAddress: customer?.address || '',
    customerPhone: customer?.phone || '',
    paymentMethod,
    items,
    subTotal,
    taxTotal,
    total,
    pricesIncludeTax,
    qrSvgMarkup,
    exchangeRateNote,
    headerText: settings.printer_header_text || '',
    footerText: resolvedFooter,
    settings,
  });

  const escPosPayload: EscPosClientPayload = {
    kind: 'earsiv',
    title: settings.earsiv80_title || 'E-ARŞİV FATURA',
    subtitle:
      settings.earsiv80_subtitle !== undefined
        ? settings.earsiv80_subtitle
        : 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ',
    storeName: settings.companyName || 'Esila Ticari',
    storeAddress: settings.receiptTemplate_showAddress !== false ? (settings.address || '') : '',
    storePhone: settings.receiptTemplate_showPhone !== false ? (settings.phone || '') : '',
    taxOffice: settings.receiptTemplate_showTaxInfo !== false ? (settings.taxOffice || '') : '',
    taxNumber: settings.receiptTemplate_showTaxInfo !== false ? (settings.taxNumber || sellerVkn) : '',
    documentID,
    documentUUID,
    orderId,
    date: resolvedDate,
    customerName: resolvedCustomerName,
    customerTaxNumber: buyerVkn,
    customerTaxOffice: customer?.taxOffice || '',
    customerAddress: customer?.address || '',
    paymentMethod,
    items,
    subTotal: computedSub,
    taxTotal: computedTax,
    total,
    amountInWords: numberToTurkishWords(total),
    qrPayload: JSON.stringify(qrPayloadObj),
    showQr,
    showEttn: settings.earsiv80_show_ettn !== false,
    showKdvBreakdown: settings.earsiv80_show_kdv_breakdown !== false,
    showWordsTotal: settings.earsiv80_show_words_total !== false,
    showWaybillNote: settings.earsiv80_show_waybill_note !== false,
    legalNote:
      settings.earsiv80_legal_note !== undefined
        ? settings.earsiv80_legal_note
        : "509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.",
    headerText: settings.printer_header_text || '',
    footerText: resolvedFooter,
  };

  cacheThermalPayload(html, escPosPayload);

  if (autoPrint) {
    void dispatchThermalPrint(html, escPosPayload, settings);
  }
  return html;
}

/**
 * Generates and prints a standard 80mm thermal Bilgi Fişi for orders or quick sales.
 */
export function printInfoReceiptThermal(options: {
  settings: Settings;
  receiptNumber: string;
  customerName: string;
  paymentMethod?: string;
  date?: string;
  items: { name: string; quantity: number; price: number; total: number; discount?: number }[];
  subTotal?: number;
  taxTotal?: number;
  total: number;
  autoPrint?: boolean;
}): string {
  const {
    settings,
    receiptNumber,
    customerName,
    paymentMethod,
    date,
    items,
    subTotal,
    taxTotal,
    total,
    autoPrint = true,
  } = options;

  const resolvedDate = date || new Date().toISOString();
  const resolvedHeader = settings.printer_header_text || 'BİLGİ FİŞİ';
  const resolvedFooter =
    settings.printer_footer_text || 'Bizi tercih ettiğiniz için teşekkür ederiz.\nMali değeri yoktur.';

  const html = generateThermalReceiptHtml({
    storeName: settings.companyName || 'Esila Ticari',
    storeAddress: settings.address || '',
    storePhone: settings.phone || '',
    taxOffice: settings.taxOffice || '',
    taxNumber: settings.taxNumber || '',
    companyLogo: settings.companyLogo || '',
    date: resolvedDate,
    receiptNumber,
    customerName,
    items,
    subTotal,
    taxTotal,
    total,
    paymentMethod,
    headerText: resolvedHeader,
    footerText: resolvedFooter,
    settings,
  });

  const escPosPayload: EscPosClientPayload = {
    kind: 'bilgi_fisi',
    storeName: settings.companyName || 'Esila Ticari',
    storeAddress: settings.receiptTemplate_showAddress !== false ? (settings.address || '') : '',
    storePhone: settings.receiptTemplate_showPhone !== false ? (settings.phone || '') : '',
    taxOffice: settings.receiptTemplate_showTaxInfo !== false ? (settings.taxOffice || '') : '',
    taxNumber: settings.receiptTemplate_showTaxInfo !== false ? (settings.taxNumber || '') : '',
    documentID: receiptNumber,
    date: resolvedDate,
    customerName,
    paymentMethod,
    items,
    subTotal,
    taxTotal,
    total,
    headerText: resolvedHeader,
    footerText: resolvedFooter,
  };

  cacheThermalPayload(html, escPosPayload);

  if (autoPrint) {
    void dispatchThermalPrint(html, escPosPayload, settings);
  }
  return html;
}
