import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  History,
  Layers,
  MapPin,
  Minus,
  Navigation,
  Package,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Trash2,
  Truck,
  Volume2,
  VolumeX,
  Warehouse as WarehouseIcon,
  X,
  AlertTriangle,
} from 'lucide-react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import toast from 'react-hot-toast';
import { Order, OrderStatus, Product, Warehouse } from '../types';
import { api } from '../lib/api';
import { isProductActive, PASSIVE_PRODUCT_MESSAGE } from '../lib/statusUtils';
import { BarcodePrintItem } from '../lib/barcodeLabelTemplates';

type TerminalMode = 'toplama' | 'mal_kabul' | 'sayim' | 'yazdir';

interface PickingItem {
  id: string;
  name: string;
  code: string;
  aisle: string;
  shelf: number;
  hasLocation: boolean;
  qty: number;
  picked: boolean;
}

interface CountSessionItem {
  productId: string;
  name: string;
  code: string;
  unit: string;
  systemStock: number;
  countedQty: number;
}

interface ReceiptLogItem {
  id: string;
  time: string;
  productName: string;
  code: string;
  qty: number;
  warehouse: string;
  location: string;
  serial?: string;
}

interface TerminalActivity {
  id: string;
  time: string;
  mode: TerminalMode;
  summary: string;
  status: 'success' | 'error' | 'info';
}

interface HandheldTerminalViewProps {
  products: Product[];
  warehouses: Warehouse[];
  orders: Order[];
  defaultWarehouse: string;
  canEdit: boolean;
  operatorName: string;
  onProductPersisted: (product: Product) => void;
  onOrderPersisted: (order: Order) => void;
  onOpenBarcodePrint: (items: BarcodePrintItem[]) => void;
  resolveWarehouseDisplayName: (whRef?: string) => string;
  getProductStockInWarehouse: (product: Product, whName: string) => number;
  getProductAisleShelf: (product: Product, whName?: string) => { aisle: string; shelf: string };
}

const AISLES = ['A', 'B', 'C', 'D'] as const;
const SHELVES = [1, 2, 3, 4, 5] as const;
const AISLE_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

