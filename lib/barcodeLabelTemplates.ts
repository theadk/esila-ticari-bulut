import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { Product } from '../types';

export type BarcodeTemplateId =
  | 'thermal_50x30'
  | 'thermal_40x20'
  | 'thermal_60x40'
  | 'shelf_80x40'
  | 'qr_50x30'
  | 'a4_24'
  | 'a4_40';

export type BarcodeCodeFormat = '1D' | 'QR';

export interface BarcodeLabelTemplate {
  id: BarcodeTemplateId;
  name: string;
  shortDesc: string;
  category: 'thermal' | 'a4';
  widthMm: number;
  heightMm: number;
  defaultCodeFormat: BarcodeCodeFormat;
  columns?: number;
  rows?: number;
  pageMarginTopMm?: number;
  pageMarginLeftMm?: number;
  gapXMm?: number;
  gapYMm?: number;
  isShelfStyle?: boolean;
  isQrSplit?: boolean;
}

export interface BarcodePrintConfig {
  templateId: BarcodeTemplateId;
  codeFormat: BarcodeCodeFormat;
  showCompanyName: boolean;
  showPrice: boolean;
  showTaxInfo: boolean;
  showCode: boolean;
  showCategory: boolean;
  showBorder: boolean;
}

export interface BarcodePrintItem {
  product: Product;
  count: number;
}

export const BARCODE_PRINT_CONFIG_STORAGE_KEY = 'esila_barcode_label_config_v1';

export const BARCODE_LABEL_TEMPLATES: BarcodeLabelTemplate[] = [
  {
    id: 'thermal_50x30',
    name: 'Standart Termal (50 × 30 mm)',
    shortDesc: 'Rulo etiket yazıcılar için klasik ürün ve fiyat etiketi',
    category: 'thermal',
    widthMm: 50,
    heightMm: 30,
    defaultCodeFormat: '1D',
  },
  {
    id: 'thermal_40x20',
    name: 'Kompakt Mini (40 × 20 mm)',
    shortDesc: 'Küçük ambalaj, kozmetik ve aksesuar etiketleri',
    category: 'thermal',
    widthMm: 40,
    heightMm: 20,
    defaultCodeFormat: '1D',
  },
  {
    id: 'thermal_60x40',
    name: 'Geniş Detaylı (60 × 40 mm)',
    shortDesc: 'Firma adı, kategori/marka, barkod ve KDV bilgisi',
    category: 'thermal',
    widthMm: 60,
    heightMm: 40,
    defaultCodeFormat: '1D',
  },
  {
    id: 'shelf_80x40',
    name: 'Raf Fiyat Etiketi (80 × 40 mm)',
    shortDesc: 'Büyük fiyat vurgulu mağaza ve reyon raf etiketi',
    category: 'thermal',
    widthMm: 80,
    heightMm: 40,
    defaultCodeFormat: '1D',
    isShelfStyle: true,
  },
  {
    id: 'qr_50x30',
    name: 'Karekod (QR) Etiket (50 × 30 mm)',
    shortDesc: 'Sol tarafta QR kod, sağda ürün ve fiyat özeti',
    category: 'thermal',
    widthMm: 50,
    heightMm: 30,
    defaultCodeFormat: 'QR',
    isQrSplit: true,
  },
  {
    id: 'a4_24',
    name: "A4 Tabaka 24'lü (70 × 37 mm)",
    shortDesc: '3 × 8 standart A4 lazer/mürekkep yapışkanlı etiket',
    category: 'a4',
    widthMm: 70,
    heightMm: 37,
    defaultCodeFormat: '1D',
    columns: 3,
    rows: 8,
    pageMarginTopMm: 0.5,
    pageMarginLeftMm: 0,
    gapXMm: 0,
    gapYMm: 0,
  },
  {
    id: 'a4_40',
    name: "A4 Sık Tabaka 40'lı (52.5 × 29.7 mm)",
    shortDesc: '4 × 10 yüksek adetli A4 yapışkanlı etiket sayfası',
    category: 'a4',
    widthMm: 52.5,
    heightMm: 29.7,
    defaultCodeFormat: '1D',
    columns: 4,
    rows: 10,
    pageMarginTopMm: 0,
    pageMarginLeftMm: 0,
    gapXMm: 0,
    gapYMm: 0,
  },
];

