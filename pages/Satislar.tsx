import React, { useState, useMemo } from 'react';
import { useAppStore } from '../lib/store';
import { apiFetch, invalidateApiCache } from '../lib/api';
import { 
  FileText, Search, Filter, ShoppingCart, ShoppingBag, ArrowUpRight, 
  Eye, Calendar, Box, Package, User, Hash, FileCheck, CircleDollarSign, X, RotateCcw,
  Download, Trash2, CheckSquare, Square, Receipt, Printer, Send, ShieldCheck, RefreshCw, AlertCircle, Layers
} from 'lucide-react';
import { Order, OrderStatus } from '../types';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';

export const Satislar: React.FC = () => {
  const store = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'this_week' | 'this_month' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  // Single E-Fatura / E-Arşiv creation modal state
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<Order | null>(null);
  const [invoiceChannel, setInvoiceChannel] = useState<'E-Fatura' | 'E-Arşiv Fatura'>('E-Arşiv Fatura');
  const [invoiceScenario, setInvoiceScenario] = useState<string>('EARSIVFATURA');
  const [invoiceTypeCode, setInvoiceTypeCode] = useState<string>('SATIS');
  const [invoiceExceptionCode, setInvoiceExceptionCode] = useState<string>('');
  const [invoiceDestinationUrn, setInvoiceDestinationUrn] = useState<string>('');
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

  const getOrderSource = (order: Order) => {
    if (order.proposalId) {
      return { label: 'Tekliften', color: 'bg-indigo-100 text-indigo-700', icon: FileCheck };
    }
    return { label: 'Hızlı Satış / Sipariş', color: 'bg-emerald-100 text-emerald-700', icon: ShoppingCart };
  };

  const handlePrintOrder = (order: Order) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Yazdırma penceresi açılamadı. Lütfen açılır pencerelere izin verin.');
      return;
    }

    const { settings } = store;
    const paperWidth = settings.receiptTemplate_paperWidth || '80mm';
    const fontSize = settings.receiptTemplate_fontSize || '14px';
    const logoPos = settings.receiptTemplate_logoPosition || 'center';
    const logoSize = settings.receiptTemplate_logoSize || 100;

    const html = `
      <html>
        <head>
          <title>Satış Fişi - ${order.id}</title>
          <style>
            @page { margin: 0; }
            body { 
              font-family: 'Courier New', Courier, monospace; 
              color: #000; 
              font-size: ${fontSize}; 
              margin: 0;
              padding: 10px;
              width: ${paperWidth};
              box-sizing: border-box;
            }
            .header { text-align: center; margin-bottom: 15px; border-bottom: 1px dashed #000; padding-bottom: 10px; }
            .header h2 { margin: 0 0 5px 0; font-size: 1.2em; }
            .header-info { margin-top: 5px; font-size: 0.9em; }
            .logo-container { text-align: ${logoPos}; margin-bottom: 10px; display: ${logoPos === 'hidden' ? 'none' : 'block'}; }
            .logo-container img { max-width: ${logoSize}px; max-height: ${logoSize}px; }
            .row { display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 0.9em; }
            .items { margin-top: 10px; border-bottom: 1px dashed #000; padding-bottom: 10px; }
            .item-row { display: flex; justify-content: space-between; margin-bottom: 5px; font-size: 0.9em; }
            .item-name { flex: 1; padding-right: 5px; }
            .item-qty { width: 30px; text-align: right; }
            .item-price { width: 60px; text-align: right; }
            .item-total { width: 70px; text-align: right; font-weight: bold; }
            .totals { margin-top: 10px; }
            .total-row { display: flex; justify-content: space-between; margin-bottom: 5px; font-weight: bold; font-size: 1.1em; }
            .footer { text-align: center; margin-top: 20px; font-size: 0.8em; }
          </style>
        </head>
        <body>
          <div class="logo-container">
            ${settings.companyLogo ? `<img src="${settings.companyLogo}" alt="Logo" />` : ''}
          </div>
          <div class="header">
            <h2>${settings.companyName || 'SATIŞ FİŞİ'}</h2>
            
            <div class="header-info">
              ${settings.receiptTemplate_showAddress !== false && settings.address ? `<div>${settings.address}</div>` : ''}
              ${settings.receiptTemplate_showPhone !== false && settings.phone ? `<div>Tel: ${settings.phone}</div>` : ''}
              ${settings.receiptTemplate_showTaxInfo !== false && settings.taxOffice ? `<div>V.D: ${settings.taxOffice} - V.N: ${settings.taxNumber}</div>` : ''}
              ${settings.printer_header_text ? `<div style="margin-top:5px;">${settings.printer_header_text.replace(/\n/g, '<br/>')}</div>` : ''}
            </div>

            <div style="margin-top: 10px; text-align: left;">
              <div class="row"><span>Tarih:</span> <span>${new Date(order.date).toLocaleString('tr-TR')}</span></div>
              <div class="row"><span>Fiş No:</span> <span>${order.id}</span></div>
              ${order.customerName ? `<div class="row"><span>Müşteri:</span> <span>${order.customerName}</span></div>` : ''}
            </div>
          </div>
          
          <div class="items">
            <div class="item-row" style="font-weight: bold; border-bottom: 1px solid #000; margin-bottom: 8px; padding-bottom: 4px;">
              <div class="item-name">Ürün</div>
              <div class="item-qty">Mkt</div>
              <div class="item-price">Fiyat</div>
              <div class="item-total">Tutar</div>
            </div>
            ${order.items.map(item => {
              const product = store.products.find(p => p.id === item.productId);
              return `
                <div class="item-row">
                  <div class="item-name">${product?.name || 'Ürün'}</div>
                  <div class="item-qty">${item.quantity}</div>
                  <div class="item-price">${item.price.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</div>
                  <div class="item-total">${(item.quantity * item.price).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="totals">
            <div class="total-row">
              <span>TOPLAM:</span>
              <span>${(order.total || 0).toLocaleString('tr-TR', { style: 'currency', currency: order.currency || 'TRY' })}</span>
            </div>
          </div>
          
          <div class="footer">
            ${settings.printer_footer_text ? settings.printer_footer_text.replace(/\n/g, '<br/>') : 'Bizi tercih ettiğiniz için teşekkür ederiz.<br/>Mali değeri yoktur.'}
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
    
    // Give it a small delay to render before printing
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 250);
  };

  const handleCancelOrder = (order: Order) => {
    if (order.status === OrderStatus.CANCELLED) return;
    if (!window.confirm(`${order.id} numaralı satışı iptal etmek ve ürünleri stoğa geri eklemek istediğinize emin misiniz?`)) return;

    // Restore stock
    const products = [...store.products];
    order.items.forEach(item => {
      const idx = products.findIndex(p => p.id === item.productId);
      if (idx >= 0) {
        products[idx] = { ...products[idx], stock: (products[idx].stock || 0) + item.quantity };
      }
    });
    store.setProducts(products);
    
    // Reverse customer balance if it was a sale that affected balance
    if (order.customerId) {
        const customers = [...(store.customers || [])];
        const custIdx = customers.findIndex((c: any) => c.id === order.customerId);
        if (custIdx >= 0) {
            customers[custIdx] = { ...customers[custIdx], balance: (customers[custIdx].balance || 0) - order.total };
            store.setCustomers(customers);
            
            const refundTx = {
                id: `CTX-REF-${Date.now()}`,
                customerId: order.customerId,
                date: new Date().toISOString().split('T')[0],
                type: 'Alacak' as const,
                amount: order.total,
                description: `İptal Edilen Satış/Sipariş #${order.id}`
            };
            store.setTransactions((prev: any) => [refundTx, ...(prev || [])]);
        }
    }

    // Cancel order
    const orders = store.orders.map(o => {
      if (o.id === order.id) {
        return { ...o, status: OrderStatus.CANCELLED };
      }
      return o;
    });
    store.setOrders(orders);
  };

  const handleBulkDelete = () => {
    if (selectedOrderIds.length === 0) return;
    if (!window.confirm(`Seçili ${selectedOrderIds.length} satışı kalıcı olarak silmek istediğinize emin misiniz?`)) return;
    
    const remainingOrders = store.orders.filter(o => !selectedOrderIds.includes(o.id));
    store.setOrders(remainingOrders);
    setSelectedOrderIds([]);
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

  const findOrderInvoice = (orderId: string) => {
    return (store.eInvoices || []).find(
      (inv: any) => String(inv.orderId || '') === String(orderId) && inv.status !== 'Reddedildi'
    );
  };

  const buildOrderInvoiceData = (order: Order) => {
    const customer = (store.customers || []).find(
      (c: any) =>
        (order.customerId && String(c.id) === String(order.customerId)) ||
        (order.customerName && (c.name === order.customerName || c.companyName === order.customerName))
    );

    const enrichedItems = (order.items || []).map((item: any) => {
      const product = (store.products || []).find((p: any) => String(p.id) === String(item.productId));
      const taxRate = Number.isFinite(Number(item.taxRate))
        ? Number(item.taxRate)
        : Number.isFinite(Number(product?.taxRate))
          ? Number(product?.taxRate)
          : 20;
      return {
        productId: item.productId,
        productName: item.productName || product?.name || 'Ürün / Hizmet',
        code: product?.code || product?.barcode || '',
        quantity: Number(item.quantity) || 1,
        unit: item.unit || product?.unit || 'Adet',
        price: Number(item.price) || 0,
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

    setInvoiceModalOrder(order);
    setInvoiceChannel('E-Arşiv Fatura');
    setInvoiceScenario('EARSIVFATURA');
    setInvoiceTypeCode('SATIS');
    setInvoiceExceptionCode('');
    setInvoiceDestinationUrn('');
    setInvoiceNote(order.notes || `Sipariş / Satış No: ${order.id}`);
    setTaxpayerInfo(null);

    const { customer } = buildOrderInvoiceData(order);
    const cleanVkn = String(customer?.taxNumber || '').replace(/\D/g, '');
    const hasKolayCreds = Boolean(store.settings.efatura_username);

    if (hasKolayCreds && (cleanVkn.length === 10 || cleanVkn.length === 11)) {
      setIsCheckingTaxpayer(true);
      try {
        const res = await apiFetch('/api/kolayentegrasyon/check-taxpayer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ vkn: cleanVkn }),
        });
        const data = await res.json();
        if (data.success) {
          const isEF = Boolean(data.isEFaturaUser);
          setInvoiceChannel(isEF ? 'E-Fatura' : 'E-Arşiv Fatura');
          setInvoiceScenario(isEF ? 'TEMELFATURA' : 'EARSIVFATURA');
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
    setIsSubmittingInvoice(true);
    try {
      const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(invoiceModalOrder);
      const issueDate = new Date(invoiceModalOrder.date || Date.now()).toISOString().slice(0, 10);
      const draftId = generateDraftInvoiceId(invoiceChannel);

      const baseInvoice = {
        id: draftId,
        orderId: invoiceModalOrder.id,
        customerName: customer?.companyName || customer?.name || invoiceModalOrder.customerName || 'Müşteri',
        amount: total,
        subTotal,
        taxTotal,
        total,
        currency: invoiceModalOrder.currency || 'TRY',
        exchangeRate: invoiceModalOrder.exchangeRate || 1,
        type: invoiceChannel,
        scenario: invoiceChannel === 'E-Arşiv Fatura' ? 'EARSIVFATURA' : invoiceScenario,
        invoiceType: invoiceTypeCode,
        exceptionCode: invoiceTypeCode === 'ISTISNA' ? invoiceExceptionCode.trim() : '',
        destinationUrn: invoiceDestinationUrn.trim(),
        date: issueDate,
        note: invoiceNote.trim(),
        notes: invoiceNote.trim(),
        items: enrichedItems,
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
                items: [
                  {
                    invoice: baseInvoice,
                    customer: customer || { name: baseInvoice.customerName },
                    items: enrichedItems,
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
          items: enrichedItems,
          channel: invoiceChannel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv',
          autoDetectChannel: !taxpayerInfo?.checked,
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

    for (let idx = 0; idx < eligibleOrders.length; idx++) {
      const order = eligibleOrders[idx];
      setBulkProgress({ current: idx + 1, total: eligibleOrders.length });

      try {
        const { customer, enrichedItems, subTotal, taxTotal, total } = buildOrderInvoiceData(order);
        const issueDate = new Date(order.date || Date.now()).toISOString().slice(0, 10);
        const cleanVkn = String(customer?.taxNumber || '').replace(/\D/g, '');

        let channel: 'E-Fatura' | 'E-Arşiv Fatura' = 'E-Arşiv Fatura';
        let scenario = 'EARSIVFATURA';
        let destinationUrn = '';

        if (mode === 'draft' && store.settings.efatura_username && (cleanVkn.length === 10 || cleanVkn.length === 11)) {
          try {
            const tpRes = await apiFetch('/api/kolayentegrasyon/check-taxpayer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ vkn: cleanVkn }),
            });
            const tpData = await tpRes.json();
            if (tpData.success && tpData.isEFaturaUser) {
              channel = 'E-Fatura';
              scenario = 'TEMELFATURA';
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
          amount: total,
          subTotal,
          taxTotal,
          total,
          currency: order.currency || 'TRY',
          exchangeRate: order.exchangeRate || 1,
          type: channel,
          scenario,
          invoiceType: 'SATIS',
          destinationUrn,
          date: issueDate,
          note: order.notes || `Sipariş / Satış No: ${order.id}`,
          notes: order.notes || `Sipariş / Satış No: ${order.id}`,
          items: enrichedItems,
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
              items: enrichedItems,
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
              items: enrichedItems,
              autoDetectChannel: true,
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
            scenario: data.channel === 'E-Arşiv' ? 'EARSIVFATURA' : 'TEMELFATURA',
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

  const filteredOrders = useMemo(() => {
    let result = [...(store.orders || [])];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1));

    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    // Date filter
    if (dateFilter === 'custom') {
      if (startDate) {
        const sDate = new Date(startDate);
        sDate.setHours(0, 0, 0, 0);
        result = result.filter(o => new Date(o.date) >= sDate);
      }
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        result = result.filter(o => new Date(o.date) <= eDate);
      }
    } else if (dateFilter !== 'all') {
      result = result.filter(o => {
        const oDate = new Date(o.date);
        oDate.setHours(0, 0, 0, 0);
        if (dateFilter === 'today') return oDate.getTime() === today.getTime();
        if (dateFilter === 'this_week') return oDate >= startOfWeek;
        if (dateFilter === 'this_month') return oDate >= startOfMonth;
        return true;
      });
    }

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(o => o.status === statusFilter);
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
  }, [store.orders, searchTerm, statusFilter, dateFilter, startDate, endDate]);

  // Calculate summaries based on filtered date range, but disregarding the 'statusFilter' 
  // so we show the true summary of that date range (Total, Cancelled, Net).
  const summaryMetrics = useMemo(() => {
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

    const totalSales = baseResult.reduce((sum, o) => sum + (o.total || 0), 0);
    const returnedSales = baseResult.filter(o => o.status === OrderStatus.CANCELLED).reduce((sum, o) => sum + (o.total || 0), 0);
    const netSales = totalSales - returnedSales;

    return { totalSales, returnedSales, netSales };
  }, [store.orders, dateFilter, startDate, endDate]);

  const getStatusStyle = (status: OrderStatus) => {
    switch(status) {
      case OrderStatus.PENDING: return 'bg-amber-100 text-amber-700 border-amber-200';
      case OrderStatus.PREPARED: return 'bg-blue-100 text-blue-700 border-blue-200';
      case OrderStatus.SHIPPED: return 'bg-purple-100 text-purple-700 border-purple-200';
      case OrderStatus.COMPLETED: return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      case OrderStatus.CANCELLED: return 'bg-red-100 text-red-700 border-red-200';
      default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  return (
    <div className="h-full flex flex-col space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-indigo-600" />
            Satışlar
          </h1>
          <p className="text-gray-500 mt-1">
            Hızlı satışlar, tekliften dönüşenler ve tüm siparişleriniz.
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
            <CircleDollarSign className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-500 mb-1">Toplam Satış Tutarı</div>
            <div className="text-2xl font-bold text-gray-900">
              {summaryMetrics.totalSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <RotateCcw className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-500 mb-1">Gerçekleşen İade Tutarı</div>
            <div className="text-2xl font-bold text-red-600">
              {summaryMetrics.returnedSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-6 h-6 text-emerald-600" />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-500 mb-1">Net Satış Miktarı</div>
            <div className="text-2xl font-bold text-emerald-600">
              {summaryMetrics.netSales.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 flex flex-col md:flex-row gap-4 flex-wrap">
        <div className="flex-1 relative min-w-[250px]">
          <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Satış no veya müşteri adı ara..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
          />
        </div>
        <div className="w-full md:w-48 relative">
          <Calendar className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as any)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none appearance-none transition-all"
          >
            <option value="all">Tüm Zamanlar</option>
            <option value="today">Bugün</option>
            <option value="this_week">Bu Hafta</option>
            <option value="this_month">Bu Ay</option>
            <option value="custom">Özel Tarih</option>
          </select>
        </div>
        
        {dateFilter === 'custom' && (
          <div className="flex items-center gap-2 w-full md:w-auto">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full md:w-40 px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
            />
            <span className="text-gray-400">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full md:w-40 px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
            />
          </div>
        )}

        <div className="w-full md:w-48 relative">
          <Filter className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none appearance-none transition-all"
          >
            <option value="all">Tüm Durumlar</option>
            {Object.values(OrderStatus).map(status => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </div>
      </div>

      {selectedOrderIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <span className="text-indigo-800 font-medium">
            {selectedOrderIds.length} satış seçildi
          </span>
          <div className="flex gap-2 w-full sm:w-auto">
            <button
              onClick={handleBulkDelete}
              className="flex-1 sm:flex-none justify-center px-4 py-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-50 text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Toplu Sil
            </button>
            <button
              onClick={handleBulkExport}
              className="flex-1 sm:flex-none justify-center px-4 py-2 bg-white border border-indigo-200 text-indigo-600 rounded-lg hover:bg-indigo-50 text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              Excel'e Aktar
            </button>
            <button
              onClick={handleBulkInvoice}
              className="flex-1 sm:flex-none justify-center px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Receipt className="w-4 h-4" />
              E-Fatura Oluştur
            </button>
          </div>
        </div>
      )}

      {/* List */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex-1 overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-gray-50/50 border-b border-gray-100">
                <th className="px-6 py-4 w-12">
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      checked={filteredOrders.length > 0 && selectedOrderIds.length === filteredOrders.length}
                      onChange={handleSelectAll}
                      className="w-4 h-4 text-indigo-600 bg-gray-100 border-gray-300 rounded focus:ring-indigo-500 focus:ring-2"
                    />
                  </div>
                </th>
                <th className="px-6 py-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Kayıt No & Kaynak</th>
                <th className="px-6 py-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Müşteri</th>
                <th className="px-6 py-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Tarih</th>
                <th className="px-6 py-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Tutar</th>
                <th className="px-6 py-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Durum</th>
                <th className="px-6 py-4 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredOrders.map(order => {
                  const source = getOrderSource(order);
                  const SourceIcon = source.icon;
                  const linkedInvoice = findOrderInvoice(order.id);
                  return (
                    <tr key={order.id} className="hover:bg-gray-50/50 transition-colors group">
                      <td className="px-6 py-4 w-12" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            checked={selectedOrderIds.includes(order.id)}
                            onChange={() => handleSelectOrder(order.id)}
                            className="w-4 h-4 text-indigo-600 bg-gray-100 border-gray-300 rounded focus:ring-indigo-500 focus:ring-2"
                          />
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <Hash className="w-4 h-4 text-gray-400" />
                            <span className="font-mono text-sm text-gray-900">{order.id.split('-')[0].toUpperCase()}</span>
                          </div>
                          <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium w-fit ${source.color}`}>
                            <SourceIcon className="w-3 h-3" />
                            {source.label}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                            <User className="w-4 h-4 text-blue-600" />
                          </div>
                          <span className="font-medium text-gray-900">{order.customerName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-gray-400" />
                          {new Date(order.date).toLocaleDateString('tr-TR', { 
                            year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit'
                          })}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-gray-900 font-medium">
                          <CircleDollarSign className="w-4 h-4 text-emerald-500" />
                          {(order.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {order.currency || '₺'}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusStyle(order.status)}`}>
                            {order.status}
                          </span>
                          {linkedInvoice && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                linkedInvoice.status === 'Onaylandı'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : linkedInvoice.status === 'Taslak'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                              title={`Belge No: ${linkedInvoice.id}`}
                            >
                              <Receipt className="w-3 h-3" />
                              {linkedInvoice.type === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv'} ({linkedInvoice.status})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {order.status !== OrderStatus.CANCELLED && !linkedInvoice && (
                            <button
                              onClick={() => openInvoiceModal(order)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                              title="Esila Efatura ile E-Fatura / E-Arşiv Oluştur"
                            >
                              <Receipt className="w-4 h-4" />
                              E-Fatura
                            </button>
                          )}
                          <button
                            onClick={() => handlePrintOrder(order)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                            title="Yazdır / Fiş Al"
                          >
                            <Printer className="w-4 h-4" />
                            Yazdır
                          </button>
                          {order.status !== OrderStatus.CANCELLED && (
                            <button
                              onClick={() => handleCancelOrder(order)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                              title="İptal Et / İade Al"
                            >
                              <RotateCcw className="w-4 h-4" />
                              İptal
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                            title="Detay Görüntüle"
                          >
                            <Eye className="w-4 h-4" />
                            Detay
                          </button>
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
              <div>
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
                        setInvoiceScenario(val === 'E-Arşiv Fatura' ? 'EARSIVFATURA' : 'TEMELFATURA');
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
                      {invoiceChannel === 'E-Arşiv Fatura' ? (
                        <option value="EARSIVFATURA">EARSIVFATURA (E-Arşiv)</option>
                      ) : (
                        <>
                          <option value="TEMELFATURA">TEMELFATURA (Temel)</option>
                          <option value="TICARIFATURA">TICARIFATURA (Ticari)</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Fatura Türü</label>
                    <select
                      value={invoiceTypeCode}
                      onChange={(e) => setInvoiceTypeCode(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="SATIS">SATIŞ</option>
                      <option value="IADE">İADE</option>
                      <option value="ISTISNA">İSTİSNA</option>
                    </select>
                  </div>
                  {invoiceTypeCode === 'ISTISNA' && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">İstisna Kodu</label>
                      <input
                        type="text"
                        value={invoiceExceptionCode}
                        onChange={(e) => setInvoiceExceptionCode(e.target.value)}
                        placeholder="Örn: 351"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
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
    </div>
  );
};
