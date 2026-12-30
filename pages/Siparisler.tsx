import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { 
  Plus, Search, ShoppingCart, User, Send, FileText, 
  X, Package, Filter, ArrowUpDown, ChevronDown, Printer, Trash2, Receipt, Loader2, CheckCircle2, Truck, Eye, Wrench
} from 'lucide-react';
import { QuickEDespatchModal, QuickEDespatchPrefill } from '../components/QuickEDespatchModal';
import { BulkEDespatchModal } from '../components/BulkEDespatchModal';
import { useAppStore } from '../lib/store';
import { confirmAction } from '../lib/confirmDialog';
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

export const Siparisler: React.FC = () => {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create');
  
  // Create Order State
  const [customerInfo, setCustomerInfo] = useState({ id: '', name: '', phone: '', email: '', address: '', type: '' });
  const [cartItems, setCartItems] = useState<OrderItem[]>([]);
  const [notes, setNotes] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // History State
  const [historySearch, setHistorySearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [invoicingOrderId, setInvoicingOrderId] = useState<string | null>(null);
  const [openDespatchAfterOrder, setOpenDespatchAfterOrder] = useState(false);
  const [despatchModalPrefill, setDespatchModalPrefill] = useState<QuickEDespatchPrefill | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkDespatchPrefills, setBulkDespatchPrefills] = useState<QuickEDespatchPrefill[] | null>(null);

  const autoEArsivActive = isAutoEArsivEnabled(store.settings);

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

  const filteredProducts = useMemo(() => {
    const prods = getActiveProducts(store.products);
    if (!productSearch) return prods.slice(0, 12);
    const lower = productSearch.toLowerCase();
    return prods.filter((p: any) => p.name?.toLowerCase().includes(lower) || p.code?.toLowerCase().includes(lower)).slice(0, 12);
  }, [store.products, productSearch]);

  const totals = useMemo(() => {
    const subTotal = cartItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const taxTotal = cartItems.reduce((sum, item) => sum + (item.price * item.quantity * (item.taxRate || 20) / 100), 0);
    return { subTotal, taxTotal, total: subTotal + taxTotal };
  }, [cartItems]);

  const addToCart = (product: Product) => {
    if (!isProductActive(product)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }
    setCartItems(prev => {
      const existing = prev.find(i => i.productId === product.id);
      if (existing) {
        return prev.map(i => i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, {
        productId: product.id,
        productName: product.name,
        quantity: 1,
        price: product.price,
        taxRate: product.taxRate || 20,
        unit: product.unit || 'Adet'
      }];
    });
    toast.success(`${product.name} sepete eklendi`);
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCartItems(prev => prev.map(item => {
      if (item.productId === productId) {
        const newQ = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQ };
      }
      return item;
    }));
  };

  const removeFromCart = (productId: string) => {
    setCartItems(prev => prev.filter(i => i.productId !== productId));
  };

  const clearForm = () => {
    setCustomerInfo({ id: '', name: '', phone: '', email: '', address: '', type: '' });
    setCartItems([]);
    setNotes('');
    setExpectedDeliveryDate('');
  };

  const handleCustomerSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const custId = e.target.value;
    const cust = store.customers?.find((c: Customer) => c.id === custId);
    if (cust && !isCustomerActive(cust)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    if (cust) {
      setCustomerInfo({
        id: cust.id, name: cust.name, phone: cust.phone || '', email: cust.email || '', address: cust.address || '', type: cust.type || ''
      });
    } else {
      setCustomerInfo({ id: '', name: '', phone: '', email: '', address: '', type: '' });
    }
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
        existingInvoice.originalCurrency && existingInvoice.originalCurrency !== 'TRY' && Number(existingInvoice.exchangeRate) > 0
          ? String(existingInvoice.notes || existingInvoice.note || '')
              .split('|')
              .map((s: string) => s.trim())
              .filter((s: string) => /TCMB|Orijinal Satış/i.test(s))
              .join(' | ') || `1 ${existingInvoice.originalCurrency} = ${Number(existingInvoice.exchangeRate).toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} TL`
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
      const pricesAreNet = typeof order.subTotal === 'number' && typeof order.taxTotal === 'number' && order.taxTotal > 0;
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
        toast.error(`E-Arşiv kesilemedi: ${result.error || 'Bilinmeyen hata'}`, { id: toastId, duration: 6000 });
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
    const passiveItems = findPassiveProducts(cartItems.map((i) => i.productId), store.products);
    if (passiveItems.length > 0) {
      toast.error(`Pasif durumdaki ürün (${passiveItems.map((p) => p.name).join(', ')}) ile sipariş oluşturulamaz.`);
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
          date: new Date().toISOString().split('T')[0],
          type: 'Borç' as const,
          amount: totalsSnapshot.total,
          description: `Sipariş #${newOrder.id.substring(0, 8).toUpperCase()}`,
        };

        const currentBalance = Number(selectedCustomer.balance) || 0;
        store.setCustomers((prev: any) =>
          prev.map((c: any) =>
            c.id === selectedCustomer.id ? { ...c, balance: currentBalance + totalsSnapshot.total } : c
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

  const filteredOrders = useMemo(() => {
    const orders = store.orders || [];
    if (!historySearch) return orders;
    return orders.filter(o => o.id.includes(historySearch) || o.customerName?.toLowerCase().includes(historySearch.toLowerCase()));
  }, [store.orders, historySearch]);

  const selectableOrders = useMemo(
    () => filteredOrders.filter((o) => o.status !== OrderStatus.CANCELLED),
    [filteredOrders]
  );

  const allSelectableOrdersChecked =
    selectableOrders.length > 0 &&
    selectableOrders.every((o) => selectedOrderIds.includes(o.id));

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
    const targets = (store.orders || []).filter(
      (o) => selectedOrderIds.includes(o.id) && o.status !== OrderStatus.CANCELLED
    );
    if (targets.length === 0) {
      toast.error('Toplu E-İrsaliye kesmek için en az bir aktif sipariş seçin.');
      return;
    }
    setBulkDespatchPrefills(targets.map((o) => buildOrderDespatchPrefill(o)));
  };

  const handleCancelOrder = async (order: Order) => {
    if (!(await confirmAction('Bu siparişi iptal etmek istediğinize emin misiniz? Cari işlem iade edilecektir.'))) return;
    
    // Reverse balance
    const customer = store.customers?.find((c: any) => c.id === order.customerId);
    if (customer) {
        const refundTx = {
            id: `CTX-REF-${Date.now()}`,
            customerId: customer.id,
            date: new Date().toISOString().split('T')[0],
            type: 'Alacak' as const,
            amount: order.total,
            description: `İptal Edilen Sipariş #${order.id.substring(0,8).toUpperCase()}`
        };
        const currentBalance = Number(customer.balance) || 0;
        store.setCustomers((prev: any) => prev.map((c: any) => 
            c.id === customer.id ? { ...c, balance: currentBalance - order.total } : c
        ));
        store.setTransactions((prev: any) => [refundTx, ...(prev || [])]);
    }
    
    store.setOrders((prev: Order[]) => prev.map(o => o.id === order.id ? { ...o, status: OrderStatus.CANCELLED } : o));
    setSelectedOrder(null);
    toast.success('Sipariş iptal edildi');
  };

  return (
    <div className="h-full flex flex-col bg-gray-50/50">
      <div className="bg-white border-b border-gray-200 p-4 shrink-0">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
              <ShoppingCart size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Sipariş Yönetimi</h1>
              <p className="text-sm text-gray-500">Müşteri siparişlerini oluşturun ve yönetin</p>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                autoEArsivActive
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
              title="Ayarlar > E-Fatura veya Genel sekmesinden değiştirebilirsiniz"
            >
              {autoEArsivActive ? <FileText size={14} className="text-emerald-600" /> : <Receipt size={14} />}
              {autoEArsivActive ? 'Belge: Direkt E-Arşiv Fatura' : 'Belge: Bilgi Fişi'}
            </div>

            <div className="flex p-1 bg-gray-100 rounded-lg">
              <button
                onClick={() => { setActiveTab('create'); setSelectedOrder(null); }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'create' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600'}`}
              >
                Yeni Sipariş
              </button>
              <button
                onClick={() => { setActiveTab('history'); setSelectedOrder(null); }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'history' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600'}`}
              >
                Geçmiş Siparişler
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {activeTab === 'create' ? (
          <div className="h-full flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            {/* Left Column */}
            <div className="flex-1 flex flex-col lg:h-full lg:overflow-y-auto p-4 lg:p-6 space-y-6 shrink-0">
              {/* Customer */}
              <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg font-medium text-gray-900 flex items-center">
                    <User className="w-5 h-5 text-blue-500 mr-2" />
                    Müşteri Seçimi
                  </h2>
                </div>
                <select 
                  className="w-full border border-gray-200 rounded-lg p-2"
                  value={customerInfo.id}
                  onChange={handleCustomerSelect}
                >
                  <option value="">-- Müşteri Seç --</option>
                  {activeCustomers.map((c: any) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </section>

              {/* Products */}
              <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex-1 flex flex-col min-h-[300px]">
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg font-medium text-gray-900 flex items-center">
                    <Package className="w-5 h-5 text-blue-500 mr-2" />
                    Ürün Seçimi
                  </h2>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="text" 
                      placeholder="Ürün ara..." 
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm w-full outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4 overflow-y-auto pr-2 pb-4">
                  {filteredProducts.map((p: any) => (
                    <div key={p.id} onClick={() => addToCart(p)} className="cursor-pointer border border-gray-100 rounded-xl p-4 hover:border-blue-500 flex flex-col items-center text-center">
                      <div className="w-16 h-16 bg-gray-50 rounded-lg flex items-center justify-center mb-2 overflow-hidden">
                         {p.image ? <img src={p.image} className="w-full h-full object-cover" /> : <Package className="text-gray-400" />}
                      </div>
                      <span className="text-sm font-medium line-clamp-2">{p.name}</span>
                      <span className="text-xs text-blue-600 font-bold mt-1">{p.price} ₺</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Column: Cart */}
            <div className="w-full lg:w-96 bg-white lg:border-l border-t lg:border-t-0 border-gray-200 flex flex-col lg:h-full shadow-sm z-20 shrink-0">
              <div className="p-5 border-b border-gray-100 bg-gray-50/50">
                <h2 className="text-lg font-medium text-gray-900">Sipariş Özeti ({cartItems.length})</h2>
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                {cartItems.length === 0 ? (
                  <div className="text-center text-gray-400 mt-10">Sepetiniz boş</div>
                ) : (
                  <div className="space-y-4">
                    {cartItems.map(item => (
                      <div key={item.productId} className="flex flex-col bg-gray-50 p-3 rounded-lg border border-gray-100">
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-sm font-medium text-gray-900">{item.productName}</span>
                          <button onClick={() => removeFromCart(item.productId)} className="text-red-500"><X size={16}/></button>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-bold text-blue-600">{item.price} ₺</span>
                          <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg">
                            <button onClick={() => updateQuantity(item.productId, -1)} className="px-2 py-1 text-gray-500 hover:bg-gray-50">-</button>
                            <span className="text-sm font-medium w-6 text-center">{item.quantity}</span>
                            <button onClick={() => updateQuantity(item.productId, 1)} className="px-2 py-1 text-gray-500 hover:bg-gray-50">+</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="p-5 border-t border-gray-100 bg-gray-50/50 space-y-3">
                <div className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                  autoEArsivActive
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-white border-gray-200 text-gray-700'
                }`}>
                  {autoEArsivActive ? <FileText size={14} className="text-emerald-600 shrink-0" /> : <Receipt size={14} className="text-slate-600 shrink-0" />}
                  <span className="font-medium">
                    {autoEArsivActive
                      ? 'Onaylı Mod: Esila Efatura ile direkt E-Arşiv Fatura kesilecek'
                      : 'Aktif Mod: Sipariş sonrası Bilgi Fişi yazdırılacak'}
                  </span>
                </div>
                <div className="space-y-1 text-xs text-gray-600">
                  <div className="flex justify-between">
                    <span>Ara Toplam</span>
                    <span>{totals.subTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                  </div>
                  <div className="flex justify-between">
                    <span>KDV Toplamı</span>
                    <span>{totals.taxTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                  </div>
                </div>
                <div className="flex justify-between text-lg font-bold text-gray-900 pt-1 border-t border-gray-200">
                  <span>Toplam</span>
                  <span>{totals.total.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openDespatchAfterOrder}
                    onChange={(e) => setOpenDespatchAfterOrder(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <Truck size={14} className="text-emerald-600 shrink-0" />
                  <span>Sipariş kaydı sonrası <strong>E-İrsaliye kes</strong> ekranını aç</span>
                </label>
                <button 
                  onClick={handleCreateOrder} 
                  disabled={isSubmitting || cartItems.length === 0}
                  className={`w-full text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 disabled:opacity-50 transition-colors ${
                    autoEArsivActive
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      {autoEArsivActive ? 'E-Arşiv Kesiliyor...' : 'Kaydediliyor...'}
                    </>
                  ) : autoEArsivActive ? (
                    <>
                      <FileText size={18} /> Siparişi Tamamla & E-Arşiv Kes
                    </>
                  ) : (
                    <>
                      <Send size={18} /> Siparişi Tamamla & Bilgi Fişi
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col p-6 overflow-y-auto">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input 
                  type="text" 
                  placeholder="Sipariş ara (Müşteri, No)..." 
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 outline-none bg-white"
                  value={historySearch}
                  onChange={e => setHistorySearch(e.target.value)}
                />
              </div>

              {selectedOrderIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-xl">
                  <span className="text-xs font-semibold text-indigo-900">
                    {selectedOrderIds.length} sipariş seçildi
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenBulkDespatchForOrders}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-colors"
                  >
                    <Truck size={14} />
                    Seçilenlere Toplu E-İrsaliye Kes ({selectedOrderIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderIds([])}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white transition-colors"
                  >
                    Temizle
                  </button>
                </div>
              )}
            </div>
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-3 text-center w-10">
                        <input
                          type="checkbox"
                          checked={allSelectableOrdersChecked}
                          onChange={toggleSelectAllOrders}
                          disabled={selectableOrders.length === 0}
                          aria-label="Tüm siparişleri seç"
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Sipariş No</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Tarih</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Müşteri</th>
                      <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Tutar</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Belge</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Durum</th>
                      <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredOrders.length === 0 ? (
                      <tr><td colSpan={8} className="px-6 py-8 text-center text-gray-500">Kayıt bulunamadı</td></tr>
                    ) : (
                      filteredOrders.map((order: any) => {
                        const existingInv = findOrderEInvoice(order.id);
                        const existingDespatch = findOrderEDespatch(order.id);
                        const isInvoicing = invoicingOrderId === order.id;
                        const isCancelled = order.status === OrderStatus.CANCELLED;
                        const isChecked = selectedOrderIds.includes(order.id);
                        return (
                          <tr key={order.id} className={`transition-colors ${isChecked ? 'bg-indigo-50/40' : 'hover:bg-gray-50'}`}>
                            <td className="px-4 py-4 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isCancelled}
                                onChange={() => toggleSelectOrder(order.id)}
                                aria-label={`Sipariş ${order.id} seç`}
                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-40"
                              />
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-gray-900">
                              <div className="flex flex-col gap-1">
                                <span>{order.id}</span>
                                {order.serviceTicketId && (
                                  <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                    <Wrench size={11} />
                                    Arıza: {order.serviceTicketId}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-500">{new Date(order.date).toLocaleDateString('tr-TR')}</td>
                            <td className="px-6 py-4 text-sm text-gray-900">
                              <div className="font-medium text-gray-900">{order.customerName}</div>
                              {Array.isArray(order.items) && order.items.length > 0 && (
                                <div className="text-xs text-gray-500 mt-0.5 line-clamp-2 max-w-xs">
                                  {order.items
                                    .slice(0, 2)
                                    .map((it: any) => `${it.productName || it.name || 'Ürün'} (${it.quantity} ${it.unit || 'Adet'})`)
                                    .join(', ')}
                                  {order.items.length > 2 ? ` +${order.items.length - 2} kalem` : ''}
                                </div>
                              )}
                            </td>
                            <td className="px-6 py-4 text-sm font-semibold text-gray-900 text-right">{order.total?.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</td>
                            <td className="px-6 py-4 text-center">
                              <div className="flex flex-col items-center gap-1">
                                {existingInv ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <CheckCircle2 size={12} />
                                    E-Arşiv: {existingInv.id}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600">
                                    Bilgi Fişi
                                  </span>
                                )}
                                {existingDespatch && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    <Truck size={11} />
                                    İrsaliye: {existingDespatch.id}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-center">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                                order.status === OrderStatus.COMPLETED ? 'bg-emerald-100 text-emerald-700' :
                                order.status === OrderStatus.CANCELLED ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                              }`}>
                                {order.status}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrder(order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                                  title="Sipariş Kalemlerini Görüntüle"
                                >
                                  <Eye size={14} />
                                  Detay
                                </button>
                                <button
                                  type="button"
                                  onClick={() => printOrderThermal(order, existingInv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                                  title={existingInv ? 'E-Arşiv Fiş Kopyasını Yazdır' : 'Bilgi Fişi Yazdır'}
                                >
                                  <Printer size={14} />
                                  Yazdır
                                </button>
                                {order.status !== OrderStatus.CANCELLED && (
                                  <button
                                    type="button"
                                    onClick={() => openEDespatchForOrder(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                                    title="Bu sipariş için Esila Efatura üzerinden E-İrsaliye kes"
                                  >
                                    <Truck size={13} />
                                    {existingDespatch ? 'Yeni E-İrsaliye' : 'E-İrsaliye Kes'}
                                  </button>
                                )}
                                {order.status !== OrderStatus.CANCELLED && !existingInv && (
                                  <button
                                    type="button"
                                    onClick={() => handleDirectEArsivForOrder(order)}
                                    disabled={isInvoicing}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                                    title="Esila Efatura üzerinden direkt E-Arşiv Fatura kes"
                                  >
                                    {isInvoicing ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                                    E-Arşiv Kes
                                  </button>
                                )}
                                {order.status !== OrderStatus.CANCELLED && (
                                  <button
                                    type="button"
                                    onClick={() => handleCancelOrder(order)}
                                    className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
                                    title="Siparişi İptal Et"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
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
          </div>
        )}
      </div>

      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-gray-900/50 flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Sipariş Detayı</h3>
                <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-gray-700">{selectedOrder.id}</span>
                  <span>·</span>
                  <span>{selectedOrder.customerName}</span>
                  {selectedOrder.serviceTicketId && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                      <Wrench size={11} />
                      Arıza Ref: {selectedOrder.serviceTicketId}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-200 rounded-lg"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Ürün / Hizmet</th>
                      <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Miktar</th>
                      <th className="px-4 py-2.5 text-right font-semibold text-gray-600">Birim Fiyat</th>
                      <th className="px-4 py-2.5 text-right font-semibold text-gray-600">KDV</th>
                      <th className="px-4 py-2.5 text-right font-semibold text-gray-600">Toplam</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(selectedOrder.items || []).map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 font-medium text-gray-900">{item.productName}</td>
                        <td className="px-4 py-2.5 text-center text-gray-600">
                          {item.quantity} {item.unit || 'Adet'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-600">
                          {(Number(item.price) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-500">%{item.taxRate ?? 20}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-gray-900">
                          {((Number(item.price) || 0) * (Number(item.quantity) || 1)).toLocaleString('tr-TR', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          ₺
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <div className="w-64 bg-gray-50 rounded-xl p-4 border border-gray-100 space-y-1.5 text-sm">
                  {selectedOrder.subTotal != null && (
                    <div className="flex justify-between text-gray-600">
                      <span>Ara Toplam</span>
                      <span>{Number(selectedOrder.subTotal).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                  )}
                  {selectedOrder.taxTotal != null && (
                    <div className="flex justify-between text-gray-600">
                      <span>KDV Toplamı</span>
                      <span>{Number(selectedOrder.taxTotal).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-gray-900 pt-2 border-t border-gray-200 text-base">
                    <span>Genel Toplam</span>
                    <span>{(Number(selectedOrder.total) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                  </div>
                </div>
              </div>
              {selectedOrder.notes && (
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 text-xs text-amber-900 whitespace-pre-wrap">
                  <div className="font-semibold mb-1">Notlar</div>
                  {selectedOrder.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
