import React, { useState, useEffect, useMemo } from 'react';
import { Warehouse as WarehouseIcon, Package, Search, Box, ArrowRight, Plus, X, Edit2, Trash2, ArrowLeftRight, ScanBarcode, Truck, MapPin, Map as MapIcon, Navigation, Layers, CheckSquare, Camera, FileSpreadsheet, FileText, Filter, ClipboardCheck, CheckCircle2, XCircle, Clock, RefreshCw, History, Calendar, Receipt } from 'lucide-react';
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
  const [barcodeScan, setBarcodeScan] = useState('');
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ productId: '', sourceWarehouse: '', targetWarehouse: '', quantity: 1 });
  const [locationForm, setLocationForm] = useState({ productId: '', aisle: 'A', shelf: '1' });

  // Akıllı Toplama Rotası State
  const [pickingList, setPickingList] = useState([
    { id: '1', name: 'Ürün XYZ', aisle: 'A', shelf: 3, qty: 2, picked: false },
    { id: '2', name: 'Ürün ABC', aisle: 'C', shelf: 2, qty: 5, picked: false },
    { id: '3', name: 'Kutu KMN', aisle: 'C', shelf: 5, qty: 1, picked: false },
    { id: '4', name: 'Yedek Parça', aisle: 'B', shelf: 1, qty: 10, picked: false },
    { id: '5', name: 'Kablo 2m', aisle: 'A', shelf: 1, qty: 3, picked: false },
  ]);
  const [isRouteOptimized, setIsRouteOptimized] = useState(false);
  const [terminalMode, setTerminalMode] = useState<string | null>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [terminalMessage, setTerminalMessage] = useState<{text: string, type: 'success' | 'error' | 'info'} | null>(null);
  const [isCompletingPicking, setIsCompletingPicking] = useState(false);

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

  const handleShipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderToShip) return;
    
    const newOrder: Order = {
      ...selectedOrderToShip,
      status: OrderStatus.SHIPPED,
      cargoProvider: shippingForm.provider,
      cargoTrackingNumber: shippingForm.trackingNumber
    };
    
    const updatedOrders = (store.orders || []).map(o => o.id === selectedOrderToShip.id ? newOrder : o);
    store.setOrders?.(updatedOrders);
    setIsShippingModalOpen(false);
    setSelectedOrderToShip(null);
  };

  useEffect(() => {
    if (isScanning && terminalMode) {
      const scanner = new Html5QrcodeScanner(
        "depo-barcode-reader",
        { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
        false
      );

      scanner.render(
        (decodedText) => {
          scanner.clear();
          setIsScanning(false);
          setBarcodeInput(decodedText);
          handleTerminalScan(decodedText);
        },
        (error) => {}
      );

      return () => {
        scanner.clear().catch(e => console.error(e));
      };
    }
  }, [isScanning, terminalMode]);

    const handleTerminalScan = (scannedCode: string) => {
     setBarcodeInput('');
     if (terminalMode === 'toplama' && selectedOrderId) {
        const product = products.find(p => p.barcode === scannedCode || p.id === scannedCode || p.sku === scannedCode || (p.serials && p.serials.includes(scannedCode))) || store.products.find(p => p.barcode === scannedCode || p.id === scannedCode || p.sku === scannedCode || (p.serials && p.serials.includes(scannedCode)));
        if (!product) {
           setTerminalMessage({ text: 'Ürün sistemde bulunamadı!', type: 'error' });
           try { const audio = new Audio('/error.mp3'); audio.play().catch(()=>{}); } catch (e) {}
           return;
        }

        setPickingList(prev => {
            const newList = [...prev];
            const itemIndex = newList.findIndex(item => item.id === product.id && !item.picked);
            if (itemIndex > -1) {
                newList[itemIndex] = { ...newList[itemIndex], picked: true };
                setTerminalMessage({ text: `${product.name} toplandı!`, type: 'success' });
                try { const audio = new Audio('/success.mp3'); audio.play().catch(()=>{}); } catch (e) {}
            } else {
                setTerminalMessage({ text: 'Bu ürün siparişte yok veya zaten toplandı!', type: 'error' });
                try { const audio = new Audio('/error.mp3'); audio.play().catch(()=>{}); } catch (e) {}
            }
            return newList;
        });
     } else {
        toast.success(`${scannedCode} barkodu okundu!`);
     }
     setBarcodeInput('');
  };

  const optimizeRoute = () => {
    const aisleOrder: Record<string, number> = { 'A': 0, 'B': 1, 'C': 2, 'D': 3 };
    const sorted = [...pickingList].sort((a, b) => {
      if (a.aisle !== b.aisle) {
        return aisleOrder[a.aisle] - aisleOrder[b.aisle];
      }
      const isEvenAisle = aisleOrder[a.aisle] % 2 === 0;
      return isEvenAisle ? a.shelf - b.shelf : b.shelf - a.shelf;
    });
    setPickingList(sorted);
    setIsRouteOptimized(true);
  };

  const togglePicked = (id: string) => {
    setPickingList(list => list.map(item => item.id === id ? { ...item, picked: !item.picked } : item));
  };

  const getAisleShelfCoords = (aisle: string, shelf: number) => {
     // Aisle centers: A:75, B:225, C:375, D:525 (Approximate based on grid layout 600px width / 4)
     const xMap: Record<string, number> = { 'A': 75, 'B': 225, 'C': 375, 'D': 525 };
     // Shelf centers (1-5 top to bottom)
     const yMap: Record<number, number> = { 1: 50, 2: 120, 3: 190, 4: 260, 5: 330 };
     return { x: xMap[aisle] || 0, y: yMap[shelf] || 0 };
  };

  const generateDynamicPath = () => {
    const unpicked = pickingList.filter(p => !p.picked);
    if (unpicked.length === 0) return '';
    let path = `M 40,380`; 
    let currentX = 40;
    let currentY = 380;
    unpicked.forEach(item => {
      const { x, y } = getAisleShelfCoords(item.aisle, item.shelf);
      path += ` L ${x},${currentY} L ${x},${y}`;
      currentX = x;
      currentY = y;
    });
    return path;
  };

  useEffect(() => {
    loadData();
  }, []);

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
      if (availableWhs.length > 0 && !activeWarehouse) {
        setActiveWarehouse(availableWhs[0].name);
      }
    } catch (error) {
      console.error(error);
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

    try {
      const updatedProduct = { ...prd, aisle: locationForm.aisle, shelf: locationForm.shelf };
      await api.updateProduct(prd.id, updatedProduct);
      
      // Update local state directly for immediate feedback
      setProducts((prev: any) => (prev || []).map(p => p.id === prd.id ? updatedProduct : p));
      toast.success('Ürün konumu başarıyla güncellendi.');
    } catch (error) {
      console.error(error);
      toast.error('Konum güncellenirken bir hata oluştu.');
    }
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
      toast.success('Stok transferi başarıyla gerçekleşti.');
    } catch(err) {
      toast.error('Stok transferi sırasında hata oluştu.');
    }
  };

  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeScan.trim()) return;
    const found = products.find(p => p.barcode === barcodeScan.trim() || p.code === barcodeScan.trim());
    if (found) {
      setScannedProduct(found);
    } else {
      setScannedProduct(null);
      toast.error('Bu barkoda ait ürün bulunamadı.');
    }
    setBarcodeScan('');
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

  const shipmentOrders = useMemo(
    () =>
      (store.orders || []).filter(
        (o) => o.status === OrderStatus.PREPARED || o.status === OrderStatus.SHIPPED
      ),
    [store.orders]
  );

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
        <div className="space-y-6 animate-fade-in">
          {/* Smart Warehouse Sub Nav */}
          <div className="flex border-b border-gray-200 overflow-x-auto hide-scrollbar">
            <button
              onClick={() => setSmartWarehouseView('barkod')}
              className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'barkod' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              <div className="flex items-center gap-2">
                <ScanBarcode size={18} />
                Barkod İşlemleri
              </div>
            </button>
            <button
              onClick={() => setSmartWarehouseView('sevkiyat')}
              className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'sevkiyat' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              <div className="flex items-center gap-2">
                <Truck size={18} />
                Sevkiyat Yönetimi
              </div>
            </button>
            <button
              onClick={() => setSmartWarehouseView('yerlesim')}
              className={`pb-4 px-6 font-medium text-sm border-b-2 transition-colors whitespace-nowrap ${smartWarehouseView === 'yerlesim' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              <div className="flex items-center gap-2">
                <MapPin size={18} />
                Raf ve Yerleşim
              </div>
            </button>
          </div>

          {smartWarehouseView === 'barkod' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 rounded-bl-full -z-10"></div>
                <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><ScanBarcode className="text-emerald-600" /> Ürün Sorgula (Barkod Okuyucu)</h3>
                <form onSubmit={handleBarcodeScan} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    autoFocus
                    placeholder="Barkod okutun veya kod girin..."
                    value={barcodeScan}
                    onChange={(e) => setBarcodeScan(e.target.value)}
                    className="flex-1 px-4 py-3 bg-gray-50 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono text-lg"
                  />
                  <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-lg font-bold transition-colors">Sorgula</button>
                </form>
                <div className="mt-4 text-sm text-gray-500 bg-blue-50 p-3 rounded-lg border border-blue-100 flex gap-3 items-start">
                   <div className="mt-0.5 text-blue-500"><Search size={16}/></div>
                   <p>Barkod okuyucunuzu bağlayın ve imleci kutucuğa bırakın. Okuma tamamlandığında ürün bilgileri otomatik olarak aranacaktır.</p>
                </div>
              </div>

              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50 rounded-bl-full -z-10"></div>
                <h3 className="font-bold text-gray-800 mb-4 text-lg flex items-center gap-2"><Package className="text-blue-600" /> Sorgu Sonucu</h3>
                {scannedProduct ? (
                  <div className="space-y-4 animate-in fade-in zoom-in duration-300">
                    <div className="flex justify-between pb-3 border-b border-gray-100">
                      <span className="text-gray-500">Ürün Adı:</span>
                      <span className="font-bold text-gray-800 text-right">{scannedProduct.name}</span>
                    </div>
                    <div className="flex justify-between pb-3 border-b border-gray-100">
                      <span className="text-gray-500">Barkod / Kod:</span>
                      <span className="font-mono text-emerald-600 font-bold">{scannedProduct.barcode || scannedProduct.code || '-'}</span>
                    </div>
                    <div className="flex justify-between pb-3 border-b border-gray-100">
                      <span className="text-gray-500">Toplam Stok:</span>
                      <span className="font-bold text-lg bg-emerald-100 text-emerald-800 px-3 py-1 rounded-lg">{scannedProduct.stock} {scannedProduct.unit}</span>
                    </div>
                    <div className="pt-2">
                      <h4 className="font-medium text-sm text-gray-600 mb-2">Depo Dağılımı:</h4>
                      {scannedProduct.warehouseStocks && scannedProduct.warehouseStocks.length > 0 ? (
                        <div className="space-y-2">
                          {scannedProduct.warehouseStocks.map((ws, i) => (
                            <div key={i} className="flex justify-between items-center bg-gray-50 p-3 rounded-lg border border-gray-100">
                              <div className="flex items-center gap-2">
                                <WarehouseIcon size={16} className="text-gray-400" />
                                <span className="font-medium text-gray-700">{ws.warehouseId}</span>
                              </div>
                              <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded text-sm">{ws.stock}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex justify-between items-center bg-gray-50 p-3 rounded-lg border border-gray-100">
                          <div className="flex items-center gap-2">
                             <WarehouseIcon size={16} className="text-gray-400" />
                             <span className="font-medium text-gray-700">{scannedProduct.warehouse || 'Varsayılan Depo'}</span>
                          </div>
                          <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded text-sm">{scannedProduct.stock}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="h-40 flex flex-col items-center justify-center text-gray-400 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50">
                    <ScanBarcode size={48} className="mb-2 opacity-50" />
                    <p>Henüz ürün okutulmadı</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {smartWarehouseView === 'sevkiyat' && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm animate-in fade-in overflow-hidden">
               <div className="p-6 border-b border-gray-100 flex flex-wrap justify-between items-center gap-3 bg-gray-50/50">
                 <div>
                   <h3 className="text-lg font-bold text-gray-800">Sevkiyat Bekleyen Siparişler</h3>
                   <p className="text-sm text-gray-500">Toplanmış ve sevkiyata hazır siparişlerin kargo/teslimat işlemlerini yönetin.</p>
                 </div>
                 {selectedShipmentOrderIds.length > 0 && (
                   <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl">
                     <span className="text-xs font-semibold text-indigo-900">
                       {selectedShipmentOrderIds.length} sipariş seçildi
                     </span>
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
                       className="px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white"
                     >
                       Temizle
                     </button>
                   </div>
                 )}
               </div>
               
               <div className="overflow-x-auto">
                 <table className="w-full text-left text-sm text-gray-600">
                   <thead className="bg-gray-50 text-gray-700 uppercase font-semibold">
                     <tr>
                       <th className="px-4 py-4 text-center w-10">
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
                           className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                         />
                       </th>
                       <th className="px-6 py-4">Sipariş No</th>
                       <th className="px-6 py-4">Müşteri</th>
                       <th className="px-6 py-4">Tarih</th>
                       <th className="px-6 py-4">Durum</th>
                       <th className="px-6 py-4 text-right">İşlem</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-gray-100">
                     {shipmentOrders.map(order => {
                       const existingOrdDespatch = findEDespatchByRef(order.id);
                       const isShipChecked = selectedShipmentOrderIds.includes(order.id);
                       return (
                       <tr key={order.id} className={`transition-colors ${isShipChecked ? 'bg-indigo-50/40' : 'hover:bg-gray-50'}`}>
                         <td className="px-4 py-4 text-center">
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
                             className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                           />
                         </td>
                         <td className="px-6 py-4 font-medium text-gray-900">{order.id}</td>
                         <td className="px-6 py-4">{order.customerName}</td>
                         <td className="px-6 py-4">{new Date(order.date).toLocaleString('tr-TR')}</td>
                         <td className="px-6 py-4">
                           <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${order.status === OrderStatus.PREPARED ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                             {order.status}
                           </span>
                         </td>
                         <td className="px-6 py-4 text-right">
                           <div className="inline-flex items-center justify-end gap-2 flex-wrap">
                             {existingOrdDespatch ? (
                               <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                 <Truck size={12} />
                                 İrsaliye: {existingOrdDespatch.id}
                               </span>
                             ) : (
                               <button
                                 type="button"
                                 onClick={() => openShipmentOrderDespatch(order)}
                                 className="px-3 py-1.5 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors font-semibold inline-flex items-center gap-1.5"
                               >
                                 <Truck size={14} /> E-İrsaliye Kes
                               </button>
                             )}
                             {order.status === OrderStatus.PREPARED && (
                               <button
                                 onClick={() => {
                                   setSelectedOrderToShip(order);
                                   setIsShippingModalOpen(true);
                                 }}
                                 className="px-3 py-1.5 text-sm bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors font-medium inline-flex items-center gap-1.5"
                               >
                                 <Truck size={16} /> Kargola
                               </button>
                             )}
                             {order.status === OrderStatus.SHIPPED && order.cargoTrackingNumber && (
                               <div className="text-xs text-blue-600 font-medium text-right">
                                 <span className="block">{order.cargoProvider}</span>
                                 <span className="block">Takip No: {order.cargoTrackingNumber}</span>
                               </div>
                             )}
                           </div>
                         </td>
                       </tr>
                     );})}
                     {shipmentOrders.length === 0 && (
                       <tr>
                         <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                           Sevkiyat bekleyen sipariş bulunmuyor.
                         </td>
                       </tr>
                     )}
                   </tbody>
                 </table>
               </div>
            </div>
          )}

          {smartWarehouseView === 'yerlesim' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in">
              <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden flex flex-col">
                <div className="flex justify-between items-center mb-6">
                   <h3 className="font-bold text-gray-800 flex items-center gap-2">
                     <MapIcon className="text-emerald-600" /> Depo Haritası (2D Görünüm)
                   </h3>
                   <div className="flex gap-2">
                     <button className="px-3 py-1.5 text-xs font-medium bg-emerald-100 text-emerald-700 rounded border border-emerald-200">2D Plan</button>
                     <button className="px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-600 rounded border border-gray-200 hover:bg-gray-200 transition-colors">3D Görünüm (Pro)</button>
                   </div>
                </div>
                
                {/* Simulated 2D Map */}
                <div className="flex-1 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 p-4 min-h-[400px] relative overflow-x-auto">
                   <div className="absolute top-4 left-4 text-xs font-bold text-gray-400">GİRİŞ / SEVKİYAT ALANI</div>
                   
                   {/* Map Grid Container */}
                   <div className="mt-8 grid grid-cols-4 gap-6 h-[400px] min-w-[600px] pb-8 pt-4 relative">
                     {/* Route Line Overlay */}
                     <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
                        <circle cx="40" cy="380" r="6" fill="#10b981" />
                        {(products || []).filter(p => p.aisle && p.shelf && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse))).map(item => {
                           const coords = getAisleShelfCoords(item.aisle!, parseInt(item.shelf!));
                           return <circle key={`dot-${item.id}`} cx={coords.x} cy={coords.y} r="8" fill="#3b82f6" className="animate-pulse" />
                        })}
                     </svg>

                     {/* Koridor A */}
                     <div className="flex flex-col h-full gap-2 relative">
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-gray-500">Koridor A</div>
                        {[1, 2, 3, 4, 5].map(raf => {
                           const items = (products || []).filter(p => p.aisle === 'A' && p.shelf === raf.toString() && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse)));
                           const hasItems = items.length > 0;
                           return (
                              <div key={raf} className={`flex-1 rounded border-2 flex flex-col items-center justify-center text-xs font-bold cursor-pointer transition-all hover:scale-[1.02] ${hasItems ? 'bg-emerald-100 border-emerald-500 text-emerald-700 shadow-sm' : 'bg-white border-gray-300 text-gray-400 hover:border-gray-400 hover:bg-gray-50'}`}>
                                 A-{raf}
                                 {hasItems && <span className="bg-emerald-500 text-white text-[9px] px-1.5 rounded-full mt-1">{items.length}</span>}
                              </div>
                           )
                        })}
                     </div>
                     {/* Koridor B */}
                     <div className="flex flex-col h-full gap-2 relative">
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-gray-500">Koridor B</div>
                        {[1, 2, 3, 4, 5].map(raf => {
                           const items = (products || []).filter(p => p.aisle === 'B' && p.shelf === raf.toString() && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse)));
                           const hasItems = items.length > 0;
                           return (
                              <div key={raf} className={`flex-1 rounded border-2 flex flex-col items-center justify-center text-xs font-bold cursor-pointer transition-all hover:scale-[1.02] ${hasItems ? 'bg-emerald-100 border-emerald-500 text-emerald-700 shadow-sm' : 'bg-white border-gray-300 text-gray-400 hover:border-gray-400 hover:bg-gray-50'}`}>
                                 B-{raf}
                                 {hasItems && <span className="bg-emerald-500 text-white text-[9px] px-1.5 rounded-full mt-1">{items.length}</span>}
                              </div>
                           )
                        })}
                     </div>
                     {/* Koridor C */}
                     <div className="flex flex-col h-full gap-2 relative">
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-gray-500">Koridor C</div>
                        {[1, 2, 3, 4, 5].map(raf => {
                           const items = (products || []).filter(p => p.aisle === 'C' && p.shelf === raf.toString() && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse)));
                           const hasItems = items.length > 0;
                           return (
                              <div key={raf} className={`flex-1 rounded border-2 flex flex-col items-center justify-center text-xs font-bold cursor-pointer transition-all hover:scale-[1.02] ${hasItems ? 'bg-emerald-100 border-emerald-500 text-emerald-700 shadow-sm' : 'bg-white border-gray-300 text-gray-400 hover:border-gray-400 hover:bg-gray-50'}`}>
                                 C-{raf}
                                 {hasItems && <span className="bg-emerald-500 text-white text-[9px] px-1.5 rounded-full mt-1">{items.length}</span>}
                              </div>
                           )
                        })}
                     </div>
                     {/* Koridor D */}
                     <div className="flex flex-col h-full gap-2 relative">
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-gray-500">Koridor D</div>
                        {[1, 2, 3, 4, 5].map(raf => {
                           const items = (products || []).filter(p => p.aisle === 'D' && p.shelf === raf.toString() && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse)));
                           const hasItems = items.length > 0;
                           return (
                              <div key={raf} className={`flex-1 rounded border-2 flex flex-col items-center justify-center text-xs font-bold cursor-pointer transition-all hover:scale-[1.02] ${hasItems ? 'bg-emerald-100 border-emerald-500 text-emerald-700 shadow-sm' : 'bg-white border-gray-300 text-gray-400 hover:border-gray-400 hover:bg-gray-50'}`}>
                                 D-{raf}
                                 {hasItems && <span className="bg-emerald-500 text-white text-[9px] px-1.5 rounded-full mt-1">{items.length}</span>}
                              </div>
                           )
                        })}
                     </div>
                   </div>
                </div>
              </div>

              <div className="flex flex-col gap-6">
                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex-1">
                   <h3 className="font-bold text-gray-800 mb-4 flex items-center gap-2"><MapPin className="text-emerald-600" size={20} /> Ürün Konum Yönetimi</h3>
                   <p className="text-xs text-gray-500 mb-6">Ürünlerinizi depo içerisindeki koridor ve raf koordinatlarına atayarak harita üzerinde görselleştirin.</p>
                   
                   <form onSubmit={handleUpdateLocation} className="space-y-4">
                      <div>
                         <label className="block text-sm font-medium text-gray-700 mb-1">Ürün Seçin</label>
                         <select
                           required
                           value={locationForm.productId}
                           onChange={(e) => setLocationForm({...locationForm, productId: e.target.value})}
                           className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                         >
                           <option value="">-- Ürün Seçin --</option>
                           {(products || []).filter(p => !activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse)).map(p => (
                             <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                           ))}
                         </select>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-4">
                         <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Koridor</label>
                            <select
                              required
                              value={locationForm.aisle}
                              onChange={(e) => setLocationForm({...locationForm, aisle: e.target.value})}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                            >
                              <option value="A">Koridor A</option>
                              <option value="B">Koridor B</option>
                              <option value="C">Koridor C</option>
                              <option value="D">Koridor D</option>
                            </select>
                         </div>
                         <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Raf No</label>
                            <select
                              required
                              value={locationForm.shelf}
                              onChange={(e) => setLocationForm({...locationForm, shelf: e.target.value})}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                            >
                              {[1, 2, 3, 4, 5].map(n => <option key={n} value={n.toString()}>{n}</option>)}
                            </select>
                         </div>
                      </div>

                      <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white font-medium rounded-lg text-sm hover:bg-emerald-700 transition-colors shadow-sm mt-4">
                        Konumu Kaydet
                      </button>
                   </form>

                   <div className="mt-8 border-t border-gray-100 pt-6">
                      <h4 className="font-bold text-sm text-gray-800 mb-4">Haritadaki Ürünler</h4>
                      <div className="space-y-3 max-h-[300px] overflow-y-auto hide-scrollbar pr-2">
                        {(products || []).filter(p => p.aisle && p.shelf && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse))).map(p => (
                          <div key={p.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg border border-gray-100">
                             <div>
                                <div className="font-medium text-sm text-gray-800">{p.name}</div>
                                <div className="text-xs text-gray-500">{p.code}</div>
                             </div>
                             <div className="bg-white border border-gray-200 px-2 py-1 rounded shadow-sm text-xs font-bold text-gray-700 flex items-center gap-1">
                               {p.aisle}-{p.shelf}
                             </div>
                          </div>
                        ))}
                        {!(products || []).some(p => p.aisle && p.shelf && (!activeWarehouse || p.warehouse === activeWarehouse || p.warehouseStocks?.some(ws => ws.warehouseId === activeWarehouse))) && (
                          <div className="text-center p-4 text-xs text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                            Henüz konumu belirlenmiş ürün yok.
                          </div>
                        )}
                      </div>
                   </div>
                </div>
              </div>
            </div>
          )}

        </div>
      ) : activeTab === 'el_terminali' ? (
        <div className="bg-gray-900 rounded-xl overflow-hidden shadow-2xl p-4 min-h-[600px] flex flex-col items-center justify-center text-white relative">
          <div className="absolute top-4 left-4 bg-red-600 px-3 py-1 text-xs font-bold uppercase rounded-full shadow-lg border border-red-500 animate-pulse">
            El Terminali Modu
          </div>
          
          {terminalMode ? (
             <div className="w-full max-w-sm space-y-6">
                <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-4">
                   <h3 className="text-xl font-bold">{terminalMode === 'mal_kabul' ? 'Mal Kabul (SKT/Lot)' : terminalMode === 'toplama' ? 'Sipariş Toplama' : terminalMode === 'yazdir' ? 'Kargo/Barkod Yazdır' : 'Sayım Fişi'}</h3>
                   <button onClick={() => setTerminalMode(null)} className="text-gray-400 hover:text-white p-2 bg-gray-800 rounded-full"><X size={20} /></button>
                </div>
                
                <div className="space-y-4">
                    {terminalMessage && (
                       <div className={`p-3 rounded-lg text-sm font-bold border-2 ${terminalMessage.type === 'success' ? 'bg-emerald-900/50 border-emerald-500 text-emerald-400' : 'bg-red-900/50 border-red-500 text-red-400'}`}>
                          {terminalMessage.text}
                       </div>
                    )}

                    {terminalMode === 'toplama' && !selectedOrderId ? (
                        <div className="space-y-3">
                            <label className="block text-sm text-gray-400">Toplanacak Sipariş Seçin</label>
                            <select 
                               className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white outline-none"
                               value={selectedOrderId || ''}
                               onChange={e => {
                                   setSelectedOrderId(e.target.value);
                                   const order = store.orders.find(o => o.id === e.target.value);
                                   if (order) {
                                       setPickingList(order.items.map((item: any) => {
                                           const p = store.products.find(prod => prod.id === item.productId) || products.find(prod => prod.id === item.productId);
                                           return {
                                               id: item.productId,
                                               name: item.productName,
                                               aisle: p?.aisle || 'A',
                                               shelf: p?.shelf ? parseInt(p.shelf) : 1,
                                               qty: item.quantity,
                                               picked: false
                                           };
                                       }));
                                       setTerminalMessage(null);
                                   }
                               }}
                            >
                               <option value="">Sipariş Seçiniz...</option>
                               {store.orders.filter(o => o.status === OrderStatus.PENDING || o.status === OrderStatus.PREPARED).map(o => (
                                   <option key={o.id} value={o.id}>{o.id} - {o.customerName}</option>
                               ))}
                            </select>
                        </div>
                    ) : (
                        <>
                            <div>
                                <label className="block text-sm text-gray-400 mb-2">Barkod Okutunuz</label>
                                <div className="flex gap-2">
                                   <input 
                                      type="text" 
                                      autoFocus
                                      value={barcodeInput}
                                      onChange={e => setBarcodeInput(e.target.value)}
                                      onKeyDown={e => {
                                          if (e.key === 'Enter' && barcodeInput.trim()) {
                                              handleTerminalScan(barcodeInput.trim());
                                          }
                                      }}
                                      className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-lg font-mono focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                                      placeholder="||||||||||||||||||||"
                                   />
                                   <button 
                                     onClick={() => setIsScanning(true)}
                                     className="bg-gray-800 border border-gray-700 p-3 rounded-xl text-emerald-400 hover:bg-gray-700 transition-colors"
                                   >
                                     <Camera size={24} />
                                   </button>
                                </div>
                            </div>
                            
                            {terminalMode === 'toplama' && selectedOrderId ? (
                                <div className="bg-gray-800 rounded-xl p-4 border border-gray-700 mt-4 max-h-[300px] overflow-y-auto">
                                    <div className="flex justify-between items-center mb-3">
                                       <h4 className="font-bold text-emerald-400">Toplanacak Ürünler</h4>
                                       <span className="text-xs bg-gray-700 px-2 py-1 rounded-lg">
                                          {pickingList.filter(p => p.picked).length} / {pickingList.length}
                                       </span>
                                    </div>
                                    <div className="space-y-2">
                                        {pickingList.map(item => (
                                            <div key={item.id} className={`flex items-center justify-between p-3 rounded-lg border ${item.picked ? 'bg-emerald-900/30 border-emerald-800 text-gray-400' : 'bg-gray-700/50 border-gray-600 text-white'}`}>
                                                <div className="flex items-center gap-3">
                                                    {item.picked ? <CheckSquare size={18} className="text-emerald-500" /> : <Box size={18} className="text-gray-400" />}
                                                    <div>
                                                        <div className={`font-medium ${item.picked ? 'line-through' : ''}`}>{item.name}</div>
                                                        <div className="text-xs text-gray-500">Miktar: {item.qty}</div>
                                                    </div>
                                                </div>
                                                {!item.picked && (
                                                    <div className="text-xs font-bold bg-gray-900 px-2 py-1 rounded text-gray-300">
                                                        {item.aisle}-{item.shelf}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    {pickingList.length > 0 && pickingList.every(p => p.picked) && (
                                        <button 
                                          disabled={isCompletingPicking}
                                          className={`w-full mt-4 p-3 text-white text-center font-bold rounded-lg transition-colors flex items-center justify-center gap-2 ${
                                            isCompletingPicking ? 'bg-emerald-400 cursor-not-allowed' : 'bg-emerald-600 cursor-pointer hover:bg-emerald-500'
                                          }`} 
                                          onClick={() => {
                                           setIsCompletingPicking(true);
                                           
                                           // Siparişin durumunu Hazır olarak güncelle
                                           const order = store.orders.find(o => o.id === selectedOrderId);
                                           if (order) {
                                               store.setOrders?.((prev: any) => (prev || []).map(o => o.id === order.id ? { ...o, status: OrderStatus.PREPARED } : o));
                                           }

                                           setTerminalMessage({ text: 'Sipariş başarıyla toplandı ve hazır!', type: 'success' });
                                           setTimeout(() => {
                                              setIsCompletingPicking(false);
                                              setTerminalMode(null);
                                              setSelectedOrderId(null);
                                              setPickingList([]);
                                           }, 1500);
                                        }}>
                                            {isCompletingPicking ? (
                                              <>
                                                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                                İşleniyor...
                                              </>
                                            ) : (
                                              'Siparişi Tamamla'
                                            )}
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="bg-gray-800 rounded-xl p-4 border border-gray-700 min-h-[200px] flex items-center justify-center text-gray-500 text-sm text-center">
                                    Bekleniyor...
                                </div>
                            )}
                        </>
                    )}
                </div>
             </div>
          ) : (
             <div className="w-full max-w-sm space-y-6">
                 <div className="text-center space-y-2 mb-8">
                   <ScanBarcode size={64} className="mx-auto text-emerald-400 mb-4" />
                   <h3 className="text-2xl font-black tracking-tight">WMS Mobil</h3>
                   <p className="text-gray-400 text-sm">Seri/Lot okutmak için barkod tarayın.</p>
                 </div>
                 
                 <button onClick={() => setTerminalMode('mal_kabul')} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-6 rounded-2xl shadow-xl border-b-4 border-blue-800 active:border-b-0 active:translate-y-1 transition-all flex items-center justify-center gap-3 text-lg">
                    <ArrowRight size={24} /> Mal Kabul (SKT/Lot)
                 </button>
                 <button onClick={() => setTerminalMode('toplama')} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-6 rounded-2xl shadow-xl border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 transition-all flex items-center justify-center gap-3 text-lg">
                    <Truck size={24} /> Sipariş Toplama
                 </button>
                 <button onClick={() => setTerminalMode('yazdir')} className="w-full bg-amber-500 hover:bg-amber-400 text-white font-bold py-6 rounded-2xl shadow-xl border-b-4 border-amber-700 active:border-b-0 active:translate-y-1 transition-all flex items-center justify-center gap-3 text-lg">
                    <Box size={24} /> Kargo Fişi / Barkod Yazdır
                 </button>
                 <button onClick={() => setTerminalMode('sayim')} className="w-full bg-gray-700 hover:bg-gray-600 text-gray-200 font-bold py-6 rounded-2xl shadow-xl border-b-4 border-gray-900 active:border-b-0 active:translate-y-1 transition-all flex items-center justify-center gap-3 text-lg">
                    <Layers size={24} /> Sayım Fişi
                 </button>
             </div>
          )}
          {/* Scanner Modal */}
          {isScanning && (
            <div className="fixed inset-0 bg-black/80 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col text-black">
                <div className="p-4 border-b flex justify-between items-center bg-gray-50">
                   <h3 className="font-bold text-gray-800 text-lg flex items-center gap-2">
                     <Camera className="text-emerald-600" size={24} />
                     Kamera ile Barkod Okut
                   </h3>
                   <button 
                     onClick={() => setIsScanning(false)} 
                     className="text-gray-500 hover:text-red-500 hover:bg-red-50 p-1 rounded-lg transition-colors"
                   >
                      <X size={24} />
                   </button>
                </div>
                <div className="p-0 bg-black relative">
                   <div id="depo-barcode-reader" className="w-full border-none"></div>
                </div>
                <div className="p-4 text-center text-sm text-gray-600 bg-gray-50 font-medium">
                   Kameranızı ürün veya sipariş barkoduna doğru tutun.<br/>
                   Ürün bulunduğunda otomatik olarak toplanacaktır.
                </div>
              </div>
            </div>
          )}
        </div>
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
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium flex items-center gap-2"
                 >
                  <Truck size={18} /> Kargoya Verildi Olarak İşaretle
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
    </div>
  );
};
