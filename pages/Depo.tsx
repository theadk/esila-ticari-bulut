import React, { useState, useEffect, useMemo } from 'react';
import { Warehouse as WarehouseIcon, Package, Search, Box, ArrowRight, Plus, Minus, X, Edit2, Trash2, ArrowLeftRight, ScanBarcode, Truck, MapPin, Map as MapIcon, Navigation, Layers, CheckSquare, Camera, FileSpreadsheet, FileText, Filter, ClipboardCheck, CheckCircle2, XCircle, Clock, RefreshCw, History, Calendar, Receipt, Printer, AlertTriangle, Check } from 'lucide-react';
import { Product, Warehouse, StockTransfer, OrderStatus, Order, EDespatch, WarehouseStockEntry } from '../types';
import { api } from '../lib/api';
import { Pagination } from '../components/Pagination';
import { useAppStore } from '../lib/store';
import { isProductActive, getActiveProducts, PASSIVE_PRODUCT_MESSAGE } from '../lib/statusUtils';
import { hasPermission } from '../lib/permissions';
import { Html5QrcodeScanner } from 'html5-qrcode';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import toast from 'react-hot-toast';
import { QuickEDespatchModal, QuickEDespatchPrefill } from '../components/QuickEDespatchModal';
import { BulkEDespatchModal } from '../components/BulkEDespatchModal';
import { IncomingDespatchReceiptModal, parseDespatchLinesFromXml } from '../components/IncomingDespatchReceiptModal';
import { BulkBarcodePrintModal } from '../components/BulkBarcodePrintModal';
import { BarcodePrintItem } from '../lib/barcodeLabelTemplates';
import { HandheldTerminalView } from '../components/HandheldTerminalView';

