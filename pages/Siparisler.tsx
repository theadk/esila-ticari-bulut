import React, { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Plus,
  Minus,
  Search,
  ShoppingCart,
  User,
  Send,
  FileText,
  X,
  Package,
  ArrowUpDown,
  Printer,
  Trash2,
  Receipt,
  Loader2,
  CheckCircle2,
  Truck,
  Eye,
  Wrench,
  LayoutGrid,
  Table as TableIcon,
  Clock,
  Wallet,
  Building2,
  Phone,
  MapPin,
  Calendar,
  StickyNote,
  RotateCcw,
  PackageCheck,
} from 'lucide-react';
import { QuickEDespatchModal, QuickEDespatchPrefill } from '../components/QuickEDespatchModal';
import { BulkEDespatchModal } from '../components/BulkEDespatchModal';
import { OrderDetailDrawer } from '../components/OrderDetailDrawer';
import { QuantityInput } from '../components/QuantityInput';
import { useAppStore } from '../lib/store';
import { confirmAction } from '../lib/confirmDialog';
import {
  buildOrderDeleteConfirmMessage,
  cancelOrderWithFinancialCleanup,
  deleteOrdersWithFinancialCleanup,
} from '../lib/orderCleanup';
import {
  isProductActive,
  isCustomerActive,
  getActiveProducts,
  getActiveCustomers,
  findPassiveProducts,
  PASSIVE_PRODUCT_MESSAGE,
  PASSIVE_CUSTOMER_MESSAGE,
} from '../lib/statusUtils';
import { Order, OrderStatus, OrderItem, Product, Customer } from '../types';
import {
  isAutoEArsivEnabled,
  issueAutoEArsivInvoice,
  printEArsivThermalCopy,
  printInfoReceiptThermal,
} from '../lib/autoEArsiv';

const formatSafeDate = (val?: string) => {
  if (!val) return '-';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('tr-TR');
};

const STATUS_BADGE_MAP: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'bg-amber-50 text-amber-700 border-amber-200',
  [OrderStatus.PREPARED]: 'bg-sky-50 text-sky-700 border-sky-200',
  [OrderStatus.SHIPPED]: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  [OrderStatus.COMPLETED]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [OrderStatus.CANCELLED]: 'bg-rose-50 text-rose-700 border-rose-200',
};

const STATUS_BAR_COLOR: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'bg-amber-500',
  [OrderStatus.PREPARED]: 'bg-sky-500',
  [OrderStatus.SHIPPED]: 'bg-indigo-500',
  [OrderStatus.COMPLETED]: 'bg-emerald-500',
  [OrderStatus.CANCELLED]: 'bg-rose-400',
};

