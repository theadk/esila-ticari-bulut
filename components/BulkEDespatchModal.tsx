import React, { useEffect, useState } from 'react';
import {
  Truck,
  X,
  RefreshCw,
  Send,
  CheckCircle2,
  XCircle,
  Loader2,
  UserCheck,
  AlertTriangle,
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../lib/store';
import { EDespatch } from '../types';
import { QuickEDespatchPrefill } from './QuickEDespatchModal';

export interface DespatchPrefixOption {
  prefix: string;
  rawKey: string;
  active: boolean;
  lastDespatchId?: string;
  nextSequence?: number;
}

interface BulkEDespatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  prefills: QuickEDespatchPrefill[];
  onCompleted?: (created: EDespatch[]) => void;
}

interface RowState {
  key: string;
  prefill: QuickEDespatchPrefill;
  customerName: string;
  customerTaxNumber: string;
  status: 'pending' | 'sending' | 'success' | 'error';
  documentId?: string;
  error?: string;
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

export const BulkEDespatchModal: React.FC<BulkEDespatchModalProps> = ({
  isOpen,
  onClose,
  title,
  prefills,
  onCompleted,
}) => {
  const store = useAppStore();
  const settings = store.settings;
  const customers = store.customers || [];

  const hasCredentials = Boolean(
    settings?.efatura_username?.trim() && settings?.efatura_password?.trim()
  );

  const [rows, setRows] = useState<RowState[]>([]);
  const [prefixOptions, setPrefixOptions] = useState<DespatchPrefixOption[]>([]);
  const [selectedPrefix, setSelectedPrefix] = useState(settings?.prefix_eirsaliye || 'IRS');
  const [isFetchingPrefixes, setIsFetchingPrefixes] = useState(false);

  const [despatchType, setDespatchType] = useState<'SEVK' | 'MATBUDAN'>('SEVK');
  const [date, setDate] = useState(todayISO());
  const [issueTime, setIssueTime] = useState(nowTimeHHMMSS());
  const [actualDate, setActualDate] = useState(todayISO());
  const [actualTime, setActualTime] = useState(nowTimeHHMMSS());

  const [transportMode, setTransportMode] = useState<'own' | 'carrier'>('own');
  const [licensePlate, setLicensePlate] = useState('');
  const [trailerPlate, setTrailerPlate] = useState('');
  const [driverFirstName, setDriverFirstName] = useState('');
  const [driverFamilyName, setDriverFamilyName] = useState('');
  const [driverTckn, setDriverTckn] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [carrierVkn, setCarrierVkn] = useState('');
  const [carrierCity, setCarrierCity] = useState(settings?.city || 'İstanbul');

  const [isSendingBulk, setIsSendingBulk] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const credsPayload = () => ({
    username: settings?.efatura_username || '',
    password: settings?.efatura_password || '',
    apiKey: settings?.efatura_apikey || '',
  });

  const fetchDespatchPrefixesFromWs = async (silent = false) => {
    if (!hasCredentials) return;
    setIsFetchingPrefixes(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/prefixes', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          vkn: settings?.taxNumber || localStorage.getItem('esila_tenant_id') || '',
          autoSave: true,
          overwrite: false,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const list: DespatchPrefixOption[] = Array.isArray(data.despatchPrefixes)
          ? data.despatchPrefixes
          : [];
        setPrefixOptions(list);
        const preferred =
          data.defaultDespatchPrefix ||
          data.savedDespatchPrefix ||
          list[0]?.prefix ||
          settings?.prefix_eirsaliye ||
          'IRS';
        if (preferred) {
          setSelectedPrefix(preferred);
          if (preferred !== settings?.prefix_eirsaliye) {
            store.setSettings((prev) => ({ ...prev, prefix_eirsaliye: preferred }));
          }
        }
        if (!silent) {
          toast.success(`Web servisten ${list.length || 1} E-İrsaliye serisi çekildi (${preferred}).`);
        }
      } else if (!silent) {
        toast.error(data.error || 'E-İrsaliye seri numaraları web servisten alınamadı.');
      }
    } catch (err: any) {
      if (!silent) toast.error(err?.message || 'Seri numaraları çekilirken hata oluştu.');
    } finally {
      setIsFetchingPrefixes(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const nowD = todayISO();
    const nowT = nowTimeHHMMSS();
    setDate(nowD);
    setIssueTime(nowT);
    setActualDate(nowD);
    setActualTime(nowT);
    setDespatchType('SEVK');
    setSelectedPrefix(settings?.prefix_eirsaliye || 'IRS');
    setProgress({ done: 0, total: prefills.length });

    const initialized: RowState[] = prefills.map((pf, idx) => {
      const matchedCust = pf.customerId
        ? customers.find((c) => String(c.id) === String(pf.customerId))
        : undefined;
      const resolvedName =
        pf.customerName ||
        matchedCust?.companyName ||
        matchedCust?.name ||
        (pf.isInternalTransfer ? settings?.companyName || '' : '');
      const resolvedVkn = String(
        pf.customerTaxNumber ||
          matchedCust?.taxNumber ||
          matchedCust?.tcNo ||
          (pf.isInternalTransfer
            ? settings?.taxNumber || localStorage.getItem('esila_tenant_id') || ''
            : '')
      ).replace(/\D/g, '');

      return {
        key: `${pf.orderId || 'row'}-${idx}`,
        prefill: pf,
        customerName: resolvedName,
        customerTaxNumber: resolvedVkn,
        status: 'pending',
      };
    });
    setRows(initialized);

    if (hasCredentials) {
      void fetchDespatchPrefixesFromWs(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefills]);

  if (!isOpen) return null;

  const validateSharedShipment = (): boolean => {
    if (!hasCredentials) {
      toast.error('Esila Efatura kullanıcı adı ve şifresi eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.');
      return false;
    }
    if (transportMode === 'carrier') {
      const cVkn = carrierVkn.replace(/\D/g, '');
      if (!carrierName.trim() || (cVkn.length !== 10 && cVkn.length !== 11)) {
        toast.error('Kargo/Nakliye seçildiğinde Taşıyıcı Ünvan ve 10/11 haneli VKN/TCKN zorunludur.');
        return false;
      }
    } else {
      if (
        licensePlate.trim().length < 5 ||
        !driverFirstName.trim() ||
        !driverFamilyName.trim() ||
        driverTckn.replace(/\D/g, '').length !== 11
      ) {
        toast.error(
          'GİB zorunlu kuralı gereği Araç Plakası ve Şoför (Ad, Soyad, 11 haneli TCKN) alanlarını doldurunuz.'
        );
        return false;
      }
    }
    return true;
  };

  const runBulkSend = async (onlyFailed = false) => {
    if (!validateSharedShipment()) return;

    const targetRows = rows.filter((r) =>
      onlyFailed ? r.status === 'error' : r.status !== 'success'
    );
    if (targetRows.length === 0) {
      toast('Gönderilecek bekleyen belge kalmadı.', { icon: 'ℹ️' });
      return;
    }

    const invalidVknRow = targetRows.find((r) => {
      const clean = r.customerTaxNumber.replace(/\D/g, '');
      return !r.customerName.trim() || (clean.length !== 10 && clean.length !== 11);
    });
    if (invalidVknRow) {
      toast.error(
        `Eksik VKN/TCKN veya ünvan: "${invalidVknRow.prefill.sourceLabel || invalidVknRow.customerName}". Lütfen tablodan tamamlayın.`
      );
      return;
    }

    setIsSendingBulk(true);
    setProgress({ done: 0, total: targetRows.length });

    const createdDespatches: EDespatch[] = [];
    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < targetRows.length; i++) {
      const row = targetRows[i];
      setRows((prev) =>
        prev.map((r) => (r.key === row.key ? { ...r, status: 'sending', error: undefined } : r))
      );

      try {
        const pf = row.prefill;
        const cust = pf.customerId
          ? customers.find((c) => String(c.id) === String(pf.customerId))
          : undefined;

        const cleanVkn = row.customerTaxNumber.replace(/\D/g, '');
        const cleanItems = (pf.items || []).filter((it) => it.productName.trim() && Number(it.quantity) > 0);
        const totalQty = cleanItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
        const totalAmt = cleanItems.reduce(
          (s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
          0
        );

        const despatchDraft: EDespatch = {
          id: `${(selectedPrefix || 'IRS').slice(0, 3)}${new Date().getFullYear()}TAS${String(Date.now() + i).slice(-6)}`,
          uuid: '',
          direction: 'outbox',
          profileId: 'TEMELIRSALIYE',
          despatchType,
          customerId: pf.customerId || undefined,
          customerName: row.customerName.trim(),
          customerTaxNumber: cleanVkn,
          customerTaxOffice: pf.customerTaxOffice || cust?.taxOffice || (pf.isInternalTransfer ? settings?.taxOffice || '' : ''),
          customerAddress: pf.customerAddress || cust?.address || (pf.isInternalTransfer ? settings?.address || '' : 'Merkez'),
          customerCity: pf.customerCity || cust?.city || settings?.city || 'İstanbul',
          customerDistrict: pf.customerDistrict || cust?.district || settings?.district || 'Merkez',
          sourceUrn: settings?.eirsaliye_gb_alias || '',
          destinationUrn: '',
          date,
          issueTime,
          actualDespatchDate: actualDate || date,
          actualDespatchTime: actualTime || issueTime,
          transportMode,
          licensePlate: transportMode === 'own' ? licensePlate.trim().toUpperCase() : '',
          trailerPlate: transportMode === 'own' ? trailerPlate.trim().toUpperCase() : '',
          drivers:
            transportMode === 'own'
              ? [
                  {
                    firstName: driverFirstName.trim(),
                    familyName: driverFamilyName.trim(),
                    nationalityId: driverTckn.replace(/\D/g, ''),
                  },
                ]
              : [],
          carrier:
            transportMode === 'carrier'
              ? {
                  name: carrierName.trim(),
                  taxNumber: carrierVkn.replace(/\D/g, ''),
                  city: carrierCity.trim() || 'İstanbul',
                }
              : null,
          deliveryAddress: {
            street: pf.deliveryAddress?.street || pf.customerAddress || cust?.address || 'Merkez',
            district: pf.deliveryAddress?.district || pf.customerDistrict || cust?.district || 'Merkez',
            city: pf.deliveryAddress?.city || pf.customerCity || cust?.city || 'İstanbul',
            postalZone: pf.deliveryAddress?.postalZone || '',
            country: 'Türkiye',
          },
          items: cleanItems.length > 0 ? cleanItems : [{ productName: 'Sevk Ürünü', quantity: 1, unit: 'Adet' }],
          totalQuantity: totalQty,
          totalAmount: totalAmt,
          currency: 'TRY',
          status: 'Taslak',
          orderId: pf.orderId || undefined,
          notes: pf.notes || '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        const res = await fetch('/api/kolayentegrasyon/despatch/send', {
          method: 'POST',
          headers: getTenantHeaders(),
          body: JSON.stringify({
            ...credsPayload(),
            despatch: {
              ...despatchDraft,
              documentNoPrefix: selectedPrefix || settings?.prefix_eirsaliye || 'IRS',
            },
            customer: cust || {
              companyName: despatchDraft.customerName,
              taxNumber: despatchDraft.customerTaxNumber,
              taxOffice: despatchDraft.customerTaxOffice,
              address: despatchDraft.customerAddress,
              city: despatchDraft.customerCity,
              district: despatchDraft.customerDistrict,
            },
            items: despatchDraft.items,
          }),
        });
        const data = await res.json();

        if (data.success) {
          successCount++;
          const sentRecord: EDespatch = {
            ...despatchDraft,
            id: data.documentID || despatchDraft.id,
            uuid: data.documentUUID || '',
            sourceUrn: data.sourceUrn || despatchDraft.sourceUrn,
            destinationUrn: data.destinationUrn || '',
            isGibVirtualPk: Boolean(data.isGibVirtualPk),
            xmlContent: data.xmlContent || '',
            status: 'Gönderildi',
            gibStatusCode: data.code || '000',
            gibStatusDescription: data.explanation || 'E-İrsaliye başarıyla gönderildi.',
            updatedAt: new Date().toISOString(),
          };
          createdDespatches.push(sentRecord);
          store.setEDespatches((prev: EDespatch[]) => [sentRecord, ...(prev || [])]);

          setRows((prev) =>
            prev.map((r) =>
              r.key === row.key
                ? { ...r, status: 'success', documentId: sentRecord.id, error: undefined }
                : r
            )
          );
        } else {
          errorCount++;
          const errMsg = data.error || data.explanation || 'E-İrsaliye gönderilemedi.';
          setRows((prev) =>
            prev.map((r) => (r.key === row.key ? { ...r, status: 'error', error: errMsg } : r))
          );
        }
      } catch (err: any) {
        errorCount++;
        setRows((prev) =>
          prev.map((r) =>
            r.key === row.key
              ? { ...r, status: 'error', error: err?.message || 'Bağlantı hatası' }
              : r
          )
        );
      }

      setProgress({ done: i + 1, total: targetRows.length });
    }

    setIsSendingBulk(false);

    if (createdDespatches.length > 0) {
      onCompleted?.(createdDespatches);
    }

    if (errorCount === 0 && successCount > 0) {
      toast.success(`${successCount} adet E-İrsaliye başarıyla kesildi!`);
    } else if (successCount > 0 && errorCount > 0) {
      toast(`${successCount} E-İrsaliye kesildi, ${errorCount} belgede hata oluştu.`, { icon: '⚠️' });
    } else if (errorCount > 0) {
      toast.error(`${errorCount} belge gönderilemedi. Hata detaylarını kontrol edin.`);
    }
  };

  const successTotal = rows.filter((r) => r.status === 'success').length;
  const errorTotal = rows.filter((r) => r.status === 'error').length;
  const pendingTotal = rows.filter((r) => r.status === 'pending' || r.status === 'sending').length;

  return (
    <div className="fixed inset-0 z-[75] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <Truck size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {title || `Toplu E-İrsaliye Kesimi (${rows.length} Belge)`}
              </h2>
              <p className="text-xs text-slate-500">
                Ortak sevkiyat ve web servisten çekilen seri numarası ile seçilen belgeleri tek tıkla GİB'e gönderin.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSendingBulk}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Seri No (Webservice) & Tarih */}
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                Web Servis E-İrsaliye Seri & Sevk Tarihleri
              </div>
              <button
                type="button"
                onClick={() => fetchDespatchPrefixesFromWs(false)}
                disabled={isFetchingPrefixes || !hasCredentials}
                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw size={12} className={isFetchingPrefixes ? 'animate-spin' : ''} />
                {isFetchingPrefixes ? 'Seri Çekiliyor...' : 'Web Servisten Seri Çek'}
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <div className="col-span-2 md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  İrsaliye Seri No (Web Servis)
                </label>
                {prefixOptions.length > 0 ? (
                  <select
                    value={selectedPrefix}
                    onChange={(e) => setSelectedPrefix(e.target.value)}
                    disabled={isSendingBulk}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                  >
                    {selectedPrefix && !prefixOptions.some((p) => p.prefix === selectedPrefix) && (
                      <option value={selectedPrefix}>{selectedPrefix}</option>
                    )}
                    {prefixOptions.map((p) => (
                      <option key={p.rawKey || p.prefix} value={p.prefix}>
                        {p.prefix} {p.lastDespatchId ? `(Son: ${p.lastDespatchId})` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={selectedPrefix}
                    onChange={(e) =>
                      setSelectedPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))
                    }
                    disabled={isSendingBulk}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                    placeholder="IRS"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tip</label>
                <select
                  value={despatchType}
                  onChange={(e) => setDespatchType(e.target.value as 'SEVK' | 'MATBUDAN')}
                  disabled={isSendingBulk}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="SEVK">SEVK</option>
                  <option value="MATBUDAN">MATBUDAN</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Belge Tarihi</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={isSendingBulk}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Tarihi</label>
                <input
                  type="date"
                  value={actualDate}
                  onChange={(e) => setActualDate(e.target.value)}
                  disabled={isSendingBulk}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Saati</label>
                <input
                  type="time"
                  step="1"
                  value={actualTime}
                  onChange={(e) => setActualTime(e.target.value)}
                  disabled={isSendingBulk}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Ortak Taşıma / Şoför veya Kargo Bilgileri */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Truck size={14} /> Ortak Sevkiyat & Taşıma Bilgileri (GİB Zorunlu)
              </h3>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTransportMode('own')}
                  disabled={isSendingBulk}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    transportMode === 'own' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kendi Aracımız (Plaka + Şoför)
                </button>
                <button
                  type="button"
                  onClick={() => setTransportMode('carrier')}
                  disabled={isSendingBulk}
                  className={`px-3 py-1 text-xs font-semibold rounded-md ${
                    transportMode === 'carrier' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kargo / Nakliye Firması
                </button>
              </div>
            </div>

            {transportMode === 'own' ? (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Araç Plakası *</label>
                  <input
                    type="text"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
                    disabled={isSendingBulk}
                    placeholder="34ABC123"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dorse (Ops.)</label>
                  <input
                    type="text"
                    value={trailerPlate}
                    onChange={(e) => setTrailerPlate(e.target.value.toUpperCase())}
                    disabled={isSendingBulk}
                    placeholder="34DOR456"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
                    <UserCheck size={12} /> Şoför Adı *
                  </label>
                  <input
                    type="text"
                    value={driverFirstName}
                    onChange={(e) => setDriverFirstName(e.target.value)}
                    disabled={isSendingBulk}
                    placeholder="Ad"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Şoför Soyadı *</label>
                  <input
                    type="text"
                    value={driverFamilyName}
                    onChange={(e) => setDriverFamilyName(e.target.value)}
                    disabled={isSendingBulk}
                    placeholder="Soyad"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Şoför TCKN *</label>
                  <input
                    type="text"
                    value={driverTckn}
                    onChange={(e) => setDriverTckn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    disabled={isSendingBulk}
                    placeholder="11 Hane"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                  />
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
                    disabled={isSendingBulk}
                    placeholder="10 veya 11 hane"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Taşıyıcı Firma Ünvanı *</label>
                  <input
                    type="text"
                    value={carrierName}
                    onChange={(e) => setCarrierName(e.target.value)}
                    disabled={isSendingBulk}
                    placeholder="Örn: Yurtiçi Kargo A.Ş."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Şehir</label>
                  <input
                    type="text"
                    value={carrierCity}
                    onChange={(e) => setCarrierCity(e.target.value)}
                    disabled={isSendingBulk}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Progress Bar */}
          {(isSendingBulk || successTotal > 0 || errorTotal > 0) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-700">
                  {isSendingBulk
                    ? `Gönderiliyor: ${progress.done} / ${progress.total}`
                    : `Tamamlandı: ${successTotal} başarılı${errorTotal > 0 ? `, ${errorTotal} hatalı` : ''}`}
                </span>
                <span className="text-slate-500 tabular-nums">
                  {progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%
                </span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Selected Documents Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Package size={14} /> Seçilen Belgeler ({rows.length})
            </h3>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Kaynak</th>
                    <th className="py-2.5 px-3">Alıcı Ünvan</th>
                    <th className="py-2.5 px-3">Alıcı VKN/TCKN</th>
                    <th className="py-2.5 px-3 text-right">Kalem</th>
                    <th className="py-2.5 px-3 text-right">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => {
                    const vknValid =
                      row.customerTaxNumber.length === 10 || row.customerTaxNumber.length === 11;
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                          {row.prefill.sourceLabel || row.prefill.orderId || 'Sevkiyat'}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            value={row.customerName}
                            disabled={isSendingBulk || row.status === 'success'}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, customerName: e.target.value } : r
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-slate-50"
                          />
                        </td>
                        <td className="py-2.5 px-3 w-40">
                          <input
                            type="text"
                            value={row.customerTaxNumber}
                            disabled={isSendingBulk || row.status === 'success'}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? {
                                        ...r,
                                        customerTaxNumber: e.target.value.replace(/\D/g, '').slice(0, 11),
                                      }
                                    : r
                                )
                              )
                            }
                            placeholder="10/11 hane VKN"
                            className={`w-full px-2 py-1 text-xs font-mono border rounded bg-white disabled:bg-slate-50 ${
                              vknValid ? 'border-slate-200' : 'border-amber-400 bg-amber-50'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                          {row.prefill.items?.length || 0} kalem
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {row.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                              {!vknValid ? (
                                <>
                                  <AlertTriangle size={11} className="text-amber-600" /> VKN Eksik
                                </>
                              ) : (
                                'Bekliyor'
                              )}
                            </span>
                          )}
                          {row.status === 'sending' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold">
                              <Loader2 size={11} className="animate-spin" /> Gönderiliyor
                            </span>
                          )}
                          {row.status === 'success' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-semibold">
                              <CheckCircle2 size={11} /> {row.documentId}
                            </span>
                          )}
                          {row.status === 'error' && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-medium max-w-[200px] truncate"
                              title={row.error}
                            >
                              <XCircle size={11} className="shrink-0" /> {row.error}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            Seri: <span className="font-mono font-semibold text-slate-800">{selectedPrefix || 'IRS'}</span>
            {` · ${rows.length} belge`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSendingBulk}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg disabled:opacity-40"
            >
              {successTotal === rows.length && rows.length > 0 ? 'Kapat' : 'Vazgeç'}
            </button>
            {errorTotal > 0 && !isSendingBulk && (
              <button
                type="button"
                onClick={() => runBulkSend(true)}
                className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <RefreshCw size={13} />
                Hatalıları Tekrar Dene ({errorTotal})
              </button>
            )}
            {pendingTotal > 0 && (
              <button
                type="button"
                onClick={() => runBulkSend(false)}
                disabled={isSendingBulk}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSendingBulk ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {isSendingBulk
                  ? `Kesiliyor (${progress.done}/${progress.total})...`
                  : `Toplu E-İrsaliye Kes (${pendingTotal})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
