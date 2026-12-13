import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Send,
  MessageCircle,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Loader2,
  FileText,
  Sparkles,
  Users,
  Phone
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  whatsappApi,
  WhatsAppModule,
  WhatsAppRecipientItem,
  WhatsAppClientConfig,
  MetaApprovedTemplate,
  formatPhoneDisplay,
  normalizePhoneClient
} from '../lib/whatsapp';

export interface WhatsAppPresetTemplate {
  label: string;
  body: string;
}

export interface WhatsAppBulkModeOption {
  id: string;
  label: string;
}

interface WhatsAppSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  module: WhatsAppModule;
  title?: string;
  // Single recipient mode
  recipientName?: string;
  phone?: string;
  entityId?: string;
  initialMessage?: string;
  presetTemplates?: WhatsAppPresetTemplate[];
  // Bulk recipients mode
  bulkRecipients?: Array<{
    entityId?: string;
    recipientName: string;
    phone: string;
    subtitle?: string;
    message?: string;
  }>;
  bulkModeOptions?: WhatsAppBulkModeOption[];
  activeBulkMode?: string;
  onBulkModeChange?: (modeId: string) => void;
  onSentSuccess?: (info: { sent: number; failed: number }) => void;
}

const MODULE_LABELS: Record<WhatsAppModule, string> = {
  cari: 'Cari Hesaplar',
  mutabakat: 'Mutabakat',
  teklif: 'Teklifler',
  ariza: 'Arıza & Teknik Servis',
  personel: 'Personel',
  genel: 'Genel Mesaj'
};

