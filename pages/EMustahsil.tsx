import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Sprout,
  Plus,
  Send,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileDown,
  FileCode2,
  Trash2,
  Edit3,
  ShieldCheck,
  FileText,
  Clock,
  X,
  Printer,
  Download,
  User,
  Package,
  Calculator,
  Ban,
  Building2,
  Calendar,
  Hash,
  Percent,
  Upload,
  ShoppingBag,
  Wallet,
  CheckSquare,
  Square,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '../lib/store';
import { CashTransaction, Customer, EProducerReceipt, EProducerReceiptItem, Product } from '../types';
import { GIB_UBL_UNIT_CODES, getGibUnitDef, resolveGibUnitCode } from '../lib/gibTaxCodes';
import {
  EMustahsilExcelImportModal,
  EMustahsilExcelImportOptions,
} from '../components/EMustahsilExcelImportModal';
import {
  escapeHtml,
  GIB_LOGO_PATH,
  getGibLogoUrl,
  printHtmlDocument,
} from '../lib/printUtils';

interface MmPrefixOption {
  prefix: string;
  rawKey?: string;
  active?: boolean;
  lastDocumentId?: string;
  lastDocumentDate?: string;
  nextSequence?: number;
  nextDocumentId?: string;
}

interface DraftLine extends EProducerReceiptItem {
  _key: string;
}

function getTenantHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
    'x-user-id': localStorage.getItem('esila_user_id') || '',
  };
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function thirtyDaysAgoISO() {
  return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function nowTimeHHMMSS() {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function formatDateTR(val?: string) {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('tr-TR');
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function formatMoney(val: number, currency = 'TRY'): string {
  const cur = (currency || 'TRY').toUpperCase();
  const sym = cur === 'USD' ? '$' : cur === 'EUR' ? '€' : cur === 'GBP' ? '£' : '₺';
  const num = Number.isFinite(val) ? val : 0;
  return `${num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${sym}`;
}

function numberToTurkishWords(amount: number, currency = 'TRY'): string {
  const ones = ['', 'BİR', 'İKİ', 'ÜÇ', 'DÖRT', 'BEŞ', 'ALTI', 'YEDİ', 'SEKİZ', 'DOKUZ'];
  const tens = ['', 'ON', 'YİRMİ', 'OTUZ', 'KIRK', 'ELLİ', 'ALTMIŞ', 'YETMİŞ', 'SEKSEN', 'DOKSAN'];
  const scales = ['', 'BİN', 'MİLYON', 'MİLYAR', 'TRİLYON'];

  const convertInt = (n: number): string => {
    if (n === 0) return 'SIFIR';
    const groups: number[] = [];
    let tmp = Math.floor(n);
    while (tmp > 0) {
      groups.push(tmp % 1000);
      tmp = Math.floor(tmp / 1000);
    }
    const parts: string[] = [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (g === 0) continue;
      const h = Math.floor(g / 100);
      const t = Math.floor((g % 100) / 10);
      const o = g % 10;
      const seg: string[] = [];
      if (h > 0) seg.push(h === 1 ? 'YÜZ' : `${ones[h]} YÜZ`);
      if (t > 0) seg.push(tens[t]);
      if (o > 0 && !(i === 1 && g === 1)) seg.push(ones[o]);
      if (scales[i]) seg.push(scales[i]);
      parts.push(seg.join(' '));
    }
    return parts.join(' ');
  };

  const safe = Math.max(0, round2(Number(amount) || 0));
  const intPart = Math.floor(safe);
  const fracPart = Math.round((safe - intPart) * 100);
  const cur = (currency || 'TRY').toUpperCase();
  const mainUnit =
    cur === 'USD' ? 'AMERİKAN DOLARI' : cur === 'EUR' ? 'EURO' : cur === 'GBP' ? 'İNGİLİZ STERLİNİ' : 'TÜRK LİRASI';
  const subUnit = cur === 'TRY' ? 'KURUŞ' : cur === 'GBP' ? 'PENİ' : 'SENT';

  return fracPart > 0
    ? `YALNIZ ${convertInt(intPart)} ${mainUnit} ${convertInt(fracPart)} ${subUnit}`
    : `YALNIZ ${convertInt(intPart)} ${mainUnit}`;
}

function generateDraftMmId(prefix: string) {
  const cleanPrefix = (prefix || 'EMM').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'EMM';
  const yr = new Date().getFullYear();
  const rand = String(Math.floor(100000000 + Math.random() * 899999999));
  return `${cleanPrefix}${yr}${rand}`;
}

function generatePurchaseRefNo() {
  const yr = new Date().getFullYear();
  const rand = String(Math.floor(10000 + Math.random() * 89999));
  return `MAL-${yr}-${rand}`;
}

function computeLine(line: EProducerReceiptItem): EProducerReceiptItem {
  const qty = Math.max(0, Number(line.quantity) || 0);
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
  const totalDeduction = round2(gvStopajAmount + sgkAmount + borsaAmount + meraAmount);
  const netAmount = round2(Math.max(0, grossAmount - totalDeduction));

  return {
    ...line,
    quantity: qty,
    unitPrice,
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
}

function computeTotals(lines: EProducerReceiptItem[]) {
  let grossTotal = 0;
  let gvStopajTotal = 0;
  let sgkTotal = 0;
  let borsaTotal = 0;
  let meraTotal = 0;
  const computed = lines.map(computeLine);
  for (const l of computed) {
    grossTotal = round2(grossTotal + (l.grossAmount || 0));
    gvStopajTotal = round2(gvStopajTotal + (l.gvStopajAmount || 0));
    sgkTotal = round2(sgkTotal + (l.sgkAmount || 0));
    borsaTotal = round2(borsaTotal + (l.borsaAmount || 0));
    meraTotal = round2(meraTotal + (l.meraAmount || 0));
  }
  const deductionTotal = round2(gvStopajTotal + sgkTotal + borsaTotal + meraTotal);
  const netPayable = round2(Math.max(0, grossTotal - deductionTotal));
  return {
    computed,
    grossTotal,
    gvStopajTotal,
    sgkTotal,
    borsaTotal,
    meraTotal,
    deductionTotal,
    netPayable,
  };
}

function downloadBase64File(base64: string, filename: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadTextFile(text: string, filename: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createEmptyLine(preset?: { gv: number; sgk: number; borsa: number; mera: number }): DraftLine {
  return {
    _key: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    productId: '',
    code: '',
    productName: '',
    quantity: 1,
    unit: 'Kilogram',
    unitCode: 'KGM',
    unitPrice: 0,
    gvStopajRate: preset ? preset.gv : 2,
    sgkRate: preset ? preset.sgk : 0,
    borsaRate: preset ? preset.borsa : 0,
    meraRate: preset ? preset.mera : 0,
  };
}

const STOPAJ_PRESETS = [
  {
    id: 'zirai_borsa',
    label: 'Zirai · Borsa Tescilli',
    desc: '%2 GV · %0.1 Borsa · %0.1 Mera',
    gv: 2,
    borsa: 0.1,
    mera: 0.1,
  },
  {
    id: 'zirai_tescilsiz',
    label: 'Zirai · Tescilsiz',
    desc: '%4 GV Stopaj',
    gv: 4,
    borsa: 0,
    mera: 0,
  },
  {
    id: 'hayvansal_borsa',
    label: 'Hayvansal · Borsa Tescilli',
    desc: '%1 GV · %0.1 Borsa · %0.1 Mera',
    gv: 1,
    borsa: 0.1,
    mera: 0.1,
  },
  {
    id: 'hayvansal_tescilsiz',
    label: 'Hayvansal · Tescilsiz',
    desc: '%2 GV Stopaj',
    gv: 2,
    borsa: 0,
    mera: 0,
  },
];

export const EMustahsil: React.FC = () => {
  const store = useAppStore();
  const receipts = store.eProducerReceipts || [];
  const customers = store.customers || [];
  const products = store.products || [];
  const warehouses = store.warehouses || [];
  const bankAccounts = store.bankAccounts || [];
  const settings = store.settings;

  // Filters & toolbar state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Taslak' | 'Gönderildi' | 'Onaylandı' | 'İptal Edildi'>('ALL');
  const [startDate, setStartDate] = useState(thirtyDaysAgoISO());
  const [endDate, setEndDate] = useState(todayISO());

  // Async action states
  const [syncing, setSyncing] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [loadingPrefixes, setLoadingPrefixes] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [singleSendingId, setSingleSendingId] = useState<string | null>(null);

  // Bulk selection, bulk send, and Excel import states
  const [selectedReceiptIds, setSelectedReceiptIds] = useState<string[]>([]);
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkSendState, setBulkSendState] = useState<{
    isOpen: boolean;
    isRunning: boolean;
    items: Array<{
      receiptId: string;
      producerName: string;
      purchaseRefNo?: string;
      netPayable: number;
      currency: string;
      status: 'pending' | 'sending' | 'success' | 'error';
      documentID?: string;
      uuid?: string;
      message?: string;
    }>;
  } | null>(null);

  // Prefix list from KolayEntegrasyon EArchiveVoucherWS
  const [prefixOptions, setPrefixOptions] = useState<MmPrefixOption[]>([]);
  const [selectedPrefix, setSelectedPrefix] = useState<string>(
    String(settings.prefix_emustahsil || 'EMM').toUpperCase()
  );

  // Create/Edit modal state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [editingReceiptUuid, setEditingReceiptUuid] = useState<string | undefined>(undefined);
  const [editingReceiptMeta, setEditingReceiptMeta] = useState<{
    isStockProcessed?: boolean;
    isCariProcessed?: boolean;
    isPaymentProcessed?: boolean;
    isPurchaseRecorded?: boolean;
    importBatchId?: string;
  }>({});
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [producerName, setProducerName] = useState('');
  const [producerTaxNumber, setProducerTaxNumber] = useState('');
  const [producerTaxOffice, setProducerTaxOffice] = useState('');
  const [producerAddress, setProducerAddress] = useState('');
  const [producerCity, setProducerCity] = useState('');
  const [producerDistrict, setProducerDistrict] = useState('');
  const [producerPostalZone, setProducerPostalZone] = useState('34000');
  const [producerPhone, setProducerPhone] = useState('');
  const [producerEmail, setProducerEmail] = useState('');
  const [issueDate, setIssueDate] = useState(todayISO());
  const [deliveryDate, setDeliveryDate] = useState(todayISO());
  const [sendingType, setSendingType] = useState<'ELEKTRONIK' | 'KAGIT'>('ELEKTRONIK');
  const [currency, setCurrency] = useState<'TRY' | 'USD' | 'EUR' | 'GBP'>('TRY');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [fetchingRate, setFetchingRate] = useState(false);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([createEmptyLine()]);
  const [activeProductDropdownKey, setActiveProductDropdownKey] = useState<string | null>(null);
  const [purchaseRefNo, setPurchaseRefNo] = useState<string>(generatePurchaseRefNo());
  const [paymentMethod, setPaymentMethod] = useState<'Cari Hesap' | 'Nakit' | 'Havale / EFT'>('Cari Hesap');
  const [paymentAccountId, setPaymentAccountId] = useState<string>('KASA');
  const [processStockEntry, setProcessStockEntry] = useState(true);
  const [createMissingProducts, setCreateMissingProducts] = useState(false);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>(warehouses[0]?.name || 'Merkez Depo');
  const [processCariEntry, setProcessCariEntry] = useState(true);
  const [autoCreateProducerCari, setAutoCreateProducerCari] = useState(true);
  const [processPaymentEntry, setProcessPaymentEntry] = useState(true);
  const [sending, setSending] = useState(false);
  const [controllingXml, setControllingXml] = useState(false);
  const [controlResult, setControlResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Preview / Print modal state
  const [previewReceipt, setPreviewReceipt] = useState<EProducerReceipt | null>(null);
  const [previewFormat, setPreviewFormat] = useState<'A4' | '80mm'>('A4');
  const [hydratingPreview, setHydratingPreview] = useState(false);

  const handlePrintPreviewReceipt = (receipt: EProducerReceipt, format: 'A4' | '80mm') => {
    const gibLogoUrl = getGibLogoUrl();
    const items = Array.isArray(receipt.items) ? receipt.items : [];
    const currency = receipt.currency || 'TRY';

    if (format === '80mm') {
      const itemsHtml =
        items.length === 0
          ? `<div style="text-align:center;padding:6px 0;color:#555;">Ürün satırı detayı yok</div>`
          : items
              .map((item, idx) => {
                const gross = item.grossAmount ?? round2(item.quantity * item.unitPrice);
                const unitLabel = item.unit || getGibUnitDef(item.unitCode).name;
                return `
                  <div class="line-item">
                    <div class="line-top">
                      <span>${idx + 1}. ${escapeHtml(item.productName)}</span>
                      <span>${escapeHtml(formatMoney(gross, currency))}</span>
                    </div>
                    <div class="line-sub">
                      <span>${escapeHtml(item.quantity)} ${escapeHtml(unitLabel)} x ${escapeHtml(formatMoney(item.unitPrice, currency))}</span>
                    </div>
                  </div>`;
              })
              .join('');

      const html80 = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>e-Müstahsil Makbuzu 80mm - ${escapeHtml(receipt.id)}</title>
  <style>
    @page { margin: 0; size: 80mm auto; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Courier New', Courier, monospace; color: #000; background: #fff; font-size: 11px; line-height: 1.32; margin: 0 auto; padding: 3mm 3.5mm 6mm 3.5mm; width: 80mm; }
    .center { text-align: center; }
    .gib-logo { width: 58px; height: 58px; object-fit: contain; display: block; margin: 0 auto 4px; }
    .banner { border: 1.5px solid #000; padding: 4px 6px; margin-bottom: 6px; text-align: center; }
    .banner-title { font-size: 12.5px; font-weight: 700; letter-spacing: 0.4px; }
    .banner-sub { font-size: 8.5px; font-weight: 600; }
    .sec { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    .sec-title { font-size: 10px; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #000; padding-bottom: 1px; margin-bottom: 3px; }
    .kv { display: flex; justify-content: space-between; gap: 6px; font-size: 10px; margin-bottom: 1.5px; }
    .kv span:last-child { text-align: right; font-weight: 600; word-break: break-word; }
    .ettn { font-size: 8.5px; word-break: break-all; margin-top: 2px; }
    .line-item { border-bottom: 1px dotted #888; padding-bottom: 3px; margin-bottom: 3px; }
    .line-item:last-child { border-bottom: none; margin-bottom: 0; }
    .line-top { display: flex; justify-content: space-between; gap: 6px; font-weight: 700; font-size: 10.5px; }
    .line-sub { font-size: 9px; color: #333; }
    .grand { display: flex; justify-content: space-between; font-weight: 700; font-size: 12px; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; padding: 4px 0; margin: 5px 0; }
    .footer { text-align: center; font-size: 9px; margin-top: 6px; }
  </style>
</head>
<body>
  <img class="gib-logo" src="${escapeHtml(gibLogoUrl)}" alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı" />
  <div class="banner">
    <div class="banner-title">e-MÜSTAHSİL MAKBUZU</div>
    <div class="banner-sub">GİB ELEKTRONİK MÜSTAHSİL MAKBUZU BİLGİ FİŞİ</div>
  </div>
  <div class="sec center">
    <div style="font-weight:700;font-size:12px;">${escapeHtml(settings.companyName || 'ALICI FİRMA')}</div>
    ${settings.address ? `<div style="font-size:9.5px;">${escapeHtml(settings.address)}</div>` : ''}
    <div style="font-size:9.5px;">V.D: ${escapeHtml(settings.taxOffice || '-')} · VKN: ${escapeHtml(settings.taxNumber || '-')}</div>
    ${settings.phone ? `<div style="font-size:9.5px;">Tel: ${escapeHtml(settings.phone)}</div>` : ''}
  </div>
  <div class="sec">
    <div class="sec-title">Makbuz Bilgileri</div>
    <div class="kv"><span>Makbuz No:</span><span>${escapeHtml(receipt.id)}</span></div>
    <div class="kv"><span>Düzenleme:</span><span>${escapeHtml(formatDateTR(receipt.date))}</span></div>
    <div class="kv"><span>Mal Teslim:</span><span>${escapeHtml(formatDateTR(receipt.deliveryDate || receipt.date))}</span></div>
    <div class="kv"><span>Gönderim:</span><span>${receipt.sendingType === 'KAGIT' ? 'KAĞIT' : 'ELEKTRONİK'}</span></div>
    ${receipt.uuid ? `<div class="ettn"><strong>ETTN:</strong> ${escapeHtml(receipt.uuid)}</div>` : ''}
  </div>
  <div class="sec">
    <div class="sec-title">Müstahsil (Üretici)</div>
    <div class="kv"><span>Ad Soyad:</span><span>${escapeHtml(receipt.producerName)}</span></div>
    <div class="kv"><span>TCKN / VKN:</span><span>${escapeHtml(receipt.producerTaxNumber || '-')}</span></div>
    ${receipt.producerPhone ? `<div class="kv"><span>Tel:</span><span>${escapeHtml(receipt.producerPhone)}</span></div>` : ''}
    ${receipt.producerAddress ? `<div class="ettn"><strong>Adres:</strong> ${escapeHtml(receipt.producerAddress)} ${escapeHtml([receipt.producerDistrict, receipt.producerCity].filter(Boolean).join(' / '))}</div>` : ''}
  </div>
  <div class="sec">
    <div class="sec-title">Mal / Ürün Kalemleri</div>
    ${itemsHtml}
  </div>
  <div class="sec">
    <div class="kv"><span>Brüt Toplam:</span><span>${escapeHtml(formatMoney(receipt.grossTotal, currency))}</span></div>
    <div class="kv"><span>GV Stopaj (0003):</span><span>-${escapeHtml(formatMoney(receipt.gvStopajTotal, currency))}</span></div>
    ${receipt.sgkTotal > 0 ? `<div class="kv"><span>SGK Prim:</span><span>-${escapeHtml(formatMoney(receipt.sgkTotal, currency))}</span></div>` : ''}
    ${receipt.borsaTotal > 0 ? `<div class="kv"><span>Borsa Tescil:</span><span>-${escapeHtml(formatMoney(receipt.borsaTotal, currency))}</span></div>` : ''}
    ${receipt.meraTotal > 0 ? `<div class="kv"><span>Mera Fonu:</span><span>-${escapeHtml(formatMoney(receipt.meraTotal, currency))}</span></div>` : ''}
    <div class="kv"><span>Toplam Kesinti:</span><span>-${escapeHtml(formatMoney(receipt.deductionTotal, currency))}</span></div>
    <div class="grand"><span>NET ÖDENECEK:</span><span>${escapeHtml(formatMoney(receipt.netPayable, currency))}</span></div>
    <div class="ettn"><strong>Yalnız:</strong> ${escapeHtml(numberToTurkishWords(receipt.netPayable, currency))}</div>
  </div>
  ${receipt.notes ? `<div class="sec"><div class="ettn"><strong>Not:</strong> ${escapeHtml(receipt.notes)}</div></div>` : ''}
  <div class="footer">
    <div>509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.</div>
  </div>
</body>
</html>`;
      printHtmlDocument(html80);
      return;
    }

    const rowsHtml =
      items.length === 0
        ? `<tr><td colspan="6" style="text-align:center;padding:12px;color:#64748b;">Ürün satırı detayı bulunamadı.</td></tr>`
        : items
            .map((item, idx) => {
              const gross = item.grossAmount ?? round2(item.quantity * item.unitPrice);
              const unitLabel = item.unit || getGibUnitDef(item.unitCode).name;
              return `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
                  <td style="font-weight:600;">${escapeHtml(item.productName)}</td>
                  <td style="text-align:right;font-family:monospace;">${escapeHtml(item.quantity)}</td>
                  <td>${escapeHtml(unitLabel)}</td>
                  <td style="text-align:right;font-family:monospace;">${escapeHtml(formatMoney(item.unitPrice, currency))}</td>
                  <td style="text-align:right;font-family:monospace;font-weight:600;">${escapeHtml(formatMoney(gross, currency))}</td>
                </tr>`;
            })
            .join('');

    const htmlA4 = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>e-Müstahsil Makbuzu - ${escapeHtml(receipt.id)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; font-size: 11px; margin: 0; padding: 0; }
    .header { display: grid; grid-template-columns: 1.2fr 0.9fr 1.1fr; gap: 14px; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; }
    .gib-center { text-align: center; }
    .gib-center img { width: 78px; height: 78px; object-fit: contain; display: block; margin: 0 auto 6px; }
    .doc-badge { display: inline-block; background: #047857; color: #fff; font-weight: 800; font-size: 12px; letter-spacing: 0.6px; padding: 4px 10px; border-radius: 4px; }
    .box-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .box-title { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #334155; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; }
    table.items { margin-bottom: 14px; }
    table.items th, table.items td, table.totals td { border: 1px solid #cbd5e1; padding: 6px 8px; }
    table.items th { background: #f1f5f9; font-size: 10.5px; font-weight: 700; text-align: left; }
    .totals-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
    .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; }
    .sig-box { border: 1px dashed #94a3b8; border-radius: 6px; padding: 12px; text-align: center; min-height: 82px; }
    .footer-note { text-align: center; font-size: 9.5px; color: #64748b; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:13px;font-weight:800;text-transform:uppercase;margin-bottom:4px;">${escapeHtml(settings.companyName || 'ALICI FİRMA')}</div>
      <div style="color:#475569;margin-bottom:3px;">${escapeHtml(settings.address || '-')}</div>
      <div style="color:#475569;">Vergi Dairesi: ${escapeHtml(settings.taxOffice || '-')} · VKN/TCKN: <span style="font-family:monospace;font-weight:700;">${escapeHtml(settings.taxNumber || '-')}</span></div>
      ${settings.phone ? `<div style="color:#475569;">Tel: ${escapeHtml(settings.phone)}</div>` : ''}
    </div>
    <div class="gib-center">
      <img src="${escapeHtml(gibLogoUrl)}" alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı" />
      <div class="doc-badge">e-MÜSTAHSİL MAKBUZU</div>
    </div>
    <div style="text-align:right;line-height:1.6;">
      <div style="font-family:monospace;font-weight:700;">Makbuz No: ${escapeHtml(receipt.id)}</div>
      <div style="color:#475569;">Düzenleme Tarihi: ${escapeHtml(formatDateTR(receipt.date))}</div>
      <div style="color:#475569;">Mal Teslim Tarihi: ${escapeHtml(formatDateTR(receipt.deliveryDate || receipt.date))}</div>
      <div style="color:#475569;">Gönderim Şekli: ${receipt.sendingType === 'KAGIT' ? 'KAĞIT' : 'ELEKTRONİK'}</div>
    </div>
  </div>

  <div class="box-grid">
    <div class="box">
      <div class="box-title">MÜSTAHSİL (SATICI / ÜRETİCİ)</div>
      <div style="font-weight:700;font-size:12px;">${escapeHtml(receipt.producerName)}</div>
      <div style="font-family:monospace;margin-top:2px;">TCKN / VKN: ${escapeHtml(receipt.producerTaxNumber || '-')}</div>
      <div style="color:#475569;margin-top:2px;">${escapeHtml(receipt.producerAddress || '-')} ${escapeHtml([receipt.producerDistrict, receipt.producerCity].filter(Boolean).join(' / '))}</div>
      ${receipt.producerPhone ? `<div style="color:#475569;">Tel: ${escapeHtml(receipt.producerPhone)}</div>` : ''}
    </div>
    <div class="box" style="text-align:right;">
      <div class="box-title">BELGE BİLGİLERİ</div>
      <div style="font-family:monospace;font-size:10px;word-break:break-all;">ETTN: ${escapeHtml(receipt.uuid || 'Henüz atanmadı')}</div>
      <div style="margin-top:3px;">Durum: <strong>${escapeHtml(receipt.status)}</strong></div>
      <div style="margin-top:2px;">Para Birimi: <strong>${escapeHtml(currency)}</strong>${currency !== 'TRY' && receipt.exchangeRate ? ` (Kur: ${Number(receipt.exchangeRate).toFixed(4)})` : ''}</div>
    </div>
  </div>

  <table class="items">
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">#</th>
        <th>Mal / Ürün Adı</th>
        <th style="text-align:right;">Miktar</th>
        <th>Birim</th>
        <th style="text-align:right;">Birim Fiyat</th>
        <th style="text-align:right;">Brüt Tutar</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals-grid">
    <div>
      <div class="box" style="margin-bottom:8px;">
        <div class="box-title">YAZIYLA NET TUTAR</div>
        <div style="font-weight:700;">${escapeHtml(numberToTurkishWords(receipt.netPayable, currency))}</div>
      </div>
      ${receipt.notes ? `<div class="box"><div class="box-title">NOTLAR</div><div>${escapeHtml(receipt.notes)}</div></div>` : ''}
    </div>
    <table class="totals">
      <tr><td>Mal / Hizmet Brüt Toplamı</td><td style="text-align:right;font-family:monospace;font-weight:700;">${escapeHtml(formatMoney(receipt.grossTotal, currency))}</td></tr>
      <tr><td>Gelir Vergisi Stopajı (0003)</td><td style="text-align:right;font-family:monospace;color:#92400e;">-${escapeHtml(formatMoney(receipt.gvStopajTotal, currency))}</td></tr>
      ${receipt.sgkTotal > 0 ? `<tr><td>SGK / Bağ-Kur Prim Kesintisi</td><td style="text-align:right;font-family:monospace;color:#92400e;">-${escapeHtml(formatMoney(receipt.sgkTotal, currency))}</td></tr>` : ''}
      ${receipt.borsaTotal > 0 ? `<tr><td>Borsa Tescil Ücreti (8001)</td><td style="text-align:right;font-family:monospace;color:#92400e;">-${escapeHtml(formatMoney(receipt.borsaTotal, currency))}</td></tr>` : ''}
      ${receipt.meraTotal > 0 ? `<tr><td>Mera Fonu Kesintisi (9040)</td><td style="text-align:right;font-family:monospace;color:#92400e;">-${escapeHtml(formatMoney(receipt.meraTotal, currency))}</td></tr>` : ''}
      <tr style="background:#f8fafc;font-weight:700;"><td>Toplam Kesintiler</td><td style="text-align:right;font-family:monospace;color:#92400e;">-${escapeHtml(formatMoney(receipt.deductionTotal, currency))}</td></tr>
      <tr style="background:#ecfdf5;font-weight:800;font-size:12.5px;"><td style="color:#065f46;">NET ÖDENECEK TUTAR</td><td style="text-align:right;font-family:monospace;color:#065f46;">${escapeHtml(formatMoney(receipt.netPayable, currency))}</td></tr>
    </table>
  </div>

  <div class="sigs">
    <div class="sig-box">
      <div style="font-weight:700;margin-bottom:4px;">TESLİM ALAN / DÜZENLEYEN</div>
      <div style="font-size:10px;color:#475569;">${escapeHtml(settings.companyName || '')}</div>
      <div style="margin-top:34px;color:#94a3b8;font-size:10px;">Kaşe / İmza</div>
    </div>
    <div class="sig-box">
      <div style="font-weight:700;margin-bottom:4px;">TESLİM EDEN MÜSTAHSİL (ÜRETİCİ)</div>
      <div style="font-size:10px;color:#475569;">${escapeHtml(receipt.producerName)}</div>
      <div style="margin-top:34px;color:#94a3b8;font-size:10px;">Ad Soyad / İmza</div>
    </div>
  </div>
  <div class="footer-note">509 Sıra No'lu Vergi Usul Kanunu Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.</div>
</body>
</html>`;
    printHtmlDocument(htmlA4);
  };

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<EProducerReceipt | null>(null);
  const [cancelReason, setCancelReason] = useState('Üretici talebi / hatalı belge düzenlenmesi');
  const [cancelDate, setCancelDate] = useState(todayISO());
  const [cancelling, setCancelling] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<EProducerReceipt | null>(null);

  const hasCredentials = Boolean(
    String(settings?.efatura_username || '').trim() && String(settings?.efatura_password || '').trim()
  );

  const credsPayload = () => ({
    username: settings?.efatura_username || '',
    password: settings?.efatura_password || '',
    apiKey: settings?.efatura_apikey || '',
    vkn: settings?.taxNumber || localStorage.getItem('esila_tenant_id') || '',
  });

  // Sync default prefix from settings
  useEffect(() => {
    if (settings.prefix_emustahsil) {
      setSelectedPrefix(String(settings.prefix_emustahsil).toUpperCase());
    }
  }, [settings.prefix_emustahsil]);

  // Auto-fetch e-MM series prefixes from webservice on mount once credentials are loaded
  useEffect(() => {
    if (hasCredentials && prefixOptions.length === 0) {
      void handleFetchPrefixes(true);
    }
  }, [hasCredentials]);

  useEffect(() => {
    if (warehouses.length > 0 && !warehouses.some((w: any) => w.name === selectedWarehouse)) {
      setSelectedWarehouse(warehouses[0].name);
    }
  }, [warehouses]);

  // Unit categories grouped for <optgroup>
  const groupedUnits = useMemo(() => {
    const groups = new Map<string, typeof GIB_UBL_UNIT_CODES>();
    for (const u of GIB_UBL_UNIT_CODES) {
      const list = groups.get(u.category) || [];
      list.push(u);
      groups.set(u.category, list);
    }
    return Array.from(groups.entries());
  }, []);

  // Filtered list
  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...receipts]
      .filter((r) => {
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'Onaylandı') {
            if (r.status !== 'Onaylandı' && r.status !== 'İmzalandı') return false;
          } else if (r.status !== statusFilter) {
            return false;
          }
        }
        if (!q) return true;
        const itemText = (r.items || []).map((i) => i.productName).join(' ').toLowerCase();
        return (
          String(r.id || '').toLowerCase().includes(q) ||
          String(r.purchaseRefNo || '').toLowerCase().includes(q) ||
          String(r.producerName || '').toLowerCase().includes(q) ||
          String(r.producerTaxNumber || '').toLowerCase().includes(q) ||
          String(r.uuid || '').toLowerCase().includes(q) ||
          itemText.includes(q)
        );
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [receipts, statusFilter, searchQuery]);

  // Sendable (Draft / Error) receipts in current filtered view
  const sendableFilteredReceipts = useMemo(
    () => filteredReceipts.filter((r) => r.status === 'Taslak' || r.status === 'Hatalı'),
    [filteredReceipts]
  );

  const selectedSendableReceipts = useMemo(
    () =>
      receipts.filter(
        (r) =>
          selectedReceiptIds.includes(r.id) &&
          (r.status === 'Taslak' || r.status === 'Hatalı')
      ),
    [receipts, selectedReceiptIds]
  );

  const selectedNetTotal = useMemo(
    () =>
      round2(
        selectedSendableReceipts.reduce((sum, r) => {
          const rate = r.currency && r.currency !== 'TRY' && Number(r.exchangeRate) > 0 ? Number(r.exchangeRate) : 1;
          return sum + (Number(r.netPayable) || 0) * rate;
        }, 0)
      ),
    [selectedSendableReceipts]
  );

  const allSendableSelected =
    sendableFilteredReceipts.length > 0 &&
    sendableFilteredReceipts.every((r) => selectedReceiptIds.includes(r.id));

  const toggleSelectReceipt = (id: string) => {
    setSelectedReceiptIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllSendable = () => {
    if (allSendableSelected) {
      const visibleSet = new Set(sendableFilteredReceipts.map((r) => r.id));
      setSelectedReceiptIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedReceiptIds((prev) => {
        const merged = new Set(prev);
        sendableFilteredReceipts.forEach((r) => merged.add(r.id));
        return Array.from(merged);
      });
    }
  };

  // KPI metrics (excluding cancelled from financial sums)
  const kpi = useMemo(() => {
    let activeCount = 0;
    let cancelledCount = 0;
    let grossTotal = 0;
    let gvTotal = 0;
    let sgkTotal = 0;
    let borsaTotal = 0;
    let meraTotal = 0;
    let deductionTotal = 0;
    let netTotal = 0;

    for (const r of receipts) {
      if (r.status === 'İptal Edildi') {
        cancelledCount++;
        continue;
      }
      activeCount++;
      const rate = r.currency && r.currency !== 'TRY' && Number(r.exchangeRate) > 0 ? Number(r.exchangeRate) : 1;
      grossTotal += (Number(r.grossTotal) || 0) * rate;
      gvTotal += (Number(r.gvStopajTotal) || 0) * rate;
      sgkTotal += (Number(r.sgkTotal) || 0) * rate;
      borsaTotal += (Number(r.borsaTotal) || 0) * rate;
      meraTotal += (Number(r.meraTotal) || 0) * rate;
      deductionTotal += (Number(r.deductionTotal) || 0) * rate;
      netTotal += (Number(r.netPayable) || 0) * rate;
    }

    return {
      totalCount: receipts.length,
      activeCount,
      cancelledCount,
      grossTotal: round2(grossTotal),
      gvTotal: round2(gvTotal),
      sgkTotal: round2(sgkTotal),
      borsaTotal: round2(borsaTotal),
      meraTotal: round2(meraTotal),
      deductionTotal: round2(deductionTotal),
      netTotal: round2(netTotal),
    };
  }, [receipts]);

  // Live form totals
  const formTotals = useMemo(() => computeTotals(lines), [lines]);

  // Fetch webservice prefixes
  const handleFetchPrefixes = async (silent = false) => {
    setLoadingPrefixes(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/prefixes', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          autoSave: true,
          saveToSettings: !silent,
          overwrite: !silent,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        if (!silent) toast.error(data.error || 'e-Müstahsil seri listesi alınamadı.');
        return;
      }
      const list: MmPrefixOption[] = Array.isArray(data.prefixes) ? data.prefixes : [];
      setPrefixOptions(list);
      const preferred =
        data.savedMmPrefix ||
        data.defaultPrefix ||
        list.find((p) => p.active !== false)?.prefix ||
        list[0]?.prefix ||
        '';
      if (preferred) {
        const matched = list.find((p) => p.prefix === preferred);
        setSelectedPrefix(preferred);
        store.setSettings((prev) => ({
          ...prev,
          prefix_emustahsil: preferred,
          ...(matched?.nextSequence ? { next_emustahsil_id: matched.nextSequence } : {}),
        }));
      }
      if (!silent) {
        const activeOpt = list.find((p) => p.prefix === preferred) || list[0];
        const seqHint = activeOpt?.lastDocumentId
          ? ` · Son: ${activeOpt.lastDocumentId}`
          : activeOpt?.nextSequence
            ? ` · Sıra: #${activeOpt.nextSequence}`
            : '';
        toast.success(
          list.length > 0
            ? `${list.length} e-Müstahsil serisi webservisten çekildi (${list.map((p) => p.prefix).join(', ')}${seqHint}).`
            : 'Entegratörde kayıtlı e-Müstahsil serisi bulunamadı.'
        );
      }
    } catch (err: any) {
      if (!silent) toast.error('Seri çekme hatası: ' + (err?.message || 'Bağlantı hatası'));
    } finally {
      setLoadingPrefixes(false);
    }
  };

  // Sync from KolayEntegrasyon portal by date range
  const handlePortalSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/sync', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({ ...credsPayload(), startDate, endDate, withXML: 'XML' }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || 'Portaldan e-Müstahsil makbuzları çekilemedi.');
        return;
      }
      const docs = Array.isArray(data.documents) ? data.documents : [];
      if (docs.length === 0) {
        toast('Seçilen tarih aralığında portalda e-Müstahsil makbuzu bulunamadı.', { icon: 'ℹ️' });
        return;
      }

      let added = 0;
      let updated = 0;
      store.setEProducerReceipts((prev) => {
        const next = [...prev];
        for (const doc of docs) {
          const docId = String(doc.documentID || doc.documentUUID || '');
          if (!docId) continue;
          const idx = next.findIndex(
            (r) =>
              (doc.documentUUID && r.uuid && r.uuid === doc.documentUUID) ||
              (doc.documentID && r.id === doc.documentID)
          );
          const mappedItems: EProducerReceiptItem[] = Array.isArray(doc.items)
            ? doc.items.map((it: any) => ({
                code: it.code || '',
                productName: it.productName || it.name || 'Zirai Ürün',
                quantity: Number(it.quantity) || 1,
                unit: it.unit || getGibUnitDef(it.unitCode).name,
                unitCode: it.unitCode || resolveGibUnitCode(it.unit),
                unitPrice: Number(it.unitPrice) || 0,
                grossAmount: Number(it.grossAmount) || 0,
                gvStopajRate: Number(it.gvStopajRate) || 0,
                gvStopajAmount: Number(it.gvStopajAmount) || 0,
                sgkRate: Number(it.sgkRate) || 0,
                sgkAmount: Number(it.sgkAmount) || 0,
                borsaRate: Number(it.borsaRate) || 0,
                borsaAmount: Number(it.borsaAmount) || 0,
                meraRate: Number(it.meraRate) || 0,
                meraAmount: Number(it.meraAmount) || 0,
                totalDeduction: Number(it.totalDeduction) || 0,
                netAmount: Number(it.netAmount) || 0,
              }))
            : [];

          if (idx >= 0) {
            const existing = next[idx];
            next[idx] = {
              ...existing,
              id: doc.documentID || existing.id,
              uuid: doc.documentUUID || existing.uuid,
              producerName: doc.producerName || existing.producerName,
              producerTaxNumber: doc.producerTaxNumber || existing.producerTaxNumber,
              producerTaxOffice: doc.producerTaxOffice || existing.producerTaxOffice,
              producerAddress: doc.producerAddress || existing.producerAddress,
              producerCity: doc.producerCity || existing.producerCity,
              producerDistrict: doc.producerDistrict || existing.producerDistrict,
              producerPhone: doc.producerPhone || existing.producerPhone,
              producerEmail: doc.producerEmail || existing.producerEmail,
              date: doc.issueDate || existing.date,
              deliveryDate: doc.deliveryDate || existing.deliveryDate,
              sendingType: doc.sendingType || existing.sendingType,
              currency: doc.currency || existing.currency || 'TRY',
              exchangeRate: Number(doc.exchangeRate) || existing.exchangeRate || 1,
              items: mappedItems.length > 0 ? mappedItems : existing.items,
              grossTotal: doc.grossTotal > 0 ? doc.grossTotal : existing.grossTotal,
              gvStopajTotal: doc.gvStopajTotal > 0 || mappedItems.length > 0 ? doc.gvStopajTotal : existing.gvStopajTotal,
              sgkTotal: doc.sgkTotal > 0 || mappedItems.length > 0 ? doc.sgkTotal : existing.sgkTotal,
              borsaTotal: doc.borsaTotal > 0 || mappedItems.length > 0 ? doc.borsaTotal : existing.borsaTotal,
              meraTotal: doc.meraTotal > 0 || mappedItems.length > 0 ? doc.meraTotal : existing.meraTotal,
              deductionTotal: doc.deductionTotal > 0 || mappedItems.length > 0 ? doc.deductionTotal : existing.deductionTotal,
              netPayable: doc.netPayable > 0 ? doc.netPayable : existing.netPayable,
              status: doc.status || existing.status,
              gibStatusCode: doc.stateCode || existing.gibStatusCode,
              gibStatusDescription: doc.stateExplanation || existing.gibStatusDescription,
              cancelReason: doc.cancelReason || existing.cancelReason,
              notes: doc.notes || existing.notes,
              xmlContent: doc.xmlContent || existing.xmlContent,
              warehouseName: existing.warehouseName,
              purchaseRefNo: existing.purchaseRefNo,
              paymentMethod: existing.paymentMethod,
              paymentAccountId: existing.paymentAccountId,
              isStockProcessed: existing.isStockProcessed,
              isPurchaseRecorded: existing.isPurchaseRecorded,
              isCariProcessed: existing.isCariProcessed,
              isPaymentProcessed: existing.isPaymentProcessed,
              importBatchId: existing.importBatchId,
              updatedAt: new Date().toISOString(),
            };
            updated++;
          } else {
            next.unshift({
              id: docId,
              uuid: doc.documentUUID || '',
              producerName: doc.producerName || 'Üretici',
              producerTaxNumber: doc.producerTaxNumber || '',
              producerTaxOffice: doc.producerTaxOffice || '',
              producerAddress: doc.producerAddress || '',
              producerCity: doc.producerCity || '',
              producerDistrict: doc.producerDistrict || '',
              producerPhone: doc.producerPhone || '',
              producerEmail: doc.producerEmail || '',
              date: doc.issueDate || todayISO(),
              deliveryDate: doc.deliveryDate || doc.issueDate || todayISO(),
              sendingType: doc.sendingType === 'KAGIT' ? 'KAGIT' : 'ELEKTRONIK',
              currency: doc.currency || 'TRY',
              exchangeRate: Number(doc.exchangeRate) || 1,
              items: mappedItems,
              grossTotal: Number(doc.grossTotal) || 0,
              gvStopajTotal: Number(doc.gvStopajTotal) || 0,
              sgkTotal: Number(doc.sgkTotal) || 0,
              borsaTotal: Number(doc.borsaTotal) || 0,
              meraTotal: Number(doc.meraTotal) || 0,
              deductionTotal: Number(doc.deductionTotal) || 0,
              netPayable: Number(doc.netPayable) || 0,
              status: doc.status || 'Gönderildi',
              gibStatusCode: doc.stateCode || '',
              gibStatusDescription: doc.stateExplanation || '',
              cancelReason: doc.cancelReason || '',
              notes: doc.notes || '',
              xmlContent: doc.xmlContent || '',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
            added++;
          }
        }
        return next;
      });
      toast.success(`Portal senkronizasyonu tamamlandı: ${added} yeni, ${updated} güncellendi.`);
    } catch (err: any) {
      toast.error('Portal senkronizasyon hatası: ' + (err?.message || 'Bağlantı hatası'));
    } finally {
      setSyncing(false);
    }
  };

  // Batch status refresh
  const handleStatusRefresh = async () => {
    const queryable = receipts
      .filter((r) => r.status !== 'Taslak' && (r.uuid || r.id))
      .slice(0, 50);
    if (queryable.length === 0) {
      toast('Durumu sorgulanacak gönderilmiş e-Müstahsil kaydı yok.', { icon: 'ℹ️' });
      return;
    }
    setCheckingStatus(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/status', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          items: queryable.map((r) => ({ id: r.id, uuid: r.uuid, documentId: r.id })),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || 'Durum sorgulama başarısız.');
        return;
      }
      const results = Array.isArray(data.results) ? data.results : [];
      let updated = 0;
      store.setEProducerReceipts((prev) =>
        prev.map((r) => {
          const match = results.find(
            (resItem: any) =>
              resItem.success &&
              ((r.uuid && resItem.uuid === r.uuid) || resItem.id === r.id)
          );
          if (!match) return r;
          updated++;
          return {
            ...r,
            id: match.documentID || r.id,
            uuid: match.documentUUID || r.uuid,
            status: match.status || r.status,
            gibStatusCode: match.stateCode || r.gibStatusCode,
            gibStatusDescription: match.stateExplanation || r.gibStatusDescription,
            cancelReason: match.cancelReason || r.cancelReason,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      toast.success(`${updated} makbuzun GİB durumu güncellendi.`);
    } catch (err: any) {
      toast.error('Durum sorgulama hatası: ' + (err?.message || 'Bağlantı hatası'));
    } finally {
      setCheckingStatus(false);
    }
  };

  // Download Official PDF or XML
  const handleDownloadDocument = async (receipt: EProducerReceipt, format: 'PDF' | 'XML') => {
    if (format === 'XML' && receipt.xmlContent) {
      downloadTextFile(receipt.xmlContent, `${receipt.id || 'emustahsil'}.xml`, 'application/xml;charset=utf-8');
      toast.success('UBL-TR e-Müstahsil XML indirildi.');
      return;
    }
    if (receipt.status === 'Taslak' && format === 'PDF') {
      toast.error('Taslak makbuz için resmi PDF yalnızca GİB\'e gönderildikten sonra alınabilir.');
      return;
    }
    setDownloadingId(`${receipt.id}_${format}`);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/document', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          uuid: receipt.uuid,
          documentId: receipt.id,
          format,
        }),
      });
      const data = await res.json();
      if (!data.success || !data.content) {
        toast.error(data.error || `Resmi ${format} indirilemedi.`);
        return;
      }
      if (format === 'PDF') {
        if (data.content.base64) {
          downloadBase64File(data.content.base64, `${receipt.id || 'emustahsil'}.pdf`, 'application/pdf');
          toast.success('Resmi e-Müstahsil PDF indirildi.');
        } else {
          toast.error('PDF içeriği boş döndü.');
        }
      } else {
        const xmlText = data.content.xmlText || '';
        if (xmlText) {
          downloadTextFile(xmlText, `${receipt.id || 'emustahsil'}.xml`, 'application/xml;charset=utf-8');
          store.setEProducerReceipts((prev) =>
            prev.map((r) =>
              r.id === receipt.id
                ? {
                    ...r,
                    xmlContent: xmlText,
                    items: Array.isArray(data.items) && data.items.length > 0 ? data.items : r.items,
                  }
                : r
            )
          );
          toast.success('Resmi e-Müstahsil XML indirildi.');
        } else if (data.content.base64) {
          downloadBase64File(data.content.base64, `${receipt.id || 'emustahsil'}.xml`, 'application/xml');
          toast.success('Resmi e-Müstahsil XML indirildi.');
        }
      }
    } catch (err: any) {
      toast.error(`${format} indirme hatası: ` + (err?.message || 'Bağlantı hatası'));
    } finally {
      setDownloadingId(null);
    }
  };

  // Open Preview Modal (and hydrate XML lines from server if missing)
  const handleOpenPreview = async (receipt: EProducerReceipt) => {
    setPreviewReceipt(receipt);
    if ((!receipt.items || receipt.items.length === 0) && receipt.status !== 'Taslak' && (receipt.uuid || receipt.id)) {
      setHydratingPreview(true);
      try {
        const res = await fetch('/api/kolayentegrasyon/mm/document', {
          method: 'POST',
          headers: getTenantHeaders(),
          body: JSON.stringify({
            ...credsPayload(),
            uuid: receipt.uuid,
            documentId: receipt.id,
            format: 'XML',
          }),
        });
        const data = await res.json();
        if (data.success && data.parsed) {
          const p = data.parsed;
          const hydrated: EProducerReceipt = {
            ...receipt,
            items: Array.isArray(p.items) && p.items.length > 0 ? p.items : receipt.items,
            grossTotal: p.grossTotal > 0 ? p.grossTotal : receipt.grossTotal,
            gvStopajTotal: p.gvStopajTotal,
            sgkTotal: p.sgkTotal,
            borsaTotal: p.borsaTotal,
            meraTotal: p.meraTotal,
            deductionTotal: p.deductionTotal,
            netPayable: p.netPayable > 0 ? p.netPayable : receipt.netPayable,
            producerAddress: p.producerAddress || receipt.producerAddress,
            producerCity: p.producerCity || receipt.producerCity,
            producerDistrict: p.producerDistrict || receipt.producerDistrict,
            deliveryDate: p.deliveryDate || receipt.deliveryDate,
            xmlContent: data.content?.xmlText || receipt.xmlContent,
          };
          setPreviewReceipt(hydrated);
          store.setEProducerReceipts((prev) =>
            prev.map((r) => (r.id === receipt.id ? hydrated : r))
          );
        }
      } catch {
        // silent fallback
      } finally {
        setHydratingPreview(false);
      }
    }
  };

  // Excel Export
  const handleExportExcel = () => {
    if (filteredReceipts.length === 0) {
      toast.error('Dışa aktarılacak kayıt bulunamadı.');
      return;
    }
    const rows = filteredReceipts.map((r) => ({
      'Makbuz No': r.id,
      'ETTN (UUID)': r.uuid || '-',
      'Düzenleme Tarihi': formatDateTR(r.date),
      'Teslim Tarihi': formatDateTR(r.deliveryDate || r.date),
      'Gönderim Şekli': r.sendingType === 'KAGIT' ? 'Kağıt' : 'Elektronik',
      'Müstahsil Ad Soyad': r.producerName,
      'TCKN / VKN': r.producerTaxNumber,
      'İl / İlçe': [r.producerDistrict, r.producerCity].filter(Boolean).join(' / '),
      'Kalem Sayısı': (r.items || []).length,
      'Ürünler': (r.items || []).map((i) => `${i.productName} (${i.quantity} ${i.unit})`).join(', '),
      'Para Birimi': r.currency || 'TRY',
      'Kur': r.exchangeRate || 1,
      'Brüt Tutar': Number(r.grossTotal) || 0,
      'GV Stopajı (0003)': Number(r.gvStopajTotal) || 0,
      'SGK Prim Kesintisi': Number(r.sgkTotal) || 0,
      'Borsa Tescil (8001)': Number(r.borsaTotal) || 0,
      'Mera Fonu (9040)': Number(r.meraTotal) || 0,
      'Toplam Kesinti': Number(r.deductionTotal) || 0,
      'Net Ödenecek Tutar': Number(r.netPayable) || 0,
      'Durum': r.status,
      'GİB Açıklama': r.gibStatusDescription || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'e-Müstahsil Makbuzları');
    XLSX.writeFile(wb, `e-mustahsil-makbuzlari-${todayISO()}.xlsx`);
    toast.success(`${rows.length} makbuz Excel olarak indirildi.`);
  };

  // Open New / Edit Form Modal
  const openCreateModal = () => {
    setEditingReceiptId(null);
    setEditingReceiptUuid(undefined);
    setEditingReceiptMeta({});
    setSelectedCustomerId('');
    setProducerName('');
    setProducerTaxNumber('');
    setProducerTaxOffice('');
    setProducerAddress('');
    setProducerCity(settings.city || '');
    setProducerDistrict('');
    setProducerPostalZone('34000');
    setProducerPhone('');
    setProducerEmail('');
    setIssueDate(todayISO());
    setDeliveryDate(todayISO());
    setSendingType('ELEKTRONIK');
    setCurrency('TRY');
    setExchangeRate(1);
    setNotes('');
    setPurchaseRefNo(generatePurchaseRefNo());
    setPaymentMethod('Cari Hesap');
    setPaymentAccountId('KASA');
    setLines([createEmptyLine({ gv: 2, sgk: 0, borsa: 0, mera: 0 })]);
    setProcessStockEntry(true);
    setCreateMissingProducts(false);
    setProcessCariEntry(true);
    setAutoCreateProducerCari(true);
    setProcessPaymentEntry(true);
    setControlResult(null);
    setShowFormModal(true);
    if (prefixOptions.length === 0) {
      void handleFetchPrefixes(true);
    }
  };

  const openEditModal = (r: EProducerReceipt) => {
    setEditingReceiptId(r.id);
    setEditingReceiptUuid(r.uuid);
    setEditingReceiptMeta({
      isStockProcessed: r.isStockProcessed,
      isCariProcessed: r.isCariProcessed,
      isPaymentProcessed: r.isPaymentProcessed,
      isPurchaseRecorded: r.isPurchaseRecorded,
      importBatchId: r.importBatchId,
    });
    setSelectedCustomerId(r.customerId || '');
    setProducerName(r.producerName || '');
    setProducerTaxNumber(r.producerTaxNumber || '');
    setProducerTaxOffice(r.producerTaxOffice || '');
    setProducerAddress(r.producerAddress || '');
    setProducerCity(r.producerCity || '');
    setProducerDistrict(r.producerDistrict || '');
    setProducerPostalZone(r.producerPostalZone || '34000');
    setProducerPhone(r.producerPhone || '');
    setProducerEmail(r.producerEmail || '');
    setIssueDate((r.date || todayISO()).slice(0, 10));
    setDeliveryDate((r.deliveryDate || r.date || todayISO()).slice(0, 10));
    setSendingType(r.sendingType === 'KAGIT' ? 'KAGIT' : 'ELEKTRONIK');
    const cur = (['TRY', 'USD', 'EUR', 'GBP'].includes(String(r.currency || 'TRY').toUpperCase())
      ? String(r.currency).toUpperCase()
      : 'TRY') as 'TRY' | 'USD' | 'EUR' | 'GBP';
    setCurrency(cur);
    setExchangeRate(Number(r.exchangeRate) || 1);
    setNotes(r.notes || '');
    setPurchaseRefNo(r.purchaseRefNo || generatePurchaseRefNo());
    setPaymentMethod(r.paymentMethod || 'Cari Hesap');
    setPaymentAccountId(r.paymentAccountId || 'KASA');
    if (r.warehouseName) {
      setSelectedWarehouse(r.warehouseName);
    }
    setLines(
      Array.isArray(r.items) && r.items.length > 0
        ? r.items.map((it, idx) => ({
            ...it,
            _key: `${Date.now()}_${idx}`,
            unitCode: it.unitCode || resolveGibUnitCode(it.unit),
            unit: it.unit || getGibUnitDef(it.unitCode).name,
          }))
        : [createEmptyLine()]
    );
    setProcessStockEntry(!r.isStockProcessed);
    setCreateMissingProducts(false);
    setProcessCariEntry(!r.isCariProcessed);
    setAutoCreateProducerCari(!r.customerId);
    setProcessPaymentEntry(!r.isPaymentProcessed);
    setControlResult(null);
    setShowFormModal(true);
    if (prefixOptions.length === 0) {
      void handleFetchPrefixes(true);
    }
  };

  // Select producer from existing customers
  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) {
      setProcessCariEntry(false);
      return;
    }
    const found = customers.find((c) => String(c.id) === String(custId));
    if (!found) return;
    setProducerName(found.name || found.companyName || '');
    setProducerTaxNumber(String(found.taxNumber || found.tcNumber || '').replace(/\D/g, ''));
    setProducerTaxOffice(found.taxOffice || '');
    setProducerAddress(found.address || '');
    setProducerCity(found.city || '');
    setProducerDistrict(found.district || '');
    setProducerPhone(found.phone || '');
    setProducerEmail(found.email || '');
  };

  // Fetch TCMB exchange rate when currency changes
  const handleCurrencyChange = async (newCur: 'TRY' | 'USD' | 'EUR' | 'GBP') => {
    setCurrency(newCur);
    if (newCur === 'TRY') {
      setExchangeRate(1);
      return;
    }
    setFetchingRate(true);
    try {
      const res = await fetch(`/api/exchange-rates/json?date=${encodeURIComponent(issueDate)}`);
      const data = await res.json();
      const rateObj = data?.rates?.[newCur];
      const rateVal = Number(rateObj?.forexSelling || rateObj?.forexBuying || rateObj?.banknoteSelling || 0);
      if (rateVal > 0) {
        setExchangeRate(rateVal);
        toast.success(`TCMB ${newCur} kuru uygulandı: ${rateVal.toFixed(4)} ₺`);
      }
    } catch {
      // keep manual entry
    } finally {
      setFetchingRate(false);
    }
  };

  // Apply statutory stopaj preset to all lines
  const applyStopajPreset = (gv: number, borsa: number, mera: number) => {
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        gvStopajRate: gv,
        borsaRate: borsa,
        meraRate: mera,
      }))
    );
    toast.success(`Stopaj oranları tüm satırlara uygulandı (%${gv} GV${borsa ? `, %${borsa} Borsa` : ''}${mera ? `, %${mera} Mera` : ''}).`);
  };

  const toggleSgkAllLines = () => {
    const anyHasSgk = lines.some((l) => Number(l.sgkRate) > 0);
    const nextRate = anyHasSgk ? 0 : 2;
    setLines((prev) => prev.map((l) => ({ ...l, sgkRate: nextRate })));
    toast.success(nextRate > 0 ? 'Tüm satırlara %2 SGK / Bağ-Kur prim kesintisi eklendi.' : 'SGK kesintisi tüm satırlardan kaldırıldı.');
  };

  // Line item helpers
  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l._key === key ? { ...l, ...patch } : l)));
  };

  const selectStockForLine = (key: string, product: Product) => {
    const unitCode = resolveGibUnitCode(product.unit);
    const unitDef = getGibUnitDef(unitCode);
    updateLine(key, {
      productId: String(product.id),
      code: product.sku || product.barcode || '',
      productName: product.name,
      unit: unitDef.name,
      unitCode: unitDef.code,
      unitPrice: Number(product.purchasePrice || product.price || 0),
    });
    setActiveProductDropdownKey(null);
  };

  const removeLine = (key: string) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l._key !== key)));
  };

  // Build receipt object from form state
  const buildReceiptFromForm = (): EProducerReceipt | null => {
    const cleanTax = producerTaxNumber.replace(/\D/g, '');
    if (!producerName.trim()) {
      toast.error('Müstahsil (üretici) Ad Soyad / Unvan bilgisi zorunludur.');
      return null;
    }
    if (cleanTax.length !== 11 && cleanTax.length !== 10) {
      toast.error('Müstahsil TCKN (11 hane) veya VKN (10 hane) geçerli olmalıdır.');
      return null;
    }
    const validLines = formTotals.computed.filter((l) => l.productName.trim().length > 0 && l.quantity > 0);
    if (validLines.length === 0) {
      toast.error('En az bir geçerli ürün satırı (ad ve miktar > 0) girmelisiniz.');
      return null;
    }

    const id = editingReceiptId || generateDraftMmId(selectedPrefix || settings.prefix_emustahsil || 'EMM');
    return {
      id,
      uuid: editingReceiptUuid,
      customerId: selectedCustomerId || undefined,
      producerName: producerName.trim(),
      producerTaxNumber: cleanTax,
      producerTaxOffice: producerTaxOffice.trim(),
      producerAddress: producerAddress.trim() || 'Merkez',
      producerCity: producerCity.trim() || settings.city || 'İstanbul',
      producerDistrict: producerDistrict.trim() || 'Merkez',
      producerPostalZone: (producerPostalZone || '34000').replace(/\D/g, '').slice(0, 5) || '34000',
      producerPhone: producerPhone.trim(),
      producerEmail: producerEmail.trim(),
      date: issueDate,
      issueTime: nowTimeHHMMSS(),
      deliveryDate: deliveryDate || issueDate,
      sendingType,
      currency,
      exchangeRate: currency === 'TRY' ? 1 : Number(exchangeRate) || 1,
      items: validLines.map(({ ...rest }) => {
        const clean: any = { ...rest };
        delete clean._key;
        return clean as EProducerReceiptItem;
      }),
      grossTotal: formTotals.grossTotal,
      gvStopajTotal: formTotals.gvStopajTotal,
      sgkTotal: formTotals.sgkTotal,
      borsaTotal: formTotals.borsaTotal,
      meraTotal: formTotals.meraTotal,
      deductionTotal: formTotals.deductionTotal,
      netPayable: formTotals.netPayable,
      status: 'Taslak',
      warehouseName: selectedWarehouse || warehouses[0]?.name || 'Merkez Depo',
      purchaseRefNo: purchaseRefNo.trim() || generatePurchaseRefNo(),
      paymentMethod,
      paymentAccountId: paymentMethod === 'Cari Hesap' ? undefined : paymentAccountId || 'KASA',
      isPurchaseRecorded: true,
      isStockProcessed: Boolean(editingReceiptMeta.isStockProcessed),
      isCariProcessed: Boolean(editingReceiptMeta.isCariProcessed),
      isPaymentProcessed: Boolean(editingReceiptMeta.isPaymentProcessed),
      importBatchId: editingReceiptMeta.importBatchId,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  };

  // Atomic & idempotent ERP Purchase Posting (Stock + Producer Cari + Kasa/Bank Payment)
  const executePurchasePostingsBatch = (
    targetReceipts: EProducerReceipt[],
    opts: {
      processStockEntry: boolean;
      createMissingProducts: boolean;
      defaultWarehouse: string;
      processCariEntry: boolean;
      autoCreateMissingProducerCari: boolean;
      processPaymentEntry: boolean;
      defaultPaymentAccountId: string;
    }
  ): {
    updatedReceipts: EProducerReceipt[];
    stockCount: number;
    createdProductCount: number;
    cariCount: number;
    createdCustomerCount: number;
    paymentCount: number;
  } => {
    const workingProducts: Product[] = (store.products || []).map((p) => ({
      ...p,
      warehouseStocks: Array.isArray(p.warehouseStocks) ? p.warehouseStocks.map((ws) => ({ ...ws })) : [],
    }));
    const workingCustomers: Customer[] = (store.customers || []).map((c) => ({ ...c }));
    const newCustomerTxs: any[] = [];
    const newCashTxs: CashTransaction[] = [];

    let productsChanged = false;
    let customersChanged = false;
    let stockCount = 0;
    let createdProductCount = 0;
    let cariCount = 0;
    let createdCustomerCount = 0;
    let paymentCount = 0;

    const nowTs = Date.now();
    const updatedReceipts: EProducerReceipt[] = targetReceipts.map((receipt, rIdx) => {
      const nextReceipt: EProducerReceipt = {
        ...receipt,
        items: (receipt.items || []).map((it) => ({ ...it })),
        isPurchaseRecorded: true,
      };
      const whName = nextReceipt.warehouseName || opts.defaultWarehouse || warehouses[0]?.name || 'Merkez Depo';
      const whObj = warehouses.find((w) => w.name === whName || w.id === whName);
      const whId = whObj?.id || whName;

      // 1. Stock Entry (idempotent)
      if (opts.processStockEntry && !nextReceipt.isStockProcessed) {
        let receiptStockUpdated = false;
        nextReceipt.items = nextReceipt.items.map((item, iIdx) => {
          const qty = Number(item.quantity) || 0;
          if (qty <= 0 || !item.productName?.trim()) return item;

          let pIdx = item.productId
            ? workingProducts.findIndex((p) => String(p.id) === String(item.productId))
            : -1;

          if (pIdx < 0 && item.code) {
            const codeLow = item.code.trim().toLowerCase();
            pIdx = workingProducts.findIndex(
              (p) =>
                String(p.code || '').toLowerCase() === codeLow ||
                String((p as any).sku || '').toLowerCase() === codeLow ||
                String(p.barcode || '').toLowerCase() === codeLow
            );
          }

          if (pIdx < 0) {
            const nameNorm = item.productName.trim().toLocaleLowerCase('tr-TR');
            pIdx = workingProducts.findIndex(
              (p) => String(p.name || '').trim().toLocaleLowerCase('tr-TR') === nameNorm
            );
          }

          const mmEntryRecord = {
            id: `ENT-MM-${String(nextReceipt.id)}-${iIdx}`,
            invoiceId: String(nextReceipt.id),
            documentType: 'e-Müstahsil' as const,
            date: nextReceipt.date ? String(nextReceipt.date).slice(0, 10) : new Date().toISOString().slice(0, 10),
            processedAt: new Date().toISOString(),
            quantity: round2(qty),
            unit: item.unit || 'Kilogram',
            unitPrice: Number(item.unitPrice) || 0,
            supplierName: nextReceipt.producerName || '',
            warehouseName: whName,
          };

          if (pIdx >= 0) {
            const prod = workingProducts[pIdx];
            const wsList = Array.isArray(prod.warehouseStocks)
              ? prod.warehouseStocks.map((ws: any) => ({
                  ...ws,
                  stockEntries: Array.isArray(ws.stockEntries) ? [...ws.stockEntries] : [],
                }))
              : [];
            const wsIdx = wsList.findIndex(
              (ws: any) =>
                String(ws.warehouseId || '') === String(whId) ||
                String(ws.warehouseName || '') === whName
            );
            if (wsIdx >= 0) {
              const curWs: any = wsList[wsIdx];
              const prevQty = Number(curWs.stock ?? curWs.quantity ?? 0);
              const prevEntries = Array.isArray(curWs.stockEntries) ? [...curWs.stockEntries] : [];
              const alreadyLogged = prevEntries.some((e: any) => e.id === mmEntryRecord.id);
              wsList[wsIdx] = {
                ...curWs,
                warehouseId: curWs.warehouseId || whId,
                stock: round2(prevQty + qty),
                stockEntries: alreadyLogged ? prevEntries : [mmEntryRecord, ...prevEntries],
              };
            } else {
              wsList.push({ warehouseId: whId, stock: round2(qty), stockEntries: [mmEntryRecord] });
            }
            workingProducts[pIdx] = {
              ...prod,
              stock: round2((Number(prod.stock) || 0) + qty),
              purchasePrice: Number(item.unitPrice) > 0 ? Number(item.unitPrice) : prod.purchasePrice,
              warehouse: prod.warehouse || whName,
              warehouseStocks: wsList,
            };
            productsChanged = true;
            receiptStockUpdated = true;
            return { ...item, productId: String(prod.id) };
          } else if (opts.createMissingProducts) {
            const newProdId = `PRD-MM-${nowTs}-${rIdx}-${iIdx}`;
            const newCode = item.code?.trim() || `MM-${String(nowTs).slice(-4)}-${rIdx + 1}${iIdx + 1}`;
            const newProd: Product = {
              id: newProdId,
              code: newCode,
              name: item.productName.trim(),
              price: Number(item.unitPrice) || 0,
              purchasePrice: Number(item.unitPrice) || 0,
              stock: round2(qty),
              unit: item.unit || 'Kilogram',
              category: 'Müstahsil / Zirai Alım',
              warehouse: whName,
              warehouseStocks: [{ warehouseId: whId, stock: round2(qty), stockEntries: [mmEntryRecord] }],
              taxRate: 0,
              currency: nextReceipt.currency || 'TRY',
              status: 'Aktif',
            };
            workingProducts.unshift(newProd);
            productsChanged = true;
            receiptStockUpdated = true;
            createdProductCount++;
            return { ...item, productId: newProdId, code: newCode };
          }
          return item;
        });

        if (receiptStockUpdated) {
          nextReceipt.isStockProcessed = true;
          nextReceipt.warehouseName = whName;
          stockCount++;
        }
      }

      // 2. Producer Cari Entry (idempotent)
      const rate =
        nextReceipt.currency && nextReceipt.currency !== 'TRY' && Number(nextReceipt.exchangeRate) > 0
          ? Number(nextReceipt.exchangeRate)
          : 1;
      const tryNet = round2((Number(nextReceipt.netPayable) || 0) * rate);

      let resolvedCustomerId = nextReceipt.customerId;
      if (opts.processCariEntry && !nextReceipt.isCariProcessed && tryNet > 0) {
        let cIdx = resolvedCustomerId
          ? workingCustomers.findIndex((c) => String(c.id) === String(resolvedCustomerId))
          : -1;

        if (cIdx < 0 && nextReceipt.producerTaxNumber) {
          const cleanTax = nextReceipt.producerTaxNumber.replace(/\D/g, '');
          cIdx = workingCustomers.findIndex(
            (c) => String(c.taxNumber || (c as any).tcNumber || '').replace(/\D/g, '') === cleanTax
          );
        }

        if (cIdx < 0 && opts.autoCreateMissingProducerCari && nextReceipt.producerName?.trim()) {
          const newCustId = `CUST-MM-${nowTs}-${rIdx}`;
          const newCustomer: Customer = {
            id: newCustId,
            customerType: nextReceipt.producerTaxNumber?.length === 10 ? 'Tüzel' : 'Şahıs',
            name: nextReceipt.producerName.trim(),
            companyName: nextReceipt.producerName.trim(),
            email: nextReceipt.producerEmail || '',
            phone: nextReceipt.producerPhone || '',
            city: nextReceipt.producerCity || settings.city || '',
            district: nextReceipt.producerDistrict || '',
            address: nextReceipt.producerAddress || 'Merkez',
            taxOffice: nextReceipt.producerTaxOffice || '',
            taxNumber: nextReceipt.producerTaxNumber || '',
            type: 'Satıcı',
            balance: 0,
            status: 'Aktif',
            customerGroup: 'Müstahsil / Üretici',
          };
          workingCustomers.unshift(newCustomer);
          cIdx = 0;
          customersChanged = true;
          createdCustomerCount++;
        }

        if (cIdx >= 0) {
          const cust = workingCustomers[cIdx];
          resolvedCustomerId = String(cust.id);
          nextReceipt.customerId = resolvedCustomerId;
          const refLabel = nextReceipt.purchaseRefNo ? `${nextReceipt.purchaseRefNo} / ${nextReceipt.id}` : nextReceipt.id;
          newCustomerTxs.push({
            id: `MMTX-${nowTs}-${rIdx}`,
            customerId: resolvedCustomerId,
            type: 'Alacak',
            amount: tryNet,
            description: `Müstahsil Alışı (${refLabel}) — Brüt: ${formatMoney(nextReceipt.grossTotal, nextReceipt.currency)}, Kesinti: ${formatMoney(nextReceipt.deductionTotal, nextReceipt.currency)}`,
            date: nextReceipt.date,
          });
          workingCustomers[cIdx] = {
            ...cust,
            balance: round2((Number(cust.balance) || 0) - tryNet),
          };
          customersChanged = true;
          nextReceipt.isCariProcessed = true;
          cariCount++;
        }
      }

      // 3. Kasa / Bank Payment Entry for Nakit / Havale / EFT (idempotent)
      const payMethod = nextReceipt.paymentMethod || 'Cari Hesap';
      if (opts.processPaymentEntry && !nextReceipt.isPaymentProcessed && payMethod !== 'Cari Hesap' && tryNet > 0) {
        const accountId = nextReceipt.paymentAccountId || opts.defaultPaymentAccountId || 'KASA';
        const refLabel = nextReceipt.purchaseRefNo ? `${nextReceipt.purchaseRefNo} / ${nextReceipt.id}` : nextReceipt.id;
        newCashTxs.push({
          id: `MMCASH-${nowTs}-${rIdx}`,
          date: nextReceipt.date,
          type: 'Gider',
          accountId,
          category: 'Alış',
          amount: tryNet,
          description: `Müstahsil Alış Ödemesi (${payMethod}) — ${nextReceipt.producerName} (${refLabel})`,
          customerId: resolvedCustomerId,
        });
        // If Cari was also processed, offset producer's credit balance with immediate payment
        if (resolvedCustomerId && nextReceipt.isCariProcessed) {
          const cIdx = workingCustomers.findIndex((c) => String(c.id) === String(resolvedCustomerId));
          if (cIdx >= 0) {
            newCustomerTxs.push({
              id: `MMPAY-${nowTs}-${rIdx}`,
              customerId: resolvedCustomerId,
              type: 'Ödeme',
              amount: tryNet,
              description: `Müstahsil Alışı Peşin Ödeme (${payMethod} · ${refLabel})`,
              date: nextReceipt.date,
            });
            workingCustomers[cIdx] = {
              ...workingCustomers[cIdx],
              balance: round2((Number(workingCustomers[cIdx].balance) || 0) + tryNet),
            };
            customersChanged = true;
          }
        }
        nextReceipt.paymentAccountId = accountId;
        nextReceipt.isPaymentProcessed = true;
        paymentCount++;
      }

      return nextReceipt;
    });

    if (productsChanged) {
      store.setProducts(workingProducts);
    }
    if (customersChanged) {
      store.setCustomers(workingCustomers);
    }
    if (newCustomerTxs.length > 0) {
      store.setTransactions((prev) => [...newCustomerTxs, ...prev]);
    }
    if (newCashTxs.length > 0) {
      store.setCashTransactions((prev) => [...newCashTxs, ...prev]);
    }

    return {
      updatedReceipts,
      stockCount,
      createdProductCount,
      cariCount,
      createdCustomerCount,
      paymentCount,
    };
  };

  // Core helper: send a single receipt to KolayEntegrasyon / GİB
  const sendReceiptToGibRequest = async (
    receipt: EProducerReceipt
  ): Promise<{ success: boolean; finalReceipt?: EProducerReceipt; error?: string }> => {
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/send', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          receipt,
          selectedPrefix: selectedPrefix || settings.prefix_emustahsil || 'EMM',
          autoGenerateNumber: true,
          saveAsDraft: false,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        const errMsg =
          [data.error, data.explanation, data.cause].filter(Boolean).join(' — ') ||
          'e-Müstahsil gönderilemedi.';
        return { success: false, error: errMsg };
      }

      const finalId = String(data.documentID || receipt.id);
      const finalReceipt: EProducerReceipt = {
        ...receipt,
        id: finalId,
        uuid: String(data.documentUUID || receipt.uuid || ''),
        exchangeRate: Number(data.exchangeRate) || receipt.exchangeRate || 1,
        grossTotal: Number(data.grossTotal ?? receipt.grossTotal),
        gvStopajTotal: Number(data.gvStopajTotal ?? receipt.gvStopajTotal),
        sgkTotal: Number(data.sgkTotal ?? receipt.sgkTotal),
        borsaTotal: Number(data.borsaTotal ?? receipt.borsaTotal),
        meraTotal: Number(data.meraTotal ?? receipt.meraTotal),
        deductionTotal: Number(data.deductionTotal ?? receipt.deductionTotal),
        netPayable: Number(data.netPayable ?? receipt.netPayable),
        items:
          Array.isArray(data.computedLines) && data.computedLines.length > 0
            ? data.computedLines
            : receipt.items,
        status: 'Gönderildi',
        gibStatusCode: String(data.code || '000'),
        gibStatusDescription: String(data.explanation || 'e-Müstahsil Makbuzu başarıyla kesildi.'),
        xmlContent: data.xmlContent || receipt.xmlContent,
        updatedAt: new Date().toISOString(),
      };

      if (data.documentNoPrefix && data.documentNoPrefix !== settings.prefix_emustahsil) {
        store.setSettings((prev) => ({ ...prev, prefix_emustahsil: data.documentNoPrefix }));
      }

      return { success: true, finalReceipt };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Bağlantı hatası' };
    }
  };

  // Schematron XML Control
  const handleControlXml = async () => {
    const draft = buildReceiptFromForm();
    if (!draft) return;
    setControllingXml(true);
    setControlResult(null);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/control', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({ ...credsPayload(), receipt: draft }),
      });
      const data = await res.json();
      if (data.success) {
        setControlResult({ ok: true, message: data.explanation || 'Şematron kontrolü başarılı!' });
        toast.success('Şematron XML doğrulaması başarılı!');
      } else {
        setControlResult({
          ok: false,
          message: [data.explanation, data.cause, data.error].filter(Boolean).join(' — ') || 'Şematron doğrulama hatası.',
        });
        toast.error('Şematron kontrolünde hata bulundu.');
      }
    } catch (err: any) {
      setControlResult({ ok: false, message: err?.message || 'Bağlantı hatası' });
      toast.error('XML kontrol hatası: ' + (err?.message || 'Bağlantı hatası'));
    } finally {
      setControllingXml(false);
    }
  };

  // Save Müstahsil Purchase & Create Draft e-MM (ready to send directly or in bulk)
  const handleSaveDraft = () => {
    const draft = buildReceiptFromForm();
    if (!draft) return;

    const postingRes = executePurchasePostingsBatch([draft], {
      processStockEntry,
      createMissingProducts,
      defaultWarehouse: selectedWarehouse || warehouses[0]?.name || 'Merkez Depo',
      processCariEntry,
      autoCreateMissingProducerCari: autoCreateProducerCari,
      processPaymentEntry,
      defaultPaymentAccountId: paymentAccountId || 'KASA',
    });
    const postedDraft = postingRes.updatedReceipts[0];

    store.setEProducerReceipts((prev) => {
      const idx = prev.findIndex((r) => r.id === postedDraft.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...prev[idx], ...postedDraft, status: 'Taslak' };
        return next;
      }
      return [postedDraft, ...prev];
    });

    const summaryParts: string[] = [];
    if (postingRes.stockCount > 0) summaryParts.push('stok girişi işlendi');
    if (postingRes.cariCount > 0) summaryParts.push('cari işlendi');
    if (postingRes.paymentCount > 0) summaryParts.push('ödeme işlendi');

    toast.success(
      `Müstahsil alışı kaydedildi (${postedDraft.purchaseRefNo || postedDraft.id})${
        summaryParts.length > 0 ? ` · ${summaryParts.join(', ')}` : ''
      }. Artık tek tek veya toplu e-MM kesebilirsiniz.`
    );
    setShowFormModal(false);
  };

  // Save Müstahsil Purchase & Immediately Cut / Send e-MM to GİB
  const handleSendToGib = async () => {
    const draft = buildReceiptFromForm();
    if (!draft) return;
    setSending(true);
    setControlResult(null);
    try {
      const sendRes = await sendReceiptToGibRequest(draft);
      if (!sendRes.success || !sendRes.finalReceipt) {
        const errMsg = sendRes.error || 'e-Müstahsil gönderilemedi.';
        setControlResult({ ok: false, message: errMsg });
        toast.error(errMsg);
        return;
      }

      const postingRes = executePurchasePostingsBatch([sendRes.finalReceipt], {
        processStockEntry,
        createMissingProducts,
        defaultWarehouse: selectedWarehouse || warehouses[0]?.name || 'Merkez Depo',
        processCariEntry,
        autoCreateMissingProducerCari: autoCreateProducerCari,
        processPaymentEntry,
        defaultPaymentAccountId: paymentAccountId || 'KASA',
      });
      const finalReceipt = postingRes.updatedReceipts[0];

      store.setEProducerReceipts((prev) => {
        const filtered = prev.filter((r) => r.id !== editingReceiptId && r.id !== finalReceipt.id);
        return [finalReceipt, ...filtered];
      });
      setSelectedReceiptIds((prev) => prev.filter((id) => id !== editingReceiptId && id !== finalReceipt.id));

      toast.success(`Müstahsil alışı tamamlandı ve e-MM GİB'e kesildi! Belge No: ${finalReceipt.id}`);
      setShowFormModal(false);
    } finally {
      setSending(false);
    }
  };

  // Direct single-click e-MM cut from table row
  const handleDirectSendReceipt = async (receipt: EProducerReceipt) => {
    if (singleSendingId || bulkSendState?.isRunning) return;
    setSingleSendingId(receipt.id);
    try {
      const res = await sendReceiptToGibRequest(receipt);
      if (!res.success || !res.finalReceipt) {
        const errMsg = res.error || 'e-Müstahsil gönderilemedi.';
        store.setEProducerReceipts((prev) =>
          prev.map((r) =>
            r.id === receipt.id
              ? {
                  ...r,
                  status: 'Hatalı',
                  gibStatusDescription: errMsg,
                  updatedAt: new Date().toISOString(),
                }
              : r
          )
        );
        toast.error(`${receipt.producerName}: ${errMsg}`);
        return;
      }

      const finalReceipt = res.finalReceipt;
      store.setEProducerReceipts((prev) => {
        const filtered = prev.filter((r) => r.id !== receipt.id && r.id !== finalReceipt.id);
        return [finalReceipt, ...filtered];
      });
      setSelectedReceiptIds((prev) => prev.filter((id) => id !== receipt.id && id !== finalReceipt.id));
      toast.success(`e-MM başarıyla kesildi! Belge No: ${finalReceipt.id}`);
    } finally {
      setSingleSendingId(null);
    }
  };

  // Sequential Bulk Send Runner (prevents GİB sequence collisions)
  const runBulkSendReceipts = async (queue: EProducerReceipt[]) => {
    if (queue.length === 0) {
      toast.error('Toplu gönderim için seçili taslak/hatalı kayıt yok.');
      return;
    }

    setBulkSendState({
      isOpen: true,
      isRunning: true,
      items: queue.map((r) => ({
        receiptId: r.id,
        producerName: r.producerName,
        purchaseRefNo: r.purchaseRefNo,
        netPayable: Number(r.netPayable) || 0,
        currency: r.currency || 'TRY',
        status: 'pending',
      })),
    });

    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < queue.length; i++) {
      const target = queue[i];
      setBulkSendState((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it, idx) =>
                idx === i ? { ...it, status: 'sending', message: 'GİB\'e gönderiliyor...' } : it
              ),
            }
          : prev
      );

      const res = await sendReceiptToGibRequest(target);
      if (res.success && res.finalReceipt) {
        successCount++;
        const finalRec = res.finalReceipt;
        store.setEProducerReceipts((prev) => {
          const filtered = prev.filter((r) => r.id !== target.id && r.id !== finalRec.id);
          return [finalRec, ...filtered];
        });
        setSelectedReceiptIds((prev) => prev.filter((id) => id !== target.id && id !== finalRec.id));
        setBulkSendState((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((it, idx) =>
                  idx === i
                    ? {
                        ...it,
                        status: 'success',
                        documentID: finalRec.id,
                        uuid: finalRec.uuid,
                        message: finalRec.gibStatusDescription || 'Başarıyla kesildi',
                      }
                    : it
                ),
              }
            : prev
        );
      } else {
        errorCount++;
        const errMsg = res.error || 'Gönderim başarısız';
        store.setEProducerReceipts((prev) =>
          prev.map((r) =>
            r.id === target.id
              ? {
                  ...r,
                  status: 'Hatalı',
                  gibStatusDescription: errMsg,
                  updatedAt: new Date().toISOString(),
                }
              : r
          )
        );
        setBulkSendState((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((it, idx) =>
                  idx === i ? { ...it, status: 'error', message: errMsg } : it
                ),
              }
            : prev
        );
      }
    }

    setBulkSendState((prev) => (prev ? { ...prev, isRunning: false } : prev));
    if (errorCount === 0) {
      toast.success(`${successCount} adet e-Müstahsil Makbuzu toplu olarak GİB'e kesildi!`);
    } else {
      toast(`${successCount} başarılı, ${errorCount} hatalı gönderim.`, { icon: '⚠️' });
    }
  };

  const handleRetryFailedBulk = () => {
    if (!bulkSendState || bulkSendState.isRunning) return;
    const failedIds = new Set(
      bulkSendState.items.filter((it) => it.status === 'error').map((it) => it.receiptId)
    );
    const failedReceipts = (store.eProducerReceipts || []).filter((r) => failedIds.has(r.id));
    if (failedReceipts.length === 0) return;
    void runBulkSendReceipts(failedReceipts);
  };

  const handleBulkDeleteSelected = () => {
    const deleteIds = new Set(selectedSendableReceipts.map((r) => r.id));
    if (deleteIds.size === 0) {
      setShowBulkDeleteConfirm(false);
      return;
    }
    store.setEProducerReceipts((prev) => prev.filter((r) => !deleteIds.has(r.id)));
    setSelectedReceiptIds([]);
    setShowBulkDeleteConfirm(false);
    toast.success(`${deleteIds.size} adet taslak/hatalı kayıt silindi.`);
  };

  // Excel Import Handler
  const handleExcelImportConfirm = (
    importedReceipts: EProducerReceipt[],
    importOpts: EMustahsilExcelImportOptions,
    sendImmediately: boolean
  ) => {
    if (importedReceipts.length === 0) return;
    const postingRes = executePurchasePostingsBatch(importedReceipts, importOpts);
    const posted = postingRes.updatedReceipts;

    store.setEProducerReceipts((prev) => [...posted, ...prev]);

    const detailParts: string[] = [];
    if (postingRes.stockCount > 0) detailParts.push(`${postingRes.stockCount} stok girişi`);
    if (postingRes.createdProductCount > 0) detailParts.push(`${postingRes.createdProductCount} yeni stok kartı`);
    if (postingRes.cariCount > 0) detailParts.push(`${postingRes.cariCount} cari hareket`);
    if (postingRes.createdCustomerCount > 0) detailParts.push(`${postingRes.createdCustomerCount} yeni üretici carisi`);
    if (postingRes.paymentCount > 0) detailParts.push(`${postingRes.paymentCount} kasa/banka ödemesi`);

    toast.success(
      `${posted.length} müstahsil alışı Excel'den aktarıldı${
        detailParts.length > 0 ? ` (${detailParts.join(', ')})` : ''
      }.`
    );

    if (sendImmediately) {
      void runBulkSendReceipts(posted);
    } else {
      setStatusFilter('Taslak');
      setSelectedReceiptIds(posted.map((r) => r.id));
    }
  };

  // Cancel e-MM via cancelMM
  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (!cancelTarget.uuid) {
      toast.error('İptal için makbuzun ETTN (UUID) bilgisi gereklidir.');
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/cancel', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          uuid: cancelTarget.uuid,
          cancelReason: cancelReason.trim() || 'Müşteri / Üretici talebi ile iptal',
          cancelDate,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || data.explanation || 'İptal işlemi başarısız.');
        return;
      }
      store.setEProducerReceipts((prev) =>
        prev.map((r) =>
          r.id === cancelTarget.id
            ? {
                ...r,
                status: 'İptal Edildi',
                cancelReason: cancelReason.trim(),
                gibStatusDescription: data.explanation || 'İptal edildi',
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      );
      toast.success(`Makbuz (${cancelTarget.id}) başarıyla iptal edildi.`);
      setCancelTarget(null);
    } catch (err: any) {
      toast.error('İptal hatası: ' + (err?.message || 'Bağlantı hatası'));
    } finally {
      setCancelling(false);
    }
  };

  // Delete local draft
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    store.setEProducerReceipts((prev) => prev.filter((r) => r.id !== deleteTarget.id));
    toast.success(`Taslak silindi (${deleteTarget.id}).`);
    setDeleteTarget(null);
  };

  const renderStatusBadge = (r: EProducerReceipt) => {
    const s = r.status || 'Taslak';
    if (s === 'Onaylandı' || s === 'İmzalandı') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {s}
        </span>
      );
    }
    if (s === 'Gönderildi') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
          <Send className="w-3.5 h-3.5" />
          Gönderildi
        </span>
      );
    }
    if (s === 'İptal Edildi') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
          <Ban className="w-3.5 h-3.5" />
          İptal Edildi
        </span>
      );
    }
    if (s === 'Hatalı') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
          <AlertTriangle className="w-3.5 h-3.5" />
          Hatalı
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
        <Clock className="w-3.5 h-3.5" />
        Taslak
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <Sprout className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">E-Müstahsil Makbuzu (e-MM)</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Deftere tabi olmayan çiftçi ve üreticilerden yapılan zirai/hayvansal alımlar için GİB UBL-TR 1.2 tam entegrasyonu
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs text-slate-700 focus:outline-none"
            />
            <span className="text-slate-400 text-xs">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs text-slate-700 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handlePortalSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Çekiliyor...' : 'Portaldan Çek'}
          </button>

          <button
            type="button"
            onClick={handleStatusRefresh}
            disabled={checkingStatus}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-pulse' : ''}`} />
            Durum Sorgula
          </button>

          <button
            type="button"
            onClick={() => handleFetchPrefixes(false)}
            disabled={loadingPrefixes}
            title={(() => {
              const activeOpt = prefixOptions.find((p) => p.prefix === selectedPrefix);
              return activeOpt?.lastDocumentId
                ? `Son Kesilen: ${activeOpt.lastDocumentId}${activeOpt.nextSequence ? ` · Sıradaki: #${activeOpt.nextSequence}` : ''}`
                : 'e-MM seri numaralarını webservisten çek';
            })()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70 disabled:opacity-50"
          >
            <Hash className={`w-3.5 h-3.5 ${loadingPrefixes ? 'animate-spin' : ''}`} />
            {loadingPrefixes
              ? 'Seri Çekiliyor...'
              : (() => {
                  const activeOpt = prefixOptions.find((p) => p.prefix === selectedPrefix);
                  return `Seri: ${selectedPrefix || 'EMM'}${activeOpt?.nextSequence ? ` (#${activeOpt.nextSequence})` : ''}`;
                })()}
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Dışa Aktar
          </button>

          <button
            type="button"
            onClick={() => setShowExcelImportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
          >
            <Upload className="w-3.5 h-3.5" />
            Excel ile Aktar
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
          >
            <ShoppingBag className="w-4 h-4" />
            Müstahsil Alışı / e-MM Kes
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Toplam Makbuz</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{kpi.totalCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {kpi.activeCount} aktif · {kpi.cancelledCount} iptal
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Brüt Alım Tutarı (TL)</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{formatMoney(kpi.grossTotal, 'TRY')}</div>
          <div className="text-[11px] text-slate-500 mt-1">İptal edilmeyen aktif makbuzlar</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Toplam Yasal Kesintiler</div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{formatMoney(kpi.deductionTotal, 'TRY')}</div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">
            GV: {formatMoney(kpi.gvTotal)} · SGK: {formatMoney(kpi.sgkTotal)} · Borsa/Mera: {formatMoney(kpi.borsaTotal + kpi.meraTotal)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Net Ödenecek Tutar</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{formatMoney(kpi.netTotal, 'TRY')}</div>
          <div className="text-[11px] text-slate-500 mt-1">Kesintiler sonrası üretici hakedişi</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Taslak', 'Gönderildi', 'Onaylandı', 'İptal Edildi'] as const).map((tab) => {
              const active = statusFilter === tab;
              const label = tab === 'ALL' ? 'Tümü' : tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sendableFilteredReceipts.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllSendable}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              >
                {allSendableSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                {allSendableSelected
                  ? 'Taslak Seçimini Kaldır'
                  : `Tüm Taslakları Seç (${sendableFilteredReceipts.length})`}
              </button>
            )}
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Fiş/Makbuz no, üretici adı, TCKN veya ürün ara..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Bulk Selection Action Bar */}
        {selectedSendableReceipts.length > 0 && (
          <div className="px-4 py-2.5 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-emerald-900">
              <CheckSquare className="w-4 h-4 text-emerald-700" />
              <span>
                <strong>{selectedSendableReceipts.length}</strong> adet gönderime hazır Müstahsil Alışı / Taslak seçildi ·
                Toplam Net Ödenecek: <strong>{formatMoney(selectedNetTotal, 'TRY')}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedReceiptIds([])}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                Seçimi Temizle
              </button>
              <button
                type="button"
                onClick={() => setShowBulkDeleteConfirm(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Seçilenleri Sil
              </button>
              <button
                type="button"
                disabled={Boolean(bulkSendState?.isRunning)}
                onClick={() => void runBulkSendReceipts(selectedSendableReceipts)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Seçilenleri Toplu E-MM Gönder ({selectedSendableReceipts.length})
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    disabled={sendableFilteredReceipts.length === 0}
                    checked={allSendableSelected}
                    onChange={toggleSelectAllSendable}
                    title="Gönderilebilir tüm taslakları seç"
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-30"
                  />
                </th>
                <th className="py-3 px-4">Makbuz / Alış No</th>
                <th className="py-3 px-4">Müstahsil (Üretici)</th>
                <th className="py-3 px-4">Alınan Ürünler &amp; ERP</th>
                <th className="py-3 px-4 text-right">Brüt Tutar</th>
                <th className="py-3 px-4 text-right">Kesintiler</th>
                <th className="py-3 px-4 text-right">Net Ödenecek</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-slate-500">
                    <Sprout className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-medium text-slate-700">Kayıtlı Müstahsil Alışı / e-Müstahsil Makbuzu bulunamadı</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Yeni alış yapmak için &quot;Müstahsil Alışı / e-MM Kes&quot; butonunu kullanın, Excel ile toplu içeri aktarın veya portaldan çekin.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => {
                  const cur = r.currency || 'TRY';
                  const itemsSummary = (r.items || []).map((i) => i.productName).filter(Boolean);
                  const isDraftOrError = r.status === 'Taslak' || r.status === 'Hatalı';
                  const isSelected = selectedReceiptIds.includes(r.id);
                  const isRowSending = singleSendingId === r.id;
                  const canCancel = r.status !== 'Taslak' && r.status !== 'İptal Edildi' && Boolean(r.uuid);
                  return (
                    <tr
                      key={r.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3 px-3 align-top text-center">
                        {isDraftOrError ? (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectReceipt(r.id)}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 mt-0.5"
                          />
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900 font-mono text-xs">{r.id}</div>
                        {r.purchaseRefNo && (
                          <div className="text-[10px] text-indigo-700 font-mono font-medium mt-0.5">
                            Alış: {r.purchaseRefNo}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatDateTR(r.date)}
                          {r.deliveryDate && r.deliveryDate !== r.date ? ` · Teslim: ${formatDateTR(r.deliveryDate)}` : ''}
                        </div>
                        {r.uuid && (
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate max-w-[155px]" title={r.uuid}>
                            ETTN: {r.uuid}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-900">{r.producerName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{r.producerTaxNumber || '-'}</div>
                        {(r.producerDistrict || r.producerCity) && (
                          <div className="text-[11px] text-slate-400">
                            {[r.producerDistrict, r.producerCity].filter(Boolean).join(' / ')}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top max-w-[240px]">
                        {itemsSummary.length > 0 ? (
                          <div>
                            <div className="text-slate-800 truncate" title={itemsSummary.join(', ')}>
                              {itemsSummary.slice(0, 2).join(', ')}
                              {itemsSummary.length > 2 ? ` +${itemsSummary.length - 2}` : ''}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {r.items.length} kalem · {r.sendingType === 'KAGIT' ? 'Kağıt' : 'Elektronik'}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {r.isStockProcessed && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-medium">
                                  Stok ✓{r.warehouseName ? ` (${r.warehouseName})` : ''}
                                </span>
                              )}
                              {r.isCariProcessed && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/70 text-[10px] font-medium">
                                  Cari ✓
                                </span>
                              )}
                              {r.isPaymentProcessed && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200/70 text-[10px] font-medium">
                                  {r.paymentMethod || 'Ödendi'} ✓
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">XML detayı için önizleyin</span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right font-medium text-slate-800 whitespace-nowrap">
                        {formatMoney(r.grossTotal, cur)}
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="font-medium text-amber-700">-{formatMoney(r.deductionTotal, cur)}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 space-x-1">
                          {r.gvStopajTotal > 0 && <span>GV:{r.gvStopajTotal.toFixed(2)}</span>}
                          {r.sgkTotal > 0 && <span>SGK:{r.sgkTotal.toFixed(2)}</span>}
                          {r.borsaTotal > 0 && <span>Borsa:{r.borsaTotal.toFixed(2)}</span>}
                          {r.meraTotal > 0 && <span>Mera:{r.meraTotal.toFixed(2)}</span>}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-right font-bold text-emerald-700 whitespace-nowrap">
                        {formatMoney(r.netPayable, cur)}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div>{renderStatusBadge(r)}</div>
                        {r.gibStatusDescription && (
                          <div className="text-[10px] text-slate-400 mt-0.5 max-w-[160px] truncate" title={r.gibStatusDescription}>
                            {r.gibStatusDescription}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isDraftOrError && (
                            <button
                              type="button"
                              onClick={() => void handleDirectSendReceipt(r)}
                              disabled={isRowSending || Boolean(bulkSendState?.isRunning)}
                              title="Alış kaydı için e-Müstahsil Makbuzunu hemen GİB'e kes"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {isRowSending ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              {isRowSending ? 'Kesiliyor...' : 'E-MM Kes'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenPreview(r)}
                            title="Önizle & Yazdır"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <FileText className="w-4 h-4" />
                          </button>

                          {isDraftOrError && (
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              title="Düzenle & GİB'e Gönder"
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {r.status !== 'Taslak' && (
                            <button
                              type="button"
                              onClick={() => handleDownloadDocument(r, 'PDF')}
                              disabled={downloadingId === `${r.id}_PDF`}
                              title="Resmi PDF İndir"
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 disabled:opacity-40"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDownloadDocument(r, 'XML')}
                            disabled={downloadingId === `${r.id}_XML`}
                            title="UBL-TR XML İndir"
                            className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 disabled:opacity-40"
                          >
                            <FileCode2 className="w-4 h-4" />
                          </button>

                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(r);
                                setCancelReason('Üretici talebi / hatalı belge düzenlenmesi');
                                setCancelDate(todayISO());
                              }}
                              title="Makbuzu İptal Et (cancelMM)"
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}

                          {isDraftOrError && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Taslağı Sil"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE / EDIT MODAL */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingReceiptId
                      ? `Müstahsil Alışı & e-MM Düzenle (${editingReceiptId})`
                      : 'Yeni Müstahsil Alışı & e-Müstahsil Makbuzu'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Stok, cari ve ödeme kaydıyla birlikte alış işlemini tamamlayın; anında e-MM kesin veya taslak olarak kaydedip toplu gönderin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Top 2 Columns: Producer Info + Document Metadata */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Producer Info (7 cols) */}
                <div className="lg:col-span-7 bg-slate-50/60 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                      <User className="w-4 h-4 text-emerald-600" />
                      Müstahsil (Üretici / Çiftçi) Bilgileri
                    </div>
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => handleSelectCustomer(e.target.value)}
                      className="text-xs border border-slate-200 rounded-lg px-2.5 py-1 bg-white text-slate-700 max-w-[230px]"
                    >
                      <option value="">Kayıtlı Cariden Seç (Opsiyonel)</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || c.companyName} {c.taxNumber || c.tcNumber ? `(${c.taxNumber || c.tcNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Adı Soyadı *</label>
                      <input
                        type="text"
                        value={producerName}
                        onChange={(e) => setProducerName(e.target.value)}
                        placeholder="Örn: Ahmet Yılmaz"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        TC Kimlik No (11 Hane) *
                        {producerTaxNumber.replace(/\D/g, '').length === 11 && (
                          <span className="ml-1.5 text-emerald-600 font-semibold">✓ Geçerli</span>
                        )}
                      </label>
                      <input
                        type="text"
                        maxLength={11}
                        value={producerTaxNumber}
                        onChange={(e) => setProducerTaxNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="11 haneli TCKN"
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Adres</label>
                      <input
                        type="text"
                        value={producerAddress}
                        onChange={(e) => setProducerAddress(e.target.value)}
                        placeholder="Köy / Mahalle, Cadde, Sokak, No"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">İl</label>
                      <input
                        type="text"
                        value={producerCity}
                        onChange={(e) => setProducerCity(e.target.value)}
                        placeholder="Örn: Konya"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">İlçe</label>
                        <input
                          type="text"
                          value={producerDistrict}
                          onChange={(e) => setProducerDistrict(e.target.value)}
                          placeholder="Merkez"
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Posta Kodu</label>
                        <input
                          type="text"
                          maxLength={5}
                          value={producerPostalZone}
                          onChange={(e) => setProducerPostalZone(e.target.value.replace(/\D/g, ''))}
                          placeholder="34000"
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Telefon</label>
                      <input
                        type="text"
                        value={producerPhone}
                        onChange={(e) => setProducerPhone(e.target.value)}
                        placeholder="05XX XXX XX XX"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">E-Posta</label>
                      <input
                        type="email"
                        value={producerEmail}
                        onChange={(e) => setProducerEmail(e.target.value)}
                        placeholder="opsiyonel@ornek.com"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Document Metadata (5 cols) */}
                <div className="lg:col-span-5 bg-slate-50/60 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                      <FileText className="w-4 h-4 text-emerald-600" />
                      Makbuz Ayarları
                    </div>
                    <button
                      type="button"
                      onClick={() => handleFetchPrefixes(false)}
                      disabled={loadingPrefixes}
                      className="text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingPrefixes ? 'animate-spin' : ''}`} />
                      Seri Yenile
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Makbuz Serisi (Webservis)</label>
                      {prefixOptions.length > 0 ? (
                        <select
                          value={selectedPrefix}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setSelectedPrefix(nextVal);
                            const matched = prefixOptions.find((p) => p.prefix === nextVal);
                            store.setSettings((prev) => ({
                              ...prev,
                              prefix_emustahsil: nextVal,
                              ...(matched?.nextSequence ? { next_emustahsil_id: matched.nextSequence } : {}),
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        >
                          {selectedPrefix && !prefixOptions.some((o) => o.prefix === selectedPrefix) && (
                            <option value={selectedPrefix}>{selectedPrefix}</option>
                          )}
                          {prefixOptions.map((opt) => (
                            <option key={opt.prefix} value={opt.prefix}>
                              {opt.prefix}
                              {opt.lastDocumentId
                                ? ` (Son: ${opt.lastDocumentId})`
                                : opt.nextSequence
                                  ? ` (Sıra: #${opt.nextSequence})`
                                  : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          maxLength={3}
                          value={selectedPrefix}
                          onChange={(e) => setSelectedPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          placeholder="EMM"
                          className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                        />
                      )}
                      {(() => {
                        const activeOpt = prefixOptions.find((p) => p.prefix === selectedPrefix);
                        if (!activeOpt) return null;
                        return (
                          <div className="text-[10px] text-emerald-700 font-mono mt-1 truncate">
                            {activeOpt.nextDocumentId
                              ? `Sıradaki No: ${activeOpt.nextDocumentId}`
                              : activeOpt.lastDocumentId
                                ? `Son No: ${activeOpt.lastDocumentId}`
                                : 'Webservisten doğrulandı'}
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Gönderim Şekli</label>
                      <select
                        value={sendingType}
                        onChange={(e) => setSendingType(e.target.value === 'KAGIT' ? 'KAGIT' : 'ELEKTRONIK')}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ELEKTRONIK">Elektronik (ELEKTRONIK)</option>
                        <option value="KAGIT">Kağıt (KAGIT)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Düzenleme Tarihi</label>
                      <input
                        type="date"
                        value={issueDate}
                        onChange={(e) => setIssueDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Mal Teslim Tarihi *</label>
                      <input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Para Birimi</label>
                      <select
                        value={currency}
                        onChange={(e) => handleCurrencyChange(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="TRY">TRY (₺)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Döviz Kuru {fetchingRate && '(TCMB...)'}
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        disabled={currency === 'TRY'}
                        value={exchangeRate}
                        onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Belge Notu</label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Teslimat, borsa tescil veya ödeme açıklaması..."
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Statutory Stopaj Presets */}
              <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <Percent className="w-4 h-4 text-emerald-600" />
                  Hızlı Yasal Stopaj Şablonları (GVK Md. 94):
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {STOPAJ_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyStopajPreset(p.gv, p.borsa, p.mera)}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100/70 transition-colors"
                      title={p.desc}
                    >
                      {p.label} <span className="text-emerald-600">({p.desc})</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={toggleSgkAllLines}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors ${
                      lines.some((l) => Number(l.sgkRate) > 0)
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                    }`}
                  >
                    SGK / Bağ-Kur (%2) {lines.some((l) => Number(l.sgkRate) > 0) ? 'Aktif' : 'Ekle'}
                  </button>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-slate-200 rounded-xl overflow-visible">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between rounded-t-xl">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                    <Package className="w-4 h-4 text-emerald-600" />
                    Alınan Mal / Ürün Kalemleri
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const last = lines[lines.length - 1];
                      setLines((prev) => [
                        ...prev,
                        createEmptyLine(
                          last
                            ? {
                                gv: Number(last.gvStopajRate) || 0,
                                sgk: Number(last.sgkRate) || 0,
                                borsa: Number(last.borsaRate) || 0,
                                mera: Number(last.meraRate) || 0,
                              }
                            : undefined
                        ),
                      ]);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Satır Ekle
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600">
                        <th className="py-2 px-2.5 min-w-[220px]">Mal / Ürün Adı (Stok veya Manuel)</th>
                        <th className="py-2 px-2 w-32">Birim (GİB UBL)</th>
                        <th className="py-2 px-2 w-20 text-right">Miktar</th>
                        <th className="py-2 px-2 w-24 text-right">Birim Fiyat</th>
                        <th className="py-2 px-2 w-16 text-right" title="0003 Gelir Vergisi Stopajı">GV %</th>
                        <th className="py-2 px-2 w-16 text-right" title="SGK_PRIM Bağ-Kur Prim Kesintisi">SGK %</th>
                        <th className="py-2 px-2 w-16 text-right" title="8001 Borsa Tescil Ücreti">Borsa %</th>
                        <th className="py-2 px-2 w-16 text-right" title="9040 Mera Fonu">Mera %</th>
                        <th className="py-2 px-2 w-24 text-right">Brüt</th>
                        <th className="py-2 px-2 w-24 text-right">Net</th>
                        <th className="py-2 px-2 w-9"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line) => {
                        const calc = computeLine(line);
                        const q = (line.productName || '').trim().toLowerCase();
                        const matchedProducts =
                          activeProductDropdownKey === line._key
                            ? products
                                .filter((p) => {
                                  if (!q) return true;
                                  return (
                                    String(p.name || '').toLowerCase().includes(q) ||
                                    String(p.sku || '').toLowerCase().includes(q) ||
                                    String(p.barcode || '').toLowerCase().includes(q)
                                  );
                                })
                                .slice(0, 8)
                            : [];

                        return (
                          <tr key={line._key} className="align-top">
                            <td className="p-2 relative">
                              <input
                                type="text"
                                value={line.productName}
                                onFocus={() => setActiveProductDropdownKey(line._key)}
                                onBlur={() => setTimeout(() => setActiveProductDropdownKey((cur) => (cur === line._key ? null : cur)), 180)}
                                onChange={(e) =>
                                  updateLine(line._key, {
                                    productName: e.target.value,
                                    productId: '',
                                  })
                                }
                                placeholder="Stoktan ara veya ürün adı yaz (Örn: Buğday, Çiğ Süt)..."
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                              />
                              {matchedProducts.length > 0 && (
                                <div className="absolute z-30 left-2 right-2 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                                  {matchedProducts.map((p) => (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        selectStockForLine(line._key, p);
                                      }}
                                      className="w-full text-left px-3 py-1.5 hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs border-b border-slate-100 last:border-0"
                                    >
                                      <span className="font-medium text-slate-800 truncate">{p.name}</span>
                                      <span className="text-[11px] text-slate-500 shrink-0">
                                        {Number(p.purchasePrice || p.price || 0).toLocaleString('tr-TR')} ₺ · Stok: {p.stock}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>

                            <td className="p-2">
                              <select
                                value={line.unitCode || resolveGibUnitCode(line.unit)}
                                onChange={(e) => {
                                  const def = getGibUnitDef(e.target.value);
                                  updateLine(line._key, { unitCode: def.code, unit: def.name });
                                }}
                                className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                {groupedUnits.map(([cat, list]) => (
                                  <optgroup key={cat} label={cat}>
                                    {list.map((u) => (
                                      <option key={u.code} value={u.code}>
                                        {u.label}
                                      </option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={line.quantity}
                                onChange={(e) => updateLine(line._key, { quantity: Number(e.target.value) })}
                                className="w-full px-2 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={line.unitPrice}
                                onChange={(e) => updateLine(line._key, { unitPrice: Number(e.target.value) })}
                                className="w-full px-2 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={100}
                                value={line.gvStopajRate}
                                onChange={(e) => updateLine(line._key, { gvStopajRate: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={100}
                                value={line.sgkRate}
                                onChange={(e) => updateLine(line._key, { sgkRate: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="0.05"
                                min={0}
                                max={100}
                                value={line.borsaRate}
                                onChange={(e) => updateLine(line._key, { borsaRate: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                step="0.05"
                                min={0}
                                max={100}
                                value={line.meraRate}
                                onChange={(e) => updateLine(line._key, { meraRate: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 text-xs text-right font-mono border border-slate-300 rounded-lg"
                              />
                            </td>

                            <td className="p-2 text-right font-mono text-slate-700 pt-3 whitespace-nowrap">
                              {formatMoney(calc.grossAmount || 0, currency)}
                            </td>

                            <td className="p-2 text-right font-mono font-semibold text-emerald-700 pt-3 whitespace-nowrap">
                              {formatMoney(calc.netAmount || 0, currency)}
                            </td>

                            <td className="p-2 pt-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => removeLine(line._key)}
                                disabled={lines.length <= 1}
                                className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                                title="Satırı Sil"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bottom 2 Columns: ERP Posting Options + Totals Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 space-y-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-emerald-600" />
                        Alış, Stok, Cari &amp; Ödeme İşlemi
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">Alış Fiş No:</span>
                        <input
                          type="text"
                          value={purchaseRefNo}
                          onChange={(e) => setPurchaseRefNo(e.target.value)}
                          placeholder="MAL-2026-0001"
                          className="w-32 px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    {/* Stock Entry */}
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          disabled={Boolean(editingReceiptMeta.isStockProcessed)}
                          checked={editingReceiptMeta.isStockProcessed ? true : processStockEntry}
                          onChange={(e) => setProcessStockEntry(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
                        />
                        <span>
                          Alınan ürünleri hedef depoya stok girişi olarak işle
                          {editingReceiptMeta.isStockProcessed && (
                            <span className="ml-1.5 text-emerald-700 font-semibold">(İşlendi ✓)</span>
                          )}
                        </span>
                      </label>
                      {processStockEntry && !editingReceiptMeta.isStockProcessed && (
                        <div className="pl-6 flex flex-wrap items-center gap-2">
                          <select
                            value={selectedWarehouse}
                            onChange={(e) => setSelectedWarehouse(e.target.value)}
                            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                          >
                            {warehouses.length > 0 ? (
                              warehouses.map((w: any) => (
                                <option key={w.id || w.name} value={w.name}>
                                  {w.name}
                                </option>
                              ))
                            ) : (
                              <option value="Merkez Depo">Merkez Depo</option>
                            )}
                          </select>
                          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={createMissingProducts}
                              onChange={(e) => setCreateMissingProducts(e.target.checked)}
                              className="rounded border-slate-300 text-emerald-600"
                            />
                            <span>Stokta olmayan ürünlere yeni kart aç</span>
                          </label>
                        </div>
                      )}
                    </div>

                    {/* Cari Entry */}
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          disabled={Boolean(editingReceiptMeta.isCariProcessed)}
                          checked={editingReceiptMeta.isCariProcessed ? true : processCariEntry}
                          onChange={(e) => setProcessCariEntry(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-50"
                        />
                        <span>
                          Net tutarı üretici cari hesabına alacak (müstahsil alışı) olarak işle
                          {editingReceiptMeta.isCariProcessed && (
                            <span className="ml-1.5 text-emerald-700 font-semibold">(İşlendi ✓)</span>
                          )}
                        </span>
                      </label>
                      {processCariEntry && !editingReceiptMeta.isCariProcessed && !selectedCustomerId && (
                        <label className="pl-6 flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoCreateProducerCari}
                            onChange={(e) => setAutoCreateProducerCari(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>Cari seçilmediyse TCKN ile eşleştir veya otomatik Müstahsil Carisi aç</span>
                        </label>
                      )}
                    </div>

                    {/* Payment Method */}
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1 flex items-center gap-1">
                            <Wallet className="w-3 h-3 text-emerald-600" />
                            Ödeme Yöntemi
                          </label>
                          <select
                            value={paymentMethod}
                            disabled={Boolean(editingReceiptMeta.isPaymentProcessed)}
                            onChange={(e) =>
                              setPaymentMethod(e.target.value as 'Cari Hesap' | 'Nakit' | 'Havale / EFT')
                            }
                            className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white disabled:bg-slate-100"
                          >
                            <option value="Cari Hesap">Cari Hesap (Vadeli / Açık Hesap)</option>
                            <option value="Nakit">Nakit (Kasadan Peşin Ödeme)</option>
                            <option value="Havale / EFT">Havale / EFT (Bankadan Ödeme)</option>
                          </select>
                        </div>

                        {paymentMethod !== 'Cari Hesap' && (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Ödeme Hesabı {editingReceiptMeta.isPaymentProcessed && '(İşlendi ✓)'}
                            </label>
                            <select
                              value={paymentAccountId}
                              disabled={Boolean(editingReceiptMeta.isPaymentProcessed)}
                              onChange={(e) => setPaymentAccountId(e.target.value)}
                              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white disabled:bg-slate-100"
                            >
                              <option value="KASA">Merkez Kasa (Nakit)</option>
                              {bankAccounts.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.bankName} ({b.accountName || b.iban || b.currency})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                      {paymentMethod !== 'Cari Hesap' && !editingReceiptMeta.isPaymentProcessed && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={processPaymentEntry}
                            onChange={(e) => setProcessPaymentEntry(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>Ödemeyi Kasa / Banka hareketlerine gider olarak kaydet</span>
                        </label>
                      )}
                    </div>
                  </div>

                  {controlResult && (
                    <div
                      className={`rounded-xl p-3 border text-xs flex items-start gap-2 ${
                        controlResult.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {controlResult.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-semibold">
                          {controlResult.ok ? 'Şematron / XML Doğrulaması Başarılı' : 'Doğrulama / Gönderim Uyarısı'}
                        </div>
                        <div className="mt-0.5">{controlResult.message}</div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Totals Card */}
                <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 uppercase tracking-wide mb-1">
                    <Calculator className="w-4 h-4 text-emerald-600" />
                    Makbuz Hesap Özeti
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Brüt Alım Toplamı:</span>
                    <span className="font-mono font-semibold">{formatMoney(formTotals.grossTotal, currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Gelir Vergisi Stopajı (0003):</span>
                    <span className="font-mono text-amber-700">-{formatMoney(formTotals.gvStopajTotal, currency)}</span>
                  </div>
                  {formTotals.sgkTotal > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>SGK / Bağ-Kur Prim Kesintisi (SGK_PRIM):</span>
                      <span className="font-mono text-amber-700">-{formatMoney(formTotals.sgkTotal, currency)}</span>
                    </div>
                  )}
                  {formTotals.borsaTotal > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Borsa Tescil Ücreti (8001):</span>
                      <span className="font-mono text-amber-700">-{formatMoney(formTotals.borsaTotal, currency)}</span>
                    </div>
                  )}
                  {formTotals.meraTotal > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Mera Fonu (9040):</span>
                      <span className="font-mono text-amber-700">-{formatMoney(formTotals.meraTotal, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-700 pt-1.5 border-t border-slate-200">
                    <span className="font-medium">Toplam Kesinti:</span>
                    <span className="font-mono font-semibold text-amber-700">
                      -{formatMoney(formTotals.deductionTotal, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-slate-300 text-sm">
                    <span className="font-bold text-slate-900">NET ÖDENECEK TUTAR:</span>
                    <span className="font-mono font-bold text-emerald-700 text-base">
                      {formatMoney(formTotals.netPayable, currency)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 italic pt-1">
                    {numberToTurkishWords(formTotals.netPayable, currency)}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleControlXml}
                disabled={controllingXml || sending}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                {controllingXml ? 'Kontrol Ediliyor...' : 'Şematron Kontrol (XML)'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Alışı Kaydet (Taslak E-MM)
                </button>
                <button
                  type="button"
                  onClick={handleSendToGib}
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'GİB\'e Gönderiliyor...' : 'Alışı Kaydet & E-MM Hemen Kes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OFFICIAL A4 PREVIEW & PRINT MODAL */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:bg-white print:p-0 print:static">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden print:shadow-none print:border-0 print:max-h-none">
            {/* Toolbar (hidden when printing) */}
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600" />
                <span className="text-sm font-bold text-slate-900">e-Müstahsil Makbuzu Önizleme — {previewReceipt.id}</span>
                {hydratingPreview && (
                  <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Kalemler çekiliyor...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('A4')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      previewFormat === 'A4'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    A4 Belge
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('80mm')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      previewFormat === '80mm'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    80mm Fiş
                  </button>
                </div>
                {previewReceipt.status !== 'Taslak' && (
                  <button
                    type="button"
                    onClick={() => handleDownloadDocument(previewReceipt, 'PDF')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Resmi PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadDocument(previewReceipt, 'XML')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Resmi XML
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPreviewReceipt(previewReceipt, previewFormat)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Yazdır ({previewFormat})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* A4 or 80mm Printable Document Body */}
            {previewFormat === '80mm' ? (
              <div className="p-5 sm:p-8 overflow-y-auto flex-1 bg-slate-100/70">
                <div className="bg-white p-4 mx-auto w-[300px] text-[11px] font-mono text-black shadow-md border border-slate-200">
                  <div className="flex flex-col items-center text-center mb-2">
                    <img
                      src={GIB_LOGO_PATH}
                      alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı"
                      className="w-16 h-16 object-contain mb-1.5"
                    />
                    <div className="w-full border-[1.5px] border-black py-1 px-2">
                      <div className="font-bold text-xs tracking-wide">e-MÜSTAHSİL MAKBUZU</div>
                      <div className="text-[8.5px] font-semibold">GİB ELEKTRONİK MÜSTAHSİL MAKBUZU FİŞİ</div>
                    </div>
                  </div>
                  <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                    <div className="font-bold text-xs uppercase">{settings.companyName || 'ALICI FİRMA'}</div>
                    {settings.address && <div className="text-[10px]">{settings.address}</div>}
                    <div className="text-[10px]">V.D: {settings.taxOffice || '-'} · VKN: {settings.taxNumber || '-'}</div>
                    {settings.phone && <div className="text-[10px]">Tel: {settings.phone}</div>}
                  </div>
                  <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
                    <div className="font-bold uppercase border-b border-black pb-0.5 mb-1">Makbuz Bilgileri</div>
                    <div className="flex justify-between"><span>Makbuz No:</span><span className="font-bold">{previewReceipt.id}</span></div>
                    <div className="flex justify-between"><span>Düzenleme:</span><span>{formatDateTR(previewReceipt.date)}</span></div>
                    <div className="flex justify-between"><span>Mal Teslim:</span><span>{formatDateTR(previewReceipt.deliveryDate || previewReceipt.date)}</span></div>
                    {previewReceipt.uuid && <div className="text-[9px] break-all pt-0.5"><strong>ETTN:</strong> {previewReceipt.uuid}</div>}
                  </div>
                  <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
                    <div className="font-bold uppercase border-b border-black pb-0.5 mb-1">Müstahsil (Üretici)</div>
                    <div className="flex justify-between gap-2"><span>Ad Soyad:</span><span className="font-bold text-right">{previewReceipt.producerName}</span></div>
                    <div className="flex justify-between"><span>TCKN / VKN:</span><span>{previewReceipt.producerTaxNumber || '-'}</span></div>
                    {previewReceipt.producerPhone && <div className="flex justify-between"><span>Tel:</span><span>{previewReceipt.producerPhone}</span></div>}
                  </div>
                  <div className="border-b border-dashed border-black pb-2 mb-2">
                    <div className="font-bold uppercase border-b border-black pb-0.5 mb-1 text-[10px]">Mal / Ürün Kalemleri</div>
                    {(previewReceipt.items || []).length === 0 ? (
                      <div className="text-center text-slate-500 py-2">Kalem bulunamadı.</div>
                    ) : (
                      previewReceipt.items.map((item, idx) => (
                        <div key={idx} className="border-b border-dotted border-slate-400 last:border-0 py-1">
                          <div className="flex justify-between gap-1 font-bold text-[10.5px]">
                            <span>{idx + 1}. {item.productName}</span>
                            <span className="shrink-0">
                              {formatMoney(item.grossAmount ?? round2(item.quantity * item.unitPrice), previewReceipt.currency)}
                            </span>
                          </div>
                          <div className="text-[9px] text-slate-600">
                            {item.quantity} {item.unit || getGibUnitDef(item.unitCode).name} x {formatMoney(item.unitPrice, previewReceipt.currency)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
                    <div className="flex justify-between"><span>Brüt Toplam:</span><span className="font-semibold">{formatMoney(previewReceipt.grossTotal, previewReceipt.currency)}</span></div>
                    <div className="flex justify-between"><span>GV Stopaj (0003):</span><span>-{formatMoney(previewReceipt.gvStopajTotal, previewReceipt.currency)}</span></div>
                    {previewReceipt.sgkTotal > 0 && <div className="flex justify-between"><span>SGK Prim:</span><span>-{formatMoney(previewReceipt.sgkTotal, previewReceipt.currency)}</span></div>}
                    {previewReceipt.borsaTotal > 0 && <div className="flex justify-between"><span>Borsa Tescil:</span><span>-{formatMoney(previewReceipt.borsaTotal, previewReceipt.currency)}</span></div>}
                    {previewReceipt.meraTotal > 0 && <div className="flex justify-between"><span>Mera Fonu:</span><span>-{formatMoney(previewReceipt.meraTotal, previewReceipt.currency)}</span></div>}
                    <div className="flex justify-between font-bold text-xs border-y-[1.5px] border-black py-1 my-1">
                      <span>NET ÖDENECEK:</span>
                      <span>{formatMoney(previewReceipt.netPayable, previewReceipt.currency)}</span>
                    </div>
                    <div className="text-[9px] leading-snug pt-0.5">
                      <strong>Yalnız:</strong> {numberToTurkishWords(previewReceipt.netPayable, previewReceipt.currency)}
                    </div>
                  </div>
                  <div className="flex justify-center py-2">
                    <QRCodeSVG
                      value={JSON.stringify({
                        vkntckn: settings.taxNumber || '',
                        avkntckn: previewReceipt.producerTaxNumber || '',
                        tip: 'EMUSTAHSIL',
                        tarih: previewReceipt.date,
                        no: previewReceipt.id,
                        ettn: previewReceipt.uuid || '',
                        odenecek: Number(previewReceipt.netPayable || 0).toFixed(2),
                      })}
                      size={92}
                    />
                  </div>
                  <div className="text-center text-[9px]">
                    509 Sıra No&apos;lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.
                  </div>
                </div>
              </div>
            ) : (
            <div className="p-6 sm:p-8 overflow-y-auto flex-1 bg-white text-slate-900 text-xs space-y-5">
              {/* Top Official 3-Column GİB Header + Merchant Info */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center pb-4 border-b-2 border-slate-800">
                <div className="sm:col-span-5 space-y-1">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-bold text-sm uppercase">{settings.companyName || 'ALICI FİRMA'}</span>
                  </div>
                  <div className="text-slate-600">{settings.address || '-'}</div>
                  <div className="text-slate-600">
                    Vergi Dairesi: {settings.taxOffice || '-'} · VKN/TCKN: {settings.taxNumber || '-'}
                  </div>
                  {settings.phone && <div className="text-slate-600">Tel: {settings.phone}</div>}
                </div>

                <div className="sm:col-span-3 flex flex-col items-center text-center">
                  <img
                    src={GIB_LOGO_PATH}
                    alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı"
                    className="w-20 h-20 object-contain mb-1.5"
                  />
                  <div className="inline-block px-2.5 py-1 bg-emerald-700 text-white font-bold text-[11px] tracking-wide rounded">
                    e-MÜSTAHSİL MAKBUZU
                  </div>
                </div>

                <div className="sm:col-span-4 text-left sm:text-right space-y-1">
                  <div className="font-mono font-bold text-slate-900">Makbuz No: {previewReceipt.id}</div>
                  <div className="text-slate-600">Düzenleme Tarihi: {formatDateTR(previewReceipt.date)}</div>
                  <div className="text-slate-600">
                    Mal Teslim Tarihi: {formatDateTR(previewReceipt.deliveryDate || previewReceipt.date)}
                  </div>
                  <div className="text-slate-600">
                    Gönderim Şekli: {previewReceipt.sendingType === 'KAGIT' ? 'KAĞIT' : 'ELEKTRONİK'}
                  </div>
                </div>
              </div>

              {/* Producer Block + ETTN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div className="space-y-1">
                  <div className="font-bold text-slate-700 uppercase text-[11px]">MÜSTAHSİL (SATICI / ÜRETİCİ)</div>
                  <div className="font-bold text-sm text-slate-900">{previewReceipt.producerName}</div>
                  <div className="font-mono text-slate-700">TCKN / VKN: {previewReceipt.producerTaxNumber || '-'}</div>
                  <div className="text-slate-600">
                    {previewReceipt.producerAddress || '-'}{' '}
                    {[previewReceipt.producerDistrict, previewReceipt.producerCity].filter(Boolean).join(' / ')}
                  </div>
                  {previewReceipt.producerPhone && <div className="text-slate-600">Tel: {previewReceipt.producerPhone}</div>}
                </div>
                <div className="space-y-1 sm:text-right">
                  <div className="font-bold text-slate-700 uppercase text-[11px]">BELGE BİLGİLERİ</div>
                  <div className="font-mono text-[11px] break-all">ETTN: {previewReceipt.uuid || 'Henüz atanmadı'}</div>
                  <div>Durum: <span className="font-semibold">{previewReceipt.status}</span></div>
                  <div>
                    Para Birimi: <span className="font-semibold">{previewReceipt.currency || 'TRY'}</span>
                    {previewReceipt.currency && previewReceipt.currency !== 'TRY' && previewReceipt.exchangeRate
                      ? ` (Kur: ${Number(previewReceipt.exchangeRate).toFixed(4)})`
                      : ''}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full border border-slate-300 border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[11px] font-bold text-slate-700">
                    <th className="border border-slate-300 py-2 px-2 text-center w-10">#</th>
                    <th className="border border-slate-300 py-2 px-2 text-left">Mal / Ürün Adı</th>
                    <th className="border border-slate-300 py-2 px-2 text-right">Miktar</th>
                    <th className="border border-slate-300 py-2 px-2 text-left">Birim</th>
                    <th className="border border-slate-300 py-2 px-2 text-right">Birim Fiyat</th>
                    <th className="border border-slate-300 py-2 px-2 text-right">Brüt Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {(previewReceipt.items || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="border border-slate-300 py-4 text-center text-slate-500">
                        Ürün satırı detayı bulunamadı.
                      </td>
                    </tr>
                  ) : (
                    previewReceipt.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 py-1.5 px-2 text-center">{idx + 1}</td>
                        <td className="border border-slate-300 py-1.5 px-2 font-medium">{item.productName}</td>
                        <td className="border border-slate-300 py-1.5 px-2 text-right font-mono">{item.quantity}</td>
                        <td className="border border-slate-300 py-1.5 px-2">
                          {item.unit || getGibUnitDef(item.unitCode).name}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-right font-mono">
                          {formatMoney(item.unitPrice, previewReceipt.currency)}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-right font-mono font-medium">
                          {formatMoney(item.grossAmount ?? round2(item.quantity * item.unitPrice), previewReceipt.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* Totals & Statutory Deductions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-2">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-[11px] font-bold text-slate-600 uppercase">Yazıyla Net Tutar</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {numberToTurkishWords(previewReceipt.netPayable, previewReceipt.currency)}
                    </div>
                  </div>
                  {previewReceipt.notes && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-[11px] font-bold text-slate-600 uppercase">Notlar</div>
                      <div className="text-slate-700 mt-0.5">{previewReceipt.notes}</div>
                    </div>
                  )}
                </div>

                <table className="w-full border border-slate-300 border-collapse text-xs">
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">Mal / Hizmet Brüt Toplamı</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono font-semibold">
                        {formatMoney(previewReceipt.grossTotal, previewReceipt.currency)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3">Gelir Vergisi Stopajı (0003)</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono text-amber-800">
                        -{formatMoney(previewReceipt.gvStopajTotal, previewReceipt.currency)}
                      </td>
                    </tr>
                    {previewReceipt.sgkTotal > 0 && (
                      <tr>
                        <td className="border border-slate-300 py-1.5 px-3">SGK / Bağ-Kur Prim Kesintisi (SGK_PRIM)</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono text-amber-800">
                          -{formatMoney(previewReceipt.sgkTotal, previewReceipt.currency)}
                        </td>
                      </tr>
                    )}
                    {previewReceipt.borsaTotal > 0 && (
                      <tr>
                        <td className="border border-slate-300 py-1.5 px-3">Borsa Tescil Ücreti (8001)</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono text-amber-800">
                          -{formatMoney(previewReceipt.borsaTotal, previewReceipt.currency)}
                        </td>
                      </tr>
                    )}
                    {previewReceipt.meraTotal > 0 && (
                      <tr>
                        <td className="border border-slate-300 py-1.5 px-3">Mera Fonu Kesintisi (9040)</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono text-amber-800">
                          -{formatMoney(previewReceipt.meraTotal, previewReceipt.currency)}
                        </td>
                      </tr>
                    )}
                    <tr className="bg-slate-50">
                      <td className="border border-slate-300 py-1.5 px-3 font-semibold">Toplam Kesintiler</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono font-semibold text-amber-800">
                        -{formatMoney(previewReceipt.deductionTotal, previewReceipt.currency)}
                      </td>
                    </tr>
                    <tr className="bg-emerald-50 font-bold text-sm">
                      <td className="border border-slate-300 py-2 px-3 text-emerald-900">NET ÖDENECEK TUTAR</td>
                      <td className="border border-slate-300 py-2 px-3 text-right font-mono text-emerald-800">
                        {formatMoney(previewReceipt.netPayable, previewReceipt.currency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Legal Footer & Signatures */}
              <div className="pt-6 mt-4 border-t border-slate-200 grid grid-cols-2 gap-6 text-center text-[11px] text-slate-600">
                <div className="border border-dashed border-slate-300 rounded-lg p-4">
                  <div className="font-bold text-slate-800">TESLİM ALAN / DÜZENLEYEN</div>
                  <div className="mt-1">{settings.companyName}</div>
                  <div className="h-10" />
                  <div className="text-slate-400">Kaşe / İmza</div>
                </div>
                <div className="border border-dashed border-slate-300 rounded-lg p-4">
                  <div className="font-bold text-slate-800">TESLİM EDEN MÜSTAHSİL (ÜRETİCİ)</div>
                  <div className="mt-1">{previewReceipt.producerName}</div>
                  <div className="h-10" />
                  <div className="text-slate-400">Ad Soyad / İmza</div>
                </div>
              </div>
              <div className="text-[10px] text-slate-400 text-center">
                509 Sıra No&apos;lu Vergi Usul Kanunu Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* CANCEL MODAL */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <Ban className="w-4 h-4" />
                e-Müstahsil Makbuzu İptal Et
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                <span className="font-mono font-bold text-slate-900">{cancelTarget.id}</span> numaralı{' '}
                <span className="font-semibold text-slate-900">{cancelTarget.producerName}</span> makbuzunu GİB /
                Entegratör sisteminde iptal etmek üzeresiniz.
              </p>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">İptal Tarihi</label>
                <input
                  type="date"
                  value={cancelDate}
                  onChange={(e) => setCancelDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">İptal Nedeni</label>
                <textarea
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={cancelling}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {cancelling ? 'İptal Ediliyor...' : 'İptali Onayla'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE DRAFT CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
              Taslak Makbuzu Sil
            </div>
            <div className="p-5 text-xs text-slate-600">
              <span className="font-mono font-bold text-slate-900">{deleteTarget.id}</span> numaralı taslak kaydını kalıcı olarak silmek istiyor musunuz?
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK DELETE CONFIRMATION MODAL */}
      {showBulkDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
              Seçili Taslakları Sil
            </div>
            <div className="p-5 text-xs text-slate-600">
              Seçili <strong className="text-slate-900">{selectedSendableReceipts.length}</strong> adet taslak/hatalı müstahsil kaydını silmek istiyor musunuz?
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkDeleteConfirm(false)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleBulkDeleteSelected}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              >
                Toplu Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK SEND PROGRESS MODAL */}
      {bulkSendState?.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  {bulkSendState.isRunning ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Send className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {bulkSendState.isRunning
                      ? 'Toplu e-Müstahsil Makbuzu Gönderiliyor...'
                      : 'Toplu e-Müstahsil Gönderimi Tamamlandı'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {(() => {
                      const done = bulkSendState.items.filter(
                        (i) => i.status === 'success' || i.status === 'error'
                      ).length;
                      const ok = bulkSendState.items.filter((i) => i.status === 'success').length;
                      const err = bulkSendState.items.filter((i) => i.status === 'error').length;
                      return `${done} / ${bulkSendState.items.length} işlendi · ${ok} başarılı · ${err} hatalı`;
                    })()}
                  </p>
                </div>
              </div>
              {!bulkSendState.isRunning && (
                <button
                  type="button"
                  onClick={() => setBulkSendState(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Progress Bar */}
            <div className="px-5 pt-3">
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (bulkSendState.items.filter(
                        (i) => i.status === 'success' || i.status === 'error'
                      ).length /
                        Math.max(1, bulkSendState.items.length)) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Items Status List */}
            <div className="p-5 overflow-y-auto flex-1">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Müstahsil / Fiş</th>
                      <th className="py-2 px-3 text-right">Net Tutar</th>
                      <th className="py-2 px-3">Durum</th>
                      <th className="py-2 px-3">Belge No / Sonuç</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkSendState.items.map((item) => (
                      <tr key={item.receiptId}>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{item.producerName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {item.purchaseRefNo || item.receiptId}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-medium text-slate-800 whitespace-nowrap">
                          {formatMoney(item.netPayable, item.currency)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {item.status === 'success' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> Kesildi
                            </span>
                          ) : item.status === 'error' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold text-[11px]">
                              <XCircle className="w-3 h-3" /> Hata
                            </span>
                          ) : item.status === 'sending' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold text-[11px]">
                              <Loader2 className="w-3 h-3 animate-spin" /> Gönderiliyor
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium text-[11px]">
                              <Clock className="w-3 h-3" /> Sırada
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 max-w-[260px]">
                          {item.documentID && (
                            <div className="font-mono font-semibold text-emerald-700">{item.documentID}</div>
                          )}
                          <div
                            className={`text-[11px] truncate ${
                              item.status === 'error' ? 'text-rose-600' : 'text-slate-500'
                            }`}
                            title={item.message}
                          >
                            {item.message || '-'}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="text-xs text-slate-500">
                {bulkSendState.isRunning
                  ? 'Lütfen gönderim tamamlanana kadar pencereyi kapatmayın...'
                  : 'Gönderim tamamlandı.'}
              </div>
              <div className="flex items-center gap-2">
                {!bulkSendState.isRunning &&
                  bulkSendState.items.some((it) => it.status === 'error') && (
                    <button
                      type="button"
                      onClick={handleRetryFailedBulk}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Hatalıları Tekrar Gönder
                    </button>
                  )}
                <button
                  type="button"
                  disabled={bulkSendState.isRunning}
                  onClick={() => setBulkSendState(null)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EXCEL IMPORT MODAL */}
      <EMustahsilExcelImportModal
        isOpen={showExcelImportModal}
        onClose={() => setShowExcelImportModal(false)}
        products={products}
        customers={customers}
        warehouses={warehouses}
        bankAccounts={bankAccounts}
        defaultPrefix={selectedPrefix || settings.prefix_emustahsil || 'EMM'}
        defaultCity={settings.city}
        onConfirmImport={handleExcelImportConfirm}
      />
    </div>
  );
};
