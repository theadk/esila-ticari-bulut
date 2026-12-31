import React, { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  ShoppingCart,
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  CheckCircle,
  UserPlus,
  User,
  Camera,
  X,
  PauseCircle,
  Clock,
  FileText,
  Receipt,
  Loader2,
  Printer,
  ShieldCheck,
  Link2,
  Barcode,
  ScanLine,
  Volume2,
  VolumeX,
  PlusCircle,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { hasPermission } from '../lib/permissions';
import {
  isProductActive,
  isCustomerActive,
  getActiveCustomers,
  findPassiveProducts,
  PASSIVE_PRODUCT_MESSAGE,
  PASSIVE_CUSTOMER_MESSAGE,
} from '../lib/statusUtils';
import { Product, Customer, OrderStatus, Warehouse } from '../types';
import { api } from '../lib/api';
import {
  isAutoEArsivEnabled,
  issueAutoEArsivInvoice,
  printEArsivThermalCopy,
  printInfoReceiptThermal,
  reprintThermalHtml,
} from '../lib/autoEArsiv';
import { PaytrPaymentModal } from '../components/PaytrPaymentModal';
import { PosCameraScannerModal, PosScanResult } from '../components/PosCameraScannerModal';

export const HizliSatis: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => u.id === localStorage.getItem('esila_user_id')) || store.users[0];
  const canView = hasPermission(currentUser, 'hizlisatis', 'view');
  const canCreate = hasPermission(currentUser, 'hizlisatis', 'create');

  const [cart, setCart] = useState<{product: Product, quantity: number, discount: number}[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [isScanning, setIsScanning] = useState(false);
  const [showSuspendedModal, setShowSuspendedModal] = useState(false);
  const [showTaksitModal, setShowTaksitModal] = useState(false);
  const [showPaytrModal, setShowPaytrModal] = useState(false);
  const [taksitSayisi, setTaksitSayisi] = useState<number>(3);
  const [taksitAraligi, setTaksitAraligi] = useState<number>(30);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);
  const [autoPrintEnabled, setAutoPrintEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('esila_hizlisatis_autoprint');
      if (saved !== null) return saved !== 'false';
    } catch {}
    return store.settings?.printer_auto_print_pos !== false;
  });
  const [lastPrintedDoc, setLastPrintedDoc] = useState<{
    html: string;
    documentNo: string;
    isEArsiv: boolean;
  } | null>(null);

  // Barcode scanner (USB HID + Mobile Camera) state
  const [usbScannerEnabled, setUsbScannerEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('esila_hizlisatis_usb_scanner');
      if (saved !== null) return saved !== 'false';
    } catch {}
    return true;
  });
  const [scanSoundEnabled, setScanSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('esila_hizlisatis_scan_sound');
      if (saved !== null) return saved !== 'false';
    } catch {}
    return true;
  });
  const [lastScannedProductId, setLastScannedProductId] = useState<string | null>(null);
  const [lastScanEvent, setLastScanEvent] = useState<
    (PosScanResult & { source: 'usb' | 'camera' | 'manual'; timestamp: number }) | null
  >(null);
  const [quickCreateBarcode, setQuickCreateBarcode] = useState<string | null>(null);
  const [quickCreateForm, setQuickCreateForm] = useState({
    name: '',
    price: '',
    stock: '10',
    unit: 'Adet',
    taxRate: '20',
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const cartItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scanSoundRef = useRef(scanSoundEnabled);

  useEffect(() => {
    scanSoundRef.current = scanSoundEnabled;
  }, [scanSoundEnabled]);

  const toggleUsbScanner = () => {
    const next = !usbScannerEnabled;
    setUsbScannerEnabled(next);
    try {
      localStorage.setItem('esila_hizlisatis_usb_scanner', String(next));
    } catch {}
    toast.success(next ? 'USB barkod okuyucu dinleme açıldı.' : 'USB barkod okuyucu dinleme duraklatıldı.');
  };

  const toggleScanSound = () => {
    const next = !scanSoundEnabled;
    setScanSoundEnabled(next);
    try {
      localStorage.setItem('esila_hizlisatis_scan_sound', String(next));
    } catch {}
  };

  const playScanBeep = useCallback((type: 'success' | 'error') => {
    if (!scanSoundRef.current) return;
    try {
      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContextCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      if (type === 'success') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1320, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      } else {
        // Short double low buzz for error / not found
        [0, 0.13].forEach((offset) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(300, now + offset);
          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.2, now + offset + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.095);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.1);
        });
      }
    } catch {
      // Ignore audio errors when blocked by browser autoplay policy
    }
  }, []);

  useEffect(() => {
    if (typeof store.settings?.printer_auto_print_pos === 'boolean') {
      try {
        const saved = localStorage.getItem('esila_hizlisatis_autoprint');
        if (saved === null) {
          setAutoPrintEnabled(store.settings.printer_auto_print_pos);
        }
      } catch {
        setAutoPrintEnabled(store.settings.printer_auto_print_pos);
      }
    }
  }, [store.settings?.printer_auto_print_pos]);

  const toggleAutoPrint = () => {
    const next = !autoPrintEnabled;
    setAutoPrintEnabled(next);
    try {
      localStorage.setItem('esila_hizlisatis_autoprint', String(next));
    } catch {}
    toast.success(next ? 'Her satışta 80mm otomatik yazdırma açıldı.' : 'Otomatik yazdırma kapatıldı.');
  };

  const autoEArsivActive = isAutoEArsivEnabled(store.settings);
  const activePortLabel = (() => {
    const mode = store.settings?.printer_connection_type || 'browser';
    if (mode === 'network') {
      const ip = store.settings?.printer_network_ip || 'IP yok';
      const port = store.settings?.printer_network_port || 9100;
      return `Ağ ${ip}:${port}`;
    }
    if (mode === 'usb') {
      return `USB (${store.settings?.printer_usb_device_name || 'WebUSB'})`;
    }
    return 'Tarayıcı';
  })();

  useEffect(() => {
    api.getWarehouses().then(setWarehouses).catch(console.error);
  }, []);
  
  
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Default parameters
  const rawProducts = store.products || [];
  const assigned = warehouses.find(w => w.id === currentUser?.assignedWarehouse)?.name || currentUser?.assignedWarehouse;
  const warehouseProducts = currentUser?.assignedWarehouse 
    ? rawProducts.filter(p => p.warehouseStocks?.some(ws => ws.warehouseId === assigned) || p.warehouse === assigned)
    : rawProducts;
  const products = warehouseProducts.filter(isProductActive);
    
  const customers = store.customers || [];
  const activeCustomers = getActiveCustomers(customers);
  const suspendedCarts = store.suspendedCarts || [];

  const handleSuspendCart = () => {
    if (cart.length === 0) return;
    const currentCustomer = customers.find(c => String(c.id) === String(selectedCustomerId));
    const customerName = currentCustomer ? currentCustomer.name : 'Perakende Müşteri';
    const newSuspended = {
      id: `ASKI-${Date.now()}`,
      name: `${customerName} - ${cart.length} Ürün (${calculateTotal().toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺)`,
      date: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      items: [...cart],
      customerId: selectedCustomerId
    };
    store.setSuspendedCarts([...suspendedCarts, newSuspended]);
    setCart([]);
    setSelectedCustomerId('');
  };

  const handleResumeCart = (cartToResume: any) => {
    setCart(cartToResume.items);
    setSelectedCustomerId(cartToResume.customerId);
    handleRemoveSuspended(cartToResume.id);
    setShowSuspendedModal(false);
  };

  const handleRemoveSuspended = (id: string) => {
    store.setSuspendedCarts(suspendedCarts.filter((c: any) => c.id !== id));
  };

  const getAvailableStock = useCallback((product: Product, assignedWarehouseName?: string) => {
    const activeAssigned = assignedWarehouseName !== undefined ? assignedWarehouseName : assigned;
    if (activeAssigned) {
      const wStock = product.warehouseStocks?.find(w => w.warehouseId === activeAssigned);
      if (wStock) return wStock.stock;
      if (product.warehouse === activeAssigned) return product.stock;
      return 0; // If assigned to another warehouse, no stock available here unless explicitly in warehouseStocks
    }
    if (product.warehouseStocks && product.warehouseStocks.length > 0) {
      return product.warehouseStocks.reduce((sum, w) => sum + (Number(w.stock) || 0), 0);
    }
    return product.stock || 0; // Global fallback
  }, [assigned]);

  // Keep refs synchronized for rapid USB / continuous camera scans (avoids stale closures)
  const cartRef = useRef(cart);
  const warehouseProductsRef = useRef(warehouseProducts);
  const rawProductsRef = useRef(rawProducts);
  const assignedRef = useRef(assigned);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  useEffect(() => {
    warehouseProductsRef.current = warehouseProducts;
  }, [warehouseProducts]);
  useEffect(() => {
    rawProductsRef.current = rawProducts;
  }, [rawProducts]);
  useEffect(() => {
    assignedRef.current = assigned;
  }, [assigned]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const isSupplier = customers.find(c => String(c.id) === String(selectedCustomerId))?.type === 'Satıcı';
  const isSupplierRef = useRef(isSupplier);
  useEffect(() => {
    isSupplierRef.current = isSupplier;
  }, [isSupplier]);

  const getProductPrice = useCallback((p: Product) => (isSupplierRef.current && p.supplierPrice) ? p.supplierPrice : p.price, []);

  const highlightCartProduct = useCallback((productId: string) => {
    setLastScannedProductId(productId);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setLastScannedProductId(null);
    }, 2000);
    window.requestAnimationFrame(() => {
      cartItemRefs.current[productId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  const addProductToCartWithQty = useCallback(
    (product: Product, addQty = 1, options?: { focusSearch?: boolean; silentToast?: boolean }) => {
      if (!isProductActive(product)) {
        const msg = `"${product.name}" pasif durumda. ${PASSIVE_PRODUCT_MESSAGE}`;
        if (!options?.silentToast) toast.error(msg);
        return { ok: false, message: msg, newQty: 0 };
      }

      const availableStock = getAvailableStock(product, assignedRef.current);
      if (availableStock <= 0) {
        const msg = `${product.name} stokta yok!`;
        if (!options?.silentToast) toast.error(msg);
        return { ok: false, message: msg, newQty: 0 };
      }

      const currentCart = cartRef.current;
      const existingInCart = currentCart.find(item => item.product.id === product.id);
      const currentQty = existingInCart ? existingInCart.quantity : 0;

      if (currentQty + addQty > availableStock) {
        const msg = `Stok yetersiz! Mevcut stok: ${availableStock} ${product.unit || 'Adet'}`;
        if (!options?.silentToast) toast.error(msg);
        return { ok: false, message: msg, newQty: currentQty };
      }

      const nextQty = currentQty + addQty;
      const nextCart = existingInCart
        ? currentCart.map(item =>
            item.product.id === product.id ? { ...item, quantity: item.quantity + addQty } : item
          )
        : [...currentCart, { product, quantity: addQty, discount: 0 }];

      // Synchronously update ref before React commit so rapid consecutive scans see exact stock/qty
      cartRef.current = nextCart;
      setCart(nextCart);
      highlightCartProduct(product.id);

      if (options?.focusSearch !== false) {
        setSearchTerm('');
        if (searchInputRef.current) searchInputRef.current.focus();
      }

      return { ok: true, message: `${product.name} sepete eklendi`, newQty: nextQty };
    },
    [getAvailableStock, highlightCartProduct]
  );

  const handleAddToCart = (product: Product) => {
    addProductToCartWithQty(product, 1, { focusSearch: true });
  };

  const processScannedBarcode = useCallback(
    (rawInput: string, source: 'usb' | 'camera' | 'manual'): PosScanResult => {
      const sanitized = String(rawInput || '')
        .replace(/[\r\n\t]/g, '')
        .trim();
      if (!sanitized) {
        return { success: false, code: '', message: 'Geçersiz barkod' };
      }

      // Support optional POS quantity multiplier prefix: e.g. "3*8690504..." or "3x8690504..."
      let requestedQty = 1;
      let cleanCode = sanitized;
      const multMatch = sanitized.match(/^(\d+(?:[.,]\d+)?)[*xX](.+)$/);
      if (multMatch) {
        const parsedQty = parseFloat(multMatch[1].replace(',', '.'));
        const restCode = multMatch[2].trim();
        if (!isNaN(parsedQty) && parsedQty > 0 && restCode.length >= 2) {
          requestedQty = parsedQty;
          cleanCode = restCode;
        }
      }

      const normalized = cleanCode.toLowerCase();
      const matchProduct = (list: Product[]) =>
        list.find((p) => {
          const b = String(p.barcode || '').trim().toLowerCase();
          const c = String(p.code || '').trim().toLowerCase();
          if (b && b === normalized) return true;
          if (c && c === normalized) return true;
          if (Array.isArray(p.serials) && p.serials.some((s) => String(s).trim().toLowerCase() === normalized)) {
            return true;
          }
          return false;
        });

      const foundInWarehouse = matchProduct(warehouseProductsRef.current);

      if (!foundInWarehouse) {
        const foundGlobally = matchProduct(rawProductsRef.current);
        playScanBeep('error');

        if (foundGlobally && assignedRef.current) {
          const msg = `"${foundGlobally.name}" atanmış deponuzda (${assignedRef.current}) bulunmuyor.`;
          toast.error(msg);
          const result: PosScanResult = {
            success: false,
            code: cleanCode,
            productId: foundGlobally.id,
            productName: foundGlobally.name,
            message: msg,
          };
          setLastScanEvent({ ...result, source, timestamp: Date.now() });
          return result;
        }

        const msg = `Barkod bulunamadı: ${cleanCode}`;
        toast.error(msg, { id: 'pos-scan-not-found' });
        const result: PosScanResult = {
          success: false,
          code: cleanCode,
          message: msg,
          notFound: true,
        };
        setLastScanEvent({ ...result, source, timestamp: Date.now() });
        return result;
      }

      const addRes = addProductToCartWithQty(foundInWarehouse, requestedQty, {
        focusSearch: source !== 'camera',
        silentToast: true,
      });

      if (!addRes.ok) {
        playScanBeep('error');
        toast.error(addRes.message, { id: 'pos-scan-err' });
        const result: PosScanResult = {
          success: false,
          code: cleanCode,
          productId: foundInWarehouse.id,
          productName: foundInWarehouse.name,
          price: getProductPrice(foundInWarehouse),
          unit: foundInWarehouse.unit || 'Adet',
          qtyInCart: addRes.newQty,
          message: addRes.message,
        };
        setLastScanEvent({ ...result, source, timestamp: Date.now() });
        return result;
      }

      playScanBeep('success');
      const unitLabel = foundInWarehouse.unit || 'Adet';
      const sourceLabel = source === 'usb' ? 'USB' : source === 'camera' ? 'Kamera' : 'Barkod';
      toast.success(
        `${foundInWarehouse.name} (+${requestedQty}) • Sepet: ${addRes.newQty} ${unitLabel}`,
        { id: `pos-scan-ok-${foundInWarehouse.id}`, duration: 1800 }
      );

      const result: PosScanResult = {
        success: true,
        code: cleanCode,
        productId: foundInWarehouse.id,
        productName: foundInWarehouse.name,
        price: getProductPrice(foundInWarehouse),
        unit: unitLabel,
        qtyInCart: addRes.newQty,
        addedQty: requestedQty,
        message: `${sourceLabel} ile eklendi (${addRes.newQty} ${unitLabel})`,
      };
      setLastScanEvent({ ...result, source, timestamp: Date.now() });
      return result;
    },
    [addProductToCartWithQty, getProductPrice, playScanBeep]
  );

  const openQuickCreateModal = useCallback((barcode: string) => {
    setQuickCreateBarcode(barcode);
    setQuickCreateForm({
      name: '',
      price: '',
      stock: '10',
      unit: 'Adet',
      taxRate: '20',
    });
  }, []);

  const handleSaveQuickProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCreateBarcode) return;
    const trimmedName = quickCreateForm.name.trim();
    const parsedPrice = parseFloat(quickCreateForm.price.replace(',', '.'));
    const parsedStock = parseFloat(quickCreateForm.stock.replace(',', '.'));
    const parsedTax = parseFloat(quickCreateForm.taxRate);

    if (!trimmedName) {
      toast.error('Lütfen ürün adını girin.');
      return;
    }
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      toast.error('Lütfen geçerli bir satış fiyatı girin.');
      return;
    }
    const safeStock = isNaN(parsedStock) || parsedStock <= 0 ? 1 : parsedStock;
    const safeTax = isNaN(parsedTax) ? 20 : parsedTax;

    const newProduct: Product = {
      id: `URN-${Date.now()}`,
      code: quickCreateBarcode,
      barcode: quickCreateBarcode,
      name: trimmedName,
      price: parsedPrice,
      stock: safeStock,
      unit: quickCreateForm.unit || 'Adet',
      category: 'Genel',
      taxRate: safeTax,
      status: 'Aktif',
      showInQuickSale: true,
      ...(assigned
        ? {
            warehouse: assigned,
            warehouseStocks: [{ warehouseId: assigned, stock: safeStock }],
          }
        : {}),
    };

    const updatedProducts = [...rawProducts, newProduct];
    store.setProducts(updatedProducts);
    rawProductsRef.current = updatedProducts;
    warehouseProductsRef.current = [...warehouseProductsRef.current, newProduct];

    setQuickCreateBarcode(null);
    addProductToCartWithQty(newProduct, 1, { focusSearch: true, silentToast: true });
    playScanBeep('success');
    toast.success(`"${newProduct.name}" oluşturuldu ve sepete eklendi.`);
  };

  const updateQuantity = (productId: string, delta: number) => {
    const targetItem = cartRef.current.find(item => item.product.id === productId);
    if (!targetItem) return;
    const availableStock = getAvailableStock(targetItem.product);
    const nextQ = targetItem.quantity + delta;
    if (nextQ <= 0) {
      const nextCart = cartRef.current.filter(item => item.product.id !== productId);
      cartRef.current = nextCart;
      setCart(nextCart);
      return;
    }
    if (nextQ > availableStock) {
      toast.error(`Stok yetersiz! Mevcut stok: ${availableStock}`);
      return;
    }

    const nextCart = cartRef.current.map(item =>
      item.product.id === productId ? { ...item, quantity: nextQ } : item
    );
    cartRef.current = nextCart;
    setCart(nextCart);
  };

  const removeFromCart = (productId: string) => {
    const nextCart = cartRef.current.filter(item => item.product.id !== productId);
    cartRef.current = nextCart;
    setCart(nextCart);
  };

  const updateDiscount = (productId: string, discount: number) => {
    setCart(prev => prev.map(item => item.product.id === productId ? { ...item, discount: Math.min(100, Math.max(0, discount)) } : item));
  };

  const calculateTotal = () => {
    return cart.reduce((total, item) => total + (getProductPrice(item.product) * item.quantity * (1 - item.discount / 100)), 0);
  };

  const totalCartUnits = cart.reduce((sum, item) => sum + item.quantity, 0);

  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    channelRef.current = new BroadcastChannel('customer_display_channel');
    return () => {
      channelRef.current?.close();
    };
  }, []);

  useEffect(() => {
    try {
      const state = {
        cart: cart.map(c => ({
          id: c.product.id,
          name: c.product.name,
          price: getProductPrice(c.product),
          quantity: c.quantity,
          discount: c.discount
        })),
        total: calculateTotal(),
        customerId: selectedCustomerId
      };
      localStorage.setItem('esila_customer_display_state', JSON.stringify(state));
      channelRef.current?.postMessage(state);
    } catch(e) {
      console.error('Customer display broadcast error:', e);
    }
  }, [cart, selectedCustomerId, customers]);


  const handlePrintReceipt = (currentCustomer: Customer | any, paymentMethod: string, totalAmount: number, items: typeof cart) => {
    import('../lib/printUtils').then(({ generateThermalReceiptHtml, printHtml }) => {
      const html = generateThermalReceiptHtml({
        storeName: store.settings?.companyName || 'ESİLA TİCARİ',
        storeAddress: store.settings?.address || 'Merkez Şube',
        storePhone: store.settings?.phone || '',
        taxOffice: store.settings?.taxOffice || '',
        taxNumber: store.settings?.taxNumber || '',
        companyLogo: store.settings?.companyLogo,
        date: new Date().toISOString(),
        customerName: currentCustomer?.name !== 'Perakende Müşteri' ? currentCustomer?.name : undefined,
        items: items.map(i => ({
          name: i.product.name,
          quantity: i.quantity,
          price: i.product.price,
          total: (i.product.price * i.quantity * (1 - i.discount / 100)),
          discount: i.discount > 0 ? i.discount : undefined
        })),
        total: totalAmount,
        paymentMethod,
        footerText: store.settings?.printer_footer_text,
        headerText: store.settings?.printer_header_text,
        settings: store.settings
      });
      printHtml(html);
    });
  };

  const handleCheckout = async (
    paymentMethod: 'Nakit' | 'Kredi Kartı' | 'Cari' | 'Taksit',
    taksitConfig?: { count: number; intervalDays: number },
    paytrMeta?: { merchantOid?: string }
  ) => {
    if (cart.length === 0 || isProcessingCheckout) return;

    const cartSnapshot = [...cart];

    const passiveCartProducts = findPassiveProducts(
      cartSnapshot.map((item) => item.product.id),
      rawProducts
    );
    if (passiveCartProducts.length > 0) {
      toast.error(
        `Sepette pasif ürün var (${passiveCartProducts.map((p) => p.name).join(', ')}). Pasif ürünlerle satış yapılamaz.`
      );
      return;
    }

    let currentCustomer = customers.find(c => String(c.id) === String(selectedCustomerId));
    if (currentCustomer && !isCustomerActive(currentCustomer)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    let isNewCustomer = false;
    
    if (!currentCustomer) {
      currentCustomer = activeCustomers.find(c => c.name.toLowerCase().includes('perakende'));
      if (!currentCustomer) {
        currentCustomer = {
          id: `CAR-PRK-${Date.now()}`,
          name: 'Perakende Müşteri',
          type: 'Alıcı',
          balance: 0,
          status: 'Aktif'
        } as any;
        isNewCustomer = true;
      }
    }

    const totalAmount = calculateTotal();

    // 1. Create Cash Transaction only if not Cari (idempotent ID if PayTR verified)
    if (paymentMethod !== 'Cari' && paymentMethod !== 'Taksit') {
      const txId = paytrMeta?.merchantOid
        ? `PAYTR-CASH-${paytrMeta.merchantOid}`.slice(0, 64)
        : `TX-${Date.now()}`;
      const newTx = {
        id: txId,
        date: new Date().toISOString().split('T')[0],
        type: 'Gelir' as const,
        category: paytrMeta?.merchantOid ? 'PayTR Sanal POS' : 'Satış',
        amount: totalAmount,
        description: paytrMeta?.merchantOid
          ? `Hızlı Satış (PayTR) - ${currentCustomer.name} [${paytrMeta.merchantOid}]`
          : `Hızlı Satış - ${currentCustomer.name}`,
        paymentMethod: paytrMeta?.merchantOid ? 'Kredi Kartı (PayTR)' : paymentMethod
      };
      store.setCashTransactions((prev: any) => {
        const list = prev || [];
        if (list.some((t: any) => t.id === txId)) return list;
        return [...list, newTx];
      });
    }

    // 2. Reduce Stock
    let newProducts = [...rawProducts];
    cart.forEach(item => {
      const idx = newProducts.findIndex(p => p.id === item.product.id);
      if (idx !== -1) {
        let p = newProducts[idx];
        let remainingQuantity = item.quantity;
        let newWarehouseStocks = [...(p.warehouseStocks || [])];
        
        for (let i = 0; i < newWarehouseStocks.length; i++) {
            if (remainingQuantity <= 0) break;
            if (newWarehouseStocks[i].stock > 0) {
                const deduct = Math.min(newWarehouseStocks[i].stock, remainingQuantity);
                newWarehouseStocks[i] = { ...newWarehouseStocks[i], stock: newWarehouseStocks[i].stock - deduct };
                remainingQuantity -= deduct;
            }
        }

        newProducts[idx] = { 
            ...p, 
            stock: Math.max(0, p.stock - item.quantity),
            warehouseStocks: newWarehouseStocks
        };
      }
    });
    store.setProducts(newProducts);
    
    // 2.5 Create Order
    const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
    const timestampSuffix = Date.now().toString(36).toUpperCase();
    const randomPart = Math.random().toString(36).substr(2, 4).toUpperCase();
    const newOrder = {
       id: `${tenantId}-SIP-HS-${timestampSuffix}-${randomPart}`,
       customerId: currentCustomer!.id,
       customerName: currentCustomer.name,
       date: new Date().toISOString(),
       status: OrderStatus.COMPLETED,
       items: cart.map(c => ({
         productId: c.product.id,
         productName: c.product.name,
         quantity: c.quantity,
         price: getProductPrice(c.product),
         taxRate: c.product.taxRate || 0,
         discount: c.discount
       })),
       total: totalAmount
    };
    store.setOrders((prev: any) => [...(prev || []), newOrder as any]);

    // 3. Update customer transactions and balance
    if (currentCustomer && currentCustomer.id) {
      let finalBalanceDelta = 0;
      const newTransactions: any[] = [];
      
      const tx2 = {
        id: `CTX-INV-${Date.now()}`,
        customerId: currentCustomer.id,
        date: new Date().toISOString().split('T')[0],
        type: 'Borç' as const,
        amount: totalAmount,
        description: `Hızlı Satış Faturası`
      };
      newTransactions.push(tx2);
      finalBalanceDelta += totalAmount;
      
      if (paymentMethod !== 'Cari' && paymentMethod !== 'Taksit') {
        const paytrCtxId = paytrMeta?.merchantOid
          ? `PAYTR-CTX-${paytrMeta.merchantOid}`.slice(0, 64)
          : `CTX-${Date.now()}`;
        const alreadyPostedByPaytr = Boolean(
          paytrMeta?.merchantOid &&
          (store.transactions || []).some((t: any) => String(t.id) === paytrCtxId)
        );
        if (!alreadyPostedByPaytr) {
          const tx1 = {
            id: paytrCtxId,
            customerId: currentCustomer.id,
            date: new Date().toISOString().split('T')[0],
            type: 'Tahsilat' as const,
            amount: -Math.abs(totalAmount),
            description: paytrMeta?.merchantOid
              ? `Hızlı Satış Tahsilatı (PayTR) [${paytrMeta.merchantOid}]`
              : `Hızlı Satış Tahsilatı (${paymentMethod})`
          };
          newTransactions.push(tx1);
          finalBalanceDelta -= totalAmount;
        }
      }

      let newInstallments: any[] = [];
      let newReminders: any[] = [];
      if (paymentMethod === 'Taksit' && taksitConfig) {
         const installmentAmount = totalAmount / taksitConfig.count;
         let currentDate = new Date();
         for (let i = 0; i < taksitConfig.count; i++) {
            currentDate.setDate(currentDate.getDate() + taksitConfig.intervalDays);
            const dueDateStr = currentDate.toISOString().split('T')[0];
            newInstallments.push({
               id: `INS-${Date.now()}-${i}`,
               orderId: newOrder.id,
               amount: installmentAmount,
               dueDate: dueDateStr,
               isPaid: false,
               description: `${i+1}. Taksit`
            });
            newReminders.push({
               id: `REM-${Date.now()}-${i}`,
               title: `Taksit Ödemesi: ${currentCustomer.name}`,
               description: `${newOrder.id} nolu satışa ait ${i+1}. taksit ödemesi.`,
               date: dueDateStr,
               type: 'customer',
               isCompleted: false,
               relatedId: currentCustomer.id,
               amount: installmentAmount
            });
         }
      }

      
      store.setTransactions((prev: any) => {
        const list = prev || [];
        const existingIds = new Set(list.map((t: any) => String(t.id)));
        const uniqueNew = newTransactions.filter((t) => !existingIds.has(String(t.id)));
        return [...list, ...uniqueNew];
      });
      
      store.setCustomers((prev: any) => {
        const customersList = prev || [];
        if (isNewCustomer) {
           const c = { ...currentCustomer, balance: (currentCustomer!.balance || 0) + finalBalanceDelta };
           if (newInstallments.length > 0) c.installments = [...(c.installments||[]), ...newInstallments];
           return [...customersList, c];
        } else {
           return customersList.map((c: any) => {
              if (c.id === currentCustomer!.id) {
                 const updated = { ...c, balance: Number(c.balance || 0) + finalBalanceDelta };
                 if (newInstallments.length > 0) updated.installments = [...(c.installments||[]), ...newInstallments];
                 return updated;
              }
              return c;
           });
        }
      });
      if (newReminders.length > 0) {
        store.setReminderNotes((prev: any) => [...(prev || []), ...newReminders]);
      }
    }

    setCart([]);
    setSelectedCustomerId('');

    const mappedPrintItems = cartSnapshot.map(i => {
      const unitP = getProductPrice(i.product);
      return {
        name: i.product.name,
        quantity: i.quantity,
        unit: i.product.unit || 'Adet',
        price: unitP,
        total: unitP * i.quantity * (1 - i.discount / 100),
        taxRate: i.product.taxRate ?? 20,
        discount: i.discount > 0 ? i.discount : undefined,
      };
    });

    if (autoEArsivActive) {
      setIsProcessingCheckout(true);
      const toastId = toast.loading('Esila Efatura üzerinden E-Arşiv Fatura kesiliyor...');
      try {
        const result = await issueAutoEArsivInvoice({
          source: 'hizli_satis',
          orderId: newOrder.id,
          customer: currentCustomer,
          customerName: currentCustomer?.name,
          items: cartSnapshot.map(c => ({
            productId: c.product.id,
            productName: c.product.name,
            quantity: c.quantity,
            unit: c.product.unit || 'Adet',
            unitPrice: getProductPrice(c.product),
            taxRate: c.product.taxRate ?? 20,
            discountPercent: c.discount,
          })),
          total: totalAmount,
          currency: (newOrder as any).currency || 'TRY',
          exchangeRate: (newOrder as any).exchangeRate,
          paymentMethod,
          pricesIncludeTax: true,
          settings: store.settings,
          existingEInvoices: store.eInvoices || [],
          hydrateEInvoices: store.hydrateEInvoices,
        });

        if (result.success && result.documentID) {
          const invRec = result.invoiceRecord;
          const thermalItems =
            Array.isArray(invRec?.items) && invRec.items.length > 0
              ? invRec.items.map((it: any) => ({
                  name: it.productName || it.name || 'Ürün',
                  quantity: Number(it.quantity) || 1,
                  unit: it.unit || 'Adet',
                  price: Number(it.price) || 0,
                  total: (Number(it.price) || 0) * (Number(it.quantity) || 1),
                  taxRate: it.taxRate ?? 20,
                }))
              : mappedPrintItems;
          const invoiceTcmbNote =
            invRec?.originalCurrency && invRec.originalCurrency !== 'TRY' && Number(invRec.exchangeRate) > 0
              ? String(invRec.notes || invRec.note || '')
                  .split('|')
                  .map((s: string) => s.trim())
                  .filter((s: string) => /TCMB|Orijinal Satış/i.test(s))
                  .join(' | ') || `1 ${invRec.originalCurrency} = ${Number(invRec.exchangeRate).toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} TL`
              : undefined;
          const invoiceHtml = printEArsivThermalCopy({
            settings: store.settings,
            documentID: result.documentID,
            documentUUID: result.documentUUID,
            orderId: newOrder.id,
            customer: currentCustomer,
            customerName: currentCustomer?.companyName || currentCustomer?.name || 'Perakende Müşteri',
            paymentMethod,
            date: new Date().toISOString(),
            items: thermalItems,
            subTotal: invRec?.subTotal,
            taxTotal: invRec?.taxTotal,
            total: Number(invRec?.total ?? totalAmount),
            currency: invRec?.currency || 'TRY',
            exchangeRateNote: invoiceTcmbNote,
            pricesIncludeTax: true,
            autoPrint: autoPrintEnabled,
          });
          setLastPrintedDoc({
            html: invoiceHtml,
            documentNo: result.documentID,
            isEArsiv: true,
          });
          toast.success(
            `Satış tamamlandı · 80mm E-Arşiv Fatura ${autoPrintEnabled ? 'yazdırılıyor' : 'kesildi'}: ${result.documentID}`,
            { id: toastId, duration: 5000 }
          );
        } else {
          toast.error(
            `Satış kaydedildi ancak E-Arşiv Fatura kesilemedi: ${result.error || 'Bilinmeyen hata'}.${autoPrintEnabled ? ' Yedek 80mm bilgi fişi yazdırılıyor.' : ''}`,
            { id: toastId, duration: 6000 }
          );
          const fallbackHtml = printInfoReceiptThermal({
            settings: store.settings,
            receiptNumber: newOrder.id,
            customerName: currentCustomer?.name !== 'Perakende Müşteri' ? (currentCustomer?.name || '') : '',
            paymentMethod,
            date: new Date().toISOString(),
            items: mappedPrintItems,
            total: totalAmount,
            autoPrint: autoPrintEnabled,
          });
          setLastPrintedDoc({
            html: fallbackHtml,
            documentNo: newOrder.id,
            isEArsiv: false,
          });
        }
      } finally {
        setIsProcessingCheckout(false);
      }
    } else {
      const receiptHtml = printInfoReceiptThermal({
        settings: store.settings,
        receiptNumber: newOrder.id,
        customerName: currentCustomer?.name !== 'Perakende Müşteri' ? (currentCustomer?.name || '') : '',
        paymentMethod,
        date: new Date().toISOString(),
        items: mappedPrintItems,
        total: totalAmount,
        autoPrint: autoPrintEnabled,
      });
      setLastPrintedDoc({
        html: receiptHtml,
        documentNo: newOrder.id,
        isEArsiv: false,
      });
      toast.success(
        autoPrintEnabled ? 'Satış tamamlandı · 80mm bilgi fişi yazdırılıyor!' : 'Satış başarıyla tamamlandı!'
      );
    }
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        handleCheckout('Nakit');
      } else if (e.key === 'F2') {
        e.preventDefault();
        if (searchInputRef.current) searchInputRef.current.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        const firstDiscountInput = document.getElementById('discount-input-0');
        if (firstDiscountInput) {
           firstDiscountInput.focus();
        }
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleCheckout('Kredi Kartı');
      } else if (e.key === 'F5') {
        e.preventDefault();
        handleCheckout('Cari');
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, selectedCustomerId, customers, products, isProcessingCheckout, store.settings, autoPrintEnabled]);

  // Handle Barcode Scanner / Search
  const filterProducts = () => {
    if (!searchTerm) return [];
    const term = searchTerm.trim().toLowerCase();
    if (!term) return [];
    return products.filter(p => 
      (p.name || '').toLowerCase().includes(term) || 
      (p.barcode || '').toLowerCase().includes(term) || 
      (p.code || '').toLowerCase().includes(term) ||
      (Array.isArray(p.serials) && p.serials.some(s => String(s).toLowerCase().includes(term)))
    );
  };

  const filteredProducts = filterProducts();

  // If exact barcode match typed/scanned into search box (without needing Enter on scanners without suffix), auto-add
  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed || trimmed.length < 4) return;
    // Skip auto-add while user is typing a multiplier prefix like "3*"
    if (/^\d+(?:[.,]\d+)?[*xX]$/.test(trimmed)) return;

    const normalized = trimmed.toLowerCase();
    const exactBarcodeProduct = products.find(
      (p) => p.barcode && String(p.barcode).trim().toLowerCase() === normalized
    );
    if (exactBarcodeProduct) {
      processScannedBarcode(trimmed, 'usb');
      return;
    }

    const passiveExact = warehouseProducts.find(
      (p) =>
        !isProductActive(p) &&
        ((p.barcode && String(p.barcode).trim().toLowerCase() === normalized) ||
          (p.code && String(p.code).trim().toLowerCase() === normalized))
    );
    if (passiveExact) {
      playScanBeep('error');
      toast.error(`"${passiveExact.name}" pasif durumda olduğu için sepete eklenemez.`);
      setSearchTerm('');
    }
  }, [searchTerm, products, warehouseProducts, processScannedBarcode, playScanBeep]);

  // Global USB / Bluetooth HID Barcode Scanner listener (works even when search box is NOT focused)
  useEffect(() => {
    if (!usbScannerEnabled || isScanning || showTaksitModal || showPaytrModal || showSuspendedModal || quickCreateBarcode !== null) {
      return;
    }

    let buffer = '';
    let firstKeyTime = 0;
    let lastKeyTime = 0;
    let resetTimer: number | null = null;

    const resetBuffer = () => {
      buffer = '';
      firstKeyTime = 0;
      lastKeyTime = 0;
      if (resetTimer) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const handleGlobalScannerKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isSearchBox = target === searchInputRef.current;
      // Search box has its own Enter handler + onChange exact-match logic
      if (isSearchBox) return;

      const tagName = target?.tagName?.toUpperCase() || '';
      const isEditableField =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);

      const now = Date.now();

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 3) {
          const avgInterval = buffer.length > 1 ? (lastKeyTime - firstKeyTime) / (buffer.length - 1) : 0;
          const isScannerInEditable = isEditableField && buffer.length >= 6 && avgInterval <= 45 && now - lastKeyTime <= 120;
          const isScannerGlobal = !isEditableField && avgInterval <= 95 && now - lastKeyTime <= 180;

          if (isScannerInEditable || isScannerGlobal) {
            e.preventDefault();
            e.stopPropagation();
            const scannedCode = buffer;
            resetBuffer();
            processScannedBarcode(scannedCode, 'usb');
            return;
          }
        }
        resetBuffer();
        return;
      }

      // Only collect printable single characters
      if (e.key.length !== 1) return;

      // Ignore slow human typing inside unrelated inputs (e.g. discount or quantity inputs)
      if (isEditableField) {
        if (buffer.length > 0 && now - lastKeyTime > 75) {
          resetBuffer();
        }
        if (buffer.length === 0) {
          firstKeyTime = now;
        }
        buffer += e.key;
        lastKeyTime = now;
        if (resetTimer) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(resetBuffer, 200);
        return;
      }

      // When NO editable input is focused, capture rapid USB scanner characters (and block browser default like Space scroll)
      if (buffer.length > 0 && now - lastKeyTime > 120) {
        resetBuffer();
      }
      if (buffer.length === 0) {
        firstKeyTime = now;
      }
      buffer += e.key;
      lastKeyTime = now;

      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(resetBuffer, 250);
    };

    window.addEventListener('keydown', handleGlobalScannerKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalScannerKeyDown, true);
      resetBuffer();
    };
  }, [
    usbScannerEnabled,
    isScanning,
    showTaksitModal,
    showPaytrModal,
    showSuspendedModal,
    quickCreateBarcode,
    processScannedBarcode,
  ]);

  const handleSearchInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    e.preventDefault();

    // First try exact barcode/code/serial or multiplier prefix (e.g. 3*8690...)
    const res = processScannedBarcode(trimmed, 'manual');
    if (res.success) {
      setSearchTerm('');
      return;
    }

    // If not an exact barcode/code, fall back to adding the unique filtered product by name
    if (res.notFound && filteredProducts.length === 1) {
      handleAddToCart(filteredProducts[0]);
      playScanBeep('success');
      return;
    }

    // Clear search field after a barcode-like failed scan so next USB scan doesn't append to old text
    if (/^[0-9A-Za-z\-_*xX]{5,}$/.test(trimmed)) {
      setSearchTerm('');
    }
  };

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500">
        <ShoppingCart size={48} className="mb-4 opacity-50" />
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>Hızlı Satış modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col lg:flex-row gap-4 lg:gap-6 pb-6 overflow-y-auto lg:overflow-hidden">
      
      {/* Sol Panel: Ürün Seçimi ve Müşteri */}
      <div className="flex-none lg:flex-[3] flex flex-col gap-4 min-h-[50vh] lg:min-h-0">
        <div className="bg-white p-3 lg:p-4 rounded-xl shadow-sm border border-gray-200 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5 lg:gap-3">
            <div className="flex-1 flex gap-2">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Barkod okutun (örn. 3*8690...) veya ürün arayın... (F2)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={handleSearchInputKeyDown}
                  className="w-full pl-10 pr-9 py-2.5 lg:py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-base lg:text-lg outline-none"
                  autoFocus
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 rounded"
                    title="Temizle"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsScanning(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 lg:px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm shadow-sm transition-colors shrink-0"
                title="Mobil Kamera ile Barkod Okut"
              >
                <Camera size={19} />
                <span className="hidden md:inline">Kamera Okut</span>
              </button>
            </div>

            <div className="w-full sm:w-56 lg:w-64 relative flex items-center gap-2">
              <User className="text-gray-400 shrink-0" size={18} />
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="flex-1 py-2.5 lg:py-3 border border-gray-300 rounded-lg px-2 w-full text-sm lg:text-base bg-white"
              >
                <option value="">Perakende (Cari Seçilmedi)</option>
                {activeCustomers.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* USB & Camera Scanner Control / Live Feedback Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleUsbScanner}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium transition-colors ${
                  usbScannerEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'
                }`}
                title="USB / Bluetooth barkod okuyucuyu ekranın herhangi bir yerinden otomatik yakala"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    usbScannerEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                  }`}
                />
                <ScanLine size={13} />
                <span>{usbScannerEnabled ? 'USB Barkod Okuyucu: Hazır' : 'USB Okuyucu: Kapalı'}</span>
              </button>

              <button
                type="button"
                onClick={toggleScanSound}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-medium transition-colors ${
                  scanSoundEnabled
                    ? 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                    : 'bg-gray-100 border-gray-200 text-gray-400 hover:bg-gray-200'
                }`}
                title="Barkod okutma bip sesi"
              >
                {scanSoundEnabled ? <Volume2 size={13} className="text-emerald-600" /> : <VolumeX size={13} />}
                <span>{scanSoundEnabled ? 'Bip Sesi' : 'Sessiz'}</span>
              </button>

              <span className="hidden xl:inline text-[11px] text-gray-400">
                İpucu: Çoklu ekleme için <span className="font-mono text-gray-600">5*barkod</span> okutun
              </span>
            </div>

            {lastScanEvent && (
              <div
                className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md border max-w-full ${
                  lastScanEvent.success
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {lastScanEvent.success ? (
                  <Barcode size={13} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={13} className="text-red-500 shrink-0" />
                )}
                <span className="truncate font-medium">
                  {lastScanEvent.success
                    ? `${lastScanEvent.productName} (+${lastScanEvent.addedQty || 1}) · Sepette ${lastScanEvent.qtyInCart}`
                    : lastScanEvent.message}
                </span>
                {lastScanEvent.notFound && canCreate && (
                  <button
                    type="button"
                    onClick={() => openQuickCreateModal(lastScanEvent.code)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 transition-colors"
                  >
                    <PlusCircle size={12} />
                    <span>Hızlı Ürün Ekle</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Hızlı Kategori/Ürünler (Eğer arama yoksa hızlı satışta gösterilenleri listele) */}
        <div className="bg-white p-3 lg:p-4 rounded-xl shadow-sm border border-gray-200 flex-1 overflow-hidden flex flex-col min-h-[300px]">
          <h3 className="font-semibold text-gray-700 pb-2 border-b mb-3 lg:mb-4 text-sm lg:text-base">Hızlı Satış Ürünleri</h3>
          <div className="flex-1 overflow-y-auto pr-2 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5 gap-2 lg:gap-3 content-start">
             {(searchTerm ? filteredProducts : products.filter(p => p.showInQuickSale)).map(product => (
                <div 
                  key={product.id} 
                  onClick={() => handleAddToCart(product)}
                  className="border border-gray-200 rounded-xl p-2 bg-emerald-50 hover:bg-emerald-100 hover:border-emerald-400 hover:shadow-sm cursor-pointer transition-colors flex flex-col items-center text-center justify-between aspect-square shrink-0 relative overflow-hidden"
                >
                   {product.image && <div className="w-full h-1/2 mb-1 flex-shrink-0 rounded bg-white"><img src={product.image} alt={product.name} className="w-full h-full object-cover rounded" /></div>}
                   <div className={`text-[10px] lg:text-[11px] font-semibold text-emerald-900 leading-tight pt-1 ${product.image ? "line-clamp-2" : "line-clamp-3"}`}>{product.name}</div>
                   <div className="text-emerald-700 font-bold text-[11px] lg:text-xs pb-1">{(product.price || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                </div>
             ))}
          </div>
        </div>
      </div>

      {/* Sağ Panel: Sepet ve Ödeme */}
      <div className="flex-none lg:flex-[2] bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col min-h-[50vh] lg:min-h-0">
        <div className="p-3 lg:p-4 bg-emerald-50 rounded-t-xl border-b border-emerald-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="text-emerald-600" />
            <h2 className="text-lg font-bold text-emerald-800">Satış Sepeti</h2>
            {cart.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold">
                {totalCartUnits}
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.open('/musteri-ekrani', '_blank', 'width=1024,height=768')}
              className="flex items-center gap-1 px-3 py-1 bg-white border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
              title="Müşteri Ekranı"
            >
               <Camera size={16} />
               <span className="hidden sm:inline">Müşteri Ekranı</span>
            </button>
            <button 
              onClick={() => setShowSuspendedModal(true)}

            className="flex items-center gap-1 px-3 py-1 bg-white border border-emerald-200 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors text-sm font-medium"
          >
             <Clock size={16} />
             Bekleyenler
             {suspendedCarts.length > 0 && (
               <span className="ml-1 bg-emerald-600 text-white text-[10px] w-5 h-5 flex items-center justify-center rounded-full leading-none">
                 {suspendedCarts.length}
               </span>
             )}
          </button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto p-2">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 px-4 text-center">
               <ShoppingCart size={48} className="mb-3 opacity-20" />
               <p className="font-medium text-gray-500">Sepet boş</p>
               <p className="text-xs text-gray-400 mt-1">
                 USB barkod okuyucu ile anında okutabilir veya kamera butonuna basabilirsiniz.
               </p>
            </div>
          ) : (
            <div className="space-y-2">
              {cart.map((item, idx) => {
                const isRecentlyScanned = lastScannedProductId === item.product.id;
                return (
                <div
                  key={item.product.id}
                  ref={(el) => {
                    cartItemRefs.current[item.product.id] = el;
                  }}
                  className={`flex flex-col p-3 border rounded-lg transition-all duration-300 ${
                    isRecentlyScanned
                      ? 'border-emerald-400 bg-emerald-50/90 ring-2 ring-emerald-200 shadow-sm'
                      : 'border-gray-100 bg-gray-50'
                  }`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex-1 min-w-0">
                      <span className="font-medium text-gray-800 block truncate">{item.product.name}</span>
                      {(item.product.barcode || item.product.code) && (
                        <span className="text-[11px] font-mono text-gray-400">
                          {item.product.barcode || item.product.code}
                        </span>
                      )}
                    </div>
                    <button onClick={() => removeFromCart(item.product.id)} className="text-red-400 hover:text-red-600 ml-2">
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <div className="flex justify-between items-center">
                    <div className="text-sm text-gray-500">
                      {(getProductPrice(item.product) || 0).toLocaleString('tr-TR')} ₺
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 w-full mt-2 sm:mt-0">
                      <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-md shrink-0 w-fit">
                        <button onClick={() => updateQuantity(item.product.id, Math.floor(item.quantity) === item.quantity ? -1 : -item.quantity + Math.floor(item.quantity))} className="p-1 lg:px-2 hover:bg-gray-100 text-gray-600 rounded-l-md w-8 lg:w-auto flex justify-center items-center h-8">-</button>
                        <input 
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={item.quantity}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              setCart(prev => prev.map(cartItem => 
                                cartItem.product.id === item.product.id 
                                  ? { ...cartItem, quantity: val }
                                  : cartItem
                              ));
                            }
                          }}
                          className="w-12 lg:w-16 text-center font-medium border-none focus:ring-0 text-sm p-0 h-8"
                        />
                        <span className="text-[10px] lg:text-xs text-gray-400 pr-1 lg:pr-2 select-none border-l pl-1 lg:pl-2 border-gray-100 flex items-center h-8">{item.product.unit || 'Adet'}</span>
                        <button onClick={() => updateQuantity(item.product.id, Math.floor(item.quantity) === item.quantity ? 1 : Math.ceil(item.quantity) - item.quantity)} className="p-1 lg:px-2 hover:bg-gray-100 text-gray-600 rounded-r-md flex justify-center items-center h-8 w-8 lg:w-auto">+</button>
                      </div>
                      
                      <div className="flex items-center gap-1 shrink-0 w-fit">
                         <span className="text-[10px] lg:text-xs text-gray-500" title="Kısayol: F3">% İskonto</span>
                         <input 
                           type="number" 
                           id={`discount-input-${idx}`}
                           min="0" max="100" 
                           value={item.discount}
                           onChange={(e) => updateDiscount(item.product.id, Number(e.target.value))}
                           className="w-12 lg:w-16 h-8 border border-gray-300 rounded px-1 text-center text-sm" 
                         />
                      </div>
                      
                      <div className="font-bold text-gray-800 text-right flex-1 text-sm lg:text-base">
                        {(((getProductPrice(item.product) || 0) * item.quantity) * (1 - item.discount / 100)).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Toplam ve Butonlar */}
        <div className="p-3 lg:p-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
          <div className={`mb-3 px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            autoEArsivActive
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-white border-gray-200 text-gray-700'
          }`}>
            <div className="flex items-center gap-1.5 font-medium">
              {isProcessingCheckout ? (
                <Loader2 size={14} className="animate-spin text-emerald-600" />
              ) : autoEArsivActive ? (
                <FileText size={14} className="text-emerald-600" />
              ) : (
                <Receipt size={14} className="text-slate-600" />
              )}
              <span>
                {isProcessingCheckout
                  ? '80mm E-Arşiv Fatura kesiliyor...'
                  : autoEArsivActive
                    ? '80mm E-Arşiv Fatura (Esila Efatura)'
                    : '80mm Bilgi Fişi'}
              </span>
              <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-black/5 text-slate-600">
                Port: {activePortLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAutoPrint}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors ${
                  autoPrintEnabled
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-gray-100 text-gray-600 border-gray-300'
                }`}
                title="Her satış tamamlandığında 80mm termal yazıcıdan otomatik yazdır"
              >
                <Printer size={12} />
                {autoPrintEnabled ? 'Otomatik Yazdır: AÇIK' : 'Otomatik Yazdır: KAPALI'}
              </button>

              {lastPrintedDoc && (
                <button
                  type="button"
                  onClick={() => reprintThermalHtml(lastPrintedDoc.html, store.settings)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-[11px] font-medium transition-colors"
                  title={`Son belgeyi tekrar yazdır (${lastPrintedDoc.documentNo})`}
                >
                  <Printer size={12} />
                  Tekrar Yazdır
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-between items-center mb-4 text-lg lg:text-xl">
            <span className="text-gray-600">Ara Toplam:</span>
            <span className="font-bold text-gray-800">{calculateTotal().toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
          </div>
          
          <div className="flex gap-2 mb-4">
             <button
               onClick={handleSuspendCart}
               disabled={cart.length === 0 || isProcessingCheckout}
               className="flex-1 py-2 text-blue-600 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-lg font-medium transition-colors flex items-center justify-center gap-1 lg:gap-2 text-sm lg:text-base"
             >
                <PauseCircle size={18} /> <span className="hidden sm:inline">Askıya Al</span><span className="sm:hidden">Askıya</span>
             </button>
             <button
               onClick={() => setCart([])}
               disabled={cart.length === 0 || isProcessingCheckout}
               className="flex-1 py-2 text-red-600 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-lg font-medium transition-colors text-sm lg:text-base"
             >
                Temizle
             </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 lg:gap-3">
             <button 
               onClick={() => handleCheckout('Nakit')}
               disabled={cart.length === 0 || !canCreate || isProcessingCheckout}
               className="flex flex-col items-center justify-center p-2 lg:p-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
             >
                <Banknote size={24} className="mb-1" />
                <span className="font-bold text-[10px] lg:text-sm text-center">Nakit<br className="hidden lg:block"/><span className="hidden lg:inline">(F1)</span></span>
             </button>
             <button 
               onClick={() => handleCheckout('Kredi Kartı')}
               disabled={cart.length === 0 || !canCreate || isProcessingCheckout}
               className="flex flex-col items-center justify-center p-2 lg:p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
             >
                <CreditCard size={24} className="mb-1" />
                <span className="font-bold text-[10px] lg:text-sm text-center">Kredi<br className="hidden lg:block"/><span className="hidden lg:inline"> Kartı(F4)</span></span>
             </button>
             <button 
               onClick={() => handleCheckout('Cari')}
               disabled={cart.length === 0 || !canCreate || isProcessingCheckout}
               className="flex flex-col items-center justify-center p-2 lg:p-3 bg-orange-500 text-white rounded-xl hover:bg-orange-600 disabled:opacity-50 transition-colors shadow-sm"
             >
                <User size={24} className="mb-1" />
                <span className="font-bold text-[10px] lg:text-sm text-center">Cari<br className="hidden lg:block"/><span className="hidden lg:inline">(F5)</span></span>
             </button>
             <button 
               onClick={() => setShowTaksitModal(true)}
               disabled={cart.length === 0 || !canCreate || isProcessingCheckout}
               className="flex flex-col items-center justify-center p-2 lg:p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow-sm"
             >
                <Clock size={24} className="mb-1" />
                <span className="font-bold text-[10px] lg:text-sm text-center">Taksitli<br className="hidden lg:block"/><span className="hidden lg:inline">Satış</span></span>
             </button>
          </div>
          <button
            type="button"
            onClick={() => setShowPaytrModal(true)}
            disabled={cart.length === 0 || !canCreate || isProcessingCheckout}
            className="mt-2.5 w-full py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <ShieldCheck size={18} />
            <span>PayTR Sanal POS / Ödeme Linki</span>
            <Link2 size={15} className="opacity-85" />
          </button>
        </div>
      </div>
      
            {/* Taksit Modal */}
      {showTaksitModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm overflow-hidden flex flex-col">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
               <h3 className="font-bold text-gray-800 text-lg flex items-center gap-2">
                 <Clock className="text-indigo-600" size={24} />
                 Taksitli Satış
               </h3>
               <button 
                 onClick={() => setShowTaksitModal(false)} 
                 className="text-gray-500 hover:text-red-500 p-1 rounded-lg transition-colors"
               >
                  <X size={24} />
               </button>
            </div>
            
            <div className="p-6 bg-white space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Taksit Sayısı</label>
                  <select 
                    value={taksitSayisi}
                    onChange={(e) => setTaksitSayisi(Number(e.target.value))}
                    className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                     {[2,3,4,5,6,9,12].map(n => <option key={n} value={n}>{n} Taksit</option>)}
                  </select>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ödeme Aralığı</label>
                  <select 
                    value={taksitAraligi}
                    onChange={(e) => setTaksitAraligi(Number(e.target.value))}
                    className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                     <option value={15}>15 Günde Bir</option>
                     <option value={30}>Ayda Bir</option>
                  </select>
               </div>
               
               <div className="p-3 bg-indigo-50 text-indigo-800 rounded-lg text-sm">
                  Toplam Tutar: <span className="font-bold">{calculateTotal().toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span><br/>
                  Taksit Tutarı: <span className="font-bold">{(calculateTotal() / taksitSayisi).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
               </div>
            </div>
            <div className="p-4 border-t bg-gray-50 flex gap-2">
               <button 
                 onClick={() => setShowTaksitModal(false)}
                 className="flex-1 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 font-medium transition-colors"
               >
                 İptal
               </button>
               <button 
                 onClick={() => {
                   setShowTaksitModal(false);
                   handleCheckout('Taksit', { count: taksitSayisi, intervalDays: taksitAraligi });
                 }}
                 className="flex-1 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-medium transition-colors"
               >
                 Onayla
               </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgraded Mobile Camera Barcode Scanner Modal */}
      <PosCameraScannerModal
        isOpen={isScanning}
        onClose={() => setIsScanning(false)}
        onScan={(decodedText) => processScannedBarcode(decodedText, 'camera')}
        onUpdateCartQty={(productId, delta) => updateQuantity(productId, delta)}
        onQuickCreateBarcode={canCreate ? openQuickCreateModal : undefined}
        cartItemCount={totalCartUnits}
        cartTotal={calculateTotal()}
        getCartQty={(productId) => cart.find((c) => c.product.id === productId)?.quantity || 0}
        soundEnabled={scanSoundEnabled}
        onToggleSound={toggleScanSound}
      />

      {/* Quick Create Product from Unknown Barcode Modal */}
      {quickCreateBarcode !== null && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setQuickCreateBarcode(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-gray-800 text-base flex items-center gap-2">
                <PlusCircle className="text-emerald-600" size={20} />
                Barkoddan Hızlı Ürün Ekle
              </h3>
              <button
                type="button"
                onClick={() => setQuickCreateBarcode(null)}
                className="text-gray-500 hover:text-red-500 p-1 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickProduct} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Okutulan Barkod</label>
                <input
                  type="text"
                  value={quickCreateBarcode}
                  readOnly
                  className="w-full px-3 py-2 bg-gray-100 border border-gray-200 rounded-lg font-mono text-sm text-gray-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Ürün Adı *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Örn: Su 0.5L"
                  value={quickCreateForm.name}
                  onChange={(e) => setQuickCreateForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Satış Fiyatı (₺) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="0.00"
                    value={quickCreateForm.price}
                    onChange={(e) => setQuickCreateForm((f) => ({ ...f, price: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Başlangıç Stoğu</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={quickCreateForm.stock}
                    onChange={(e) => setQuickCreateForm((f) => ({ ...f, stock: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Birim</label>
                  <select
                    value={quickCreateForm.unit}
                    onChange={(e) => setQuickCreateForm((f) => ({ ...f, unit: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                  >
                    <option value="Adet">Adet</option>
                    <option value="Paket">Paket</option>
                    <option value="Koli">Koli</option>
                    <option value="Kg">Kg</option>
                    <option value="Litre">Litre</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">KDV Oranı (%)</label>
                  <select
                    value={quickCreateForm.taxRate}
                    onChange={(e) => setQuickCreateForm((f) => ({ ...f, taxRate: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                  >
                    <option value="0">%0</option>
                    <option value="1">%1</option>
                    <option value="10">%10</option>
                    <option value="20">%20</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setQuickCreateBarcode(null)}
                  className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-medium text-sm transition-colors"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors"
                >
                  Kaydet ve Sepete Ekle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspended Carts Modal */}
      {showSuspendedModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowSuspendedModal(false)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh]" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
               <h3 className="font-bold text-gray-800 text-lg flex items-center gap-2">
                 <Clock className="text-emerald-600" size={24} />
                 Bekleyen / Askıdaki Sepetler
               </h3>
               <button 
                 onClick={() => setShowSuspendedModal(false)} 
                 className="text-gray-500 hover:text-red-500 p-1 rounded-lg transition-colors"
               >
                  <X size={24} />
               </button>
            </div>
            
            <div className="p-4 overflow-y-auto flex-1 bg-gray-50">
               {suspendedCarts.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">
                     <Clock size={48} className="mx-auto mb-4 opacity-30" />
                     <p className="text-lg">Bekleyen sepet bulunamadı.</p>
                  </div>
               ) : (
                  <div className="space-y-3">
                     {suspendedCarts.map((c: any) => (
                        <div key={c.id} className="bg-white p-3 sm:p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0">
                           <div>
                              <h4 className="font-bold text-gray-800 text-base sm:text-lg">{c.name}</h4>
                              <p className="text-xs sm:text-sm text-gray-500 flex items-center gap-2 mt-1">
                                 <Clock size={14} /> {c.date} 
                                 <span className="text-gray-300">|</span> 
                                 {c.items.reduce((acc: number, item: any) => acc + item.quantity, 0)} ürün
                              </p>
                           </div>
                           <div className="flex gap-2 w-full sm:w-auto">
                              <button 
                                 onClick={() => handleRemoveSuspended(c.id)}
                                 className="text-red-500 hover:bg-red-50 p-2 rounded-lg transition-colors border border-red-100 sm:border-none shrink-0"
                                 title="Sil"
                              >
                                 <Trash2 size={20} />
                              </button>
                              <button 
                                 onClick={() => handleResumeCart(c)}
                                 className="bg-emerald-100 text-emerald-700 hover:bg-emerald-200 px-4 py-2 rounded-lg font-medium transition-colors flex-1 sm:flex-none text-center"
                              >
                                 Geri Çağır
                              </button>
                           </div>
                        </div>
                     ))}
                  </div>
               )}
            </div>
            <div className="p-4 border-t bg-white">
               <button 
                 onClick={() => setShowSuspendedModal(false)}
                 className="w-full py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 font-medium transition-colors"
               >
                 Kapat
               </button>
            </div>
          </div>
        </div>
      )}

      {showPaytrModal && (() => {
        const selectedCust = customers.find((c) => String(c.id) === String(selectedCustomerId));
        return (
          <PaytrPaymentModal
            isOpen={showPaytrModal}
            onClose={() => setShowPaytrModal(false)}
            module="hizlisatis"
            defaultTab="iframe"
            customerId={selectedCust?.id}
            customerName={selectedCust?.companyName || selectedCust?.name || 'Perakende Müşteri'}
            customerEmail={selectedCust?.email || ''}
            customerPhone={selectedCust?.phone || ''}
            customerAddress={selectedCust?.address || ''}
            title={`Hızlı Satış Tahsilatı (${cart.reduce((s, i) => s + i.quantity, 0)} Ürün)`}
            description={`Hızlı Satış Sepet Tutarı - ${selectedCust?.name || 'Perakende Müşteri'}`}
            amount={Number(calculateTotal().toFixed(2))}
            allowEditAmount={false}
            basket={cart.map((item) => {
              const unitPrice = getProductPrice(item.product);
              const discountedUnit = unitPrice * (1 - (item.discount || 0) / 100);
              return {
                name: item.product.name,
                price: Number(discountedUnit.toFixed(2)),
                quantity: item.quantity,
              };
            })}
            onPaymentSuccess={(info) => {
              setShowPaytrModal(false);
              handleCheckout('Kredi Kartı', undefined, { merchantOid: info.merchantOid });
            }}
          />
        );
      })()}
    </div>
  );
};
