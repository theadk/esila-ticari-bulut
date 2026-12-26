import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { InvoiceTemplateConfig, InvoiceTemplateTheme, Settings } from '../types';

export interface InvoiceLineItem {
  code?: string;
  name: string;
  description?: string;
  quantity: number;
  unit?: string;
  unitPriceExclTax: number;
  discountRate?: number;
  discountAmount?: number;
  taxRate: number;
  otherTaxAmount?: number;
}

export interface InvoiceDocumentData {
  invoiceNo: string;
  ettn: string;
  date: string;
  scenario: string; // TEMELFATURA | TICARIFATURA | EARSIVFATURA | IHRACAT
  invoiceType: string; // SATIS | IADE | TEVKIFAT | ISTISNA
  currency?: string; // TRY | USD | EUR | GBP
  exchangeRate?: number;
  originalCurrency?: string;
  originalTotal?: number;
  exchangeRateDate?: string;
  orderNo?: string;
  proposalNo?: string;
  waybillNo?: string;
  waybillDate?: string;
  dueDate?: string;
  paymentMethod?: string;
  customer: {
    name: string;
    address?: string;
    district?: string;
    city?: string;
    country?: string;
    taxOffice?: string;
    taxNumber?: string;
    phone?: string;
    email?: string;
  };
  items: InvoiceLineItem[];
  extraDiscountTotal?: number;
  withholdingRate?: number; // e.g. 0.5 for 5/10 tevkifat
  accommodationTaxRate?: number; // e.g. 2 for %2 Konaklama Vergisi (0059)
  notesOverride?: string;
}

export interface InvoiceBankItem {
  id: string;
  bankName: string;
  accountName: string;
  iban: string;
  currency?: string;
}

export interface ResolvedInvoiceTemplate {
  color: string;
  showQR: boolean;
  showLogo: boolean;
  logoUrl: string;
  stampUrl: string;
  notes: string;
  banks: InvoiceBankItem[];
  layoutOrder: ('info' | 'gib' | 'logo')[];
  config: InvoiceTemplateConfig;
}

export const DEFAULT_INVOICE_TEMPLATE_CONFIG: InvoiceTemplateConfig = {
  theme: 'kurumsal-zumrut',
  fontFamily: 'manrope',
  fontSize: 'normal',
  borderStyle: 'subtle',
  zebraRows: true,
  showGibLogo: true,
  showEttn: true,
  showProductCode: true,
  showDiscountColumn: true,
  showOtherTaxesColumn: false,
  showKdvBreakdown: true,
  showAmountInWords: true,
  showWaybillNotice: true,
  showOrderMeta: true,
  showSignatureBoxes: true,
  showStamp: true,
  showBankSection: true,
  showFooter: true,
  logoHeight: 46,
  stampSize: 92,
  sellerWebsite: 'www.esilateknoloji.com.tr',
  sellerMersis: '',
  sellerTicaretSicil: '',
  brandSlogan: '',
  supportLine: '',
  footerText: 'Bu belge 5070 sayılı Elektronik İmza Kanunu gereği elektronik ortamda düzenlenmiştir.',
};

export function resolveInvoiceTemplate(settings?: Partial<Settings> | null): ResolvedInvoiceTemplate {
  let rawConfig: Partial<InvoiceTemplateConfig> = {};
  if (settings?.invoiceTemplate_config) {
    if (typeof settings.invoiceTemplate_config === 'string') {
      try {
        rawConfig = JSON.parse(settings.invoiceTemplate_config);
      } catch {
        rawConfig = {};
      }
    } else if (typeof settings.invoiceTemplate_config === 'object') {
      rawConfig = settings.invoiceTemplate_config;
    }
  }

  let layoutOrder: ('info' | 'gib' | 'logo')[] = ['info', 'gib', 'logo'];
  const rawLayout = settings?.invoiceTemplate_layoutOrder;
  if (Array.isArray(rawLayout) && rawLayout.length === 3) {
    layoutOrder = rawLayout.filter(
      (k): k is 'info' | 'gib' | 'logo' => k === 'info' || k === 'gib' || k === 'logo'
    );
    if (layoutOrder.length !== 3) layoutOrder = ['info', 'gib', 'logo'];
  } else if (typeof rawLayout === 'string') {
    try {
      const parsed = JSON.parse(rawLayout);
      if (Array.isArray(parsed) && parsed.length === 3) layoutOrder = parsed;
    } catch {}
  }

  let banks: InvoiceBankItem[] = [];
  const rawBanks = settings?.invoiceTemplate_banks;
  if (Array.isArray(rawBanks)) {
    banks = rawBanks;
  } else if (typeof rawBanks === 'string') {
    try {
      const parsed = JSON.parse(rawBanks);
      if (Array.isArray(parsed)) banks = parsed;
    } catch {}
  }

  return {
    color: settings?.invoiceTemplate_color || '#065f46',
    showQR: settings?.invoiceTemplate_showQR !== false,
    showLogo: settings?.invoiceTemplate_showLogo !== false,
    logoUrl: settings?.invoiceTemplate_logoUrl || settings?.companyLogo || '',
    stampUrl: settings?.invoiceTemplate_stamp || '',
    notes:
      settings?.invoiceTemplate_notes ??
      'Bu fatura, düzenleme tarihinden itibaren 7 gün içerisinde ödenmelidir. Süresinde ödenmeyen tutarlar için yasal vade farkı uygulanır.',
    banks,
    layoutOrder,
    config: {
      ...DEFAULT_INVOICE_TEMPLATE_CONFIG,
      ...rawConfig,
    },
  };
}

