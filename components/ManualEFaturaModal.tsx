import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Search,
  Plus,
  Trash2,
  Send,
  Save,
  CheckCircle,
  AlertTriangle,
  Building2,
  User,
  FileText,
  Package,
  RefreshCw,
  RotateCcw,
  Percent,
  ShieldCheck,
  Zap,
  BedDouble,
  Landmark,
  Pill,
  Award,
  Globe,
  Scale,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Customer, Product, Settings, Order } from '../types';
import { apiFetch, invalidateApiCache } from '../lib/api';
import {
  fetchTcmbRateForCurrency,
  formatTcmbConversionNote,
  appendTcmbConversionNote,
  roundCurrency2,
  roundUnitPrice4,
} from '../lib/currency';
import {
  GibInvoiceTypeCode,
  GibScenarioCode,
  GIB_TEVKIFAT_CODES,
  GIB_EXCEPTION_CODES,
  GIB_SPECIAL_BASE_CODES,
  GIB_EXPORT_REGISTERED_CODES,
  GIB_SGK_TYPES,
  GIB_PHARMA_TRACKING_TYPES,
  GIB_INVESTMENT_INCENTIVE_CODES,
  getInvoiceTypeDef,
  getInvoiceTypesForChannel,
  getScenariosForChannel,
  normalizeGibScenario,
  isValidGibInvoiceType,
  getTevkifatByCode,
  getExceptionByCode,
  getSpecialBaseByCode,
  getExportRegisteredByCode,
  calculateWithholdingFromTax,
  GIB_UBL_UNIT_CATEGORIES,
  GIB_UBL_UNIT_CODES,
  resolveGibUnitCode,
} from '../lib/gibTaxCodes';
import {
  getActiveCustomers,
  getActiveProducts,
  findPassiveProducts,
  isCustomerActive,
  PASSIVE_CUSTOMER_MESSAGE,
} from '../lib/statusUtils';

export interface TaxpayerLookupResult {
  success: boolean;
  vknTckn?: string;
  isEFaturaUser: boolean;
  recommendedChannel?: 'E-Fatura' | 'E-Arşiv';
  defaultPkAlias?: string;
  title?: string;
  aliases?: Array<{ alias: string; title?: string; type?: string }>;
  error?: string;
}

export interface ManualEFaturaInitialSeed {
  taxNumber?: string;
  customerName?: string;
  taxpayerResult?: TaxpayerLookupResult | null;
}

interface ManualEFaturaModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  products: Product[];
  orders?: Order[];
  existingInvoices?: any[];
  settings: Settings;
  initialSeed?: ManualEFaturaInitialSeed | null;
  editingInvoice?: any | null;
  onInvoiceSaved: (savedRecord: any, mode: 'draft' | 'sent', oldId?: string) => void;
}

interface ManualInvoiceLine {
  id: string;
  productId?: string;
  code: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxRate: number;
  discount: number;
}

const TAX_RATE_OPTIONS = [20, 10, 1, 0];

const round2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const createEmptyLine = (): ManualInvoiceLine => ({
  id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  code: '',
  name: '',
  quantity: 1,
  unit: 'C62',
  unitPrice: 0,
  taxRate: 20,
  discount: 0,
});

const normalizeInvoiceType = (raw?: string): GibInvoiceTypeCode => {
  const upper = String(raw || 'SATIS').trim().toUpperCase();
  return isValidGibInvoiceType(upper) ? upper : 'SATIS';
};

