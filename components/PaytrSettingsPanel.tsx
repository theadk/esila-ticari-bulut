import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  Save,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Link2,
  Clock,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { copyToClipboard } from '../lib/utils';
import {
  fetchPaytrConfig,
  fetchPaytrPayments,
  savePaytrConfigClient,
  syncPaytrPaymentAccounting,
  testPaytrConnectionClient,
  type PaytrPaymentItem,
} from '../lib/paytrClient';
import { refreshAccountingFromServer } from '../lib/store';
import { hasPermission, isAdminUser } from '../lib/permissions';

interface PaytrSettingsPanelProps {
  cashAccounts?: Array<{ id: string; name: string }>;
  canEdit?: boolean;
}

export const PaytrSettingsPanel: React.FC<PaytrSettingsPanelProps> = ({
  cashAccounts = [],
  canEdit,
}) => {
  const effectiveCanEdit =
    typeof canEdit === 'boolean'
      ? canEdit
      : isAdminUser() || hasPermission(undefined, 'paytr', 'edit');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [merchantId, setMerchantId] = useState('');
  const [merchantKey, setMerchantKey] = useState('');
  const [merchantSalt, setMerchantSalt] = useState('');
  const [hasMerchantKey, setHasMerchantKey] = useState(false);
  const [hasMerchantSalt, setHasMerchantSalt] = useState(false);
  const [merchantKeyMasked, setMerchantKeyMasked] = useState('');
  const [merchantSaltMasked, setMerchantSaltMasked] = useState('');
  const [testMode, setTestMode] = useState(true);
  const [noInstallment, setNoInstallment] = useState(false);
  const [maxInstallment, setMaxInstallment] = useState(0);
  const [currency, setCurrency] = useState<'TL' | 'USD' | 'EUR' | 'GBP'>('TL');
  const [defaultCashAccountId, setDefaultCashAccountId] = useState('');
  const [usePaytrLinkApi, setUsePaytrLinkApi] = useState(true);
  const [callbackUrlOverride, setCallbackUrlOverride] = useState('');
  const [callbackUrl, setCallbackUrl] = useState('');
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [recentPayments, setRecentPayments] = useState<PaytrPaymentItem[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [syncingOid, setSyncingOid] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchPaytrConfig();
      if (res.success && res.config) {
        setEnabled(res.config.enabled);
        setMerchantId(res.config.merchantId || '');
        setHasMerchantKey(res.config.hasMerchantKey);
        setHasMerchantSalt(res.config.hasMerchantSalt);
        setMerchantKeyMasked(res.config.merchantKeyMasked || '');
        setMerchantSaltMasked(res.config.merchantSaltMasked || '');
        setTestMode(res.config.testMode);
        setNoInstallment(res.config.noInstallment);
        setMaxInstallment(res.config.maxInstallment || 0);
        setCurrency(res.config.currency || 'TL');
        setDefaultCashAccountId(res.config.defaultCashAccountId || '');
        setUsePaytrLinkApi(res.config.usePaytrLinkApi !== false);
        setCallbackUrlOverride(res.config.callbackUrlOverride || '');
      }
      if (res.callbackUrl) {
        setCallbackUrl(res.callbackUrl);
      }
    } catch {
      toast.error('PayTR ayarları yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };

  const loadPayments = async () => {
    setLoadingPayments(true);
    try {
      const res = await fetchPaytrPayments({ limit: 30 });
      if (res.success && Array.isArray(res.payments)) {
        setRecentPayments(res.payments);
      }
    } catch {
      // ignore
    } finally {
      setLoadingPayments(false);
    }
  };

  useEffect(() => {
    loadData();
    loadPayments();
  }, []);

  const handleSave = async () => {
    if (!effectiveCanEdit) {
      toast.error('PayTR mağaza ayarlarını değiştirmek için düzenleme yetkisi gerekir.');
      return;
    }
    setSaving(true);
    try {
      const res = await savePaytrConfigClient({
        enabled,
        merchantId: merchantId.trim(),
        merchantKey: merchantKey.trim() || undefined,
        merchantSalt: merchantSalt.trim() || undefined,
        testMode,
        noInstallment,
        maxInstallment,
        currency,
        defaultCashAccountId,
        usePaytrLinkApi,
        callbackUrlOverride: callbackUrlOverride.trim(),
      });
      if (res.success && res.config) {
        setHasMerchantKey(res.config.hasMerchantKey);
        setHasMerchantSalt(res.config.hasMerchantSalt);
        setMerchantKeyMasked(res.config.merchantKeyMasked || '');
        setMerchantSaltMasked(res.config.merchantSaltMasked || '');
        setMerchantKey('');
        setMerchantSalt('');
        if (res.callbackUrl) setCallbackUrl(res.callbackUrl);
        toast.success('PayTR Sanal POS ayarları güvenle kaydedildi.');
      } else {
        toast.error(res.error || 'PayTR ayarları kaydedilemedi.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Kayıt sırasında hata oluştu.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!effectiveCanEdit) {
      toast.error('PayTR bağlantı testi için düzenleme yetkisi gerekir.');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testPaytrConnectionClient({
        merchantId: merchantId.trim() || undefined,
        merchantKey: merchantKey.trim() || undefined,
        merchantSalt: merchantSalt.trim() || undefined,
      });
      if (res.success) {
        const msg = res.message || 'PayTR API bağlantısı başarılı!';
        setTestResult({ success: true, message: msg });
        toast.success(msg);
      } else {
        const errMsg = res.error || 'PayTR bağlantı testi başarısız.';
        setTestResult({ success: false, message: errMsg });
        toast.error(errMsg);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Sunucuya ulaşılamadı.';
      setTestResult({ success: false, message: errMsg });
      toast.error(errMsg);
    } finally {
      setTesting(false);
    }
  };

  const handleSyncAccounting = async (payment: PaytrPaymentItem) => {
    setSyncingOid(payment.merchantOid);
    try {
      const res = await syncPaytrPaymentAccounting(payment.merchantOid);
      if (res.success) {
        if (res.payment) {
          setRecentPayments((prev) =>
            prev.map((item) => (item.merchantOid === payment.merchantOid ? res.payment! : item))
          );
        }
        await refreshAccountingFromServer();
        const kasaTxt = res.accounting?.kasaPosted ? 'Kasa/Banka' : '';
        const cariTxt = res.accounting?.cariPosted ? 'Cari' : '';
        const parts = [cariTxt, kasaTxt].filter(Boolean).join(' ve ');
        toast.success(
          parts
            ? `PayTR tahsilatı ${parts} kayıtlarına işlendi.`
            : res.message || 'Tahsilat kayıtları güncellendi.'
        );
      } else {
        toast.error(res.error || 'Cari ve kasa aktarımı yapılamadı.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Aktarım sırasında hata oluştu.');
    } finally {
      setSyncingOid(null);
    }
  };

  if (loading) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">PayTR ayarları yükleniyor...</div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-bold text-slate-900 text-base">
              PayTR Sanal POS &amp; Ödeme Linki Entegrasyonu
            </h4>
            <p className="text-xs text-slate-600 mt-1">
              Teklifler, Hızlı Satış, Arıza Formu ve Cari Hesaplar üzerinden 3D Secure kart tahsilatı alın ve müşterilere WhatsApp / E-Posta ile ödeme linki gönderin.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2.5 bg-white px-4 py-2.5 rounded-xl border border-emerald-200 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-emerald-600"
          />
          <span className="text-sm font-semibold text-slate-800">PayTR Aktif</span>
        </label>
      </div>

      {/* PayTR Merchant Application Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-slate-900">
            Henüz PayTR Sanal POS hesabınız yok mu?
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            Ücretsiz üye işyeri başvurusu yaparak Mağaza No, Parola ve Gizli Anahtar bilgilerinizi hemen alabilirsiniz.
          </p>
        </div>
        <a
          href="https://www.paytr.com/uye-isyeri-olun/d7ecaf090c6db23e46bdb97c3ca82b27de77f629877ebdf15b553da3fe454ff1"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors shrink-0"
        >
          <ExternalLink className="w-4 h-4" />
          PayTR Üye İşyeri Başvurusu Yap
        </a>
      </div>

      {/* Credentials Form */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h5 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            PayTR Mağaza API Bilgileri
          </h5>
          <span className="text-[11px] text-slate-500">
            Anahtarlar yalnızca sunucuda saklanır ve tarayıcıya açık gönderilmez.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mağaza No (merchant_id) *
            </label>
            <input
              type="text"
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              placeholder="Örn: 123456"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mağaza Parolası (merchant_key) *
            </label>
            <input
              type="password"
              value={merchantKey}
              onChange={(e) => setMerchantKey(e.target.value)}
              placeholder={hasMerchantKey ? `Kayıtlı (${merchantKeyMasked})` : 'PayTR Mağaza Parolası'}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Gizli Anahtar (merchant_salt) *
            </label>
            <input
              type="password"
              value={merchantSalt}
              onChange={(e) => setMerchantSalt(e.target.value)}
              placeholder={hasMerchantSalt ? `Kayıtlı (${merchantSaltMasked})` : 'PayTR Gizli Anahtar'}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Çalışma Modu</label>
            <select
              value={testMode ? '1' : '0'}
              onChange={(e) => setTestMode(e.target.value === '1')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="1">Test Modu (Sandbox)</option>
              <option value="0">Canlı Mod (Gerçek Tahsilat)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Para Birimi</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as any)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="TL">TL (Türk Lirası)</option>
              <option value="USD">USD (Amerikan Doları)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="GBP">GBP (İngiliz Sterlini)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Maksimum Taksit</label>
            <select
              value={noInstallment ? 'no' : String(maxInstallment)}
              onChange={(e) => {
                if (e.target.value === 'no') {
                  setNoInstallment(true);
                  setMaxInstallment(0);
                } else {
                  setNoInstallment(false);
                  setMaxInstallment(Number(e.target.value));
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="0">Tüm Taksitler Açık</option>
              <option value="no">Sadece Tek Çekim</option>
              <option value="3">En Fazla 3 Taksit</option>
              <option value="6">En Fazla 6 Taksit</option>
              <option value="9">En Fazla 9 Taksit</option>
              <option value="12">En Fazla 12 Taksit</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Otomatik Tahsilat Kasası
            </label>
            <select
              value={defaultCashAccountId}
              onChange={(e) => setDefaultCashAccountId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
            >
              <option value="">Varsayılan Ana Kasa</option>
              {cashAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Callback URL & Link API toggle */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="text-xs font-bold text-slate-800">
              PayTR Bildirim URL (Callback Webhook)
            </div>
            <p className="text-[11px] text-slate-500">
              Bu adresi PayTR Mağaza Paneli &gt; Ayarlar &gt; Bildirim URL alanına yapıştırın:
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={callbackUrl}
                className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-700"
              />
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(callbackUrl);
                  setCopiedCallback(true);
                  toast.success('Bildirim URL panoya kopyalandı.');
                  setTimeout(() => setCopiedCallback(false), 2000);
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
              >
                {copiedCallback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Kopyala
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-800">PayTR Link API Kullan</div>
                <div className="text-[11px] text-slate-500">
                  Aktifse resmi paytr.com/link adresi de üretilir; değilse markalı /odeme/ sayfası kullanılır.
                </div>
              </div>
              <input
                type="checkbox"
                checked={usePaytrLinkApi}
                onChange={(e) => setUsePaytrLinkApi(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 shrink-0"
              />
            </label>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Özel Alan Adı / Base URL (Opsiyonel)
              </label>
              <input
                type="url"
                value={callbackUrlOverride}
                onChange={(e) => setCallbackUrlOverride(e.target.value)}
                placeholder="https://panel.firmaniz.com"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              testResult.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
          {!effectiveCanEdit ? (
            <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              Salt okunur görünüm — PayTR ayarlarını düzenleme yetkiniz yok.
            </span>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !effectiveCanEdit}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Test Ediliyor...' : 'PayTR Bağlantısını Test Et'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !effectiveCanEdit}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 shadow-sm transition-colors"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Kaydediliyor...' : 'PayTR Ayarlarını Kaydet'}
            </button>
          </div>
        </div>
      </div>

      {/* Recent PayTR Payments & Links */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-600" />
            <h5 className="font-bold text-sm text-slate-900">Son PayTR Tahsilatları ve Ödeme Linkleri</h5>
          </div>
          <button
            type="button"
            onClick={loadPayments}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPayments ? 'animate-spin' : ''}`} />
            Yenile
          </button>
        </div>

        {recentPayments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Henüz oluşturulmuş PayTR ödemesi veya ödeme linki bulunmuyor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Tarih</th>
                  <th className="px-4 py-2.5 font-semibold">Modül / Ref</th>
                  <th className="px-4 py-2.5 font-semibold">Müşteri</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Tutar</th>
                  <th className="px-4 py-2.5 font-semibold">Durum</th>
                  <th className="px-4 py-2.5 font-semibold">Cari / Kasa</th>
                  <th className="px-4 py-2.5 font-semibold text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentPayments.map((p) => {
                  const needsAccountingSync =
                    p.status === 'success' && (!p.kasaPosted || (Boolean(p.customerId) && !p.cariPosted));
                  return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                      {new Date(p.createdAt).toLocaleString('tr-TR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-800 uppercase">{p.module}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.merchantOid}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-800">{p.customerName}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{p.title}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums text-slate-900">
                      {(p.paidAmount > 0 ? p.paidAmount : p.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}{' '}
                      {p.currency === 'TL' ? '₺' : p.currency}
                    </td>
                    <td className="px-4 py-2.5">
                      {p.status === 'success' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Ödendi
                        </span>
                      ) : p.status === 'failed' ? (
                        <div className="space-y-1 max-w-[260px]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 font-semibold">
                            <AlertCircle className="w-3 h-3" /> Başarısız
                          </span>
                          {p.failedReason && (
                            <p
                              className="text-[11px] leading-snug text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 break-words line-clamp-3"
                              title={p.failedReason}
                            >
                              {p.failedReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          <Clock className="w-3 h-3" /> Bekliyor
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {p.status === 'success' ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                              p.kasaPosted
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {p.kasaPosted ? 'Kasa ✓' : 'Kasa Bekliyor'}
                          </span>
                          {p.customerId ? (
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                p.cariPosted
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {p.cariPosted ? 'Cari ✓' : 'Cari Bekliyor'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Cari yok</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Onay bekleniyor</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {needsAccountingSync && (
                          <button
                            type="button"
                            disabled={syncingOid === p.merchantOid}
                            onClick={() => handleSyncAccounting(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingOid === p.merchantOid ? 'animate-spin' : ''}`} />
                            Cari &amp; Kasaya İşle
                          </button>
                        )}
                        {(p.paytrLinkUrl || p.hostedLinkUrl) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await copyToClipboard(p.paytrLinkUrl || p.hostedLinkUrl);
                              toast.success('Ödeme linki kopyalandı.');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
                          >
                            <ExternalLink className="w-3 h-3" /> Linki Kopyala
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