// ============================================================
// TURKISH NUMBER TO WORDS ("YALNIZ ...")
// ============================================================
const ONES = ['', 'BİR', 'İKİ', 'ÜÇ', 'DÖRT', 'BEŞ', 'ALTI', 'YEDİ', 'SEKİZ', 'DOKUZ'];
const TENS = ['', 'ON', 'YİRMİ', 'OTUZ', 'KIRK', 'ELLİ', 'ALTMIŞ', 'YETMİŞ', 'SEKSEN', 'DOKSAN'];
const SCALES = ['', 'BİN', 'MİLYON', 'MİLYAR', 'TRİLYON'];

function threeDigitsToTr(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  if (h === 1) parts.push('YÜZ');
  else if (h > 1) parts.push(`${ONES[h]} YÜZ`);
  if (t > 0) parts.push(TENS[t]);
  if (o > 0) parts.push(ONES[o]);
  return parts.join(' ');
}

function intToTrWords(num: number): string {
  if (num === 0) return 'SIFIR';
  const groups: string[] = [];
  let n = Math.floor(Math.abs(num));
  let scaleIdx = 0;

  while (n > 0 && scaleIdx < SCALES.length) {
    const chunk = n % 1000;
    if (chunk > 0) {
      if (scaleIdx === 1 && chunk === 1) {
        groups.unshift('BİN');
      } else {
        const chunkText = threeDigitsToTr(chunk);
        const scale = SCALES[scaleIdx];
        groups.unshift(scale ? `${chunkText} ${scale}` : chunkText);
      }
    }
    n = Math.floor(n / 1000);
    scaleIdx++;
  }
  return groups.join(' ');
}

export function numberToTurkishWords(amount: number, currency: string = 'TRY'): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const rounded = Math.round(safe * 100);
  const whole = Math.floor(rounded / 100);
  const frac = rounded % 100;

  const currencyNames: Record<string, [string, string]> = {
    TRY: ['TÜRK LİRASI', 'KURUŞ'],
    TL: ['TÜRK LİRASI', 'KURUŞ'],
    USD: ['AMERİKAN DOLARI', 'SENT'],
    EUR: ['EURO', 'SENT'],
    GBP: ['İNGİLİZ STERLİNİ', 'PENİ'],
  };
  const [major, minor] = currencyNames[(currency || 'TRY').toUpperCase()] || currencyNames.TRY;

  const wholeText = `${intToTrWords(whole)} ${major}`;
  if (frac > 0) {
    return `YALNIZ ${wholeText} ${intToTrWords(frac)} ${minor}TUR.`;
  }
  return `YALNIZ ${wholeText}DIR.`;
}

// ============================================================
// VECTOR GİB SEAL (ZERO EXTERNAL URL DEPENDENCY)
// ============================================================
const GibEmblemSvg: React.FC<{ size?: number }> = ({ size = 76 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 120 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="T.C. Hazine ve Maliye Bakanlığı Gelir İdaresi Başkanlığı"
    className="shrink-0"
  >
    <circle cx="60" cy="60" r="56" stroke="#b91c1c" strokeWidth="3.2" fill="#ffffff" />
    <circle cx="60" cy="60" r="50" stroke="#b91c1c" strokeWidth="1.2" strokeDasharray="2 1.5" />
    <circle cx="60" cy="60" r="34" stroke="#b91c1c" strokeWidth="1.4" fill="#fef2f2" />
    <defs>
      <path id="gibTopArc" d="M 17,60 A 43,43 0 1,1 103,60" />
      <path id="gibBottomArc" d="M 103,62 A 43,43 0 1,1 17,62" />
    </defs>
    <text fill="#991b1b" fontSize="6.7" fontWeight="700" letterSpacing="0.5">
      <textPath href="#gibTopArc" startOffset="50%" textAnchor="middle">
        T.C. HAZİNE VE MALİYE BAKANLIĞI
      </textPath>
    </text>
    <text fill="#991b1b" fontSize="6.5" fontWeight="700" letterSpacing="0.4">
      <textPath href="#gibBottomArc" startOffset="50%" textAnchor="middle">
        GELİR İDARESİ BAŞKANLIĞI
      </textPath>
    </text>
    {/* Crescent & Star subtle emblem */}
    <path
      d="M54 36.5a6.5 6.5 0 1 0 0 13 5.2 5.2 0 1 1 0-13Z"
      fill="#b91c1c"
    />
    <polygon
      points="63,40 64.1,42.3 66.6,42.6 64.8,44.3 65.2,46.8 63,45.6 60.8,46.8 61.2,44.3 59.4,42.6 61.9,42.3"
      fill="#b91c1c"
    />
    <text
      x="60"
      y="70"
      textAnchor="middle"
      fill="#991b1b"
      fontSize="20"
      fontWeight="800"
      fontFamily="Georgia, serif"
      letterSpacing="1"
    >
      GİB
    </text>
    <line x1="40" y1="76" x2="80" y2="76" stroke="#b91c1c" strokeWidth="1.2" />
    <text
      x="60"
      y="84"
      textAnchor="middle"
      fill="#991b1b"
      fontSize="6.2"
      fontWeight="700"
      letterSpacing="1.2"
    >
      e-BELGE
    </text>
  </svg>
);

const CURRENCY_LABELS: Record<string, string> = {
  TRY: 'TL',
  TL: 'TL',
  USD: 'USD',
  EUR: 'EUR',
  GBP: 'GBP',
};

const formatMoney = (val: number, currency: string = 'TRY', maxFrac = 2) => {
  const label = CURRENCY_LABELS[(currency || 'TRY').toUpperCase()] || currency || 'TL';
  const formatted = Number(val || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  });
  return `${formatted} ${label}`;
};

