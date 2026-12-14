import React, { useMemo, useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Users,
  Package,
  AlertCircle,
  Clock,
  Wrench,
  Send,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  Briefcase,
  UserCheck,
  Wallet,
  FileText,
  PlusCircle,
  X,
  CreditCard,
  Edit3,
  Calendar,
  Mic,
  MicOff,
  CheckCircle,
  Link2,
  ArrowUpRight,
  RotateCcw,
  FileBadge,
  BarChart3,
  ShieldCheck,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAppStore } from '../lib/store';
import { api } from '../lib/api';
import { Product, OrderStatus } from '../types';
import { parseEmailTemplate, defaultTemplates } from '../lib/emailUtils';
import { useSpeechRecognition } from '../lib/useSpeechRecognition';
import { fetchPaytrPayments, type PaytrPaymentItem } from '../lib/paytrClient';
import { PaytrPaymentModal } from '../components/PaytrPaymentModal';
import toast from 'react-hot-toast';

import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { SortableItem } from '../components/SortableItem';

type TimeRange = 'today' | '7d' | '30d' | 'year';

const DEFAULT_STATS_ORDER = [
  'stat_pendingOrders',
  'stat_pendingProposals',
  'stat_openServices',
  'stat_criticalStock',
  'stat_activeCustomers',
  'stat_activePersonnel',
  'stat_pendingLeaves',
  'stat_newJobApps',
];

const DEFAULT_CHARTS_ORDER = [
  'chart_revenueCashflow',
  'widget_actionCenter',
  'widget_topEntities',
  'widget_liveActivity',
  'chart_installments',
  'chart_calendar',
  'chart_serviceStatus',
];

