import React, { useState, useMemo } from 'react';
import { useAppStore } from '../lib/store';
import { apiFetch, invalidateApiCache } from '../lib/api';
import { confirmAction } from '../lib/confirmDialog';
import {
  buildOrderDeleteConfirmMessage,
  cancelOrderWithFinancialCleanup,
  deleteOrdersWithFinancialCleanup,
} from '../lib/orderCleanup';
import { 
  FileText, Search, Filter, ShoppingCart, ShoppingBag, ArrowUpRight, 
  Eye, Calendar, Box, Package, User, Hash, FileCheck, CircleDollarSign, X, RotateCcw,
  Download, Trash2, CheckSquare, Square, Receipt, Printer, Send, ShieldCheck, RefreshCw, AlertCircle, Layers,
  CheckCircle2, Clock, Truck, XCircle, PackageCheck, TrendingUp, Wrench
} from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { QuickEDespatchModal, QuickEDespatchPrefill } from '../components/QuickEDespatchModal';
import { BulkEDespatchModal } from '../components/BulkEDespatchModal';
import {
  isAutoEArsivEnabled,
  printEArsivThermalCopy,
  printInfoReceiptThermal,
  reprintThermalHtml,
} from '../lib/autoEArsiv';
import {
  fetchTcmbRateForCurrency,
  normalizeCurrencyCode,
  formatTcmbConversionNote,
  appendTcmbConversionNote,
  roundCurrency2,
  roundUnitPrice4,
} from '../lib/currency';
import {
  GIB_INVOICE_TYPES,
  GIB_TEVKIFAT_CODES,
  GIB_EXCEPTION_CODES,
  GIB_SPECIAL_BASE_CODES,
  GIB_EXPORT_REGISTERED_CODES,
  GIB_SGK_TYPES,
  GIB_PHARMA_TRACKING_TYPES,
  GIB_INVESTMENT_INCENTIVE_CODES,
  getInvoiceTypeDef,
  getScenariosForChannel,
  getTevkifatByCode,
  getExceptionByCode,
  getSpecialBaseByCode,
  getExportRegisteredByCode,
  calculateWithholdingFromTax,
} from '../lib/gibTaxCodes';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';