export const WhatsAppSendModal: React.FC<WhatsAppSendModalProps> = ({
  isOpen,
  onClose,
  module,
  title,
  recipientName = '',
  phone = '',
  entityId,
  initialMessage = '',
  presetTemplates = [],
  bulkRecipients,
  bulkModeOptions,
  activeBulkMode,
  onBulkModeChange,
  onSentSuccess
}) => {
  const isBulk = Boolean(bulkRecipients && bulkRecipients.length > 0);
  const [targetName, setTargetName] = useState(recipientName);
  const [targetPhone, setTargetPhone] = useState(phone);
  const [message, setMessage] = useState(initialMessage);
  const [sendMode, setSendMode] = useState<'text' | 'template'>('text');
  const [selectedMetaTemplate, setSelectedMetaTemplate] = useState('');
  const [templateLanguage, setTemplateLanguage] = useState('tr');
  const [templateParamsText, setTemplateParamsText] = useState('');

  const [config, setConfig] = useState<WhatsAppClientConfig | null>(null);
  const [metaTemplates, setMetaTemplates] = useState<MetaApprovedTemplate[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [sending, setSending] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [needsConfig, setNeedsConfig] = useState(false);

  const [selectedBulkPhones, setSelectedBulkPhones] = useState<Record<number, boolean>>({});
  const [useUniformBulkMessage, setUseUniformBulkMessage] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    setTargetName(recipientName);
    setTargetPhone(phone);
    setMessage(initialMessage);
    setResultError(null);
    setNeedsConfig(false);
    setSendMode('text');
    setSelectedMetaTemplate('');
    setTemplateParamsText('');

    setLoadingConfig(true);
    whatsappApi
      .getConfig()
      .then((res) => {
        if (res.success && res.config) {
          setConfig(res.config);
          if (res.config.isConfigured && res.config.businessAccountId) {
            whatsappApi.getMetaTemplates().then((tRes) => {
              if (tRes.success) {
                setMetaTemplates(tRes.templates.filter((t) => t.status === 'APPROVED'));
              }
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingConfig(false));
  }, [isOpen, recipientName, phone, initialMessage]);

  const bulkRecipientsKey = useMemo(() => {
    if (!bulkRecipients || bulkRecipients.length === 0) return '';
    return bulkRecipients.map((r) => `${r.entityId || ''}:${r.phone}`).join('|');
  }, [bulkRecipients]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedBulkPhones({});
      setPreviewIndex(0);
      return;
    }
    if (!bulkRecipients || bulkRecipients.length === 0) return;
    const initialSel: Record<number, boolean> = {};
    bulkRecipients.forEach((r, idx) => {
      initialSel[idx] = Boolean(normalizePhoneClient(r.phone));
    });
    setSelectedBulkPhones(initialSel);
    setUseUniformBulkMessage(!bulkRecipients.some((r) => Boolean(r.message)));
    setPreviewIndex(0);
  }, [isOpen, bulkRecipientsKey]);

  const selectedBulkList = useMemo(() => {
    if (!bulkRecipients) return [];
    return bulkRecipients.filter((_, idx) => selectedBulkPhones[idx]);
  }, [bulkRecipients, selectedBulkPhones]);

  const previewRecipient = useMemo(() => {
    if (!bulkRecipients || bulkRecipients.length === 0) return null;
    return bulkRecipients[previewIndex] || selectedBulkList[0] || bulkRecipients[0];
  }, [bulkRecipients, previewIndex, selectedBulkList]);

  if (!isOpen) return null;

  const normalizedSingle = normalizePhoneClient(targetPhone, config?.defaultCountryCode || '90');
  const webFallbackHref = normalizedSingle
    ? `https://wa.me/${normalizedSingle}?text=${encodeURIComponent(message)}`
    : '';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setResultError(null);
    setNeedsConfig(false);

    if (sendMode === 'template' && !selectedMetaTemplate.trim()) {
      toast.error('Lütfen bir Meta şablon adı seçin veya yazın.');
      return;
    }

    const parsedParams = templateParamsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    setSending(true);
    try {
      if (isBulk) {
        if (selectedBulkList.length === 0) {
          toast.error('Lütfen geçerli telefon numarasına sahip en az bir alıcı seçin.');
          setSending(false);
          return;
        }
        const items: WhatsAppRecipientItem[] = selectedBulkList.map((r) => ({
          phone: r.phone,
          recipientName: r.recipientName,
          entityId: r.entityId,
          module,
          message: useUniformBulkMessage || !r.message ? message.replace(/\{AD\}/g, r.recipientName) : r.message,
          messageType: sendMode,
          ...(sendMode === 'template'
            ? {
                templateName: selectedMetaTemplate.trim(),
                templateLanguage: templateLanguage.trim() || 'tr',
                templateParams: parsedParams
              }
            : {})
        }));

        const res = await whatsappApi.sendBulk(items);
        if (res.needsConfig) {
          setNeedsConfig(true);
          setResultError(res.results?.[0]?.error || 'WhatsApp Business Cloud API yapılandırılmamış.');
          toast.error('WhatsApp Business API ayarları eksik.');
        } else if (res.sent > 0) {
          toast.success(`${res.sent} alıcıya WhatsApp Business mesajı gönderildi.${res.failed > 0 ? ` (${res.failed} hatalı)` : ''}`);
          onSentSuccess?.({ sent: res.sent, failed: res.failed });
          onClose();
        } else {
          setResultError(res.results?.[0]?.error || res.error || 'Mesajlar gönderilemedi.');
          toast.error('Toplu gönderim başarısız oldu.');
        }
      } else {
        if (!normalizedSingle) {
          toast.error('Lütfen geçerli bir telefon numarası girin.');
          setSending(false);
          return;
        }
        const res = await whatsappApi.sendMessage({
          phone: targetPhone,
          recipientName: targetName || targetPhone,
          entityId,
          module,
          message,
          messageType: sendMode,
          ...(sendMode === 'template'
            ? {
                templateName: selectedMetaTemplate.trim(),
                templateLanguage: templateLanguage.trim() || 'tr',
                templateParams: parsedParams
              }
            : {})
        });

        if (res.success) {
          toast.success(`${targetName || formatPhoneDisplay(targetPhone)} alıcısına WhatsApp Business ile gönderildi.`);
          onSentSuccess?.({ sent: 1, failed: 0 });
          onClose();
        } else {
          setNeedsConfig(Boolean(res.needsConfig));
          setResultError(res.error || 'WhatsApp mesajı gönderilemedi.');
          toast.error(res.error || 'WhatsApp gönderimi başarısız.');
        }
      }
    } catch (err: any) {
      setResultError(err?.message || 'Sunucu bağlantı hatası.');
      toast.error('WhatsApp gönderimi sırasında hata oluştu.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[60] flex items-center justify-center p-3 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle size={20} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">
                WhatsApp Business · {MODULE_LABELS[module]}
              </div>
              <h3 className="text-base font-bold text-slate-900 truncate">
                {title || (isBulk ? `Toplu WhatsApp Gönderimi (${selectedBulkList.length} Alıcı)` : 'WhatsApp Business İletisi Gönder')}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!loadingConfig && (
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                  config?.isConfigured
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {config?.isConfigured ? 'Cloud API Bağlı' : 'API Kurulumu Bekliyor'}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Body */}
        <form onSubmit={handleSend} className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Left Form */}
          <div className="lg:col-span-7 p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-100">
            {!isBulk ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alıcı Adı</label>
                  <input
                    type="text"
                    value={targetName}
                    onChange={(e) => setTargetName(e.target.value)}
                    placeholder="Ad Soyad / Firma"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp Telefon <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      required
                      type="text"
                      value={targetPhone}
                      onChange={(e) => setTargetPhone(e.target.value)}
                      placeholder="05XX XXX XX XX"
                      className="w-full pl-8 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  {normalizedSingle && (
                    <div className="text-[11px] text-emerald-700 font-mono mt-1">
                      Alıcı: {formatPhoneDisplay(normalizedSingle)}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {bulkModeOptions && bulkModeOptions.length > 0 && onBulkModeChange && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">Toplu Mesaj Türü</div>
                    <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                      {bulkModeOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onBulkModeChange(opt.id);
                            setUseUniformBulkMessage(false);
                          }}
                          className={`flex-1 min-w-[110px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                            activeBulkMode === opt.id
                              ? 'bg-white text-emerald-700 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 tabular-nums">
                    <Users size={14} />
                    Alıcı Listesi ({selectedBulkList.length} / {bulkRecipients?.length || 0} seçili)
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<number, boolean> = {};
                        bulkRecipients?.forEach((r, i) => {
                          next[i] = Boolean(normalizePhoneClient(r.phone));
                        });
                        setSelectedBulkPhones(next);
                      }}
                      className="text-emerald-700 font-medium hover:underline"
                    >
                      Tümünü Seç
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        const cleared: Record<number, boolean> = {};
                        bulkRecipients?.forEach((_, i) => {
                          cleared[i] = false;
                        });
                        setSelectedBulkPhones(cleared);
                      }}
                      className="text-slate-500 hover:underline"
                    >
                      Temizle
                    </button>
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {bulkRecipients?.map((rec, idx) => {
                    const normPhone = normalizePhoneClient(rec.phone, config?.defaultCountryCode || '90');
                    const hasPhone = Boolean(normPhone);
                    const isPreviewed = previewIndex === idx;
                    const recText =
                      useUniformBulkMessage || !rec.message
                        ? message.replace(/\{AD\}/g, rec.recipientName)
                        : rec.message;
                    return (
                      <div
                        key={`${rec.entityId || rec.recipientName}-${idx}`}
                        onClick={() => setPreviewIndex(idx)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                          isPreviewed
                            ? 'bg-emerald-50/80'
                            : hasPhone
                            ? 'hover:bg-slate-50 cursor-pointer'
                            : 'opacity-60 bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            disabled={!hasPhone}
                            checked={Boolean(selectedBulkPhones[idx])}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedBulkPhones((prev) => ({ ...prev, [idx]: e.target.checked }))
                            }
                            className="rounded text-emerald-600 focus:ring-emerald-500 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{rec.recipientName}</div>
                            {rec.subtitle && (
                              <div className="text-[11px] text-slate-500 truncate tabular-nums">
                                {rec.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-slate-500 text-[11px]">
                            {hasPhone ? formatPhoneDisplay(rec.phone) : 'Telefon yok'}
                          </span>
                          {needsConfig && hasPhone && (
                            <a
                              href={`https://wa.me/${normPhone}?text=${encodeURIComponent(recText)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="px-2 py-0.5 bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-50 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                              title="WhatsApp Web ile gönder"
                            >
                              <ExternalLink size={10} />
                              Web
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {bulkRecipients?.some((r) => Boolean(r.message)) && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 pt-1">
                    <input
                      type="checkbox"
                      checked={useUniformBulkMessage}
                      onChange={(e) => setUseUniformBulkMessage(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Kişiye özel kayıt mesajı yerine aşağıdaki ortak metni kullan</span>
                  </label>
                )}
              </div>
            )}

            {/* Mode Switch: Text vs Meta Template */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-semibold text-slate-700">Gönderim Tipi</span>
              <div className="flex bg-slate-100 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSendMode('text')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    sendMode === 'text' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Serbest Mesaj
                </button>
                <button
                  type="button"
                  onClick={() => setSendMode('template')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors flex items-center gap-1 ${
                    sendMode === 'template' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <FileText size={12} />
                  Meta Onaylı Şablon
                </button>
              </div>
            </div>

            {sendMode === 'text' ? (
              <>
                {presetTemplates.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                      <Sparkles size={12} className="text-emerald-600" />
                      Hazır Modül Mesajları
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {presetTemplates.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => setMessage(tpl.body)}
                          className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 rounded-md transition-colors"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mesaj İçeriği {isBulk && useUniformBulkMessage ? '({AD} otomatik değişir)' : ''}
                  </label>
                  <textarea
                    required={!isBulk || useUniformBulkMessage}
                    rows={7}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="WhatsApp Business mesajınızı yazın..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                  <div className="flex justify-between text-[11px] text-slate-400 mt-1 tabular-nums">
                    <span>Meta Cloud API üzerinden doğrudan iletilir ve kaydedilir.</span>
                    <span>{message.length} karakter</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Meta Şablon Adı
                    </label>
                    {metaTemplates.length > 0 ? (
                      <select
                        value={selectedMetaTemplate}
                        onChange={(e) => {
                          const found = metaTemplates.find((t) => t.name === e.target.value);
                          setSelectedMetaTemplate(e.target.value);
                          if (found) {
                            setTemplateLanguage(found.language);
                            setMessage(found.bodyPreview);
                          }
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Onaylı şablon seçin</option>
                        {metaTemplates.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name} ({t.language})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={selectedMetaTemplate}
                        onChange={(e) => setSelectedMetaTemplate(e.target.value)}
                        placeholder="Örn: hello_world veya mutabakat_bildirim"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Dil Kodu</label>
                    <input
                      type="text"
                      value={templateLanguage}
                      onChange={(e) => setTemplateLanguage(e.target.value)}
                      placeholder="tr"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Şablon Parametreleri (Her satıra 1 değişken: &#123;&#123;1&#125;&#125;, &#123;&#123;2&#125;&#125;...)
                  </label>
                  <textarea
                    rows={4}
                    value={templateParamsText}
                    onChange={(e) => setTemplateParamsText(e.target.value)}
                    placeholder={`Örn:\n${targetName || 'Müşteri Adı'}\n₺12.500,00`}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
            )}

            {resultError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Gönderim Uyarısı</div>
                    <p className="mt-0.5 leading-relaxed">{resultError}</p>
                  </div>
                </div>
                {needsConfig && !isBulk && webFallbackHref && (
                  <a
                    href={webFallbackHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-800 font-semibold rounded-lg hover:bg-amber-100 transition-colors"
                  >
                    <ExternalLink size={13} />
                    Şimdilik WhatsApp Web ile Gönder
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Right Live WhatsApp Preview */}
          <div className="lg:col-span-5 bg-slate-50 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-600">
                  Alıcı Ekran Önizlemesi
                </div>
                {isBulk && previewRecipient && (
                  <div className="text-[11px] font-medium text-emerald-700 truncate max-w-[170px]">
                    {previewRecipient.recipientName}
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-slate-200 overflow-hidden bg-[#efeae2]">
                {/* Mock WA Header */}
                <div className="bg-[#075e54] text-white px-3.5 py-2.5 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-xs font-bold">
                    {(config?.businessName || 'E').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate flex items-center gap-1">
                      <span>{config?.businessName || 'WhatsApp Business'}</span>
                      <CheckCircle2 size={12} className="text-emerald-300 shrink-0" />
                    </div>
                    <div className="text-[10px] text-emerald-100/90 font-mono truncate">
                      {config?.displayPhone || 'Resmi İşletme Hesabı'}
                    </div>
                  </div>
                </div>

                {/* Bubble */}
                <div className="p-3.5 min-h-[210px] max-h-[320px] overflow-y-auto flex flex-col justify-end">
                  <div className="bg-[#d9fdd3] text-slate-900 rounded-xl rounded-tr-none px-3 py-2 shadow-sm text-xs whitespace-pre-wrap break-words leading-relaxed">
                    {sendMode === 'template'
                      ? message || `[Meta Şablonu: ${selectedMetaTemplate || 'seçilmedi'}]`
                      : (isBulk && !useUniformBulkMessage && previewRecipient?.message
                          ? previewRecipient.message
                          : isBulk && useUniformBulkMessage && previewRecipient
                          ? message.replace(/\{AD\}/g, previewRecipient.recipientName)
                          : message) || 'Mesaj içeriği burada görünecektir...'}
                    <div className="text-[10px] text-slate-500 text-right mt-1 tabular-nums">
                      {new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} ✓✓
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200">
              <button
                type="submit"
                disabled={sending}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                <span>
                  {sending
                    ? 'Gönderiliyor...'
                    : isBulk
                    ? `WhatsApp Business ile Gönder (${selectedBulkList.length})`
                    : 'WhatsApp Business ile Gönder'}
                </span>
              </button>

              {!isBulk && webFallbackHref && (
                <a
                  href={webFallbackHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-4 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ExternalLink size={14} />
                  <span>Alternatif: WhatsApp Web'de Aç</span>
                </a>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