export const ManualEFaturaModal: React.FC<ManualEFaturaModalProps> = ({
  isOpen,
  onClose,
  customers,
  products,
  orders = [],
  existingInvoices = [],
  settings,
  initialSeed,
  editingInvoice,
  onInvoiceSaved,
}) => {
  const isEditing = Boolean(editingInvoice);
  const activeCustomers = useMemo(() => getActiveCustomers(customers), [customers]);
  const activeProducts = useMemo(() => getActiveProducts(products), [products]);

  const referenceableInvoices = useMemo(
    () =>
      (existingInvoices || [])
        .filter((inv) => inv.id && (!editingInvoice || String(inv.id) !== String(editingInvoice.id)))
        .slice(0, 60),
    [existingInvoices, editingInvoice]
  );

  // Recipient & taxpayer state
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [taxOffice, setTaxOffice] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('İstanbul');
  const [district, setDistrict] = useState('Merkez');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Taxpayer query state
  const [isQueryingTaxpayer, setIsQueryingTaxpayer] = useState(false);
  const [taxpayerStatus, setTaxpayerStatus] = useState<TaxpayerLookupResult | null>(null);
  const [queriedTaxNumber, setQueriedTaxNumber] = useState('');
  const [queryError, setQueryError] = useState<string | null>(null);
  const [destinationUrn, setDestinationUrn] = useState('');
  const [sourceUrn, setSourceUrn] = useState('');
  const [ownGbAliases, setOwnGbAliases] = useState<string[]>([]);
  const [isFetchingOwnGb, setIsFetchingOwnGb] = useState(false);
  const [selectedPrefix, setSelectedPrefix] = useState('');
  const [efaturaPrefixes, setEfaturaPrefixes] = useState<Array<{ prefix: string; active: boolean; lastInvoiceId?: string }>>([]);
  const [earsivPrefixes, setEarsivPrefixes] = useState<Array<{ prefix: string; active: boolean; lastInvoiceId?: string }>>([]);

  // Invoice header details
  const [channel, setChannel] = useState<'E-Fatura' | 'E-Arşiv'>('E-Arşiv');
  const [scenario, setScenario] = useState<GibScenarioCode>('EARSIVFATURA');
  const [invoiceType, setInvoiceType] = useState<GibInvoiceTypeCode>('SATIS');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currency, setCurrency] = useState<'TRY' | 'USD' | 'EUR' | 'GBP'>('TRY');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [convertForeignToTry, setConvertForeignToTry] = useState<boolean>(true);
  const [isFetchingTcmbRate, setIsFetchingTcmbRate] = useState<boolean>(false);
  const [tcmbRateDate, setTcmbRateDate] = useState<string>('');
  const [pricesIncludeTax, setPricesIncludeTax] = useState<boolean>(false);
  const [notes, setNotes] = useState('');

  // Type-specific GİB fields
  const [exceptionCode, setExceptionCode] = useState('351');
  const [returnInvoiceNumber, setReturnInvoiceNumber] = useState('');
  const [returnInvoiceDate, setReturnInvoiceDate] = useState('');
  const [withholdingCode, setWithholdingCode] = useState('603');
  const [specialBaseCode, setSpecialBaseCode] = useState('812');
  const [specialBaseAmount, setSpecialBaseAmount] = useState<string>('');
  const [specialBaseTaxRate, setSpecialBaseTaxRate] = useState<number>(20);
  const [exportRegisteredCode, setExportRegisteredCode] = useState('701');
  const [exportRegisteredDiibNo, setExportRegisteredDiibNo] = useState('');
  const [accommodationTaxRate, setAccommodationTaxRate] = useState<number>(2);
  const [sgkInvoiceType, setSgkInvoiceType] = useState('SAGLIK_ECZ');
  const [sgkPartyCode, setSgkPartyCode] = useState('');
  const [sgkPartyName, setSgkPartyName] = useState('');
  const [sgkDocumentNo, setSgkDocumentNo] = useState('');
  const [invoicePeriodStart, setInvoicePeriodStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [invoicePeriodEnd, setInvoicePeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [halKunyeNo, setHalKunyeNo] = useState('');
  const [chargingStationId, setChargingStationId] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [pharmaTrackingType, setPharmaTrackingType] = useState('ILAC');
  const [pharmaTrackingCode, setPharmaTrackingCode] = useState('');
  const [investmentIncentiveCode, setInvestmentIncentiveCode] = useState('308');
  const [investmentIncentiveNo, setInvestmentIncentiveNo] = useState('');
  const [investmentIncentiveDate, setInvestmentIncentiveDate] = useState('');

  // Lines & product quick picker
  const [lines, setLines] = useState<ManualInvoiceLine[]>([createEmptyLine()]);
  const [productSearch, setProductSearch] = useState('');
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [activeStockLineId, setActiveStockLineId] = useState<string | null>(null);
  const [stockDropdownPos, setStockDropdownPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState<'draft' | 'send' | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  // Initialize form for Edit or Create whenever modal opens
  useEffect(() => {
    if (!isOpen) return;

    setProductSearch('');
    setShowProductPicker(false);
    setActiveStockLineId(null);
    setStockDropdownPos(null);
    setQueryError(null);
    setIsSubmitting(null);

    if (editingInvoice) {
      const linkedOrder = editingInvoice.orderId
        ? orders.find((o) => String(o.id) === String(editingInvoice.orderId))
        : undefined;
      const linkedCust = customers.find(
        (c) =>
          (editingInvoice.customerId && String(c.id) === String(editingInvoice.customerId)) ||
          (linkedOrder?.customerId && String(c.id) === String(linkedOrder.customerId)) ||
          (editingInvoice.customerName &&
            (c.companyName === editingInvoice.customerName || c.name === editingInvoice.customerName))
      );

      const resolvedTaxNo = String(
        editingInvoice.customerTaxNumber || linkedCust?.taxNumber || ''
      ).replace(/\D/g, '');
      const isEFat = String(editingInvoice.type || '').toLowerCase().includes('e-fatura');
      const initDate = editingInvoice.date ? String(editingInvoice.date).slice(0, 10) : todayIso;

      setSelectedCustomerId(linkedCust?.id ? String(linkedCust.id) : '');
      setTaxNumber(resolvedTaxNo);
      setCustomerName(
        String(editingInvoice.customerName || linkedCust?.companyName || linkedCust?.name || '')
      );
      setTaxOffice(String(editingInvoice.customerTaxOffice || linkedCust?.taxOffice || ''));
      setAddress(String(editingInvoice.customerAddress || linkedCust?.address || ''));
      setCity(String(editingInvoice.customerCity || linkedCust?.city || 'İstanbul'));
      setDistrict(String(editingInvoice.customerDistrict || linkedCust?.district || 'Merkez'));
      setEmail(String(editingInvoice.customerEmail || linkedCust?.email || ''));
      setPhone(String(editingInvoice.customerPhone || linkedCust?.phone || ''));

      setChannel(isEFat ? 'E-Fatura' : 'E-Arşiv');
      setScenario(normalizeGibScenario(editingInvoice.scenario, !isEFat));
      setDestinationUrn(String(editingInvoice.destinationUrn || ''));
      setSourceUrn(String((editingInvoice as any).sourceUrn || settings.efatura_gb_alias || ''));
      setInvoiceType(normalizeInvoiceType(editingInvoice.invoiceType));
      setExceptionCode(String(editingInvoice.exceptionCode || '351'));
      setReturnInvoiceNumber(String(editingInvoice.returnInvoiceNumber || ''));
      setReturnInvoiceDate(String(editingInvoice.returnInvoiceDate || '').slice(0, 10));
      setWithholdingCode(String(editingInvoice.withholdingCode || '603'));
      setSpecialBaseCode(String(editingInvoice.specialBaseCode || '812'));
      setSpecialBaseAmount(
        editingInvoice.specialBaseAmount !== undefined && Number(editingInvoice.specialBaseAmount) > 0
          ? String(editingInvoice.specialBaseAmount)
          : ''
      );
      setSpecialBaseTaxRate(
        Number.isFinite(Number(editingInvoice.specialBaseTaxRate))
          ? Number(editingInvoice.specialBaseTaxRate)
          : 20
      );
      setExportRegisteredCode(String(editingInvoice.exportRegisteredCode || '701'));
      setExportRegisteredDiibNo(String(editingInvoice.exportRegisteredDiibNo || ''));
      setAccommodationTaxRate(
        Number.isFinite(Number(editingInvoice.accommodationTaxRate))
          ? Number(editingInvoice.accommodationTaxRate)
          : 2
      );
      setSgkInvoiceType(String(editingInvoice.sgkInvoiceType || 'SAGLIK_ECZ'));
      setSgkPartyCode(String(editingInvoice.sgkPartyCode || ''));
      setSgkPartyName(String(editingInvoice.sgkPartyName || ''));
      setSgkDocumentNo(String(editingInvoice.sgkDocumentNo || ''));
      setInvoicePeriodStart(String(editingInvoice.invoicePeriodStart || initDate).slice(0, 10));
      setInvoicePeriodEnd(String(editingInvoice.invoicePeriodEnd || initDate).slice(0, 10));
      setHalKunyeNo(String(editingInvoice.halKunyeNo || ''));
      setChargingStationId(String(editingInvoice.chargingStationId || ''));
      setVehiclePlate(String(editingInvoice.vehiclePlate || ''));
      setPharmaTrackingType(String(editingInvoice.pharmaTrackingType || 'ILAC'));
      setPharmaTrackingCode(String(editingInvoice.pharmaTrackingCode || ''));
      setInvestmentIncentiveCode(String(editingInvoice.investmentIncentiveCode || '308'));
      setInvestmentIncentiveNo(String(editingInvoice.investmentIncentiveNo || ''));
      setInvestmentIncentiveDate(String(editingInvoice.investmentIncentiveDate || '').slice(0, 10));

      setInvoiceDate(initDate);
      const curr = String(editingInvoice.currency || 'TRY').toUpperCase();
      setCurrency((['TRY', 'USD', 'EUR', 'GBP'].includes(curr) ? curr : 'TRY') as any);
      setExchangeRate(Number(editingInvoice.exchangeRate) || 1);
      setNotes(String(editingInvoice.notes || editingInvoice.note || ''));
      setPricesIncludeTax(true);
      setTaxpayerStatus(null);
      setQueriedTaxNumber('');

      const rawItems =
        Array.isArray(editingInvoice.items) && editingInvoice.items.length > 0
          ? editingInvoice.items
          : Array.isArray(linkedOrder?.items) && linkedOrder.items.length > 0
            ? linkedOrder.items
            : [];

      if (rawItems.length > 0) {
        setLines(
          rawItems.map((it: any, idx: number) => ({
            id: `edit_line_${idx}_${Date.now()}`,
            productId: it.productId ? String(it.productId) : undefined,
            code: String(it.code || ''),
            name: String(it.productName || it.name || ''),
            quantity: Number(it.quantity) || 1,
            unit: resolveGibUnitCode(it.unit),
            unitPrice: Number(it.price ?? it.unitPrice ?? 0),
            taxRate: Number.isFinite(Number(it.taxRate)) ? Number(it.taxRate) : 20,
            discount: Number(it.discount ?? it.discountRate ?? 0),
          }))
        );
      } else {
        setLines([
          {
            id: `edit_line_0_${Date.now()}`,
            code: '',
            name: 'Ürün / Hizmet',
            quantity: 1,
            unit: 'C62',
            unitPrice: Number(editingInvoice.amount || editingInvoice.total || 0),
            taxRate: 20,
            discount: 0,
          },
        ]);
      }
      return;
    }

    // Create Mode Reset
    setSelectedCustomerId('');
    setTaxOffice('');
    setAddress('');
    setCity('İstanbul');
    setDistrict('Merkez');
    setEmail('');
    setPhone('');
    setInvoiceDate(todayIso);
    setCurrency('TRY');
    setExchangeRate(1);
    setInvoiceType('SATIS');
    setExceptionCode('351');
    setReturnInvoiceNumber('');
    setReturnInvoiceDate('');
    setWithholdingCode('603');
    setSpecialBaseCode('812');
    setSpecialBaseAmount('');
    setSpecialBaseTaxRate(20);
    setExportRegisteredCode('701');
    setExportRegisteredDiibNo('');
    setAccommodationTaxRate(2);
    setSgkInvoiceType('SAGLIK_ECZ');
    setSgkPartyCode('');
    setSgkPartyName('');
    setSgkDocumentNo('');
    setInvoicePeriodStart(todayIso);
    setInvoicePeriodEnd(todayIso);
    setHalKunyeNo('');
    setChargingStationId('');
    setVehiclePlate('');
    setPharmaTrackingType('ILAC');
    setPharmaTrackingCode('');
    setInvestmentIncentiveCode('308');
    setInvestmentIncentiveNo('');
    setInvestmentIncentiveDate('');
    setPricesIncludeTax(false);
    setNotes('');
    setLines([createEmptyLine()]);

    if (initialSeed?.taxNumber) {
      const clean = String(initialSeed.taxNumber).replace(/\D/g, '');
      setTaxNumber(clean);
      setCustomerName(initialSeed.customerName || initialSeed.taxpayerResult?.title || '');

      if (initialSeed.taxpayerResult?.success) {
        const res = initialSeed.taxpayerResult;
        setTaxpayerStatus(res);
        setQueriedTaxNumber(clean);
        if (res.isEFaturaUser) {
          setChannel('E-Fatura');
          setScenario('TICARIFATURA');
          setDestinationUrn(res.defaultPkAlias || res.aliases?.[0]?.alias || '');
        } else {
          setChannel('E-Arşiv');
          setScenario('EARSIVFATURA');
          setDestinationUrn('');
        }
      } else {
        setTaxpayerStatus(null);
        setQueriedTaxNumber('');
        setChannel('E-Arşiv');
        setScenario('EARSIVFATURA');
        setDestinationUrn('');
      }
    } else {
      setTaxNumber('');
      setCustomerName('');
      setTaxpayerStatus(null);
      setQueriedTaxNumber('');
      setChannel('E-Arşiv');
      setScenario('EARSIVFATURA');
      setDestinationUrn('');
    }
  }, [isOpen, editingInvoice, initialSeed]);

  const cleanTaxNumber = taxNumber.replace(/\D/g, '');
  const isTaxLenValid = cleanTaxNumber.length === 10 || cleanTaxNumber.length === 11;
  const isTaxpayerVerifiedForCurrent =
    Boolean(taxpayerStatus?.success) && queriedTaxNumber === cleanTaxNumber && isTaxLenValid;

  const hasIntegrationCreds = Boolean(
    settings?.efatura_username?.trim() && settings?.efatura_password?.trim()
  );

  const invoiceTypeDef = useMemo(() => getInvoiceTypeDef(invoiceType), [invoiceType]);
  const channelInvoiceTypes = useMemo(() => getInvoiceTypesForChannel(channel), [channel]);
  const channelScenarios = useMemo(() => getScenariosForChannel(channel), [channel]);

  const isReturnType = Boolean(invoiceTypeDef.requiresReturnRef);
  const isWithholdingType = Boolean(invoiceTypeDef.requiresWithholding);
  const isZeroKdvType = invoiceType === 'ISTISNA' || invoiceType === 'YATIRIMTESVIK';

  const selectedTevkifat = useMemo(
    () => (isWithholdingType ? getTevkifatByCode(withholdingCode) : undefined),
    [isWithholdingType, withholdingCode]
  );
  const selectedException = useMemo(
    () => (invoiceType === 'ISTISNA' ? getExceptionByCode(exceptionCode) : undefined),
    [invoiceType, exceptionCode]
  );
  const selectedSpecialBase = useMemo(
    () => (invoiceType === 'OZELMATRAH' ? getSpecialBaseByCode(specialBaseCode) : undefined),
    [invoiceType, specialBaseCode]
  );
  const selectedExportRegistered = useMemo(
    () => (invoiceType === 'IHRACKAYITLI' ? getExportRegisteredByCode(exportRegisteredCode) : undefined),
    [invoiceType, exportRegisteredCode]
  );

  const handleInvoiceTypeChange = (nextType: GibInvoiceTypeCode) => {
    setInvoiceType(nextType);
    const def = getInvoiceTypeDef(nextType);
    if (channel === 'E-Fatura' && def.recommendedScenario) {
      setScenario(def.recommendedScenario);
    }
    if (nextType === 'ISTISNA' || nextType === 'YATIRIMTESVIK') {
      setLines((prev) => prev.map((l) => ({ ...l, taxRate: 0 })));
    }
    if ((nextType === 'SARJ' || nextType === 'SARJANLIK') && !invoicePeriodStart) {
      setInvoicePeriodStart(invoiceDate || todayIso);
      setInvoicePeriodEnd(invoiceDate || todayIso);
    }
  };

  const fetchOwnSenderAliases = async (silent = true) => {
    if (!hasIntegrationCreds) return;
    setIsFetchingOwnGb(true);
    try {
      const credsBody = {
        username: settings.efatura_username || '',
        password: settings.efatura_password || '',
        apiKey: settings.efatura_apikey || '',
      };
      const [aliasRes, prefixRes] = await Promise.all([
        apiFetch('/api/kolayentegrasyon/aliases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...credsBody, autoSave: true, overwrite: false }),
        }),
        apiFetch('/api/kolayentegrasyon/prefixes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...credsBody, autoSave: true, overwrite: false }),
        }),
      ]);
      const [data, pData] = await Promise.all([aliasRes.json(), prefixRes.json()]);
      if (data?.success) {
        const gbList: string[] = Array.isArray(data.gbAliases) ? data.gbAliases : [];
        setOwnGbAliases(gbList);
        const preferred = data.defaultGbAlias || data.savedGbAlias || gbList[0] || '';
        if (preferred) {
          setSourceUrn((prev) => prev.trim() || preferred);
        }
      }
      if (pData?.success) {
        const efList = Array.isArray(pData.efaturaPrefixes) ? pData.efaturaPrefixes : [];
        const eaList = Array.isArray(pData.earsivPrefixes) ? pData.earsivPrefixes : [];
        setEfaturaPrefixes(efList);
        setEarsivPrefixes(eaList);
      }
      if (!silent) {
        if (data?.success || pData?.success) {
          toast.success('GB etiketi ve fatura serileri web servisten çekildi.');
        } else {
          toast.error(data?.error || pData?.error || 'Web servis bilgileri çekilemedi.');
        }
      }
    } catch (err: any) {
      if (!silent) toast.error('Web servis sorgulama hatası: ' + (err?.message || ''));
    } finally {
      setIsFetchingOwnGb(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const initGb = String((editingInvoice as any)?.sourceUrn || settings.efatura_gb_alias || '').trim();
    setSourceUrn(initGb);
    if (hasIntegrationCreds) {
      void fetchOwnSenderAliases(true);
    }
  }, [isOpen, hasIntegrationCreds, settings.efatura_gb_alias]);

  // Keep selectedPrefix aligned with channel & webservice prefixes
  useEffect(() => {
    if (!isOpen) return;
    const list = channel === 'E-Fatura' ? efaturaPrefixes : earsivPrefixes;
    const fallback = channel === 'E-Fatura'
      ? String(settings.prefix_efatura || 'ESL').trim().toUpperCase().slice(0, 3)
      : String(settings.prefix_earsiv || 'EAR').trim().toUpperCase().slice(0, 3);
    const activeFromWs = list.find((p) => p.active)?.prefix || list[0]?.prefix || '';
    setSelectedPrefix((prev) => {
      if (prev && list.some((p) => p.prefix === prev)) return prev;
      return activeFromWs || fallback;
    });
  }, [isOpen, channel, efaturaPrefixes, earsivPrefixes, settings.prefix_efatura, settings.prefix_earsiv]);

  const loadTcmbRate = async (
    targetCurrency: string,
    targetDate?: string,
    showToast = false
  ): Promise<number> => {
    if (!targetCurrency || targetCurrency === 'TRY') {
      setExchangeRate(1);
      setTcmbRateDate('');
      return 1;
    }
    setIsFetchingTcmbRate(true);
    try {
      const res = await fetchTcmbRateForCurrency(targetCurrency, targetDate || invoiceDate);
      if (res.success && res.rate > 0) {
        setExchangeRate(res.rate);
        setTcmbRateDate(res.date || targetDate || invoiceDate);
        if (showToast) {
          toast.success(`TCMB ${targetCurrency} kuru çekildi: 1 ${targetCurrency} = ${res.rate.toFixed(4)} ₺ (${res.date})`);
        }
        return res.rate;
      }
      if (showToast) {
        toast.error(res.error || `TCMB ${targetCurrency} kuru alınamadı.`);
      }
      return 0;
    } catch {
      if (showToast) toast.error('TCMB döviz kurlarına ulaşılamadı.');
      return 0;
    } finally {
      setIsFetchingTcmbRate(false);
    }
  };

  // Auto-fetch TCMB rate when modal opens with a foreign currency lacking a real rate
  useEffect(() => {
    if (!isOpen) return;
    if (currency === 'TRY') {
      setTcmbRateDate('');
      return;
    }
    if (!(Number(exchangeRate) > 0) || Number(exchangeRate) === 1) {
      void loadTcmbRate(currency, invoiceDate, false);
    }
  }, [isOpen, currency]);

  // Query GİB taxpayer status via backend KolayEntegrasyon endpoint
  const runTaxpayerQuery = async (vknOverride?: string): Promise<TaxpayerLookupResult | null> => {
    const targetVkn = String(vknOverride ?? taxNumber).replace(/\D/g, '');
    if (targetVkn.length !== 10 && targetVkn.length !== 11) {
      const msg = 'Mükellef sorgulamak için 10 haneli VKN veya 11 haneli TCKN giriniz.';
      setQueryError(msg);
      toast.error(msg);
      return null;
    }

    if (!hasIntegrationCreds) {
      const msg = 'Esila Efatura web servis bilgileri eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.';
      setQueryError(msg);
      toast.error(msg);
      return null;
    }

    setIsQueryingTaxpayer(true);
    setQueryError(null);

    try {
      const res = await apiFetch('/api/kolayentegrasyon/check-taxpayer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vkn: targetVkn,
          username: settings.efatura_username || '',
          password: settings.efatura_password || '',
          apiKey: settings.efatura_apikey || '',
        }),
      });
      const data: TaxpayerLookupResult = await res.json();

      if (!res.ok || !data.success) {
        const errMsg = data.error || 'Mükellef sorgulaması başarısız oldu.';
        setQueryError(errMsg);
        setTaxpayerStatus(null);
        setQueriedTaxNumber('');
        toast.error(errMsg);
        return null;
      }

      setTaxpayerStatus(data);
      setQueriedTaxNumber(targetVkn);

      if (data.isEFaturaUser) {
        setChannel('E-Fatura');
        const def = getInvoiceTypeDef(invoiceType);
        setScenario((prev) =>
          prev === 'EARSIVFATURA' ? (def.recommendedScenario || 'TICARIFATURA') : prev
        );
        setDestinationUrn(data.defaultPkAlias || data.aliases?.[0]?.alias || '');
        if (data.title && !customerName.trim()) {
          setCustomerName(data.title);
        }
        toast.success('E-Fatura mükellefi tespit edildi. Fatura E-Fatura olarak kesilecek.');
      } else {
        setChannel('E-Arşiv');
        setScenario('EARSIVFATURA');
        setDestinationUrn('');
        toast.success('E-Fatura mükellefi değil. Fatura E-Arşiv olarak kesilecek.');
      }

      return data;
    } catch (err: any) {
      const errMsg = 'Mükellef sorgulama hatası: ' + (err?.message || 'Bağlantı kurulamadı');
      setQueryError(errMsg);
      toast.error(errMsg);
      return null;
    } finally {
      setIsQueryingTaxpayer(false);
    }
  };

  // Select registered active customer and fill recipient fields
  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const cust = customers.find((c) => String(c.id) === String(custId));
    if (!cust) return;
    if (!isCustomerActive(cust)) {
      toast.error(PASSIVE_CUSTOMER_MESSAGE);
      setSelectedCustomerId('');
      return;
    }

    const cleaned = String(cust.taxNumber || '').replace(/\D/g, '');
    setTaxNumber(cleaned);
    setCustomerName(String(cust.companyName || cust.name || ''));
    setTaxOffice(String(cust.taxOffice || ''));
    setAddress(String(cust.address || ''));
    setCity(String(cust.city || 'İstanbul'));
    setDistrict(String(cust.district || 'Merkez'));
    setEmail(String(cust.email || ''));
    setPhone(String(cust.phone || ''));
    setTaxpayerStatus(null);
    setQueriedTaxNumber('');
    setQueryError(null);

    if ((cleaned.length === 10 || cleaned.length === 11) && hasIntegrationCreds) {
      void runTaxpayerQuery(cleaned);
    }
  };

  // Line helpers
  const maybeAutoSwitchToIstisna = (nextLines: ManualInvoiceLine[]) => {
    if (
      invoiceType === 'SATIS' &&
      nextLines.length > 0 &&
      nextLines.every((l) => Number(l.taxRate) === 0)
    ) {
      setInvoiceType('ISTISNA');
      setExceptionCode((prevCode) => prevCode || '351');
      toast.success('KDV %0 olduğu için fatura tipi otomatik olarak İstisna (ISTISNA) yapıldı.');
    }
  };

  const addLineFromProduct = (prod: Product) => {
    const lineTax = isZeroKdvType ? 0 : (Number.isFinite(Number(prod.taxRate)) ? Number(prod.taxRate) : 20);
    const newLine: ManualInvoiceLine = {
      id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: prod.id,
      code: String(prod.code || ''),
      name: String(prod.name || ''),
      quantity: 1,
      unit: resolveGibUnitCode(prod.unit),
      unitPrice: Number(prod.price || 0),
      taxRate: lineTax,
      discount: 0,
    };

    const nextLines =
      lines.length === 1 && !lines[0].name.trim() && lines[0].unitPrice === 0
        ? [newLine]
        : [...lines, newLine];
    setLines(nextLines);
    maybeAutoSwitchToIstisna(nextLines);
    setProductSearch('');
    setShowProductPicker(false);
  };

  const applyProductToLine = (lineId: string, prod: Product) => {
    const lineTax = isZeroKdvType ? 0 : (Number.isFinite(Number(prod.taxRate)) ? Number(prod.taxRate) : 20);
    const nextLines = lines.map((line) =>
      line.id === lineId
        ? {
            ...line,
            productId: prod.id,
            code: String(prod.code || ''),
            name: String(prod.name || ''),
            unit: resolveGibUnitCode(prod.unit),
            unitPrice: Number(prod.price || 0),
            taxRate: lineTax,
          }
        : line
    );
    setLines(nextLines);
    maybeAutoSwitchToIstisna(nextLines);
    setActiveStockLineId(null);
    setStockDropdownPos(null);
  };

  const openLineStockDropdown = (lineId: string, anchorEl: HTMLElement | null) => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > 240;
    const width = Math.min(Math.max(rect.width, 340), window.innerWidth - 24);
    const left = Math.min(rect.left, window.innerWidth - width - 12);
    setActiveStockLineId(lineId);
    setStockDropdownPos({
      top: openUpward ? Math.max(12, rect.top - 4) : rect.bottom + 4,
      left: Math.max(12, left),
      width,
      openUpward,
    });
  };

  const activeStockLine = useMemo(
    () => (activeStockLineId ? lines.find((l) => l.id === activeStockLineId) || null : null),
    [activeStockLineId, lines]
  );

  const inlineFilteredProducts = useMemo(() => {
    const q = (activeStockLine?.name || '').trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 15);
    return activeProducts
      .filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.code || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [activeProducts, activeStockLine?.name]);

  const updateLine = (id: string, patch: Partial<ManualInvoiceLine>) => {
    const nextLines = lines.map((line) => (line.id === id ? { ...line, ...patch } : line));
    setLines(nextLines);
    if (patch.taxRate === 0) {
      maybeAutoSwitchToIstisna(nextLines);
    }
  };

  const removeLine = (id: string) => {
    setLines((prev) => (prev.length <= 1 ? [createEmptyLine()] : prev.filter((l) => l.id !== id)));
  };

  // Live financial calculation matching server buildUblTrInvoiceXml across ALL 14 GİB types
  const totals = useMemo(() => {
    const parsedSpecialBase =
      invoiceType === 'OZELMATRAH' && Number(specialBaseAmount) > 0
        ? Math.max(0, Number(specialBaseAmount))
        : 0;
    const accRate =
      invoiceType === 'KONAKLAMAVERGISI' ? Math.max(0, Number(accommodationTaxRate) || 0) : 0;

    // Pass 1: compute net line amounts
    const preLines = lines.map((line) => {
      const qty = Math.max(0, Number(line.quantity) || 0);
      const rawRate = isZeroKdvType ? 0 : Math.max(0, Number(line.taxRate) || 0);
      const effectiveRate =
        invoiceType === 'OZELMATRAH' && parsedSpecialBase > 0
          ? Math.max(0, Number(specialBaseTaxRate) || 0)
          : rawRate;
      const discPct = Math.max(0, Math.min(100, Number(line.discount) || 0));
      const rawPrice = Math.max(0, Number(line.unitPrice) || 0);

      const netUnit =
        pricesIncludeTax && invoiceType !== 'OZELMATRAH'
          ? rawPrice / (1 + effectiveRate / 100)
          : rawPrice;
      const grossLineNet = netUnit * qty;
      const discountAmt = (grossLineNet * discPct) / 100;
      const netLine = Math.max(0, grossLineNet - discountAmt);

      return { line, qty, rate: effectiveRate, rawPrice, netUnit, discountAmt, netLine };
    });

    const sumNet = preLines.reduce((acc, p) => acc + p.netLine, 0);
    const cappedSpecialBase = parsedSpecialBase > 0 && sumNet > 0 ? Math.min(sumNet, parsedSpecialBase) : 0;

    let subTotal = 0;
    let totalDiscount = 0;
    let kdvTotal = 0;
    let accommodationTotal = 0;
    const taxBreakdown = new Map<number, { base: number; tax: number }>();

    const computedLines = preLines.map((p) => {
      const { line, rate, rawPrice, discountAmt, netLine } = p;
      const lineTaxable =
        invoiceType === 'OZELMATRAH' && cappedSpecialBase > 0 && sumNet > 0
          ? round2((netLine / sumNet) * cappedSpecialBase)
          : netLine;
      const lineTax = round2((lineTaxable * rate) / 100);
      const lineAccTax = accRate > 0 ? round2((netLine * accRate) / 100) : 0;
      const lineWithholding =
        selectedTevkifat && lineTax > 0
          ? round2((lineTax * selectedTevkifat.numerator) / selectedTevkifat.denominator)
          : 0;

      const lineGrand =
        invoiceType === 'IHRACKAYITLI'
          ? netLine
          : netLine + lineTax + lineAccTax - lineWithholding;

      subTotal += netLine;
      totalDiscount += discountAmt;
      kdvTotal += lineTax;
      accommodationTotal += lineAccTax;

      const prevBucket = taxBreakdown.get(rate) || { base: 0, tax: 0 };
      taxBreakdown.set(rate, {
        base: prevBucket.base + lineTaxable,
        tax: prevBucket.tax + lineTax,
      });

      const grossUnitForSend =
        invoiceType === 'OZELMATRAH'
          ? round2(rawPrice)
          : pricesIncludeTax
            ? round2(rawPrice)
            : round2(rawPrice * (1 + rate / 100));

      return {
        ...line,
        taxRate: rate,
        netLine: round2(netLine),
        lineTax,
        lineAccTax,
        lineWithholding,
        lineGrand: round2(lineGrand),
        grossUnitForSend,
      };
    });

    const roundedSub = round2(subTotal);
    const roundedKdv = round2(kdvTotal);
    const roundedAcc = round2(accommodationTotal);
    const roundedAllTax = round2(roundedKdv + roundedAcc);
    const roundedDisc = round2(totalDiscount);
    const taxInclusiveTotal = round2(roundedSub + roundedAllTax);

    const withholdingCalc = isWithholdingType
      ? calculateWithholdingFromTax(roundedKdv, withholdingCode)
      : { code: undefined, withholdingAmount: 0, payableTaxAmount: roundedKdv };

    const payableTotal =
      invoiceType === 'IHRACKAYITLI'
        ? roundedSub
        : round2(Math.max(0, taxInclusiveTotal - withholdingCalc.withholdingAmount));

    return {
      computedLines,
      subTotal: roundedSub,
      totalDiscount: roundedDisc,
      kdvTotal: roundedKdv,
      accommodationTotal: roundedAcc,
      taxTotal: roundedAllTax,
      taxInclusiveTotal,
      withholdingAmount: withholdingCalc.withholdingAmount,
      payableTaxTotal: invoiceType === 'IHRACKAYITLI' ? 0 : withholdingCalc.payableTaxAmount,
      grandTotal: payableTotal,
      cappedSpecialBase,
      taxBreakdown: Array.from(taxBreakdown.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([rate, vals]) => ({ rate, base: round2(vals.base), tax: round2(vals.tax) })),
    };
  }, [
    lines,
    pricesIncludeTax,
    invoiceType,
    isZeroKdvType,
    isWithholdingType,
    withholdingCode,
    selectedTevkifat,
    specialBaseAmount,
    specialBaseTaxRate,
    accommodationTaxRate,
  ]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 12);
    return activeProducts
      .filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.code || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [activeProducts, productSearch]);

  const currencySymbol =
    currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '₺';

  const formatMoney = (val: number) =>
    `${Number(val || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currencySymbol}`;

  const handleSubmit = async (mode: 'draft' | 'send') => {
    // 1. Validate recipient
    if ((mode === 'send' || !isEditing) && !isTaxLenValid) {
      toast.error('Lütfen geçerli 10 haneli VKN veya 11 haneli TCKN giriniz.');
      return;
    }
    if (!customerName.trim()) {
      toast.error('Lütfen alıcı ünvanı veya ad soyad giriniz.');
      return;
    }
    if (selectedCustomerId) {
      const linkedCust = customers.find((c) => String(c.id) === String(selectedCustomerId));
      if (linkedCust && !isCustomerActive(linkedCust)) {
        toast.error(PASSIVE_CUSTOMER_MESSAGE);
        return;
      }
    }

    // 2. Validate GİB invoice-type-specific required fields
    if (isReturnType) {
      if (!returnInvoiceNumber.trim()) {
        toast.error(`${invoiceTypeDef.shortLabel} faturası için iade edilecek fatura numarasını giriniz.`);
        return;
      }
      if (!returnInvoiceDate.trim()) {
        toast.error(`${invoiceTypeDef.shortLabel} faturası için iade edilecek fatura tarihini giriniz.`);
        return;
      }
    }
    if (isWithholdingType) {
      if (!selectedTevkifat) {
        toast.error('Tevkifatlı fatura için geçerli bir GİB tevkifat kodu seçiniz.');
        return;
      }
      if (totals.kdvTotal <= 0) {
        toast.error('Tevkifat uygulanabilmesi için en az bir kalemde KDV oranı %0’dan büyük olmalıdır.');
        return;
      }
    }
    if (invoiceType === 'ISTISNA' && !exceptionCode.trim()) {
      toast.error('İstisna faturası için GİB KDV istisna kodu seçiniz.');
      return;
    }
    if (invoiceType === 'OZELMATRAH' && !specialBaseCode.trim()) {
      toast.error('Özel Matrah faturası için GİB özel matrah kodu (801–812) seçiniz.');
      return;
    }
    if (invoiceType === 'IHRACKAYITLI' && !exportRegisteredCode.trim()) {
      toast.error('İhraç Kayıtlı fatura için GİB ihraç kayıtlı kodu (701–703) seçiniz.');
      return;
    }
    if (invoiceType === 'SGK') {
      if (!sgkDocumentNo.trim() && !sgkPartyCode.trim()) {
        toast.error('SGK faturası için Mükellef Kodu veya Döküm / Dosya No giriniz.');
        return;
      }
      if (!invoicePeriodStart || !invoicePeriodEnd) {
        toast.error('SGK faturası için dönem başlangıç ve bitiş tarihlerini giriniz.');
        return;
      }
    }
    if (invoiceType === 'SARJ' || invoiceType === 'SARJANLIK') {
      if (!invoicePeriodStart || !invoicePeriodEnd) {
        toast.error('Şarj faturası için dönem başlangıç ve bitiş tarihleri (InvoicePeriod) zorunludur.');
        return;
      }
      if (invoiceType === 'SARJANLIK' && !chargingStationId.trim()) {
        toast.error('Anlık Şarj (SARJANLIK) faturası için şarj ünitesi seri numarası zorunludur.');
        return;
      }
    }
    if (invoiceType === 'YATIRIMTESVIK' && !investmentIncentiveNo.trim()) {
      toast.error('Yatırım Teşvik faturası için Yatırım Teşvik Belge Numarasını giriniz.');
      return;
    }

    // 3. Validate lines
    const validLines = totals.computedLines.filter((l) => l.name.trim() && l.quantity > 0);
    if (validLines.length === 0) {
      toast.error('En az bir geçerli ürün veya hizmet satırı giriniz.');
      return;
    }
    if (totals.grandTotal <= 0 && totals.subTotal <= 0) {
      toast.error('Fatura toplam tutarı 0’dan büyük olmalıdır.');
      return;
    }
    const passiveUsed = findPassiveProducts(
      validLines.map((l) => l.productId),
      products
    );
    if (passiveUsed.length > 0) {
      toast.error(`Pasif ürünler faturalandırılamaz: ${passiveUsed.map((p) => p.name).join(', ')}`);
      return;
    }

    // 4. Enforce TCKN/VKN taxpayer verification before sending directly
    let resolvedChannel: 'E-Fatura' | 'E-Arşiv' = channel;
    let resolvedScenario: GibScenarioCode = scenario;
    let resolvedUrn = destinationUrn.trim();

    setIsSubmitting(mode);

    try {
      if (mode === 'send') {
        if (!hasIntegrationCreds) {
          toast.error('Esila Efatura bilgileri eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.');
          return;
        }
        if (!isTaxpayerVerifiedForCurrent) {
          const checkData = await runTaxpayerQuery(cleanTaxNumber);
          if (!checkData || !checkData.success) {
            toast.error('TCKN/VKN mükellef sorgusu tamamlanmadan fatura gönderilemez.');
            return;
          }
          resolvedChannel = checkData.isEFaturaUser ? 'E-Fatura' : 'E-Arşiv';
          resolvedScenario = checkData.isEFaturaUser
            ? (scenario === 'EARSIVFATURA' ? (invoiceTypeDef.recommendedScenario || 'TICARIFATURA') : scenario)
            : 'EARSIVFATURA';
          resolvedUrn = checkData.isEFaturaUser
            ? (resolvedUrn || checkData.defaultPkAlias || checkData.aliases?.[0]?.alias || '')
            : '';
        }
      }

      const isEArchive = resolvedChannel === 'E-Arşiv';
      const prefix = isEArchive
        ? String(settings.prefix_earsiv || 'EAR').trim().toUpperCase().slice(0, 3) || 'EAR'
        : String(settings.prefix_efatura || 'ESL').trim().toUpperCase().slice(0, 3) || 'ESL';
      const year = new Date().getFullYear();
      const targetId = isEditing
        ? String(editingInvoice.id)
        : `${prefix}${year}00${String(Date.now()).slice(-7)}`;

      const normalizedItems = validLines.map((l) => ({
        productId: l.productId || '',
        code: l.code || '',
        productName: l.name.trim(),
        name: l.name.trim(),
        quantity: l.quantity,
        unit: resolveGibUnitCode(l.unit),
        price: l.grossUnitForSend,
        taxRate: l.taxRate,
        discount: l.discount,
      }));

      const customerPayload = {
        id: selectedCustomerId || undefined,
        name: customerName.trim(),
        companyName: customerName.trim(),
        taxNumber: cleanTaxNumber,
        taxOffice: taxOffice.trim(),
        address: address.trim() || 'Merkez',
        city: city.trim() || 'İstanbul',
        district: district.trim() || 'Merkez',
        phone: phone.trim(),
        email: email.trim(),
        pkAlias: isEArchive ? '' : resolvedUrn,
      };

      // Auto-promote SATIS -> ISTISNA when KDV is 0, and auto-fetch TCMB rate if foreign currency has default rate
      const hasZeroKdv =
        totals.taxTotal === 0 || validLines.some((l) => Number(l.taxRate) === 0);
      const effectiveInvoiceType: GibInvoiceTypeCode =
        invoiceType === 'SATIS' && hasZeroKdv ? 'ISTISNA' : invoiceType;
      const effectiveExceptionCode =
        effectiveInvoiceType === 'ISTISNA'
          ? (exceptionCode || '351')
          : effectiveInvoiceType === 'YATIRIMTESVIK'
            ? investmentIncentiveCode
            : '';
      const effectiveExceptionReason =
        effectiveInvoiceType === 'ISTISNA'
          ? (getExceptionByCode(effectiveExceptionCode)?.name || 'KDV - İstisna Olmayan Diğer')
          : effectiveInvoiceType === 'YATIRIMTESVIK'
            ? 'Yatırım Teşvik Belgesi Kapsamında KDV İstisnası'
            : '';

      let effectiveExchangeRate = currency === 'TRY' ? 1 : Number(exchangeRate) || 0;
      let effectiveRateDate = tcmbRateDate || invoiceDate;
      const shouldConvertToTry =
        currency !== 'TRY' && convertForeignToTry && resolvedScenario !== 'IHRACAT';

      if (currency !== 'TRY' && (!(effectiveExchangeRate > 0) || effectiveExchangeRate === 1)) {
        const fetchedRes = await fetchTcmbRateForCurrency(currency, invoiceDate);
        if (fetchedRes.success && fetchedRes.rate > 0) {
          effectiveExchangeRate = fetchedRes.rate;
          effectiveRateDate = fetchedRes.date || invoiceDate;
          setExchangeRate(fetchedRes.rate);
          setTcmbRateDate(effectiveRateDate);
        } else if (shouldConvertToTry) {
          toast.error(
            fetchedRes.error ||
              `TCMB ${currency} kuru çekilemediği için fatura TL'ye çevrilemedi. Lütfen kuru manuel girin veya tekrar deneyin.`
          );
          return;
        } else if (!(effectiveExchangeRate > 0)) {
          effectiveExchangeRate = 1;
        }
      }

      const rateMultiplier = shouldConvertToTry ? effectiveExchangeRate : 1;
      const finalItems = shouldConvertToTry
        ? normalizedItems.map((it) => ({
            ...it,
            price: roundUnitPrice4(Number(it.price || 0) * rateMultiplier),
            netPrice: roundUnitPrice4(Number(it.netPrice || 0) * rateMultiplier),
          }))
        : normalizedItems;

      const finalSubTotal = shouldConvertToTry ? roundCurrency2(totals.subTotal * rateMultiplier) : totals.subTotal;
      const finalTaxTotal = shouldConvertToTry ? roundCurrency2(totals.taxTotal * rateMultiplier) : totals.taxTotal;
      const finalGrandTotal = shouldConvertToTry ? roundCurrency2(totals.grandTotal * rateMultiplier) : totals.grandTotal;
      const finalWithholdingAmount = shouldConvertToTry
        ? roundCurrency2(totals.withholdingAmount * rateMultiplier)
        : totals.withholdingAmount;
      const finalPayableTaxTotal = shouldConvertToTry
        ? roundCurrency2(totals.payableTaxTotal * rateMultiplier)
        : totals.payableTaxTotal;
      const finalSpecialBase = shouldConvertToTry
        ? roundCurrency2(totals.cappedSpecialBase * rateMultiplier)
        : totals.cappedSpecialBase;
      const finalAccommodationTotal = shouldConvertToTry
        ? roundCurrency2(totals.accommodationTotal * rateMultiplier)
        : totals.accommodationTotal;

      const tcmbNote =
        currency !== 'TRY' && effectiveExchangeRate > 0
          ? formatTcmbConversionNote({
              originalCurrency: currency,
              exchangeRate: effectiveExchangeRate,
              exchangeRateDate: effectiveRateDate,
              originalTotal: shouldConvertToTry ? roundCurrency2(totals.grandTotal) : undefined,
              tryTotal: shouldConvertToTry ? finalGrandTotal : undefined,
            })
          : '';
      const finalNotesText = appendTcmbConversionNote(notes, tcmbNote);
      const finalCurrency = shouldConvertToTry ? 'TRY' : currency;

      const baseInvoiceRecord: any = {
        ...(isEditing ? editingInvoice : {}),
        id: targetId,
        orderId: isEditing ? (editingInvoice.orderId || '') : '',
        customerId: selectedCustomerId || (isEditing ? editingInvoice.customerId : undefined),
        customerName: customerName.trim(),
        customerTaxNumber: cleanTaxNumber,
        customerTaxOffice: taxOffice.trim(),
        customerAddress: address.trim() || 'Merkez',
        customerCity: city.trim() || 'İstanbul',
        customerDistrict: district.trim() || 'Merkez',
        customerEmail: email.trim(),
        customerPhone: phone.trim(),
        amount: finalGrandTotal,
        subTotal: finalSubTotal,
        taxTotal: finalTaxTotal,
        total: finalGrandTotal,
        currency: finalCurrency,
        exchangeRate: effectiveExchangeRate,
        ...(shouldConvertToTry
          ? {
              originalCurrency: currency,
              originalTotal: roundCurrency2(totals.grandTotal),
              exchangeRateDate: effectiveRateDate,
            }
          : currency !== 'TRY'
            ? {
                exchangeRateDate: effectiveRateDate,
                convertToTry: false,
              }
            : {}),
        type: isEArchive ? 'E-Arşiv Fatura' : 'E-Fatura',
        scenario: isEArchive ? 'EARSIVFATURA' : resolvedScenario,
        invoiceType: effectiveInvoiceType,
        exceptionCode: effectiveExceptionCode,
        exceptionReason: effectiveExceptionReason,
        returnInvoiceNumber: isReturnType ? returnInvoiceNumber.trim() : '',
        returnInvoiceDate: isReturnType ? returnInvoiceDate.trim() : '',
        withholdingCode: isWithholdingType && selectedTevkifat ? selectedTevkifat.code : '',
        withholdingReason: isWithholdingType && selectedTevkifat ? selectedTevkifat.name : '',
        withholdingRate: isWithholdingType && selectedTevkifat ? selectedTevkifat.ratioLabel : '',
        withholdingAmount: isWithholdingType ? finalWithholdingAmount : 0,
        payableTaxTotal: finalPayableTaxTotal,
        specialBaseCode: invoiceType === 'OZELMATRAH' ? specialBaseCode : '',
        specialBaseReason: invoiceType === 'OZELMATRAH' ? (selectedSpecialBase?.name || '') : '',
        specialBaseAmount: invoiceType === 'OZELMATRAH' ? finalSpecialBase : 0,
        specialBaseTaxRate: invoiceType === 'OZELMATRAH' ? Number(specialBaseTaxRate) || 0 : 0,
        exportRegisteredCode: invoiceType === 'IHRACKAYITLI' ? exportRegisteredCode : '',
        exportRegisteredReason: invoiceType === 'IHRACKAYITLI' ? (selectedExportRegistered?.name || '') : '',
        exportRegisteredDiibNo: invoiceType === 'IHRACKAYITLI' ? exportRegisteredDiibNo.trim() : '',
        accommodationTaxRate: invoiceType === 'KONAKLAMAVERGISI' ? Number(accommodationTaxRate) || 0 : 0,
        accommodationTaxAmount: invoiceType === 'KONAKLAMAVERGISI' ? finalAccommodationTotal : 0,
        sgkInvoiceType: invoiceType === 'SGK' ? sgkInvoiceType : '',
        sgkPartyCode: invoiceType === 'SGK' ? sgkPartyCode.trim() : '',
        sgkPartyName: invoiceType === 'SGK' ? sgkPartyName.trim() : '',
        sgkDocumentNo: invoiceType === 'SGK' ? sgkDocumentNo.trim() : '',
        invoicePeriodStart:
          invoiceType === 'SGK' || invoiceType === 'SARJ' || invoiceType === 'SARJANLIK'
            ? invoicePeriodStart
            : '',
        invoicePeriodEnd:
          invoiceType === 'SGK' || invoiceType === 'SARJ' || invoiceType === 'SARJANLIK'
            ? invoicePeriodEnd
            : '',
        halKunyeNo: invoiceType === 'KOMISYONCU' ? halKunyeNo.trim() : '',
        chargingStationId:
          invoiceType === 'SARJ' || invoiceType === 'SARJANLIK' ? chargingStationId.trim() : '',
        vehiclePlate:
          invoiceType === 'SARJ' || invoiceType === 'SARJANLIK' ? vehiclePlate.trim().toUpperCase() : '',
        pharmaTrackingType: invoiceType === 'ILAC_TIBBICIHAZ' ? pharmaTrackingType : '',
        pharmaTrackingCode: invoiceType === 'ILAC_TIBBICIHAZ' ? pharmaTrackingCode.trim() : '',
        investmentIncentiveCode: invoiceType === 'YATIRIMTESVIK' ? investmentIncentiveCode : '',
        investmentIncentiveNo: invoiceType === 'YATIRIMTESVIK' ? investmentIncentiveNo.trim() : '',
        investmentIncentiveDate: invoiceType === 'YATIRIMTESVIK' ? investmentIncentiveDate.trim() : '',
        documentNoPrefix: selectedPrefix.trim().toUpperCase().slice(0, 3) || (isEArchive ? (settings.prefix_earsiv || 'EAR') : (settings.prefix_efatura || 'ESL')),
        sourceUrn: isEArchive ? '' : (sourceUrn.trim() || settings.efatura_gb_alias || ''),
        destinationUrn: isEArchive ? '' : resolvedUrn,
        date: invoiceDate,
        note: finalNotesText,
        notes: finalNotesText,
        items: finalItems,
        xmlContent: '',
        status: 'Taslak' as const,
      };

      if (mode === 'draft') {
        const saveRes = await apiFetch('/api/e_invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(baseInvoiceRecord),
        });
        if (!saveRes.ok) {
          const err = await saveRes.json().catch(() => ({}));
          throw new Error(err.error || 'Taslak fatura kaydedilemedi.');
        }
        invalidateApiCache();
        toast.success(
          isEditing
            ? `${baseInvoiceRecord.id} taslak faturası güncellendi.`
            : `${baseInvoiceRecord.type} (${invoiceTypeDef.shortLabel}) taslak olarak kaydedildi.`
        );
        onInvoiceSaved(baseInvoiceRecord, 'draft', isEditing ? String(editingInvoice.id) : undefined);
        onClose();
        return;
      }

      // Direct send to GİB / KolayEntegrasyon
      const sendRes = await apiFetch('/api/kolayentegrasyon/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice: baseInvoiceRecord,
          customer: customerPayload,
          items: finalItems,
          channel: resolvedChannel,
          autoDetectChannel: false,
          saveAsDraft: false,
          username: settings.efatura_username || '',
          password: settings.efatura_password || '',
          apiKey: settings.efatura_apikey || '',
        }),
      });
      const data = await sendRes.json();

      if (!sendRes.ok || !data.success) {
        toast.error('Fatura Gönderim Hatası: ' + (data.error || data.explanation || 'Bilinmeyen hata'));
        return;
      }

      const officialId = data.documentID || targetId;
      const finalChannelType = data.channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv Fatura';
      const sentRecord = {
        ...baseInvoiceRecord,
        id: officialId,
        uuid: data.documentUUID || '',
        type: finalChannelType,
        scenario: data.channel === 'E-Arşiv' ? 'EARSIVFATURA' : resolvedScenario,
        invoiceType: data.invoiceType || baseInvoiceRecord.invoiceType,
        currency: data.currency || baseInvoiceRecord.currency,
        exchangeRate: data.exchangeRate || baseInvoiceRecord.exchangeRate,
        ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
        ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
        ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
        ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
        status: 'Gönderildi' as const,
        xmlContent: data.xmlContent || '',
        sourceUrn: data.sourceUrn || sourceUrn || '',
        destinationUrn: data.destinationUrn || resolvedUrn || '',
        gibStatusCode: data.code || '0',
        gibStatusExplanation: data.explanation || 'Esila Efatura servisine iletildi.',
      };

      await apiFetch('/api/e_invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sentRecord),
      });
      if (isEditing && String(editingInvoice.id) !== String(officialId)) {
        await apiFetch(`/api/e_invoices/${encodeURIComponent(String(editingInvoice.id))}`, {
          method: 'DELETE',
        }).catch(() => {});
      }
      invalidateApiCache();

      toast.success(`${finalChannelType} (${invoiceTypeDef.shortLabel}) başarıyla kesildi. Belge No: ${officialId}`);
      onInvoiceSaved(sentRecord, 'sent', isEditing ? String(editingInvoice.id) : undefined);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Fatura işlenirken hata oluştu.');
    } finally {
      setIsSubmitting(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-efatura-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 id="manual-efatura-title" className="text-base font-semibold tracking-tight">
              {isEditing
                ? `Taslak Fatura Düzenle · ${editingInvoice.id}`
                : 'Manuel E-Fatura / E-Arşiv Oluştur'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Tüm GİB e-Fatura ve e-Arşiv fatura tipleri (UBL-TR 1.2) ile eksiksiz fatura düzenleyin ve gönderin
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting !== null}
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Kapat"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6"
          onScroll={() => {
            if (activeStockLineId) {
              setActiveStockLineId(null);
              setStockDropdownPos(null);
            }
          }}
        >
          {/* SECTION 1: TCKN / VKN Taxpayer Lookup & Recipient */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">01</span>
                <h4 className="text-sm font-semibold text-slate-900">
                  Alıcı Bilgileri &amp; TCKN / VKN Mükellef Sorgusu
                </h4>
              </div>
              {activeCustomers.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-500 whitespace-nowrap">Kayıtlı Cariden Doldur:</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-emerald-600 max-w-[230px]"
                  >
                    <option value="">Serbest / Manuel Giriş</option>
                    {activeCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName || c.name} {c.taxNumber ? `(${c.taxNumber})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* VKN/TCKN Query Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700">
                    TCKN (11 Hane) / VKN (10 Hane) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {cleanTaxNumber.length === 11
                      ? 'Şahıs (TCKN) · 11/11'
                      : cleanTaxNumber.length === 10
                        ? 'Tüzel (VKN) · 10/10'
                        : `${cleanTaxNumber.length} hane`}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={11}
                    value={taxNumber}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                      setTaxNumber(digits);
                      if (digits !== queriedTaxNumber) {
                        setTaxpayerStatus(null);
                        setQueryError(null);
                      }
                    }}
                    placeholder="10 haneli VKN veya 11 haneli TCKN"
                    className="flex-1 h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={isQueryingTaxpayer || !isTaxLenValid}
                    onClick={() => void runTaxpayerQuery()}
                    className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    {isQueryingTaxpayer ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      <Search size={14} />
                    )}
                    <span>{isQueryingTaxpayer ? 'Sorgulanıyor...' : 'Mükellef Sorgula'}</span>
                  </button>
                </div>
              </div>

              {/* Channel Resolution Status Box */}
              <div className="md:col-span-7">
                {isTaxpayerVerifiedForCurrent && taxpayerStatus ? (
                  <div
                    className={`h-10 px-3.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                      taxpayerStatus.isEFaturaUser
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-sky-50 border-sky-200 text-sky-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle
                        size={15}
                        className={taxpayerStatus.isEFaturaUser ? 'text-emerald-600 shrink-0' : 'text-sky-600 shrink-0'}
                      />
                      <span className="font-semibold whitespace-nowrap">
                        {taxpayerStatus.isEFaturaUser ? 'E-Fatura Mükellefi' : 'E-Arşiv Alıcısı'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {taxpayerStatus.isEFaturaUser
                          ? `Otomatik E-Fatura kesilecek${taxpayerStatus.title ? ` (${taxpayerStatus.title})` : ''}`
                          : 'GİB e-Fatura kaydı yok, E-Arşiv Fatura kesilecek'}
                      </span>
                    </div>
                  </div>
                ) : queryError ? (
                  <div className="min-h-10 px-3.5 py-2 rounded-lg border border-red-200 bg-red-50 text-red-800 flex items-center gap-2 text-xs">
                    <AlertTriangle size={15} className="shrink-0 text-red-600" />
                    <span className="truncate">{queryError}</span>
                  </div>
                ) : (
                  <div className="h-10 px-3.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 flex items-center gap-2 text-xs">
                    <AlertTriangle size={14} className="shrink-0 text-amber-600" />
                    <span className="truncate">
                      TCKN / VKN girip <strong>Mükellef Sorgula</strong> butonuna basın; kanal (E-Fatura / E-Arşiv) otomatik belirlenir.
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Webservice Series Prefix selector (both E-Fatura & E-Arşiv) */}
            {hasIntegrationCreds && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-2 text-xs text-slate-700">
                  <span className="font-semibold">
                    {channel === 'E-Fatura' ? 'E-Fatura Seri Öneki:' : 'E-Arşiv Seri Öneki:'}
                  </span>
                  {(channel === 'E-Fatura' ? efaturaPrefixes : earsivPrefixes).length > 0 ? (
                    <select
                      value={selectedPrefix}
                      onChange={(e) => setSelectedPrefix(e.target.value)}
                      className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:border-emerald-600"
                    >
                      {selectedPrefix && !(channel === 'E-Fatura' ? efaturaPrefixes : earsivPrefixes).some((p) => p.prefix === selectedPrefix) && (
                        <option value={selectedPrefix}>{selectedPrefix}</option>
                      )}
                      {(channel === 'E-Fatura' ? efaturaPrefixes : earsivPrefixes).map((p) => (
                        <option key={p.prefix} value={p.prefix}>
                          {p.prefix}{p.active ? '' : ' (Pasif)'}{p.lastInvoiceId ? ` • Son: ${p.lastInvoiceId}` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      maxLength={3}
                      value={selectedPrefix}
                      onChange={(e) => setSelectedPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                      className="w-20 h-8 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:border-emerald-600"
                      placeholder={channel === 'E-Fatura' ? 'ESL' : 'EAR'}
                    />
                  )}
                  <span className="text-[11px] text-slate-500 font-mono">
                    → {(selectedPrefix || (channel === 'E-Fatura' ? 'ESL' : 'EAR')).slice(0, 3)}{(invoiceDate || todayIso).slice(0, 4)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchOwnSenderAliases(false)}
                  disabled={isFetchingOwnGb}
                  className="text-xs text-emerald-700 hover:text-emerald-900 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <RefreshCw size={12} className={isFetchingOwnGb ? 'animate-spin' : ''} />
                  {isFetchingOwnGb ? 'Seriler Çekiliyor...' : 'Web Servisten Serileri Yenile'}
                </button>
              </div>
            )}

            {/* GB & PK Alias + Scenario Picker when E-Fatura */}
            {channel === 'E-Fatura' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg bg-emerald-50/50 border border-emerald-200/70">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Gönderici Birim (GB Etiketi)
                    </label>
                    {hasIntegrationCreds && (
                      <button
                        type="button"
                        onClick={() => void fetchOwnSenderAliases(false)}
                        disabled={isFetchingOwnGb}
                        className="text-[11px] text-emerald-700 hover:text-emerald-900 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <RefreshCw size={11} className={isFetchingOwnGb ? 'animate-spin' : ''} />
                        {isFetchingOwnGb ? 'Çekiliyor' : 'Çek'}
                      </button>
                    )}
                  </div>
                  {ownGbAliases.length > 1 ? (
                    <select
                      value={sourceUrn}
                      onChange={(e) => setSourceUrn(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                    >
                      {!ownGbAliases.includes(sourceUrn) && sourceUrn && (
                        <option value={sourceUrn}>{sourceUrn}</option>
                      )}
                      {ownGbAliases.map((gb) => (
                        <option key={gb} value={gb}>
                          {gb}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={sourceUrn}
                      onChange={(e) => setSourceUrn(e.target.value)}
                      placeholder="Web servisten otomatik çekilir..."
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Alıcı Posta Kutusu (PK Etiketi)
                  </label>
                  {taxpayerStatus?.aliases && taxpayerStatus.aliases.length > 0 ? (
                    <select
                      value={destinationUrn}
                      onChange={(e) => setDestinationUrn(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                    >
                      {taxpayerStatus.aliases.map((a) => (
                        <option key={a.alias} value={a.alias}>
                          {a.alias} {a.type ? `(${a.type})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={destinationUrn}
                      onChange={(e) => setDestinationUrn(e.target.value)}
                      placeholder="urn:mail:defaultpk@..."
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    E-Fatura Senaryosu (ProfileID)
                  </label>
                  <select
                    value={scenario === 'EARSIVFATURA' ? 'TICARIFATURA' : scenario}
                    onChange={(e) => setScenario(e.target.value as GibScenarioCode)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                  >
                    {channelScenarios.map((sc) => (
                      <option key={sc.code} value={sc.code}>
                        {sc.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Recipient Identity & Address Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alıcı Firma Ünvanı / Ad Soyad <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  {cleanTaxNumber.length === 11 ? (
                    <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  ) : (
                    <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  )}
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Örn: Yılmaz Teknoloji A.Ş. veya Ahmet Yılmaz"
                    className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vergi Dairesi</label>
                <input
                  type="text"
                  value={taxOffice}
                  onChange={(e) => setTaxOffice(e.target.value)}
                  placeholder="Örn: Kadıköy V.D."
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-Posta {channel === 'E-Arşiv' ? '(E-Arşiv İletimi)' : '(Opsiyonel)'}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="muhasebe@firma.com"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">İl</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="İstanbul"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">İlçe</label>
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Merkez"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Açık Adres</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Cadde, sokak, bina no..."
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          </section>

          {/* SECTION 2: Invoice Metadata + Dynamic GİB Panels for ALL 14 Invoice Types */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">02</span>
                <h4 className="text-sm font-semibold text-slate-900">Fatura Tipi &amp; Belge Bilgileri</h4>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPricesIncludeTax(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !pricesIncludeTax ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  KDV Hariç Fiyat
                </button>
                <button
                  type="button"
                  onClick={() => setPricesIncludeTax(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    pricesIncludeTax ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  KDV Dahil Fiyat
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fatura Kanalı</label>
                {isTaxpayerVerifiedForCurrent ? (
                  <div className="h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 flex items-center text-xs font-semibold text-slate-800">
                    {channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv Fatura'}
                  </div>
                ) : (
                  <select
                    value={channel}
                    onChange={(e) => {
                      const next = e.target.value as 'E-Fatura' | 'E-Arşiv';
                      setChannel(next);
                      setScenario(
                        next === 'E-Arşiv'
                          ? 'EARSIVFATURA'
                          : (invoiceTypeDef.recommendedScenario || 'TICARIFATURA')
                      );
                    }}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-emerald-600"
                  >
                    <option value="E-Arşiv">E-Arşiv Fatura</option>
                    <option value="E-Fatura">E-Fatura</option>
                  </select>
                )}
              </div>

              <div className="col-span-2 sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fatura Tipi (GİB InvoiceTypeCode)
                </label>
                <select
                  value={invoiceType}
                  onChange={(e) => handleInvoiceTypeChange(e.target.value as GibInvoiceTypeCode)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 font-semibold focus:outline-none focus:border-emerald-600"
                >
                  {channelInvoiceTypes.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fatura Tarihi</label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setInvoiceDate(nextDate);
                    if (currency !== 'TRY' && nextDate) {
                      void loadTcmbRate(currency, nextDate, false);
                    }
                  }}
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Para Birimi</label>
                <select
                  value={currency}
                  onChange={(e) => {
                    const next = e.target.value as 'TRY' | 'USD' | 'EUR' | 'GBP';
                    setCurrency(next);
                    if (next === 'TRY') {
                      setExchangeRate(1);
                      setTcmbRateDate('');
                    } else {
                      void loadTcmbRate(next, invoiceDate, true);
                    }
                  }}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600"
                >
                  <option value="TRY">TRY (₺)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
            </div>

            {/* Active GİB Type Summary Strip + Optional Exchange Rate */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <div className="flex items-center gap-2 text-slate-700 min-w-0">
                <span className="font-mono font-semibold text-slate-900">{invoiceTypeDef.code}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-600">{invoiceTypeDef.description}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {currency !== 'TRY' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">TCMB Kur (₺):</span>
                    <input
                      type="number"
                      min="0.0001"
                      step="0.0001"
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                      className="w-24 h-7 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={isFetchingTcmbRate}
                      onClick={() => void loadTcmbRate(currency, invoiceDate, true)}
                      className="h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                      title="TCMB Döviz Kurlarından Güncel Kuru Çek"
                    >
                      <RefreshCw size={11} className={isFetchingTcmbRate ? 'animate-spin' : ''} />
                      <span>TCMB'den Çek</span>
                    </button>
                    {tcmbRateDate && (
                      <span className="text-[10px] font-mono text-slate-500">
                        TCMB {tcmbRateDate}
                      </span>
                    )}
                    {scenario !== 'IHRACAT' && (
                      <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-900 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={convertForeignToTry}
                          onChange={(e) => setConvertForeignToTry(e.target.checked)}
                          className="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>TL'ye Çevirerek Kes</span>
                        {convertForeignToTry && Number(exchangeRate) > 0 && totals.grandTotal > 0 && (
                          <span className="font-mono font-bold text-emerald-700">
                            (≈ {(totals.grandTotal * Number(exchangeRate)).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺)
                          </span>
                        )}
                      </label>
                    )}
                  </div>
                )}
                <span className="text-[11px] font-mono text-slate-500">
                  Senaryo: <strong className="text-slate-800">{channel === 'E-Arşiv' ? 'EARSIVFATURA' : scenario}</strong>
                </span>
              </div>
            </div>

            {/* 1. IADE & TEVKIFATIADE Panel: Return Invoice Number & Date */}
            {isReturnType && (
              <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <RotateCcw size={14} className="text-amber-700" />
                    <span>İade Edilecek Fatura Referans Bilgileri (UBL-TR BillingReference)</span>
                  </div>
                  {referenceableInvoices.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const chosen = referenceableInvoices.find(
                          (inv) => String(inv.id) === e.target.value
                        );
                        if (chosen) {
                          setReturnInvoiceNumber(String(chosen.id));
                          setReturnInvoiceDate(
                            chosen.date ? String(chosen.date).slice(0, 10) : invoiceDate
                          );
                        }
                      }}
                      className="h-8 px-2.5 text-xs bg-white border border-amber-300 rounded-lg text-slate-700 focus:outline-none focus:border-amber-600 max-w-[260px]"
                    >
                      <option value="">Kayıtlı faturalardan hızlı seç...</option>
                      {referenceableInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.id} · {inv.customerName} ({String(inv.date || '').slice(0, 10)})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      İade Edilecek Fatura Numarası <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={returnInvoiceNumber}
                      onChange={(e) => setReturnInvoiceNumber(e.target.value.toUpperCase())}
                      placeholder="Örn: ESL2026000000123"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-amber-300 rounded-lg text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      İade Edilecek Fatura Tarihi <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={returnInvoiceDate}
                      onChange={(e) => setReturnInvoiceDate(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-amber-300 rounded-lg text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 2. TEVKIFAT & TEVKIFATIADE Panel: Official GİB Codes, Description & Live KDV Deduction */}
            {isWithholdingType && (
              <div className="p-4 rounded-lg bg-indigo-50/60 border border-indigo-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-950">
                    <Percent size={14} className="text-indigo-700" />
                    <span>
                      {invoiceType === 'TEVKIFATIADE'
                        ? 'Tevkifat İade — KDV Tevkifat Kodu ve İçeriği'
                        : 'KDV Tevkifat Kodu ve İçeriği'}
                    </span>
                  </div>
                  {selectedTevkifat && (
                    <span className="text-xs font-mono tabular-nums font-semibold text-indigo-800">
                      Kod {selectedTevkifat.code} · Oran: {selectedTevkifat.ratioLabel} (%{selectedTevkifat.percent} KDV düşülür)
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tevkifat Kodu Seçimi <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={withholdingCode}
                    onChange={(e) => setWithholdingCode(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-indigo-300 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600"
                  >
                    {GIB_TEVKIFAT_CODES.map((tc) => (
                      <option key={tc.code} value={tc.code}>
                        {tc.code} · [{tc.ratioLabel}] — {tc.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTevkifat && (
                  <div className="p-3 rounded-lg bg-white border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        {selectedTevkifat.code} — {selectedTevkifat.name}
                      </div>
                      <p className="text-slate-600 leading-relaxed">{selectedTevkifat.description}</p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
                      <div className="text-[11px] text-slate-500">
                        Düşülecek KDV ({selectedTevkifat.ratioLabel})
                      </div>
                      <div className="text-sm font-bold font-mono tabular-nums text-indigo-700">
                        -{formatMoney(totals.withholdingAmount)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. ISTISNA Panel: Full GİB Exception Catalog */}
            {invoiceType === 'ISTISNA' && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <ShieldCheck size={14} className="text-emerald-700" />
                  <span>KDV İstisna Muafiyet Kodu (KDV %0 Uygulanır)</span>
                </div>
                <select
                  value={exceptionCode}
                  onChange={(e) => setExceptionCode(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                >
                  {GIB_EXCEPTION_CODES.map((ec) => (
                    <option key={ec.code} value={ec.code}>
                      {ec.label}
                    </option>
                  ))}
                </select>
                {selectedException && (
                  <p className="text-xs text-slate-600 bg-white px-3 py-2 rounded-md border border-slate-200">
                    {selectedException.description}
                  </p>
                )}
              </div>
            )}

            {/* 4. OZELMATRAH Panel: Official 801–812 Special Tax Base */}
            {invoiceType === 'OZELMATRAH' && (
              <div className="p-4 rounded-lg bg-teal-50/60 border border-teal-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-950">
                  <Scale size={14} className="text-teal-700" />
                  <span>Özel Matrah Şekli (GİB Kodları 801–812)</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Özel Matrah Kodu <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={specialBaseCode}
                      onChange={(e) => setSpecialBaseCode(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-teal-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-600"
                    >
                      {GIB_SPECIAL_BASE_CODES.map((sc) => (
                        <option key={sc.code} value={sc.code}>
                          {sc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      KDV’ye Tabi Özel Matrah Tutarı ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={specialBaseAmount}
                      onChange={(e) => setSpecialBaseAmount(e.target.value)}
                      placeholder="Boş bırakılırsa satır tutarı baz alınır"
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-teal-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Matrah KDV %
                    </label>
                    <select
                      value={specialBaseTaxRate}
                      onChange={(e) => setSpecialBaseTaxRate(Number(e.target.value))}
                      className="w-full h-9 px-2 text-xs font-mono bg-white border border-teal-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-600"
                    >
                      {TAX_RATE_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          %{r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {selectedSpecialBase && (
                  <p className="text-xs text-slate-600 bg-white px-3 py-2 rounded-md border border-teal-100">
                    {selectedSpecialBase.description}
                  </p>
                )}
              </div>
            )}

            {/* 5. IHRACKAYITLI Panel: Export Registered (701–703) */}
            {invoiceType === 'IHRACKAYITLI' && (
              <div className="p-4 rounded-lg bg-sky-50/70 border border-sky-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-sky-950">
                    <Globe size={14} className="text-sky-700" />
                    <span>İhraç Kayıtlı Satış (KDV Hesaplanır, Alıcıdan Tahsil Edilmez)</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-sky-800">
                    Tecil-Terkin KDV: {formatMoney(totals.kdvTotal)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      İhraç Kayıtlı İstisna Kodu <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={exportRegisteredCode}
                      onChange={(e) => setExportRegisteredCode(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-sky-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    >
                      {GIB_EXPORT_REGISTERED_CODES.map((ec) => (
                        <option key={ec.code} value={ec.code}>
                          {ec.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      DİİB Belge No (Opsiyonel)
                    </label>
                    <input
                      type="text"
                      value={exportRegisteredDiibNo}
                      onChange={(e) => setExportRegisteredDiibNo(e.target.value.toUpperCase())}
                      placeholder="Örn: 2026/D1-00145"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-sky-300 rounded-lg text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>
                {selectedExportRegistered && (
                  <p className="text-xs text-slate-600 bg-white px-3 py-2 rounded-md border border-sky-100">
                    {selectedExportRegistered.description}
                  </p>
                )}
              </div>
            )}

            {/* 6. KONAKLAMAVERGISI Panel (GİB Code 0059) */}
            {invoiceType === 'KONAKLAMAVERGISI' && (
              <div className="p-4 rounded-lg bg-violet-50/60 border border-violet-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-violet-950">
                    <BedDouble size={14} className="text-violet-700" />
                    <span>Konaklama Vergisi (GİB Vergi Kodu: 0059)</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    KDV’ye ek olarak matrah üzerinden Konaklama Vergisi hesaplanır ve UBL-TR TaxSubtotal (0059) olarak eklenir.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Oran (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={accommodationTaxRate}
                      onChange={(e) => setAccommodationTaxRate(Number(e.target.value) || 0)}
                      className="w-20 h-9 px-2.5 text-xs font-mono tabular-nums text-right bg-white border border-violet-300 rounded-lg text-slate-900 focus:outline-none focus:border-violet-600"
                    />
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Hesaplanan 0059</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-violet-800">
                      +{formatMoney(totals.accommodationTotal)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 7. SGK Panel */}
            {invoiceType === 'SGK' && (
              <div className="p-4 rounded-lg bg-blue-50/60 border border-blue-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-950">
                  <Landmark size={14} className="text-blue-700" />
                  <span>SGK Faturası Bilgileri (Fatura Dönemi ve Ek Referanslar)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">SGK Fatura Türü</label>
                    <select
                      value={sgkInvoiceType}
                      onChange={(e) => setSgkInvoiceType(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      {GIB_SGK_TYPES.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      SGK Mükellef / Tesis Kodu <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={sgkPartyCode}
                      onChange={(e) => setSgkPartyCode(e.target.value)}
                      placeholder="Örn: 11340001"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Dosya / Döküm No <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={sgkDocumentNo}
                      onChange={(e) => setSgkDocumentNo(e.target.value)}
                      placeholder="Örn: 202604-00124"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Mükellef Adı (Opsiyonel)</label>
                    <input
                      type="text"
                      value={sgkPartyName}
                      onChange={(e) => setSgkPartyName(e.target.value)}
                      placeholder="Örn: Örnek Eczanesi / Sağlık Kurumu"
                      className="w-full h-9 px-3 text-xs bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Dönem Başlangıç Tarihi <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={invoicePeriodStart}
                      onChange={(e) => setInvoicePeriodStart(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Dönem Bitiş Tarihi <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={invoicePeriodEnd}
                      onChange={(e) => setInvoicePeriodEnd(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-blue-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 8. KOMISYONCU Panel */}
            {invoiceType === 'KOMISYONCU' && (
              <div className="p-4 rounded-lg bg-lime-50/60 border border-lime-200 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="text-xs text-slate-700">
                  <div className="font-semibold text-lime-950 mb-0.5">Komisyoncu / Hal Kayıt Sistemi (HKS)</div>
                  <p className="text-slate-600">
                    Hal Kayıt Sistemi (HKS) üzerinden üretilen künye numarasını girerek UBL-TR ek belge referansına ekleyebilirsiniz.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hal Künye Numarası</label>
                  <input
                    type="text"
                    value={halKunyeNo}
                    onChange={(e) => setHalKunyeNo(e.target.value)}
                    placeholder="Örn: 1234567890123456789"
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-lime-300 rounded-lg text-slate-900 focus:outline-none focus:border-lime-600"
                  />
                </div>
              </div>
            )}

            {/* 9. SARJ & SARJANLIK Panel */}
            {(invoiceType === 'SARJ' || invoiceType === 'SARJANLIK') && (
              <div className="p-4 rounded-lg bg-cyan-50/70 border border-cyan-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-cyan-950">
                  <Zap size={14} className="text-cyan-700" />
                  <span>
                    {invoiceType === 'SARJANLIK'
                      ? 'Anlık Elektrikli Araç Şarj Bilgileri (InvoicePeriod & SerialID)'
                      : 'Elektrikli Araç Şarj Hizmeti Bilgileri (InvoicePeriod)'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Şarj Dönemi Başlangıç <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={invoicePeriodStart}
                      onChange={(e) => setInvoicePeriodStart(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-cyan-300 rounded-lg text-slate-900 focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Şarj Dönemi Bitiş <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={invoicePeriodEnd}
                      onChange={(e) => setInvoicePeriodEnd(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-cyan-300 rounded-lg text-slate-900 focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      İstasyon / Şarj Ünitesi Seri No {invoiceType === 'SARJANLIK' && <span className="text-red-500">*</span>}
                    </label>
                    <input
                      type="text"
                      value={chargingStationId}
                      onChange={(e) => setChargingStationId(e.target.value.toUpperCase())}
                      placeholder="Örn: TR-EVCS-00482"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-cyan-300 rounded-lg text-slate-900 focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Araç Plakası</label>
                    <input
                      type="text"
                      value={vehiclePlate}
                      onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                      placeholder="Örn: 34 ABC 123"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-cyan-300 rounded-lg text-slate-900 focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 10. ILAC_TIBBICIHAZ Panel */}
            {invoiceType === 'ILAC_TIBBICIHAZ' && (
              <div className="p-4 rounded-lg bg-rose-50/60 border border-rose-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-950">
                  <Pill size={14} className="text-rose-700" />
                  <span>İlaç ve Tıbbi Cihaz (İTS / ÜTS AdditionalItemIdentification)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Takip Sistemi Türü</label>
                    <select
                      value={pharmaTrackingType}
                      onChange={(e) => setPharmaTrackingType(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-rose-300 rounded-lg text-slate-900 focus:outline-none focus:border-rose-600"
                    >
                      {GIB_PHARMA_TRACKING_TYPES.map((pt) => (
                        <option key={pt.code} value={pt.code}>
                          {pt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      İTS GTIN / ÜTS Barkod / Lot No
                    </label>
                    <input
                      type="text"
                      value={pharmaTrackingCode}
                      onChange={(e) => setPharmaTrackingCode(e.target.value)}
                      placeholder="Örn: 08699514090012"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-rose-300 rounded-lg text-slate-900 focus:outline-none focus:border-rose-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 11. YATIRIMTESVIK Panel */}
            {invoiceType === 'YATIRIMTESVIK' && (
              <div className="p-4 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
                  <Award size={14} className="text-emerald-700" />
                  <span>Yatırım Teşvik Belgesi Kapsamında KDV İstisnalı Fatura (KDV %0)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">İstisna Kodu</label>
                    <select
                      value={investmentIncentiveCode}
                      onChange={(e) => setInvestmentIncentiveCode(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                    >
                      {GIB_INVESTMENT_INCENTIVE_CODES.map((ic) => (
                        <option key={ic.code} value={ic.code}>
                          {ic.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Yatırım Teşvik Belge No <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={investmentIncentiveNo}
                      onChange={(e) => setInvestmentIncentiveNo(e.target.value.toUpperCase())}
                      placeholder="Örn: 548921"
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Belge Tarihi</label>
                    <input
                      type="date"
                      value={investmentIncentiveDate}
                      onChange={(e) => setInvestmentIncentiveDate(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* SECTION 3: Invoice Lines */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">03</span>
                <h4 className="text-sm font-semibold text-slate-900">Mal / Hizmet Kalemleri</h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowProductPicker((v) => !v)}
                  className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Package size={13} />
                  <span>Stoktan Ürün Ekle</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLines((prev) => [...prev, { ...createEmptyLine(), taxRate: isZeroKdvType ? 0 : 20 }])}
                  className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Plus size={13} />
                  <span>Serbest Satır Ekle</span>
                </button>
              </div>
            </div>

            {/* Active Product Quick Picker */}
            {showProductPicker && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Aktif ürünlerde ara (ad, stok kodu veya barkod)..."
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg">
                  {filteredProducts.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500 text-center">Eşleşen aktif ürün bulunamadı.</div>
                  ) : (
                    filteredProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addLineFromProduct(p)}
                        className="w-full px-3 py-2 text-left hover:bg-emerald-50 transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800">{p.name}</span>
                          <span className="text-slate-400 ml-2 font-mono">{p.code}</span>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                          {Number(p.price || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺ · Stok: {p.stock}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Lines Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Mal / Hizmet Açıklaması (Stoktan Seç veya Yaz)</th>
                    <th className="py-2.5 px-2 w-20 text-right">Miktar</th>
                    <th className="py-2.5 px-2 w-36">Birim (GİB UBL)</th>
                    <th className="py-2.5 px-2 w-28 text-right">
                      Birim Fiyat ({pricesIncludeTax && invoiceType !== 'OZELMATRAH' ? 'Dahil' : 'Hariç'})
                    </th>
                    <th className="py-2.5 px-2 w-20 text-right">İsk. %</th>
                    <th className="py-2.5 px-2 w-20 text-right">KDV %</th>
                    <th className="py-2.5 px-3 w-36 text-right">
                      {isWithholdingType || invoiceType === 'IHRACKAYITLI' ? 'Ödenecek Satır' : 'Satır Toplamı'}
                    </th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {totals.computedLines.map((line) => (
                    <tr key={line.id} className="bg-white">
                      <td className="p-2">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={line.name}
                            onFocus={(e) => openLineStockDropdown(line.id, e.currentTarget)}
                            onChange={(e) => {
                              updateLine(line.id, {
                                name: e.target.value,
                                productId: undefined,
                                code: '',
                              });
                              openLineStockDropdown(line.id, e.currentTarget);
                            }}
                            onBlur={() => {
                              setTimeout(() => {
                                setActiveStockLineId((curr) => (curr === line.id ? null : curr));
                              }, 150);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' || e.key === 'Enter') {
                                setActiveStockLineId(null);
                                setStockDropdownPos(null);
                              }
                            }}
                            placeholder="Stoktan ara veya serbest mal/hizmet adı yaz..."
                            className="w-full h-8 pl-2.5 pr-16 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600"
                          />
                          <div className="absolute right-1.5 flex items-center gap-1">
                            {line.productId ? (
                              <span
                                title={`Stok Kodu: ${line.code || line.productId}`}
                                className="px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded"
                              >
                                Stok
                              </span>
                            ) : line.name.trim() ? (
                              <span
                                title="Stok dışı serbest kalem"
                                className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 rounded"
                              >
                                Manuel
                              </span>
                            ) : null}
                            <button
                              type="button"
                              tabIndex={-1}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                const inputEl = e.currentTarget.parentElement?.previousElementSibling as HTMLElement | null;
                                if (activeStockLineId === line.id) {
                                  setActiveStockLineId(null);
                                  setStockDropdownPos(null);
                                } else {
                                  openLineStockDropdown(line.id, inputEl || e.currentTarget);
                                  inputEl?.focus();
                                }
                              }}
                              className="p-1 text-slate-400 hover:text-emerald-700 rounded cursor-pointer"
                              title="Stoklardan seç"
                            >
                              <Package size={13} />
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={line.quantity}
                          onChange={(e) => updateLine(line.id, { quantity: Number(e.target.value) })}
                          className="w-full h-8 px-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={resolveGibUnitCode(line.unit)}
                          onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                          className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-emerald-600"
                        >
                          {GIB_UBL_UNIT_CATEGORIES.map((category) => (
                            <optgroup key={category} label={category}>
                              {GIB_UBL_UNIT_CODES.filter((u) => u.category === category).map((u) => (
                                <option key={u.code} value={u.code}>
                                  {u.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitPrice}
                          onChange={(e) => updateLine(line.id, { unitPrice: Number(e.target.value) })}
                          className="w-full h-8 px-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={line.discount}
                          onChange={(e) => updateLine(line.id, { discount: Number(e.target.value) })}
                          className="w-full h-8 px-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-emerald-600"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={line.taxRate}
                          disabled={isZeroKdvType}
                          onChange={(e) => updateLine(line.id, { taxRate: Number(e.target.value) })}
                          className="w-full h-8 px-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-emerald-600"
                        >
                          {TAX_RATE_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              %{r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2 text-right font-mono tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap">
                        <div>{formatMoney(line.lineGrand)}</div>
                        {isWithholdingType && line.lineWithholding > 0 && (
                          <div className="text-[10px] font-normal text-indigo-600">
                            Tevkifat: -{formatMoney(line.lineWithholding)}
                          </div>
                        )}
                        {invoiceType === 'KONAKLAMAVERGISI' && line.lineAccTax > 0 && (
                          <div className="text-[10px] font-normal text-violet-600">
                            Konaklama: +{formatMoney(line.lineAccTax)}
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                          title="Satırı sil"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Notes & Financial Summary */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-1">
              <div className="md:col-span-7">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fatura Notu (Fatura üzerinde görünür)
                </label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ödeme şartı, banka IBAN veya teslimat açıklaması..."
                  className="w-full p-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-emerald-600 resize-none"
                />
              </div>

              <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Ara Toplam (KDV Hariç)</span>
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {formatMoney(totals.subTotal)}
                  </span>
                </div>
                {totals.totalDiscount > 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Toplam İskonto</span>
                    <span className="font-mono tabular-nums font-medium text-red-600">
                      -{formatMoney(totals.totalDiscount)}
                    </span>
                  </div>
                )}
                {invoiceType === 'OZELMATRAH' && totals.cappedSpecialBase > 0 && (
                  <div className="flex items-center justify-between text-teal-800">
                    <span>Özel Matrah Tutarı ({specialBaseCode})</span>
                    <span className="font-mono tabular-nums font-medium">
                      {formatMoney(totals.cappedSpecialBase)}
                    </span>
                  </div>
                )}
                {totals.taxBreakdown.map((tb) => (
                  <div key={tb.rate} className="flex items-center justify-between text-slate-600">
                    <span>Hesaplanan KDV (%{tb.rate})</span>
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {formatMoney(tb.tax)}
                    </span>
                  </div>
                ))}
                {invoiceType === 'KONAKLAMAVERGISI' && totals.accommodationTotal > 0 && (
                  <div className="flex items-center justify-between text-violet-800 font-medium">
                    <span>Konaklama Vergisi (0059 · %{accommodationTaxRate})</span>
                    <span className="font-mono tabular-nums font-semibold">
                      +{formatMoney(totals.accommodationTotal)}
                    </span>
                  </div>
                )}
                {invoiceType === 'IHRACKAYITLI' && totals.kdvTotal > 0 && (
                  <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-sky-800 font-medium">
                    <span>Tecil-Terkin KDV (Tahsil Edilmez)</span>
                    <span className="font-mono tabular-nums font-semibold">
                      -{formatMoney(totals.kdvTotal)}
                    </span>
                  </div>
                )}
                {isWithholdingType && selectedTevkifat && (
                  <>
                    <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-indigo-700 font-medium">
                      <span>
                        Tevkif Edilen KDV ({selectedTevkifat.code} · {selectedTevkifat.ratioLabel})
                      </span>
                      <span className="font-mono tabular-nums font-semibold">
                        -{formatMoney(totals.withholdingAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-700">
                      <span>Tahsil Edilecek KDV</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatMoney(totals.payableTaxTotal)}
                      </span>
                    </div>
                  </>
                )}

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-slate-900">
                  <span>
                    {isWithholdingType || invoiceType === 'IHRACKAYITLI'
                      ? 'Ödenecek Toplam'
                      : 'Genel Toplam'}
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatMoney(totals.grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 flex items-center gap-1.5">
            <FileText size={14} className="text-slate-400 shrink-0" />
            <span>
              {isTaxpayerVerifiedForCurrent
                ? `Sorgu doğrulandı · ${channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv Fatura'} (${invoiceTypeDef.code})`
                : `Gönderim öncesi TCKN/VKN mükellef sorgusu otomatik doğrulanır · Tip: ${invoiceTypeDef.code}`}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={isSubmitting !== null}
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors"
            >
              İptal
            </button>
            <button
              type="button"
              disabled={isSubmitting !== null}
              onClick={() => void handleSubmit('draft')}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
            >
              <Save size={14} />
              <span>
                {isSubmitting === 'draft'
                  ? 'Kaydediliyor...'
                  : isEditing
                    ? 'Değişiklikleri Kaydet'
                    : 'Taslak Kaydet'}
              </span>
            </button>
            <button
              type="button"
              disabled={isSubmitting !== null}
              onClick={() => void handleSubmit('send')}
              className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 shadow-sm"
            >
              <Send size={14} />
              <span>
                {isSubmitting === 'send'
                  ? 'Gönderiliyor...'
                  : isTaxpayerVerifiedForCurrent
                    ? `${channel === 'E-Fatura' ? 'E-Fatura' : 'E-Arşiv'} Kes & Gönder`
                    : 'Sorgula & Faturayı Kes'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Floating Stock Combobox Dropdown (never clipped by table overflow) */}
      {activeStockLine && stockDropdownPos && (
        <div
          style={{
            position: 'fixed',
            top: stockDropdownPos.openUpward ? undefined : stockDropdownPos.top,
            bottom: stockDropdownPos.openUpward ? window.innerHeight - stockDropdownPos.top : undefined,
            left: stockDropdownPos.left,
            width: stockDropdownPos.width,
          }}
          className="z-[70] bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-medium text-slate-700">Stoklardan Seç veya Manuel Yaz</span>
            <span className="font-mono">{inlineFilteredProducts.length} kayıt</span>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
            {inlineFilteredProducts.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500">
                Stokta eşleşen ürün bulunamadı. Yazdığınız açıklama serbest kalem olarak kullanılacaktır.
              </div>
            ) : (
              inlineFilteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyProductToLine(activeStockLine.id, p)}
                  className="w-full px-3 py-2 text-left hover:bg-emerald-50 transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 truncate">{p.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">
                      {p.code ? `Kod: ${p.code}` : 'Stok Kartı'} · Birim: {resolveGibUnitCode(p.unit)} · KDV %{Number.isFinite(Number(p.taxRate)) ? Number(p.taxRate) : 20}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums font-semibold text-emerald-700">
                      {Number(p.price || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">Stok: {p.stock}</div>
                  </div>
                </button>
              ))
            )}
          </div>
          {activeStockLine.name.trim() && (
            <button
              type="button"
              onClick={() => {
                setActiveStockLineId(null);
                setStockDropdownPos(null);
              }}
              className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border-t border-slate-200 text-left text-xs text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} className="text-emerald-600 shrink-0" />
              <span className="truncate">
                Stok dışı serbest kalem olarak kullan: <strong className="text-slate-900">"{activeStockLine.name.trim()}"</strong>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
