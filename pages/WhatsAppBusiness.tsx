import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageCircle,
  Send,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Inbox,
  Users,
  Handshake,
  FileBadge,
  Wrench,
  UserCheck,
  Settings as SettingsIcon,
  FileText,
  Search,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
  Loader2,
  Reply,
  AlertCircle
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../lib/store';
import { copyToClipboard } from '../lib/utils';
import {
  whatsappApi,
  WhatsAppClientConfig,
  WhatsAppMessageLog,
  WhatsAppModule,
  MetaApprovedTemplate,
  formatPhoneDisplay,
  normalizePhoneClient,
  buildCariWhatsAppMessage,
  buildMutabakatWhatsAppMessage,
  buildTeklifWhatsAppMessage,
  buildArizaWhatsAppMessage,
  buildPersonelWhatsAppMessage
} from '../lib/whatsapp';
import { WhatsAppSendModal } from '../components/WhatsAppSendModal';

const MODULE_META: Record<
  WhatsAppModule,
  { label: string; icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  cari: { label: 'Cari', icon: Users },
  mutabakat: { label: 'Mutabakat', icon: Handshake },
  teklif: { label: 'Teklif', icon: FileBadge },
  ariza: { label: 'Arıza / Servis', icon: Wrench },
  personel: { label: 'Personel', icon: UserCheck },
  genel: { label: 'Genel', icon: MessageCircle }
};