function formatClock(date: Date): string {
  return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const HandheldTerminalView: React.FC<HandheldTerminalViewProps> = ({
  products,
  warehouses,
  orders,
  defaultWarehouse,
  canEdit,
  operatorName,
  onProductPersisted,
  onOrderPersisted,
  onOpenBarcodePrint,
  resolveWarehouseDisplayName,
  getProductStockInWarehouse,
  getProductAisleShelf,
}) => {
  const [terminalMode, setTerminalMode] = useState<TerminalMode | null>(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>(
    defaultWarehouse && defaultWarehouse !== 'ALL'
      ? defaultWarehouse
      : warehouses[0]?.name || 'Ana Depo'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [isScanningCamera, setIsScanningCamera] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [scanCount, setScanCount] = useState<number>(0);
  const [activityLog, setActivityLog] = useState<TerminalActivity[]>([]);

  // Mode 1: Sipariş Toplama
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [pickingList, setPickingList] = useState<PickingItem[]>([]);
  const [isRouteOptimized, setIsRouteOptimized] = useState<boolean>(false);
  const [isCompletingOrder, setIsCompletingOrder] = useState<boolean>(false);

  // Mode 2: Mal Kabul
  const [receivingProduct, setReceivingProduct] = useState<Product | null>(null);
  const [receiveQty, setReceiveQty] = useState<number>(1);
  const [receiveSerial, setReceiveSerial] = useState<string>('');
  const [receiveAisle, setReceiveAisle] = useState<string>('');
  const [receiveShelf, setReceiveShelf] = useState<string>('');
  const [isSavingReceive, setIsSavingReceive] = useState<boolean>(false);
  const [receiptLogs, setReceiptLogs] = useState<ReceiptLogItem[]>([]);

  // Mode 3: Sayım Fişi
  const [countItems, setCountItems] = useState<CountSessionItem[]>([]);
  const [isCommittingCount, setIsCommittingCount] = useState<boolean>(false);

  // Mode 4: Etiket Yazdır Kuyruğu
  const [printQueue, setPrintQueue] = useState<Array<{ productId: string; quantity: number }>>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if ((!selectedWarehouse || selectedWarehouse === 'ALL') && warehouses.length > 0) {
      setSelectedWarehouse(warehouses[0].name);
    }
  }, [warehouses, selectedWarehouse]);

  const playTone = (type: 'success' | 'error') => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'success') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(920, ctx.currentTime);
        osc.frequency.setValueAtTime(1240, ctx.currentTime + 0.06);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.16);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        gain.gain.setValueAtTime(0.09, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.24);
      }
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 300);
    } catch {
      // AudioContext blocked or unsupported
    }
  };

  const pushActivity = (mode: TerminalMode, summary: string, status: 'success' | 'error' | 'info') => {
    setActivityLog((prev) =>
      [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          time: formatClock(new Date()),
          mode,
          summary,
          status,
        },
        ...prev,
      ].slice(0, 12)
    );
  };

  const pickableOrders = useMemo(
    () =>
      (orders || [])
        .filter((o) => o.status === OrderStatus.PENDING || o.status === OrderStatus.PREPARED)
        .slice()
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
    [orders]
  );

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  const rackOccupancyMap = useMemo(() => {
    const map = new Map<string, { count: number; totalStock: number; critical: boolean }>();
    for (const p of products) {
      const loc = getProductAisleShelf(p, selectedWarehouse);
      if (!loc.aisle || !loc.shelf) continue;
      const key = `${loc.aisle}-${loc.shelf}`;
      const st = getProductStockInWarehouse(p, selectedWarehouse);
      const minSt = Number(p.minStock) || 0;
      const isCrit = st <= 0 || (minSt > 0 && st <= minSt);
      const cur = map.get(key) || { count: 0, totalStock: 0, critical: false };
      map.set(key, {
        count: cur.count + 1,
        totalStock: cur.totalStock + st,
        critical: cur.critical || isCrit,
      });
    }
    return map;
  }, [products, selectedWarehouse, getProductAisleShelf, getProductStockInWarehouse]);

  const locatedRatio = useMemo(() => {
    if (products.length === 0) return 0;
    const located = products.filter((p) => {
      const loc = getProductAisleShelf(p, selectedWarehouse);
      return Boolean(loc.aisle && loc.shelf);
    }).length;
    return Math.round((located / products.length) * 100);
  }, [products, selectedWarehouse, getProductAisleShelf]);

  const findProductByCode = (raw: string): Product | undefined => {
    const q = raw.trim().toLocaleLowerCase('tr-TR');
    if (!q) return undefined;
    return (
      products.find(
        (p) =>
          String(p.barcode || '').trim().toLocaleLowerCase('tr-TR') === q ||
          String(p.code || '').trim().toLocaleLowerCase('tr-TR') === q ||
          String(p.sku || '').trim().toLocaleLowerCase('tr-TR') === q ||
          String(p.id || '').trim().toLocaleLowerCase('tr-TR') === q ||
          (Array.isArray(p.serials) && p.serials.some((s) => String(s).trim().toLocaleLowerCase('tr-TR') === q))
      ) ||
      products.find(
        (p) =>
          String(p.name || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.barcode || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.code || '').toLocaleLowerCase('tr-TR').includes(q)
      )
    );
  };

  const quickSuggestions = useMemo(() => {
    const q = barcodeInput.trim().toLocaleLowerCase('tr-TR');
    if (q.length < 2) return [];
    return products
      .filter(
        (p) =>
          String(p.barcode || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.code || '').toLocaleLowerCase('tr-TR').includes(q) ||
          String(p.name || '').toLocaleLowerCase('tr-TR').includes(q)
      )
      .slice(0, 5);
  }, [barcodeInput, products]);

  const startOrderPicking = (order: Order) => {
    setSelectedOrderId(order.id);
    const items: PickingItem[] = (order.items || []).map((item) => {
      const prd = products.find((p) => p.id === item.productId);
      const loc = prd ? getProductAisleShelf(prd, selectedWarehouse) : { aisle: '', shelf: '' };
      return {
        id: item.productId,
        name: item.productName || prd?.name || item.productId,
        code: prd?.barcode || prd?.code || item.productId,
        aisle: loc.aisle || 'A',
        shelf: loc.shelf ? parseInt(loc.shelf, 10) || 1 : 1,
        hasLocation: Boolean(loc.aisle && loc.shelf),
        qty: Number(item.quantity) || 1,
        picked: false,
      };
    });
    setPickingList(items);
    setIsRouteOptimized(false);
    setFeedback({ text: `Sipariş #${order.id} yüklendi (${items.length} kalem). Barkod okutmaya başlayın.`, type: 'info' });
    pushActivity('toplama', `Sipariş #${order.id} toplama oturumu başlatıldı`, 'info');
  };

  const optimizePickingRoute = () => {
    setPickingList((prev) => {
      const sorted = [...prev].sort((a, b) => {
        if (a.picked !== b.picked) return a.picked ? 1 : -1;
        if (a.hasLocation !== b.hasLocation) return a.hasLocation ? -1 : 1;
        const aIdx = AISLE_ORDER[a.aisle] ?? 99;
        const bIdx = AISLE_ORDER[b.aisle] ?? 99;
        if (aIdx !== bIdx) return aIdx - bIdx;
        return aIdx % 2 === 0 ? a.shelf - b.shelf : b.shelf - a.shelf;
      });
      return sorted;
    });
    setIsRouteOptimized(true);
    setFeedback({ text: 'S-Tipi koridor rotası optimize edildi (A1→A5, B5→B1, C1→C5, D5→D1).', type: 'info' });
  };

  const togglePickingItem = (productId: string) => {
    setPickingList((prev) =>
      prev.map((it) => {
        if (it.id !== productId) return it;
        const nextPicked = !it.picked;
        playTone('success');
        setFeedback({
          text: nextPicked ? `${it.name} toplandı olarak işaretlendi.` : `${it.name} tekrar beklemeye alındı.`,
          type: nextPicked ? 'success' : 'info',
        });
        return { ...it, picked: nextPicked };
      })
    );
  };

  const handleScanCode = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code || !terminalMode) return;
    setBarcodeInput('');
    setScanCount((c) => c + 1);

    const product = findProductByCode(code);
    if (!product) {
      playTone('error');
      setFeedback({ text: `"${code}" barkoduna/koduna ait ürün bulunamadı.`, type: 'error' });
      pushActivity(terminalMode, `Bulunamadı: ${code}`, 'error');
      return;
    }

    if (terminalMode === 'toplama') {
      if (!selectedOrderId) {
        playTone('error');
        setFeedback({ text: 'Önce toplanacak siparişi seçiniz.', type: 'error' });
        return;
      }
      const targetIdx = pickingList.findIndex((it) => it.id === product.id && !it.picked);
      if (targetIdx > -1) {
        setPickingList((prev) =>
          prev.map((it, i) => (i === targetIdx ? { ...it, picked: true } : it))
        );
        playTone('success');
        setFeedback({ text: `${product.name} (${pickingList[targetIdx].qty} ad.) doğrulandı ve toplandı!`, type: 'success' });
        pushActivity('toplama', `Toplandı: ${product.name}`, 'success');
      } else {
        const alreadyPicked = pickingList.some((it) => it.id === product.id && it.picked);
        playTone('error');
        setFeedback({
          text: alreadyPicked
            ? `${product.name} zaten toplanmış!`
            : `${product.name} bu sipariş listesinde yer almıyor!`,
          type: 'error',
        });
        pushActivity('toplama', `Eşleşmedi: ${product.name}`, 'error');
      }
      return;
    }

    if (terminalMode === 'mal_kabul') {
      const loc = getProductAisleShelf(product, selectedWarehouse);
      setReceivingProduct(product);
      setReceiveQty(1);
      setReceiveSerial('');
      setReceiveAisle(loc.aisle || '');
      setReceiveShelf(loc.shelf || '');
      playTone('success');
      setFeedback({ text: `Mal kabul için seçildi: ${product.name}`, type: 'info' });
      return;
    }

    if (terminalMode === 'sayim') {
      const sysStock = getProductStockInWarehouse(product, selectedWarehouse);
      setCountItems((prev) => {
        const exists = prev.find((c) => c.productId === product.id);
        if (exists) {
          return prev.map((c) =>
            c.productId === product.id ? { ...c, countedQty: c.countedQty + 1 } : c
          );
        }
        return [
          {
            productId: product.id,
            name: product.name,
            code: product.barcode || product.code || product.id,
            unit: product.unit || 'Adet',
            systemStock: sysStock,
            countedQty: 1,
          },
          ...prev,
        ];
      });
      playTone('success');
      setFeedback({ text: `Sayım +1: ${product.name} (Sistem: ${sysStock})`, type: 'success' });
      pushActivity('sayim', `Sayıldı (+1): ${product.name}`, 'success');
      return;
    }

    if (terminalMode === 'yazdir') {
      setPrintQueue((prev) => {
        const exists = prev.find((q) => q.productId === product.id);
        if (exists) {
          return prev.map((q) =>
            q.productId === product.id ? { ...q, quantity: q.quantity + 1 } : q
          );
        }
        return [{ productId: product.id, quantity: 1 }, ...prev];
      });
      playTone('success');
      setFeedback({ text: `Yazdırma kuyruğuna eklendi: ${product.name}`, type: 'success' });
      pushActivity('yazdir', `Etiket eklendi: ${product.name}`, 'success');
    }
  };

  useEffect(() => {
    if (!isScanningCamera) return;
    const scanner = new Html5QrcodeScanner(
      'depo-barcode-reader',
      { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
      false
    );
    scanner.render(
      (decodedText) => {
        scanner.clear().catch(() => {});
        setIsScanningCamera(false);
        handleScanCode(decodedText);
      },
      () => {}
    );
    return () => {
      scanner.clear().catch(() => {});
    };
  }, [isScanningCamera, terminalMode, selectedOrderId, pickingList, products, selectedWarehouse]);

  const handleCompletePickingOrder = async () => {
    if (!selectedOrder) return;
    if (!canEdit) {
      toast.error('Sipariş tamamlamak için depo düzenleme yetkisi gereklidir.');
      return;
    }
    setIsCompletingOrder(true);
    try {
      const updatedOrder: Order = { ...selectedOrder, status: OrderStatus.PREPARED };
      await api.updateOrder(selectedOrder.id, updatedOrder);
      onOrderPersisted(updatedOrder);
      playTone('success');
      toast.success(`Sipariş #${selectedOrder.id} "Hazır" olarak veritabanına kaydedildi.`);
      pushActivity('toplama', `Tamamlandı: Sipariş #${selectedOrder.id}`, 'success');
      setSelectedOrderId(null);
      setPickingList([]);
      setFeedback({ text: `Sipariş #${selectedOrder.id} başarıyla tamamlandı ve sevkiyata aktarıldı.`, type: 'success' });
    } catch (err: any) {
      playTone('error');
      setFeedback({ text: err?.message || 'Sipariş veritabanına kaydedilemedi!', type: 'error' });
      toast.error(err?.message || 'Sipariş veritabanına kaydedilemedi.');
    } finally {
      setIsCompletingOrder(false);
    }
  };

  const handleConfirmReceive = async () => {
    if (!receivingProduct) return;
    if (!canEdit) {
      toast.error('Mal kabul için depo düzenleme yetkisi gereklidir.');
      return;
    }
    if (!isProductActive(receivingProduct)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }
    const qty = Number(receiveQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Lütfen geçerli bir giriş miktarı girin.');
      return;
    }

    const targetWh = selectedWarehouse || warehouses[0]?.name || 'Ana Depo';
    const nextStocks: NonNullable<Product['warehouseStocks']> = Array.isArray(receivingProduct.warehouseStocks)
      ? receivingProduct.warehouseStocks.map((ws) => ({ ...ws }))
      : [];

    if (nextStocks.length === 0 && receivingProduct.warehouse) {
      nextStocks.push({
        warehouseId: receivingProduct.warehouse,
        stock: Number(receivingProduct.stock) || 0,
        aisle: receivingProduct.aisle || '',
        shelf: receivingProduct.shelf || '',
      });
    }

    const idx = nextStocks.findIndex(
      (ws) => ws.warehouseId === targetWh || resolveWarehouseDisplayName(ws.warehouseId) === targetWh
    );
    const cleanAisle = receiveAisle.trim();
    const cleanShelf = receiveShelf.trim();

    if (idx > -1) {
      nextStocks[idx] = {
        ...nextStocks[idx],
        stock: (Number(nextStocks[idx].stock) || 0) + qty,
        aisle: cleanAisle || nextStocks[idx].aisle || '',
        shelf: cleanShelf || nextStocks[idx].shelf || '',
      };
    } else {
      nextStocks.push({
        warehouseId: targetWh,
        stock: qty,
        aisle: cleanAisle,
        shelf: cleanShelf,
      });
    }

    const nextTotalStock = nextStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
    const trimmedSerial = receiveSerial.trim();
    const nextSerials = Array.isArray(receivingProduct.serials) ? [...receivingProduct.serials] : [];
    if (trimmedSerial && !nextSerials.includes(trimmedSerial)) {
      nextSerials.push(trimmedSerial);
    }

    const updatedProduct: Product = {
      ...receivingProduct,
      warehouse: receivingProduct.warehouse || targetWh,
      stock: nextTotalStock,
      aisle: cleanAisle || receivingProduct.aisle || '',
      shelf: cleanShelf || receivingProduct.shelf || '',
      warehouseStocks: nextStocks,
      serials: nextSerials,
    };

    setIsSavingReceive(true);
    try {
      const saved = await api.updateProduct(receivingProduct.id, updatedProduct);
      const merged: Product = {
        ...updatedProduct,
        ...saved,
        stock: nextTotalStock,
        warehouseStocks: nextStocks,
        serials: nextSerials,
      };
      onProductPersisted(merged);
      playTone('success');
      const locLabel = cleanAisle && cleanShelf ? `${cleanAisle}-${cleanShelf}` : '-';
      setReceiptLogs((prev) =>
        [
          {
            id: `${Date.now()}`,
            time: formatClock(new Date()),
            productName: receivingProduct.name,
            code: receivingProduct.barcode || receivingProduct.code || '-',
            qty,
            warehouse: targetWh,
            location: locLabel,
            serial: trimmedSerial || undefined,
          },
          ...prev,
        ].slice(0, 15)
      );
      pushActivity('mal_kabul', `+${qty} ${receivingProduct.name} (${targetWh})`, 'success');
      setFeedback({
        text: `${receivingProduct.name} için +${qty} ${receivingProduct.unit || 'Adet'} (${targetWh}) veritabanına işlendi.`,
        type: 'success',
      });
      toast.success('Mal kabul stoğa işlendi.');
      setReceivingProduct(null);
      setReceiveQty(1);
      setReceiveSerial('');
      inputRef.current?.focus();
    } catch (err: any) {
      playTone('error');
      setFeedback({ text: err?.message || 'Mal kabul kaydedilemedi!', type: 'error' });
      toast.error(err?.message || 'Mal kabul veritabanına yazılamadı.');
    } finally {
      setIsSavingReceive(false);
    }
  };

  const handleCommitCountDifferences = async () => {
    if (!canEdit) {
      toast.error('Sayım farklarını işlemek için depo düzenleme yetkisi gereklidir.');
      return;
    }
    const changed = countItems.filter((item) => item.countedQty !== item.systemStock);
    if (changed.length === 0) {
      setFeedback({ text: 'Tüm sayılan kalemler sistem stoğuyla birebir eşleşiyor.', type: 'info' });
      toast.success('Fark bulunmadı, tüm stoklar güncel.');
      return;
    }

    const targetWh = selectedWarehouse || warehouses[0]?.name || 'Ana Depo';
    setIsCommittingCount(true);
    let updatedCount = 0;
    try {
      for (const item of changed) {
        const prd = products.find((p) => p.id === item.productId);
        if (!prd || !isProductActive(prd)) continue;

        const nextStocks: NonNullable<Product['warehouseStocks']> = Array.isArray(prd.warehouseStocks)
          ? prd.warehouseStocks.map((ws) => ({ ...ws }))
          : [];
        if (nextStocks.length === 0 && prd.warehouse) {
          nextStocks.push({
            warehouseId: prd.warehouse,
            stock: Number(prd.stock) || 0,
            aisle: prd.aisle || '',
            shelf: prd.shelf || '',
          });
        }
        const idx = nextStocks.findIndex(
          (ws) => ws.warehouseId === targetWh || resolveWarehouseDisplayName(ws.warehouseId) === targetWh
        );
        if (idx > -1) {
          nextStocks[idx] = { ...nextStocks[idx], stock: Math.max(0, item.countedQty) };
        } else {
          nextStocks.push({
            warehouseId: targetWh,
            stock: Math.max(0, item.countedQty),
            aisle: prd.aisle || '',
            shelf: prd.shelf || '',
          });
        }
        const nextTotal = nextStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
        const updatedProduct: Product = {
          ...prd,
          warehouse: prd.warehouse || targetWh,
          stock: nextTotal,
          warehouseStocks: nextStocks,
        };
        const saved = await api.updateProduct(prd.id, updatedProduct);
        onProductPersisted({
          ...updatedProduct,
          ...saved,
          stock: nextTotal,
          warehouseStocks: nextStocks,
        });
        updatedCount += 1;
      }

      playTone('success');
      setCountItems((prev) => prev.map((it) => ({ ...it, systemStock: it.countedQty })));
      setFeedback({
        text: `${updatedCount} ürünün sayım farkı ${targetWh} deposu için veritabanına kaydedildi.`,
        type: 'success',
      });
      pushActivity('sayim', `${updatedCount} ürün stoğu sayım fişiyle güncellendi`, 'success');
      toast.success(`${updatedCount} ürünün stoğu veritabanına işlendi.`);
    } catch (err: any) {
      playTone('error');
      setFeedback({ text: err?.message || 'Sayım kaydı sırasında hata oluştu.', type: 'error' });
      toast.error(err?.message || 'Sayım farkları kaydedilemedi.');
    } finally {
      setIsCommittingCount(false);
    }
  };

  const handleOpenPrintStudio = () => {
    const items: BarcodePrintItem[] = printQueue
      .map((entry) => {
        const prd = products.find((p) => p.id === entry.productId);
        return prd ? { product: prd, quantity: entry.quantity } : null;
      })
      .filter((x): x is BarcodePrintItem => Boolean(x));
    if (items.length === 0) {
      toast.error('Yazdırmak için önce en az bir ürün barkodu okutun.');
      return;
    }
    onOpenBarcodePrint(items);
  };

  // Sipariş Toplama Görsel Hesaplamaları
  const pickedCount = pickingList.filter((p) => p.picked).length;
  const totalPickCount = pickingList.length;
  const pickPercent = totalPickCount > 0 ? Math.round((pickedCount / totalPickCount) * 100) : 0;
  const nextPickTarget = pickingList.find((p) => !p.picked) || null;
  const pendingPickRacks = new Set(
    pickingList.filter((p) => !p.picked && p.hasLocation).map((p) => `${p.aisle}-${p.shelf}`)
  );
  const completedPickRacks = new Set(
    pickingList.filter((p) => p.picked && p.hasLocation).map((p) => `${p.aisle}-${p.shelf}`)
  );
  const nextTargetRackKey =
    nextPickTarget && nextPickTarget.hasLocation
      ? `${nextPickTarget.aisle}-${nextPickTarget.shelf}`
      : null;

  const totalPrintLabels = printQueue.reduce((sum, q) => sum + q.quantity, 0);
  const countChangedItems = countItems.filter((c) => c.countedQty !== c.systemStock).length;

  const modeTitleMap: Record<TerminalMode, string> = {
    toplama: 'Sipariş Toplama',
    mal_kabul: 'Mal Kabul & Raf Yerleştirme',
    sayim: 'Fiziki Sayım Fişi',
    yazdir: 'Barkod & Etiket Yazdırma',
  };

  // SVG Ring helper
  const renderProgressRing = (percent: number, strokeClass: string, label: string, sublabel: string) => {
    const r = 34;
    const c = 2 * Math.PI * r;
    const offset = c - (Math.min(100, Math.max(0, percent)) / 100) * c;
    return (
      <div className="flex items-center gap-4">
        <div className="relative w-20 h-20 shrink-0">
          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r={r} fill="none" stroke="currentColor" strokeWidth="7" className="text-slate-800" />
            <circle
              cx="40"
              cy="40"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
              className={`${strokeClass} transition-all duration-300`}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-bold text-white tabular-nums">%{percent}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-white">{label}</div>
          <div className="text-xs text-slate-400 mt-0.5 tabular-nums">{sublabel}</div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
      {/* Üst Konsol Barı */}
      <div className="px-4 sm:px-6 py-3.5 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {terminalMode ? (
            <button
              type="button"
              onClick={() => {
                setTerminalMode(null);
                setFeedback(null);
              }}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200 transition-colors shrink-0"
              aria-label="Ana menüye dön"
            >
              <ArrowLeft size={20} />
            </button>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <ScanBarcode size={20} />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {terminalMode ? modeTitleMap[terminalMode] : 'WMS El Terminali'}
              </h2>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                CANLI DB
              </span>
            </div>
            <div className="text-xs text-slate-400 flex items-center gap-2 truncate">
              <span>Operatör: {operatorName}</span>
              <span>·</span>
              <span className="tabular-nums">Okutma: {scanCount}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-xl px-2.5 h-11">
            <WarehouseIcon size={15} className="text-emerald-400 shrink-0" />
            <select
              value={selectedWarehouse}
              onChange={(e) => setSelectedWarehouse(e.target.value)}
              aria-label="Aktif terminal deposu"
              className="bg-transparent text-xs font-semibold text-slate-100 outline-none pr-1 cursor-pointer"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.name} className="bg-slate-900 text-white">
                  {w.name}
                </option>
              ))}
              {warehouses.length === 0 && (
                <option value="Ana Depo" className="bg-slate-900 text-white">
                  Ana Depo
                </option>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              soundEnabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title="Barkod tarama sesi"
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span className="hidden sm:inline">{soundEnabled ? 'Ses Açık' : 'Sessiz'}</span>
          </button>
        </div>
      </div>

      {/* Hızlı Mod Geçiş Şeridi (Mod içindeyken) */}
      {terminalMode && (
        <div className="px-4 sm:px-6 py-2 bg-slate-900/60 border-b border-slate-800/80 flex items-center gap-2 overflow-x-auto hide-scrollbar">
          {([
            { id: 'toplama', label: 'Sipariş Toplama', icon: Truck },
            { id: 'mal_kabul', label: 'Mal Kabul', icon: ArrowRight },
            { id: 'sayim', label: 'Sayım Fişi', icon: ClipboardList },
            { id: 'yazdir', label: 'Etiket Yazdır', icon: Printer },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = terminalMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTerminalMode(tab.id);
                  setFeedback(null);
                }}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800/70 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ANA GÖVDE */}
      <div className="p-4 sm:p-6">
        {!terminalMode ? (
          /* =================== LAUNCHPAD (ANA EKRAN) =================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Sol: 4 Dokunmatik Görev Kartı */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">Operasyon Modu Seçin</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    El okuyucu veya telefon kamerasıyla doğrudan veritabanına yazan hızlı depo modları.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('toplama');
                    setFeedback(null);
                  }}
                  className="group min-h-[136px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-500/60 hover:bg-slate-900/80 text-left flex flex-col justify-between transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                      <Truck size={24} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 text-emerald-300 tabular-nums">
                      {pickableOrders.length} sipariş
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="text-base font-bold text-white">Sipariş Toplama</div>
                    <div className="text-xs text-slate-400 mt-1">
                      Görsel raf rehberi ve S-tipi rota ile barkod doğrulamalı toplama.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('mal_kabul');
                    setFeedback(null);
                  }}
                  className="group min-h-[136px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-blue-500/60 hover:bg-slate-900/80 text-left flex flex-col justify-between transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                      <ArrowRight size={24} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-blue-500/15 text-blue-300 tabular-nums">
                      {receiptLogs.length} kabul
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="text-base font-bold text-white">Mal Kabul & Raf Girişi</div>
                    <div className="text-xs text-slate-400 mt-1">
                      Ürün barkodu okutarak hızlı stok girişi, seri/lot ve raf atama.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('sayim');
                    setFeedback(null);
                  }}
                  className="group min-h-[136px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-indigo-500/60 hover:bg-slate-900/80 text-left flex flex-col justify-between transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 group-hover:bg-indigo-500 group-hover:text-white transition-colors">
                      <ClipboardList size={24} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-indigo-500/15 text-indigo-300 tabular-nums">
                      {countItems.length} kalem
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="text-base font-bold text-white">Fiziki Sayım Fişi</div>
                    <div className="text-xs text-slate-400 mt-1">
                      Okutarak fiziki sayım yapın, sistem farklarını tek tıkla eşitleyin.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('yazdir');
                    setFeedback(null);
                  }}
                  className="group min-h-[136px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-amber-500/60 hover:bg-slate-900/80 text-left flex flex-col justify-between transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                      <Printer size={24} />
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-amber-500/15 text-amber-300 tabular-nums">
                      {totalPrintLabels} etiket
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="text-base font-bold text-white">Barkod & Etiket Yazdır</div>
                    <div className="text-xs text-slate-400 mt-1">
                      Okutulan ürünleri kuyruğa alıp 7 şablondan anında etiket basın.
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Sağ: Canlı Depo Görselleştirmesi + Son İşlemler */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Canlı Depo Durumu · {selectedWarehouse}
                  </span>
                  <span className="text-xs font-mono text-emerald-400 tabular-nums">
                    {rackOccupancyMap.size}/20 raf dolu
                  </span>
                </div>

                {renderProgressRing(
                  locatedRatio,
                  'text-emerald-500',
                  'Raf Adresleme Oranı',
                  `${products.length} ürün kartından %${locatedRatio} oranında raf tanımlı`
                )}

                {/* Mini 4x5 Görsel Raf Matrisi */}
                <div>
                  <div className="grid grid-cols-4 gap-1.5 mb-1.5">
                    {AISLES.map((a) => (
                      <div key={a} className="text-center text-[10px] font-mono font-bold text-slate-500">
                        KOR.{a}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {AISLES.map((aisle) => (
                      <div key={aisle} className="flex flex-col gap-1.5">
                        {SHELVES.map((shelf) => {
                          const key = `${aisle}-${shelf}`;
                          const info = rackOccupancyMap.get(key);
                          return (
                            <div
                              key={key}
                              title={info ? `${key}: ${info.count} ürün (${info.totalStock} ad.)` : `${key}: Boş`}
                              className={`h-8 rounded-lg border flex items-center justify-between px-2 text-[10px] font-mono ${
                                info
                                  ? info.critical
                                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                                    : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                                  : 'bg-slate-950/70 border-slate-800 text-slate-600'
                              }`}
                            >
                              <span className="font-bold">{key}</span>
                              {info && <span className="tabular-nums font-bold">{info.count}</span>}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Oturum Hareket Günlüğü */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <History size={13} /> Oturum Hareketleri
                  </span>
                  {activityLog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActivityLog([])}
                      className="text-[11px] text-slate-500 hover:text-slate-300"
                    >
                      Temizle
                    </button>
                  )}
                </div>
                {activityLog.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    Henüz terminal işlemi yapılmadı.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {activityLog.map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800/80 text-xs"
                      >
                        <span
                          className={`truncate ${
                            act.status === 'success'
                              ? 'text-emerald-300'
                              : act.status === 'error'
                                ? 'text-rose-300'
                                : 'text-slate-300'
                          }`}
                        >
                          {act.summary}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                          {act.time}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* =================== AKTİF MOD ÇALIŞMA ALANI =================== */
          <div className="space-y-5">
            {/* Bildirim Şeridi */}
            {feedback && (
              <div
                className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : feedback.type === 'error'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : 'bg-blue-500/15 border-blue-500/40 text-blue-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {feedback.type === 'success' ? (
                    <CheckCircle2 size={18} className="shrink-0" />
                  ) : feedback.type === 'error' ? (
                    <AlertTriangle size={18} className="shrink-0" />
                  ) : (
                    <ScanBarcode size={18} className="shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="p-1 text-current opacity-70 hover:opacity-100"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Barkod Tarama Barı (Sipariş Toplama'da sipariş seçilince, diğer tüm modlarda her zaman görünür) */}
            {(terminalMode !== 'toplama' || selectedOrderId) && (
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <ScanBarcode size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                    <input
                      ref={inputRef}
                      type="text"
                      autoFocus
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && barcodeInput.trim()) {
                          e.preventDefault();
                          handleScanCode(barcodeInput);
                        }
                      }}
                      placeholder="Barkod okutun, ürün kodu veya ad yazıp Enter'a basın..."
                      className="w-full h-12 pl-10 pr-4 bg-slate-950 border border-slate-700 rounded-xl text-base font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => barcodeInput.trim() && handleScanCode(barcodeInput)}
                    className="h-12 px-4 sm:px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors shrink-0"
                  >
                    Okut
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsScanningCamera(true)}
                    className="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-400 inline-flex items-center gap-2 font-semibold text-sm transition-colors shrink-0"
                  >
                    <Camera size={20} />
                    <span className="hidden sm:inline">Kamera</span>
                  </button>
                </div>

                {/* Hızlı dokunmatik eşleşme çipleri */}
                {quickSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {quickSuggestions.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleScanCode(p.barcode || p.code || p.id)}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600/20 border border-slate-700 hover:border-emerald-500/50 text-xs text-slate-200 inline-flex items-center gap-2 transition-colors"
                      >
                        <span className="font-medium truncate max-w-[180px]">{p.name}</span>
                        <span className="font-mono text-[11px] text-emerald-400">{p.barcode || p.code}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ---------------- MOD 1: SİPARİŞ TOPLAMA ---------------- */}
            {terminalMode === 'toplama' && (
              !selectedOrderId ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-200">Toplanacak Siparişi Seçin ({pickableOrders.length})</h3>
                  </div>
                  {pickableOrders.length === 0 ? (
                    <div className="p-10 rounded-2xl bg-slate-900 border border-dashed border-slate-800 text-center text-slate-400 text-sm">
                      Toplanacak bekleyen veya hazırlanan sipariş bulunmuyor.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {pickableOrders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => startOrderPicking(order)}
                          className="min-h-[84px] p-4 rounded-2xl bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/60 text-left flex items-center justify-between gap-4 transition-all active:scale-[0.99]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-emerald-400 text-sm">#{order.id}</span>
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                                {order.status}
                              </span>
                            </div>
                            <div className="text-sm font-semibold text-white truncate mt-1">
                              {order.customerName}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                              {(order.items || []).length} kalem · {order.date ? new Date(order.date).toLocaleDateString('tr-TR') : '-'}
                            </div>
                          </div>
                          <ArrowRight size={20} className="text-slate-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Sol: Hedef Kartı + Kalem Listesi */}
                  <div className="lg:col-span-7 space-y-4">
                    {/* İlerleme & Sipariş Üst Bilgi */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                      {renderProgressRing(
                        pickPercent,
                        'text-emerald-500',
                        `Sipariş #${selectedOrderId}`,
                        `${selectedOrder?.customerName || ''} · ${pickedCount}/${totalPickCount} kalem toplandı`
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={optimizePickingRoute}
                          className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                            isRouteOptimized
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          <Navigation size={15} />
                          S-Rota Sırala
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrderId(null);
                            setPickingList([]);
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300"
                        >
                          Değiştir
                        </button>
                      </div>
                    </div>

                    {/* Aktif Hedef Spotlight */}
                    {nextPickTarget && (
                      <div className="p-5 rounded-2xl bg-emerald-950/50 border-2 border-emerald-500/60 flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                            Sıradaki Hedef Ürün
                          </div>
                          <div className="text-lg font-bold text-white mt-1 truncate">{nextPickTarget.name}</div>
                          <div className="text-xs text-slate-300 mt-1 font-mono flex items-center gap-3">
                            <span>Kod: {nextPickTarget.code}</span>
                            <span className="font-bold text-emerald-300 tabular-nums">Miktar: {nextPickTarget.qty} ad.</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="px-4 py-2 rounded-xl bg-slate-950 border border-emerald-500/50 text-center">
                            <div className="text-[10px] font-semibold uppercase text-slate-400">RAF</div>
                            <div className="text-xl font-black font-mono text-emerald-400">
                              {nextPickTarget.hasLocation ? `${nextPickTarget.aisle}-${nextPickTarget.shelf}` : 'YOK'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => togglePickingItem(nextPickTarget.id)}
                            className="min-h-[52px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Check size={18} /> Topla
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Kalem Kontrol Listesi */}
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {pickingList.map((item) => {
                        const isNext = nextPickTarget?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => togglePickingItem(item.id)}
                            className={`w-full min-h-[60px] p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                              item.picked
                                ? 'bg-emerald-950/30 border-emerald-800/60 text-slate-400'
                                : isNext
                                  ? 'bg-slate-800/90 border-emerald-500/60 text-white'
                                  : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-white'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {item.picked ? (
                                <CheckSquare size={20} className="text-emerald-400 shrink-0" />
                              ) : (
                                <Box size={20} className="text-slate-400 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className={`text-sm font-semibold truncate ${item.picked ? 'line-through opacity-75' : ''}`}>
                                  {item.name}
                                </div>
                                <div className="text-xs text-slate-400 font-mono tabular-nums">
                                  Miktar: {item.qty} · {item.code}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold shrink-0 ${
                                item.picked
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : item.hasLocation
                                    ? 'bg-slate-950 border border-slate-700 text-amber-300'
                                    : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {item.picked ? 'TAMAM' : item.hasLocation ? `${item.aisle}-${item.shelf}` : 'KONUMSUZ'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Tamamla CTA */}
                    {totalPickCount > 0 && pickedCount === totalPickCount && (
                      <button
                        type="button"
                        disabled={isCompletingOrder}
                        onClick={handleCompletePickingOrder}
                        className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle2 size={18} />
                        {isCompletingOrder ? 'Veritabanına Kaydediliyor...' : 'Siparişi Hazır Olarak Tamamla'}
                      </button>
                    )}
                  </div>

                  {/* Sağ: Canlı Görsel Raf Rehberi */}
                  <div className="lg:col-span-5 p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                          <MapPin size={14} className="text-emerald-400" /> Görsel Toplama Haritası
                        </h4>
                        <span className="text-[11px] font-mono text-slate-400">
                          {nextTargetRackKey ? `Hedef: ${nextTargetRackKey}` : 'Tümü Tamam'}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-2 mb-2">
                        {AISLES.map((a) => (
                          <div key={a} className="text-center text-[11px] font-mono font-bold text-slate-500">
                            KOR.{a}
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {AISLES.map((aisle) => (
                          <div key={aisle} className="flex flex-col gap-2">
                            {SHELVES.map((shelf) => {
                              const key = `${aisle}-${shelf}`;
                              const isTarget = key === nextTargetRackKey;
                              const isPending = pendingPickRacks.has(key);
                              const isDone = completedPickRacks.has(key) && !isPending;
                              return (
                                <div
                                  key={key}
                                  className={`h-12 rounded-xl border-2 flex flex-col items-center justify-center font-mono text-xs font-bold transition-all ${
                                    isTarget
                                      ? 'bg-emerald-500/25 border-emerald-400 text-white ring-2 ring-emerald-400/50'
                                      : isPending
                                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                                        : isDone
                                          ? 'bg-teal-500/15 border-teal-600/50 text-teal-300'
                                          : 'bg-slate-950/70 border-slate-800 text-slate-600'
                                  }`}
                                >
                                  <span>{key}</span>
                                  {isTarget && <span className="text-[9px] text-emerald-300 font-sans">HEDEF</span>}
                                  {!isTarget && isDone && <Check size={11} className="text-teal-400" />}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400" /> Sıradaki Hedef
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" /> Bekleyen Raf
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-teal-500" /> Toplandı
                      </span>
                    </div>
                  </div>
                </div>
              )
            )}

            {/* ---------------- MOD 2: MAL KABUL ---------------- */}
            {terminalMode === 'mal_kabul' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 p-5 rounded-2xl bg-slate-900 border border-slate-800">
                  {receivingProduct ? (
                    <div className="space-y-5">
                      <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
                        <div>
                          <div className="text-xs font-mono text-blue-400">{receivingProduct.barcode || receivingProduct.code}</div>
                          <h4 className="text-lg font-bold text-white mt-0.5">{receivingProduct.name}</h4>
                          <div className="text-xs text-slate-400 mt-1 tabular-nums">
                            {selectedWarehouse} mevcut stok:{' '}
                            <strong className="text-white">
                              {getProductStockInWarehouse(receivingProduct, selectedWarehouse)} {receivingProduct.unit || 'Adet'}
                            </strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReceivingProduct(null)}
                          className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
                        >
                          <X size={18} />
                        </button>
                      </div>

                      {/* Dokunmatik Miktar Seçici */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-2">Kabul Miktarı ({receivingProduct.unit || 'Adet'})</label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReceiveQty((q) => Math.max(1, q - 1))}
                            className="h-12 w-12 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                          >
                            <Minus size={18} />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={receiveQty}
                            onChange={(e) => setReceiveQty(Math.max(1, Number(e.target.value) || 1))}
                            className="flex-1 h-12 rounded-xl bg-slate-950 border border-slate-700 text-center text-xl font-bold font-mono text-white outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => setReceiveQty((q) => q + 1)}
                            className="h-12 w-12 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                          >
                            <Plus size={18} />
                          </button>
                        </div>
                      </div>

                      {/* Seri/Lot ve Raf Konumu */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-1">
                          <label className="block text-xs font-semibold text-slate-400 mb-1.5">Lot / Seri No (Ops.)</label>
                          <input
                            type="text"
                            value={receiveSerial}
                            onChange={(e) => setReceiveSerial(e.target.value)}
                            placeholder="LOT-2026..."
                            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white outline-none focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-400 mb-1.5">Koridor</label>
                          <select
                            value={receiveAisle}
                            onChange={(e) => setReceiveAisle(e.target.value)}
                            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-blue-500"
                          >
                            <option value="">Değiştirme</option>
                            {AISLES.map((a) => (
                              <option key={a} value={a}>Koridor {a}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-400 mb-1.5">Raf No</label>
                          <select
                            value={receiveShelf}
                            onChange={(e) => setReceiveShelf(e.target.value)}
                            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white outline-none focus:border-blue-500"
                          >
                            <option value="">Değiştirme</option>
                            {SHELVES.map((s) => (
                              <option key={s} value={String(s)}>Raf {s}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canEdit || isSavingReceive}
                        onClick={handleConfirmReceive}
                        className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle2 size={18} />
                        {isSavingReceive ? 'Veritabanına İşleniyor...' : `Mal Kabulü Onayla (+${receiveQty} ${receivingProduct.unit || 'Adet'})`}
                      </button>
                    </div>
                  ) : (
                    <div className="py-12 flex flex-col items-center justify-center text-center text-slate-400">
                      <Package size={44} className="mb-3 opacity-40 text-blue-400" />
                      <div className="text-sm font-semibold text-slate-200">Mal Kabul için Ürün Okutun</div>
                      <p className="text-xs text-slate-400 mt-1 max-w-xs">
                        Yukarıdaki barkod kutusundan veya kameradan ürün okuttuğunuzda stok girişi, seri/lot ve raf yerleştirme formu açılır.
                      </p>
                    </div>
                  )}
                </div>

                {/* Sağ: Oturum Mal Kabul Geçmişi */}
                <div className="lg:col-span-5 p-5 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Onaylanan Mal Kabuller ({receiptLogs.length})
                    </h4>
                  </div>
                  {receiptLogs.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                      Bu oturumda işlenen mal kabuller burada listelenir.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {receiptLogs.map((log) => (
                        <div key={log.id} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">{log.productName}</div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {log.warehouse} · Raf: {log.location}{log.serial ? ` · ${log.serial}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 font-mono font-bold text-xs tabular-nums">
                              +{log.qty}
                            </span>
                            <div className="text-[10px] text-slate-500 font-mono mt-1">{log.time}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- MOD 3: FİZİKİ SAYIM FİŞİ ---------------- */}
            {terminalMode === 'sayim' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white">Sayım Listesi · {selectedWarehouse}</h4>
                    {countItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCountItems([])}
                        className="text-xs text-slate-400 hover:text-rose-400"
                      >
                        Listeyi Temizle
                      </button>
                    )}
                  </div>

                  {countItems.length === 0 ? (
                    <div className="py-12 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
                      <Layers size={40} className="mx-auto mb-2.5 opacity-40 text-indigo-400" />
                      <div className="text-sm font-semibold text-slate-200">Sayıma Başlamak İçin Barkod Okutun</div>
                      <p className="text-xs text-slate-500 mt-1">
                        Aynı barkodu her okuttuğunuzda sayım adedi otomatik +1 artar.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                      {countItems.map((item) => {
                        const diff = item.countedQty - item.systemStock;
                        const diffCls =
                          diff === 0
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : diff > 0
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30';
                        return (
                          <div
                            key={item.productId}
                            className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-white truncate">{item.name}</div>
                              <div className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                                Sistem: <strong className="text-slate-200">{item.systemStock}</strong> {item.unit} · {item.code}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setCountItems((prev) =>
                                    prev.map((c) =>
                                      c.productId === item.productId
                                        ? { ...c, countedQty: Math.max(0, c.countedQty - 1) }
                                        : c
                                    )
                                  )
                                }
                                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                              >
                                <Minus size={15} />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={item.countedQty}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setCountItems((prev) =>
                                    prev.map((c) =>
                                      c.productId === item.productId ? { ...c, countedQty: val } : c
                                    )
                                  );
                                }}
                                className="w-16 h-10 rounded-lg bg-slate-900 border border-slate-700 text-center font-mono font-bold text-white text-sm outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCountItems((prev) =>
                                    prev.map((c) =>
                                      c.productId === item.productId
                                        ? { ...c, countedQty: c.countedQty + 1 }
                                        : c
                                    )
                                  )
                                }
                                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                              >
                                <Plus size={15} />
                              </button>

                              <span className={`px-2.5 py-1.5 rounded-lg border font-mono text-xs font-bold tabular-nums min-w-[68px] text-center ${diffCls}`}>
                                {diff === 0 ? 'Eşit' : diff > 0 ? `+${diff}` : String(diff)}
                              </span>

                              <button
                                type="button"
                                onClick={() =>
                                  setCountItems((prev) => prev.filter((c) => c.productId !== item.productId))
                                }
                                className="w-10 h-10 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Sağ: Sayım Özeti ve Veritabanına İşleme */}
                <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Sayım Özeti</h4>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Sayılan Ürün</div>
                        <div className="text-xl font-bold text-white mt-1 tabular-nums">{countItems.length}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Farklı Kalem</div>
                        <div className={`text-xl font-bold mt-1 tabular-nums ${countChangedItems > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {countChangedItems}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Onaylandığında yalnızca fark tespit edilen ürünlerin <strong>{selectedWarehouse}</strong> stokları ve toplam stokları MySQL veritabanında güncellenir.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!canEdit || countItems.length === 0 || isCommittingCount}
                    onClick={handleCommitCountDifferences}
                    className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 size={18} />
                    {isCommittingCount
                      ? 'Farklar İşleniyor...'
                      : `Sayım Farklarını İşle (${countChangedItems})`}
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- MOD 4: BARKOD & ETİKET YAZDIR ---------------- */}
            {terminalMode === 'yazdir' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white">Etiket Yazdırma Kuyruğu ({printQueue.length} ürün)</h4>
                    {printQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPrintQueue([])}
                        className="text-xs text-slate-400 hover:text-rose-400"
                      >
                        Kuyruğu Temizle
                      </button>
                    )}
                  </div>

                  {printQueue.length === 0 ? (
                    <div className="py-12 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
                      <Printer size={40} className="mx-auto mb-2.5 opacity-40 text-amber-400" />
                      <div className="text-sm font-semibold text-slate-200">Yazdırılacak Ürünleri Okutun</div>
                      <p className="text-xs text-slate-500 mt-1">
                        Her barkod okutmada ürün kuyruğa eklenir; ardından 7 şablonlu yazdırma stüdyosundan topluca yazdırabilirsiniz.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                      {printQueue.map((entry) => {
                        const prd = products.find((p) => p.id === entry.productId);
                        if (!prd) return null;
                        const loc = getProductAisleShelf(prd, selectedWarehouse);
                        return (
                          <div
                            key={entry.productId}
                            className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-white truncate">{prd.name}</div>
                              <div className="text-xs text-slate-400 font-mono mt-0.5 flex items-center gap-3">
                                <span>{prd.barcode || prd.code || '-'}</span>
                                {loc.aisle && loc.shelf && (
                                  <span className="text-emerald-400">Raf: {loc.aisle}-{loc.shelf}</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintQueue((prev) =>
                                    prev.map((q) =>
                                      q.productId === entry.productId
                                        ? { ...q, quantity: Math.max(1, q.quantity - 1) }
                                        : q
                                    )
                                  )
                                }
                                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                              >
                                <Minus size={15} />
                              </button>
                              <span className="w-12 text-center font-mono font-bold text-amber-300 tabular-nums">
                                {entry.quantity}x
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintQueue((prev) =>
                                    prev.map((q) =>
                                      q.productId === entry.productId
                                        ? { ...q, quantity: q.quantity + 1 }
                                        : q
                                    )
                                  )
                                }
                                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-white"
                              >
                                <Plus size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintQueue((prev) => prev.filter((q) => q.productId !== entry.productId))
                                }
                                className="w-10 h-10 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Yazdırma Özeti</h4>
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center">
                      <div className="text-xs text-slate-400">Toplam Etiket Adedi</div>
                      <div className="text-3xl font-black text-amber-400 font-mono mt-1 tabular-nums">
                        {totalPrintLabels}
                      </div>
                    </div>
                    <p className="text-xs text-slate-400">
                      Termal (40×20, 50×30, 60×40, 80×50 mm), raf etiketi, QR veya A4 çoklu sayfa şablonlarıyla anında yazdırın.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={printQueue.length === 0}
                    onClick={handleOpenPrintStudio}
                    className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Printer size={18} />
                    Etiket Stüdyosunu Aç ({totalPrintLabels})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Kamera ile Barkod Tarama Modalı */}
      {isScanningCamera && (
        <div className="fixed inset-0 bg-slate-950/85 z-[100] flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col text-slate-900">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Camera className="text-emerald-600" size={20} />
                Kamera ile Barkod Okut
              </h3>
              <button
                type="button"
                onClick={() => setIsScanningCamera(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="bg-black">
              <div id="depo-barcode-reader" className="w-full" />
            </div>
            <div className="p-3.5 text-center text-xs text-slate-600 bg-slate-50 font-medium">
              Kameranızı ürün barkoduna tutun; okunduğunda aktif işleme otomatik aktarılır.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