export const Satislar: React.FC = () => {
  const store = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | 'invoiced' | 'uninvoiced'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pos' | 'proposal' | 'service'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'this_week' | 'this_month' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [despatchModalPrefill, setDespatchModalPrefill] = useState<QuickEDespatchPrefill | null>(null);
  const [bulkDespatchPrefills, setBulkDespatchPrefills] = useState<QuickEDespatchPrefill[] | null>(null);

  // Single E-Fatura / E-Arşiv creation modal state
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<Order | null>(null);
  const [invoiceChannel, setInvoiceChannel] = useState<'E-Fatura' | 'E-Arşiv Fatura'>('E-Arşiv Fatura');
  const [invoiceScenario, setInvoiceScenario] = useState<string>('EARSIVFATURA');
  const [invoiceTypeCode, setInvoiceTypeCode] = useState<string>('SATIS');
  const [invoiceExceptionCode, setInvoiceExceptionCode] = useState<string>('351');
  const [invoiceReturnNumber, setInvoiceReturnNumber] = useState<string>('');
  const [invoiceReturnDate, setInvoiceReturnDate] = useState<string>('');
  const [invoiceWithholdingCode, setInvoiceWithholdingCode] = useState<string>('603');
  const [invoiceSpecialBaseCode, setInvoiceSpecialBaseCode] = useState<string>('812');
  const [invoiceSpecialBaseAmount, setInvoiceSpecialBaseAmount] = useState<string>('');
  const [invoiceExportRegCode, setInvoiceExportRegCode] = useState<string>('701');
  const [invoiceExportRegDiibNo, setInvoiceExportRegDiibNo] = useState<string>('');
  const [invoiceAccommodationRate, setInvoiceAccommodationRate] = useState<number>(2);
  const [invoiceSgkType, setInvoiceSgkType] = useState<string>('SAGLIK_ECZ');
  const [invoiceSgkPartyCode, setInvoiceSgkPartyCode] = useState<string>('');
  const [invoiceSgkDocNo, setInvoiceSgkDocNo] = useState<string>('');
  const [invoicePeriodStart, setInvoicePeriodStart] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [invoicePeriodEnd, setInvoicePeriodEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [invoiceHalKunyeNo, setInvoiceHalKunyeNo] = useState<string>('');
  const [invoiceChargingStationId, setInvoiceChargingStationId] = useState<string>('');
  const [invoiceVehiclePlate, setInvoiceVehiclePlate] = useState<string>('');
  const [invoicePharmaType, setInvoicePharmaType] = useState<string>('ILAC');
  const [invoicePharmaCode, setInvoicePharmaCode] = useState<string>('');
  const [invoiceIncentiveCode, setInvoiceIncentiveCode] = useState<string>('308');
  const [invoiceIncentiveNo, setInvoiceIncentiveNo] = useState<string>('');
  const [invoiceIncentiveDate, setInvoiceIncentiveDate] = useState<string>('');
  const [invoiceDestinationUrn, setInvoiceDestinationUrn] = useState<string>('');
  const [invoiceExchangeRate, setInvoiceExchangeRate] = useState<number>(1);
  const [isFetchingTcmbRate, setIsFetchingTcmbRate] = useState<boolean>(false);
  const [invoiceTcmbDate, setInvoiceTcmbDate] = useState<string>('');
  const [invoiceNote, setInvoiceNote] = useState<string>('');
  const [isCheckingTaxpayer, setIsCheckingTaxpayer] = useState(false);
  const [taxpayerInfo, setTaxpayerInfo] = useState<{
    checked: boolean;
    isEFaturaUser: boolean;
    title?: string;
    aliases: Array<{ alias: string; title?: string; type?: string }>;
    message?: string;
  } | null>(null);
  const [isSubmittingInvoice, setIsSubmittingInvoice] = useState(false);

  // Bulk E-Fatura modal state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);

  // 80mm Receipt / E-Arşiv Preview & Print Modal state
  const [printPreviewOrder, setPrintPreviewOrder] = useState<Order | null>(null);
  const [printPreviewMode, setPrintPreviewMode] = useState<'bilgi_fisi' | 'earsiv'>('bilgi_fisi');
  const [printPreviewData, setPrintPreviewData] = useState<{
    html: string;
    documentID: string;
    linkedInvoice: any;
    mode: 'bilgi_fisi' | 'earsiv';
  } | null>(null);
  const [previewFrameHeight, setPreviewFrameHeight] = useState<number>(560);

  const getOrderSource = (order: Order) => {
    if (order.serviceTicketId) {
      return { label: 'Arıza Formundan', color: 'bg-amber-100 text-amber-700', icon: Wrench };
    }
    if (order.proposalId) {
      return { label: 'Tekliften', color: 'bg-indigo-100 text-indigo-700', icon: FileCheck };
    }
    return { label: 'Hızlı Satış / Sipariş', color: 'bg-emerald-100 text-emerald-700', icon: ShoppingCart };
  };

  const findOrderInvoice = (orderId: string) => {
    return (store.eInvoices || []).find(
      (inv: any) => String(inv.orderId || '') === String(orderId) && inv.status !== 'Reddedildi'
    );
  };

  const findOrderEDespatch = (orderId: string) => {
    return (store.eDespatches || []).find(
      (d) => String(d.orderId || '') === String(orderId) && d.status !== 'İptal Edildi'
    );
  };

  const buildSaleDespatchPrefill = (order: Order): QuickEDespatchPrefill => {
    const { customer, enrichedItems } = buildOrderInvoiceData(order);
    return {
      sourceLabel: `Satış #${order.id}`,
      orderId: order.id,
      customerId: customer?.id || order.customerId,
      customerName: customer?.companyName || customer?.name || order.customerName || 'Müşteri',
      customerTaxNumber: customer?.taxNumber || (customer as any)?.tcNo || '',
      customerTaxOffice: customer?.taxOffice || '',
      customerAddress: customer?.address || '',
      customerCity: customer?.city || 'İstanbul',
      customerDistrict: customer?.district || 'Merkez',
      items: enrichedItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        quantity: Number(it.quantity) || 1,
        unit: it.unit || 'Adet',
        unitPrice: Number(it.netPrice ?? it.price) || 0,
      })),
      notes: order.notes ? `${order.id} no'lu satış sevkiyatı. ${order.notes}` : `${order.id} no'lu satış sevkiyatı.`,
      transportMode: order.cargoProvider && order.cargoProvider !== 'Kendi Aracımız' ? 'carrier' : 'own',
      carrierName: order.cargoProvider && order.cargoProvider !== 'Kendi Aracımız' ? order.cargoProvider : undefined,
    };
  };

  const openEDespatchForOrder = (order: Order) => {
    setDespatchModalPrefill(buildSaleDespatchPrefill(order));
  };

  const handleOpenBulkDespatch = () => {
    const targets = (store.orders || []).filter(
      (o) => selectedOrderIds.includes(o.id) && o.status !== OrderStatus.CANCELLED
    );
    if (targets.length === 0) {
      toast.error('Toplu E-İrsaliye kesmek için en az bir aktif satış seçin.');
      return;
    }
    setBulkDespatchPrefills(targets.map((o) => buildSaleDespatchPrefill(o)));
  };

  const buildOrderInvoiceData = (order: Order) => {
    const customer = (store.customers || []).find(
      (c: any) =>
        (order.customerId && String(c.id) === String(order.customerId)) ||
        (order.customerName && (c.name === order.customerName || c.companyName === order.customerName))
    );

    const rawItemsSum = (order.items || []).reduce(
      (s, it: any) => s + (Number(it.price) || 0) * (Number(it.quantity) || 1) * (1 - (Number(it.discount) || 0) / 100),
      0
    );
    const hasExplicitNetSubTotal =
      typeof order.subTotal === 'number' &&
      order.subTotal > 0 &&
      typeof order.taxTotal === 'number' &&
      order.taxTotal > 0 &&
      Math.abs(rawItemsSum - order.subTotal) <= Math.abs(rawItemsSum - (Number(order.total) || 0)) + 0.05;

    const enrichedItems = (order.items || []).map((item: any) => {
      const product = (store.products || []).find((p: any) => String(p.id) === String(item.productId));
      const taxRate = Number.isFinite(Number(item.taxRate))
        ? Number(item.taxRate)
        : Number.isFinite(Number(product?.taxRate))
          ? Number(product?.taxRate)
          : 20;
      const rawPrice = Number(item.price) || 0;
      const netPrice = hasExplicitNetSubTotal
        ? rawPrice
        : Math.round(((rawPrice / (1 + taxRate / 100)) + Number.EPSILON) * 100) / 100;
      const grossPrice = hasExplicitNetSubTotal
        ? Math.round((rawPrice * (1 + taxRate / 100) + Number.EPSILON) * 100) / 100
        : rawPrice;
      return {
        productId: item.productId,
        productName: item.productName || item.name || product?.name || 'Ürün / Hizmet',
        code: product?.code || product?.barcode || '',
        quantity: Number(item.quantity) || 1,
        unit: item.unit || product?.unit || 'Adet',
        netPrice,
        price: grossPrice,
        taxRate,
        discount: Number(item.discount) || 0,
      };
    });

    const total = Number(order.total) || enrichedItems.reduce((s, it) => s + it.price * it.quantity, 0);
    let subTotal = Number(order.subTotal) || 0;
    let taxTotal = Number(order.taxTotal) || 0;
    if (!subTotal && total > 0) {
      let calcSub = 0;
      let calcTax = 0;
      for (const it of enrichedItems) {
        const gross = it.price * it.quantity * (1 - (it.discount || 0) / 100);
        const net = gross / (1 + (it.taxRate || 0) / 100);
        calcSub += net;
        calcTax += gross - net;
      }
      subTotal = Number(calcSub.toFixed(2));
      taxTotal = Number(calcTax.toFixed(2));
    }

    return { customer, enrichedItems, subTotal, taxTotal, total };
  };

  const generateOrderReceipt = (order: Order, mode: 'bilgi_fisi' | 'earsiv', autoPrint = false) => {
    const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(order);
    const linkedInvoice = findOrderInvoice(order.id);
    const resolvedCustomerName =
      customer?.companyName || customer?.name || order.customerName || 'Perakende Müşteri';
    const paymentMethod =
      (order as any).paymentMethod || (order.proposalId ? 'Sipariş / Teklif' : 'Hızlı Satış');

    const receiptItems = enrichedItems.map((it) => {
      const lineTotal = Number(
        (it.price * it.quantity * (1 - (it.discount || 0) / 100)).toFixed(2)
      );
      return {
        name: it.productName || 'Ürün / Hizmet',
        quantity: it.quantity,
        unit: it.unit || 'Adet',
        price: it.price,
        total: lineTotal,
        taxRate: it.taxRate,
        discount: it.discount || 0,
      };
    });

    if (mode === 'earsiv') {
      const documentID = linkedInvoice?.id || order.id;
      const documentUUID = linkedInvoice?.uuid || '';
      const hasLinkedItems =
        linkedInvoice && Array.isArray((linkedInvoice as any).items) && (linkedInvoice as any).items.length > 0;
      const thermalItems = hasLinkedItems
        ? (linkedInvoice as any).items.map((it: any) => {
            const p = Number(it.price ?? it.unitPrice ?? 0);
            const q = Number(it.quantity) || 1;
            const d = Number(it.discount ?? it.discountRate ?? 0);
            return {
              name: it.productName || it.name || 'Ürün / Hizmet',
              quantity: q,
              unit: it.unit || 'Adet',
              price: p,
              total: Number((p * q * (1 - d / 100)).toFixed(2)),
              taxRate: it.taxRate ?? 20,
              discount: d,
            };
          })
        : receiptItems;
      const linkedTcmbNote =
        linkedInvoice &&
        (linkedInvoice as any).originalCurrency &&
        (linkedInvoice as any).originalCurrency !== 'TRY' &&
        Number((linkedInvoice as any).exchangeRate) > 0
          ? String((linkedInvoice as any).notes || (linkedInvoice as any).note || '')
              .split('|')
              .map((s: string) => s.trim())
              .filter((s: string) => /TCMB|Orijinal Satış/i.test(s))
              .join(' | ') ||
            formatTcmbConversionNote({
              originalCurrency: (linkedInvoice as any).originalCurrency,
              exchangeRate: Number((linkedInvoice as any).exchangeRate),
              exchangeRateDate: (linkedInvoice as any).exchangeRateDate,
              originalTotal: Number((linkedInvoice as any).originalTotal || 0),
              tryTotal: Number((linkedInvoice as any).total ?? (linkedInvoice as any).amount ?? total),
            })
          : undefined;
      const html = printEArsivThermalCopy({
        settings: store.settings,
        documentID,
        documentUUID,
        orderId: order.id,
        customer,
        customerName: resolvedCustomerName,
        paymentMethod,
        date: (linkedInvoice as any)?.date || order.date,
        items: thermalItems,
        subTotal: typeof (linkedInvoice as any)?.subTotal === 'number' ? (linkedInvoice as any).subTotal : subTotal,
        taxTotal: typeof (linkedInvoice as any)?.taxTotal === 'number' ? (linkedInvoice as any).taxTotal : taxTotal,
        total: Number((linkedInvoice as any)?.total ?? (linkedInvoice as any)?.amount ?? total),
        currency: (linkedInvoice as any)?.currency || 'TRY',
        exchangeRateNote: linkedTcmbNote,
        pricesIncludeTax: true,
        autoPrint,
      });
      return { html, documentID, linkedInvoice, mode };
    }

    const html = printInfoReceiptThermal({
      settings: store.settings,
      receiptNumber: order.id,
      customerName: resolvedCustomerName,
      paymentMethod,
      date: order.date,
      items: receiptItems,
      subTotal,
      taxTotal,
      total,
      autoPrint,
    });
    return { html, documentID: order.id, linkedInvoice, mode };
  };

  const handlePrintOrder = (order: Order) => {
    const linkedInvoice = findOrderInvoice(order.id);
    const defaultMode: 'bilgi_fisi' | 'earsiv' =
      linkedInvoice || isAutoEArsivEnabled(store.settings) ? 'earsiv' : 'bilgi_fisi';
    const preview = generateOrderReceipt(order, defaultMode, false);
    setPrintPreviewMode(defaultMode);
    setPreviewFrameHeight(defaultMode === 'earsiv' ? 640 : 560);
    setPrintPreviewOrder(order);
    setPrintPreviewData(preview);
  };

  const handleSwitchPreviewMode = (mode: 'bilgi_fisi' | 'earsiv') => {
    if (!printPreviewOrder) return;
    const preview = generateOrderReceipt(printPreviewOrder, mode, false);
    setPrintPreviewMode(mode);
    setPreviewFrameHeight(mode === 'earsiv' ? 640 : 560);
    setPrintPreviewData(preview);
  };

  const handleClosePrintPreview = () => {
    setPrintPreviewOrder(null);
    setPrintPreviewData(null);
  };

  const handleQuickThermalPrint = (order: Order, mode?: 'bilgi_fisi' | 'earsiv') => {
    const linkedInvoice = findOrderInvoice(order.id);
    const resolvedMode: 'bilgi_fisi' | 'earsiv' =
      mode || (linkedInvoice || isAutoEArsivEnabled(store.settings) ? 'earsiv' : 'bilgi_fisi');
    generateOrderReceipt(order, resolvedMode, true);
    const conn = store.settings?.printer_connection_type || 'browser';
    if (conn === 'browser') {
      toast.success(
        resolvedMode === 'earsiv'
          ? '80mm E-Arşiv Fatura yazdırma penceresi hazırlanıyor...'
          : '80mm Bilgi Fişi yazdırma penceresi hazırlanıyor...'
      );
    }
  };

  const handleBulkPrint = () => {
    if (selectedOrderIds.length === 0) return;
    const selectedOrders = store.orders.filter((o) => selectedOrderIds.includes(o.id));
    if (selectedOrders.length === 0) return;
    if (selectedOrders.length === 1) {
      handlePrintOrder(selectedOrders[0]);
      return;
    }
    selectedOrders.forEach((order, idx) => {
      setTimeout(() => {
        handleQuickThermalPrint(order);
      }, idx * 450);
    });
    toast.success(`${selectedOrders.length} satış fişi yazıcıya gönderiliyor...`);
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.status === OrderStatus.CANCELLED) return;
    if (
      !(await confirmAction(
        `${order.id} numaralı satışı/siparişi iptal etmek istediğinize emin misiniz?\n\nÜrünler stoğa geri eklenecek, bağlı cari hareketleri ve kasa/banka tahsilatları temizlenip bakiyeler güncellenecektir.`,
        {
          title: 'Satışı / Siparişi İptal Et',
          confirmLabel: 'Evet, İptal Et',
          cancelLabel: 'Vazgeç',
          variant: 'amber',
        }
      ))
    )
      return;

    const result = cancelOrderWithFinancialCleanup(order, store, {
      restoreStock: true,
    });
    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `Satış iptal edildi (${details.join(' ve ')} kaydı temizlendi).`
        : 'Satış iptal edildi ve stoklar geri eklendi.'
    );
  };

  const handleDeleteOrder = async (order: Order) => {
    const confirmMsg = buildOrderDeleteConfirmMessage([order], store);
    if (
      !(await confirmAction(confirmMsg, {
        title: 'Siparişi Kalıcı Olarak Sil',
        confirmLabel: 'Evet, Siparişi Sil',
        cancelLabel: 'Vazgeç',
        variant: 'danger',
      }))
    )
      return;

    const result = deleteOrdersWithFinancialCleanup([order], store, {
      restoreStockForPosOrders: true,
    });
    setSelectedOrderIds((prev) => prev.filter((id) => id !== order.id));
    if (selectedOrder?.id === order.id) setSelectedOrder(null);

    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `Sipariş silindi (${details.join(' ve ')} hareketi kaldırıldı, bakiyeler güncellendi).`
        : 'Sipariş kalıcı olarak silindi.'
    );
  };

  const handleBulkDelete = async () => {
    if (selectedOrderIds.length === 0) return;
    const targets = store.orders.filter((o) => selectedOrderIds.includes(o.id));
    if (targets.length === 0) return;

    const confirmMsg = buildOrderDeleteConfirmMessage(targets, store);
    if (
      !(await confirmAction(confirmMsg, {
        title: 'Seçili Siparişleri Sil',
        confirmLabel: `Evet, ${targets.length} Kaydı Sil`,
        cancelLabel: 'Vazgeç',
        variant: 'danger',
      }))
    )
      return;

    const result = deleteOrdersWithFinancialCleanup(targets, store, {
      restoreStockForPosOrders: true,
    });
    setSelectedOrderIds([]);
    if (selectedOrder && targets.some((o) => o.id === selectedOrder.id)) {
      setSelectedOrder(null);
    }

    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `${result.deletedOrderCount} kayıt silindi (${details.join(' ve ')} hareketi kaldırıldı).`
        : `${result.deletedOrderCount} kayıt kalıcı olarak silindi.`
    );
  };

  const handleBulkExport = () => {
    if (selectedOrderIds.length === 0) return;

    const ordersToExport = store.orders.filter(o => selectedOrderIds.includes(o.id));
    
    const exportData = ordersToExport.map(o => ({
      'Satış No': o.id,
      'Tarih': new Date(o.date).toLocaleString('tr-TR'),
      'Müşteri': o.customerName || 'Bilinmiyor',
      'Kaynak': o.proposalId ? 'Tekliften' : 'Hızlı Satış',
      'Durum': o.status,
      'Tutar': o.total
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Secili_Satislar");
    XLSX.writeFile(wb, `secili_satislar_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const generateDraftInvoiceId = (channel: 'E-Fatura' | 'E-Arşiv Fatura') => {
    const prefix =
      channel === 'E-Fatura'
        ? String(store.settings.prefix_efatura || 'ESL').trim().toUpperCase().slice(0, 3) || 'ESL'
        : String(store.settings.prefix_earsiv || 'EAR').trim().toUpperCase().slice(0, 3) || 'EAR';
    const year = new Date().getFullYear();
    const seq = String(Date.now()).slice(-7);
    return `${prefix}${year}00${seq}`;
  };

  const persistNewEInvoice = async (invoiceRecord: any) => {
    const res = await apiFetch('/api/e_invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invoiceRecord),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(errText || 'Fatura veritabanına kaydedilemedi.');
    }
    invalidateApiCache();
    store.hydrateEInvoices([invoiceRecord, ...(store.eInvoices || []).filter((i: any) => String(i.id) !== String(invoiceRecord.id))]);
  };

  const fetchSingleInvoiceTcmbRate = async (
    targetCurrency: string,
    targetDate?: string,
    showToast = false
  ): Promise<number> => {
    const norm = normalizeCurrencyCode(targetCurrency);
    if (norm === 'TRY') {
      setInvoiceExchangeRate(1);
      setInvoiceTcmbDate('');
      return 1;
    }
    setIsFetchingTcmbRate(true);
    try {
      const res = await fetchTcmbRateForCurrency(norm, targetDate);
      if (res.success && res.rate > 0) {
        setInvoiceExchangeRate(res.rate);
        setInvoiceTcmbDate(res.date || targetDate || '');
        if (showToast) {
          toast.success(`TCMB ${norm} kuru çekildi: 1 ${norm} = ${res.rate.toFixed(4)} ₺ (${res.date})`);
        }
        return res.rate;
      }
      if (showToast) {
        toast.error(res.error || `TCMB ${norm} kuru alınamadı.`);
      }
      return 0;
    } catch {
      if (showToast) toast.error('TCMB döviz kurlarına ulaşılamadı.');
      return 0;
    } finally {
      setIsFetchingTcmbRate(false);
    }
  };

  const openInvoiceModal = async (order: Order) => {
    if (order.status === OrderStatus.CANCELLED) {
      toast.error('İptal edilmiş satış için e-Fatura oluşturulamaz.');
      return;
    }
    const existing = findOrderInvoice(order.id);
    if (existing) {
      toast.error(`Bu satış için zaten fatura mevcut (${existing.id} - ${existing.status}).`);
      return;
    }

    const { customer, enrichedItems, taxTotal } = buildOrderInvoiceData(order);
    const hasZeroKdvOrder =
      taxTotal === 0 || enrichedItems.some((it) => Number(it.taxRate) === 0);
    const orderCurrency = normalizeCurrencyCode(order.currency);
    const orderIssueDate = new Date(order.date || Date.now()).toISOString().slice(0, 10);
    const initialRate = orderCurrency === 'TRY' ? 1 : (Number(order.exchangeRate) || 1);

    setInvoiceModalOrder(order);
    setInvoiceChannel('E-Arşiv Fatura');
    setInvoiceScenario('EARSIVFATURA');
    setInvoiceTypeCode(hasZeroKdvOrder ? 'ISTISNA' : 'SATIS');
    setInvoiceExceptionCode('351');
    setInvoiceReturnNumber('');
    setInvoiceReturnDate('');
    setInvoiceWithholdingCode('603');
    setInvoiceSpecialBaseCode('812');
    setInvoiceSpecialBaseAmount('');
    setInvoiceExportRegCode('701');
    setInvoiceExportRegDiibNo('');
    setInvoiceAccommodationRate(2);
    setInvoiceSgkType('SAGLIK_ECZ');
    setInvoiceSgkPartyCode('');
    setInvoiceSgkDocNo('');
    const todayStr = new Date().toISOString().slice(0, 10);
    setInvoicePeriodStart(todayStr);
    setInvoicePeriodEnd(todayStr);
    setInvoiceHalKunyeNo('');
    setInvoiceChargingStationId('');
    setInvoiceVehiclePlate('');
    setInvoicePharmaType('ILAC');
    setInvoicePharmaCode('');
    setInvoiceIncentiveCode('308');
    setInvoiceIncentiveNo('');
    setInvoiceIncentiveDate('');
    setInvoiceDestinationUrn('');
    setInvoiceExchangeRate(initialRate);
    setInvoiceTcmbDate('');
    setInvoiceNote(order.notes || `Sipariş / Satış No: ${order.id}`);
    setTaxpayerInfo(null);

    if (orderCurrency !== 'TRY') {
      void fetchSingleInvoiceTcmbRate(orderCurrency, orderIssueDate, false);
    }

    const cleanVkn = String(customer?.taxNumber || '').replace(/\D/g, '');
    const hasKolayCreds = Boolean(store.settings.efatura_username);

    if (hasKolayCreds && (cleanVkn.length === 10 || cleanVkn.length === 11)) {
      setIsCheckingTaxpayer(true);
      try {
        const res = await apiFetch('/api/kolayentegrasyon/check-taxpayer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vkn: cleanVkn,
            username: store.settings.efatura_username || '',
            password: store.settings.efatura_password || '',
            apiKey: store.settings.efatura_apikey || '',
          }),
        });
        const data = await res.json();
        if (data.success) {
          const isEF = Boolean(data.isEFaturaUser);
          setInvoiceChannel(isEF ? 'E-Fatura' : 'E-Arşiv Fatura');
          setInvoiceScenario(isEF ? 'TICARIFATURA' : 'EARSIVFATURA');
          setInvoiceDestinationUrn(isEF ? (data.defaultPkAlias || '') : '');
          setTaxpayerInfo({
            checked: true,
            isEFaturaUser: isEF,
            title: data.title || '',
            aliases: Array.isArray(data.aliases) ? data.aliases : [],
          });
        } else {
          setTaxpayerInfo({
            checked: false,
            isEFaturaUser: false,
            aliases: [],
            message: data.error || 'Mükellefiyet sorgulanamadı, varsayılan olarak E-Arşiv seçildi.',
          });
        }
      } catch {
        setTaxpayerInfo({
          checked: false,
          isEFaturaUser: false,
          aliases: [],
          message: 'Esila Efatura mükellef sorgusuna ulaşılamadı.',
        });
      } finally {
        setIsCheckingTaxpayer(false);
      }
    } else if (!hasKolayCreds) {
      setTaxpayerInfo({
        checked: false,
        isEFaturaUser: false,
        aliases: [],
        message: 'Esila Efatura ayarları tanımlı değil. Taslak oluşturabilir veya Ayarlar > E-Fatura bölümünden bilgilerinizi girebilirsiniz.',
      });
    } else {
      setTaxpayerInfo({
        checked: false,
        isEFaturaUser: false,
        aliases: [],
        message: 'Müşteride geçerli VKN/TCKN bulunmadığı için E-Arşiv Fatura seçildi.',
      });
    }
  };

  const handleSubmitSingleInvoice = async (mode: 'send' | 'draft' | 'queue') => {
    if (!invoiceModalOrder) return;

    const isReturnType = invoiceTypeCode === 'IADE' || invoiceTypeCode === 'TEVKIFATIADE';
    const isWithholdingType = invoiceTypeCode === 'TEVKIFAT' || invoiceTypeCode === 'TEVKIFATIADE';

    if (isReturnType && (!invoiceReturnNumber.trim() || !invoiceReturnDate.trim())) {
      toast.error('İade faturası için iade edilecek fatura numarası ve tarihi zorunludur.');
      return;
    }
    if ((invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK') && (!invoicePeriodStart || !invoicePeriodEnd)) {
      toast.error('Şarj faturası için dönem başlangıç ve bitiş tarihi zorunludur.');
      return;
    }
    if (invoiceTypeCode === 'SARJANLIK' && !invoiceChargingStationId.trim()) {
      toast.error('Anlık Şarj faturası için şarj ünitesi seri numarası zorunludur.');
      return;
    }
    if (invoiceTypeCode === 'YATIRIMTESVIK' && !invoiceIncentiveNo.trim()) {
      toast.error('Yatırım Teşvik faturası için Yatırım Teşvik Belge Numarası zorunludur.');
      return;
    }

    setIsSubmittingInvoice(true);
    try {
      const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(invoiceModalOrder);
      const issueDate = new Date(invoiceModalOrder.date || Date.now()).toISOString().slice(0, 10);
      const draftId = generateDraftInvoiceId(invoiceChannel);

      const orderCurrency = normalizeCurrencyCode(invoiceModalOrder.currency);
      const effectiveScenario = invoiceChannel === 'E-Arşiv Fatura' ? 'EARSIVFATURA' : invoiceScenario;
      const shouldConvertToTry = orderCurrency !== 'TRY' && effectiveScenario !== 'IHRACAT';

      let resolvedExchangeRate = orderCurrency === 'TRY' ? 1 : Number(invoiceExchangeRate) || 0;
      let resolvedRateDate = invoiceTcmbDate || issueDate;

      if (orderCurrency !== 'TRY' && (!(resolvedExchangeRate > 0) || resolvedExchangeRate === 1)) {
        const tcmbRes = await fetchTcmbRateForCurrency(orderCurrency, issueDate);
        if (tcmbRes.success && tcmbRes.rate > 0) {
          resolvedExchangeRate = tcmbRes.rate;
          resolvedRateDate = tcmbRes.date || issueDate;
          setInvoiceExchangeRate(tcmbRes.rate);
          setInvoiceTcmbDate(resolvedRateDate);
        } else if (shouldConvertToTry) {
          toast.error(
            tcmbRes.error ||
              `TCMB ${orderCurrency} kuru çekilemediği için fatura TL'ye çevrilemedi. Lütfen kuru manuel girin veya tekrar deneyin.`
          );
          return;
        } else if (!(resolvedExchangeRate > 0)) {
          resolvedExchangeRate = 1;
        }
      }

      const rateMultiplier = shouldConvertToTry ? resolvedExchangeRate : 1;
      const invoiceItems = shouldConvertToTry
        ? enrichedItems.map((it) => ({
            ...it,
            price: roundUnitPrice4(Number(it.price || 0) * rateMultiplier),
            ...(it.netPrice !== undefined && it.netPrice !== null
              ? { netPrice: roundUnitPrice4(Number(it.netPrice) * rateMultiplier) }
              : {}),
          }))
        : enrichedItems;

      const effectiveSubTotal = shouldConvertToTry ? roundCurrency2(subTotal * rateMultiplier) : subTotal;
      const effectiveBaseTaxTotal = shouldConvertToTry ? roundCurrency2(taxTotal * rateMultiplier) : taxTotal;

      const hasZeroKdvOrder =
        effectiveBaseTaxTotal === 0 || invoiceItems.some((it) => Number(it.taxRate) === 0);
      const effectiveInvoiceTypeCode =
        invoiceTypeCode === 'SATIS' && hasZeroKdvOrder ? 'ISTISNA' : invoiceTypeCode;

      const tevkifatDef = isWithholdingType ? getTevkifatByCode(invoiceWithholdingCode) : undefined;
      const withholdingCalc = isWithholdingType
        ? calculateWithholdingFromTax(effectiveBaseTaxTotal, invoiceWithholdingCode)
        : { withholdingAmount: 0, payableTaxAmount: effectiveBaseTaxTotal };
      const accAmount =
        effectiveInvoiceTypeCode === 'KONAKLAMAVERGISI'
          ? roundCurrency2((effectiveSubTotal * (Number(invoiceAccommodationRate) || 0)) / 100)
          : 0;
      const isAllZeroKdv =
        (effectiveInvoiceTypeCode === 'ISTISNA' && effectiveBaseTaxTotal === 0) ||
        effectiveInvoiceTypeCode === 'YATIRIMTESVIK';
      const effectiveTaxTotal = isAllZeroKdv ? 0 : roundCurrency2(effectiveBaseTaxTotal + accAmount);
      const payableTotal =
        effectiveInvoiceTypeCode === 'IHRACKAYITLI' || isAllZeroKdv
          ? effectiveSubTotal
          : roundCurrency2(Math.max(0, effectiveSubTotal + effectiveTaxTotal - withholdingCalc.withholdingAmount));

      const originalPayableTotal = shouldConvertToTry ? roundCurrency2(total) : 0;
      const tcmbNote =
        orderCurrency !== 'TRY' && resolvedExchangeRate > 0
          ? formatTcmbConversionNote({
              originalCurrency: orderCurrency,
              exchangeRate: resolvedExchangeRate,
              exchangeRateDate: resolvedRateDate,
              originalTotal: shouldConvertToTry ? originalPayableTotal : undefined,
              tryTotal: shouldConvertToTry ? payableTotal : undefined,
            })
          : '';
      const finalInvoiceNote = appendTcmbConversionNote(invoiceNote, tcmbNote);
      const finalInvoiceCurrency = shouldConvertToTry ? 'TRY' : orderCurrency;

      const baseInvoice = {
        id: draftId,
        orderId: invoiceModalOrder.id,
        customerName: customer?.companyName || customer?.name || invoiceModalOrder.customerName || 'Müşteri',
        amount: payableTotal,
        subTotal: effectiveSubTotal,
        taxTotal: effectiveTaxTotal,
        total: payableTotal,
        currency: finalInvoiceCurrency,
        exchangeRate: resolvedExchangeRate,
        ...(shouldConvertToTry
          ? {
              originalCurrency: orderCurrency,
              originalTotal: originalPayableTotal,
              exchangeRateDate: resolvedRateDate,
            }
          : orderCurrency !== 'TRY'
            ? { exchangeRateDate: resolvedRateDate }
            : {}),
        type: invoiceChannel,
        scenario: effectiveScenario,
        invoiceType: effectiveInvoiceTypeCode,
        exceptionCode:
          effectiveInvoiceTypeCode === 'ISTISNA'
            ? (invoiceExceptionCode.trim() || '351')
            : effectiveInvoiceTypeCode === 'YATIRIMTESVIK'
              ? invoiceIncentiveCode
              : '',
        exceptionReason:
          effectiveInvoiceTypeCode === 'ISTISNA'
            ? (getExceptionByCode(invoiceExceptionCode || '351')?.name || 'KDV - İstisna Olmayan Diğer')
            : '',
        returnInvoiceNumber: isReturnType ? invoiceReturnNumber.trim() : '',
        returnInvoiceDate: isReturnType ? invoiceReturnDate.trim() : '',
        withholdingCode: isWithholdingType && tevkifatDef ? tevkifatDef.code : '',
        withholdingReason: isWithholdingType && tevkifatDef ? tevkifatDef.name : '',
        withholdingRate: isWithholdingType && tevkifatDef ? tevkifatDef.ratioLabel : '',
        withholdingAmount: isWithholdingType ? withholdingCalc.withholdingAmount : 0,
        payableTaxTotal: invoiceTypeCode === 'IHRACKAYITLI' || isAllZeroKdv ? 0 : withholdingCalc.payableTaxAmount,
        specialBaseCode: invoiceTypeCode === 'OZELMATRAH' ? invoiceSpecialBaseCode : '',
        specialBaseReason: invoiceTypeCode === 'OZELMATRAH' ? (getSpecialBaseByCode(invoiceSpecialBaseCode)?.name || '') : '',
        specialBaseAmount:
          invoiceTypeCode === 'OZELMATRAH' && Number(invoiceSpecialBaseAmount) > 0
            ? roundCurrency2(Number(invoiceSpecialBaseAmount) * rateMultiplier)
            : 0,
        exportRegisteredCode: invoiceTypeCode === 'IHRACKAYITLI' ? invoiceExportRegCode : '',
        exportRegisteredReason: invoiceTypeCode === 'IHRACKAYITLI' ? (getExportRegisteredByCode(invoiceExportRegCode)?.name || '') : '',
        exportRegisteredDiibNo: invoiceTypeCode === 'IHRACKAYITLI' ? invoiceExportRegDiibNo.trim() : '',
        accommodationTaxRate: invoiceTypeCode === 'KONAKLAMAVERGISI' ? Number(invoiceAccommodationRate) || 0 : 0,
        accommodationTaxAmount: accAmount,
        sgkInvoiceType: invoiceTypeCode === 'SGK' ? invoiceSgkType : '',
        sgkPartyCode: invoiceTypeCode === 'SGK' ? invoiceSgkPartyCode.trim() : '',
        sgkDocumentNo: invoiceTypeCode === 'SGK' ? invoiceSgkDocNo.trim() : '',
        invoicePeriodStart:
          invoiceTypeCode === 'SGK' || invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK'
            ? invoicePeriodStart
            : '',
        invoicePeriodEnd:
          invoiceTypeCode === 'SGK' || invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK'
            ? invoicePeriodEnd
            : '',
        halKunyeNo: invoiceTypeCode === 'KOMISYONCU' ? invoiceHalKunyeNo.trim() : '',
        chargingStationId:
          invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK' ? invoiceChargingStationId.trim() : '',
        vehiclePlate:
          invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK' ? invoiceVehiclePlate.trim().toUpperCase() : '',
        pharmaTrackingType: invoiceTypeCode === 'ILAC_TIBBICIHAZ' ? invoicePharmaType : '',
        pharmaTrackingCode: invoiceTypeCode === 'ILAC_TIBBICIHAZ' ? invoicePharmaCode.trim() : '',
        investmentIncentiveCode: invoiceTypeCode === 'YATIRIMTESVIK' ? invoiceIncentiveCode : '',
        investmentIncentiveNo: invoiceTypeCode === 'YATIRIMTESVIK' ? invoiceIncentiveNo.trim() : '',
        investmentIncentiveDate: invoiceTypeCode === 'YATIRIMTESVIK' ? invoiceIncentiveDate.trim() : '',
        destinationUrn: invoiceDestinationUrn.trim(),
        date: issueDate,
        note: finalInvoiceNote,
        notes: finalInvoiceNote,
        items: invoiceItems,
        status: 'Taslak' as const,
      };

      if (mode === 'draft' || mode === 'queue') {
        if (mode === 'queue' && !store.settings.efatura_username) {
          toast.error('Kuyruğa almak için Ayarlar > E-Fatura Entegrasyon bilgilerini giriniz.');
          return;
        }

        await persistNewEInvoice(baseInvoice);
        const shouldEnqueue =
          mode === 'queue' ||
          (Boolean(store.settings.efatura_auto_queue) && Boolean(store.settings.efatura_username));

        if (shouldEnqueue) {
          try {
            const qRes = await apiFetch('/api/kolayentegrasyon/queue/enqueue', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                username: store.settings.efatura_username || '',
                password: store.settings.efatura_password || '',
                apiKey: store.settings.efatura_apikey || '',
                items: [
                  {
                    invoice: baseInvoice,
                    customer: customer || { name: baseInvoice.customerName },
                    items: invoiceItems,
                    channel: invoiceChannel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv',
                    autoDetectChannel: !taxpayerInfo?.checked,
                    maxAttempts: 3,
                  },
                ],
                processNow: true,
              }),
            });
            const qData = await qRes.json();
            if (qData.success) {
              toast.success(
                mode === 'queue'
                  ? `${invoiceChannel} otomatik gönderim kuyruğuna eklendi (${draftId}). E-Fatura > Kuyruk sekmesinden takip edebilirsiniz.`
                  : `${invoiceChannel} taslağı oluşturuldu (${draftId}) ve otomatik kuyruğa alındı.`
              );
            } else {
              toast.success(`${invoiceChannel} taslağı oluşturuldu (${draftId}), ancak kuyruğa alınamadı: ${qData.error || ''}`);
            }
          } catch {
            toast.success(`${invoiceChannel} taslağı oluşturuldu (${draftId}). E-Fatura > Taslaklar sekmesinden gönderebilirsiniz.`);
          }
        } else {
          toast.success(`${invoiceChannel} taslağı oluşturuldu (${draftId}). E-Fatura > Taslaklar sekmesinden görüntüleyebilirsiniz.`);
        }
        setInvoiceModalOrder(null);
        return;
      }

      if (!store.settings.efatura_username) {
        toast.error('Direkt gönderim için Ayarlar > E-Fatura Entegrasyon bilgilerini giriniz veya "Taslak Olarak Kaydet" seçeneğini kullanınız.');
        return;
      }

      const res = await apiFetch('/api/kolayentegrasyon/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice: baseInvoice,
          customer: customer || { name: baseInvoice.customerName },
          items: invoiceItems,
          channel: invoiceChannel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv',
          autoDetectChannel: !taxpayerInfo?.checked,
          username: store.settings.efatura_username || '',
          password: store.settings.efatura_password || '',
          apiKey: store.settings.efatura_apikey || '',
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error('Esila Efatura Gönderim Hatası: ' + (data.error || data.explanation || 'Fatura gönderilemedi.'));
        return;
      }

      const resolvedType = data.channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv Fatura';
      const sentInvoice = {
        ...baseInvoice,
        id: data.documentID || draftId,
        uuid: data.documentUUID || '',
        type: resolvedType,
        scenario: data.channel === 'E-Arşiv' ? 'EARSIVFATURA' : baseInvoice.scenario,
        invoiceType: data.invoiceType || baseInvoice.invoiceType,
        currency: data.currency || baseInvoice.currency,
        exchangeRate: data.exchangeRate || baseInvoice.exchangeRate,
        ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
        ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
        ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
        ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
        destinationUrn: data.destinationUrn || baseInvoice.destinationUrn,
        xmlContent: data.xmlContent || '',
        status: 'Gönderildi' as const,
        gibStatusCode: data.code || '0',
        gibStatusExplanation: data.explanation || 'Esila Efatura servisine iletildi.',
      };

      await persistNewEInvoice(sentInvoice);
      toast.success(`${resolvedType} Esila Efatura üzerinden başarıyla gönderildi! Belge No: ${sentInvoice.id}`);
      setInvoiceModalOrder(null);
    } catch (err: any) {
      toast.error('E-Fatura oluşturma hatası: ' + (err?.message || ''));
    } finally {
      setIsSubmittingInvoice(false);
    }
  };

  const handleBulkInvoice = () => {
    if (selectedOrderIds.length === 0) return;
    setIsBulkModalOpen(true);
  };

  const handleExecuteBulkInvoice = async (mode: 'send' | 'draft' | 'queue') => {
    const selectedOrders = (store.orders || []).filter((o) => selectedOrderIds.includes(o.id));
    const eligibleOrders = selectedOrders.filter(
      (o) => o.status !== OrderStatus.CANCELLED && !findOrderInvoice(o.id)
    );

    if (eligibleOrders.length === 0) {
      toast.error('Seçili satışların tamamı iptal edilmiş veya zaten faturalandırılmış.');
      setIsBulkModalOpen(false);
      return;
    }

    if ((mode === 'send' || mode === 'queue') && !store.settings.efatura_username) {
      toast.error('Esila Efatura bilgileri tanımlı değil. Lütfen Ayarlar > E-Fatura bölümünden bilgilerinizi girin veya taslak oluşturun.');
      return;
    }

    setBulkProgress({ current: 0, total: eligibleOrders.length });
    let successCount = 0;
    let failCount = 0;
    let lastError = '';
    const createdInvoices: any[] = [];
    const queuePayloads: any[] = [];

    const bulkTcmbCache = new Map<string, { rate: number; date: string }>();

    for (let idx = 0; idx < eligibleOrders.length; idx++) {
      const order = eligibleOrders[idx];
      setBulkProgress({ current: idx + 1, total: eligibleOrders.length });

      try {
        const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(order);
        const issueDate = new Date(order.date || Date.now()).toISOString().slice(0, 10);
        const cleanVkn = String(customer?.taxNumber || '').replace(/\D/g, '');
        const orderCurrency = normalizeCurrencyCode(order.currency);
        let orderExchangeRate = orderCurrency === 'TRY' ? 1 : Number(order.exchangeRate) || 0;
        let orderExchangeRateDate = issueDate;

        if (orderCurrency !== 'TRY') {
          const cacheKey = `${orderCurrency}|${issueDate}`;
          if (bulkTcmbCache.has(cacheKey)) {
            const cached = bulkTcmbCache.get(cacheKey)!;
            orderExchangeRate = cached.rate;
            orderExchangeRateDate = cached.date;
          } else {
            const tcmb = await fetchTcmbRateForCurrency(orderCurrency, issueDate);
            if (tcmb.success && tcmb.rate > 0) {
              orderExchangeRate = tcmb.rate;
              orderExchangeRateDate = tcmb.date || issueDate;
              bulkTcmbCache.set(cacheKey, { rate: orderExchangeRate, date: orderExchangeRateDate });
            } else if (!(orderExchangeRate > 0) || orderExchangeRate === 1) {
              throw new Error(tcmb.error || `TCMB ${orderCurrency} kuru çekilemedi.`);
            }
          }
        }

        const isForeignOrder = orderCurrency !== 'TRY' && orderExchangeRate > 0;
        const rateMultiplier = isForeignOrder ? orderExchangeRate : 1;
        const convertedItems = isForeignOrder
          ? enrichedItems.map((it) => ({
              ...it,
              price: roundUnitPrice4(Number(it.price || 0) * rateMultiplier),
              ...(it.netPrice !== undefined && it.netPrice !== null
                ? { netPrice: roundUnitPrice4(Number(it.netPrice) * rateMultiplier) }
                : {}),
            }))
          : enrichedItems;
        const convertedSubTotal = isForeignOrder ? roundCurrency2(subTotal * rateMultiplier) : subTotal;
        const convertedTaxTotal = isForeignOrder ? roundCurrency2(taxTotal * rateMultiplier) : taxTotal;
        const convertedTotal = isForeignOrder ? roundCurrency2(total * rateMultiplier) : total;
        const tcmbNote = isForeignOrder
          ? formatTcmbConversionNote({
              originalCurrency: orderCurrency,
              exchangeRate: orderExchangeRate,
              exchangeRateDate: orderExchangeRateDate,
              originalTotal: roundCurrency2(total),
              tryTotal: convertedTotal,
            })
          : '';
        const finalNote = appendTcmbConversionNote(
          order.notes || `Sipariş / Satış No: ${order.id}`,
          tcmbNote
        );

        const isZeroKdvOrder =
          convertedTaxTotal === 0 || convertedItems.some((it) => Number(it.taxRate) === 0);

        let channel: 'E-Fatura' | 'E-Arşiv Fatura' = 'E-Arşiv Fatura';
        let scenario = 'EARSIVFATURA';
        let destinationUrn = '';

        if (mode === 'draft' && store.settings.efatura_username && (cleanVkn.length === 10 || cleanVkn.length === 11)) {
          try {
            const tpRes = await apiFetch('/api/kolayentegrasyon/check-taxpayer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                vkn: cleanVkn,
                username: store.settings.efatura_username || '',
                password: store.settings.efatura_password || '',
                apiKey: store.settings.efatura_apikey || '',
              }),
            });
            const tpData = await tpRes.json();
            if (tpData.success && tpData.isEFaturaUser) {
              channel = 'E-Fatura';
              scenario = 'TICARIFATURA';
              destinationUrn = tpData.defaultPkAlias || '';
            }
          } catch {
            // default to E-Arşiv
          }
        }

        const draftId = `${generateDraftInvoiceId(channel)}-${idx + 1}`.slice(0, 16);
        const baseInvoice = {
          id: draftId,
          orderId: order.id,
          customerName: customer?.companyName || customer?.name || order.customerName || 'Müşteri',
          amount: convertedTotal,
          subTotal: convertedSubTotal,
          taxTotal: convertedTaxTotal,
          total: convertedTotal,
          currency: 'TRY',
          exchangeRate: orderExchangeRate,
          ...(isForeignOrder
            ? {
                originalCurrency: orderCurrency,
                originalTotal: roundCurrency2(total),
                exchangeRateDate: orderExchangeRateDate,
              }
            : {}),
          type: channel,
          scenario,
          invoiceType: isZeroKdvOrder ? 'ISTISNA' : 'SATIS',
          exceptionCode: isZeroKdvOrder ? '351' : '',
          exceptionReason: isZeroKdvOrder ? 'KDV - İstisna Olmayan Diğer' : '',
          destinationUrn,
          date: issueDate,
          note: finalNote,
          notes: finalNote,
          items: convertedItems,
          status: 'Taslak' as const,
        };

        if (mode === 'draft' || mode === 'queue') {
          const saveRes = await apiFetch('/api/e_invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(baseInvoice),
          });
          if (!saveRes.ok) throw new Error('DB kayıt hatası');
          createdInvoices.push(baseInvoice);
          if (mode === 'queue' || (Boolean(store.settings.efatura_auto_queue) && Boolean(store.settings.efatura_username))) {
            queuePayloads.push({
              invoice: baseInvoice,
              customer: customer || { name: baseInvoice.customerName },
              items: convertedItems,
              autoDetectChannel: true,
              maxAttempts: 3,
            });
          }
          successCount++;
        } else {
          const sendRes = await apiFetch('/api/kolayentegrasyon/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              invoice: baseInvoice,
              customer: customer || { name: baseInvoice.customerName },
              items: convertedItems,
              autoDetectChannel: true,
              username: store.settings.efatura_username || '',
              password: store.settings.efatura_password || '',
              apiKey: store.settings.efatura_apikey || '',
            }),
          });
          const data = await sendRes.json();
          if (!data.success) {
            failCount++;
            lastError = data.error || data.explanation || 'Gönderim hatası';
            continue;
          }

          const resolvedType = data.channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv Fatura';
          const sentRecord = {
            ...baseInvoice,
            id: data.documentID || draftId,
            uuid: data.documentUUID || '',
            type: resolvedType,
            scenario: data.channel === 'E-Arşiv' ? 'EARSIVFATURA' : (baseInvoice.scenario && baseInvoice.scenario !== 'EARSIVFATURA' ? baseInvoice.scenario : 'TICARIFATURA'),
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
            gibStatusExplanation: data.explanation || 'Esila Efatura servisine iletildi.',
          };

          const saveRes = await apiFetch('/api/e_invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sentRecord),
          });
          if (!saveRes.ok) throw new Error('DB kayıt hatası');
          createdInvoices.push(sentRecord);
          successCount++;
        }
      } catch (err: any) {
        failCount++;
        lastError = err?.message || 'Beklenmeyen hata';
      }
    }

    let queuedTotal = 0;
    if (queuePayloads.length > 0) {
      for (let offset = 0; offset < queuePayloads.length; offset += 100) {
        const chunk = queuePayloads.slice(offset, offset + 100);
        try {
          const qRes = await apiFetch('/api/kolayentegrasyon/queue/enqueue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: store.settings.efatura_username || '',
              password: store.settings.efatura_password || '',
              apiKey: store.settings.efatura_apikey || '',
              items: chunk,
              processNow: offset + 100 >= queuePayloads.length,
            }),
          });
          const qData = await qRes.json();
          if (qData.success) {
            queuedTotal += Number(qData.enqueuedCount || 0);
          }
        } catch {
          // draft already saved; user can enqueue from EFatura page
        }
      }
    }

    if (createdInvoices.length > 0) {
      invalidateApiCache();
      const createdIds = new Set(createdInvoices.map((i) => String(i.id)));
      store.hydrateEInvoices([
        ...createdInvoices,
        ...(store.eInvoices || []).filter((i: any) => !createdIds.has(String(i.id))),
      ]);
    }

    setBulkProgress(null);
    setIsBulkModalOpen(false);
    setSelectedOrderIds([]);

    if (successCount > 0) {
      if (mode === 'queue') {
        toast.success(
          `${queuedTotal || successCount} adet fatura otomatik gönderim kuyruğuna alındı. Arka planda Esila Efatura'ya iletilecektir.${failCount > 0 ? ` (${failCount} hatalı)` : ''}`
        );
      } else if (mode === 'send') {
        toast.success(
          `${successCount} adet fatura Esila Efatura'ya gönderildi.${failCount > 0 ? ` (${failCount} hatalı)` : ''}`
        );
      } else if (queuedTotal > 0) {
        toast.success(
          `${successCount} adet fatura taslağı oluşturuldu ve otomatik kuyruğa alındı.${failCount > 0 ? ` (${failCount} hatalı)` : ''}`
        );
      } else {
        toast.success(
          `${successCount} adet fatura taslağı oluşturuldu.${failCount > 0 ? ` (${failCount} hatalı)` : ''}`
        );
      }
    } else if (failCount > 0) {
      toast.error(`Faturalar oluşturulamadı (${failCount} hatalı): ${lastError}`);
    }
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedOrderIds(filteredOrders.map(o => o.id));
    } else {
      setSelectedOrderIds([]);
    }
  };

  const handleSelectOrder = (id: string) => {
    setSelectedOrderIds(prev => 
      prev.includes(id) ? prev.filter(orderId => orderId !== id) : [...prev, id]
    );
  };

  const dateScopedOrders = useMemo(() => {
    let baseResult = [...(store.orders || [])];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1));

    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    if (dateFilter === 'custom') {
      if (startDate) {
        const sDate = new Date(startDate);
        sDate.setHours(0, 0, 0, 0);
        baseResult = baseResult.filter(o => new Date(o.date) >= sDate);
      }
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        baseResult = baseResult.filter(o => new Date(o.date) <= eDate);
      }
    } else if (dateFilter !== 'all') {
      baseResult = baseResult.filter(o => {
        const oDate = new Date(o.date);
        oDate.setHours(0, 0, 0, 0);
        if (dateFilter === 'today') return oDate.getTime() === today.getTime();
        if (dateFilter === 'this_week') return oDate >= startOfWeek;
        if (dateFilter === 'this_month') return oDate >= startOfMonth;
        return true;
      });
    }

    return baseResult;
  }, [store.orders, dateFilter, startDate, endDate]);

  const filteredOrders = useMemo(() => {
    let result = [...dateScopedOrders];

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(o => o.status === statusFilter);
    }

    // Invoice coverage filter
    if (invoiceFilter === 'invoiced') {
      result = result.filter(o => Boolean(findOrderInvoice(o.id)));
    } else if (invoiceFilter === 'uninvoiced') {
      result = result.filter(o => o.status !== OrderStatus.CANCELLED && !findOrderInvoice(o.id));
    }

    // Source filter
    if (sourceFilter === 'proposal') {
      result = result.filter(o => Boolean(o.proposalId));
    } else if (sourceFilter === 'service') {
      result = result.filter(o => Boolean(o.serviceTicketId));
    } else if (sourceFilter === 'pos') {
      result = result.filter(o => !o.proposalId && !o.serviceTicketId);
    }

    // Search
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      result = result.filter(o => 
        o.customerName?.toLowerCase().includes(lower) || 
        o.id.toLowerCase().includes(lower)
      );
    }

    // Sort by date descending
    result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return result;
  }, [dateScopedOrders, searchTerm, statusFilter, invoiceFilter, sourceFilter, store.eInvoices]);

  // Calculate rich KPI summaries based on active date range
  const summaryMetrics = useMemo(() => {
    const baseResult = dateScopedOrders;
    const totalSales = baseResult.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const cancelledOrders = baseResult.filter(o => o.status === OrderStatus.CANCELLED);
    const activeOrders = baseResult.filter(o => o.status !== OrderStatus.CANCELLED);
    const returnedSales = cancelledOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const netSales = totalSales - returnedSales;
    const avgBasket = activeOrders.length > 0 ? netSales / activeOrders.length : 0;

    const invoicedCount = activeOrders.filter(o => Boolean(findOrderInvoice(o.id))).length;
    const uninvoicedCount = Math.max(0, activeOrders.length - invoicedCount);
    const invoiceCoveragePct = activeOrders.length > 0 ? Math.round((invoicedCount / activeOrders.length) * 100) : 0;
    const returnRatePct = totalSales > 0 ? Math.round((returnedSales / totalSales) * 100) : 0;

    const proposalOrders = activeOrders.filter(o => Boolean(o.proposalId));
    const proposalSales = proposalOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const posSales = netSales - proposalSales;
    const posPct = netSales > 0 ? Math.round((posSales / netSales) * 100) : 100;

    return {
      totalSales,
      returnedSales,
      netSales,
      activeCount: activeOrders.length,
      cancelledCount: cancelledOrders.length,
      avgBasket,
      invoicedCount,
      uninvoicedCount,
      invoiceCoveragePct,
      returnRatePct,
      posSales,
      proposalSales,
      posPct,
    };
  }, [dateScopedOrders, store.eInvoices]);

  const handleExportFilteredExcel = () => {
    if (filteredOrders.length === 0) {
      toast.error('Dışa aktarılacak satış kaydı bulunmuyor.');
      return;
    }
    const exportData = filteredOrders.map(o => {
      const inv = findOrderInvoice(o.id);
      const desp = findOrderEDespatch(o.id);
      return {
        'Satış No': o.id,
        'Tarih': new Date(o.date).toLocaleString('tr-TR'),
        'Müşteri': o.customerName || 'Bilinmiyor',
        'Kaynak': o.proposalId ? 'Tekliften' : 'Hızlı Satış',
        'Kalem Sayısı': (o.items || []).length,
        'Durum': o.status,
        'E-Fatura': inv ? `${inv.type} (${inv.status})` : 'Faturasız',
        'E-İrsaliye': desp ? `${desp.id} (${desp.status})` : 'İrsaliyesiz',
        'Tutar': o.total,
      };
    });
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Satislar');
    XLSX.writeFile(wb, `satislar_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const getStatusMeta = (status: OrderStatus) => {
    switch (status) {
      case OrderStatus.COMPLETED:
        return { textClass: 'text-emerald-700', bgClass: 'bg-emerald-50 border-emerald-200', Icon: CheckCircle2 };
      case OrderStatus.PENDING:
        return { textClass: 'text-amber-700', bgClass: 'bg-amber-50 border-amber-200', Icon: Clock };
      case OrderStatus.PREPARED:
        return { textClass: 'text-blue-700', bgClass: 'bg-blue-50 border-blue-200', Icon: PackageCheck };
      case OrderStatus.SHIPPED:
        return { textClass: 'text-violet-700', bgClass: 'bg-violet-50 border-violet-200', Icon: Truck };
      case OrderStatus.CANCELLED:
        return { textClass: 'text-red-700', bgClass: 'bg-red-50 border-red-200', Icon: XCircle };
      default:
        return { textClass: 'text-slate-700', bgClass: 'bg-slate-50 border-slate-200', Icon: Clock };
    }
  };

  const hasActiveFilters =
    Boolean(searchTerm) ||
    statusFilter !== 'all' ||
    invoiceFilter !== 'all' ||
    sourceFilter !== 'all' ||
    dateFilter !== 'all';

  return (
    <div className="h-full flex flex-col space-y-5">
      {/* Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Satışlar ve Performans
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Hızlı satışlar, tekliften dönüşen siparişler, Esila Efatura ve E-İrsaliye işlemleri
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Date Period Segmented Control */}
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg border border-slate-200/80">
            {[
              { id: 'all', label: 'Tümü' },
              { id: 'today', label: 'Bugün' },
              { id: 'this_week', label: 'Bu Hafta' },
              { id: 'this_month', label: 'Bu Ay' },
              { id: 'custom', label: 'Özel' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDateFilter(item.id as any)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dateFilter === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportFilteredExcel}
            className="px-3.5 py-2 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Excel İndir</span>
          </button>
        </div>
      </div>

      {/* Custom Date Range Strip when active */}
      {dateFilter === 'custom' && (
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-emerald-600" />
            Özel Tarih Aralığı:
          </span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
          <span className="text-slate-400">–</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>
      )}

      {/* 4-Column Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Net Revenue */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Net Satış Cirosu</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {summaryMetrics.netSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums pt-2 border-t border-slate-100">
            <span>{summaryMetrics.activeCount} aktif satış</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Ort. Sepet{' '}
              <strong className="font-semibold text-slate-700">
                {summaryMetrics.avgBasket.toLocaleString('tr-TR', {
                  style: 'currency',
                  currency: 'TRY',
                  maximumFractionDigits: 0,
                })}
              </strong>
            </span>
          </div>
        </div>

        {/* KPI 2: Gross Sales & Channel Split */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Brüt Satış ve Kanal Payı</span>
            <CircleDollarSign className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {summaryMetrics.totalSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
          </div>
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
              <div
                className="h-full bg-emerald-600"
                style={{ width: `${summaryMetrics.posPct}%` }}
                title="Hızlı Satış / Sipariş"
              />
              <div
                className="h-full bg-indigo-500"
                style={{ width: `${100 - summaryMetrics.posPct}%` }}
                title="Tekliften Dönüşen"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>Hızlı Satış %{summaryMetrics.posPct}</span>
              <span>Tekliften %{100 - summaryMetrics.posPct}</span>
            </div>
          </div>
        </div>

        {/* KPI 3: E-Fatura Coverage */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Esila Efatura Kapsamı</span>
            <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900">%{summaryMetrics.invoiceCoveragePct}</span>
            <span className="text-xs text-slate-500">
              ({summaryMetrics.invoicedCount}/{summaryMetrics.activeCount} faturalı)
            </span>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${summaryMetrics.invoiceCoveragePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>{summaryMetrics.uninvoicedCount} satış fatura bekliyor</span>
              {summaryMetrics.uninvoicedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setInvoiceFilter(invoiceFilter === 'uninvoiced' ? 'all' : 'uninvoiced')}
                  className="text-emerald-700 font-semibold hover:underline"
                >
                  {invoiceFilter === 'uninvoiced' ? 'Tümünü Göster' : 'Listele'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KPI 4: Returns & Cancellations */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">İptal ve İade Tutarı</span>
            <RotateCcw className="w-4 h-4 text-red-600 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-red-600 tabular-nums tracking-tight">
            {summaryMetrics.returnedSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums pt-2 border-t border-slate-100">
            <span>{summaryMetrics.cancelledCount} iptal</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>Brüt cironun %{summaryMetrics.returnRatePct}'i</span>
          </div>
        </div>
      </div>

      {/* Sales List Container with Integrated Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Satış no veya müşteri adı ara..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 transition-colors"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            >
              <option value="all">Tüm Durumlar</option>
              {Object.values(OrderStatus).map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>

            <select
              value={invoiceFilter}
              onChange={(e) => setInvoiceFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            >
              <option value="all">Tüm Fatura Durumları</option>
              <option value="invoiced">Faturalı Satışlar</option>
              <option value="uninvoiced">Fatura Bekleyenler</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            >
              <option value="all">Tüm Kaynaklar</option>
              <option value="pos">Hızlı Satış / Sipariş</option>
              <option value="proposal">Tekliften Dönüşen</option>
              <option value="service">Arıza Formundan</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                  setInvoiceFilter('all');
                  setSourceFilter('all');
                  setDateFilter('all');
                }}
                className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
              >
                Filtreleri Sıfırla
              </button>
            )}
          </div>

          <div className="flex items-center justify-between xl:justify-end gap-3 shrink-0">
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {filteredOrders.length} kayıt listeleniyor
            </span>
          </div>
        </div>

        {/* Bulk Action Contextual Bar */}
        {selectedOrderIds.length > 0 && (
          <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-emerald-950 tabular-nums">
              <span className="font-semibold">{selectedOrderIds.length} satış seçildi</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => setSelectedOrderIds([])}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                Seçimi Temizle
              </button>
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              <button
                onClick={handleBulkDelete}
                className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 bg-white border border-red-200 text-red-700 rounded-lg hover:bg-red-50 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Toplu Sil
              </button>
              <button
                type="button"
                onClick={handleBulkPrint}
                className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 bg-white border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-50 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Seçilileri Yazdır
              </button>
              <button
                onClick={handleBulkExport}
                className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Seçilileri Excel'e Aktar
              </button>
              <button
                type="button"
                onClick={handleOpenBulkDespatch}
                className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 bg-sky-600 text-white rounded-lg hover:bg-sky-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
              >
                <Truck className="w-3.5 h-3.5" />
                Toplu E-İrsaliye Kes
              </button>
              <button
                onClick={handleBulkInvoice}
                className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5" />
                Toplu Esila Efatura Oluştur
              </button>
            </div>
          </div>
        )}

        {/* Sales Direct List View */}
        {filteredOrders.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <div className="text-sm font-semibold text-slate-700">Gösterilecek satış kaydı bulunamadı</div>
            <p className="text-xs text-slate-500 mt-1">
              Arama teriminizi veya seçili tarih/durum filtrelerini değiştirerek tekrar deneyin.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3.5 w-11 text-center">
                    <input
                      type="checkbox"
                      checked={filteredOrders.length > 0 && selectedOrderIds.length === filteredOrders.length}
                      onChange={handleSelectAll}
                      className="w-4 h-4 text-emerald-600 bg-white border-slate-300 rounded focus:ring-emerald-500"
                    />
                  </th>
                  <th className="px-4 py-3.5">Kayıt No / Kaynak</th>
                  <th className="px-4 py-3.5">Müşteri</th>
                  <th className="px-4 py-3.5">Tarih</th>
                  <th className="px-4 py-3.5 text-right">Tutar</th>
                  <th className="px-4 py-3.5">Durum / E-Belgeler</th>
                  <th className="px-4 py-3.5 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map(order => {
                  const source = getOrderSource(order);
                  const linkedInvoice = findOrderInvoice(order.id);
                  const linkedDespatch = findOrderEDespatch(order.id);
                  const statusMeta = getStatusMeta(order.status);
                  const StatusIcon = statusMeta.Icon;
                  const itemCount = (order.items || []).reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);

                  return (
                    <tr
                      key={order.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        selectedOrderIds.includes(order.id) ? 'bg-emerald-50/40' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.includes(order.id)}
                          onChange={() => handleSelectOrder(order.id)}
                          className="w-4 h-4 text-emerald-600 bg-white border-slate-300 rounded focus:ring-emerald-500"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-sm font-semibold text-slate-900">
                          #{order.id.split('-')[0].toUpperCase()}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{source.label}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="tabular-nums">{itemCount} kalem</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                            {(order.customerName || 'M').slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate max-w-[200px]">
                              {order.customerName || 'Perakende Müşteri'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {new Date(order.date).toLocaleDateString('tr-TR', {
                          year: 'numeric',
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <span className={`text-sm font-bold tabular-nums ${
                          order.status === OrderStatus.CANCELLED ? 'text-red-600 line-through' : 'text-slate-900'
                        }`}>
                          {(order.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}{' '}
                          {order.currency || '₺'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1 items-start">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}>
                            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{order.status}</span>
                          </span>
                          {linkedInvoice ? (
                            <span
                              className="text-[11px] text-emerald-700 font-medium flex items-center gap-1"
                              title={`Belge No: ${linkedInvoice.id}`}
                            >
                              <Receipt className="w-3 h-3 shrink-0" />
                              {linkedInvoice.type === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv'} · {linkedInvoice.status}
                            </span>
                          ) : order.status !== OrderStatus.CANCELLED ? (
                            <span className="text-[11px] text-slate-400">Fatura kesilmedi</span>
                          ) : null}
                          {linkedDespatch && (
                            <span
                              className="text-[11px] text-sky-700 font-medium flex items-center gap-1"
                              title={`E-İrsaliye No: ${linkedDespatch.id}`}
                            >
                              <Truck className="w-3 h-3 shrink-0" />
                              İrsaliye: {linkedDespatch.id} · {linkedDespatch.status}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.status !== OrderStatus.CANCELLED && (
                            <button
                              type="button"
                              onClick={() => openEDespatchForOrder(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap"
                              title={
                                linkedDespatch
                                  ? `Mevcut İrsaliye: ${linkedDespatch.id} — Yeni E-İrsaliye Kes`
                                  : 'Bu satış için E-İrsaliye Kes'
                              }
                            >
                              <Truck className="w-3.5 h-3.5" />
                              {linkedDespatch ? 'Yeni İrsaliye' : 'E-İrsaliye'}
                            </button>
                          )}
                          {order.status !== OrderStatus.CANCELLED && !linkedInvoice && (
                            <button
                              onClick={() => openInvoiceModal(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                              title="Esila Efatura ile E-Fatura / E-Arşiv Oluştur"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              E-Fatura
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePrintOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
                            title="Fiş Tasarımını Önizle ve Yazdır"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Yazdır
                          </button>
                          {order.status !== OrderStatus.CANCELLED && (
                            <button
                              onClick={() => handleCancelOrder(order)}
                              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                              title="İptal Et / İade Al"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteOrder(order)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Siparişi Sil (Cari ve Kasa dahil)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                            title="Detay Görüntüle"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detay
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-gray-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
                  <Package className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-gray-900">
                    Satış Detayı
                  </h3>
                  <div className="text-sm text-gray-500 font-mono mt-0.5 flex items-center gap-2">
                    #{selectedOrder.id}
                    {selectedOrder.proposalId && (
                      <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full text-xs font-medium font-sans">
                        Teklif Ref: {selectedOrder.proposalId.split('-')[0].toUpperCase()}
                      </span>
                    )}
                    {selectedOrder.serviceTicketId && (
                      <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-xs font-medium font-sans">
                        Arıza Ref: {selectedOrder.serviceTicketId}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button 
                onClick={() => setSelectedOrder(null)}
                className="p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600 rounded-xl transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 space-y-8 scrollbar-thin scrollbar-thumb-gray-200">
              {/* Customer & Date Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Müşteri Bilgileri</div>
                  <div className="font-medium text-gray-900">{selectedOrder.customerName}</div>
                </div>
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Tarih</div>
                  <div className="font-medium text-gray-900">
                    {new Date(selectedOrder.date).toLocaleString('tr-TR')}
                  </div>
                </div>
              </div>

              {/* Items */}
              <div>
                <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <Box className="w-4 h-4 text-gray-400" />
                  Satış Kalemleri
                </h4>
                <div className="bg-white border border-gray-100 rounded-xl overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium text-gray-500">Ürün</th>
                        <th className="px-4 py-3 text-center font-medium text-gray-500">Miktar</th>
                        <th className="px-4 py-3 text-right font-medium text-gray-500">Birim Fiyat</th>
                        <th className="px-4 py-3 text-right font-medium text-gray-500">Toplam</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(selectedOrder.items || []).map((item, idx) => {
                        const product = store.products.find(p => p.id === item.productId);
                        return (
                        <tr key={idx}>
                          <td className="px-4 py-3 font-medium text-gray-900 flex items-center gap-2">
                             {product?.image ? <img src={product.image} alt={item.productName} className="w-8 h-8 object-cover rounded-md border border-gray-200" /> : <Package className="w-8 h-8 p-1 text-gray-400 bg-gray-100 rounded-md" />}
                             {item.productName}
                          </td>
                          <td className="px-4 py-3 text-center text-gray-600">{item.quantity}</td>
                          <td className="px-4 py-3 text-right text-gray-600">
                            {(item.price || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {selectedOrder.currency || '₺'}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-gray-900">
                            {((item.price || 0) * item.quantity).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {selectedOrder.currency || '₺'}
                          </td>
                        </tr>
                        );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Summary */}
              <div className="flex justify-end">
                <div className="w-full sm:w-64 space-y-3 bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Ara Toplam</span>
                    <span className="font-medium">{(selectedOrder.subTotal || selectedOrder.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {selectedOrder.currency || '₺'}</span>
                  </div>
                  {selectedOrder.taxTotal != null && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">KDV Toplamı</span>
                      <span className="font-medium">{(selectedOrder.taxTotal || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {selectedOrder.currency || '₺'}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-gray-200 flex justify-between">
                    <span className="font-bold text-gray-900">Genel Toplam</span>
                    <span className="font-bold text-indigo-600 text-lg">{(selectedOrder.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {selectedOrder.currency || '₺'}</span>
                  </div>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="bg-amber-50 rounded-xl p-4 border border-amber-100">
                  <div className="text-xs font-medium text-amber-800 uppercase tracking-wider mb-2">Notlar</div>
                  <p className="text-sm text-amber-900 whitespace-pre-wrap">{selectedOrder.notes}</p>
                </div>
              )}
            </div>
            
            <div className="p-6 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex justify-between items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedOrder;
                    setSelectedOrder(null);
                    handlePrintOrder(target);
                  }}
                  className="px-4 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-medium transition-colors inline-flex items-center gap-2 shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  Fiş Önizle & Yazdır
                </button>
                {selectedOrder.status !== OrderStatus.CANCELLED && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedOrder;
                      setSelectedOrder(null);
                      openEDespatchForOrder(target);
                    }}
                    className="px-4 py-2.5 bg-sky-600 text-white hover:bg-sky-700 rounded-xl font-medium transition-colors inline-flex items-center gap-2 shadow-sm"
                  >
                    <Truck className="w-4 h-4" />
                    E-İrsaliye Kes
                  </button>
                )}
                {selectedOrder.status !== OrderStatus.CANCELLED && !findOrderInvoice(selectedOrder.id) && (
                  <button
                    onClick={() => {
                      const target = selectedOrder;
                      setSelectedOrder(null);
                      openInvoiceModal(target);
                    }}
                    className="px-5 py-2.5 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-medium transition-colors inline-flex items-center gap-2 shadow-sm"
                  >
                    <Receipt className="w-4 h-4" />
                    E-Fatura / E-Arşiv Oluştur
                  </button>
                )}
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="px-6 py-2.5 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-xl font-medium transition-colors"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tekli Satış E-Fatura / E-Arşiv Oluşturma Modalı (KolayEntegrasyon) */}
      {invoiceModalOrder && (() => {
        const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(invoiceModalOrder);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center">
                    <Receipt className="w-5 h-5 text-emerald-700" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">Esila Efatura</h3>
                    <p className="text-xs text-gray-500">Satış #{invoiceModalOrder.id}</p>
                  </div>
                </div>
                <button
                  onClick={() => setInvoiceModalOrder(null)}
                  disabled={isSubmittingInvoice}
                  className="p-2 text-gray-400 hover:bg-gray-200 hover:text-gray-600 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                {/* Customer & Order summary */}
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Müşteri:</span>
                    <span className="font-semibold text-gray-900">{customer?.companyName || customer?.name || invoiceModalOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">VKN / TCKN:</span>
                    <span className="font-mono text-gray-800">{customer?.taxNumber || 'Belirtilmemiş (11111111111)'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Kalem / Tutar:</span>
                    <span className="font-bold text-emerald-700">
                      {enrichedItems.length} kalem • {total.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {invoiceModalOrder.currency || 'TRY'}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Matrah: {subTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</span>
                    <span>KDV: {taxTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {normalizeCurrencyCode(invoiceModalOrder.currency) !== 'TRY' && (
                    <div className="pt-2 mt-2 border-t border-gray-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-gray-700">
                          TCMB Döviz Kuru (1 {normalizeCurrencyCode(invoiceModalOrder.currency)} = ₺)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            value={invoiceExchangeRate}
                            onChange={(e) => setInvoiceExchangeRate(Number(e.target.value) || 1)}
                            className="w-24 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-gray-300 rounded-md text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <button
                            type="button"
                            disabled={isFetchingTcmbRate}
                            onClick={() =>
                              void fetchSingleInvoiceTcmbRate(
                                normalizeCurrencyCode(invoiceModalOrder.currency),
                                new Date(invoiceModalOrder.date || Date.now()).toISOString().slice(0, 10),
                                true
                              )
                            }
                            className="px-2 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${isFetchingTcmbRate ? 'animate-spin' : ''}`} />
                            <span>TCMB'den Çek</span>
                          </button>
                          {invoiceTcmbDate && (
                            <span className="text-[10px] font-mono text-gray-500">TCMB {invoiceTcmbDate}</span>
                          )}
                        </div>
                      </div>
                      {(invoiceChannel === 'E-Arşiv Fatura' || invoiceScenario !== 'IHRACAT') && (
                        <div className="px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Dövizli satış <strong>TL'ye çevrilerek</strong> faturalandırılacak ve TCMB kuru fatura üzerine yazılacaktır.
                          </span>
                          <span className="font-mono font-bold text-emerald-800">
                            TL Karşılığı: {(total * (Number(invoiceExchangeRate) || 0)).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live GİB Taxpayer Check Result */}
                {isCheckingTaxpayer ? (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                    <span>Esila Efatura üzerinden GİB e-Fatura mükellefiyeti sorgulanıyor...</span>
                  </div>
                ) : taxpayerInfo?.checked ? (
                  <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    taxpayerInfo.isEFaturaUser
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}>
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        {taxpayerInfo.isEFaturaUser
                          ? 'GİB E-Fatura Mükellefi Tespit Edildi'
                          : 'E-Fatura Mükellefi Değil — E-Arşiv Fatura Seçildi'}
                      </div>
                      {taxpayerInfo.title && <div className="mt-0.5">GİB Unvan: {taxpayerInfo.title}</div>}
                    </div>
                  </div>
                ) : taxpayerInfo?.message ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{taxpayerInfo.message}</span>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Fatura Kanalı</label>
                    <select
                      value={invoiceChannel}
                      onChange={(e) => {
                        const val = e.target.value as 'E-Fatura' | 'E-Arşiv Fatura';
                        setInvoiceChannel(val);
                        setInvoiceScenario(val === 'E-Arşiv Fatura' ? 'EARSIVFATURA' : 'TICARIFATURA');
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="E-Fatura">E-Fatura</option>
                      <option value="E-Arşiv Fatura">E-Arşiv Fatura</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Senaryo</label>
                    <select
                      value={invoiceScenario}
                      onChange={(e) => setInvoiceScenario(e.target.value)}
                      disabled={invoiceChannel === 'E-Arşiv Fatura'}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100"
                    >
                      {getScenariosForChannel(invoiceChannel === 'E-Arşiv Fatura' ? 'E-Arşiv' : 'E-Fatura').map((sc) => (
                        <option key={sc.code} value={sc.code}>
                          {sc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Fatura Tipi (GİB)</label>
                    <select
                      value={invoiceTypeCode}
                      onChange={(e) => {
                        const next = e.target.value;
                        setInvoiceTypeCode(next);
                        const def = getInvoiceTypeDef(next);
                        if (invoiceChannel === 'E-Fatura' && def.recommendedScenario) {
                          setInvoiceScenario(def.recommendedScenario);
                        }
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {GIB_INVOICE_TYPES.map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(invoiceTypeCode === 'IADE' || invoiceTypeCode === 'TEVKIFATIADE') && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">İade Fatura No *</label>
                        <input
                          type="text"
                          value={invoiceReturnNumber}
                          onChange={(e) => setInvoiceReturnNumber(e.target.value.toUpperCase())}
                          placeholder="Örn: ESL2026000000123"
                          className="w-full px-3 py-2 border border-amber-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">İade Fatura Tarihi *</label>
                        <input
                          type="date"
                          value={invoiceReturnDate}
                          onChange={(e) => setInvoiceReturnDate(e.target.value)}
                          className="w-full px-3 py-2 border border-amber-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </>
                  )}

                  {(invoiceTypeCode === 'TEVKIFAT' || invoiceTypeCode === 'TEVKIFATIADE') && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Tevkifat Kodu *</label>
                      <select
                        value={invoiceWithholdingCode}
                        onChange={(e) => setInvoiceWithholdingCode(e.target.value)}
                        className="w-full px-3 py-2 border border-indigo-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {GIB_TEVKIFAT_CODES.map((tc) => (
                          <option key={tc.code} value={tc.code}>
                            {tc.code} · [{tc.ratioLabel}] — {tc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {invoiceTypeCode === 'ISTISNA' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1">KDV İstisna Kodu *</label>
                      <select
                        value={invoiceExceptionCode}
                        onChange={(e) => setInvoiceExceptionCode(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {GIB_EXCEPTION_CODES.map((ec) => (
                          <option key={ec.code} value={ec.code}>
                            {ec.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {invoiceTypeCode === 'OZELMATRAH' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Özel Matrah Kodu *</label>
                        <select
                          value={invoiceSpecialBaseCode}
                          onChange={(e) => setInvoiceSpecialBaseCode(e.target.value)}
                          className="w-full px-3 py-2 border border-teal-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500"
                        >
                          {GIB_SPECIAL_BASE_CODES.map((sc) => (
                            <option key={sc.code} value={sc.code}>
                              {sc.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Özel Matrah Tutarı</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={invoiceSpecialBaseAmount}
                          onChange={(e) => setInvoiceSpecialBaseAmount(e.target.value)}
                          placeholder="Opsiyonel marj tutarı"
                          className="w-full px-3 py-2 border border-teal-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </>
                  )}

                  {invoiceTypeCode === 'IHRACKAYITLI' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">İhraç Kayıtlı Kodu *</label>
                        <select
                          value={invoiceExportRegCode}
                          onChange={(e) => setInvoiceExportRegCode(e.target.value)}
                          className="w-full px-3 py-2 border border-sky-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-sky-500"
                        >
                          {GIB_EXPORT_REGISTERED_CODES.map((ec) => (
                            <option key={ec.code} value={ec.code}>
                              {ec.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">DİİB Belge No</label>
                        <input
                          type="text"
                          value={invoiceExportRegDiibNo}
                          onChange={(e) => setInvoiceExportRegDiibNo(e.target.value.toUpperCase())}
                          placeholder="Opsiyonel"
                          className="w-full px-3 py-2 border border-sky-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>
                    </>
                  )}

                  {invoiceTypeCode === 'KONAKLAMAVERGISI' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Konaklama Vergisi Oranı (%) — Kod 0059</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={invoiceAccommodationRate}
                        onChange={(e) => setInvoiceAccommodationRate(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 border border-violet-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                  )}

                  {invoiceTypeCode === 'SGK' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">SGK Türü</label>
                        <select
                          value={invoiceSgkType}
                          onChange={(e) => setInvoiceSgkType(e.target.value)}
                          className="w-full px-3 py-2 border border-blue-300 rounded-lg text-xs outline-none"
                        >
                          {GIB_SGK_TYPES.map((st) => (
                            <option key={st.code} value={st.code}>{st.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Mükellef / Döküm No</label>
                        <input
                          type="text"
                          value={invoiceSgkDocNo}
                          onChange={(e) => {
                            setInvoiceSgkDocNo(e.target.value);
                            setInvoiceSgkPartyCode(e.target.value);
                          }}
                          placeholder="Örn: 202604-00124"
                          className="w-full px-3 py-2 border border-blue-300 rounded-lg text-xs font-mono outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Dönem Başlangıç *</label>
                        <input type="date" value={invoicePeriodStart} onChange={(e) => setInvoicePeriodStart(e.target.value)} className="w-full px-3 py-2 border border-blue-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Dönem Bitiş *</label>
                        <input type="date" value={invoicePeriodEnd} onChange={(e) => setInvoicePeriodEnd(e.target.value)} className="w-full px-3 py-2 border border-blue-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                    </>
                  )}

                  {invoiceTypeCode === 'KOMISYONCU' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1">Hal Künye Numarası</label>
                      <input
                        type="text"
                        value={invoiceHalKunyeNo}
                        onChange={(e) => setInvoiceHalKunyeNo(e.target.value)}
                        placeholder="HKS Künye No"
                        className="w-full px-3 py-2 border border-lime-300 rounded-lg text-xs font-mono outline-none"
                      />
                    </div>
                  )}

                  {(invoiceTypeCode === 'SARJ' || invoiceTypeCode === 'SARJANLIK') && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Dönem Başlangıç *</label>
                        <input type="date" value={invoicePeriodStart} onChange={(e) => setInvoicePeriodStart(e.target.value)} className="w-full px-3 py-2 border border-cyan-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Dönem Bitiş *</label>
                        <input type="date" value={invoicePeriodEnd} onChange={(e) => setInvoicePeriodEnd(e.target.value)} className="w-full px-3 py-2 border border-cyan-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Şarj Ünitesi Seri No {invoiceTypeCode === 'SARJANLIK' ? '*' : ''}</label>
                        <input type="text" value={invoiceChargingStationId} onChange={(e) => setInvoiceChargingStationId(e.target.value.toUpperCase())} placeholder="TR-EVCS-001" className="w-full px-3 py-2 border border-cyan-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Araç Plakası</label>
                        <input type="text" value={invoiceVehiclePlate} onChange={(e) => setInvoiceVehiclePlate(e.target.value.toUpperCase())} placeholder="34 ABC 123" className="w-full px-3 py-2 border border-cyan-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                    </>
                  )}

                  {invoiceTypeCode === 'ILAC_TIBBICIHAZ' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Takip Türü</label>
                        <select value={invoicePharmaType} onChange={(e) => setInvoicePharmaType(e.target.value)} className="w-full px-3 py-2 border border-rose-300 rounded-lg text-xs outline-none">
                          {GIB_PHARMA_TRACKING_TYPES.map((pt) => (
                            <option key={pt.code} value={pt.code}>{pt.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">İTS GTIN / ÜTS Barkod</label>
                        <input type="text" value={invoicePharmaCode} onChange={(e) => setInvoicePharmaCode(e.target.value)} placeholder="08699514090012" className="w-full px-3 py-2 border border-rose-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                    </>
                  )}

                  {invoiceTypeCode === 'YATIRIMTESVIK' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">İstisna Kodu</label>
                        <select value={invoiceIncentiveCode} onChange={(e) => setInvoiceIncentiveCode(e.target.value)} className="w-full px-3 py-2 border border-emerald-300 rounded-lg text-xs outline-none">
                          {GIB_INVESTMENT_INCENTIVE_CODES.map((ic) => (
                            <option key={ic.code} value={ic.code}>{ic.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Teşvik Belge No *</label>
                        <input type="text" value={invoiceIncentiveNo} onChange={(e) => setInvoiceIncentiveNo(e.target.value.toUpperCase())} placeholder="Örn: 548921" className="w-full px-3 py-2 border border-emerald-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-gray-700 mb-1">Teşvik Belge Tarihi</label>
                        <input type="date" value={invoiceIncentiveDate} onChange={(e) => setInvoiceIncentiveDate(e.target.value)} className="w-full px-3 py-2 border border-emerald-300 rounded-lg text-xs font-mono outline-none" />
                      </div>
                    </>
                  )}
                </div>

                {invoiceChannel === 'E-Fatura' && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Alıcı Posta Kutusu (PK) Etiketi</label>
                    {taxpayerInfo?.aliases && taxpayerInfo.aliases.length > 1 ? (
                      <select
                        value={invoiceDestinationUrn}
                        onChange={(e) => setInvoiceDestinationUrn(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {taxpayerInfo.aliases.map((a, idx) => (
                          <option key={idx} value={a.alias}>{a.alias}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={invoiceDestinationUrn}
                        onChange={(e) => setInvoiceDestinationUrn(e.target.value)}
                        placeholder="urn:mail:defaultpk@..."
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Fatura Notu</label>
                  <input
                    type="text"
                    value={invoiceNote}
                    onChange={(e) => setInvoiceNote(e.target.value)}
                    placeholder="Fatura üzerinde görünecek açıklama..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="p-4 border-t border-gray-100 bg-gray-50 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceModalOrder(null)}
                  disabled={isSubmittingInvoice}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-100"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitSingleInvoice('draft')}
                  disabled={isSubmittingInvoice || isCheckingTaxpayer}
                  className="px-4 py-2 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 rounded-xl text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  {store.settings.efatura_auto_queue ? 'Taslak + Oto Kuyruk' : 'Taslak Olarak Kaydet'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitSingleInvoice('queue')}
                  disabled={isSubmittingInvoice || isCheckingTaxpayer}
                  className="px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Layers className="w-4 h-4" />
                  Kuyruğa Al
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitSingleInvoice('send')}
                  disabled={isSubmittingInvoice || isCheckingTaxpayer}
                  className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  {isSubmittingInvoice ? 'Gönderiliyor...' : "Esila Efatura'ya Gönder"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Toplu Satış E-Fatura / E-Arşiv Modalı */}
      {isBulkModalOpen && (() => {
        const selectedOrders = (store.orders || []).filter((o) => selectedOrderIds.includes(o.id));
        const eligibleCount = selectedOrders.filter(
          (o) => o.status !== OrderStatus.CANCELLED && !findOrderInvoice(o.id)
        ).length;
        const skippedCount = selectedOrders.length - eligibleCount;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900">Toplu E-Fatura / E-Arşiv Oluştur</h3>
                <button
                  onClick={() => setIsBulkModalOpen(false)}
                  disabled={bulkProgress !== null}
                  className="p-1.5 text-gray-400 hover:bg-gray-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-gray-600 mb-3">
                Seçilen <span className="font-bold text-gray-900">{eligibleCount}</span> satış için Esila Efatura entegrasyonuna göre (alıcının GİB mükellefiyeti otomatik kontrol edilerek) fatura oluşturulacaktır.
              </p>
              {skippedCount > 0 && (
                <div className="mb-4 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  {skippedCount} adet iptal edilmiş veya zaten faturası kesilmiş satış otomatik olarak atlanacaktır.
                </div>
              )}
              {bulkProgress && (
                <div className="mb-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-medium text-indigo-800 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>İşleniyor: {bulkProgress.current} / {bulkProgress.total}</span>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleExecuteBulkInvoice('queue')}
                  disabled={bulkProgress !== null || eligibleCount === 0}
                  className="w-full py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Layers className="w-4 h-4" />
                  Kuyruğa Al (Arka Planda Otomatik Gönder) ({eligibleCount})
                </button>
                <button
                  type="button"
                  onClick={() => handleExecuteBulkInvoice('send')}
                  disabled={bulkProgress !== null || eligibleCount === 0}
                  className="w-full py-2.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  Anında Direkt Gönder ({eligibleCount})
                </button>
                <button
                  type="button"
                  onClick={() => handleExecuteBulkInvoice('draft')}
                  disabled={bulkProgress !== null || eligibleCount === 0}
                  className="w-full py-2.5 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  {store.settings.efatura_auto_queue ? `Taslak + Oto Kuyruk (${eligibleCount})` : `Sadece Taslak Oluştur (${eligibleCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  disabled={bulkProgress !== null}
                  className="w-full py-2 text-gray-600 hover:bg-gray-100 rounded-xl text-sm font-medium"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 80mm Fiş Tasarımı Önizleme & Yazdır Modalı */}
      {printPreviewOrder && printPreviewData && (() => {
        const paperSetting = String(store.settings?.receiptTemplate_paperWidth || '300px');
        const frameWidthPx =
          paperSetting === '200px' || paperSetting === '58mm'
            ? 240
            : paperSetting === '400px'
              ? 420
              : 336;
        const connType = store.settings?.printer_connection_type || 'browser';
        const portLabel =
          connType === 'usb'
            ? `USB Doğrudan${store.settings?.printer_usb_device_name ? ` (${store.settings.printer_usb_device_name})` : ''}`
            : connType === 'network'
              ? `Ağ Yazıcısı (${store.settings?.printer_network_ip || 'IP tanımsız'}:${store.settings?.printer_network_port || 9100})`
              : 'Tarayıcı / Sistem Yazıcısı';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Printer className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      80mm Fiş Tasarımı ve Yazdırma
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      Satış #{printPreviewOrder.id} · Aktif Port: <strong className="text-slate-700">{portLabel}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClosePrintPreview}
                  className="p-2 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Template Mode Switcher */}
              <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSwitchPreviewMode('bilgi_fisi')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                      printPreviewMode === 'bilgi_fisi'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    80mm Bilgi Fişi
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchPreviewMode('earsiv')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                      printPreviewMode === 'earsiv'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    80mm E-Arşiv Fatura
                  </button>
                </div>

                <span className="text-xs text-slate-500">
                  {printPreviewData.linkedInvoice
                    ? `Bağlı Belge: ${printPreviewData.linkedInvoice.id}`
                    : printPreviewMode === 'earsiv'
                      ? 'Önizleme Belge No: ' + printPreviewData.documentID
                      : 'Ayarlar > Yazıcı şablonu aktif'}
                </span>
              </div>

              {/* Live 80mm Receipt Paper Preview */}
              <div className="flex-1 overflow-y-auto bg-slate-100 p-5 flex justify-center items-start">
                <div
                  className="bg-white rounded-lg shadow-xl border border-slate-300 overflow-hidden shrink-0"
                  style={{ width: `${frameWidthPx}px` }}
                >
                  <iframe
                    key={`${printPreviewOrder.id}-${printPreviewMode}`}
                    title="80mm Fiş Tasarımı Önizleme"
                    srcDoc={printPreviewData.html}
                    style={{
                      width: `${frameWidthPx}px`,
                      height: `${previewFrameHeight}px`,
                      border: 'none',
                      display: 'block',
                      backgroundColor: '#ffffff',
                    }}
                    onLoad={(e) => {
                      try {
                        const doc = e.currentTarget.contentDocument;
                        const contentHeight = doc?.documentElement?.scrollHeight || doc?.body?.scrollHeight || 0;
                        if (contentHeight > 120) {
                          setPreviewFrameHeight(contentHeight + 24);
                        }
                      } catch {
                        // Ignore cross-origin sizing fallback
                      }
                    }}
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Tasarım, Ayarlar &gt; Yazıcı &amp; Çıktı şablonunuzdan canlı oluşturulur.
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleClosePrintPreview}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors"
                  >
                    Kapat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reprintThermalHtml(printPreviewData.html, store.settings);
                      if (connType === 'browser') {
                        toast.success(
                          printPreviewMode === 'earsiv'
                            ? '80mm E-Arşiv Fatura yazdırılıyor...'
                            : '80mm Bilgi Fişi yazdırılıyor...'
                        );
                      }
                    }}
                    className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors inline-flex items-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    Yazdır ({printPreviewMode === 'earsiv' ? '80mm E-Arşiv' : '80mm Fiş'})
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      <QuickEDespatchModal
        isOpen={Boolean(despatchModalPrefill)}
        onClose={() => setDespatchModalPrefill(null)}
        prefill={despatchModalPrefill}
      />

      <BulkEDespatchModal
        isOpen={Boolean(bulkDespatchPrefills)}
        onClose={() => setBulkDespatchPrefills(null)}
        title={`Satışlar Toplu E-İrsaliye Kesimi (${bulkDespatchPrefills?.length || 0} Satış)`}
        prefills={bulkDespatchPrefills || []}
        onCompleted={() => setSelectedOrderIds([])}
      />
    </div>
  );
};
