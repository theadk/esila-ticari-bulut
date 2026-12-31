import React, { useState, useRef, useEffect } from 'react';
import { Save, Mail, MessageSquare, MessageCircle, Printer, Settings as SettingsIcon, Upload, X, Hash, Users, Clock, FileText, Database, Download, BookOpen, Activity, Receipt, ShieldCheck, AlertTriangle, CheckCircle2, Zap, CreditCard, RefreshCw } from 'lucide-react';
import { Settings } from '../types';
import { useAppStore, saveSettingsNow, applyTenantFallbackToSettings } from '../lib/store';
import { copyToClipboard } from '../lib/utils';
import { UsersSettings } from '../components/UsersSettings';
import { UserManual } from '../components/UserManual';
import { ReceiptTemplateEditor } from '../components/ReceiptTemplateEditor';
import { SystemStatus } from '../components/SystemStatus';
import { WhatsAppSettingsPanel } from './WhatsAppBusiness';
import { PaytrSettingsPanel } from '../components/PaytrSettingsPanel';
import { sanitizeClientRichHtml } from '../lib/securityGuard';
import { sendSMS, checkSmsBalance } from '../src/utils/smsRequest';
import { hasPermission, isAdminUser } from '../lib/permissions';
import toast from 'react-hot-toast';
import { confirmAction } from '../lib/confirmDialog';

