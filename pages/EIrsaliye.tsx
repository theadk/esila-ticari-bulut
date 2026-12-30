import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Plus,
  Send,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileDown,
  FileCode2,
  Trash2,
  Edit3,
  ShieldCheck,
  Building2,
  Inbox,
  ArrowUpRight,
  FileText,
  Clock,
  X,
  CheckSquare,
  Package,
  UserCheck,
  MapPin,
  ClipboardCheck,
  Eye,
  Printer,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '../lib/store';
import {
  EDespatch,
  EDespatchDriver,
  EDespatchItem,
} from '../types';
import { IncomingDespatchReceiptModal } from '../components/IncomingDespatchReceiptModal';
import {
  escapeHtml,
  GIB_LOGO_PATH,
  getGibLogoUrl,
  printHtmlDocument,
} from '../lib/printUtils';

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

function getTenantHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
    'x-user-id': localStorage.getItem('esila_user_id') || '',
  };
}

function formatDateTR(val?: string) {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('tr-TR');
}

function nowTimeHHMMSS() {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function thirtyDaysAgoISO() {
  return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function generateDraftDespatchId(prefix: string) {
  const cleanPrefix = (prefix || 'IRS').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'IRS';
  const yr = new Date().getFullYear();
  const rnd = String(Math.floor(100000 + Math.random() * 900000));
  return `${cleanPrefix}${yr}TAS${rnd}`;
}

function parseLinesFromDespatchXml(xmlText?: string): EDespatchItem[] {
  if (!xmlText || !xmlText.includes('DespatchLine')) return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const nodes = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'DespatchLine'
    );
    return nodes.map((line, idx) => {
      const findText = (parent: Element, local: string): string => {
        const el = Array.from(parent.getElementsByTagName('*')).find((e) => e.localName === local);
        return (el?.textContent || '').trim();
      };
      const qtyEl = Array.from(line.getElementsByTagName('*')).find(
        (e) => e.localName === 'DeliveredQuantity'
      );
      const qty = Number(qtyEl?.textContent || 1) || 1;
      const unitCode = qtyEl?.getAttribute('unitCode') || 'C62';
      const unitMap: Record<string, string> = {
        C62: 'Adet',
        NIU: 'Adet',
        KGM: 'Kg',
        GRM: 'Gr',
        MTR: 'Metre',
        LTR: 'Litre',
        CT: 'Koli',
        BX: 'Kutu',
        PK: 'Paket',
        PF: 'Palet',
        SET: 'Takım',
        TNE: 'Ton',
      };
      return {
        productName: findText(line, 'Name') || `Kalem ${idx + 1}`,
        code: findText(line, 'SellersItemIdentification') || '',
        quantity: qty,
        unit: unitMap[unitCode] || 'Adet',
        note: findText(line, 'Note') || '',
      };
    });
  } catch {
    return [];
  }
}

