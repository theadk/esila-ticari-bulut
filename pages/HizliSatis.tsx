import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { ShoppingCart, Search, Plus, Minus, Trash2, CreditCard, Banknote, CheckCircle, UserPlus, User, Camera, X, PauseCircle, Clock, FileText, Receipt, Loader2, Printer, ShieldCheck, Link2 } from 'lucide-react';
import { Html5QrcodeScanner } from 'html5-qrcode';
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

  const getAvailableStock = (product: Product) => {
    if (assigned) {
      const wStock = product.warehouseStocks?.find(w => w.warehouseId === assigned);
      if (wStock) return wStock.stock;
      if (product.warehouse === assigned) return product.stock;
      return 0; // If assigned to another warehouse, no stock available here unless explicitly in warehouseStocks
    }
    if (product.warehouseStocks && product.warehouseStocks.length > 0) {
      return product.warehouseStocks.reduce((sum, w) => sum + (Number(w.stock) || 0), 0);
    }
    return product.stock || 0; // Global fallback
  };

  const handleAddToCart = (product: Product) => {
    if (!isProductActive(product)) {
      toast.error(`"${product.name}" pasif durumda. ${PASSIVE_PRODUCT_MESSAGE}`);
      return;
    }
    const availableStock = getAvailableStock(product);
    
    if (availableStock <= 0) {
      toast.error(`${product.name} stokta yok!`);
      return;
    }

    const existingInCart = cart.find(item => item.product.id === product.id);
    if (existingInCart && existingInCart.quantity >= availableStock) {
      toast.error(`Stok yetersiz! Mevcut stok: ${availableStock}`);
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= availableStock) {
          return prev;
        }
        return prev.map(item => item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { product, quantity: 1, discount: 0 }];
    });
    setSearchTerm('');
    if (searchInputRef.current) searchInputRef.current.focus();
  };

  const updateQuantity = (productId: string, delta: number) => {
    const targetItem = cart.find(item => item.product.id === productId);
    if (!targetItem) return;
    const availableStock = getAvailableStock(targetItem.product);
    const nextQ = targetItem.quantity + delta;
    if (nextQ > availableStock) {
      toast.error(`Stok yetersiz! Mevcut stok: ${availableStock}`);
      return;
    }

    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQ = item.quantity + delta;
        if (newQ > availableStock) {
          return item;
        }
        return newQ > 0 ? { ...item, quantity: newQ } : item;
      }
      return item;
    }));
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateDiscount = (productId: string, discount: number) => {
    setCart(prev => prev.map(item => item.product.id === productId ? { ...item, discount: Math.min(100, Math.max(0, discount)) } : item));
  };

  const isSupplier = customers.find(c => String(c.id) === String(selectedCustomerId))?.type === 'Satıcı';
  const getProductPrice = (p: Product) => (isSupplier && p.supplierPrice) ? p.supplierPrice : p.price;

  const calculateTotal = () => {
    return cart.reduce((total, item) => total + (getProductPrice(item.product) * item.quantity * (1 - item.discount / 100)), 0);
  };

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
        const tx1 = {
          id: paytrMeta?.merchantOid
            ? `PAYTR-CTX-${paytrMeta.merchantOid}`.slice(0, 64)
            : `CTX-${Date.now()}`,
          customerId: currentCustomer.id,
          date: new Date().toISOString().split('T')[0],
          type: 'Alacak' as const,
          amount: totalAmount,
          description: paytrMeta?.merchantOid
            ? `Hızlı Satış Tahsilatı (PayTR) [${paytrMeta.merchantOid}]`
            : `Hızlı Satış Tahsilatı (${paymentMethod})`
        };
        newTransactions.push(tx1);
        finalBalanceDelta -= totalAmount;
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

      
      store.setTransactions((prev: any) => [...(prev || []), ...newTransactions]);
      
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
          currency: newOrder.currency || 'TRY',
          exchangeRate: newOrder.exchangeRate,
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
    const term = searchTerm.toLowerCase();
    return products.filter(p => 
      (p.name || '').toLowerCase().includes(term) || 
      (p.barcode || '').toLowerCase().includes(term) || 
      (p.code || '').toLowerCase().includes(term)
    );
  };

  const filteredProducts = filterProducts();

  // If exact barcode match, auto-add
  useEffect(() => {
    if (!searchTerm) return;
    if (filteredProducts.length === 1 && filteredProducts[0].barcode === searchTerm) {
      handleAddToCart(filteredProducts[0]);
      return;
    }
    const passiveExact = warehouseProducts.find(
      (p) => !isProductActive(p) && (String(p.barcode) === searchTerm || String(p.code) === searchTerm)
    );
    if (passiveExact) {
      toast.error(`"${passiveExact.name}" pasif durumda olduğu için sepete eklenemez.`);
      setSearchTerm('');
    }
  }, [searchTerm]);

  // Handle Barcode Scanner from Camera
  useEffect(() => {
    if (isScanning) {
      const scanner = new Html5QrcodeScanner(
        "barcode-reader",
        { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
        false
      );

      scanner.render(
        (decodedText) => {
          scanner.clear();
          setIsScanning(false);
          const foundProduct = warehouseProducts.find(p => String(p.barcode) === decodedText || String(p.code) === decodedText);
          if (foundProduct) {
             if (!isProductActive(foundProduct)) {
                toast.error(`"${foundProduct.name}" pasif durumda olduğu için satışa eklenemez.`);
                return;
             }
             handleAddToCart(foundProduct);
             // Play success sound
             try {
                const audio = new Audio('/success.mp3');
                audio.play().catch(e => console.log('Audio error:', e));
             } catch (e) {}
          } else {
             toast.error('Ürün bulunamadı: ' + decodedText);
          }
        },
        (error) => {
          // ignore error which happens continuously
        }
      );

      return () => {
        scanner.clear().catch(error => {
          console.error("Failed to clear html5QrcodeScanner. ", error);
        });
      };
    }
  }, [isScanning, products]);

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
        <div className="bg-white p-3 lg:p-4 rounded-xl shadow-sm border border-gray-200">
          <div className="flex flex-col sm:flex-row gap-3 lg:gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Barkod okutun veya ürün adı/kodu arayın... (F2 ile odaklan)"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-12 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 text-lg"
                autoFocus
              />
              <button 
                onClick={() => setIsScanning(true)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600 hover:bg-emerald-50 p-1.5 rounded-md transition-colors"
                title="Kamerayla Barkod Okut"
              >
                 <Camera size={20} />
              </button>
            </div>
            <div className="w-full sm:w-1/3 relative flex items-center gap-2">
              <User className="text-gray-400 shrink-0" size={20} />
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="flex-1 py-3 border border-gray-300 rounded-lg px-2 w-full"
              >
                <option value="">Perakende (Cari Seçilmedi)</option>
                {activeCustomers.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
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
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
               <ShoppingCart size={48} className="mb-4 opacity-20" />
               <p>Sepet boş</p>
            </div>
          ) : (
            <div className="space-y-2">
              {cart.map((item, idx) => (
                <div key={item.product.id} className="flex flex-col p-3 border border-gray-100 bg-gray-50 rounded-lg">
                  <div className="flex justify-between items-start mb-2">
                    <span className="font-medium text-gray-800 flex-1">{item.product.name}</span>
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
              ))}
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

      {/* Scanner Modal */}
      {isScanning && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col">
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
               <div id="barcode-reader" className="w-full border-none"></div>
            </div>
            <div className="p-4 text-center text-sm text-gray-600 bg-gray-50 font-medium">
               Kameranızı ürün barkoduna doğru tutun.<br/>
               Ürün bulunduğunda otomatik olarak sepete eklenecektir.
            </div>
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