export const Ayarlar: React.FC = () => {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState('genel');
  const [isMobileSettingsMenuOpen, setIsMobileSettingsMenuOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(store.settings);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const isDirtyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tenantInfo, setTenantInfo] = useState<any>(store.tenantInfo || null);

  // Sync local form state when store.settings finishes async hydration from server
  useEffect(() => {
    if (!store.settings) return;
    const currentTenantId =
      typeof window !== 'undefined' ? localStorage.getItem('esila_tenant_id') || '' : '';
    const hydratedSettings: Settings = {
      ...store.settings,
      ...applyTenantFallbackToSettings(store.settings, tenantInfo || store.tenantInfo, currentTenantId),
    };
    setSettings((prev) => {
      if (!isDirtyRef.current) {
        return hydratedSettings;
      }
      // If user has edited some fields, still backfill empty company & credential/alias fields from hydrated store
      const next = { ...prev };
      let changed = false;
      const backfillKeys: Array<keyof Settings> = [
        'companyName',
        'taxNumber',
        'taxOffice',
        'email',
        'phone',
        'address',
        'efatura_username',
        'efatura_password',
        'efatura_apikey',
        'efatura_gb_alias',
        'efatura_pk_alias',
        'eirsaliye_gb_alias',
        'eirsaliye_pk_alias',
        'prefix_eirsaliye',
        'eirsaliye_receipt_prefix',
        'prefix_emustahsil',
      ];
      for (const k of backfillKeys) {
        if (!String(prev[k] || '').trim() && String(hydratedSettings[k] || '').trim()) {
          (next as any)[k] = hydratedSettings[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [store.isCoreLoaded, store.settings, store.tenantInfo, tenantInfo]);
  const [serverBackups, setServerBackups] = useState<string[]>([]);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isTestingKolay, setIsTestingKolay] = useState(false);
  const [isFetchingKolayAliases, setIsFetchingKolayAliases] = useState(false);
  const [isFetchingKolayPrefixes, setIsFetchingKolayPrefixes] = useState(false);
  const [isFetchingDespatchMeta, setIsFetchingDespatchMeta] = useState(false);
  const [isFetchingMmPrefixes, setIsFetchingMmPrefixes] = useState(false);
  const [fetchedGbAliases, setFetchedGbAliases] = useState<string[]>([]);
  const [fetchedPkAliases, setFetchedPkAliases] = useState<string[]>([]);
  const [fetchedDespatchGbAliases, setFetchedDespatchGbAliases] = useState<string[]>([]);
  const [fetchedDespatchPkAliases, setFetchedDespatchPkAliases] = useState<string[]>([]);
  const [fetchedDespatchPrefixes, setFetchedDespatchPrefixes] = useState<
    Array<{ prefix: string; rawKey: string; active: boolean; lastDespatchId?: string; nextSequence?: number }>
  >([]);
  const [fetchedReceiptPrefixes, setFetchedReceiptPrefixes] = useState<
    Array<{ prefix: string; rawKey: string; active: boolean }>
  >([]);
  const [fetchedMmPrefixes, setFetchedMmPrefixes] = useState<
    Array<{ prefix: string; rawKey?: string; active?: boolean; lastDocumentId?: string; nextSequence?: number; nextDocumentId?: string }>
  >([]);
  const [fetchedEfaturaPrefixes, setFetchedEfaturaPrefixes] = useState<
    Array<{ prefix: string; rawKey: string; active: boolean; lastInvoiceId?: string; lastInvoiceDate?: string; nextSequence?: number }>
  >([]);
  const [fetchedEarsivPrefixes, setFetchedEarsivPrefixes] = useState<
    Array<{ prefix: string; rawKey: string; active: boolean; lastInvoiceId?: string; lastInvoiceDate?: string; nextSequence?: number }>
  >([]);
  const aliasAutoFetchedKeyRef = useRef<string>('');
  const prefixAutoFetchedKeyRef = useRef<string>('');
  const [kolayTestResult, setKolayTestResult] = useState<{
    success: boolean;
    message: string;
    remainCredit?: number;
    totalCredit?: number;
    gbAliases?: string[];
    pkAliases?: string[];
    prefixes?: string[];
    defaultEfaturaPrefix?: string;
    defaultEarsivPrefix?: string;
  } | null>(null);
  const [pendingDocumentMode, setPendingDocumentMode] = useState<'bilgi_fisi' | 'earsiv' | null>(null);
  const [confirmEArsivChecked, setConfirmEArsivChecked] = useState(false);

  // İleti Merkezi SMS Test & Balance states
  const [isTestingSmsBalance, setIsTestingSmsBalance] = useState(false);
  const [smsBalanceInfo, setSmsBalanceInfo] = useState<{
    success: boolean;
    amount?: number;
    sms?: number;
    message?: string;
    error?: string;
  } | null>(null);
  const [smsTestPhone, setSmsTestPhone] = useState('');
  const [smsTestMessage, setSmsTestMessage] = useState('Esila Ticari İleti Merkezi SMS test mesajıdır.');
  const [isSendingTestSms, setIsSendingTestSms] = useState(false);

  const handleCheckSmsBalance = async () => {
    if (!settings.sms_api_key?.trim() || !settings.sms_api_hash?.trim()) {
      toast.error('Lütfen önce İleti Merkezi API Key ve API Hash değerlerini girin.');
      return;
    }
    setIsTestingSmsBalance(true);
    setSmsBalanceInfo(null);
    try {
      const res = await checkSmsBalance(settings);
      setSmsBalanceInfo(res);
      if (res.success) {
        toast.success(`İleti Merkezi bağlantısı başarılı! Kalan SMS: ${res.sms ?? 0}`);
      } else {
        toast.error(res.error || 'İleti Merkezi bağlantısı kurulamadı.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Bakiye sorgulanamadı.';
      setSmsBalanceInfo({ success: false, error: msg });
      toast.error(msg);
    } finally {
      setIsTestingSmsBalance(false);
    }
  };

  const handleSendTestSms = async () => {
    if (!smsTestPhone.trim()) {
      toast.error('Lütfen test SMS gönderilecek cep telefonu numarasını girin.');
      return;
    }
    setIsSendingTestSms(true);
    try {
      const res = await sendSMS(settings, [smsTestPhone.trim()], smsTestMessage.trim() || 'Esila Ticari test SMS mesajıdır.');
      toast.success(`Test SMS gönderildi!${res?.orderId ? ` (Sipariş No: ${res.orderId})` : ''}`);
    } catch (err: any) {
      toast.error(err?.message || 'Test SMS gönderilemedi.');
    } finally {
      setIsSendingTestSms(false);
    }
  };

  const currentSalesDocMode: 'bilgi_fisi' | 'earsiv' =
    settings.sales_document_mode === 'earsiv' ? 'earsiv' : 'bilgi_fisi';
  const hasEfaturaCreds = Boolean(settings.efatura_username?.trim() && settings.efatura_password?.trim());

  const handleRequestDocumentModeChange = (targetMode: 'bilgi_fisi' | 'earsiv') => {
    if (targetMode === currentSalesDocMode) return;
    setConfirmEArsivChecked(false);
    setPendingDocumentMode(targetMode);
  };

  const handleConfirmDocumentModeChange = () => {
    if (!pendingDocumentMode) return;
    if (pendingDocumentMode === 'earsiv' && !confirmEArsivChecked) {
      toast.error('Lütfen onay kutusunu işaretleyin.');
      return;
    }
    const updated: Settings = {
      ...settings,
      sales_document_mode: pendingDocumentMode,
      sales_earsiv_confirmed_at:
        pendingDocumentMode === 'earsiv' ? new Date().toISOString() : settings.sales_earsiv_confirmed_at,
    };
    setSettings(updated);
    store.setSettings(updated);
    setPendingDocumentMode(null);
    setConfirmEArsivChecked(false);
    toast.success(
      pendingDocumentMode === 'earsiv'
        ? 'Onaylandı! Hızlı Satış ve Siparişlerde entegrasyondan direkt E-Arşiv Fatura kesilecek.'
        : 'Hızlı Satış ve Siparişler için Bilgi Fişi modu aktif edildi.'
    );
  };

  const handleFetchKolayAliases = async (silent = false, overwrite = false) => {
    if (!settings.efatura_username?.trim() || !settings.efatura_password?.trim()) {
      if (!silent) {
        toast.error('Lütfen önce Esila Efatura kullanıcı adı ve şifrenizi girin.');
      }
      return;
    }
    setIsFetchingKolayAliases(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/aliases', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
        },
        body: JSON.stringify({
          username: settings.efatura_username,
          password: settings.efatura_password,
          apiKey: settings.efatura_apikey || '',
          vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
          autoSave: true,
          overwrite,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const gbList: string[] = Array.isArray(data.gbAliases) ? data.gbAliases : [];
        const pkList: string[] = Array.isArray(data.pkAliases) ? data.pkAliases : [];
        setFetchedGbAliases(gbList);
        setFetchedPkAliases(pkList);

        const nextGb = overwrite
          ? (data.defaultGbAlias || gbList[0] || settings.efatura_gb_alias || '')
          : (settings.efatura_gb_alias || data.savedGbAlias || data.defaultGbAlias || gbList[0] || '');
        const nextPk = overwrite
          ? (data.defaultPkAlias || pkList[0] || settings.efatura_pk_alias || '')
          : (settings.efatura_pk_alias || data.savedPkAlias || data.defaultPkAlias || pkList[0] || '');

        const credsPatch: Partial<Settings> = {
          efatura_username: settings.efatura_username,
          efatura_password: settings.efatura_password,
          efatura_apikey: settings.efatura_apikey || '',
          efatura_gb_alias: nextGb,
          efatura_pk_alias: nextPk,
        };
        if (nextGb !== (settings.efatura_gb_alias || '') || nextPk !== (settings.efatura_pk_alias || '')) {
          setSettings((prev) => (prev ? { ...prev, ...credsPatch } : prev));
        }
        store.setSettings((prev) => ({
          ...prev,
          ...credsPatch,
        }));

        if (!silent) {
          if (gbList.length > 0 || pkList.length > 0) {
            toast.success(
              `Web servisten çekildi: ${gbList.length} Gönderici Birimi (GB), ${pkList.length} Posta Kutusu (PK)`
            );
          } else {
            toast('Web serviste kayıtlı GB/PK etiketi bulunamadı.', { icon: 'ℹ️' });
          }
        }
      } else if (!silent) {
        toast.error(data.error || 'GB / PK etiketleri web servisten çekilemedi.');
      }
    } catch (err: any) {
      if (!silent) {
        toast.error(err?.message || 'Etiketler çekilirken bağlantı hatası oluştu.');
      }
    } finally {
      setIsFetchingKolayAliases(false);
    }
  };

  const handleFetchDespatchConfig = async (overwrite = true) => {
    if (!settings.efatura_username?.trim() || !settings.efatura_password?.trim()) {
      toast.error('Lütfen önce Esila Efatura kullanıcı adı ve şifrenizi girin.');
      return;
    }
    setIsFetchingDespatchMeta(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
      };
      const payload = JSON.stringify({
        username: settings.efatura_username,
        password: settings.efatura_password,
        apiKey: settings.efatura_apikey || '',
        vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
        autoSave: true,
        overwrite,
      });
      const [aliasRes, prefixRes] = await Promise.all([
        fetch('/api/kolayentegrasyon/despatch/aliases', { method: 'POST', headers, body: payload }),
        fetch('/api/kolayentegrasyon/despatch/prefixes', { method: 'POST', headers, body: payload }),
      ]);
      const [aliasData, prefixData] = await Promise.all([aliasRes.json(), prefixRes.json()]);

      const gbList: string[] = Array.isArray(aliasData.gbAliases) ? aliasData.gbAliases : [];
      const pkList: string[] = Array.isArray(aliasData.pkAliases) ? aliasData.pkAliases : [];
      const despPrefixes = Array.isArray(prefixData.despatchPrefixes) ? prefixData.despatchPrefixes : [];
      const recPrefixes = Array.isArray(prefixData.receiptPrefixes) ? prefixData.receiptPrefixes : [];

      setFetchedDespatchGbAliases(gbList);
      setFetchedDespatchPkAliases(pkList);
      setFetchedDespatchPrefixes(despPrefixes);
      setFetchedReceiptPrefixes(recPrefixes);

      const patch: Partial<Settings> = {
        efatura_username: settings.efatura_username,
        efatura_password: settings.efatura_password,
        efatura_apikey: settings.efatura_apikey || '',
      };
      const nextGb = aliasData.savedDespatchGbAlias || aliasData.defaultGbAlias || gbList[0] || '';
      const nextPk = aliasData.savedDespatchPkAlias || aliasData.defaultPkAlias || pkList[0] || '';
      const nextPrefix = prefixData.savedDespatchPrefix || prefixData.defaultDespatchPrefix || despPrefixes[0]?.prefix || '';
      const nextReceiptPrefix = prefixData.savedReceiptPrefix || prefixData.defaultReceiptPrefix || recPrefixes[0]?.prefix || '';

      if (nextGb) patch.eirsaliye_gb_alias = nextGb;
      if (nextPk) patch.eirsaliye_pk_alias = nextPk;
      if (nextPrefix) patch.prefix_eirsaliye = nextPrefix;
      if (nextReceiptPrefix) patch.eirsaliye_receipt_prefix = nextReceiptPrefix;
      if (Number(prefixData.defaultDespatchNextSeq) > 0) {
        patch.next_eirsaliye_id = Number(prefixData.defaultDespatchNextSeq);
      }

      setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
      store.setSettings((prev) => ({ ...prev, ...patch }));

      if (aliasData.success || prefixData.success) {
        toast.success(
          `E-İrsaliye bilgileri çekildi: ${gbList.length} GB, ${pkList.length} PK, ${despPrefixes.length} İrsaliye Serisi`
        );
      } else {
        toast.error(aliasData.error || prefixData.error || 'E-İrsaliye bilgileri web servisten alınamadı.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'E-İrsaliye bilgileri çekilirken hata oluştu.');
    } finally {
      setIsFetchingDespatchMeta(false);
    }
  };

  const handleFetchMmPrefixes = async (overwrite = true) => {
    if (!settings.efatura_username?.trim() || !settings.efatura_password?.trim()) {
      toast.error('Lütfen önce Esila Efatura kullanıcı adı ve şifrenizi girin.');
      return;
    }
    setIsFetchingMmPrefixes(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/mm/prefixes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
        },
        body: JSON.stringify({
          username: settings.efatura_username,
          password: settings.efatura_password,
          apiKey: settings.efatura_apikey || '',
          vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
          autoSave: true,
          saveToSettings: true,
          overwrite,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || 'E-Müstahsil serileri web servisten alınamadı.');
        return;
      }
      const list = Array.isArray(data.prefixes) ? data.prefixes : [];
      setFetchedMmPrefixes(list);
      const nextPrefix = data.savedMmPrefix || data.defaultPrefix || list[0]?.prefix || '';
      const matched = list.find((p: any) => p.prefix === nextPrefix);
      const patch: Partial<Settings> = {
        efatura_username: settings.efatura_username,
        efatura_password: settings.efatura_password,
        efatura_apikey: settings.efatura_apikey || '',
      };
      if (nextPrefix) patch.prefix_emustahsil = nextPrefix;
      if (Number(matched?.nextSequence || data.defaultNextSeq) > 0) {
        patch.next_emustahsil_id = Number(matched?.nextSequence || data.defaultNextSeq);
      }
      setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
      store.setSettings((prev) => ({ ...prev, ...patch }));
      toast.success(
        list.length > 0
          ? `E-Müstahsil serileri web servisten çekildi (${list.map((p: any) => p.prefix).join(', ')}).`
          : 'Web serviste kayıtlı E-Müstahsil serisi bulunamadı.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'E-Müstahsil serileri çekilirken hata oluştu.');
    } finally {
      setIsFetchingMmPrefixes(false);
    }
  };

  const applyFetchedPrefixesToState = (data: any, overwrite = false) => {
    const efList = Array.isArray(data.efaturaPrefixes) ? data.efaturaPrefixes : [];
    const eaList = Array.isArray(data.earsivPrefixes) ? data.earsivPrefixes : [];
    setFetchedEfaturaPrefixes(efList);
    setFetchedEarsivPrefixes(eaList);

    const curEf = String(settings.prefix_efatura || '').trim().toUpperCase();
    const curEa = String(settings.prefix_earsiv || '').trim().toUpperCase();
    const isPlaceholderEf = !curEf || curEf === 'ESL' || curEf === 'FAT';
    const isPlaceholderEa = !curEa || curEa === 'EAR' || curEa === 'ARS';

    const portalEf = String(data.defaultEfaturaPrefix || data.savedEfaturaPrefix || efList[0]?.prefix || '').trim().toUpperCase();
    const portalEa = String(data.defaultEarsivPrefix || data.savedEarsivPrefix || eaList[0]?.prefix || '').trim().toUpperCase();

    const nextEf = overwrite ? (portalEf || curEf) : (isPlaceholderEf && portalEf ? portalEf : curEf || portalEf);
    const nextEa = overwrite ? (portalEa || curEa) : (isPlaceholderEa && portalEa ? portalEa : curEa || portalEa);

    const nextEfSeq = Number.isFinite(Number(data.defaultEfaturaNextSeq)) && Number(data.defaultEfaturaNextSeq) > 0
      ? Number(data.defaultEfaturaNextSeq)
      : undefined;
    const nextEaSeq = Number.isFinite(Number(data.defaultEarsivNextSeq)) && Number(data.defaultEarsivNextSeq) > 0
      ? Number(data.defaultEarsivNextSeq)
      : undefined;

    const patch: Partial<Settings> = {};
    if (nextEf && nextEf !== curEf) patch.prefix_efatura = nextEf;
    if (nextEa && nextEa !== curEa) patch.prefix_earsiv = nextEa;
    if (nextEfSeq && nextEfSeq !== settings.next_efatura_id) patch.next_efatura_id = nextEfSeq;
    if (nextEaSeq && nextEaSeq !== settings.next_earsiv_id) patch.next_earsiv_id = nextEaSeq;

    if (Object.keys(patch).length > 0) {
      setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    }
    const storePatch: Partial<Settings> = {
      ...patch,
      ...(settings.efatura_username?.trim() ? { efatura_username: settings.efatura_username.trim() } : {}),
      ...(settings.efatura_password?.trim() ? { efatura_password: settings.efatura_password.trim() } : {}),
      ...(settings.efatura_apikey?.trim() ? { efatura_apikey: settings.efatura_apikey.trim() } : {}),
    };
    if (Object.keys(storePatch).length > 0) {
      store.setSettings((prev) => ({ ...prev, ...storePatch }));
    }
  };

  const handleFetchKolayPrefixes = async (silent = false, overwrite = false) => {
    if (!settings.efatura_username?.trim() || !settings.efatura_password?.trim()) {
      if (!silent) {
        toast.error('Lütfen önce Esila Efatura kullanıcı adı ve şifrenizi girin.');
      }
      return;
    }
    setIsFetchingKolayPrefixes(true);
    try {
      const res = await fetch('/api/kolayentegrasyon/prefixes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
        },
        body: JSON.stringify({
          username: settings.efatura_username,
          password: settings.efatura_password,
          apiKey: settings.efatura_apikey || '',
          vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
          autoSave: true,
          overwrite,
        }),
      });
      const data = await res.json();
      if (data.success) {
        applyFetchedPrefixesToState(data, overwrite);
        if (!silent) {
          const efCount = Array.isArray(data.efaturaPrefixes) ? data.efaturaPrefixes.length : 0;
          const eaCount = Array.isArray(data.earsivPrefixes) ? data.earsivPrefixes.length : 0;
          if (efCount > 0 || eaCount > 0) {
            toast.success(`Seri ön ekleri web servisten çekildi (E-Fatura: ${efCount}, E-Arşiv: ${eaCount})`);
          } else {
            toast('Web serviste kayıtlı fatura seri ön eki bulunamadı.', { icon: 'ℹ️' });
          }
        }
      } else if (!silent) {
        toast.error(data.error || 'Fatura seri ön ekleri web servisten çekilemedi.');
      }
    } catch (err: any) {
      if (!silent) {
        toast.error(err?.message || 'Seri ön ekleri çekilirken bağlantı hatası oluştu.');
      }
    } finally {
      setIsFetchingKolayPrefixes(false);
    }
  };

  // Auto-fetch GB & PK aliases and invoice series prefixes from webservice when opening E-Fatura / Numaratör tabs
  useEffect(() => {
    if (activeTab !== 'efatura' && activeTab !== 'numarator') return;
    const uname = String(settings.efatura_username || '').trim();
    const pwd = String(settings.efatura_password || '').trim();
    if (!uname || !pwd) return;
    const key = `${uname}|${settings.taxNumber || ''}`;
    if (activeTab === 'efatura' && aliasAutoFetchedKeyRef.current !== key) {
      aliasAutoFetchedKeyRef.current = key;
      void handleFetchKolayAliases(true, false);
    }
    if (prefixAutoFetchedKeyRef.current !== key) {
      prefixAutoFetchedKeyRef.current = key;
      void handleFetchKolayPrefixes(true, false);
    }
  }, [activeTab, settings.efatura_username, settings.efatura_password, settings.taxNumber]);

  const handleTestKolayConnection = async () => {
    if (!settings.efatura_username || !settings.efatura_password) {
      toast.error('Lütfen önce Esila Efatura kullanıcı adı ve şifrenizi girin.');
      return;
    }
    setIsTestingKolay(true);
    setKolayTestResult(null);
    try {
      const res = await fetch('/api/kolayentegrasyon/test-connection', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
        },
        body: JSON.stringify({
          username: settings.efatura_username,
          password: settings.efatura_password,
          apiKey: settings.efatura_apikey || '',
          vkn: settings.taxNumber || localStorage.getItem('esila_tenant_id') || '',
        }),
      });
      const data = await res.json();
      if (data.success) {
        const gbList: string[] = Array.isArray(data.gbAliases) ? data.gbAliases : [];
        const pkList: string[] = Array.isArray(data.pkAliases) ? data.pkAliases : [];
        setFetchedGbAliases(gbList);
        setFetchedPkAliases(pkList);
        setKolayTestResult({
          success: true,
          message: data.explanation || 'Esila Efatura bağlantısı başarılı.',
          remainCredit: data.remainCredit,
          totalCredit: data.totalCredit,
          gbAliases: gbList,
          pkAliases: pkList,
          prefixes: data.prefixes || [],
          defaultEfaturaPrefix: data.defaultEfaturaPrefix || '',
          defaultEarsivPrefix: data.defaultEarsivPrefix || '',
        });
        // Auto-populate and persist credentials + GB/PK aliases + prefixes immediately
        const nextGb = settings.efatura_gb_alias || data.savedGbAlias || data.defaultGbAlias || gbList[0] || '';
        const nextPk = settings.efatura_pk_alias || data.savedPkAlias || data.defaultPkAlias || pkList[0] || '';
        const mergedAfterTest: Settings = {
          ...settings,
          efatura_username: String(settings.efatura_username || '').trim(),
          efatura_password: String(settings.efatura_password || '').trim(),
          efatura_apikey: String(settings.efatura_apikey || '').trim(),
          efatura_gb_alias: nextGb,
          efatura_pk_alias: nextPk,
          ...(data.savedEfaturaPrefix || data.defaultEfaturaPrefix ? { prefix_efatura: settings.prefix_efatura || data.savedEfaturaPrefix || data.defaultEfaturaPrefix } : {}),
          ...(data.savedEarsivPrefix || data.defaultEarsivPrefix ? { prefix_earsiv: settings.prefix_earsiv || data.savedEarsivPrefix || data.defaultEarsivPrefix } : {}),
        };
        setSettings(mergedAfterTest);
        applyFetchedPrefixesToState(data, false);
        void saveSettingsNow(mergedAfterTest);
        isDirtyRef.current = false;
        toast.success(`Bağlantı başarılı ve bilgiler kaydedildi! Kalan Kontör: ${data.remainCredit ?? 0}`);
      } else {
        setKolayTestResult({
          success: false,
          message: data.error || 'Bağlantı başarısız oldu.',
        });
        toast.error(data.error || 'Esila Efatura bağlantısı kurulamadı.');
      }
    } catch (err: any) {
      setKolayTestResult({
        success: false,
        message: err?.message || 'Sunucuya ulaşılamadı.',
      });
      toast.error('Bağlantı testi sırasında hata oluştu.');
    } finally {
      setIsTestingKolay(false);
    }
  };
  
  const fetchServerBackups = () => {
    fetch('/api/tenant-backups', {
      headers: {
        'x-tenant-id': localStorage.getItem('esila_tenant_id') || ''
      }
    }).then(res => res.json()).then(data => {
      if (data.success) {
        setServerBackups(data.backups);
      }
    }).catch();
  };

  useEffect(() => {
    const currentTenantId = localStorage.getItem('esila_tenant_id') || '';
    fetch('/api/tenant-info', {
      headers: {
        'x-tenant-id': currentTenantId
      }
    }).then(res => res.json()).then(data => {
      setTenantInfo(data);
      if (data && typeof data === 'object') {
        setSettings((prev) => {
          const enriched = {
            ...prev,
            ...applyTenantFallbackToSettings(prev, data, currentTenantId),
          } as Settings;
          const companyKeys: Array<keyof Settings> = ['companyName', 'taxNumber', 'taxOffice', 'email', 'phone', 'address'];
          const changed = companyKeys.some((k) => String(prev[k] || '') !== String(enriched[k] || ''));
          return changed ? enriched : prev;
        });
      }
    }).catch(() => {});

    fetchServerBackups();
  }, []);

  const handleChange = (key: keyof Settings, value: string | number | boolean) => {
    isDirtyRef.current = true;
    setSettings(prev => {
      if (!prev) return prev;
      return { ...prev, [key]: value } as Settings;
    });
  };

  const handleExportBackup = () => {
    const backupData = {
      users: store.users,
      settings: store.settings,
      customers: store.customers,
      products: store.products,
      transactions: store.transactions,
      cashTransactions: store.cashTransactions,
      personnel: store.personnel,
      orders: store.orders,
      proposals: store.proposals,
      eInvoices: store.eInvoices,
      serviceTickets: store.serviceTickets,
    };
    
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `esila-yedek-${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    toast.success('Yedek başarıyla indirildi.');
  };

  const handleRestoreServerBackup = async (filename: string) => {
    if (!(await confirmAction(`DİKKAT: "${filename}" dosyasını geri yüklüyorsunuz. Bu işlem mevcut tüm firma verilerinizi silecek ve seçtiğiniz yedeği yükleyecektir. Emin misiniz?`, {
      title: 'Yedeği Geri Yükle',
      confirmLabel: 'Geri Yükle',
      variant: 'danger'
    }))) {
      return;
    }

    setIsRestoring(true);
    try {
      const res = await fetch('/api/restore-tenant-backup', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || ''
        },
        body: JSON.stringify({ filename })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'Yedek başarıyla geri yüklendi.');
        setTimeout(() => window.location.reload(), 1500);
      } else {
        toast.error(data.error || 'Geri yükleme başarısız oldu.');
      }
    } catch (e: any) {
      toast.error('Hata: ' + e.message);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleTakeServerBackup = async () => {
    try {
      const res = await fetch('/api/take-tenant-backup', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-tenant-id': localStorage.getItem('esila_tenant_id') || ''
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'Yedek başarıyla alındı.');
        fetchServerBackups(); // Refresh the list
      } else {
        toast.error(data.error || 'Yedekleme başarısız oldu.');
      }
    } catch (e: any) {
      console.error(e);
      toast.error('Yedekleme sırasında bir hata oluştu.');
    }
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!(await confirmAction('DİKKAT: Bu işlem mevcut tüm verilerinizi silecek ve seçtiğiniz yedeği yükleyecektir. Emin misiniz?', {
      title: 'Yedeği Yükle',
      confirmLabel: 'Evet, Yükle',
      variant: 'danger'
    }))) {
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const result = e.target?.result as string;
        const data = JSON.parse(result);
        
        toast.loading('Yedek yükleniyor...', { id: 'restore' });
        const res = await fetch('/api/restore-tenant-upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
             'x-tenant-id': localStorage.getItem('esila_tenant_id') || ''
          },
          body: JSON.stringify(data)
        });
        
        const resData = await res.json();
        if (res.ok && resData.success) {
          toast.success('Veriler kurtarıldı. Sisteme başarıyla yedek yüklendi.', { id: 'restore' });
          setTimeout(() => window.location.reload(), 1500);
        } else {
          toast.error(resData.error || 'Yükleme başarısız oldu.', { id: 'restore' });
        }
      } catch (err) {
        toast.error('Geçersiz yedek dosyası.', { id: 'restore' });
      }
    };
    reader.readAsText(file);
    if(event.target) event.target.value = '';
  };

  
const uploadImageToServer = async (base64String: string): Promise<string> => {
  const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
  const res = await fetch('/api/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
    body: JSON.stringify({ imageBase64: base64String })
  });
  if (!res.ok) throw new Error('Resim sunucuya yüklenemedi.');
  const data = await res.json();
  return data.url;
};

  const handleSave = async () => {
    setIsSavingSettings(true);
    try {
      const normalizedSettings: Settings = {
        ...settings,
        efatura_username: String(settings.efatura_username || '').trim(),
        efatura_password: String(settings.efatura_password || '').trim(),
        efatura_apikey: String(settings.efatura_apikey || '').trim(),
      };
      setSettings(normalizedSettings);
      const result = await saveSettingsNow(normalizedSettings);
      if (result.ok) {
        isDirtyRef.current = false;
        toast.success('Ayarlar başarıyla kaydedildi.');
      } else {
        toast.error('Ayarlar kaydedilemedi: ' + (result.error || 'Sunucu hatası'));
      }
    } finally {
      setIsSavingSettings(false);
    }
  };

  const renderSalesDocumentModeCard = () => (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <ShieldCheck size={18} className="text-emerald-600" />
            Hızlı Satış ve Sipariş Belge Tercihi (Bilgi Fişi / E-Arşiv Fatura)
          </h4>
          <p className="text-xs text-gray-600 mt-1">
            Hızlı Satış ve Siparişler ekranlarından işlem tamamlandığında bilgi fişi mi yoksa Esila Efatura entegrasyonundan direkt E-Arşiv Fatura mı kesileceğini seçin. Değişiklik için onay istenir.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border ${
            currentSalesDocMode === 'earsiv'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          {currentSalesDocMode === 'earsiv' ? <Zap size={13} /> : <Receipt size={13} />}
          Aktif Mod: {currentSalesDocMode === 'earsiv' ? 'Direkt E-Arşiv Fatura' : 'Bilgi Fişi'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => handleRequestDocumentModeChange('bilgi_fisi')}
          className={`text-left p-4 rounded-xl border-2 transition-all ${
            currentSalesDocMode === 'bilgi_fisi'
              ? 'border-slate-700 bg-white shadow-sm'
              : 'border-gray-200 bg-white/70 hover:border-gray-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 font-semibold text-gray-900 text-sm">
              <Receipt size={18} className="text-slate-700" />
              Bilgi Fişi (80mm Termal)
            </div>
            {currentSalesDocMode === 'bilgi_fisi' && (
              <CheckCircle2 size={18} className="text-slate-700 shrink-0" />
            )}
          </div>
          <p className="text-xs text-gray-600 leading-relaxed">
            Hızlı satış ve sipariş sonrası mali değeri olmayan bilgi fişi yazdırır. E-Arşiv fatura kesimi yapmaz.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleRequestDocumentModeChange('earsiv')}
          className={`text-left p-4 rounded-xl border-2 transition-all ${
            currentSalesDocMode === 'earsiv'
              ? 'border-emerald-600 bg-emerald-50/60 shadow-sm'
              : 'border-gray-200 bg-white/70 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-950 text-sm">
              <FileText size={18} className="text-emerald-600" />
              E-Arşiv Fatura (Entegrasyondan Direkt Kes)
            </div>
            {currentSalesDocMode === 'earsiv' && (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            )}
          </div>
          <p className="text-xs text-gray-600 leading-relaxed">
            Bilgi fişi yerine Esila Efatura entegrasyonu üzerinden anında GİB E-Arşiv Fatura oluşturur, kaydeder ve ETTN/Fatura No ile fiş çıktısı üretir.
          </p>
        </button>
      </div>

      {currentSalesDocMode === 'earsiv' && settings.sales_earsiv_confirmed_at && (
        <div className="text-xs text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 size={14} />
          Onaylandı: {new Date(settings.sales_earsiv_confirmed_at).toLocaleString('tr-TR')}
        </div>
      )}

      {!hasEfaturaCreds && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-amber-600 shrink-0" />
            <span>
              Esila Efatura web servis kullanıcı adı ve şifresi henüz tanımlı değil. Direkt E-Arşiv kesimi için E-Fatura sekmesinden bilgileri kaydedin.
            </span>
          </div>
          {activeTab !== 'efatura' && (
            <button
              type="button"
              onClick={() => setActiveTab('efatura')}
              className="px-2.5 py-1 rounded bg-amber-600 text-white font-medium hover:bg-amber-700 transition-colors"
            >
              E-Fatura Ayarlarına Git
            </button>
          )}
        </div>
      )}
    </div>
  );

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        try {
          const serverUrl = await uploadImageToServer(base64String);
          handleChange('companyLogo', serverUrl);
        } catch(e) {
          toast.error('Logo yüklenemedi.');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const currentUserId =
    typeof window !== 'undefined' ? localStorage.getItem('esila_user_id') || '' : '';
  const currentUser = (() => {
    const found = (store.users || []).find((u) => u.id === currentUserId);
    if (found) return found;
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('esila_current_user') : null;
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  })();

  const isAdmin = isAdminUser(currentUser);
  const canViewSettings = isAdmin || hasPermission(currentUser, 'ayarlar', 'view');
  const canEditSettings = isAdmin || hasPermission(currentUser, 'ayarlar', 'edit');
  const canViewPaytr = isAdmin || hasPermission(currentUser, 'paytr', 'view');
  const canEditPaytr = isAdmin || hasPermission(currentUser, 'paytr', 'edit');

  const allTabs = [
    { id: 'genel', label: 'Genel', icon: SettingsIcon, visible: canViewSettings },
    { id: 'eposta', label: 'E-Posta (SMTP)', icon: Mail, visible: canViewSettings },
    { id: 'sablonlar', label: 'E-Posta Şablonları', icon: Mail, visible: canViewSettings },
    { id: 'sms', label: 'SMS', icon: MessageSquare, visible: canViewSettings },
    { id: 'whatsapp', label: 'WhatsApp Business', icon: MessageCircle, visible: canViewSettings },
    { id: 'yazici', label: 'Yazıcı & Çıktı', icon: Printer, visible: canViewSettings },
    { id: 'numaralandirma', label: 'Numaralandırma', icon: Hash, visible: canViewSettings },
    { id: 'kullanicilar', label: 'Kullanıcılar', icon: Users, visible: isAdmin || canEditSettings },
    { id: 'efatura', label: 'E-Fatura', icon: FileText, visible: canViewSettings },
    { id: 'paytr', label: 'PayTR Sanal POS', icon: CreditCard, visible: canViewPaytr },
    { id: 'yedekleme', label: 'Yedekleme & Kurtarma', icon: Database, visible: isAdmin || canEditSettings },
    { id: 'sistem', label: 'Sistem Durumu', icon: Activity, visible: isAdmin || canEditSettings },
    { id: 'kilavuz', label: 'Kullanım Kılavuzu', icon: BookOpen, visible: canViewSettings || canViewPaytr },
  ];

  const tabs = allTabs.filter((t) => t.visible);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [activeTab, canViewSettings, canEditSettings, canViewPaytr, isAdmin]);

  return (
    <div className="shrink-0 lg:shrink lg:flex-1 bg-white rounded-xl shadow-sm border border-gray-100 lg:min-h-[600px] flex flex-col lg:flex-row lg:overflow-hidden">
      {/* Mobile & Small Screen Settings Menu (always visible at top below lg/1024px) */}
      <div className="lg:hidden sticky top-0 z-20 bg-gray-50/95 backdrop-blur-sm border-b border-gray-200 p-3 space-y-2.5 rounded-t-xl">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsMobileSettingsMenuOpen((prev) => !prev)}
            aria-expanded={isMobileSettingsMenuOpen}
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-800 text-xs font-bold hover:bg-gray-100 transition-colors shrink-0"
          >
            <SettingsIcon size={15} className="text-emerald-600" />
            <span>{isMobileSettingsMenuOpen ? 'Menüyü Gizle' : 'Ayarlar Menüsü'}</span>
          </button>
          <select
            aria-label="Ayarlar menüsü seçin"
            value={activeTab}
            onChange={(e) => {
              setActiveTab(e.target.value);
              setIsMobileSettingsMenuOpen(false);
            }}
            className="flex-1 min-w-0 max-w-[240px] bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.label}
              </option>
            ))}
          </select>
        </div>

        {isMobileSettingsMenuOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={`grid-${tab.id}`}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setIsMobileSettingsMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-left transition-colors ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setIsMobileSettingsMenuOpen(false);
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Settings Sidebar */}
      <div className="hidden lg:block w-64 shrink-0 bg-gray-50 border-r border-gray-100 p-4 overflow-y-auto">
        <h3 className="font-bold text-gray-700 mb-4 px-2">Yapılandırma</h3>
        <ul className="space-y-1">
          {tabs.map((tab) => {
             const Icon = tab.icon;
             return (
              <li key={tab.id}>
                <button
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                    activeTab === tab.id 
                      ? 'bg-emerald-100 text-emerald-700' 
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  <Icon size={18} />
                  {tab.label}
                </button>
              </li>
             );
          })}
        </ul>
      </div>

      {/* Settings Content */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 lg:overflow-y-auto">
        <div className={`w-full ${['kilavuz', 'yazici', 'efatura', 'paytr', 'sistem', 'kullanicilar'].includes(activeTab) ? 'max-w-full' : 'max-w-full sm:max-w-3xl'}`}>
          {activeTab === 'genel' && (
            <div className="space-y-6 animate-fade-in">
              {tenantInfo && (
                <div className="space-y-4">
                  <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-lg flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg">
                        <Clock size={20} />
                      </div>
                      <div>
                        <h4 className="font-semibold text-emerald-900">Lisans Durumu</h4>
                        <p className="text-sm text-emerald-700">Lisans Bitiş Tarihi: <strong>{tenantInfo.expirationDate ? new Date(tenantInfo.expirationDate).toLocaleDateString('tr-TR') : 'Sınırsız (Ömür Boyu)'}</strong></p>
                      </div>
                    </div>
                    {tenantInfo.expirationDate && new Date(tenantInfo.expirationDate).getTime() < Date.now() + 15 * 24 * 60 * 60 * 1000 && (
                       <span className="text-red-500 font-semibold text-sm bg-red-50 px-3 py-1 rounded-full">Yakında Dolacak!</span>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <div className="bg-white border p-4 rounded-lg flex items-center gap-4">
                        <div className="p-3 bg-blue-50 text-blue-600 rounded-full"><Mail size={20} /></div>
                        <div>
                           <h4 className="text-sm font-semibold text-gray-800">E-Posta Kullanımı</h4>
                           <p className="text-xs text-gray-500 mt-1">Kullanılan: <span className="font-semibold text-gray-900">{tenantInfo.emailCount || 0}</span> / {tenantInfo.emailLimit > 0 ? tenantInfo.emailLimit : 'Sınırsız'}</p>
                           {tenantInfo.emailLimit > 0 && (
                              <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                                <div className={`h-1.5 rounded-full ${((tenantInfo.emailCount || 0) / tenantInfo.emailLimit) > 0.8 ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${Math.min(100, ((tenantInfo.emailCount || 0) / tenantInfo.emailLimit) * 100)}%` }}></div>
                              </div>
                           )}
                        </div>
                     </div>
                     <div className="bg-white border p-4 rounded-lg flex items-center gap-4">
                        <div className="p-3 bg-indigo-50 text-indigo-600 rounded-full"><MessageSquare size={20} /></div>
                        <div>
                           <h4 className="text-sm font-semibold text-gray-800">SMS Kullanımı</h4>
                           <p className="text-xs text-gray-500 mt-1">Kullanılan: <span className="font-semibold text-gray-900">{tenantInfo.smsCount || 0}</span> / {tenantInfo.smsLimit > 0 ? tenantInfo.smsLimit : 'Sınırsız'}</p>
                           {tenantInfo.smsLimit > 0 && (
                              <div className="w-full bg-gray-200 rounded-full h-1.5 mt-2">
                                <div className={`h-1.5 rounded-full ${((tenantInfo.smsCount || 0) / tenantInfo.smsLimit) > 0.8 ? 'bg-red-500' : 'bg-indigo-500'}`} style={{ width: `${Math.min(100, ((tenantInfo.smsCount || 0) / tenantInfo.smsLimit) * 100)}%` }}></div>
                              </div>
                           )}
                        </div>
                     </div>
                  </div>
                </div>
              )}

              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">Firma Bilgileri</h3>
              <div className="grid grid-cols-1 gap-4 sm:p-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Yazıcı / Çıktı Logosu</label>
                  <div className="flex flex-wrap items-center gap-4">
                    {settings.companyLogo ? (
                      <div className="relative w-32 h-32 border rounded-lg overflow-hidden bg-gray-50 flex items-center justify-center">
                        <img src={settings.companyLogo} alt="Logo" className="w-full h-full object-contain p-2" />
                        <button 
                          onClick={() => handleChange('companyLogo', '')}
                          className="absolute top-1 right-1 bg-white rounded-full p-1 shadow hover:bg-gray-100 text-red-500"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="w-32 h-32 border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center text-gray-500 hover:bg-gray-50 hover:border-emerald-500 transition-colors"
                      >
                        <Upload size={24} className="mb-2" />
                        <span className="text-xs">Logo Yükle</span>
                      </button>
                    )}
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleLogoUpload} 
                      accept="image/*" 
                      className="hidden" 
                    />
                    <div className="text-sm text-gray-500">
                      <p>Önerilen boyut: 250x100px</p>
                      <p>Maksimum dosya boyutu: 1MB (Sadece PNG, JPG, WEBP)</p>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Dışa Aktarma (PDF/Fiş) Kurumsal Renk</label>
                  <div className="flex items-center gap-3">
                    <input 
                      type="color" 
                      value={settings.invoiceTemplate_color || '#10b981'}
                      onChange={(e) => handleChange('invoiceTemplate_color', e.target.value)}
                      className="w-10 h-10 border border-gray-300 rounded cursor-pointer"
                    />
                    <span className="text-sm text-gray-600">{settings.invoiceTemplate_color || '#10b981'} (Belge tabloları ve başlıklarında kullanılır)</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Firma Ünvanı</label>
                  <input 
                    type="text" 
                    value={settings.companyName || ''}
                    onChange={(e) => handleChange('companyName', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Vergi Dairesi</label>
                    <input 
                      type="text" 
                      value={settings.taxOffice || ''}
                      onChange={(e) => handleChange('taxOffice', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Vergi Numarası (VKN/TCKN)</label>
                    <input 
                      type="text" 
                      value={settings.taxNumber || ''}
                      onChange={(e) => handleChange('taxNumber', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Banka Adı</label>
                    <input 
                      type="text" 
                      value={settings.bankName || ''}
                      onChange={(e) => handleChange('bankName', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">IBAN</label>
                    <input 
                      type="text" 
                      value={settings.iban || ''}
                      onChange={(e) => handleChange('iban', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="TR00 0000 0000 0000 0000 0000 00"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Adres</label>
                  <textarea 
                    rows={3}
                    value={settings.address || ''}
                    onChange={(e) => handleChange('address', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:p-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Telefon</label>
                    <input 
                      type="text" 
                      value={settings.phone || ''}
                      onChange={(e) => handleChange('phone', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">E-Posta</label>
                    <input 
                      type="email" 
                      value={settings.email || ''}
                      onChange={(e) => handleChange('email', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="sm:px-6">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Yazdırılacak Barkod Türü</label>
                  <select
                    value={settings.barcode_type || '1D'}
                    onChange={(e) => handleChange('barcode_type', e.target.value)}
                    className="w-full md:w-1/2 px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    <option value="1D">1D (Çizgi Barkod - Code128)</option>
                    <option value="QR">QR Kod</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">Ürün detaylarında "Barkod Yazdır" denildiğinde üretilecek formatı belirler.</p>
                </div>
              </div>

              <div className="mt-8">
                {renderSalesDocumentModeCard()}
              </div>

              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4 mt-8">Müşteri Ekranı Ayarları</h3>
              <div className="grid grid-cols-1 gap-4 sm:p-6">
                <div className="sm:px-6">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Reklam Slayt Geçiş Süresi (Saniye)</label>
                  <input 
                    type="number"
                    min="1"
                    value={settings.customerDisplay_sliderInterval || 5}
                    onChange={(e) => handleChange('customerDisplay_sliderInterval', parseInt(e.target.value) || 5)}
                    className="w-full md:w-1/2 px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">Müşteri ekranında (boş durumda) reklam görsellerinin ekranda kalma süresi.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'eposta' && (
            <div className="space-y-6 animate-fade-in">
              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">E-Posta Sunucu Ayarları</h3>
              <div className="grid grid-cols-1 gap-4 sm:p-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">SMTP Host</label>
                  <input 
                    type="text" 
                    value={settings.smtp_host || ''}
                    onChange={(e) => handleChange('smtp_host', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">SMTP Port</label>
                  <input 
                    type="text" 
                    value={settings.smtp_port || ''}
                    onChange={(e) => handleChange('smtp_port', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                 <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kullanıcı Adı</label>
                  <input 
                    type="text" 
                    value={settings.smtp_user || ''}
                    onChange={(e) => handleChange('smtp_user', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Şifre</label>
                  <input 
                    type="password" 
                    value={settings.smtp_pass || ''}
                    onChange={(e) => handleChange('smtp_pass', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                
                <div className="mt-4 pt-4 border-t col-span-1">
                  <h4 className="text-md font-medium text-gray-800 mb-4">Otomatik Taksit Hatırlatma Ayarları</h4>
                  <div className="space-y-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={settings.reminder_3_days_before ?? true}
                        onChange={(e) => handleChange('reminder_3_days_before', e.target.checked)}
                        className="rounded border-gray-300 text-emerald-600 shadow-sm focus:border-emerald-300 focus:ring focus:ring-emerald-200 focus:ring-opacity-50"
                      />
                      <span className="text-sm text-gray-700">Vade tarihinden 3 gün önce hatırlat</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={settings.reminder_1_day_before ?? true}
                        onChange={(e) => handleChange('reminder_1_day_before', e.target.checked)}
                        className="rounded border-gray-300 text-emerald-600 shadow-sm focus:border-emerald-300 focus:ring focus:ring-emerald-200 focus:ring-opacity-50"
                      />
                      <span className="text-sm text-gray-700">Vade tarihinden 1 gün önce hatırlat</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={settings.reminder_overdue ?? true}
                        onChange={(e) => handleChange('reminder_overdue', e.target.checked)}
                        className="rounded border-gray-300 text-emerald-600 shadow-sm focus:border-emerald-300 focus:ring focus:ring-emerald-200 focus:ring-opacity-50"
                      />
                      <span className="text-sm text-gray-700">Vadesi gecikmiş olanlar için her gün hatırlat (Sabah 09:00)</span>
                    </label>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t">
                  <h4 className="text-md font-medium text-gray-800 mb-2">Mail Sınama</h4>
                  <div className="flex gap-2">
                    <input 
                      type="email" 
                      id="testEmailAddress"
                      placeholder="Sınama maili alacak e-posta"
                      defaultValue={settings.email || ""}
                      className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 flex-1"
                    />
                    <button 
                      type="button"
                      onClick={async () => {
                         const email = (document.getElementById('testEmailAddress') as HTMLInputElement).value;
                         if (!email) {
                           toast.error("Lütfen bir e-posta adresi girin.");
                           return;
                         }
                         
                         const promise = fetch('/api/test-email', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email })
                         }).then(async res => {
                            if (!res.ok) throw new Error();
                            return res.json();
                         });

                         toast.promise(promise, {
                            loading: 'Sınama maili gönderiliyor...',
                            success: 'Sınama maili başarıyla gönderildi.',
                            error: 'Mail gönderimi başarısız oldu. Lütfen ayarları kontrol edin.'
                         });
                      }}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                    >
                      Test Maili Gönder
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'sablonlar' && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex justify-between items-center border-b pb-2 mb-4">
                 <h3 className="text-xl font-semibold text-gray-800">E-Posta Şablonları</h3>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Gönderilen maillerin tasarımlarını (HTML formatında) buradan özelleştirebilirsiniz. Desteklenen değişkenleri kopyalayarak html içerisine yapıştırabilirsiniz. 
              </p>
              
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Cari Ekstre */}
                <div className="col-span-1 border border-gray-200 rounded-xl p-4 bg-gray-50 flex flex-col h-full">
                  <h4 className="font-semibold text-gray-800 mb-2">Cari Ekstre Şablonu</h4>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {['{MUSTERI_ADI}', '{BAKIYE}', '{FIRMA_ADI}', '{TARIH}'].map(variable => (
                      <span key={variable} className="bg-white border text-xs px-2 py-1 rounded cursor-copy hover:bg-gray-100" onClick={() => copyToClipboard(variable)} title="Kopyala">{variable}</span>
                    ))}
                  </div>
                  <div className="flex gap-2 mb-2 border-b pb-2">
                    <button type="button" className="text-sm font-medium text-emerald-600 hover:underline" onClick={() => {
                      if(!settings.email_template_customer) {
                        handleChange('email_template_customer', `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">\n  <div style="background-color: #10b981; color: white; padding: 20px; text-align: center;">\n    <h2 style="margin: 0;">Cari Hesap Ekstresi</h2>\n  </div>\n  <div style="padding: 20px; color: #374151;">\n    <p>Sayın <strong>{MUSTERI_ADI}</strong>,</p>\n    <p>Gelişen ticari ilişkilerimizin devamını dileriz. <strong>{TARIH}</strong> tarihi itibarıyla cari hesabınızın güncel borç/alacak bakiyesi aşağıda belirtilmiştir.</p>\n    <div style="background-color: #f3f4f6; padding: 15px; border-radius: 6px; text-align: center; margin: 20px 0;">\n      <p style="margin: 0; font-size: 14px; text-transform: uppercase;">Güncel Bakiye</p>\n      <h3 style="margin: 5px 0 0 0; font-size: 24px; color: #047857;">{BAKIYE}</h3>\n    </div>\n    <p>Detaylı dökümü ekteki belgede bulabilirsiniz.</p>\n    <p style="margin-top: 30px;">Saygılarımızla,<br/><strong>{FIRMA_ADI}</strong></p>\n  </div>\n</div>`);
                      }
                    }}>Varsayılan Şablonu Yükle</button>
                  </div>
                  <textarea 
                    rows={10}
                    className="w-full flex-1 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono text-sm mb-4"
                    value={settings.email_template_customer || ''}
                    onChange={(e) => handleChange('email_template_customer', e.target.value)}
                    placeholder="<div style='font-family: Arial...'>"
                  ></textarea>
                  <div>
                    <h5 className="text-sm font-medium text-gray-700 mb-2">Önizleme</h5>
                    <div className="border border-dashed border-gray-300 rounded-lg p-4 bg-white overflow-y-auto max-h-[300px]"
                      dangerouslySetInnerHTML={{ __html: sanitizeClientRichHtml((settings.email_template_customer || 'Görünüm Seçilen HTML\'e Göre Buraya Gelecek')
                        .replace('{MUSTERI_ADI}', 'Ahmet Yılmaz')
                        .replace('{BAKIYE}', '1.250,00 TL')
                        .replace('{FIRMA_ADI}', settings.companyName || 'Örnek Firma Ltd.')
                        .replace('{TARIH}', new Date().toLocaleDateString('tr-TR')))
                      }}
                    />
                  </div>
                </div>

                {/* Mutabakat */}
                <div className="col-span-1 border border-gray-200 rounded-xl p-4 bg-gray-50 flex flex-col h-full">
                  <h4 className="font-semibold text-gray-800 mb-2">Mutabakat Şablonu</h4>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {['{MUSTERI_ADI}', '{BAKIYE}', '{BAKIYE_TIPI}', '{TARIH}', '{FIRMA_ADI}'].map(variable => (
                      <span key={variable} className="bg-white border text-xs px-2 py-1 rounded cursor-copy hover:bg-gray-100" onClick={() => copyToClipboard(variable)} title="Kopyala">{variable}</span>
                    ))}
                  </div>
                  <div className="flex gap-2 mb-2 border-b pb-2">
                    <button type="button" className="text-sm font-medium text-blue-600 hover:underline" onClick={() => {
                      if(!settings.email_template_reconciliation) {
                        handleChange('email_template_reconciliation', `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">\n  <div style="background-color: #3b82f6; color: white; padding: 20px; text-align: center;">\n    <h2 style="margin: 0;">Mutabakat Mektubu</h2>\n  </div>\n  <div style="padding: 20px; color: #374151;">\n    <p>Sayın <strong>{MUSTERI_ADI}</strong> Yetkilisi,</p>\n    <p>Şirketimiz kayıtlarına göre <strong>{TARIH}</strong> tarihi itibariyle cari hesabınız aşağıdaki gibidir:</p>\n    <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">\n      <tr><td style="border: 1px solid #e5e7eb; padding: 10px; font-weight: bold; background-color: #f9fafb;">Bakiye:</td><td style="border: 1px solid #e5e7eb; padding: 10px; color: #1d4ed8; font-weight:bold; font-size:18px;">{BAKIYE}</td></tr>\n      <tr><td style="border: 1px solid #e5e7eb; padding: 10px; font-weight: bold; background-color: #f9fafb;">Bakiye Tipi:</td><td style="border: 1px solid #e5e7eb; padding: 10px;">{BAKIYE_TIPI}</td></tr>\n    </table>\n    <p>Bakiyenin mutabık olduğunu veya olmadığını tarafımıza dönüş yaparak bildirmenizi rica ederiz.</p>\n    <p style="margin-top: 30px;">Saygılarımızla,<br/><strong>{FIRMA_ADI}</strong></p>\n  </div>\n</div>`);
                      }
                    }}>Varsayılan Şablonu Yükle</button>
                  </div>
                  <textarea 
                    rows={10}
                    className="w-full flex-1 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 font-mono text-sm mb-4"
                    value={settings.email_template_reconciliation || ''}
                    onChange={(e) => handleChange('email_template_reconciliation', e.target.value)}
                    placeholder="<div style='font-family: Arial...'>"
                  ></textarea>
                  <div>
                    <h5 className="text-sm font-medium text-gray-700 mb-2">Önizleme</h5>
                    <div className="border border-dashed border-gray-300 rounded-lg p-4 bg-white overflow-y-auto max-h-[300px]"
                      dangerouslySetInnerHTML={{ __html: sanitizeClientRichHtml((settings.email_template_reconciliation || 'Görünüm Seçilen HTML\'e Göre Buraya Gelecek')
                        .replace('{MUSTERI_ADI}', 'Mehmet Demir')
                        .replace('{BAKIYE}', '5.400,00 TL')
                        .replace('{BAKIYE_TIPI}', 'Borç Bakiye')
                        .replace('{FIRMA_ADI}', settings.companyName || 'Örnek Firma Ltd.')
                        .replace('{TARIH}', new Date().toLocaleDateString('tr-TR')))
                      }}
                    />
                  </div>
                </div>

                {/* Personel */}
                <div className="col-span-1 lg:col-span-2 border border-gray-200 rounded-xl p-4 bg-gray-50 flex flex-col h-full">
                  <h4 className="font-semibold text-gray-800 mb-2">Personel Bordro Şablonu</h4>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {['{PERSONEL_ADI}', '{AY_YIL}', '{NET_ODENEN}', '{FIRMA_ADI}'].map(variable => (
                      <span key={variable} className="bg-white border text-xs px-2 py-1 rounded cursor-copy hover:bg-gray-100" onClick={() => copyToClipboard(variable)} title="Kopyala">{variable}</span>
                    ))}
                  </div>
                  <div className="flex gap-2 mb-2 border-b pb-2">
                    <button type="button" className="text-sm font-medium text-rose-600 hover:underline" onClick={() => {
                      if(!settings.email_template_personnel) {
                        handleChange('email_template_personnel', `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">\n  <div style="background-color: #e11d48; color: white; padding: 20px; text-align: center;">\n    <h2 style="margin: 0;">Maaş Bordrosu</h2>\n  </div>\n  <div style="padding: 20px; color: #374151;">\n    <p>Sayın <strong>{PERSONEL_ADI}</strong>,</p>\n    <p><strong>{AY_YIL}</strong> dönemine ait maaş bordro dökümünüz oluşturulmuştur.</p>\n    <div style="background-color: #fff1f2; padding: 15px; border-radius: 6px; text-align: center; margin: 20px 0; border: 1px solid #fecdd3;">\n      <p style="margin: 0; font-size: 14px; text-transform: uppercase;">Net Ödenen Tutar</p>\n      <h3 style="margin: 5px 0 0 0; font-size: 24px; color: #be123c;">{NET_ODENEN}</h3>\n    </div>\n    <p>Şirketimize olan değerli katkılarınızdan dolayı teşekkür ederiz. Detaylı dökümü ekteki dosyada bulabilirsiniz.</p>\n    <p style="margin-top: 30px;">İnsan Kaynakları & Muhasebe<br/><strong>{FIRMA_ADI}</strong></p>\n  </div>\n</div>`);
                      }
                    }}>Varsayılan Şablonu Yükle</button>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1">
                    <textarea 
                      rows={10}
                      className="w-full h-full min-h-[250px] px-3 py-2 border rounded-lg focus:ring-2 focus:ring-rose-500 font-mono text-sm"
                      value={settings.email_template_personnel || ''}
                      onChange={(e) => handleChange('email_template_personnel', e.target.value)}
                      placeholder="<div style='font-family: Arial...'>"
                    ></textarea>
                    <div>
                      <h5 className="text-sm font-medium text-gray-700 mb-2">Önizleme</h5>
                      <div className="border border-dashed border-gray-300 rounded-lg p-4 bg-white overflow-y-auto h-full max-h-[300px]"
                        dangerouslySetInnerHTML={{ __html: sanitizeClientRichHtml((settings.email_template_personnel || 'Görünüm Seçilen HTML\'e Göre Buraya Gelecek')
                          .replace('{PERSONEL_ADI}', 'Ayşe Türk')
                          .replace('{AY_YIL}', 'Haziran 2026')
                          .replace('{NET_ODENEN}', '45.000,00 TL')
                          .replace('{FIRMA_ADI}', settings.companyName || 'Örnek Firma Ltd.'))
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'sms' && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">İleti Merkezi SMS Entegrasyonu</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Cari bakiye bildirimi, mutabakat, taksit hatırlatma ve personel duyuruları için resmi İleti Merkezi JSON API v1 bağlantısı.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCheckSmsBalance}
                  disabled={isTestingSmsBalance}
                  className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
                >
                  <ShieldCheck size={15} />
                  {isTestingSmsBalance ? 'Sorgulanıyor...' : 'Bağlantıyı Test Et & Bakiye Sorgula'}
                </button>
              </div>

              {smsBalanceInfo && (
                <div
                  className={`p-4 rounded-xl border text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    smsBalanceInfo.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {smsBalanceInfo.success ? (
                      <CheckCircle2 size={18} className="text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold">
                        {smsBalanceInfo.success
                          ? 'İleti Merkezi API bağlantısı doğrulandı'
                          : 'İleti Merkezi bağlantı hatası'}
                      </div>
                      <div className="text-xs mt-0.5 opacity-90">
                        {smsBalanceInfo.success
                          ? smsBalanceInfo.message || 'Kimlik bilgileri geçerli ve API erişimi aktif.'
                          : smsBalanceInfo.error}
                      </div>
                    </div>
                  </div>
                  {smsBalanceInfo.success && (
                    <div className="flex items-center gap-5 font-mono tabular-nums shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-emerald-200">
                      <div>
                        <div className="text-[11px] text-emerald-700">Kalan SMS</div>
                        <div className="text-base font-bold text-emerald-950">
                          {(smsBalanceInfo.sms ?? 0).toLocaleString('tr-TR')} Adet
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-emerald-700">TL Bakiye</div>
                        <div className="text-base font-bold text-emerald-950">
                          {(smsBalanceInfo.amount ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="md:col-span-2 text-xs text-slate-600 leading-relaxed">
                  API erişim bilgilerinizi{' '}
                  <a
                    href="https://panel.iletimerkezi.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-700 hover:underline font-semibold"
                  >
                    panel.iletimerkezi.com
                  </a>{' '}
                  &rarr; <strong>Ayarlar &gt; Güvenlik &gt; API Erişimi</strong> ekranından alın ve{' '}
                  <strong>API kullanımına izin ver</strong> seçeneğinin açık olduğundan emin olun.
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Gönderici Başlığı (Originator)
                  </label>
                  <input
                    type="text"
                    maxLength={11}
                    value={settings.sms_sender_id || ''}
                    onChange={(e) => handleChange('sms_sender_id', e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 bg-white font-mono"
                    placeholder="Örn: ESILATICARI"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    İleti Merkezi hesabınızda operatör onaylı başlık adını birebir (büyük/küçük harf uyumlu, maks. 11 karakter) girin.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    API Key (Public Key)
                  </label>
                  <input
                    type="text"
                    value={settings.sms_api_key || ''}
                    onChange={(e) => handleChange('sms_api_key', e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 bg-white font-mono text-sm"
                    placeholder="İleti Merkezi API Key"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    API Hash (Secret / Private Hash)
                  </label>
                  <input
                    type="password"
                    value={settings.sms_api_hash || ''}
                    onChange={(e) => handleChange('sms_api_hash', e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 bg-white font-mono text-sm"
                    placeholder="İleti Merkezi API Hash"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    İYS Gönderim Modu
                  </label>
                  <select
                    value={settings.sms_iys || '0'}
                    onChange={(e) => handleChange('sms_iys', e.target.value)}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 bg-white text-sm"
                  >
                    <option value="0">0 — Bilgilendirme / İYS Muaf (Fatura, Bakiye, Mutabakat)</option>
                    <option value="1">1 — Ticari / İYS Kontrollü (Kampanya, Pazarlama)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    İYS Alıcı Listesi (Ticari Mod İçin)
                  </label>
                  <select
                    value={settings.sms_iys_list || 'BIREYSEL'}
                    onChange={(e) => handleChange('sms_iys_list', e.target.value)}
                    disabled={(settings.sms_iys || '0') !== '1'}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 bg-white text-sm disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="BIREYSEL">BIREYSEL (Son Tüketici)</option>
                    <option value="TACIR">TACIR (Şirket / Kurumsal)</option>
                  </select>
                </div>
              </div>

              {/* Test SMS Box */}
              <div className="p-5 bg-white rounded-xl border border-slate-200 space-y-3">
                <div className="text-sm font-semibold text-slate-900">Hızlı Test SMS Gönderimi</div>
                <p className="text-xs text-slate-500">
                  Ayarlarınızı kaydetmeden önce veya kaydettikten sonra kendi telefonunuza test SMS göndererek başlık ve iletimi doğrulayabilirsiniz.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={smsTestPhone}
                      onChange={(e) => setSmsTestPhone(e.target.value)}
                      placeholder="05XX XXX XX XX"
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={smsTestMessage}
                      onChange={(e) => setSmsTestMessage(e.target.value)}
                      placeholder="Test mesaj metni..."
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleSendTestSms}
                      disabled={isSendingTestSms}
                      className="w-full px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                    >
                      <MessageSquare size={14} />
                      {isSendingTestSms ? 'Gönderiliyor...' : 'Test SMS Gönder'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'whatsapp' && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">WhatsApp Business Cloud API Ayarları</h3>
              <WhatsAppSettingsPanel />
            </div>
          )}

          {activeTab === 'yazici' && (
            <div className="animate-fade-in">
              <h3 className="text-lg font-semibold text-gray-800 border-b pb-2 mb-4">
                80mm E-Arşiv, Bilgi Fişi Şablonu &amp; Yazıcı Portu (USB / Network)
              </h3>
              <ReceiptTemplateEditor store={store} />
            </div>
          )}

          {activeTab === 'paytr' && canViewPaytr && (
            <div className="animate-fade-in">
              <PaytrSettingsPanel
                canEdit={canEditPaytr}
                cashAccounts={[
                  { id: 'KASA', name: 'Ana Kasa (Nakit / POS)' },
                  ...(store.bankAccounts || []).map((b: any) => ({
                    id: String(b.id),
                    name: b.bankName ? `${b.bankName}${b.accountName ? ` - ${b.accountName}` : ''}` : (b.name || String(b.id)),
                  })),
                ]}
              />
            </div>
          )}

          {activeTab === 'numaralandirma' && (
            <div className="space-y-6 animate-fade-in md:p-8">
              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">Evrak & Kayıt Numaralandırma Şablonları</h3>
              <p className="text-sm text-gray-600 mb-6">Yeni oluşturulacak kayıtlarda otomatik olarak atanacak ön ekleri ve numara başlangıçlarını belirleyebilirsiniz.</p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                {/* Cari Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-blue-500"></div>Cari Kart Numarası</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_customer || 'CAR'}
                        onChange={(e) => handleChange('prefix_customer', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_customer_id || 1001}
                        onChange={(e) => handleChange('next_customer_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_customer || 'CAR')}-{(settings.next_customer_id || 1001)}</strong></div>
                </div>

                {/* Sipariş Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-orange-500"></div>Sipariş Numarası</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_order || 'SIP'}
                        onChange={(e) => handleChange('prefix_order', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_order_id || 1001}
                        onChange={(e) => handleChange('next_order_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_order || 'SIP')}-{(settings.next_order_id || 1001)}</strong></div>
                </div>

                {/* Teklif Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-purple-500"></div>Teklif Numarası</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_offer || 'TEK'}
                        onChange={(e) => handleChange('prefix_offer', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_offer_id || 1001}
                        onChange={(e) => handleChange('next_offer_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_offer || 'TEK')}-{(settings.next_offer_id || 1001)}</strong></div>
                </div>

                {/* Ürün Kodu Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"></div>Ürün / Stok Kodu</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_product || 'URN'}
                        onChange={(e) => handleChange('prefix_product', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_product_id || 1001}
                        onChange={(e) => handleChange('next_product_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_product || 'URN')}-{(settings.next_product_id || 1001)}</strong></div>
                </div>

                {/* Personel Numarası Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-indigo-500"></div>Personel Sicil Numarası</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_personnel || 'PER'}
                        onChange={(e) => handleChange('prefix_personnel', e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_personnel_id || 1001}
                        onChange={(e) => handleChange('next_personnel_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_personnel || 'PER')}-{(settings.next_personnel_id || 1001)}</strong></div>
                </div>

                {/* E-Fatura Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-teal-500"></div>E-Fatura Numarası</h4>
                    {hasEfaturaCreds && (
                      <button
                        type="button"
                        onClick={() => handleFetchKolayPrefixes(false, true)}
                        disabled={isFetchingKolayPrefixes}
                        className="text-xs text-teal-700 hover:text-teal-900 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <RefreshCw size={12} className={isFetchingKolayPrefixes ? 'animate-spin' : ''} />
                        Web Servisten Çek
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek (3 Haneli)</label>
                      {fetchedEfaturaPrefixes.length > 0 ? (
                        <select
                          value={settings.prefix_efatura || fetchedEfaturaPrefixes[0]?.prefix || 'ESL'}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleChange('prefix_efatura', val);
                            const match = fetchedEfaturaPrefixes.find((p) => p.prefix === val);
                            if (match?.nextSequence) handleChange('next_efatura_id', match.nextSequence);
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                        >
                          {settings.prefix_efatura && !fetchedEfaturaPrefixes.some((p) => p.prefix === settings.prefix_efatura) && (
                            <option value={settings.prefix_efatura}>{settings.prefix_efatura}</option>
                          )}
                          {fetchedEfaturaPrefixes.map((p) => (
                            <option key={p.prefix} value={p.prefix}>
                              {p.prefix} {p.active ? '' : '(Pasif)'}{p.lastInvoiceId ? ` • Son: ${p.lastInvoiceId}` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input 
                          type="text" 
                          maxLength={3}
                          value={settings.prefix_efatura || 'FAT'}
                          onChange={(e) => handleChange('prefix_efatura', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_efatura_id || 1}
                        onChange={(e) => handleChange('next_efatura_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_efatura || 'FAT').padEnd(3, 'A').slice(0, 3)}{new Date().getFullYear()}{String(settings.next_efatura_id || 1).padStart(9, '0')}</strong></div>
                </div>

                {/* E-Arşiv Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-rose-500"></div>E-Arşiv Numarası</h4>
                    {hasEfaturaCreds && (
                      <button
                        type="button"
                        onClick={() => handleFetchKolayPrefixes(false, true)}
                        disabled={isFetchingKolayPrefixes}
                        className="text-xs text-rose-700 hover:text-rose-900 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <RefreshCw size={12} className={isFetchingKolayPrefixes ? 'animate-spin' : ''} />
                        Web Servisten Çek
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek (3 Haneli)</label>
                      {fetchedEarsivPrefixes.length > 0 ? (
                        <select
                          value={settings.prefix_earsiv || fetchedEarsivPrefixes[0]?.prefix || 'EAR'}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleChange('prefix_earsiv', val);
                            const match = fetchedEarsivPrefixes.find((p) => p.prefix === val);
                            if (match?.nextSequence) handleChange('next_earsiv_id', match.nextSequence);
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                        >
                          {settings.prefix_earsiv && !fetchedEarsivPrefixes.some((p) => p.prefix === settings.prefix_earsiv) && (
                            <option value={settings.prefix_earsiv}>{settings.prefix_earsiv}</option>
                          )}
                          {fetchedEarsivPrefixes.map((p) => (
                            <option key={p.prefix} value={p.prefix}>
                              {p.prefix} {p.active ? '' : '(Pasif)'}{p.lastInvoiceId ? ` • Son: ${p.lastInvoiceId}` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input 
                          type="text" 
                          maxLength={3}
                          value={settings.prefix_earsiv || 'ARS'}
                          onChange={(e) => handleChange('prefix_earsiv', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_earsiv_id || 1}
                        onChange={(e) => handleChange('next_earsiv_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_earsiv || 'ARS').padEnd(3, 'A').slice(0, 3)}{new Date().getFullYear()}{String(settings.next_earsiv_id || 1).padStart(9, '0')}</strong></div>
                </div>

                {/* Servis Formu Şablonu */}
                <div className="flex flex-col gap-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  <h4 className="font-semibold text-gray-700 flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-cyan-500"></div>Servis Formu Numarası</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Ön Ek</label>
                      <input 
                        type="text" 
                        value={settings.prefix_service || 'SRV'}
                        onChange={(e) => handleChange('prefix_service', e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase text-gray-500 mb-1">Sıradaki No</label>
                      <input 
                        type="number" 
                        value={settings.next_service_id || 1001}
                        onChange={(e) => handleChange('next_service_id', Number(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                  <div className="text-xs mt-1 text-gray-500 text-right">Örnek Sonuç: <strong className="text-gray-800">{(settings.prefix_service || 'SRV')}-{(settings.next_service_id || 1001)}</strong></div>
                </div>

              </div>
            </div>
          )}

          {activeTab === 'kullanicilar' && <UsersSettings />}

          {activeTab === 'efatura' && (
            <div className="space-y-6 animate-fade-in md:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-3">
                <div>
                  <h3 className="text-xl font-semibold text-gray-800">E-Fatura & E-Arşiv Entegrasyon Ayarları</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    Esila Efatura web servisleri ile tam entegre e-Fatura & e-Arşiv yapılandırması.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTestKolayConnection}
                  disabled={isTestingKolay}
                  className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
                >
                  <Activity size={16} />
                  {isTestingKolay ? 'Test Ediliyor...' : 'Bağlantıyı Test Et & Kontör Sorgula'}
                </button>
              </div>

              {kolayTestResult && (
                <div className={`p-4 rounded-xl border text-sm ${kolayTestResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
                  <div className="font-semibold">{kolayTestResult.success ? 'Bağlantı Doğrulandı' : 'Bağlantı Hatası'}</div>
                  <p className="mt-1">{kolayTestResult.message}</p>
                  {kolayTestResult.success && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white/80 rounded-lg p-2.5 border border-emerald-200">
                        <span className="text-gray-500 block">Kalan Kontör</span>
                        <span className="text-base font-bold text-emerald-700">{kolayTestResult.remainCredit ?? 0}</span>
                        {kolayTestResult.totalCredit !== undefined && (
                          <span className="text-gray-400 ml-1">/ {kolayTestResult.totalCredit}</span>
                        )}
                      </div>
                      <div className="bg-white/80 rounded-lg p-2.5 border border-emerald-200">
                        <span className="text-gray-500 block">Gönderici Birim (GB)</span>
                        <span className="font-medium text-gray-800 break-all">{kolayTestResult.gbAliases?.[0] || 'Bulunamadı'}</span>
                      </div>
                      <div className="bg-white/80 rounded-lg p-2.5 border border-emerald-200">
                        <span className="text-gray-500 block">Posta Kutusu (PK)</span>
                        <span className="font-medium text-gray-800 break-all">{kolayTestResult.pkAliases?.[0] || 'Bulunamadı'}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="max-w-3xl">
                {renderSalesDocumentModeCard()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Web Servis Kullanıcı Adı</label>
                  <input 
                    type="text" 
                    name="efatura_ws_username"
                    autoComplete="off"
                    value={settings.efatura_username || ''}
                    onChange={(e) => handleChange('efatura_username', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Esila Efatura Kullanıcı Adı"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Web Servis Şifresi</label>
                  <input 
                    type="password" 
                    name="efatura_ws_password"
                    autoComplete="new-password"
                    value={settings.efatura_password || ''}
                    onChange={(e) => handleChange('efatura_password', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Esila Efatura Şifresi"
                  />
                  {settings.efatura_username?.trim() && !settings.efatura_password?.trim() && (
                    <p className="mt-1 text-xs text-amber-600 font-medium">
                      Kullanıcı adı tanımlı ancak şifre boş görünüyor. Lütfen şifrenizi girip kaydedin.
                    </p>
                  )}
                </div>
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                  <div>
                    <div className="text-sm font-semibold text-gray-800">Fatura Seri Ön Ekleri (Web Servisten Otomatik)</div>
                    <p className="text-xs text-gray-500">Portalda tanımlı aktif E-Fatura ve E-Arşiv seri numaraları web servisten otomatik çekilir.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleFetchKolayPrefixes(false, true)}
                    disabled={isFetchingKolayPrefixes}
                    className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                  >
                    <RefreshCw size={14} className={isFetchingKolayPrefixes ? 'animate-spin' : ''} />
                    {isFetchingKolayPrefixes ? 'Seriler Çekiliyor...' : 'Seri Nolarını Web Servisten Çek'}
                  </button>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">E-Fatura Seri Öneki (3 Karakter)</label>
                  {fetchedEfaturaPrefixes.length > 0 ? (
                    <select
                      value={settings.prefix_efatura || fetchedEfaturaPrefixes[0]?.prefix || 'ESL'}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleChange('prefix_efatura', val);
                        const match = fetchedEfaturaPrefixes.find((p) => p.prefix === val);
                        if (match?.nextSequence) handleChange('next_efatura_id', match.nextSequence);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                    >
                      {settings.prefix_efatura && !fetchedEfaturaPrefixes.some((p) => p.prefix === settings.prefix_efatura) && (
                        <option value={settings.prefix_efatura}>{settings.prefix_efatura}</option>
                      )}
                      {fetchedEfaturaPrefixes.map((p) => (
                        <option key={p.prefix} value={p.prefix}>
                          {p.prefix}{p.active ? '' : ' (Pasif)'}{p.lastInvoiceId ? ` — Son: ${p.lastInvoiceId}` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input 
                      type="text"
                      maxLength={3}
                      value={settings.prefix_efatura || 'ESL'}
                      onChange={(e) => handleChange('prefix_efatura', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                      placeholder="ESL"
                    />
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    Web servise otomatik <span className="font-mono font-semibold text-gray-700">{((settings.prefix_efatura || 'ESL').toUpperCase().replace(/[^A-Z0-9]/g, '') + 'ESL').slice(0, 3)}{new Date().getFullYear()}</span> formatında iletilir.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">E-Arşiv Seri Öneki (3 Karakter)</label>
                  {fetchedEarsivPrefixes.length > 0 ? (
                    <select
                      value={settings.prefix_earsiv || fetchedEarsivPrefixes[0]?.prefix || 'EAR'}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleChange('prefix_earsiv', val);
                        const match = fetchedEarsivPrefixes.find((p) => p.prefix === val);
                        if (match?.nextSequence) handleChange('next_earsiv_id', match.nextSequence);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                    >
                      {settings.prefix_earsiv && !fetchedEarsivPrefixes.some((p) => p.prefix === settings.prefix_earsiv) && (
                        <option value={settings.prefix_earsiv}>{settings.prefix_earsiv}</option>
                      )}
                      {fetchedEarsivPrefixes.map((p) => (
                        <option key={p.prefix} value={p.prefix}>
                          {p.prefix}{p.active ? '' : ' (Pasif)'}{p.lastInvoiceId ? ` — Son: ${p.lastInvoiceId}` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input 
                      type="text"
                      maxLength={3}
                      value={settings.prefix_earsiv || 'EAR'}
                      onChange={(e) => handleChange('prefix_earsiv', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                      placeholder="EAR"
                    />
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    Web servise otomatik <span className="font-mono font-semibold text-gray-700">{((settings.prefix_earsiv || 'EAR').toUpperCase().replace(/[^A-Z0-9]/g, '') + 'EAR').slice(0, 3)}{new Date().getFullYear()}</span> formatında iletilir.
                  </p>
                </div>
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                  <div>
                    <div className="text-sm font-semibold text-gray-800">Gönderici Birimi (GB) & Posta Kutusu (PK) Etiketleri</div>
                    <p className="text-xs text-gray-500">Web servis bilgileriniz tanımlı olduğunda otomatik çekilir ve kaydedilir.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleFetchKolayAliases(false, true)}
                    disabled={isFetchingKolayAliases}
                    className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                  >
                    <RefreshCw size={14} className={isFetchingKolayAliases ? 'animate-spin' : ''} />
                    {isFetchingKolayAliases ? 'Web Servisten Çekiliyor...' : 'GB / PK Web Servisten Otomatik Çek'}
                  </button>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Gönderici Birim Etiketi (GB URN)</label>
                  {fetchedGbAliases.length > 1 ? (
                    <select
                      value={settings.efatura_gb_alias || ''}
                      onChange={(e) => handleChange('efatura_gb_alias', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-xs"
                    >
                      {!fetchedGbAliases.includes(settings.efatura_gb_alias || '') && settings.efatura_gb_alias && (
                        <option value={settings.efatura_gb_alias}>{settings.efatura_gb_alias}</option>
                      )}
                      {fetchedGbAliases.map((alias) => (
                        <option key={alias} value={alias}>{alias}</option>
                      ))}
                    </select>
                  ) : (
                    <input 
                      type="text"
                      value={settings.efatura_gb_alias || ''}
                      onChange={(e) => handleChange('efatura_gb_alias', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono text-xs"
                      placeholder="urn:mail:defaultgb@firma.com"
                    />
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    {fetchedGbAliases.length > 0
                      ? `Web servisten ${fetchedGbAliases.length} gönderici birimi alındı.`
                      : 'Web servisten otomatik doldurulur.'}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Posta Kutusu Etiketi (PK URN)</label>
                  {fetchedPkAliases.length > 1 ? (
                    <select
                      value={settings.efatura_pk_alias || ''}
                      onChange={(e) => handleChange('efatura_pk_alias', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-xs"
                    >
                      {!fetchedPkAliases.includes(settings.efatura_pk_alias || '') && settings.efatura_pk_alias && (
                        <option value={settings.efatura_pk_alias}>{settings.efatura_pk_alias}</option>
                      )}
                      {fetchedPkAliases.map((alias) => (
                        <option key={alias} value={alias}>{alias}</option>
                      ))}
                    </select>
                  ) : (
                    <input 
                      type="text"
                      value={settings.efatura_pk_alias || ''}
                      onChange={(e) => handleChange('efatura_pk_alias', e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono text-xs"
                      placeholder="urn:mail:defaultpk@firma.com"
                    />
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    {fetchedPkAliases.length > 0
                      ? `Web servisten ${fetchedPkAliases.length} posta kutusu alındı.`
                      : 'Web servisten otomatik doldurulur.'}
                  </p>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">API Anahtarı (Opsiyonel)</label>
                  <input 
                    type="text" 
                    value={settings.efatura_apikey || ''}
                    onChange={(e) => handleChange('efatura_apikey', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Varsa entegratör API anahtarı"
                  />
                </div>
                <div className="md:col-span-2 flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <input
                    id="efatura_auto_number"
                    type="checkbox"
                    checked={settings.efatura_auto_number !== false}
                    onChange={(e) => handleChange('efatura_auto_number', e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                  />
                  <label htmlFor="efatura_auto_number" className="text-sm text-gray-700 cursor-pointer">
                    <strong>Otomatik GİB Seri Numarası Ata</strong> — Gönderim sırasında fatura numarası seçtiğiniz seri öneki ile Esila Efatura tarafından sıralı olarak üretilir.
                  </label>
                </div>
                <div className="md:col-span-2 flex items-center gap-3 p-3 bg-indigo-50/60 rounded-lg border border-indigo-200">
                  <input
                    id="efatura_auto_queue"
                    type="checkbox"
                    checked={Boolean(settings.efatura_auto_queue)}
                    onChange={(e) => handleChange('efatura_auto_queue', e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                  />
                  <label htmlFor="efatura_auto_queue" className="text-sm text-indigo-950 cursor-pointer">
                    <strong>Taslakları Otomatik Kuyruğa Al ve Gönder</strong> — Oluşturulan e-Fatura / e-Arşiv taslakları arka planda otomatik kuyruğa alınıp Esila Efatura'ya sırayla gönderilir.
                  </label>
                </div>

                {/* E-İrsaliye Entegrasyon Ayarları */}
                <div className="md:col-span-2 pt-4 mt-2 border-t-2 border-dashed border-emerald-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-sm font-bold text-emerald-900">E-İrsaliye Seri & GB / PK Etiketleri (DespatchWS)</h4>
                      <p className="text-xs text-gray-500">
                        Aynı Esila Efatura kullanıcı bilgilerinizle E-İrsaliye gönderimi, gelen irsaliye alımı ve irsaliye yanıtı (ReceiptAdvice) yapılır.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleFetchDespatchConfig(true)}
                      disabled={isFetchingDespatchMeta}
                      className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                    >
                      <RefreshCw size={14} className={isFetchingDespatchMeta ? 'animate-spin' : ''} />
                      {isFetchingDespatchMeta ? 'E-İrsaliye Bilgileri Çekiliyor...' : 'E-İrsaliye GB/PK & Seri Çek'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">E-İrsaliye Seri Ön Eki</label>
                      {fetchedDespatchPrefixes.length > 0 ? (
                        <select
                          value={settings.prefix_eirsaliye || fetchedDespatchPrefixes[0]?.prefix || 'IRS'}
                          onChange={(e) => handleChange('prefix_eirsaliye', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                        >
                          {settings.prefix_eirsaliye && !fetchedDespatchPrefixes.some((p) => p.prefix === settings.prefix_eirsaliye) && (
                            <option value={settings.prefix_eirsaliye}>{settings.prefix_eirsaliye}</option>
                          )}
                          {fetchedDespatchPrefixes.map((p) => (
                            <option key={p.rawKey || p.prefix} value={p.prefix}>
                              {p.prefix} {p.lastDespatchId ? `(Son: ${p.lastDespatchId})` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={settings.prefix_eirsaliye || 'IRS'}
                          onChange={(e) => handleChange('prefix_eirsaliye', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                          placeholder="IRS"
                        />
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        Web servise <span className="font-mono font-semibold text-gray-700">{((settings.prefix_eirsaliye || 'IRS').toUpperCase().replace(/[^A-Z0-9]/g, '') + 'IRS').slice(0, 3)}{new Date().getFullYear()}</span> formatında iletilir.
                      </p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">İrsaliye Yanıtı Seri Ön Eki</label>
                      {fetchedReceiptPrefixes.length > 0 ? (
                        <select
                          value={settings.eirsaliye_receipt_prefix || fetchedReceiptPrefixes[0]?.prefix || 'IRY'}
                          onChange={(e) => handleChange('eirsaliye_receipt_prefix', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                        >
                          {settings.eirsaliye_receipt_prefix && !fetchedReceiptPrefixes.some((p) => p.prefix === settings.eirsaliye_receipt_prefix) && (
                            <option value={settings.eirsaliye_receipt_prefix}>{settings.eirsaliye_receipt_prefix}</option>
                          )}
                          {fetchedReceiptPrefixes.map((p) => (
                            <option key={p.rawKey || p.prefix} value={p.prefix}>{p.prefix}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={settings.eirsaliye_receipt_prefix || 'IRY'}
                          onChange={(e) => handleChange('eirsaliye_receipt_prefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                          placeholder="IRY"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">E-İrsaliye Gönderici Birim (GB URN)</label>
                      {fetchedDespatchGbAliases.length > 1 ? (
                        <select
                          value={settings.eirsaliye_gb_alias || ''}
                          onChange={(e) => handleChange('eirsaliye_gb_alias', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-xs"
                        >
                          {!fetchedDespatchGbAliases.includes(settings.eirsaliye_gb_alias || '') && settings.eirsaliye_gb_alias && (
                            <option value={settings.eirsaliye_gb_alias}>{settings.eirsaliye_gb_alias}</option>
                          )}
                          {fetchedDespatchGbAliases.map((a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={settings.eirsaliye_gb_alias || ''}
                          onChange={(e) => handleChange('eirsaliye_gb_alias', e.target.value)}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono text-xs"
                          placeholder="urn:mail:defaultgb@firma.com"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">E-İrsaliye Posta Kutusu (PK URN)</label>
                      {fetchedDespatchPkAliases.length > 1 ? (
                        <select
                          value={settings.eirsaliye_pk_alias || ''}
                          onChange={(e) => handleChange('eirsaliye_pk_alias', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-xs"
                        >
                          {!fetchedDespatchPkAliases.includes(settings.eirsaliye_pk_alias || '') && settings.eirsaliye_pk_alias && (
                            <option value={settings.eirsaliye_pk_alias}>{settings.eirsaliye_pk_alias}</option>
                          )}
                          {fetchedDespatchPkAliases.map((a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={settings.eirsaliye_pk_alias || ''}
                          onChange={(e) => handleChange('eirsaliye_pk_alias', e.target.value)}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono text-xs"
                          placeholder="urn:mail:defaultpk@firma.com"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* E-Müstahsil Makbuzu (e-MM) Seri Ayarları */}
                <div className="pt-4 border-t border-gray-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-gray-800">E-Müstahsil Makbuzu (e-MM) Seri Ayarları</h4>
                      <p className="text-xs text-gray-500">
                        Esila / KolayEntegrasyon EArchiveVoucherWS üzerinden tanımlı e-MM seri ön ekleri ve son belge numaralarını otomatik çeker.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleFetchMmPrefixes(true)}
                      disabled={isFetchingMmPrefixes}
                      className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                    >
                      <RefreshCw size={14} className={isFetchingMmPrefixes ? 'animate-spin' : ''} />
                      {isFetchingMmPrefixes ? 'E-MM Serileri Çekiliyor...' : 'E-Müstahsil Seri No Çek'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">E-Müstahsil Seri Ön Eki</label>
                      {fetchedMmPrefixes.length > 0 ? (
                        <select
                          value={settings.prefix_emustahsil || fetchedMmPrefixes[0]?.prefix || 'EMM'}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleChange('prefix_emustahsil', val);
                            const matched = fetchedMmPrefixes.find((p) => p.prefix === val);
                            if (matched?.nextSequence) {
                              handleChange('next_emustahsil_id', matched.nextSequence);
                            }
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white font-mono text-sm uppercase"
                        >
                          {settings.prefix_emustahsil && !fetchedMmPrefixes.some((p) => p.prefix === settings.prefix_emustahsil) && (
                            <option value={settings.prefix_emustahsil}>{settings.prefix_emustahsil}</option>
                          )}
                          {fetchedMmPrefixes.map((p) => (
                            <option key={p.rawKey || p.prefix} value={p.prefix}>
                              {p.prefix} {p.lastDocumentId ? `(Son: ${p.lastDocumentId})` : p.nextSequence ? `(Sıra: #${p.nextSequence})` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={settings.prefix_emustahsil || 'EMM'}
                          onChange={(e) => handleChange('prefix_emustahsil', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 uppercase font-mono"
                          placeholder="EMM"
                        />
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        Web servise <span className="font-mono font-semibold text-gray-700">{((settings.prefix_emustahsil || 'EMM').toUpperCase().replace(/[^A-Z0-9]/g, '') + 'EMM').slice(0, 3)}{new Date().getFullYear()}</span> formatında iletilir.
                      </p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Sıradaki E-MM Belge Sıra No</label>
                      <input
                        type="number"
                        min={1}
                        value={settings.next_emustahsil_id || 1}
                        onChange={(e) => handleChange('next_emustahsil_id', Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'yedekleme' && (
            <div className="space-y-6 animate-fade-in md:p-8">
              <h3 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">Veri Yedekleme ve Kurtarma</h3>
              
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 shadow-sm text-amber-800 mb-6">
                <div className="font-semibold mb-2 flex items-center gap-2"><Activity size={18} /> Canlı Ortam Uyarısı!</div>
                <p className="text-sm">
                  <strong>Eğer sistemi aktif ticari bir şekilde canlı ortamda kullanacaksanız mutlaka harici bir MySQL/PostgreSQL veritabanına ihtiyacınız vardır</strong> (Örn. uzak bir hosting firmasındaki MySQL sunucunuz, Supabase veya Google Cloud SQL). Yerel (local) veritabanı yedeği silinebilir, dışa aktarırken eksik olabilir.
                </p>
              </div>

              <p className="text-sm text-gray-600 mb-6">Uygulama çökmelerinde veya veri kayıplarında kullanılmak üzere sisteminizin yedeğini alabilir veya mevcut yedeğinizi geri yükleyebilirsiniz.</p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl">
                <div className="border rounded-xl p-6 bg-blue-50/50">
                  <div className="flex items-center gap-3 mb-4 text-blue-800">
                    <Database size={24} />
                    <h4 className="font-semibold text-lg">Yedek Al</h4>
                  </div>
                  <p className="text-sm text-gray-600 mb-6">Sistemdeki tüm müşteriler, ürünler, faturalar, teklifler ve kasa hareketlerini JSON formatında bilgisayarınıza indirir.</p>
                  <button 
                    onClick={handleExportBackup}
                    className="w-full justify-center bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
                  >
                    <Download size={18} />
                    <span>Tüm Veriyi İndir (.json)</span>
                  </button>
                </div>

                <div className="border rounded-xl p-6 bg-rose-50/50">
                  <div className="flex items-center gap-3 mb-4 text-rose-800">
                    <Upload size={24} />
                    <h4 className="font-semibold text-lg">Manuel Veri Kurtar</h4>
                  </div>
                  <p className="text-sm text-gray-600 mb-6">Daha önce indirdiğiniz yedek dosyasını yükleyerek sistemi o anki duruma geri döndürebilirsiniz. <strong className="text-red-600">Bu işlem geri alınamaz!</strong></p>
                  
                  <input 
                    type="file" 
                    accept=".json" 
                    className="hidden" 
                    id="import-backup" 
                    onChange={handleImportBackup} 
                  />
                  <label 
                    htmlFor="import-backup"
                    className="w-full justify-center bg-rose-600 hover:bg-rose-700 cursor-pointer text-white px-6 py-3 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
                  >
                    <Upload size={18} />
                    <span>Yedekten Geri Yükle</span>
                  </label>
                </div>

                <div className="border rounded-xl p-6 bg-amber-50/50">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3 text-amber-800">
                      <Clock size={24} />
                      <h4 className="font-semibold text-lg">Sunucu Yedekleri</h4>
                    </div>
                    <button
                      onClick={handleTakeServerBackup}
                      className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                    >
                      Şimdi Yedek Al
                    </button>
                  </div>
                  <p className="text-sm text-gray-600 mb-6">Sistem tarafından otomatik alınan VKN tabanlı yedekleri listeleyin ve tek tıkla geri dönün. Veya manuel olarak sunucuya yedek alabilirsiniz. <strong className="text-red-600">Bu işlem geri alınamaz!</strong></p>
                  
                  {serverBackups.length === 0 ? (
                    <div className="text-sm text-gray-500 italic p-3 bg-white/50 rounded-lg text-center">Sunucuda henüz otomatik yedek bulunmuyor.</div>
                  ) : (
                    <div className="space-y-3">
                      {serverBackups.map((bkp, i) => (
                        <div key={i} className="flex items-center justify-between bg-white px-4 py-3 rounded-lg shadow-sm border border-amber-100">
                          <span className="text-sm font-medium text-gray-700">{bkp.replace('.json', '').replace('backup_', '')}</span>
                          <button 
                            disabled={isRestoring}
                            onClick={() => handleRestoreServerBackup(bkp)}
                            className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 px-3 py-1.5 rounded-md font-medium transition-colors disabled:opacity-50"
                          >
                            Yükle
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          
          {activeTab === 'kilavuz' && (
            <div className="space-y-6 animate-fade-in">
              <UserManual />
            </div>
          )}

          {activeTab === 'sistem' && (
            <div className="space-y-6 animate-fade-in">
              <SystemStatus />
            </div>
          )}

          {!['yazici', 'kilavuz', 'sistem', 'kullanicilar', 'paytr'].includes(activeTab) && (
            <div className="pt-6 mt-6 border-t flex items-center justify-between gap-3">
              {!canEditSettings ? (
                <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                  Salt okunur görünüm — Ayarları kaydetmek için düzenleme yetkisi gerekir.
                </span>
              ) : (
                <span />
              )}
              <button
                onClick={handleSave}
                disabled={isSavingSettings || !canEditSettings}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-6 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
              >
                <Save size={18} />
                <span>{isSavingSettings ? 'Kaydediliyor...' : 'Ayarları Kaydet'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bilgi Fişi / E-Arşiv Belge Tercihi Onay Modalı */}
      {pendingDocumentMode && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div className={`px-6 py-4 border-b flex items-center justify-between ${
              pendingDocumentMode === 'earsiv' ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center gap-2.5">
                {pendingDocumentMode === 'earsiv' ? (
                  <FileText size={20} className="text-emerald-600" />
                ) : (
                  <Receipt size={20} className="text-slate-700" />
                )}
                <h3 className="text-base font-bold text-gray-900">
                  {pendingDocumentMode === 'earsiv'
                    ? 'Otomatik E-Arşiv Fatura Onayı'
                    : 'Bilgi Fişi Moduna Geçiş Onayı'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingDocumentMode(null);
                  setConfirmEArsivChecked(false);
                }}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-white/70"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-gray-700">
              {pendingDocumentMode === 'earsiv' ? (
                <>
                  <p className="leading-relaxed">
                    <strong>Hızlı Satış</strong> ve <strong>Siparişler</strong> ekranlarında işlem tamamlandığında bilgi fişi yerine <strong>Esila Efatura entegrasyonu üzerinden doğrudan GİB E-Arşiv Fatura</strong> kesilecektir.
                  </p>
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={14} className="text-amber-600" />
                      Önemli Bilgilendirme
                    </div>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>Her tamamlanan hızlı satış ve sipariş otomatik olarak resmi E-Arşiv Fatura olarak gönderilir.</li>
                      <li>İşlem başına Esila Efatura kontörünüz kullanılır ve belge E-Fatura listesine kaydedilir.</li>
                      <li>VKN/TCKN bilgisi girilmemiş perakende müşterilerde GİB standardı gereği 11111111111 kullanılır.</li>
                    </ul>
                  </div>

                  {!hasEfaturaCreds && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                      <span>
                        Uyarı: Esila Efatura kullanıcı adı veya şifresi boş görünüyor. Onayladıktan sonra <strong>E-Fatura</strong> sekmesinden giriş bilgilerinizi kaydedin, aksi halde fatura gönderimi hata verecektir.
                      </span>
                    </div>
                  )}

                  <label className="flex items-start gap-2.5 p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmEArsivChecked}
                      onChange={(e) => setConfirmEArsivChecked(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-medium text-emerald-950">
                      Hızlı Satış ve Siparişlerde bilgi fişi yerine Esila Efatura entegrasyonundan direkt E-Arşiv Fatura kesilmesini onaylıyorum.
                    </span>
                  </label>
                </>
              ) : (
                <p className="leading-relaxed">
                  <strong>Hızlı Satış</strong> ve <strong>Siparişler</strong> ekranlarında otomatik E-Arşiv Fatura kesimi kapatılacak ve yeniden <strong>Bilgi Fişi (80mm Termal)</strong> yazdırılacaktır. Onaylıyor musunuz?
                </p>
              )}
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setPendingDocumentMode(null);
                  setConfirmEArsivChecked(false);
                }}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDocumentModeChange}
                disabled={pendingDocumentMode === 'earsiv' && !confirmEArsivChecked}
                className={`px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  pendingDocumentMode === 'earsiv'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-slate-800 hover:bg-slate-900'
                }`}
              >
                {pendingDocumentMode === 'earsiv'
                  ? 'Onayla ve E-Arşiv Moduna Geç'
                  : 'Onayla ve Bilgi Fişine Geç'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