interface EFaturaDocumentProps {
  invoice: InvoiceDocumentData;
  template: ResolvedInvoiceTemplate;
  seller: {
    companyName?: string;
    address?: string;
    city?: string;
    district?: string;
    phone?: string;
    email?: string;
    taxOffice?: string;
    taxNumber?: string;
  };
  id?: string;
  isPreviewBanner?: boolean;
}

export const EFaturaDocument: React.FC<EFaturaDocumentProps> = ({
  invoice,
  template,
  seller,
  id = 'invoice-preview',
  isPreviewBanner = false,
}) => {
  const { config, color, layoutOrder, showQR, showLogo, logoUrl, stampUrl, notes, banks } = template;
  const theme: InvoiceTemplateTheme = config.theme || 'kurumsal-zumrut';
  const currency = invoice.currency || 'TRY';

  const isEFatura =
    invoice.scenario === 'TEMELFATURA' ||
    invoice.scenario === 'TICARIFATURA' ||
    invoice.scenario === 'IHRACAT';
  const documentTitle = isEFatura ? 'e-FATURA' : 'e-ARŞİV FATURA';

  // Exact financial math across all lines + KDV rate grouping
  const computedLines = invoice.items.map((item) => {
    const qty = Number(item.quantity) || 0;
    const unitExcl = Number(item.unitPriceExclTax) || 0;
    const grossLine = qty * unitExcl;
    const discRate = Number(item.discountRate) || 0;
    const discAmt =
      item.discountAmount !== undefined
        ? Number(item.discountAmount) || 0
        : (grossLine * discRate) / 100;
    const netLine = Math.max(0, grossLine - discAmt);
    const kdvRate = Number(item.taxRate) || 0;
    const kdvAmt = (netLine * kdvRate) / 100;
    const otherTax = Number(item.otherTaxAmount) || 0;
    return {
      ...item,
      grossLine,
      discRate,
      discAmt,
      netLine,
      kdvRate,
      kdvAmt,
      otherTax,
      totalLine: netLine + kdvAmt + otherTax,
    };
  });

  const grossSubtotal = computedLines.reduce((s, l) => s + l.grossLine, 0);
  const lineDiscountTotal = computedLines.reduce((s, l) => s + l.discAmt, 0);
  const totalDiscount = lineDiscountTotal + (Number(invoice.extraDiscountTotal) || 0);
  const netSubtotal = computedLines.reduce((s, l) => s + l.netLine, 0);
  const totalOtherTax = computedLines.reduce((s, l) => s + l.otherTax, 0);

  const kdvByRateMap = new Map<number, { rate: number; base: number; tax: number }>();
  for (const l of computedLines) {
    const existing = kdvByRateMap.get(l.kdvRate) || { rate: l.kdvRate, base: 0, tax: 0 };
    existing.base += l.netLine;
    existing.tax += l.kdvAmt;
    kdvByRateMap.set(l.kdvRate, existing);
  }
  const kdvBreakdown = Array.from(kdvByRateMap.values()).sort((a, b) => a.rate - b.rate);
  const totalKdv = kdvBreakdown.reduce((s, g) => s + g.tax, 0);
  const accommodationTaxAmount =
    invoice.invoiceType === 'KONAKLAMAVERGISI' && Number(invoice.accommodationTaxRate || 0) > 0
      ? (netSubtotal * Number(invoice.accommodationTaxRate)) / 100
      : 0;
  const totalWithTaxes = netSubtotal + totalKdv + totalOtherTax + accommodationTaxAmount;
  const isWithholdingInvoice =
    invoice.invoiceType === 'TEVKIFAT' || invoice.invoiceType === 'TEVKIFATIADE';
  const withholdingAmount =
    isWithholdingInvoice && invoice.withholdingRate
      ? totalKdv * invoice.withholdingRate
      : 0;
  const isExportRegistered = invoice.invoiceType === 'IHRACKAYITLI';
  const payableAmount = isExportRegistered
    ? Math.max(0, netSubtotal + totalOtherTax)
    : Math.max(0, totalWithTaxes - withholdingAmount);

  // Date formatting
  let formattedDate = '';
  let formattedTime = '';
  let isoDate = new Date().toISOString().split('T')[0];
  try {
    const d = new Date(invoice.date);
    if (!Number.isNaN(d.getTime())) {
      formattedDate = d.toLocaleDateString('tr-TR');
      formattedTime = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      isoDate = d.toISOString().split('T')[0];
    } else {
      formattedDate = String(invoice.date || '');
    }
  } catch {
    formattedDate = String(invoice.date || '');
  }

  // Real GİB Standard QR JSON
  const qrPayload: Record<string, string> = {
    vkntckn: seller.taxNumber || '3790894905',
    avkntckn: invoice.customer.taxNumber || '1111111111',
    senaryo: invoice.scenario || 'TICARIFATURA',
    tip: invoice.invoiceType || 'SATIS',
    tarih: isoDate,
    no: invoice.invoiceNo || 'ESL2026000000001',
    ettn: invoice.ettn || '00000000-0000-0000-0000-000000000000',
    parabirimi: currency,
    malhizmettoplam: netSubtotal.toFixed(2),
  };
  kdvBreakdown.forEach((g) => {
    qrPayload[`kdvmatrah(${g.rate})`] = g.base.toFixed(2);
    qrPayload[`hesaplanankdv(${g.rate})`] = g.tax.toFixed(2);
  });
  qrPayload.vergidahil = totalWithTaxes.toFixed(2);
  qrPayload.odenecek = payableAmount.toFixed(2);

  // Typography & visual tokens driven by theme + config
  const fontFamilyStyle =
    config.fontFamily === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : config.fontFamily === 'system'
      ? 'system-ui, -apple-system, sans-serif'
      : '"Manrope", -apple-system, BlinkMacSystemFont, sans-serif';

  const baseTextSize =
    theme === 'kompakt-ticari' || config.fontSize === 'compact'
      ? 'text-[9.5px] leading-[1.35]'
      : config.fontSize === 'large'
      ? 'text-[11.5px] leading-[1.5]'
      : 'text-[10.5px] leading-[1.42]';

  const isClassicGib = theme === 'klasik-gib';
  const isMinimal = theme === 'modern-minimal';
  const isAnthracite = theme === 'finansal-antrasit';
  const isCompact = theme === 'kompakt-ticari';

  const lineBorderColor =
    isClassicGib || config.borderStyle === 'solid'
      ? '#1e293b'
      : config.borderStyle === 'minimal'
      ? '#e2e8f0'
      : '#cbd5e1';

  const cellPadding = isCompact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const headerAccentBg = isAnthracite
    ? '#0f172a'
    : isClassicGib
    ? '#f1f5f9'
    : isMinimal
    ? '#ffffff'
    : color;
  const headerAccentText = isAnthracite || theme === 'kurumsal-zumrut' || isCompact ? '#ffffff' : '#0f172a';

  const effectiveNotes = invoice.notesOverride !== undefined ? invoice.notesOverride : notes;
  const rawNoteLines = (effectiveNotes || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  const normOrigCurr = String(invoice.originalCurrency || '').trim().toUpperCase().replace(/^TL$/, 'TRY');
  const docExchangeRate = Number(invoice.exchangeRate || 0);
  const formattedRateDateTr = (() => {
    const raw = String(invoice.exchangeRateDate || invoice.date || '').trim();
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : raw;
  })();
  const tcmbSummaryLine = (() => {
    if (normOrigCurr && normOrigCurr !== 'TRY' && docExchangeRate > 0) {
      const rateStr = docExchangeRate.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
      const origAmt = Number(invoice.originalTotal || 0);
      const origPart = origAmt > 0
        ? ` | Orijinal Satış Tutarı: ${origAmt.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${normOrigCurr} (TL Karşılığı: ${payableAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL)`
        : '';
      return `TCMB Döviz Kuru${formattedRateDateTr ? ` (${formattedRateDateTr})` : ''}: 1 ${normOrigCurr} = ${rateStr} TL${origPart}`;
    }
    if (currency !== 'TRY' && docExchangeRate > 0) {
      const rateStr = docExchangeRate.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
      return `TCMB Döviz Kuru${formattedRateDateTr ? ` (${formattedRateDateTr})` : ''}: 1 ${currency} = ${rateStr} TL`;
    }
    return '';
  })();

  const noteLines =
    tcmbSummaryLine && !rawNoteLines.some((l) => /TCMB\s+Döviz\s+Kuru/i.test(l))
      ? [tcmbSummaryLine, ...rawNoteLines]
      : rawNoteLines;

  return (
    <div
      id={id}
      className={`bg-white w-[210mm] min-h-[297mm] mx-auto text-slate-900 border border-slate-200 shadow-lg print:border-none print:shadow-none print:m-0 flex flex-col justify-between overflow-hidden ${baseTextSize}`}
      style={{ fontFamily: fontFamilyStyle }}
    >
      <div>
        {/* Top Accent Architectural Strip (for modern corporate themes) */}
        {!isClassicGib && !isMinimal && (
          <div
            className="w-full"
            style={{
              height: isAnthracite ? '10px' : '6px',
              backgroundColor: isAnthracite ? '#0f172a' : color,
            }}
          />
        )}

        <div className={isCompact ? 'p-5 space-y-3' : 'p-7 space-y-4'}>
          {/* 1. HEADER 3-ZONE REORDERABLE ROW */}
          <div
            className={`grid grid-cols-12 gap-4 items-start pb-4 ${
              isClassicGib
                ? 'border-b-2 border-slate-900'
                : isAnthracite
                ? 'border-b-2 border-slate-800'
                : 'border-b border-slate-200'
            }`}
          >
            {layoutOrder.map((blockKey, idx) => {
              const align =
                idx === 0
                  ? 'items-start text-left'
                  : idx === 1
                  ? 'items-center text-center'
                  : 'items-end text-right';
              const colSpan = blockKey === 'info' ? 'col-span-5' : blockKey === 'gib' ? 'col-span-3' : 'col-span-4';

              if (blockKey === 'info') {
                return (
                  <div key="info" className={`${colSpan} flex flex-col ${align} space-y-0.5`}>
                    <div
                      className="text-[12px] font-extrabold tracking-tight leading-snug"
                      style={{ color: isClassicGib ? '#0f172a' : color }}
                    >
                      {seller.companyName || 'ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ'}
                    </div>
                    <div className="text-slate-700">
                      {seller.address || 'Yenişehir Mah. Kardeşler Cad. Teknokent Ar-Ge No: 7/2 B06'}
                    </div>
                    {(seller.district || seller.city) && (
                      <div className="text-slate-700">
                        {[seller.district, seller.city].filter(Boolean).join(' / ')} · Türkiye
                      </div>
                    )}
                    <div className="pt-1 space-y-0.5 text-slate-700">
                      {seller.phone && (
                        <div>
                          <span className="font-semibold text-slate-900">Tel:</span>{' '}
                          <span className="font-mono tabular-nums">{seller.phone}</span>
                        </div>
                      )}
                      {config.sellerWebsite && (
                        <div>
                          <span className="font-semibold text-slate-900">Web:</span> {config.sellerWebsite}
                        </div>
                      )}
                      {seller.email && (
                        <div>
                          <span className="font-semibold text-slate-900">E-Posta:</span> {seller.email}
                        </div>
                      )}
                      <div>
                        <span className="font-semibold text-slate-900">Vergi Dairesi:</span>{' '}
                        {seller.taxOffice || 'SİTE VERGİ DAİRESİ'}
                      </div>
                      <div className="flex flex-wrap gap-x-3">
                        <span>
                          <span className="font-semibold text-slate-900">VKN:</span>{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {seller.taxNumber || '3790894905'}
                          </span>
                        </span>
                        {config.sellerMersis && (
                          <span>
                            <span className="font-semibold text-slate-900">MERSİS:</span>{' '}
                            <span className="font-mono tabular-nums">{config.sellerMersis}</span>
                          </span>
                        )}
                      </div>
                      {config.sellerTicaretSicil && (
                        <div>
                          <span className="font-semibold text-slate-900">Ticaret Sicil No:</span>{' '}
                          <span className="font-mono tabular-nums">{config.sellerTicaretSicil}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (blockKey === 'gib') {
                return (
                  <div key="gib" className={`${colSpan} flex flex-col items-center text-center justify-center`}>
                    {config.showGibLogo && <GibEmblemSvg size={isCompact ? 66 : 78} />}
                    <div
                      className="mt-2 font-extrabold text-[13px] tracking-wider uppercase"
                      style={{ color: isClassicGib ? '#0f172a' : color }}
                    >
                      {documentTitle}
                    </div>
                    <div className="text-[9px] font-mono text-slate-500 mt-0.5 tracking-wide">
                      {invoice.scenario || 'TICARIFATURA'} · {invoice.invoiceType || 'SATIS'}
                    </div>
                  </div>
                );
              }

              if (blockKey === 'logo') {
                return (
                  <div key="logo" className={`${colSpan} flex flex-col ${align} space-y-2`}>
                    <div className={`flex items-start gap-3 ${idx === 2 ? 'justify-end' : idx === 1 ? 'justify-center' : 'justify-start'}`}>
                      {showLogo && (
                        <div className={`flex flex-col ${align}`}>
                          {logoUrl ? (
                            <img
                              src={logoUrl}
                              alt="Firma Logosu"
                              style={{ height: `${Math.min(76, Math.max(28, config.logoHeight || 46))}px` }}
                              className="object-contain max-w-[130px]"
                            />
                          ) : (
                            <div
                              className="text-xl font-extrabold tracking-tight leading-none"
                              style={{ color: isClassicGib ? '#0f172a' : color }}
                            >
                              {(seller.companyName || 'ESİLA').split(' ')[0]}
                            </div>
                          )}
                          {config.brandSlogan && (
                            <div className="text-[9px] font-medium text-slate-500 mt-1">
                              {config.brandSlogan}
                            </div>
                          )}
                          {config.supportLine && (
                            <div className="text-[9px] font-mono text-slate-600 mt-0.5">
                              {config.supportLine}
                            </div>
                          )}
                        </div>
                      )}
                      {showQR && (
                        <div className="p-1.5 bg-white border border-slate-200 rounded shrink-0">
                          <QRCodeSVG value={JSON.stringify(qrPayload)} size={isCompact ? 68 : 78} level="M" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              return null;
            })}
          </div>

          {/* 2. BUYER (SAYIN) & INVOICE METADATA ROW */}
          <div className="grid grid-cols-12 gap-4 items-stretch">
            {/* Buyer Card */}
            <div
              className={`col-span-6 p-3 flex flex-col justify-between ${
                isMinimal
                  ? 'border-t border-b border-slate-200 bg-slate-50/40'
                  : 'border rounded-sm'
              }`}
              style={{ borderColor: lineBorderColor }}
            >
              <div>
                <div
                  className="text-[9.5px] font-extrabold tracking-wider uppercase pb-1 mb-1.5 border-b"
                  style={{
                    color: isClassicGib ? '#0f172a' : color,
                    borderColor: isClassicGib ? '#1e293b' : '#e2e8f0',
                  }}
                >
                  SAYIN / ALICI BİLGİLERİ
                </div>
                <div className="font-bold text-[11.5px] text-slate-900 mb-1">
                  {invoice.customer.name}
                </div>
                {invoice.customer.address && (
                  <div className="text-slate-700 mb-0.5">{invoice.customer.address}</div>
                )}
                <div className="text-slate-700 mb-1">
                  {[invoice.customer.district, invoice.customer.city, invoice.customer.country || 'Türkiye']
                    .filter(Boolean)
                    .join(' / ')}
                </div>
              </div>
              <div className="pt-1.5 mt-1 border-t border-slate-100 space-y-0.5 text-slate-700">
                <div>
                  <span className="font-semibold text-slate-900">Vergi Dairesi:</span>{' '}
                  {invoice.customer.taxOffice || 'Belirtilmemiş'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">VKN / TCKN:</span>{' '}
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {invoice.customer.taxNumber || '11111111111'}
                  </span>
                </div>
                {(invoice.customer.phone || invoice.customer.email) && (
                  <div className="text-slate-600 text-[9.5px]">
                    {[invoice.customer.phone, invoice.customer.email].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
            </div>

            {/* Invoice Meta Table */}
            <div
              className={`col-span-6 overflow-hidden ${isMinimal ? 'border-t border-b border-slate-200' : 'border rounded-sm'}`}
              style={{ borderColor: lineBorderColor }}
            >
              <table className="w-full text-left border-collapse">
                <tbody>
                  {[
                    { label: 'Özelleştirme No', value: 'TR1.2', mono: true },
                    { label: 'Senaryo', value: invoice.scenario || 'TICARIFATURA', mono: true },
                    { label: 'Fatura Tipi', value: invoice.invoiceType || 'SATIS', mono: true },
                    { label: 'Fatura No', value: invoice.invoiceNo, mono: true, bold: true },
                    {
                      label: 'Fatura Tarihi / Saati',
                      value: formattedTime ? `${formattedDate} · ${formattedTime}` : formattedDate,
                      mono: true,
                    },
                    ...(config.showOrderMeta && invoice.waybillNo
                      ? [
                          {
                            label: 'İrsaliye No / Tarihi',
                            value: invoice.waybillDate
                              ? `${invoice.waybillNo} · ${invoice.waybillDate}`
                              : invoice.waybillNo,
                            mono: true,
                          },
                        ]
                      : []),
                    ...(config.showOrderMeta && invoice.orderNo
                      ? [{ label: 'Sipariş No', value: invoice.orderNo, mono: true }]
                      : []),
                    ...(config.showOrderMeta && invoice.proposalNo
                      ? [{ label: 'Teklif No', value: invoice.proposalNo, mono: true }]
                      : []),
                    ...(config.showOrderMeta && invoice.dueDate
                      ? [{ label: 'Son Ödeme (Vade)', value: invoice.dueDate, mono: true }]
                      : []),
                    ...(config.showOrderMeta && invoice.paymentMethod
                      ? [{ label: 'Ödeme Şekli', value: invoice.paymentMethod, mono: false }]
                      : []),
                  ].map((row, rIdx) => (
                    <tr
                      key={row.label}
                      className={rIdx > 0 ? 'border-t' : ''}
                      style={{ borderColor: isClassicGib ? '#1e293b' : '#e2e8f0' }}
                    >
                      <td
                        className="px-2.5 py-1 font-semibold text-slate-700 w-[44%] bg-slate-50/80 border-r"
                        style={{ borderColor: isClassicGib ? '#1e293b' : '#e2e8f0' }}
                      >
                        {row.label}
                      </td>
                      <td
                        className={`px-2.5 py-1 text-slate-900 ${row.mono ? 'font-mono tabular-nums' : ''} ${
                          row.bold ? 'font-extrabold' : 'font-medium'
                        }`}
                        style={row.bold && !isClassicGib ? { color } : undefined}
                      >
                        {row.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. ETTN STRIP */}
          {config.showEttn && (
            <div
              className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[9.5px] rounded-sm"
              style={{
                backgroundColor: isClassicGib ? '#f8fafc' : `${color}0d`,
                border: `1px solid ${isClassicGib ? '#1e293b' : `${color}30`}`,
              }}
            >
              <div className="truncate">
                <span className="font-bold text-slate-900 mr-1.5">ETTN:</span>
                <span className="font-mono text-slate-700 tracking-wide">{invoice.ettn}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] text-slate-600 shrink-0">
                <span>
                  Para Birimi: <strong className="text-slate-900">{currency}</strong>
                </span>
                {((normOrigCurr && normOrigCurr !== 'TRY') || currency !== 'TRY') && docExchangeRate > 0 && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span>
                      TCMB Kuru{formattedRateDateTr ? ` (${formattedRateDateTr})` : ''}:{' '}
                      <strong className="text-slate-900">
                        1 {normOrigCurr && normOrigCurr !== 'TRY' ? normOrigCurr : currency} ={' '}
                        {docExchangeRate.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} TL
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 4. LINE ITEMS TABLE */}
          <div className="overflow-hidden">
            <table
              className="w-full text-left border-collapse"
              style={{
                border: isMinimal ? 'none' : `1px solid ${lineBorderColor}`,
              }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: headerAccentBg,
                    color: headerAccentText,
                    borderBottom: `1.5px solid ${isMinimal ? color : lineBorderColor}`,
                  }}
                >
                  <th className={`${cellPadding} text-center w-8 font-bold`}>Sıra</th>
                  {config.showProductCode && (
                    <th className={`${cellPadding} w-16 font-bold`}>Ürün Kodu</th>
                  )}
                  <th className={`${cellPadding} font-bold`}>Mal / Hizmet Açıklaması</th>
                  <th className={`${cellPadding} text-right w-16 font-bold`}>Miktar</th>
                  <th className={`${cellPadding} text-right w-24 font-bold`}>Birim Fiyat</th>
                  {config.showDiscountColumn && (
                    <th className={`${cellPadding} text-right w-20 font-bold`}>İskonto</th>
                  )}
                  <th className={`${cellPadding} text-right w-14 font-bold`}>KDV %</th>
                  <th className={`${cellPadding} text-right w-20 font-bold`}>KDV Tutarı</th>
                  {config.showOtherTaxesColumn && (
                    <th className={`${cellPadding} text-right w-16 font-bold`}>Diğer V.</th>
                  )}
                  <th className={`${cellPadding} text-right w-24 font-bold`}>Tutar</th>
                </tr>
              </thead>
              <tbody>
                {computedLines.map((line, idx) => (
                  <tr
                    key={`${line.code || 'item'}-${idx}`}
                    style={{
                      backgroundColor:
                        config.zebraRows && idx % 2 === 1 ? '#f8fafc' : '#ffffff',
                      borderBottom: `1px solid ${
                        isClassicGib ? '#1e293b' : '#e2e8f0'
                      }`,
                    }}
                  >
                    <td className={`${cellPadding} text-center font-mono tabular-nums text-slate-600`}>
                      {idx + 1}
                    </td>
                    {config.showProductCode && (
                      <td className={`${cellPadding} font-mono text-[9.5px] text-slate-600`}>
                        {line.code || '-'}
                      </td>
                    )}
                    <td className={`${cellPadding} text-slate-900`}>
                      <div className="font-semibold">{line.name}</div>
                      {line.description && (
                        <div className="text-[9px] text-slate-500 mt-0.5">{line.description}</div>
                      )}
                    </td>
                    <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap`}>
                      {line.quantity.toLocaleString('tr-TR')} {line.unit || 'Adet'}
                    </td>
                    <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap`}>
                      {formatMoney(line.unitPriceExclTax, currency, 4)}
                    </td>
                    {config.showDiscountColumn && (
                      <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap text-slate-700`}>
                        {line.discAmt > 0 ? (
                          <span>
                            {line.discRate > 0 ? `%${line.discRate} · ` : ''}
                            {formatMoney(line.discAmt, currency)}
                          </span>
                        ) : (
                          '0,00'
                        )}
                      </td>
                    )}
                    <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap`}>
                      %{line.kdvRate}
                    </td>
                    <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap`}>
                      {formatMoney(line.kdvAmt, currency)}
                    </td>
                    {config.showOtherTaxesColumn && (
                      <td className={`${cellPadding} text-right font-mono tabular-nums whitespace-nowrap`}>
                        {line.otherTax > 0 ? formatMoney(line.otherTax, currency) : '-'}
                      </td>
                    )}
                    <td className={`${cellPadding} text-right font-mono font-bold tabular-nums whitespace-nowrap text-slate-900`}>
                      {formatMoney(line.netLine, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 5. KDV BREAKDOWN + AMOUNT IN WORDS (LEFT) & TOTALS BOX (RIGHT) */}
          <div className="grid grid-cols-12 gap-4 items-start">
            <div className="col-span-7 space-y-2.5">
              {/* Multi-KDV Breakdown Table */}
              {config.showKdvBreakdown && kdvBreakdown.length > 0 && (
                <div
                  className={`overflow-hidden ${isMinimal ? 'border-t border-b border-slate-200' : 'border rounded-sm'}`}
                  style={{ borderColor: lineBorderColor }}
                >
                  <table className="w-full text-left border-collapse text-[9.5px]">
                    <thead>
                      <tr
                        className="bg-slate-50 border-b"
                        style={{ borderColor: isClassicGib ? '#1e293b' : '#e2e8f0' }}
                      >
                        <th className="px-2 py-1 font-bold text-slate-700">KDV Oranı</th>
                        <th className="px-2 py-1 text-right font-bold text-slate-700">KDV Matrahı</th>
                        <th className="px-2 py-1 text-right font-bold text-slate-700">Hesaplanan KDV</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kdvBreakdown.map((g) => (
                        <tr
                          key={g.rate}
                          className="border-b last:border-b-0"
                          style={{ borderColor: '#e2e8f0' }}
                        >
                          <td className="px-2 py-1 font-mono font-semibold tabular-nums text-slate-800">
                            %{g.rate}
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums text-slate-700">
                            {formatMoney(g.base, currency)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatMoney(g.tax, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Amount in Words ("YALNIZ ...") */}
              {config.showAmountInWords && (
                <div
                  className="px-3 py-2 rounded-sm text-[9.5px] font-bold text-slate-800 leading-relaxed"
                  style={{
                    backgroundColor: isClassicGib ? '#f8fafc' : `${color}0a`,
                    border: `1px solid ${isClassicGib ? '#1e293b' : `${color}28`}`,
                  }}
                >
                  {numberToTurkishWords(payableAmount, currency)}
                </div>
              )}

              {config.showWaybillNotice && (
                <div className="text-[9.5px] font-semibold text-slate-700 px-1">
                  • İrsaliye yerine geçer.
                </div>
              )}
            </div>

            {/* Totals Summary Table */}
            <div className="col-span-5">
              <div
                className={`overflow-hidden ${isMinimal ? 'border-t-2 border-b-2' : 'border rounded-sm'}`}
                style={{ borderColor: isClassicGib ? '#1e293b' : color }}
              >
                <table className="w-full border-collapse">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="px-2.5 py-1.5 text-slate-600 font-semibold">
                        Mal Hizmet Toplam Tutarı
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatMoney(grossSubtotal, currency)}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="px-2.5 py-1.5 text-slate-600 font-semibold">Toplam İskonto</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatMoney(totalDiscount, currency)}
                      </td>
                    </tr>
                    {kdvBreakdown.map((g) => (
                      <tr key={`tot-kdv-${g.rate}`} className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 text-slate-600 font-semibold">
                          Hesaplanan KDV (%{g.rate})
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatMoney(g.tax, currency)}
                        </td>
                      </tr>
                    ))}
                    {accommodationTaxAmount > 0 && (
                      <tr className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 text-slate-600 font-semibold">
                          Konaklama Vergisi (0059 · %{invoice.accommodationTaxRate})
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatMoney(accommodationTaxAmount, currency)}
                        </td>
                      </tr>
                    )}
                    {totalOtherTax > 0 && (
                      <tr className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 text-slate-600 font-semibold">Diğer Vergiler</td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatMoney(totalOtherTax, currency)}
                        </td>
                      </tr>
                    )}
                    <tr className="border-b border-slate-200 bg-slate-50/90">
                      <td className="px-2.5 py-1.5 font-bold text-slate-800">
                        Vergiler Dahil Toplam Tutar
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatMoney(totalWithTaxes, currency)}
                      </td>
                    </tr>
                    {isExportRegistered && totalKdv > 0 && (
                      <tr className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 font-semibold text-sky-800">
                          İhraç Kayıtlı Tecil-Terkin KDV
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-sky-800 whitespace-nowrap">
                          -{formatMoney(totalKdv, currency)}
                        </td>
                      </tr>
                    )}
                    {withholdingAmount > 0 && (
                      <tr className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 font-semibold text-amber-800">
                          KDV Tevkifatı ({Math.round((invoice.withholdingRate || 0) * 10)}/10)
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-amber-800 whitespace-nowrap">
                          -{formatMoney(withholdingAmount, currency)}
                        </td>
                      </tr>
                    )}
                    <tr
                      style={{
                        backgroundColor: isClassicGib
                          ? '#e2e8f0'
                          : isAnthracite
                          ? '#0f172a'
                          : color,
                        color: isClassicGib ? '#0f172a' : '#ffffff',
                      }}
                    >
                      <td className="px-2.5 py-2 font-extrabold text-[11px] uppercase tracking-wide">
                        Ödenecek Tutar
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono font-extrabold text-[12px] tabular-nums whitespace-nowrap">
                        {formatMoney(payableAmount, currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 6. BANK IBAN ACCOUNTS & NOTES */}
          {((config.showBankSection && banks.length > 0) || noteLines.length > 0) && (
            <div
              className="p-3 rounded-sm space-y-2.5"
              style={{
                border: `1px solid ${lineBorderColor}`,
                backgroundColor: isMinimal ? '#ffffff' : '#fafafa',
              }}
            >
              {config.showBankSection && banks.length > 0 && (
                <div>
                  <div
                    className="text-[9.5px] font-extrabold uppercase tracking-wider mb-1.5"
                    style={{ color: isClassicGib ? '#0f172a' : color }}
                  >
                    Banka Hesap Bilgilerimiz (IBAN)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {banks.map((b) => (
                      <div
                        key={b.id}
                        className="bg-white border border-slate-200 rounded px-2.5 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900 text-[9.5px]">
                            {b.bankName || 'Banka'}
                          </span>
                          {b.currency && (
                            <span className="font-mono text-[8.5px] font-bold text-slate-500">
                              {b.currency}
                            </span>
                          )}
                        </div>
                        {b.accountName && (
                          <div className="text-[9px] text-slate-600 truncate">{b.accountName}</div>
                        )}
                        <div className="font-mono font-semibold text-[9.5px] text-slate-900 mt-0.5 tracking-wide">
                          {b.iban}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {noteLines.length > 0 && (
                <div className={config.showBankSection && banks.length > 0 ? 'pt-2 border-t border-slate-200' : ''}>
                  <div
                    className="text-[9.5px] font-extrabold uppercase tracking-wider mb-1"
                    style={{ color: isClassicGib ? '#0f172a' : color }}
                  >
                    Fatura Notları & Şartlar
                  </div>
                  <div className="space-y-0.5 text-[9.5px] text-slate-700">
                    {noteLines.map((line, i) => (
                      <div key={i}>
                        <span className="font-semibold text-slate-900">Not:</span> {line}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. SIGNATURE & STAMP AREA */}
          {(config.showSignatureBoxes || (config.showStamp && stampUrl)) && (
            <div className="grid grid-cols-12 gap-4 pt-2 items-end">
              {config.showSignatureBoxes && (
                <>
                  <div className="col-span-4 border-t border-slate-300 pt-1.5 text-center">
                    <div className="font-bold text-[9.5px] text-slate-800">Teslim Eden</div>
                    <div className="text-[8.5px] text-slate-500 mt-0.5">Ad Soyad · İmza</div>
                  </div>
                  <div className="col-span-4 border-t border-slate-300 pt-1.5 text-center">
                    <div className="font-bold text-[9.5px] text-slate-800">Teslim Alan</div>
                    <div className="text-[8.5px] text-slate-500 mt-0.5">Ad Soyad · İmza · Tarih</div>
                  </div>
                </>
              )}
              <div
                className={`${
                  config.showSignatureBoxes ? 'col-span-4' : 'col-span-12'
                } flex flex-col items-center justify-end`}
              >
                {config.showStamp && stampUrl ? (
                  <img
                    src={stampUrl}
                    alt="Firma Kaşe ve İmza"
                    style={{ height: `${Math.min(130, Math.max(48, config.stampSize || 92))}px` }}
                    className="object-contain mb-1 mix-blend-multiply"
                  />
                ) : (
                  <div className="h-12" />
                )}
                <div className="w-full border-t border-slate-300 pt-1.5 text-center">
                  <div className="font-bold text-[9.5px] text-slate-800">Kaşe / Yetkili İmza</div>
                  <div className="text-[8.5px] text-slate-500 mt-0.5 truncate">
                    {seller.companyName || 'ESİLA YAZILIM TEKNOLOJİLERİ LTD. ŞTİ.'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 8. CORPORATE FOOTER */}
      {config.showFooter && (
        <div
          className="px-7 py-2.5 border-t flex items-center justify-between gap-4 text-[9px]"
          style={{
            borderColor: isClassicGib ? '#1e293b' : '#e2e8f0',
            backgroundColor: isMinimal ? '#ffffff' : '#f8fafc',
          }}
        >
          <div className="font-bold truncate" style={{ color: isClassicGib ? '#0f172a' : color }}>
            {seller.companyName || 'ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ'}
            {config.sellerWebsite ? ` · ${config.sellerWebsite}` : ''}
          </div>
          <div className="text-slate-500 text-right shrink-0">
            {isPreviewBanner
              ? 'Canlı e-Fatura Şablon Önizlemesi'
              : config.footerText || 'Elektronik ortamda düzenlenmiştir.'}
          </div>
        </div>
      )}
    </div>
  );
};
