import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  Send,
  Package,
  User,
  Wallet,
  Layers,
  Trash2,
  CheckSquare,
  Square,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  BankAccount,
  Customer,
  EProducerReceipt,
  EProducerReceiptItem,
  Product,
  Warehouse,
} from '../types';
import { getGibUnitDef, resolveGibUnitCode } from '../lib/gibTaxCodes';

export interface EMustahsilExcelImportOptions {
  processStockEntry: boolean;
  createMissingProducts: boolean;
  defaultWarehouse: string;
  processCariEntry: boolean;
  autoCreateMissingProducerCari: boolean;
  processPaymentEntry: boolean;
  defaultPaymentAccountId: string;
}

export interface EMustahsilExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  customers: Customer[];
  warehouses: Warehouse[];
  bankAccounts: BankAccount[];
  defaultPrefix: string;
  defaultCity?: string;
  onConfirmImport: (
    receipts: EProducerReceipt[],
    options: EMustahsilExcelImportOptions,
    sendImmediately: boolean
  ) => void;
}

interface ParsedExcelRow {
  rowIndex: number;
  purchaseRefNo: string;
  producerName: string;
  producerTaxNumber: string;
  producerCity: string;
  producerDistrict: string;
  producerAddress: string;
  producerPhone: string;
  producerEmail: string;
  date: string;
  deliveryDate: string;
  warehouseName: string;
  paymentMethod: 'Cari Hesap' | 'Nakit' | 'Havale / EFT';
  productCode: string;
  productName: string;
  quantity: number;
  unit: string;
  unitCode: string;
  unitPrice: number;
  gvStopajRate: number;
  sgkRate: number;
  borsaRate: number;
  meraRate: number;
  sendingType: 'ELEKTRONIK' | 'KAGIT';
  notes: string;
  matchedProductId?: string;
  matchedCustomerId?: string;
  rowErrors: string[];
}

