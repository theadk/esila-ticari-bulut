import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Search,
  ShoppingCart,
  Send,
  FileText,
  Layers,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Calendar,
  Ban,
  Sparkles,
} from "lucide-react";
import toast from "react-hot-toast";
import { Customer, Order, OrderStatus, Product, Settings } from "../types";
import { apiFetch, invalidateApiCache } from "../lib/api";
import { toTurkishLower } from "../lib/turkishText";
import { isCustomerActive, findPassiveProducts, PASSIVE_CUSTOMER_MESSAGE } from "../lib/statusUtils";
import {
  fetchTcmbRateForCurrency,
  formatTcmbConversionNote,
  normalizeCurrencyCode,
  roundCurrency2,
  roundUnitPrice4,
} from "../lib/currency";

type ChannelSelection = "AUTO" | "E-Fatura" | "E-Arşiv";
type ActionMode = "send" | "draft" | "queue";
type DateMode = "today" | "order_date" | "custom";

interface TaxpayerCacheEntry {
  isEFaturaUser: boolean;
  defaultPkAlias: string;
  checkedAt: number;
}

interface OrderRunResult {
  status: "pending" | "processing" | "success" | "error";
  documentId?: string;
  channel?: string;
  message?: string;
}

export interface BulkOrderToInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  customers: Customer[];
  products: Product[];
  existingInvoices: any[];
  settings: Settings;
  onCompleted: (payload: {
    newInvoices: any[];
    mode: ActionMode;
    queueJobs?: any[];
    queueStats?: any;
  }) => void;
}

const getTodayIso = () => new Date().toISOString().slice(0, 10);

const formatOrderDateTr = (dateStr?: string) => {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? String(dateStr).slice(0, 10) : d.toLocaleDateString("tr-TR");
};

const toIsoDate = (dateStr?: string): string => {
  if (!dateStr) return getTodayIso();
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? getTodayIso() : d.toISOString().slice(0, 10);
};