const formatCurrency = (val: number) =>
  Number(val || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + ' ₺';

const formatCompactCurrency = (val: number) => {
  const num = Number(val || 0);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M ₺`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}B ₺`;
  return `${num.toFixed(0)} ₺`;
};

const toDateKey = (dateLike: string | Date | undefined): string => {
  if (!dateLike) return '';
  if (typeof dateLike === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(dateLike)) return dateLike.slice(0, 10);
  }
  const d = new Date(dateLike);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

export const Dashboard: React.FC<{ setActivePage?: (page: string) => void }> = ({ setActivePage }) => {
  const {
    customers,
    transactions,
    serviceTickets,
    settings,
    setServiceTickets,
    cashTransactions,
    bankAccounts,
    personnel,
    jobApplications,
    orders,
    eInvoices,
    proposals,
    reminderNotes,
    setReminderNotes,
    payrollApprovals,
    notifications,
    setNotifications,
    users,
    products: storeProducts,
  } = useAppStore();

  const [fetchedProducts, setFetchedProducts] = useState<Product[]>([]);
  const products = storeProducts && storeProducts.length > 0 ? storeProducts : fetchedProducts;

  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const [actionCenterTab, setActionCenterTab] = useState<'stock' | 'pending' | 'paytr'>('stock');
  const [tenantInfo, setTenantInfo] = useState<any>(null);
  const [exchangeRates, setExchangeRates] = useState<import('../lib/currency').ExchangeRates | null>(null);
  const [paytrPayments, setPaytrPayments] = useState<PaytrPaymentItem[]>([]);
  const [paytrQuickModal, setPaytrQuickModal] = useState<{
    customerId?: string;
    customerName: string;
    customerEmail?: string;
    customerPhone?: string;
    amount: number;
  } | null>(null);

  const [isSendingMaintenanceReminders, setIsSendingMaintenanceReminders] = useState(false);
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [selectedNoteDate, setSelectedNoteDate] = useState<string>('');
  const [noteForm, setNoteForm] = useState({
    title: '',
    description: '',
    type: 'Genel' as import('../types').ReminderNoteType,
  });

  const [isEditMode, setIsEditMode] = useState(false);
  const [statsOrder, setStatsOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('esila_dashboard_stats_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_STATS_ORDER;
  });

  const [chartsOrder, setChartsOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('esila_dashboard_charts_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_CHARTS_ORDER;
  });

  const { isListening, supported, listen, stop } = useSpeechRecognition();
  const [activeSpeechField, setActiveSpeechField] = useState<string | null>(null);

  // Payroll notifications for Admin
  useEffect(() => {
    const currentUserId = localStorage.getItem('esila_user_id');
    const currentUser = users.find((u) => u.id === currentUserId);
    if (currentUser?.role !== 'Admin') return;

    const today = new Date();
    const currentDay = today.getDate();
    const currentMonth = today.toISOString().substring(0, 7);

    const prevDate = new Date();
    prevDate.setMonth(prevDate.getMonth() - 1);
    const prevMonth = prevDate.toISOString().substring(0, 7);

    const checkAndNotify = (month: string, message: string, idSuffix: string) => {
      const isApproved = payrollApprovals?.some((a) => a.month === month && a.status === 'Onaylandı');
      if (!isApproved) {
        const notifId = `payroll-rem-${month}-${idSuffix}`;
        const exists = notifications?.some((n) => n.id === notifId);
        if (!exists && currentUserId) {
          setNotifications((prev) => [
            ...(prev || []),
            {
              id: notifId,
              userId: currentUserId,
              title: 'Maaş Bordrosu Onayı',
              message,
              isRead: false,
              createdAt: new Date().toISOString(),
              type: 'warning',
              link: '/personel',
            },
          ]);
        }
      }
    };

    if (currentDay >= 20) {
      checkAndNotify(
        currentMonth,
        `${currentMonth} dönemi maaş ödeme günleri yaklaşıyor. Lütfen bordroları kontrol edip onaylayın.`,
        'upcoming'
      );
    }
    if (currentDay <= 15) {
      checkAndNotify(
        prevMonth,
        `${prevMonth} dönemine ait maaş bordroları henüz onaylanmadı! Lütfen onay işlemini tamamlayın.`,
        'overdue'
      );
    }
  }, [payrollApprovals, notifications, setNotifications, users]);

  // Initial fetches: exchange rates, products fallback, tenant info, PayTR payments
  useEffect(() => {
    import('../lib/currency')
      .then((module) => module.fetchExchangeRates().then((rates) => setExchangeRates(rates)))
      .catch(() => {});

    if (!storeProducts || storeProducts.length === 0) {
      api
        .getProducts()
        .then((p) => setFetchedProducts(p || []))
        .catch(() => {});
    }

    fetch('/api/tenant-info', {
      headers: { 'x-tenant-id': localStorage.getItem('esila_tenant_id') || '' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setTenantInfo(data);
      })
      .catch(() => {});

    fetchPaytrPayments({ limit: 30 })
      .then((res) => {
        const list = Array.isArray(res) ? res : Array.isArray(res?.payments) ? res.payments : [];
        setPaytrPayments(list);
      })
      .catch(() => {});
  }, []);

  const startListening = (field: string, updateFn: (text: string) => void) => {
    if (isListening && activeSpeechField === field) {
      stop();
      setActiveSpeechField(null);
    } else {
      if (isListening) stop();
      setActiveSpeechField(field);
      listen((text) => updateFn(text));
    }
  };

  const handleOpenNoteModal = (dateStr: string) => {
    setSelectedNoteDate(dateStr);
    setNoteForm({ title: '', description: '', type: 'Genel' });
    setShowNoteModal(true);
  };

  const handleSaveNote = () => {
    if (!noteForm.title.trim()) {
      toast.error('Lütfen bir başlık girin.');
      return;
    }
    const newNote = {
      id: `NOTE-${Date.now()}`,
      title: noteForm.title.trim(),
      description: noteForm.description.trim(),
      type: noteForm.type,
      date: selectedNoteDate,
      isCompleted: false,
    };
    setReminderNotes([...(reminderNotes || []), newNote]);
    setShowNoteModal(false);
    toast.success('Hatırlatma notu eklendi.');
  };

  const deleteNote = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setReminderNotes((reminderNotes || []).filter((n) => n.id !== id));
    toast.success('Hatırlatma notu silindi.');
  };

  const handleResetLayout = () => {
    setStatsOrder(DEFAULT_STATS_ORDER);
    setChartsOrder(DEFAULT_CHARTS_ORDER);
    localStorage.removeItem('esila_dashboard_stats_v2');
    localStorage.removeItem('esila_dashboard_charts_v2');
    toast.success('Panel yerleşimi varsayılana döndürüldü.');
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEndStats = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setStatsOrder((items) => {
        const next = arrayMove(items, items.indexOf(String(active.id)), items.indexOf(String(over.id)));
        localStorage.setItem('esila_dashboard_stats_v2', JSON.stringify(next));
        return next;
      });
    }
  };

  const handleDragEndCharts = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setChartsOrder((items) => {
        const next = arrayMove(items, items.indexOf(String(active.id)), items.indexOf(String(over.id)));
        localStorage.setItem('esila_dashboard_charts_v2', JSON.stringify(next));
        return next;
      });
    }
  };

  // Date window calculation for selected TimeRange
  const rangeBounds = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    let prevStart = new Date(start);
    let prevEnd = new Date(start.getTime() - 1);

    if (timeRange === 'today') {
      prevStart = new Date(start);
      prevStart.setDate(prevStart.getDate() - 1);
      prevEnd = new Date(start.getTime() - 1);
    } else if (timeRange === '7d') {
      start.setDate(start.getDate() - 6);
      prevStart = new Date(start);
      prevStart.setDate(prevStart.getDate() - 7);
      prevEnd = new Date(start.getTime() - 1);
    } else if (timeRange === '30d') {
      start.setDate(start.getDate() - 29);
      prevStart = new Date(start);
      prevStart.setDate(prevStart.getDate() - 30);
      prevEnd = new Date(start.getTime() - 1);
    } else {
      start.setMonth(0, 1);
      prevStart = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0);
      prevEnd = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59, 999);
    }

    return { start, end, prevStart, prevEnd };
  }, [timeRange]);

  const isInRange = (dateLike: string | undefined, from: Date, to: Date) => {
    if (!dateLike) return false;
    const d = new Date(dateLike);
    if (isNaN(d.getTime())) return false;
    return d.getTime() >= from.getTime() && d.getTime() <= to.getTime();
  };

  // Accurate Executive Financial KPIs
  const executiveMetrics = useMemo(() => {
    const { start, end, prevStart, prevEnd } = rangeBounds;

    const calcSalesInWindow = (from: Date, to: Date) => {
      // Primary: Orders (covers Hızlı Satış + Siparişler)
      const orderSum = (orders || [])
        .filter((o) => o.status !== OrderStatus.CANCELLED && isInRange(o.date, from, to))
        .reduce((s, o) => s + Number(o.total || (o as any).totalAmount || 0), 0);

      // Fallback if tenant tracks sales only in customer transactions (type === 'Satış')
      const txSalesSum = (transactions || [])
        .filter((t) => t.type === 'Satış' && isInRange(t.date, from, to))
        .reduce((s, t) => s + Number(t.amount || 0), 0);

      // E-Invoices (giden) if orders are empty
      const invSum = (eInvoices || [])
        .filter((inv: any) => inv.direction !== 'incoming' && isInRange(inv.date || inv.issueDate, from, to))
        .reduce((s, inv: any) => s + Number(inv.total || inv.totalAmount || 0), 0);

      return Math.max(orderSum, txSalesSum, invSum);
    };

    const currentSales = calcSalesInWindow(start, end);
    const prevSales = calcSalesInWindow(prevStart, prevEnd);
    const salesChangePct =
      prevSales > 0 ? ((currentSales - prevSales) / prevSales) * 100 : currentSales > 0 ? 100 : 0;

    const currentCashIn = (cashTransactions || [])
      .filter((c) => c.type === 'Gelir' && isInRange(c.date, start, end))
      .reduce((s, c) => s + Number(c.amount || 0), 0);

    const currentCashOut = (cashTransactions || [])
      .filter((c) => c.type === 'Gider' && isInRange(c.date, start, end))
      .reduce((s, c) => s + Number(c.amount || 0), 0);

    const netCashFlow = currentCashIn - currentCashOut;

    const totalCashBalance = (cashTransactions || []).reduce(
      (sum, c) => sum + (c.type === 'Gelir' ? Number(c.amount || 0) : -Number(c.amount || 0)),
      0
    );
    const totalBankBalance = (bankAccounts || []).reduce(
      (sum, b: any) => sum + Number(b.balance || 0),
      0
    );

    const totalReceivables = (customers || [])
      .filter((c) => Number(c.balance || 0) > 0)
      .reduce((s, c) => s + Number(c.balance || 0), 0);
    const totalPayables = (customers || [])
      .filter((c) => Number(c.balance || 0) < 0)
      .reduce((s, c) => s + Math.abs(Number(c.balance || 0)), 0);

    const safePaytr = Array.isArray(paytrPayments) ? paytrPayments : [];
    const paytrPaidSum = safePaytr
      .filter((p) => p.status === 'success' && isInRange(p.paidAt || p.createdAt, start, end))
      .reduce((s, p) => s + Number(p.paidAmount || p.amount || 0), 0);
    const paytrPaidAllTime = safePaytr
      .filter((p) => p.status === 'success')
      .reduce((s, p) => s + Number(p.paidAmount || p.amount || 0), 0);
    const paytrPendingCount = safePaytr.filter((p) => p.status === 'pending').length;

    return {
      currentSales,
      prevSales,
      salesChangePct,
      currentCashIn,
      currentCashOut,
      netCashFlow,
      totalLiquidity: totalCashBalance + totalBankBalance,
      totalReceivables,
      totalPayables,
      paytrPaidSum,
      paytrPaidAllTime,
      paytrPendingCount,
    };
  }, [rangeBounds, orders, transactions, eInvoices, cashTransactions, bankAccounts, customers, paytrPayments]);

  // Operational Counters
  const operationalStats = useMemo(() => {
    const activeCustomers = (customers || []).length;
    const criticalStockProducts = (products || [])
      .filter((p) => Number(p.stock) < 10)
      .sort((a, b) => Number(a.stock) - Number(b.stock));
    const pendingOrders = (orders || []).filter((o) => o.status === OrderStatus.PENDING);
    const pendingProposals = (proposals || []).filter((p) => p.status === 'Bekliyor');
    const openServices = (serviceTickets || []).filter(
      (t) => t.status === 'Bekliyor' || t.status === 'İşlemde'
    );
    const activePersonnel = (personnel || []).filter(
      (p) => !p.employmentStatus || p.employmentStatus === 'Aktif'
    ).length;
    const newJobApps = (jobApplications || []).filter((j) => j.status === 'Yeni').length;
    const pendingLeaves = (personnel || []).reduce(
      (sum, p) => sum + (p.leaveRecords?.filter((l) => l.status === 'Bekliyor').length || 0),
      0
    );

    return {
      activeCustomers,
      criticalStockCount: criticalStockProducts.length,
      criticalStockProducts,
      pendingOrdersCount: pendingOrders.length,
      pendingOrdersTotal: pendingOrders.reduce((s, o) => s + Number(o.total || 0), 0),
      pendingProposalsCount: pendingProposals.length,
      pendingProposalsTotal: pendingProposals.reduce((s, p) => s + Number(p.total || 0), 0),
      openServicesCount: openServices.length,
      activePersonnel,
      newJobApps,
      pendingLeaves,
    };
  }, [customers, products, orders, proposals, serviceTickets, personnel, jobApplications]);

  // Dynamic Revenue vs Cashflow Chart Series
  const revenueSeries = useMemo(() => {
    const dayNames = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    const monthNames = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

    if (timeRange === 'year') {
      const year = new Date().getFullYear();
      return monthNames.map((label, mIdx) => {
        const prefix = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
        const satis = (orders || [])
          .filter((o) => o.status !== OrderStatus.CANCELLED && toDateKey(o.date).startsWith(prefix))
          .reduce((s, o) => s + Number(o.total || 0), 0);
        const gelir = (cashTransactions || [])
          .filter((c) => c.type === 'Gelir' && toDateKey(c.date).startsWith(prefix))
          .reduce((s, c) => s + Number(c.amount || 0), 0);
        const gider = (cashTransactions || [])
          .filter((c) => c.type === 'Gider' && toDateKey(c.date).startsWith(prefix))
          .reduce((s, c) => s + Number(c.amount || 0), 0);
        return { name: label, satis, gelir, gider };
      });
    }

    const totalDays = timeRange === 'today' ? 1 : timeRange === '7d' ? 7 : 14;
    const points = [];
    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = toDateKey(d);
      const label =
        timeRange === '7d'
          ? dayNames[d.getDay()]
          : `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;

      const orderSales = (orders || [])
        .filter((o) => o.status !== OrderStatus.CANCELLED && toDateKey(o.date) === key)
        .reduce((s, o) => s + Number(o.total || 0), 0);
      const txSales = (transactions || [])
        .filter((t) => t.type === 'Satış' && toDateKey(t.date) === key)
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const satis = Math.max(orderSales, txSales);

      const gelir = (cashTransactions || [])
        .filter((c) => c.type === 'Gelir' && toDateKey(c.date) === key)
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const gider = (cashTransactions || [])
        .filter((c) => c.type === 'Gider' && toDateKey(c.date) === key)
        .reduce((s, c) => s + Number(c.amount || 0), 0);

      points.push({ name: label, satis, gelir, gider });
    }
    return points;
  }, [timeRange, orders, transactions, cashTransactions]);

  // Live Merged Activity Feed
  const liveActivities = useMemo(() => {
    const items: Array<{
      id: string;
      date: string;
      title: string;
      subtitle: string;
      amount?: number;
      tone: 'positive' | 'negative' | 'neutral';
      moduleLabel: string;
      targetPage: string;
    }> = [];

    (orders || []).slice(-10).forEach((o) => {
      items.push({
        id: `ord-${o.id}`,
        date: o.date || '',
        title: o.customerName || 'Müşteri Satışı',
        subtitle: `Sipariş #${String(o.id).slice(-8)} · ${o.status}`,
        amount: Number(o.total || 0),
        tone: 'positive',
        moduleLabel: 'Satış',
        targetPage: 'satislar',
      });
    });

    (cashTransactions || []).slice(-10).forEach((c) => {
      items.push({
        id: `cash-${c.id}`,
        date: c.date || '',
        title: c.description || c.category || 'Kasa İşlemi',
        subtitle: `${(c as any).paymentMethod || 'Kasa'} · ${c.category || c.type}`,
        amount: Number(c.amount || 0),
        tone: c.type === 'Gelir' ? 'positive' : 'negative',
        moduleLabel: 'Kasa',
        targetPage: 'kasa',
      });
    });

    (Array.isArray(paytrPayments) ? paytrPayments : []).slice(0, 6).forEach((p) => {
      items.push({
        id: `paytr-${p.id}`,
        date: p.paidAt || p.createdAt || '',
        title: p.customerName || p.title || 'PayTR İşlemi',
        subtitle: p.status === 'success' ? 'PayTR 3D Secure Onaylı' : 'Ödeme Linki Bekliyor',
        amount: Number(p.paidAmount || p.amount || 0),
        tone: p.status === 'success' ? 'positive' : 'neutral',
        moduleLabel: 'PayTR',
        targetPage: 'ayarlar',
      });
    });

    (serviceTickets || []).slice(-6).forEach((t) => {
      items.push({
        id: `srv-${t.id}`,
        date: t.dateCreated || '',
        title: `${t.customerName} — ${t.deviceType}`,
        subtitle: `Servis · ${t.status}`,
        amount: Number(t.totalCost || 0) > 0 ? Number(t.totalCost) : undefined,
        tone: 'neutral',
        moduleLabel: 'Servis',
        targetPage: 'ariza',
      });
    });

    return items
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
      .slice(0, 8);
  }, [orders, cashTransactions, paytrPayments, serviceTickets]);

  // Top Customers by Receivable Balance & Top Products by Sales/Value
  const topCustomers = useMemo(() => {
    return [...(customers || [])]
      .filter((c) => Number(c.balance || 0) > 0)
      .sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0))
      .slice(0, 5);
  }, [customers]);

  const topProducts = useMemo(() => {
    const soldMap: Record<string, { name: string; qty: number; revenue: number; stock: number }> = {};
    (orders || []).forEach((o) => {
      if (o.status === OrderStatus.CANCELLED) return;
      (o.items || []).forEach((it) => {
        const key = String(it.productId || it.productName);
        if (!soldMap[key]) {
          const prod = (products || []).find((p) => String(p.id) === String(it.productId));
          soldMap[key] = {
            name: it.productName || prod?.name || 'Ürün',
            qty: 0,
            revenue: 0,
            stock: prod ? Number(prod.stock) : 0,
          };
        }
        soldMap[key].qty += Number(it.quantity || 0);
        soldMap[key].revenue += Number(it.quantity || 0) * Number(it.price || 0);
      });
    });
    const list = Object.values(soldMap).sort((a, b) => b.revenue - a.revenue);
    if (list.length > 0) return list.slice(0, 5);
    return [...(products || [])]
      .sort((a, b) => Number(b.price || 0) * Number(b.stock || 0) - Number(a.price || 0) * Number(a.stock || 0))
      .slice(0, 5)
      .map((p) => ({
        name: p.name,
        qty: 0,
        revenue: Number(p.price || 0) * Number(p.stock || 0),
        stock: Number(p.stock || 0),
      }));
  }, [orders, products]);

  const serviceStatsData = useMemo(() => {
    let devamEden = 0;
    let tamamlanan = 0;
    let iptalEdilen = 0;
    (serviceTickets || []).forEach((ticket) => {
      if (ticket.status === 'Bekliyor' || ticket.status === 'İşlemde') devamEden++;
      else if (ticket.status === 'Tamamlandı') tamamlanan++;
      else if (ticket.status === 'İptal') iptalEdilen++;
    });
    return [
      { name: 'Devam Eden', value: devamEden, color: '#2563eb' },
      { name: 'Tamamlanan', value: tamamlanan, color: '#059669' },
      { name: 'İptal', value: iptalEdilen, color: '#dc2626' },
    ];
  }, [serviceTickets]);

  const installmentStats = useMemo(() => {
    let overdueCount = 0;
    let overdueTotal = 0;
    let upcomingCount = 0;
    let upcomingTotal = 0;
    let paidCount = 0;
    let paidTotal = 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const thirtyDaysFromNow = new Date(today);
    thirtyDaysFromNow.setDate(today.getDate() + 30);

    let week1 = 0;
    let week2 = 0;
    let week3 = 0;
    let week4 = 0;
    const todayNum = today.getTime();

    (customers || []).forEach((c) => {
      (c.installments || []).forEach((inst) => {
        const dueDate = new Date(inst.dueDate);
        dueDate.setHours(0, 0, 0, 0);
        if (inst.isPaid) {
          paidCount++;
          paidTotal += Number(inst.amount || 0);
        } else if (dueDate < today) {
          overdueCount++;
          overdueTotal += Number(inst.amount || 0);
        } else if (dueDate <= thirtyDaysFromNow) {
          upcomingCount++;
          upcomingTotal += Number(inst.amount || 0);
          const diffDays = Math.floor((dueDate.getTime() - todayNum) / (1000 * 60 * 60 * 24));
          if (diffDays <= 7) week1 += Number(inst.amount || 0);
          else if (diffDays <= 14) week2 += Number(inst.amount || 0);
          else if (diffDays <= 21) week3 += Number(inst.amount || 0);
          else week4 += Number(inst.amount || 0);
        }
      });
    });

    return {
      overdueCount,
      overdueTotal,
      upcomingCount,
      upcomingTotal,
      paidCount,
      paidTotal,
      cashFlowData: [
        { name: '1-7 Gün', Beklenen: week1 },
        { name: '8-14 Gün', Beklenen: week2 },
        { name: '15-21 Gün', Beklenen: week3 },
        { name: '22-30 Gün', Beklenen: week4 },
      ],
    };
  }, [customers]);

  const dueMaintenance = useMemo(() => {
    return (serviceTickets || []).filter((ticket) => {
      if (ticket.status === 'Tamamlandı' && ticket.nextMaintenanceDate && !ticket.maintenanceReminderSent) {
        return new Date(ticket.nextMaintenanceDate).getTime() <= Date.now();
      }
      return false;
    });
  }, [serviceTickets]);

  const handleSendMaintenanceReminders = async () => {
    if (dueMaintenance.length === 0) return;
    setIsSendingMaintenanceReminders(true);
    let successCount = 0;
    const updatedTickets = [...serviceTickets];
    const templateRaw = (settings as any).email_template_maintenance || defaultTemplates.maintenance_reminder;

    for (const ticket of dueMaintenance) {
      const customer = customers.find((c) => String(c.id) === String(ticket.customerId));
      if (!customer?.email) continue;
      const body = parseEmailTemplate(templateRaw, {
        MUSTERI_ADI: customer.companyName || customer.name || '',
        CIHAZ: ticket.deviceType,
        FIRMA_ADI: settings.companyName || '',
        TARIH: new Date(ticket.dateCompleted!).toLocaleDateString('tr-TR'),
      });
      try {
        const res = await fetch('/api/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: customer.email,
            subject: `Periyodik Bakım Hatırlatması - ${ticket.deviceType}`,
            html: body,
          }),
        });
        if (res.ok) {
          successCount++;
          const uIdx = updatedTickets.findIndex((t) => t.id === ticket.id);
          if (uIdx > -1) updatedTickets[uIdx] = { ...updatedTickets[uIdx], maintenanceReminderSent: true };
        }
      } catch {}
    }

    setServiceTickets(updatedTickets);
    setIsSendingMaintenanceReminders(false);
    toast.success(`${successCount} bakım hatırlatma e-postası gönderildi.`);
  };

  const renderStatCard = (id: string) => {
    const configs: Record<
      string,
      { label: string; value: number; hint: string; icon: React.ComponentType<any>; page: string; alert?: boolean }
    > = {
      stat_pendingOrders: {
        label: 'Bekleyen Sipariş',
        value: operationalStats.pendingOrdersCount,
        hint: operationalStats.pendingOrdersTotal > 0 ? formatCompactCurrency(operationalStats.pendingOrdersTotal) : 'Siparişlere git',
        icon: ShoppingCart,
        page: 'siparisler',
      },
      stat_pendingProposals: {
        label: 'Bekleyen Teklif',
        value: operationalStats.pendingProposalsCount,
        hint: operationalStats.pendingProposalsTotal > 0 ? formatCompactCurrency(operationalStats.pendingProposalsTotal) : 'Tekliflere git',
        icon: FileBadge,
        page: 'teklif',
      },
      stat_openServices: {
        label: 'Açık Servis / Arıza',
        value: operationalStats.openServicesCount,
        hint: 'Teknik servis takibi',
        icon: Wrench,
        page: 'ariza',
      },
      stat_criticalStock: {
        label: 'Kritik Stok',
        value: operationalStats.criticalStockCount,
        hint: '10 adedin altında',
        icon: Package,
        page: 'urunler',
        alert: operationalStats.criticalStockCount > 0,
      },
      stat_activeCustomers: {
        label: 'Kayıtlı Cariler',
        value: operationalStats.activeCustomers,
        hint: 'Müşteri ve tedarikçi',
        icon: Users,
        page: 'cariler',
      },
      stat_activePersonnel: {
        label: 'Aktif Personel',
        value: operationalStats.activePersonnel,
        hint: 'İnsan kaynakları',
        icon: UserCheck,
        page: 'personel',
      },
      stat_pendingLeaves: {
        label: 'Bekleyen İzin',
        value: operationalStats.pendingLeaves,
        hint: 'Onay bekleyen talepler',
        icon: Calendar,
        page: 'personel',
      },
      stat_newJobApps: {
        label: 'İş Başvuruları',
        value: operationalStats.newJobApps,
        hint: 'Yeni aday kaydı',
        icon: Briefcase,
        page: 'personel',
      },
    };

    const cfg = configs[id];
    if (!cfg) return null;
    const Icon = cfg.icon;

    return (
      <SortableItem key={id} id={id} isEditMode={isEditMode}>
        <button
          type="button"
          onClick={() => !isEditMode && setActivePage && setActivePage(cfg.page)}
          className="w-full p-4 text-left flex items-center justify-between gap-3 hover:bg-slate-50/70 rounded-xl transition-colors"
        >
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">{cfg.label}</p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                cfg.alert ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {cfg.value}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">{cfg.hint}</p>
          </div>
          <div
            className={`p-2.5 rounded-lg shrink-0 ${
              cfg.alert ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Icon size={18} />
          </div>
        </button>
      </SortableItem>
    );
  };

  const renderChartCard = (id: string) => {
    switch (id) {
      case 'chart_revenueCashflow':
        return (
          <SortableItem key={id} id={id} className="lg:col-span-2" isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Satış, Tahsilat ve Gider Performansı</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {timeRange === 'today'
                      ? 'Bugünkü işlemler'
                      : timeRange === '7d'
                      ? 'Son 7 günlük günlük akış'
                      : timeRange === '30d'
                      ? 'Son 14 günlük operasyonel trend'
                      : `${new Date().getFullYear()} yılı aylık dağılım`}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> Satış
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Kasa Gelir
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Gider
                  </span>
                </div>
              </div>
              <div className="flex-1 min-h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="esilaSalesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="esilaCashGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.16} />
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactCurrency(Number(v))}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        border: 'none',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#f8fafc' }}
                      formatter={(value: any) => formatCurrency(Number(value))}
                    />
                    <Area
                      type="monotone"
                      dataKey="satis"
                      name="Satış"
                      stroke="#059669"
                      strokeWidth={2.5}
                      fill="url(#esilaSalesGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="gelir"
                      name="Kasa Gelir"
                      stroke="#2563eb"
                      strokeWidth={2}
                      fill="url(#esilaCashGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="gider"
                      name="Kasa Gider"
                      stroke="#e11d48"
                      strokeWidth={1.75}
                      fillOpacity={0}
                      strokeDasharray="4 4"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </SortableItem>
        );

      case 'widget_actionCenter':
        return (
          <SortableItem key={id} id={id} isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-semibold text-slate-900">Aksiyon Merkezi</h3>
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setActionCenterTab('stock')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      actionCenterTab === 'stock'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Stok ({operationalStats.criticalStockCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionCenterTab('pending')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      actionCenterTab === 'pending'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Bekleyen
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionCenterTab('paytr')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      actionCenterTab === 'paytr'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    PayTR ({paytrPayments.length})
                  </button>
                </div>
              </div>

              <div className="flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[290px]">
                {actionCenterTab === 'stock' && (
                  <>
                    {operationalStats.criticalStockProducts.length === 0 ? (
                      <div className="py-10 text-center text-sm text-slate-500">
                        Kritik stok seviyesinde ürün bulunmuyor.
                      </div>
                    ) : (
                      operationalStats.criticalStockProducts.slice(0, 6).map((prod) => (
                        <div
                          key={prod.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800 truncate">{prod.name}</p>
                            <p className="text-xs text-slate-400">
                              {prod.sku || prod.barcode || prod.category || 'Ürün'}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`font-mono tabular-nums font-semibold text-xs ${
                                Number(prod.stock) <= 0 ? 'text-red-600' : 'text-amber-600'
                              }`}
                            >
                              {prod.stock} adet
                            </span>
                            <button
                              type="button"
                              onClick={() => setActivePage && setActivePage('urunler')}
                              className="block text-[11px] text-emerald-700 hover:underline ml-auto"
                            >
                              Stok ekle
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}

                {actionCenterTab === 'pending' && (
                  <div className="divide-y divide-slate-100">
                    <button
                      type="button"
                      onClick={() => setActivePage && setActivePage('siparisler')}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-1 rounded transition-colors"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-800">Onay Bekleyen Siparişler</p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {formatCurrency(operationalStats.pendingOrdersTotal)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {operationalStats.pendingOrdersCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage && setActivePage('teklif')}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-1 rounded transition-colors"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-800">Müşteri Yanıtı Bekleyen Teklifler</p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {formatCurrency(operationalStats.pendingProposalsTotal)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {operationalStats.pendingProposalsCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage && setActivePage('ariza')}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-1 rounded transition-colors"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-800">Devam Eden Servis Formları</p>
                        <p className="text-xs text-slate-500">Bekliyor veya işlemde</p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {operationalStats.openServicesCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage && setActivePage('cariler')}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 px-1 rounded transition-colors"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-800">Geciken Taksitler</p>
                        <p className="text-xs text-red-600 font-mono tabular-nums">
                          {formatCurrency(installmentStats.overdueTotal)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-red-600">
                        {installmentStats.overdueCount}
                      </span>
                    </button>
                  </div>
                )}

                {actionCenterTab === 'paytr' && (
                  <>
                    {paytrPayments.length === 0 ? (
                      <div className="py-8 text-center space-y-3">
                        <p className="text-sm text-slate-500">Henüz PayTR online tahsilat veya ödeme linki yok.</p>
                        <button
                          type="button"
                          onClick={() =>
                            setPaytrQuickModal({
                              customerName: 'Genel Müşteri',
                              amount: 0,
                            })
                          }
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Link2 size={14} /> İlk Ödeme Linkini Oluştur
                        </button>
                      </div>
                    ) : (
                      paytrPayments.slice(0, 6).map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800 truncate">
                              {p.customerName || p.title || 'Online Ödeme'}
                            </p>
                            <p className="text-xs text-slate-400">
                              {p.module} ·{' '}
                              <span
                                className={
                                  p.status === 'success'
                                    ? 'text-emerald-600 font-medium'
                                    : p.status === 'failed'
                                    ? 'text-red-600 font-medium'
                                    : 'text-amber-600 font-medium'
                                }
                              >
                                {p.status === 'success'
                                  ? 'Ödendi'
                                  : p.status === 'failed'
                                  ? 'Başarısız'
                                  : 'Bekliyor'}
                              </span>
                            </p>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                            {formatCurrency(p.paidAmount || p.amount)}
                          </span>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            </div>
          </SortableItem>
        );

      case 'widget_topEntities':
        return (
          <SortableItem key={id} id={id} className="lg:col-span-2" isEditMode={isEditMode}>
            <div className="p-5 h-full grid grid-cols-1 md:grid-cols-2 gap-6 md:divide-x md:divide-slate-200">
              {/* Top Receivables Customers */}
              <div className="flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">En Yüksek Cari Alacaklar</h3>
                    <p className="text-xs text-slate-500">Hızlı PayTR ödeme linki gönderebilirsiniz</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePage && setActivePage('cariler')}
                    className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Tümü
                  </button>
                </div>
                {topCustomers.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Açık bakiyeli cari hesap bulunmuyor.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {topCustomers.map((c) => {
                      const maxBal = Number(topCustomers[0]?.balance || 1);
                      const pct = Math.max(8, Math.min(100, (Number(c.balance || 0) / maxBal) * 100));
                      return (
                        <div key={c.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-slate-800 truncate">
                              {c.companyName || c.name}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono tabular-nums font-semibold text-slate-900">
                                {formatCurrency(Number(c.balance || 0))}
                              </span>
                              <button
                                type="button"
                                title="PayTR Ödeme Linki Gönder"
                                onClick={() =>
                                  setPaytrQuickModal({
                                    customerId: c.id,
                                    customerName: c.companyName || c.name,
                                    customerEmail: c.email || '',
                                    customerPhone: c.phone || '',
                                    amount: Number(c.balance || 0),
                                  })
                                }
                                className="text-indigo-600 hover:text-indigo-800 p-1 rounded hover:bg-indigo-50 transition-colors"
                              >
                                <Link2 size={14} />
                              </button>
                            </div>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Top Products */}
              <div className="flex flex-col md:pl-6">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Öne Çıkan Ürünler</h3>
                    <p className="text-xs text-slate-500">Satış cirosu veya stok değerine göre</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePage && setActivePage('urunler')}
                    className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Ürünler
                  </button>
                </div>
                {topProducts.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Kayıtlı ürün bulunmuyor.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {topProducts.map((p, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate">{p.name}</p>
                          <p className="text-xs text-slate-400 font-mono tabular-nums">
                            {p.qty > 0 ? `${p.qty} adet satıldı · ` : ''}
                            Stok: {p.stock}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                          {formatCurrency(p.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </SortableItem>
        );

      case 'widget_liveActivity':
        return (
          <SortableItem key={id} id={id} isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-slate-900">Son Hareketler</h3>
                <span className="text-xs text-slate-400">Canlı akış</span>
              </div>
              {liveActivities.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Henüz işlem hareketi kaydı yok.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 overflow-y-auto max-h-[280px]">
                  {liveActivities.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setActivePage && setActivePage(act.targetPage)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-1 rounded transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{act.title}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {act.moduleLabel} · {act.subtitle}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {act.amount !== undefined && (
                          <p
                            className={`text-xs font-mono tabular-nums font-semibold ${
                              act.tone === 'positive'
                                ? 'text-emerald-700'
                                : act.tone === 'negative'
                                ? 'text-red-600'
                                : 'text-slate-700'
                            }`}
                          >
                            {act.tone === 'negative' ? '-' : '+'}
                            {formatCompactCurrency(act.amount)}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {act.date ? new Date(act.date).toLocaleDateString('tr-TR') : '-'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </SortableItem>
        );

      case 'chart_installments':
        return (
          <SortableItem key={id} id={id} className="lg:col-span-3" isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Taksit Takip ve 30 Günlük Vade Nakit Akışı
                  </h3>
                  <p className="text-xs text-slate-500">Müşteri taksit planlarına göre haftalık beklenen tahsilatlar</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePage && setActivePage('cariler')}
                  className="text-xs font-medium text-emerald-700 hover:underline self-start sm:self-auto"
                >
                  Cari Taksitlere Git
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/50">
                  <div className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-red-600">Geciken Taksitler ({installmentStats.overdueCount})</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatCurrency(installmentStats.overdueTotal)}
                      </p>
                    </div>
                    <AlertCircle className="text-red-500" size={22} />
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-amber-600">
                        Yaklaşan 30 Gün ({installmentStats.upcomingCount})
                      </p>
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatCurrency(installmentStats.upcomingTotal)}
                      </p>
                    </div>
                    <Calendar className="text-amber-500" size={22} />
                  </div>
                  <div className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-emerald-700">
                        Tahsil Edilen ({installmentStats.paidCount})
                      </p>
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatCurrency(installmentStats.paidTotal)}
                      </p>
                    </div>
                    <CheckCircle className="text-emerald-600" size={22} />
                  </div>
                </div>

                <div className="lg:col-span-2 min-h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={installmentStats.cashFlowData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => formatCompactCurrency(Number(v))}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderRadius: '8px',
                          border: 'none',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                        formatter={(value: any) => formatCurrency(Number(value))}
                      />
                      <Bar dataKey="Beklenen" name="Beklenen Tahsilat" fill="#059669" radius={[6, 6, 0, 0]} barSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </SortableItem>
        );

      case 'chart_calendar':
        return (
          <SortableItem key={id} id={id} className="lg:col-span-2" isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Ajanda ve Hatırlatmalar</h3>
                  <p className="text-xs text-slate-500">Not eklemek için herhangi bir güne tıklayın</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))}
                    className="p-1.5 hover:bg-slate-100 rounded-lg border border-slate-200 text-slate-600"
                    aria-label="Önceki ay"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="font-semibold text-sm text-slate-800 w-32 text-center">
                    {calendarDate.toLocaleString('tr-TR', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1))}
                    className="p-1.5 hover:bg-slate-100 rounded-lg border border-slate-200 text-slate-600"
                    aria-label="Sonraki ay"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1">
                {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((day) => (
                  <div key={day} className="text-center text-xs font-semibold text-slate-500 py-1.5">
                    {day}
                  </div>
                ))}

                {(() => {
                  const year = calendarDate.getFullYear();
                  const month = calendarDate.getMonth();
                  const daysInMonth = new Date(year, month + 1, 0).getDate();
                  const firstDay = new Date(year, month, 1).getDay();
                  const startingEmptySlots = firstDay === 0 ? 6 : firstDay - 1;
                  const todayKey = toDateKey(new Date());

                  const days = [];
                  for (let i = 0; i < startingEmptySlots; i++) {
                    days.push(<div key={`empty-${i}`} className="min-h-20" />);
                  }
                  for (let i = 1; i <= daysInMonth; i++) {
                    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
                    const dayTickets = (serviceTickets || []).filter((t) => t.dateCreated?.startsWith(dateStr));
                    const dayNotes = (reminderNotes || []).filter((n) => n.date === dateStr);
                    const isToday = dateStr === todayKey;

                    days.push(
                      <div
                        key={`day-${i}`}
                        onClick={() => handleOpenNoteModal(dateStr)}
                        className={`border rounded-lg p-1.5 min-h-20 flex flex-col justify-start transition-colors cursor-pointer relative group overflow-y-auto ${
                          isToday
                            ? 'border-emerald-500 bg-emerald-50/40'
                            : 'border-slate-100 bg-slate-50/40 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            isToday ? 'text-emerald-700' : 'text-slate-600'
                          }`}
                        >
                          {i}
                        </span>

                        {dayTickets.length > 0 && (
                          <span className="text-[10px] text-blue-700 font-medium truncate mt-0.5">
                            {dayTickets.length} Servis
                          </span>
                        )}

                        {dayNotes.map((n) => (
                          <div
                            key={n.id}
                            className="w-full mt-1 flex justify-between items-start bg-white border border-slate-200 rounded px-1 py-0.5"
                            title={n.description}
                          >
                            <span className="text-[10px] text-slate-700 truncate">{n.title}</span>
                            <button
                              type="button"
                              onClick={(e) => deleteNote(e, n.id)}
                              className="text-slate-400 hover:text-red-600 ml-1 shrink-0"
                              title="Sil"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return days;
                })()}
              </div>
            </div>
          </SortableItem>
        );

      case 'chart_serviceStatus':
        return (
          <SortableItem key={id} id={id} isEditMode={isEditMode}>
            <div className="p-5 h-full flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-slate-900">Servis Durumları</h3>
                <button
                  type="button"
                  onClick={() => setActivePage && setActivePage('ariza')}
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  Servisler
                </button>
              </div>
              <div className="flex-1 min-h-[210px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={serviceStatsData}
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {serviceStatsData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '8px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="border-t border-slate-100 pt-3 space-y-1.5">
                {serviceStatsData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </SortableItem>
        );

      default:
        return null;
    }
  };

  const todayFormatted = new Date().toLocaleDateString('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Top Executive Header & Controls */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 pb-2 border-b border-slate-200">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Yönetim Paneli</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {settings?.companyName || 'Esila Ticari'} · {todayFormatted}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
          {/* Time Range Segmented Filter */}
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(
              [
                { id: 'today', label: 'Bugün' },
                { id: '7d', label: '7 Gün' },
                { id: '30d', label: '30 Gün' },
                { id: 'year', label: 'Bu Yıl' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeRange(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  timeRange === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setPaytrQuickModal({
                customerName: 'Müşteri',
                amount: 0,
              })
            }
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Link2 size={15} className="text-indigo-600" />
            PayTR Link
          </button>

          <button
            type="button"
            onClick={() => setActivePage && setActivePage('hizlisatis')}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <ShoppingCart size={15} />
            Hızlı Satış
          </button>

          <button
            type="button"
            onClick={() => setIsEditMode(!isEditMode)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              isEditMode
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isEditMode ? (
              <>
                <X size={15} /> Bitir
              </>
            ) : (
              <>
                <Edit3 size={15} /> Yerleşimi Düzenle
              </>
            )}
          </button>

          {isEditMode && (
            <button
              type="button"
              onClick={handleResetLayout}
              className="px-3 py-2 bg-white border border-slate-300 text-slate-600 hover:text-slate-900 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw size={14} /> Sıfırla
            </button>
          )}
        </div>
      </div>

      {/* Primary Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActivePage && setActivePage('satislar')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Dönem Cirosu (Satışlar)</span>
            <ArrowUpRight size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatCurrency(executiveMetrics.currentSales)}
          </p>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            {executiveMetrics.salesChangePct >= 0 ? (
              <span className="text-emerald-700 font-mono tabular-nums font-semibold flex items-center gap-0.5">
                <TrendingUp size={13} /> +{executiveMetrics.salesChangePct.toFixed(1)}%
              </span>
            ) : (
              <span className="text-red-600 font-mono tabular-nums font-semibold flex items-center gap-0.5">
                <TrendingDown size={13} /> {executiveMetrics.salesChangePct.toFixed(1)}%
              </span>
            )}
            <span className="text-slate-400">önceki döneme göre</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActivePage && setActivePage('kasa')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Net Nakit Akışı</span>
            <Wallet size={15} className="text-slate-400" />
          </div>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
              executiveMetrics.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {executiveMetrics.netCashFlow >= 0 ? '+' : ''}
            {formatCurrency(executiveMetrics.netCashFlow)}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <span>Gelir {formatCompactCurrency(executiveMetrics.currentCashIn)}</span>
            <span aria-hidden="true">·</span>
            <span>Gider {formatCompactCurrency(executiveMetrics.currentCashOut)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActivePage && setActivePage('cariler')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Cari Alacak / Borç</span>
            <Users size={15} className="text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatCurrency(executiveMetrics.totalReceivables)}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <span>Borç {formatCompactCurrency(executiveMetrics.totalPayables)}</span>
            <span aria-hidden="true">·</span>
            <span className={installmentStats.overdueCount > 0 ? 'text-red-600 font-semibold' : ''}>
              {installmentStats.overdueCount} geciken taksit
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActivePage && setActivePage('ayarlar')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">PayTR Online Tahsilat</span>
            <ShieldCheck size={15} className="text-indigo-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatCurrency(executiveMetrics.paytrPaidSum)}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <span>Toplam {formatCompactCurrency(executiveMetrics.paytrPaidAllTime)}</span>
            <span aria-hidden="true">·</span>
            <span>{executiveMetrics.paytrPendingCount} bekleyen link</span>
          </div>
        </button>
      </div>

      {/* Quick Actions + Live TCMB Exchange Rates Row */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-800">Hızlı İşlemler</h3>
            <span className="text-xs text-slate-400">Tek tıkla modül kısayolları</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {[
              { label: 'Hızlı Satış', icon: ShoppingCart, onClick: () => setActivePage && setActivePage('hizlisatis') },
              { label: 'E-Fatura', icon: FileText, onClick: () => setActivePage && setActivePage('efatura') },
              {
                label: 'Yeni Cari',
                icon: Users,
                onClick: () => {
                  if (setActivePage) setActivePage('cariler');
                  setTimeout(() => window.dispatchEvent(new CustomEvent('open-new-cari')), 100);
                },
              },
              { label: 'Teklif Ver', icon: FileBadge, onClick: () => setActivePage && setActivePage('teklif') },
              { label: 'Ürün Ekle', icon: PlusCircle, onClick: () => setActivePage && setActivePage('urunler') },
              { label: 'Tahsilat', icon: CreditCard, onClick: () => setActivePage && setActivePage('kasa') },
              { label: 'Servis Aç', icon: Wrench, onClick: () => setActivePage && setActivePage('ariza') },
              { label: 'Raporlar', icon: BarChart3, onClick: () => setActivePage && setActivePage('raporlar') },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700 text-slate-700 transition-colors"
                >
                  <Icon size={18} />
                  <span className="text-xs font-medium whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-800">TCMB Döviz Kurları</h3>
            <span className="text-[11px] text-slate-400">Satış</span>
          </div>
          {exchangeRates ? (
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-1.5 flex items-center justify-between">
                <span className="font-semibold text-slate-600">USD / TRY</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {exchangeRates.USD.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺
                </span>
              </div>
              <div className="py-1.5 flex items-center justify-between">
                <span className="font-semibold text-slate-600">EUR / TRY</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {exchangeRates.EUR.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺
                </span>
              </div>
              <div className="py-1.5 flex items-center justify-between">
                <span className="font-semibold text-slate-600">GBP / TRY</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {exchangeRates.GBP.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺
                </span>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">Kurlar yükleniyor...</div>
          )}
        </div>
      </div>

      {/* Periodic Maintenance Alert */}
      {dueMaintenance.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2 bg-amber-100 text-amber-700 rounded-lg shrink-0">
              <Wrench size={20} />
            </div>
            <div>
              <h3 className="font-semibold text-amber-900 text-sm">Bakım Zamanı Gelen Cihazlar</h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Tamamlanan servislerden <strong className="font-mono tabular-nums">{dueMaintenance.length}</strong> tanesinin
                periyodik bakım süresi geldi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSendMaintenanceReminders}
            disabled={isSendingMaintenanceReminders}
            className="whitespace-nowrap px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send size={15} />
            {isSendingMaintenanceReminders ? 'Gönderiliyor...' : 'Hatırlatmaları Gönder'}
          </button>
        </div>
      )}

      {/* Draggable Operational Counters */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndStats}>
        <SortableContext items={statsOrder} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {statsOrder.map((id) => renderStatCard(id))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Draggable Analytics & Operations Widgets */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndCharts}>
        <SortableContext items={chartsOrder} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {chartsOrder.map((id) => renderChartCard(id))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Quiet License Info Footer */}
      {tenantInfo && (
        <div className="pt-2 flex justify-center">
          <div className="text-xs text-slate-500 flex flex-wrap items-center justify-center gap-2">
            <Clock size={14} className="text-emerald-600" />
            <span>
              Lisans Bitiş:{' '}
              <strong className="font-mono tabular-nums text-slate-700">
                {tenantInfo.expirationDate
                  ? new Date(tenantInfo.expirationDate).toLocaleDateString('tr-TR')
                  : 'Sınırsız'}
              </strong>
            </span>
            {tenantInfo.package && (
              <>
                <span aria-hidden="true">·</span>
                <span>Paket: {tenantInfo.package}</span>
              </>
            )}
            {tenantInfo.expirationDate &&
              new Date(tenantInfo.expirationDate).getTime() < Date.now() + 15 * 24 * 60 * 60 * 1000 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-600 font-semibold">Lisans süreniz yakında dolacak</span>
                </>
              )}
          </div>
        </div>
      )}

      {/* Reminder Note Modal */}
      {showNoteModal && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setShowNoteModal(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-900 text-base">Yeni Hatırlatma Ekle</h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="text-slate-500 hover:text-slate-900 p-1 rounded-md"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tarih</label>
                <input
                  type="date"
                  className="w-full p-2 border border-slate-300 rounded-lg bg-slate-50 text-slate-600 text-sm font-mono"
                  value={selectedNoteDate}
                  disabled
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Başlık</label>
                <input
                  type="text"
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                  placeholder="Örn: Tedarikçi ödemesi kontrolü"
                  value={noteForm.title}
                  onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })}
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Kategori</label>
                <select
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                  value={noteForm.type}
                  onChange={(e) => setNoteForm({ ...noteForm, type: e.target.value as any })}
                >
                  <option value="Teklif">Verilen Teklifler</option>
                  <option value="Ödeme">Yaklaşan Ödemeler</option>
                  <option value="Personel">Personel İzin/İstek</option>
                  <option value="Sipariş">Tedarikçi / Sipariş</option>
                  <option value="Banka">Banka İşlemleri</option>
                  <option value="Genel">Genel Not</option>
                </select>
              </div>
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-semibold text-slate-600">Detay / Açıklama</label>
                  {supported && (
                    <button
                      type="button"
                      onClick={() =>
                        startListening('noteForm', (text) =>
                          setNoteForm((prev) => ({
                            ...prev,
                            description: prev.description ? `${prev.description} ${text}` : text,
                          }))
                        )
                      }
                      className={`p-1.5 rounded-lg flex items-center justify-center transition-colors ${
                        isListening && activeSpeechField === 'noteForm'
                          ? 'bg-red-100 text-red-600'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                      title={isListening && activeSpeechField === 'noteForm' ? 'Dinlemeyi Durdur' : 'Sesle Yazdır'}
                    >
                      {isListening && activeSpeechField === 'noteForm' ? <MicOff size={14} /> : <Mic size={14} />}
                    </button>
                  )}
                </div>
                <textarea
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none min-h-[80px] text-sm"
                  placeholder="İsteğe bağlı detay..."
                  value={noteForm.description}
                  onChange={(e) => setNoteForm({ ...noteForm, description: e.target.value })}
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-white text-sm font-medium"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-semibold"
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct PayTR Payment Link Modal from Dashboard */}
      {paytrQuickModal && (
        <PaytrPaymentModal
          isOpen={true}
          onClose={() => setPaytrQuickModal(null)}
          module={paytrQuickModal.customerId ? 'cari' : 'genel'}
          defaultTab="link"
          customerId={paytrQuickModal.customerId}
          customerName={paytrQuickModal.customerName}
          customerEmail={paytrQuickModal.customerEmail}
          customerPhone={paytrQuickModal.customerPhone}
          title={
            paytrQuickModal.customerId
              ? `Cari Ödeme Linki - ${paytrQuickModal.customerName}`
              : 'Hızlı Online Ödeme Linki'
          }
          description="Yönetim panelinden oluşturulan PayTR online tahsilat bağlantısı"
          amount={paytrQuickModal.amount}
          allowEditAmount={true}
          onPaymentSuccess={() => {
            fetchPaytrPayments({ limit: 30 })
              .then((res) => {
                const list = Array.isArray(res) ? res : Array.isArray(res?.payments) ? res.payments : [];
                setPaytrPayments(list);
              })
              .catch(() => {});
          }}
        />
      )}
    </div>
  );
};