export const WhatsAppSettingsPanel: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    verifiedName?: string;
    displayPhone?: string;
    qualityRating?: string;
  } | null>(null);

  const [form, setForm] = useState({
    enabled: false,
    phoneNumberId: '',
    businessAccountId: '',
    displayPhone: '',
    businessName: '',
    accessToken: '',
    hasAccessToken: false,
    accessTokenMasked: '',
    verifyToken: '',
    appSecret: '',
    hasAppSecret: false,
    appSecretMasked: '',
    apiVersion: 'v21.0',
    defaultCountryCode: '90',
    autoSendMutabakat: false,
    autoSendTeklif: false,
    autoSendAriza: false,
    autoSendCari: false,
    autoSendPersonel: false
  });

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await whatsappApi.getConfig();
      if (res.success && res.config) {
        const c = res.config;
        setWebhookUrl(res.webhookUrl || `${window.location.origin}/api/whatsapp/webhook`);
        setForm({
          enabled: c.enabled,
          phoneNumberId: c.phoneNumberId || '',
          businessAccountId: c.businessAccountId || '',
          displayPhone: c.displayPhone || '',
          businessName: c.businessName || '',
          accessToken: '',
          hasAccessToken: c.hasAccessToken,
          accessTokenMasked: c.accessTokenMasked || '',
          verifyToken: c.verifyToken || '',
          appSecret: '',
          hasAppSecret: c.hasAppSecret,
          appSecretMasked: c.appSecretMasked || '',
          apiVersion: c.apiVersion || 'v21.0',
          defaultCountryCode: c.defaultCountryCode || '90',
          autoSendMutabakat: c.autoSendMutabakat,
          autoSendTeklif: c.autoSendTeklif,
          autoSendAriza: c.autoSendAriza,
          autoSendCari: c.autoSendCari,
          autoSendPersonel: c.autoSendPersonel
        });
      }
    } catch {
      toast.error('WhatsApp Business ayarları yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await whatsappApi.saveConfig({
        enabled: form.enabled,
        phoneNumberId: form.phoneNumberId,
        businessAccountId: form.businessAccountId,
        displayPhone: form.displayPhone,
        businessName: form.businessName,
        accessToken: form.accessToken || undefined,
        verifyToken: form.verifyToken,
        appSecret: form.appSecret || undefined,
        apiVersion: form.apiVersion,
        defaultCountryCode: form.defaultCountryCode,
        autoSendMutabakat: form.autoSendMutabakat,
        autoSendTeklif: form.autoSendTeklif,
        autoSendAriza: form.autoSendAriza,
        autoSendCari: form.autoSendCari,
        autoSendPersonel: form.autoSendPersonel
      });
      if (res.success && res.config) {
        toast.success('WhatsApp Business ayarları kaydedildi.');
        setForm((prev) => ({
          ...prev,
          accessToken: '',
          appSecret: '',
          hasAccessToken: res.config!.hasAccessToken,
          accessTokenMasked: res.config!.accessTokenMasked,
          hasAppSecret: res.config!.hasAppSecret,
          appSecretMasked: res.config!.appSecretMasked
        }));
        onSaved?.();
      } else {
        toast.error(res.error || 'Ayarlar kaydedilemedi.');
      }
    } catch {
      toast.error('Kaydetme sırasında hata oluştu.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await whatsappApi.testConnection({
        phoneNumberId: form.phoneNumberId,
        accessToken: form.accessToken || undefined,
        apiVersion: form.apiVersion
      });
      if (res.success) {
        setTestResult({
          success: true,
          message: 'Meta WhatsApp Business Cloud API bağlantısı doğrulandı.',
          verifiedName: res.verifiedName,
          displayPhone: res.displayPhone,
          qualityRating: res.qualityRating
        });
        if (res.verifiedName || res.displayPhone) {
          setForm((prev) => ({
            ...prev,
            businessName: res.verifiedName || prev.businessName,
            displayPhone: res.displayPhone || prev.displayPhone
          }));
        }
        toast.success(`Bağlantı başarılı: ${res.verifiedName || res.displayPhone || 'WhatsApp Business'}`);
      } else {
        setTestResult({
          success: false,
          message: res.error || 'Bağlantı doğrulanamadı.'
        });
        toast.error(res.error || 'Bağlantı testi başarısız.');
      }
    } catch (err: any) {
      setTestResult({ success: false, message: err?.message || 'Sunucuya ulaşılamadı.' });
      toast.error('Test sırasında hata oluştu.');
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center text-slate-500 gap-2 text-sm">
        <Loader2 size={18} className="animate-spin text-emerald-600" />
        <span>WhatsApp Business ayarları yükleniyor...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Enable Switch + Status */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <MessageCircle size={20} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Meta WhatsApp Business Cloud API</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Cari, Mutabakat, Teklif, Arıza ve Personel modüllerinden doğrudan resmi WhatsApp Business hattınızla iletim yapın.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
          />
          <span className="text-sm font-semibold text-slate-800">
            {form.enabled ? 'Entegrasyon Aktif' : 'Entegrasyon Pasif'}
          </span>
        </label>
      </div>

      {/* Credentials Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 sm:p-5 rounded-xl border border-slate-200 bg-white">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Phone Number ID (Telefon Numarası Kimliği) <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.phoneNumberId}
            onChange={(e) => setForm((p) => ({ ...p, phoneNumberId: e.target.value }))}
            placeholder="Örn: 384920194827162"
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Meta for Developers &gt; WhatsApp &gt; API Setup sayfasındaki Phone Number ID.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            WhatsApp Business Account ID (WABA ID)
          </label>
          <input
            type="text"
            value={form.businessAccountId}
            onChange={(e) => setForm((p) => ({ ...p, businessAccountId: e.target.value }))}
            placeholder="Örn: 109482736451829"
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Meta onaylı şablonları otomatik çekmek için gereklidir.
          </p>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Kalıcı Erişim Anahtarı (Permanent Access Token) <span className="text-red-500">*</span>
          </label>
          <input
            type="password"
            value={form.accessToken}
            onChange={(e) => setForm((p) => ({ ...p, accessToken: e.target.value }))}
            placeholder={
              form.hasAccessToken
                ? `Kayıtlı anahtar: ${form.accessTokenMasked} (Değiştirmek için yenisini girin)`
                : 'EAAGm0PX4ZCps...'
            }
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Anahtar yalnızca sunucu tarafında saklanır ve tarayıcıya açık metin olarak dönmez.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">İşletme Görünen Adı</label>
          <input
            type="text"
            value={form.businessName}
            onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
            placeholder="Test edildiğinde otomatik dolar"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">İşletme Telefon Numarası</label>
          <input
            type="text"
            value={form.displayPhone}
            onChange={(e) => setForm((p) => ({ ...p, displayPhone: e.target.value }))}
            placeholder="+90 5XX XXX XX XX"
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Graph API Sürümü</label>
          <select
            value={form.apiVersion}
            onChange={(e) => setForm((p) => ({ ...p, apiVersion: e.target.value }))}
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
          >
            <option value="v21.0">v21.0 (Önerilen)</option>
            <option value="v20.0">v20.0</option>
            <option value="v19.0">v19.0</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Varsayılan Ülke Kodu</label>
          <input
            type="text"
            value={form.defaultCountryCode}
            onChange={(e) => setForm((p) => ({ ...p, defaultCountryCode: e.target.value.replace(/\D/g, '') }))}
            placeholder="90"
            className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Webhook Config */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-emerald-600" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">Webhook & Canlı Okundu Bilgisi / Gelen Yanıtlar</h4>
            <p className="text-xs text-slate-500">
              İletildi / okundu durumlarını ve müşteri yanıtlarını canlı almak için aşağıdaki bilgileri Meta Webhook paneline tanımlayın.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Callback URL (Webhook Adresi)</label>
            <div className="flex gap-2">
              <input
                readOnly
                type="text"
                value={webhookUrl}
                className="flex-1 px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-700"
              />
              <button
                type="button"
                onClick={() => {
                  copyToClipboard(webhookUrl);
                  setCopiedWebhook(true);
                  setTimeout(() => setCopiedWebhook(false), 1800);
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedWebhook ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedWebhook ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Verify Token (Doğrulama Anahtarı)</label>
            <input
              type="text"
              value={form.verifyToken}
              onChange={(e) => setForm((p) => ({ ...p, verifyToken: e.target.value }))}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Meta App Secret (HMAC İmza Doğrulama)
            </label>
            <input
              type="password"
              value={form.appSecret}
              onChange={(e) => setForm((p) => ({ ...p, appSecret: e.target.value }))}
              placeholder={
                form.hasAppSecret
                  ? `Kayıtlı: ${form.appSecretMasked} (Değiştirmek için girin)`
                  : 'Opsiyonel · Webhook güvenliği için önerilir'
              }
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* Auto-send toggles */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-3">
        <h4 className="text-sm font-bold text-slate-900">Modül Bazlı Otomatik Gönderim Tercihleri</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { key: 'autoSendCari' as const, label: 'Cari İşlemleri', desc: 'Bakiye / tahsilat bildirimleri' },
            { key: 'autoSendMutabakat' as const, label: 'Mutabakatlar', desc: 'Yeni mutabakatlarda otomatik seçili' },
            { key: 'autoSendTeklif' as const, label: 'Teklifler', desc: 'Teklif gönderimlerinde hızlı iletim' },
            { key: 'autoSendAriza' as const, label: 'Arıza & Servis', desc: 'Durum değişikliklerinde bildirim' },
            { key: 'autoSendPersonel' as const, label: 'Personel', desc: 'Bordro, izin ve görev duyuruları' }
          ].map((item) => (
            <label
              key={item.key}
              className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-colors ${
                form[item.key] ? 'border-emerald-500 bg-emerald-50/40' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={form[item.key]}
                onChange={(e) => setForm((p) => ({ ...p, [item.key]: e.target.checked }))}
                className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                <div className="text-[11px] text-slate-500">{item.desc}</div>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Test Output */}
      {testResult && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 ${
            testResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {testResult.success ? (
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="font-semibold">{testResult.message}</div>
            {testResult.success && (
              <div className="text-emerald-800">
                {[
                  testResult.verifiedName && `Doğrulanmış Ad: ${testResult.verifiedName}`,
                  testResult.displayPhone && `Hat: ${testResult.displayPhone}`,
                  testResult.qualityRating && `Kalite Puanı: ${testResult.qualityRating}`
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors disabled:opacity-60"
        >
          {testing ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
          <span>Bağlantıyı Test Et</span>
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors shadow-sm disabled:opacity-60"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          <span>WhatsApp Ayarlarını Kaydet</span>
        </button>
      </div>
    </form>
  );
};

export const WhatsAppBusiness: React.FC = () => {
  const store = useAppStore();
  const [activeTab, setActiveTab] = useState<'messages' | 'bulk' | 'templates' | 'settings'>('messages');
  const [config, setConfig] = useState<WhatsAppClientConfig | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessageLog[]>([]);
  const [stats, setStats] = useState({ total: 0, sent: 0, delivered: 0, read: 0, failed: 0, inbound: 0 });
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [directionFilter, setDirectionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick / Bulk Compose State
  const [bulkModule, setBulkModule] = useState<'cari' | 'mutabakat' | 'teklif' | 'ariza' | 'personel'>('cari');
  const [bulkSearch, setBulkSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customBulkText, setCustomBulkText] = useState('');
  const [reconciliationsList, setReconciliationsList] = useState<any[]>([]);
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [quickReplyTarget, setQuickReplyTarget] = useState<{
    name: string;
    phone: string;
    module: WhatsAppModule;
    initialMessage: string;
  } | null>(null);

  // Templates State
  const [moduleTemplates, setModuleTemplates] = useState({
    cari: '',
    mutabakat: '',
    teklif: '',
    ariza: '',
    personel: ''
  });
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [metaTemplates, setMetaTemplates] = useState<MetaApprovedTemplate[]>([]);
  const [loadingMetaTemplates, setLoadingMetaTemplates] = useState(false);

  const loadConfig = async () => {
    try {
      const res = await whatsappApi.getConfig();
      if (res.success && res.config) {
        setConfig(res.config);
        setModuleTemplates(res.config.templates);
      }
    } catch {
      // ignore
    }
  };

  const loadMessages = async () => {
    setLoadingMessages(true);
    try {
      const res = await whatsappApi.getMessages({
        module: moduleFilter,
        direction: directionFilter,
        search: searchQuery,
        limit: 200
      });
      if (res.success) {
        setMessages(res.messages);
        setStats(res.stats);
      }
    } catch {
      toast.error('Mesaj geçmişi yüklenemedi.');
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    loadConfig();
    fetch('/api/reconciliations', {
      headers: {
        'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111'
      }
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setReconciliationsList(data);
        } else if (Array.isArray(data?.reconciliations)) {
          setReconciliationsList(data.reconciliations);
        }
      })
      .catch(() => {
        // ignore reconciliation fetch error
      });
  }, []);

  useEffect(() => {
    loadMessages();
  }, [moduleFilter, directionFilter]);

  // Build recipient pool from live store data per selected module
  const bulkPool = useMemo(() => {
    const companyName = store.settings?.companyName || 'Esila Ticari';
    const q = bulkSearch.trim().toLowerCase();

    if (bulkModule === 'cari') {
      return (store.customers || [])
        .map((c) => ({
          id: c.id,
          name: c.companyName || c.name,
          subtitle: `Bakiye: ₺${Math.abs(Number(c.balance) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} (${
            (c.balance || 0) >= 0 ? 'Borç' : 'Alacak'
          })`,
          phone: c.phone || '',
          autoMessage: buildCariWhatsAppMessage({
            customerName: c.companyName || c.name,
            balance: Number(c.balance) || 0,
            companyName
          })
        }))
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
    }

    if (bulkModule === 'mutabakat') {
      return (reconciliationsList || [])
        .map((r) => {
          const customer = store.customers.find((c) => c.id === r.customerId);
          const periodLabel = r.date ? new Date(r.date).toLocaleDateString('tr-TR') : '-';
          return {
            id: r.id,
            name: r.customerName,
            subtitle: `${periodLabel} · ₺${Math.abs(Number(r.balance) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} (${r.balanceType || 'Borç'}) · ${r.status}`,
            phone: customer?.phone || '',
            autoMessage: buildMutabakatWhatsAppMessage({
              customerName: r.customerName,
              period: periodLabel,
              amount: Number(r.balance) || 0,
              type: r.balanceType || 'Borç',
              reconciliationId: r.id,
              companyName
            })
          };
        })
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
    }

    if (bulkModule === 'teklif') {
      return (store.proposals || [])
        .map((p) => {
          const customer = store.customers.find((c) => c.id === p.customerId);
          return {
            id: p.id,
            name: p.customerName,
            subtitle: `#${p.id} · ₺${Number(p.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} · ${p.status}`,
            phone: customer?.phone || '',
            autoMessage: buildTeklifWhatsAppMessage({
              customerName: p.customerName,
              proposalId: p.id,
              totalAmount: Number(p.total) || 0,
              validUntil: p.validUntil,
              itemCount: p.items?.length,
              companyName
            })
          };
        })
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
    }

    if (bulkModule === 'ariza') {
      return (store.serviceTickets || [])
        .map((t) => {
          const customer = store.customers.find((c) => c.id === t.customerId);
          return {
            id: t.id,
            name: t.customerName,
            subtitle: `${t.deviceType} · ${t.status}`,
            phone: customer?.phone || '',
            autoMessage: buildArizaWhatsAppMessage({
              customerName: t.customerName,
              ticketId: t.id,
              deviceType: t.deviceType,
              status: t.status,
              cost: t.totalCost,
              notes: t.resolutionNotes,
              companyName
            })
          };
        })
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
    }

    return (store.personnel || [])
      .map((p) => {
        const fullName = `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Personel';
        return {
          id: p.id,
          name: fullName,
          subtitle: `${p.position || p.department || 'Personel'} · ${p.employmentStatus || 'Aktif'}`,
          phone: p.phone || '',
          autoMessage: buildPersonelWhatsAppMessage({
            personnelName: fullName,
            role: p.position,
            salary: p.salary,
            companyName
          })
        };
      })
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.phone.includes(q));
  }, [bulkModule, bulkSearch, store.customers, reconciliationsList, store.proposals, store.serviceTickets, store.personnel, store.settings]);

  const selectedBulkRecipients = useMemo(() => {
    const idSet = new Set(selectedIds);
    return bulkPool
      .filter((item) => idSet.has(item.id) && normalizePhoneClient(item.phone))
      .map((item) => ({
        entityId: item.id,
        recipientName: item.name,
        phone: item.phone,
        message: customBulkText.trim()
          ? customBulkText.replace(/\{AD\}/g, item.name).replace(/\{FIRMA\}/g, store.settings?.companyName || '')
          : item.autoMessage
      }));
  }, [bulkPool, selectedIds, customBulkText, store.settings?.companyName]);

  const handleSaveTemplates = async () => {
    setSavingTemplates(true);
    try {
      const res = await whatsappApi.saveConfig({ templates: moduleTemplates });
      if (res.success) {
        toast.success('Modül şablonları kaydedildi.');
        loadConfig();
      } else {
        toast.error(res.error || 'Şablonlar kaydedilemedi.');
      }
    } catch {
      toast.error('Şablonlar kaydedilirken hata oluştu.');
    } finally {
      setSavingTemplates(false);
    }
  };

  const handleSyncMetaTemplates = async () => {
    setLoadingMetaTemplates(true);
    try {
      const res = await whatsappApi.getMetaTemplates();
      if (res.success) {
        setMetaTemplates(res.templates);
        toast.success(`${res.templates.length} Meta şablonu senkronize edildi.`);
      } else {
        toast.error(res.error || 'Meta şablonları alınamadı.');
      }
    } catch {
      toast.error('Meta şablonları alınırken hata oluştu.');
    } finally {
      setLoadingMetaTemplates(false);
    }
  };

  const renderStatus = (msg: WhatsAppMessageLog) => {
    if (msg.direction === 'inbound') {
      return <span className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1"><Inbox size={13} /> Gelen Yanıt</span>;
    }
    switch (msg.status) {
      case 'read':
        return <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 size={13} /> Okundu</span>;
      case 'delivered':
        return <span className="text-xs font-semibold text-emerald-600 inline-flex items-center gap-1"><Check size={13} /> İletildi</span>;
      case 'sent':
        return <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1"><Clock size={13} /> Gönderildi</span>;
      case 'failed':
        return <span className="text-xs font-semibold text-red-600 inline-flex items-center gap-1"><XCircle size={13} /> Başarısız</span>;
      default:
        return <span className="text-xs text-slate-500">Kuyrukta</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500">
            İletişim & Otomasyon · {config?.isConfigured ? `${config.businessName || 'WhatsApp Business'} (${config.displayPhone || config.phoneNumberId})` : 'API Kurulumu Bekliyor'}
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-0.5">WhatsApp Business Merkezi</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setQuickReplyTarget({ name: '', phone: '', module: 'genel', initialMessage: '' });
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors shadow-sm whitespace-nowrap"
          >
            <Send size={16} />
            <span>Yeni Mesaj Gönder</span>
          </button>
          <button
            onClick={loadMessages}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <RefreshCw size={15} className={loadingMessages ? 'animate-spin' : ''} />
            <span>Yenile</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Toplam İleti', value: stats.total, color: 'text-slate-900' },
          { label: 'Gönderildi', value: stats.sent, color: 'text-slate-700' },
          { label: 'İletildi', value: stats.delivered, color: 'text-emerald-600' },
          { label: 'Okundu', value: stats.read, color: 'text-emerald-700' },
          { label: 'Gelen Yanıt', value: stats.inbound, color: 'text-blue-700' },
          { label: 'Hatalı', value: stats.failed, color: 'text-red-600' }
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className={`text-xl font-bold tabular-nums mt-1 ${kpi.color}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl gap-1 w-fit">
        {[
          { id: 'messages', label: 'İletim Geçmişi & Gelenler', icon: Inbox },
          { id: 'bulk', label: 'Modül Bazlı Toplu Gönderim', icon: Send },
          { id: 'templates', label: 'Şablonlar', icon: FileText },
          { id: 'settings', label: 'Cloud API & Webhook Ayarları', icon: SettingsIcon }
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                active ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon size={15} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MESSAGES LOG & INBOX */}
      {activeTab === 'messages' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3 justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadMessages()}
                  placeholder="Alıcı, telefon veya mesaj ara..."
                  className="pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 w-60"
                />
              </div>

              <select
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Tüm Modüller</option>
                <option value="cari">Cariler</option>
                <option value="mutabakat">Mutabakat</option>
                <option value="teklif">Teklifler</option>
                <option value="ariza">Arızalar</option>
                <option value="personel">Personel</option>
                <option value="genel">Genel</option>
              </select>

              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Giden & Gelen</option>
                <option value="outbound">Sadece Giden</option>
                <option value="inbound">Sadece Gelen</option>
              </select>
            </div>

            <button
              onClick={loadMessages}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
            >
              Filtrele
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Tarih</th>
                  <th className="px-4 py-3">Modül</th>
                  <th className="px-4 py-3">Alıcı / Gönderen</th>
                  <th className="px-4 py-3">Mesaj Özeti</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loadingMessages ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      Yükleniyor...
                    </td>
                  </tr>
                ) : messages.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                      <MessageCircle size={32} className="mx-auto text-slate-300 mb-2" />
                      <div className="font-medium text-slate-700">Henüz WhatsApp Business iletim kaydı yok</div>
                      <p className="text-xs text-slate-500 mt-1">
                        Cari, Mutabakat, Teklif, Arıza veya Personel modüllerinden gönderilen mesajlar burada canlı takip edilir.
                      </p>
                    </td>
                  </tr>
                ) : (
                  messages.map((msg) => {
                    const ModInfo = MODULE_META[msg.module] || MODULE_META.genel;
                    return (
                      <tr key={msg.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(msg.createdAt).toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {ModInfo.label}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 text-xs">{msg.recipientName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{formatPhoneDisplay(msg.phone)}</div>
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          <div className="text-xs text-slate-700 line-clamp-2 whitespace-pre-wrap">{msg.body}</div>
                          {msg.errorMessage && (
                            <div className="text-[11px] text-red-600 mt-1">{msg.errorMessage}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{renderStatus(msg)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() =>
                              setQuickReplyTarget({
                                name: msg.recipientName,
                                phone: msg.phone,
                                module: msg.module,
                                initialMessage: ''
                              })
                            }
                            className="px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 rounded-lg inline-flex items-center gap-1"
                          >
                            <Reply size={13} />
                            <span>Yanıtla</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MODULE BULK SENDER */}
      {activeTab === 'bulk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(['cari', 'mutabakat', 'teklif', 'ariza', 'personel'] as const).map((m) => {
                  const Icon = MODULE_META[m].icon;
                  const active = bulkModule === m;
                  return (
                    <button
                      key={m}
                      onClick={() => {
                        setBulkModule(m);
                        setSelectedIds([]);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Icon size={14} />
                      <span>{MODULE_META[m].label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Kayıt veya telefon ara..."
                  className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      bulkPool.filter((r) => normalizePhoneClient(r.phone)).map((r) => r.id)
                    )
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                >
                  Telefonlu Tümünü Seç
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Temizle
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[430px] overflow-y-auto">
              {bulkPool.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">Bu modülde listelenecek kayıt bulunamadı.</div>
              ) : (
                bulkPool.map((row) => {
                  const hasPhone = Boolean(normalizePhoneClient(row.phone));
                  const checked = selectedIds.includes(row.id);
                  return (
                    <label
                      key={row.id}
                      className={`flex items-center justify-between gap-3 px-4 py-3 ${
                        hasPhone ? 'hover:bg-slate-50 cursor-pointer' : 'opacity-50 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!hasPhone}
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((prev) => [...prev, row.id]);
                            } else {
                              setSelectedIds((prev) => prev.filter((id) => id !== row.id));
                            }
                          }}
                          className="rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">{row.name}</div>
                          <div className="text-xs text-slate-500 truncate">{row.subtitle}</div>
                        </div>
                      </div>
                      <div className="text-xs font-mono text-slate-600 shrink-0">
                        {hasPhone ? formatPhoneDisplay(row.phone) : 'Telefon tanımlı değil'}
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Mesaj İçeriği (Opsiyonel Özel Metin)</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Boş bırakırsanız her alıcı için kendi bakiye, teklif, mutabakat veya arıza verilerine göre otomatik kişiselleştirilmiş mesaj gönderilir.
                </p>
              </div>
              <textarea
                rows={7}
                value={customBulkText}
                onChange={(e) => setCustomBulkText(e.target.value)}
                placeholder="Özel toplu mesaj yazmak isterseniz buraya girin ({AD} ve {FIRMA} otomatik doldurulur)..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
              {selectedBulkRecipients[0] && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap">
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    İlk Alıcı Önizlemesi ({selectedBulkRecipients[0].recipientName}):
                  </div>
                  {selectedBulkRecipients[0].message}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={selectedBulkRecipients.length === 0}
              onClick={() => setSendModalOpen(true)}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Send size={16} />
              <span>Seçilen {selectedBulkRecipients.length} Kişiye WhatsApp Gönder</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Modül Varsayılan WhatsApp Şablonları</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kullanılabilir değişkenler: {'{AD}'}, {'{FIRMA}'}, {'{BAKIYE}'}, {'{BAKIYE_TIPI}'}, {'{TUTAR}'}, {'{DONEM}'}, {'{TEKLIF_NO}'}, {'{GECERLILIK}'}, {'{SERVIS_NO}'}, {'{CIHAZ}'}, {'{DURUM}'}, {'{LINK}'}, {'{TARIH}'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveTemplates}
                disabled={savingTemplates}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                {savingTemplates ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>Şablonları Kaydet</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(['cari', 'mutabakat', 'teklif', 'ariza', 'personel'] as const).map((key) => (
                <div key={key} className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-800">{MODULE_META[key].label} Şablonu</label>
                  <textarea
                    rows={4}
                    value={moduleTemplates[key]}
                    onChange={(e) => setModuleTemplates((prev) => ({ ...prev, [key]: e.target.value }))}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Meta Onaylı Şablonlar (WABA Senkronizasyonu)</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  24 saatlik oturum penceresi dışındaki ilk mesajlar için Meta Business Manager'da onaylanmış şablonlarınız.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncMetaTemplates}
                disabled={loadingMetaTemplates}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                {loadingMetaTemplates ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>Meta'dan Şablonları Çek</span>
              </button>
            </div>

            {metaTemplates.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                Henüz çekilmiş Meta şablonu yok. WABA ID ve Access Token kaydettikten sonra "Meta'dan Şablonları Çek" butonuna basın.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {metaTemplates.map((tpl) => (
                  <div key={tpl.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-mono text-slate-900 truncate">{tpl.name}</span>
                      <span className="text-[11px] font-semibold text-emerald-700">{tpl.status}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tpl.category} · {tpl.language}
                    </div>
                    <p className="text-xs text-slate-700 line-clamp-3 whitespace-pre-wrap pt-1">{tpl.bodyPreview}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SETTINGS */}
      {activeTab === 'settings' && <WhatsAppSettingsPanel onSaved={loadConfig} />}

      {/* Modals */}
      <WhatsAppSendModal
        isOpen={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        module={bulkModule}
        bulkRecipients={selectedBulkRecipients}
        initialMessage={customBulkText}
        onSentSuccess={() => {
          setSelectedIds([]);
          loadMessages();
        }}
      />

      <WhatsAppSendModal
        isOpen={Boolean(quickReplyTarget)}
        onClose={() => setQuickReplyTarget(null)}
        module={quickReplyTarget?.module || 'genel'}
        recipientName={quickReplyTarget?.name || ''}
        phone={quickReplyTarget?.phone || ''}
        initialMessage={quickReplyTarget?.initialMessage || ''}
        onSentSuccess={() => loadMessages()}
      />
    </div>
  );
};
