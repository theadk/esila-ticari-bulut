import React, { useEffect, useState } from 'react';
import {
  Truck,
  X,
  Building2,
  RefreshCw,
  UserCheck,
  MapPin,
  Package,
  Trash2,
  ShieldCheck,
  Send,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../lib/store';
import { EDespatch, EDespatchDriver, EDespatchItem } from '../types';

export interface DespatchPrefixOption {
  prefix: string;
  rawKey?: string;
  active?: boolean;
  lastDespatchId?: string;
  nextSequence?: string;
}

const GIB_VIRTUAL_DESPATCH_PK = 'urn:mail:irsaliyepk@gib.gov.tr';

const UNIT_OPTIONS = [
  'Adet',
  'Kg',
  'Gr',
  'Ton',
  'Metre',
  'Litre',
  'Koli',
  'Kutu',
  'Paket',
  'Palet',
  'Takım',
  'm2',
  'm3',
];

export interface QuickEDespatchPrefill {
  sourceLabel?: string;
  orderId?: string;
  customerId?: string;
  customerName?: string;
  customerTaxNumber?: string;
  customerTaxOffice?: string;
  customerAddress?: string;
  customerCity?: string;
  customerDistrict?: string;
  deliveryAddress?: {
    street?: string;
    district?: string;
    city?: string;
    postalZone?: string;
  };
  items?: EDespatchItem[];
  notes?: string;
  transportMode?: 'own' | 'carrier';
  carrierName?: string;
  isInternalTransfer?: boolean;
}

interface QuickEDespatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: QuickEDespatchPrefill | null;
  onSuccess?: (despatch: EDespatch) => void;
}

function getTenantHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
    'x-user-id': localStorage.getItem('esila_user_id') || '',
  };
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function nowTimeHHMMSS() {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function generateDraftDespatchId(prefix: string) {
  const cleanPrefix = (prefix || 'IRS').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'IRS';
  const yr = new Date().getFullYear();
  const rnd = String(Math.floor(100000 + Math.random() * 900000));
  return `${cleanPrefix}${yr}TAS${rnd}`;
}

export const QuickEDespatchModal: React.FC<QuickEDespatchModalProps> = ({
  isOpen,
  onClose,
  prefill,
  onSuccess,
}) => {
  const store = useAppStore();
  const settings = store.settings;
  const customers = store.customers || [];
  const products = store.products || [];

  const hasCredentials = Boolean(
    settings?.efatura_username?.trim() && settings?.efatura_password?.trim()
  );

  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerTaxNumber, setCustomerTaxNumber] = useState('');
  const [customerTaxOffice, setCustomerTaxOffice] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerCity, setCustomerCity] = useState('İstanbul');
  const [customerDistrict, setCustomerDistrict] = useState('Merkez');
  const [destinationUrn, setDestinationUrn] = useState('');
  const [isVirtualPk, setIsVirtualPk] = useState(false);
  const [recipientPkOptions, setRecipientPkOptions] = useState<string[]>([]);
  const [isCheckingRecipient, setIsCheckingRecipient] = useState(false);
  const [recipientCheckMsg, setRecipientCheckMsg] = useState<string | null>(null);

  const [despatchType, setDespatchType] = useState<'SEVK' | 'MATBUDAN'>('SEVK');
  const [prefix, setPrefix] = useState(settings?.prefix_eirsaliye || 'IRS');
  const [prefixOptions, setPrefixOptions] = useState<DespatchPrefixOption[]>([]);
  const [isFetchingPrefixes, setIsFetchingPrefixes] = useState(false);
  const [prefixSourceHint, setPrefixSourceHint] = useState<string | null>(null);
  const [date, setDate] = useState(todayISO());
  const [issueTime, setIssueTime] = useState(nowTimeHHMMSS());
  const [actualDate, setActualDate] = useState(todayISO());
  const [actualTime, setActualTime] = useState(nowTimeHHMMSS());
  const [orderId, setOrderId] = useState('');
  const [transportMode, setTransportMode] = useState<'own' | 'carrier'>('own');
  const [licensePlate, setLicensePlate] = useState('');
  const [trailerPlate, setTrailerPlate] = useState('');
  const [drivers, setDrivers] = useState<EDespatchDriver[]>([
    { firstName: '', familyName: '', nationalityId: '' },
  ]);
  const [carrierName, setCarrierName] = useState('');
  const [carrierVkn, setCarrierVkn] = useState('');
  const [carrierCity, setCarrierCity] = useState('');
  const [deliveryStreet, setDeliveryStreet] = useState('');
  const [deliveryDistrict, setDeliveryDistrict] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('');
  const [deliveryPostal, setDeliveryPostal] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<EDespatchItem[]>([
    { productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' },
  ]);
  const [isValidating, setIsValidating] = useState(false);
  const [validationFeedback, setValidationFeedback] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const credsPayload = () => ({
    username: settings?.efatura_username || '',
    password: settings?.efatura_password || '',
    apiKey: settings?.efatura_apikey || '',
  });

  const fetchDespatchPrefixes = async (silent = true) => {
    if (!hasCredentials) return;
    setIsFetchingPrefixes(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/prefixes', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          autoSave: true,
          overwrite: false,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.despatchPrefixes) && data.despatchPrefixes.length > 0) {
        const list: DespatchPrefixOption[] = data.despatchPrefixes;
        setPrefixOptions(list);
        const preferred =
          data.defaultDespatchPrefix ||
          data.savedDespatchPrefix ||
          list.find((p) => p.active !== false)?.prefix ||
          list[0].prefix;
        if (preferred) {
          setPrefix(preferred);
          if (preferred !== settings?.prefix_eirsaliye) {
            store.setSettings((prev) => ({ ...prev, prefix_eirsaliye: preferred }));
          }
          const matched = list.find((p) => p.prefix === preferred);
          setPrefixSourceHint(
            matched?.lastDespatchId
              ? `Son: ${matched.lastDespatchId}`
              : matched?.nextSequence
                ? `Sıra: ${matched.nextSequence}`
                : 'Webservisten çekildi'
          );
        }
        if (!silent) {
          toast.success(`Webservisten ${list.length} irsaliye serisi çekildi (Aktif: ${preferred})`);
        }
      } else if (!silent) {
        toast.error(data.error || 'Webservisten irsaliye serisi çekilemedi.');
      }
    } catch (err: any) {
      if (!silent) toast.error(err?.message || 'Seri sorgulanamadı.');
    } finally {
      setIsFetchingPrefixes(false);
    }
  };

  const checkRecipientTaxpayer = async (taxNumber: string, silent = false) => {
    const clean = String(taxNumber || '').replace(/\D/g, '');
    if ((clean.length !== 10 && clean.length !== 11) || !hasCredentials) {
      setRecipientPkOptions([]);
      setRecipientCheckMsg(null);
      return;
    }
    setIsCheckingRecipient(true);
    setRecipientCheckMsg(null);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/check-taxpayer', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({ ...credsPayload(), vkn: clean }),
      });
      const data = await res.json();
      if (data.success) {
        const pkList: string[] = Array.isArray(data.pkAliases) ? data.pkAliases : [];
        setRecipientPkOptions(pkList);
        setDestinationUrn(data.defaultPkAlias || GIB_VIRTUAL_DESPATCH_PK);
        setIsVirtualPk(Boolean(data.isGibVirtualPk));
        setRecipientCheckMsg(
          data.isEDespatchUser
            ? `E-İrsaliye Mükellefi (${data.title || clean}) — ${pkList.length} PK bulundu.`
            : 'Alıcı E-İrsaliye mükellefi değil. GİB Sanal PK (urn:mail:irsaliyepk@gib.gov.tr) ile gönderilecek.'
        );
      } else if (!silent) {
        setRecipientCheckMsg(data.error || 'Mükellef sorgulanamadı; GİB Sanal PK kullanılacak.');
        setDestinationUrn(GIB_VIRTUAL_DESPATCH_PK);
        setIsVirtualPk(true);
      }
    } catch {
      setDestinationUrn(GIB_VIRTUAL_DESPATCH_PK);
      setIsVirtualPk(true);
    } finally {
      setIsCheckingRecipient(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const matchedCust = prefill?.customerId
      ? customers.find((c) => String(c.id) === String(prefill.customerId))
      : undefined;

    const resolvedName =
      prefill?.customerName ||
      matchedCust?.companyName ||
      matchedCust?.name ||
      (prefill?.isInternalTransfer ? settings?.companyName || '' : '');

    const resolvedVkn = String(
      prefill?.customerTaxNumber ||
        matchedCust?.taxNumber ||
        matchedCust?.tcNo ||
        (prefill?.isInternalTransfer
          ? settings?.taxNumber || localStorage.getItem('esila_tenant_id') || ''
          : '')
    ).replace(/\D/g, '');

    const resolvedTaxOffice =
      prefill?.customerTaxOffice ||
      matchedCust?.taxOffice ||
      (prefill?.isInternalTransfer ? settings?.taxOffice || '' : '');

    const resolvedAddr =
      prefill?.customerAddress ||
      matchedCust?.address ||
      (prefill?.isInternalTransfer ? settings?.address || '' : '');

    const resolvedCity =
      prefill?.customerCity ||
      matchedCust?.city ||
      settings?.city ||
      'İstanbul';

    const resolvedDistrict =
      prefill?.customerDistrict ||
      matchedCust?.district ||
      settings?.district ||
      'Merkez';

    setCustomerId(prefill?.customerId || '');
    setCustomerName(resolvedName);
    setCustomerTaxNumber(resolvedVkn);
    setCustomerTaxOffice(resolvedTaxOffice);
    setCustomerAddress(resolvedAddr);
    setCustomerCity(resolvedCity);
    setCustomerDistrict(resolvedDistrict);
    setDestinationUrn('');
    setIsVirtualPk(false);
    setRecipientPkOptions([]);
    setRecipientCheckMsg(null);

    setDespatchType('SEVK');
    setPrefix(settings?.prefix_eirsaliye || 'IRS');
    const nowD = todayISO();
    const nowT = nowTimeHHMMSS();
    setDate(nowD);
    setIssueTime(nowT);
    setActualDate(nowD);
    setActualTime(nowT);
    setOrderId(prefill?.orderId || '');
    setTransportMode(prefill?.transportMode || (prefill?.carrierName ? 'carrier' : 'own'));
    setLicensePlate('');
    setTrailerPlate('');
    setDrivers([{ firstName: '', familyName: '', nationalityId: '' }]);
    setCarrierName(prefill?.carrierName || '');
    setCarrierVkn('');
    setCarrierCity(resolvedCity);
    setDeliveryStreet(prefill?.deliveryAddress?.street || resolvedAddr);
    setDeliveryDistrict(prefill?.deliveryAddress?.district || resolvedDistrict);
    setDeliveryCity(prefill?.deliveryAddress?.city || resolvedCity);
    setDeliveryPostal(prefill?.deliveryAddress?.postalZone || '');
    setNotes(prefill?.notes || '');
    setItems(
      Array.isArray(prefill?.items) && prefill!.items!.length > 0
        ? prefill!.items!.map((it) => ({
            productId: it.productId,
            productName: it.productName || '',
            code: it.code || '',
            quantity: Number(it.quantity) || 1,
            unit: it.unit || 'Adet',
            unitPrice: Number(it.unitPrice) || 0,
            note: it.note || '',
          }))
        : [{ productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' }]
    );
    setValidationFeedback(null);
    setPrefixSourceHint(null);

    if (hasCredentials) {
      void fetchDespatchPrefixes(true);
    }
    if (resolvedVkn.length === 10 || resolvedVkn.length === 11) {
      void checkRecipientTaxpayer(resolvedVkn, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefill]);

  if (!isOpen) return null;

  const handleSelectCustomer = (cid: string) => {
    setCustomerId(cid);
    const c = customers.find((x) => String(x.id) === String(cid));
    if (!c) return;
    setCustomerName(c.companyName || c.name || '');
    const vkn = String(c.taxNumber || c.tcNo || '').replace(/\D/g, '');
    setCustomerTaxNumber(vkn);
    setCustomerTaxOffice(c.taxOffice || '');
    setCustomerAddress(c.address || '');
    setCustomerCity(c.city || 'İstanbul');
    setCustomerDistrict(c.district || 'Merkez');
    setDeliveryStreet(c.address || '');
    setDeliveryCity(c.city || 'İstanbul');
    setDeliveryDistrict(c.district || 'Merkez');
    if (vkn.length === 10 || vkn.length === 11) {
      void checkRecipientTaxpayer(vkn, true);
    }
  };

  const buildDespatchObject = (): EDespatch | null => {
    if (!customerName.trim()) {
      toast.error('Lütfen alıcı ünvanını seçin veya girin.');
      return null;
    }
    const cleanVkn = customerTaxNumber.replace(/\D/g, '');
    if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
      toast.error('Alıcı VKN (10 hane) veya TCKN (11 hane) geçerli olmalıdır.');
      return null;
    }
    const validItems = items.filter((it) => it.productName.trim() && Number(it.quantity) > 0);
    if (validItems.length === 0) {
      toast.error('En az bir sevk kalemi giriniz.');
      return null;
    }
    if (transportMode === 'carrier') {
      const cVkn = carrierVkn.replace(/\D/g, '');
      if (!carrierName.trim() || (cVkn.length !== 10 && cVkn.length !== 11)) {
        toast.error('Kargo/Nakliye seçildiğinde Taşıyıcı Ünvan ve 10/11 haneli VKN/TCKN zorunludur.');
        return null;
      }
    } else {
      const hasPlate = licensePlate.trim().length >= 5;
      const validDriver = drivers.some(
        (d) =>
          d.firstName.trim() &&
          d.familyName.trim() &&
          d.nationalityId.replace(/\D/g, '').length === 11
      );
      if (!hasPlate || !validDriver) {
        toast.error(
          'GİB kuralları gereği kendi aracınızla sevklerde Araç Plakası ve en az 1 Şoför (Ad, Soyad, 11 haneli TCKN) zorunludur.'
        );
        return null;
      }
    }

    const totalQty = validItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    const totalAmt = validItems.reduce(
      (s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
      0
    );

    return {
      id: generateDraftDespatchId(prefix),
      uuid: '',
      direction: 'outbox',
      profileId: 'TEMELIRSALIYE',
      despatchType,
      customerId: customerId || undefined,
      customerName: customerName.trim(),
      customerTaxNumber: cleanVkn,
      customerTaxOffice: customerTaxOffice.trim(),
      customerAddress: customerAddress.trim(),
      customerCity: customerCity.trim() || 'İstanbul',
      customerDistrict: customerDistrict.trim() || 'Merkez',
      sourceUrn: settings.eirsaliye_gb_alias || '',
      destinationUrn: destinationUrn.trim() || GIB_VIRTUAL_DESPATCH_PK,
      isGibVirtualPk: isVirtualPk || destinationUrn.trim() === GIB_VIRTUAL_DESPATCH_PK,
      date,
      issueTime,
      actualDespatchDate: actualDate || date,
      actualDespatchTime: actualTime || issueTime,
      transportMode,
      licensePlate: transportMode === 'own' ? licensePlate.trim().toUpperCase() : '',
      trailerPlate: transportMode === 'own' ? trailerPlate.trim().toUpperCase() : '',
      drivers:
        transportMode === 'own'
          ? drivers
              .filter((d) => d.firstName.trim() || d.familyName.trim() || d.nationalityId.trim())
              .map((d) => ({
                firstName: d.firstName.trim(),
                familyName: d.familyName.trim(),
                nationalityId: d.nationalityId.replace(/\D/g, ''),
              }))
          : [],
      carrier:
        transportMode === 'carrier'
          ? {
              name: carrierName.trim(),
              taxNumber: carrierVkn.replace(/\D/g, ''),
              city: carrierCity.trim(),
            }
          : null,
      deliveryAddress: {
        street: deliveryStreet.trim() || customerAddress.trim() || 'Merkez',
        district: deliveryDistrict.trim() || customerDistrict.trim() || 'Merkez',
        city: deliveryCity.trim() || customerCity.trim() || 'İstanbul',
        postalZone: deliveryPostal.replace(/\D/g, '').slice(0, 5),
        country: 'Türkiye',
      },
      items: validItems,
      totalQuantity: totalQty,
      totalAmount: totalAmt,
      currency: 'TRY',
      status: 'Taslak',
      orderId: orderId || undefined,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  };

  const handleValidate = async () => {
    const draft = buildDespatchObject();
    if (!draft) return;
    if (!hasCredentials) {
      toast.error('Esila Efatura bilgileri tanımlı değil.');
      return;
    }
    setIsValidating(true);
    setValidationFeedback(null);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/validate', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          despatch: draft,
          customer: {
            companyName: draft.customerName,
            taxNumber: draft.customerTaxNumber,
            taxOffice: draft.customerTaxOffice,
            address: draft.customerAddress,
            city: draft.customerCity,
            district: draft.customerDistrict,
          },
          items: draft.items,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        const msg = data.explanation || 'UBL-TR 1.2 GİB Şema ve Şematron doğrulamasından geçti.';
        setValidationFeedback({ valid: true, message: msg });
        toast.success(msg);
      } else {
        const msg = data.cause ? `${data.explanation} (${data.cause})` : (data.error || data.explanation || 'Doğrulama başarısız.');
        setValidationFeedback({ valid: false, message: msg });
        toast.error(msg);
      }
    } catch (err: any) {
      setValidationFeedback({ valid: false, message: err?.message || 'Doğrulama servisine erişilemedi.' });
    } finally {
      setIsValidating(false);
    }
  };

  const handleSave = async (andSend: boolean) => {
    const draft = buildDespatchObject();
    if (!draft) return;

    if (!andSend) {
      store.setEDespatches((prev: EDespatch[]) => [draft, ...(prev || [])]);
      toast.success('E-İrsaliye taslak olarak kaydedildi.');
      onSuccess?.(draft);
      onClose();
      return;
    }

    if (!hasCredentials) {
      toast.error('Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.');
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("E-İrsaliye Esila Efatura üzerinden GİB'e gönderiliyor...");
    try {
      const cust = customers.find((c) => String(c.id) === String(draft.customerId));
      const res = await fetch('/api/kolayentegrasyon/despatch/send', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          despatch: {
            ...draft,
            documentNoPrefix: prefix || settings.prefix_eirsaliye || 'IRS',
          },
          customer: cust || {
            companyName: draft.customerName,
            taxNumber: draft.customerTaxNumber,
            taxOffice: draft.customerTaxOffice,
            address: draft.customerAddress,
            city: draft.customerCity,
            district: draft.customerDistrict,
          },
          items: draft.items,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const sentRecord: EDespatch = {
          ...draft,
          id: data.documentID || draft.id,
          uuid: data.documentUUID || draft.uuid,
          sourceUrn: data.sourceUrn || draft.sourceUrn,
          destinationUrn: data.destinationUrn || draft.destinationUrn,
          isGibVirtualPk: Boolean(data.isGibVirtualPk),
          xmlContent: data.xmlContent || '',
          status: 'Gönderildi',
          gibStatusCode: data.code || '000',
          gibStatusDescription: data.explanation || 'E-İrsaliye başarıyla gönderildi.',
          updatedAt: new Date().toISOString(),
        };
        store.setEDespatches((prev: EDespatch[]) => [sentRecord, ...(prev || [])]);
        toast.success(`E-İrsaliye kesildi: ${sentRecord.id}`, { id: toastId, duration: 5000 });
        onSuccess?.(sentRecord);
        onClose();
      } else {
        const errMsg = data.error || data.explanation || 'E-İrsaliye gönderilemedi.';
        toast.error(`Gönderim Hatası: ${errMsg}`, { id: toastId, duration: 6000 });
      }
    } catch (err: any) {
      toast.error(err?.message || 'Bağlantı hatası oluştu.', { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Truck size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                E-İrsaliye Kes {prefill?.sourceLabel ? `· ${prefill.sourceLabel}` : ''}
              </h2>
              <p className="text-xs text-slate-500">
                GİB UBL-TR 1.2 DespatchAdvice · Esila Efatura doğrudan gönderim
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Alıcı */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Building2 size={14} /> Alıcı (Teslim Alan) Bilgileri
              </h3>
              <button
                type="button"
                onClick={() => checkRecipientTaxpayer(customerTaxNumber, false)}
                disabled={isCheckingRecipient || !customerTaxNumber}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw size={12} className={isCheckingRecipient ? 'animate-spin' : ''} />
                Mükellef Sorgula
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kayıtlı Cari</label>
                <select
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">— Serbest / Kendi Şubemiz veya Cari Seç —</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.name} ({c.taxNumber || c.tcNo || 'VKN Yok'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alıcı Ünvan *</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  placeholder="Firma veya alıcı adı"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">VKN / TCKN *</label>
                <input
                  type="text"
                  value={customerTaxNumber}
                  onChange={(e) => setCustomerTaxNumber(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  onBlur={() => {
                    if (customerTaxNumber.length === 10 || customerTaxNumber.length === 11) {
                      void checkRecipientTaxpayer(customerTaxNumber, true);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                  placeholder="10 veya 11 hane"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vergi Dairesi</label>
                <input
                  type="text"
                  value={customerTaxOffice}
                  onChange={(e) => setCustomerTaxOffice(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Alıcı PK Etiketi (URN)</label>
                {recipientPkOptions.length > 1 ? (
                  <select
                    value={destinationUrn}
                    onChange={(e) => {
                      setDestinationUrn(e.target.value);
                      setIsVirtualPk(e.target.value === GIB_VIRTUAL_DESPATCH_PK);
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono bg-white"
                  >
                    {recipientPkOptions.map((pk) => (
                      <option key={pk} value={pk}>
                        {pk}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={destinationUrn}
                    onChange={(e) => {
                      setDestinationUrn(e.target.value);
                      setIsVirtualPk(e.target.value.trim() === GIB_VIRTUAL_DESPATCH_PK);
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                    placeholder="Otomatik belirlenir (mükellef değilse GİB Sanal PK)"
                  />
                )}
              </div>
            </div>

            {recipientCheckMsg && (
              <div
                className={`text-xs px-3 py-2 rounded-lg border ${
                  isVirtualPk
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {recipientCheckMsg}
              </div>
            )}
          </div>

          {/* Tarih & Seri */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tip</label>
              <select
                value={despatchType}
                onChange={(e) => setDespatchType(e.target.value as 'SEVK' | 'MATBUDAN')}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="SEVK">SEVK</option>
                <option value="MATBUDAN">MATBUDAN</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Seri</label>
                {hasCredentials && (
                  <button
                    type="button"
                    onClick={() => void fetchDespatchPrefixes(false)}
                    disabled={isFetchingPrefixes}
                    title="Webservisten güncel irsaliye serilerini çek"
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-0.5 disabled:opacity-50"
                  >
                    <RefreshCw size={10} className={isFetchingPrefixes ? 'animate-spin' : ''} />
                    Çek
                  </button>
                )}
              </div>
              {prefixOptions.length > 0 ? (
                <select
                  value={prefix}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPrefix(nextVal);
                    const matched = prefixOptions.find((p) => p.prefix === nextVal);
                    setPrefixSourceHint(
                      matched?.lastDespatchId
                        ? `Son: ${matched.lastDespatchId}`
                        : matched?.nextSequence
                          ? `Sıra: ${matched.nextSequence}`
                          : 'Webservisten çekildi'
                    );
                  }}
                  className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono uppercase bg-white"
                >
                  {prefixOptions.map((opt) => (
                    <option key={opt.prefix} value={opt.prefix}>
                      {opt.prefix}
                      {opt.lastDespatchId ? ` (${opt.lastDespatchId.slice(-6)})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono uppercase"
                />
              )}
              {prefixSourceHint && (
                <p className="text-[10px] text-emerald-700 mt-0.5 truncate" title={prefixSourceHint}>
                  {prefixSourceHint}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Düzenleme Tarihi</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Saat</label>
              <input
                type="time"
                step="1"
                value={issueTime}
                onChange={(e) => setIssueTime(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Tarihi *</label>
              <input
                type="date"
                value={actualDate}
                onChange={(e) => setActualDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Saati *</label>
              <input
                type="time"
                step="1"
                value={actualTime}
                onChange={(e) => setActualTime(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Sevkiyat / Taşıma */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Truck size={14} /> Taşıma & Şoför / Kargo Bilgileri (GİB Zorunlu)
              </h3>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTransportMode('own')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    transportMode === 'own' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kendi Aracımız (Plaka + Şoför)
                </button>
                <button
                  type="button"
                  onClick={() => setTransportMode('carrier')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    transportMode === 'carrier' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kargo / Nakliye Firması
                </button>
              </div>
            </div>

            {transportMode === 'own' ? (
              <div className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Araç Plakası *</label>
                    <input
                      type="text"
                      value={licensePlate}
                      onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                      placeholder="34ABC123"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Dorse Plakası (Opsiyonel)</label>
                    <input
                      type="text"
                      value={trailerPlate}
                      onChange={(e) => setTrailerPlate(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                      placeholder="34DOR456"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                      <UserCheck size={13} /> Şoför Bilgileri *
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDrivers((prev) => [...prev, { firstName: '', familyName: '', nationalityId: '' }])
                      }
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      + Şoför Ekle
                    </button>
                  </div>
                  {drivers.map((drv, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={drv.firstName}
                        onChange={(e) =>
                          setDrivers((prev) =>
                            prev.map((d, i) => (i === idx ? { ...d, firstName: e.target.value } : d))
                          )
                        }
                        placeholder="Şoför Adı *"
                        className="sm:col-span-4 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      <input
                        type="text"
                        value={drv.familyName}
                        onChange={(e) =>
                          setDrivers((prev) =>
                            prev.map((d, i) => (i === idx ? { ...d, familyName: e.target.value } : d))
                          )
                        }
                        placeholder="Şoför Soyadı *"
                        className="sm:col-span-4 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                      <input
                        type="text"
                        value={drv.nationalityId}
                        onChange={(e) =>
                          setDrivers((prev) =>
                            prev.map((d, i) =>
                              i === idx
                                ? { ...d, nationalityId: e.target.value.replace(/\D/g, '').slice(0, 11) }
                                : d
                            )
                          )
                        }
                        placeholder="TCKN (11 Hane) *"
                        className="sm:col-span-3 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                      />
                      <div className="sm:col-span-1 text-right">
                        {drivers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setDrivers((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Taşıyıcı VKN/TCKN *</label>
                  <input
                    type="text"
                    value={carrierVkn}
                    onChange={(e) => setCarrierVkn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                    placeholder="10 veya 11 hane"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Taşıyıcı Firma Ünvanı *</label>
                  <input
                    type="text"
                    value={carrierName}
                    onChange={(e) => setCarrierName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    placeholder="Örn: Yurtiçi Kargo A.Ş."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Şehir</label>
                  <input
                    type="text"
                    value={carrierCity}
                    onChange={(e) => setCarrierCity(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* Teslimat Adresi */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
                  <MapPin size={12} /> Teslimat Adresi
                </label>
                <input
                  type="text"
                  value={deliveryStreet}
                  onChange={(e) => setDeliveryStreet(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">İlçe</label>
                <input
                  type="text"
                  value={deliveryDistrict}
                  onChange={(e) => setDeliveryDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">İl</label>
                <input
                  type="text"
                  value={deliveryCity}
                  onChange={(e) => setDeliveryCity(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Posta Kodu</label>
                <input
                  type="text"
                  value={deliveryPostal}
                  onChange={(e) => setDeliveryPostal(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="Otomatik (5 hane)"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          {/* Sevk Kalemleri */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Package size={14} /> Sevk Kalemleri ({items.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' },
                  ])
                }
                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
              >
                + Kalem Ekle
              </button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-slate-50/70 p-2 rounded-lg border border-slate-200"
                >
                  <div className="col-span-12 sm:col-span-5">
                    <input
                      type="text"
                      list="quick-eirsaliye-products"
                      value={it.productName}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = products.find((p) => p.name === val);
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productName: val,
                                  productId: found?.id || row.productId,
                                  code: found?.sku || found?.barcode || row.code,
                                  unit: found?.unit || row.unit,
                                  unitPrice: found?.price ? Number(found.price) : row.unitPrice,
                                }
                              : row
                          )
                        );
                      }}
                      placeholder="Ürün / Malzeme Adı *"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={it.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-right"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <select
                      value={it.unit || 'Adet'}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    >
                      {UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={it.unitPrice || ''}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitPrice: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      placeholder="Fiyat"
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-right"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <datalist id="quick-eirsaliye-products">
              {products.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">İrsaliye Notu</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          {validationFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                validationFeedback.valid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {validationFeedback.valid ? (
                <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
              ) : (
                <XCircle size={16} className="shrink-0 mt-0.5" />
              )}
              <span>{validationFeedback.message}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleValidate}
            disabled={isValidating || isSubmitting}
            className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <ShieldCheck size={14} />
            {isValidating ? 'Doğrulanıyor...' : 'GİB Doğrula'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={isSubmitting}
              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
            >
              Taslak Kaydet
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send size={14} />
              {isSubmitting ? 'Gönderiliyor...' : "E-İrsaliye Kes & Gönder"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