export const Depo: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => String(u.id) === String(localStorage.getItem('esila_user_id'))) || store.users[0];
  const canView = hasPermission(currentUser, 'depo', 'view');
  const canCreate = hasPermission(currentUser, 'depo', 'create');
  const canEdit = hasPermission(currentUser, 'depo', 'edit');
  const canDelete = hasPermission(currentUser, 'depo', 'delete');

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [allWarehouses, setAllWarehouses] = useState<Warehouse[]>([]);
  const [activeWarehouse, setActiveWarehouse] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockLevelFilter, setStockLevelFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW' | 'OUT'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Aktif' | 'Pasif'>('ALL');
  const [transferSearchTerm, setTransferSearchTerm] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [products, setProducts] = useState<Product[]>([]);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [newWh, setNewWh] = useState<Warehouse>({ id: '', name: '', address: '', capacity: 0 });

  const [activeTab, setActiveTab] = useState<'depolar'|'mal_kabul'|'transferler'|'akilli_depo'|'el_terminali'>('depolar');
  const [receiptModalDespatch, setReceiptModalDespatch] = useState<EDespatch | null>(null);
  const [malKabulSearch, setMalKabulSearch] = useState('');
  const [malKabulFilter, setMalKabulFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [isSyncingInboxDespatches, setIsSyncingInboxDespatches] = useState(false);
  const [smartWarehouseView, setSmartWarehouseView] = useState<'barkod'|'sevkiyat'|'yerlesim'>('barkod');
  const [smartWarehouseFilter, setSmartWarehouseFilter] = useState<string>('ALL');
  const [barcodeScan, setBarcodeScan] = useState('');
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);
  const [recentScannedIds, setRecentScannedIds] = useState<string[]>([]);
  const [isSmartBarcodeScanning, setIsSmartBarcodeScanning] = useState(false);
  const [quickStockQty, setQuickStockQty] = useState<string>('1');
  const [quickStockWarehouse, setQuickStockWarehouse] = useState<string>('');
  const [quickLocAisle, setQuickLocAisle] = useState<string>('A');
  const [quickLocShelf, setQuickLocShelf] = useState<string>('1');
  const [isSavingSmartOp, setIsSavingSmartOp] = useState<boolean>(false);
  const [barcodePrintItems, setBarcodePrintItems] = useState<BarcodePrintItem[] | null>(null);

  // Sevkiyat filtre & durum
  const [shipmentSearch, setShipmentSearch] = useState<string>('');
  const [shipmentStatusFilter, setShipmentStatusFilter] = useState<'ALL' | 'PENDING' | 'PREPARED' | 'SHIPPED'>('ALL');
  const [isSavingShipment, setIsSavingShipment] = useState<boolean>(false);

  // Raf ve Yerleşim etkileşim durumları
  const [rackMapMode, setRackMapMode] = useState<'occupancy' | 'critical'>('occupancy');
  const [selectedRack, setSelectedRack] = useState<{ aisle: string; shelf: string } | null>(null);
  const [locationProductSearch, setLocationProductSearch] = useState<string>('');
  const [smartRouteOrderId, setSmartRouteOrderId] = useState<string>('');

  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ productId: '', sourceWarehouse: '', targetWarehouse: '', quantity: 1 });
  const [locationForm, setLocationForm] = useState({ productId: '', aisle: 'A', shelf: '1' });

  const [isShippingModalOpen, setIsShippingModalOpen] = useState(false);
  const [shippingForm, setShippingForm] = useState({ provider: 'Yurtiçi Kargo', trackingNumber: '' });
  const [selectedOrderToShip, setSelectedOrderToShip] = useState<Order | null>(null);
  const [despatchModalPrefill, setDespatchModalPrefill] = useState<QuickEDespatchPrefill | null>(null);
  const [selectedTransferIds, setSelectedTransferIds] = useState<string[]>([]);
  const [selectedShipmentOrderIds, setSelectedShipmentOrderIds] = useState<string[]>([]);
  const [selectedWarehouseProductIds, setSelectedWarehouseProductIds] = useState<string[]>([]);
  const [stockEntryDetailProduct, setStockEntryDetailProduct] = useState<Product | null>(null);
  const [bulkDespatchState, setBulkDespatchState] = useState<{
    title: string;
    source: 'transfers' | 'shipments';
    prefills: QuickEDespatchPrefill[];
  } | null>(null);

  const findEDespatchByRef = (refId: string) =>
    (store.eDespatches || []).find((d) => String(d.orderId) === String(refId));

  const inboxDespatches = useMemo(() => {
    return (store.eDespatches || [])
      .filter((d) => d.direction === 'inbox')
      .slice()
      .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')));
  }, [store.eDespatches]);

  const pendingInboxCount = useMemo(
    () => inboxDespatches.filter((d) => !d.warehouseReceiptStatus || d.warehouseReceiptStatus === 'Bekliyor').length,
    [inboxDespatches]
  );

  const approvedInboxCount = useMemo(
    () =>
      inboxDespatches.filter(
        (d) => d.warehouseReceiptStatus === 'Onaylandı' || d.warehouseReceiptStatus === 'Kısmi Onay'
      ).length,
    [inboxDespatches]
  );

  const rejectedInboxCount = useMemo(
    () => inboxDespatches.filter((d) => d.warehouseReceiptStatus === 'Reddedildi').length,
    [inboxDespatches]
  );

  const filteredInboxDespatches = useMemo(() => {
    const q = malKabulSearch.trim().toLocaleLowerCase('tr-TR');
    return inboxDespatches.filter((d) => {
      const st = d.warehouseReceiptStatus || 'Bekliyor';
      if (malKabulFilter === 'pending' && st !== 'Bekliyor') return false;
      if (malKabulFilter === 'approved' && st !== 'Onaylandı' && st !== 'Kısmi Onay') return false;
      if (malKabulFilter === 'rejected' && st !== 'Reddedildi') return false;
      if (!q) return true;
      const inItems = (d.items || []).some(
        (it) =>
          String(it.productName || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(it.code || '').toLocaleLowerCase('tr-TR').includes(q)
      );
      return (
        String(d.id || '').toLocaleLowerCase('tr-TR').includes(q) ||
        String(d.customerName || '').toLocaleLowerCase('tr-TR').includes(q) ||
        String(d.customerTaxNumber || '').toLocaleLowerCase('tr-TR').includes(q) ||
        String(d.warehouseReceiptWarehouse || '').toLocaleLowerCase('tr-TR').includes(q) ||
        inItems
      );
    });
  }, [inboxDespatches, malKabulFilter, malKabulSearch]);

  const handleSyncInboxDespatches = async () => {
    const settings = store.settings;
    const hasCreds = Boolean(
      settings?.efatura_apikey || (settings?.efatura_username && settings?.efatura_password)
    );
    if (!hasCreds) {
      toast.error('Önce Ayarlar > E-Fatura / Entegratör bilgilerini kaydedin.');
      return;
    }
    setIsSyncingInboxDespatches(true);
    try {
      const endDate = new Date().toISOString().slice(0, 10);
      const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await fetch('/api/kolayentegrasyon/despatch/inbox', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
          'x-user-id': localStorage.getItem('esila_user_id') || '',
        },
        body: JSON.stringify({
          username: settings?.efatura_username || '',
          password: settings?.efatura_password || '',
          apiKey: settings?.efatura_apikey || '',
          startDate,
          endDate,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Gelen e-irsaliyeler çekilemedi.');
        return;
      }
      const docs = Array.isArray(data.documents) ? data.documents : [];
      let added = 0;
      let updated = 0;
      const incoming: EDespatch[] = docs.map((doc: any) => {
        const parsedLines = parseDespatchLinesFromXml(doc.xmlContent);
        const totalQty = parsedLines.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
        return {
          id: doc.documentID || doc.documentUUID || `IRS-${Date.now()}`,
          uuid: doc.documentUUID || '',
          direction: 'inbox',
          profileId: doc.profile || 'TEMELIRSALIYE',
          despatchType: doc.despatchType === 'MATBUDAN' ? 'MATBUDAN' : 'SEVK',
          customerName: doc.sourceTitle || doc.sourceId || 'Gönderici Firma',
          customerTaxNumber: doc.sourceId || '',
          sourceUrn: doc.sourceUrn || '',
          destinationUrn: doc.destinationUrn || '',
          date: doc.issueDate || endDate,
          items: parsedLines,
          totalQuantity: totalQty,
          totalAmount: Number(doc.amount) || 0,
          currency: doc.currency || 'TRY',
          status: doc.status || 'Alındı',
          gibStatusCode: doc.stateCode || '',
          gibStatusDescription: doc.stateExplanation || '',
          envelopeUuid: doc.envelopeUUID || '',
          responseCode: doc.responseCode || '',
          xmlContent: doc.xmlContent || '',
          updatedAt: new Date().toISOString(),
        };
      });

      if (incoming.length > 0) {
        store.setEDespatches((prev: EDespatch[]) => {
          const next = [...(prev || [])];
          for (const item of incoming) {
            const idx = next.findIndex(
              (x) =>
                (item.uuid && x.uuid && x.uuid === item.uuid) ||
                (item.id && x.id === item.id && x.direction === 'inbox')
            );
            if (idx >= 0) {
              updated++;
              next[idx] = {
                ...next[idx],
                ...item,
                items: item.items.length > 0 ? item.items : next[idx].items,
                xmlContent: item.xmlContent || next[idx].xmlContent,
                warehouseReceiptStatus: next[idx].warehouseReceiptStatus,
                warehouseReceiptWarehouse: next[idx].warehouseReceiptWarehouse,
                warehouseReceiptDate: next[idx].warehouseReceiptDate,
                warehouseReceiptBy: next[idx].warehouseReceiptBy,
                warehouseReceiptNote: next[idx].warehouseReceiptNote,
                warehouseReceiptLines: next[idx].warehouseReceiptLines,
              };
            } else {
              added++;
              next.unshift({ ...item, createdAt: new Date().toISOString() });
            }
          }
          return next;
        });
      }
      toast.success(`Gelen e-irsaliyeler güncellendi (${added} yeni, ${updated} güncellenen).`);
    } catch (err: any) {
      toast.error(err?.message || 'Portal bağlantısı başarısız oldu.');
    } finally {
      setIsSyncingInboxDespatches(false);
    }
  };

  const openWarehouseManualDespatch = () => {
    const label = activeWarehouse === 'ALL' ? 'Tüm Depolar' : (activeWarehouse || 'Depo');
    setDespatchModalPrefill({
      sourceLabel: `Depo Sevkiyatı (${label})`,
      notes: `Sevk Deposu: ${label}`,
      items: [{ productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0 }],
    });
  };

  const buildTransferDespatchPrefill = (t: StockTransfer): QuickEDespatchPrefill => {
    const targetWhObj = allWarehouses.find((w) => w.name === t.targetWarehouse);
    const prd = products.find((p) => String(p.id) === String(t.productId));
    return {
      sourceLabel: `Depo Çıkış / Transfer (${t.sourceWarehouse} → ${t.targetWarehouse})`,
      orderId: `TRF-${t.id}`,
      isInternalTransfer: true,
      deliveryAddress: {
        street: targetWhObj?.address || `${t.targetWarehouse} Deposu`,
        city: store.settings?.city || 'İstanbul',
        district: store.settings?.district || 'Merkez',
      },
      items: [
        {
          productId: t.productId,
          productName: t.productName,
          code: prd?.code || prd?.sku || '',
          quantity: Number(t.quantity) || 1,
          unit: prd?.unit || 'Adet',
          unitPrice: Number(prd?.price) || 0,
        },
      ],
      notes: `Depolar arası stok transferi: ${t.sourceWarehouse} -> ${t.targetWarehouse} (İşlemi yapan: ${t.personnelName || '-'})`,
    };
  };

  const openTransferDespatch = (t: StockTransfer) => {
    setDespatchModalPrefill(buildTransferDespatchPrefill(t));
  };

  const buildShipmentOrderDespatchPrefill = (order: Order): QuickEDespatchPrefill => {
    const cust = (store.customers || []).find((c) => String(c.id) === String(order.customerId));
    const isCarrier = Boolean(order.cargoProvider && order.cargoProvider !== 'Kendi Aracımız');
    return {
      sourceLabel: `Depo Sevkiyatı · Sipariş #${order.id}`,
      orderId: order.id,
      customerId: order.customerId,
      customerName: cust?.companyName || cust?.name || order.customerName,
      customerTaxNumber: cust?.taxNumber || cust?.tcNo || '',
      customerTaxOffice: cust?.taxOffice || '',
      customerAddress: cust?.address || '',
      customerCity: cust?.city || 'İstanbul',
      customerDistrict: cust?.district || 'Merkez',
      items: (order.items || []).map((it) => ({
        productId: it.productId,
        productName: it.productName,
        quantity: Number(it.quantity) || 1,
        unit: it.unit || 'Adet',
        unitPrice: Number(it.price) || 0,
      })),
      transportMode: isCarrier ? 'carrier' : 'own',
      carrierName: isCarrier ? order.cargoProvider : undefined,
      notes: order.cargoTrackingNumber
        ? `Sipariş #${order.id} depo sevkiyatı. Kargo Takip: ${order.cargoTrackingNumber}`
        : `Sipariş #${order.id} depo sevkiyatı.`,
    };
  };

  const openShipmentOrderDespatch = (order: Order) => {
    setDespatchModalPrefill(buildShipmentOrderDespatchPrefill(order));
  };

  const openBulkTransferDespatch = () => {
    const targets = transfers.filter((t) => selectedTransferIds.includes(String(t.id)));
    if (targets.length === 0) {
      toast.error('Toplu E-İrsaliye kesmek için en az bir depo çıkış / transfer fişi seçin.');
      return;
    }
    setBulkDespatchState({
      title: `Depo Çıkış / Transfer Fişleri Toplu E-İrsaliye (${targets.length} Fiş)`,
      source: 'transfers',
      prefills: targets.map((t) => buildTransferDespatchPrefill(t)),
    });
  };

  const openBulkShipmentDespatch = () => {
    const targets = (store.orders || []).filter(
      (o) =>
        selectedShipmentOrderIds.includes(o.id) &&
        (o.status === OrderStatus.PREPARED || o.status === OrderStatus.SHIPPED)
    );
    if (targets.length === 0) {
      toast.error('Toplu E-İrsaliye kesmek için en az bir sevkiyat siparişi seçin.');
      return;
    }
    setBulkDespatchState({
      title: `Depo Sevkiyat Siparişleri Toplu E-İrsaliye (${targets.length} Sipariş)`,
      source: 'shipments',
      prefills: targets.map((o) => buildShipmentOrderDespatchPrefill(o)),
    });
  };

  const openSelectedWarehouseProductsDespatch = () => {
    const selectedProds = products.filter((p) => selectedWarehouseProductIds.includes(String(p.id)));
    if (selectedProds.length === 0) {
      toast.error('E-İrsaliye oluşturmak için en az bir ürün seçin.');
      return;
    }
    const label = activeWarehouse === 'ALL' ? 'Tüm Depolar' : (activeWarehouse || 'Depo');
    setDespatchModalPrefill({
      sourceLabel: `Depo Çıkışı (${label} · ${selectedProds.length} Ürün)`,
      notes: `Sevk Deposu: ${label}`,
      items: selectedProds.map((p) => ({
        productId: p.id,
        productName: p.name,
        code: p.code || p.sku || p.barcode || '',
        quantity: 1,
        unit: p.unit || 'Adet',
        unitPrice: Number(p.price) || 0,
      })),
    });
  };

  const handleShipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderToShip) return;
    if (!canEdit) {
      toast.error('Kargo işlemi için depo düzenleme yetkisi gereklidir.');
      return;
    }

    const trimmedTracking = shippingForm.trackingNumber.trim();
    if (!trimmedTracking) {
      toast.error('Lütfen geçerli bir kargo takip numarası girin.');
      return;
    }

    const newOrder: Order = {
      ...selectedOrderToShip,
      status: OrderStatus.SHIPPED,
      cargoProvider: shippingForm.provider,
      cargoTrackingNumber: trimmedTracking,
    };

    setIsSavingShipment(true);
    try {
      await api.updateOrder(selectedOrderToShip.id, newOrder);
      const updatedOrders = (store.orders || []).map((o) =>
        o.id === selectedOrderToShip.id ? newOrder : o
      );
      store.hydrateOrders?.(updatedOrders);
      toast.success(`Sipariş #${selectedOrderToShip.id} kargo bilgileri veritabanına kaydedildi.`);
      setIsShippingModalOpen(false);
      setSelectedOrderToShip(null);
      setShippingForm({ provider: 'Yurtiçi Kargo', trackingNumber: '' });
    } catch (err: any) {
      console.error('Order ship save failed:', err);
      toast.error(err?.message || 'Kargo bilgileri veritabanına kaydedilemedi.');
    } finally {
      setIsSavingShipment(false);
    }
  };

  const handleOrderStatusTransition = async (order: Order, nextStatus: OrderStatus) => {
    if (!canEdit) {
      toast.error('Sipariş durumu güncellemek için depo düzenleme yetkisi gereklidir.');
      return;
    }
    const updatedOrder: Order = { ...order, status: nextStatus };
    setIsSavingShipment(true);
    try {
      await api.updateOrder(order.id, updatedOrder);
      const updatedOrders = (store.orders || []).map((o) =>
        o.id === order.id ? updatedOrder : o
      );
      store.hydrateOrders?.(updatedOrders);
      toast.success(`Sipariş #${order.id} durumu "${nextStatus}" olarak veritabanına kaydedildi.`);
    } catch (err: any) {
      console.error('Order status update failed:', err);
      toast.error(err?.message || 'Sipariş durumu veritabanına kaydedilemedi.');
    } finally {
      setIsSavingShipment(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (isSmartBarcodeScanning) {
      const scanner = new Html5QrcodeScanner(
        "smart-depo-barcode-reader",
        { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
        false
      );

      scanner.render(
        (decodedText) => {
          scanner.clear().catch(() => {});
          setIsSmartBarcodeScanning(false);
          lookupBarcodeProduct(decodedText);
        },
        () => {}
      );

      return () => {
        scanner.clear().catch(() => {});
      };
    }
  }, [isSmartBarcodeScanning, products]);

  const loadData = async () => {
    try {
      const [whs, prds, trs] = await Promise.all([api.getWarehouses(), api.getProducts(), api.getStockTransfers()]);
      let availableWhs = whs;
      
      // Filter by assigned warehouse
      if (currentUser?.assignedWarehouse) {
        availableWhs = availableWhs.filter(w => w.id === currentUser.assignedWarehouse);
      }
      
      // Filter by branch
      if (currentUser?.role !== 'Admin' && currentUser?.branch) {
        availableWhs = availableWhs.filter(w => w.branch === currentUser.branch);
      }
      
      let availableTrs = trs;
      if (currentUser?.role !== 'Admin' && currentUser?.branch) {
        availableTrs = availableTrs.filter(t => t.branch === currentUser.branch);
      }
      
      setAllWarehouses(whs);
      setWarehouses(availableWhs);
      setProducts(prds);
      setTransfers(availableTrs);
      store.hydrateProducts?.(prds);
      store.hydrateWarehouses?.(whs);
      if (availableWhs.length > 0 && !activeWarehouse) {
        setActiveWarehouse(availableWhs[0].name);
      }
      if (availableWhs.length > 0 && !quickStockWarehouse) {
        setQuickStockWarehouse(availableWhs[0].name);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const resolveWarehouseDisplayName = (whRef?: string) => {
    if (!whRef) return 'Varsayılan Depo';
    const match = (allWarehouses || []).find(
      (w) => String(w.id) === String(whRef) || w.name === whRef
    );
    return match ? match.name : whRef;
  };

  const getProductAisleShelf = (product: Product, whFilter?: string): { aisle: string; shelf: string } => {
    if (whFilter && whFilter !== 'ALL' && Array.isArray(product.warehouseStocks) && product.warehouseStocks.length > 0) {
      const ws = product.warehouseStocks.find(
        (item) => item.warehouseId === whFilter || resolveWarehouseDisplayName(item.warehouseId) === whFilter
      );
      if (ws?.aisle || ws?.shelf) {
        return { aisle: String(ws.aisle || '').trim(), shelf: String(ws.shelf || '').trim() };
      }
    }
    return {
      aisle: String(product.aisle || '').trim(),
      shelf: String(product.shelf || '').trim(),
    };
  };

  const syncUpdatedProductState = (savedProduct: Product) => {
    setProducts((prev) => {
      const next = (prev || []).map((p) => (p.id === savedProduct.id ? savedProduct : p));
      store.hydrateProducts?.(next);
      return next;
    });
    setScannedProduct((prev) => (prev && prev.id === savedProduct.id ? savedProduct : prev));
  };

  const persistProductLocation = async (
    prd: Product,
    aisleVal: string,
    shelfVal: string,
    targetWhName?: string
  ): Promise<boolean> => {
    if (!canEdit) {
      toast.error('Raf konumu düzenlemek için depo düzenleme yetkisi gereklidir.');
      return false;
    }
    const cleanAisle = aisleVal.trim();
    const cleanShelf = shelfVal.trim();
    const effectiveWh =
      targetWhName && targetWhName !== 'ALL'
        ? targetWhName
        : smartWarehouseFilter !== 'ALL'
          ? smartWarehouseFilter
          : activeWarehouse && activeWarehouse !== 'ALL'
            ? activeWarehouse
            : prd.warehouse || '';

    let nextWarehouseStocks: NonNullable<Product['warehouseStocks']> = Array.isArray(prd.warehouseStocks)
      ? prd.warehouseStocks.map((ws) => ({ ...ws }))
      : [];

    if (effectiveWh) {
      const idx = nextWarehouseStocks.findIndex(
        (ws) => ws.warehouseId === effectiveWh || resolveWarehouseDisplayName(ws.warehouseId) === effectiveWh
      );
      if (idx > -1) {
        nextWarehouseStocks[idx] = {
          ...nextWarehouseStocks[idx],
          aisle: cleanAisle,
          shelf: cleanShelf,
        };
      } else {
        nextWarehouseStocks.push({
          warehouseId: effectiveWh,
          stock: prd.warehouse === effectiveWh ? Number(prd.stock) || 0 : 0,
          aisle: cleanAisle,
          shelf: cleanShelf,
        });
      }
    } else if (!cleanAisle && !cleanShelf && nextWarehouseStocks.length > 0) {
      nextWarehouseStocks = nextWarehouseStocks.map((ws) => ({ ...ws, aisle: '', shelf: '' }));
    }

    const updatedProduct: Product = {
      ...prd,
      aisle: cleanAisle,
      shelf: cleanShelf,
      warehouseStocks: nextWarehouseStocks,
    };

    setIsSavingSmartOp(true);
    try {
      const saved = await api.updateProduct(prd.id, updatedProduct);
      const merged: Product = {
        ...updatedProduct,
        ...saved,
        aisle: cleanAisle,
        shelf: cleanShelf,
        warehouseStocks: Array.isArray(saved?.warehouseStocks) ? saved.warehouseStocks : nextWarehouseStocks,
      };
      syncUpdatedProductState(merged);
      toast.success(
        cleanAisle && cleanShelf
          ? `${prd.name} → ${cleanAisle}-${cleanShelf} konumuna kaydedildi.`
          : `${prd.name} raf konumu kaldırıldı.`
      );
      return true;
    } catch (error: any) {
      console.error('Location update failed:', error);
      toast.error(error?.message || 'Konum veritabanına kaydedilemedi.');
      return false;
    } finally {
      setIsSavingSmartOp(false);
    }
  };

  const handleQuickStockAdjust = async (direction: 'in' | 'out') => {
    if (!scannedProduct) return;
    if (!canEdit) {
      toast.error('Stok güncellemek için depo düzenleme yetkisi gereklidir.');
      return;
    }
    if (!isProductActive(scannedProduct)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }
    const qty = Number(quickStockQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Lütfen sıfırdan büyük geçerli bir miktar girin.');
      return;
    }
    const targetWh =
      quickStockWarehouse ||
      (smartWarehouseFilter !== 'ALL' ? smartWarehouseFilter : '') ||
      (activeWarehouse && activeWarehouse !== 'ALL' ? activeWarehouse : '') ||
      scannedProduct.warehouse ||
      warehouses[0]?.name ||
      'Ana Depo';

    let nextWarehouseStocks: NonNullable<Product['warehouseStocks']> = Array.isArray(scannedProduct.warehouseStocks)
      ? scannedProduct.warehouseStocks.map((ws) => ({ ...ws }))
      : [];

    if (nextWarehouseStocks.length === 0 && scannedProduct.warehouse) {
      nextWarehouseStocks.push({
        warehouseId: scannedProduct.warehouse,
        stock: Number(scannedProduct.stock) || 0,
        aisle: scannedProduct.aisle || '',
        shelf: scannedProduct.shelf || '',
      });
    }

    const idx = nextWarehouseStocks.findIndex(
      (ws) => ws.warehouseId === targetWh || resolveWarehouseDisplayName(ws.warehouseId) === targetWh
    );
    const currentWhStock =
      idx > -1
        ? Number(nextWarehouseStocks[idx].stock) || 0
        : scannedProduct.warehouse === targetWh
          ? Number(scannedProduct.stock) || 0
          : 0;

    if (direction === 'out' && currentWhStock < qty) {
      toast.error(`${targetWh} deposunda yeterli stok yok. Mevcut: ${currentWhStock}`);
      return;
    }

    const delta = direction === 'in' ? qty : -qty;
    if (idx > -1) {
      nextWarehouseStocks[idx] = {
        ...nextWarehouseStocks[idx],
        stock: currentWhStock + delta,
      };
    } else {
      nextWarehouseStocks.push({
        warehouseId: targetWh,
        stock: Math.max(0, currentWhStock + delta),
        aisle: scannedProduct.aisle || '',
        shelf: scannedProduct.shelf || '',
      });
    }

    const nextTotalStock = nextWarehouseStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
    const updatedProduct: Product = {
      ...scannedProduct,
      warehouse: scannedProduct.warehouse || targetWh,
      stock: nextTotalStock,
      warehouseStocks: nextWarehouseStocks,
    };

    setIsSavingSmartOp(true);
    try {
      const saved = await api.updateProduct(scannedProduct.id, updatedProduct);
      syncUpdatedProductState({
        ...updatedProduct,
        ...saved,
        stock: nextTotalStock,
        warehouseStocks: nextWarehouseStocks,
      });
      toast.success(
        `${targetWh}: ${scannedProduct.name} için ${direction === 'in' ? '+' : '-'}${qty} ${scannedProduct.unit || 'Adet'} veritabanına işlendi.`
      );
      setQuickStockQty('1');
    } catch (err: any) {
      console.error('Quick stock adjust failed:', err);
      toast.error(err?.message || 'Stok hareketi veritabanına kaydedilemedi.');
    } finally {
      setIsSavingSmartOp(false);
    }
  };

  const handleAddOrEditWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isEditing) {
        await api.updateWarehouse(newWh.id, newWh);
        if (newWh.name !== activeWarehouse) {
          setActiveWarehouse(newWh.name);
        }
      } else {
        const whToSave = { ...newWh, id: String(Date.now()) };
        await api.addWarehouse(whToSave);
      }
      await loadData();
      setIsModalOpen(false);
      setNewWh({ id: '', name: '', address: '', capacity: 0 });
      setIsEditing(false);
    } catch (e) {
      console.error('Failed to save warehouse', e);
    }
  };

  const handleUpdateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationForm.productId) {
      toast.error('Lütfen bir ürün seçin.');
      return;
    }
    const prd = products.find(p => p.id === locationForm.productId);
    if (!prd) return;

    await persistProductLocation(prd, locationForm.aisle, locationForm.shelf);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferForm.productId || !transferForm.sourceWarehouse || !transferForm.targetWarehouse) {
      toast.error('Lütfen tüm alanları doldurun.');
      return;
    }
    if (transferForm.sourceWarehouse === transferForm.targetWarehouse) {
      toast.error('Kaynak ve hedef depo aynı olamaz.');
      return;
    }
    if (transferForm.quantity <= 0) {
      toast.error('Geçerli bir miktar girin.');
      return;
    }

    const prd = products.find(p => p.id === transferForm.productId);
    if (!prd) return;
    if (!isProductActive(prd)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }

    let available = 0;
    if (prd.warehouseStocks && prd.warehouseStocks.length > 0) {
       available = prd.warehouseStocks.find(w => w.warehouseId === transferForm.sourceWarehouse)?.stock || 0;
    } else {
       if (prd.warehouse === transferForm.sourceWarehouse) available = prd.stock;
    }

    if (available < transferForm.quantity) {
       toast.error(`Kaynak depoda yeterli stok yok. Mevcut: ${available}`);
       return;
    }

    try {
      await api.addStockTransfer({
         id: String(Date.now()),
         productId: transferForm.productId,
         productName: prd.name,
         sourceWarehouse: transferForm.sourceWarehouse,
         targetWarehouse: transferForm.targetWarehouse,
         quantity: transferForm.quantity,
         date: new Date().toISOString(),
         personnelName: currentUser ? currentUser.name : 'Admin',
         branch: currentUser?.branch || ''
      });
      await loadData();
      setIsTransferModalOpen(false);
      setTransferForm({ productId: '', sourceWarehouse: '', targetWarehouse: '', quantity: 1 });
      toast.success('Stok transferi veritabanına başarıyla kaydedildi.');
    } catch(err: any) {
      toast.error(err?.message || 'Stok transferi sırasında hata oluştu.');
    }
  };

  const selectScannedProduct = (found: Product) => {
    setScannedProduct(found);
    setRecentScannedIds((prev) => [found.id, ...prev.filter((id) => id !== found.id)].slice(0, 6));
    const loc = getProductAisleShelf(found, smartWarehouseFilter);
    setQuickLocAisle(loc.aisle || 'A');
    setQuickLocShelf(loc.shelf || '1');
    const defaultWh =
      (smartWarehouseFilter !== 'ALL' ? smartWarehouseFilter : '') ||
      found.warehouse ||
      (found.warehouseStocks?.[0]?.warehouseId ? resolveWarehouseDisplayName(found.warehouseStocks[0].warehouseId) : '') ||
      warehouses[0]?.name ||
      '';
    if (defaultWh) setQuickStockWarehouse(defaultWh);
  };

  const lookupBarcodeProduct = (rawInput: string) => {
    const q = rawInput.trim();
    if (!q) return;
    const qLower = q.toLocaleLowerCase('tr-TR');
    const exact = products.find(
      (p) =>
        String(p.barcode || '').trim().toLocaleLowerCase('tr-TR') === qLower ||
        String(p.code || '').trim().toLocaleLowerCase('tr-TR') === qLower ||
        String(p.sku || '').trim().toLocaleLowerCase('tr-TR') === qLower ||
        (Array.isArray(p.serials) && p.serials.some((s) => String(s).trim().toLocaleLowerCase('tr-TR') === qLower))
    );
    const partial =
      exact ||
      products.find(
        (p) =>
          String(p.name || '').toLocaleLowerCase('tr-TR').includes(qLower) ||
          String(p.code || '').toLocaleLowerCase('tr-TR').includes(qLower) ||
          String(p.barcode || '').toLocaleLowerCase('tr-TR').includes(qLower)
      );
    if (partial) {
      selectScannedProduct(partial);
    } else {
      setScannedProduct(null);
      toast.error('Bu barkod veya koda ait ürün bulunamadı.');
    }
    setBarcodeScan('');
  };

  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    lookupBarcodeProduct(barcodeScan);
  };

  const openEditModal = (whStatName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const whToEdit = warehouses.find(w => w.name === whStatName);
    if (whToEdit) {
      setNewWh(whToEdit);
      setIsEditing(true);
      setIsModalOpen(true);
    }
  };

  const handleDeleteWarehouse = async (whStatName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    const hasProducts = products.some(p => 
      p.warehouse === whStatName || 
      (p.warehouseStocks && p.warehouseStocks.some(ws => ws.warehouseId === whStatName && ws.stock > 0))
    );
    if (hasProducts) {
      // alert blocked by iframe
      return;
    }

    try {
      const whToDelete = warehouses.find(w => w.name === whStatName);
      if (whToDelete) {
        await api.deleteWarehouse(whToDelete.id);
        const whs = await api.getWarehouses();
        setWarehouses(whs);
        if (activeWarehouse === whStatName) {
          setActiveWarehouse(whs.length > 0 ? whs[0].name : '');
        }
      }
    } catch (error) {
      console.error('Failed to delete warehouse', error);
    }
  };

  const getProductStockInWarehouse = (product: Product, warehouseName: string): number => {
    if (warehouseName === 'ALL') {
      if (product.warehouseStocks && product.warehouseStocks.length > 0) {
        const allowedNames = new Set((warehouses || []).map((w) => w.name));
        return product.warehouseStocks
          .filter((ws) => allowedNames.size === 0 || allowedNames.has(ws.warehouseId))
          .reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
      }
      return Number(product.stock) || 0;
    }
    if (product.warehouseStocks && product.warehouseStocks.length > 0) {
      const ws = product.warehouseStocks.find((item) => item.warehouseId === warehouseName);
      return Number(ws?.stock) || 0;
    }
    return product.warehouse === warehouseName ? (Number(product.stock) || 0) : 0;
  };

  const getProductLocationInWarehouse = (product: Product, warehouseName: string): string => {
    if (warehouseName !== 'ALL' && product.warehouseStocks && product.warehouseStocks.length > 0) {
      const ws = product.warehouseStocks.find((item) => item.warehouseId === warehouseName);
      if (ws?.aisle || ws?.shelf) {
        return [ws.aisle, ws.shelf].filter(Boolean).join('-');
      }
    }
    if (product.aisle || product.shelf) {
      return [product.aisle, product.shelf].filter(Boolean).join('-');
    }
    return '-';
  };

  const warehouseStats = (warehouses || []).map(wh => {
    const whProducts = (products || []).filter(p => 
      p.warehouse === wh.name || 
      (p.warehouseStocks && p.warehouseStocks.some(ws => ws.warehouseId === wh.name))
    );
    const uniqueItems = whProducts.length;
    const totalStock = whProducts.reduce((sum, p) => sum + getProductStockInWarehouse(p, wh.name), 0);
    return { name: wh.name, uniqueItems, totalStock };
  });

  const warehouseBaseProducts = useMemo(() => {
    const allowedWhNames = new Set((warehouses || []).map((w) => w.name));
    return (products || []).filter((p) => {
      if (activeWarehouse === 'ALL') {
        if (allowedWhNames.size === 0) return true;
        return (
          (p.warehouse && allowedWhNames.has(p.warehouse)) ||
          (p.warehouseStocks && p.warehouseStocks.some((ws) => allowedWhNames.has(ws.warehouseId)))
        );
      }
      return (
        p.warehouse === activeWarehouse ||
        (p.warehouseStocks && p.warehouseStocks.some((ws) => ws.warehouseId === activeWarehouse))
      );
    });
  }, [products, warehouses, activeWarehouse]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    warehouseBaseProducts.forEach((p) => {
      if (p.category && String(p.category).trim()) {
        set.add(String(p.category).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [warehouseBaseProducts]);

  const formatEntryDateTR = (raw?: string): string => {
    if (!raw) return '-';
    const str = String(raw).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('tr-TR');
    return str;
  };

  const formatEntryDateTimeTR = (raw?: string): string => {
    if (!raw) return '-';
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('tr-TR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return formatEntryDateTR(raw);
  };

  // Resolve incoming stock entries (invoice number + date + supplier + qty) per product for the active warehouse
  // Combines persisted product.warehouseStocks[].stockEntries with already-processed incoming invoices, despatches, and e-MM
  const productStockEntriesMap = useMemo(() => {
    const map = new Map<string, WarehouseStockEntry[]>();
    const allProds = products || [];
    const whById = new Map<string, string>();
    (allWarehouses || warehouses || []).forEach((w) => {
      whById.set(String(w.id), w.name);
      whById.set(w.name, w.name);
    });

    const resolveWhName = (val?: string): string => {
      if (!val) return '';
      return whById.get(String(val)) || String(val);
    };

    const matchesActiveWh = (whVal?: string): boolean => {
      if (!activeWarehouse || activeWarehouse === 'ALL') return true;
      if (!whVal) return false;
      const resolved = resolveWhName(whVal);
      return resolved === activeWarehouse || String(whVal) === activeWarehouse;
    };

    const pushUnique = (prodId: string, entry: WarehouseStockEntry) => {
      const list = map.get(prodId) || [];
      const normInv = String(entry.invoiceId || '').trim().toUpperCase();
      const normDate = String(entry.date || '').slice(0, 10);
      const normWh = resolveWhName(entry.warehouseName);
      const isDup = list.some(
        (existing) =>
          existing.id === entry.id ||
          (String(existing.invoiceId || '').trim().toUpperCase() === normInv &&
            String(existing.date || '').slice(0, 10) === normDate &&
            resolveWhName(existing.warehouseName) === normWh &&
            Math.abs(Number(existing.quantity || 0) - Number(entry.quantity || 0)) < 0.0001)
      );
      if (!isDup) {
        list.push({ ...entry, warehouseName: normWh || entry.warehouseName });
        map.set(prodId, list);
      }
    };

    // Quick lookup indexes for matching historical invoice/despatch items to products
    const prodById = new Map<string, Product>();
    const prodByCode = new Map<string, Product>();
    const prodByName = new Map<string, Product>();
    allProds.forEach((p) => {
      prodById.set(String(p.id), p);
      if (p.code) prodByCode.set(String(p.code).trim().toLowerCase(), p);
      if (p.barcode) prodByCode.set(String(p.barcode).trim().toLowerCase(), p);
      if (p.name) prodByName.set(String(p.name).trim().toLowerCase(), p);
    });

    const matchProduct = (item: { productId?: string; code?: string; barcode?: string; productName?: string; name?: string }): Product | undefined => {
      if (item.productId && prodById.has(String(item.productId))) return prodById.get(String(item.productId));
      const c = String(item.code || '').trim().toLowerCase();
      if (c && prodByCode.has(c)) return prodByCode.get(c);
      const b = String(item.barcode || '').trim().toLowerCase();
      if (b && prodByCode.has(b)) return prodByCode.get(b);
      const n = String(item.productName || item.name || '').trim().toLowerCase();
      if (n && prodByName.has(n)) return prodByName.get(n);
      return undefined;
    };

    // 1. Persisted stockEntries inside product.warehouseStocks
    allProds.forEach((p) => {
      if (Array.isArray(p.warehouseStocks)) {
        p.warehouseStocks.forEach((ws) => {
          const whName = resolveWhName(ws.warehouseId);
          if (!matchesActiveWh(whName)) return;
          if (Array.isArray(ws.stockEntries)) {
            ws.stockEntries.forEach((entry) => {
              pushUnique(String(p.id), {
                ...entry,
                warehouseName: entry.warehouseName || whName,
              });
            });
          }
        });
      }
    });

    // 2. Historical & live processed incoming e-Invoices (Gelen Fatura)
    (store.eInvoices || []).forEach((inv: any) => {
      if (!inv || inv.type !== 'Gelen Fatura' || !inv.isProcessed) return;
      const whName = resolveWhName(inv.warehouseName || 'Gelen Fatura');
      if (!matchesActiveWh(whName)) return;
      let items: any[] = [];
      if (Array.isArray(inv.items)) {
        items = inv.items;
      } else if (typeof inv.items === 'string' && inv.items.trim()) {
        try {
          items = JSON.parse(inv.items);
        } catch {
          items = [];
        }
      }
      const invDate = inv.date ? String(inv.date).slice(0, 10) : '';
      items.forEach((item, idx) => {
        const matched = matchProduct(item);
        if (!matched) return;
        const qty = Number(item.quantity) || 1;
        pushUnique(String(matched.id), {
          id: `ENT-INV-${String(inv.id)}-${idx}`,
          invoiceId: String(inv.id),
          documentType: 'Gelen Fatura',
          date: invDate,
          quantity: qty,
          unit: item.unit || matched.unit || 'Adet',
          unitPrice: Number(item.price || item.unitPrice || 0),
          supplierName: inv.supplierName || inv.customerName || '',
          warehouseName: whName,
        });
      });
    });

    // 3. Approved incoming e-Despatches (Mal Kabul)
    (store.eDespatches || []).forEach((d: any) => {
      if (!d || d.direction !== 'inbox') return;
      const st = d.warehouseReceiptStatus;
      if (st !== 'Onaylandı' && st !== 'Kısmi Onay' && st !== 'Kısmi Onaylandı') return;
      const whName = resolveWhName(d.warehouseReceiptWarehouse || '');
      if (whName && !matchesActiveWh(whName)) return;
      const receiptLines = Array.isArray(d.warehouseReceiptLines) && d.warehouseReceiptLines.length > 0
        ? d.warehouseReceiptLines
        : Array.isArray(d.items)
        ? d.items
        : [];
      const docDate = d.date ? String(d.date).slice(0, 10) : '';
      receiptLines.forEach((line: any, idx: number) => {
        const qty = Number(line.receivedQuantity ?? line.quantity ?? 0);
        if (qty <= 0) return;
        const matched = matchProduct(line);
        if (!matched) return;
        pushUnique(String(matched.id), {
          id: `ENT-IRS-${String(d.id)}-${line.lineId ?? idx}`,
          invoiceId: String(d.id),
          documentType: 'Gelen E-İrsaliye',
          date: docDate,
          processedAt: d.warehouseReceiptDate || undefined,
          quantity: qty,
          unit: line.unit || matched.unit || 'Adet',
          unitPrice: Number(line.unitPrice || 0),
          supplierName: d.customerName || '',
          warehouseName: whName || matched.warehouse || '',
        });
      });
    });

    // 4. Stock-processed e-Müstahsil Receipts (e-MM)
    (store.eProducerReceipts || []).forEach((r: any) => {
      if (!r || !r.isStockProcessed) return;
      const whName = resolveWhName(r.warehouseName || '');
      if (whName && !matchesActiveWh(whName)) return;
      const docDate = r.date ? String(r.date).slice(0, 10) : '';
      (r.items || []).forEach((item: any, idx: number) => {
        const qty = Number(item.quantity) || 0;
        if (qty <= 0) return;
        const matched = matchProduct(item);
        if (!matched) return;
        pushUnique(String(matched.id), {
          id: `ENT-MM-${String(r.id)}-${idx}`,
          invoiceId: String(r.id),
          documentType: 'e-Müstahsil',
          date: docDate,
          quantity: qty,
          unit: item.unit || matched.unit || 'Kg',
          unitPrice: Number(item.unitPrice || 0),
          supplierName: r.producerName || '',
          warehouseName: whName || matched.warehouse || '',
        });
      });
    });

    // Sort newest first
    map.forEach((entries, key) => {
      entries.sort((a, b) => {
        const ta = new Date(a.date || a.processedAt || 0).getTime() || 0;
        const tb = new Date(b.date || b.processedAt || 0).getTime() || 0;
        if (tb !== ta) return tb - ta;
        return String(b.processedAt || '').localeCompare(String(a.processedAt || ''));
      });
      map.set(key, entries);
    });

    return map;
  }, [products, warehouses, allWarehouses, activeWarehouse, store.eInvoices, store.eDespatches, store.eProducerReceipts]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return warehouseBaseProducts.filter((p) => {
      if (q) {
        const entries = productStockEntriesMap.get(String(p.id)) || [];
        const entryMatch = entries.some(
          (e) =>
            String(e.invoiceId || '').toLowerCase().includes(q) ||
            String(e.supplierName || '').toLowerCase().includes(q) ||
            formatEntryDateTR(e.date).toLowerCase().includes(q)
        );
        const searchMatch =
          p.name?.toLowerCase().includes(q) ||
          p.code?.toLowerCase().includes(q) ||
          (p.barcode && String(p.barcode).toLowerCase().includes(q)) ||
          (p.category && p.category.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          entryMatch;
        if (!searchMatch) return false;
      }

      if (categoryFilter !== 'ALL' && (p.category || '') !== categoryFilter) {
        return false;
      }

      const active = isProductActive(p);
      if (statusFilter === 'Aktif' && !active) return false;
      if (statusFilter === 'Pasif' && active) return false;

      const stock = getProductStockInWarehouse(p, activeWarehouse);
      if (stockLevelFilter === 'IN_STOCK' && stock <= 0) return false;
      if (stockLevelFilter === 'LOW' && (stock <= 0 || stock >= 10)) return false;
      if (stockLevelFilter === 'OUT' && stock !== 0) return false;

      return true;
    });
  }, [warehouseBaseProducts, productStockEntriesMap, searchTerm, categoryFilter, statusFilter, stockLevelFilter, activeWarehouse]);

  const filteredSummary = useMemo(() => {
    let totalStock = 0;
    let totalSalesValue = 0;
    const byUnit = new Map<string, number>();

    filteredProducts.forEach((p) => {
      const stock = getProductStockInWarehouse(p, activeWarehouse);
      totalStock += stock;
      totalSalesValue += stock * (Number(p.price) || 0);
      const unitLabel = (p.unit || 'Adet').trim() || 'Adet';
      byUnit.set(unitLabel, (byUnit.get(unitLabel) || 0) + stock);
    });

    return {
      uniqueCount: filteredProducts.length,
      totalStock,
      totalSalesValue,
      unitBreakdown: Array.from(byUnit.entries()),
    };
  }, [filteredProducts, activeWarehouse]);

  const filteredTransfers = useMemo(() => {
    const q = transferSearchTerm.trim().toLowerCase();
    if (!q) return transfers || [];
    return (transfers || []).filter((t) =>
      String(t.productName || '').toLowerCase().includes(q) ||
      String(t.sourceWarehouse || '').toLowerCase().includes(q) ||
      String(t.targetWarehouse || '').toLowerCase().includes(q) ||
      String(t.personnelName || '').toLowerCase().includes(q)
    );
  }, [transfers, transferSearchTerm]);

  const filteredTransferTotalQty = useMemo(
    () => filteredTransfers.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0),
    [filteredTransfers]
  );

  const shipmentOrders = useMemo(() => {
    const q = shipmentSearch.trim().toLocaleLowerCase('tr-TR');
    return (store.orders || [])
      .filter((o) => {
        if (shipmentStatusFilter === 'PENDING') return o.status === OrderStatus.PENDING;
        if (shipmentStatusFilter === 'PREPARED') return o.status === OrderStatus.PREPARED;
        if (shipmentStatusFilter === 'SHIPPED') return o.status === OrderStatus.SHIPPED;
        return (
          o.status === OrderStatus.PENDING ||
          o.status === OrderStatus.PREPARED ||
          o.status === OrderStatus.SHIPPED
        );
      })
      .filter((o) => {
        if (!q) return true;
        return (
          String(o.id || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(o.customerName || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(o.cargoTrackingNumber || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(o.cargoProvider || '').toLocaleLowerCase('tr-TR').includes(q)
        );
      })
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [store.orders, shipmentSearch, shipmentStatusFilter]);

  const smartScopedProducts = useMemo(() => {
    const allowedWhNames = new Set((warehouses || []).map((w) => w.name));
    return (products || []).filter((p) => {
      if (smartWarehouseFilter === 'ALL') {
        if (allowedWhNames.size === 0) return true;
        return (
          !p.warehouse ||
          allowedWhNames.has(p.warehouse) ||
          (Array.isArray(p.warehouseStocks) &&
            p.warehouseStocks.some((ws) => allowedWhNames.has(resolveWarehouseDisplayName(ws.warehouseId))))
        );
      }
      return (
        p.warehouse === smartWarehouseFilter ||
        (Array.isArray(p.warehouseStocks) &&
          p.warehouseStocks.some(
            (ws) =>
              ws.warehouseId === smartWarehouseFilter ||
              resolveWarehouseDisplayName(ws.warehouseId) === smartWarehouseFilter
          ))
      );
    });
  }, [products, warehouses, allWarehouses, smartWarehouseFilter]);

  const smartKpis = useMemo(() => {
    const located = smartScopedProducts.filter((p) => {
      const loc = getProductAisleShelf(p, smartWarehouseFilter);
      return Boolean(loc.aisle && loc.shelf);
    });
    const occupiedSet = new Set<string>();
    located.forEach((p) => {
      const loc = getProductAisleShelf(p, smartWarehouseFilter);
      occupiedSet.add(`${loc.aisle}-${loc.shelf}`);
    });
    const criticalCount = smartScopedProducts.filter((p) => {
      const st = getProductStockInWarehouse(p, smartWarehouseFilter);
      const minSt = Number(p.minStock) || 0;
      return st <= 0 || (minSt > 0 && st <= minSt);
    }).length;
    const preparedCount = (store.orders || []).filter((o) => o.status === OrderStatus.PREPARED).length;
    const shippedCount = (store.orders || []).filter((o) => o.status === OrderStatus.SHIPPED).length;
    return {
      totalProducts: smartScopedProducts.length,
      locatedCount: located.length,
      occupiedRacks: occupiedSet.size,
      totalRacks: 20,
      preparedCount,
      shippedCount,
      criticalCount,
    };
  }, [smartScopedProducts, smartWarehouseFilter, store.orders]);

  const barcodeSuggestions = useMemo(() => {
    const q = barcodeScan.trim().toLocaleLowerCase('tr-TR');
    if (q.length < 2) return [];
    return products
      .filter(
        (p) =>
          String(p.barcode || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.code || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.name || '').toLocaleLowerCase('tr-TR').includes(q)
      )
      .slice(0, 6);
  }, [barcodeScan, products]);

  const smartRouteItems = useMemo(() => {
    const activeOrders = (store.orders || []).filter(
      (o) => o.status === OrderStatus.PENDING || o.status === OrderStatus.PREPARED
    );
    const chosen =
      activeOrders.find((o) => o.id === smartRouteOrderId) || activeOrders[0] || null;
    if (!chosen) return { order: null as Order | null, steps: [] as Array<{ productId: string; name: string; qty: number; aisle: string; shelf: string; stock: number }> };

    const aisleOrder: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
    const steps = (chosen.items || []).map((item) => {
      const prd = products.find((p) => p.id === item.productId);
      const loc = prd ? getProductAisleShelf(prd, smartWarehouseFilter) : { aisle: '', shelf: '' };
      return {
        productId: item.productId,
        name: item.productName || prd?.name || item.productId,
        qty: Number(item.quantity) || 1,
        aisle: loc.aisle,
        shelf: loc.shelf,
        stock: prd ? getProductStockInWarehouse(prd, smartWarehouseFilter) : 0,
      };
    });

    // S-tipi koridor optimizasyonu: A(1->5), B(5->1), C(1->5), D(5->1), konumsuzlar sona
    steps.sort((a, b) => {
      const aHas = Boolean(a.aisle && a.shelf);
      const bHas = Boolean(b.aisle && b.shelf);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (!aHas) return a.name.localeCompare(b.name, 'tr');
      const aIdx = aisleOrder[a.aisle] ?? 99;
      const bIdx = aisleOrder[b.aisle] ?? 99;
      if (aIdx !== bIdx) return aIdx - bIdx;
      const aShelf = parseInt(a.shelf, 10) || 0;
      const bShelf = parseInt(b.shelf, 10) || 0;
      return aIdx % 2 === 0 ? aShelf - bShelf : bShelf - aShelf;
    });

    return { order: chosen, steps };
  }, [store.orders, smartRouteOrderId, products, smartWarehouseFilter]);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filteredProducts.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedProducts = itemsPerPage === -1 ? filteredProducts : filteredProducts.slice(startIndex, startIndex + itemsPerPage);

  const pageTotalStock = useMemo(
    () => paginatedProducts.reduce((sum, p) => sum + getProductStockInWarehouse(p, activeWarehouse), 0),
    [paginatedProducts, activeWarehouse]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, activeWarehouse, categoryFilter, stockLevelFilter, statusFilter]);

  const activeWarehouseLabel = activeWarehouse === 'ALL' ? 'Tüm Depolar' : (activeWarehouse || 'Depo');
  const hasActiveProductFilters =
    searchTerm.trim().length > 0 ||
    categoryFilter !== 'ALL' ||
    stockLevelFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const escapeHtml = (val: any): string =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const handleExportWarehouseExcel = () => {
    try {
      if (filteredProducts.length === 0) {
        toast.error('Dışa aktarılacak filtrelenmiş ürün bulunamadı.');
        return;
      }

      const wb = XLSX.utils.book_new();
      const rows = filteredProducts.map((p) => {
        const stock = getProductStockInWarehouse(p, activeWarehouse);
        const unitPrice = Number(p.price) || 0;
        const lineValue = Number((stock * unitPrice).toFixed(2));
        const entries = productStockEntriesMap.get(String(p.id)) || [];
        const entriesSummary =
          entries.length > 0
            ? entries
                .map((e) => `${e.invoiceId} (${formatEntryDateTR(e.date)} · +${e.quantity})`)
                .join(' | ')
            : '-';
        return {
          'Depo': activeWarehouseLabel,
          'Ürün Kodu': p.code || '-',
          'Barkod': p.barcode || '-',
          'Ürün Adı': p.name || '-',
          'Kategori': p.category || '-',
          'Marka': p.brand || '-',
          'Raf / Konum': getProductLocationInWarehouse(p, activeWarehouse),
          'Giriş Faturaları & Tarihler': entriesSummary,
          'Durum': isProductActive(p) ? 'Aktif' : 'Pasif',
          'Birim': p.unit || 'Adet',
          'Mevcut Stok': stock,
          'Birim Fiyat (TL)': unitPrice,
          'Stok Değeri (TL)': lineValue,
        };
      });

      rows.push({
        'Depo': 'TOPLAM',
        'Ürün Kodu': `${filteredSummary.uniqueCount} Çeşit`,
        'Barkod': '',
        'Ürün Adı': 'FİLTRELENEN GENEL TOPLAM',
        'Kategori': '',
        'Marka': '',
        'Raf / Konum': '',
        'Giriş Faturaları & Tarihler': '',
        'Durum': '',
        'Birim': '',
        'Mevcut Stok': filteredSummary.totalStock,
        'Birim Fiyat (TL)': 0,
        'Stok Değeri (TL)': Number(filteredSummary.totalSalesValue.toFixed(2)),
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 18 },
        { wch: 14 },
        { wch: 16 },
        { wch: 32 },
        { wch: 16 },
        { wch: 14 },
        { wch: 12 },
        { wch: 38 },
        { wch: 10 },
        { wch: 10 },
        { wch: 14 },
        { wch: 16 },
        { wch: 18 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'Depo_Stok_Listesi');

      const summarySheet = XLSX.utils.json_to_sheet([
        { Alan: 'Firma', Değer: store.settings?.companyName || '-' },
        { Alan: 'Seçili Depo', Değer: activeWarehouseLabel },
        { Alan: 'Arama Filtresi', Değer: searchTerm.trim() || 'Tümü' },
        { Alan: 'Kategori Filtresi', Değer: categoryFilter === 'ALL' ? 'Tüm Kategoriler' : categoryFilter },
        {
          Alan: 'Stok Durumu Filtresi',
          Değer:
            stockLevelFilter === 'ALL'
              ? 'Tümü'
              : stockLevelFilter === 'IN_STOCK'
              ? 'Stokta Olanlar (>0)'
              : stockLevelFilter === 'LOW'
              ? 'Kritik Stok (<10)'
              : 'Tükenenler (=0)',
        },
        { Alan: 'Ürün Durumu', Değer: statusFilter === 'ALL' ? 'Tümü' : statusFilter },
        { Alan: 'Filtrelenen Ürün Çeşidi', Değer: filteredSummary.uniqueCount },
        { Alan: 'Filtrelenen Toplam Stok Adedi', Değer: filteredSummary.totalStock },
        { Alan: 'Toplam Stok Satış Değeri (TL)', Değer: Number(filteredSummary.totalSalesValue.toFixed(2)) },
        { Alan: 'Rapor Tarihi', Değer: new Date().toLocaleString('tr-TR') },
      ]);
      XLSX.utils.book_append_sheet(wb, summarySheet, 'Rapor_Ozeti');

      const safeWh = activeWarehouseLabel.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_');
      XLSX.writeFile(wb, `Depo_Stok_${safeWh}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`${filteredSummary.uniqueCount} ürün (${filteredSummary.totalStock.toLocaleString('tr-TR')} adet) Excel olarak indirildi.`);
    } catch (err: any) {
      toast.error(`Excel aktarımı başarısız: ${err?.message || 'Bilinmeyen hata'}`);
    }
  };

  const handleExportWarehousePdf = async () => {
    if (filteredProducts.length === 0) {
      toast.error('PDF olarak aktarılacak filtrelenmiş ürün bulunamadı.');
      return;
    }

    setIsExportingPdf(true);
    const loadingToast = toast.loading('Depo stok raporu PDF olarak hazırlanıyor...');

    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const rowsPerPage = 24;
      const totalPdfPages = Math.max(1, Math.ceil(filteredProducts.length / rowsPerPage));
      const companyTitle = store.settings?.companyName || 'Depo Stok Raporu';
      const nowStr = new Date().toLocaleString('tr-TR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

      const activeFilterLabels: string[] = [];
      if (searchTerm.trim()) activeFilterLabels.push(`Arama: "${searchTerm.trim()}"`);
      if (categoryFilter !== 'ALL') activeFilterLabels.push(`Kategori: ${categoryFilter}`);
      if (stockLevelFilter === 'IN_STOCK') activeFilterLabels.push('Stokta (>0)');
      if (stockLevelFilter === 'LOW') activeFilterLabels.push('Kritik (<10)');
      if (stockLevelFilter === 'OUT') activeFilterLabels.push('Tükendi (=0)');
      if (statusFilter !== 'ALL') activeFilterLabels.push(`Durum: ${statusFilter}`);
      const filterLine = activeFilterLabels.length > 0 ? activeFilterLabels.join(' · ') : 'Filtre Yok (Tüm Ürünler)';

      const container = document.createElement('div');
      container.style.position = 'fixed';
      container.style.left = '-10000px';
      container.style.top = '0';
      container.style.width = '794px';
      container.style.backgroundColor = '#ffffff';
      container.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      container.style.color = '#0f172a';
      document.body.appendChild(container);

      try {
        for (let pageIdx = 0; pageIdx < totalPdfPages; pageIdx++) {
          const chunk = filteredProducts.slice(pageIdx * rowsPerPage, (pageIdx + 1) * rowsPerPage);
          const isLastPage = pageIdx === totalPdfPages - 1;

          const rowsHtml = chunk
            .map((p, idx) => {
              const stock = getProductStockInWarehouse(p, activeWarehouse);
              const unit = p.unit || 'Adet';
              const price = Number(p.price) || 0;
              const lineVal = stock * price;
              const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
              const stockColor = stock === 0 ? '#dc2626' : stock < 10 ? '#d97706' : '#047857';
              const entries = productStockEntriesMap.get(String(p.id)) || [];
              const entriesText =
                entries.length > 0
                  ? entries
                      .slice(0, 2)
                      .map((e) => `${e.invoiceId} (${formatEntryDateTR(e.date)})`)
                      .join(', ') + (entries.length > 2 ? ` +${entries.length - 2}` : '')
                  : '-';
              return `
                <tr style="background:${bg}; border-bottom:1px solid #e2e8f0;">
                  <td style="padding:7px 8px; font-size:10px; color:#475569; font-family:monospace;">${escapeHtml(p.code || '-')}</td>
                  <td style="padding:7px 8px; font-size:10px; color:#475569; font-family:monospace;">${escapeHtml(p.barcode || '-')}</td>
                  <td style="padding:7px 8px; font-size:10.5px; font-weight:600; color:#0f172a;">${escapeHtml(p.name || '-')}</td>
                  <td style="padding:7px 8px; font-size:10px; color:#475569;">${escapeHtml(p.category || '-')}</td>
                  <td style="padding:7px 8px; font-size:9.5px; color:#334155; font-family:monospace;">${escapeHtml(entriesText)}</td>
                  <td style="padding:7px 8px; font-size:10px; color:#475569; text-align:center;">${escapeHtml(getProductLocationInWarehouse(p, activeWarehouse))}</td>
                  <td style="padding:7px 8px; font-size:10.5px; font-weight:700; color:${stockColor}; text-align:right;">${stock.toLocaleString('tr-TR')} ${escapeHtml(unit)}</td>
                  <td style="padding:7px 8px; font-size:10px; color:#334155; text-align:right;">${lineVal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</td>
                </tr>
              `;
            })
            .join('');

          const footerSummaryHtml = isLastPage
            ? `
              <div style="margin-top:16px; border:1px solid #cbd5e1; border-radius:8px; background:#f8fafc; padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <div style="font-size:11px; color:#64748b; text-transform:uppercase; font-weight:600;">Filtrelenen Ürün Çeşidi</div>
                  <div style="font-size:16px; font-weight:700; color:#0f172a; margin-top:2px;">${filteredSummary.uniqueCount.toLocaleString('tr-TR')} Ürün</div>
                </div>
                <div style="text-align:center;">
                  <div style="font-size:11px; color:#64748b; text-transform:uppercase; font-weight:600;">Filtrelenen Toplam Stok Adedi</div>
                  <div style="font-size:18px; font-weight:800; color:#047857; margin-top:2px;">${filteredSummary.totalStock.toLocaleString('tr-TR')} Adet</div>
                </div>
                <div style="text-align:right;">
                  <div style="font-size:11px; color:#64748b; text-transform:uppercase; font-weight:600;">Toplam Stok Değeri</div>
                  <div style="font-size:16px; font-weight:700; color:#0f172a; margin-top:2px;">${filteredSummary.totalSalesValue.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺</div>
                </div>
              </div>
            `
            : '';

          container.innerHTML = `
            <div style="padding:28px 30px; min-height:1100px; display:flex; flex-direction:column; justify-content:space-between; box-sizing:border-box;">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #059669; padding-bottom:12px; margin-bottom:14px;">
                  <div>
                    <div style="font-size:18px; font-weight:800; color:#0f172a;">${escapeHtml(companyTitle)}</div>
                    <div style="font-size:13px; font-weight:600; color:#059669; margin-top:2px;">Depo Stok Listesi · ${escapeHtml(activeWarehouseLabel)}</div>
                  </div>
                  <div style="text-align:right; font-size:11px; color:#475569;">
                    <div>Tarih: ${escapeHtml(nowStr)}</div>
                    <div style="margin-top:2px;">Sayfa ${pageIdx + 1} / ${totalPdfPages}</div>
                  </div>
                </div>

                <div style="font-size:11px; color:#475569; background:#f1f5f9; padding:7px 10px; border-radius:6px; margin-bottom:12px;">
                  <strong>Aktif Filtre:</strong> ${escapeHtml(filterLine)}
                </div>

                <table style="width:100%; border-collapse:collapse;">
                  <thead>
                    <tr style="background:#0f172a; color:#ffffff;">
                      <th style="padding:8px; font-size:9.5px; text-align:left; text-transform:uppercase;">Kod</th>
                      <th style="padding:8px; font-size:9.5px; text-align:left; text-transform:uppercase;">Barkod</th>
                      <th style="padding:8px; font-size:9.5px; text-align:left; text-transform:uppercase;">Ürün Adı</th>
                      <th style="padding:8px; font-size:9.5px; text-align:left; text-transform:uppercase;">Kategori</th>
                      <th style="padding:8px; font-size:9.5px; text-align:left; text-transform:uppercase;">Giriş Faturaları</th>
                      <th style="padding:8px; font-size:9.5px; text-align:center; text-transform:uppercase;">Raf</th>
                      <th style="padding:8px; font-size:9.5px; text-align:right; text-transform:uppercase;">Mevcut Stok</th>
                      <th style="padding:8px; font-size:9.5px; text-align:right; text-transform:uppercase;">Stok Değeri</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rowsHtml}
                  </tbody>
                </table>
                ${footerSummaryHtml}
              </div>

              <div style="border-top:1px solid #e2e8f0; padding-top:8px; margin-top:16px; display:flex; justify-content:space-between; font-size:10px; color:#94a3b8;">
                <span>${escapeHtml(companyTitle)} · ${escapeHtml(activeWarehouseLabel)}</span>
                <span>Sayfa ${pageIdx + 1} / ${totalPdfPages}</span>
              </div>
            </div>
          `;

          const canvas = await html2canvas(container, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
          });

          const imgData = canvas.toDataURL('image/jpeg', 0.95);
          const pdfWidth = pdf.internal.pageSize.getWidth();
          const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

          if (pageIdx > 0) pdf.addPage();
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(pdfHeight, pdf.internal.pageSize.getHeight()));
        }
      } finally {
        document.body.removeChild(container);
      }

      const safeWh = activeWarehouseLabel.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_');
      pdf.save(`Depo_Stok_${safeWh}_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.dismiss(loadingToast);
      toast.success('Depo stok raporu PDF olarak indirildi.');
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(`PDF oluşturma hatası: ${err?.message || 'Bilinmeyen hata'}`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportTransfersExcel = () => {
    if (filteredTransfers.length === 0) {
      toast.error('Dışa aktarılacak transfer kaydı bulunamadı.');
      return;
    }
    const wb = XLSX.utils.book_new();
    const rows = filteredTransfers.map((t) => ({
      'Tarih': new Date(t.date).toLocaleString('tr-TR'),
      'Ürün': t.productName,
      'Kaynak Depo': t.sourceWarehouse,
      'Hedef Depo': t.targetWarehouse,
      'Miktar': Number(t.quantity) || 0,
      'İşlemi Yapan': t.personnelName || '-',
    }));
    rows.push({
      'Tarih': 'TOPLAM',
      'Ürün': `${filteredTransfers.length} İşlem`,
      'Kaynak Depo': '',
      'Hedef Depo': '',
      'Miktar': filteredTransferTotalQty,
      'İşlemi Yapan': '',
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Stok_Transferleri');
    XLSX.writeFile(wb, `Depo_Stok_Transferleri_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Stok transferleri Excel olarak indirildi.');
  };

  const handleExportTransfersPdf = async () => {
    if (filteredTransfers.length === 0) {
      toast.error('PDF olarak aktarılacak transfer kaydı bulunamadı.');
      return;
    }
    setIsExportingPdf(true);
    const loadingToast = toast.loading('Stok transferleri PDF hazırlanıyor...');
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const rowsPerPage = 24;
      const totalPdfPages = Math.max(1, Math.ceil(filteredTransfers.length / rowsPerPage));
      const companyTitle = store.settings?.companyName || 'Stok Transfer Raporu';
      const nowStr = new Date().toLocaleString('tr-TR');

      const container = document.createElement('div');
      container.style.position = 'fixed';
      container.style.left = '-10000px';
      container.style.top = '0';
      container.style.width = '794px';
      container.style.backgroundColor = '#ffffff';
      container.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      document.body.appendChild(container);

      try {
        for (let pageIdx = 0; pageIdx < totalPdfPages; pageIdx++) {
          const chunk = filteredTransfers.slice(pageIdx * rowsPerPage, (pageIdx + 1) * rowsPerPage);
          const isLastPage = pageIdx === totalPdfPages - 1;
          const rowsHtml = chunk
            .map((t, idx) => `
              <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'}; border-bottom:1px solid #e2e8f0;">
                <td style="padding:7px 8px; font-size:11px; color:#475569;">${escapeHtml(new Date(t.date).toLocaleString('tr-TR'))}</td>
                <td style="padding:7px 8px; font-size:11px; font-weight:600; color:#0f172a;">${escapeHtml(t.productName)}</td>
                <td style="padding:7px 8px; font-size:11px; color:#b91c1c;">${escapeHtml(t.sourceWarehouse)}</td>
                <td style="padding:7px 8px; font-size:11px; color:#047857;">${escapeHtml(t.targetWarehouse)}</td>
                <td style="padding:7px 8px; font-size:11px; font-weight:700; color:#1d4ed8; text-align:right;">${Number(t.quantity || 0).toLocaleString('tr-TR')}</td>
                <td style="padding:7px 8px; font-size:11px; color:#475569;">${escapeHtml(t.personnelName || '-')}</td>
              </tr>
            `)
            .join('');

          container.innerHTML = `
            <div style="padding:28px 30px; min-height:1100px; display:flex; flex-direction:column; justify-content:space-between; box-sizing:border-box;">
              <div>
                <div style="display:flex; justify-content:space-between; border-bottom:2px solid #2563eb; padding-bottom:12px; margin-bottom:14px;">
                  <div>
                    <div style="font-size:18px; font-weight:800; color:#0f172a;">${escapeHtml(companyTitle)}</div>
                    <div style="font-size:13px; font-weight:600; color:#2563eb; margin-top:2px;">Depo Stok Transferleri Raporu</div>
                  </div>
                  <div style="text-align:right; font-size:11px; color:#475569;">
                    <div>Tarih: ${escapeHtml(nowStr)}</div>
                    <div>Sayfa ${pageIdx + 1} / ${totalPdfPages}</div>
                  </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                  <thead>
                    <tr style="background:#0f172a; color:#ffffff;">
                      <th style="padding:8px; font-size:10px; text-align:left; text-transform:uppercase;">Tarih</th>
                      <th style="padding:8px; font-size:10px; text-align:left; text-transform:uppercase;">Ürün</th>
                      <th style="padding:8px; font-size:10px; text-align:left; text-transform:uppercase;">Kaynak Depo</th>
                      <th style="padding:8px; font-size:10px; text-align:left; text-transform:uppercase;">Hedef Depo</th>
                      <th style="padding:8px; font-size:10px; text-align:right; text-transform:uppercase;">Miktar</th>
                      <th style="padding:8px; font-size:10px; text-align:left; text-transform:uppercase;">İşlemi Yapan</th>
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                </table>
                ${isLastPage ? `
                  <div style="margin-top:16px; border:1px solid #cbd5e1; border-radius:8px; background:#f8fafc; padding:12px 16px; display:flex; justify-content:space-between;">
                    <div style="font-size:12px; font-weight:600; color:#334155;">Toplam Transfer İşlemi: <strong>${filteredTransfers.length}</strong></div>
                    <div style="font-size:13px; font-weight:800; color:#1d4ed8;">Toplam Transfer Miktarı: ${filteredTransferTotalQty.toLocaleString('tr-TR')} Adet</div>
                  </div>
                ` : ''}
              </div>
              <div style="border-top:1px solid #e2e8f0; padding-top:8px; display:flex; justify-content:space-between; font-size:10px; color:#94a3b8;">
                <span>${escapeHtml(companyTitle)}</span>
                <span>Sayfa ${pageIdx + 1} / ${totalPdfPages}</span>
              </div>
            </div>
          `;

          const canvas = await html2canvas(container, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' });
          const imgData = canvas.toDataURL('image/jpeg', 0.95);
          const pdfWidth = pdf.internal.pageSize.getWidth();
          const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
          if (pageIdx > 0) pdf.addPage();
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(pdfHeight, pdf.internal.pageSize.getHeight()));
        }
      } finally {
        document.body.removeChild(container);
      }

      pdf.save(`Depo_Stok_Transferleri_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.dismiss(loadingToast);
      toast.success('Stok transferleri PDF olarak indirildi.');
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(`PDF oluşturma hatası: ${err?.message || 'Bilinmeyen hata'}`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-gray-500">
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>Depo modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold text-gray-800">Depo Yönetimi</h2>
        
        <div className="flex flex-wrap gap-2">
            <button 
              onClick={() => setActiveTab('depolar')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'depolar' ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-gray-600 hover:bg-gray-50'}`}
            >
              Depolar
            </button>
            <button 
              onClick={() => setActiveTab('mal_kabul')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors inline-flex items-center gap-2 ${activeTab === 'mal_kabul' ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-gray-600 hover:bg-gray-50'}`}
            >
              <ClipboardCheck size={16} />
              <span>Mal Kabul</span>
              {pendingInboxCount > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-500 text-white leading-none">
                  {pendingInboxCount}
                </span>
              )}
            </button>
            <button 
              onClick={() => setActiveTab('transferler')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'transferler' ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-gray-600 hover:bg-gray-50'}`}
            >
              Stok Transferleri
            </button>
            <button 
              onClick={() => setActiveTab('akilli_depo')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'akilli_depo' ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-gray-600 hover:bg-gray-50'}`}
            >
              Akıllı Depo
            </button>
            <button 
              onClick={() => setActiveTab('el_terminali')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'el_terminali' ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-gray-600 hover:bg-gray-50'}`}
            >
              El Terminali (WMS)
            </button>
        </div>

        <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openWarehouseManualDespatch}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm text-sm font-medium"
            >
              <Truck size={17} />
              <span>E-İrsaliye Kes</span>
            </button>
            {canCreate && (
              activeTab === 'depolar' ? (
                  <button 
                    onClick={() => {
                      setNewWh({ id: '', name: '', address: '', capacity: 0 });
                      setIsEditing(false);
                      setIsModalOpen(true);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
                  >
                    <Plus size={18} />
                    <span>Yeni Depo Ekle</span>
                  </button>
              ) : (
                  <button 
                    onClick={() => setIsTransferModalOpen(true)}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
                  >
                    <ArrowLeftRight size={18} />
                    <span>Stok Transferi Yap</span>
                  </button>
              )
            )}
        </div>
      </div>

      {activeTab === 'depolar' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {warehouseStats.length > 1 && (
              <div
                onClick={() => setActiveWarehouse('ALL')}
                className={`cursor-pointer rounded-xl p-5 border transition-all duration-200 relative group ${
                  activeWarehouse === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-md transform -translate-y-1'
                    : 'bg-white border-gray-200 hover:border-slate-400 hover:shadow-sm text-gray-700'
                }`}
              >
                <div className="flex justify-between items-start mb-4">
                  <div className={`p-2 rounded-lg ${activeWarehouse === 'ALL' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
                    <Layers size={24} />
                  </div>
                  {activeWarehouse === 'ALL' && <ArrowRight size={20} className="hidden sm:block opacity-80" />}
                </div>
                <h3 className="font-semibold text-lg mb-1">Tüm Depolar</h3>
                <div className={`text-sm flex gap-4 tabular-nums ${activeWarehouse === 'ALL' ? 'text-slate-300' : 'text-gray-500'}`}>
                  <div><span className="font-medium">{warehouses.length}</span> Depo</div>
                  <div>
                    <span className="font-medium">
                      {warehouseStats.reduce((s, w) => s + w.totalStock, 0).toLocaleString('tr-TR')}
                    </span>{' '}
                    Adet
                  </div>
                </div>
              </div>
            )}
            {warehouseStats.map((stat) => (
          <div 
            key={stat.name}
            onClick={() => setActiveWarehouse(stat.name)}
            className={`cursor-pointer rounded-xl p-5 border transition-all duration-200 relative group ${
              activeWarehouse === stat.name 
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-md transform -translate-y-1' 
                : 'bg-white border-gray-200 hover:border-emerald-300 hover:shadow-sm text-gray-700'
            }`}
          >
            <div className="flex justify-between items-start mb-4">
              <div className={`p-2 rounded-lg ${activeWarehouse === stat.name ? 'bg-emerald-500/50 text-white' : 'bg-emerald-100 text-emerald-600'}`}>
                <WarehouseIcon size={24} />
              </div>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <button 
                    onClick={(e) => openEditModal(stat.name, e)}
                    className={`p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity ${activeWarehouse === stat.name ? 'hover:bg-emerald-500 text-emerald-100 hover:text-white' : 'hover:bg-gray-100 text-gray-400 hover:text-blue-600'}`}
                    title="Düzenle"
                  >
                    <Edit2 size={16} />
                  </button>
                )}
                {canDelete && (
                  <button 
                    onClick={(e) => handleDeleteWarehouse(stat.name, e)}
                    className={`p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity ${activeWarehouse === stat.name ? 'hover:bg-emerald-500 text-emerald-100 hover:text-white' : 'hover:bg-gray-100 text-gray-400 hover:text-red-600'}`}
                    title="Sil"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                {activeWarehouse === stat.name && <ArrowRight size={20} className="hidden sm:block opacity-80" />}
              </div>
            </div>
            <h3 className="font-semibold text-lg mb-1">{stat.name}</h3>
            <div className={`text-sm flex gap-4 tabular-nums ${activeWarehouse === stat.name ? 'text-emerald-100' : 'text-gray-500'}`}>
               <div><span className="font-medium">{stat.uniqueItems}</span> Çeşit</div>
               <div><span className="font-medium">{stat.totalStock.toLocaleString('tr-TR')}</span> Adet</div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mt-6">
        <div className="p-4 border-b border-gray-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
              <Box className="text-emerald-600" size={20} />
              <span>{activeWarehouseLabel} Ürünleri</span>
              <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md tabular-nums">
                {filteredSummary.uniqueCount} ürün
              </span>
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {selectedWarehouseProductIds.length > 0 && (
                <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
                  <button
                    type="button"
                    onClick={openSelectedWarehouseProductsDespatch}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Truck size={14} />
                    <span>Seçilenlerden E-İrsaliye Kes ({selectedWarehouseProductIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedWarehouseProductIds([])}
                    className="px-1.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    title="Seçimi Temizle"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={handleExportWarehouseExcel}
                disabled={filteredProducts.length === 0}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <FileSpreadsheet size={15} />
                <span>Excel İndir</span>
              </button>
              <button
                type="button"
                onClick={handleExportWarehousePdf}
                disabled={isExportingPdf || filteredProducts.length === 0}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <FileText size={15} />
                <span>{isExportingPdf ? 'PDF Hazırlanıyor...' : 'PDF İndir'}</span>
              </button>
            </div>
          </div>

          {/* Filtre Satırı */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-1">
            <div className="relative lg:col-span-4">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
              <input 
                type="text" 
                placeholder="Depoda ara (isim, kod, barkod, fatura no, tedarikçi)..." 
                className="w-full pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label="Aramayı temizle"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="lg:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              >
                <option value="ALL">Tüm Kategoriler</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={stockLevelFilter}
                onChange={(e) => setStockLevelFilter(e.target.value as 'ALL' | 'IN_STOCK' | 'LOW' | 'OUT')}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              >
                <option value="ALL">Tüm Stoklar</option>
                <option value="IN_STOCK">Stokta Olan (&gt;0)</option>
                <option value="LOW">Kritik Stok (1-9)</option>
                <option value="OUT">Tükenen (=0)</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Aktif' | 'Pasif')}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              >
                <option value="ALL">Durum: Tümü</option>
                <option value="Aktif">Sadece Aktif</option>
                <option value="Pasif">Sadece Pasif</option>
              </select>
            </div>

            <div className="lg:col-span-1 flex items-center justify-end">
              {hasActiveProductFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setCategoryFilter('ALL');
                    setStockLevelFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="w-full px-2.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1"
                  title="Filtreleri Temizle"
                >
                  <Filter size={13} />
                  <span>Sıfırla</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 text-gray-600 font-medium text-sm border-b border-gray-200">
              <tr>
                <th className="px-4 py-3.5 text-center w-10">
                  <input
                    type="checkbox"
                    checked={
                      paginatedProducts.length > 0 &&
                      paginatedProducts.every((p) => selectedWarehouseProductIds.includes(String(p.id)))
                    }
                    onChange={(e) => {
                      const pageIds = paginatedProducts.map((p) => String(p.id));
                      if (e.target.checked) {
                        setSelectedWarehouseProductIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                      } else {
                        const pageSet = new Set(pageIds);
                        setSelectedWarehouseProductIds((prev) => prev.filter((id) => !pageSet.has(id)));
                      }
                    }}
                    disabled={paginatedProducts.length === 0}
                    aria-label="Sayfadaki tüm ürünleri seç"
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </th>
                <th className="px-6 py-3.5">Ürün Kodu</th>
                <th className="px-6 py-3.5">Barkod</th>
                <th className="px-6 py-3.5">Ürün Adı</th>
                <th className="px-6 py-3.5">Kategori</th>
                <th className="px-6 py-3.5">Raf</th>
                <th className="px-6 py-3.5">Giriş Faturaları &amp; Tarihler</th>
                <th className="px-6 py-3.5 text-right">Mevcut Stok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {paginatedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-gray-500">
                      Seçili filtrelere uygun ürün bulunamadı.
                    </td>
                  </tr>
              ) : (
                paginatedProducts.map((product) => {
                  const stock = getProductStockInWarehouse(product, activeWarehouse);
                  const unit = product.unit || 'adet';
                  const isProdSelected = selectedWarehouseProductIds.includes(String(product.id));
                  const stockEntries = productStockEntriesMap.get(String(product.id)) || [];
                  return (
                    <tr key={product.id} className={`transition-colors ${isProdSelected ? 'bg-indigo-50/40' : 'hover:bg-gray-50'}`}>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isProdSelected}
                          onChange={() =>
                            setSelectedWarehouseProductIds((prev) =>
                              prev.includes(String(product.id))
                                ? prev.filter((id) => id !== String(product.id))
                                : [...prev, String(product.id)]
                            )
                          }
                          aria-label={`${product.name} seç`}
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-6 py-3.5 text-sm font-medium text-gray-500 font-mono">
                        {product.code}
                      </td>
                      <td className="px-6 py-3.5 text-sm text-gray-600 font-mono">
                        {product.barcode || '-'}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-gray-800">
                        <span>{product.name}</span>
                        {!isProductActive(product) && (
                          <span className="ml-2 px-1.5 py-0.5 text-[10px] font-semibold bg-gray-100 text-gray-500 rounded">
                            Pasif
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-sm">
                        <span className="px-2.5 py-1 bg-gray-100 text-gray-600 rounded-md text-xs font-medium">
                          {product.category || '-'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-gray-500 font-mono">
                        {getProductLocationInWarehouse(product, activeWarehouse)}
                      </td>
                      <td className="px-6 py-3.5 text-xs">
                        {stockEntries.length === 0 ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setStockEntryDetailProduct(product)}
                            className="text-left group inline-flex flex-col gap-1 hover:opacity-90 transition-opacity"
                            title="Tüm fatura giriş geçmişini görüntüle"
                          >
                            {stockEntries.slice(0, 2).map((entry) => (
                              <div
                                key={entry.id}
                                className="inline-flex items-center flex-wrap gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 group-hover:bg-emerald-100 transition-colors"
                              >
                                <Receipt size={11} className="text-emerald-600 shrink-0" />
                                <span className="font-mono font-semibold text-[11px]">{entry.invoiceId}</span>
                                <span className="text-emerald-700/80 text-[10px]">· {formatEntryDateTR(entry.date)}</span>
                                <span className="font-semibold text-[10px] text-emerald-700">
                                  (+{Number(entry.quantity || 0).toLocaleString('tr-TR')})
                                </span>
                              </div>
                            ))}
                            {stockEntries.length > 2 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 group-hover:underline">
                                <History size={11} />
                                +{stockEntries.length - 2} fatura girişi daha (Detay)
                              </span>
                            )}
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right tabular-nums">
                        <div className="inline-flex items-center gap-1.5">
                          {stock === 0 ? (
                            <span className="text-red-600 font-semibold">0</span>
                          ) : stock < 10 ? (
                            <span className="text-orange-600 font-semibold">{stock.toLocaleString('tr-TR')}</span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">{stock.toLocaleString('tr-TR')}</span>
                          )}
                          <span className="text-gray-400 text-xs">{unit}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredProducts.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 text-sm font-semibold text-slate-800">
                  <td colSpan={6} className="px-6 py-3">
                    <span>
                      {hasActiveProductFilters ? 'Filtrelenen Toplam' : `${activeWarehouseLabel} Toplamı`} ({filteredSummary.uniqueCount.toLocaleString('tr-TR')} ürün çeşidi)
                    </span>
                    {totalPages > 1 && (
                      <span className="ml-3 text-xs font-normal text-slate-500 tabular-nums">
                        (Bu sayfada: {pageTotalStock.toLocaleString('tr-TR')} adet)
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right text-xs font-medium text-slate-500 whitespace-nowrap">
                    Toplam Stok:
                  </td>
                  <td className="px-6 py-3 text-right text-base font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {filteredSummary.totalStock.toLocaleString('tr-TR')} adet
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <Pagination 
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        itemsPerPage={itemsPerPage}
        onItemsPerPageChange={setItemsPerPage}
        totalItems={filteredProducts.length}
      />

      {/* Sayfa Altı Filtreye Göre Stok Adet Toplamı Özeti */}
      <div className="bg-slate-900 text-white rounded-xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Seçili Depo
            </div>
            <div className="text-sm font-bold text-white mt-0.5">{activeWarehouseLabel}</div>
          </div>
          <div className="h-8 w-px bg-slate-700 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Filtrelenen Ürün Çeşidi
            </div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {filteredSummary.uniqueCount.toLocaleString('tr-TR')} Çeşit
            </div>
          </div>
          <div className="h-8 w-px bg-slate-700 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">
              Filtrelenen Toplam Stok Adedi
            </div>
            <div className="text-2xl font-extrabold text-emerald-400 tabular-nums mt-0.5">
              {filteredSummary.totalStock.toLocaleString('tr-TR')} Adet
            </div>
            {filteredSummary.unitBreakdown.length > 1 && (
              <div className="text-[11px] text-slate-300 tabular-nums mt-0.5">
                {filteredSummary.unitBreakdown
                  .map(([unit, qty]) => `${qty.toLocaleString('tr-TR')} ${unit}`)
                  .join(' · ')}
              </div>
            )}
          </div>
        </div>

        <div className="md:text-right border-t md:border-t-0 border-slate-700 pt-3 md:pt-0">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Filtrelenen Toplam Stok Değeri
          </div>
          <div className="text-lg font-bold text-white tabular-nums mt-0.5">
            {filteredSummary.totalSalesValue.toLocaleString('tr-TR', {
              style: 'currency',
              currency: 'TRY',
            })}
          </div>
        </div>
      </div>
      </>
      ) : activeTab === 'mal_kabul' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <span>Toplam Gelen İrsaliye</span>
                <Truck size={16} className="text-slate-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{inboxDespatches.length}</div>
              <div className="text-xs text-slate-500 mt-1">Son çekilen tüm gelen e-irsaliyeler</div>
            </div>
            <div className="bg-white rounded-xl border border-amber-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-700 uppercase tracking-wider">
                <span>Mal Kabul Bekleyen</span>
                <Clock size={16} className="text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">{pendingInboxCount}</div>
              <div className="text-xs text-amber-600 mt-1">Depo sayımı ve onayı bekleyenler</div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 uppercase tracking-wider">
                <span>Depo Onaylı / Kısmi</span>
                <CheckCircle2 size={16} className="text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">{approvedInboxCount}</div>
              <div className="text-xs text-emerald-600 mt-1">Stok girişi tamamlanan irsaliyeler</div>
            </div>
            <div className="bg-white rounded-xl border border-rose-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-700 uppercase tracking-wider">
                <span>Depo Reddedilen</span>
                <XCircle size={16} className="text-rose-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">{rejectedInboxCount}</div>
              <div className="text-xs text-rose-600 mt-1">Mal kabulü reddedilen irsaliyeler</div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="p-4 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                  <ClipboardCheck size={20} className="text-emerald-600" />
                  Gelen E-İrsaliye Depo Mal Kabul
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Tedarikçilerden gelen e-irsaliyeleri fiziksel olarak kontrol edin, hedef depoya stok girişi yapın ve opsiyonel olarak GİB irsaliye yanıtı gönderin.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncInboxDespatches}
                disabled={isSyncingInboxDespatches}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 self-start lg:self-auto"
              >
                <RefreshCw size={14} className={isSyncingInboxDespatches ? 'animate-spin' : ''} />
                <span>{isSyncingInboxDespatches ? 'Portaldan Çekiliyor...' : 'Gelen İrsaliyeleri Çek'}</span>
              </button>
            </div>

            <div className="p-4 bg-gray-50/70 border-b border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={malKabulSearch}
                  onChange={(e) => setMalKabulSearch(e.target.value)}
                  placeholder="İrsaliye no, tedarikçi, VKN veya ürün ara..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'pending', label: `Bekleyenler (${pendingInboxCount})` },
                  { key: 'approved', label: `Onaylananlar (${approvedInboxCount})` },
                  { key: 'rejected', label: `Reddedilenler (${rejectedInboxCount})` },
                  { key: 'all', label: `Tümü (${inboxDespatches.length})` },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setMalKabulFilter(opt.key as 'pending' | 'approved' | 'rejected' | 'all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      malKabulFilter === opt.key
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">İrsaliye No / Tarih</th>
                    <th className="py-3 px-4 text-left font-semibold">Gönderici / Tedarikçi</th>
                    <th className="py-3 px-4 text-right font-semibold">Kalem / Miktar</th>
                    <th className="py-3 px-4 text-left font-semibold">GİB Durumu</th>
                    <th className="py-3 px-4 text-left font-semibold">Depo Mal Kabul</th>
                    <th className="py-3 px-4 text-right font-semibold">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredInboxDespatches.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 px-4 text-center text-gray-500">
                        <div className="flex flex-col items-center gap-2">
                          <ClipboardCheck size={32} className="text-gray-300" />
                          <div className="font-medium text-gray-700">
                            {inboxDespatches.length === 0
                              ? 'Henüz gelen e-irsaliye bulunmuyor.'
                              : 'Seçili filtreye uygun gelen e-irsaliye bulunamadı.'}
                          </div>
                          {inboxDespatches.length === 0 && (
                            <div className="text-xs text-gray-500">
                              Yukarıdaki "Gelen İrsaliyeleri Çek" butonuyla entegratör portalından gelen irsaliyeleri getirebilirsiniz.
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredInboxDespatches.map((d) => {
                      const receiptStatus = d.warehouseReceiptStatus || 'Bekliyor';
                      const isPending = receiptStatus === 'Bekliyor';
                      const itemCount = (d.items || []).length;
                      const totalQty =
                        Number(d.totalQuantity) ||
                        (d.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
                      const formattedDate = d.date
                        ? (() => {
                            const dt = new Date(d.date);
                            return isNaN(dt.getTime()) ? String(d.date).slice(0, 10) : dt.toLocaleDateString('tr-TR');
                          })()
                        : '-';
                      return (
                        <tr key={d.uuid || d.id} className="hover:bg-gray-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-gray-900 text-xs">{d.id}</div>
                            <div className="text-xs text-gray-500 mt-0.5">{formattedDate}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-gray-800">{d.customerName || 'Gönderici Firma'}</div>
                            {d.customerTaxNumber && (
                              <div className="text-xs text-gray-500 font-mono">VKN/TCKN: {d.customerTaxNumber}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums text-xs">
                            <div className="font-semibold text-gray-800">
                              {itemCount > 0 ? `${itemCount} kalem` : 'XML bekleniyor'}
                            </div>
                            {totalQty > 0 && <div className="text-gray-500">Top. {totalQty}</div>}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700">
                              {d.responseCode || d.status || 'Alındı'}
                            </span>
                            {d.gibStatusDescription && (
                              <div className="text-[11px] text-gray-500 mt-0.5 max-w-[180px] truncate" title={d.gibStatusDescription}>
                                {d.gibStatusDescription}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {receiptStatus === 'Onaylandı' ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-700">
                                  <CheckCircle2 size={12} /> Depo Onaylı
                                </span>
                                <div className="text-[11px] text-gray-500">
                                  {d.warehouseReceiptWarehouse || '-'}
                                  {d.warehouseReceiptBy ? ` · ${d.warehouseReceiptBy}` : ''}
                                </div>
                              </div>
                            ) : receiptStatus === 'Kısmi Onay' ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-sky-100 text-sky-700">
                                  <CheckCircle2 size={12} /> Kısmi Onaylı
                                </span>
                                <div className="text-[11px] text-gray-500">
                                  {d.warehouseReceiptWarehouse || '-'}
                                  {d.warehouseReceiptBy ? ` · ${d.warehouseReceiptBy}` : ''}
                                </div>
                              </div>
                            ) : receiptStatus === 'Reddedildi' ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-rose-100 text-rose-700">
                                  <XCircle size={12} /> Depo Reddetti
                                </span>
                                {d.warehouseReceiptNote && (
                                  <div className="text-[11px] text-rose-600 max-w-[200px] truncate" title={d.warehouseReceiptNote}>
                                    {d.warehouseReceiptNote}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-800">
                                <Clock size={12} /> Mal Kabul Bekliyor
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setReceiptModalDespatch(d)}
                              disabled={isPending && !canEdit && !canCreate}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                                isPending
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                                  : 'bg-white border border-gray-300 hover:bg-gray-50 text-gray-700'
                              }`}
                            >
                              <ClipboardCheck size={14} />
                              <span>{isPending ? 'Mal Kabul Onayla' : 'Kabul Detayı'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'transferler' ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-bold text-lg text-gray-800">Geçmiş Stok Transferleri & Depo Çıkış Fişleri</h3>
            <div className="flex flex-wrap items-center gap-2">
              {selectedTransferIds.length > 0 && (
                <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
                  <button
                    type="button"
                    onClick={openBulkTransferDespatch}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Truck size={14} />
                    <span>Seçilenlere Toplu E-İrsaliye Kes ({selectedTransferIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTransferIds([])}
                    className="px-1.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    title="Seçimi Temizle"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                <input
                  type="text"
                  value={transferSearchTerm}
                  onChange={(e) => setTransferSearchTerm(e.target.value)}
                  placeholder="Ürün, depo veya personel ara..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={handleExportTransfersExcel}
                disabled={filteredTransfers.length === 0}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileSpreadsheet size={14} />
                <span>Excel İndir</span>
              </button>
              <button
                type="button"
                onClick={handleExportTransfersPdf}
                disabled={isExportingPdf || filteredTransfers.length === 0}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileText size={14} />
                <span>{isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 text-gray-600 font-medium text-sm border-b border-gray-200">
                <tr>
                  <th className="px-4 py-4 text-center w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredTransfers.length > 0 &&
                        filteredTransfers.every((t) => selectedTransferIds.includes(String(t.id)))
                      }
                      onChange={(e) => {
                        const visibleIds = filteredTransfers.map((t) => String(t.id));
                        if (e.target.checked) {
                          setSelectedTransferIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                        } else {
                          const visSet = new Set(visibleIds);
                          setSelectedTransferIds((prev) => prev.filter((id) => !visSet.has(id)));
                        }
                      }}
                      disabled={filteredTransfers.length === 0}
                      aria-label="Tüm transfer fişlerini seç"
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-6 py-4">Tarih</th>
                  <th className="px-6 py-4">Ürün</th>
                  <th className="px-6 py-4">Kaynak Depo</th>
                  <th className="px-6 py-4">Hedef Depo</th>
                  <th className="px-6 py-4 text-right">Miktar</th>
                  <th className="px-6 py-4">İşlemi Yapan</th>
                  <th className="px-6 py-4 text-right">E-İrsaliye</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTransfers.length === 0 ? (
                   <tr>
                     <td colSpan={8} className="px-6 py-8 text-center text-gray-500">
                       Kayıtlı transfer işlemi bulunmamaktadır.
                     </td>
                   </tr>
                ) : (
                  filteredTransfers.map(t => {
                    const existingTrfDespatch = findEDespatchByRef(`TRF-${t.id}`);
                    const isTrfChecked = selectedTransferIds.includes(String(t.id));
                    return (
                    <tr key={t.id} className={`transition-colors ${isTrfChecked ? 'bg-indigo-50/40' : 'hover:bg-gray-50'}`}>
                      <td className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={isTrfChecked}
                          onChange={() =>
                            setSelectedTransferIds((prev) =>
                              prev.includes(String(t.id))
                                ? prev.filter((id) => id !== String(t.id))
                                : [...prev, String(t.id)]
                            )
                          }
                          aria-label={`Transfer ${t.id} seç`}
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap tabular-nums">
                         {new Date(t.date).toLocaleString('tr-TR')}
                      </td>
                      <td className="px-6 py-4 font-medium text-gray-800">
                         {t.productName}
                      </td>
                      <td className="px-6 py-4">
                         <span className="px-2 py-1 bg-red-50 text-red-700 text-xs rounded-md font-medium">{t.sourceWarehouse}</span>
                      </td>
                      <td className="px-6 py-4">
                         <span className="px-2 py-1 bg-emerald-50 text-emerald-700 text-xs rounded-md font-medium">{t.targetWarehouse}</span>
                      </td>
                      <td className="px-6 py-4 font-bold text-blue-600 text-right tabular-nums">
                         {Number(t.quantity || 0).toLocaleString('tr-TR')}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                         {t.personnelName}
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        {existingTrfDespatch ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Truck size={12} />
                            {existingTrfDespatch.id}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openTransferDespatch(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                          >
                            <Truck size={13} />
                            E-İrsaliye Kes
                          </button>
                        )}
                      </td>
                    </tr>
                  );})
                )}
              </tbody>
              {filteredTransfers.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 border-t-2 border-slate-200 text-sm font-semibold text-slate-800">
                    <td colSpan={5} className="px-6 py-3">
                      Toplam Transfer İşlemi: {filteredTransfers.length.toLocaleString('tr-TR')} kayıt
                    </td>
                    <td className="px-6 py-3 text-right font-bold text-blue-700 tabular-nums">
                      {filteredTransferTotalQty.toLocaleString('tr-TR')} adet
                    </td>
                    <td colSpan={2} className="px-6 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ) : activeTab === 'akilli_depo' ? (
        <div className="space-y-5 animate-fade-in">
          {/* Compact KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Konumlandırılmış Ürün</span>
                <MapPin size={15} className="text-emerald-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">{smartKpis.locatedCount}</span>
                <span className="text-xs text-slate-500 tabular-nums">/ {smartKpis.totalProducts} ürün</span>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Dolu Raf Hücresi</span>
                <Layers size={15} className="text-blue-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">{smartKpis.occupiedRacks}</span>
                <span className="text-xs text-slate-500 tabular-nums">/ {smartKpis.totalRacks} raf</span>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Sevkiyat Hazır / Kargoda</span>
                <Truck size={15} className="text-indigo-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">{smartKpis.preparedCount}</span>
                <span className="text-xs text-slate-500 tabular-nums">hazır · {smartKpis.shippedCount} kargoda</span>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Kritik / Tükenen Stok</span>
                <AlertTriangle size={15} className="text-amber-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">{smartKpis.criticalCount}</span>
                <span className="text-xs text-slate-500">ürün dikkat bekliyor</span>
              </div>
            </div>
          </div>

          {/* Smart Warehouse Sub Nav & Warehouse Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
            <div className="flex overflow-x-auto hide-scrollbar">
              <button
                type="button"
                onClick={() => setSmartWarehouseView('barkod')}
                className={`pb-3.5 px-5 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'barkod' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                <div className="flex items-center gap-2">
                  <ScanBarcode size={17} />
                  Barkod İşlemleri
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSmartWarehouseView('sevkiyat')}
                className={`pb-3.5 px-5 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'sevkiyat' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                <div className="flex items-center gap-2">
                  <Truck size={17} />
                  Sevkiyat Yönetimi
                  {smartKpis.preparedCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-700 tabular-nums">
                      {smartKpis.preparedCount}
                    </span>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSmartWarehouseView('yerlesim')}
                className={`pb-3.5 px-5 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'yerlesim' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                <div className="flex items-center gap-2">
                  <MapPin size={17} />
                  Raf ve Yerleşim
                </div>
              </button>
            </div>

            <div className="pb-2.5 flex items-center gap-2">
              <WarehouseIcon size={15} className="text-slate-400" />
              <select
                value={smartWarehouseFilter}
                onChange={(e) => {
                  setSmartWarehouseFilter(e.target.value);
                  if (e.target.value !== 'ALL') {
                    setQuickStockWarehouse(e.target.value);
                  }
                }}
                aria-label="Akıllı depo filtresi"
                className="text-xs font-medium bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 focus:outline-none focus:border-emerald-500"
              >
                <option value="ALL">Tüm Depolar</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.name}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {smartWarehouseView === 'barkod' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Sol: Barkod Okutma ve Son Okutulanlar */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-slate-900 flex items-center gap-2 text-base">
                      <ScanBarcode className="text-emerald-600" size={19} />
                      Barkod / Ürün Sorgula
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsSmartBarcodeScanning(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                    >
                      <Camera size={14} />
                      Kamera
                    </button>
                  </div>

                  <form onSubmit={handleBarcodeScan} className="flex gap-2">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Barkod, ürün kodu, seri no veya ad..."
                      value={barcodeScan}
                      onChange={(e) => setBarcodeScan(e.target.value)}
                      className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 font-mono text-sm outline-none"
                    />
                    <button
                      type="submit"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg font-semibold text-sm transition-colors"
                    >
                      Bul
                    </button>
                  </form>

                  {/* Canlı eşleşme önerileri */}
                  {barcodeSuggestions.length > 0 && (
                    <div className="mt-2 border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white overflow-hidden">
                      {barcodeSuggestions.map((p) => {
                        const loc = getProductAisleShelf(p, smartWarehouseFilter);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              selectScannedProduct(p);
                              setBarcodeScan('');
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-800 truncate">{p.name}</div>
                              <div className="text-xs text-slate-500 font-mono truncate">
                                {p.barcode || p.code || '-'}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-semibold text-slate-900 tabular-nums">
                                {getProductStockInWarehouse(p, smartWarehouseFilter)} {p.unit || 'Adet'}
                              </div>
                              {loc.aisle && loc.shelf && (
                                <div className="text-[11px] text-emerald-700 font-mono">{loc.aisle}-{loc.shelf}</div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                    USB/Bluetooth el okuyucu ile barkod okuttuğunuzda ürün otomatik açılır; kamera butonuyla mobil cihazdan tarama yapabilirsiniz.
                  </p>
                </div>

                {/* Son Okutulanlar */}
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                      <History size={15} className="text-slate-400" />
                      Son Okutulan Ürünler
                    </h4>
                    {recentScannedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRecentScannedIds([])}
                        className="text-xs text-slate-400 hover:text-slate-600"
                      >
                        Temizle
                      </button>
                    )}
                  </div>
                  {recentScannedIds.length === 0 ? (
                    <div className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                      Bu oturumda okutulan ürünler burada listelenir.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {recentScannedIds
                        .map((id) => products.find((p) => p.id === id))
                        .filter((p): p is Product => Boolean(p))
                        .map((item) => {
                          const loc = getProductAisleShelf(item, smartWarehouseFilter);
                          const isSelected = scannedProduct?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectScannedProduct(item)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-colors ${
                                isSelected
                                  ? 'bg-emerald-50 border-emerald-300'
                                  : 'bg-slate-50/70 border-slate-100 hover:border-slate-300'
                              }`}
                            >
                              <div className="min-w-0 pr-2">
                                <div className="text-sm font-medium text-slate-800 truncate">{item.name}</div>
                                <div className="text-xs text-slate-500 font-mono">{item.barcode || item.code || '-'}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {loc.aisle && loc.shelf && (
                                  <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 rounded text-slate-700">
                                    {loc.aisle}-{loc.shelf}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-900 tabular-nums">
                                  {getProductStockInWarehouse(item, smartWarehouseFilter)} {item.unit || 'Adet'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>

              {/* Sağ: Ürün Detayı + Hızlı Stok Hareketi + Hızlı Raf Atama */}
              <div className="lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200">
                {scannedProduct ? (() => {
                  const scannedLoc = getProductAisleShelf(scannedProduct, smartWarehouseFilter);
                  const totalStockNum = getProductStockInWarehouse(scannedProduct, 'ALL');
                  const minStockNum = Number(scannedProduct.minStock) || 0;
                  const isLow = totalStockNum <= 0 || (minStockNum > 0 && totalStockNum <= minStockNum);
                  return (
                    <div className="space-y-5">
                      {/* Üst Başlık */}
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-slate-900 text-lg">{scannedProduct.name}</h3>
                            {!isProductActive(scannedProduct) && (
                              <span className="px-2 py-0.5 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded">
                                Pasif
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="font-mono text-slate-700">
                              Barkod: <strong className="text-emerald-700">{scannedProduct.barcode || scannedProduct.code || '-'}</strong>
                            </span>
                            {scannedProduct.category && <span>Kategori: {scannedProduct.category}</span>}
                            <span className="font-mono tabular-nums">
                              Satış: {Number(scannedProduct.price || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {scannedProduct.currency || 'TRY'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setBarcodePrintItems([{ product: scannedProduct, quantity: 1 }])
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition-colors"
                          >
                            <Printer size={14} />
                            Etiket Yazdır
                          </button>
                        </div>
                      </div>

                      {/* Özet Satırı */}
                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                          <div className="text-[11px] font-medium text-slate-500">Toplam Stok</div>
                          <div className={`mt-1 text-lg font-bold tabular-nums ${isLow ? 'text-rose-600' : 'text-slate-900'}`}>
                            {totalStockNum} <span className="text-xs font-medium text-slate-500">{scannedProduct.unit || 'Adet'}</span>
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                          <div className="text-[11px] font-medium text-slate-500">Raf Konumu</div>
                          <div className="mt-1 text-lg font-bold font-mono text-emerald-700">
                            {scannedLoc.aisle && scannedLoc.shelf ? `${scannedLoc.aisle}-${scannedLoc.shelf}` : 'Atanmadı'}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                          <div className="text-[11px] font-medium text-slate-500">Kritik Eşik</div>
                          <div className="mt-1 text-lg font-bold tabular-nums text-slate-800">
                            {minStockNum} <span className="text-xs font-medium text-slate-500">{scannedProduct.unit || 'Adet'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Depo Dağılımı */}
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Depo Bazlı Stok & Konum</h4>
                        {scannedProduct.warehouseStocks && scannedProduct.warehouseStocks.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {scannedProduct.warehouseStocks.map((ws, i) => (
                              <div key={`${ws.warehouseId}-${i}`} className="flex justify-between items-center bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200/80">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800 truncate">
                                    <WarehouseIcon size={14} className="text-slate-400 shrink-0" />
                                    <span className="truncate">{resolveWarehouseDisplayName(ws.warehouseId)}</span>
                                  </div>
                                  {(ws.aisle || ws.shelf) && (
                                    <div className="text-[11px] text-emerald-700 font-mono mt-0.5">
                                      Raf: {[ws.aisle, ws.shelf].filter(Boolean).join('-')}
                                    </div>
                                  )}
                                </div>
                                <span className="font-bold text-slate-900 bg-white border border-slate-200 px-2.5 py-0.5 rounded text-sm tabular-nums">
                                  {Number(ws.stock) || 0}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="flex justify-between items-center bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200/80">
                            <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                              <WarehouseIcon size={14} className="text-slate-400" />
                              <span>{resolveWarehouseDisplayName(scannedProduct.warehouse)}</span>
                            </div>
                            <span className="font-bold text-slate-900 bg-white border border-slate-200 px-2.5 py-0.5 rounded text-sm tabular-nums">
                              {Number(scannedProduct.stock) || 0}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Hızlı Stok Giriş/Çıkış & Hızlı Raf Atama (Veritabanına Doğrudan Yazar) */}
                      {canEdit && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
                            <div className="text-xs font-semibold text-slate-800">Hızlı Stok Giriş / Çıkış</div>
                            <select
                              value={quickStockWarehouse}
                              onChange={(e) => setQuickStockWarehouse(e.target.value)}
                              className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-700"
                            >
                              {warehouses.map((w) => (
                                <option key={w.id} value={w.name}>{w.name}</option>
                              ))}
                              {warehouses.length === 0 && <option value="Ana Depo">Ana Depo</option>}
                            </select>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min="1"
                                step="any"
                                value={quickStockQty}
                                onChange={(e) => setQuickStockQty(e.target.value)}
                                className="w-20 px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-center"
                              />
                              <button
                                type="button"
                                disabled={isSavingSmartOp}
                                onClick={() => handleQuickStockAdjust('in')}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors"
                              >
                                <Plus size={14} /> Giriş
                              </button>
                              <button
                                type="button"
                                disabled={isSavingSmartOp}
                                onClick={() => handleQuickStockAdjust('out')}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors"
                              >
                                <Minus size={14} /> Çıkış
                              </button>
                            </div>
                          </div>

                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
                            <div className="text-xs font-semibold text-slate-800">Hızlı Raf Konumu Ata</div>
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={quickLocAisle}
                                onChange={(e) => setQuickLocAisle(e.target.value)}
                                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-700"
                              >
                                {['A', 'B', 'C', 'D'].map((a) => (
                                  <option key={a} value={a}>Koridor {a}</option>
                                ))}
                              </select>
                              <select
                                value={quickLocShelf}
                                onChange={(e) => setQuickLocShelf(e.target.value)}
                                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-700"
                              >
                                {[1, 2, 3, 4, 5].map((r) => (
                                  <option key={r} value={String(r)}>Raf {r}</option>
                                ))}
                              </select>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSavingSmartOp}
                                onClick={() =>
                                  persistProductLocation(
                                    scannedProduct,
                                    quickLocAisle,
                                    quickLocShelf,
                                    quickStockWarehouse || undefined
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50 transition-colors"
                              >
                                <Check size={14} /> Konumu Kaydet
                              </button>
                              {(scannedLoc.aisle || scannedLoc.shelf) && (
                                <button
                                  type="button"
                                  disabled={isSavingSmartOp}
                                  onClick={() =>
                                    persistProductLocation(scannedProduct, '', '', quickStockWarehouse || undefined)
                                  }
                                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-rose-600 hover:border-rose-300 disabled:opacity-50 transition-colors"
                                  title="Raf konumunu kaldır"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })() : (
                  <div className="h-72 flex flex-col items-center justify-center text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    <ScanBarcode size={44} className="mb-2.5 opacity-40" />
                    <p className="text-sm font-medium text-slate-600">Henüz ürün seçilmedi</p>
                    <p className="text-xs text-slate-400 mt-1">Soldan barkod okutun, ürün kodu yazın veya kamera ile tarayın.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {smartWarehouseView === 'sevkiyat' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
               <div className="p-5 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
                 <div>
                   <h3 className="text-base font-bold text-slate-900">Sevkiyat ve Kargo Yönetimi</h3>
                   <p className="text-xs text-slate-500 mt-0.5">Bekleyen, hazırlanan ve kargolanan siparişlerin durum, kargo takip ve E-İrsaliye işlemlerini yönetin.</p>
                 </div>
                 <div className="flex flex-wrap items-center gap-2">
                   <div className="relative">
                     <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                     <input
                       type="text"
                       value={shipmentSearch}
                       onChange={(e) => setShipmentSearch(e.target.value)}
                       placeholder="Sipariş no, müşteri, takip no..."
                       className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 w-56"
                     />
                   </div>
                   <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                     {([
                       { key: 'ALL', label: 'Tümü' },
                       { key: 'PENDING', label: 'Bekleyen' },
                       { key: 'PREPARED', label: 'Hazırlanan' },
                       { key: 'SHIPPED', label: 'Kargoda' },
                     ] as const).map((f) => (
                       <button
                         key={f.key}
                         type="button"
                         onClick={() => setShipmentStatusFilter(f.key)}
                         className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                           shipmentStatusFilter === f.key
                             ? 'bg-white text-slate-900 shadow-xs'
                             : 'text-slate-500 hover:text-slate-800'
                         }`}
                       >
                         {f.label}
                       </button>
                     ))}
                   </div>
                 </div>
               </div>

               {selectedShipmentOrderIds.length > 0 && (
                 <div className="px-5 py-2.5 bg-indigo-50 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2">
                   <span className="text-xs font-semibold text-indigo-900">
                     {selectedShipmentOrderIds.length} sipariş seçildi
                   </span>
                   <div className="flex items-center gap-2">
                     <button
                       type="button"
                       onClick={openBulkShipmentDespatch}
                       className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                     >
                       <Truck size={14} />
                       Seçilenlere Toplu E-İrsaliye Kes ({selectedShipmentOrderIds.length})
                     </button>
                     <button
                       type="button"
                       onClick={() => setSelectedShipmentOrderIds([])}
                       className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white"
                     >
                       Temizle
                     </button>
                   </div>
                 </div>
               )}
               
               <div className="overflow-x-auto">
                 <table className="w-full text-left text-sm text-slate-600">
                   <thead className="bg-slate-50 text-slate-600 text-xs uppercase font-semibold border-b border-slate-200">
                     <tr>
                       <th className="px-4 py-3 text-center w-10">
                         <input
                           type="checkbox"
                           checked={
                             shipmentOrders.length > 0 &&
                             shipmentOrders.every((o) => selectedShipmentOrderIds.includes(o.id))
                           }
                           onChange={(e) => {
                             if (e.target.checked) {
                               setSelectedShipmentOrderIds(shipmentOrders.map((o) => o.id));
                             } else {
                               setSelectedShipmentOrderIds([]);
                             }
                           }}
                           disabled={shipmentOrders.length === 0}
                           aria-label="Tüm sevkiyat siparişlerini seç"
                           className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                         />
                       </th>
                       <th className="px-5 py-3">Sipariş No</th>
                       <th className="px-5 py-3">Müşteri</th>
                       <th className="px-5 py-3">Kalem / Tarih</th>
                       <th className="px-5 py-3">Durum</th>
                       <th className="px-5 py-3">Kargo Bilgisi</th>
                       <th className="px-5 py-3 text-right">İşlemler</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100">
                     {shipmentOrders.map(order => {
                       const existingOrdDespatch = findEDespatchByRef(order.id);
                       const isShipChecked = selectedShipmentOrderIds.includes(order.id);
                       const statusCls =
                         order.status === OrderStatus.PREPARED
                           ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                           : order.status === OrderStatus.SHIPPED
                             ? 'bg-blue-50 text-blue-700 border-blue-200'
                             : 'bg-amber-50 text-amber-700 border-amber-200';
                       return (
                       <tr key={order.id} className={`transition-colors ${isShipChecked ? 'bg-indigo-50/40' : 'hover:bg-slate-50/70'}`}>
                         <td className="px-4 py-3.5 text-center">
                           <input
                             type="checkbox"
                             checked={isShipChecked}
                             onChange={() =>
                               setSelectedShipmentOrderIds((prev) =>
                                 prev.includes(order.id)
                                   ? prev.filter((id) => id !== order.id)
                                   : [...prev, order.id]
                               )
                             }
                             aria-label={`Sipariş ${order.id} seç`}
                             className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                           />
                         </td>
                         <td className="px-5 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">{order.id}</td>
                         <td className="px-5 py-3.5 font-medium text-slate-800">{order.customerName}</td>
                         <td className="px-5 py-3.5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                           <div className="font-medium text-slate-700">{(order.items || []).length} kalem</div>
                           <div>{order.date ? new Date(order.date).toLocaleString('tr-TR') : '-'}</div>
                         </td>
                         <td className="px-5 py-3.5">
                           <span className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border ${statusCls}`}>
                             {order.status}
                           </span>
                         </td>
                         <td className="px-5 py-3.5 text-xs">
                           {order.cargoTrackingNumber ? (
                             <div>
                               <div className="font-semibold text-slate-800">{order.cargoProvider || 'Kargo'}</div>
                               <div className="font-mono text-slate-500">{order.cargoTrackingNumber}</div>
                             </div>
                           ) : (
                             <span className="text-slate-400">Kargo girilmedi</span>
                           )}
                         </td>
                         <td className="px-5 py-3.5 text-right">
                           <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                             {existingOrdDespatch ? (
                               <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                 <CheckCircle2 size={12} />
                                 İrsaliye: {existingOrdDespatch.id}
                               </span>
                             ) : (
                               <button
                                 type="button"
                                 onClick={() => openShipmentOrderDespatch(order)}
                                 className="px-2.5 py-1.5 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors font-semibold inline-flex items-center gap-1"
                               >
                                 <Receipt size={13} /> E-İrsaliye
                               </button>
                             )}

                             {canEdit && order.status === OrderStatus.PENDING && (
                               <button
                                 type="button"
                                 disabled={isSavingShipment}
                                 onClick={() => handleOrderStatusTransition(order, OrderStatus.PREPARED)}
                                 className="px-2.5 py-1.5 text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                               >
                                 <Check size={13} /> Hazırla
                               </button>
                             )}

                             {canEdit && (order.status === OrderStatus.PREPARED || order.status === OrderStatus.SHIPPED) && (
                               <button
                                 type="button"
                                 onClick={() => {
                                   setSelectedOrderToShip(order);
                                   setShippingForm({
                                     provider: order.cargoProvider || 'Yurtiçi Kargo',
                                     trackingNumber: order.cargoTrackingNumber || '',
                                   });
                                   setIsShippingModalOpen(true);
                                 }}
                                 className="px-2.5 py-1.5 text-xs bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors font-semibold inline-flex items-center gap-1"
                               >
                                 <Truck size={13} />
                                 {order.status === OrderStatus.SHIPPED ? 'Kargo Düzenle' : 'Kargola'}
                               </button>
                             )}

                             {canEdit && order.status === OrderStatus.SHIPPED && (
                               <button
                                 type="button"
                                 disabled={isSavingShipment}
                                 onClick={() => handleOrderStatusTransition(order, OrderStatus.COMPLETED)}
                                 className="px-2.5 py-1.5 text-xs bg-slate-100 text-slate-700 border border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 rounded-lg transition-colors font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                               >
                                 <CheckCircle2 size={13} /> Tamamlandı
                               </button>
                             )}
                           </div>
                         </td>
                       </tr>
                     );})}
                     {shipmentOrders.length === 0 && (
                       <tr>
                         <td colSpan={7} className="px-6 py-12 text-center text-slate-500 text-sm">
                           Seçili filtreye uygun sevkiyat siparişi bulunmuyor.
                         </td>
                       </tr>
                     )}
                   </tbody>
                 </table>
               </div>
            </div>
          )}

          {smartWarehouseView === 'yerlesim' && (() => {
            const aisles = ['A', 'B', 'C', 'D'];
            const shelves = ['1', '2', '3', '4', '5'];
            const getBinProducts = (aisle: string, shelf: string) =>
              smartScopedProducts.filter((p) => {
                const loc = getProductAisleShelf(p, smartWarehouseFilter);
                return loc.aisle === aisle && loc.shelf === shelf;
              });

            const selectedBinProducts = selectedRack
              ? getBinProducts(selectedRack.aisle, selectedRack.shelf)
              : [];

            const locSearchQ = locationProductSearch.trim().toLocaleLowerCase('tr-TR');
            const selectableLocationProducts = smartScopedProducts.filter((p) => {
              if (!locSearchQ) return true;
              return (
                String(p.name || '').toLocaleLowerCase('tr-TR').includes(locSearchQ) ||
                String(p.code || '').toLocaleLowerCase('tr-TR').includes(locSearchQ) ||
                String(p.barcode || '').toLocaleLowerCase('tr-TR').includes(locSearchQ)
              );
            });

            const locatedProducts = smartScopedProducts.filter((p) => {
              const loc = getProductAisleShelf(p, smartWarehouseFilter);
              return Boolean(loc.aisle && loc.shelf);
            });

            const activeOrdersForRoute = (store.orders || []).filter(
              (o) => o.status === OrderStatus.PENDING || o.status === OrderStatus.PREPARED
            );

            return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Sol: İnteraktif 2D Depo Raf Haritası + Seçili Raf İçeriği + Akıllı Toplama Rotası */}
              <div className="lg:col-span-8 space-y-5">
                <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col">
                  <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                    <div>
                      <h3 className="font-bold text-slate-900 flex items-center gap-2 text-base">
                        <MapIcon className="text-emerald-600" size={18} />
                        İnteraktif 2D Raf Haritası
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        İçeriğini görmek veya hızlı ürün atamak için herhangi bir raf hücresine tıklayın.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setRackMapMode('occupancy')}
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          rackMapMode === 'occupancy'
                            ? 'bg-white text-emerald-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Doluluk Görünümü
                      </button>
                      <button
                        type="button"
                        onClick={() => setRackMapMode('critical')}
                        className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                          rackMapMode === 'critical'
                            ? 'bg-white text-amber-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Kritik Stok Isısı
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50/80 rounded-xl border border-slate-200 p-4 overflow-x-auto">
                    <div className="min-w-[540px]">
                      <div className="grid grid-cols-4 gap-3 mb-2">
                        {aisles.map((aisle) => (
                          <div key={aisle} className="text-center text-xs font-bold uppercase tracking-wider text-slate-500">
                            Koridor {aisle}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-4 gap-3">
                        {aisles.map((aisle) => (
                          <div key={aisle} className="flex flex-col gap-2">
                            {shelves.map((shelf) => {
                              const binItems = getBinProducts(aisle, shelf);
                              const binQty = binItems.reduce(
                                (sum, p) => sum + getProductStockInWarehouse(p, smartWarehouseFilter),
                                0
                              );
                              const hasCritical = binItems.some((p) => {
                                const st = getProductStockInWarehouse(p, smartWarehouseFilter);
                                const minSt = Number(p.minStock) || 0;
                                return st <= 0 || (minSt > 0 && st <= minSt);
                              });
                              const isSelected =
                                selectedRack?.aisle === aisle && selectedRack?.shelf === shelf;

                              let cellStyle =
                                'bg-white border-slate-200 text-slate-400 hover:border-slate-400 hover:text-slate-600';
                              if (binItems.length > 0) {
                                if (rackMapMode === 'critical') {
                                  cellStyle = hasCritical
                                    ? 'bg-rose-50 border-rose-400 text-rose-800 hover:bg-rose-100'
                                    : 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100';
                                } else {
                                  cellStyle =
                                    binItems.length >= 3
                                      ? 'bg-emerald-100 border-emerald-500 text-emerald-900 hover:bg-emerald-200/70'
                                      : 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100';
                                }
                              }

                              return (
                                <button
                                  key={`${aisle}-${shelf}`}
                                  type="button"
                                  onClick={() => {
                                    setSelectedRack({ aisle, shelf });
                                    setLocationForm((prev) => ({ ...prev, aisle, shelf }));
                                  }}
                                  className={`h-[68px] rounded-lg border-2 px-2.5 py-2 flex flex-col items-center justify-center transition-all text-center ${cellStyle} ${
                                    isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                                  }`}
                                >
                                  <span className="font-mono text-xs font-bold">{aisle}-{shelf}</span>
                                  {binItems.length > 0 ? (
                                    <span className="mt-1 text-[11px] font-medium tabular-nums">
                                      {binItems.length} ürün · {binQty} ad.
                                    </span>
                                  ) : (
                                    <span className="mt-1 text-[10px] opacity-70">Boş</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-600 uppercase tracking-wider">
                          Giriş / Sevkiyat Rampası
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-white border border-slate-300" /> Boş Raf
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-500" /> Dolu Raf
                          </span>
                          {rackMapMode === 'critical' && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-rose-400" /> Kritik Stoklu
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Seçili Raf Hücresi Detay Paneli */}
                  {selectedRack && (
                    <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                            {selectedRack.aisle}-{selectedRack.shelf}
                          </span>
                          <h4 className="text-sm font-semibold text-slate-900">
                            Seçili Raf İçeriği ({selectedBinProducts.length} ürün)
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedRack(null)}
                          className="text-xs text-slate-500 hover:text-slate-800"
                        >
                          Kapat
                        </button>
                      </div>

                      {selectedBinProducts.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Bu rafta henüz ürün bulunmuyor. Sağdaki <strong>Ürün Konum Yönetimi</strong> formundan {selectedRack.aisle}-{selectedRack.shelf} rafına ürün atayabilirsiniz.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/80 bg-white rounded-lg border border-slate-200">
                          {selectedBinProducts.map((p) => {
                            const st = getProductStockInWarehouse(p, smartWarehouseFilter);
                            return (
                              <div key={p.id} className="px-3 py-2.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 truncate">{p.name}</div>
                                  <div className="text-xs text-slate-500 font-mono">{p.barcode || p.code || '-'}</div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-xs font-bold text-slate-800 tabular-nums">
                                    {st} {p.unit || 'Adet'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setBarcodePrintItems([{ product: p, quantity: 1 }])}
                                    className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                                    title="Etiket Yazdır"
                                  >
                                    <Printer size={13} />
                                  </button>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      disabled={isSavingSmartOp}
                                      onClick={() => persistProductLocation(p, '', '')}
                                      className="px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-md border border-rose-200 disabled:opacity-50"
                                    >
                                      Kaldır
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Akıllı Toplama Rotası (Gerçek Siparişlerden S-Tipi Sıralama) */}
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                        <Navigation size={16} className="text-emerald-600" />
                        Akıllı Toplama Rotası (S-Tipi Koridor Sıralaması)
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Aktif sipariş kalemlerini koridor-raf sırasına (A1→A5, B5→B1, C1→C5, D5→D1) göre optimize eder.
                      </p>
                    </div>
                    <select
                      value={smartRouteItems.order?.id || ''}
                      onChange={(e) => setSmartRouteOrderId(e.target.value)}
                      className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 max-w-xs"
                    >
                      {activeOrdersForRoute.length === 0 ? (
                        <option value="">Aktif sipariş bulunmuyor</option>
                      ) : (
                        activeOrdersForRoute.map((o) => (
                          <option key={o.id} value={o.id}>
                            #{o.id} — {o.customerName} ({(o.items || []).length} kalem)
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {smartRouteItems.steps.length === 0 ? (
                    <div className="text-xs text-slate-400 text-center py-6 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                      Toplama rotası oluşturmak için Bekleyen veya Hazırlanan bir sipariş bulunmuyor.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {smartRouteItems.steps.map((step, idx) => (
                        <div
                          key={`${step.productId}-${idx}`}
                          className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-sm"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 truncate">{step.name}</div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Sipariş: {step.qty} ad. · Depo stok: {step.stock}
                              </div>
                            </div>
                          </div>
                          {step.aisle && step.shelf ? (
                            <button
                              type="button"
                              onClick={() => setSelectedRack({ aisle: step.aisle, shelf: step.shelf })}
                              className="px-2.5 py-1 rounded bg-white border border-emerald-300 text-emerald-800 font-mono text-xs font-bold hover:bg-emerald-50 shrink-0"
                            >
                              {step.aisle}-{step.shelf}
                            </button>
                          ) : (
                            <span className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium shrink-0">
                              Konumsuz
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Sağ: Ürün Konum Yönetimi & Konumlandırılmış Ürünler */}
              <div className="lg:col-span-4 space-y-5">
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                   <h3 className="font-bold text-slate-900 mb-1 flex items-center gap-2 text-base">
                     <MapPin className="text-emerald-600" size={18} />
                     Ürün Konum Yönetimi
                   </h3>
                   <p className="text-xs text-slate-500 mb-4">
                     Seçtiğiniz ürünün koridor ve raf bilgisi doğrudan veritabanına kaydedilir.
                   </p>
                   
                   <form onSubmit={handleUpdateLocation} className="space-y-3.5">
                      <div>
                         <label className="block text-xs font-semibold text-slate-700 mb-1">Ürün Ara & Seç</label>
                         <input
                           type="text"
                           placeholder="Ürün adı, kodu veya barkod ile süz..."
                           value={locationProductSearch}
                           onChange={(e) => setLocationProductSearch(e.target.value)}
                           className="w-full mb-2 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                         />
                         <select
                           required
                           value={locationForm.productId}
                           onChange={(e) => {
                             const prodId = e.target.value;
                             const found = products.find((p) => p.id === prodId);
                             const loc = found ? getProductAisleShelf(found, smartWarehouseFilter) : { aisle: '', shelf: '' };
                             setLocationForm({
                               productId: prodId,
                               aisle: loc.aisle || locationForm.aisle || 'A',
                               shelf: loc.shelf || locationForm.shelf || '1',
                             });
                           }}
                           className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white outline-none"
                         >
                           <option value="">-- Ürün Seçin ({selectableLocationProducts.length}) --</option>
                           {selectableLocationProducts.map(p => {
                             const loc = getProductAisleShelf(p, smartWarehouseFilter);
                             const locTag = loc.aisle && loc.shelf ? ` [${loc.aisle}-${loc.shelf}]` : '';
                             return (
                               <option key={p.id} value={p.id}>
                                 {p.name} ({p.code || p.barcode || '-'}){locTag}
                               </option>
                             );
                           })}
                         </select>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-3">
                         <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Koridor</label>
                            <select
                              required
                              value={locationForm.aisle}
                              onChange={(e) => setLocationForm({...locationForm, aisle: e.target.value})}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-emerald-600 bg-white outline-none"
                            >
                              {aisles.map((a) => (
                                <option key={a} value={a}>Koridor {a}</option>
                              ))}
                            </select>
                         </div>
                         <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Raf No</label>
                            <select
                              required
                              value={locationForm.shelf}
                              onChange={(e) => setLocationForm({...locationForm, shelf: e.target.value})}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-emerald-600 bg-white outline-none"
                            >
                              {shelves.map(n => <option key={n} value={n}>Raf {n}</option>)}
                            </select>
                         </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={!canEdit || isSavingSmartOp}
                          className="flex-1 py-2.5 bg-emerald-600 text-white font-semibold rounded-lg text-sm hover:bg-emerald-700 transition-colors disabled:opacity-50"
                        >
                          {isSavingSmartOp ? 'Kaydediliyor...' : 'Konumu Kaydet'}
                        </button>
                        {canEdit && locationForm.productId && (
                          <button
                            type="button"
                            disabled={isSavingSmartOp}
                            onClick={() => {
                              const prd = products.find((p) => p.id === locationForm.productId);
                              if (prd) persistProductLocation(prd, '', '');
                            }}
                            className="px-3 py-2.5 border border-slate-300 text-slate-600 hover:text-rose-600 hover:border-rose-300 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                            title="Seçili ürünün konumunu temizle"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                   </form>

                   <div className="mt-6 border-t border-slate-100 pt-4">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-bold text-xs uppercase tracking-wider text-slate-600">
                          Konumlandırılmış Ürünler ({locatedProducts.length})
                        </h4>
                      </div>
                      <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                        {locatedProducts.map(p => {
                          const loc = getProductAisleShelf(p, smartWarehouseFilter);
                          return (
                            <div
                              key={p.id}
                              onClick={() => {
                                setSelectedRack({ aisle: loc.aisle, shelf: loc.shelf });
                                setLocationForm({ productId: p.id, aisle: loc.aisle, shelf: loc.shelf });
                              }}
                              className="flex justify-between items-center p-2.5 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/70 cursor-pointer transition-colors"
                            >
                               <div className="min-w-0 pr-2">
                                  <div className="font-medium text-xs text-slate-800 truncate">{p.name}</div>
                                  <div className="text-[11px] text-slate-500 font-mono">{p.code || p.barcode || '-'}</div>
                               </div>
                               <div className="bg-white border border-slate-200 px-2 py-0.5 rounded text-xs font-mono font-bold text-emerald-700 shrink-0">
                                 {loc.aisle}-{loc.shelf}
                               </div>
                            </div>
                          );
                        })}
                        {locatedProducts.length === 0 && (
                          <div className="text-center p-4 text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                            Henüz konumu belirlenmiş ürün yok.
                          </div>
                        )}
                      </div>
                   </div>
                </div>
              </div>
            </div>
            );
          })()}

        </div>
      ) : activeTab === 'el_terminali' ? (
        <HandheldTerminalView
          products={products}
          warehouses={warehouses}
          orders={store.orders || []}
          defaultWarehouse={activeWarehouse}
          canEdit={canEdit}
          operatorName={currentUser?.name || 'Admin'}
          onProductPersisted={syncUpdatedProductState}
          onOrderPersisted={(updatedOrder) => {
            store.hydrateOrders?.(
              (store.orders || []).map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
            );
          }}
          onOpenBarcodePrint={(items) => setBarcodePrintItems(items)}
          resolveWarehouseDisplayName={resolveWarehouseDisplayName}
          getProductStockInWarehouse={getProductStockInWarehouse}
          getProductAisleShelf={getProductAisleShelf}
        />
      ) : null}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex flex-col items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg text-gray-800">{isEditing ? 'Depo Düzenle' : 'Yeni Depo Ekle'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleAddOrEditWarehouse} className="p-4 sm:p-6 space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Depo Adı</label>
                  <input 
                    required
                    type="text" 
                    value={newWh.name}
                    onChange={(e) => setNewWh({...newWh, name: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Şube</label>
                  <input 
                    type="text" 
                    value={newWh.branch || ''}
                    onChange={(e) => setNewWh({...newWh, branch: e.target.value})}
                    placeholder="Örn: Merkez Şube"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Adres</label>
                  <input 
                    type="text" 
                    value={newWh.address}
                    onChange={(e) => setNewWh({...newWh, address: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kapasite</label>
                  <input 
                    type="number" 
                    value={newWh.capacity || ''}
                    onChange={(e) => setNewWh({...newWh, capacity: parseInt(e.target.value) || 0})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
               </div>

               <div className="pt-4 flex justify-end gap-3">
                 <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)} 
                  className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors"
                 >
                  İptal
                 </button>
                 <button 
                  type="submit" 
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
                 >
                  {isEditing ? 'Güncelle' : 'Kaydet'}
                 </button>
               </div>
            </form>
          </div>
        </div>
      )}

      {isTransferModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex flex-col items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg text-gray-800">Stok Transferi Yap</h3>
              <button onClick={() => setIsTransferModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleTransferSubmit} className="p-4 sm:p-6 space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ürün Seçin</label>
                  <select
                    required
                    value={transferForm.productId}
                    onChange={(e) => setTransferForm({...transferForm, productId: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  >
                    <option value="">-- Ürün Seçin --</option>
                    {getActiveProducts(products).map(p => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                  </select>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kaynak Depo</label>
                  <select
                    required
                    value={transferForm.sourceWarehouse}
                    onChange={(e) => setTransferForm({...transferForm, sourceWarehouse: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  >
                    <option value="">-- Kaynak Depo Seçin --</option>
                    {warehouses.map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
                  </select>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hedef Depo</label>
                  <select
                    required
                    value={transferForm.targetWarehouse}
                    onChange={(e) => setTransferForm({...transferForm, targetWarehouse: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  >
                    <option value="">-- Hedef Depo Seçin --</option>
                    {allWarehouses.map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
                  </select>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Miktar</label>
                  <input 
                    required
                    type="number"
                    min="1"
                    value={transferForm.quantity}
                    onChange={(e) => setTransferForm({...transferForm, quantity: Number(e.target.value) || 1})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
               </div>

               <div className="pt-4 flex justify-end gap-3">
                 <button 
                  type="button" 
                  onClick={() => setIsTransferModalOpen(false)} 
                  className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors"
                 >
                  İptal
                 </button>
                 <button 
                  type="submit" 
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                 >
                  Transferi Başlat
                 </button>
               </div>
            </form>
          </div>
        </div>
      )}
      {/* Shipping Modal */}
      {isShippingModalOpen && selectedOrderToShip && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in no-print">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm flex flex-col overflow-hidden">
            <div className="p-4 border-b bg-blue-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-blue-900 flex items-center gap-2">
                <Truck className="text-blue-600" />
                Kargolama İşlemi
              </h3>
              <button onClick={() => setIsShippingModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleShipSubmit} className="p-4 flex flex-col gap-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kargo Firması</label>
                  <select
                     required
                     value={shippingForm.provider}
                     onChange={(e) => setShippingForm({ ...shippingForm, provider: e.target.value })}
                     className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  >
                     <option value="Yurtiçi Kargo">Yurtiçi Kargo</option>
                     <option value="Aras Kargo">Aras Kargo</option>
                     <option value="MNG Kargo">MNG Kargo</option>
                     <option value="Sürat Kargo">Sürat Kargo</option>
                     <option value="PTT Kargo">PTT Kargo</option>
                     <option value="Kendi Aracımız">Kendi Aracımız</option>
                     <option value="Diğer">Diğer</option>
                  </select>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Takip Numarası</label>
                  <input
                     type="text"
                     required
                     placeholder="Kargo takip kodu..."
                     value={shippingForm.trackingNumber}
                     onChange={(e) => setShippingForm({ ...shippingForm, trackingNumber: e.target.value })}
                     className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 font-mono text-sm uppercase"
                  />
               </div>
               
               <div className="pt-4 flex justify-end gap-3 border-t mt-2">
                 <button 
                  type="button" 
                  onClick={() => setIsShippingModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium"
                 >
                  İptal
                 </button>
                 <button 
                  type="submit" 
                  disabled={isSavingShipment}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium flex items-center gap-2 disabled:opacity-50"
                 >
                  <Truck size={18} /> {isSavingShipment ? 'Kaydediliyor...' : 'Kargo Bilgilerini Kaydet'}
                 </button>
               </div>
            </form>
          </div>
        </div>
      )}

      <QuickEDespatchModal
        isOpen={Boolean(despatchModalPrefill)}
        onClose={() => setDespatchModalPrefill(null)}
        prefill={despatchModalPrefill}
        onSuccess={() => setSelectedWarehouseProductIds([])}
      />

      <BulkEDespatchModal
        isOpen={Boolean(bulkDespatchState)}
        onClose={() => setBulkDespatchState(null)}
        title={bulkDespatchState?.title}
        prefills={bulkDespatchState?.prefills || []}
        onCompleted={() => {
          if (bulkDespatchState?.source === 'transfers') {
            setSelectedTransferIds([]);
          } else if (bulkDespatchState?.source === 'shipments') {
            setSelectedShipmentOrderIds([]);
          }
        }}
      />

      <IncomingDespatchReceiptModal
        isOpen={Boolean(receiptModalDespatch)}
        despatch={receiptModalDespatch}
        onClose={() => setReceiptModalDespatch(null)}
        defaultWarehouse={activeWarehouse && activeWarehouse !== 'ALL' ? activeWarehouse : undefined}
        onCompleted={() => {
          loadData();
        }}
      />

      {/* Ürün Depo Fatura / Stok Giriş Detayı Modalı */}
      {stockEntryDetailProduct && (() => {
        const entries = productStockEntriesMap.get(String(stockEntryDetailProduct.id)) || [];
        const currentStock = getProductStockInWarehouse(stockEntryDetailProduct, activeWarehouse);
        const totalEnteredQty = entries.reduce((sum, e) => sum + (Number(e.quantity) || 0), 0);
        const unitLabel = stockEntryDetailProduct.unit || 'Adet';

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={() => setStockEntryDetailProduct(null)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                      <History size={18} />
                    </div>
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      Depo Stok Giriş Geçmişi — {stockEntryDetailProduct.name}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-600">
                    <span className="font-mono">Kod: <strong>{stockEntryDetailProduct.code || '-'}</strong></span>
                    {stockEntryDetailProduct.barcode && (
                      <span className="font-mono">Barkod: <strong>{stockEntryDetailProduct.barcode}</strong></span>
                    )}
                    <span>Depo: <strong className="text-emerald-700">{activeWarehouseLabel}</strong></span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStockEntryDetailProduct(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-5 py-3.5 bg-white border-b border-slate-200">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Mevcut Depo Stoğu
                  </div>
                  <div className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {currentStock.toLocaleString('tr-TR')} <span className="text-xs font-medium text-slate-500">{unitLabel}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    Belgelerle Giren Toplam
                  </div>
                  <div className="text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5">
                    +{totalEnteredQty.toLocaleString('tr-TR')} <span className="text-xs font-medium text-emerald-600">{unitLabel}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    Toplam Giriş Belgesi
                  </div>
                  <div className="text-lg font-extrabold text-indigo-700 tabular-nums mt-0.5">
                    {entries.length} <span className="text-xs font-medium text-indigo-600">Fatura / Belge</span>
                  </div>
                </div>
              </div>

              {/* Table */}
              <div className="flex-1 overflow-auto p-5">
                {entries.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Bu ürün için seçili depoda kayıtlı fatura veya belge girişi bulunamadı.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Fatura / Belge No</th>
                          <th className="px-4 py-3">Belge Türü</th>
                          <th className="px-4 py-3">Fatura Tarihi</th>
                          <th className="px-4 py-3">Stoğa İşlenme</th>
                          <th className="px-4 py-3">Tedarikçi / Cari</th>
                          <th className="px-4 py-3">Depo</th>
                          <th className="px-4 py-3 text-right">Birim Maliyet</th>
                          <th className="px-4 py-3 text-right">Giren Miktar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {entries.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {entry.invoiceId}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  entry.documentType === 'Gelen E-İrsaliye'
                                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                    : entry.documentType === 'e-Müstahsil'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {entry.documentType || 'Gelen Fatura'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar size={12} className="text-slate-400" />
                                {formatEntryDateTR(entry.date)}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-500 whitespace-nowrap tabular-nums">
                              {entry.processedAt ? formatEntryDateTimeTR(entry.processedAt) : formatEntryDateTR(entry.date)}
                            </td>
                            <td className="px-4 py-3 text-slate-800 font-medium max-w-[200px] truncate" title={entry.supplierName || '-'}>
                              {entry.supplierName || '-'}
                            </td>
                            <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                              {entry.warehouseName || activeWarehouseLabel}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 whitespace-nowrap">
                              {Number(entry.unitPrice || 0) > 0
                                ? Number(entry.unitPrice).toLocaleString('tr-TR', {
                                    style: 'currency',
                                    currency: 'TRY',
                                  })
                                : '-'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold font-mono tabular-nums">
                                +{Number(entry.quantity || 0).toLocaleString('tr-TR')} {entry.unit || unitLabel}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
                <button
                  type="button"
                  onClick={() => setStockEntryDetailProduct(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  Kapat
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Akıllı Depo Kamera ile Barkod Okuma Modalı */}
      {isSmartBarcodeScanning && (
        <div className="fixed inset-0 bg-slate-900/75 z-[100] flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Camera className="text-emerald-600" size={20} />
                Kamera ile Barkod Okut
              </h3>
              <button
                type="button"
                onClick={() => setIsSmartBarcodeScanning(false)}
                className="text-slate-500 hover:text-slate-900 p-1 rounded-lg hover:bg-slate-200"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-4">
              <div id="smart-depo-barcode-reader" className="w-full" />
            </div>
          </div>
        </div>
      )}

      {/* Barkod Etiketi Yazdırma Stüdyosu */}
      <BulkBarcodePrintModal
        isOpen={Boolean(barcodePrintItems && barcodePrintItems.length > 0)}
        onClose={() => setBarcodePrintItems(null)}
        initialItems={barcodePrintItems || []}
        allProducts={products}
        companyName={store.settings?.companyName || ''}
        getProductStock={(p) => getProductStockInWarehouse(p, smartWarehouseFilter)}
      />
    </div>
  );
};