interface GroupedImportReceipt {
  groupKey: string;
  receipt: EProducerReceipt;
  rowNumbers: number[];
  errors: string[];
  matchedProductsCount: number;
  unmatchedProductsCount: number;
  matchedCustomerName?: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowTimeHHMMSS(): string {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function formatMoney(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return `${num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
}

function normalizeHeaderKey(raw: string): string {
  return String(raw || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/\s+/g, ' ');
}

function parseTrNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  let str = String(val)
    .trim()
    .replace(/[%₺$€£\s]/g, '')
    .replace(/TL$/i, '');
  if (!str) return fallback;
  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (hasComma) {
    str = str.replace(',', '.');
  }
  const n = Number(str);
  return Number.isFinite(n) ? n : fallback;
}

function parseTaxNumber(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.trunc(val).toString().replace(/\D/g, '');
  }
  return String(val).trim().replace(/\D/g, '');
}

function parseExcelDate(val: unknown, fallback: string): string {
  if (val === null || val === undefined || val === '') return fallback;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmy = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallback;
}

function parsePaymentMethod(val: unknown): 'Cari Hesap' | 'Nakit' | 'Havale / EFT' {
  const norm = normalizeHeaderKey(String(val || ''));
  if (norm.includes('nakit') || norm.includes('kasa') || norm.includes('pesin')) return 'Nakit';
  if (norm.includes('havale') || norm.includes('eft') || norm.includes('banka')) return 'Havale / EFT';
  return 'Cari Hesap';
}

function pickField(rowMap: Record<string, unknown>, candidates: string[]): unknown {
  for (const cand of candidates) {
    const k = normalizeHeaderKey(cand);
    if (k in rowMap && rowMap[k] !== undefined && rowMap[k] !== null && String(rowMap[k]).trim() !== '') {
      return rowMap[k];
    }
  }
  // Substring fallback for slightly differently named headers
  const keys = Object.keys(rowMap);
  for (const cand of candidates) {
    const k = normalizeHeaderKey(cand);
    const matchedKey = keys.find((rk) => rk.includes(k) && rowMap[rk] !== undefined && String(rowMap[rk]).trim() !== '');
    if (matchedKey) return rowMap[matchedKey];
  }
  return '';
}

export function downloadMustahsilExcelTemplate(defaultWarehouse = 'Merkez Depo') {
  const today = todayISO();
  const sampleRows = [
    {
      'Fiş No (Opsiyonel)': 'MAL-2026-001',
      'Müstahsil Ad Soyad *': 'Ahmet Yılmaz',
      'TCKN / VKN *': '12345678901',
      'İl': 'Konya',
      'İlçe': 'Çumra',
      'Adres': 'İçeriçumra Mah. Çiftlik Sk. No:12',
      'Telefon': '05321112233',
      'E-Posta': '',
      'Alış Tarihi': today,
      'Teslim Tarihi': today,
      'Depo': defaultWarehouse,
      'Ödeme Yöntemi': 'Cari Hesap',
      'Ürün Kodu': 'BGD-01',
      'Ürün Adı *': 'Ekmeklik Buğday',
      'Miktar *': 1500,
      'Birim': 'Kg',
      'Birim Fiyat *': 11.5,
      'GV Stopaj (%)': 2,
      'SGK (%)': 0,
      'Borsa (%)': 0.1,
      'Mera (%)': 0.1,
      'Gönderim Şekli': 'ELEKTRONIK',
      'Açıklama / Not': 'Borsa tescilli zirai alım',
    },
    {
      'Fiş No (Opsiyonel)': 'MAL-2026-001',
      'Müstahsil Ad Soyad *': 'Ahmet Yılmaz',
      'TCKN / VKN *': '12345678901',
      'İl': 'Konya',
      'İlçe': 'Çumra',
      'Adres': 'İçeriçumra Mah. Çiftlik Sk. No:12',
      'Telefon': '05321112233',
      'E-Posta': '',
      'Alış Tarihi': today,
      'Teslim Tarihi': today,
      'Depo': defaultWarehouse,
      'Ödeme Yöntemi': 'Cari Hesap',
      'Ürün Kodu': 'ARP-01',
      'Ürün Adı *': 'Yemlik Arpa',
      'Miktar *': 800,
      'Birim': 'Kg',
      'Birim Fiyat *': 9.25,
      'GV Stopaj (%)': 2,
      'SGK (%)': 0,
      'Borsa (%)': 0.1,
      'Mera (%)': 0.1,
      'Gönderim Şekli': 'ELEKTRONIK',
      'Açıklama / Not': 'Aynı fiş no ile tek makbuzda birleşir',
    },
    {
      'Fiş No (Opsiyonel)': 'MAL-2026-002',
      'Müstahsil Ad Soyad *': 'Fatma Demir',
      'TCKN / VKN *': '98765432109',
      'İl': 'Balıkesir',
      'İlçe': 'Bandırma',
      'Adres': 'Aksakal Köyü No:4',
      'Telefon': '05424445566',
      'E-Posta': '',
      'Alış Tarihi': today,
      'Teslim Tarihi': today,
      'Depo': defaultWarehouse,
      'Ödeme Yöntemi': 'Nakit',
      'Ürün Kodu': 'SUT-01',
      'Ürün Adı *': 'Çiğ İnek Sütü',
      'Miktar *': 420,
      'Birim': 'Litre',
      'Birim Fiyat *': 16.0,
      'GV Stopaj (%)': 1,
      'SGK (%)': 0,
      'Borsa (%)': 0.1,
      'Mera (%)': 0.1,
      'Gönderim Şekli': 'ELEKTRONIK',
      'Açıklama / Not': 'Hayvansal ürün alımı',
    },
  ];

  const guideRows = [
    { Alan: 'Fiş No (Opsiyonel)', Aciklama: 'Aynı Fiş No değerine sahip satırlar tek Müstahsil Alışı / e-MM içinde çoklu ürün satırı olarak birleştirilir.' },
    { Alan: 'Müstahsil Ad Soyad *', Aciklama: 'Zorunlu. Üretici / çiftçi adı soyadı.' },
    { Alan: 'TCKN / VKN *', Aciklama: 'Zorunlu. 11 haneli TC Kimlik No (veya 10 haneli VKN).' },
    { Alan: 'Alış Tarihi / Teslim Tarihi', Aciklama: 'YYYY-AA-GG (2026-12-26) veya GG.AA.YYYY (26.12.2026) formatında yazılabilir. Boşsa bugünün tarihi alınır.' },
    { Alan: 'Ödeme Yöntemi', Aciklama: 'Cari Hesap, Nakit veya Havale / EFT yazılabilir.' },
    { Alan: 'Ürün Kodu & Ürün Adı *', Aciklama: 'Stok kartlarındaki kod veya ad ile otomatik eşleşir; yoksa yeni stok kartı açılabilir.' },
    { Alan: 'Miktar * & Birim & Birim Fiyat *', Aciklama: 'Birim için Kg, Litre, Adet, Ton, Koli, Kutu, Paket gibi GİB UBL birimleri otomatik tanınır.' },
    { Alan: 'GV Stopaj (%) / SGK (%) / Borsa (%) / Mera (%)', Aciklama: 'Yüzde olarak girin (örn: 2, 0.1). Boş bırakılırsa formdaki varsayılan oran uygulanır.' },
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sampleRows);
  wsData['!cols'] = [
    { wch: 16 }, { wch: 22 }, { wch: 15 }, { wch: 13 }, { wch: 13 },
    { wch: 28 }, { wch: 14 }, { wch: 18 }, { wch: 13 }, { wch: 13 },
    { wch: 15 }, { wch: 14 }, { wch: 12 }, { wch: 22 }, { wch: 10 },
    { wch: 10 }, { wch: 12 }, { wch: 13 }, { wch: 9 }, { wch: 10 },
    { wch: 10 }, { wch: 14 }, { wch: 28 },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 30 }, { wch: 90 }];

  XLSX.utils.book_append_sheet(wb, wsData, 'Mustahsil_Alis_Sablonu');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Aciklama');
  XLSX.writeFile(wb, `e-mustahsil-alis-sablonu-${today}.xlsx`);
  toast.success('Örnek e-Müstahsil Alış Excel şablonu indirildi.');
}

function computeLineItem(item: EProducerReceiptItem): EProducerReceiptItem {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
  const grossAmount = round2(qty * unitPrice);
  const gvStopajRate = Math.max(0, Number(item.gvStopajRate) || 0);
  const sgkRate = Math.max(0, Number(item.sgkRate) || 0);
  const borsaRate = Math.max(0, Number(item.borsaRate) || 0);
  const meraRate = Math.max(0, Number(item.meraRate) || 0);

  const gvStopajAmount = round2((grossAmount * gvStopajRate) / 100);
  const sgkAmount = round2((grossAmount * sgkRate) / 100);
  const borsaAmount = round2((grossAmount * borsaRate) / 100);
  const meraAmount = round2((grossAmount * meraRate) / 100);
  const totalDeduction = round2(gvStopajAmount + sgkAmount + borsaAmount + meraAmount);
  const netAmount = round2(Math.max(0, grossAmount - totalDeduction));

  return {
    ...item,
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

export const EMustahsilExcelImportModal: React.FC<EMustahsilExcelImportModalProps> = ({
  isOpen,
  onClose,
  products,
  customers,
  warehouses,
  bankAccounts,
  defaultPrefix,
  defaultCity,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [rawRows, setRawRows] = useState<Array<Record<string, unknown>>>([]);
  const [groupByReceipt, setGroupByReceipt] = useState<boolean>(true);
  const [defaultGvRate, setDefaultGvRate] = useState<number>(2);
  const [processStockEntry, setProcessStockEntry] = useState<boolean>(true);
  const [createMissingProducts, setCreateMissingProducts] = useState<boolean>(false);
  const [defaultWarehouse, setDefaultWarehouse] = useState<string>(warehouses[0]?.name || 'Merkez Depo');
  const [processCariEntry, setProcessCariEntry] = useState<boolean>(true);
  const [autoCreateMissingProducerCari, setAutoCreateMissingProducerCari] = useState<boolean>(true);
  const [processPaymentEntry, setProcessPaymentEntry] = useState<boolean>(true);
  const [defaultPaymentAccountId, setDefaultPaymentAccountId] = useState<string>('KASA');
  const [deselectedGroupKeys, setDeselectedGroupKeys] = useState<Set<string>>(new Set());

  const resetState = () => {
    setFileName('');
    setRawRows([]);
    setDeselectedGroupKeys(new Set());
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        toast.error('Excel dosyasında sayfa bulunamadı.');
        return;
      }
      const ws = workbook.Sheets[firstSheetName];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
        defval: '',
        raw: true,
      });
      if (jsonRows.length === 0) {
        toast.error('Excel dosyasında aktarılacak veri satırı bulunamadı.');
        return;
      }
      setFileName(file.name);
      setRawRows(jsonRows);
      setDeselectedGroupKeys(new Set());
      toast.success(`${jsonRows.length} Excel satırı okundu. Önizlemeyi kontrol edebilirsiniz.`);
    } catch (err: any) {
      toast.error('Excel dosyası okunamadı: ' + (err?.message || 'Geçersiz dosya formatı'));
    }
  };

  const parsedRows: ParsedExcelRow[] = useMemo(() => {
    const today = todayISO();
    return rawRows.map((raw, idx) => {
      const rowMap: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(raw)) {
        rowMap[normalizeHeaderKey(k)] = v;
      }

      const purchaseRefNo = String(
        pickField(rowMap, ['fisno', 'alisno', 'belgeno', 'grupno', 'referansno', 'makbuzno', 'refno']) || ''
      ).trim();

      const producerName = String(
        pickField(rowMap, ['mustahsiladsoyad', 'mustahsil', 'uretici', 'ciftci', 'adsoyad', 'unvan', 'producername']) || ''
      ).trim();

      const producerTaxNumber = parseTaxNumber(
        pickField(rowMap, ['tcknvkn', 'tckn', 'tcno', 'tckimlikno', 'vkn', 'vergino', 'kimlikno', 'taxnumber'])
      );

      const producerCity = String(
        pickField(rowMap, ['il', 'sehir', 'city']) || defaultCity || 'İstanbul'
      ).trim();
      const producerDistrict = String(
        pickField(rowMap, ['ilce', 'semt', 'district']) || 'Merkez'
      ).trim();
      const producerAddress = String(
        pickField(rowMap, ['adres', 'mahalle', 'koy', 'address']) || 'Merkez'
      ).trim();
      const producerPhone = String(
        pickField(rowMap, ['telefon', 'tel', 'gsm', 'phone']) || ''
      ).trim();
      const producerEmail = String(
        pickField(rowMap, ['eposta', 'email', 'mail']) || ''
      ).trim();

      const date = parseExcelDate(
        pickField(rowMap, ['alistarihi', 'duzenlemetarihi', 'tarih', 'date', 'issuedate']),
        today
      );
      const deliveryDate = parseExcelDate(
        pickField(rowMap, ['teslimtarihi', 'malteslimtarihi', 'deliverydate']),
        date
      );
      const warehouseName = String(
        pickField(rowMap, ['depo', 'depoadi', 'warehouse']) || defaultWarehouse || 'Merkez Depo'
      ).trim();
      const paymentMethod = parsePaymentMethod(
        pickField(rowMap, ['odemeyontemi', 'odemeturu', 'odeme', 'paymentmethod'])
      );

      const productCode = String(
        pickField(rowMap, ['urunkodu', 'stokkodu', 'kod', 'sku', 'barkod', 'code']) || ''
      ).trim();
      const productName = String(
        pickField(rowMap, ['urunadi', 'malhizmet', 'malzeme', 'stokadi', 'urun', 'productname']) || ''
      ).trim();
      const quantity = parseTrNumber(
        pickField(rowMap, ['miktar', 'adet', 'kg', 'quantity', 'qty']),
        0
      );
      const rawUnit = String(
        pickField(rowMap, ['birim', 'olcubirimi', 'unit', 'unitcode']) || 'Kilogram'
      ).trim();
      const unitCode = resolveGibUnitCode(rawUnit);
      const unitDef = getGibUnitDef(unitCode);

      const unitPrice = parseTrNumber(
        pickField(rowMap, ['birimfiyat', 'fiyat', 'alisfiyati', 'unitprice', 'price']),
        0
      );

      const rawGv = pickField(rowMap, ['gvstopaj', 'stopaj', 'gelirvergisi', 'gv', 'gvrate']);
      const gvStopajRate =
        rawGv === '' || rawGv === undefined || rawGv === null
          ? defaultGvRate
          : Math.max(0, parseTrNumber(rawGv, defaultGvRate));
      const sgkRate = Math.max(
        0,
        parseTrNumber(pickField(rowMap, ['sgk', 'bagkur', 'sgkprim', 'sgkrate']), 0)
      );
      const borsaRate = Math.max(
        0,
        parseTrNumber(pickField(rowMap, ['borsa', 'borsatescil', 'borsarate']), 0)
      );
      const meraRate = Math.max(
        0,
        parseTrNumber(pickField(rowMap, ['mera', 'merafonu', 'merarate']), 0)
      );

      const rawSendType = normalizeHeaderKey(
        String(pickField(rowMap, ['gonderimsekli', 'gonderim', 'sendingtype']) || 'ELEKTRONIK')
      );
      const sendingType: 'ELEKTRONIK' | 'KAGIT' = rawSendType.includes('kagit') ? 'KAGIT' : 'ELEKTRONIK';

      const notes = String(
        pickField(rowMap, ['aciklama', 'not', 'notes', 'belgenotu']) || ''
      ).trim();

      // Match existing stock product
      const matchedProduct = products.find((p) => {
        if (productCode) {
          const codeNorm = productCode.toLowerCase();
          if (
            String((p as any).sku || '').toLowerCase() === codeNorm ||
            String(p.code || '').toLowerCase() === codeNorm ||
            String(p.barcode || '').toLowerCase() === codeNorm
          ) {
            return true;
          }
        }
        if (productName && normalizeSearchText(p.name) === normalizeSearchText(productName)) {
          return true;
        }
        return false;
      });

      // Match existing customer/producer
      const matchedCustomer = customers.find((c) => {
        if (producerTaxNumber) {
          const cTax = String(c.taxNumber || (c as any).tcNumber || '').replace(/\D/g, '');
          if (cTax && cTax === producerTaxNumber) return true;
        }
        if (
          producerName &&
          (normalizeSearchText(c.name || '') === normalizeSearchText(producerName) ||
            normalizeSearchText(c.companyName || '') === normalizeSearchText(producerName))
        ) {
          return true;
        }
        return false;
      });

      const rowErrors: string[] = [];
      if (!producerName) rowErrors.push('Müstahsil adı boş');
      if (producerTaxNumber.length !== 11 && producerTaxNumber.length !== 10) {
        rowErrors.push('TCKN 11 (veya VKN 10) hane olmalı');
      }
      if (!productName) rowErrors.push('Ürün adı boş');
      if (quantity <= 0) rowErrors.push('Miktar > 0 olmalı');
      if (unitPrice <= 0) rowErrors.push('Birim fiyat > 0 olmalı');

      return {
        rowIndex: idx + 2, // Excel row number (1 = header)
        purchaseRefNo,
        producerName,
        producerTaxNumber,
        producerCity,
        producerDistrict,
        producerAddress,
        producerPhone,
        producerEmail,
        date,
        deliveryDate,
        warehouseName,
        paymentMethod,
        productCode: productCode || (matchedProduct as any)?.sku || matchedProduct?.code || '',
        productName: productName || matchedProduct?.name || '',
        quantity,
        unit: unitDef.name,
        unitCode: unitDef.code,
        unitPrice,
        gvStopajRate,
        sgkRate,
        borsaRate,
        meraRate,
        sendingType,
        notes,
        matchedProductId: matchedProduct ? String(matchedProduct.id) : undefined,
        matchedCustomerId: matchedCustomer ? String(matchedCustomer.id) : undefined,
        rowErrors,
      };
    });
  }, [rawRows, products, customers, defaultCity, defaultWarehouse, defaultGvRate]);

  const groupedReceipts: GroupedImportReceipt[] = useMemo(() => {
    const cleanPrefix =
      (defaultPrefix || 'EMM').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'EMM';
    const yr = new Date().getFullYear();
    const batchStamp = String(Date.now()).slice(-6);
    const batchId = `XLS-${yr}-${batchStamp}`;

    const groups = new Map<string, ParsedExcelRow[]>();
    parsedRows.forEach((row, idx) => {
      const key = groupByReceipt
        ? row.purchaseRefNo
          ? `ref::${row.purchaseRefNo.toLowerCase()}`
          : `prod::${row.producerTaxNumber || row.producerName.toLowerCase()}::${row.date}`
        : `single::${idx}`;
      const list = groups.get(key) || [];
      list.push(row);
      groups.set(key, list);
    });

    const out: GroupedImportReceipt[] = [];
    let counter = 0;

    for (const [groupKey, groupRows] of groups.entries()) {
      counter++;
      const first = groupRows[0];
      const errorsSet = new Set<string>();
      const items: EProducerReceiptItem[] = [];
      let matchedProductsCount = 0;
      let unmatchedProductsCount = 0;

      for (const r of groupRows) {
        r.rowErrors.forEach((err) => errorsSet.add(`Satır ${r.rowIndex}: ${err}`));
        if (r.matchedProductId) matchedProductsCount++;
        else unmatchedProductsCount++;

        items.push(
          computeLineItem({
            productId: r.matchedProductId || '',
            code: r.productCode,
            productName: r.productName,
            quantity: r.quantity,
            unit: r.unit,
            unitCode: r.unitCode,
            unitPrice: r.unitPrice,
            gvStopajRate: r.gvStopajRate,
            sgkRate: r.sgkRate,
            borsaRate: r.borsaRate,
            meraRate: r.meraRate,
          })
        );
      }

      const grossTotal = round2(items.reduce((s, it) => s + (it.grossAmount || 0), 0));
      const gvStopajTotal = round2(items.reduce((s, it) => s + (it.gvStopajAmount || 0), 0));
      const sgkTotal = round2(items.reduce((s, it) => s + (it.sgkAmount || 0), 0));
      const borsaTotal = round2(items.reduce((s, it) => s + (it.borsaAmount || 0), 0));
      const meraTotal = round2(items.reduce((s, it) => s + (it.meraAmount || 0), 0));
      const deductionTotal = round2(gvStopajTotal + sgkTotal + borsaTotal + meraTotal);
      const netPayable = round2(Math.max(0, grossTotal - deductionTotal));

      const uniqueNum = `${batchStamp}${String(counter).padStart(3, '0')}`;
      const draftId = `${cleanPrefix}${yr}${uniqueNum}`;
      const refNo = first.purchaseRefNo || `MAL-${yr}-${batchStamp.slice(-3)}${String(counter).padStart(2, '0')}`;

      const matchedCust = first.matchedCustomerId
        ? customers.find((c) => String(c.id) === String(first.matchedCustomerId))
        : undefined;

      const mergedNotes = Array.from(new Set(groupRows.map((r) => r.notes).filter(Boolean))).join(' | ');

      const receipt: EProducerReceipt = {
        id: draftId,
        customerId: first.matchedCustomerId,
        producerName: first.producerName,
        producerTaxNumber: first.producerTaxNumber,
        producerAddress: first.producerAddress || 'Merkez',
        producerCity: first.producerCity || defaultCity || 'İstanbul',
        producerDistrict: first.producerDistrict || 'Merkez',
        producerPostalZone: '34000',
        producerPhone: first.producerPhone,
        producerEmail: first.producerEmail,
        date: first.date,
        issueTime: nowTimeHHMMSS(),
        deliveryDate: first.deliveryDate || first.date,
        sendingType: first.sendingType,
        currency: 'TRY',
        exchangeRate: 1,
        items,
        grossTotal,
        gvStopajTotal,
        sgkTotal,
        borsaTotal,
        meraTotal,
        deductionTotal,
        netPayable,
        status: 'Taslak',
        warehouseName: first.warehouseName || defaultWarehouse || 'Merkez Depo',
        purchaseRefNo: refNo,
        paymentMethod: first.paymentMethod,
        paymentAccountId: first.paymentMethod === 'Cari Hesap' ? undefined : defaultPaymentAccountId,
        isPurchaseRecorded: true,
        isStockProcessed: false,
        isCariProcessed: false,
        isPaymentProcessed: false,
        importBatchId: batchId,
        notes: mergedNotes,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      out.push({
        groupKey,
        receipt,
        rowNumbers: groupRows.map((r) => r.rowIndex),
        errors: Array.from(errorsSet),
        matchedProductsCount,
        unmatchedProductsCount,
        matchedCustomerName: matchedCust ? matchedCust.name || matchedCust.companyName : undefined,
      });
    }

    return out;
  }, [parsedRows, groupByReceipt, defaultPrefix, defaultCity, defaultWarehouse, defaultPaymentAccountId, customers]);

  const validGroups = useMemo(
    () => groupedReceipts.filter((g) => g.errors.length === 0),
    [groupedReceipts]
  );

  const selectedValidGroups = useMemo(
    () => validGroups.filter((g) => !deselectedGroupKeys.has(g.groupKey)),
    [validGroups, deselectedGroupKeys]
  );

  const summary = useMemo(() => {
    const gross = round2(selectedValidGroups.reduce((s, g) => s + g.receipt.grossTotal, 0));
    const deduction = round2(selectedValidGroups.reduce((s, g) => s + g.receipt.deductionTotal, 0));
    const net = round2(selectedValidGroups.reduce((s, g) => s + g.receipt.netPayable, 0));
    const lineCount = selectedValidGroups.reduce((s, g) => s + g.receipt.items.length, 0);
    return {
      totalGroups: groupedReceipts.length,
      validCount: validGroups.length,
      invalidCount: groupedReceipts.length - validGroups.length,
      selectedCount: selectedValidGroups.length,
      lineCount,
      gross,
      deduction,
      net,
    };
  }, [groupedReceipts, validGroups, selectedValidGroups]);

  const toggleGroup = (key: string) => {
    setDeselectedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllValid = () => {
    if (selectedValidGroups.length === validGroups.length) {
      setDeselectedGroupKeys(new Set(validGroups.map((g) => g.groupKey)));
    } else {
      setDeselectedGroupKeys(new Set());
    }
  };

  const handleSubmit = (sendImmediately: boolean) => {
    if (selectedValidGroups.length === 0) {
      toast.error('Aktarılacak geçerli müstahsil alış kaydı bulunamadı.');
      return;
    }
    const receiptsToImport = selectedValidGroups.map((g) => g.receipt);
    const opts: EMustahsilExcelImportOptions = {
      processStockEntry,
      createMissingProducts,
      defaultWarehouse: defaultWarehouse || warehouses[0]?.name || 'Merkez Depo',
      processCariEntry,
      autoCreateMissingProducerCari,
      processPaymentEntry,
      defaultPaymentAccountId,
    };
    onConfirmImport(receiptsToImport, opts, sendImmediately);
    resetState();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Excel ile Toplu Müstahsil Alışı &amp; e-MM İçeri Aktar
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Excel (.xlsx / .xls / .csv) dosyasından müstahsil alışlarını içeri aktarın, stok/cari işleyin ve tek tıkla toplu e-MM kesin.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadMustahsilExcelTemplate(defaultWarehouse)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            >
              <Download className="w-3.5 h-3.5" />
              Örnek Şablon (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => {
                resetState();
                onClose();
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Upload Box */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0] || null;
                  void handleFileChange(f);
                }}
                className="h-full min-h-[146px] border-2 border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50/80 rounded-xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-emerald-600 mb-2" />
                {fileName ? (
                  <>
                    <div className="text-xs font-bold text-slate-900 break-all">{fileName}</div>
                    <div className="text-[11px] text-emerald-700 mt-1">
                      {rawRows.length} satır okundu · Farklı dosya seçmek için tıklayın
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-bold text-slate-800">
                      Excel Dosyasını Buraya Sürükleyin veya Seçin
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Desteklenen formatlar: .xlsx, .xls, .csv
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Import Settings */}
            <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-emerald-600" />
                Alış, Stok, Cari &amp; Gruplama Ayarları
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={groupByReceipt}
                    onChange={(e) => setGroupByReceipt(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    <span className="font-semibold">Aynı Fiş No / (TCKN+Tarih) satırlarını birleştir</span>
                    <span className="block text-[11px] text-slate-500">Çok kalemli tek makbuz oluşturur</span>
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                    Varsayılan GV Stopaj (%):
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={defaultGvRate}
                    onChange={(e) => setDefaultGvRate(Number(e.target.value) || 0)}
                    className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white text-right"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Stock posting */}
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-800 font-medium">
                    <input
                      type="checkbox"
                      checked={processStockEntry}
                      onChange={(e) => setProcessStockEntry(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <Package className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Depoya Stok Girişi Yap</span>
                  </label>
                  {processStockEntry && (
                    <div className="pl-6 space-y-1.5">
                      <select
                        value={defaultWarehouse}
                        onChange={(e) => setDefaultWarehouse(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {warehouses.length > 0 ? (
                          warehouses.map((w) => (
                            <option key={w.id || w.name} value={w.name}>
                              Varsayılan Depo: {w.name}
                            </option>
                          ))
                        ) : (
                          <option value="Merkez Depo">Varsayılan Depo: Merkez Depo</option>
                        )}
                      </select>
                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={createMissingProducts}
                          onChange={(e) => setCreateMissingProducts(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Eşleşmeyen ürünler için yeni stok kartı aç</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Cari & Payment posting */}
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-800 font-medium">
                    <input
                      type="checkbox"
                      checked={processCariEntry}
                      onChange={(e) => setProcessCariEntry(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <User className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Müstahsil Cari Hesabına İşle</span>
                  </label>
                  {processCariEntry && (
                    <label className="pl-6 flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={autoCreateMissingProducerCari}
                        onChange={(e) => setAutoCreateMissingProducerCari(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Kayıtlı olmayan üretici için cari kart aç</span>
                    </label>
                  )}

                  <label className="flex items-center gap-2 cursor-pointer text-slate-800 font-medium pt-1">
                    <input
                      type="checkbox"
                      checked={processPaymentEntry}
                      onChange={(e) => setProcessPaymentEntry(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Nakit / Havale Alışları Kasa-Bankaya İşle</span>
                  </label>
                  {processPaymentEntry && (
                    <div className="pl-6">
                      <select
                        value={defaultPaymentAccountId}
                        onChange={(e) => setDefaultPaymentAccountId(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="KASA">Merkez Kasa (Nakit)</option>
                        {bankAccounts.map((b) => (
                          <option key={b.id} value={b.id}>
                            Banka: {b.bankName} ({b.accountName || b.iban || b.currency})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Preview KPI Summary & Table */}
          {groupedReceipts.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500">Seçili Alış / Makbuz</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums">
                    {summary.selectedCount} <span className="text-xs font-normal text-slate-500">/ {summary.totalGroups}</span>
                  </div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <div className="text-[11px] text-emerald-700">Geçerli / Hatalı</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums">
                    {summary.validCount}{' '}
                    {summary.invalidCount > 0 && (
                      <span className="text-xs font-semibold text-rose-600">· {summary.invalidCount} hatalı</span>
                    )}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[11px] text-slate-500">Brüt Toplam</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums">{formatMoney(summary.gross)}</div>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <div className="text-[11px] text-amber-700">Toplam Kesinti</div>
                  <div className="text-base font-bold text-amber-700 tabular-nums">-{formatMoney(summary.deduction)}</div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <div className="text-[11px] text-emerald-700">Net Ödenecek</div>
                  <div className="text-base font-bold text-emerald-800 tabular-nums">{formatMoney(summary.net)}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Aktarım Önizlemesi ({summary.lineCount} ürün kalemi)
                  </div>
                  <button
                    type="button"
                    onClick={resetState}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Dosyayı Temizle
                  </button>
                </div>

                <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 z-10">
                      <tr>
                        <th className="py-2.5 px-3 w-9 text-center">
                          <button
                            type="button"
                            onClick={toggleAllValid}
                            className="text-emerald-700 hover:text-emerald-900"
                            title="Tüm geçerli kayıtları seç / kaldır"
                          >
                            {selectedValidGroups.length === validGroups.length && validGroups.length > 0 ? (
                              <CheckSquare className="w-4 h-4" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        </th>
                        <th className="py-2.5 px-3">Fiş No / Tarih</th>
                        <th className="py-2.5 px-3">Müstahsil / TCKN</th>
                        <th className="py-2.5 px-3">Ürün Kalemleri &amp; Stok</th>
                        <th className="py-2.5 px-3">Depo / Ödeme</th>
                        <th className="py-2.5 px-3 text-right">Brüt / Kesinti / Net</th>
                        <th className="py-2.5 px-3">Durum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupedReceipts.map((g) => {
                        const isValid = g.errors.length === 0;
                        const isSelected = isValid && !deselectedGroupKeys.has(g.groupKey);
                        const r = g.receipt;
                        return (
                          <tr
                            key={g.groupKey}
                            className={`${
                              !isValid
                                ? 'bg-rose-50/60'
                                : isSelected
                                  ? 'bg-white hover:bg-emerald-50/30'
                                  : 'bg-slate-50/60 opacity-60'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center align-top">
                              <input
                                type="checkbox"
                                disabled={!isValid}
                                checked={isSelected}
                                onChange={() => toggleGroup(g.groupKey)}
                                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:opacity-30"
                              />
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-mono font-semibold text-slate-900">{r.purchaseRefNo}</div>
                              <div className="text-[11px] text-slate-500">{r.date}</div>
                              <div className="text-[10px] text-slate-400">
                                Satır: {g.rowNumbers.join(', ')}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-semibold text-slate-900">{r.producerName || '-'}</div>
                              <div className="font-mono text-[11px] text-slate-500">{r.producerTaxNumber || '-'}</div>
                              {g.matchedCustomerName ? (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-medium">
                                  Cari Eşleşti
                                </span>
                              ) : (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                  {processCariEntry && autoCreateMissingProducerCari ? 'Yeni Cari Açılacak' : 'Harici Üretici'}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 align-top max-w-[260px]">
                              <div className="space-y-0.5">
                                {r.items.slice(0, 3).map((it, i) => (
                                  <div key={i} className="truncate text-slate-700">
                                    <span className="font-medium">{it.productName}</span>{' '}
                                    <span className="text-slate-500">
                                      ({it.quantity} {it.unit} × {it.unitPrice.toLocaleString('tr-TR')} ₺)
                                    </span>
                                  </div>
                                ))}
                                {r.items.length > 3 && (
                                  <div className="text-[10px] text-slate-500">+{r.items.length - 3} kalem daha</div>
                                )}
                              </div>
                              <div className="text-[10px] mt-1 flex flex-wrap gap-1">
                                {g.matchedProductsCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                                    {g.matchedProductsCount} stok eşleşti
                                  </span>
                                )}
                                {g.unmatchedProductsCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                                    {g.unmatchedProductsCount}{' '}
                                    {createMissingProducts ? 'yeni kart açılacak' : 'stok dışı'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <div className="font-medium text-slate-800">{r.warehouseName}</div>
                              <div className="text-[11px] text-slate-500">{r.paymentMethod}</div>
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono whitespace-nowrap">
                              <div className="text-slate-700">{formatMoney(r.grossTotal)}</div>
                              <div className="text-[11px] text-amber-700">-{formatMoney(r.deductionTotal)}</div>
                              <div className="font-bold text-emerald-700">{formatMoney(r.netPayable)}</div>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              {isValid ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                                  <CheckCircle2 className="w-3 h-3" /> Hazır
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold text-[11px]">
                                    <AlertTriangle className="w-3 h-3" /> Hatalı
                                  </span>
                                  <div className="text-[10px] text-rose-600 max-w-[180px]">
                                    {g.errors.join(' • ')}
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            {summary.selectedCount > 0 ? (
              <span>
                <strong className="text-slate-800">{summary.selectedCount}</strong> adet müstahsil alışı aktarıma hazır (Net:{' '}
                <strong className="text-emerald-700">{formatMoney(summary.net)}</strong>)
              </span>
            ) : (
              <span>Başlamak için örnek şablonu indirin veya Excel dosyanızı yükleyin.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetState();
                onClose();
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              Vazgeç
            </button>
            <button
              type="button"
              disabled={summary.selectedCount === 0}
              onClick={() => handleSubmit(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Alışları İçeri Aktar (Taslak)
            </button>
            <button
              type="button"
              disabled={summary.selectedCount === 0}
              onClick={() => handleSubmit(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              İçeri Aktar &amp; Toplu E-MM Gönder ({summary.selectedCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