const getStatusBadgeClasses = (status: string) => {
  switch (status) {
    case OrderStatus.COMPLETED:
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case OrderStatus.SHIPPED:
      return "bg-blue-50 text-blue-700 border-blue-200";
    case OrderStatus.PREPARED:
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case OrderStatus.CANCELLED:
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
};

export const BulkOrderToInvoiceModal: React.FC<BulkOrderToInvoiceModalProps> = ({
  isOpen,
  onClose,
  orders,
  customers,
  products,
  existingInvoices,
  settings,
  onCompleted,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showAlreadyInvoiced, setShowAlreadyInvoiced] = useState(false);

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [channelMode, setChannelMode] = useState<ChannelSelection>("AUTO");
  const [scenario, setScenario] = useState<"TICARIFATURA" | "TEMELFATURA">("TICARIFATURA");
  const [actionMode, setActionMode] = useState<ActionMode>("send");
  const [dateMode, setDateMode] = useState<DateMode>("today");
  const [customDate, setCustomDate] = useState<string>(getTodayIso);

  const [taxpayerCache, setTaxpayerCache] = useState<Record<string, TaxpayerCacheEntry>>({});
  const [isCheckingTaxpayers, setIsCheckingTaxpayers] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const [runResults, setRunResults] = useState<Record<string, OrderRunResult>>({});
  const [runSummary, setRunSummary] = useState<{
    succeeded: number;
    failed: number;
    efaturaCount: number;
    earsivCount: number;
    mode: ActionMode;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRunResults({});
      setRunSummary(null);
      setProgress({ current: 0, total: 0 });
      setCustomDate(getTodayIso());
    }
  }, [isOpen]);

  // Index existing outgoing invoices by orderId
  const existingInvoiceByOrderId = useMemo(() => {
    const map = new Map<string, any>();
    for (const inv of existingInvoices || []) {
      if (!inv || inv.type === "Gelen Fatura" || inv.status === "İptal Edildi") continue;
      if (inv.orderId) {
        const key = String(inv.orderId);
        // Prefer sent/approved over draft if multiple exist
        const prev = map.get(key);
        if (!prev || (prev.status === "Taslak" && inv.status !== "Taslak")) {
          map.set(key, inv);
        }
      }
    }
    return map;
  }, [existingInvoices]);

  const customerById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers || []) {
      if (c?.id) map.set(String(c.id), c);
    }
    return map;
  }, [customers]);

  const resolveOrderCustomer = (order: Order): Customer | undefined => {
    if (order.customerId && customerById.has(String(order.customerId))) {
      return customerById.get(String(order.customerId));
    }
    const targetName = toTurkishLower(order.customerName || "");
    if (!targetName) return undefined;
    return (customers || []).find(
      (c) =>
        toTurkishLower(c.name || "") === targetName ||
        toTurkishLower(c.companyName || "") === targetName
    );
  };

  const getOrderBlockReason = (order: Order, customer?: Customer): string | null => {
    if (order.status === OrderStatus.CANCELLED) return "İptal edilmiş sipariş";
    if (!Array.isArray(order.items) || order.items.length === 0) {
      if (!(Number(order.total) > 0)) return "Sipariş tutarı veya kalemi yok";
    }
    if (customer && !isCustomerActive(customer)) {
      return PASSIVE_CUSTOMER_MESSAGE;
    }
    const passiveProds = findPassiveProducts(
      (order.items || []).map((it) => it.productId),
      products || []
    );
    if (passiveProds.length > 0) {
      return `Pasif ürün: ${passiveProds.map((p) => p.name).join(", ")}`;
    }
    return null;
  };

  const enrichedOrders = useMemo(() => {
    return (orders || [])
      .filter((o) => o && o.status !== OrderStatus.CANCELLED)
      .map((order) => {
        const customer = resolveOrderCustomer(order);
        const existingInv = existingInvoiceByOrderId.get(String(order.id));
        const blockReason = getOrderBlockReason(order, customer);
        const taxNumber = String(customer?.taxNumber || "").replace(/\D/g, "");
        return {
          order,
          customer,
          taxNumber,
          existingInv,
          blockReason,
          isEligible: !existingInv && !blockReason,
        };
      })
      .sort((a, b) => new Date(b.order.date || 0).getTime() - new Date(a.order.date || 0).getTime());
  }, [orders, customers, products, existingInvoiceByOrderId]);

  const filteredOrders = useMemo(() => {
    const q = toTurkishLower(searchQuery.trim());
    return enrichedOrders.filter((row) => {
      if (!showAlreadyInvoiced && row.existingInv) return false;
      if (statusFilter !== "ALL" && row.order.status !== statusFilter) return false;

      const orderDateIso = toIsoDate(row.order.date);
      if (startDate && orderDateIso < startDate) return false;
      if (endDate && orderDateIso > endDate) return false;

      if (q) {
        const idMatch = toTurkishLower(row.order.id || "").includes(q);
        const custMatch = toTurkishLower(
          `${row.order.customerName || ""} ${row.customer?.companyName || ""} ${row.customer?.name || ""}`
        ).includes(q);
        const vknMatch = row.taxNumber.includes(q);
        const itemsMatch = (row.order.items || []).some((it) =>
          toTurkishLower(it.productName || "").includes(q)
        );
        const notesMatch = toTurkishLower(row.order.notes || "").includes(q);
        if (!idMatch && !custMatch && !vknMatch && !itemsMatch && !notesMatch) return false;
      }
      return true;
    });
  }, [enrichedOrders, showAlreadyInvoiced, statusFilter, startDate, endDate, searchQuery]);

  const selectableFilteredIds = useMemo(
    () => filteredOrders.filter((r) => r.isEligible).map((r) => String(r.order.id)),
    [filteredOrders]
  );

  const selectedRows = useMemo(
    () => enrichedOrders.filter((r) => selectedOrderIds.includes(String(r.order.id)) && r.isEligible),
    [enrichedOrders, selectedOrderIds]
  );

  const allVisibleSelected =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((id) => selectedOrderIds.includes(id));

  const totalsByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of selectedRows) {
      const cur = normalizeCurrencyCode(r.order.currency);
      map.set(cur, roundCurrency2((map.get(cur) || 0) + (Number(r.order.total) || 0)));
    }
    return Array.from(map.entries());
  }, [selectedRows]);

  const uninvoicedEligibleCount = useMemo(
    () => enrichedOrders.filter((r) => r.isEligible).length,
    [enrichedOrders]
  );

  const toggleSelectOrder = (orderId: string) => {
    if (isRunning) return;
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (isRunning) return;
    if (allVisibleSelected) {
      const visibleSet = new Set(selectableFilteredIds);
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...selectableFilteredIds])));
    }
  };

  const hasKolayCredentials = Boolean(
    settings?.efatura_username?.trim() && settings?.efatura_password?.trim()
  );

  const checkTaxpayerForVkn = async (
    vkn: string,
    localCache: Record<string, TaxpayerCacheEntry>
  ): Promise<TaxpayerCacheEntry | null> => {
    const cleanVkn = vkn.replace(/\D/g, "");
    if (cleanVkn.length !== 10 && cleanVkn.length !== 11) return null;
    if (localCache[cleanVkn]) return localCache[cleanVkn];
    if (!hasKolayCredentials) return null;

    try {
      const res = await apiFetch("/api/kolayentegrasyon/check-taxpayer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vknTckn: cleanVkn,
          username: settings.efatura_username || "",
          password: settings.efatura_password || "",
          apiKey: settings.efatura_apikey || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const entry: TaxpayerCacheEntry = {
          isEFaturaUser: Boolean(data.isEFaturaUser),
          defaultPkAlias: String(data.defaultPkAlias || ""),
          checkedAt: Date.now(),
        };
        localCache[cleanVkn] = entry;
        return entry;
      }
    } catch {
      // Ignore network errors during pre-check
    }
    return null;
  };

  const handlePrecheckTaxpayers = async () => {
    if (selectedRows.length === 0) {
      toast.error("Önce mükellefiyeti kontrol edilecek siparişleri seçin.");
      return;
    }
    if (!hasKolayCredentials) {
      toast.error("Mükellef sorgulamak için Ayarlar > E-Fatura bilgileri tanımlı olmalıdır.");
      return;
    }

    const uniqueVkns = Array.from(
      new Set(
        selectedRows
          .map((r) => r.taxNumber)
          .filter((v) => v.length === 10 || v.length === 11)
      )
    );
    if (uniqueVkns.length === 0) {
      toast.error("Seçili siparişlerde geçerli VKN/TCKN tanımlı cari bulunamadı (tümü E-Arşiv olarak kesilebilir).");
      return;
    }

    setIsCheckingTaxpayers(true);
    const localCache: Record<string, TaxpayerCacheEntry> = { ...taxpayerCache };
    let efCount = 0;
    let eaCount = 0;

    try {
      for (const vkn of uniqueVkns) {
        const info = await checkTaxpayerForVkn(String(vkn), localCache);
        if (info) {
          if (info.isEFaturaUser) efCount++;
          else eaCount++;
        }
      }
      setTaxpayerCache({ ...localCache });
      toast.success(
        `${uniqueVkns.length} cari sorgulandı: ${efCount} E-Fatura mükellefi, ${eaCount} E-Arşiv.`
      );
    } finally {
      setIsCheckingTaxpayers(false);
    }
  };

  /**
   * Builds a normalized invoice record & customer payload from an Order,
   * accurately converting net/gross prices and applying live TCMB rates for foreign currency orders.
   */
  const buildInvoiceFromOrder = async (
    row: (typeof enrichedOrders)[number],
    index: number,
    tcmbRateCache: Map<string, { rate: number; date: string }>,
    localTaxpayerCache: Record<string, TaxpayerCacheEntry>
  ): Promise<{
    invoiceRecord: any;
    customerPayload: any;
    normalizedItems: any[];
    resolvedChannel: "E-Fatura" | "E-Arşiv";
  }> => {
    const { order, customer, taxNumber } = row;
    const issueDate =
      dateMode === "order_date"
        ? toIsoDate(order.date)
        : dateMode === "custom" && customDate
          ? customDate
          : getTodayIso();

    // Determine currency & TCMB rate for foreign orders
    const rawCurrency = normalizeCurrencyCode(order.currency);
    let resolvedRate = rawCurrency === "TRY" ? 1 : Number(order.exchangeRate) || 0;
    let resolvedRateDate = issueDate;

    if (rawCurrency !== "TRY") {
      const cacheKey = `${rawCurrency}_${issueDate}`;
      const cachedRate = tcmbRateCache.get(cacheKey);
      if (cachedRate) {
        resolvedRate = cachedRate.rate;
        resolvedRateDate = cachedRate.date;
      } else {
        const tcmb = await fetchTcmbRateForCurrency(rawCurrency, issueDate);
        if (tcmb.success && tcmb.rate > 0) {
          resolvedRate = tcmb.rate;
          resolvedRateDate = tcmb.date || issueDate;
          tcmbRateCache.set(cacheKey, { rate: resolvedRate, date: resolvedRateDate });
        } else if (!(resolvedRate > 0) || resolvedRate === 1) {
          throw new Error(
            tcmb.error || `TCMB ${rawCurrency} kuru çekilemediği için sipariş TL'ye çevrilemedi.`
          );
        }
      }
    }

    const isForeignOrder = rawCurrency !== "TRY" && resolvedRate > 0;
    const rateMultiplier = isForeignOrder ? resolvedRate : 1;

    const rawItems =
      Array.isArray(order.items) && order.items.length > 0
        ? order.items
        : [
            {
              productId: "",
              productName: `Sipariş #${String(order.id).slice(0, 12)}`,
              quantity: 1,
              unit: "Adet",
              price: Number(order.total) || 0,
              taxRate: 20,
            },
          ];

    // Detect whether order.items[].price is KDV-exclusive (net) or KDV-inclusive (gross)
    const sumRawItems = rawItems.reduce(
      (acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1),
      0
    );
    const hasExplicitSubTax =
      typeof order.subTotal === "number" &&
      typeof order.taxTotal === "number" &&
      order.taxTotal > 0;
    const pricesAreNet =
      hasExplicitSubTax &&
      Math.abs(sumRawItems - Number(order.subTotal)) < Math.abs(sumRawItems - Number(order.total));

    let calcSubTotalTry = 0;
    let calcTaxTotalTry = 0;
    let calcTotalTry = 0;
    let calcOriginalTotal = 0;

    const normalizedItems = rawItems.map((it) => {
      const qty = Number(it.quantity) || 1;
      const taxRate = Number.isFinite(Number(it.taxRate)) ? Number(it.taxRate) : 20;
      const rawUnitOrig = Number(it.price) || 0;

      const origLineGross = pricesAreNet
        ? roundCurrency2(rawUnitOrig * qty * (1 + taxRate / 100))
        : roundCurrency2(rawUnitOrig * qty);
      calcOriginalTotal += origLineGross;

      const unitTry = rawUnitOrig * rateMultiplier;
      let netUnitPrice: number;
      let grossUnitPrice: number;
      let lineNet: number;
      let lineTax: number;
      let lineGross: number;

      if (pricesAreNet) {
        netUnitPrice = roundUnitPrice4(unitTry);
        lineNet = roundCurrency2(unitTry * qty);
        lineTax = roundCurrency2(lineNet * (taxRate / 100));
        lineGross = roundCurrency2(lineNet + lineTax);
        grossUnitPrice = roundUnitPrice4(lineGross / qty);
      } else {
        grossUnitPrice = roundUnitPrice4(unitTry);
        lineGross = roundCurrency2(grossUnitPrice * qty);
        lineNet = roundCurrency2(lineGross / (1 + taxRate / 100));
        lineTax = roundCurrency2(lineGross - lineNet);
        netUnitPrice = roundUnitPrice4(lineNet / qty);
      }

      calcSubTotalTry += lineNet;
      calcTaxTotalTry += lineTax;
      calcTotalTry += lineGross;

      return {
        productId: it.productId || "",
        productName: it.productName || "Ürün / Hizmet",
        quantity: qty,
        unit: it.unit || "Adet",
        price: grossUnitPrice,
        netPrice: netUnitPrice,
        taxRate,
        discountRate: 0,
      };
    });

    const originalTotal = roundCurrency2(Number(order.total) > 0 ? Number(order.total) : calcOriginalTotal);
    const finalSubTotal = roundCurrency2(calcSubTotalTry);
    const finalTaxTotal = roundCurrency2(calcTaxTotalTry);
    const finalTotal = roundCurrency2(calcTotalTry);

    // Resolve target channel (E-Fatura vs E-Arşiv)
    let resolvedChannel: "E-Fatura" | "E-Arşiv" = "E-Arşiv";
    let destinationUrn = String((customer as any)?.pkAlias || "").trim();

    if (channelMode === "E-Fatura") {
      resolvedChannel = "E-Fatura";
      if (!destinationUrn && (taxNumber.length === 10 || taxNumber.length === 11)) {
        const tp = await checkTaxpayerForVkn(taxNumber, localTaxpayerCache);
        if (tp?.defaultPkAlias) destinationUrn = tp.defaultPkAlias;
      }
    } else if (channelMode === "E-Arşiv") {
      resolvedChannel = "E-Arşiv";
    } else {
      // AUTO: query taxpayer if VKN/TCKN exists
      if (taxNumber.length === 10 || taxNumber.length === 11) {
        const tp = await checkTaxpayerForVkn(taxNumber, localTaxpayerCache);
        if (tp?.isEFaturaUser) {
          resolvedChannel = "E-Fatura";
          if (!destinationUrn && tp.defaultPkAlias) destinationUrn = tp.defaultPkAlias;
        } else {
          resolvedChannel = "E-Arşiv";
        }
      } else {
        resolvedChannel = "E-Arşiv";
      }
    }

    const isEArchive = resolvedChannel === "E-Arşiv";
    const resolvedType = isEArchive ? "E-Arşiv Fatura" : "E-Fatura";
    const resolvedScenario = isEArchive ? "EARSIVFATURA" : scenario;
    const isZeroKdv = finalTaxTotal === 0 || normalizedItems.some((it) => Number(it.taxRate) === 0);
    const resolvedInvoiceType = isZeroKdv ? "ISTISNA" : "SATIS";

    const tcmbNote = isForeignOrder
      ? formatTcmbConversionNote({
          originalCurrency: rawCurrency,
          exchangeRate: resolvedRate,
          exchangeRateDate: resolvedRateDate,
          originalTotal,
          tryTotal: finalTotal,
        })
      : "";

    const fullNote = [
      order.notes?.trim(),
      `Sipariş No: ${order.id}`,
      tcmbNote,
    ]
      .filter(Boolean)
      .join(" | ");

    const prefix = isEArchive
      ? String(settings.prefix_earsiv || "EAR").trim().toUpperCase().slice(0, 3) || "EAR"
      : String(settings.prefix_efatura || "ESL").trim().toUpperCase().slice(0, 3) || "ESL";
    const year = issueDate.slice(0, 4) || String(new Date().getFullYear());
    const uniqueSeq = String(Date.now() + index).slice(-7);
    const draftId = `${prefix}${year}00${uniqueSeq}`;

    const resolvedCustomerName =
      customer?.companyName || customer?.name || order.customerName || "Perakende Müşteri";

    const invoiceRecord = {
      id: draftId,
      orderId: order.id,
      customerId: customer?.id || order.customerId || "",
      customerName: resolvedCustomerName,
      customerTaxNumber: taxNumber || "11111111111",
      customerTaxOffice: customer?.taxOffice || "",
      customerAddress: customer?.address || "",
      customerCity: customer?.city || "İstanbul",
      customerDistrict: customer?.district || "Merkez",
      customerEmail: customer?.email || "",
      customerPhone: customer?.phone || "",
      amount: finalTotal,
      subTotal: finalSubTotal,
      taxTotal: finalTaxTotal,
      total: finalTotal,
      currency: "TRY",
      exchangeRate: resolvedRate,
      ...(isForeignOrder
        ? {
            originalCurrency: rawCurrency,
            originalTotal,
            exchangeRateDate: resolvedRateDate,
          }
        : {}),
      type: resolvedType,
      scenario: resolvedScenario,
      invoiceType: resolvedInvoiceType,
      exceptionCode: isZeroKdv ? "351" : "",
      exceptionReason: isZeroKdv ? "KDV - İstisna Olmayan Diğer" : "",
      destinationUrn: isEArchive ? String(customer?.email || "") : destinationUrn,
      date: issueDate,
      note: fullNote,
      notes: fullNote,
      items: normalizedItems,
      status: "Taslak" as const,
      gibStatusExplanation: "Siparişten toplu fatura oluşturuldu.",
    };

    const customerPayload = customer
      ? {
          ...customer,
          name: customer.name || resolvedCustomerName,
          companyName: customer.companyName || customer.name || resolvedCustomerName,
          taxNumber: taxNumber || "11111111111",
          taxOffice: customer.taxOffice || "",
          address: customer.address || "",
          city: customer.city || "İstanbul",
          district: customer.district || "Merkez",
          email: customer.email || "",
          phone: customer.phone || "",
          pkAlias: destinationUrn,
        }
      : {
          name: resolvedCustomerName,
          companyName: resolvedCustomerName,
          taxNumber: "11111111111",
          taxOffice: "",
          address: "",
          city: "İstanbul",
          district: "Merkez",
          email: "",
          phone: "",
          pkAlias: "",
        };

    return { invoiceRecord, customerPayload, normalizedItems, resolvedChannel };
  };

  const handleStartConversion = async () => {
    if (selectedRows.length === 0) {
      toast.error("Lütfen en az bir sipariş seçiniz.");
      return;
    }

    if ((actionMode === "send" || actionMode === "queue") && !hasKolayCredentials) {
      toast.error(
        "Doğrudan gönderim veya kuyruğa alma için Ayarlar > E-Fatura bilgileri tanımlı olmalıdır. İsterseniz 'Taslak Olarak Oluştur' seçeneğini kullanabilirsiniz."
      );
      return;
    }

    setIsRunning(true);
    setRunSummary(null);
    setProgress({ current: 0, total: selectedRows.length });

    const initialResults: Record<string, OrderRunResult> = {};
    for (const r of selectedRows) {
      initialResults[String(r.order.id)] = { status: "pending" };
    }
    setRunResults(initialResults);

    const tcmbRateCache = new Map<string, { rate: number; date: string }>();
    const localTaxpayerCache: Record<string, TaxpayerCacheEntry> = { ...taxpayerCache };
    const createdOrSentInvoices: any[] = [];
    const queueItemsPayload: any[] = [];

    let succeeded = 0;
    let failed = 0;
    let efaturaCount = 0;
    let earsivCount = 0;

    try {
      for (let i = 0; i < selectedRows.length; i++) {
        const row = selectedRows[i];
        const ordId = String(row.order.id);

        setProgress({ current: i + 1, total: selectedRows.length });
        setRunResults((prev) => ({ ...prev, [ordId]: { status: "processing" } }));

        try {
          const { invoiceRecord, customerPayload, normalizedItems, resolvedChannel } =
            await buildInvoiceFromOrder(row, i, tcmbRateCache, localTaxpayerCache);

          if (actionMode === "draft") {
            const saveRes = await apiFetch("/api/e_invoices", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(invoiceRecord),
            });
            if (!saveRes.ok) {
              const errData = await saveRes.json().catch(() => ({}));
              throw new Error(errData.error || "Taslak veritabanına kaydedilemedi.");
            }
            createdOrSentInvoices.push(invoiceRecord);
            succeeded++;
            if (resolvedChannel === "E-Fatura") efaturaCount++;
            else earsivCount++;

            setRunResults((prev) => ({
              ...prev,
              [ordId]: {
                status: "success",
                documentId: invoiceRecord.id,
                channel: resolvedChannel,
                message: "Taslak oluşturuldu",
              },
            }));
          } else if (actionMode === "queue") {
            const saveRes = await apiFetch("/api/e_invoices", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(invoiceRecord),
            });
            if (!saveRes.ok) {
              const errData = await saveRes.json().catch(() => ({}));
              throw new Error(errData.error || "Taslak veritabanına kaydedilemedi.");
            }
            createdOrSentInvoices.push(invoiceRecord);
            queueItemsPayload.push({
              invoice: invoiceRecord,
              customer: customerPayload,
              items: normalizedItems,
              channel: channelMode === "AUTO" ? "AUTO" : channelMode,
              autoDetectChannel: channelMode === "AUTO",
              maxAttempts: 3,
            });
            succeeded++;
            if (resolvedChannel === "E-Fatura") efaturaCount++;
            else earsivCount++;

            setRunResults((prev) => ({
              ...prev,
              [ordId]: {
                status: "success",
                documentId: invoiceRecord.id,
                channel: channelMode === "AUTO" ? resolvedChannel : channelMode,
                message: "Kuyruğa hazırlandı",
              },
            }));
          } else {
            // actionMode === "send": Directly send via /api/kolayentegrasyon/send
            const sendRes = await apiFetch("/api/kolayentegrasyon/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                invoice: invoiceRecord,
                customer: customerPayload,
                items: normalizedItems,
                channel: channelMode === "AUTO" ? undefined : channelMode,
                autoDetectChannel: channelMode === "AUTO",
                username: settings.efatura_username || "",
                password: settings.efatura_password || "",
                apiKey: settings.efatura_apikey || "",
              }),
            });
            const data = await sendRes.json().catch(() => ({}));
            if (!sendRes.ok || !data.success) {
              throw new Error(
                data.error || data.explanation || "Esila Efatura gönderimi başarısız oldu."
              );
            }

            const officialId = data.documentID || invoiceRecord.id;
            const finalChannel: "E-Fatura" | "E-Arşiv" =
              data.channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv";
            const finalType = finalChannel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";

            const sentRecord = {
              ...invoiceRecord,
              id: officialId,
              uuid: data.documentUUID || "",
              type: finalType,
              scenario:
                data.scenario ||
                (finalChannel === "E-Arşiv" ? "EARSIVFATURA" : scenario),
              invoiceType: data.invoiceType || invoiceRecord.invoiceType,
              currency: data.currency || invoiceRecord.currency,
              exchangeRate: data.exchangeRate || invoiceRecord.exchangeRate,
              ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
              ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
              ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
              ...(data.convertedToTry && data.total !== undefined
                ? {
                    amount: data.total,
                    total: data.total,
                    ...(data.subTotal !== undefined ? { subTotal: data.subTotal } : {}),
                    ...(data.taxTotal !== undefined ? { taxTotal: data.taxTotal } : {}),
                    ...(Array.isArray(data.items) && data.items.length > 0 ? { items: data.items } : {}),
                  }
                : {}),
              ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
              status: "Gönderildi" as const,
              xmlContent: data.xmlContent || "",
              destinationUrn: data.destinationUrn || invoiceRecord.destinationUrn || "",
              gibStatusCode: data.code || "0",
              gibStatusExplanation: data.explanation || "Esila Efatura servisine iletildi.",
            };

            await apiFetch("/api/e_invoices", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(sentRecord),
            }).catch((err) => console.error("Fatura DB kayıt uyarısı:", err));

            createdOrSentInvoices.push(sentRecord);
            succeeded++;
            if (finalChannel === "E-Fatura") efaturaCount++;
            else earsivCount++;

            setRunResults((prev) => ({
              ...prev,
              [ordId]: {
                status: "success",
                documentId: officialId,
                channel: finalChannel,
                message: `${finalType} gönderildi`,
              },
            }));
          }
        } catch (err: any) {
          failed++;
          setRunResults((prev) => ({
            ...prev,
            [ordId]: {
              status: "error",
              message: err?.message || "Bilinmeyen hata",
            },
          }));
        }
      }

      setTaxpayerCache({ ...localTaxpayerCache });

      let queueJobs: any[] | undefined;
      let queueStats: any | undefined;

      if (actionMode === "queue" && queueItemsPayload.length > 0) {
        try {
          const qRes = await apiFetch("/api/kolayentegrasyon/queue/enqueue", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              username: settings.efatura_username || "",
              password: settings.efatura_password || "",
              apiKey: settings.efatura_apikey || "",
              items: queueItemsPayload,
              processNow: true,
            }),
          });
          const qData = await qRes.json().catch(() => ({}));
          if (qRes.ok && qData.success) {
            queueJobs = Array.isArray(qData.jobs) ? qData.jobs : undefined;
            queueStats = qData.stats;
          } else {
            toast.error(
              `Taslaklar kaydedildi ancak kuyruğa alınamadı: ${qData.error || "Bilinmeyen hata"}`
            );
          }
        } catch (qErr: any) {
          toast.error("Kuyruk gönderim hatası: " + (qErr?.message || ""));
        }
      }

      if (createdOrSentInvoices.length > 0) {
        invalidateApiCache();
        onCompleted({
          newInvoices: createdOrSentInvoices,
          mode: actionMode,
          queueJobs,
          queueStats,
        });
      }

      setRunSummary({
        succeeded,
        failed,
        efaturaCount,
        earsivCount,
        mode: actionMode,
      });

      // Keep only failed orders selected for quick retry
      if (failed > 0) {
        const succeededOrderIds = new Set(
          createdOrSentInvoices.map((inv) => String(inv.orderId || ""))
        );
        setSelectedOrderIds((prev) => prev.filter((id) => !succeededOrderIds.has(id)));
      } else {
        setSelectedOrderIds([]);
      }

      if (succeeded > 0) {
        const modeText =
          actionMode === "send"
            ? "Esila Efatura'ya gönderildi"
            : actionMode === "queue"
              ? "gönderim kuyruğuna alındı"
              : "taslak fatura olarak oluşturuldu";
        toast.success(
          `${succeeded} sipariş ${modeText} (${efaturaCount} E-Fatura, ${earsivCount} E-Arşiv)${failed > 0 ? ` · ${failed} hatalı` : ""}.`,
          { duration: 5000 }
        );
      } else if (failed > 0) {
        toast.error(`${failed} sipariş dönüştürülemedi. Hata detaylarını satırlardan inceleyin.`);
      }
    } finally {
      setIsRunning(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-[80] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShoppingCart size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Siparişlerden Toplu E-Fatura / E-Arşiv Oluştur
              </h3>
              <p className="text-xs text-slate-500">
                Faturası kesilmemiş siparişleri seçip tek seferde E-Fatura veya E-Arşiv faturaya dönüştürün.
                Dövizli siparişler otomatik TCMB kuru ile TL'ye çevrilir.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !isRunning && onClose()}
            disabled={isRunning}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Conversion Settings Bar */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 space-y-3 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Channel selection */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                Fatura Kanalı
              </label>
              <select
                value={channelMode}
                disabled={isRunning}
                onChange={(e) => setChannelMode(e.target.value as ChannelSelection)}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="AUTO">Otomatik (GİB Mükellef Sorgulu)</option>
                <option value="E-Fatura">Tümü E-Fatura</option>
                <option value="E-Arşiv">Tümü E-Arşiv Fatura</option>
              </select>
            </div>

            {/* Scenario (for E-Fatura / AUTO) */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                E-Fatura Senaryosu
              </label>
              <select
                value={scenario}
                disabled={isRunning || channelMode === "E-Arşiv"}
                onChange={(e) => setScenario(e.target.value as "TICARIFATURA" | "TEMELFATURA")}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="TICARIFATURA">Ticari Fatura (Varsayılan)</option>
                <option value="TEMELFATURA">Temel Fatura</option>
              </select>
            </div>

            {/* Action Mode */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                Dönüştürme İşlemi
              </label>
              <select
                value={actionMode}
                disabled={isRunning}
                onChange={(e) => setActionMode(e.target.value as ActionMode)}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="send">Direkt Gönder (Esila Efatura)</option>
                <option value="draft">Taslak Olarak Oluştur</option>
                <option value="queue">Gönderim Kuyruğuna Al (Otomatik)</option>
              </select>
            </div>

            {/* Invoice Date */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                Fatura Tarihi
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={dateMode}
                  disabled={isRunning}
                  onChange={(e) => setDateMode(e.target.value as DateMode)}
                  className="flex-1 px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="today">Bugün ({formatOrderDateTr(getTodayIso())})</option>
                  <option value="order_date">Sipariş Tarihi</option>
                  <option value="custom">Özel Tarih</option>
                </select>
                {dateMode === "custom" && (
                  <input
                    type="date"
                    value={customDate}
                    disabled={isRunning}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="w-32 px-2 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[210px] flex-1 max-w-sm">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Sipariş no, müşteri, VKN veya ürün ara..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="ALL">Tüm Durumlar</option>
                <option value={OrderStatus.PENDING}>{OrderStatus.PENDING}</option>
                <option value={OrderStatus.PREPARED}>{OrderStatus.PREPARED}</option>
                <option value={OrderStatus.SHIPPED}>{OrderStatus.SHIPPED}</option>
                <option value={OrderStatus.COMPLETED}>{OrderStatus.COMPLETED}</option>
              </select>

              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <Calendar size={13} className="text-slate-400" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  title="Başlangıç Tarihi"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <span>-</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  title="Bitiş Tarihi"
                  className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAlreadyInvoiced}
                  onChange={(e) => setShowAlreadyInvoiced(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Faturalananları da göster</span>
              </label>
            </div>

            {channelMode === "AUTO" && hasKolayCredentials && (
              <button
                type="button"
                onClick={handlePrecheckTaxpayers}
                disabled={isCheckingTaxpayers || isRunning || selectedRows.length === 0}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldCheck size={14} className={isCheckingTaxpayers ? "animate-pulse" : ""} />
                {isCheckingTaxpayers
                  ? "Mükellefiyet Sorgulanıyor..."
                  : `Seçililerin Mükellefiyetini Kontrol Et (${selectedRows.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Live Progress / Summary Banner */}
        {(isRunning || runSummary) && (
          <div
            className={`px-5 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 ${
              isRunning
                ? "bg-blue-50 border-blue-200 text-blue-900"
                : runSummary && runSummary.failed === 0
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            {isRunning ? (
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <RefreshCw size={13} className="animate-spin" />
                    Siparişler faturaya dönüştürülüyor...
                  </span>
                  <span className="font-mono">
                    {progress.current} / {progress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-blue-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ) : runSummary ? (
              <>
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                  <span>
                    Tamamlandı: <strong>{runSummary.succeeded}</strong> başarılı (
                    {runSummary.efaturaCount} E-Fatura, {runSummary.earsivCount} E-Arşiv)
                    {runSummary.failed > 0 && (
                      <span className="text-red-700 ml-1">
                        · {runSummary.failed} hatalı (tekrar denemek için seçili bırakıldı)
                      </span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-md font-semibold cursor-pointer"
                >
                  Listeye Dön
                </button>
              </>
            ) : null}
          </div>
        )}

        {/* Orders Table */}
        <div className="flex-1 overflow-auto min-h-0">
          {filteredOrders.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ShoppingCart size={24} />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {uninvoicedEligibleCount === 0
                  ? "Faturası kesilmemiş aktif sipariş bulunmuyor."
                  : "Filtrelerle eşleşen sipariş bulunamadı."}
              </p>
              <p className="text-xs text-slate-500">
                {!showAlreadyInvoiced &&
                  "Daha önce faturalanmış siparişleri görmek için yukarıdaki 'Faturalananları da göster' kutusunu işaretleyebilirsiniz."}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      disabled={isRunning || selectableFilteredIds.length === 0}
                      onChange={toggleSelectAllVisible}
                      title="Görünen uygun siparişlerin tümünü seç"
                      className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Sipariş No / Tarih</th>
                  <th className="py-2.5 px-3 font-semibold">Müşteri &amp; VKN/TCKN</th>
                  <th className="py-2.5 px-3 font-semibold">Kalemler</th>
                  <th className="py-2.5 px-3 font-semibold">Sipariş Durumu</th>
                  <th className="py-2.5 px-3 font-semibold">Hedef Kanal</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tutar</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Fatura / İşlem Durumu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((row) => {
                  const ordId = String(row.order.id);
                  const isChecked = selectedOrderIds.includes(ordId);
                  const result = runResults[ordId];
                  const cachedTp = row.taxNumber ? taxpayerCache[row.taxNumber] : undefined;
                  const cur = normalizeCurrencyCode(row.order.currency);
                  const isFx = cur !== "TRY";

                  const predictedChannelLabel =
                    channelMode === "E-Fatura"
                      ? "E-Fatura"
                      : channelMode === "E-Arşiv"
                        ? "E-Arşiv"
                        : cachedTp
                          ? cachedTp.isEFaturaUser
                            ? "E-Fatura"
                            : "E-Arşiv"
                          : row.taxNumber.length === 10 || row.taxNumber.length === 11
                            ? "Oto (Sorgulanacak)"
                            : "E-Arşiv (VKN Yok)";

                  const predictedChannelClass =
                    predictedChannelLabel === "E-Fatura"
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : predictedChannelLabel.startsWith("E-Arşiv")
                        ? "bg-purple-50 text-purple-700 border-purple-200"
                        : "bg-slate-100 text-slate-600 border-slate-200";

                  const itemSummary = (row.order.items || [])
                    .slice(0, 2)
                    .map((it) => `${it.productName} (${it.quantity})`)
                    .join(", ");
                  const extraItems = Math.max(0, (row.order.items?.length || 0) - 2);

                  return (
                    <tr
                      key={ordId}
                      onClick={() => row.isEligible && !isRunning && toggleSelectOrder(ordId)}
                      className={`transition-colors ${
                        !row.isEligible
                          ? "bg-slate-50/70 opacity-75"
                          : isChecked
                            ? "bg-emerald-50/60 hover:bg-emerald-50 cursor-pointer"
                            : "hover:bg-slate-50 cursor-pointer"
                      }`}
                    >
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!row.isEligible || isRunning}
                          onChange={() => toggleSelectOrder(ordId)}
                          className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{ordId}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatOrderDateTr(row.order.date)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <div
                          className="font-semibold text-slate-800 truncate"
                          title={row.customer?.companyName || row.order.customerName}
                        >
                          {row.customer?.companyName || row.customer?.name || row.order.customerName || "-"}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.taxNumber ? `VKN/TC: ${row.taxNumber}` : "VKN/TCKN tanımlı değil"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 max-w-[220px]">
                        <div className="text-slate-700 truncate" title={itemSummary}>
                          {itemSummary || "Kalem yok"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {row.order.items?.length || 0} kalem
                          {extraItems > 0 ? ` (+${extraItems} diğer)` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${getStatusBadgeClasses(row.order.status)}`}
                        >
                          {row.order.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${predictedChannelClass}`}
                        >
                          {predictedChannelLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-right">
                        <div className="font-mono font-bold text-slate-900">
                          {Number(row.order.total || 0).toLocaleString("tr-TR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                          {cur}
                        </div>
                        {isFx && (
                          <div className="text-[10px] text-indigo-600 font-medium">
                            TCMB → TL çevrilir
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-right">
                        {result ? (
                          result.status === "processing" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-semibold text-[11px]">
                              <RefreshCw size={11} className="animate-spin" /> İşleniyor...
                            </span>
                          ) : result.status === "success" ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                                <CheckCircle2 size={11} /> {result.message || "Başarılı"}
                              </span>
                              {result.documentId && (
                                <span className="text-[10px] font-mono text-slate-500 mt-0.5">
                                  {result.documentId}
                                </span>
                              )}
                            </div>
                          ) : result.status === "error" ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 font-semibold text-[11px] max-w-[210px] truncate"
                              title={result.message}
                            >
                              <AlertTriangle size={11} className="shrink-0" />
                              <span className="truncate">{result.message || "Hata"}</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Sırada...</span>
                          )
                        ) : row.existingInv ? (
                          <div className="inline-flex flex-col items-end">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold text-[11px]">
                              <FileText size={11} /> {row.existingInv.status || "Faturalandı"}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 mt-0.5">
                              {row.existingInv.id}
                            </span>
                          </div>
                        ) : row.blockReason ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-medium text-[11px] max-w-[200px] truncate"
                            title={row.blockReason}
                          >
                            <Ban size={11} className="shrink-0" />
                            <span className="truncate">{row.blockReason}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            Faturaya Hazır
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-slate-800">
              Seçili: <strong className="font-mono text-emerald-700">{selectedRows.length}</strong> /{" "}
              {uninvoicedEligibleCount} uygun sipariş
            </span>
            {totalsByCurrency.length > 0 && (
              <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-slate-800">
                Toplam:{" "}
                {totalsByCurrency
                  .map(
                    ([cur, amt]) =>
                      `${amt.toLocaleString("tr-TR", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} ${cur}`
                  )
                  .join(" + ")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => !isRunning && onClose()}
              disabled={isRunning}
              className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Kapat
            </button>
            <button
              type="button"
              onClick={handleStartConversion}
              disabled={isRunning || selectedRows.length === 0}
              className={`px-4 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:bg-slate-400 cursor-pointer ${
                actionMode === "send"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : actionMode === "queue"
                    ? "bg-indigo-600 hover:bg-indigo-700"
                    : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {isRunning ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>
                    İşleniyor ({progress.current}/{progress.total})...
                  </span>
                </>
              ) : actionMode === "send" ? (
                <>
                  <Send size={14} />
                  <span>Seçili Siparişleri Faturaya Çevir &amp; Gönder ({selectedRows.length})</span>
                </>
              ) : actionMode === "queue" ? (
                <>
                  <Layers size={14} />
                  <span>Seçili Siparişleri Faturaya Çevir &amp; Kuyruğa Al ({selectedRows.length})</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>Seçili Siparişlerden Taslak Oluştur ({selectedRows.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
