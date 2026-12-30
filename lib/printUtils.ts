import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export const GIB_LOGO_PATH = '/assets/aistudio/gib-logo_050ad036.png';

/**
 * Returns an absolute URL to the official GİB logo asset so it loads reliably
 * inside srcDoc / about:blank print iframes as well as standard DOM views.
 */
export function getGibLogoUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return `${window.location.origin}${GIB_LOGO_PATH}`;
  }
  return GIB_LOGO_PATH;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Prints a standalone HTML document using a hidden iframe.
 * Avoids popup blockers (window.open) and bypasses parent @media print visibility bugs.
 */
export function printHtmlDocument(htmlDocument: string): Promise<void> {
  return new Promise((resolve) => {
    const existing = document.getElementById('esila-hidden-print-frame');
    if (existing) {
      existing.remove();
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'esila-hidden-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    const frameDoc = iframe.contentDocument || frameWin?.document;
    if (!frameWin || !frameDoc) {
      iframe.remove();
      window.print();
      resolve();
      return;
    }

    frameDoc.open();
    frameDoc.write(htmlDocument);
    frameDoc.close();

    let printed = false;
    const triggerPrint = () => {
      if (printed) return;
      printed = true;
      try {
        frameWin.focus();
        frameWin.print();
      } catch {
        window.print();
      }
      setTimeout(() => {
        iframe.remove();
        resolve();
      }, 1500);
    };

    const images = Array.from(frameDoc.images || []);
    if (images.length === 0) {
      setTimeout(triggerPrint, 180);
    } else {
      let remaining = images.length;
      const done = () => {
        remaining -= 1;
        if (remaining <= 0) {
          setTimeout(triggerPrint, 120);
        }
      };
      images.forEach((img) => {
        if (img.complete) {
          done();
        } else {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        }
      });
      // Fallback timeout in case an external image stalls
      setTimeout(triggerPrint, 1500);
    }
  });
}

/**
 * Renders a self-contained HTML body string into a multi-page A4 PDF and triggers download.
 * Uses an off-screen container with standard hex/rgb CSS so html2canvas renders crisply with full Turkish glyph support.
 */
export async function downloadHtmlAsPdf(
  bodyHtml: string,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<void> {
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const renderWidthPx = orientation === 'landscape' ? 1122 : 794;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${renderWidthPx}px`;
  host.style.backgroundColor = '#ffffff';
  host.style.color = '#111827';
  host.style.zIndex = '-1';
  host.innerHTML = bodyHtml;
  document.body.appendChild(host);

  try {
    // Wait for images inside the off-screen host
    const imgs = Array.from(host.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((res) => {
            if (img.complete) return res();
            const timer = setTimeout(res, 1500);
            img.addEventListener('load', () => { clearTimeout(timer); res(); }, { once: true });
            img.addEventListener('error', () => { clearTimeout(timer); res(); }, { once: true });
          })
      )
    );

    const canvas = await html2canvas(host, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: renderWidthPx,
    });

    const pdf = new jsPDF({
      orientation: orientation === 'landscape' ? 'l' : 'p',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 8;
    const contentWidthMm = pageWidthMm - marginMm * 2;
    const contentHeightMm = pageHeightMm - marginMm * 2;

    const pxPerMm = canvas.width / contentWidthMm;
    const pageSliceHeightPx = Math.floor(contentHeightMm * pxPerMm);

    let offsetY = 0;
    let pageIndex = 0;

    while (offsetY < canvas.height) {
      const sliceHeight = Math.min(pageSliceHeightPx, canvas.height - offsetY);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          offsetY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
      }

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
      const renderedHeightMm = sliceHeight / pxPerMm;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, contentWidthMm, renderedHeightMm);

      offsetY += sliceHeight;
      pageIndex += 1;
    }

    pdf.save(safeFilename);
  } finally {
    host.remove();
  }
}

export function wrapPrintableHtml(title: string, bodyHtml: string, orientation: 'portrait' | 'landscape' = 'portrait'): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.45;
    }
    table { border-collapse: collapse; width: 100%; }
    tr { page-break-inside: avoid; }
    thead { display: table-header-group; }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

export interface ThermalReceiptItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
  discount?: number;
}

export interface ThermalReceiptOptions {
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  taxOffice?: string;
  taxNumber?: string;
  companyLogo?: string;
  date?: string;
  receiptNumber?: string;
  customerName?: string;
  items: ThermalReceiptItem[];
  subTotal?: number;
  taxTotal?: number;
  total: number;
  paymentMethod?: string;
  headerText?: string;
  footerText?: string;
  settings?: Record<string, any>;
}

/**
 * Alias for iframe-based HTML printing used by HizliSatis, Kasa, and Teklifler thermal receipts.
 */
export function printHtml(htmlDocument: string): Promise<void> {
  return printHtmlDocument(htmlDocument);
}

/**
 * Generates an escaped, 58mm/80mm thermal-printer-ready HTML receipt document.
 */
export function generateThermalReceiptHtml(options: ThermalReceiptOptions): string {
  const settings = options.settings || {};
  const paperWidth = String(settings.receiptTemplate_paperWidth || '80mm');
  const fontSize = String(settings.receiptTemplate_fontSize || '12px');
  const logoPos = String(settings.receiptTemplate_logoPosition || 'center');
  const logoSize = Number(settings.receiptTemplate_logoSize) || 90;
  const showAddress = settings.receiptTemplate_showAddress !== false;
  const showPhone = settings.receiptTemplate_showPhone !== false;
  const showTaxInfo = settings.receiptTemplate_showTaxInfo !== false;

  const formatDateValue = (raw?: string): string => {
    if (!raw) return new Date().toLocaleString('tr-TR');
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime()) && raw.includes('-')) {
      return parsed.toLocaleString('tr-TR');
    }
    return raw;
  };

  const formatMoney = (val: number): string =>
    (Number(val) || 0).toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const safeLogo =
    options.companyLogo &&
    (options.companyLogo.startsWith('data:image/') ||
      options.companyLogo.startsWith('https://') ||
      options.companyLogo.startsWith('http://') ||
      options.companyLogo.startsWith('/'))
      ? options.companyLogo
      : '';

  const headerLines = options.headerText
    ? escapeHtml(options.headerText).replace(/\n/g, '<br/>')
    : '';
  const footerLines = options.footerText
    ? escapeHtml(options.footerText).replace(/\n/g, '<br/>')
    : 'Bizi tercih ettiğiniz için teşekkür ederiz.<br/>Mali değeri yoktur.';

  const itemsHtml = (options.items || [])
    .map((item) => {
      const discountLine =
        item.discount && item.discount > 0
          ? `<div class="item-discount">İskonto: %${escapeHtml(item.discount)}</div>`
          : '';
      return `
        <div class="item-row">
          <div class="item-name">${escapeHtml(item.name)}${discountLine}</div>
          <div class="item-qty">${escapeHtml(item.quantity)}</div>
          <div class="item-price">${formatMoney(item.price)}</div>
          <div class="item-total">${formatMoney(item.total)}</div>
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>Fiş${options.receiptNumber ? ` - ${escapeHtml(options.receiptNumber)}` : ''}</title>
  <style>
    @page { margin: 0; size: ${escapeHtml(paperWidth)} auto; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Courier New', Courier, monospace;
      color: #000000;
      background: #ffffff;
      font-size: ${escapeHtml(fontSize)};
      line-height: 1.35;
      margin: 0 auto;
      padding: 8px;
      width: ${escapeHtml(paperWidth)};
    }
    .logo-wrap {
      text-align: ${logoPos === 'left' || logoPos === 'right' ? logoPos : 'center'};
      margin-bottom: 8px;
      display: ${logoPos === 'hidden' || !safeLogo ? 'none' : 'block'};
    }
    .logo-wrap img {
      max-width: ${logoSize}px;
      max-height: ${logoSize}px;
      object-fit: contain;
    }
    .header {
      text-align: center;
      border-bottom: 1px dashed #000000;
      padding-bottom: 8px;
      margin-bottom: 8px;
    }
    .header h2 {
      margin: 0 0 4px 0;
      font-size: 1.15em;
      font-weight: 700;
    }
    .meta {
      margin-top: 6px;
      text-align: left;
      font-size: 0.9em;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 2px;
    }
    .items {
      border-bottom: 1px dashed #000000;
      padding-bottom: 8px;
      margin-bottom: 8px;
    }
    .items-head {
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      border-bottom: 1px solid #000000;
      padding-bottom: 4px;
      margin-bottom: 6px;
      font-size: 0.88em;
    }
    .item-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 4px;
      font-size: 0.9em;
    }
    .item-name { flex: 1; padding-right: 4px; word-break: break-word; }
    .item-discount { font-size: 0.8em; color: #333333; }
    .item-qty { width: 28px; text-align: right; flex-shrink: 0; }
    .item-price { width: 58px; text-align: right; flex-shrink: 0; }
    .item-total { width: 64px; text-align: right; font-weight: 700; flex-shrink: 0; }
    .totals { font-size: 0.95em; }
    .total-grand {
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: 1.12em;
      border-top: 1px solid #000000;
      padding-top: 4px;
      margin-top: 4px;
    }
    .footer {
      text-align: center;
      margin-top: 14px;
      font-size: 0.82em;
      border-top: 1px dashed #000000;
      padding-top: 8px;
    }
  </style>
</head>
<body>
  ${safeLogo ? `<div class="logo-wrap"><img src="${escapeHtml(safeLogo)}" alt="Logo" /></div>` : ''}
  <div class="header">
    <h2>${escapeHtml(options.storeName || 'ESİLA TİCARİ')}</h2>
    ${showAddress && options.storeAddress ? `<div>${escapeHtml(options.storeAddress)}</div>` : ''}
    ${showPhone && options.storePhone ? `<div>Tel: ${escapeHtml(options.storePhone)}</div>` : ''}
    ${showTaxInfo && (options.taxOffice || options.taxNumber) ? `<div>${options.taxOffice ? `V.D: ${escapeHtml(options.taxOffice)}` : ''}${options.taxOffice && options.taxNumber ? ' - ' : ''}${options.taxNumber ? `V.N: ${escapeHtml(options.taxNumber)}` : ''}</div>` : ''}
    ${headerLines ? `<div style="margin-top:4px;">${headerLines}</div>` : ''}
    <div class="meta">
      <div class="row"><span>Tarih:</span><span>${escapeHtml(formatDateValue(options.date))}</span></div>
      ${options.receiptNumber ? `<div class="row"><span>Fiş No:</span><span>${escapeHtml(options.receiptNumber)}</span></div>` : ''}
      ${options.customerName ? `<div class="row"><span>Müşteri:</span><span>${escapeHtml(options.customerName)}</span></div>` : ''}
      ${options.paymentMethod ? `<div class="row"><span>Ödeme:</span><span>${escapeHtml(options.paymentMethod)}</span></div>` : ''}
    </div>
  </div>
  <div class="items">
    <div class="items-head">
      <div class="item-name">Ürün / Hizmet</div>
      <div class="item-qty">Ad.</div>
      <div class="item-price">Fiyat</div>
      <div class="item-total">Tutar</div>
    </div>
    ${itemsHtml}
  </div>
  <div class="totals">
    ${typeof options.subTotal === 'number' ? `<div class="row"><span>Ara Toplam:</span><span>${formatMoney(options.subTotal)} ₺</span></div>` : ''}
    ${typeof options.taxTotal === 'number' ? `<div class="row"><span>KDV Toplamı:</span><span>${formatMoney(options.taxTotal)} ₺</span></div>` : ''}
    <div class="total-grand">
      <span>TOPLAM:</span>
      <span>${formatMoney(options.total)} ₺</span>
    </div>
  </div>
  <div class="footer">${footerLines}</div>
</body>
</html>`;
}

/**
 * Converts a monetary amount (TRY) into Turkish words for legal invoice text ("Yalnız: ...").
 */
export function numberToTurkishWords(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  const rounded = Math.round(safe * 100);
  const lira = Math.floor(rounded / 100);
  const kurus = rounded % 100;

  const ones = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'];
  const tens = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'];
  const scales = ['', 'Bin', 'Milyon', 'Milyar', 'Trilyon'];

  const groupToWords = (num: number, scaleIdx: number): string => {
    if (num === 0) return '';
    const h = Math.floor(num / 100);
    const t = Math.floor((num % 100) / 10);
    const o = num % 10;
    const parts: string[] = [];

    if (h === 1) parts.push('Yüz');
    else if (h > 1) parts.push(`${ones[h]} Yüz`);

    if (t > 0) parts.push(tens[t]);

    // In Turkish, "1000" is "Bin", not "Bir Bin"
    if (o > 0 && !(scaleIdx === 1 && num === 1)) {
      parts.push(ones[o]);
    }

    if (scales[scaleIdx]) {
      parts.push(scales[scaleIdx]);
    }
    return parts.join(' ').trim();
  };

  const intToWords = (n: number): string => {
    if (n === 0) return 'Sıfır';
    const groups: number[] = [];
    let rem = n;
    while (rem > 0) {
      groups.push(rem % 1000);
      rem = Math.floor(rem / 1000);
    }
    const words: string[] = [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const w = groupToWords(groups[i], i);
      if (w) words.push(w);
    }
    return words.join(' ');
  };

  const liraPart = `${intToWords(lira)} Türk Lirası`;
  if (kurus === 0) return liraPart;
  return `${liraPart} ${intToWords(kurus)} Kuruş`;
}

export interface ThermalEArsivItem {
  name: string;
  quantity: number;
  unit?: string;
  /** Unit price (gross if pricesIncludeTax !== false, net otherwise) */
  price: number;
  total: number;
  taxRate?: number;
  discount?: number;
}

export interface ThermalEArsivOptions {
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  taxOffice?: string;
  taxNumber?: string;
  companyLogo?: string;
  documentID: string;
  documentUUID?: string;
  orderId?: string;
  date?: string;
  customerName?: string;
  customerTaxNumber?: string;
  customerTaxOffice?: string;
  customerAddress?: string;
  customerPhone?: string;
  paymentMethod?: string;
  items: ThermalEArsivItem[];
  subTotal?: number;
  taxTotal?: number;
  discountTotal?: number;
  total: number;
  pricesIncludeTax?: boolean;
  qrSvgMarkup?: string;
  exchangeRateNote?: string;
  headerText?: string;
  footerText?: string;
  settings?: Record<string, any>;
}

/**
 * Generates an authentic 80mm thermal-printer-ready GİB E-Arşiv Fatura HTML document
 * (identical roll format to a POS bilgi fişi, with seller/buyer tax details, KDV breakdown,
 * Turkish amount-in-words, ETTN, and scannable GİB QR code).
 */
export function generate80mmEArsivHtml(options: ThermalEArsivOptions): string {
  const settings = options.settings || {};
  const logoPos = String(settings.receiptTemplate_logoPosition || 'center');
  const logoSize = Number(settings.receiptTemplate_logoSize) || 84;
  const paperWidthMm = settings.receiptTemplate_paperWidth === '200px' ? '58mm' : '80mm';
  const baseFontSize = Math.min(14, Math.max(9, Number(settings.receiptTemplate_fontSize) || 11));
  const showAddress = settings.receiptTemplate_showAddress !== false;
  const showPhone = settings.receiptTemplate_showPhone !== false;
  const showTaxInfo = settings.receiptTemplate_showTaxInfo !== false;
  const showQr = settings.earsiv80_show_qr !== false;
  const showEttn = settings.earsiv80_show_ettn !== false;
  const showKdvBreakdown = settings.earsiv80_show_kdv_breakdown !== false;
  const showWordsTotal = settings.earsiv80_show_words_total !== false;
  const showWaybillNote = settings.earsiv80_show_waybill_note !== false;
  const bannerTitle = String(settings.earsiv80_title || 'E-ARŞİV FATURA').trim() || 'E-ARŞİV FATURA';
  const bannerSubtitle =
    settings.earsiv80_subtitle !== undefined
      ? String(settings.earsiv80_subtitle).trim()
      : 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ';
  const legalNote =
    settings.earsiv80_legal_note !== undefined
      ? String(settings.earsiv80_legal_note).trim()
      : "509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.";
  const pricesIncludeTax = options.pricesIncludeTax !== false;

  const parsedDate = options.date ? new Date(options.date) : new Date();
  const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const formattedDate = validDate.toLocaleDateString('tr-TR');
  const formattedTime = validDate.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const formatMoney = (val: number): string =>
    (Number(val) || 0).toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const safeLogo =
    options.companyLogo &&
    (options.companyLogo.startsWith('data:image/') ||
      options.companyLogo.startsWith('https://') ||
      options.companyLogo.startsWith('http://') ||
      options.companyLogo.startsWith('/'))
      ? options.companyLogo
      : '';
  const gibLogoUrl = getGibLogoUrl();

  // Compute KDV breakdown per rate and totals
  const vatMap = new Map<number, { matrah: number; kdv: number }>();
  let calcMatrah = 0;
  let calcKdv = 0;
  let calcDiscount = 0;

  const normalizedLines = (options.items || []).map((item) => {
    const qty = Number(item.quantity) || 1;
    const rate = Number(item.taxRate ?? 20);
    const unitPrice = Number(item.price) || 0;
    const discPct = Math.max(0, Math.min(100, Number(item.discount || 0)));

    const rawLine = unitPrice * qty;
    const lineDisc = rawLine * (discPct / 100);
    const afterDisc = Number(item.total) || rawLine - lineDisc;

    let netLine: number;
    let lineTax: number;
    let grossLine: number;

    if (pricesIncludeTax) {
      grossLine = afterDisc;
      netLine = grossLine / (1 + rate / 100);
      lineTax = grossLine - netLine;
    } else {
      netLine = afterDisc;
      lineTax = netLine * (rate / 100);
      grossLine = netLine + lineTax;
    }

    calcMatrah += netLine;
    calcKdv += lineTax;
    calcDiscount += lineDisc;

    const bucket = vatMap.get(rate) || { matrah: 0, kdv: 0 };
    bucket.matrah += netLine;
    bucket.kdv += lineTax;
    vatMap.set(rate, bucket);

    return {
      ...item,
      qty,
      rate,
      unitPrice,
      discPct,
      grossLine,
    };
  });

  const finalSubTotal = typeof options.subTotal === 'number' ? options.subTotal : calcMatrah;
  const finalTaxTotal = typeof options.taxTotal === 'number' ? options.taxTotal : calcKdv;
  const finalDiscountTotal = typeof options.discountTotal === 'number' ? options.discountTotal : calcDiscount;
  const finalTotal = Number(options.total) || finalSubTotal + finalTaxTotal;

  const vatBreakdownRows = showKdvBreakdown
    ? Array.from(vatMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(
          ([rate, vals]) => `
      <div class="kv-row">
        <span>KDV Matrah (%${escapeHtml(rate)}):</span>
        <span>${formatMoney(vals.matrah)} ₺</span>
      </div>
      <div class="kv-row">
        <span>Hesaplanan KDV (%${escapeHtml(rate)}):</span>
        <span>${formatMoney(vals.kdv)} ₺</span>
      </div>`
        )
        .join('')
    : '';

  const itemsHtml = normalizedLines
    .map((line) => {
      const unitLabel = line.unit ? ` ${escapeHtml(line.unit)}` : '';
      const discText = line.discPct > 0 ? ` · İsk. %${escapeHtml(line.discPct)}` : '';
      return `
        <div class="line-item">
          <div class="line-top">
            <span class="line-name">${escapeHtml(line.name)}</span>
            <span class="line-total">${formatMoney(line.grossLine)} ₺</span>
          </div>
          <div class="line-sub">
            <span>${escapeHtml(line.qty)}${unitLabel} x ${formatMoney(line.unitPrice)} ₺${discText}</span>
            <span>KDV %${escapeHtml(line.rate)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const buyerTaxNo = String(options.customerTaxNumber || '').replace(/\D/g, '') || '11111111111';
  const buyerName = options.customerName || 'Perakende Müşteri';
  const amountInWords = numberToTurkishWords(finalTotal);

  const resolvedFooter =
    options.footerText ||
    settings.earsiv80_footer_text ||
    settings.printer_footer_text ||
    'Bizi tercih ettiğiniz için teşekkür ederiz.';
  const footerLines = escapeHtml(resolvedFooter).replace(/\n/g, '<br/>');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>E-Arşiv Fatura - ${escapeHtml(options.documentID)}</title>
  <style>
    @page { margin: 0; size: ${paperWidthMm} auto; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: 'Courier New', Courier, monospace;
      color: #000000;
      background: #ffffff;
      font-size: ${baseFontSize}px;
      line-height: 1.32;
      margin: 0 auto;
      padding: 3mm 3.5mm 6mm 3.5mm;
      width: ${paperWidthMm};
    }
    .logo-wrap {
      text-align: ${logoPos === 'left' || logoPos === 'right' ? logoPos : 'center'};
      margin-bottom: 5px;
      display: ${logoPos === 'hidden' || !safeLogo ? 'none' : 'block'};
    }
    .logo-wrap img {
      max-width: ${logoSize}px;
      max-height: ${logoSize}px;
      object-fit: contain;
    }
    .gib-logo-wrap {
      text-align: center;
      margin-bottom: 4px;
    }
    .gib-logo-wrap img {
      width: 56px;
      height: 56px;
      object-fit: contain;
      display: inline-block;
    }
    .doc-banner {
      border: 1.5px solid #000000;
      text-align: center;
      padding: 4px 6px;
      margin-bottom: 6px;
    }
    .doc-banner .title {
      font-size: ${baseFontSize + 2}px;
      font-weight: 700;
      letter-spacing: 0.6px;
    }
    .doc-banner .subtitle {
      font-size: ${Math.max(8.5, baseFontSize - 1.5)}px;
      font-weight: 600;
    }
    .seller {
      text-align: center;
      padding-bottom: 6px;
      margin-bottom: 6px;
      border-bottom: 1px dashed #000000;
    }
    .seller-name {
      font-size: ${baseFontSize + 1}px;
      font-weight: 700;
      margin-bottom: 2px;
      text-transform: uppercase;
    }
    .seller-meta {
      font-size: ${Math.max(9, baseFontSize - 1)}px;
      word-break: break-word;
    }
    .section {
      padding-bottom: 6px;
      margin-bottom: 6px;
      border-bottom: 1px dashed #000000;
    }
    .section-title {
      font-size: ${Math.max(9, baseFontSize - 1)}px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-bottom: 3px;
      border-bottom: 1px solid #000000;
      padding-bottom: 1px;
    }
    .kv-row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      font-size: ${Math.max(9.5, baseFontSize - 0.5)}px;
      margin-bottom: 1.5px;
    }
    .kv-row span:last-child {
      text-align: right;
      font-weight: 600;
      word-break: break-word;
    }
    .ettn-box {
      font-size: ${Math.max(8.5, baseFontSize - 2)}px;
      margin-top: 2px;
      word-break: break-all;
      line-height: 1.25;
    }
    .line-item {
      margin-bottom: 4px;
      padding-bottom: 3px;
      border-bottom: 1px dotted #888888;
    }
    .line-item:last-child {
      border-bottom: none;
      margin-bottom: 0;
      padding-bottom: 0;
    }
    .line-top {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      font-weight: 700;
      font-size: ${Math.max(9.8, baseFontSize - 0.2)}px;
    }
    .line-name { flex: 1; word-break: break-word; }
    .line-total { flex-shrink: 0; white-space: nowrap; }
    .line-sub {
      display: flex;
      justify-content: space-between;
      font-size: ${Math.max(8.5, baseFontSize - 1.5)}px;
      color: #222222;
      margin-top: 1px;
    }
    .grand-total {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: ${baseFontSize + 2.5}px;
      font-weight: 700;
      border-top: 1.5px solid #000000;
      border-bottom: 1.5px solid #000000;
      padding: 4px 0;
      margin: 5px 0;
    }
    .words-box {
      font-size: ${Math.max(8.5, baseFontSize - 1.5)}px;
      line-height: 1.3;
      margin-top: 4px;
    }
    .qr-section {
      text-align: center;
      padding: 6px 0;
      border-bottom: 1px dashed #000000;
      margin-bottom: 6px;
    }
    .qr-section svg {
      width: 96px;
      height: 96px;
      display: inline-block;
    }
    .qr-caption {
      font-size: ${Math.max(8.5, baseFontSize - 2)}px;
      margin-top: 3px;
      font-weight: 600;
    }
    .legal {
      text-align: center;
      font-size: ${Math.max(8.5, baseFontSize - 2)}px;
      line-height: 1.3;
      margin-bottom: 5px;
    }
    .footer {
      text-align: center;
      font-size: ${Math.max(8.5, baseFontSize - 1.5)}px;
      font-weight: 600;
      padding-top: 4px;
      border-top: 1px dashed #000000;
    }
  </style>
</head>
<body>
  <div class="gib-logo-wrap"><img src="${escapeHtml(gibLogoUrl)}" alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı" /></div>
  ${safeLogo ? `<div class="logo-wrap"><img src="${escapeHtml(safeLogo)}" alt="Logo" /></div>` : ''}

  <div class="doc-banner">
    <div class="title">${escapeHtml(bannerTitle)}</div>
    ${bannerSubtitle ? `<div class="subtitle">${escapeHtml(bannerSubtitle)}</div>` : ''}
  </div>

  <div class="seller">
    <div class="seller-name">${escapeHtml(options.storeName || 'ESİLA TİCARİ')}</div>
    ${showAddress && options.storeAddress ? `<div class="seller-meta">${escapeHtml(options.storeAddress)}</div>` : ''}
    ${showPhone && options.storePhone ? `<div class="seller-meta">Tel: ${escapeHtml(options.storePhone)}</div>` : ''}
    ${showTaxInfo && (options.taxOffice || options.taxNumber) ? `<div class="seller-meta">${options.taxOffice ? `V.D: ${escapeHtml(options.taxOffice)}` : ''}${options.taxOffice && options.taxNumber ? ' · ' : ''}${options.taxNumber ? `VKN: ${escapeHtml(options.taxNumber)}` : ''}</div>` : ''}
    ${options.headerText ? `<div class="seller-meta" style="margin-top:2px;">${escapeHtml(options.headerText)}</div>` : ''}
  </div>

  <div class="section">
    <div class="section-title">Fatura Bilgileri</div>
    <div class="kv-row"><span>Fatura No:</span><span>${escapeHtml(options.documentID)}</span></div>
    <div class="kv-row"><span>Düzenleme Tarihi:</span><span>${escapeHtml(formattedDate)} ${escapeHtml(formattedTime)}</span></div>
    <div class="kv-row"><span>Senaryo / Tip:</span><span>EARSIVFATURA / SATIŞ</span></div>
    ${options.paymentMethod ? `<div class="kv-row"><span>Ödeme Şekli:</span><span>${escapeHtml(options.paymentMethod)}</span></div>` : ''}
    ${options.orderId ? `<div class="kv-row"><span>İşlem / Sipariş No:</span><span>${escapeHtml(options.orderId)}</span></div>` : ''}
    ${showEttn && options.documentUUID ? `<div class="ettn-box"><strong>ETTN:</strong> ${escapeHtml(options.documentUUID)}</div>` : ''}
  </div>

  <div class="section">
    <div class="section-title">Alıcı Bilgileri</div>
    <div class="kv-row"><span>Sayın:</span><span>${escapeHtml(buyerName)}</span></div>
    <div class="kv-row"><span>TCKN / VKN:</span><span>${escapeHtml(buyerTaxNo)}</span></div>
    ${options.customerTaxOffice ? `<div class="kv-row"><span>Vergi Dairesi:</span><span>${escapeHtml(options.customerTaxOffice)}</span></div>` : ''}
    ${options.customerPhone ? `<div class="kv-row"><span>Telefon:</span><span>${escapeHtml(options.customerPhone)}</span></div>` : ''}
    ${options.customerAddress ? `<div class="ettn-box"><strong>Adres:</strong> ${escapeHtml(options.customerAddress)}</div>` : ''}
  </div>

  <div class="section">
    <div class="section-title">Mal / Hizmet Kalemleri</div>
    ${itemsHtml}
  </div>

  <div class="section">
    <div class="kv-row"><span>Mal/Hizmet Toplam:</span><span>${formatMoney(finalSubTotal)} ₺</span></div>
    ${finalDiscountTotal > 0.005 ? `<div class="kv-row"><span>Toplam İskonto:</span><span>-${formatMoney(finalDiscountTotal)} ₺</span></div>` : ''}
    ${vatBreakdownRows}
    <div class="kv-row"><span>Toplam KDV:</span><span>${formatMoney(finalTaxTotal)} ₺</span></div>
    <div class="grand-total">
      <span>ÖDENECEK TUTAR:</span>
      <span>${formatMoney(finalTotal)} ₺</span>
    </div>
    ${showWordsTotal ? `<div class="words-box"><strong>Yalnız:</strong> ${escapeHtml(amountInWords)}</div>` : ''}
    ${options.exchangeRateNote ? `<div class="ettn-box"><strong>Döviz Kuru:</strong> ${escapeHtml(options.exchangeRateNote)}</div>` : ''}
  </div>

  ${
    showQr && options.qrSvgMarkup
      ? `<div class="qr-section">
          ${options.qrSvgMarkup}
          <div class="qr-caption">GİB E-Arşiv Doğrulama Karekodu</div>
        </div>`
      : ''
  }

  ${
    showWaybillNote || legalNote
      ? `<div class="legal">
          ${showWaybillNote ? '<div><strong>İrsaliye yerine geçer.</strong></div>' : ''}
          ${legalNote ? `<div>${escapeHtml(legalNote)}</div>` : ''}
        </div>`
      : ''
  }

  <div class="footer">${footerLines}</div>
</body>
</html>`;
}

