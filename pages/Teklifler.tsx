import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  FileBadge,
  Plus,
  Search,
  FileText,
  Printer,
  CheckCircle,
  XCircle,
  Trash2,
  Mail,
  MessageCircle,
  CreditCard,
  Copy,
  Edit3,
  Download,
  RefreshCw,
  Link2,
  Check,
  AlertTriangle,
  Calendar,
  ArrowRight,
  StickyNote,
  X,
  RotateCcw,
  Send,
  MessageSquare,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import {
  Proposal,
  ProposalStatus,
  ProposalItem,
  Customer,
  Product,
  Order,
  OrderStatus,
} from '../types';
import { useAppStore } from '../lib/store';
import {
  isProductActive,
  isCustomerActive,
  getActiveProducts,
  getActiveCustomers,
  findPassiveCustomer,
  findPassiveProducts,
  PASSIVE_PRODUCT_MESSAGE,
  PASSIVE_CUSTOMER_MESSAGE,
} from '../lib/statusUtils';
import { hasPermission } from '../lib/permissions';
import { api } from '../lib/api';
import { toTurkishLower } from '../lib/turkishText';
import {
  fetchTcmbRateForCurrency,
  normalizeCurrencyCode,
  roundCurrency2,
  roundUnitPrice4,
} from '../lib/currency';
import { Pagination } from '../components/Pagination';
import { WhatsAppSendModal } from '../components/WhatsAppSendModal';
import { PaytrPaymentModal } from '../components/PaytrPaymentModal';
import { buildTeklifWhatsAppMessage, whatsappApi } from '../lib/whatsapp';

type StatusFilter =
  | 'ALL'
  | ProposalStatus.PENDING
  | ProposalStatus.ACCEPTED
  | ProposalStatus.REJECTED
  | 'EXPIRED'
  | 'CONVERTED';

type ProposalCurrency = 'TRY' | 'USD' | 'EUR' | 'GBP';

interface InternalNoteEntry {
  id: string;
  text: string;
  date: string;
  author?: string;
}

const CURRENCY_OPTIONS: { code: ProposalCurrency; label: string; symbol: string }[] = [
  { code: 'TRY', label: 'TRY (₺)', symbol: '₺' },
  { code: 'USD', label: 'USD ($)', symbol: '$' },
  { code: 'EUR', label: 'EUR (€)', symbol: '€' },
  { code: 'GBP', label: 'GBP (£)', symbol: '£' },
];

const PAYMENT_TERM_PRESETS = [
  'Peşin Ödeme',
  'Fatura tarihinden itibaren 15 gün vadeli',
  'Fatura tarihinden itibaren 30 gün vadeli',
  '%50 sipariş onayında, %50 teslimatta',
  'Kredi kartı / Havale-EFT',
];

const DELIVERY_TERM_PRESETS = [
  'Stoktan hemen teslim',
  'Sipariş onayından itibaren 3-5 iş günü',
  'Sipariş onayından itibaren 7-10 iş günü',
  'Sipariş onayından itibaren 15 iş günü',
  'Depo teslim / Alıcı ödemeli kargo',
];

const getTodayIso = () => new Date().toISOString().split('T')[0];

