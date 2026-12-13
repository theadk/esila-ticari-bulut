import React, { useState, useEffect } from "react";
import {  
ThermalEArsiv } from "./ThermalEArsiv";
import { QRCodeSVG } from "qrcode.react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { 
  Palette, FileText,
  FileJson,
  Download,
  Send,
  MoreHorizontal,
  CheckCircle,
  Clock,
  Printer,
  Eye,
  X,
  Edit,
  Trash2,
  Upload,
  Check,
  Warehouse as WarehouseIcon,
  RefreshCw,
  Search,
  Ban,
  ThumbsUp,
  ThumbsDown,
  ShieldCheck,
  CloudDownload,
  AlertTriangle,
  Activity,
  Layers,
  Play,
  RotateCcw,
} from "lucide-react";
import { XMLParser } from "fast-xml-parser";
import { useAppStore } from "../lib/store";
import { api, apiFetch, invalidateApiCache } from "../lib/api";
import { InvoiceTemplateEditor } from "../components/InvoiceTemplateEditor";
import { Pagination } from "../components/Pagination";
import { hasPermission } from '../lib/permissions';
import * as XLSX from "xlsx";
import toast from "react-hot-toast";

const toArray = <T,>(val: T | T[] | undefined | null): T[] => {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
};

const getXmlNode = (obj: any, localName: string): any => {
  if (!obj || typeof obj !== 'object') return undefined;
  if (obj[localName] !== undefined) return obj[localName];
  if (obj[`cbc:${localName}`] !== undefined) return obj[`cbc:${localName}`];
  if (obj[`cac:${localName}`] !== undefined) return obj[`cac:${localName}`];
  const suffix = `:${localName}`;
  const matchedKey = Object.keys(obj).find((k) => k === localName || k.endsWith(suffix));
  return matchedKey ? obj[matchedKey] : undefined;
};

const getXmlVal = (obj: any): string => {
  if (obj === undefined || obj === null) return '';
  if (Array.isArray(obj)) {
    return obj.map(getXmlVal).filter(Boolean).join(' ').trim();
  }
  if (typeof obj === 'object') {
    if (obj['#text'] !== undefined && obj['#text'] !== null) {
      return String(obj['#text']).trim();
    }
    return '';
  }
  return String(obj).trim();
};