export const Siparisler: React.FC = () => {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create');

  // Create Order State
  const [customerInfo, setCustomerInfo] = useState({
    id: '',
    name: '',
    companyName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    district: '',
    balance: 0,
    type: '',
  });
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [cartItems, setCartItems] = useState<OrderItem[]>([]);
  const [notes, setNotes] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // History State
  const [historySearch, setHistorySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'total_desc' | 'total_asc'>('date_desc');
  const [historyView, setHistoryView] = useState<'table' | 'cards'>('table');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [invoicingOrderId, setInvoicingOrderId] = useState<string | null>(null);
  const [openDespatchAfterOrder, setOpenDespatchAfterOrder] = useState(false);
  const [despatchModalPrefill, setDespatchModalPrefill] = useState<QuickEDespatchPrefill | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkDespatchPrefills, setBulkDespatchPrefills] = useState<QuickEDespatchPrefill[] | null>(null);

  const autoEArsivActive = isAutoEArsivEnabled(store.settings);
  const allOrders = store.orders || [];

  const selectedOrder = useMemo(
    () => (selectedOrderId ? allOrders.find((o) => o.id === selectedOrderId) || null : null),
    [selectedOrderId, allOrders]
  );

  const findOrderEInvoice = (orderId: string) =>
    (store.eInvoices || []).find((inv: any) => String(inv.orderId) === String(orderId));

  const findOrderEDespatch = (orderId: string) =>
    (store.eDespatches || []).find((d) => String(d.orderId) === String(orderId));

  const buildOrderDespatchPrefill = (order: Order): QuickEDespatchPrefill => {
    const cust = store.customers?.find((c: any) => String(c.id) === String(order.customerId));
    return {
      sourceLabel: `Sipariş #${order.id}`,
      orderId: order.id,
      customerId: order.customerId,
      customerName: cust?.companyName || cust?.name || order.customerName,
      customerTaxNumber: cust?.taxNumber || cust?.tcNo || '',
      customerTaxOffice: cust?.taxOffice || '',
      customerAddress: cust?.address || '',
      customerCity: cust?.city || 'İstanbul',
      customerDistrict: cust?.district || 'Merkez',
      items: (order.items || []).map((i) => ({
        productId: i.productId,
        productName: i.productName,
        quantity: Number(i.quantity) || 1,
        unit: i.unit || 'Adet',
        unitPrice: Number(i.price) || 0,
      })),
      notes: order.notes ? `${order.id} no'lu sipariş sevkiyatı. ${order.notes}` : `${order.id} no'lu sipariş sevkiyatı.`,
      transportMode: order.cargoProvider && order.cargoProvider !== 'Kendi Aracımız' ? 'carrier' : 'own',
      carrierName: order.cargoProvider && order.cargoProvider !== 'Kendi Aracımız' ? order.cargoProvider : undefined,
    };
  };

  const openEDespatchForOrder = (order: Order) => {
    setDespatchModalPrefill(buildOrderDespatchPrefill(order));
  };

  const activeCustomers = useMemo(() => getActiveCustomers(store.customers), [store.customers]);
  const activeProducts = useMemo(() => getActiveProducts(store.products), [store.products]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return activeCustomers.slice(0, 12);
    return activeCustomers
      .filter(
        (c: Customer) =>
          String(c.name || '').toLowerCase().includes(q) ||
          String(c.companyName || '').toLowerCase().includes(q) ||
          String(c.phone || '').toLowerCase().includes(q) ||
          String(c.city || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [activeCustomers, customerSearch]);

  const productCategories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p: any) => {
      const cat = String(p.category || '').trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const lower = productSearch.trim().toLowerCase();
    return activeProducts
      .filter((p: any) => {
        if (selectedCategory !== 'ALL' && String(p.category || '').trim() !== selectedCategory) {
          return false;
        }
        if (!lower) return true;
        return (
          String(p.name || '').toLowerCase().includes(lower) ||
          String(p.code || '').toLowerCase().includes(lower) ||
          String(p.sku || '').toLowerCase().includes(lower) ||
          String(p.barcode || '').toLowerCase().includes(lower) ||
          String(p.category || '').toLowerCase().includes(lower)
        );
      })
      .slice(0, 24);
  }, [activeProducts, productSearch, selectedCategory]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    cartItems.forEach((i) => map.set(i.productId, i.quantity));
    return map;
  }, [cartItems]);

  const customerPastOrderCount = useMemo(() => {
    if (!customerInfo.id) return 0;
    return allOrders.filter((o) => String(o.customerId) === String(customerInfo.id)).length;
  }, [customerInfo.id, allOrders]);

  const totals = useMemo(() => {
    const subTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const taxTotal = cartItems.reduce(
      (sum, item) => sum + (item.price * item.quantity * (item.taxRate ?? 20)) / 100,
      0
    );
    const totalUnits =
      Math.round(cartItems.reduce((sum, item) => sum + item.quantity, 0) * 10000) / 10000;
    return { subTotal, taxTotal, total: subTotal + taxTotal, totalUnits };
  }, [cartItems]);

  const addToCart = (product: Product) => {
    if (!isProductActive(product)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }
    setCartItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = Math.round((existing.quantity + 1) * 10000) / 10000;
        return prev.map((i) => (i.productId === product.id ? { ...i, quantity: nextQty } : i));
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          quantity: 1,
          price: Number(product.price) || 0,
          taxRate: product.taxRate ?? 20,
          unit: product.unit || 'Adet',
        },
      ];
    });
    toast.success(`${product.name} sepete eklendi`);
  };

  const setItemQuantity = (productId: string, quantity: number) => {
    const clean = Math.max(0.01, Math.round(quantity * 10000) / 10000);
    setCartItems((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, quantity: clean } : item))
    );
  };

  const updateItemPrice = (productId: string, newPrice: number) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, price: Math.max(0, newPrice) } : item
      )
    );
  };

  const removeFromCart = (productId: string) => {
    setCartItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  const clearForm = () => {
    setCustomerInfo({
      id: '',
      name: '',
      companyName: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      district: '',
      balance: 0,
      type: '',
    });
    setCustomerSearch('');
    setCustomerPickerOpen(false);
    setCartItems([]);
    setNotes('');
    setExpectedDeliveryDate('');
  };

  const selectCustomer = (cust: Customer) => {
    if (!isCustomerActive(cust)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    setCustomerInfo({
      id: cust.id,
      name: cust.name,
      companyName: cust.companyName || '',
      phone: cust.phone || '',
      email: cust.email || '',
      address: cust.address || '',
      city: cust.city || '',
      district: cust.district || '',
      balance: Number(cust.balance) || 0,
      type: cust.type || '',
    });
    setCustomerPickerOpen(false);
  };

  const handleUpdateOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    store.setOrders((prev: Order[]) =>
      (prev || []).map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    toast.success(`Sipariş durumu "${newStatus}" olarak güncellendi.`);
  };

  const printOrderThermal = (order: Order, existingInvoice?: any) => {
    const customer = store.customers?.find((c: any) => String(c.id) === String(order.customerId));
    const pricesAreNet =
      typeof order.subTotal === 'number' &&
      typeof order.taxTotal === 'number' &&
      order.taxTotal > 0;
    const receiptItems = (order.items || []).map((i) => ({
      name: i.productName,
      quantity: i.quantity,
      unit: i.unit || 'Adet',
      price: i.price,
      total: i.price * i.quantity,
      taxRate: i.taxRate ?? 20,
    }));

    if (existingInvoice) {
      const hasInvoiceItems = Array.isArray(existingInvoice.items) && existingInvoice.items.length > 0;
      const invoiceReceiptItems = hasInvoiceItems
        ? existingInvoice.items.map((i: any) => {
            const p = Number(i.price ?? i.unitPrice ?? 0);
            const q = Number(i.quantity) || 1;
            return {
              name: i.productName || i.name || 'Ürün / Hizmet',
              quantity: q,
              unit: i.unit || 'Adet',
              price: p,
              total: p * q,
              taxRate: i.taxRate ?? 20,
            };
          })
        : receiptItems;
      const invoiceTcmbNote =
        existingInvoice.originalCurrency &&
        existingInvoice.originalCurrency !== 'TRY' &&
        Number(existingInvoice.exchangeRate) > 0
          ? String(existingInvoice.notes || existingInvoice.note || '')
              .split('|')
              .map((s: string) => s.trim())
              .filter((s: string) => /TCMB|Orijinal Satış/i.test(s))
              .join(' | ') ||
            `1 ${existingInvoice.originalCurrency} = ${Number(existingInvoice.exchangeRate).toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} TL`
          : undefined;
      printEArsivThermalCopy({
        settings: store.settings,
        documentID: existingInvoice.id,
        documentUUID: existingInvoice.uuid,
        orderId: order.id,
        customer,
        customerName: order.customerName || 'Müşteri',
        date: existingInvoice.date || order.date,
        items: invoiceReceiptItems,
        subTotal: typeof existingInvoice.subTotal === 'number' ? existingInvoice.subTotal : order.subTotal,
        taxTotal: typeof existingInvoice.taxTotal === 'number' ? existingInvoice.taxTotal : order.taxTotal,
        total: Number(existingInvoice.total ?? existingInvoice.amount ?? order.total),
        currency: existingInvoice.currency || 'TRY',
        exchangeRateNote: invoiceTcmbNote,
        pricesIncludeTax: hasInvoiceItems ? true : !pricesAreNet,
        autoPrint: true,
      });
    } else {
      printInfoReceiptThermal({
        settings: store.settings,
        receiptNumber: order.id,
        customerName: order.customerName || 'Müşteri',
        date: order.date,
        items: receiptItems,
        subTotal: order.subTotal,
        taxTotal: order.taxTotal,
        total: order.total,
        autoPrint: true,
      });
    }
  };

  const handleDirectEArsivForOrder = async (order: Order) => {
    if (order.status === OrderStatus.CANCELLED || invoicingOrderId) return;
    const existing = findOrderEInvoice(order.id);
    if (existing) {
      toast.success(`Bu sipariş zaten E-Arşiv olarak kesilmiş: ${existing.id}`);
      printOrderThermal(order, existing);
      return;
    }

    setInvoicingOrderId(order.id);
    const toastId = toast.loading('Esila Efatura üzerinden E-Arşiv Fatura kesiliyor...');
    try {
      const customer = store.customers?.find((c: any) => String(c.id) === String(order.customerId));
      const pricesAreNet =
        typeof order.subTotal === 'number' && typeof order.taxTotal === 'number' && order.taxTotal > 0;
      const result = await issueAutoEArsivInvoice({
        source: 'siparis',
        orderId: order.id,
        customer,
        customerName: order.customerName,
        items: (order.items || []).map((i) => ({
          productId: i.productId,
          productName: i.productName,
          quantity: i.quantity,
          unit: i.unit || 'Adet',
          unitPrice: i.price,
          taxRate: i.taxRate ?? 20,
        })),
        subTotal: order.subTotal,
        taxTotal: order.taxTotal,
        total: order.total,
        currency: order.currency || 'TRY',
        exchangeRate: order.exchangeRate,
        notes: order.notes,
        pricesIncludeTax: !pricesAreNet,
        settings: store.settings,
        existingEInvoices: store.eInvoices || [],
        hydrateEInvoices: store.hydrateEInvoices,
      });

      if (result.success && result.documentID) {
        toast.success(`E-Arşiv Fatura kesildi: ${result.documentID}`, { id: toastId, duration: 5000 });
        printOrderThermal(order, result.invoiceRecord);
      } else {
        toast.error(`E-Arşiv kesilemedi: ${result.error || 'Bilinmeyen hata'}`, {
          id: toastId,
          duration: 6000,
        });
      }
    } finally {
      setInvoicingOrderId(null);
    }
  };

  const handleCreateOrder = async () => {
    if (!customerInfo.id || cartItems.length === 0) {
      toast.error('Lütfen bir müşteri seçin ve sepete ürün ekleyin.');
      return;
    }

    const selectedCustomerCheck = store.customers?.find((c: any) => c.id === customerInfo.id);
    if (selectedCustomerCheck && !isCustomerActive(selectedCustomerCheck)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    const passiveItems = findPassiveProducts(
      cartItems.map((i) => i.productId),
      store.products
    );
    if (passiveItems.length > 0) {
      toast.error(
        `Pasif durumdaki ürün (${passiveItems.map((p) => p.name).join(', ')}) ile sipariş oluşturulamaz.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const orderItemsSnapshot = [...cartItems];
      const totalsSnapshot = { ...totals };
      const notesSnapshot = notes;
      const selectedCustomer = selectedCustomerCheck;

      const newOrder: Order = {
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        id: `ORD-${Date.now()}`,
        customerId: customerInfo.id,
        customerName: customerInfo.name,
        date: new Date().toISOString(),
        items: orderItemsSnapshot,
        subTotal: totalsSnapshot.subTotal,
        taxTotal: totalsSnapshot.taxTotal,
        total: totalsSnapshot.total,
        status: OrderStatus.PENDING,
        notes: notesSnapshot,
      };

      store.setOrders((prev: Order[]) => [newOrder, ...(prev || [])]);

      // Update customer balance and add transaction
      if (selectedCustomer) {
        const newTx = {
          id: `CTX-ORD-${Date.now()}`,
          customerId: selectedCustomer.id,
          orderId: newOrder.id,
          date: new Date().toISOString().split('T')[0],
          type: 'Borç' as const,
          amount: totalsSnapshot.total,
          description: `Sipariş #${newOrder.id}`,
        };

        const currentBalance = Number(selectedCustomer.balance) || 0;
        store.setCustomers((prev: any) =>
          prev.map((c: any) =>
            c.id === selectedCustomer.id
              ? { ...c, balance: currentBalance + totalsSnapshot.total }
              : c
          )
        );
        store.setTransactions((prev: any) => [newTx, ...(prev || [])]);
      }

      if (autoEArsivActive) {
        const toastId = toast.loading('Esila Efatura üzerinden E-Arşiv Fatura kesiliyor...');
        const result = await issueAutoEArsivInvoice({
          source: 'siparis',
          orderId: newOrder.id,
          customer: selectedCustomer,
          customerName: customerInfo.name,
          items: orderItemsSnapshot.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            unit: i.unit || 'Adet',
            unitPrice: i.price,
            taxRate: i.taxRate ?? 20,
          })),
          subTotal: totalsSnapshot.subTotal,
          taxTotal: totalsSnapshot.taxTotal,
          total: totalsSnapshot.total,
          currency: newOrder.currency || 'TRY',
          exchangeRate: newOrder.exchangeRate,
          notes: notesSnapshot,
          pricesIncludeTax: false,
          settings: store.settings,
          existingEInvoices: store.eInvoices || [],
          hydrateEInvoices: store.hydrateEInvoices,
        });

        if (result.success && result.documentID) {
          toast.success(`Sipariş oluşturuldu · E-Arşiv Fatura kesildi: ${result.documentID}`, {
            id: toastId,
            duration: 5000,
          });
          printOrderThermal(newOrder, result.invoiceRecord);
        } else {
          toast.error(
            `Sipariş kaydedildi ancak E-Arşiv Fatura kesilemedi: ${result.error || 'Bilinmeyen hata'}. Bilgi fişi yazdırılıyor.`,
            { id: toastId, duration: 6000 }
          );
          printOrderThermal(newOrder);
        }
      } else {
        printOrderThermal(newOrder);
        toast.success('Sipariş oluşturuldu ve bilgi fişi yazdırıldı!');
      }

      clearForm();
      setActiveTab('history');
      if (openDespatchAfterOrder) {
        openEDespatchForOrder(newOrder);
      }
    } catch (error: any) {
      toast.error(error.message || 'Hata oluştu');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Order Analytics for History Tab
  const orderStats = useMemo(() => {
    const counts: Record<OrderStatus, number> = {
      [OrderStatus.PENDING]: 0,
      [OrderStatus.PREPARED]: 0,
      [OrderStatus.SHIPPED]: 0,
      [OrderStatus.COMPLETED]: 0,
      [OrderStatus.CANCELLED]: 0,
    };
    let activeRevenue = 0;
    let activeCount = 0;
    let invoicedCount = 0;
    let despatchedCount = 0;

    allOrders.forEach((o) => {
      if (counts[o.status] !== undefined) counts[o.status] += 1;
      if (o.status !== OrderStatus.CANCELLED) {
        activeRevenue += Number(o.total) || 0;
        activeCount += 1;
        if (findOrderEInvoice(o.id)) invoicedCount += 1;
        if (findOrderEDespatch(o.id)) despatchedCount += 1;
      }
    });

    return {
      totalCount: allOrders.length,
      activeCount,
      activeRevenue,
      avgOrderValue: activeCount > 0 ? activeRevenue / activeCount : 0,
      counts,
      invoicedCount,
      despatchedCount,
      awaitingInvoiceCount: Math.max(0, activeCount - invoicedCount),
    };
  }, [allOrders, store.eInvoices, store.eDespatches]);

  const filteredOrders = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = allOrders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      const itemsText = (o.items || [])
        .map((i) => String(i.productName || ''))
        .join(' ')
        .toLowerCase();
      return (
        String(o.id || '').toLowerCase().includes(q) ||
        String(o.customerName || '').toLowerCase().includes(q) ||
        String(o.serviceTicketId || '').toLowerCase().includes(q) ||
        itemsText.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') {
        return (new Date(a.date || 0).getTime() || 0) - (new Date(b.date || 0).getTime() || 0);
      }
      if (sortBy === 'total_desc') {
        return (Number(b.total) || 0) - (Number(a.total) || 0);
      }
      if (sortBy === 'total_asc') {
        return (Number(a.total) || 0) - (Number(b.total) || 0);
      }
      return (new Date(b.date || 0).getTime() || 0) - (new Date(a.date || 0).getTime() || 0);
    });
  }, [allOrders, historySearch, statusFilter, sortBy]);

  const selectableOrders = useMemo(() => filteredOrders, [filteredOrders]);

  const allSelectableOrdersChecked =
    selectableOrders.length > 0 && selectableOrders.every((o) => selectedOrderIds.includes(o.id));

  const toggleSelectOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectAllOrders = () => {
    if (allSelectableOrdersChecked) {
      const visibleIds = new Set(selectableOrders.map((o) => o.id));
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set([...selectedOrderIds, ...selectableOrders.map((o) => o.id)]);
      setSelectedOrderIds(Array.from(merged));
    }
  };

  const handleOpenBulkDespatchForOrders = () => {
    const targets = allOrders.filter(
      (o) => selectedOrderIds.includes(o.id) && o.status !== OrderStatus.CANCELLED
    );
    if (targets.length === 0) {
      toast.error('Toplu E-İrsaliye kesmek için en az bir aktif sipariş seçin.');
      return;
    }
    setBulkDespatchPrefills(targets.map((o) => buildOrderDespatchPrefill(o)));
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.status === OrderStatus.CANCELLED) return;
    if (
      !(await confirmAction(
        `${order.id} numaralı siparişi iptal etmek istediğinize emin misiniz?\n\nBağlı cari hareketleri ve varsa kasa/banka tahsilatları temizlenip bakiyeler geri alınacaktır.`,
        {
          title: 'Siparişi İptal Et',
          confirmLabel: 'Evet, İptal Et',
          cancelLabel: 'Vazgeç',
          variant: 'amber',
        }
      ))
    )
      return;

    const result = cancelOrderWithFinancialCleanup(order, store, {
      restoreStock: String(order.id || '').includes('-SIP-HS-'),
    });
    setSelectedOrderId(null);
    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `Sipariş iptal edildi (${details.join(' ve ')} kaydı temizlendi).`
        : 'Sipariş iptal edildi.'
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
    if (selectedOrderId === order.id) setSelectedOrderId(null);

    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `Sipariş silindi (${details.join(' ve ')} hareketi kaldırıldı, bakiyeler güncellendi).`
        : 'Sipariş kalıcı olarak silindi.'
    );
  };

  const handleBulkDeleteOrders = async () => {
    const targets = allOrders.filter((o) => selectedOrderIds.includes(o.id));
    if (targets.length === 0) return;

    const confirmMsg = buildOrderDeleteConfirmMessage(targets, store);
    if (
      !(await confirmAction(confirmMsg, {
        title: 'Seçili Siparişleri Sil',
        confirmLabel: `Evet, ${targets.length} Siparişi Sil`,
        cancelLabel: 'Vazgeç',
        variant: 'danger',
      }))
    )
      return;

    const result = deleteOrdersWithFinancialCleanup(targets, store, {
      restoreStockForPosOrders: true,
    });
    setSelectedOrderIds([]);
    if (selectedOrderId && targets.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(null);
    }
    const details: string[] = [];
    if (result.deletedCustomerTxCount > 0) details.push(`${result.deletedCustomerTxCount} cari`);
    if (result.deletedCashTxCount > 0) details.push(`${result.deletedCashTxCount} kasa`);
    toast.success(
      details.length > 0
        ? `${result.deletedOrderCount} sipariş silindi (${details.join(' ve ')} hareketi kaldırıldı).`
        : `${result.deletedOrderCount} sipariş kalıcı olarak silindi.`
    );
  };

  const hasHistoryFilters = historySearch.trim() !== '' || statusFilter !== 'ALL';

  return (
    <div className="w-full space-y-5 pb-6">
      {/* Top Workspace Header */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-5 py-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 bg-emerald-600 text-white rounded-xl flex items-center justify-center shrink-0">
              <ShoppingCart size={20} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Sipariş Yönetimi
              </h1>
              <p className="text-xs text-slate-500 tabular-nums">
                {orderStats.activeCount} aktif sipariş ·{' '}
                {orderStats.counts[OrderStatus.PENDING]} bekleyen
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                autoEArsivActive
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
              title="Ayarlar > E-Fatura veya Genel sekmesinden değiştirebilirsiniz"
            >
              {autoEArsivActive ? (
                <FileText size={14} className="text-emerald-600" />
              ) : (
                <Receipt size={14} className="text-slate-500" />
              )}
              {autoEArsivActive ? 'Belge: Direkt E-Arşiv Fatura' : 'Belge: Bilgi Fişi'}
            </div>

            <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('create');
                  setSelectedOrderId(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'create'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Plus size={14} />
                Yeni Sipariş
                {cartItems.length > 0 && (
                  <span className="px-1.5 py-0.2 bg-emerald-600 text-white rounded text-[10px] font-bold tabular-nums">
                    {cartItems.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('history');
                  setSelectedOrderId(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Package size={14} />
                Geçmiş Siparişler
                <span className="px-1.5 py-0.2 bg-slate-200/80 text-slate-700 rounded text-[10px] font-bold tabular-nums">
                  {allOrders.length}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div>
        {activeTab === 'create' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Customer Picker & Visual Product Catalog */}
            <div className="lg:col-span-7 flex flex-col space-y-5 min-w-0">
              {/* 1. Customer Selection Card */}
              <section className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <User size={16} />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">1. Müşteri Seçimi</h2>
                      <p className="text-xs text-slate-500">
                        Siparişin işleneceği cari hesabı seçin
                      </p>
                    </div>
                  </div>
                  {customerInfo.id && !customerPickerOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerSearch('');
                        setCustomerPickerOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                    >
                      Değiştir
                    </button>
                  )}
                </div>

                {customerInfo.id && !customerPickerOpen ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {(customerInfo.name || 'M')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {customerInfo.name}
                        </p>
                        {customerInfo.companyName && (
                          <p className="text-xs text-slate-600 flex items-center gap-1 truncate">
                            <Building2 size={11} className="text-slate-400" />
                            {customerInfo.companyName}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500 tabular-nums">
                          {customerInfo.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={11} /> {customerInfo.phone}
                            </span>
                          )}
                          {(customerInfo.district || customerInfo.city) && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={11} />
                              {[customerInfo.district, customerInfo.city].filter(Boolean).join(' / ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-emerald-200/60">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">
                          Geçmiş Sipariş
                        </p>
                        <p className="text-xs font-bold text-slate-800 tabular-nums">
                          {customerPastOrderCount} adet
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-500">
                          Güncel Bakiye
                        </p>
                        <p
                          className={`text-xs font-bold tabular-nums ${
                            customerInfo.balance > 0 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {customerInfo.balance.toLocaleString('tr-TR', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          ₺
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        placeholder="Müşteri adı, firma ünvanı, telefon veya şehir ara..."
                        value={customerSearch}
                        onFocus={() => setCustomerPickerOpen(true)}
                        onChange={(e) => {
                          setCustomerSearch(e.target.value);
                          setCustomerPickerOpen(true);
                        }}
                        className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {filteredCustomers.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          Eşleşen aktif müşteri bulunamadı.
                        </div>
                      ) : (
                        filteredCustomers.map((c: Customer) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectCustomer(c)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50/60 transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">
                                {c.name}
                                {c.companyName && (
                                  <span className="font-normal text-slate-500">
                                    {' '}
                                    · {c.companyName}
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums truncate">
                                {c.phone || 'Telefon yok'}
                                {c.city ? ` · ${c.city}` : ''}
                              </p>
                            </div>
                            <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                              {(Number(c.balance) || 0).toLocaleString('tr-TR', {
                                minimumFractionDigits: 2,
                              })}{' '}
                              ₺
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* 2. Visual Product Catalog */}
              <section className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 flex flex-col">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                      <Package size={16} />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">2. Ürün Kataloğu</h2>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Sepete eklemek için ürün kartına tıklayın ({filteredProducts.length} ürün)
                      </p>
                    </div>
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Ürün adı, SKU veya barkod ara..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs w-full focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                    {productSearch && (
                      <button
                        type="button"
                        onClick={() => setProductSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Category Quick Filter Chips */}
                {productCategories.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-3 border-b border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('ALL')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        selectedCategory === 'ALL'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Tümü
                    </button>
                    {productCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                          selectedCategory === cat
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                {filteredProducts.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                    <Package size={32} className="text-slate-300 mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      Aramanıza uygun ürün bulunamadı
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Farklı bir kategori veya arama kelimesi deneyin.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {filteredProducts.map((p: any) => {
                      const inCartQty = cartQtyMap.get(p.id) || 0;
                      const stock = Number(p.stock) || 0;
                      const stockTone =
                        stock <= 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : stock <= (Number(p.minStock) || 5)
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => addToCart(p)}
                          className={`text-left rounded-xl border p-3 transition-all flex flex-col justify-between gap-2.5 group relative ${
                            inCartQty > 0
                              ? 'border-emerald-500 bg-emerald-50/30 ring-1 ring-emerald-500/20'
                              : 'border-slate-200/80 bg-white hover:border-emerald-400 hover:bg-slate-50/50'
                          }`}
                        >
                          {inCartQty > 0 && (
                            <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold tabular-nums">
                              Sepette: {inCartQty}
                            </span>
                          )}

                          <div className="space-y-2">
                            <div className="w-full h-24 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center overflow-hidden">
                              {p.image ? (
                                <img
                                  src={p.image}
                                  alt={p.name}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                              ) : (
                                <Package size={26} className="text-slate-300" />
                              )}
                            </div>

                            <div>
                              {(p.category || p.sku || p.code) && (
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                                  {p.category || p.sku || p.code}
                                </p>
                              )}
                              <h3 className="text-xs font-bold text-slate-800 line-clamp-2 mt-0.5 group-hover:text-emerald-700 transition-colors">
                                {p.name}
                              </h3>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                            <div>
                              <p className="text-sm font-bold text-slate-900 tabular-nums">
                                {(Number(p.price) || 0).toLocaleString('tr-TR', {
                                  minimumFractionDigits: 2,
                                })}{' '}
                                ₺
                              </p>
                              <p className="text-[10px] text-slate-400 tabular-nums">
                                +%{p.taxRate ?? 20} KDV
                              </p>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border tabular-nums shrink-0 ${stockTone}`}
                            >
                              {stock} {p.unit || 'Ad'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT: Spacious Full-Height Order Summary & Cart (No Inner Scroll) */}
            <div className="lg:col-span-5 w-full bg-white rounded-xl border border-slate-200/80 flex flex-col">
              {/* Summary Header */}
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 rounded-t-xl flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <ShoppingCart size={18} className="text-emerald-600 shrink-0" />
                    Sipariş Özeti
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                    {cartItems.length} kalem · {totals.totalUnits} birim
                    {customerInfo.name ? ` · ${customerInfo.name}` : ' · Müşteri seçilmedi'}
                  </p>
                </div>
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCartItems([])}
                    className="text-xs font-semibold text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Sepeti Temizle
                  </button>
                )}
              </div>

              {/* Cart Items (Expands naturally — no vertical scroll box) */}
              <div className="p-5 space-y-3">
                {cartItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center text-center px-6 py-10">
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mb-3">
                      <ShoppingCart size={22} />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">Sepetiniz boş</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs">
                      Sol taraftaki ürün kataloğundan ürün seçerek siparişi oluşturmaya başlayın.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {cartItems.map((item) => (
                      <div
                        key={item.productId}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 leading-snug">
                              {item.productName}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                              KDV %{item.taxRate ?? 20} · {item.unit || 'Adet'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.productId)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors shrink-0"
                            title="Kaldır"
                          >
                            <X size={16} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={item.price}
                              onChange={(e) =>
                                updateItemPrice(item.productId, Number(e.target.value) || 0)
                              }
                              aria-label={`${item.productName} birim fiyat`}
                              className="w-28 px-2.5 py-1.5 text-xs font-semibold tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
                            />
                            <span className="text-xs font-medium text-slate-500">₺</span>
                          </div>

                          <QuantityInput
                            value={item.quantity}
                            onChange={(next) => setItemQuantity(item.productId, next)}
                            min={0.01}
                            size="sm"
                            ariaLabel={`${item.productName} miktarı`}
                          />

                          <span className="text-sm font-bold text-slate-900 tabular-nums ml-auto">
                            {(item.price * item.quantity).toLocaleString('tr-TR', {
                              minimumFractionDigits: 2,
                            })}{' '}
                            ₺
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Delivery Date & Order Notes */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
                      <Calendar size={13} className="text-slate-400" />
                      Tahmini Teslim Tarihi (Opsiyonel)
                    </label>
                    <input
                      type="date"
                      value={expectedDeliveryDate}
                      onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
                      <StickyNote size={13} className="text-slate-400" />
                      Sipariş Notu
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Sevkiyat, ödeme veya teslimat notu..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 resize-none bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Totals & Checkout CTA */}
              <div className="p-5 border-t border-slate-200 bg-slate-50/90 rounded-b-xl space-y-3.5">
                <div className="rounded-xl bg-slate-900 text-white p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-300 tabular-nums">
                    <span>Ara Toplam</span>
                    <span className="font-medium">
                      {totals.subTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300 tabular-nums">
                    <span>KDV Toplamı</span>
                    <span className="font-medium">
                      {totals.taxTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline text-lg font-bold pt-2.5 border-t border-white/15 tabular-nums">
                    <span>Genel Toplam</span>
                    <span className="text-emerald-400">
                      {totals.total.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </span>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openDespatchAfterOrder}
                    onChange={(e) => setOpenDespatchAfterOrder(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <Truck size={15} className="text-emerald-600 shrink-0" />
                  <span>
                    Kayıt sonrası <strong>E-İrsaliye kes</strong> ekranını aç
                  </span>
                </label>

                <button
                  type="button"
                  onClick={handleCreateOrder}
                  disabled={isSubmitting || cartItems.length === 0 || !customerInfo.id}
                  className={`w-full text-white rounded-xl py-3.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors ${
                    autoEArsivActive
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      {autoEArsivActive ? 'E-Arşiv Kesiliyor...' : 'Kaydediliyor...'}
                    </>
                  ) : autoEArsivActive ? (
                    <>
                      <FileText size={17} /> Siparişi Tamamla & E-Arşiv Kes
                    </>
                  ) : (
                    <>
                      <Send size={17} /> Siparişi Tamamla & Bilgi Fişi
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* HISTORY / ORDER FULFILLMENT DASHBOARD */
          <div className="space-y-5">
            {/* Executive KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">Aktif Sipariş Hacmi</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {orderStats.activeRevenue.toLocaleString('tr-TR', {
                      maximumFractionDigits: 0,
                    })}{' '}
                    ₺
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Ort. sepet:{' '}
                    {Math.round(orderStats.avgOrderValue).toLocaleString('tr-TR')} ₺
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Wallet size={20} />
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter(
                    statusFilter === OrderStatus.PENDING ? 'ALL' : OrderStatus.PENDING
                  )
                }
                className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between text-left hover:border-amber-300 hover:bg-amber-50/20 transition-colors"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500">Bekleyen / Hazır</p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-bold text-amber-600 tabular-nums">
                      {orderStats.counts[OrderStatus.PENDING]}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      + {orderStats.counts[OrderStatus.PREPARED]} hazır
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Sevkiyat bekleyenler</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Clock size={20} />
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter(
                    statusFilter === OrderStatus.COMPLETED ? 'ALL' : OrderStatus.COMPLETED
                  )
                }
                className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between text-left hover:border-emerald-300 hover:bg-emerald-50/20 transition-colors"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500">Kargo & Tamamlanan</p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">
                      {orderStats.counts[OrderStatus.COMPLETED]}
                    </span>
                    <span className="text-xs text-indigo-600 font-medium tabular-nums">
                      {orderStats.counts[OrderStatus.SHIPPED]} kargoda
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Teslimat performansı</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <PackageCheck size={20} />
                </div>
              </button>

              <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">E-Belge Durumu</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {orderStats.invoicedCount}{' '}
                    <span className="text-xs font-medium text-slate-400">
                      / {orderStats.activeCount}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {orderStats.despatchedCount} E-İrsaliye · {orderStats.awaitingInvoiceCount} fiş
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                  <FileText size={20} />
                </div>
              </div>
            </div>

            {/* Visual Status Distribution Bar */}
            {allOrders.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Sipariş Durum Dağılımı
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        statusFilter === 'ALL'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Tümü ({allOrders.length})
                    </button>
                    {(
                      [
                        OrderStatus.PENDING,
                        OrderStatus.PREPARED,
                        OrderStatus.SHIPPED,
                        OrderStatus.COMPLETED,
                        OrderStatus.CANCELLED,
                      ] as OrderStatus[]
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(statusFilter === st ? 'ALL' : st)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors tabular-nums ${
                          statusFilter === st
                            ? STATUS_BADGE_MAP[st]
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {st} ({orderStats.counts[st]})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                  {(
                    [
                      OrderStatus.PENDING,
                      OrderStatus.PREPARED,
                      OrderStatus.SHIPPED,
                      OrderStatus.COMPLETED,
                      OrderStatus.CANCELLED,
                    ] as OrderStatus[]
                  ).map((st) => {
                    const count = orderStats.counts[st];
                    if (count === 0) return null;
                    const pct = (count / allOrders.length) * 100;
                    return (
                      <div
                        key={st}
                        className={`h-full ${STATUS_BAR_COLOR[st]} transition-all`}
                        style={{ width: `${pct}%` }}
                        title={`${st}: ${count}`}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main Directory Card */}
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              {/* Toolbar */}
              <div className="p-4 border-b border-slate-100 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-full lg:max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input
                      type="text"
                      placeholder="Sipariş no, müşteri, ürün veya arıza ref ara..."
                      className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                    />
                    {historySearch && (
                      <button
                        type="button"
                        onClick={() => setHistorySearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex items-center">
                      <ArrowUpDown
                        size={13}
                        className="absolute left-2.5 text-slate-400 pointer-events-none"
                      />
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg pl-7 pr-2.5 py-2 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="date_desc">En Yeni Tarih</option>
                        <option value="date_asc">En Eski Tarih</option>
                        <option value="total_desc">Tutar (Yüksek→Düşük)</option>
                        <option value="total_asc">Tutar (Düşük→Yüksek)</option>
                      </select>
                    </div>

                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setHistoryView('table')}
                        className={`p-1.5 rounded-md transition-colors ${
                          historyView === 'table'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        title="Tablo Görünümü"
                      >
                        <TableIcon size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryView('cards')}
                        className={`p-1.5 rounded-md transition-colors ${
                          historyView === 'cards'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        title="Kart Görünümü"
                      >
                        <LayoutGrid size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bulk Selection & Active Filters Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums">
                      <strong className="text-slate-800">{filteredOrders.length}</strong> sipariş
                      gösteriliyor
                    </span>
                    {hasHistoryFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setHistorySearch('');
                          setStatusFilter('ALL');
                        }}
                        className="text-emerald-700 hover:text-emerald-800 font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCcw size={12} />
                        Filtreleri Temizle
                      </button>
                    )}
                  </div>

                  {selectedOrderIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg">
                      <span className="text-xs font-semibold text-indigo-900 tabular-nums">
                        {selectedOrderIds.length} sipariş seçildi
                      </span>
                      <button
                        type="button"
                        onClick={handleOpenBulkDespatchForOrders}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                      >
                        <Truck size={13} />
                        Toplu E-İrsaliye Kes
                      </button>
                      <button
                        type="button"
                        onClick={handleBulkDeleteOrders}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                      >
                        <Trash2 size={13} />
                        Seçilenleri Sil
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedOrderIds([])}
                        className="px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-white transition-colors"
                      >
                        Temizle
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-16 px-6 text-center">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                    <ShoppingCart size={22} />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-800">
                    {hasHistoryFilters
                      ? 'Filtrelere uygun sipariş bulunamadı'
                      : 'Henüz sipariş kaydı bulunmuyor'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {hasHistoryFilters
                      ? 'Arama kriterini veya durum filtresini değiştirerek tekrar deneyin.'
                      : 'İlk müşteri siparişinizi oluşturmak için Yeni Sipariş sekmesini kullanabilirsiniz.'}
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    {hasHistoryFilters ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHistorySearch('');
                          setStatusFilter('ALL');
                        }}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                      >
                        Filtreleri Sıfırla
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('create')}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1.5"
                      >
                        <Plus size={14} /> Yeni Sipariş Oluştur
                      </button>
                    )}
                  </div>
                </div>
              ) : historyView === 'table' ? (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50/80 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-3 text-center w-10">
                          <input
                            type="checkbox"
                            checked={allSelectableOrdersChecked}
                            onChange={toggleSelectAllOrders}
                            disabled={selectableOrders.length === 0}
                            aria-label="Tüm siparişleri seç"
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </th>
                        <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Sipariş
                        </th>
                        <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Tarih
                        </th>
                        <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Müşteri & Kalemler
                        </th>
                        <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Tutar
                        </th>
                        <th className="px-5 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Belge
                        </th>
                        <th className="px-5 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          Durum
                        </th>
                        <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          İşlem
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.map((order: Order) => {
                        const existingInv = findOrderEInvoice(order.id);
                        const existingDespatch = findOrderEDespatch(order.id);
                        const isInvoicing = invoicingOrderId === order.id;
                        const isCancelled = order.status === OrderStatus.CANCELLED;
                        const isChecked = selectedOrderIds.includes(order.id);

                        return (
                          <tr
                            key={order.id}
                            onClick={() => setSelectedOrderId(order.id)}
                            className={`transition-colors cursor-pointer ${
                              isChecked ? 'bg-indigo-50/40' : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <td
                              className="px-4 py-3.5 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectOrder(order.id)}
                                aria-label={`Sipariş ${order.id} seç`}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex flex-col gap-1">
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {order.id}
                                </span>
                                {order.serviceTicketId && (
                                  <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                    <Wrench size={10} />
                                    Arıza: {order.serviceTicketId}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                              <div>{formatSafeDate(order.date)}</div>
                              {order.expectedDeliveryDate && (
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  Teslim: {formatSafeDate(order.expectedDeliveryDate)}
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="text-sm font-semibold text-slate-900">
                                {order.customerName}
                              </div>
                              {Array.isArray(order.items) && order.items.length > 0 && (
                                <div className="text-xs text-slate-500 mt-0.5 line-clamp-1 max-w-xs">
                                  {order.items
                                    .slice(0, 2)
                                    .map(
                                      (it: any) =>
                                        `${it.productName || it.name || 'Ürün'} (${it.quantity} ${it.unit || 'Adet'})`
                                    )
                                    .join(', ')}
                                  {order.items.length > 2 ? ` +${order.items.length - 2} kalem` : ''}
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-sm font-bold text-slate-900 text-right tabular-nums">
                              {(Number(order.total) || 0).toLocaleString('tr-TR', {
                                minimumFractionDigits: 2,
                              })}{' '}
                              ₺
                            </td>
                            <td className="px-5 py-3.5 text-center">
                              <div className="flex flex-col items-center gap-1">
                                {existingInv ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <CheckCircle2 size={11} />
                                    E-Arşiv: {existingInv.id}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                                    Bilgi Fişi
                                  </span>
                                )}
                                {existingDespatch && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    <Truck size={10} />
                                    {existingDespatch.id}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              className="px-5 py-3.5 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isCancelled ? (
                                <span
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${STATUS_BADGE_MAP[order.status]}`}
                                >
                                  {order.status}
                                </span>
                              ) : (
                                <select
                                  value={order.status}
                                  onChange={(e) =>
                                    handleUpdateOrderStatus(order.id, e.target.value as OrderStatus)
                                  }
                                  aria-label={`Sipariş ${order.id} durumu`}
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer focus:outline-none ${STATUS_BADGE_MAP[order.status]}`}
                                >
                                  <option value={OrderStatus.PENDING}>Bekliyor</option>
                                  <option value={OrderStatus.PREPARED}>Hazır</option>
                                  <option value={OrderStatus.SHIPPED}>Kargolandı</option>
                                  <option value={OrderStatus.COMPLETED}>Tamamlandı</option>
                                </select>
                              )}
                            </td>
                            <td
                              className="px-5 py-3.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderId(order.id)}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                                  title="Sipariş Detayı"
                                >
                                  <Eye size={16} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => printOrderThermal(order, existingInv)}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                                  title={
                                    existingInv
                                      ? 'E-Arşiv Fiş Kopyasını Yazdır'
                                      : 'Bilgi Fişi Yazdır'
                                  }
                                >
                                  <Printer size={16} />
                                </button>
                                {!isCancelled && (
                                  <button
                                    type="button"
                                    onClick={() => openEDespatchForOrder(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                                    title="E-İrsaliye Kes"
                                  >
                                    <Truck size={13} />
                                    {existingDespatch ? 'Yeni İrs.' : 'E-İrsaliye'}
                                  </button>
                                )}
                                {!isCancelled && !existingInv && (
                                  <button
                                    type="button"
                                    onClick={() => handleDirectEArsivForOrder(order)}
                                    disabled={isInvoicing}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                                    title="Direkt E-Arşiv Fatura Kes"
                                  >
                                    {isInvoicing ? (
                                      <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                      <FileText size={13} />
                                    )}
                                    E-Arşiv
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(order)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                  title="Siparişi Sil (Cari ve Kasa dahil)"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* Responsive Visual Card View */
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-slate-50/40">
                  {filteredOrders.map((order: Order) => {
                    const existingInv = findOrderEInvoice(order.id);
                    const existingDespatch = findOrderEDespatch(order.id);
                    const isCancelled = order.status === OrderStatus.CANCELLED;
                    const isInvoicing = invoicingOrderId === order.id;

                    return (
                      <div
                        key={order.id}
                        onClick={() => setSelectedOrderId(order.id)}
                        className="bg-white rounded-xl border border-slate-200/80 hover:border-emerald-300 transition-colors p-4 cursor-pointer flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-xs font-bold text-slate-900">
                                {order.id}
                              </span>
                              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                {formatSafeDate(order.date)}
                                {order.expectedDeliveryDate
                                  ? ` · Teslim: ${formatSafeDate(order.expectedDeliveryDate)}`
                                  : ''}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 ${STATUS_BADGE_MAP[order.status]}`}
                            >
                              {order.status}
                            </span>
                          </div>

                          <div>
                            <h4 className="text-sm font-bold text-slate-900 truncate">
                              {order.customerName}
                            </h4>
                            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                              {(order.items || [])
                                .slice(0, 3)
                                .map((it) => `${it.productName} (${it.quantity})`)
                                .join(', ')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {existingInv ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                                E-Arşiv: {existingInv.id}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                                Bilgi Fişi
                              </span>
                            )}
                            {existingDespatch && (
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold">
                                İrsaliye: {existingDespatch.id}
                              </span>
                            )}
                            {order.serviceTicketId && (
                              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                                Arıza: {order.serviceTicketId}
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="text-base font-bold text-slate-900 tabular-nums">
                            {(Number(order.total) || 0).toLocaleString('tr-TR', {
                              minimumFractionDigits: 2,
                            })}{' '}
                            ₺
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => printOrderThermal(order, existingInv)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                              title="Yazdır"
                            >
                              <Printer size={15} />
                            </button>
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => openEDespatchForOrder(order)}
                                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                                title="E-İrsaliye Kes"
                              >
                                <Truck size={15} />
                              </button>
                            )}
                            {!isCancelled && !existingInv && (
                              <button
                                type="button"
                                disabled={isInvoicing}
                                onClick={() => handleDirectEArsivForOrder(order)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                                title="E-Arşiv Kes"
                              >
                                {isInvoicing ? (
                                  <Loader2 size={15} className="animate-spin" />
                                ) : (
                                  <FileText size={15} />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(order)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Siparişi Sil (Cari ve Kasa dahil)"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Visual Slide-over Order Detail Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        customer={
          selectedOrder
            ? store.customers?.find((c: any) => String(c.id) === String(selectedOrder.customerId))
            : null
        }
        existingInvoice={selectedOrder ? findOrderEInvoice(selectedOrder.id) : undefined}
        existingDespatch={selectedOrder ? findOrderEDespatch(selectedOrder.id) : undefined}
        isInvoicing={Boolean(selectedOrder && invoicingOrderId === selectedOrder.id)}
        onClose={() => setSelectedOrderId(null)}
        onUpdateStatus={handleUpdateOrderStatus}
        onPrint={printOrderThermal}
        onOpenDespatch={openEDespatchForOrder}
        onIssueEArsiv={handleDirectEArsivForOrder}
        onCancel={handleCancelOrder}
        onDelete={handleDeleteOrder}
      />

      <QuickEDespatchModal
        isOpen={Boolean(despatchModalPrefill)}
        onClose={() => setDespatchModalPrefill(null)}
        prefill={despatchModalPrefill}
      />

      <BulkEDespatchModal
        isOpen={Boolean(bulkDespatchPrefills)}
        onClose={() => setBulkDespatchPrefills(null)}
        title={`Siparişler Toplu E-İrsaliye Kesimi (${bulkDespatchPrefills?.length || 0} Sipariş)`}
        prefills={bulkDespatchPrefills || []}
        onCompleted={() => setSelectedOrderIds([])}
      />
    </div>
  );
};