function triggerBase64Download(base64: string, filename: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerTextDownload(text: string, filename: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EIrsaliye: React.FC = () => {
  const store = useAppStore();
  const settings = store.settings;
  const customers = store.customers || [];
  const products = store.products || [];
  const orders = store.orders || [];
  const despatches = store.eDespatches || [];

  const hasCredentials = Boolean(
    settings?.efatura_username?.trim() && settings?.efatura_password?.trim()
  );

  const [activeTab, setActiveTab] = useState<'drafts' | 'outbox' | 'inbox'>('outbox');
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState(thirtyDaysAgoISO());
  const [endDate, setEndDate] = useState(todayISO());

  // Async action states
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isSyncingMeta, setIsSyncingMeta] = useState(false);
  const [isQueryingStatus, setIsQueryingStatus] = useState(false);
  const [sendingIds, setSendingIds] = useState<Record<string, boolean>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [isBulkSending, setIsBulkSending] = useState(false);

  // Create/Edit Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCustomerId, setFormCustomerId] = useState('');
  const [formCustomerName, setFormCustomerName] = useState('');
  const [formCustomerTaxNumber, setFormCustomerTaxNumber] = useState('');
  const [formCustomerTaxOffice, setFormCustomerTaxOffice] = useState('');
  const [formCustomerAddress, setFormCustomerAddress] = useState('');
  const [formCustomerCity, setFormCustomerCity] = useState('İstanbul');
  const [formCustomerDistrict, setFormCustomerDistrict] = useState('Merkez');
  const [formDestinationUrn, setFormDestinationUrn] = useState('');
  const [formIsVirtualPk, setFormIsVirtualPk] = useState(false);
  const [formRecipientPkOptions, setFormRecipientPkOptions] = useState<string[]>([]);
  const [isCheckingRecipient, setIsCheckingRecipient] = useState(false);
  const [recipientCheckMsg, setRecipientCheckMsg] = useState<string | null>(null);

  const [formDespatchType, setFormDespatchType] = useState<'SEVK' | 'MATBUDAN'>('SEVK');
  const [formPrefix, setFormPrefix] = useState(settings?.prefix_eirsaliye || 'IRS');
  const [despatchPrefixOptions, setDespatchPrefixOptions] = useState<
    Array<{ prefix: string; rawKey?: string; active?: boolean; lastDespatchId?: string; nextSequence?: string }>
  >([]);
  const [isFetchingPrefixes, setIsFetchingPrefixes] = useState(false);
  const [prefixHint, setPrefixHint] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(todayISO());
  const [formIssueTime, setFormIssueTime] = useState(nowTimeHHMMSS());
  const [formActualDate, setFormActualDate] = useState(todayISO());
  const [formActualTime, setFormActualTime] = useState(nowTimeHHMMSS());
  const [formOrderId, setFormOrderId] = useState('');
  const [formTransportMode, setFormTransportMode] = useState<'own' | 'carrier'>('own');
  const [formLicensePlate, setFormLicensePlate] = useState('');
  const [formTrailerPlate, setFormTrailerPlate] = useState('');
  const [formDrivers, setFormDrivers] = useState<EDespatchDriver[]>([
    { firstName: '', familyName: '', nationalityId: '' },
  ]);
  const [formCarrierName, setFormCarrierName] = useState('');
  const [formCarrierVkn, setFormCarrierVkn] = useState('');
  const [formCarrierTaxOffice, setFormCarrierTaxOffice] = useState('');
  const [formCarrierCity, setFormCarrierCity] = useState('');
  const [formDeliveryStreet, setFormDeliveryStreet] = useState('');
  const [formDeliveryDistrict, setFormDeliveryDistrict] = useState('');
  const [formDeliveryCity, setFormDeliveryCity] = useState('');
  const [formDeliveryPostal, setFormDeliveryPostal] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formItems, setFormItems] = useState<EDespatchItem[]>([
    { productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' },
  ]);
  const [isValidatingXml, setIsValidatingXml] = useState(false);
  const [validationFeedback, setValidationFeedback] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);

  // Taxpayer lookup modal
  const [isTaxpayerModalOpen, setIsTaxpayerModalOpen] = useState(false);
  const [lookupVkn, setLookupVkn] = useState('');
  const [isLookingUpTaxpayer, setIsLookingUpTaxpayer] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    success: boolean;
    isEDespatchUser?: boolean;
    isGibVirtualPk?: boolean;
    title?: string;
    defaultPkAlias?: string;
    pkAliases?: string[];
    error?: string;
  } | null>(null);

  // ReceiptAdvice (İrsaliye Yanıtı) modal
  const [responseTarget, setResponseTarget] = useState<EDespatch | null>(null);
  const [responseCode, setResponseCode] = useState<'KABUL' | 'KISMIKABUL' | 'RED'>('KABUL');
  const [responseNote, setResponseNote] = useState('');
  const [useLineReceiptMode, setUseLineReceiptMode] = useState(false);
  const [receiptLines, setReceiptLines] = useState<
    Array<{
      lineId: number;
      itemName: string;
      unit: string;
      deliveredQty: number;
      receivedQuantity: number;
      rejectedQuantity: number;
      shortQuantity: number;
      oversupplyQuantity: number;
      rejectReason: string;
    }>
  >([]);
  const [isSendingResponse, setIsSendingResponse] = useState(false);
  const [warehouseReceiptTarget, setWarehouseReceiptTarget] = useState<EDespatch | null>(null);
  const [previewDespatch, setPreviewDespatch] = useState<EDespatch | null>(null);
  const [previewFormat, setPreviewFormat] = useState<'A4' | '80mm'>('A4');
  const [hydratingPreview, setHydratingPreview] = useState(false);

  useEffect(() => {
    if (settings?.prefix_eirsaliye) {
      setFormPrefix(settings.prefix_eirsaliye);
    }
  }, [settings?.prefix_eirsaliye]);

  const credsPayload = () => ({
    username: settings?.efatura_username || '',
    password: settings?.efatura_password || '',
    apiKey: settings?.efatura_apikey || '',
  });

  const fetchLiveDespatchPrefixes = async (silent = true) => {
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
        const list = data.despatchPrefixes as Array<{
          prefix: string;
          rawKey?: string;
          active?: boolean;
          lastDespatchId?: string;
          nextSequence?: string;
        }>;
        setDespatchPrefixOptions(list);
        const preferred =
          data.defaultDespatchPrefix ||
          data.savedDespatchPrefix ||
          list.find((p) => p.active !== false)?.prefix ||
          list[0].prefix;
        if (preferred) {
          setFormPrefix(preferred);
          if (preferred !== settings?.prefix_eirsaliye) {
            store.setSettings((prev) => ({ ...prev, prefix_eirsaliye: preferred }));
          }
          const matched = list.find((p) => p.prefix === preferred);
          setPrefixHint(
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
        toast.error(data.error || 'Webservisten irsaliye serisi alınamadı.');
      }
    } catch (err: any) {
      if (!silent) toast.error(err?.message || 'Seri sorgulanamadı.');
    } finally {
      setIsFetchingPrefixes(false);
    }
  };

  // Partitioned lists
  const draftDespatches = useMemo(
    () =>
      despatches.filter(
        (d) => d.direction !== 'inbox' && (d.status === 'Taslak' || d.status === 'Hatalı')
      ),
    [despatches]
  );

  const outboxDespatches = useMemo(
    () =>
      despatches.filter(
        (d) => d.direction !== 'inbox' && d.status !== 'Taslak' && d.status !== 'Hatalı'
      ),
    [despatches]
  );

  const inboxDespatches = useMemo(
    () => despatches.filter((d) => d.direction === 'inbox'),
    [despatches]
  );

  const acceptedCount = useMemo(
    () =>
      despatches.filter(
        (d) =>
          d.status === 'Onaylandı' ||
          d.status === 'Kabul Edildi' ||
          d.responseCode === 'KABUL'
      ).length,
    [despatches]
  );

  const visibleList = useMemo(() => {
    const base =
      activeTab === 'drafts'
        ? draftDespatches
        : activeTab === 'inbox'
          ? inboxDespatches
          : outboxDespatches;
    const q = searchQuery.trim().toLowerCase();
    return base
      .filter((d) => {
        if (!q) return true;
        return (
          String(d.id || '').toLowerCase().includes(q) ||
          String(d.uuid || '').toLowerCase().includes(q) ||
          String(d.customerName || '').toLowerCase().includes(q) ||
          String(d.customerTaxNumber || '').toLowerCase().includes(q) ||
          String(d.licensePlate || '').toLowerCase().includes(q) ||
          String(d.carrier?.name || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [activeTab, draftDespatches, outboxDespatches, inboxDespatches, searchQuery]);

  // 1. Refresh E-İrsaliye GB/PK & Series from KolayEntegrasyon
  const handleSyncDespatchMeta = async () => {
    if (!hasCredentials) {
      toast.error('Esila Efatura kullanıcı adı ve şifresini Ayarlar > E-Fatura sekmesinden tanımlayınız.');
      return;
    }
    setIsSyncingMeta(true);
    try {
      const body = JSON.stringify({
        ...credsPayload(),
        vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
        autoSave: true,
        overwrite: true,
      });
      const [aliasRes, prefixRes] = await Promise.all([
        fetch('/api/kolayentegrasyon/despatch/aliases', { method: 'POST', headers: getTenantHeaders(), body }),
        fetch('/api/kolayentegrasyon/despatch/prefixes', { method: 'POST', headers: getTenantHeaders(), body }),
      ]);
      const [aliasData, prefixData] = await Promise.all([aliasRes.json(), prefixRes.json()]);

      const patch: Record<string, any> = {};
      if (aliasData.savedDespatchGbAlias || aliasData.defaultGbAlias) {
        patch.eirsaliye_gb_alias = aliasData.savedDespatchGbAlias || aliasData.defaultGbAlias;
      }
      if (aliasData.savedDespatchPkAlias || aliasData.defaultPkAlias) {
        patch.eirsaliye_pk_alias = aliasData.savedDespatchPkAlias || aliasData.defaultPkAlias;
      }
      if (prefixData.savedDespatchPrefix || prefixData.defaultDespatchPrefix) {
        patch.prefix_eirsaliye = prefixData.savedDespatchPrefix || prefixData.defaultDespatchPrefix;
      }
      if (prefixData.savedReceiptPrefix || prefixData.defaultReceiptPrefix) {
        patch.eirsaliye_receipt_prefix = prefixData.savedReceiptPrefix || prefixData.defaultReceiptPrefix;
      }
      if (Object.keys(patch).length > 0) {
        store.setSettings((prev) => ({ ...prev, ...patch }));
      }

      if (aliasData.success || prefixData.success) {
        toast.success(
          `E-İrsaliye ayarları güncellendi (Seri: ${patch.prefix_eirsaliye || settings.prefix_eirsaliye || 'IRS'})`
        );
      } else {
        toast.error(aliasData.error || prefixData.error || 'E-İrsaliye ayarları alınamadı.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Bağlantı hatası oluştu.');
    } finally {
      setIsSyncingMeta(false);
    }
  };

  // 2. Pull Inbox / Outbox / Both from KolayEntegrasyon Portal
  const syncDirectionFromPortal = async (direction: 'inbox' | 'outbox' | 'both') => {
    if (!hasCredentials) {
      toast.error('Esila Efatura kullanıcı adı ve şifresi tanımlı değil.');
      return;
    }
    setIsSyncingAll(true);
    try {
      const payload = JSON.stringify({
        ...credsPayload(),
        startDate,
        endDate,
      });
      const calls: Array<Promise<{ dir: 'inbox' | 'outbox'; data: any }>> = [];
      if (direction === 'inbox' || direction === 'both') {
        calls.push(
          fetch('/api/kolayentegrasyon/despatch/inbox', {
            method: 'POST',
            headers: getTenantHeaders(),
            body: payload,
          })
            .then((r) => r.json())
            .then((data) => ({ dir: 'inbox' as const, data }))
        );
      }
      if (direction === 'outbox' || direction === 'both') {
        calls.push(
          fetch('/api/kolayentegrasyon/despatch/outbox', {
            method: 'POST',
            headers: getTenantHeaders(),
            body: payload,
          })
            .then((r) => r.json())
            .then((data) => ({ dir: 'outbox' as const, data }))
        );
      }

      const results = await Promise.all(calls);
      let addedCount = 0;
      let updatedCount = 0;
      const errors: string[] = [];

      const incomingMerged: EDespatch[] = [];
      for (const r of results) {
        if (!r.data?.success) {
          if (r.data?.error) errors.push(`${r.dir === 'inbox' ? 'Gelen' : 'Giden'}: ${r.data.error}`);
          continue;
        }
        const docs = Array.isArray(r.data.documents) ? r.data.documents : [];
        for (const doc of docs) {
          const isInbox = r.dir === 'inbox';
          const parsedLines = parseLinesFromDespatchXml(doc.xmlContent);
          const totalQty = parsedLines.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
          incomingMerged.push({
            id: doc.documentID || doc.documentUUID || `IRS-${Date.now()}`,
            uuid: doc.documentUUID || '',
            direction: isInbox ? 'inbox' : 'outbox',
            profileId: doc.profile || 'TEMELIRSALIYE',
            despatchType: doc.despatchType === 'MATBUDAN' ? 'MATBUDAN' : 'SEVK',
            customerName: isInbox
              ? doc.sourceTitle || doc.sourceId || 'Gönderici Firma'
              : doc.destinationTitle || doc.destinationId || 'Alıcı Firma',
            customerTaxNumber: isInbox ? doc.sourceId || '' : doc.destinationId || '',
            sourceUrn: doc.sourceUrn || '',
            destinationUrn: doc.destinationUrn || '',
            isGibVirtualPk: doc.destinationUrn === GIB_VIRTUAL_DESPATCH_PK,
            date: doc.issueDate || todayISO(),
            items: parsedLines,
            totalQuantity: totalQty,
            totalAmount: Number(doc.amount) || 0,
            currency: doc.currency || 'TRY',
            status: doc.status || 'Gönderildi',
            gibStatusCode: doc.stateCode || '',
            gibStatusDescription: doc.stateExplanation || '',
            envelopeUuid: doc.envelopeUUID || '',
            responseCode: doc.responseCode || '',
            xmlContent: doc.xmlContent || '',
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (incomingMerged.length > 0) {
        store.setEDespatches((prev: EDespatch[]) => {
          const next = [...prev];
          for (const item of incomingMerged) {
            const idx = next.findIndex(
              (x) =>
                (item.uuid && x.uuid && x.uuid === item.uuid) ||
                (item.id && x.id === item.id && x.direction === item.direction)
            );
            if (idx >= 0) {
              updatedCount++;
              next[idx] = {
                ...next[idx],
                ...item,
                items: item.items.length > 0 ? item.items : next[idx].items,
                xmlContent: item.xmlContent || next[idx].xmlContent,
                warehouseReceiptStatus: next[idx].warehouseReceiptStatus,
                warehouseReceiptWarehouse: next[idx].warehouseReceiptWarehouse,
                warehouseReceiptDate: next[idx].warehouseReceiptDate,
                warehouseReceiptBy: next[idx].warehouseReceiptBy,
                warehouseReceiptNote: next[idx].warehouseReceiptNote,
                warehouseReceiptLines: next[idx].warehouseReceiptLines,
              };
            } else {
              addedCount++;
              next.unshift({ ...item, createdAt: new Date().toISOString() });
            }
          }
          return next;
        });
      }

      if (errors.length > 0 && addedCount === 0 && updatedCount === 0) {
        toast.error(errors.join(' | '));
      } else {
        toast.success(
          `Esila Portal senkronize edildi: ${addedCount} yeni, ${updatedCount} güncellenen E-İrsaliye.`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Portal senkronizasyonu başarısız oldu.');
    } finally {
      setIsSyncingAll(false);
    }
  };

  // 3. Batch or Single Live GİB Status Query
  const handleQueryStatus = async (targets?: EDespatch[]) => {
    if (!hasCredentials) {
      toast.error('Esila Efatura bilgileri tanımlı değil.');
      return;
    }
    const list = (targets && targets.length > 0 ? targets : outboxDespatches)
      .filter((d) => d.uuid || d.id)
      .slice(0, 50);
    if (list.length === 0) {
      toast('Sorgulanacak gönderilmiş E-İrsaliye bulunamadı.', { icon: 'ℹ️' });
      return;
    }
    setIsQueryingStatus(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/status', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          despatches: list.map((d) => ({
            id: d.id,
            uuid: d.uuid,
            direction: d.direction,
          })),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || 'Durum sorgulanamadı.');
        return;
      }
      const results: any[] = Array.isArray(data.results) ? data.results : [];
      let updated = 0;
      store.setEDespatches((prev: EDespatch[]) =>
        prev.map((d) => {
          const match = results.find(
            (r) =>
              r.success &&
              ((d.uuid && r.uuid === d.uuid) || (d.id && (r.id === d.id || r.documentID === d.id)))
          );
          if (!match) return d;
          updated++;
          return {
            ...d,
            id: match.documentID || d.id,
            uuid: match.documentUUID || d.uuid,
            status: match.status || d.status,
            gibStatusCode: match.stateCode || d.gibStatusCode,
            gibStatusDescription: match.stateExplanation || d.gibStatusDescription,
            envelopeUuid: match.envelopeUUID || d.envelopeUuid,
            responseCode: match.responseCode || d.responseCode,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      toast.success(`${updated} E-İrsaliye GİB durumu güncellendi.`);
    } catch (err: any) {
      toast.error(err?.message || 'Durum sorgulanırken hata oluştu.');
    } finally {
      setIsQueryingStatus(false);
    }
  };

  // 4. Download Official PDF or XML
  const handleDownloadDocument = async (despatch: EDespatch, format: 'PDF' | 'XML') => {
    if (format === 'XML' && despatch.xmlContent && despatch.xmlContent.includes('<DespatchAdvice')) {
      triggerTextDownload(despatch.xmlContent, `${despatch.id || despatch.uuid || 'eirsaliye'}.xml`, 'application/xml;charset=utf-8');
      return;
    }
    if (!hasCredentials) {
      toast.error('Esila Efatura bilgileri tanımlı değil.');
      return;
    }
    setDownloadingId(`${despatch.id}-${format}`);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/document', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          direction: despatch.direction,
          uuid: despatch.uuid,
          documentId: despatch.id,
          format,
        }),
      });
      const data = await res.json();
      if (!data.success || !data.content) {
        toast.error(data.error || `${format} belgesi entegratörden alınamadı.`);
        return;
      }
      const fname = `${despatch.id || despatch.uuid || 'eirsaliye'}.${format.toLowerCase()}`;
      if (format === 'PDF' && data.content.base64) {
        triggerBase64Download(data.content.base64, fname, 'application/pdf');
      } else if (data.content.xmlText) {
        triggerTextDownload(data.content.xmlText, fname, 'application/xml;charset=utf-8');
      } else if (data.content.base64) {
        triggerBase64Download(data.content.base64, fname, 'application/octet-stream');
      }
      toast.success(`${fname} indirildi.`);
    } catch (err: any) {
      toast.error(err?.message || 'Belge indirilemedi.');
    } finally {
      setDownloadingId(null);
    }
  };

  // 4b. Open Official Preview & Print Modal (A4 / 80mm) with GİB Logo
  const openPreviewModal = async (despatch: EDespatch) => {
    setPreviewFormat('A4');
    const existingItems =
      Array.isArray(despatch.items) && despatch.items.length > 0
        ? despatch.items
        : parseLinesFromDespatchXml(despatch.xmlContent);
    const initial: EDespatch = { ...despatch, items: existingItems };
    setPreviewDespatch(initial);

    if (existingItems.length === 0 && hasCredentials && (despatch.uuid || despatch.id) && despatch.status !== 'Taslak') {
      setHydratingPreview(true);
      try {
        const res = await fetch('/api/kolayentegrasyon/despatch/document', {
          method: 'POST',
          headers: getTenantHeaders(),
          body: JSON.stringify({
            ...credsPayload(),
            direction: despatch.direction,
            uuid: despatch.uuid,
            documentId: despatch.id,
            format: 'XML',
          }),
        });
        const data = await res.json();
        const xmlText = data?.content?.xmlText || '';
        if (xmlText) {
          const parsedLines = parseLinesFromDespatchXml(xmlText);
          if (parsedLines.length > 0) {
            setPreviewDespatch((prev) =>
              prev && prev.id === despatch.id ? { ...prev, xmlContent: xmlText, items: parsedLines } : prev
            );
          }
        }
      } catch {
        // Ignore hydration errors; preview remains usable
      } finally {
        setHydratingPreview(false);
      }
    }
  };

  const handlePrintPreviewDespatch = (despatch: EDespatch, format: 'A4' | '80mm') => {
    const gibLogoUrl = getGibLogoUrl();
    const isIncoming = despatch.direction === 'inbox';
    const senderName = isIncoming ? despatch.customerName : settings.companyName || 'GÖNDERİCİ FİRMA';
    const senderVkn = isIncoming ? despatch.customerTaxNumber || '-' : settings.taxNumber || '-';
    const senderTaxOffice = isIncoming ? despatch.customerTaxOffice || '-' : settings.taxOffice || '-';
    const senderAddress = isIncoming
      ? [despatch.customerAddress, despatch.customerDistrict, despatch.customerCity].filter(Boolean).join(' ') || '-'
      : settings.address || '-';

    const receiverName = isIncoming ? settings.companyName || 'ALICI FİRMA' : despatch.customerName;
    const receiverVkn = isIncoming ? settings.taxNumber || '-' : despatch.customerTaxNumber || '-';
    const receiverTaxOffice = isIncoming ? settings.taxOffice || '-' : despatch.customerTaxOffice || '-';
    const receiverAddress = isIncoming
      ? settings.address || '-'
      : [
          despatch.deliveryAddress?.streetName || despatch.customerAddress,
          despatch.deliveryAddress?.citySubdivisionName || despatch.customerDistrict,
          despatch.deliveryAddress?.cityName || despatch.customerCity,
        ]
          .filter(Boolean)
          .join(' ') || '-';

    const items = Array.isArray(despatch.items) ? despatch.items : [];
    const totalQty = items.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);
    const driverText =
      despatch.drivers && despatch.drivers.length > 0
        ? despatch.drivers
            .filter((dr) => dr.firstName || dr.familyName)
            .map((dr) => `${dr.firstName} ${dr.familyName}${dr.nationalityId ? ` (${dr.nationalityId})` : ''}`)
            .join(', ')
        : '';

    if (format === '80mm') {
      const itemsHtml =
        items.length === 0
          ? `<div style="text-align:center;padding:6px 0;color:#555;">Kalem detayı yok</div>`
          : items
              .map(
                (it, i) => `
              <div class="line-item">
                <div class="line-top">
                  <span>${i + 1}. ${escapeHtml(it.productName || 'Ürün / Malzeme')}</span>
                  <span>${escapeHtml(it.quantity)} ${escapeHtml(it.unit || 'Adet')}</span>
                </div>
                ${it.code ? `<div class="line-sub">Kod: ${escapeHtml(it.code)}</div>` : ''}
                ${it.note ? `<div class="line-sub">Not: ${escapeHtml(it.note)}</div>` : ''}
              </div>`
              )
              .join('');

      const html80 = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>e-İrsaliye 80mm - ${escapeHtml(despatch.id)}</title>
  <style>
    @page { margin: 0; size: 80mm auto; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Courier New', Courier, monospace; color: #000; background: #fff; font-size: 11px; line-height: 1.32; margin: 0 auto; padding: 3mm 3.5mm 6mm 3.5mm; width: 80mm; }
    .center { text-align: center; }
    .gib-logo { width: 58px; height: 58px; object-fit: contain; display: block; margin: 0 auto 4px; }
    .banner { border: 1.5px solid #000; padding: 4px 6px; margin-bottom: 6px; text-align: center; }
    .banner-title { font-size: 13px; font-weight: 700; letter-spacing: 0.6px; }
    .banner-sub { font-size: 9px; font-weight: 600; }
    .sec { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
    .sec-title { font-size: 10px; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #000; padding-bottom: 1px; margin-bottom: 3px; }
    .kv { display: flex; justify-content: space-between; gap: 6px; font-size: 10px; margin-bottom: 1.5px; }
    .kv span:last-child { text-align: right; font-weight: 600; word-break: break-word; }
    .ettn { font-size: 8.5px; word-break: break-all; margin-top: 2px; }
    .line-item { border-bottom: 1px dotted #888; padding-bottom: 3px; margin-bottom: 3px; }
    .line-item:last-child { border-bottom: none; margin-bottom: 0; }
    .line-top { display: flex; justify-content: space-between; gap: 6px; font-weight: 700; font-size: 10.5px; }
    .line-sub { font-size: 9px; color: #333; }
    .total-bar { display: flex; justify-content: space-between; font-weight: 700; font-size: 12px; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; padding: 4px 0; margin: 5px 0; }
    .footer { text-align: center; font-size: 9px; margin-top: 6px; }
  </style>
</head>
<body>
  <img class="gib-logo" src="${escapeHtml(gibLogoUrl)}" alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı" />
  <div class="banner">
    <div class="banner-title">e-İRSALİYE</div>
    <div class="banner-sub">GİB ELEKTRONİK SEVK İRSALİYESİ BİLGİ FİŞİ</div>
  </div>
  <div class="sec center">
    <div style="font-weight:700;font-size:12px;">${escapeHtml(senderName)}</div>
    <div style="font-size:9.5px;">${escapeHtml(senderAddress)}</div>
    <div style="font-size:9.5px;">V.D: ${escapeHtml(senderTaxOffice)} · VKN: ${escapeHtml(senderVkn)}</div>
  </div>
  <div class="sec">
    <div class="sec-title">İrsaliye Bilgileri</div>
    <div class="kv"><span>İrsaliye No:</span><span>${escapeHtml(despatch.id)}</span></div>
    <div class="kv"><span>Düzenleme:</span><span>${escapeHtml(formatDateTR(despatch.date))} ${escapeHtml((despatch.issueTime || '').slice(0, 5))}</span></div>
    <div class="kv"><span>Fiili Sevk:</span><span>${escapeHtml(formatDateTR(despatch.actualDespatchDate || despatch.date))} ${escapeHtml((despatch.actualDespatchTime || '').slice(0, 5))}</span></div>
    <div class="kv"><span>Tip:</span><span>${escapeHtml(despatch.despatchType || 'SEVK')}</span></div>
    ${despatch.uuid ? `<div class="ettn"><strong>ETTN:</strong> ${escapeHtml(despatch.uuid)}</div>` : ''}
  </div>
  <div class="sec">
    <div class="sec-title">Alıcı Bilgileri</div>
    <div class="kv"><span>Sayın:</span><span>${escapeHtml(receiverName)}</span></div>
    <div class="kv"><span>VKN / TCKN:</span><span>${escapeHtml(receiverVkn)}</span></div>
    <div class="ettn"><strong>Teslim Adresi:</strong> ${escapeHtml(receiverAddress)}</div>
  </div>
  <div class="sec">
    <div class="sec-title">Taşıma / Sevkiyat</div>
    ${
      despatch.transportMode === 'carrier' && despatch.carrier?.name
        ? `<div class="kv"><span>Taşıyıcı:</span><span>${escapeHtml(despatch.carrier.name)}</span></div>
           <div class="kv"><span>Taşıyıcı VKN:</span><span>${escapeHtml(despatch.carrier.taxNumber || '-')}</span></div>`
        : `<div class="kv"><span>Araç Plakası:</span><span>${escapeHtml(despatch.licensePlate || '-')}${despatch.trailerPlate ? ` / ${escapeHtml(despatch.trailerPlate)}` : ''}</span></div>
           ${driverText ? `<div class="ettn"><strong>Şoför:</strong> ${escapeHtml(driverText)}</div>` : ''}`
    }
  </div>
  <div class="sec">
    <div class="sec-title">Sevk Edilen Kalemler</div>
    ${itemsHtml}
    <div class="total-bar"><span>TOPLAM MİKTAR (${items.length} Kalem):</span><span>${escapeHtml(totalQty)}</span></div>
  </div>
  ${despatch.notes ? `<div class="sec"><div class="ettn"><strong>Not:</strong> ${escapeHtml(despatch.notes)}</div></div>` : ''}
  <div class="footer">
    <div>509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.</div>
  </div>
</body>
</html>`;
      printHtmlDocument(html80);
      return;
    }

    const rowsHtml =
      items.length === 0
        ? `<tr><td colspan="5" style="text-align:center;padding:12px;color:#64748b;">Kalem detayı bulunamadı.</td></tr>`
        : items
            .map(
              (it, idx) => `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td style="font-family:monospace;">${escapeHtml(it.code || '-')}</td>
              <td style="font-weight:600;">${escapeHtml(it.productName || 'Mal / Ürün')}</td>
              <td style="text-align:right;font-family:monospace;font-weight:600;">${escapeHtml(it.quantity)} ${escapeHtml(it.unit || 'Adet')}</td>
              <td>${escapeHtml(it.note || '-')}</td>
            </tr>`
            )
            .join('');

    const htmlA4 = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>e-İrsaliye - ${escapeHtml(despatch.id)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; font-size: 11px; margin: 0; padding: 0; }
    .header { display: grid; grid-template-columns: 1.2fr 0.9fr 1.1fr; gap: 14px; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; }
    .gib-center { text-align: center; }
    .gib-center img { width: 78px; height: 78px; object-fit: contain; display: block; margin: 0 auto 6px; }
    .doc-badge { display: inline-block; background: #047857; color: #fff; font-weight: 800; font-size: 13px; letter-spacing: 0.8px; padding: 4px 12px; border-radius: 4px; }
    .box-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .box-title { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #334155; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 6px; }
    table.meta { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    table.meta td { border: 1px solid #cbd5e1; padding: 4px 7px; }
    table.meta td:first-child { font-weight: 700; background: #f1f5f9; width: 44%; }
    table.items { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    table.items th, table.items td { border: 1px solid #cbd5e1; padding: 6px 8px; }
    table.items th { background: #f1f5f9; font-size: 10.5px; font-weight: 700; text-align: left; }
    .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; }
    .sig-box { border: 1px dashed #94a3b8; border-radius: 6px; padding: 12px; text-align: center; min-height: 82px; }
    .footer-note { text-align: center; font-size: 9.5px; color: #64748b; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:13px;font-weight:800;text-transform:uppercase;margin-bottom:4px;">${escapeHtml(senderName)}</div>
      <div style="color:#475569;margin-bottom:3px;">${escapeHtml(senderAddress)}</div>
      <div style="color:#475569;"><strong>Vergi Dairesi:</strong> ${escapeHtml(senderTaxOffice)}</div>
      <div style="color:#475569;"><strong>VKN / TCKN:</strong> <span style="font-family:monospace;font-weight:700;">${escapeHtml(senderVkn)}</span></div>
    </div>
    <div class="gib-center">
      <img src="${escapeHtml(gibLogoUrl)}" alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı" />
      <div class="doc-badge">e-İRSALİYE</div>
      <div style="font-size:9.5px;color:#475569;margin-top:3px;font-family:monospace;">TEMELIRSALIYE · ${escapeHtml(despatch.despatchType || 'SEVK')}</div>
    </div>
    <div>
      <table class="meta">
        <tr><td>Özelleştirme No</td><td style="font-family:monospace;">TR1.2.1</td></tr>
        <tr><td>İrsaliye No</td><td style="font-family:monospace;font-weight:700;">${escapeHtml(despatch.id)}</td></tr>
        <tr><td>Düzenleme Tarihi</td><td style="font-family:monospace;">${escapeHtml(formatDateTR(despatch.date))} ${escapeHtml((despatch.issueTime || '').slice(0, 5))}</td></tr>
        <tr><td>Fiili Sevk Tarihi</td><td style="font-family:monospace;">${escapeHtml(formatDateTR(despatch.actualDespatchDate || despatch.date))} ${escapeHtml((despatch.actualDespatchTime || '').slice(0, 5))}</td></tr>
        <tr><td>Durum</td><td>${escapeHtml(despatch.status)}</td></tr>
      </table>
    </div>
  </div>

  <div class="box-grid">
    <div class="box">
      <div class="box-title">SAYIN / ALICI BİLGİLERİ</div>
      <div style="font-weight:700;font-size:12px;margin-bottom:3px;">${escapeHtml(receiverName)}</div>
      <div style="color:#475569;margin-bottom:3px;">${escapeHtml(receiverAddress)}</div>
      <div style="color:#475569;"><strong>Vergi Dairesi:</strong> ${escapeHtml(receiverTaxOffice)}</div>
      <div style="color:#475569;"><strong>VKN / TCKN:</strong> <span style="font-family:monospace;font-weight:700;">${escapeHtml(receiverVkn)}</span></div>
    </div>
    <div class="box">
      <div class="box-title">SEVKİYAT &amp; TAŞIMA BİLGİLERİ</div>
      <div style="font-family:monospace;font-size:10px;word-break:break-all;margin-bottom:4px;"><strong>ETTN:</strong> ${escapeHtml(despatch.uuid || 'Henüz atanmadı')}</div>
      ${
        despatch.transportMode === 'carrier' && despatch.carrier?.name
          ? `<div><strong>Taşıyıcı Firma:</strong> ${escapeHtml(despatch.carrier.name)}</div>
             <div><strong>Taşıyıcı VKN:</strong> <span style="font-family:monospace;">${escapeHtml(despatch.carrier.taxNumber || '-')}</span></div>`
          : `<div><strong>Araç Plakası:</strong> <span style="font-family:monospace;font-weight:700;">${escapeHtml(despatch.licensePlate || '-')}${despatch.trailerPlate ? ` / Dorse: ${escapeHtml(despatch.trailerPlate)}` : ''}</span></div>
             ${driverText ? `<div><strong>Şoför:</strong> ${escapeHtml(driverText)}</div>` : ''}`
      }
      ${despatch.orderId ? `<div><strong>Sipariş No:</strong> <span style="font-family:monospace;">${escapeHtml(despatch.orderId)}</span></div>` : ''}
    </div>
  </div>

  <table class="items">
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">#</th>
        <th style="width:110px;">Malzeme Kodu</th>
        <th>Mal / Hizmet Açıklaması</th>
        <th style="width:130px;text-align:right;">Sevk Miktarı</th>
        <th style="width:160px;">Satır Notu</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr style="background:#f8fafc;font-weight:700;">
        <td colspan="3" style="text-align:right;">TOPLAM (${items.length} Kalem)</td>
        <td style="text-align:right;font-family:monospace;">${escapeHtml(totalQty)}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  ${
    despatch.notes
      ? `<div class="box" style="margin-bottom:12px;"><div class="box-title">AÇIKLAMA / NOTLAR</div><div>${escapeHtml(despatch.notes)}</div></div>`
      : ''
  }

  <div class="sigs">
    <div class="sig-box">
      <div style="font-weight:700;margin-bottom:4px;">TESLİM EDEN (GÖNDERİCİ)</div>
      <div style="font-size:10px;color:#475569;">${escapeHtml(senderName)}</div>
      <div style="margin-top:34px;color:#94a3b8;font-size:10px;">Kaşe / İmza</div>
    </div>
    <div class="sig-box">
      <div style="font-weight:700;margin-bottom:4px;">TESLİM ALAN (ALICI)</div>
      <div style="font-size:10px;color:#475569;">${escapeHtml(receiverName)}</div>
      <div style="margin-top:34px;color:#94a3b8;font-size:10px;">Ad Soyad / İmza</div>
    </div>
  </div>
  <div class="footer-note">509 Sıra No'lu Vergi Usul Kanunu Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.</div>
</body>
</html>`;
    printHtmlDocument(htmlA4);
  };

  // 5. Check Recipient GİB E-İrsaliye Taxpayer status
  const checkRecipientTaxpayer = async (taxNumber: string, silent = false) => {
    const clean = String(taxNumber || '').replace(/\D/g, '');
    if ((clean.length !== 10 && clean.length !== 11) || !hasCredentials) {
      setFormRecipientPkOptions([]);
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
        setFormRecipientPkOptions(pkList);
        setFormDestinationUrn(data.defaultPkAlias || GIB_VIRTUAL_DESPATCH_PK);
        setFormIsVirtualPk(Boolean(data.isGibVirtualPk));
        setRecipientCheckMsg(
          data.isEDespatchUser
            ? `E-İrsaliye Mükellefi (${data.title || clean}) — ${pkList.length} PK bulundu.`
            : 'Alıcı E-İrsaliye mükellefi değil. GİB Sanal PK (urn:mail:irsaliyepk@gib.gov.tr) ile güvenle gönderilecek.'
        );
      } else if (!silent) {
        setRecipientCheckMsg(data.error || 'Mükellef sorgulanamadı; varsayılan GİB Sanal PK kullanılacak.');
        setFormDestinationUrn(GIB_VIRTUAL_DESPATCH_PK);
        setFormIsVirtualPk(true);
      }
    } catch {
      setFormDestinationUrn(GIB_VIRTUAL_DESPATCH_PK);
      setFormIsVirtualPk(true);
    } finally {
      setIsCheckingRecipient(false);
    }
  };

  // 6. Open Create / Edit Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormCustomerId('');
    setFormCustomerName('');
    setFormCustomerTaxNumber('');
    setFormCustomerTaxOffice('');
    setFormCustomerAddress('');
    setFormCustomerCity('İstanbul');
    setFormCustomerDistrict('Merkez');
    setFormDestinationUrn('');
    setFormIsVirtualPk(false);
    setFormRecipientPkOptions([]);
    setRecipientCheckMsg(null);
    setFormDespatchType('SEVK');
    setFormPrefix(settings?.prefix_eirsaliye || 'IRS');
    setFormDate(todayISO());
    setFormIssueTime(nowTimeHHMMSS());
    setFormActualDate(todayISO());
    setFormActualTime(nowTimeHHMMSS());
    setFormOrderId('');
    setFormTransportMode('own');
    setFormLicensePlate('');
    setFormTrailerPlate('');
    setFormDrivers([{ firstName: '', familyName: '', nationalityId: '' }]);
    setFormCarrierName('');
    setFormCarrierVkn('');
    setFormCarrierTaxOffice('');
    setFormCarrierCity('');
    setFormDeliveryStreet('');
    setFormDeliveryDistrict('');
    setFormDeliveryCity('');
    setFormDeliveryPostal('');
    setFormNotes('');
    setFormItems([{ productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' }]);
    setValidationFeedback(null);
    setPrefixHint(null);
    setIsFormOpen(true);
    if (hasCredentials) {
      void fetchLiveDespatchPrefixes(true);
    }
  };

  const openEditModal = (d: EDespatch) => {
    setEditingId(d.id);
    setFormCustomerId(d.customerId || '');
    setFormCustomerName(d.customerName || '');
    setFormCustomerTaxNumber(d.customerTaxNumber || '');
    setFormCustomerTaxOffice(d.customerTaxOffice || '');
    setFormCustomerAddress(d.customerAddress || '');
    setFormCustomerCity(d.customerCity || 'İstanbul');
    setFormCustomerDistrict(d.customerDistrict || 'Merkez');
    setFormDestinationUrn(d.destinationUrn || '');
    setFormIsVirtualPk(Boolean(d.isGibVirtualPk));
    setFormRecipientPkOptions(d.destinationUrn ? [d.destinationUrn] : []);
    setRecipientCheckMsg(null);
    setFormDespatchType(d.despatchType === 'MATBUDAN' ? 'MATBUDAN' : 'SEVK');
    setFormPrefix(settings?.prefix_eirsaliye || 'IRS');
    setFormDate((d.date || todayISO()).slice(0, 10));
    setFormIssueTime(d.issueTime || nowTimeHHMMSS());
    setFormActualDate((d.actualDespatchDate || d.date || todayISO()).slice(0, 10));
    setFormActualTime(d.actualDespatchTime || d.issueTime || nowTimeHHMMSS());
    setFormOrderId(d.orderId || '');
    setFormTransportMode(d.transportMode === 'carrier' ? 'carrier' : 'own');
    setFormLicensePlate(d.licensePlate || '');
    setFormTrailerPlate(d.trailerPlate || '');
    setFormDrivers(
      Array.isArray(d.drivers) && d.drivers.length > 0
        ? d.drivers
        : [{ firstName: '', familyName: '', nationalityId: '' }]
    );
    setFormCarrierName(d.carrier?.name || '');
    setFormCarrierVkn(d.carrier?.taxNumber || '');
    setFormCarrierTaxOffice(d.carrier?.taxOffice || '');
    setFormCarrierCity(d.carrier?.city || '');
    setFormDeliveryStreet(d.deliveryAddress?.street || d.customerAddress || '');
    setFormDeliveryDistrict(d.deliveryAddress?.district || d.customerDistrict || '');
    setFormDeliveryCity(d.deliveryAddress?.city || d.customerCity || '');
    setFormDeliveryPostal(d.deliveryAddress?.postalZone || '');
    setFormNotes(d.notes || '');
    setFormItems(
      Array.isArray(d.items) && d.items.length > 0
        ? d.items
        : [{ productName: '', code: '', quantity: 1, unit: 'Adet', unitPrice: 0, note: '' }]
    );
    setValidationFeedback(null);
    setPrefixHint(null);
    setIsFormOpen(true);
    if (hasCredentials) {
      void fetchLiveDespatchPrefixes(true);
    }
  };

  const handleSelectCustomer = (customerId: string) => {
    setFormCustomerId(customerId);
    const c = customers.find((x) => String(x.id) === String(customerId));
    if (!c) return;
    setFormCustomerName(c.companyName || c.name || '');
    const vkn = String(c.taxNumber || c.tcNo || '').replace(/\D/g, '');
    setFormCustomerTaxNumber(vkn);
    setFormCustomerTaxOffice(c.taxOffice || '');
    setFormCustomerAddress(c.address || '');
    setFormCustomerCity(c.city || 'İstanbul');
    setFormCustomerDistrict(c.district || 'Merkez');
    setFormDeliveryStreet(c.address || '');
    setFormDeliveryCity(c.city || 'İstanbul');
    setFormDeliveryDistrict(c.district || 'Merkez');
    if (vkn.length === 10 || vkn.length === 11) {
      void checkRecipientTaxpayer(vkn, true);
    }
  };

  const handleFillFromOrder = (orderId: string) => {
    setFormOrderId(orderId);
    const ord = orders.find((o) => String(o.id) === String(orderId));
    if (!ord) return;
    if (ord.customerId) {
      handleSelectCustomer(String(ord.customerId));
    } else if (ord.customerName) {
      setFormCustomerName(ord.customerName);
    }
    if (Array.isArray(ord.items) && ord.items.length > 0) {
      setFormItems(
        ord.items.map((it: any) => ({
          productId: it.productId,
          productName: it.productName || it.name || 'Ürün',
          code: it.code || '',
          quantity: Number(it.quantity) || 1,
          unit: it.unit || 'Adet',
          unitPrice: Number(it.price ?? it.unitPrice ?? 0) || 0,
          note: '',
        }))
      );
    }
    toast.success(`${ord.id} sipariş kalemleri irsaliyeye aktarıldı.`);
  };

  const buildDraftObjectFromForm = (): EDespatch | null => {
    if (!formCustomerName.trim()) {
      toast.error('Lütfen alıcı (cari) ünvanını seçin veya girin.');
      return null;
    }
    const cleanVkn = formCustomerTaxNumber.replace(/\D/g, '');
    if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
      toast.error('Alıcı VKN (10 hane) veya TCKN (11 hane) geçerli olmalıdır.');
      return null;
    }
    const validItems = formItems.filter((it) => it.productName.trim() && Number(it.quantity) > 0);
    if (validItems.length === 0) {
      toast.error('En az bir sevk kalemi (ürün adı ve miktarı) giriniz.');
      return null;
    }
    if (formTransportMode === 'carrier') {
      const cVkn = formCarrierVkn.replace(/\D/g, '');
      if (!formCarrierName.trim() || (cVkn.length !== 10 && cVkn.length !== 11)) {
        toast.error('Taşıyıcı firma seçildiğinde Taşıyıcı Ünvan ve 10/11 haneli VKN/TCKN zorunludur.');
        return null;
      }
    } else {
      const hasPlate = formLicensePlate.trim().length >= 5;
      const validDriver = formDrivers.some(
        (d) =>
          d.firstName.trim() &&
          d.familyName.trim() &&
          d.nationalityId.replace(/\D/g, '').length === 11
      );
      if (!hasPlate || !validDriver) {
        toast.error(
          'GİB E-İrsaliye kuralları gereği kendi aracınızla sevklerde Araç Plakası ve en az 1 Şoför (Ad, Soyad, 11 haneli TCKN) zorunludur.'
        );
        return null;
      }
    }

    const totalQty = validItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    const totalAmt = validItems.reduce(
      (s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
      0
    );

    const existing = editingId ? despatches.find((x) => x.id === editingId) : undefined;
    return {
      id: editingId || generateDraftDespatchId(formPrefix),
      uuid: existing?.uuid || '',
      direction: 'outbox',
      profileId: 'TEMELIRSALIYE',
      despatchType: formDespatchType,
      customerId: formCustomerId || undefined,
      customerName: formCustomerName.trim(),
      customerTaxNumber: cleanVkn,
      customerTaxOffice: formCustomerTaxOffice.trim(),
      customerAddress: formCustomerAddress.trim(),
      customerCity: formCustomerCity.trim() || 'İstanbul',
      customerDistrict: formCustomerDistrict.trim() || 'Merkez',
      sourceUrn: settings.eirsaliye_gb_alias || '',
      destinationUrn: formDestinationUrn.trim() || GIB_VIRTUAL_DESPATCH_PK,
      isGibVirtualPk: formIsVirtualPk || formDestinationUrn.trim() === GIB_VIRTUAL_DESPATCH_PK,
      date: formDate,
      issueTime: formIssueTime,
      actualDespatchDate: formActualDate || formDate,
      actualDespatchTime: formActualTime || formIssueTime,
      transportMode: formTransportMode,
      licensePlate: formTransportMode === 'own' ? formLicensePlate.trim().toUpperCase() : '',
      trailerPlate: formTransportMode === 'own' ? formTrailerPlate.trim().toUpperCase() : '',
      drivers:
        formTransportMode === 'own'
          ? formDrivers
              .filter((d) => d.firstName.trim() || d.familyName.trim() || d.nationalityId.trim())
              .map((d) => ({
                firstName: d.firstName.trim(),
                familyName: d.familyName.trim(),
                nationalityId: d.nationalityId.replace(/\D/g, ''),
              }))
          : [],
      carrier:
        formTransportMode === 'carrier'
          ? {
              name: formCarrierName.trim(),
              taxNumber: formCarrierVkn.replace(/\D/g, ''),
              taxOffice: formCarrierTaxOffice.trim(),
              city: formCarrierCity.trim(),
            }
          : null,
      deliveryAddress: {
        street: formDeliveryStreet.trim() || formCustomerAddress.trim() || 'Merkez',
        district: formDeliveryDistrict.trim() || formCustomerDistrict.trim() || 'Merkez',
        city: formDeliveryCity.trim() || formCustomerCity.trim() || 'İstanbul',
        postalZone: formDeliveryPostal.trim(),
        country: 'Türkiye',
      },
      items: validItems,
      totalQuantity: totalQty,
      totalAmount: totalAmt,
      currency: 'TRY',
      status: existing?.status || 'Taslak',
      orderId: formOrderId || undefined,
      notes: formNotes.trim(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  };

  // 7. Validate UBL-TR DespatchAdvice XML on KolayEntegrasyon (GİB XSD + Schematron)
  const handleValidateDespatch = async (despatchObj: EDespatch, fromModal = false) => {
    if (!hasCredentials) {
      toast.error('Esila Efatura bilgileri tanımlı değil.');
      return;
    }
    setIsValidatingXml(true);
    if (fromModal) setValidationFeedback(null);
    try {
      const cust = customers.find((c) => String(c.id) === String(despatchObj.customerId));
      const res = await fetch('/api/kolayentegrasyon/despatch/validate', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          despatch: despatchObj,
          customer: cust || {
            companyName: despatchObj.customerName,
            taxNumber: despatchObj.customerTaxNumber,
            taxOffice: despatchObj.customerTaxOffice,
            address: despatchObj.customerAddress,
            city: despatchObj.customerCity,
            district: despatchObj.customerDistrict,
          },
          items: despatchObj.items,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        const msg = data.explanation || 'UBL-TR 1.2 DespatchAdvice GİB Şema ve Şematron doğrulamasından geçti.';
        if (fromModal) setValidationFeedback({ valid: true, message: msg });
        toast.success(msg);
      } else {
        const msg = data.cause ? `${data.explanation} (${data.cause})` : (data.error || data.explanation || 'Doğrulama başarısız.');
        if (fromModal) setValidationFeedback({ valid: false, message: msg });
        toast.error(msg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Doğrulama servisine erişilemedi.';
      if (fromModal) setValidationFeedback({ valid: false, message: msg });
      toast.error(msg);
    } finally {
      setIsValidatingXml(false);
    }
  };

  // 8. Send Single Despatch to KolayEntegrasyon (GİB)
  const sendSingleDespatch = async (despatchObj: EDespatch, customPrefix?: string) => {
    if (!hasCredentials) {
      toast.error('Esila Efatura kullanıcı adı ve şifresini Ayarlar > E-Fatura sekmesinden tanımlayınız.');
      return false;
    }
    setSendingIds((prev) => ({ ...prev, [despatchObj.id]: true }));
    try {
      const cust = customers.find((c) => String(c.id) === String(despatchObj.customerId));
      const res = await fetch('/api/kolayentegrasyon/despatch/send', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          ...credsPayload(),
          despatch: {
            ...despatchObj,
            documentNoPrefix: customPrefix || settings.prefix_eirsaliye || 'IRS',
          },
          customer: cust || {
            companyName: despatchObj.customerName,
            taxNumber: despatchObj.customerTaxNumber,
            taxOffice: despatchObj.customerTaxOffice,
            address: despatchObj.customerAddress,
            city: despatchObj.customerCity,
            district: despatchObj.customerDistrict,
          },
          items: despatchObj.items,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const updatedRecord: EDespatch = {
          ...despatchObj,
          id: data.documentID || despatchObj.id,
          uuid: data.documentUUID || despatchObj.uuid,
          sourceUrn: data.sourceUrn || despatchObj.sourceUrn,
          destinationUrn: data.destinationUrn || despatchObj.destinationUrn,
          isGibVirtualPk: Boolean(data.isGibVirtualPk),
          xmlContent: data.xmlContent || despatchObj.xmlContent,
          status: 'Gönderildi',
          gibStatusCode: data.code || '000',
          gibStatusDescription: data.explanation || 'E-İrsaliye başarıyla gönderildi.',
          updatedAt: new Date().toISOString(),
        };
        store.setEDespatches((prev: EDespatch[]) => {
          const withoutOld = prev.filter((x) => x.id !== despatchObj.id && x.id !== updatedRecord.id);
          return [updatedRecord, ...withoutOld];
        });
        toast.success(`E-İrsaliye gönderildi: ${updatedRecord.id}`);
        return true;
      } else {
        const errMsg = data.error || data.explanation || 'E-İrsaliye gönderilemedi.';
        store.setEDespatches((prev: EDespatch[]) => {
          const exists = prev.some((x) => x.id === despatchObj.id);
          const failedRec: EDespatch = {
            ...despatchObj,
            status: 'Hatalı',
            gibStatusDescription: errMsg,
            updatedAt: new Date().toISOString(),
          };
          return exists
            ? prev.map((x) => (x.id === despatchObj.id ? failedRec : x))
            : [failedRec, ...prev];
        });
        toast.error(`Gönderim Hatası: ${errMsg}`);
        return false;
      }
    } catch (err: any) {
      toast.error(err?.message || 'E-İrsaliye gönderilirken bağlantı hatası oluştu.');
      return false;
    } finally {
      setSendingIds((prev) => ({ ...prev, [despatchObj.id]: false }));
    }
  };

  const handleSaveForm = async (andSend: boolean) => {
    const draft = buildDraftObjectFromForm();
    if (!draft) return;

    setIsSubmittingForm(true);
    try {
      if (!andSend) {
        store.setEDespatches((prev: EDespatch[]) => {
          const exists = prev.some((x) => x.id === draft.id);
          return exists ? prev.map((x) => (x.id === draft.id ? draft : x)) : [draft, ...prev];
        });
        toast.success('E-İrsaliye taslağı kaydedildi.');
        setIsFormOpen(false);
        setActiveTab('drafts');
      } else {
        const ok = await sendSingleDespatch(draft, formPrefix);
        if (ok) {
          setIsFormOpen(false);
          setActiveTab('outbox');
        }
      }
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const handleBulkSendDrafts = async () => {
    const targets = draftDespatches.filter((d) => selectedDraftIds.includes(d.id));
    if (targets.length === 0) return;
    setIsBulkSending(true);
    let okCount = 0;
    for (const d of targets) {
      const ok = await sendSingleDespatch(d);
      if (ok) okCount++;
    }
    setSelectedDraftIds([]);
    setIsBulkSending(false);
    if (okCount > 0) {
      toast.success(`${okCount}/${targets.length} taslak E-İrsaliye GİB'e gönderildi.`);
      setActiveTab('outbox');
    }
  };

  const handleDeleteDraft = (id: string) => {
    store.setEDespatches((prev: EDespatch[]) => prev.filter((x) => x.id !== id));
    setSelectedDraftIds((prev) => prev.filter((x) => x !== id));
    toast.success('Taslak silindi.');
  };

  // 9. Convert Sent E-İrsaliye to E-Fatura Draft
  const handleConvertToInvoice = (d: EDespatch) => {
    if (d.linkedInvoiceId) {
      toast(`Bu irsaliye zaten ${d.linkedInvoiceId} faturasına bağlanmış.`, { icon: 'ℹ️' });
      return;
    }
    const invoiceId = `FAT-${Date.now().toString().slice(-6)}`;
    const items = (d.items || []).map((it) => ({
      productId: it.productId || '',
      productName: it.productName,
      quantity: Number(it.quantity) || 1,
      unit: it.unit || 'Adet',
      price: Number(it.unitPrice) || 0,
      taxRate: 20,
    }));
    const amount = items.reduce((s, it) => s + it.quantity * it.price, 0) || Number(d.totalAmount) || 0;
    const newInvoice: any = {
      id: invoiceId,
      orderId: d.orderId || '',
      customerId: d.customerId || '',
      customerName: d.customerName,
      customerTaxNumber: d.customerTaxNumber || '',
      amount,
      total: amount,
      type: 'E-Fatura',
      scenario: 'TICARIFATURA',
      invoiceType: 'SATIS',
      status: 'Taslak',
      date: todayISO(),
      despatchId: d.id,
      despatchDate: d.date,
      notes: `İrsaliye No: ${d.id} (${formatDateTR(d.date)}) karşılığı düzenlenmiştir.`,
      items,
    };
    store.setEInvoices((prev: any[]) => [newInvoice, ...prev]);
    store.setEDespatches((prev: EDespatch[]) =>
      prev.map((x) => (x.id === d.id ? { ...x, linkedInvoiceId: invoiceId } : x))
    );
    toast.success(`E-Fatura taslağı oluşturuldu (${invoiceId}). E-Fatura modülünden gönderebilirsiniz.`);
  };

  // 10. Open & Send Incoming E-İrsaliye ReceiptAdvice Response
  const openResponseModal = (d: EDespatch) => {
    setResponseTarget(d);
    setResponseCode('KABUL');
    setResponseNote('');
    const parsedItems =
      d.items && d.items.length > 0 ? d.items : parseLinesFromDespatchXml(d.xmlContent);
    setReceiptLines(
      parsedItems.map((it, idx) => ({
        lineId: idx + 1,
        itemName: it.productName || `Kalem ${idx + 1}`,
        unit: it.unit || 'Adet',
        deliveredQty: Number(it.quantity) || 1,
        receivedQuantity: Number(it.quantity) || 1,
        rejectedQuantity: 0,
        shortQuantity: 0,
        oversupplyQuantity: 0,
        rejectReason: '',
      }))
    );
    setUseLineReceiptMode(false);
  };

  const handleSendAppResponse = async () => {
    if (!responseTarget || !hasCredentials) return;
    setIsSendingResponse(true);
    try {
      const payload: Record<string, any> = {
        ...credsPayload(),
        uuid: responseTarget.uuid,
        despatchId: responseTarget.id,
        despatchDate: responseTarget.date,
        responseCode,
        receiptAdviceNote: responseNote.trim(),
        selectedPrefix: settings.eirsaliye_receipt_prefix || '',
      };

      if (useLineReceiptMode && receiptLines.length > 0) {
        payload.lines = receiptLines;
        payload.destinationUrn = responseTarget.sourceUrn || '';
        payload.receiverParty = {
          name: responseTarget.customerName || 'Gönderici Firma',
          taxNumber: responseTarget.customerTaxNumber || '1111111111',
        };
      }

      const res = await fetch('/api/kolayentegrasyon/despatch/app-response', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        const nextStatus =
          responseCode === 'RED'
            ? 'Reddedildi'
            : responseCode === 'KISMIKABUL'
              ? 'Kısmi Kabul'
              : 'Kabul Edildi';
        store.setEDespatches((prev: EDespatch[]) =>
          prev.map((x) =>
            x.id === responseTarget.id
              ? {
                  ...x,
                  status: nextStatus,
                  responseCode,
                  responseNote: responseNote.trim(),
                  responseDate: new Date().toISOString(),
                  receiptAdviceUuid: data.documentUUID || x.receiptAdviceUuid,
                  receiptAdviceId: data.documentID || x.receiptAdviceId,
                }
              : x
          )
        );
        toast.success(data.explanation || `İrsaliye yanıtı (${responseCode}) GİB'e iletildi.`);
        setResponseTarget(null);
      } else {
        toast.error(data.error || data.explanation || 'İrsaliye yanıtı gönderilemedi.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'İrsaliye yanıtı gönderilirken hata oluştu.');
    } finally {
      setIsSendingResponse(false);
    }
  };

  // 11. Taxpayer Lookup Modal Submit
  const handleTaxpayerLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupVkn.replace(/\D/g, '');
    if (clean.length !== 10 && clean.length !== 11) {
      toast.error('Lütfen 10 haneli VKN veya 11 haneli TCKN giriniz.');
      return;
    }
    if (!hasCredentials) {
      toast.error('Esila Efatura bilgileri tanımlı değil.');
      return;
    }
    setIsLookingUpTaxpayer(true);
    setLookupResult(null);
    try {
      const res = await fetch('/api/kolayentegrasyon/despatch/check-taxpayer', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({ ...credsPayload(), vkn: clean }),
      });
      const data = await res.json();
      setLookupResult(data);
    } catch (err: any) {
      setLookupResult({ success: false, error: err?.message || 'Sorgulama hatası.' });
    } finally {
      setIsLookingUpTaxpayer(false);
    }
  };

  const renderStatusBadge = (status: string, responseCode?: string) => {
    const s = String(status || 'Taslak');
    if (s === 'Onaylandı' || s === 'Kabul Edildi' || responseCode === 'KABUL') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 size={12} /> {s}
        </span>
      );
    }
    if (s === 'Kısmi Kabul' || responseCode === 'KISMIKABUL') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <AlertTriangle size={12} /> {s}
        </span>
      );
    }
    if (s === 'Hatalı' || s === 'Reddedildi' || s === 'İptal Edildi' || responseCode === 'RED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle size={12} /> {s}
        </span>
      );
    }
    if (s === 'Gönderildi' || s === 'İşleniyor') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
          <Clock size={12} /> {s}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        {s}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Truck size={22} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">E-İrsaliye Yönetimi</h1>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                  hasCredentials
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {hasCredentials ? 'Esila E-İrsaliye Bağlı' : 'Entegrasyon Ayarı Gerekli'}
              </span>
              {settings.prefix_eirsaliye && (
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  Seri: {settings.prefix_eirsaliye}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              GİB UBL-TR 1.2 DespatchAdvice & İrsaliye Yanıtı (ReceiptAdvice) ·{' '}
              {settings.eirsaliye_gb_alias ? (
                <span className="font-mono text-slate-600">{settings.eirsaliye_gb_alias}</span>
              ) : (
                'GB etiketi ilk gönderimde veya yenilemede web servisten otomatik çekilir'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncDespatchMeta}
            disabled={isSyncingMeta}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw size={14} className={isSyncingMeta ? 'animate-spin' : ''} />
            GB/PK & Seri Yenile
          </button>
          <button
            type="button"
            onClick={() => {
              setLookupVkn('');
              setLookupResult(null);
              setIsTaxpayerModalOpen(true);
            }}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg inline-flex items-center gap-1.5"
          >
            <Building2 size={14} />
            Mükellef Sorgula
          </button>
          <button
            type="button"
            onClick={() => syncDirectionFromPortal('both')}
            disabled={isSyncingAll}
            className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw size={14} className={isSyncingAll ? 'animate-spin' : ''} />
            {isSyncingAll ? 'Çekiliyor...' : 'Portaldan Gelen & Giden Çek'}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5"
          >
            <Plus size={15} />
            Yeni E-İrsaliye
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Taslak / Hatalı</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{draftDespatches.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Giden E-İrsaliyeler</div>
          <div className="text-2xl font-bold text-sky-700 mt-1 tabular-nums">{outboxDespatches.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Gelen E-İrsaliyeler</div>
          <div className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">{inboxDespatches.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-500">Onaylı / Kabul Edilen</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{acceptedCount}</div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('drafts')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'drafts'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText size={14} />
              Taslaklar ({draftDespatches.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('outbox')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'outbox'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight size={14} />
              Giden İrsaliyeler ({outboxDespatches.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'inbox'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Inbox size={14} />
              Gelen İrsaliyeler ({inboxDespatches.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="No, Cari, VKN, Plaka ara..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {activeTab !== 'drafts' && (
              <>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </>
            )}

            {activeTab === 'drafts' && selectedDraftIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkSendDrafts}
                disabled={isBulkSending}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send size={13} />
                {isBulkSending ? 'Gönderiliyor...' : `Seçilenleri Gönder (${selectedDraftIds.length})`}
              </button>
            )}

            {activeTab === 'outbox' && (
              <>
                <button
                  type="button"
                  onClick={() => handleQueryStatus()}
                  disabled={isQueryingStatus}
                  className="px-3 py-1.5 text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={isQueryingStatus ? 'animate-spin' : ''} />
                  GİB Durum Sorgula
                </button>
                <button
                  type="button"
                  onClick={() => syncDirectionFromPortal('outbox')}
                  disabled={isSyncingAll}
                  className="px-3 py-1.5 text-xs font-semibold bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={isSyncingAll ? 'animate-spin' : ''} />
                  Gidenleri Çek
                </button>
              </>
            )}

            {activeTab === 'inbox' && (
              <button
                type="button"
                onClick={() => syncDirectionFromPortal('inbox')}
                disabled={isSyncingAll}
                className="px-3 py-1.5 text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw size={13} className={isSyncingAll ? 'animate-spin' : ''} />
                Gelenleri Çek
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                {activeTab === 'drafts' && (
                  <th className="py-3 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={
                        visibleList.length > 0 &&
                        visibleList.every((d) => selectedDraftIds.includes(d.id))
                      }
                      onChange={(e) =>
                        setSelectedDraftIds(e.target.checked ? visibleList.map((d) => d.id) : [])
                      }
                      className="rounded border-slate-300 text-emerald-600"
                    />
                  </th>
                )}
                <th className="py-3 px-4">İrsaliye No / ETTN</th>
                <th className="py-3 px-4">{activeTab === 'inbox' ? 'Gönderici' : 'Alıcı / Cari'}</th>
                <th className="py-3 px-4">Tarih / Sevk</th>
                <th className="py-3 px-4">Taşıma / Sevkiyat</th>
                <th className="py-3 px-4 text-right">Kalem / Miktar</th>
                <th className="py-3 px-4">GİB Durumu</th>
                <th className="py-3 px-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleList.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeTab === 'drafts' ? 8 : 7}
                    className="py-12 text-center text-slate-400 text-sm"
                  >
                    {activeTab === 'drafts'
                      ? 'Henüz taslak E-İrsaliye bulunmuyor. "Yeni E-İrsaliye" butonuyla oluşturabilirsiniz.'
                      : activeTab === 'inbox'
                        ? 'Kayıtlı gelen E-İrsaliye yok. "Gelenleri Çek" ile Esila Portaldan çekebilirsiniz.'
                        : 'Kayıtlı giden E-İrsaliye yok. Yeni E-İrsaliye kesebilir veya "Gidenleri Çek" ile portaldan çekebilirsiniz.'}
                  </td>
                </tr>
              ) : (
                visibleList.map((d) => {
                  const isSending = Boolean(sendingIds[d.id]);
                  const itemCount = Array.isArray(d.items) ? d.items.length : 0;
                  const totalQty =
                    d.totalQuantity ||
                    (Array.isArray(d.items)
                      ? d.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
                      : 0);

                  return (
                    <tr key={`${d.direction}-${d.id}-${d.uuid || ''}`} className="hover:bg-slate-50/70">
                      {activeTab === 'drafts' && (
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            checked={selectedDraftIds.includes(d.id)}
                            onChange={(e) =>
                              setSelectedDraftIds((prev) =>
                                e.target.checked
                                  ? [...prev, d.id]
                                  : prev.filter((x) => x !== d.id)
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600"
                          />
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 text-xs">{d.id}</div>
                        {d.uuid && (
                          <div className="font-mono text-[10px] text-slate-400 truncate max-w-[180px]" title={d.uuid}>
                            {d.uuid}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {d.despatchType || 'SEVK'}
                          </span>
                          {d.linkedInvoiceId && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                              Fatura: {d.linkedInvoiceId}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 text-xs">{d.customerName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {d.customerTaxNumber || '-'}
                        </div>
                        {d.isGibVirtualPk && (
                          <span className="inline-block mt-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            GİB Sanal PK
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                        <div>{formatDateTR(d.date)}</div>
                        {d.actualDespatchDate && (
                          <div className="text-[11px] text-slate-400">
                            Fiili: {formatDateTR(d.actualDespatchDate)} {d.actualDespatchTime?.slice(0, 5) || ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {d.transportMode === 'carrier' && d.carrier?.name ? (
                          <div>
                            <div className="font-medium text-slate-800">{d.carrier.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{d.carrier.taxNumber}</div>
                          </div>
                        ) : d.licensePlate ? (
                          <div>
                            <div className="font-mono font-semibold text-slate-800">
                              {d.licensePlate}
                              {d.trailerPlate ? ` / ${d.trailerPlate}` : ''}
                            </div>
                            {d.drivers && d.drivers[0] && (
                              <div className="text-[11px] text-slate-400">
                                {d.drivers[0].firstName} {d.drivers[0].familyName}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-xs tabular-nums">
                        <div className="font-semibold text-slate-800">
                          {itemCount > 0 ? `${itemCount} kalem` : '—'}
                        </div>
                        {totalQty > 0 && (
                          <div className="text-[11px] text-slate-500">Top. {totalQty}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col items-start gap-1">
                          {renderStatusBadge(d.status, d.responseCode)}
                          {activeTab === 'inbox' && (
                            d.warehouseReceiptStatus === 'Onaylandı' ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700"
                                title={d.warehouseReceiptWarehouse ? `Depo: ${d.warehouseReceiptWarehouse}` : undefined}
                              >
                                <ClipboardCheck size={10} />
                                Depo Onaylı{d.warehouseReceiptWarehouse ? ` · ${d.warehouseReceiptWarehouse}` : ''}
                              </span>
                            ) : d.warehouseReceiptStatus === 'Kısmi Onay' ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-700"
                                title={d.warehouseReceiptWarehouse ? `Depo: ${d.warehouseReceiptWarehouse}` : undefined}
                              >
                                <ClipboardCheck size={10} />
                                Kısmi Onaylı{d.warehouseReceiptWarehouse ? ` · ${d.warehouseReceiptWarehouse}` : ''}
                              </span>
                            ) : d.warehouseReceiptStatus === 'Reddedildi' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700">
                                <XCircle size={10} />
                                Depo Reddetti
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                                <Clock size={10} />
                                Mal Kabul Bekliyor
                              </span>
                            )
                          )}
                        </div>
                        {d.gibStatusDescription && (
                          <div
                            className="text-[10px] text-slate-500 mt-0.5 max-w-[200px] truncate"
                            title={d.gibStatusDescription}
                          >
                            {d.gibStatusDescription}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1 justify-end">
                          {activeTab === 'drafts' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPreviewModal(d)}
                                title="Önizle & Yazdır (A4 / 80mm)"
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(d)}
                                title="Düzenle"
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleValidateDespatch(d, false)}
                                disabled={isValidatingXml}
                                title="GİB XML Doğrula"
                                className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg disabled:opacity-50"
                              >
                                <ShieldCheck size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => sendSingleDespatch(d)}
                                disabled={isSending}
                                title="GİB'e Gönder"
                                className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <Send size={12} />
                                {isSending ? '...' : 'Gönder'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDraft(d.id)}
                                title="Sil"
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}

                          {activeTab === 'outbox' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPreviewModal(d)}
                                title="Önizle & Yazdır (A4 / 80mm)"
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQueryStatus([d])}
                                title="Durum Sorgula"
                                className="p-1.5 text-sky-600 hover:bg-sky-50 rounded-lg"
                              >
                                <RefreshCw size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDocument(d, 'PDF')}
                                disabled={downloadingId === `${d.id}-PDF`}
                                title="Resmi PDF İndir"
                                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                              >
                                <FileDown size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDocument(d, 'XML')}
                                disabled={downloadingId === `${d.id}-XML`}
                                title="UBL-TR XML İndir"
                                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                              >
                                <FileCode2 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConvertToInvoice(d)}
                                title="E-Fatura Taslağına Dönüştür"
                                className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                              >
                                Faturalaştır
                              </button>
                            </>
                          )}

                          {activeTab === 'inbox' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPreviewModal(d)}
                                title="Önizle & Yazdır (A4 / 80mm)"
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDocument(d, 'PDF')}
                                disabled={downloadingId === `${d.id}-PDF`}
                                title="Resmi PDF İndir"
                                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                              >
                                <FileDown size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDocument(d, 'XML')}
                                disabled={downloadingId === `${d.id}-XML`}
                                title="UBL-TR XML İndir"
                                className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                              >
                                <FileCode2 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setWarehouseReceiptTarget(d)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1 border ${
                                  !d.warehouseReceiptStatus || d.warehouseReceiptStatus === 'Bekliyor'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                }`}
                              >
                                <ClipboardCheck size={12} />
                                {!d.warehouseReceiptStatus || d.warehouseReceiptStatus === 'Bekliyor'
                                  ? 'Depo Mal Kabul'
                                  : 'Mal Kabul Detay'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openResponseModal(d)}
                                className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1"
                              >
                                <CheckSquare size={12} />
                                İrsaliye Yanıtı
                              </button>
                            </>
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

      {/* Create / Edit E-İrsaliye Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                  <Truck size={16} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? `E-İrsaliye Düzenle (${editingId})` : 'Yeni E-İrsaliye Oluştur (UBL-TR 1.2)'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    TEMELIRSALIYE profili ile Esila Efatura üzerinden GİB'e doğrudan gönderilir.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Quick Fill from Order */}
              {orders.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Siparişten / Satıştan Doldur:
                  </span>
                  <select
                    value={formOrderId}
                    onChange={(e) => handleFillFromOrder(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">— Mevcut bir sipariş seçin (opsiyonel) —</option>
                    {orders.slice(0, 60).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.id} — {o.customerName} ({formatDateTR(o.date)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Alıcı Bilgileri */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Building2 size={14} /> Alıcı (Teslim Alan) Bilgileri
                  </h3>
                  <button
                    type="button"
                    onClick={() => checkRecipientTaxpayer(formCustomerTaxNumber, false)}
                    disabled={isCheckingRecipient || !formCustomerTaxNumber}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={isCheckingRecipient ? 'animate-spin' : ''} />
                    GİB E-İrsaliye Mükellefiyet Sorgula
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Kayıtlı Cari Seç</label>
                    <select
                      value={formCustomerId}
                      onChange={(e) => handleSelectCustomer(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">— Serbest Giriş veya Cari Seç —</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName || c.name} ({c.taxNumber || c.tcNo || 'VKN Yok'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Alıcı Ünvan / Ad Soyad *</label>
                    <input
                      type="text"
                      value={formCustomerName}
                      onChange={(e) => setFormCustomerName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="Örn: ABC Lojistik Ltd. Şti."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">VKN / TCKN *</label>
                    <input
                      type="text"
                      value={formCustomerTaxNumber}
                      onChange={(e) => setFormCustomerTaxNumber(e.target.value.replace(/\D/g, '').slice(0, 11))}
                      onBlur={() => {
                        if (formCustomerTaxNumber.length === 10 || formCustomerTaxNumber.length === 11) {
                          void checkRecipientTaxpayer(formCustomerTaxNumber, true);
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
                      value={formCustomerTaxOffice}
                      onChange={(e) => setFormCustomerTaxOffice(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="Vergi Dairesi"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Alıcı Posta Kutusu (PK URN)
                    </label>
                    {formRecipientPkOptions.length > 1 ? (
                      <select
                        value={formDestinationUrn}
                        onChange={(e) => {
                          setFormDestinationUrn(e.target.value);
                          setFormIsVirtualPk(e.target.value === GIB_VIRTUAL_DESPATCH_PK);
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono bg-white"
                      >
                        {formRecipientPkOptions.map((pk) => (
                          <option key={pk} value={pk}>
                            {pk}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={formDestinationUrn}
                        onChange={(e) => {
                          setFormDestinationUrn(e.target.value);
                          setFormIsVirtualPk(e.target.value.trim() === GIB_VIRTUAL_DESPATCH_PK);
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
                      formIsVirtualPk
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {recipientCheckMsg}
                  </div>
                )}
              </div>

              {/* Belge ve Fiili Sevk Tarihleri */}
              <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">İrsaliye Tipi</label>
                  <select
                    value={formDespatchType}
                    onChange={(e) => setFormDespatchType(e.target.value as 'SEVK' | 'MATBUDAN')}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="SEVK">SEVK</option>
                    <option value="MATBUDAN">MATBUDAN</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Seri Ön Eki</label>
                    {hasCredentials && (
                      <button
                        type="button"
                        onClick={() => void fetchLiveDespatchPrefixes(false)}
                        disabled={isFetchingPrefixes}
                        title="Webservisten güncel irsaliye serilerini çek"
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-0.5 disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={isFetchingPrefixes ? 'animate-spin' : ''} />
                        Çek
                      </button>
                    )}
                  </div>
                  {despatchPrefixOptions.length > 0 ? (
                    <select
                      value={formPrefix}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setFormPrefix(nextVal);
                        const matched = despatchPrefixOptions.find((p) => p.prefix === nextVal);
                        setPrefixHint(
                          matched?.lastDespatchId
                            ? `Son: ${matched.lastDespatchId}`
                            : matched?.nextSequence
                              ? `Sıra: ${matched.nextSequence}`
                              : 'Webservisten çekildi'
                        );
                      }}
                      className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono uppercase bg-white"
                    >
                      {despatchPrefixOptions.map((opt) => (
                        <option key={opt.prefix} value={opt.prefix}>
                          {opt.prefix}
                          {opt.lastDespatchId ? ` (${opt.lastDespatchId.slice(-6)})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={formPrefix}
                      onChange={(e) =>
                        setFormPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono uppercase"
                      placeholder="IRS"
                    />
                  )}
                  {prefixHint && (
                    <p className="text-[10px] text-emerald-700 mt-0.5 truncate" title={prefixHint}>
                      {prefixHint}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Düzenleme Tarihi</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Düzenleme Saati</label>
                  <input
                    type="time"
                    step="1"
                    value={formIssueTime}
                    onChange={(e) => setFormIssueTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Tarihi *</label>
                  <input
                    type="date"
                    value={formActualDate}
                    onChange={(e) => setFormActualDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fiili Sevk Saati *</label>
                  <input
                    type="time"
                    step="1"
                    value={formActualTime}
                    onChange={(e) => setFormActualTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Sevkiyat / Taşıma Bilgileri */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Truck size={14} /> Taşıma & Şoför / Nakliye Bilgileri (GİB Zorunlu)
                  </h3>
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFormTransportMode('own')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md ${
                        formTransportMode === 'own'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Kendi Aracımız (Plaka + Şoför)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormTransportMode('carrier')}
                      className={`px-3 py-1 text-xs font-semibold rounded-md ${
                        formTransportMode === 'carrier'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Kargo / Nakliye Firması
                    </button>
                  </div>
                </div>

                {formTransportMode === 'own' ? (
                  <div className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Araç Plakası *</label>
                        <input
                          type="text"
                          value={formLicensePlate}
                          onChange={(e) => setFormLicensePlate(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                          placeholder="Örn: 34ABC123"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Dorse Plakası (Opsiyonel)</label>
                        <input
                          type="text"
                          value={formTrailerPlate}
                          onChange={(e) => setFormTrailerPlate(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                          placeholder="Örn: 34DOR456"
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
                            setFormDrivers((prev) => [
                              ...prev,
                              { firstName: '', familyName: '', nationalityId: '' },
                            ])
                          }
                          className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          + Şoför Ekle
                        </button>
                      </div>
                      {formDrivers.map((drv, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={drv.firstName}
                            onChange={(e) =>
                              setFormDrivers((prev) =>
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
                              setFormDrivers((prev) =>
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
                              setFormDrivers((prev) =>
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
                            {formDrivers.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormDrivers((prev) => prev.filter((_, i) => i !== idx))
                                }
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Taşıyıcı VKN/TCKN *</label>
                      <input
                        type="text"
                        value={formCarrierVkn}
                        onChange={(e) =>
                          setFormCarrierVkn(e.target.value.replace(/\D/g, '').slice(0, 11))
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                        placeholder="10 veya 11 hane"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Taşıyıcı Firma Ünvanı *</label>
                      <input
                        type="text"
                        value={formCarrierName}
                        onChange={(e) => setFormCarrierName(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                        placeholder="Örn: Yurtiçi Kargo A.Ş."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Şehir</label>
                      <input
                        type="text"
                        value={formCarrierCity}
                        onChange={(e) => setFormCarrierCity(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                        placeholder="İstanbul"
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
                      value={formDeliveryStreet}
                      onChange={(e) => setFormDeliveryStreet(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="Mahalle, Cadde, Sokak, No"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">İlçe</label>
                    <input
                      type="text"
                      value={formDeliveryDistrict}
                      onChange={(e) => setFormDeliveryDistrict(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="İlçe"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">İl</label>
                    <input
                      type="text"
                      value={formDeliveryCity}
                      onChange={(e) => setFormDeliveryCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="İstanbul"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Posta Kodu</label>
                    <input
                      type="text"
                      value={formDeliveryPostal}
                      onChange={(e) => setFormDeliveryPostal(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                      placeholder="Otomatik (5 hane)"
                    />
                  </div>
                </div>
              </div>

              {/* Kalemler */}
              <div className="space-y-2.5 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Package size={14} /> Sevk Kalemleri
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setFormItems((prev) => [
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
                  {formItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50/70 p-2 rounded-lg border border-slate-200"
                    >
                      <div className="col-span-12 sm:col-span-4">
                        <input
                          type="text"
                          list="eirsaliye-products-datalist"
                          value={it.productName}
                          onChange={(e) => {
                            const val = e.target.value;
                            const found = products.find((p) => p.name === val);
                            setFormItems((prev) =>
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
                            setFormItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                              )
                            )
                          }
                          placeholder="Miktar"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-right"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <select
                          value={it.unit || 'Adet'}
                          onChange={(e) =>
                            setFormItems((prev) =>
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
                            setFormItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, unitPrice: Number(e.target.value) || 0 } : row
                              )
                            )
                          }
                          placeholder="Birim Fiyat"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-right"
                        />
                      </div>
                      <div className="col-span-10 sm:col-span-1">
                        <input
                          type="text"
                          value={it.code || ''}
                          onChange={(e) =>
                            setFormItems((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, code: e.target.value } : row))
                            )
                          }
                          placeholder="Kod"
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 text-right">
                        {formItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFormItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <datalist id="eirsaliye-products-datalist">
                  {products.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>

              {/* Notlar */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">İrsaliye Notu (Opsiyonel)</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  placeholder="Sevkiyat açıklaması, depo teslim notu..."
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
                onClick={() => {
                  const draft = buildDraftObjectFromForm();
                  if (draft) void handleValidateDespatch(draft, true);
                }}
                disabled={isValidatingXml || isSubmittingForm}
                className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <ShieldCheck size={14} />
                {isValidatingXml ? 'Doğrulanıyor...' : 'GİB Şema/Şematron Doğrula'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveForm(false)}
                  disabled={isSubmittingForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
                >
                  Taslak Kaydet
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveForm(true)}
                  disabled={isSubmittingForm}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send size={14} />
                  {isSubmittingForm ? 'Gönderiliyor...' : "GİB'e Gönder"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Incoming E-İrsaliye ReceiptAdvice (İrsaliye Yanıtı) Modal */}
      {responseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  İrsaliye Yanıtı Gönder (ReceiptAdvice)
                </h2>
                <p className="text-xs text-slate-500">
                  {responseTarget.id} · {responseTarget.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResponseTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(['KABUL', 'KISMIKABUL', 'RED'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setResponseCode(code);
                      if (code === 'KISMIKABUL' && receiptLines.length > 0) {
                        setUseLineReceiptMode(true);
                      }
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors ${
                      responseCode === code
                        ? code === 'KABUL'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : code === 'KISMIKABUL'
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {code === 'KABUL'
                      ? 'Tam Kabul (KABUL)'
                      : code === 'KISMIKABUL'
                        ? 'Kısmi Kabul'
                        : 'Reddet (RED)'}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  İrsaliye Yanıt Notu
                </label>
                <textarea
                  rows={2}
                  value={responseNote}
                  onChange={(e) => setResponseNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  placeholder="Örn: Ürünler eksiksiz teslim alındı / 2 koli hasarlı teslim alındı..."
                />
              </div>

              {receiptLines.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useLineReceiptMode}
                      onChange={(e) => setUseLineReceiptMode(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Kalem bazlı Teslim Alınan / Eksik / Red miktarlarını UBL-TR ReceiptAdvice olarak gönder
                  </label>

                  {useLineReceiptMode && (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {receiptLines.map((l, idx) => (
                        <div
                          key={l.lineId}
                          className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200 text-xs"
                        >
                          <div className="col-span-4 font-medium text-slate-800 truncate" title={l.itemName}>
                            {l.itemName}
                            <div className="text-[10px] text-slate-400">
                              Sevk: {l.deliveredQty} {l.unit}
                            </div>
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Teslim</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={l.receivedQuantity}
                              onChange={(e) =>
                                setReceiptLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, receivedQuantity: Number(e.target.value) || 0 } : row
                                  )
                                )
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-right"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Eksik</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={l.shortQuantity}
                              onChange={(e) =>
                                setReceiptLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, shortQuantity: Number(e.target.value) || 0 } : row
                                  )
                                )
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-right"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Red</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={l.rejectedQuantity}
                              onChange={(e) =>
                                setReceiptLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, rejectedQuantity: Number(e.target.value) || 0 } : row
                                  )
                                )
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-right"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Fazla</label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={l.oversupplyQuantity}
                              onChange={(e) =>
                                setReceiptLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, oversupplyQuantity: Number(e.target.value) || 0 } : row
                                  )
                                )
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-right"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResponseTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleSendAppResponse}
                disabled={isSendingResponse}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send size={14} />
                {isSendingResponse ? 'Gönderiliyor...' : "Yanıtı GİB'e Gönder"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Taxpayer Lookup Modal */}
      {isTaxpayerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <h2 className="text-base font-bold text-slate-900">GİB E-İrsaliye Mükellef Sorgula</h2>
              <button
                type="button"
                onClick={() => setIsTaxpayerModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleTaxpayerLookup} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vergi Kimlik No (10 Hane) veya TCKN (11 Hane)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lookupVkn}
                    onChange={(e) => setLookupVkn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="Örn: 1234567890"
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                  <button
                    type="submit"
                    disabled={isLookingUpTaxpayer}
                    className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                  >
                    {isLookingUpTaxpayer ? 'Sorgulanıyor...' : 'Sorgula'}
                  </button>
                </div>
              </div>

              {lookupResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                    !lookupResult.success
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : lookupResult.isEDespatchUser
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {!lookupResult.success ? (
                    <div>{lookupResult.error || 'Sorgulama başarısız.'}</div>
                  ) : lookupResult.isEDespatchUser ? (
                    <>
                      <div className="font-bold flex items-center gap-1.5">
                        <CheckCircle2 size={14} /> E-İrsaliye Mükellefi
                      </div>
                      {lookupResult.title && <div>Ünvan: <strong>{lookupResult.title}</strong></div>}
                      <div>
                        Varsayılan PK: <span className="font-mono">{lookupResult.defaultPkAlias}</span>
                      </div>
                      {lookupResult.pkAliases && lookupResult.pkAliases.length > 1 && (
                        <div className="pt-1 border-t border-emerald-200/70">
                          Tüm PK Etiketleri:
                          <ul className="list-disc pl-4 mt-1 font-mono text-[11px]">
                            {lookupResult.pkAliases.map((pk) => (
                              <li key={pk}>{pk}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle size={14} /> E-İrsaliye Mükellefi Değil
                      </div>
                      <div>
                        Bu alıcıya E-İrsaliye gönderilirken otomatik olarak GİB Sanal PK etiketi (
                        <span className="font-mono font-semibold">{GIB_VIRTUAL_DESPATCH_PK}</span>)
                        kullanılır.
                      </div>
                    </>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      <IncomingDespatchReceiptModal
        isOpen={Boolean(warehouseReceiptTarget)}
        despatch={warehouseReceiptTarget}
        onClose={() => setWarehouseReceiptTarget(null)}
      />

      {/* Official E-İrsaliye Preview & Print Modal (A4 / 80mm with GİB Logo) */}
      {previewDespatch && (() => {
        const isIncoming = previewDespatch.direction === 'incoming';
        const senderName = isIncoming ? previewDespatch.customerName : settings.companyName || 'GÖNDERİCİ FİRMA';
        const senderVkn = isIncoming ? previewDespatch.customerTaxNumber || '-' : settings.taxNumber || '-';
        const senderTaxOffice = isIncoming ? previewDespatch.customerTaxOffice || '-' : settings.taxOffice || '-';
        const senderAddress = isIncoming
          ? [previewDespatch.customerAddress, previewDespatch.customerDistrict, previewDespatch.customerCity]
              .filter(Boolean)
              .join(' ') || '-'
          : settings.address || '-';

        const receiverName = isIncoming ? settings.companyName || 'ALICI FİRMA' : previewDespatch.customerName;
        const receiverVkn = isIncoming ? settings.taxNumber || '-' : previewDespatch.customerTaxNumber || '-';
        const receiverTaxOffice = isIncoming ? settings.taxOffice || '-' : previewDespatch.customerTaxOffice || '-';
        const receiverAddress = isIncoming
          ? settings.address || '-'
          : [
              previewDespatch.deliveryAddress?.streetName || previewDespatch.customerAddress,
              previewDespatch.deliveryAddress?.citySubdivisionName || previewDespatch.customerDistrict,
              previewDespatch.deliveryAddress?.cityName || previewDespatch.customerCity,
            ]
              .filter(Boolean)
              .join(' ') || '-';

        const items = Array.isArray(previewDespatch.items) ? previewDespatch.items : [];
        const totalQty = items.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);
        const qrData = JSON.stringify({
          vkntckn: senderVkn,
          avkntckn: receiverVkn,
          senaryo: 'TEMELIRSALIYE',
          tip: previewDespatch.despatchType || 'SEVK',
          tarih: previewDespatch.date,
          no: previewDespatch.id,
          ettn: previewDespatch.uuid || '',
        });

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
              {/* Toolbar */}
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span className="text-sm font-bold text-slate-900">
                    e-İrsaliye Önizleme — {previewDespatch.id}
                  </span>
                  {hydratingPreview && (
                    <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Kalemler çekiliyor...
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewFormat('A4')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                        previewFormat === 'A4'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      A4 Belge
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewFormat('80mm')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                        previewFormat === '80mm'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      80mm Fiş
                    </button>
                  </div>
                  {previewDespatch.status !== 'Taslak' && (
                    <button
                      type="button"
                      onClick={() => handleDownloadDocument(previewDespatch, 'PDF')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Resmi PDF
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handlePrintPreviewDespatch(previewDespatch, previewFormat)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Yazdır ({previewFormat})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDespatch(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Document Body */}
              <div className="p-5 sm:p-8 overflow-y-auto flex-1 bg-slate-100/70">
                {previewFormat === '80mm' ? (
                  <div className="bg-white p-4 mx-auto w-[300px] text-[11px] font-mono text-black shadow-md border border-slate-200">
                    <div className="flex flex-col items-center text-center mb-2">
                      <img
                        src={GIB_LOGO_PATH}
                        alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı"
                        className="w-16 h-16 object-contain mb-1.5"
                      />
                      <div className="w-full border-[1.5px] border-black py-1 px-2">
                        <div className="font-bold text-xs tracking-wider">e-İRSALİYE</div>
                        <div className="text-[9px] font-semibold">GİB ELEKTRONİK SEVK İRSALİYESİ FİŞİ</div>
                      </div>
                    </div>
                    <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                      <div className="font-bold text-xs uppercase">{senderName}</div>
                      <div className="text-[10px]">{senderAddress}</div>
                      <div className="text-[10px]">V.D: {senderTaxOffice} · VKN: {senderVkn}</div>
                    </div>
                    <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
                      <div className="font-bold uppercase border-b border-black pb-0.5 mb-1">İrsaliye Bilgileri</div>
                      <div className="flex justify-between"><span>İrsaliye No:</span><span className="font-bold">{previewDespatch.id}</span></div>
                      <div className="flex justify-between"><span>Düzenleme:</span><span>{formatDateTR(previewDespatch.date)} {(previewDespatch.issueTime || '').slice(0, 5)}</span></div>
                      <div className="flex justify-between"><span>Fiili Sevk:</span><span>{formatDateTR(previewDespatch.actualDespatchDate || previewDespatch.date)} {(previewDespatch.actualDespatchTime || '').slice(0, 5)}</span></div>
                      {previewDespatch.uuid && <div className="text-[9px] break-all pt-0.5"><strong>ETTN:</strong> {previewDespatch.uuid}</div>}
                    </div>
                    <div className="border-b border-dashed border-black pb-2 mb-2 space-y-0.5 text-[10px]">
                      <div className="font-bold uppercase border-b border-black pb-0.5 mb-1">Alıcı &amp; Sevkiyat</div>
                      <div className="flex justify-between gap-2"><span>Sayın:</span><span className="font-bold text-right">{receiverName}</span></div>
                      <div className="flex justify-between"><span>VKN / TCKN:</span><span>{receiverVkn}</span></div>
                      <div className="text-[9.5px]"><strong>Adres:</strong> {receiverAddress}</div>
                      {previewDespatch.transportMode === 'carrier' && previewDespatch.carrier?.name ? (
                        <div className="text-[9.5px]"><strong>Taşıyıcı:</strong> {previewDespatch.carrier.name}</div>
                      ) : previewDespatch.licensePlate ? (
                        <div className="text-[9.5px]"><strong>Plaka:</strong> {previewDespatch.licensePlate}{previewDespatch.trailerPlate ? ` / ${previewDespatch.trailerPlate}` : ''}</div>
                      ) : null}
                    </div>
                    <div className="border-b border-dashed border-black pb-2 mb-2">
                      <div className="font-bold uppercase border-b border-black pb-0.5 mb-1 text-[10px]">Sevk Edilen Kalemler</div>
                      {items.length === 0 ? (
                        <div className="text-center text-slate-500 py-2">Kalem bulunamadı.</div>
                      ) : (
                        items.map((it, idx) => (
                          <div key={idx} className="border-b border-dotted border-slate-400 last:border-0 py-1">
                            <div className="flex justify-between gap-1 font-bold text-[10.5px]">
                              <span>{idx + 1}. {it.productName}</span>
                              <span className="shrink-0">{it.quantity} {it.unit || 'Adet'}</span>
                            </div>
                            {it.code && <div className="text-[9px] text-slate-600">Kod: {it.code}</div>}
                          </div>
                        ))
                      )}
                      <div className="flex justify-between font-bold text-xs border-y-[1.5px] border-black py-1 mt-2">
                        <span>TOPLAM ({items.length} Kalem):</span>
                        <span>{totalQty}</span>
                      </div>
                    </div>
                    <div className="flex justify-center py-2">
                      <QRCodeSVG value={qrData} size={96} />
                    </div>
                    <div className="text-center text-[9px] pt-1">
                      509 Sıra No&apos;lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.
                    </div>
                  </div>
                ) : (
                  <div className="bg-white p-6 sm:p-8 mx-auto max-w-3xl text-slate-900 text-xs space-y-5 shadow-md border border-slate-200">
                    {/* Official 3-Column GİB Header */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center pb-4 border-b-2 border-slate-800">
                      <div className="sm:col-span-5 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="font-bold text-sm uppercase">{senderName}</span>
                        </div>
                        <div className="text-slate-600">{senderAddress}</div>
                        <div className="text-slate-600">
                          Vergi Dairesi: {senderTaxOffice} · VKN/TCKN: <span className="font-mono font-semibold text-slate-900">{senderVkn}</span>
                        </div>
                      </div>

                      <div className="sm:col-span-3 flex flex-col items-center text-center">
                        <img
                          src={GIB_LOGO_PATH}
                          alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı"
                          className="w-20 h-20 object-contain mb-1.5"
                        />
                        <div className="inline-block px-3 py-1 bg-emerald-700 text-white font-extrabold text-xs tracking-wider rounded">
                          e-İRSALİYE
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          TEMELIRSALIYE · {previewDespatch.despatchType || 'SEVK'}
                        </div>
                      </div>

                      <div className="sm:col-span-4 flex flex-col items-start sm:items-end gap-2">
                        <div className="p-1.5 bg-white border border-slate-200 rounded">
                          <QRCodeSVG value={qrData} size={68} />
                        </div>
                        <div className="text-left sm:text-right space-y-0.5">
                          <div className="font-mono font-bold text-slate-900">İrsaliye No: {previewDespatch.id}</div>
                          <div className="text-slate-600">Düzenleme: {formatDateTR(previewDespatch.date)} {(previewDespatch.issueTime || '').slice(0, 5)}</div>
                          <div className="text-slate-600">Fiili Sevk: {formatDateTR(previewDespatch.actualDespatchDate || previewDespatch.date)} {(previewDespatch.actualDespatchTime || '').slice(0, 5)}</div>
                        </div>
                      </div>
                    </div>

                    {/* Buyer & Transport Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                      <div className="space-y-1">
                        <div className="font-bold text-slate-700 uppercase text-[11px]">SAYIN / ALICI BİLGİLERİ</div>
                        <div className="font-bold text-sm text-slate-900">{receiverName}</div>
                        <div className="font-mono text-slate-700">VKN / TCKN: {receiverVkn}</div>
                        <div className="text-slate-600">Vergi Dairesi: {receiverTaxOffice}</div>
                        <div className="text-slate-600">Teslim Adresi: {receiverAddress}</div>
                      </div>
                      <div className="space-y-1 sm:text-right">
                        <div className="font-bold text-slate-700 uppercase text-[11px]">SEVKİYAT &amp; TAŞIMA BİLGİLERİ</div>
                        <div className="font-mono text-[11px] break-all">ETTN: {previewDespatch.uuid || 'Henüz atanmadı'}</div>
                        <div>Durum: <span className="font-semibold">{previewDespatch.status}</span></div>
                        {previewDespatch.transportMode === 'carrier' && previewDespatch.carrier?.name ? (
                          <>
                            <div>Taşıyıcı: <span className="font-semibold">{previewDespatch.carrier.name}</span></div>
                            <div className="font-mono text-[11px]">Taşıyıcı VKN: {previewDespatch.carrier.taxNumber || '-'}</div>
                          </>
                        ) : (
                          <>
                            <div>
                              Araç Plakası:{' '}
                              <span className="font-mono font-semibold">
                                {previewDespatch.licensePlate || '-'}
                                {previewDespatch.trailerPlate ? ` / Dorse: ${previewDespatch.trailerPlate}` : ''}
                              </span>
                            </div>
                            {previewDespatch.drivers && previewDespatch.drivers.some((dr) => dr.firstName || dr.familyName) && (
                              <div>
                                Şoför:{' '}
                                {previewDespatch.drivers
                                  .filter((dr) => dr.firstName || dr.familyName)
                                  .map((dr) => `${dr.firstName} ${dr.familyName}${dr.nationalityId ? ` (${dr.nationalityId})` : ''}`)
                                  .join(', ')}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Items Table */}
                    <table className="w-full border border-slate-300 border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-[11px] font-bold text-slate-700">
                          <th className="border border-slate-300 py-2 px-2 text-center w-10">#</th>
                          <th className="border border-slate-300 py-2 px-2 text-left w-28">Malzeme Kodu</th>
                          <th className="border border-slate-300 py-2 px-2 text-left">Mal / Hizmet Açıklaması</th>
                          <th className="border border-slate-300 py-2 px-2 text-right w-28">Sevk Miktarı</th>
                          <th className="border border-slate-300 py-2 px-2 text-left w-36">Satır Notu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="border border-slate-300 py-4 text-center text-slate-500">
                              İrsaliye satır detayı bulunamadı.
                            </td>
                          </tr>
                        ) : (
                          items.map((it, idx) => (
                            <tr key={idx}>
                              <td className="border border-slate-300 py-1.5 px-2 text-center">{idx + 1}</td>
                              <td className="border border-slate-300 py-1.5 px-2 font-mono text-[11px]">{it.code || '-'}</td>
                              <td className="border border-slate-300 py-1.5 px-2 font-medium">{it.productName}</td>
                              <td className="border border-slate-300 py-1.5 px-2 text-right font-mono font-semibold">
                                {it.quantity} {it.unit || 'Adet'}
                              </td>
                              <td className="border border-slate-300 py-1.5 px-2 text-slate-600">{it.note || '-'}</td>
                            </tr>
                          ))
                        )}
                        <tr className="bg-slate-50 font-bold">
                          <td colSpan={3} className="border border-slate-300 py-1.5 px-2 text-right">
                            TOPLAM ({items.length} Kalem)
                          </td>
                          <td className="border border-slate-300 py-1.5 px-2 text-right font-mono">
                            {totalQty}
                          </td>
                          <td className="border border-slate-300 py-1.5 px-2" />
                        </tr>
                      </tbody>
                    </table>

                    {previewDespatch.notes && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] font-bold text-slate-600 uppercase">Açıklama / Notlar</div>
                        <div className="text-slate-700 mt-0.5">{previewDespatch.notes}</div>
                      </div>
                    )}

                    {/* Signatures */}
                    <div className="pt-4 mt-2 border-t border-slate-200 grid grid-cols-2 gap-6 text-center text-[11px] text-slate-600">
                      <div className="border border-dashed border-slate-300 rounded-lg p-4">
                        <div className="font-bold text-slate-800">TESLİM EDEN (GÖNDERİCİ)</div>
                        <div className="mt-1">{senderName}</div>
                        <div className="h-10" />
                        <div className="text-slate-400">Kaşe / İmza</div>
                      </div>
                      <div className="border border-dashed border-slate-300 rounded-lg p-4">
                        <div className="font-bold text-slate-800">TESLİM ALAN (ALICI)</div>
                        <div className="mt-1">{receiverName}</div>
                        <div className="h-10" />
                        <div className="text-slate-400">Ad Soyad / İmza</div>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 text-center">
                      509 Sıra No&apos;lu Vergi Usul Kanunu Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