const addDaysIso = (baseIso: string, days: number): string => {
  const base = baseIso ? new Date(`${baseIso}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return getTodayIso();
  base.setDate(base.getDate() + Math.max(1, Math.round(days)));
  return base.toISOString().split('T')[0];
};

const formatMoney = (amount: number, currency?: string): string => {
  const code = normalizeCurrencyCode(currency) as ProposalCurrency;
  const safeVal = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  try {
    return safeVal.toLocaleString('tr-TR', {
      style: 'currency',
      currency: code === 'USD' || code === 'EUR' || code === 'GBP' ? code : 'TRY',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch {
    return `${safeVal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
  }
};

const formatDateTr = (iso?: string): string => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const getValidityInfo = (proposal: Proposal): {
  isExpired: boolean;
  daysLeft: number | null;
  label: string;
  tone: 'danger' | 'warning' | 'neutral';
} => {
  if (!proposal.validUntil) {
    return { isExpired: false, daysLeft: null, label: 'Belirtilmedi', tone: 'neutral' };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const validDate = new Date(`${String(proposal.validUntil).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(validDate.getTime())) {
    return { isExpired: false, daysLeft: null, label: formatDateTr(proposal.validUntil), tone: 'neutral' };
  }
  const diffDays = Math.ceil((validDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (proposal.status !== ProposalStatus.PENDING) {
    return { isExpired: false, daysLeft: diffDays, label: formatDateTr(proposal.validUntil), tone: 'neutral' };
  }
  if (diffDays < 0) {
    return {
      isExpired: true,
      daysLeft: diffDays,
      label: `${Math.abs(diffDays)} gün geçti`,
      tone: 'danger',
    };
  }
  if (diffDays === 0) {
    return { isExpired: false, daysLeft: 0, label: 'Son gün', tone: 'warning' };
  }
  if (diffDays <= 3) {
    return { isExpired: false, daysLeft: diffDays, label: `${diffDays} gün kaldı`, tone: 'warning' };
  }
  return { isExpired: false, daysLeft: diffDays, label: `${diffDays} gün kaldı`, tone: 'neutral' };
};

const parseInternalNotes = (raw: unknown): InternalNoteEntry[] => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const calculateTotals = (items: ProposalItem[]) => {
  let subTotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  const taxBreakdown: Record<number, { base: number; tax: number }> = {};

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.price) || 0);
    const discRate = Math.min(100, Math.max(0, Number(item.discountRate) || 0));
    const taxRate = Math.max(0, Number(item.taxRate ?? 20));

    const lineGross = unitPrice * qty;
    const lineDiscount = lineGross * (discRate / 100);
    const lineNet = lineGross - lineDiscount;
    const lineTax = lineNet * (taxRate / 100);

    subTotal += lineGross;
    discountTotal += lineDiscount;
    taxTotal += lineTax;

    if (!taxBreakdown[taxRate]) {
      taxBreakdown[taxRate] = { base: 0, tax: 0 };
    }
    taxBreakdown[taxRate].base += lineNet;
    taxBreakdown[taxRate].tax += lineTax;
  }

  return {
    subTotal: roundCurrency2(subTotal),
    discountTotal: roundCurrency2(discountTotal),
    netTotal: roundCurrency2(subTotal - discountTotal),
    taxTotal: roundCurrency2(taxTotal),
    total: roundCurrency2(subTotal - discountTotal + taxTotal),
    taxBreakdown,
  };
};

export const Teklifler: React.FC = () => {
  const store = useAppStore();
  const currentUser =
    store.users.find((u) => u.id === localStorage.getItem('esila_user_id')) || store.users[0];
  const canView = hasPermission(currentUser, 'teklifler', 'view');
  const canCreate = hasPermission(currentUser, 'teklifler', 'create');
  const canEdit = hasPermission(currentUser, 'teklifler', 'edit');
  const canDelete = hasPermission(currentUser, 'teklifler', 'delete');

  const proposals = store.proposals || [];
  const setProposals = store.setProposals;
  const refreshProposals = (store as any).refreshProposals;
  const customers = store.customers || [];
  const setOrders = store.setOrders;

  const [products, setProducts] = useState<Product[]>(() => store.products || []);
  useEffect(() => {
    if (store.products && store.products.length > 0) {
      setProducts(store.products);
    } else {
      api.getProducts().then(setProducts).catch(console.error);
    }
  }, [store.products]);

  useEffect(() => {
    if (refreshProposals) {
      const interval = setInterval(() => {
        if (!document.hidden) {
          refreshProposals();
        }
      }, 30000);
      return () => clearInterval(interval);
    }
  }, [refreshProposals]);

  // Filters & Selection
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | ProposalCurrency>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  // Modals
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [selectedProposal, setSelectedProposal] = useState<Proposal | null>(null);
  const [paytrProposalModal, setPaytrProposalModal] = useState<Proposal | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ ids: string[]; label: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [printType, setPrintType] = useState<'80mm' | 'A4'>('A4');
  const [newInternalNote, setNewInternalNote] = useState('');

  // WhatsApp modal state
  const [waProposalModal, setWaProposalModal] = useState<{
    recipientName: string;
    phone: string;
    entityId: string;
    message: string;
  } | null>(null);

  // Editor form state
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [proposalDate, setProposalDate] = useState<string>(getTodayIso());
  const [validDays, setValidDays] = useState<number>(15);
  const [validUntil, setValidUntil] = useState<string>(addDaysIso(getTodayIso(), 15));
  const [currency, setCurrency] = useState<ProposalCurrency>('TRY');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [isFetchingRate, setIsFetchingRate] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState<string>(PAYMENT_TERM_PRESETS[2]);
  const [deliveryTerms, setDeliveryTerms] = useState<string>(DELIVERY_TERM_PRESETS[1]);
  const [notes, setNotes] = useState<string>('');
  const [cartItems, setCartItems] = useState<ProposalItem[]>([]);

  // Auto-send notification channels on proposal creation
  const [sendEmailOnCreate, setSendEmailOnCreate] = useState<boolean>(true);
  const [sendSmsOnCreate, setSendSmsOnCreate] = useState<boolean>(true);
  const [sendWhatsAppOnCreate, setSendWhatsAppOnCreate] = useState<boolean>(true);
  const [notifyEmail, setNotifyEmail] = useState<string>('');
  const [notifyPhone, setNotifyPhone] = useState<string>('');
  const [isDispatchingChannels, setIsDispatchingChannels] = useState<boolean>(false);

  // Item entry controls
  const [itemEntryMode, setItemEntryMode] = useState<'catalog' | 'custom'>('catalog');
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductToAdd, setSelectedProductToAdd] = useState<string>('');
  const [unitPriceToAdd, setUnitPriceToAdd] = useState<number>(0);
  const [quantityToAdd, setQuantityToAdd] = useState<number>(1);
  const [discountToAdd, setDiscountToAdd] = useState<number>(0);
  const [taxToAdd, setTaxToAdd] = useState<number>(20);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemUnit, setCustomItemUnit] = useState('Adet');

  const activeCustomers = useMemo(() => getActiveCustomers(customers), [customers]);
  const activeProducts = useMemo(() => getActiveProducts(products), [products]);

  const filteredCustomersForPicker = useMemo(() => {
    const q = toTurkishLower(customerSearch.trim());
    if (!q) return activeCustomers.slice(0, 30);
    return activeCustomers
      .filter((c) => {
        const hay = toTurkishLower(
          `${c.companyName || ''} ${c.name || ''} ${c.taxNumber || ''} ${c.phone || ''} ${c.city || ''}`
        );
        return hay.includes(q);
      })
      .slice(0, 30);
  }, [activeCustomers, customerSearch]);

  const filteredProductsForPicker = useMemo(() => {
    const q = toTurkishLower(productSearch.trim());
    const list = !q
      ? activeProducts
      : activeProducts.filter((p) => {
          const hay = toTurkishLower(`${p.name || ''} ${p.code || ''} ${p.barcode || ''} ${p.brand || ''}`);
          return hay.includes(q);
        });
    return list.slice(0, 40);
  }, [activeProducts, productSearch]);

  const editorTotals = useMemo(() => calculateTotals(cartItems), [cartItems]);

  // Keep selectedProposal fresh if store updates (e.g. background polling from online approval)
  useEffect(() => {
    if (!selectedProposal) return;
    const latest = proposals.find((p) => p.id === selectedProposal.id);
    if (latest && latest !== selectedProposal) {
      setSelectedProposal(latest);
    }
  }, [proposals, selectedProposal]);

  // KPI Metrics
  const kpiStats = useMemo(() => {
    let totalCount = proposals.length;
    let totalVolumeTry = 0;
    let pendingCount = 0;
    let pendingVolumeTry = 0;
    let expiredCount = 0;
    let acceptedCount = 0;
    let acceptedVolumeTry = 0;
    let rejectedCount = 0;
    let convertedCount = 0;

    for (const p of proposals) {
      const rate = normalizeCurrencyCode(p.currency) === 'TRY' ? 1 : Math.max(0.0001, Number(p.exchangeRate) || 1);
      const tryVal = (Number(p.total) || 0) * rate;
      totalVolumeTry += tryVal;

      if (p.isConvertedToOrder) convertedCount += 1;

      if (p.status === ProposalStatus.PENDING) {
        pendingCount += 1;
        pendingVolumeTry += tryVal;
        if (getValidityInfo(p).isExpired) expiredCount += 1;
      } else if (p.status === ProposalStatus.ACCEPTED) {
        acceptedCount += 1;
        acceptedVolumeTry += tryVal;
      } else if (p.status === ProposalStatus.REJECTED) {
        rejectedCount += 1;
      }
    }

    const decided = acceptedCount + rejectedCount;
    const winRate = decided > 0 ? Math.round((acceptedCount / decided) * 100) : 0;
    const avgValueTry = totalCount > 0 ? totalVolumeTry / totalCount : 0;

    return {
      totalCount,
      totalVolumeTry,
      pendingCount,
      pendingVolumeTry,
      expiredCount,
      acceptedCount,
      acceptedVolumeTry,
      rejectedCount,
      convertedCount,
      winRate,
      avgValueTry,
    };
  }, [proposals]);

  // Filtered & sorted proposals (newest first)
  const filteredProposals = useMemo(() => {
    const q = toTurkishLower(searchTerm.trim());
    return [...proposals]
      .filter((p) => {
        if (statusFilter === 'EXPIRED') {
          if (!getValidityInfo(p).isExpired) return false;
        } else if (statusFilter === 'CONVERTED') {
          if (!p.isConvertedToOrder) return false;
        } else if (statusFilter !== 'ALL') {
          if (p.status !== statusFilter) return false;
        }

        if (currencyFilter !== 'ALL') {
          const pCur = normalizeCurrencyCode(p.currency);
          if (pCur !== currencyFilter) return false;
        }

        const pDate = String(p.date || '').slice(0, 10);
        if (dateFrom && pDate < dateFrom) return false;
        if (dateTo && pDate > dateTo) return false;

        if (q) {
          const itemsText = (p.items || []).map((i) => i.productName).join(' ');
          const hay = toTurkishLower(`${p.id} ${p.customerName} ${p.notes || ''} ${itemsText}`);
          if (!hay.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const tA = new Date(a.updatedAt || a.date || 0).getTime();
        const tB = new Date(b.updatedAt || b.date || 0).getTime();
        return tB - tA;
      });
  }, [proposals, statusFilter, currencyFilter, dateFrom, dateTo, searchTerm]);

  const totalPages = itemsPerPage === -1 ? 1 : Math.max(1, Math.ceil(filteredProposals.length / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedProposals =
    itemsPerPage === -1
      ? filteredProposals
      : filteredProposals.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [searchTerm, statusFilter, currencyFilter, dateFrom, dateTo]);

  // Recent Activity Feed (single unified feed)
  const recentActivity = useMemo(() => {
    return [...proposals]
      .sort((a, b) => {
        const tA = new Date(a.updatedAt || a.date || 0).getTime();
        const tB = new Date(b.updatedAt || b.date || 0).getTime();
        return tB - tA;
      })
      .slice(0, 12);
  }, [proposals]);

  // Currency rate fetching
  const handleFetchTcmbRate = async (targetCurrency: ProposalCurrency, silent = false) => {
    if (targetCurrency === 'TRY') {
      setExchangeRate(1);
      return;
    }
    setIsFetchingRate(true);
    try {
      const res = await fetchTcmbRateForCurrency(targetCurrency);
      if (res.success && res.rate > 0) {
        setExchangeRate(res.rate);
        if (!silent) {
          toast.success(`TCMB ${targetCurrency} kuru güncellendi: ${res.rate.toFixed(4)} ₺`);
        }
      } else if (!silent) {
        toast.error(res.error || 'TCMB kuru alınamadı, manuel girebilirsiniz.');
      }
    } catch {
      if (!silent) toast.error('TCMB kur servisine ulaşılamadı.');
    } finally {
      setIsFetchingRate(false);
    }
  };

  const handleCurrencyChange = (nextCurrency: ProposalCurrency) => {
    setCurrency(nextCurrency);
    if (nextCurrency === 'TRY') {
      setExchangeRate(1);
    } else {
      handleFetchTcmbRate(nextCurrency, true);
    }
  };

  const handleValidDaysChange = (days: number) => {
    const safeDays = Math.max(1, Math.min(365, Number(days) || 1));
    setValidDays(safeDays);
    setValidUntil(addDaysIso(proposalDate, safeDays));
  };

  const handleProposalDateChange = (nextDate: string) => {
    setProposalDate(nextDate);
    setValidUntil(addDaysIso(nextDate, validDays));
  };

  // Open editor in Create / Edit / Duplicate mode
  const openCreateModal = () => {
    const today = getTodayIso();
    setEditingProposalId(null);
    setSelectedCustomer(null);
    setCustomerSearch('');
    setIsCustomerDropdownOpen(false);
    setProposalDate(today);
    setValidDays(15);
    setValidUntil(addDaysIso(today, 15));
    setCurrency('TRY');
    setExchangeRate(1);
    setPaymentTerms(PAYMENT_TERM_PRESETS[2]);
    setDeliveryTerms(DELIVERY_TERM_PRESETS[1]);
    setNotes('');
    setCartItems([]);
    setProductSearch('');
    setSelectedProductToAdd('');
    setUnitPriceToAdd(0);
    setQuantityToAdd(1);
    setDiscountToAdd(0);
    setTaxToAdd(20);
    setCustomItemName('');
    setCustomItemUnit('Adet');
    setItemEntryMode('catalog');
    setSendEmailOnCreate(true);
    setSendSmsOnCreate(true);
    setSendWhatsAppOnCreate(true);
    setNotifyEmail('');
    setNotifyPhone('');
    setIsEditorOpen(true);
  };

  const openEditOrCopyModal = (proposal: Proposal, mode: 'edit' | 'copy') => {
    const customer = customers.find((c) => String(c.id) === String(proposal.customerId)) || null;
    const baseDate = mode === 'edit' ? String(proposal.date || getTodayIso()).slice(0, 10) : getTodayIso();
    const diffDays = (() => {
      if (!proposal.date || !proposal.validUntil) return 15;
      const d1 = new Date(`${String(proposal.date).slice(0, 10)}T00:00:00`).getTime();
      const d2 = new Date(`${String(proposal.validUntil).slice(0, 10)}T00:00:00`).getTime();
      const delta = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
      return Number.isFinite(delta) && delta > 0 ? delta : 15;
    })();
    const propCur = (normalizeCurrencyCode(proposal.currency) as ProposalCurrency) || 'TRY';

    setEditingProposalId(mode === 'edit' ? proposal.id : null);
    setSelectedCustomer(customer);
    setCustomerSearch(customer ? customer.companyName || customer.name : proposal.customerName || '');
    setIsCustomerDropdownOpen(false);
    setProposalDate(baseDate);
    setValidDays(diffDays);
    setValidUntil(mode === 'edit' ? String(proposal.validUntil || addDaysIso(baseDate, diffDays)).slice(0, 10) : addDaysIso(baseDate, diffDays));
    setCurrency(propCur);
    setExchangeRate(propCur === 'TRY' ? 1 : Number(proposal.exchangeRate) || 1);
    setPaymentTerms(proposal.paymentTerms || PAYMENT_TERM_PRESETS[2]);
    setDeliveryTerms(proposal.deliveryTerms || DELIVERY_TERM_PRESETS[1]);
    setNotes(proposal.notes || '');
    setCartItems(
      (proposal.items || []).map((i) => ({
        productId: i.productId,
        productName: i.productName,
        quantity: Number(i.quantity) || 1,
        unit: i.unit || 'Adet',
        price: Number(i.price) || 0,
        discountRate: Number(i.discountRate) || 0,
        taxRate: Number(i.taxRate ?? 20),
      }))
    );
    setProductSearch('');
    setSelectedProductToAdd('');
    setUnitPriceToAdd(0);
    setQuantityToAdd(1);
    setDiscountToAdd(0);
    setTaxToAdd(20);
    setCustomItemName('');
    setCustomItemUnit('Adet');
    setItemEntryMode('catalog');
    setNotifyEmail(customer?.email || '');
    setNotifyPhone(customer?.phone || '');
    setSendEmailOnCreate(Boolean(customer?.email));
    setSendSmsOnCreate(Boolean(customer?.phone));
    setSendWhatsAppOnCreate(Boolean(customer?.phone));
    setIsDetailsModalOpen(false);
    setIsEditorOpen(true);

    if (mode === 'copy') {
      toast.success('Teklif kopyalandı — yeni teklif olarak düzenleyip kaydedebilirsiniz.');
    }
  };

  // Pick a catalog product -> prefill price & KDV
  const handleSelectCatalogProduct = (product: Product) => {
    setSelectedProductToAdd(String(product.id));
    const baseTryPrice =
      selectedCustomer?.type === 'Satıcı' && product.supplierPrice
        ? Number(product.supplierPrice)
        : Number(product.price || 0);
    const convertedPrice =
      currency !== 'TRY' && exchangeRate > 0 ? roundUnitPrice4(baseTryPrice / exchangeRate) : baseTryPrice;
    setUnitPriceToAdd(convertedPrice);
    setTaxToAdd(Number(product.taxRate ?? 20));
  };

  const handleAddItemToCart = () => {
    if (itemEntryMode === 'custom') {
      const trimmed = customItemName.trim();
      if (!trimmed) {
        toast.error('Lütfen özel kalem / hizmet açıklamasını girin.');
        return;
      }
      setCartItems((prev) => [
        ...prev,
        {
          productId: `CUSTOM-${Date.now().toString(36).toUpperCase()}`,
          productName: trimmed,
          price: Math.max(0, Number(unitPriceToAdd) || 0),
          quantity: Math.max(0.01, Number(quantityToAdd) || 1),
          unit: customItemUnit.trim() || 'Adet',
          discountRate: Math.min(100, Math.max(0, Number(discountToAdd) || 0)),
          taxRate: Math.max(0, Number(taxToAdd) || 0),
        },
      ]);
      setCustomItemName('');
      setUnitPriceToAdd(0);
      setQuantityToAdd(1);
      setDiscountToAdd(0);
      return;
    }

    if (!selectedProductToAdd) return;
    const product = products.find((p) => String(p.id) === String(selectedProductToAdd));
    if (!product) return;
    if (!isProductActive(product)) {
      toast.error(PASSIVE_PRODUCT_MESSAGE);
      return;
    }

    const finalPrice = Math.max(0, Number(unitPriceToAdd) || 0);
    const finalQty = Math.max(0.01, Number(quantityToAdd) || 1);
    const finalDiscount = Math.min(100, Math.max(0, Number(discountToAdd) || 0));
    const finalTax = Math.max(0, Number(taxToAdd) || 0);

    setCartItems((prev) => {
      const existingIdx = prev.findIndex((i) => String(i.productId) === String(product.id));
      if (existingIdx > -1) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: roundCurrency2(next[existingIdx].quantity + finalQty),
          price: finalPrice,
          discountRate: finalDiscount,
          taxRate: finalTax,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          price: finalPrice,
          quantity: finalQty,
          unit: product.unit || 'Adet',
          discountRate: finalDiscount,
          taxRate: finalTax,
        },
      ];
    });

    setSelectedProductToAdd('');
    setUnitPriceToAdd(0);
    setQuantityToAdd(1);
    setDiscountToAdd(0);
  };

  const handleUpdateCartItem = (index: number, patch: Partial<ProposalItem>) => {
    setCartItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveCartItem = (index: number) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveProposal = () => {
    if (!selectedCustomer) {
      toast.error('Lütfen geçerli bir cari / müşteri seçin.');
      return;
    }
    if (cartItems.length === 0) {
      toast.error('Teklife en az bir ürün veya hizmet kalemi eklemelisiniz.');
      return;
    }
    if (!isCustomerActive(selectedCustomer)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      return;
    }
    const catalogIds = cartItems
      .map((i) => i.productId)
      .filter((id) => !String(id).startsWith('CUSTOM-'));
    const passiveItems = findPassiveProducts(catalogIds, products);
    if (passiveItems.length > 0) {
      toast.error(
        `Pasif durumdaki ürün (${passiveItems.map((p) => p.name).join(', ')}) ile teklif kaydedilemez.`
      );
      return;
    }
    if (currency !== 'TRY' && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
      toast.error('Dövizli tekliflerde geçerli bir kur değeri girmelisiniz.');
      return;
    }

    const totals = calculateTotals(cartItems);
    const nowIso = new Date().toISOString();

    if (editingProposalId) {
      const existing = proposals.find((p) => p.id === editingProposalId);
      const updatedRecord: Proposal = {
        ...(existing || ({} as Proposal)),
        id: editingProposalId,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.companyName || selectedCustomer.name,
        date: proposalDate || getTodayIso(),
        validUntil: validUntil || addDaysIso(proposalDate, validDays),
        subTotal: totals.subTotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        status: existing?.status || ProposalStatus.PENDING,
        items: cartItems,
        currency,
        exchangeRate: currency === 'TRY' ? 1 : Number(exchangeRate) || 1,
        paymentTerms: paymentTerms.trim(),
        deliveryTerms: deliveryTerms.trim(),
        notes: notes.trim(),
        updatedAt: nowIso,
      };
      setProposals((prev: Proposal[]) =>
        prev.map((p) => (p.id === editingProposalId ? updatedRecord : p))
      );
      if (selectedProposal?.id === editingProposalId) {
        setSelectedProposal(updatedRecord);
      }
      setIsEditorOpen(false);
      toast.success(`Teklif güncellendi (${editingProposalId}).`);
      return;
    }

    const nextSeq = Number(store.settings.next_offer_id || 1001);
    const randomSuffix = Math.random().toString(36).substring(2, 5).toUpperCase();
    const nextOfferId = `${store.settings.prefix_offer || 'TEK'}-${nextSeq}-${randomSuffix}`;

    const newProposal: Proposal = {
      id: nextOfferId,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.companyName || selectedCustomer.name,
      date: proposalDate || getTodayIso(),
      validUntil: validUntil || addDaysIso(proposalDate, validDays),
      subTotal: totals.subTotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      status: ProposalStatus.PENDING,
      items: cartItems,
      currency,
      exchangeRate: currency === 'TRY' ? 1 : Number(exchangeRate) || 1,
      paymentTerms: paymentTerms.trim(),
      deliveryTerms: deliveryTerms.trim(),
      notes: notes.trim(),
      internalNotes: [],
      updatedAt: nowIso,
    };

    setProposals((prev: Proposal[]) => [newProposal, ...(prev || [])]);
    store.setSettings({
      ...store.settings,
      next_offer_id: nextSeq + 1,
    });
    setIsEditorOpen(false);
    toast.success(`Yeni teklif oluşturuldu (${nextOfferId}).`);

    const targetEmail = (notifyEmail || selectedCustomer.email || '').trim();
    const targetPhone = (notifyPhone || selectedCustomer.phone || '').trim();
    const wantEmail = sendEmailOnCreate;
    const wantSms = sendSmsOnCreate;
    const wantWa = sendWhatsAppOnCreate;

    if (wantEmail || wantSms || wantWa) {
      void dispatchProposalNotifications(newProposal, {
        sendEmail: wantEmail,
        sendSms: wantSms,
        sendWhatsApp: wantWa,
        email: targetEmail,
        phone: targetPhone,
      });
    }
  };

  // Share & Approval Link
  const getApprovalUrl = (proposalId: string) => {
    const tenantId = localStorage.getItem('esila_tenant_id') || '';
    return `${window.location.origin}/teklif-onay/${encodeURIComponent(proposalId)}?tenantId=${encodeURIComponent(tenantId)}`;
  };

  const escapeHtml = (value: string) =>
    String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const buildProposalEmailHtml = (proposal: Proposal) => {
    const companyName = escapeHtml(store.settings?.companyName || 'Firmamız');
    const approvalUrl = getApprovalUrl(proposal.id);
    const cur = normalizeCurrencyCode(proposal.currency);
    const rate = cur === 'TRY' ? 1 : Number(proposal.exchangeRate || 1);

    const itemRowsHtml = (proposal.items || [])
      .map((item, idx) => {
        const netLine = item.price * item.quantity * (1 - (item.discountRate || 0) / 100);
        const totalWithTax = netLine * (1 + (item.taxRate ?? 20) / 100);
        return `
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:10px 8px;color:#0f172a;font-size:13px;">${idx + 1}. ${escapeHtml(item.productName)}</td>
            <td style="padding:10px 8px;text-align:right;color:#334155;font-size:13px;">${item.quantity} ${escapeHtml(item.unit || 'Adet')}</td>
            <td style="padding:10px 8px;text-align:right;color:#334155;font-size:13px;">${escapeHtml(formatMoney(item.price, cur))}</td>
            <td style="padding:10px 8px;text-align:right;color:#334155;font-size:13px;">${item.discountRate > 0 ? `%${item.discountRate}` : '-'}</td>
            <td style="padding:10px 8px;text-align:right;color:#0f172a;font-weight:600;font-size:13px;">${escapeHtml(formatMoney(totalWithTax, cur))}</td>
          </tr>
        `;
      })
      .join('');

    const tryEquivHtml =
      cur !== 'TRY' && rate > 0
        ? `<div style="font-size:12px;color:#64748b;margin-top:4px;">TL Karşılığı (Kur: ${rate.toFixed(4)}): <strong>${escapeHtml(formatMoney((Number(proposal.total) || 0) * rate, 'TRY'))}</strong></div>`
        : '';

    const termsHtml =
      proposal.paymentTerms || proposal.deliveryTerms
        ? `<div style="margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;color:#475569;">
            ${proposal.paymentTerms ? `<div style="margin-bottom:4px;"><strong>Ödeme Koşulu:</strong> ${escapeHtml(proposal.paymentTerms)}</div>` : ''}
            ${proposal.deliveryTerms ? `<div><strong>Teslimat Koşulu:</strong> ${escapeHtml(proposal.deliveryTerms)}</div>` : ''}
          </div>`
        : '';

    const notesHtml = proposal.notes
      ? `<div style="margin-top:12px;font-size:12px;color:#475569;white-space:pre-line;"><strong>Notlar:</strong><br/>${escapeHtml(proposal.notes)}</div>`
      : '';

    return `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:#0f172a;color:#ffffff;padding:24px 28px;">
          <div style="font-size:12px;opacity:0.8;letter-spacing:0.5px;">FİYAT TEKLİFİ</div>
          <div style="font-size:20px;font-weight:700;margin-top:4px;">${companyName}</div>
          <div style="font-size:13px;opacity:0.85;margin-top:6px;">Teklif No: <strong>${escapeHtml(proposal.id)}</strong> · Tarih: ${escapeHtml(formatDateTr(proposal.date))} · Geçerlilik: ${escapeHtml(formatDateTr(proposal.validUntil))}</div>
        </div>
        <div style="padding:24px 28px;">
          <p style="margin:0 0 14px;font-size:14px;color:#1e293b;">Sayın <strong>${escapeHtml(proposal.customerName)}</strong>,</p>
          <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.5;">
            Talebiniz doğrultusunda hazırlanan fiyat teklifimizi aşağıda bilgilerinize sunarız. Aşağıdaki bağlantı üzerinden teklif detaylarını inceleyebilir ve tek tıkla çevrimiçi onaylayabilirsiniz.
          </p>
          <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            <thead>
              <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;font-size:12px;color:#475569;">
                <th style="padding:10px 8px;">Ürün / Hizmet</th>
                <th style="padding:10px 8px;text-align:right;">Miktar</th>
                <th style="padding:10px 8px;text-align:right;">Birim Fiyat</th>
                <th style="padding:10px 8px;text-align:right;">İnd.</th>
                <th style="padding:10px 8px;text-align:right;">Tutar</th>
              </tr>
            </thead>
            <tbody>${itemRowsHtml}</tbody>
          </table>
          <div style="margin-top:16px;text-align:right;font-size:13px;color:#334155;">
            <div>Ara Toplam: ${escapeHtml(formatMoney(proposal.subTotal, cur))}</div>
            ${Number(proposal.discountTotal || 0) > 0 ? `<div style="color:#dc2626;">İndirim: - ${escapeHtml(formatMoney(proposal.discountTotal, cur))}</div>` : ''}
            <div>KDV: + ${escapeHtml(formatMoney(proposal.taxTotal, cur))}</div>
            <div style="font-size:18px;font-weight:700;color:#059669;margin-top:6px;">Genel Toplam: ${escapeHtml(formatMoney(proposal.total, cur))}</div>
            ${tryEquivHtml}
          </div>
          ${termsHtml}
          ${notesHtml}
          <div style="margin-top:24px;text-align:center;">
            <a href="${approvalUrl}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">
              Teklifi İncele ve Online Onayla
            </a>
          </div>
        </div>
        <div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
          ${companyName} ${store.settings?.phone ? `· ${escapeHtml(store.settings.phone)}` : ''} ${store.settings?.email ? `· ${escapeHtml(store.settings.email)}` : ''}
        </div>
      </div>
    `;
  };

  const buildProposalSmsText = (proposal: Proposal) => {
    const company = store.settings?.companyName || 'Firmamız';
    const approvalUrl = getApprovalUrl(proposal.id);
    return `Sayın ${proposal.customerName}, ${company} tarafından ${proposal.id} nolu ${formatMoney(proposal.total, proposal.currency)} tutarlı teklifiniz oluşturuldu (Geçerlilik: ${formatDateTr(proposal.validUntil)}). Online inceleme ve onay: ${approvalUrl}`;
  };

  const buildProposalWhatsAppText = (proposal: Proposal) => {
    const approvalUrl = getApprovalUrl(proposal.id);
    const baseMessage = buildTeklifWhatsAppMessage({
      customerName: proposal.customerName,
      proposalId: proposal.id,
      totalAmount: Number(proposal.total) || 0,
      validUntil: proposal.validUntil,
      itemCount: proposal.items?.length,
      companyName: store.settings?.companyName || 'Firmamız',
    });
    return baseMessage.includes('/teklif-onay/')
      ? baseMessage
      : `${baseMessage}\n\nOnline inceleme ve onay linki:\n${approvalUrl}`;
  };

  const dispatchProposalNotifications = async (
    proposal: Proposal,
    opts: {
      sendEmail: boolean;
      sendSms: boolean;
      sendWhatsApp: boolean;
      email?: string;
      phone?: string;
    }
  ) => {
    const customer = customers.find((c) => String(c.id) === String(proposal.customerId));
    const email = (opts.email ?? customer?.email ?? '').trim();
    const phone = (opts.phone ?? customer?.phone ?? '').trim();
    const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';

    const requested: string[] = [];
    if (opts.sendEmail) requested.push('E-posta');
    if (opts.sendSms) requested.push('SMS');
    if (opts.sendWhatsApp) requested.push('WhatsApp');
    if (requested.length === 0) return;

    setIsDispatchingChannels(true);
    const loadingToast = toast.loading(`Teklif gönderiliyor (${requested.join(', ')})...`);

    const succeeded: string[] = [];
    const failed: string[] = [];

    const tasks: Promise<void>[] = [];

    if (opts.sendEmail) {
      tasks.push(
        (async () => {
          if (!email || !email.includes('@')) {
            failed.push('E-posta (alıcı e-posta adresi eksik)');
            return;
          }
          try {
            const res = await fetch('/api/send-email', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-tenant-id': tenantId,
              },
              body: JSON.stringify({
                to: email,
                subject: `${proposal.id} Numaralı Fiyat Teklifiniz — ${store.settings?.companyName || ''}`,
                html: buildProposalEmailHtml(proposal),
                wrapped: false,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
              succeeded.push(`E-posta (${email})`);
            } else {
              failed.push(`E-posta (${data?.error || 'gönderilemedi'})`);
            }
          } catch (err: any) {
            failed.push(`E-posta (${err?.message || 'bağlantı hatası'})`);
          }
        })()
      );
    }

    if (opts.sendSms) {
      tasks.push(
        (async () => {
          if (!phone) {
            failed.push('SMS (alıcı telefon numarası eksik)');
            return;
          }
          try {
            const res = await fetch('/api/send-sms', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-tenant-id': tenantId,
              },
              body: JSON.stringify({
                receivers: [phone],
                message: buildProposalSmsText(proposal),
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
              succeeded.push(`SMS (${phone})`);
            } else {
              failed.push(`SMS (${data?.error || 'gönderilemedi'})`);
            }
          } catch (err: any) {
            failed.push(`SMS (${err?.message || 'bağlantı hatası'})`);
          }
        })()
      );
    }

    if (opts.sendWhatsApp) {
      tasks.push(
        (async () => {
          if (!phone) {
            failed.push('WhatsApp (alıcı telefon numarası eksik)');
            return;
          }
          try {
            const res = await whatsappApi.sendMessage({
              phone,
              recipientName: proposal.customerName,
              message: buildProposalWhatsAppText(proposal),
              module: 'teklif',
              entityId: proposal.id,
            });
            if (res?.success) {
              succeeded.push(`WhatsApp (${phone})`);
            } else if (res?.needsConfig) {
              failed.push('WhatsApp (API ayarı yapılmamış)');
            } else {
              failed.push(`WhatsApp (${res?.error || 'gönderilemedi'})`);
            }
          } catch (err: any) {
            failed.push(`WhatsApp (${err?.message || 'bağlantı hatası'})`);
          }
        })()
      );
    }

    await Promise.all(tasks);
    toast.dismiss(loadingToast);
    setIsDispatchingChannels(false);

    if (succeeded.length > 0) {
      toast.success(`Teklif gönderildi: ${succeeded.join(' · ')}`, { duration: 4500 });
    }
    if (failed.length > 0) {
      toast.error(`Gönderilemeyen kanallar: ${failed.join(' · ')}`, { duration: 6000 });
    }

    // Record dispatch audit log into internal notes
    if (succeeded.length > 0 || failed.length > 0) {
      const summaryParts: string[] = [];
      if (succeeded.length > 0) summaryParts.push(`Gönderildi: ${succeeded.join(', ')}`);
      if (failed.length > 0) summaryParts.push(`Hata: ${failed.join(', ')}`);
      const logEntry: InternalNoteEntry = {
        id: `SEND-${Date.now().toString(36).toUpperCase()}`,
        text: summaryParts.join(' | '),
        date: new Date().toISOString(),
        author: currentUser?.name || currentUser?.username || 'Sistem',
      };
      setProposals((prev: Proposal[]) =>
        prev.map((p) => {
          if (p.id !== proposal.id) return p;
          const prevNotes = parseInternalNotes(p.internalNotes);
          return { ...p, internalNotes: [logEntry, ...prevNotes] };
        })
      );
    }
  };

  const handleCopyApprovalLink = async (proposal: Proposal) => {
    const url = getApprovalUrl(proposal.id);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const area = document.createElement('textarea');
        area.value = url;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedId(proposal.id);
      toast.success('Çevrimiçi teklif onay bağlantısı kopyalandı.');
      setTimeout(() => setCopiedId((prev) => (prev === proposal.id ? null : prev)), 2200);
    } catch {
      toast.error('Bağlantı panoya kopyalanamadı.');
    }
  };

  const openProposalWhatsApp = (proposal: Proposal) => {
    const customer = customers.find((c) => c.id === proposal.customerId);
    setWaProposalModal({
      recipientName: proposal.customerName,
      phone: customer?.phone || '',
      entityId: proposal.id,
      message: buildProposalWhatsAppText(proposal),
    });
  };

  // Status update (single & bulk)
  const handleStatusChange = (proposal: Proposal, status: ProposalStatus) => {
    if (!canEdit) {
      toast.error('Teklif durumunu güncelleme yetkiniz bulunmuyor.');
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedProposal: Proposal = { ...proposal, status, updatedAt: nowIso };
    setProposals((prev: Proposal[]) =>
      prev.map((p) => (p.id === proposal.id ? updatedProposal : p))
    );
    if (selectedProposal?.id === proposal.id) {
      setSelectedProposal(updatedProposal);
    }
    toast.success(`Teklif durumu "${status}" olarak güncellendi.`);
  };

  const handleBulkStatusChange = (status: ProposalStatus) => {
    if (!canEdit || selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const nowIso = new Date().toISOString();
    setProposals((prev: Proposal[]) =>
      prev.map((p) => (idSet.has(p.id) ? { ...p, status, updatedAt: nowIso } : p))
    );
    toast.success(`${selectedIds.length} teklif "${status}" olarak güncellendi.`);
    setSelectedIds([]);
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirm || !canDelete) return;
    const idSet = new Set(deleteConfirm.ids);
    setProposals((prev: Proposal[]) => prev.filter((p) => !idSet.has(p.id)));
    if (selectedProposal && idSet.has(selectedProposal.id)) {
      setSelectedProposal(null);
      setIsDetailsModalOpen(false);
    }
    setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
    toast.success(
      deleteConfirm.ids.length === 1
        ? 'Teklif silindi.'
        : `${deleteConfirm.ids.length} teklif silindi.`
    );
    setDeleteConfirm(null);
  };

  // Add Internal Follow-Up Note
  const handleAddInternalNote = () => {
    if (!selectedProposal || !newInternalNote.trim()) return;
    const existingNotes = parseInternalNotes(selectedProposal.internalNotes);
    const entry: InternalNoteEntry = {
      id: `NOTE-${Date.now().toString(36).toUpperCase()}`,
      text: newInternalNote.trim(),
      date: new Date().toISOString(),
      author: currentUser?.name || currentUser?.username || 'Kullanıcı',
    };
    const nextNotes = [entry, ...existingNotes];
    const updated: Proposal = {
      ...selectedProposal,
      internalNotes: nextNotes,
      updatedAt: new Date().toISOString(),
    };
    setProposals((prev: Proposal[]) =>
      prev.map((p) => (p.id === selectedProposal.id ? updated : p))
    );
    setSelectedProposal(updated);
    setNewInternalNote('');
    toast.success('İç takip notu eklendi.');
  };

  // Convert Proposal -> Order (safe, idempotent, preserves currency/exchangeRate/items)
  const convertToOrder = (proposal: Proposal) => {
    if (!canEdit) {
      toast.error('Teklifi siparişe dönüştürme yetkiniz bulunmuyor.');
      return;
    }
    if (proposal.isConvertedToOrder) {
      toast.error('Bu teklif zaten siparişe dönüştürülmüş.');
      return;
    }
    const passiveCust = findPassiveCustomer(proposal.customerId, customers);
    if (passiveCust) {
      toast.error(
        `Pasif cari hesap (${passiveCust.companyName || passiveCust.name}) için teklif siparişe dönüştürülemez.`
      );
      return;
    }
    const catalogIds = (proposal.items || [])
      .map((i) => i.productId)
      .filter((id) => !String(id).startsWith('CUSTOM-'));
    const passiveItems = findPassiveProducts(catalogIds, products);
    if (passiveItems.length > 0) {
      toast.error(
        `Teklifte pasif ürün bulunuyor (${passiveItems.map((p) => p.name).join(', ')}). Önce aktif hale getirin.`
      );
      return;
    }

    const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
    const timestampSuffix = Date.now().toString(36).toUpperCase();
    const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
    const propCur = normalizeCurrencyCode(proposal.currency);
    const propRate = propCur === 'TRY' ? 1 : Math.max(0.0001, Number(proposal.exchangeRate) || 1);
    const totals = calculateTotals(proposal.items || []);
    const netSubTotal = roundCurrency2(totals.subTotal - totals.discountTotal);

    const newOrder: Order = {
      id: `${tenantId}-SIP-TK-${timestampSuffix}-${randomPart}`,
      customerId: proposal.customerId,
      customerName: proposal.customerName,
      date: new Date().toISOString(),
      subTotal: netSubTotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      currency: propCur,
      exchangeRate: propRate,
      status: OrderStatus.PENDING,
      proposalId: proposal.id,
      notes: proposal.notes || undefined,
      items: (proposal.items || []).map((i) => ({
        productId: i.productId,
        productName: i.productName,
        unit: i.unit || 'Adet',
        price: roundUnitPrice4(Number(i.price || 0) * (1 - Number(i.discountRate || 0) / 100)),
        quantity: Number(i.quantity) || 1,
        taxRate: Number(i.taxRate ?? 20),
      })),
    };

    setOrders((prev: Order[]) => [newOrder, ...(prev || [])]);

    const balanceAmountTry = roundCurrency2(totals.total * propRate);
    const newCustomerTx = {
      id: `TX-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      customerId: proposal.customerId,
      date: getTodayIso(),
      type: 'Satış' as const,
      amount: balanceAmountTry,
      description:
        propCur === 'TRY'
          ? `Tekliften Siparişe (${proposal.id}): ${newOrder.id}`
          : `Tekliften Siparişe (${proposal.id}, ${formatMoney(totals.total, propCur)} @ ${propRate}): ${newOrder.id}`,
    };
    store.setTransactions((prev: any) => [newCustomerTx, ...(prev || [])]);

    store.setCustomers((prev: any) =>
      (prev || []).map((c: any) =>
        c.id === proposal.customerId
          ? { ...c, balance: roundCurrency2(Number(c.balance || 0) + balanceAmountTry) }
          : c
      )
    );

    const updatedProposal: Proposal = {
      ...proposal,
      status: ProposalStatus.ACCEPTED,
      isConvertedToOrder: true,
      convertedOrderId: newOrder.id,
      updatedAt: new Date().toISOString(),
    };

    setProposals((prev: Proposal[]) =>
      prev.map((p) => (p.id === proposal.id ? updatedProposal : p))
    );
    if (selectedProposal?.id === proposal.id) {
      setSelectedProposal(updatedProposal);
    }
    toast.success(`Teklif başarıyla siparişe dönüştürüldü (${newOrder.id}).`);
  };

  // Print handlers (both A4 and 80mm work properly)
  const triggerPrint = (mode: 'A4' | '80mm') => {
    if (!selectedProposal) return;
    if (mode === '80mm') {
      import('../lib/printUtils').then(({ generateThermalReceiptHtml, printHtml }) => {
        const html = generateThermalReceiptHtml({
          storeName: store.settings?.companyName || 'ESİLA TİCARİ',
          storeAddress: store.settings?.address || '',
          storePhone: store.settings?.phone || '',
          taxOffice: store.settings?.taxOffice || '',
          taxNumber: store.settings?.taxNumber || '',
          companyLogo: store.settings?.companyLogo,
          date: selectedProposal.date,
          receiptNumber: selectedProposal.id,
          customerName: selectedProposal.customerName,
          items: (selectedProposal.items || []).map((i) => ({
            name: i.productName,
            quantity: i.quantity,
            price: i.price,
            total: roundCurrency2(i.price * i.quantity * (1 - (i.discountRate || 0) / 100)),
            discount: i.discountRate > 0 ? i.discountRate : undefined,
          })),
          subTotal: roundCurrency2((selectedProposal.subTotal || 0) - (selectedProposal.discountTotal || 0)),
          taxTotal: selectedProposal.taxTotal,
          total: selectedProposal.total,
          footerText: store.settings?.printer_footer_text,
          headerText: store.settings?.printer_header_text,
          settings: store.settings,
        });
        printHtml(html);
      });
      return;
    }
    setPrintType('A4');
    setTimeout(() => {
      window.print();
    }, 100);
  };

  // Export Excel
  const handleExportExcel = (subset?: Proposal[]) => {
    const rows = subset && subset.length > 0 ? subset : filteredProposals;
    if (rows.length === 0) {
      toast.error('Dışa aktarılacak teklif bulunamadı.');
      return;
    }
    const data = rows.map((p) => {
      const cur = normalizeCurrencyCode(p.currency);
      const rate = cur === 'TRY' ? 1 : Number(p.exchangeRate) || 1;
      return {
        'Teklif No': p.id,
        'Müşteri': p.customerName,
        'Tarih': formatDateTr(p.date),
        'Geçerlilik Tarihi': formatDateTr(p.validUntil),
        'Kalem Sayısı': (p.items || []).length,
        'Para Birimi': cur,
        'Döviz Kuru': cur === 'TRY' ? 1 : rate,
        'Ara Toplam': Number(p.subTotal || 0),
        'İndirim': Number(p.discountTotal || 0),
        'KDV': Number(p.taxTotal || 0),
        'Genel Toplam': Number(p.total || 0),
        'TL Karşılığı': roundCurrency2((Number(p.total) || 0) * rate),
        'Durum': p.status,
        'Siparişe Dönüştü': p.isConvertedToOrder ? 'Evet' : 'Hayır',
        'Ödeme Koşulu': p.paymentTerms || '',
        'Teslimat Koşulu': p.deliveryTerms || '',
        'Notlar': p.notes || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teklifler');
    XLSX.writeFile(wb, `Teklifler_${getTodayIso()}.xlsx`);
    toast.success(`${rows.length} teklif Excel dosyasına aktarıldı.`);
  };

  const toggleSelectAllOnPage = () => {
    const pageIds = paginatedProposals.map((p) => p.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleRowSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    statusFilter !== 'ALL' ||
    currencyFilter !== 'ALL' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearAllFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setCurrencyFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const selectedProposalCustomer = useMemo(() => {
    if (!selectedProposal) return null;
    return customers.find((c) => String(c.id) === String(selectedProposal.customerId)) || null;
  }, [selectedProposal, customers]);

  const selectedProposalNotes = useMemo(
    () => (selectedProposal ? parseInternalNotes(selectedProposal.internalNotes) : []),
    [selectedProposal]
  );

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-500">
        <FileBadge size={44} className="mb-3 opacity-40" />
        <h2 className="text-lg font-semibold text-slate-800 mb-1">Yetkisiz Erişim</h2>
        <p className="text-sm">Teklifler modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  const allOnPageSelected =
    paginatedProposals.length > 0 &&
    paginatedProposals.every((p) => selectedIds.includes(p.id));

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Top Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Teklifler</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Kurumsal fiyat teklifleri, çevrimiçi müşteri onayı ve tek tıkla sipariş dönüşümü
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleExportExcel()}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download size={16} />
              <span>Excel İndir</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus size={17} />
                <span>Yeni Teklif</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Summary Strip — Single-elevation flat divided container */}
        <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Toplam Teklif Hacmi</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {formatMoney(kpiStats.totalVolumeTry, 'TRY')}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {kpiStats.totalCount} teklif · Ort. {formatMoney(kpiStats.avgValueTry, 'TRY')}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Onay Bekleyen</p>
            <p className="text-2xl font-bold text-amber-600 tabular-nums mt-1">
              {formatMoney(kpiStats.pendingVolumeTry, 'TRY')}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {kpiStats.pendingCount} bekleyen
              {kpiStats.expiredCount > 0 && (
                <span className="text-red-600 font-medium"> · {kpiStats.expiredCount} süresi doldu</span>
              )}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Onaylanan Teklifler</p>
            <p className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">
              {formatMoney(kpiStats.acceptedVolumeTry, 'TRY')}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {kpiStats.acceptedCount} onaylandı · {kpiStats.convertedCount} siparişe dönüştü
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Kazanım Oranı</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              %{kpiStats.winRate}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {kpiStats.acceptedCount} kabul · {kpiStats.rejectedCount} ret
            </p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          {/* Segmented Status Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'Tümü', count: kpiStats.totalCount },
                  { id: ProposalStatus.PENDING, label: 'Bekliyor', count: kpiStats.pendingCount },
                  { id: ProposalStatus.ACCEPTED, label: 'Onaylandı', count: kpiStats.acceptedCount },
                  { id: ProposalStatus.REJECTED, label: 'Reddedildi', count: kpiStats.rejectedCount },
                  { id: 'EXPIRED', label: 'Süresi Doldu', count: kpiStats.expiredCount },
                  { id: 'CONVERTED', label: 'Siparişe Dönüştü', count: kpiStats.convertedCount },
                ] as { id: StatusFilter; label: string; count: number }[]
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                    <span className={`ml-1.5 tabular-nums ${active ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw size={13} />
                Filtreleri Temizle
              </button>
            )}
          </div>

          {/* Search + Date Range + Currency */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Teklif no, müşteri, ürün veya not ara..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value as 'ALL' | ProposalCurrency)}
                aria-label="Para Birimi Filtresi"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              >
                <option value="ALL">Tüm Dövizler</option>
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-5 grid grid-cols-2 gap-2">
              <div className="relative">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  title="Başlangıç Tarihi"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div className="relative">
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Bitiş Tarihi"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Bulk Action Toolbar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <span className="text-sm font-medium text-slate-700 tabular-nums">
                {selectedIds.length} teklif seçildi
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBulkStatusChange(ProposalStatus.ACCEPTED)}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle size={14} />
                      Toplu Onayla
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkStatusChange(ProposalStatus.REJECTED)}
                      className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <XCircle size={14} />
                      Toplu Reddet
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    handleExportExcel(proposals.filter((p) => selectedIds.includes(p.id)))
                  }
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download size={14} />
                  Seçilenleri İndir
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        ids: [...selectedIds],
                        label: `Seçili ${selectedIds.length} teklif`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Seçilenleri Sil
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main Workspace Grid: Table (9 cols) + Single Activity Panel (3 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-9 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="pl-4 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAllOnPage}
                        aria-label="Tümünü seç"
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3">Teklif No</th>
                    <th className="px-4 py-3">Müşteri</th>
                    <th className="px-4 py-3">Tarih / Geçerlilik</th>
                    <th className="px-4 py-3 text-right">Tutar</th>
                    <th className="px-4 py-3">Durum</th>
                    <th className="px-4 py-3 text-right">İşlemler</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedProposals.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-14 text-center">
                        <FileBadge size={36} className="mx-auto text-slate-300 mb-3" />
                        <p className="text-sm font-semibold text-slate-700">
                          {hasActiveFilters
                            ? 'Filtrelere uygun teklif bulunamadı'
                            : 'Henüz teklif oluşturulmamış'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1 mb-4">
                          {hasActiveFilters
                            ? 'Arama kriterlerinizi veya tarih aralığınızı değiştirerek tekrar deneyebilirsiniz.'
                            : 'Müşterilerinize online onaylı ilk kurumsal fiyat teklifinizi saniyeler içinde hazırlayın.'}
                        </p>
                        {hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            Filtreleri Sıfırla
                          </button>
                        ) : (
                          canCreate && (
                            <button
                              type="button"
                              onClick={openCreateModal}
                              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus size={14} />
                              İlk Teklifi Oluştur
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ) : (
                    paginatedProposals.map((proposal) => {
                      const validity = getValidityInfo(proposal);
                      const propCur = normalizeCurrencyCode(proposal.currency);
                      const propRate = propCur === 'TRY' ? 1 : Number(proposal.exchangeRate) || 1;
                      const isSelected = selectedIds.includes(proposal.id);
                      const customer = customers.find((c) => c.id === proposal.customerId);

                      return (
                        <tr
                          key={proposal.id}
                          onClick={() => {
                            setSelectedProposal(proposal);
                            setIsDetailsModalOpen(true);
                          }}
                          className={`hover:bg-slate-50/90 transition-colors cursor-pointer ${
                            isSelected ? 'bg-emerald-50/40' : ''
                          }`}
                        >
                          <td
                            className="pl-4 pr-2 py-3.5 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRowSelect(proposal.id)}
                              aria-label={`${proposal.id} seç`}
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 mt-1 cursor-pointer"
                            />
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {proposal.id}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {(proposal.items || []).length} kalem
                              {propCur !== 'TRY' && ` · ${propCur}`}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-slate-900 max-w-[240px] truncate" title={proposal.customerName}>
                              {proposal.customerName}
                            </div>
                            {(customer?.phone || customer?.city) && (
                              <div className="text-xs text-slate-500 mt-0.5 truncate max-w-[240px]">
                                {[customer?.phone, customer?.city].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-top tabular-nums">
                            <div className="text-xs font-medium text-slate-800">
                              {formatDateTr(proposal.date)}
                            </div>
                            <div
                              className={`text-xs mt-0.5 flex items-center gap-1 ${
                                validity.tone === 'danger'
                                  ? 'text-red-600 font-medium'
                                  : validity.tone === 'warning'
                                    ? 'text-amber-600 font-medium'
                                    : 'text-slate-500'
                              }`}
                            >
                              {validity.tone === 'danger' && <AlertTriangle size={12} />}
                              <span>
                                {formatDateTr(proposal.validUntil)}
                                {proposal.status === ProposalStatus.PENDING && validity.daysLeft !== null
                                  ? ` · ${validity.label}`
                                  : ''}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top text-right tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {formatMoney(proposal.total, propCur)}
                            </div>
                            {propCur !== 'TRY' && (
                              <div className="text-xs text-slate-500 mt-0.5">
                                ≈ {formatMoney((Number(proposal.total) || 0) * propRate, 'TRY')}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                proposal.status === ProposalStatus.ACCEPTED
                                  ? 'text-emerald-700'
                                  : proposal.status === ProposalStatus.REJECTED
                                    ? 'text-red-600'
                                    : validity.isExpired
                                      ? 'text-red-600'
                                      : 'text-amber-700'
                              }`}
                            >
                              {proposal.status === ProposalStatus.ACCEPTED ? (
                                <CheckCircle size={14} />
                              ) : proposal.status === ProposalStatus.REJECTED ? (
                                <XCircle size={14} />
                              ) : validity.isExpired ? (
                                <AlertTriangle size={14} />
                              ) : (
                                <Clock size={14} />
                              )}
                              <span>{validity.isExpired ? 'Süresi Doldu' : proposal.status}</span>
                            </div>
                            {Boolean(proposal.isConvertedToOrder) && (
                              <div className="text-[11px] text-blue-600 font-medium mt-0.5">
                                Siparişe dönüştü
                              </div>
                            )}
                          </td>

                          <td
                            className="px-4 py-3.5 align-top text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleCopyApprovalLink(proposal)}
                                className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title="Online Onay Linkini Kopyala"
                              >
                                {copiedId === proposal.id ? <Check size={16} className="text-emerald-600" /> : <Link2 size={16} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => openProposalWhatsApp(proposal)}
                                className="p-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title="WhatsApp ile Gönder"
                              >
                                <MessageCircle size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPaytrProposalModal(proposal)}
                                className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                title="PayTR Ödeme / Link Gönder"
                              >
                                <CreditCard size={16} />
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditOrCopyModal(proposal, 'edit')}
                                  className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                  title="Teklifi Düzenle"
                                >
                                  <Edit3 size={16} />
                                </button>
                              )}
                              {canCreate && (
                                <button
                                  type="button"
                                  onClick={() => openEditOrCopyModal(proposal, 'copy')}
                                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                  title="Teklifi Kopyala / Revize Et"
                                >
                                  <Copy size={16} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      ids: [proposal.id],
                                      label: `${proposal.id} (${proposal.customerName})`,
                                    })
                                  }
                                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                  title="Teklifi Sil"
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

            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              itemsPerPage={itemsPerPage}
              onItemsPerPageChange={setItemsPerPage}
              totalItems={filteredProposals.length}
            />
          </div>

          {/* Single Clean Activity Sidebar */}
          <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden xl:sticky xl:top-6">
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Clock size={15} className="text-slate-500" />
                Son Hareketler
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">{recentActivity.length} kayıt</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[calc(100vh-220px)] overflow-y-auto">
              {recentActivity.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Henüz teklif hareketi bulunmuyor.
                </div>
              ) : (
                recentActivity.map((p) => {
                  const isAccepted = p.status === ProposalStatus.ACCEPTED;
                  const isRejected = p.status === ProposalStatus.REJECTED;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedProposal(p);
                        setIsDetailsModalOpen(true);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer block"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate" title={p.customerName}>
                          {p.customerName}
                        </span>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            isAccepted
                              ? 'text-emerald-600'
                              : isRejected
                                ? 'text-red-600'
                                : 'text-amber-600'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5">
                        <span className="font-mono text-[11px]">{p.id}</span>
                        <span>·</span>
                        <span>{formatDateTr(p.updatedAt || p.date)}</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800 mt-1 tabular-nums flex items-center justify-between">
                        <span>{formatMoney(p.total, p.currency)}</span>
                        {p.isConvertedToOrder && (
                          <span className="text-[11px] font-medium text-blue-600">Sipariş</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 no-print"
          onClick={() => setDeleteConfirm(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-red-50 text-red-600 rounded-lg shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Teklif Silme Onayı</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    <strong>{deleteConfirm.label}</strong> kaydını kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz.
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Kalıcı Olarak Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proposal Details Modal */}
      {isDetailsModalOpen && selectedProposal && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 no-print"
          onClick={() => setIsDetailsModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="font-bold text-lg text-slate-900 font-mono">
                    {selectedProposal.id}
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      selectedProposal.status === ProposalStatus.ACCEPTED
                        ? 'text-emerald-700'
                        : selectedProposal.status === ProposalStatus.REJECTED
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    · {selectedProposal.status}
                  </span>
                  {selectedProposal.isConvertedToOrder && (
                    <span className="text-xs font-semibold text-blue-600">
                      · Siparişe Dönüştü
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{selectedProposal.customerName}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canEdit && selectedProposal.status === ProposalStatus.PENDING && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedProposal, ProposalStatus.ACCEPTED)}
                      className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle size={15} /> Onayla
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedProposal, ProposalStatus.REJECTED)}
                      className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle size={15} /> Reddet
                    </button>
                  </>
                )}

                {canEdit && selectedProposal.status === ProposalStatus.REJECTED && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(selectedProposal, ProposalStatus.PENDING)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={14} /> Beklemeye Al
                  </button>
                )}

                {canEdit &&
                  selectedProposal.status === ProposalStatus.ACCEPTED &&
                  !selectedProposal.isConvertedToOrder && (
                    <button
                      type="button"
                      onClick={() => convertToOrder(selectedProposal)}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRight size={15} /> Siparişe Çevir
                    </button>
                  )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditOrCopyModal(selectedProposal, 'edit')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 size={14} /> Düzenle
                  </button>
                )}

                {canCreate && (
                  <button
                    type="button"
                    onClick={() => openEditOrCopyModal(selectedProposal, 'copy')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={14} /> Kopyala
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  aria-label="Kapat"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-6">
              {/* Online Approval Share Strip */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700">Çevrimiçi Müşteri Onay Bağlantısı</p>
                  <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                    {getApprovalUrl(selectedProposal.id)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={isDispatchingChannels}
                    onClick={() =>
                      dispatchProposalNotifications(selectedProposal, {
                        sendEmail: true,
                        sendSms: true,
                        sendWhatsApp: true,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    title="Müşteriye E-posta, SMS ve WhatsApp ile aynı anda gönder"
                  >
                    <Send size={13} />
                    {isDispatchingChannels ? 'Gönderiliyor...' : 'Mail + SMS + WA Gönder'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyApprovalLink(selectedProposal)}
                    className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedId === selectedProposal.id ? <Check size={14} /> : <Link2 size={14} />}
                    {copiedId === selectedProposal.id ? 'Kopyalandı' : 'Onay Linkini Kopyala'}
                  </button>
                </div>
              </div>

              {/* Customer & Proposal Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-5 border-b border-slate-100">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">Müşteri Bilgileri</h4>
                  <p className="text-sm font-semibold text-slate-900">{selectedProposal.customerName}</p>
                  {selectedProposalCustomer && (
                    <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                      {(selectedProposalCustomer.taxOffice || selectedProposalCustomer.taxNumber) && (
                        <p>
                          {[
                            selectedProposalCustomer.taxOffice,
                            selectedProposalCustomer.taxNumber
                              ? `VKN/TC: ${selectedProposalCustomer.taxNumber}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {(selectedProposalCustomer.phone || selectedProposalCustomer.email) && (
                        <p>
                          {[selectedProposalCustomer.phone, selectedProposalCustomer.email]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {selectedProposalCustomer.address && (
                        <p className="text-slate-500">{selectedProposalCustomer.address}</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-sm">
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">Teklif Bilgileri</h4>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Teklif Tarihi</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {formatDateTr(selectedProposal.date)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Geçerlilik Tarihi</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {formatDateTr(selectedProposal.validUntil)}
                      {selectedProposal.status === ProposalStatus.PENDING &&
                        ` (${getValidityInfo(selectedProposal).label})`}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Para Birimi</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {normalizeCurrencyCode(selectedProposal.currency)}
                      {normalizeCurrencyCode(selectedProposal.currency) !== 'TRY' &&
                        ` (Kur: ${Number(selectedProposal.exchangeRate || 1).toFixed(4)} ₺)`}
                    </span>
                  </div>
                  {selectedProposal.convertedOrderId && (
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Bağlı Sipariş No</span>
                      <span className="font-mono font-medium text-blue-600">
                        {selectedProposal.convertedOrderId}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">Ürün / Hizmet Kalemleri</h4>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Ürün / Hizmet</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Birim Fiyat</th>
                        <th className="px-4 py-2.5 font-semibold text-right">İndirim</th>
                        <th className="px-4 py-2.5 font-semibold text-right">KDV</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Miktar</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Toplam</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {(selectedProposal.items || []).map((item, idx) => {
                        const netLine = item.price * item.quantity * (1 - (item.discountRate || 0) / 100);
                        const taxLine = netLine * ((item.taxRate ?? 20) / 100);
                        return (
                          <tr key={idx}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{item.productName}</td>
                            <td className="px-4 py-2.5 text-right text-slate-700">
                              {formatMoney(item.price, selectedProposal.currency)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-red-600">
                              {item.discountRate > 0 ? `%${item.discountRate}` : '-'}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-500">
                              %{item.taxRate ?? 20}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-700">
                              {item.quantity} {item.unit || 'Adet'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                              {formatMoney(netLine + taxLine, selectedProposal.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Terms & Totals */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7 space-y-3">
                  {(selectedProposal.paymentTerms || selectedProposal.deliveryTerms) && (
                    <div className="space-y-1.5 text-xs text-slate-600">
                      {selectedProposal.paymentTerms && (
                        <p>
                          <strong className="text-slate-800">Ödeme Koşulu:</strong> {selectedProposal.paymentTerms}
                        </p>
                      )}
                      {selectedProposal.deliveryTerms && (
                        <p>
                          <strong className="text-slate-800">Teslimat Koşulu:</strong> {selectedProposal.deliveryTerms}
                        </p>
                      )}
                    </div>
                  )}
                  {selectedProposal.notes && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 mb-1">Teklif Notları</h4>
                      <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-line">
                        {selectedProposal.notes}
                      </p>
                    </div>
                  )}
                </div>

                <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-sm tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Ara Toplam</span>
                    <span>{formatMoney(selectedProposal.subTotal, selectedProposal.currency)}</span>
                  </div>
                  {Number(selectedProposal.discountTotal || 0) > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>İndirim Toplamı</span>
                      <span>- {formatMoney(selectedProposal.discountTotal, selectedProposal.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>KDV Toplamı</span>
                    <span>+ {formatMoney(selectedProposal.taxTotal, selectedProposal.currency)}</span>
                  </div>
                  <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between font-bold text-base text-emerald-700">
                    <span>Genel Toplam</span>
                    <span>{formatMoney(selectedProposal.total, selectedProposal.currency)}</span>
                  </div>
                  {normalizeCurrencyCode(selectedProposal.currency) !== 'TRY' && (
                    <div className="flex justify-between text-xs text-slate-500 pt-1">
                      <span>TL Karşılığı (Kur: {Number(selectedProposal.exchangeRate || 1).toFixed(4)})</span>
                      <span className="font-medium text-slate-700">
                        {formatMoney(
                          (Number(selectedProposal.total) || 0) * Number(selectedProposal.exchangeRate || 1),
                          'TRY'
                        )}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Internal Follow-Up Notes (staff only, never printed) */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-2.5">
                  <StickyNote size={14} className="text-slate-500" />
                  İç Takip Notları (Müşteriye Gösterilmez)
                </h4>
                <div className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={newInternalNote}
                    onChange={(e) => setNewInternalNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInternalNote();
                      }
                    }}
                    placeholder="Görüşme notu, revize talebi veya hatırlatma ekleyin..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddInternalNote}
                    disabled={!newInternalNote.trim()}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Not Ekle
                  </button>
                </div>
                {selectedProposalNotes.length > 0 && (
                  <div className="space-y-2 max-h-36 overflow-y-auto">
                    {selectedProposalNotes.map((n) => (
                      <div key={n.id} className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                          <span className="font-medium text-slate-700">{n.author || 'Ekip'}</span>
                          <span className="tabular-nums">
                            {new Date(n.date).toLocaleString('tr-TR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-slate-700">{n.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        ids: [selectedProposal.id],
                        label: `${selectedProposal.id} (${selectedProposal.customerName})`,
                      })
                    }
                    className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={15} /> Sil
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaytrProposalModal(selectedProposal)}
                  className="px-3.5 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <CreditCard size={15} /> PayTR Tahsilat / Link
                </button>
                <button
                  type="button"
                  onClick={() => openProposalWhatsApp(selectedProposal)}
                  className="px-3.5 py-2 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <MessageCircle size={15} /> WhatsApp
                </button>
                <button
                  type="button"
                  disabled={isDispatchingChannels}
                  onClick={() =>
                    dispatchProposalNotifications(selectedProposal, {
                      sendEmail: false,
                      sendSms: true,
                      sendWhatsApp: false,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare size={15} /> SMS Gönder
                </button>
                <button
                  type="button"
                  disabled={isDispatchingChannels}
                  onClick={() =>
                    dispatchProposalNotifications(selectedProposal, {
                      sendEmail: true,
                      sendSms: false,
                      sendWhatsApp: false,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Mail size={15} /> E-posta Gönder
                </button>
                <button
                  type="button"
                  onClick={() => triggerPrint('80mm')}
                  className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Printer size={15} /> 80mm Fiş
                </button>
                <button
                  type="button"
                  onClick={() => triggerPrint('A4')}
                  className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Printer size={15} /> A4 Yazdır
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit / Copy Proposal Modal */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 no-print"
          onClick={() => setIsEditorOpen(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <FileBadge size={20} className="text-emerald-600" />
                {editingProposalId ? `Teklifi Düzenle — ${editingProposalId}` : 'Yeni Teklif Oluştur'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Kapat"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {/* Row 1: Customer + Dates + Currency */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Searchable Customer Picker */}
                <div className="lg:col-span-6 space-y-3">
                  <div className="relative">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Cari / Müşteri Seçimi
                    </label>
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={customerSearch}
                        onFocus={() => setIsCustomerDropdownOpen(true)}
                        onChange={(e) => {
                          setCustomerSearch(e.target.value);
                          setIsCustomerDropdownOpen(true);
                          if (!e.target.value.trim()) setSelectedCustomer(null);
                        }}
                        placeholder="Firma adı, yetkili, VKN/TCKN veya telefon ara..."
                        className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                      {selectedCustomer && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(null);
                            setCustomerSearch('');
                            setIsCustomerDropdownOpen(true);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>

                    {isCustomerDropdownOpen && (
                      <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {filteredCustomersForPicker.length === 0 ? (
                          <div className="p-3 text-xs text-slate-500 text-center">
                            Eşleşen aktif cari bulunamadı.
                          </div>
                        ) : (
                          filteredCustomersForPicker.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setSelectedCustomer(c);
                                setCustomerSearch(c.companyName || c.name);
                                setNotifyEmail(c.email || '');
                                setNotifyPhone(c.phone || '');
                                setIsCustomerDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 hover:bg-emerald-50 transition-colors cursor-pointer ${
                                selectedCustomer?.id === c.id ? 'bg-emerald-50' : ''
                              }`}
                            >
                              <div className="text-sm font-medium text-slate-900">
                                {c.companyName || c.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                {[c.taxNumber && `VKN: ${c.taxNumber}`, c.phone, c.city]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {selectedCustomer && (
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {[
                          selectedCustomer.taxNumber && `VKN/TC: ${selectedCustomer.taxNumber}`,
                          selectedCustomer.phone,
                          selectedCustomer.city,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Cari seçildi'}
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        Bakiye: {formatMoney(Number(selectedCustomer.balance || 0), 'TRY')}
                      </span>
                    </div>
                  )}

                  {/* Payment & Delivery Terms */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ödeme Koşulu
                      </label>
                      <input
                        type="text"
                        list="proposal-payment-terms"
                        value={paymentTerms}
                        onChange={(e) => setPaymentTerms(e.target.value)}
                        placeholder="Ödeme şartı..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                      <datalist id="proposal-payment-terms">
                        {PAYMENT_TERM_PRESETS.map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Teslimat Koşulu
                      </label>
                      <input
                        type="text"
                        list="proposal-delivery-terms"
                        value={deliveryTerms}
                        onChange={(e) => setDeliveryTerms(e.target.value)}
                        placeholder="Teslimat süresi..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                      <datalist id="proposal-delivery-terms">
                        {DELIVERY_TERM_PRESETS.map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* Dates & Currency Controls */}
                <div className="lg:col-span-6 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Teklif Tarihi
                      </label>
                      <input
                        type="date"
                        value={proposalDate}
                        onChange={(e) => handleProposalDateChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Geçerlilik Tarihi
                      </label>
                      <input
                        type="date"
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Quick Validity Presets */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-slate-500 mr-1 inline-flex items-center gap-1">
                      <Calendar size={12} /> Geçerlilik:
                    </span>
                    {[7, 15, 30, 45].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => handleValidDaysChange(days)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          validDays === days
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {days} Gün
                      </button>
                    ))}
                  </div>

                  {/* Currency + TCMB Rate */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Para Birimi
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => handleCurrencyChange(e.target.value as ProposalCurrency)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      >
                        {CURRENCY_OPTIONS.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {currency !== 'TRY' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Döviz Kuru (1 {currency} = ₺)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            step="0.0001"
                            min="0.0001"
                            value={exchangeRate}
                            onChange={(e) => setExchangeRate(parseFloat(e.target.value) || 0)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleFetchTcmbRate(currency, false)}
                            disabled={isFetchingRate}
                            title="Güncel TCMB kurunu çek"
                            className="px-2.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg shrink-0 cursor-pointer"
                          >
                            <RefreshCw size={15} className={isFetchingRate ? 'animate-spin' : ''} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Row 2: Product / Custom Item Adder */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-800">Ürün / Hizmet Kalemi Ekle</h4>
                  <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setItemEntryMode('catalog')}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        itemEntryMode === 'catalog'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Stoktan Seç
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemEntryMode('custom')}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        itemEntryMode === 'custom'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Özel Kalem / Hizmet
                    </button>
                  </div>
                </div>

                {itemEntryMode === 'catalog' ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        placeholder="Ürün adı, stok kodu, marka veya barkod ile ara..."
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                    <div className="border border-slate-200 rounded-lg max-h-36 overflow-y-auto divide-y divide-slate-100">
                      {filteredProductsForPicker.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-slate-500 text-center">
                          Eşleşen aktif ürün bulunamadı.
                        </div>
                      ) : (
                        filteredProductsForPicker.map((p) => {
                          const active = selectedProductToAdd === String(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSelectCatalogProduct(p)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                active
                                  ? 'bg-emerald-50 text-emerald-900 font-semibold'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="truncate">
                                {p.code ? <span className="font-mono text-slate-500 mr-1.5">{p.code}</span> : null}
                                {p.name}
                              </span>
                              <span className="shrink-0 tabular-nums text-slate-500">
                                Stok: {p.stock ?? 0} {p.unit || 'Adet'} ·{' '}
                                <strong className="text-slate-800">{formatMoney(p.price || 0, 'TRY')}</strong>
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Hizmet / Özel Kalem Açıklaması
                      </label>
                      <input
                        type="text"
                        value={customItemName}
                        onChange={(e) => setCustomItemName(e.target.value)}
                        placeholder="Örn: Kurulum & Yerinde Devreye Alma Hizmeti"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Birim</label>
                      <input
                        type="text"
                        value={customItemUnit}
                        onChange={(e) => setCustomItemUnit(e.target.value)}
                        placeholder="Adet, Saat, Proje..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Birim Fiyat ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={unitPriceToAdd}
                      onChange={(e) => setUnitPriceToAdd(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Miktar</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={quantityToAdd}
                      onChange={(e) => setQuantityToAdd(parseFloat(e.target.value) || 1)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">İndirim (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={discountToAdd}
                      onChange={(e) => setDiscountToAdd(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">KDV (%)</label>
                    <select
                      value={taxToAdd}
                      onChange={(e) => setTaxToAdd(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    >
                      <option value={0}>%0</option>
                      <option value={1}>%1</option>
                      <option value={10}>%10</option>
                      <option value={20}>%20</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddItemToCart}
                    disabled={
                      itemEntryMode === 'catalog' ? !selectedProductToAdd : !customItemName.trim()
                    }
                    className="h-[38px] px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={16} /> Kalem Ekle
                  </button>
                </div>
              </div>

              {/* Row 3: Inline Editable Cart Table */}
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold min-w-[200px]">Ürün / Hizmet</th>
                      <th className="px-3 py-2.5 font-semibold w-32 text-right">Birim Fiyat</th>
                      <th className="px-3 py-2.5 font-semibold w-24 text-right">Miktar</th>
                      <th className="px-3 py-2.5 font-semibold w-24 text-right">İnd. %</th>
                      <th className="px-3 py-2.5 font-semibold w-24 text-right">KDV %</th>
                      <th className="px-3 py-2.5 font-semibold w-32 text-right">Satır Toplamı</th>
                      <th className="px-2 py-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {cartItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                          Teklife henüz ürün veya hizmet eklenmedi. Yukarıdan kalem seçerek başlayabilirsiniz.
                        </td>
                      </tr>
                    ) : (
                      cartItems.map((item, idx) => {
                        const netLine = item.price * item.quantity * (1 - (item.discountRate || 0) / 100);
                        const lineWithTax = netLine * (1 + (item.taxRate ?? 20) / 100);
                        return (
                          <tr key={`${item.productId}-${idx}`} className="bg-white">
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-900">{item.productName}</div>
                              <div className="text-[11px] text-slate-400">{item.unit || 'Adet'}</div>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.price}
                                onChange={(e) =>
                                  handleUpdateCartItem(idx, { price: Math.max(0, parseFloat(e.target.value) || 0) })
                                }
                                className="w-full px-2 py-1 text-right text-xs border border-slate-200 rounded-md focus:border-emerald-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={item.quantity}
                                onChange={(e) =>
                                  handleUpdateCartItem(idx, {
                                    quantity: Math.max(0.01, parseFloat(e.target.value) || 0.01),
                                  })
                                }
                                className="w-full px-2 py-1 text-right text-xs border border-slate-200 rounded-md focus:border-emerald-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={item.discountRate}
                                onChange={(e) =>
                                  handleUpdateCartItem(idx, {
                                    discountRate: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)),
                                  })
                                }
                                className="w-full px-2 py-1 text-right text-xs border border-slate-200 rounded-md focus:border-emerald-500 focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={item.taxRate ?? 20}
                                onChange={(e) =>
                                  handleUpdateCartItem(idx, { taxRate: Number(e.target.value) })
                                }
                                className="w-full px-1.5 py-1 text-right text-xs border border-slate-200 rounded-md bg-white focus:border-emerald-500 focus:outline-none"
                              >
                                <option value={0}>%0</option>
                                <option value={1}>%1</option>
                                <option value={10}>%10</option>
                                <option value={20}>%20</option>
                              </select>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">
                              {formatMoney(lineWithTax, currency)}
                            </td>
                            <td className="px-2 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveCartItem(idx)}
                                className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                title="Satırı Sil"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Row 4: Notes & Totals */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <div className="md:col-span-7">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Teklif Notları ve Özel Açıklamalar
                  </label>
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Garanti kapsamı, montaj bilgileri, banka IBAN veya özel şartlar..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-sm tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Ara Toplam</span>
                    <span>{formatMoney(editorTotals.subTotal, currency)}</span>
                  </div>
                  {editorTotals.discountTotal > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Toplam İndirim</span>
                      <span>- {formatMoney(editorTotals.discountTotal, currency)}</span>
                    </div>
                  )}
                  {Object.entries(editorTotals.taxBreakdown).map(([rate, entry]: [string, any]) => (
                    <div key={rate} className="flex justify-between text-xs text-slate-500">
                      <span>KDV (%{rate})</span>
                      <span>+ {formatMoney(entry.tax, currency)}</span>
                    </div>
                  ))}
                  <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between font-bold text-base text-emerald-700">
                    <span>Genel Toplam</span>
                    <span>{formatMoney(editorTotals.total, currency)}</span>
                  </div>
                  {currency !== 'TRY' && exchangeRate > 0 && (
                    <div className="flex justify-between text-xs text-slate-500 pt-1">
                      <span>TL Karşılığı</span>
                      <span className="font-semibold text-slate-800">
                        {formatMoney(editorTotals.total * exchangeRate, 'TRY')}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 5: Auto-send via Mail / SMS / WhatsApp upon creation */}
              {!editingProposalId && (
                <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Send size={15} className="text-emerald-600" />
                      <h4 className="text-xs font-semibold text-slate-800">
                        Teklif Oluşunca Müşteriye Otomatik Gönder
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={sendEmailOnCreate}
                          onChange={(e) => setSendEmailOnCreate(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <Mail size={13} className="text-blue-600" />
                        <span>E-posta</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={sendSmsOnCreate}
                          onChange={(e) => setSendSmsOnCreate(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <MessageSquare size={13} className="text-amber-600" />
                        <span>SMS</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={sendWhatsAppOnCreate}
                          onChange={(e) => setSendWhatsAppOnCreate(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <MessageCircle size={13} className="text-emerald-600" />
                        <span>WhatsApp</span>
                      </label>
                    </div>
                  </div>

                  {(sendEmailOnCreate || sendSmsOnCreate || sendWhatsAppOnCreate) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Alıcı E-posta Adresi
                        </label>
                        <input
                          type="email"
                          value={notifyEmail}
                          onChange={(e) => setNotifyEmail(e.target.value)}
                          placeholder="ornek@firma.com"
                          disabled={!sendEmailOnCreate}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Alıcı Cep Telefonu (SMS &amp; WhatsApp)
                        </label>
                        <input
                          type="tel"
                          value={notifyPhone}
                          onChange={(e) => setNotifyPhone(e.target.value)}
                          placeholder="05XX XXX XX XX"
                          disabled={!sendSmsOnCreate && !sendWhatsAppOnCreate}
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleSaveProposal}
                disabled={!selectedCustomer || cartItems.length === 0 || isDispatchingChannels}
                className="px-5 py-2 text-sm font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed inline-flex items-center gap-2 cursor-pointer"
              >
                {!editingProposalId && (sendEmailOnCreate || sendSmsOnCreate || sendWhatsAppOnCreate) ? (
                  <Send size={15} />
                ) : (
                  <CheckCircle size={16} />
                )}
                {editingProposalId
                  ? 'Değişiklikleri Kaydet'
                  : sendEmailOnCreate || sendSmsOnCreate || sendWhatsAppOnCreate
                    ? 'Teklifi Kaydet ve Gönder'
                    : 'Teklifi Kaydet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 Print View */}
      {selectedProposal && printType === 'A4' && (
        <div className="print-only">
          <style>
            {`
              @media print {
                .print-only { color: #0f172a; font-family: system-ui, -apple-system, sans-serif; }
                .print-table { border-collapse: collapse; width: 100%; }
                .print-table th, .print-table td { border: 1px solid #cbd5e1; padding: 8px 10px; font-size: 12px; }
                .print-table th { background-color: #f8fafc; font-weight: 600; }
              }
            `}
          </style>
          <div className="bg-white text-slate-900 p-8 mx-auto max-w-[820px]">
            {/* Header */}
            <div
              className="flex items-start justify-between pb-5 mb-6 border-b-2"
              style={{ borderColor: store.settings?.invoiceTemplate_color || '#0f172a' }}
            >
              <div>
                {store.settings?.companyLogo && (
                  <img
                    src={store.settings.companyLogo}
                    alt="Firma Logosu"
                    referrerPolicy="no-referrer"
                    className="max-h-16 object-contain mb-2"
                  />
                )}
                <h1 className="text-xl font-bold text-slate-900">
                  {store.settings?.companyName || 'Firma Ünvanı'}
                </h1>
                {store.settings?.address && (
                  <p className="text-xs text-slate-600 mt-0.5 max-w-sm">{store.settings.address}</p>
                )}
                <p className="text-xs text-slate-600 mt-0.5">
                  {[
                    store.settings?.phone,
                    store.settings?.email,
                    store.settings?.taxOffice && store.settings?.taxNumber
                      ? `${store.settings.taxOffice} V.D. · VKN: ${store.settings.taxNumber}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="text-right">
                <h2
                  className="text-2xl font-bold tracking-tight"
                  style={{ color: store.settings?.invoiceTemplate_color || '#0f172a' }}
                >
                  FİYAT TEKLİFİ
                </h2>
                <p className="text-xs font-mono font-semibold text-slate-800 mt-1">
                  Teklif No: {selectedProposal.id}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tarih: {formatDateTr(selectedProposal.date)}
                </p>
                <p className="text-xs text-slate-600">
                  Geçerlilik: {formatDateTr(selectedProposal.validUntil)}
                </p>
              </div>
            </div>

            {/* Customer Info Box */}
            <div className="mb-6 p-4 border border-slate-200 rounded-lg bg-slate-50/50">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
                Sayın / Teklif Alan
              </p>
              <p className="text-sm font-bold text-slate-900">{selectedProposal.customerName}</p>
              {selectedProposalCustomer && (
                <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                  {selectedProposalCustomer.address && <p>{selectedProposalCustomer.address}</p>}
                  <p>
                    {[
                      selectedProposalCustomer.taxOffice &&
                        `${selectedProposalCustomer.taxOffice} V.D.`,
                      selectedProposalCustomer.taxNumber &&
                        `VKN/TC: ${selectedProposalCustomer.taxNumber}`,
                      selectedProposalCustomer.phone,
                      selectedProposalCustomer.email,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              )}
            </div>

            {/* Items Table */}
            <table className="print-table mb-6">
              <thead>
                <tr>
                  <th className="text-left w-8">#</th>
                  <th className="text-left">Ürün / Hizmet Açıklaması</th>
                  <th className="text-right">Miktar</th>
                  <th className="text-right">Birim Fiyat</th>
                  <th className="text-right">İnd. %</th>
                  <th className="text-right">KDV %</th>
                  <th className="text-right">Net Tutar</th>
                </tr>
              </thead>
              <tbody>
                {(selectedProposal.items || []).map((item, idx) => {
                  const netLine = item.price * item.quantity * (1 - (item.discountRate || 0) / 100);
                  return (
                    <tr key={idx}>
                      <td>{idx + 1}</td>
                      <td>{item.productName}</td>
                      <td className="text-right whitespace-nowrap">
                        {item.quantity} {item.unit || 'Adet'}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatMoney(item.price, selectedProposal.currency)}
                      </td>
                      <td className="text-right">
                        {item.discountRate > 0 ? `%${item.discountRate}` : '-'}
                      </td>
                      <td className="text-right">%{item.taxRate ?? 20}</td>
                      <td className="text-right whitespace-nowrap font-semibold">
                        {formatMoney(netLine, selectedProposal.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Summary */}
            <div className="flex justify-end mb-8">
              <div className="w-72 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Ara Toplam:</span>
                  <span>{formatMoney(selectedProposal.subTotal, selectedProposal.currency)}</span>
                </div>
                {Number(selectedProposal.discountTotal || 0) > 0 && (
                  <div className="flex justify-between text-red-700">
                    <span>İndirim Toplamı:</span>
                    <span>- {formatMoney(selectedProposal.discountTotal, selectedProposal.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-600">KDV Toplamı:</span>
                  <span>+ {formatMoney(selectedProposal.taxTotal, selectedProposal.currency)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-300 font-bold text-sm">
                  <span>GENEL TOPLAM:</span>
                  <span>{formatMoney(selectedProposal.total, selectedProposal.currency)}</span>
                </div>
                {normalizeCurrencyCode(selectedProposal.currency) !== 'TRY' && (
                  <div className="flex justify-between text-[11px] text-slate-600 pt-1">
                    <span>TL Karşılığı (Kur: {Number(selectedProposal.exchangeRate || 1).toFixed(4)}):</span>
                    <span>
                      {formatMoney(
                        (Number(selectedProposal.total) || 0) * Number(selectedProposal.exchangeRate || 1),
                        'TRY'
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Terms & Notes */}
            <div className="space-y-3 text-xs text-slate-700 mb-12">
              <div>
                <h3 className="font-bold text-slate-900 mb-1">Ödeme ve Teslimat Koşulları</h3>
                <p>
                  <strong>Ödeme:</strong> {selectedProposal.paymentTerms || 'Fatura tarihinden itibaren 30 gün vadeli.'}{' '}
                  <strong>Teslimat:</strong> {selectedProposal.deliveryTerms || 'Sipariş onayından itibaren 7-10 iş günü.'}{' '}
                  Teklif {formatDateTr(selectedProposal.validUntil)} tarihine kadar geçerlidir.
                </p>
              </div>
              {selectedProposal.notes && (
                <div>
                  <h3 className="font-bold text-slate-900 mb-1">Notlar</h3>
                  <p className="whitespace-pre-line">{selectedProposal.notes}</p>
                </div>
              )}
            </div>

            {/* Signatures */}
            <div className="grid grid-cols-2 gap-12 pt-6 text-center text-xs">
              <div>
                <p className="font-bold text-slate-900 mb-12">Teklif Veren Yetkili</p>
                <div className="border-t border-slate-400 pt-1 text-slate-600">
                  {store.settings?.authorized_person || store.settings?.companyName || 'Kaşe / İmza'}
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-900 mb-12">Teklif Alan Onay</p>
                <div className="border-t border-slate-400 pt-1 text-slate-600">
                  {selectedProposal.customerName} · Kaşe / İmza
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Modal */}
      <WhatsAppSendModal
        isOpen={Boolean(waProposalModal)}
        onClose={() => setWaProposalModal(null)}
        module="teklif"
        title="Teklif WhatsApp Business Gönderimi"
        recipientName={waProposalModal?.recipientName || ''}
        phone={waProposalModal?.phone || ''}
        entityId={waProposalModal?.entityId}
        initialMessage={waProposalModal?.message || ''}
      />

      {/* PayTR Modal */}
      {(() => {
        if (!paytrProposalModal) return null;
        const propCustomer = customers.find((c) => c.id === paytrProposalModal.customerId);
        const propCur = normalizeCurrencyCode(paytrProposalModal.currency);
        const propRate = propCur === 'TRY' ? 1 : Number(paytrProposalModal.exchangeRate) || 1;
        const tryTotal = roundCurrency2((Number(paytrProposalModal.total) || 0) * propRate);
        return (
          <PaytrPaymentModal
            isOpen={true}
            onClose={() => setPaytrProposalModal(null)}
            module="teklif"
            defaultTab="link"
            entityId={paytrProposalModal.id}
            customerId={paytrProposalModal.customerId}
            customerName={paytrProposalModal.customerName}
            customerEmail={propCustomer?.email || ''}
            customerPhone={propCustomer?.phone || ''}
            customerAddress={propCustomer?.address || ''}
            title={`Teklif Ödemesi #${paytrProposalModal.id}`}
            description={`${paytrProposalModal.customerName} - Teklif #${paytrProposalModal.id} tahsilatı`}
            amount={tryTotal}
            allowEditAmount={true}
            basket={(paytrProposalModal.items || []).map((item) => {
              const netUnit = Number(item.price || 0) * (1 - Number(item.discountRate || 0) / 100);
              const withTaxTry = netUnit * (1 + Number(item.taxRate ?? 20) / 100) * propRate;
              return {
                name: item.productName || 'Teklif Kalemi',
                price: Number(withTaxTry.toFixed(2)),
                quantity: Math.max(1, Number(item.quantity || 1)),
              };
            })}
            onPaymentSuccess={() => {
              const nowIso = new Date().toISOString();
              setProposals((prev: Proposal[]) =>
                prev.map((p) =>
                  p.id === paytrProposalModal.id
                    ? { ...p, status: ProposalStatus.ACCEPTED, updatedAt: nowIso }
                    : p
                )
              );
              if (selectedProposal?.id === paytrProposalModal.id) {
                setSelectedProposal({
                  ...selectedProposal,
                  status: ProposalStatus.ACCEPTED,
                  updatedAt: nowIso,
                });
              }
              if (refreshProposals) refreshProposals();
            }}
          />
        );
      })()}
    </>
  );
};