export const DEFAULT_BARCODE_PRINT_CONFIG: BarcodePrintConfig = {
  templateId: 'thermal_50x30',
  codeFormat: '1D',
  showCompanyName: false,
  showPrice: true,
  showTaxInfo: false,
  showCode: true,
  showCategory: false,
  showBorder: false,
};

export function loadSavedBarcodePrintConfig(defaultBarcodeType?: '1D' | 'QR'): BarcodePrintConfig {
  const fallback: BarcodePrintConfig = {
    ...DEFAULT_BARCODE_PRINT_CONFIG,
    templateId: defaultBarcodeType === 'QR' ? 'qr_50x30' : 'thermal_50x30',
    codeFormat: defaultBarcodeType === 'QR' ? 'QR' : '1D',
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = localStorage.getItem(BARCODE_PRINT_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const validTemplate = BARCODE_LABEL_TEMPLATES.some((t) => t.id === parsed?.templateId);
    return {
      ...fallback,
      ...parsed,
      templateId: validTemplate ? parsed.templateId : fallback.templateId,
      codeFormat: parsed?.codeFormat === 'QR' ? 'QR' : '1D',
    };
  } catch {
    return fallback;
  }
}

export function saveBarcodePrintConfig(config: BarcodePrintConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    localStorage.setItem(BARCODE_PRINT_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function getBarcodeTemplateById(id: BarcodeTemplateId): BarcodeLabelTemplate {
  return BARCODE_LABEL_TEMPLATES.find((t) => t.id === id) || BARCODE_LABEL_TEMPLATES[0];
}

export function resolveProductBarcodeValue(product: Product): {
  value: string;
  isFallbackCode: boolean;
} {
  const rawBarcode = String(product.barcode || '').trim();
  if (rawBarcode) {
    return { value: rawBarcode, isFallbackCode: false };
  }
  const rawCode = String(product.code || '').trim();
  if (rawCode) {
    return { value: rawCode, isFallbackCode: true };
  }
  return { value: String(product.id || '000000').slice(0, 13), isFallbackCode: true };
}

export function formatProductPrice(product: Product): string {
  const amount = Number(product.price || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const currency = String(product.currency || 'TRY').toUpperCase();
  if (currency === 'USD') return `$${amount}`;
  if (currency === 'EUR') return `€${amount}`;
  if (currency === 'GBP') return `£${amount}`;
  return `${amount} ₺`;
}

// =========================================================================
// Pure Self-Contained 1D Barcode SVG Encoders (EAN-13 + Code 128B)
// Zero external CDN dependencies — crisp vector output in preview & print
// =========================================================================

const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

function isValidEan13(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(value[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(value[12]);
}

export function encodeBarcodeBars(value: string): {
  bars: Array<{ x: number; w: number; tall?: boolean }>;
  totalWidth: number;
  symbology: 'EAN13' | 'CODE128';
} {
  const trimmed = String(value || '').trim();

  // Prefer true EAN-13 bars when value is a valid 13-digit EAN barcode
  if (isValidEan13(trimmed)) {
    const first = Number(trimmed[0]);
    const parity = EAN_PARITY[first];
    let bits = '101'; // Left guard
    for (let i = 1; i <= 6; i++) {
      const d = Number(trimmed[i]);
      bits += parity[i - 1] === 'L' ? EAN_L[d] : EAN_G[d];
    }
    bits += '01010'; // Center guard
    for (let i = 7; i <= 12; i++) {
      const d = Number(trimmed[i]);
      bits += EAN_R[d];
    }
    bits += '101'; // Right guard

    const quiet = 9;
    const bars: Array<{ x: number; w: number; tall?: boolean }> = [];
    let i = 0;
    while (i < bits.length) {
      if (bits[i] === '1') {
        const start = i;
        while (i < bits.length && bits[i] === '1') i++;
        const isGuard =
          start < 3 || (start >= 45 && start < 50) || start >= 92;
        bars.push({ x: quiet + start, w: i - start, tall: isGuard });
      } else {
        i++;
      }
    }
    return { bars, totalWidth: quiet * 2 + bits.length, symbology: 'EAN13' };
  }

  // Fallback to universal Code 128B (supports digits, letters, dashes, slashes)
  const clean = trimmed.replace(/[^\x20-\x7E]/g, '') || '0';
  const codes: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const quiet = 10;
  let x = quiet;
  const bars: Array<{ x: number; w: number; tall?: boolean }> = [];
  for (const c of codes) {
    const pattern = CODE128_PATTERNS[c] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const w = parseInt(pattern[j], 10);
      if (j % 2 === 0) {
        bars.push({ x, w });
      }
      x += w;
    }
  }
  return { bars, totalWidth: x + quiet, symbology: 'CODE128' };
}

export function build1DBarcodeSvgString(value: string, barHeight = 36): string {
  const { bars, totalWidth } = encodeBarcodeBars(value);
  const fullHeight = barHeight + 4;
  const rects = bars
    .map(
      (b) =>
        `<rect x="${b.x}" y="0" width="${b.w}" height="${b.tall ? fullHeight : barHeight}" fill="#000000"/>`
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${fullHeight}" preserveAspectRatio="none" class="barcode-svg"><rect x="0" y="0" width="${totalWidth}" height="${fullHeight}" fill="#ffffff"/>${rects}</svg>`;
}

export function buildQrSvgString(value: string, sizePx = 72): string {
  return renderToStaticMarkup(
    React.createElement(QRCodeSVG, {
      value: value || '0',
      size: sizePx,
      level: 'M',
      bgColor: '#ffffff',
      fgColor: '#000000',
    })
  );
}

function escapeHtml(str: string | number | undefined | null): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSingleLabelHtml(
  product: Product,
  template: BarcodeLabelTemplate,
  config: BarcodePrintConfig,
  companyName: string
): string {
  const { value: barcodeValue } = resolveProductBarcodeValue(product);
  const priceText = formatProductPrice(product);
  const useQr = config.codeFormat === 'QR' || template.isQrSplit;
  const metaParts: string[] = [];
  if (config.showCode && product.code) metaParts.push(product.code);
  if (config.showCategory) {
    const catBrand = [product.brand, product.category].filter(Boolean).join(' / ');
    if (catBrand) metaParts.push(catBrand);
  }
  const metaLine = metaParts.join(' · ');
  const borderClass = config.showBorder ? ' with-border' : '';

  // 1. QR Split Layout (50 x 30 mm)
  if (template.isQrSplit || (useQr && template.widthMm >= 50 && !template.isShelfStyle)) {
    const qrPx = template.heightMm <= 25 ? 48 : template.heightMm >= 37 ? 84 : 68;
    const qrSvg = buildQrSvgString(barcodeValue, qrPx);
    return `
      <div class="label label-qr-split${borderClass}">
        <div class="qr-left">${qrSvg}</div>
        <div class="qr-right">
          ${config.showCompanyName && companyName ? `<div class="company-name">${escapeHtml(companyName)}</div>` : ''}
          <div class="product-name clamp-2">${escapeHtml(product.name)}</div>
          ${metaLine ? `<div class="meta-line">${escapeHtml(metaLine)}</div>` : ''}
          <div class="barcode-text-left">${escapeHtml(barcodeValue)}</div>
          ${
            config.showPrice
              ? `<div class="price-row">
                  <span class="price-val">${escapeHtml(priceText)}</span>
                  ${config.showTaxInfo ? `<span class="tax-note">KDV Dahil</span>` : ''}
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  // 2. Shelf Price Label Layout (80 x 40 mm)
  if (template.isShelfStyle) {
    const codeHtml = useQr
      ? `<div class="shelf-qr">${buildQrSvgString(barcodeValue, 58)}</div>`
      : `<div class="shelf-barcode">${build1DBarcodeSvgString(barcodeValue, 30)}<div class="barcode-digits">${escapeHtml(barcodeValue)}</div></div>`;
    return `
      <div class="label label-shelf${borderClass}">
        <div class="shelf-top">
          <div class="shelf-title-wrap">
            ${config.showCompanyName && companyName ? `<div class="company-name">${escapeHtml(companyName)}</div>` : ''}
            <div class="shelf-product-name">${escapeHtml(product.name)}</div>
            ${metaLine ? `<div class="meta-line">${escapeHtml(metaLine)}</div>` : ''}
          </div>
          ${
            config.showPrice
              ? `<div class="shelf-price-box">
                  <div class="shelf-price-val">${escapeHtml(priceText)}</div>
                  <div class="shelf-price-sub">${escapeHtml(product.unit || 'Adet')}${config.showTaxInfo ? ' · KDV Dahil' : ''}</div>
                </div>`
              : ''
          }
        </div>
        <div class="shelf-bottom">
          ${codeHtml}
        </div>
      </div>
    `;
  }

  // 3. Standard Stacked Layout (40x20, 50x30, 60x40, A4 24, A4 40)
  const isCompact = template.heightMm <= 22;
  const isLarge = template.heightMm >= 37;
  const barHeight = isCompact ? 22 : isLarge ? 38 : 30;
  const codeBlock = useQr
    ? `<div class="qr-center">${buildQrSvgString(barcodeValue, isCompact ? 34 : isLarge ? 64 : 46)}</div><div class="barcode-digits">${escapeHtml(barcodeValue)}</div>`
    : `<div class="barcode-wrap">${build1DBarcodeSvgString(barcodeValue, barHeight)}</div><div class="barcode-digits">${escapeHtml(barcodeValue)}</div>`;

  return `
    <div class="label label-stacked${isCompact ? ' is-compact' : ''}${isLarge ? ' is-large' : ''}${borderClass}">
      <div class="label-head">
        ${config.showCompanyName && companyName && !isCompact ? `<div class="company-name">${escapeHtml(companyName)}</div>` : ''}
        <div class="product-name">${escapeHtml(product.name)}</div>
        ${metaLine && !isCompact ? `<div class="meta-line">${escapeHtml(metaLine)}</div>` : ''}
      </div>
      <div class="label-code">
        ${codeBlock}
      </div>
      ${
        config.showPrice
          ? `<div class="label-foot">
              <span class="price-val">${escapeHtml(priceText)}</span>
              ${config.showTaxInfo && !isCompact ? `<span class="tax-note">KDV %${Number(product.taxRate ?? 20)} Dahil</span>` : ''}
            </div>`
          : ''
      }
    </div>
  `;
}

export function buildBulkBarcodePrintHtml(params: {
  items: BarcodePrintItem[];
  config: BarcodePrintConfig;
  companyName?: string;
}): string {
  const { items, config, companyName = '' } = params;
  const template = getBarcodeTemplateById(config.templateId);

  const expandedLabels: string[] = [];
  for (const item of items) {
    const qty = Math.max(0, Math.min(500, Math.floor(Number(item.count) || 0)));
    if (qty <= 0) continue;
    const singleHtml = renderSingleLabelHtml(item.product, template, config, companyName);
    for (let i = 0; i < qty; i++) {
      expandedLabels.push(singleHtml);
    }
  }

  const isA4 = template.category === 'a4';
  const cols = template.columns || 3;
  const rows = template.rows || 8;
  const perPage = cols * rows;

  let bodyHtml = '';
  if (expandedLabels.length === 0) {
    bodyHtml = `<div style="padding:24px;font-family:sans-serif;">Yazdırılacak etiket bulunamadı.</div>`;
  } else if (isA4) {
    const pages: string[] = [];
    for (let i = 0; i < expandedLabels.length; i += perPage) {
      const slice = expandedLabels.slice(i, i + perPage);
      pages.push(`<div class="a4-sheet">${slice.join('')}</div>`);
    }
    bodyHtml = pages.join('');
  } else {
    bodyHtml = expandedLabels
      .map((html) => `<div class="thermal-page">${html}</div>`)
      .join('');
  }

  const pageCss = isA4
    ? `@page { size: A4 portrait; margin: 0; }`
    : `@page { size: ${template.widthMm}mm ${template.heightMm}mm; margin: 0; }`;

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>Barkod Etiketleri - ${escapeHtml(template.name)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    ${pageCss}
    html, body {
      background: #ffffff;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .thermal-page {
      width: ${template.widthMm}mm;
      height: ${template.heightMm}mm;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .thermal-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .a4-sheet {
      width: 210mm;
      height: 297mm;
      padding-top: ${template.pageMarginTopMm || 0}mm;
      padding-left: ${template.pageMarginLeftMm || 0}mm;
      display: grid;
      grid-template-columns: repeat(${cols}, ${template.widthMm}mm);
      grid-template-rows: repeat(${rows}, ${template.heightMm}mm);
      column-gap: ${template.gapXMm || 0}mm;
      row-gap: ${template.gapYMm || 0}mm;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .label {
      width: ${template.widthMm}mm;
      height: ${template.heightMm}mm;
      padding: ${template.heightMm <= 22 ? '1.2mm 1.8mm' : template.heightMm >= 37 ? '2.4mm 3mm' : '1.8mm 2.2mm'};
      background: #ffffff;
      overflow: hidden;
      position: relative;
    }
    .label.with-border {
      outline: 0.25mm dashed #cbd5e1;
      outline-offset: -0.25mm;
    }

    /* Stacked Layout */
    .label-stacked {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      text-align: center;
    }
    .label-head {
      width: 100%;
    }
    .company-name {
      font-size: 6.2pt;
      font-weight: 600;
      color: #475569;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 0.4mm;
    }
    .product-name {
      font-size: 7.8pt;
      font-weight: 700;
      line-height: 1.15;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      width: 100%;
    }
    .label-stacked.is-compact .product-name {
      font-size: 6.5pt;
    }
    .label-stacked.is-large .product-name {
      font-size: 8.8pt;
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .meta-line {
      font-size: 6pt;
      color: #475569;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 0.3mm;
    }
    .label-code {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      flex: 1;
      min-height: 0;
      margin: 0.6mm 0;
    }
    .barcode-wrap {
      width: 92%;
      height: ${template.heightMm <= 22 ? '7.5mm' : template.heightMm >= 37 ? '13.5mm' : '10.5mm'};
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .barcode-svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .barcode-digits {
      font-family: "Courier New", Courier, monospace;
      font-size: ${template.heightMm <= 22 ? '6pt' : '7pt'};
      font-weight: 600;
      letter-spacing: 0.08em;
      color: #0f172a;
      margin-top: 0.3mm;
      line-height: 1;
    }
    .label-foot {
      width: 100%;
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 1.5mm;
    }
    .price-val {
      font-size: ${template.heightMm <= 22 ? '7.5pt' : template.heightMm >= 37 ? '11pt' : '9.2pt'};
      font-weight: 800;
      color: #000000;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }
    .tax-note {
      font-size: 5.5pt;
      color: #475569;
      font-weight: 600;
    }

    /* QR Split Layout */
    .label-qr-split {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 2.2mm;
      text-align: left;
    }
    .qr-left {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-right {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 0.6mm;
    }
    .clamp-2 {
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .barcode-text-left {
      font-family: "Courier New", Courier, monospace;
      font-size: 6.5pt;
      color: #334155;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .price-row {
      display: flex;
      align-items: baseline;
      gap: 1.2mm;
      margin-top: 0.4mm;
    }

    /* Shelf Price Layout */
    .label-shelf {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: left;
      padding: 2.5mm 3mm;
    }
    .shelf-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 2.5mm;
      border-bottom: 0.3mm solid #e2e8f0;
      padding-bottom: 1.5mm;
    }
    .shelf-title-wrap {
      flex: 1;
      min-width: 0;
    }
    .shelf-product-name {
      font-size: 9.5pt;
      font-weight: 800;
      line-height: 1.15;
      color: #0f172a;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .shelf-price-box {
      flex-shrink: 0;
      text-align: right;
      background: #0f172a;
      color: #ffffff;
      padding: 1.4mm 2.2mm;
      border-radius: 1.2mm;
    }
    .shelf-price-val {
      font-size: 13pt;
      font-weight: 800;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .shelf-price-sub {
      font-size: 5.5pt;
      color: #cbd5e1;
      margin-top: 0.6mm;
      white-space: nowrap;
    }
    .shelf-bottom {
      display: flex;
      align-items: center;
      justify-content: center;
      padding-top: 1.2mm;
      flex: 1;
    }
    .shelf-barcode {
      width: 78%;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .shelf-barcode .barcode-svg {
      height: 11mm;
    }
    .shelf-qr {
      display: flex;
      align-items: center;
      justify-content: center;
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

/**
 * Prints generated barcode labels via a hidden iframe (no popup blockers, safe inside iframes).
 */
export function printBarcodeLabelsInIframe(params: {
  items: BarcodePrintItem[];
  config: BarcodePrintConfig;
  companyName?: string;
}): boolean {
  const html = buildBulkBarcodePrintHtml(params);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  };

  setTimeout(triggerPrint, 250);
  return true;
}