const parseXmlNumber = (val: any, fallback = 0): number => {
  const raw = getXmlVal(val);
  if (!raw) return fallback;
  const cleaned = raw.includes(',') && !raw.includes('.') ? raw.replace(',', '.') : raw.replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

const mapUblUnit = (unitCode?: string): string => {
  const code = String(unitCode || '').trim().toUpperCase();
  if (!code || code === 'C62' || code === 'NIU' || code === 'EA' || code === 'PCE' || code === 'ADET') return 'Adet';
  if (code === 'KGM' || code === 'KG') return 'Kg';
  if (code === 'GRM' || code === 'GR') return 'Gr';
  if (code === 'MTR' || code === 'M') return 'Metre';
  if (code === 'LTR' || code === 'LT') return 'Litre';
  if (code === 'BX' || code === 'CT') return 'Kutu';
  if (code === 'PK' || code === 'PA') return 'Paket';
  if (code === 'SET') return 'Takım';
  if (code === 'MTK') return 'm²';
  if (code === 'MTQ') return 'm³';
  return unitCode || 'Adet';
};

const parseUblXmlToInvoice = (xmlText: string, existingProducts: any[] = []): any | null => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    trimValues: true,
  });
  const jsonObj = parser.parse(xmlText);

  let invoiceData: any = null;
  const rootKey = Object.keys(jsonObj || {}).find((k) => k === 'Invoice' || k.endsWith(':Invoice') || k.includes('Invoice'));
  if (rootKey) {
    invoiceData = jsonObj[rootKey];
  }
  if (!invoiceData || typeof invoiceData !== 'object') return null;

  const invId = getXmlVal(getXmlNode(invoiceData, 'ID')) || `GELEN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const issueDate = getXmlVal(getXmlNode(invoiceData, 'IssueDate')) || new Date().toISOString().split('T')[0];

  let dueDate = getXmlVal(getXmlNode(invoiceData, 'DueDate'));
  if (!dueDate) {
    const paymentMeansList = toArray(getXmlNode(invoiceData, 'PaymentMeans'));
    for (const pm of paymentMeansList) {
      const pDate = getXmlVal(getXmlNode(pm, 'PaymentDueDate'));
      if (pDate) {
        dueDate = pDate;
        break;
      }
    }
  }

  const uuid = getXmlVal(getXmlNode(invoiceData, 'UUID'));
  const orderId = getXmlVal(getXmlNode(getXmlNode(invoiceData, 'OrderReference'), 'ID'));
  const note = getXmlVal(getXmlNode(invoiceData, 'Note'));
  const currency = getXmlVal(getXmlNode(invoiceData, 'DocumentCurrencyCode')) || 'TRY';
  const exchangeRate = parseXmlNumber(getXmlNode(getXmlNode(invoiceData, 'PricingExchangeRate'), 'CalculationRate'), 1) || 1;

  const supplierPartyWrapper = getXmlNode(invoiceData, 'AccountingSupplierParty');
  const supplierNode = getXmlNode(supplierPartyWrapper, 'Party') || supplierPartyWrapper;

  let supplierName = getXmlVal(getXmlNode(getXmlNode(supplierNode, 'PartyName'), 'Name'));
  if (!supplierName) {
    supplierName = getXmlVal(getXmlNode(getXmlNode(supplierNode, 'PartyLegalEntity'), 'RegistrationName'));
  }
  if (!supplierName) {
    const person = getXmlNode(supplierNode, 'Person');
    if (person) {
      const firstName = getXmlVal(getXmlNode(person, 'FirstName'));
      const familyName = getXmlVal(getXmlNode(person, 'FamilyName'));
      supplierName = `${firstName} ${familyName}`.trim();
    }
  }
  if (!supplierName) supplierName = 'Bilinmeyen Satıcı';

  let supplierTaxNumber = '';
  const partyIdentifications = toArray(getXmlNode(supplierNode, 'PartyIdentification'));
  for (const pid of partyIdentifications) {
    const idNode = getXmlNode(pid, 'ID');
    const scheme = String(idNode?.['@_schemeID'] || '').toUpperCase();
    const idVal = getXmlVal(idNode);
    if (idVal && (scheme === 'VKN' || scheme === 'TCKN' || /^\d{10,11}$/.test(idVal))) {
      supplierTaxNumber = idVal;
      break;
    }
  }
  if (!supplierTaxNumber) {
    const partyTaxSchemes = toArray(getXmlNode(supplierNode, 'PartyTaxScheme'));
    for (const pts of partyTaxSchemes) {
      const cmpId = getXmlVal(getXmlNode(pts, 'CompanyID'));
      if (cmpId) {
        supplierTaxNumber = cmpId;
        break;
      }
    }
  }

  let supplierTaxOffice = '';
  const taxSchemesInfo = toArray(getXmlNode(supplierNode, 'PartyTaxScheme'));
  for (const pts of taxSchemesInfo) {
    const tOffice = getXmlVal(getXmlNode(getXmlNode(pts, 'TaxScheme'), 'Name'));
    if (tOffice) {
      supplierTaxOffice = tOffice;
      break;
    }
  }

  const postalAddress = getXmlNode(supplierNode, 'PostalAddress');
  const supplierCity = getXmlVal(getXmlNode(postalAddress, 'CityName'));
  const supplierDistrict = getXmlVal(getXmlNode(postalAddress, 'CitySubdivisionName'));
  const streetParts = [
    getXmlVal(getXmlNode(postalAddress, 'StreetName')),
    getXmlVal(getXmlNode(postalAddress, 'BuildingName')),
    getXmlVal(getXmlNode(postalAddress, 'BuildingNumber')),
    getXmlVal(getXmlNode(postalAddress, 'Room')),
  ].filter(Boolean);
  const supplierAddress = streetParts.join(' ').trim();
  const contactNode = getXmlNode(supplierNode, 'Contact');
  const supplierPhone = getXmlVal(getXmlNode(contactNode, 'Telephone'));
  const supplierEmail = getXmlVal(getXmlNode(contactNode, 'ElectronicMail'));

  const legalTotalNode = getXmlNode(invoiceData, 'LegalMonetaryTotal');
  const payableAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'PayableAmount'), 0);
  const taxExclusiveAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'TaxExclusiveAmount'), 0);
  const taxInclusiveAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'TaxInclusiveAmount'), payableAmount);

  let taxTotal = 0;
  const taxTotals = toArray(getXmlNode(invoiceData, 'TaxTotal'));
  if (taxTotals.length > 0) {
    taxTotal = parseXmlNumber(getXmlNode(taxTotals[0], 'TaxAmount'), 0);
  }
  if (!taxTotal && taxInclusiveAmount && taxExclusiveAmount) {
    taxTotal = Math.max(0, Number((taxInclusiveAmount - taxExclusiveAmount).toFixed(2)));
  }

  const invoiceLines = toArray(getXmlNode(invoiceData, 'InvoiceLine'));
  const parsedItems = invoiceLines.map((line: any) => {
    const item = getXmlNode(line, 'Item');
    const name =
      getXmlVal(getXmlNode(item, 'Name')) ||
      getXmlVal(getXmlNode(item, 'Description')) ||
      'Bilinmeyen Ürün';
    const sellersId = getXmlVal(getXmlNode(getXmlNode(item, 'SellersItemIdentification'), 'ID'));
    const buyersId = getXmlVal(getXmlNode(getXmlNode(item, 'BuyersItemIdentification'), 'ID'));
    const standardId = getXmlVal(getXmlNode(getXmlNode(item, 'StandardItemIdentification'), 'ID'));
    const itemCode = sellersId || buyersId || standardId || '';
    const itemBarcode = standardId || sellersId || buyersId || '';

    const unitObj = getXmlNode(line, 'InvoicedQuantity');
    const qty = parseXmlNumber(unitObj, 1) || 1;
    const unit = mapUblUnit(unitObj?.['@_unitCode']);

    let netPrice = parseXmlNumber(getXmlNode(getXmlNode(line, 'Price'), 'PriceAmount'), 0);
    if (!netPrice && qty > 0) {
      const lineExtAmt = parseXmlNumber(getXmlNode(line, 'LineExtensionAmount'), 0);
      if (lineExtAmt > 0) {
        netPrice = lineExtAmt / qty;
      }
    }

    let taxRate = 0;
    const lineTaxTotals = toArray(getXmlNode(line, 'TaxTotal'));
    for (const ltt of lineTaxTotals) {
      const taxSubtotals = toArray(getXmlNode(ltt, 'TaxSubtotal'));
      for (const sub of taxSubtotals) {
        const percent = parseXmlNumber(getXmlNode(getXmlNode(sub, 'TaxCategory'), 'Percent'), NaN);
        const directPercent = parseXmlNumber(getXmlNode(sub, 'Percent'), NaN);
        const resolved = Number.isFinite(percent) ? percent : directPercent;
        if (Number.isFinite(resolved) && resolved >= 0) {
          taxRate = resolved;
          if (resolved > 0) break;
        }
      }
      if (taxRate > 0) break;
    }

    const matchedProduct = (existingProducts || []).find((p: any) =>
      (sellersId && (String(p.code || '') === sellersId || String(p.barcode || '') === sellersId)) ||
      (buyersId && (String(p.code || '') === buyersId || String(p.barcode || '') === buyersId)) ||
      (standardId && (String(p.code || '') === standardId || String(p.barcode || '') === standardId)) ||
      (name && p.name && String(p.name).trim().toLowerCase() === name.trim().toLowerCase())
    );

    const taxInclusivePrice = Number((netPrice * (1 + taxRate / 100)).toFixed(4));

    return {
      productId: matchedProduct?.id,
      code: itemCode,
      barcode: itemBarcode,
      productName: name,
      quantity: qty,
      unit,
      netPrice: Number(netPrice.toFixed(4)),
      price: Number.isFinite(taxInclusivePrice) ? taxInclusivePrice : 0,
      taxRate,
    };
  });

  const finalAmount = payableAmount || taxInclusiveAmount || 0;

  return {
    id: invId,
    uuid,
    orderId,
    note,
    currency,
    exchangeRate,
    customerName: supplierName,
    supplierTaxNumber,
    supplierTaxOffice,
    supplierAddress,
    supplierCity,
    supplierDistrict,
    supplierPhone,
    supplierEmail,
    amount: finalAmount,
    type: 'Gelen Fatura',
    scenario: getXmlVal(getXmlNode(invoiceData, 'ProfileID')) || 'TEMELFATURA',
    invoiceType: getXmlVal(getXmlNode(invoiceData, 'InvoiceTypeCode')) || 'SATIS',
    date: issueDate,
    dueDate,
    status: 'Onaylandı',
    isProcessed: false,
    xmlContent: xmlText,
    items: parsedItems,
    subTotal: taxExclusiveAmount,
    taxTotal,
    total: finalAmount,
  };
};

export const EFatura: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => String(u.id) === String(localStorage.getItem('esila_user_id'))) || store.users[0];
  const canView = hasPermission(currentUser, 'efatura', 'view');
  const canCreate = hasPermission(currentUser, 'efatura', 'create');
  const canEdit = hasPermission(currentUser, 'efatura', 'edit');
  const canDelete = hasPermission(currentUser, 'efatura', 'delete');

  const [activeTab, setActiveTab] = useState<"Taslak" | "Giden" | "Gelen" | "Kuyruk" | "Şablon">(
    "Taslak",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewInvoice, setPreviewInvoice] = useState<any>(null);
  const [editInvoice, setEditInvoice] = useState<any>(null);
  const [printType, setPrintType] = useState<'A4' | '80mm' | 'XML'>('A4');

  const invoices = store.eInvoices || [];

  const [isQuerying, setIsQuerying] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);

  const defaultEndDate = new Date().toISOString().slice(0, 10);
  const defaultStartDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [syncStartDate, setSyncStartDate] = useState(defaultStartDate);
  const [syncEndDate, setSyncEndDate] = useState(defaultEndDate);
  const [isSyncingInbox, setIsSyncingInbox] = useState(false);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [isSendingId, setIsSendingId] = useState<string | null>(null);
  const [isBulkSending, setIsBulkSending] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [creditInfo, setCreditInfo] = useState<{ remainCredit: number; totalCredit: number } | null>(null);
  const [isLoadingCredit, setIsLoadingCredit] = useState(false);

  const [isTaxpayerModalOpen, setIsTaxpayerModalOpen] = useState(false);
  const [taxpayerVknInput, setTaxpayerVknInput] = useState("");
  const [isCheckingTaxpayer, setIsCheckingTaxpayer] = useState(false);
  const [taxpayerResult, setTaxpayerResult] = useState<any>(null);

  const [cancelModalInvoice, setCancelModalInvoice] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState("Müşteri talebi ile iptal");
  const [isCancelling, setIsCancelling] = useState(false);

  const [appResponseModal, setAppResponseModal] = useState<{ invoice: any; responseCode: 'KABUL' | 'RED' } | null>(null);
  const [appResponseReason, setAppResponseReason] = useState("");
  const [isSendingAppResponse, setIsSendingAppResponse] = useState(false);

  const persistInvoiceRecord = async (updatedInv: any, oldId?: string) => {
    try {
      await apiFetch("/api/e_invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedInv),
      });
      if (oldId && String(oldId) !== String(updatedInv.id)) {
        await apiFetch(`/api/e_invoices/${encodeURIComponent(String(oldId))}`, {
          method: "DELETE",
        }).catch(() => {});
      }
      invalidateApiCache();
    } catch (err) {
      console.error("Fatura DB kayıt hatası:", err);
    }
  };

  const handleLoadCredit = async (silent = false) => {
    if (!store.settings.efatura_username) {
      if (!silent) toast.error("Esila Efatura bilgileri eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.");
      return;
    }
    setIsLoadingCredit(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.success) {
        setCreditInfo({
          remainCredit: Number(data.remainCredit) || 0,
          totalCredit: Number(data.totalCredit) || 0,
        });
        if (!silent) toast.success(`Kalan Kontör: ${Number(data.remainCredit || 0).toLocaleString("tr-TR")}`);
      } else if (!silent) {
        toast.error(data.error || "Kontör bilgisi alınamadı.");
      }
    } catch (err: any) {
      if (!silent) toast.error("Esila Efatura bağlantı hatası: " + (err?.message || ""));
    } finally {
      setIsLoadingCredit(false);
    }
  };

  useEffect(() => {
    if (store.settings.efatura_username && creditInfo === null && !isLoadingCredit) {
      handleLoadCredit(true);
    }
  }, [store.settings.efatura_username]);

  const handleCheckTaxpayer = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanVkn = taxpayerVknInput.replace(/\D/g, "");
    if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
      toast.error("Lütfen 10 haneli VKN veya 11 haneli TCKN giriniz.");
      return;
    }
    setIsCheckingTaxpayer(true);
    setTaxpayerResult(null);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/check-taxpayer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vkn: cleanVkn }),
      });
      const data = await res.json();
      if (data.success) {
        setTaxpayerResult(data);
      } else {
        toast.error(data.error || "Mükellef sorgulanamadı.");
      }
    } catch (err: any) {
      toast.error("Sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsCheckingTaxpayer(false);
    }
  };

  const [outboxStatusFilter, setOutboxStatusFilter] = useState<'Tümü' | 'Bekleyen' | 'Onaylandı' | 'Reddedildi' | 'Hatalı'>('Tümü');
  const [singleQueryInput, setSingleQueryInput] = useState("");
  const [singleQueryChannel, setSingleQueryChannel] = useState<"E-Fatura" | "E-Arşiv">("E-Fatura");
  const [isSingleQuerying, setIsSingleQuerying] = useState(false);
  const [singleQueryResult, setSingleQueryResult] = useState<any>(null);
  const [queryingInvoiceId, setQueryingInvoiceId] = useState<string | null>(null);
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [lastQuerySummary, setLastQuerySummary] = useState<{
    checkedAt: string;
    totalQueried: number;
    updatedCount: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    errorCount: number;
    notFoundCount: number;
    issues: Array<{ id: string; message: string }>;
  } | null>(null);

  const [queueJobs, setQueueJobs] = useState<any[]>([]);
  const [queueStats, setQueueStats] = useState({
    total: 0,
    pending: 0,
    processing: 0,
    retryWait: 0,
    completed: 0,
    failed: 0,
  });
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);
  const [isEnqueuing, setIsEnqueuing] = useState(false);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const prevCompletedRef = React.useRef<number>(0);

  const refreshEInvoicesFromDb = async () => {
    try {
      invalidateApiCache();
      const res = await apiFetch("/api/e_invoices");
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          store.hydrateEInvoices(list);
        }
      }
    } catch {
      // ignore refresh error
    }
  };

  const loadQueue = async (silent = true) => {
    if (!silent) setIsLoadingQueue(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue");
      const data = await res.json();
      if (data.success) {
        setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
        const nextStats = data.stats || {
          total: 0,
          pending: 0,
          processing: 0,
          retryWait: 0,
          completed: 0,
          failed: 0,
        };
        setQueueStats(nextStats);
        if (nextStats.completed > prevCompletedRef.current) {
          refreshEInvoicesFromDb();
        }
        prevCompletedRef.current = nextStats.completed;
      }
    } catch {
      // ignore polling error
    } finally {
      if (!silent) setIsLoadingQueue(false);
    }
  };

  useEffect(() => {
    loadQueue(true);
  }, []);

  useEffect(() => {
    const hasActive = queueStats.pending > 0 || queueStats.processing > 0 || queueStats.retryWait > 0;
    if (!hasActive && activeTab !== "Kuyruk") return;
    const timer = window.setInterval(() => {
      loadQueue(true);
    }, hasActive ? 4000 : 12000);
    return () => window.clearInterval(timer);
  }, [activeTab, queueStats.pending, queueStats.processing, queueStats.retryWait]);

  const handleToggleAutoQueue = (enabled: boolean) => {
    if (store.setSettings) {
      store.setSettings({
        ...store.settings,
        efatura_auto_queue: enabled,
      });
    }
    toast.success(
      enabled
        ? "Otomatik kuyruğa alma açıldı. Bekleyen taslak faturalar arka planda otomatik gönderilecektir."
        : "Otomatik kuyruğa alma kapatıldı."
    );
    if (enabled) {
      handleEnqueueAllDrafts(true);
    }
  };

  const buildQueueEntryForInvoice = (inv: any) => {
    const order = store.orders?.find((o) => o.id === inv.orderId);
    const customer = store.customers?.find(
      (c) => c.name === inv.customerName || c.companyName === inv.customerName || c.id === order?.customerId
    );
    const invoiceItems =
      Array.isArray(inv.items) && inv.items.length > 0 ? inv.items : order?.items || [];
    return {
      invoice: inv,
      customer: customer || { name: inv.customerName },
      items: invoiceItems,
      autoDetectChannel: true,
      maxAttempts: 3,
    };
  };

  const handleEnqueueInvoices = async (targetInvoices: any[], switchToQueue = false) => {
    const drafts = targetInvoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (drafts.length === 0) {
      toast.error("Kuyruğa alınacak bekleyen taslak fatura bulunamadı.");
      return;
    }
    if (!store.settings.efatura_username) {
      toast.error("Esila Efatura bilgileri eksik. Lütfen Ayarlar > E-Fatura sekmesinden tanımlayınız.");
      return;
    }
    setIsEnqueuing(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/enqueue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: drafts.map(buildQueueEntryForInvoice),
          processNow: true,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Faturalar kuyruğa alınamadı.");
        return;
      }
      setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
      if (data.stats) setQueueStats(data.stats);
      toast.success(
        `${data.enqueuedCount} adet fatura gönderim kuyruğuna alındı.${data.skippedCount > 0 ? ` (${data.skippedCount} zaten sırada)` : ""}`
      );
      setSelectedIds([]);
      if (switchToQueue) setActiveTab("Kuyruk");
    } catch (err: any) {
      toast.error("Kuyruğa alma hatası: " + (err?.message || ""));
    } finally {
      setIsEnqueuing(false);
    }
  };

  const handleEnqueueAllDrafts = async (silentIfEmpty = false) => {
    const allDrafts = invoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (allDrafts.length === 0) {
      if (!silentIfEmpty) toast.error("Kuyruğa alınacak taslak fatura bulunmuyor.");
      return;
    }
    await handleEnqueueInvoices(allDrafts, !silentIfEmpty);
  };

  const handleProcessQueueNow = async () => {
    setIsProcessingQueue(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Kuyruk çalıştırılamadı.");
        return;
      }
      setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
      if (data.stats) setQueueStats(data.stats);
      await refreshEInvoicesFromDb();
      toast.success(
        data.processed > 0
          ? `Kuyruk işlendi: ${data.succeeded} gönderildi, ${data.failed} tekrar/hatalı.`
          : "Şu an gönderime hazır bekleyen kayıt bulunmuyor."
      );
      if (data.succeeded > 0) handleLoadCredit(true);
    } catch (err: any) {
      toast.error("Kuyruk işleme hatası: " + (err?.message || ""));
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleRetryQueue = async (jobId?: string) => {
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jobId ? { jobId } : {}),
      });
      const data = await res.json();
      if (data.success) {
        setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
        if (data.stats) setQueueStats(data.stats);
        toast.success(`${data.retriedCount || 0} kayıt yeniden gönderim sırasına alındı.`);
      } else {
        toast.error(data.error || "Yeniden deneme başlatılamadı.");
      }
    } catch (err: any) {
      toast.error("Yeniden deneme hatası: " + (err?.message || ""));
    }
  };

  const handleRemoveQueueJob = async (jobId: string) => {
    try {
      const res = await apiFetch(`/api/kolayentegrasyon/queue/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.jobs) setQueueJobs(data.jobs);
      if (data.stats) setQueueStats(data.stats);
      toast.success("Kayıt kuyruktan kaldırıldı.");
    } catch {
      toast.error("Kayıt kaldırılamadı.");
    }
  };

  const handleClearCompletedQueue = async () => {
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/clear-completed", {
        method: "POST",
      });
      const data = await res.json();
      if (data.jobs) setQueueJobs(data.jobs);
      if (data.stats) setQueueStats(data.stats);
      toast.success(`${data.clearedCount || 0} tamamlanan kayıt temizlendi.`);
    } catch {
      toast.error("Tamamlananlar temizlenemedi.");
    }
  };

  const activeQueueCount = queueStats.pending + queueStats.processing + queueStats.retryWait;
  const draftCount = invoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura").length;

  useEffect(() => {
    setSelectedIds([]);
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "Giden" && !hasQueried && store.settings.efatura_username) {
      setHasQueried(true);
      const needsQuery = invoices.filter((inv) => inv.type !== "Gelen Fatura" && ["Gönderildi", "Bekliyor"].includes(inv.status));
      if (needsQuery.length > 0) {
        handleQueryStatus(true, "pending");
      }
    }
  }, [activeTab, invoices, hasQueried, store.settings.efatura_username]);

  useEffect(() => {
    if (!autoPollEnabled || activeTab !== "Giden" || !store.settings.efatura_username) return;
    const timer = window.setInterval(() => {
      handleQueryStatus(true, "pending");
    }, 60000);
    return () => window.clearInterval(timer);
  }, [autoPollEnabled, activeTab, store.settings.efatura_username, invoices]);

  const handleQueryStatus = async (silent = false, mode: "pending" | "all" | "selected" = "pending") => {
    let targetList: any[] = [];
    if (mode === "selected" || (mode === "pending" && selectedIds.length > 0 && activeTab === "Giden")) {
      targetList = invoices.filter((inv) => selectedIds.includes(inv.id) && inv.type !== "Gelen Fatura" && inv.status !== "Taslak");
    } else if (mode === "all") {
      targetList = invoices.filter((inv) => inv.type !== "Gelen Fatura" && inv.status !== "Taslak");
    } else {
      targetList = invoices.filter((inv) => inv.type !== "Gelen Fatura" && ["Gönderildi", "Bekliyor"].includes(inv.status));
    }

    if (targetList.length === 0) {
      if (!silent) {
        toast.error(
          mode === "all"
            ? "Sorgulanacak giden fatura bulunmamaktadır."
            : "GİB'de bekleyen giden fatura bulunmamaktadır. Tümünü kontrol etmek için 'Tümünü Sorgula' butonunu kullanabilirsiniz."
        );
      }
      return;
    }

    setIsQuerying(true);
    try {
      const allResults: any[] = [];
      for (let i = 0; i < targetList.length; i += 50) {
        const chunk = targetList.slice(i, i + 50);
        const res = await apiFetch("/api/kolayentegrasyon/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoices: chunk.map((inv: any) => ({
              id: inv.id,
              documentId: inv.id,
              uuid: inv.uuid,
              type: inv.type,
              scenario: inv.scenario,
              direction: "outbox",
            })),
          }),
        });
        const data = await res.json();
        if (!data.success) {
          if (!silent) toast.error(data.error || "GİB durum sorgulaması başarısız oldu.");
          return;
        }
        if (Array.isArray(data.results)) {
          allResults.push(...data.results);
        }
      }

      const resultMap = new Map<string, any>();
      for (const r of allResults) {
        if (r.id) resultMap.set(String(r.id), r);
        if (r.uuid) resultMap.set(String(r.uuid), r);
      }

      let updatedCount = 0;
      let approvedCount = 0;
      let pendingCount = 0;
      let rejectedCount = 0;
      let errorCount = 0;
      let notFoundCount = 0;
      const issues: Array<{ id: string; message: string }> = [];

      const updatedInvoices = await Promise.all(
        invoices.map(async (inv: any) => {
          const matched = resultMap.get(String(inv.id)) || (inv.uuid ? resultMap.get(String(inv.uuid)) : null);
          if (!matched) return inv;

          if (!matched.success) {
            notFoundCount++;
            if (matched.error) {
              issues.push({ id: inv.id, message: matched.error });
            }
            return inv;
          }

          updatedCount++;
          const resolvedStatus = matched.status || inv.status;
          if (resolvedStatus === "Onaylandı") approvedCount++;
          else if (resolvedStatus === "Reddedildi") {
            rejectedCount++;
            issues.push({ id: inv.id, message: matched.stateExplanation || matched.cause || "Reddedildi / İptal" });
          } else if (resolvedStatus === "Hatalı") {
            errorCount++;
            issues.push({ id: inv.id, message: matched.stateExplanation || matched.cause || "GİB Hatalı" });
          } else {
            pendingCount++;
          }

          const nextInv = {
            ...inv,
            status: resolvedStatus,
            uuid: matched.documentUUID || inv.uuid,
            gibStatusCode: matched.stateCode || inv.gibStatusCode,
            gibStatusExplanation: matched.stateExplanation || matched.cause || inv.gibStatusExplanation,
            envelopeUUID: matched.envelopeUUID || inv.envelopeUUID,
            responseCode: matched.responseCode || inv.responseCode,
          };
          await persistInvoiceRecord(nextInv);
          return nextInv;
        })
      );

      store.hydrateEInvoices(updatedInvoices);
      setLastQuerySummary({
        checkedAt: new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        totalQueried: targetList.length,
        updatedCount,
        approvedCount,
        pendingCount,
        rejectedCount,
        errorCount,
        notFoundCount,
        issues: issues.slice(0, 6),
      });

      if (!silent) {
        toast.success(`${updatedCount} / ${targetList.length} faturanın güncel GİB durumu güncellendi.`);
      }
    } catch (err: any) {
      if (!silent) toast.error("GİB durum sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsQuerying(false);
    }
  };

  const handleQuerySingleInvoice = async (inv: any) => {
    setQueryingInvoiceId(inv.id);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoices: [
            {
              id: inv.id,
              documentId: inv.id,
              uuid: inv.uuid,
              type: inv.type,
              scenario: inv.scenario,
              direction: "outbox",
            },
          ],
        }),
      });
      const data = await res.json();
      const matched = data?.results?.[0];
      if (!data.success || !matched || !matched.success) {
        toast.error(matched?.error || data?.error || "Belge durumu Esila Efatura'da bulunamadı.");
        return;
      }

      const nextInv = {
        ...inv,
        status: matched.status || inv.status,
        uuid: matched.documentUUID || inv.uuid,
        gibStatusCode: matched.stateCode || inv.gibStatusCode,
        gibStatusExplanation: matched.stateExplanation || matched.cause || inv.gibStatusExplanation,
        envelopeUUID: matched.envelopeUUID || inv.envelopeUUID,
        responseCode: matched.responseCode || inv.responseCode,
      };
      await persistInvoiceRecord(nextInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === inv.id ? nextInv : i)));
      toast.success(
        `${inv.id} güncellendi: ${nextInv.status}${nextInv.gibStatusCode ? ` [${nextInv.gibStatusCode}]` : ""}`
      );
    } catch (err: any) {
      toast.error("Durum sorgulama hatası: " + (err?.message || ""));
    } finally {
      setQueryingInvoiceId(null);
    }
  };

  const handleManualStatusLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = singleQueryInput.trim();
    if (!raw) {
      toast.error("Lütfen sorgulanacak Belge No veya UUID (ETTN) giriniz.");
      return;
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
    const localMatch: any = invoices.find(
      (i: any) => String(i.id).toLowerCase() === raw.toLowerCase() || (i.uuid && String(i.uuid).toLowerCase() === raw.toLowerCase())
    );
    const resolvedChannel =
      localMatch
        ? String(localMatch.type || "").toLowerCase().includes("arşiv") ||
          String(localMatch.type || "").toLowerCase().includes("arsiv") ||
          localMatch.scenario === "EARSIVFATURA"
          ? "E-Arşiv"
          : "E-Fatura"
        : singleQueryChannel;

    setIsSingleQuerying(true);
    setSingleQueryResult(null);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoices: [
            {
              id: isUuid ? localMatch?.id : raw,
              documentId: isUuid ? localMatch?.id : raw,
              uuid: isUuid ? raw : localMatch?.uuid,
              channel: resolvedChannel,
              direction: "outbox",
            },
          ],
        }),
      });
      const data = await res.json();
      const matched = data?.results?.[0];
      if (!data.success || !matched) {
        toast.error(data?.error || "Sorgulama başarısız oldu.");
        return;
      }

      setSingleQueryResult({ ...matched, channel: resolvedChannel, localMatched: Boolean(localMatch) });

      if (matched.success && localMatch) {
        const nextInv = {
          ...localMatch,
          status: matched.status || localMatch.status,
          uuid: matched.documentUUID || localMatch.uuid,
          gibStatusCode: matched.stateCode || localMatch.gibStatusCode,
          gibStatusExplanation: matched.stateExplanation || matched.cause || localMatch.gibStatusExplanation,
          envelopeUUID: matched.envelopeUUID || localMatch.envelopeUUID,
          responseCode: matched.responseCode || localMatch.responseCode,
        };
        await persistInvoiceRecord(nextInv);
        store.hydrateEInvoices(invoices.map((i: any) => (i.id === localMatch.id ? nextInv : i)));
        toast.success(`Kayıtlı fatura (${localMatch.id}) güncel GİB durumuyla güncellendi.`);
      } else if (!matched.success) {
        toast.error(matched.error || "Belge Esila Efatura üzerinde bulunamadı.");
      }
    } catch (err: any) {
      toast.error("Belge sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsSingleQuerying(false);
    }
  };

  const handleSyncInboxFromKolay = async () => {
    setIsSyncingInbox(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: syncStartDate,
          endDate: syncEndDate,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Gelen e-faturalar çekilemedi.");
        return;
      }

      const docs = Array.isArray(data.documents) ? data.documents : [];
      if (docs.length === 0) {
        toast.success("Seçilen tarih aralığında gelen e-fatura bulunamadı.");
        return;
      }

      const existingIds = new Set(invoices.map((i: any) => String(i.id)));
      const existingUuids = new Set(invoices.map((i: any) => String(i.uuid || "")).filter(Boolean));

      const newlyParsed: any[] = [];
      let skippedCount = 0;

      for (const doc of docs) {
        const docId = String(doc.documentID || "");
        const docUuid = String(doc.documentUUID || "");
        if ((docId && existingIds.has(docId)) || (docUuid && existingUuids.has(docUuid))) {
          skippedCount++;
          continue;
        }

        let parsed: any = null;
        if (doc.xmlContent && doc.xmlContent.includes("<Invoice")) {
          try {
            parsed = parseUblXmlToInvoice(doc.xmlContent, store.products || []);
          } catch (e) {
            console.error("KolayEntegrasyon gelen XML parse hatası:", e);
          }
        }

        if (parsed) {
          parsed.id = docId || parsed.id;
          parsed.uuid = docUuid || parsed.uuid;
          parsed.envelopeUUID = doc.envelopeUUID || "";
          parsed.gibStatusCode = doc.stateCode || "";
          parsed.gibStatusExplanation = doc.stateExplanation || "";
          parsed.responseCode = doc.responseCode || "";
          parsed.status = doc.status || "Onaylandı";
          newlyParsed.push(parsed);
        } else {
          newlyParsed.push({
            id: docId || `GELEN-${Date.now()}`,
            uuid: docUuid,
            envelopeUUID: doc.envelopeUUID || "",
            customerName: doc.sourceTitle || "Bilinmeyen Satıcı",
            supplierTaxNumber: doc.sourceId || "",
            amount: Number(doc.amount) || 0,
            subTotal: Number(doc.subTotal) || 0,
            taxTotal: Number(doc.taxTotal) || 0,
            total: Number(doc.amount) || 0,
            currency: doc.currency || "TRY",
            type: "Gelen Fatura",
            scenario: doc.profile || "TEMELFATURA",
            invoiceType: doc.invoiceType || "SATIS",
            date: doc.issueDate || new Date().toISOString().slice(0, 10),
            status: doc.status || "Onaylandı",
            gibStatusCode: doc.stateCode || "",
            gibStatusExplanation: doc.stateExplanation || "",
            responseCode: doc.responseCode || "",
            isProcessed: false,
            xmlContent: doc.xmlContent || "",
            items: [],
          });
        }
      }

      if (newlyParsed.length > 0) {
        setPendingIncomingInvoices(newlyParsed);
        toast.success(`${newlyParsed.length} yeni gelen fatura çekildi.${skippedCount > 0 ? ` (${skippedCount} mevcut fatura atlandı)` : ""}`);
      } else {
        toast.success(`Tüm faturalar (${skippedCount} adet) sistemde zaten kayıtlı.`);
      }
    } catch (err: any) {
      toast.error("Gelen fatura senkronizasyon hatası: " + (err?.message || ""));
    } finally {
      setIsSyncingInbox(false);
    }
  };

  const handleSyncOutboxFromKolay = async () => {
    setIsSyncingOutbox(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/outbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: syncStartDate,
          endDate: syncEndDate,
          channel: "ALL",
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Giden faturalar portaldaki kayıtlardan çekilemedi.");
        return;
      }

      const docs = Array.isArray(data.documents) ? data.documents : [];
      if (docs.length === 0) {
        toast.success("Seçilen tarih aralığında giden e-fatura / e-arşiv bulunamadı.");
        return;
      }

      let addedCount = 0;
      let updatedCount = 0;
      const mergedList = [...invoices];

      for (const doc of docs) {
        const docId = String(doc.documentID || "");
        const docUuid = String(doc.documentUUID || "");
        const existingIdx = mergedList.findIndex(
          (i: any) =>
            (docId && String(i.id) === docId) ||
            (docUuid && String(i.uuid || "") === docUuid)
        );

        const invoiceTypeLabel = doc.channel === "E-Arşiv" ? "E-Arşiv Fatura" : "E-Fatura";

        if (existingIdx >= 0) {
          const prev: any = mergedList[existingIdx];
          const updated = {
            ...prev,
            uuid: docUuid || prev.uuid,
            status: doc.status || prev.status,
            gibStatusCode: doc.stateCode || prev.gibStatusCode,
            gibStatusExplanation: doc.stateExplanation || prev.gibStatusExplanation,
            envelopeUUID: doc.envelopeUUID || prev.envelopeUUID,
            responseCode: doc.responseCode || prev.responseCode,
            destinationUrn: doc.destinationUrn || prev.destinationUrn,
          };
          mergedList[existingIdx] = updated;
          await persistInvoiceRecord(updated);
          updatedCount++;
        } else {
          const created: any = {
            id: docId || docUuid || `GIDEN-${Date.now()}`,
            uuid: docUuid,
            orderId: "",
            customerName: doc.destinationTitle || doc.destinationId || "Müşteri",
            amount: Number(doc.amount) || 0,
            subTotal: Number(doc.subTotal) || 0,
            taxTotal: Number(doc.taxTotal) || 0,
            total: Number(doc.amount) || 0,
            currency: doc.currency || "TRY",
            type: invoiceTypeLabel,
            scenario: doc.profile || (doc.channel === "E-Arşiv" ? "EARSIVFATURA" : "TEMELFATURA"),
            invoiceType: doc.invoiceType || "SATIS",
            date: doc.issueDate || new Date().toISOString().slice(0, 10),
            status: doc.status || "Gönderildi",
            gibStatusCode: doc.stateCode || "",
            gibStatusExplanation: doc.stateExplanation || "",
            envelopeUUID: doc.envelopeUUID || "",
            destinationUrn: doc.destinationUrn || "",
            responseCode: doc.responseCode || "",
          };
          mergedList.unshift(created);
          await persistInvoiceRecord(created);
          addedCount++;
        }
      }

      store.hydrateEInvoices(mergedList);
      toast.success(`Portal senkronizasyonu tamamlandı: ${addedCount} yeni, ${updatedCount} güncellenen fatura.`);
    } catch (err: any) {
      toast.error("Giden fatura senkronizasyon hatası: " + (err?.message || ""));
    } finally {
      setIsSyncingOutbox(false);
    }
  };

  const handleDownloadOfficialDoc = async (inv: any, format: "PDF" | "XML") => {
    setDownloadingId(`${inv.id}-${format}`);
    try {
      const isIncoming = inv.type === "Gelen Fatura";
      const isEArchive =
        !isIncoming &&
        (String(inv.type || "").toLowerCase().includes("arşiv") ||
          String(inv.type || "").toLowerCase().includes("arsiv") ||
          inv.scenario === "EARSIVFATURA");

      const res = await apiFetch("/api/kolayentegrasyon/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: isEArchive ? "E-Arşiv" : "E-Fatura",
          direction: isIncoming ? "inbox" : "outbox",
          uuid: inv.uuid || "",
          documentId: inv.id,
          format,
        }),
      });
      const data = await res.json();
      if (!data.success || !data.content) {
        toast.error(data.error || `Resmi ${format} belgesi entegratörden alınamadı.`);
        return;
      }

      let blob: Blob;
      const ext = format === "PDF" ? "pdf" : "xml";
      if (format === "PDF" && data.content.base64) {
        const binaryStr = window.atob(String(data.content.base64).replace(/\s+/g, ""));
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: "application/pdf" });
      } else if (data.content.xmlText) {
        blob = new Blob([data.content.xmlText], { type: "application/xml;charset=utf-8" });
      } else if (data.content.base64) {
        const binaryStr = window.atob(String(data.content.base64).replace(/\s+/g, ""));
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: "application/octet-stream" });
      } else {
        toast.error("Belge içeriği boş döndü.");
        return;
      }

      const safeFileBase = String(inv.id || "fatura").replace(/[^a-zA-Z0-9._-]/g, "_");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeFileBase}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Resmi GİB ${format} belgesi indirildi.`);
    } catch (err: any) {
      toast.error(`Belge indirme hatası: ${err?.message || ""}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmCancelInvoice = async () => {
    if (!cancelModalInvoice) return;
    if (!cancelModalInvoice.uuid) {
      toast.error("Bu faturanın GİB UUID (ETTN) bilgisi bulunmadığı için portal üzerinden iptal edilemez.");
      return;
    }
    setIsCancelling(true);
    try {
      const isEArchive =
        String(cancelModalInvoice.type || "").toLowerCase().includes("arşiv") ||
        String(cancelModalInvoice.type || "").toLowerCase().includes("arsiv") ||
        cancelModalInvoice.scenario === "EARSIVFATURA";

      const res = await apiFetch("/api/kolayentegrasyon/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: isEArchive ? "E-Arşiv" : "E-Fatura",
          uuid: cancelModalInvoice.uuid,
          cancelReason: cancelReason.trim() || "Müşteri talebi ile iptal",
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Fatura iptal edilemedi.");
        return;
      }

      const updatedInv = {
        ...cancelModalInvoice,
        status: "Reddedildi",
        gibStatusExplanation: data.explanation || `İptal edildi: ${cancelReason}`,
      };
      await persistInvoiceRecord(updatedInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === cancelModalInvoice.id ? updatedInv : i)));
      toast.success(data.explanation || "Fatura Esila Efatura üzerinde iptal edildi.");
      setCancelModalInvoice(null);
      setCancelReason("Müşteri talebi ile iptal");
    } catch (err: any) {
      toast.error("İptal işlemi hatası: " + (err?.message || ""));
    } finally {
      setIsCancelling(false);
    }
  };

  const handleConfirmAppResponse = async () => {
    if (!appResponseModal) return;
    const { invoice, responseCode } = appResponseModal;
    if (!invoice.uuid) {
      toast.error("Bu gelen faturanın GİB UUID (ETTN) bilgisi eksik.");
      return;
    }
    setIsSendingAppResponse(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/app-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uuid: invoice.uuid,
          responseCode,
          responseExplanation:
            appResponseReason.trim() ||
            (responseCode === "KABUL" ? "Fatura kabul edildi." : "Fatura reddedildi."),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Uygulama yanıtı gönderilemedi.");
        return;
      }

      const updatedInv = {
        ...invoice,
        responseCode,
        status: responseCode === "RED" ? "Reddedildi" : "Onaylandı",
        gibStatusExplanation: data.explanation || `Ticari yanıt: ${responseCode}`,
      };
      await persistInvoiceRecord(updatedInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === invoice.id ? updatedInv : i)));
      toast.success(data.explanation || `Ticari fatura yanıtı (${responseCode}) GİB'e iletildi.`);
      setAppResponseModal(null);
      setAppResponseReason("");
    } catch (err: any) {
      toast.error("Uygulama yanıtı hatası: " + (err?.message || ""));
    } finally {
      setIsSendingAppResponse(false);
    }
  };


  const handleDeleteInvoice = (inv: any, e: React.MouseEvent) => {
    e.stopPropagation();
    
    // Check if it's Gelen Fatura and processed
    const isIncomingProcessed = inv.type === 'Gelen Fatura' && inv.isProcessed;
    const confirmMessage = isIncomingProcessed 
        ? "Bu gelen fatura daha önce işlenmiş. Silerseniz cari hareketlerden, ajanda hatırlatmasından ve stoklardan işlemin GERİ ALINMASINA neden olacaktır. Silmek istediğinize emin misiniz?"
        : "Faturayı silmek istediğinize emin misiniz?";

    if (window.confirm(confirmMessage)) {
      if (isIncomingProcessed) {
        // Find existing transaction to get customerId
        const transactionToRemove = store.transactions?.find(t => t.description?.includes(`(${inv.id})`));
        const amountToRevert = Number(inv.total) || Number(inv.amount) || 0;
        
        // Revert transactions and balance logic for customer accounts
        if (store.transactions && store.setTransactions) {
           store.setTransactions((prev: any) => (prev || []).filter((t: any) => !t.description?.includes(`(${inv.id})`)));
           
           if (transactionToRemove && store.customers && store.setCustomers) {
              store.setCustomers((prev: any) => (prev || []).map((c: any) => 
                 c.id === transactionToRemove.customerId ? { ...c, balance: (Number(c.balance) || 0) + amountToRevert } : c
              ));
           }
        }
        
        // Revert reminders
        if (store.reminderNotes && store.setReminderNotes) {
           store.setReminderNotes(store.reminderNotes.filter(r => r.relatedId !== inv.id));
        }
        
        // Revert stocks (both total stock and warehouseStocks)
        const invItems = Array.isArray(inv.items) ? inv.items : [];
        const invWhName = inv.warehouseName || 'Gelen Fatura';
        if (store.products && store.setProducts && invItems.length > 0) {
           let currentProducts = [...store.products];
           invItems.forEach((item: any) => {
               const qty = Number(item.quantity) || 1;
               const existingProductIndex = currentProducts.findIndex(p => 
                  (item.productId && p.id === item.productId) || 
                  (item.code && (p.code === item.code || p.barcode === item.code)) ||
                  (p.name && item.productName && p.name.trim().toLowerCase() === item.productName.trim().toLowerCase())
               );
               if (existingProductIndex >= 0) {
                   const p = currentProducts[existingProductIndex];
                   const whStocks = Array.isArray(p.warehouseStocks)
                     ? p.warehouseStocks.map((ws: any) =>
                         ws.warehouseId === invWhName
                           ? { ...ws, stock: Math.max(0, (Number(ws.stock) || 0) - qty) }
                           : ws
                       )
                     : [];
                   const newTotalStock = whStocks.length > 0
                     ? whStocks.reduce((sum: number, ws: any) => sum + (Number(ws.stock) || 0), 0)
                     : Math.max(0, (Number(p.stock) || 0) - qty);
                   currentProducts[existingProductIndex] = {
                       ...p,
                       stock: newTotalStock,
                       warehouseStocks: whStocks
                   };
               }
           });
           store.setProducts(currentProducts);
        }
      }

      if (store.setEInvoices) {
        store.setEInvoices(store.eInvoices.filter((i) => String(i.id) !== String(inv.id)));
      }
    }
  };

  const handleEditInvoiceSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInvoice) return;
    if (store.setEInvoices) {
      store.setEInvoices(
        store.eInvoices.map((inv) => (inv.id === editInvoice.id ? editInvoice : inv))
      );
    }
    setEditInvoice(null);
  };

  const [pendingIncomingInvoices, setPendingIncomingInvoices] = useState<any[]>([]);
  const [incomingFilter, setIncomingFilter] = useState<'Tümü' | 'İşlendi' | 'İşlenmedi'>('Tümü');
  const [targetWarehouseName, setTargetWarehouseName] = useState<string>('Gelen Fatura');
  const [isProcessingIncoming, setIsProcessingIncoming] = useState<boolean>(false);

  const outboxInvoices = invoices.filter((inv) => inv.status !== "Taslak" && inv.type !== "Gelen Fatura");
  const outboxStats = {
    total: outboxInvoices.length,
    pending: outboxInvoices.filter((i) => i.status === "Gönderildi" || i.status === "Bekliyor").length,
    approved: outboxInvoices.filter((i) => i.status === "Onaylandı").length,
    rejected: outboxInvoices.filter((i) => i.status === "Reddedildi").length,
    error: outboxInvoices.filter((i) => i.status === "Hatalı").length,
  };

  const filtered = invoices.filter((inv) => {
    if (activeTab === "Taslak") return inv.status === "Taslak" && inv.type !== "Gelen Fatura";
    if (activeTab === "Giden") {
      if (inv.status === "Taslak" || inv.type === "Gelen Fatura") return false;
      if (outboxStatusFilter === "Bekleyen") return inv.status === "Gönderildi" || inv.status === "Bekliyor";
      if (outboxStatusFilter === "Onaylandı") return inv.status === "Onaylandı";
      if (outboxStatusFilter === "Reddedildi") return inv.status === "Reddedildi";
      if (outboxStatusFilter === "Hatalı") return inv.status === "Hatalı";
      return true;
    }
    if (activeTab === "Gelen") {
       if (inv.type !== "Gelen Fatura") return false;
       if (incomingFilter === 'İşlendi') return !!inv.isProcessed;
       if (incomingFilter === 'İşlenmedi') return !inv.isProcessed;
       return true;
    }
    return true;
  });

  const handleXmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const parsedInvoices: any[] = [];

    for (const file of files) {
      try {
        const xmlText = await file.text();
        const parsed = parseUblXmlToInvoice(xmlText, store.products || []);
        if (parsed) {
          parsedInvoices.push(parsed);
        }
      } catch (err) {
        console.error('XML ayrıştırma hatası:', err);
      }
    }

    if (parsedInvoices.length > 0) {
      setPendingIncomingInvoices(parsedInvoices);
    } else {
      toast.error('Geçerli bir e-Fatura formatında XML dosyası bulunamadı.');
    }
    e.target.value = '';
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filtered.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginated = itemsPerPage === -1 ? filtered : filtered.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  const handleSendToPortal = async (invId: string) => {
    const invToP: any = invoices.find((i) => i.id === invId);
    if (!invToP) return;

    setIsSendingId(invId);
    try {
      const order = store.orders?.find((o) => o.id === invToP.orderId);
      const customer = store.customers?.find(
        (c) => c.name === invToP.customerName || c.companyName === invToP.customerName || c.id === order?.customerId,
      );
      const invoiceItems =
        Array.isArray(invToP.items) && invToP.items.length > 0
          ? invToP.items
          : order?.items || [];

      const res = await apiFetch("/api/kolayentegrasyon/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice: invToP,
          customer: customer || { name: invToP.customerName },
          items: invoiceItems,
          autoDetectChannel: true,
        }),
      });

      const data = await res.json();
      if (data.success) {
        const officialId = data.documentID || invToP.id;
        const resolvedType = data.channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";
        const updatedRecord = {
          ...invToP,
          id: officialId,
          uuid: data.documentUUID || invToP.uuid,
          type: resolvedType,
          scenario: data.channel === "E-Arşiv" ? "EARSIVFATURA" : (invToP.scenario || "TEMELFATURA"),
          status: "Gönderildi" as const,
          xmlContent: data.xmlContent || invToP.xmlContent,
          destinationUrn: data.destinationUrn || invToP.destinationUrn || "",
          gibStatusCode: data.code || "0",
          gibStatusExplanation: data.explanation || "Esila Efatura servisine iletildi.",
        };

        await persistInvoiceRecord(updatedRecord, invToP.id);
        const updatedList = invoices.map((i) => (i.id === invId ? updatedRecord : i));
        store.hydrateEInvoices(updatedList);
        toast.success(`${resolvedType} başarıyla gönderildi. Belge No: ${officialId}`);
        handleLoadCredit(true);
      } else {
        toast.error("Gönderim Hatası: " + (data.error || data.explanation || "Bilinmeyen hata"));
      }
    } catch (error: any) {
      toast.error("Sunucuya bağlanılamadı: " + (error?.message || ""));
    } finally {
      setIsSendingId(null);
    }
  };

  const handleBulkSend = async () => {
    if (selectedIds.length === 0) return;

    setIsBulkSending(true);
    let successCount = 0;
    let failCount = 0;
    let lastError = "";
    let newInvoices = [...invoices];

    for (const invId of selectedIds) {
      const invToP: any = newInvoices.find((i) => i.id === invId);
      if (!invToP || invToP.status !== "Taslak") continue;

      try {
        const order = store.orders?.find((o) => o.id === invToP.orderId);
        const customer = store.customers?.find(
          (c) => c.name === invToP.customerName || c.companyName === invToP.customerName || c.id === order?.customerId,
        );
        const invoiceItems =
          Array.isArray(invToP.items) && invToP.items.length > 0
            ? invToP.items
            : order?.items || [];

        const res = await apiFetch("/api/kolayentegrasyon/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoice: invToP,
            customer: customer || { name: invToP.customerName },
            items: invoiceItems,
            autoDetectChannel: true,
          }),
        });
        const data = await res.json();
        if (data.success) {
          successCount++;
          const officialId = data.documentID || invToP.id;
          const resolvedType = data.channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";
          const updatedRecord = {
            ...invToP,
            id: officialId,
            uuid: data.documentUUID || invToP.uuid,
            type: resolvedType,
            scenario: data.channel === "E-Arşiv" ? "EARSIVFATURA" : (invToP.scenario || "TEMELFATURA"),
            status: "Gönderildi" as const,
            xmlContent: data.xmlContent || invToP.xmlContent,
            destinationUrn: data.destinationUrn || invToP.destinationUrn || "",
            gibStatusCode: data.code || "0",
            gibStatusExplanation: data.explanation || "Esila Efatura servisine iletildi.",
          };
          await persistInvoiceRecord(updatedRecord, invToP.id);
          newInvoices = newInvoices.map((i) => (i.id === invId ? updatedRecord : i));
        } else {
          failCount++;
          lastError = data.error || data.explanation || "Gönderim başarısız";
        }
      } catch (e: any) {
        failCount++;
        lastError = e?.message || "Bağlantı hatası";
      }
    }

    store.hydrateEInvoices(newInvoices);
    setSelectedIds([]);
    setIsBulkSending(false);
    if (successCount > 0) {
      toast.success(`${successCount} adet fatura Esila Efatura'ya başarıyla iletildi.${failCount > 0 ? ` (${failCount} hatalı)` : ""}`);
      handleLoadCredit(true);
    } else if (failCount > 0) {
      toast.error(`${failCount} fatura gönderilemedi: ${lastError}`);
    }
  };

  
    const handleExportExcel = () => {
    let invoicesToExport = invoices.filter(inv => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (selectedIds.length > 0) {
      invoicesToExport = invoicesToExport.filter(inv => selectedIds.includes(inv.id));
    }
    if (invoicesToExport.length === 0) {
      alert("Dışa aktarılacak taslak fatura bulunamadı.");
      return;
    }

    const rows: any[] = [];
    invoicesToExport.forEach(inv => {
      const order = store.orders?.find((o) => o.id === inv.orderId);
      const customer = store.customers?.find((c) => c.name === inv.customerName || c.id === order?.customerId);
      const items = (inv as any).items && (inv as any).items.length > 0 ? (inv as any).items : (order?.items || [{ name: 'Hizmet / Ürün', quantity: 1, price: inv.amount || 0, code: 'URUN-01' }]);

      items.forEach((item: any) => {
        rows.push({
          "PARA_BIRI": inv.currency || "TRY",
          "KUR_DEGERI": inv.exchangeRate && inv.exchangeRate !== 1 ? inv.exchangeRate : "",
          "ALICI_VKN": customer?.taxNumber || "1111111111",
          "ALICI_UNVAN": customer?.companyName || customer?.name || inv.customerName || "Esila Test",
          "ALICI_ADI": customer?.name || "Arşiv Fatura",
          "ALICI_SOYAD": "",
          "ILCE": customer?.district || "Çankaya",
          "IL": customer?.city || "Ankara",
          "ULKE": "Türkiye",
          "ADRES": customer?.address || "HÜSAMETTİN...",
          "VERGI_DAIRESI": customer?.taxOffice || "",
          "IADE_FATURA_NO": "",
          "IADE_FATURA_TARIHI": "",
          "IADE_FATURA_DURUMU": "",
          "URUN_ADI": item.name || "Genel Ürün",
          "ALICI_URUN_KODU": item.code || "00123456789",
          "SATICI_URUN_KODU": item.code || "SATICI-001",
          "MIKTAR": item.quantity || 1,
          "BIRIM_FIYATI": item.price || 0,
          "BIRIM": item.unit || "ADET",
          "ISKONTO(%)": item.discount || 0,
          "KDV(%)": item.taxRate || 20,
          "ISTISNA_KODU": "",
          "FATURA_ACIKLAMASI": inv.notes || "AÇIKLAMA",
          "IRSALIYE_NO": "",
          "IRSALIYE_TARIHI": "",
          "GTIP_NUMARASI": "",
          "KDV_TEVKIFATI": "",
          "BUNDAN_SONRAKİ": "DOLDURMASI_GEREKEN_ALAN",
          "WEB_SITESI": "www.esilaticari.com",
          "ODEME_SEKLI": "ODEME_SEKLI",
          "ODEME_DURUMU": "ODEME_DURUMU",
          "ODEME_TARIHI": new Date(inv.date).toLocaleDateString("tr-TR"),
          "TASIYICI_ADI": "",
          "TASIYICI_SOYADI": "",
          "TASIYICI_UNVANI": "",
          "TASIYICI_VKN": "",
          "GONDEREN": "",
          "ALICI_TELEFON_NO": customer?.phone || "905555555555"
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Taslak Faturalar");
    XLSX.writeFile(workbook, `Taslak_Faturalar_Format_${new Date().getTime()}.xlsx`);
  };

const handleBulkPrint = () => {
    if (selectedIds.length === 0) return;
    alert(`${selectedIds.length} adet faturanın PDF çıktıları hazırlanıyor...`);
    // Simulated PDF print delay
    setTimeout(() => {
      window.print();
    }, 500);
  };
  
  const processIncomingInvoices = async (
    targetInvoices: any[],
    selectedWhName?: string
  ): Promise<any[]> => {
    const toProcess = (targetInvoices || []).filter(
      (inv) => inv && inv.type === 'Gelen Fatura' && !inv.isProcessed
    );
    if (toProcess.length === 0) return [];

    setIsProcessingIncoming(true);
    const loadingToast = toast.loading(
      `${toProcess.length} gelen fatura cari, ürün ve depo kayıtlarına işleniyor...`
    );

    try {
      // 1. Ensure target warehouse exists in DB & store
      const desiredWhName = (selectedWhName || targetWarehouseName || 'Gelen Fatura').trim() || 'Gelen Fatura';
      let workingWarehouses: any[] = [];
      try {
        invalidateApiCache('/api/warehouses');
        workingWarehouses = [...(await api.getWarehouses())];
      } catch {
        workingWarehouses = [...(store.warehouses || [])];
      }

      let targetWh = workingWarehouses.find(
        (w: any) =>
          String(w.name || '').trim().toLowerCase() === desiredWhName.toLowerCase() ||
          String(w.id || '') === desiredWhName
      );
      if (!targetWh) {
        const createdWh = await api.addWarehouse({
          id: `WH-${Date.now()}`,
          name: desiredWhName,
          address: '',
          capacity: 0,
        });
        targetWh = createdWh || { id: `WH-${Date.now()}`, name: desiredWhName, address: '', capacity: 0 };
        workingWarehouses.push(targetWh);
      }
      const resolvedWarehouseName = targetWh.name || desiredWhName;

      // 2. Fetch fresh customers & products so we never overwrite or miss existing records
      let workingCustomers: any[] = [...(store.customers || [])];
      try {
        const custRes = await apiFetch('/api/customers');
        if (custRes.ok) {
          const freshCust = await custRes.json();
          if (Array.isArray(freshCust)) {
            workingCustomers = freshCust.map((c: any) => ({ ...c, balance: Number(c.balance) || 0 }));
          }
        }
      } catch {}

      let workingProducts: any[] = [...(store.products || [])];
      try {
        invalidateApiCache('/api/products');
        const freshPrds = await api.getProducts();
        if (Array.isArray(freshPrds)) {
          workingProducts = freshPrds;
        }
      } catch {}

      let workingTransactions: any[] = [...(store.transactions || [])];
      let workingInvoices: any[] = [...(store.eInvoices || [])];
      let workingReminders: any[] = [...(store.reminderNotes || [])];

      let addedProductsCount = 0;
      let updatedProductsCount = 0;
      let processedCount = 0;
      const processedResults: any[] = [];

      for (let invIdx = 0; invIdx < toProcess.length; invIdx++) {
        let inv = { ...toProcess[invIdx] };

        // Recover items / supplier metadata from xmlContent if missing (e.g., older DB rows)
        let invItems: any[] = [];
        if (Array.isArray(inv.items)) {
          invItems = inv.items;
        } else if (typeof inv.items === 'string' && inv.items.trim()) {
          try { invItems = JSON.parse(inv.items); } catch { invItems = []; }
        }
        if ((invItems.length === 0 || !inv.supplierTaxNumber) && inv.xmlContent) {
          const reparsed = parseUblXmlToInvoice(inv.xmlContent, workingProducts);
          if (reparsed) {
            if (invItems.length === 0 && Array.isArray(reparsed.items)) {
              invItems = reparsed.items;
            }
            inv = {
              ...reparsed,
              ...inv,
              supplierTaxNumber: inv.supplierTaxNumber || reparsed.supplierTaxNumber,
              supplierTaxOffice: inv.supplierTaxOffice || reparsed.supplierTaxOffice,
              supplierAddress: inv.supplierAddress || reparsed.supplierAddress,
              supplierCity: inv.supplierCity || reparsed.supplierCity,
              supplierDistrict: inv.supplierDistrict || reparsed.supplierDistrict,
              supplierPhone: inv.supplierPhone || reparsed.supplierPhone,
              supplierEmail: inv.supplierEmail || reparsed.supplierEmail,
              items: invItems,
            };
          }
        }

        const rawAmount = Number(inv.total) || Number(inv.amount) || 0;
        const rate = inv.currency && inv.currency !== 'TRY' && Number(inv.exchangeRate) > 0
          ? Number(inv.exchangeRate)
          : 1;
        const invoiceAmount = Number((rawAmount * rate).toFixed(2));
        const invDate = inv.date
          ? String(inv.date).slice(0, 10)
          : new Date().toISOString().split('T')[0];

        // --- STEP A: CUSTOMER (CARİ) & TRANSACTION (CARİ HAREKET) ---
        const normTax = String(inv.supplierTaxNumber || '').replace(/\D/g, '');
        const normName = String(inv.customerName || '').trim().toLowerCase();

        const existingCustIdx = workingCustomers.findIndex((c: any) => {
          const cTax = String(c.taxNumber || c.tcNo || '').replace(/\D/g, '');
          const cName = String(c.name || '').trim().toLowerCase();
          const cComp = String(c.companyName || '').trim().toLowerCase();
          if (normTax && cTax && normTax === cTax) return true;
          if (normName && (cName === normName || cComp === normName)) return true;
          return false;
        });

        let customerId = '';
        if (existingCustIdx >= 0) {
          const existingCust = workingCustomers[existingCustIdx];
          customerId = existingCust.id;
          const updatedCustomer = {
            ...existingCust,
            balance: Number(((Number(existingCust.balance) || 0) - invoiceAmount).toFixed(2)),
            taxNumber: existingCust.taxNumber || inv.supplierTaxNumber || '',
            taxOffice: existingCust.taxOffice || inv.supplierTaxOffice || '',
            address: existingCust.address || inv.supplierAddress || '',
            city: existingCust.city || inv.supplierCity || '',
            district: existingCust.district || inv.supplierDistrict || '',
            phone: existingCust.phone || inv.supplierPhone || '',
            email: existingCust.email || inv.supplierEmail || '',
          };
          const custPutRes = await apiFetch(`/api/customers/${encodeURIComponent(customerId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedCustomer),
          });
          if (!custPutRes.ok) {
            throw new Error(`Cari güncellenemedi (${inv.customerName})`);
          }
          workingCustomers[existingCustIdx] = updatedCustomer;
        } else {
          customerId = `CUS-${Date.now()}-${invIdx}`;
          const newCustomer = {
            id: customerId,
            customerType: normTax.length === 11 ? ('Şahıs' as const) : ('Tüzel' as const),
            name: inv.customerName || 'Bilinmeyen Satıcı',
            companyName: inv.customerName || 'Bilinmeyen Satıcı',
            email: inv.supplierEmail || '',
            phone: inv.supplierPhone || '',
            address: inv.supplierAddress || '',
            city: inv.supplierCity || '',
            district: inv.supplierDistrict || '',
            taxNumber: inv.supplierTaxNumber || '',
            taxOffice: inv.supplierTaxOffice || '',
            balance: -invoiceAmount,
            type: 'Satıcı' as const,
            status: 'Aktif' as const,
          };
          const custPostRes = await apiFetch('/api/customers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newCustomer),
          });
          if (!custPostRes.ok) {
            throw new Error(`Yeni cari oluşturulamadı (${inv.customerName})`);
          }
          workingCustomers.push(newCustomer);
        }

        // Insert customer transaction AFTER customer is guaranteed persisted in DB
        const existingTx = workingTransactions.find(
          (t: any) =>
            String(t.customerId) === String(customerId) &&
            (t.documentNo === inv.id || t.description?.includes(`(${inv.id})`))
        );
        if (!existingTx) {
          const newTransaction = {
            id: `TR-${Date.now()}-${invIdx}`,
            customerId,
            date: invDate,
            type: 'Alış' as const,
            amount: -invoiceAmount,
            documentNo: inv.id,
            description: `Gelen e-Fatura İşlemi (${inv.id})`,
          };
          const txRes = await apiFetch('/api/customer_transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newTransaction),
          });
          if (!txRes.ok) {
            throw new Error(`Cari hareket işlenemedi (${inv.id})`);
          }
          workingTransactions.push(newTransaction);
        }

        // --- STEP B: PRODUCTS (ÜRÜNLER) & WAREHOUSE STOCKS (DEPO) ---
        const updatedItems: any[] = [];
        for (let itemIdx = 0; itemIdx < invItems.length; itemIdx++) {
          const item = { ...invItems[itemIdx] };
          const qty = Number(item.quantity) || 1;
          const unitPrice = Number(item.price) || 0;
          const itemTaxRate = Number.isFinite(Number(item.taxRate)) ? Number(item.taxRate) : 20;
          const itemName = String(item.productName || 'Gelen Fatura Ürünü').trim();
          const itemCode = String(item.code || '').trim();
          const itemBarcode = String(item.barcode || '').trim();

          const existingProductIndex = workingProducts.findIndex((p: any) =>
            (item.productId && String(p.id) === String(item.productId)) ||
            (itemCode && (String(p.code || '').trim() === itemCode || String(p.barcode || '').trim() === itemCode)) ||
            (itemBarcode && (String(p.barcode || '').trim() === itemBarcode || String(p.code || '').trim() === itemBarcode)) ||
            (itemName && p.name && String(p.name).trim().toLowerCase() === itemName.toLowerCase())
          );

          if (existingProductIndex >= 0) {
            const p = workingProducts[existingProductIndex];
            const whStocks: { warehouseId: string; stock: number }[] = Array.isArray(p.warehouseStocks)
              ? p.warehouseStocks.map((ws: any) => ({
                  warehouseId: String(ws.warehouseId || ''),
                  stock: Number(ws.stock) || 0,
                })).filter((ws: any) => ws.warehouseId)
              : [];

            // Preserve existing legacy stock on original warehouse before appending new warehouse
            if (whStocks.length === 0 && Number(p.stock || 0) > 0 && p.warehouse && p.warehouse !== resolvedWarehouseName) {
              whStocks.push({ warehouseId: p.warehouse, stock: Number(p.stock) });
            }

            const whIndex = whStocks.findIndex((ws) => ws.warehouseId === resolvedWarehouseName);
            if (whIndex >= 0) {
              whStocks[whIndex] = {
                ...whStocks[whIndex],
                stock: Number(whStocks[whIndex].stock || 0) + qty,
              };
            } else {
              whStocks.push({ warehouseId: resolvedWarehouseName, stock: qty });
            }

            const newTotalStock = whStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
            const updatedProduct = {
              ...p,
              stock: newTotalStock,
              purchasePrice: unitPrice > 0 ? Number(unitPrice.toFixed(2)) : (Number(p.purchasePrice) || 0),
              warehouse: p.warehouse || resolvedWarehouseName,
              warehouseStocks: whStocks,
              unit: p.unit || item.unit || 'Adet',
              taxRate: Number.isFinite(Number(p.taxRate)) ? Number(p.taxRate) : itemTaxRate,
            };

            await api.updateProduct(p.id, updatedProduct);
            workingProducts[existingProductIndex] = updatedProduct;
            item.productId = p.id;
            updatedProductsCount++;
          } else {
            const newProdId = `PRD-${Date.now()}-${invIdx}-${itemIdx}-${Math.random().toString(36).slice(2, 6)}`;
            const generatedCode = itemCode || `GF-${Date.now().toString().slice(-5)}-${itemIdx + 1}`;
            const safeSalePrice = unitPrice > 0 ? Number((unitPrice * 1.35).toFixed(2)) : 0;
            const newProduct: any = {
              id: newProdId,
              code: generatedCode,
              barcode: itemBarcode || itemCode || '',
              name: itemName,
              unit: item.unit || 'Adet',
              price: safeSalePrice,
              purchasePrice: Number(unitPrice.toFixed(2)),
              stock: qty,
              category: 'Gelen Fatura',
              brand: '',
              description: `Gelen e-Fatura (${inv.id}) - ${inv.customerName || ''}`,
              warehouse: resolvedWarehouseName,
              warehouseStocks: [{ warehouseId: resolvedWarehouseName, stock: qty }],
              taxRate: itemTaxRate,
              showInQuickSale: false,
            };

            await api.addProduct(newProduct);
            workingProducts.push(newProduct);
            item.productId = newProdId;
            addedProductsCount++;
          }
          updatedItems.push(item);
        }

        // --- STEP C: PERSIST E-INVOICE AS PROCESSED ---
        const processedInvoice = {
          ...inv,
          items: updatedItems,
          isProcessed: true,
          warehouseName: resolvedWarehouseName,
          customerId,
        };
        const invRes = await apiFetch('/api/e_invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(processedInvoice),
        });
        if (!invRes.ok) {
          throw new Error(`Fatura durumu kaydedilemedi (${inv.id})`);
        }

        const existingInvIdx = workingInvoices.findIndex((i: any) => String(i.id) === String(processedInvoice.id));
        if (existingInvIdx >= 0) {
          workingInvoices[existingInvIdx] = processedInvoice;
        } else {
          workingInvoices.push(processedInvoice);
        }
        processedResults.push(processedInvoice);
        processedCount++;

        // --- STEP D: PAYMENT REMINDER NOTE ---
        let paymentDueDate = inv.dueDate;
        if (!paymentDueDate || paymentDueDate === inv.date) {
          const d = new Date(invDate);
          if (!isNaN(d.getTime())) {
            d.setDate(d.getDate() + 7);
            paymentDueDate = d.toISOString().split('T')[0];
          }
        }
        if (paymentDueDate) {
          const existingRem = workingReminders.find((r: any) => r.relatedId === inv.id);
          if (!existingRem) {
            const newReminder: any = {
              id: `NOTE-${Date.now()}-${invIdx}`,
              title: `Fatura Ödemesi: ${inv.customerName || inv.supplierTaxNumber || inv.id}`,
              description: `İşlenen Gelen Fatura (No: ${inv.id}) için ödeme hatırlatması. Vade Tarihi: ${new Date(paymentDueDate).toLocaleDateString('tr-TR')}`,
              date: paymentDueDate,
              notificationTime: '09:00',
              type: 'Ödeme',
              amount: invoiceAmount,
              isCompleted: false,
              relatedId: inv.id,
            };
            await apiFetch('/api/reminder_notes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(newReminder),
            }).catch(console.error);
            workingReminders.push(newReminder);
          }
        }
      }

      // 3. Hydrate all client stores & invalidate API caches cleanly
      store.hydrateWarehouses(workingWarehouses);
      store.hydrateCustomers(workingCustomers);
      store.hydrateTransactions(workingTransactions);
      store.hydrateProducts(workingProducts);
      store.hydrateEInvoices(workingInvoices);
      store.hydrateReminderNotes(workingReminders);
      invalidateApiCache('/api/products');
      invalidateApiCache('/api/warehouses');

      toast.dismiss(loadingToast);
      toast.success(
        `${processedCount} fatura işlendi! Cari güncellendi, ${addedProductsCount} yeni ürün eklendi, ${updatedProductsCount} ürünün "${resolvedWarehouseName}" deposundaki stoğu artırıldı.`,
        { duration: 5500 }
      );
      return processedResults;
    } catch (error: any) {
      toast.dismiss(loadingToast);
      console.error('Gelen fatura işleme hatası:', error);
      toast.error(`Fatura işlenirken hata oluştu: ${error?.message || 'Bilinmeyen hata'}`);
      return [];
    } finally {
      setIsProcessingIncoming(false);
    }
  };

  const handleProcessIncomingInvoice = async (invoiceOverride?: any) => {
    const targetInv = invoiceOverride || previewInvoice;
    if (!targetInv || targetInv.type !== 'Gelen Fatura' || targetInv.isProcessed || isProcessingIncoming) return;

    const results = await processIncomingInvoices([targetInv], targetWarehouseName);
    if (results.length > 0 && previewInvoice && String(previewInvoice.id) === String(targetInv.id)) {
      setPreviewInvoice(results[0]);
    }
  };

  const handleDownloadModalPDF = async () => {
    if (!previewInvoice) return;
    const element = document.getElementById(printType === 'A4' ? 'invoice-preview' : 'invoice-preview-80mm');
    if (!element) return;
    try {
      const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      let pdf;
      if (printType === 'A4') {
        pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      } else {
        const pdfWidth = 80;
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        pdf = new jsPDF('p', 'mm', [pdfWidth, pdfHeight]);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      }
      pdf.save(`Fatura_${previewInvoice.id}.pdf`);
    } catch (e) {
      console.error(e);
      alert('PDF oluşturulurken bir hata oluştu');
    }
  };

  const handleBulkJSONDownload = () => {
    if (selectedIds.length === 0) return;
    const selectedInvoices = invoices.filter((i) => selectedIds.includes(i.id));

    const gibJson = selectedInvoices.map((inv) => {
        const order = store.orders?.find((o) => o.id === inv.orderId);
        const customer = store.customers?.find((c) => c.name === inv.customerName || c.id === order?.customerId);
        
        return {
            "GIB_UBL_TR": {
                "Invoice": {
                    "ID": inv.id,
                    "IssueDate": new Date(inv.date).toISOString().split('T')[0],
                    "InvoiceTypeCode": inv.invoiceType || "SATIS",
                    "ProfileID": inv.scenario,
                    "DocumentCurrencyCode": inv.currency || order?.currency || "TRY",
                    ...((inv.currency || order?.currency) && (inv.currency || order?.currency) !== 'TRY' ? {
                        "PricingExchangeRate": {
                            "SourceCurrencyCode": inv.currency || order?.currency,
                            "TargetCurrencyCode": "TRY",
                            "CalculationRate": inv.exchangeRate || order?.exchangeRate || 1
                        }
                    } : {}),
                    "AccountingSupplierParty": {
                        "Party": {
                            "PartyName": { "Name": store.settings.companyName || "Şirket Adı" },
                            "PartyTaxScheme": { "TaxScheme": { "Name": "VD" }, "CompanyID": store.settings.taxNumber || "1111111111" }
                        }
                    },
                    "AccountingCustomerParty": {
                        "Party": {
                            "PartyName": { "Name": inv.customerName },
                            "PartyTaxScheme": { "TaxScheme": { "Name": customer?.taxOffice || "Müşteri VD" }, "CompanyID": customer?.taxNumber || "2222222222" }
                        }
                    },
                    "LegalMonetaryTotal": {
                        "LineExtensionAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                        "TaxExclusiveAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                        "TaxInclusiveAmount": Number((inv as any).total || inv.amount).toFixed(2),
                        "PayableAmount": Number((inv as any).total || inv.amount).toFixed(2)
                    },
                    "TaxTotal": {
                        "TaxAmount": Number((inv as any).taxTotal || 0).toFixed(2),
                        "TaxSubtotal": {
                            "TaxableAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                            "TaxAmount": Number((inv as any).taxTotal || 0).toFixed(2),
                            "TaxCategory": {
                                "TaxScheme": {
                                    "Name": "KDV",
                                    "TaxTypeCode": "0015"
                                },
                                ...((inv as any).exceptionCode ? {
                                    "TaxExemptionReasonCode": (inv as any).exceptionCode,
                                    "TaxExemptionReason": "Sistem tarafından tanımlanmış istisna"
                                } : {})
                            }
                        }
                    },
                    "InvoiceLine": order?.items.map((item, idx) => ({
                        "ID": (idx + 1).toString(),
                        "InvoicedQuantity": item.quantity,
                        "LineExtensionAmount": item.price * item.quantity,
                        "Item": { "Name": item.productName }
                    })) || []
                }
            }
        };
    });

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(gibJson, null, 2));
    const downloadAnchorNode = document.createElement("a");
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `gib_efatura_export_${new Date().getTime()}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const invoiceOrder = previewInvoice
    ? store.orders?.find((o) => o.id === previewInvoice.orderId)
    : null;
  const invoiceCustomer = previewInvoice
    ? store.customers?.find(
        (c) =>
          (previewInvoice.supplierTaxNumber && c.taxNumber === previewInvoice.supplierTaxNumber) ||
          c.name === previewInvoice.customerName ||
          c.companyName === previewInvoice.customerName ||
          (invoiceOrder && c.id === invoiceOrder.customerId),
      )
    : null;

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-gray-500">
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>E-Fatura modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex justify-between items-start lg:items-center lg:flex-row flex-col gap-3">
        <div>
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-2xl font-bold text-gray-800">
              E-Fatura & E-Arşiv
            </h2>
            <button
              type="button"
              onClick={() => handleLoadCredit(false)}
              disabled={isLoadingCredit}
              title="Esila Efatura kalan kontör bilgisini yenile"
              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={12} className={isLoadingCredit ? "animate-spin" : ""} />
              {creditInfo !== null
                ? `Kontör: ${creditInfo.remainCredit.toLocaleString("tr-TR")}`
                : "Kontör Sorgula"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTaxpayerResult(null);
                setIsTaxpayerModalOpen(true);
              }}
              className="px-2.5 py-1 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Search size={12} /> Mükellef Sorgula
            </button>
          </div>
          <p className="text-gray-500 text-sm">
            Esila Efatura üzerinden e-Fatura / e-Arşiv gönderim, durum sorgulama ve gelen kutusu yönetimi
          </p>
        </div>
        <div className="flex bg-gray-100 p-1 rounded-lg flex-wrap">
          <button
            onClick={() => setActiveTab("Taslak")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Taslak" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Taslaklar
          </button>
          <button
            onClick={() => setActiveTab("Giden")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Giden" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Giden Kutusu
          </button>
          <button
            onClick={() => setActiveTab("Gelen")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Gelen" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Gelen Faturalar
          </button>
          <button
            onClick={() => {
              setActiveTab("Kuyruk");
              loadQueue(false);
            }}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors inline-flex items-center gap-1.5 ${activeTab === "Kuyruk" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            <Layers size={15} />
            <span>Kuyruk</span>
            {activeQueueCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-600 text-white rounded-full">
                {activeQueueCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("Şablon")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Şablon" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            <><Palette size={16} className="inline mr-1 mb-0.5" />Tasarım Editörü</>
          </button>
        </div>
      </div>

      {activeTab !== "Şablon" && activeTab !== "Kuyruk" && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-sm">
          {activeTab === "Taslak" && (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-gray-500 flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>Gönderim sırasında alıcının GİB e-Fatura mükellefiyeti otomatik tespit edilip e-Fatura / e-Arşiv kanalı belirlenir.</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-indigo-50/70 border border-indigo-200 rounded-md text-xs font-medium text-indigo-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(store.settings.efatura_auto_queue)}
                    onChange={(e) => handleToggleAutoQueue(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Otomatik Kuyruğa Al</span>
                </label>
                <button
                  onClick={() => handleEnqueueAllDrafts(false)}
                  disabled={isEnqueuing || draftCount === 0}
                  className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Layers size={14} />
                  {isEnqueuing ? "Kuyruğa Alınıyor..." : `Tüm Taslakları Kuyruğa Al & Gönder (${draftCount})`}
                </button>
                <button
                  onClick={() => {
                    let invoicesToExport = invoices.filter(inv => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
                    if (invoicesToExport.length === 0) {
                      toast.error("Dışa aktarılacak taslak fatura bulunamadı.");
                      return;
                    }
                
                    const data = invoicesToExport.map(inv => ({
                      "Fatura Numarası": inv.id,
                      "Fatura Tarihi": new Date(inv.date).toLocaleDateString("tr-TR"),
                      "Müşteri Adı": inv.customerName,
                      "Fatura Tipi": inv.type,
                      "Senaryo": inv.scenario,
                      "Fatura Türü": inv.invoiceType || 'SATIS',
                      "Durum": inv.status,
                      "Tutar": Number(inv.amount || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 }),
                      "Para Birimi": inv.currency || 'TRY',
                      "Döviz Kuru": inv.exchangeRate || 1
                    }));
                
                    const worksheet = XLSX.utils.json_to_sheet(data);
                    const workbook = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(workbook, worksheet, "Taslak Faturalar");
                    XLSX.writeFile(workbook, `Taslak_Faturalar_${new Date().getTime()}.xlsx`);
                  }}
                  className="px-3 py-2 bg-green-600 text-white hover:bg-green-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Download size={14} /> Excel İndir
                </button>
              </div>
            </div>
          )}

          {activeTab === "Giden" && (
            <div className="w-full space-y-3">
              {/* Üst Kontrol Başlığı & Tarih / Senkronizasyon */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 mr-2">
                    <Activity size={16} className="text-indigo-600" />
                    <span>Giden E-Fatura Durum Kontrol Paneli</span>
                  </div>
                  <span className="text-xs font-medium text-gray-500">Tarih:</span>
                  <input
                    type="date"
                    value={syncStartDate}
                    onChange={(e) => setSyncStartDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                  />
                  <span className="text-xs text-gray-400">-</span>
                  <input
                    type="date"
                    value={syncEndDate}
                    onChange={(e) => setSyncEndDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-xs text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoPollEnabled}
                      onChange={(e) => setAutoPollEnabled(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Otomatik Kontrol (60 sn)</span>
                  </label>
                  <button
                    onClick={handleSyncOutboxFromKolay}
                    disabled={isSyncingOutbox}
                    className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <CloudDownload size={14} className={isSyncingOutbox ? "animate-pulse" : ""} />
                    {isSyncingOutbox ? "Çekiliyor..." : "Portaldan Gidenleri Çek"}
                  </button>
                  <button
                    onClick={() => handleQueryStatus(false, "pending")}
                    disabled={isQuerying}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <RefreshCw size={14} className={isQuerying ? "animate-spin" : ""} />
                    {isQuerying ? "Sorgulanıyor..." : `Bekleyenleri Sorgula (${outboxStats.pending})`}
                  </button>
                  <button
                    onClick={() => handleQueryStatus(false, "all")}
                    disabled={isQuerying || outboxStats.total === 0}
                    className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5"
                  >
                    <RefreshCw size={13} className={isQuerying ? "animate-spin" : ""} />
                    Tümünü Yeniden Sorgula
                  </button>
                </div>
              </div>

              {/* Tıklanabilir GİB Durum Özet Kartları */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Tümü")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Tümü"
                      ? "bg-slate-800 text-white border-slate-800 shadow-sm"
                      : "bg-gray-50 hover:bg-gray-100 text-gray-800 border-gray-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium ${outboxStatusFilter === "Tümü" ? "text-slate-300" : "text-gray-500"}`}>
                    Toplam Giden
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.total}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Bekleyen")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Bekleyen"
                      ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                      : "bg-orange-50/70 hover:bg-orange-50 text-orange-900 border-orange-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Bekleyen" ? "text-orange-100" : "text-orange-700"}`}>
                    <Clock size={12} /> GİB'de Bekleyen
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.pending}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Onaylandı")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Onaylandı"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-emerald-50/70 hover:bg-emerald-50 text-emerald-900 border-emerald-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Onaylandı" ? "text-emerald-100" : "text-emerald-700"}`}>
                    <CheckCircle size={12} /> GİB Onaylı
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.approved}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Reddedildi")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Reddedildi"
                      ? "bg-red-600 text-white border-red-600 shadow-sm"
                      : "bg-red-50/70 hover:bg-red-50 text-red-900 border-red-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Reddedildi" ? "text-red-100" : "text-red-700"}`}>
                    <Ban size={12} /> Red / İptal
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.rejected}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Hatalı")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Hatalı"
                      ? "bg-rose-700 text-white border-rose-700 shadow-sm"
                      : "bg-rose-50/70 hover:bg-rose-50 text-rose-900 border-rose-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Hatalı" ? "text-rose-100" : "text-rose-700"}`}>
                    <AlertTriangle size={12} /> Hatalı
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.error}</div>
                </button>
              </div>

              {/* Hızlı Belge No / UUID Durum Sorgulama Çubuğu */}
              <form onSubmit={handleManualStatusLookup} className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                <div className="relative flex-1 min-w-[220px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={singleQueryInput}
                    onChange={(e) => setSingleQueryInput(e.target.value)}
                    placeholder="Belge No (Örn: ESL2026...) veya GİB UUID (ETTN) ile tekil durum sorgula..."
                    className="w-full pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-xs text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={singleQueryChannel}
                  onChange={(e) => setSingleQueryChannel(e.target.value as "E-Fatura" | "E-Arşiv")}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                >
                  <option value="E-Fatura">E-Fatura Kanalı</option>
                  <option value="E-Arşiv">E-Arşiv Kanalı</option>
                </select>
                <button
                  type="submit"
                  disabled={isSingleQuerying}
                  className="px-3.5 py-1.5 bg-slate-800 text-white hover:bg-slate-900 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5"
                >
                  <Search size={13} />
                  {isSingleQuerying ? "Sorgulanıyor..." : "Tekil Sorgula & Güncelle"}
                </button>
              </form>

              {/* Tekil Sorgulama Sonuç Kartı */}
              {singleQueryResult && (
                <div className={`p-3 rounded-lg border text-xs flex flex-wrap items-start justify-between gap-2 ${
                  singleQueryResult.success
                    ? "bg-indigo-50/70 border-indigo-200 text-indigo-950"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}>
                  <div className="space-y-0.5">
                    {singleQueryResult.success ? (
                      <>
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          <span>Belge: {singleQueryResult.documentID || "-"}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700 font-bold">
                            {singleQueryResult.status}
                            {singleQueryResult.stateCode ? ` (GİB Kod: ${singleQueryResult.stateCode})` : ""}
                          </span>
                          {singleQueryResult.responseCode && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                              Yanıt: {singleQueryResult.responseCode}
                            </span>
                          )}
                        </div>
                        <div className="text-gray-700">
                          {singleQueryResult.stateExplanation || singleQueryResult.cause || "Durum alındı."}
                        </div>
                        <div className="text-[11px] text-gray-500 font-mono">
                          UUID: {singleQueryResult.documentUUID || "-"}
                          {singleQueryResult.envelopeUUID ? ` • Zarf: ${singleQueryResult.envelopeUUID}` : ""}
                        </div>
                      </>
                    ) : (
                      <div className="font-medium">{singleQueryResult.error || "Belge bulunamadı."}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSingleQueryResult(null)}
                    className="p-1 hover:bg-white/70 rounded text-gray-500"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Son Toplu Sorgulama Özeti */}
              {lastQuerySummary && (
                <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-gray-700">
                    <span className="font-semibold text-gray-900">Son Kontrol ({lastQuerySummary.checkedAt}):</span>
                    <span>{lastQuerySummary.updatedCount}/{lastQuerySummary.totalQueried} güncellendi</span>
                    {lastQuerySummary.approvedCount > 0 && (
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-medium">
                        {lastQuerySummary.approvedCount} Onaylı
                      </span>
                    )}
                    {lastQuerySummary.pendingCount > 0 && (
                      <span className="px-2 py-0.5 bg-orange-100 text-orange-800 rounded-full font-medium">
                        {lastQuerySummary.pendingCount} Bekliyor
                      </span>
                    )}
                    {lastQuerySummary.rejectedCount > 0 && (
                      <span className="px-2 py-0.5 bg-red-100 text-red-800 rounded-full font-medium">
                        {lastQuerySummary.rejectedCount} Red/İptal
                      </span>
                    )}
                    {lastQuerySummary.errorCount > 0 && (
                      <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-full font-medium">
                        {lastQuerySummary.errorCount} Hatalı
                      </span>
                    )}
                    {lastQuerySummary.notFoundCount > 0 && (
                      <span className="text-gray-500">({lastQuerySummary.notFoundCount} kayıt entegratörde eşleşmedi)</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastQuerySummary(null)}
                    className="p-1 hover:bg-gray-200 rounded text-gray-500"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "Gelen" && (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-gray-600">Tarih Aralığı:</span>
                <input
                  type="date"
                  value={syncStartDate}
                  onChange={(e) => setSyncStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                />
                <span className="text-xs text-gray-400">-</span>
                <input
                  type="date"
                  value={syncEndDate}
                  onChange={(e) => setSyncEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                />
                <select 
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded-md text-xs font-medium text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={incomingFilter}
                  onChange={(e) => setIncomingFilter(e.target.value as any)}
                >
                  <option value="Tümü">Tümü</option>
                  <option value="İşlenmedi">İşlenmeyenler</option>
                  <option value="İşlendi">İşlenenler</option>
                </select>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleSyncInboxFromKolay}
                  disabled={isSyncingInbox}
                  className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
                >
                  <CloudDownload size={15} className={isSyncingInbox ? "animate-pulse" : ""} />
                  {isSyncingInbox ? "Gelenler Çekiliyor..." : "Esila Efatura'dan Çek"}
                </button>
                <label className="px-3.5 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-sm font-medium transition-colors flex items-center gap-2 shadow-sm cursor-pointer border border-blue-600">
                  <Upload size={15} /> Toplu XML Yükle
                  <input type="file" accept=".xml" multiple className="hidden" onChange={handleXmlUpload} />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "Şablon" ? (
        <InvoiceTemplateEditor />
      ) : activeTab === "Kuyruk" ? (
        <div className="space-y-3 flex-1 flex flex-col">
          {/* Kuyruk Kontrol Paneli */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Layers size={18} className="text-indigo-600" />
                  Otomatik Gönderim Kuyruğu
                </h3>
                <p className="text-xs text-gray-500">
                  Kuyruktaki faturalar arka planda Esila Efatura'ya sırayla gönderilir; geçici bağlantı hatalarında otomatik olarak tekrar denenir (en fazla 3 deneme).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-md text-xs font-medium text-indigo-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(store.settings.efatura_auto_queue)}
                    onChange={(e) => handleToggleAutoQueue(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Taslakları Otomatik Kuyruğa Al</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleEnqueueAllDrafts(false)}
                  disabled={isEnqueuing || draftCount === 0}
                  className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  <Layers size={14} /> Taslakları Kuyruğa Ekle ({draftCount})
                </button>
                <button
                  type="button"
                  onClick={handleProcessQueueNow}
                  disabled={isProcessingQueue || activeQueueCount === 0}
                  className="px-3 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  <Play size={14} /> {isProcessingQueue ? "Gönderiliyor..." : "Şimdi Çalıştır"}
                </button>
                {(queueStats.failed > 0 || queueStats.retryWait > 0) && (
                  <button
                    type="button"
                    onClick={() => handleRetryQueue()}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                  >
                    <RotateCcw size={14} /> Başarısızları Yeniden Dene
                  </button>
                )}
                {queueStats.completed > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCompletedQueue}
                    className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-md text-xs font-medium"
                  >
                    Tamamlananları Temizle
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadQueue(false)}
                  disabled={isLoadingQueue}
                  className="p-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-md"
                  title="Kuyruğu Yenile"
                >
                  <RefreshCw size={14} className={isLoadingQueue ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {/* Özet Kartları */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[11px] font-medium text-amber-800">Sırada Bekleyen</div>
                <div className="text-lg font-bold text-amber-900">{queueStats.pending}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                <div className="text-[11px] font-medium text-blue-800">Gönderiliyor</div>
                <div className="text-lg font-bold text-blue-900">{queueStats.processing}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-orange-50 border border-orange-200">
                <div className="text-[11px] font-medium text-orange-800">Tekrar Deneme</div>
                <div className="text-lg font-bold text-orange-900">{queueStats.retryWait}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-medium text-emerald-800">Tamamlandı</div>
                <div className="text-lg font-bold text-emerald-900">{queueStats.completed}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
                <div className="text-[11px] font-medium text-red-800">Başarısız</div>
                <div className="text-lg font-bold text-red-900">{queueStats.failed}</div>
              </div>
            </div>
          </div>

          {/* Kuyruk Tablosu */}
          <div className="bg-white rounded-xl shadow border border-gray-200 flex-1 overflow-hidden flex flex-col">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                    <th className="p-3.5 font-medium">Fatura / Resmi No</th>
                    <th className="p-3.5 font-medium">Müşteri</th>
                    <th className="p-3.5 font-medium">Kanal</th>
                    <th className="p-3.5 font-medium text-right">Tutar</th>
                    <th className="p-3.5 font-medium text-center">Deneme</th>
                    <th className="p-3.5 font-medium text-center">Durum</th>
                    <th className="p-3.5 font-medium">Sonuç / Açıklama</th>
                    <th className="p-3.5 font-medium text-center">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {queueJobs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-gray-500 text-sm">
                        Gönderim kuyruğunda kayıt bulunmuyor. Taslaklar sekmesinden toplu olarak veya tekil faturaları kuyruğa ekleyebilirsiniz.
                      </td>
                    </tr>
                  ) : (
                    queueJobs.map((job) => (
                      <tr key={job.id} className="border-b border-gray-100 hover:bg-gray-50/50 text-sm">
                        <td className="p-3.5">
                          <div className="font-mono font-semibold text-gray-900">
                            {job.officialDocumentId || job.invoiceId}
                          </div>
                          {job.officialDocumentId && job.officialDocumentId !== job.invoiceId && (
                            <div className="text-[11px] text-gray-400">Taslak: {job.invoiceId}</div>
                          )}
                        </td>
                        <td className="p-3.5 text-gray-800">{job.customerName}</td>
                        <td className="p-3.5 text-xs text-gray-600">{job.channel === "AUTO" ? "Otomatik" : job.channel}</td>
                        <td className="p-3.5 text-right font-semibold text-gray-800">
                          {Number(job.amount || 0).toLocaleString("tr-TR", {
                            style: "currency",
                            currency: job.currency || "TRY",
                          })}
                        </td>
                        <td className="p-3.5 text-center text-xs font-mono text-gray-600">
                          {job.attempts} / {job.maxAttempts}
                        </td>
                        <td className="p-3.5 text-center">
                          {job.status === "pending" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock size={12} /> Sırada
                            </span>
                          )}
                          {job.status === "processing" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                              <RefreshCw size={12} className="animate-spin" /> Gönderiliyor
                            </span>
                          )}
                          {job.status === "retry_wait" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700 border border-orange-200">
                              <Clock size={12} /> Tekrar Bekliyor
                            </span>
                          )}
                          {job.status === "completed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle size={12} /> Gönderildi
                            </span>
                          )}
                          {job.status === "failed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                              <AlertTriangle size={12} /> Başarısız
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-xs text-gray-600 max-w-xs">
                          {job.lastError ? (
                            <div className="text-red-600 truncate" title={job.lastError}>
                              {job.lastError}
                            </div>
                          ) : job.status === "completed" ? (
                            <span className="text-emerald-700">Esila Efatura'ya başarıyla iletildi</span>
                          ) : (
                            <span className="text-gray-400">Gönderim sırası bekleniyor</span>
                          )}
                          {job.status === "retry_wait" && job.nextRetryAt && (
                            <div className="text-[11px] text-orange-600">
                              Sonraki deneme: {new Date(job.nextRetryAt).toLocaleTimeString("tr-TR")}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {(job.status === "failed" || job.status === "retry_wait") && (
                              <button
                                type="button"
                                onClick={() => handleRetryQueue(job.id)}
                                className="p-1.5 text-orange-600 hover:bg-orange-50 rounded"
                                title="Şimdi Yeniden Dene"
                              >
                                <RotateCcw size={15} />
                              </button>
                            )}
                            {job.status !== "processing" && (
                              <button
                                type="button"
                                onClick={() => handleRemoveQueueJob(job.id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                title="Kuyruktan Kaldır"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow border border-gray-200 flex-1 overflow-hidden flex flex-col">
          {selectedIds.length > 0 && (
            <div className="bg-blue-50/50 border-b border-blue-100 p-3 flex justify-between items-center px-4 animate-fade-in no-print flex-wrap gap-2">
              <div className="text-sm font-medium text-blue-800">
                <span className="font-bold">{selectedIds.length}</span> fatura
                seçildi
              </div>
              <div className="flex gap-2 flex-wrap">
                {activeTab === "Taslak" && (
                  <>
                    <button
                      onClick={() => handleEnqueueInvoices(invoices.filter((i) => selectedIds.includes(i.id)), true)}
                      disabled={isEnqueuing}
                      className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                    >
                      <Layers size={14} /> {isEnqueuing ? "Ekleniyor..." : "Seçilileri Kuyruğa Al"}
                    </button>
                    <button
                      onClick={handleBulkSend}
                      disabled={isBulkSending}
                      className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                    >
                      <Send size={14} /> {isBulkSending ? "Gönderiliyor..." : "Toplu GİB'e Gönder"}
                    </button>
                  </>
                )}

                {activeTab === "Taslak" && (
                  <button
                    onClick={handleExportExcel}
                    className="px-3 py-1.5 bg-green-600 text-white hover:bg-green-700 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <Download size={14} /> Excel'e Aktar
                  </button>
                )}

                {activeTab === "Giden" && (
                  <button
                    onClick={() => handleQueryStatus(false, "selected")}
                    disabled={isQuerying}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <RefreshCw size={14} className={isQuerying ? "animate-spin" : ""} />
                    Seçililerin Durumunu Sorgula
                  </button>
                )}

                <button
                  onClick={handleBulkPrint}
                  className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                >
                  <Printer size={14} /> Toplu PDF İndir
                </button>
                <button
                  onClick={handleBulkJSONDownload}
                  className="px-3 py-1.5 bg-white border border-teal-300 text-teal-700 hover:bg-teal-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                >
                  <FileJson size={14} /> GİB JSON İndir
                </button>
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                  <th className="p-4 w-12 text-center">
                    <input
                      type="checkbox"
                      className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                      checked={
                        selectedIds.length === filtered.length &&
                        filtered.length > 0
                      }
                      onChange={(e) =>
                        setSelectedIds(
                          e.target.checked ? filtered.map((i) => i.id) : [],
                        )
                      }
                    />
                  </th>
                  <th className="p-4 font-medium">Tarih</th>
                  <th className="p-4 font-medium">Belge No / Ref</th>
                  <th className="p-4 font-medium">Müşteri / Satıcı</th>
                  <th className="p-4 font-medium">Senaryo / Tür</th>
                  <th className="p-4 font-medium text-right">Tutar</th>
                  <th className="p-4 font-medium text-center">Durum</th>
                  <th className="p-4 font-medium text-center">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-gray-500">
                      Bu sekmede gösterilecek bir fatura bulunamadı.
                    </td>
                  </tr>
                ) : (
                  paginated.map((inv, idx) => (
                    <tr
                      key={`${inv.id}-${idx}`}
                      className="border-b border-gray-100 hover:bg-gray-50/50"
                    >
                      <td className="p-4 text-center">
                        <input
                          type="checkbox"
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                          checked={selectedIds.includes(inv.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, inv.id]
                                : prev.filter((id) => id !== inv.id),
                            )
                          }
                        />
                      </td>
                      <td className="p-4 text-sm text-gray-600">
                        {new Date(inv.date).toLocaleDateString("tr-TR")}
                      </td>
                      <td className="p-4 text-sm font-medium text-gray-900">
                        {inv.id}
                        <div className="text-xs font-normal text-gray-500">
                          Sipariş: {inv.orderId}
                        </div>
                      </td>
                      <td className="p-4 text-sm text-gray-700">
                        {inv.customerName}
                      </td>
                      <td className="p-4 text-sm">
                        <span className="font-medium text-gray-700">
                          {inv.type}
                        </span>
                        <div className="text-xs text-gray-500">
                          {inv.scenario} - {inv.invoiceType || 'SATIS'}
                        </div>
                      </td>
                      <td className="p-4 text-sm font-bold text-right text-gray-800">
                        {Number(inv.amount || 0).toLocaleString("tr-TR", {
                          style: "currency",
                          currency: inv.currency || store.orders?.find(o => o.id === inv.orderId)?.currency || "TRY",
                        })}
                      </td>
                      <td className="p-4 text-center">
                        {inv.status === "Taslak" && (
                          <span className="inline-flex items-center gap-1 bg-yellow-50 text-yellow-700 px-2.5 py-1 rounded-full text-xs font-medium border border-yellow-200">
                            <Clock size={12} /> Taslak
                          </span>
                        )}
                        {(inv.status === "Gönderildi" || inv.status === "Bekliyor") && (
                          <span className="inline-flex items-center gap-1 bg-orange-50 text-orange-700 px-2.5 py-1 rounded-full text-xs font-medium border border-orange-200">
                            <Clock size={12} /> GİB'de Bekliyor
                          </span>
                        )}
                        {inv.status === "Onaylandı" && (
                          <div className="flex flex-col gap-1 items-center">
                            <span className="inline-flex items-center gap-1 bg-green-50 text-green-700 px-2.5 py-1 rounded-full text-xs font-medium border border-green-200">
                              <CheckCircle size={12} /> GİB Onaylı
                            </span>
                            {(inv as any).isProcessed && (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full text-xs font-medium border border-emerald-200">
                                İşlendi
                              </span>
                            )}
                          </div>
                        )}
                        {inv.status === "Reddedildi" && (
                          <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 px-2.5 py-1 rounded-full text-xs font-medium border border-red-200">
                            <X size={12} /> Reddedildi
                          </span>
                        )}
                        {inv.status === "Hatalı" && (
                          <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 px-2.5 py-1 rounded-full text-xs font-medium border border-red-200">
                            <X size={12} /> Hatalı
                          </span>
                        )}
                        {(inv as any).gibStatusCode && (
                          <div className="mt-1 text-[10px] font-mono text-gray-500">
                            GİB Kod: {(inv as any).gibStatusCode}
                          </div>
                        )}
                        {(inv as any).responseCode && (
                          <div className="mt-0.5 text-[10px] font-semibold text-indigo-700">
                            Yanıt: {(inv as any).responseCode}
                          </div>
                        )}
                        {(inv as any).gibStatusExplanation && (
                          <div
                            className="mt-0.5 text-[11px] text-gray-500 max-w-[180px] truncate mx-auto"
                            title={(inv as any).gibStatusExplanation}
                          >
                            {(inv as any).gibStatusExplanation}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex justify-center items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => setPreviewInvoice(inv)}
                            className="px-2 py-1.5 bg-gray-50 text-gray-600 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                            title="Önizleme"
                          >
                            <Eye size={16} />
                          </button>
                          {inv.status === "Taslak" ? (
                            <>
                              {canEdit && (
                                <button
                                  onClick={() => setEditInvoice(inv)}
                                  className="px-2 py-1.5 bg-gray-50 text-emerald-600 hover:bg-emerald-50 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                                  title="Düzenle"
                                >
                                  <Edit size={16} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  onClick={(e) => handleDeleteInvoice(inv, e)}
                                  className="px-2 py-1.5 bg-gray-50 text-red-600 hover:bg-red-50 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                                  title="Sil"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                              <button
                                onClick={() => handleEnqueueInvoices([inv], false)}
                                disabled={isEnqueuing}
                                className="px-2 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1"
                                title="Otomatik Gönderim Kuyruğuna Ekle"
                              >
                                <Layers size={14} />
                              </button>
                              <button
                                onClick={() => handleSendToPortal(inv.id)}
                                disabled={isSendingId === inv.id}
                                className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1 shadow-sm"
                              >
                                <Send size={13} /> {isSendingId === inv.id ? "Gönderiliyor..." : "GİB'e Gönder"}
                              </button>
                            </>
                          ) : (
                            <div className="flex gap-1 items-center flex-wrap justify-center">
                              {inv.type === 'Gelen Fatura' && !(inv as any).isProcessed && (
                                <button
                                  onClick={() => handleProcessIncomingInvoice(inv)}
                                  disabled={isProcessingIncoming}
                                  className="px-2.5 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1 shadow-sm"
                                  title="Cari, Ürün ve Depoya İşle"
                                >
                                  <Check size={14} /> İşle
                                </button>
                              )}
                              {inv.type === 'Gelen Fatura' &&
                                String(inv.scenario || '').toUpperCase().includes('TICARI') &&
                                !(inv as any).responseCode &&
                                (inv as any).uuid && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setAppResponseReason("Fatura kabul edildi.");
                                        setAppResponseModal({ invoice: inv, responseCode: "KABUL" });
                                      }}
                                      className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded"
                                      title="Ticari Faturayı Kabul Et"
                                    >
                                      <ThumbsUp size={15} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        setAppResponseReason("");
                                        setAppResponseModal({ invoice: inv, responseCode: "RED" });
                                      }}
                                      className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 rounded"
                                      title="Ticari Faturayı Reddet"
                                    >
                                      <ThumbsDown size={15} />
                                    </button>
                                  </>
                                )}
                              {inv.type !== 'Gelen Fatura' && (
                                <button
                                  onClick={() => handleQuerySingleInvoice(inv)}
                                  disabled={queryingInvoiceId === inv.id}
                                  className="p-1.5 text-orange-600 hover:bg-orange-50 rounded disabled:opacity-50"
                                  title="Esila Efatura'dan GİB Durumunu Sorgula"
                                >
                                  <RefreshCw size={15} className={queryingInvoiceId === inv.id ? "animate-spin" : ""} />
                                </button>
                              )}
                              <button
                                onClick={() => handleDownloadOfficialDoc(inv, "PDF")}
                                disabled={downloadingId === `${inv.id}-PDF`}
                                className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded disabled:opacity-50"
                                title="Resmi GİB PDF İndir"
                              >
                                <Download size={16} />
                              </button>
                              <button 
                                onClick={() => {
                                  if ((inv as any).xmlContent) {
                                    const element = document.createElement("a");
                                    const file = new Blob([(inv as any).xmlContent], { type: "application/xml" });
                                    const url = URL.createObjectURL(file);
                                    element.href = url;
                                    element.download = `${inv.id}.xml`;
                                    document.body.appendChild(element);
                                    element.click();
                                    document.body.removeChild(element);
                                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                                  } else {
                                    handleDownloadOfficialDoc(inv, "XML");
                                  }
                                }}
                                disabled={downloadingId === `${inv.id}-XML`}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded disabled:opacity-50"
                                title="UBL-TR XML İndir"
                              >
                                <FileText size={16} />
                              </button>
                              <button 
                                onClick={() => {
                                  setSelectedIds([inv.id]);
                                  setTimeout(handleBulkJSONDownload, 50);
                                }}
                                className="p-1.5 text-teal-600 hover:bg-teal-50 rounded" title="GİB JSON İndir">
                                <FileJson size={16} />
                              </button>
                              {inv.type !== 'Gelen Fatura' && inv.status !== 'Reddedildi' && (inv as any).uuid && (
                                <button
                                  onClick={() => {
                                    setCancelReason("Müşteri talebi ile iptal");
                                    setCancelModalInvoice(inv);
                                  }}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                  title="Esila Efatura Üzerinden İptal Et"
                                >
                                  <Ban size={15} />
                                </button>
                              )}
                              {canDelete && inv.type === 'Gelen Fatura' && (
                                <button
                                  onClick={(e) => handleDeleteInvoice(inv, e)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded inline-flex items-center gap-1"
                                  title="Sil"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination 
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            itemsPerPage={itemsPerPage}
            onItemsPerPageChange={setItemsPerPage}
            totalItems={filtered.length}
          />
        </div>
      )}

      {/* Edit Invoice Modal */}
      {editInvoice && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold">Taslak Fatura Düzenle</h3>
              <button
                onClick={() => setEditInvoice(null)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleEditInvoiceSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fatura Tipi / Türü</label>
                <select
                  className="w-full p-2.5 rounded-lg border border-gray-200 outline-none"
                  value={editInvoice.type}
                  onChange={(e) => setEditInvoice({ ...editInvoice, type: e.target.value })}
                >
                  <option value="e-Fatura">e-Fatura</option>
                  <option value="e-Arşiv Fatura">e-Arşiv Fatura</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Senaryo</label>
                <select
                  className="w-full p-2.5 rounded-lg border border-gray-200 outline-none"
                  value={editInvoice.scenario}
                  onChange={(e) => setEditInvoice({ ...editInvoice, scenario: e.target.value })}
                >
                  <option value="Temel Fatura">Temel Fatura</option>
                  <option value="Ticari Fatura">Ticari Fatura</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">İstisna Kodu (Sadece İstisna ise)</label>
                <input
                  type="text"
                  className="w-full p-2.5 rounded-lg border border-gray-200 outline-none"
                  value={editInvoice.exceptionCode || ""}
                  onChange={(e) => setEditInvoice({ ...editInvoice, exceptionCode: e.target.value })}
                  placeholder="Örn: 221"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Para Birimi</label>
                  <select
                    className="w-full p-2.5 rounded-lg border border-gray-200 outline-none"
                    value={editInvoice.currency || "TRY"}
                    onChange={(e) => setEditInvoice({ ...editInvoice, currency: e.target.value })}
                  >
                    <option value="TRY">TRY</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Döviz Kuru</label>
                  <input
                    type="number"
                    step="0.0001"
                    className="w-full p-2.5 rounded-lg border border-gray-200 outline-none disabled:opacity-50"
                    value={editInvoice.exchangeRate || 1}
                    onChange={(e) => setEditInvoice({ ...editInvoice, exchangeRate: parseFloat(e.target.value) || 1 })}
                    disabled={editInvoice.currency === 'TRY' || !editInvoice.currency}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => setEditInvoice(null)}
                  className="px-4 py-2 border rounded-lg text-gray-600 hover:bg-gray-50 font-medium"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                >
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Önizleme Modalı */}
      {previewInvoice && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 print:hidden">
              <div>
                <h3 className="text-xl font-bold text-gray-800">
                  E-Fatura Önizlemesi
                </h3>
                <p className="text-sm text-gray-500">
                  Belge No: {previewInvoice.id}
                </p>
              </div>
              
              {/* Optional: Layout Type Toggle if you want to switch between A4 and 80mm */}
              <div className="flex bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setPrintType('A4')}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === 'A4' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  A4
                </button>
                <button
                  onClick={() => setPrintType('80mm')}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === '80mm' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  80mm
                </button>
                {previewInvoice?.xmlContent && (
                  <button
                    onClick={() => setPrintType('XML')}
                    className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === 'XML' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    Orijinal Görünüm
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {previewInvoice.type === 'Gelen Fatura' && !previewInvoice.isProcessed && (
                  <div className="flex items-center gap-2">
                    <select
                      value={targetWarehouseName}
                      onChange={(e) => setTargetWarehouseName(e.target.value)}
                      className="px-2.5 py-2 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700"
                      title="Ürünlerin ekleneceği depo"
                    >
                      <option value="Gelen Fatura">Depo: Gelen Fatura</option>
                      {(store.warehouses || [])
                        .filter((w: any) => w.name && w.name !== 'Gelen Fatura')
                        .map((w: any) => (
                          <option key={w.id} value={w.name}>
                            Depo: {w.name}
                          </option>
                        ))}
                    </select>
                    <button
                      onClick={() => handleProcessIncomingInvoice(previewInvoice)}
                      disabled={isProcessingIncoming}
                      className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                    >
                      <Check size={16} /> {isProcessingIncoming ? 'İşleniyor...' : 'Faturalaştır & İşle'}
                    </button>
                  </div>
                )}
                {previewInvoice.type === 'Gelen Fatura' && previewInvoice.isProcessed && (
                  <span className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-medium flex items-center gap-2">
                    <CheckCircle size={15} /> İşlendi {previewInvoice.warehouseName ? `(${previewInvoice.warehouseName})` : ''}
                  </span>
                )}
                <button
                  onClick={handleDownloadModalPDF}
                  className="px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                >
                  <Download size={16} /> PDF İndir
                </button>
                <button
                  onClick={() => {
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-4 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                >
                  <Printer size={16} /> Yazdır
                </button>
                <button
                  onClick={() => setPreviewInvoice(null)}
                  className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {previewInvoice.type === 'Gelen Fatura' && !invoiceCustomer && (
              <div className="mx-4 mt-4 p-4 bg-orange-50 border border-orange-200 rounded-lg flex items-center justify-between no-print shadow-sm">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold text-orange-800">Cari Eşleşmesi Bulunamadı</h3>
                  <p className="text-xs text-orange-700"> Sisteminizde VKN/TCKN ({previewInvoice.supplierTaxNumber || 'Belirtilmemiş'}) veya ünvan ({previewInvoice.customerName}) ile eşleşen bir cari kart bulunmuyor. </p>
                </div>
                <button
                  onClick={() => {
                    const newCustomer = {
                       id: `CUS-${Date.now()}`,
                       customerType: previewInvoice.supplierTaxNumber?.length === 11 ? 'Şahıs' as const : 'Tüzel' as const,
                       type: 'Satıcı' as const,
                       name: previewInvoice.customerName,
                       companyName: previewInvoice.customerName,
                       email: '',
                       phone: '',
                       taxNumber: previewInvoice.supplierTaxNumber || '',
                       taxOffice: previewInvoice.supplierTaxOffice || '',
                       balance: 0,
                       status: 'Aktif' as const,
                    };
                    if (store.setCustomers) {
                       store.setCustomers((prev: any) => [...(prev || []), newCustomer]);
                    }
                    toast.success("Cari kart başarıyla oluşturuldu ve eşleştirildi.");
                  }}
                  className="px-4 py-2 bg-orange-600 text-white hover:bg-orange-700 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shadow-sm"
                >
                  Hızlı Cari Kart Oluştur
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-gray-50 print:p-0 print:bg-white flex justify-center">
              {printType === 'XML' && previewInvoice?.xmlContent ? (
                  <iframe 
                      src={URL.createObjectURL(new Blob([previewInvoice.xmlContent], { type: 'application/xml' }))} 
                      className="w-full bg-white border border-gray-200 shadow-sm mx-auto min-h-[297mm] max-w-5xl" 
                      title="XML Preview"
                  />
              ) : printType === 'A4' ? (
                <div
                  className="bg-white p-8 border border-gray-200 shadow-sm mx-auto max-w-[210mm] w-[210mm] min-h-[297mm] text-[11px] font-sans text-black print:border-none print:shadow-none print:m-0 print-target"
                  id="invoice-preview"
                >
                {/* Header Row */}
                <div className="flex justify-between items-start mb-4 gap-2">
                  {(
                    store.settings?.invoiceTemplate_layoutOrder || [
                      "info",
                      "gib",
                      "logo",
                    ]
                  ).map((blockKey, idx) => {
                    const alignmentClass =
                      idx === 0
                        ? "items-start text-left"
                        : idx === 1
                          ? "items-center text-center justify-center"
                          : "items-end text-right";

                    if (blockKey === "info") {
                      return (
                        <div
                          key="info"
                          className={`w-[33%] flex flex-col ${alignmentClass}`}
                        >
                          <div
                            className="font-bold mb-1"
                            style={{
                              color:
                                store.settings?.invoiceTemplate_color ||
                                "#059669",
                            }}
                          >
                            {store.settings?.companyName ||
                              "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ"}
                          </div>
                          <div className="mb-1">
                            {store.settings?.address ||
                              "YENİŞEHİR MAHALLESİ KARDEŞLER CADDE DIŞ KAPI NO: TEKNO KENT ARGE 7 /2 İÇ KAPI NO: B06 MERKEZ / SİVAS"}
                          </div>
                          <div className="mb-1">58100 Sivas Merkez/ Sivas</div>
                          <div className="mb-1">
                            Tel: {store.settings?.phone || "+908506060724"}
                          </div>
                          <div className="mb-1">
                            Web Sitesi: www.esilateknoloji.com.tr
                          </div>
                          <div className="mb-1">
                            E-Posta:{" "}
                            {store.settings?.email || "bilgi@e-esila.com"}
                          </div>
                          <div className="mb-1">
                            Vergi Dairesi: SİTE VERGİ DAİRESİ MÜDÜRLÜĞÜ
                          </div>
                          <div>VKN: 3790894905</div>
                        </div>
                      );
                    }
                    if (blockKey === "gib") {
                      return (
                        <div
                          key="gib"
                          className={`w-[33%] flex flex-col ${alignmentClass} items-center`}
                        >
                          <img 
                            src="https://upload.wikimedia.org/wikipedia/tr/b/bf/Gelir_%C4%B0daresi_Ba%C5%9Fkanl%C4%B1%C4%9F%C4%B1_Amblemi.png" 
                            alt="GİB Logo" 
                            className="w-24 object-contain mix-blend-multiply flex-shrink-0" 
                          />
                          <div className="font-bold text-base mt-2 flex justify-center w-full uppercase">
                            {previewInvoice?.scenario === 'TEMELFATURA' || previewInvoice?.scenario === 'TICARIFATURA' ? 'e-Fatura' : 'e-Arşiv Fatura'}
                          </div>
                        </div>
                      );
                    }
                    if (blockKey === "logo") {
                      return (
                        <div
                          key="logo"
                          className={`w-[33%] flex flex-col ${alignmentClass}`}
                        >
                          {store.settings?.invoiceTemplate_showQR !== false && (
                            <div className="mb-2">
                              {(() => {
                                let qrDate = "2026-01-03";
                                try {
                                  qrDate = new Date(previewInvoice.date).toISOString().split('T')[0];
                                } catch(e) {}
                                
                                const subAmount = (previewInvoice as any).subTotal || (invoiceOrder?.subTotal || (previewInvoice.amount / 1.2));
                                const taxAmount = (previewInvoice as any).taxTotal || (invoiceOrder?.taxTotal || (previewInvoice.amount - previewInvoice.amount / 1.2));
                                const totalAmount = (previewInvoice as any).total || (invoiceOrder?.total || previewInvoice.amount);

                                const qrDataObj = {
                                  vkntckn: store.settings?.taxNumber || "3790894905",
                                  avkntckn: invoiceCustomer?.taxNumber || "0100359315",
                                  senaryo: previewInvoice.scenario || "EARSIVFATURA",
                                  tip: previewInvoice.invoiceType || "SATIS",
                                  tarih: qrDate,
                                  no: previewInvoice.id || "ESI2026000002001",
                                  ettn: previewInvoice.id ? `${previewInvoice.id.toLowerCase()}-e-fatura-ettn` : "e9baec5d-f923-4f06-894b-e3de911a16c2",
                                  parabirimi: invoiceOrder?.currency || "TRY",
                                  "malhizmettoplam": Number(subAmount).toFixed(2),
                                  "kdvmatrah(20)": Number(subAmount).toFixed(2),
                                  "hesaplanankdv(20)": Number(taxAmount).toFixed(2),
                                  vergidahil: Number(totalAmount).toFixed(2),
                                  odenecek: Number(totalAmount).toFixed(2)
                                };
                                return <QRCodeSVG value={JSON.stringify(qrDataObj)} size={96} />;
                              })()}
                            </div>
                          )}
                          {store.settings?.invoiceTemplate_showLogo !==
                            false && (
                            <div
                              className={`w-full ${idx === 0 ? "border-t pt-2 mt-2 text-left" : idx === 1 ? "border-t pt-2 mt-2 text-center" : "border-t pt-2 mt-2 text-right"}`}
                              style={{
                                borderColor:
                                  (store.settings?.invoiceTemplate_color ||
                                    "#059669") + "40",
                              }}
                            >
                              {store.settings?.invoiceTemplate_logoUrl ? (
                                <img
                                  src={store.settings?.invoiceTemplate_logoUrl}
                                  alt="Logo"
                                  className={`h-10 mb-1 ${idx === 0 ? "mr-auto" : idx === 1 ? "mx-auto" : "ml-auto"}`}
                                />
                              ) : store.settings?.companyLogo ? (
                                <img
                                  src={store.settings?.companyLogo}
                                  alt="Logo"
                                  className={`h-10 mb-1 ${idx === 0 ? "mr-auto" : idx === 1 ? "mx-auto" : "ml-auto"}`}
                                />
                              ) : (
                                <div
                                  className={`font-serif italic text-2xl font-bold mb-1 ${idx === 0 ? "text-left" : idx === 1 ? "text-center" : "text-right"}`}
                                  style={{
                                    color:
                                      store.settings?.invoiceTemplate_color ||
                                      "#059669",
                                  }}
                                >
                                  esila
                                </div>
                              )}
                              <div
                                className="mb-1"
                                style={{
                                  color:
                                    store.settings?.invoiceTemplate_color ||
                                    "#059669",
                                }}
                              >
                                &quot;Ticaretin Bulut Hali&quot;
                              </div>
                              <div
                                className="font-bold"
                                style={{
                                  color:
                                    store.settings?.invoiceTemplate_color ||
                                    "#059669",
                                }}
                              >
                                www.esila.tr
                              </div>
                              <div
                                style={{
                                  color:
                                    store.settings?.invoiceTemplate_color ||
                                    "#059669",
                                }}
                              >
                                +90 850 606 0724
                              </div>
                              <div
                                className="font-bold text-[9px]"
                                style={{
                                  color:
                                    store.settings?.invoiceTemplate_color ||
                                    "#059669",
                                }}
                              >
                                WhatsApp Destek Hattı : +90 542 66 37452
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
                {/* Customer & Invoice Details Row */}
                <div className="flex justify-between items-start mb-2">
                  {/* Customer Info Box */}
                  <div className="w-[48%] border border-black p-2">
                    <div className="font-bold border-b border-black pb-1 mb-1">
                      SAYIN
                    </div>
                    <div className="font-bold mb-2">
                      {previewInvoice.customerName}
                    </div>
                    <div className="mb-1">
                      {invoiceCustomer?.city
                        ? `${invoiceCustomer.district || ""} / ${invoiceCustomer.city}`
                        : "Merkez / Yozgat"}
                    </div>
                    <div className="mb-1">Türkiye</div>
                    <div className="mb-1">
                      Vergi Dairesi:{" "}
                      {invoiceCustomer?.taxOffice ||
                        "YOZGAT VERGİ DAİRESİ MÜD."}
                    </div>
                    <div>
                      TCKN/VKN:{" "}
                      {invoiceCustomer?.taxNumber ||
                        invoiceCustomer?.taxNumber ||
                        "11111111111"}
                    </div>
                  </div>

                  {/* Invoice Details Box */}
                  <div className="w-[48%] border border-black p-0">
                    <table className="w-full text-left">
                      <tbody>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold w-1/3 border-r border-black">
                            Özelleştirme No:
                          </td>
                          <td className="p-1">TR1.2</td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Senaryo:
                          </td>
                          <td className="p-1">
                            {previewInvoice.scenario || "TICARIFATURA"}
                          </td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Fatura Tipi:
                          </td>
                          <td className="p-1">
                            {previewInvoice.invoiceType || "SATIS"}
                          </td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Fatura No:
                          </td>
                          <td className="p-1">{previewInvoice.id}</td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Fatura Tarihi:
                          </td>
                          <td className="p-1">
                            {new Date(previewInvoice.date).toLocaleDateString(
                              "tr-TR",
                            )}{" "}
                            {new Date(previewInvoice.date).toLocaleTimeString(
                              "tr-TR",
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </td>
                        </tr>
                        {(previewInvoice.orderId || invoiceOrder?.id) && (
                          <tr className="border-b border-black">
                            <td className="p-1 font-bold border-r border-black">
                              Sipariş No:
                            </td>
                            <td className="p-1">{previewInvoice.orderId || invoiceOrder?.id}</td>
                          </tr>
                        )}
                        {(previewInvoice.proposalId || invoiceOrder?.proposalId) && (
                          <tr>
                            <td className="p-1 font-bold border-r border-black">
                              Teklif No:
                            </td>
                            <td className="p-1">{previewInvoice.proposalId || invoiceOrder?.proposalId}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                {/* ETTN Row */}
                <div className="font-bold mb-2">
                  ETTN:{" "}
                  <span className="font-normal text-gray-700">
                    {previewInvoice.id.toLowerCase()}-e-fatura-ettn
                  </span>
                </div>
                {/* Items Table */}
                <table className="w-full text-left border-collapse border border-black mb-4">
                  <thead>
                    <tr className="border-b border-black">
                      <th className="p-1 border-r border-black w-8">
                        Sıra
                        <br />
                        No
                      </th>
                      <th className="p-1 border-r border-black w-12">
                        Ürün
                        <br />
                        Kodu
                      </th>
                      <th className="p-1 border-r border-black">Mal Hizmet</th>
                      <th className="p-1 border-r border-black text-right w-16">
                        Miktar
                      </th>
                      <th className="p-1 border-r border-black text-right w-24">
                        Birim Fiyat
                      </th>
                      <th className="p-1 border-r border-black text-right w-16">
                        KDV Oranı
                      </th>
                      <th className="p-1 border-r border-black text-right w-20">
                        KDV Tutarı
                      </th>
                      <th className="p-1 border-r border-black text-right w-20">
                        Diğer Vergiler
                      </th>
                      <th className="p-1 text-right w-24">
                        Mal Hizmet
                        <br />
                        Tutarı
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {((previewInvoice as any).items && (previewInvoice as any).items.length > 0) ? (
                      (previewInvoice as any).items.map((item: any, idx: number) => {
                        const taxRate = item.taxRate || 0;
                        const priceWithoutTax = item.price / (1 + taxRate / 100);
                        const taxAmount = item.price - priceWithoutTax;
                        const totalItemWithoutTax = priceWithoutTax * item.quantity;

                        return (
                          <tr
                            key={idx}
                            className="border-b border-black last:border-b-0"
                          >
                            <td className="p-1 border-r border-black text-center">
                              {idx + 1}
                            </td>
                            <td className="p-1 border-r border-black">
                              {store.products?.find(p => p.id === item.productId)?.code || ""}
                            </td>
                            <td className="p-1 border-r border-black">
                              {item.productName}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {item.quantity} {item.unit || "Adet"}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {Number(priceWithoutTax || 0).toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 4,
                              })}{" "}
                              TL
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              %{taxRate}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {Number((taxAmount * item.quantity) || 0).toLocaleString(
                                "tr-TR",
                                { minimumFractionDigits: 2 },
                              )}{" "}
                              TL
                            </td>
                            <td className="p-1 border-r border-black text-right"></td>
                            <td className="p-1 text-right">
                              {Number(totalItemWithoutTax || 0).toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                              })}{" "}
                              TL
                            </td>
                          </tr>
                        );
                      })
                    ) : invoiceOrder &&
                    invoiceOrder.items &&
                    invoiceOrder.items.length > 0 ? (
                      invoiceOrder.items.map((item: any, idx: number) => {
                        const taxRate = item.taxRate || 20;
                        const priceWithoutTax =
                          item.price / (1 + taxRate / 100);
                        const taxAmount = item.price - priceWithoutTax;
                        const totalItemWithoutTax =
                          priceWithoutTax * item.quantity;

                        return (
                          <tr
                            key={idx}
                            className="border-b border-black last:border-b-0"
                          >
                            <td className="p-1 border-r border-black text-center">
                              {idx + 1}
                            </td>
                            <td className="p-1 border-r border-black">
                              {store.products?.find(p => p.id === item.productId)?.code || ""}
                            </td>
                            <td className="p-1 border-r border-black">
                              {item.productName}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {item.quantity} {item.unit || "Adet"}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {Number(priceWithoutTax || 0).toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 4,
                              })}{" "}
                              TL
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              %{taxRate}
                            </td>
                            <td className="p-1 border-r border-black text-right">
                              {Number((taxAmount * item.quantity) || 0).toLocaleString(
                                "tr-TR",
                                { minimumFractionDigits: 2 },
                              )}{" "}
                              TL
                            </td>
                            <td className="p-1 border-r border-black text-right"></td>
                            <td className="p-1 text-right">
                              {Number(totalItemWithoutTax || 0).toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                              })}{" "}
                              TL
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr className="border-b border-black">
                        <td className="p-1 border-r border-black text-center">
                          1
                        </td>
                        <td className="p-1 border-r border-black">1K</td>
                        <td className="p-1 border-r border-black">
                          Muhtelif Ürün / Hizmet Satışı
                        </td>
                        <td className="p-1 border-r border-black text-right">
                          1 Adet
                        </td>
                        <td className="p-1 border-r border-black text-right">
                          {Number((previewInvoice.amount || 0) / 1.2).toLocaleString(
                            "tr-TR",
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 8,
                            },
                          )}{" "}
                          TL
                        </td>
                        <td className="p-1 border-r border-black text-right">
                          %20,00
                        </td>
                        <td className="p-1 border-r border-black text-right">
                          {(
                            (previewInvoice.amount || 0) -
                            (previewInvoice.amount || 0) / 1.2
                          ).toLocaleString("tr-TR", {
                            minimumFractionDigits: 2,
                          })}{" "}
                          TL
                        </td>
                        <td className="p-1 border-r border-black text-right"></td>
                        <td className="p-1 text-right">
                          {Number((previewInvoice.amount || 0) / 1.2).toLocaleString(
                            "tr-TR",
                            { minimumFractionDigits: 2 },
                          )}{" "}
                          TL
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {/* Totals Box */}
                <div className="flex justify-end mb-4">
                  <div className="w-[45%]">
                    <table className="w-full text-right border-collapse border border-black">
                      <tbody>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Mal Hizmet Toplam Tutarı
                          </td>
                          <td className="p-1 w-32 border-l-2 border-black border-l-gray-300">
                            {Number(
                              (previewInvoice as any).subTotal || invoiceOrder?.subTotal ||
                              (previewInvoice.amount || 0) / 1.2 || 0
                            ).toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            TL
                          </td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Toplam İskonto
                          </td>
                          <td className="p-1 border-l-2 border-black border-l-gray-300">
                            {(
                              (invoiceOrder as any)?.discountTotal || 0
                            ).toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            TL
                          </td>
                        </tr>
                        <tr className="border-b border-black">
                          <td className="p-1 font-bold border-r border-black">
                            Hesaplanan KDV Toplamı
                          </td>
                          <td className="p-1 border-l-2 border-black border-l-gray-300">
                            {Number(
                              (previewInvoice as any).taxTotal || invoiceOrder?.taxTotal ||
                              (previewInvoice.amount || 0) -
                                (previewInvoice.amount || 0) / 1.2 || 0
                            ).toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            TL
                          </td>
                        </tr>
                        <tr className="border-b border-black bg-gray-50">
                          <td className="p-1 font-bold border-r border-black">
                            Vergiler Dahil Toplam Tutar
                          </td>
                          <td className="p-1 border-l-2 border-black border-l-gray-300">
                            {Number(
                              (previewInvoice as any).total || invoiceOrder?.total || previewInvoice.amount || 0
                            ).toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            TL
                          </td>
                        </tr>
                        <tr className="border-b border-black font-bold">
                          <td className="p-1 border-r border-black">
                            Ödenecek Tutar
                          </td>
                          <td className="p-1 border-l-2 border-black border-l-gray-300">
                            {Number(
                              (previewInvoice as any).total || invoiceOrder?.total || previewInvoice.amount || 0
                            ).toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            TL
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                {/* Notes */}
                {(store.settings?.invoiceTemplate_notes || (store.settings?.invoiceTemplate_banks && store.settings.invoiceTemplate_banks.length > 0)) && (
                  <div className="border border-black p-2 mb-4 text-[10px] whitespace-pre-wrap">
                    {store.settings?.invoiceTemplate_notes &&
                      store.settings.invoiceTemplate_notes
                        .split("\n")
                        .map((line, i) => (
                          <div key={i} className="font-bold">
                            {line ? `Not: ${line}` : ""}
                          </div>
                        ))}
                    {store.settings?.invoiceTemplate_banks &&
                      store.settings.invoiceTemplate_banks.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-black border-dashed">
                          <div className="font-bold mb-1 underline mt-1">
                            BANKA HESAP BİLGİLERİMİZ
                          </div>
                          {store.settings.invoiceTemplate_banks.map((b, i) => (
                            <div key={i} className="font-bold">
                              Banka: {b.bankName} | Alıcı: {b.accountName} | IBAN:{" "}
                              {b.iban}
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                )}
                \n\n {/* Footer */}
                <div className="border border-black p-2 flex font-bold text-[10px]">
                  <div
                    className="w-1/2 border-r border-black pr-2"
                    style={{
                      color: store.settings?.invoiceTemplate_color || "#059669",
                    }}
                  >
                    {store.settings?.companyName ||
                      "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ"}
                  </div>
                  <div className="w-1/2 pl-2">
                    {store.settings?.invoiceTemplate_notes?.includes("IBAN")
                      ? ""
                      : "IBAN: TR50 0021 0000 0013 4303 2000 01"}
                  </div>
                </div>
              </div>
              ) : (
                <ThermalEArsiv previewInvoice={previewInvoice} invoiceOrder={invoiceOrder} store={store} invoiceCustomer={invoiceCustomer} />
              )}
            </div>
          </div>
        </div>
      )}

      {pendingIncomingInvoices.length > 0 && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Toplu XML Yükleme Onayı</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Onayladığınızda faturalar carilere, ürünlere ve seçilen depoya otomatik işlenir.
                </p>
              </div>
              <button
                onClick={() => setPendingIncomingInvoices([])}
                disabled={isProcessingIncoming}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="px-4 py-3 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-blue-900 font-medium">
                <WarehouseIcon size={16} className="text-blue-600" />
                <span>Ürünlerin Ekleneceği Hedef Depo:</span>
              </div>
              <select
                value={targetWarehouseName}
                onChange={(e) => setTargetWarehouseName(e.target.value)}
                disabled={isProcessingIncoming}
                className="px-3 py-1.5 bg-white border border-blue-200 rounded-lg text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Gelen Fatura">Gelen Fatura (Varsayılan)</option>
                {(store.warehouses || [])
                  .filter((w: any) => w.name && w.name !== 'Gelen Fatura')
                  .map((w: any) => (
                    <option key={w.id} value={w.name}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="p-4 flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                    <th className="p-3">Fatura No</th>
                    <th className="p-3">Tarih</th>
                    <th className="p-3">VKN/TCKN</th>
                    <th className="p-3">Unvan</th>
                    <th className="p-3 text-center">Kalem</th>
                    <th className="p-3">KDV</th>
                    <th className="p-3 text-right">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingIncomingInvoices.map((inv, idx) => (
                    <tr key={idx} className="border-b last:border-0 hover:bg-gray-50 border-gray-100">
                      <td className="p-3 font-medium text-gray-900">{inv.id}</td>
                      <td className="p-3 text-gray-600">{new Date(inv.date).toLocaleDateString('tr-TR')}</td>
                      <td className="p-3 text-gray-600">{inv.supplierTaxNumber || '-'}</td>
                      <td className="p-3 text-gray-600">{inv.customerName}</td>
                      <td className="p-3 text-center text-gray-600">{inv.items?.length || 0} ürün</td>
                      <td className="p-3 text-gray-600">{Number(inv.taxTotal || 0).toLocaleString("tr-TR", { style: "currency", currency: inv.currency || "TRY" })}</td>
                      <td className="p-3 text-right font-medium text-emerald-600">
                        {Number(inv.total || 0).toLocaleString("tr-TR", { style: "currency", currency: inv.currency || "TRY" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2 p-4 border-t bg-gray-50">
               <button
                 onClick={() => setPendingIncomingInvoices([])}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors"
               >
                 İptal
               </button>
               <button
                 onClick={async () => {
                    setIsProcessingIncoming(true);
                    try {
                      const existingIds = new Set((store.eInvoices || []).map((i: any) => String(i.id)));
                      const toAdd = pendingIncomingInvoices.filter((inv) => !existingIds.has(String(inv.id)));
                      for (const inv of toAdd) {
                        await apiFetch('/api/e_invoices', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(inv),
                        });
                      }
                      store.hydrateEInvoices([...(store.eInvoices || []), ...toAdd]);
                      setPendingIncomingInvoices([]);
                      toast.success(`${toAdd.length} adet fatura listeye eklendi (henüz işlenmedi).`);
                    } catch (err: any) {
                      toast.error(`Faturalar kaydedilirken hata oluştu: ${err?.message || ''}`);
                    } finally {
                      setIsProcessingIncoming(false);
                    }
                 }}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-medium transition-colors"
               >
                 Sadece Listeye Ekle
               </button>
               <button
                 onClick={async () => {
                    const results = await processIncomingInvoices(pendingIncomingInvoices, targetWarehouseName);
                    if (results.length > 0) {
                      setPendingIncomingInvoices([]);
                    }
                 }}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
               >
                 <Check size={16} /> {isProcessingIncoming ? 'İşleniyor...' : 'Onayla ve Cari / Stoklara İşle'}
               </button>
            </div>
          </div>
        </div>
      )}

      {/* GİB Mükellef & PK Etiket Sorgulama Modalı */}
      {isTaxpayerModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">GİB E-Fatura Mükellef Sorgulama</h3>
                <p className="text-xs text-gray-500">VKN veya TCKN ile alıcının e-Fatura mükellefiyeti ve PK etiketlerini sorgulayın.</p>
              </div>
              <button
                onClick={() => setIsTaxpayerModalOpen(false)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCheckTaxpayer} className="flex gap-2 mb-4">
              <input
                type="text"
                maxLength={11}
                value={taxpayerVknInput}
                onChange={(e) => setTaxpayerVknInput(e.target.value.replace(/\D/g, ""))}
                placeholder="10 haneli VKN veya 11 haneli TCKN"
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={isCheckingTaxpayer}
                className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5"
              >
                <Search size={15} /> {isCheckingTaxpayer ? "Sorgulanıyor..." : "Sorgula"}
              </button>
            </form>
            {taxpayerResult && (
              <div className={`p-4 rounded-xl border ${taxpayerResult.isEFaturaUser ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-gray-900">
                    {taxpayerResult.isEFaturaUser ? "E-Fatura Mükellefi" : "E-Fatura Mükellefi Değil (E-Arşiv)"}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${taxpayerResult.isEFaturaUser ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"}`}>
                    Önerilen: {taxpayerResult.recommendedChannel}
                  </span>
                </div>
                {taxpayerResult.title && (
                  <p className="text-xs text-gray-700 mb-2">
                    <span className="font-semibold">Unvan:</span> {taxpayerResult.title}
                  </p>
                )}
                {Array.isArray(taxpayerResult.aliases) && taxpayerResult.aliases.length > 0 && (
                  <div className="mt-2">
                    <div className="text-xs font-semibold text-gray-700 mb-1">Posta Kutusu (PK) Etiketleri:</div>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {taxpayerResult.aliases.map((a: any, i: number) => (
                        <div key={i} className="text-xs bg-white px-2.5 py-1.5 rounded border border-emerald-200 font-mono text-gray-800 break-all">
                          {a.alias}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* KolayEntegrasyon Fatura İptal Modalı */}
      {cancelModalInvoice && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-900">Fatura İptal Onayı</h3>
              <button
                onClick={() => setCancelModalInvoice(null)}
                disabled={isCancelling}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-3">
              <span className="font-semibold text-gray-900">{cancelModalInvoice.id}</span> numaralı{" "}
              <span className="font-semibold">{cancelModalInvoice.type}</span> belgesini Esila Efatura üzerinden iptal etmek üzeresiniz.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-700 mb-1">İptal Nedeni</label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-red-500"
                placeholder="Örn: Müşteri talebi ile iptal"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCancelModalInvoice(null)}
                disabled={isCancelling}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                Vazgeç
              </button>
              <button
                onClick={handleConfirmCancelInvoice}
                disabled={isCancelling}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 disabled:bg-gray-400 rounded-lg text-sm font-medium flex items-center gap-1.5"
              >
                <Ban size={15} /> {isCancelling ? "İptal Ediliyor..." : "Faturayı İptal Et"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ticari Fatura Uygulama Yanıtı (KABUL / RED) Modalı */}
      {appResponseModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-900">
                Ticari Fatura {appResponseModal.responseCode === "KABUL" ? "Kabul" : "Red"} Yanıtı
              </h3>
              <button
                onClick={() => setAppResponseModal(null)}
                disabled={isSendingAppResponse}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-3">
              <span className="font-semibold text-gray-900">{appResponseModal.invoice.id}</span> ({appResponseModal.invoice.customerName}) için GİB'e{" "}
              <span className={`font-bold ${appResponseModal.responseCode === "KABUL" ? "text-emerald-700" : "text-red-700"}`}>
                {appResponseModal.responseCode}
              </span>{" "}
              uygulama yanıtı gönderilecektir.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-700 mb-1">Yanıt Açıklaması</label>
              <input
                type="text"
                value={appResponseReason}
                onChange={(e) => setAppResponseReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={appResponseModal.responseCode === "KABUL" ? "Fatura kabul edildi." : "Red gerekçesini yazınız..."}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setAppResponseModal(null)}
                disabled={isSendingAppResponse}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                Vazgeç
              </button>
              <button
                onClick={handleConfirmAppResponse}
                disabled={isSendingAppResponse}
                className={`px-4 py-2 text-white rounded-lg text-sm font-medium disabled:bg-gray-400 ${
                  appResponseModal.responseCode === "KABUL"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isSendingAppResponse ? "Gönderiliyor..." : `${appResponseModal.responseCode} Yanıtı Gönder`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
