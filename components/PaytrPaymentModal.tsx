import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Link2,
  X,
  Copy,
  Check,
  Mail,
  MessageCircle,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  QrCode,
  Send,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import { copyToClipboard } from '../lib/utils';
import {
  createPaytrIframe,
  createPaytrPaymentLink,
  fetchPaytrPaymentStatus,
  sendPaytrPaymentLink,
  type PaytrBasketItemInput,
  type PaytrModule,
  type PaytrPaymentItem,
} from '../lib/paytrClient';
import { refreshAccountingFromServer } from '../lib/store';
import { PaytrSuccessReceipt } from './PaytrSuccessReceipt';

export interface PaytrPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  module: PaytrModule;
  defaultTab?: 'iframe' | 'link';
  entityId?: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  title: string;
  description?: string;
  amount: number;
  allowEditAmount?: boolean;
  currency?: string;
  basket?: PaytrBasketItemInput[];
  onPaymentSuccess?: (info: {
    merchantOid: string;
    amount: number;
    method: 'paytr_iframe' | 'paytr_link';
  }) => void;
}

export const PaytrPaymentModal: React.FC<PaytrPaymentModalProps> = ({
  isOpen,
  onClose,
  module,
  defaultTab = 'iframe',
  entityId,
  customerId,
  customerName,
  customerEmail = '',
  customerPhone = '',
  customerAddress = '',
  title,
  description = '',
  amount,
  allowEditAmount = false,
  currency = 'TL',
  basket,
  onPaymentSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'iframe' | 'link'>(defaultTab);
  const [editableAmount, setEditableAmount] = useState<string>(String(amount || ''));
  const [editableTitle, setEditableTitle] = useState<string>(title || '');
  const [editableEmail, setEditableEmail] = useState<string>(customerEmail || '');
  const [editablePhone, setEditablePhone] = useState<string>(customerPhone || '');
  const [maxInstallment, setMaxInstallment] = useState<number>(0);

  // iFrame state
  const [isLoadingIframe, setIsLoadingIframe] = useState(false);
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const [iframeOid, setIframeOid] = useState<string>('');
  const [iframeError, setIframeError] = useState<string>('');
  const [iframeErrorMeta, setIframeErrorMeta] = useState<{
    errorCode?: string;
    merchantOid?: string;
    stage?: string;
    testMode?: boolean;
    httpStatus?: number;
  } | null>(null);
  const [iframeStatus, setIframeStatus] = useState<'idle' | 'pending' | 'success' | 'failed'>('idle');
  const [isTestMode, setIsTestMode] = useState<boolean>(true);

  // Payment link state
  const [isCreatingLink, setIsCreatingLink] = useState(false);
  const [linkResult, setLinkResult] = useState<{
    linkUrl: string;
    hostedLinkUrl: string;
    paytrLinkUrl: string;
    linkId: string;
    merchantOid: string;
    warning?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isSendingWhatsapp, setIsSendingWhatsapp] = useState(false);
  const [customMessage, setCustomMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(defaultTab);
    setEditableAmount(amount > 0 ? Number(amount).toFixed(2) : '');
    setEditableTitle(title || 'PayTR Online Ödeme');
    setEditableEmail(customerEmail || '');
    setEditablePhone(customerPhone || '');
    setIframeUrl('');
    setIframeOid('');
    setIframeError('');
    setIframeErrorMeta(null);
    setIframeStatus('idle');
    setLinkResult(null);
    setCopied(false);
    setCustomMessage('');
    setSettledOid('');
    setSettledPayment(null);
  }, [isOpen, defaultTab, amount, title, customerEmail, customerPhone, entityId, customerId]);

  const [settledOid, setSettledOid] = useState<string>('');
  const [settledPayment, setSettledPayment] = useState<PaytrPaymentItem | null>(null);
  const settledOidRef = React.useRef<string>('');

  useEffect(() => {
    if (!isOpen) {
      settledOidRef.current = '';
    }
  }, [isOpen]);

  // Listen for postMessage from /api/paytr/return/ok or /fail inside the PayTR iframe
  useEffect(() => {
    if (!isOpen || !iframeOid) return;

    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== 'PAYTR_RESULT') return;
      if (data.merchantOid && data.merchantOid !== iframeOid) return;

      if (data.status === 'success') {
        if (settledOidRef.current === iframeOid) return;
        try {
          const check = await fetchPaytrPaymentStatus(iframeOid);
          if (check.success && check.payment?.status === 'success') {
            if (settledOidRef.current === iframeOid) return;
            settledOidRef.current = iframeOid;
            await refreshAccountingFromServer();
            setSettledOid(iframeOid);
            setSettledPayment(check.payment);
            setIframeStatus('success');
            toast.success('PayTR kart tahsilatı onaylandı; cari ve kasa güncellendi!');
            onPaymentSuccess?.({
              merchantOid: iframeOid,
              amount: check.payment.paidAmount || Number(editableAmount) || amount,
              method: 'paytr_iframe',
            });
            return;
          }
        } catch {
          // Keep polling until PayTR server-to-server callback settles the payment
        }
        toast('Ödeme alındı, PayTR çekim onayı bekleniyor...');
      } else if (data.status === 'failed') {
        setIframeStatus('failed');
        toast.error('PayTR kart ödemesi tamamlanamadı.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, iframeOid, editableAmount, amount, onPaymentSuccess]);

  // Poll backend webhook status while payment is pending
  useEffect(() => {
    if (!isOpen) return;
    const activeOid = activeTab === 'iframe' ? iframeOid : linkResult?.merchantOid;
    if (!activeOid || iframeStatus === 'success' || settledOid === activeOid) return;

    const timer = setInterval(async () => {
      if (settledOidRef.current === activeOid) return;
      try {
        const res = await fetchPaytrPaymentStatus(activeOid);
        if (res.success && res.payment?.status === 'success') {
          if (settledOidRef.current === activeOid) return;
          settledOidRef.current = activeOid;
          await refreshAccountingFromServer();
          setSettledOid(activeOid);
          setSettledPayment(res.payment);
          setIframeStatus('success');
          toast.success('PayTR çekim onayı alındı; cari ve kasa otomatik işlendi!');
          onPaymentSuccess?.({
            merchantOid: activeOid,
            amount: res.payment.paidAmount || Number(editableAmount) || amount,
            method: activeTab === 'iframe' ? 'paytr_iframe' : 'paytr_link',
          });
        }
      } catch {
        // Silent poll retry
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [isOpen, activeTab, iframeOid, linkResult?.merchantOid, iframeStatus, settledOid, editableAmount, amount, onPaymentSuccess]);

  if (!isOpen) return null;

  const parsedAmount = Number(String(editableAmount).replace(',', '.')) || 0;

  const handleStartIframePayment = async () => {
    if (parsedAmount <= 0) {
      toast.error('Lütfen 0’dan büyük bir tahsilat tutarı girin.');
      return;
    }
    setIsLoadingIframe(true);
    setIframeError('');
    setIframeErrorMeta(null);
    setIframeStatus('pending');
    try {
      const res = await createPaytrIframe({
        module,
        entityId,
        customerId,
        customerName: customerName || 'Müşteri',
        customerEmail: editableEmail.trim(),
        customerPhone: editablePhone.trim(),
        customerAddress,
        title: editableTitle || title || 'PayTR Online Ödeme',
        description,
        amount: parsedAmount,
        currency,
        basket:
          basket && basket.length > 0 && Math.abs(parsedAmount - amount) < 0.01
            ? basket
            : [{ name: editableTitle || title || 'Ödeme / Tahsilat', price: parsedAmount, quantity: 1 }],
        maxInstallment,
      });

      if (!res.success || !res.iframeUrl) {
        setIframeError(res.error || 'PayTR ödeme formu başlatılamadı.');
        setIframeErrorMeta({
          errorCode: res.errorCode,
          merchantOid: res.merchantOid,
          stage: res.diagnostics?.stage,
          testMode: res.diagnostics?.testMode,
          httpStatus: res.diagnostics?.httpStatus,
        });
        setIframeStatus('idle');
        return;
      }

      setIframeUrl(res.iframeUrl);
      setIframeOid(res.merchantOid || '');
      setIsTestMode(Boolean(res.testMode));
    } catch (err: any) {
      setIframeError(err?.message || 'PayTR servisine bağlanılamadı.');
      setIframeErrorMeta({ errorCode: 'NETWORK_ERROR' });
      setIframeStatus('idle');
    } finally {
      setIsLoadingIframe(false);
    }
  };

  const handleGeneratePaymentLink = async () => {
    if (parsedAmount <= 0) {
      toast.error('Lütfen 0’dan büyük bir tutar girin.');
      return;
    }
    setIsCreatingLink(true);
    try {
      const res = await createPaytrPaymentLink({
        module,
        entityId,
        customerId,
        customerName: customerName || 'Müşteri',
        customerEmail: editableEmail.trim(),
        customerPhone: editablePhone.trim(),
        customerAddress,
        title: editableTitle || title || `${customerName || 'Müşteri'} Ödeme Linki`,
        description,
        amount: parsedAmount,
        currency,
        maxInstallment,
        basket:
          basket && basket.length > 0 && Math.abs(parsedAmount - amount) < 0.01
            ? basket
            : [{ name: editableTitle || title || 'Cari Ödeme', price: parsedAmount, quantity: 1 }],
      });

      if (!res.success || !res.linkUrl) {
        toast.error(res.error || 'Ödeme linki oluşturulamadı.');
        return;
      }

      setLinkResult({
        linkUrl: res.linkUrl,
        hostedLinkUrl: res.hostedLinkUrl || res.linkUrl,
        paytrLinkUrl: res.paytrLinkUrl || '',
        linkId: res.linkId || '',
        merchantOid: res.merchantOid || '',
        warning: res.paytrLinkWarning,
      });
      toast.success('PayTR ödeme linki oluşturuldu!');
    } catch (err: any) {
      toast.error(err?.message || 'Link oluşturulurken hata oluştu.');
    } finally {
      setIsCreatingLink(false);
    }
  };

  const handleCopyLink = async () => {
    if (!linkResult?.linkUrl) return;
    await copyToClipboard(linkResult.linkUrl);
    setCopied(true);
    toast.success('Ödeme linki panoya kopyalandı.');
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSendViaChannel = async (channel: 'email' | 'whatsapp') => {
    if (!linkResult?.linkId) return;
    if (channel === 'email') {
      if (!editableEmail.trim()) {
        toast.error('Lütfen geçerli bir müşteri e-posta adresi girin.');
        return;
      }
      setIsSendingEmail(true);
    } else {
      if (!editablePhone.trim()) {
        toast.error('Lütfen geçerli bir müşteri telefon numarası girin.');
        return;
      }
      setIsSendingWhatsapp(true);
    }

    try {
      const res = await sendPaytrPaymentLink({
        linkId: linkResult.linkId,
        channel,
        email: editableEmail.trim(),
        phone: editablePhone.trim(),
        customMessage: customMessage.trim() || undefined,
      });

      if (channel === 'email') {
        if (res.emailSent) {
          toast.success(`Ödeme linki ${editableEmail.trim()} adresine e-posta ile gönderildi.`);
        } else {
          toast.error(res.emailError || 'E-posta gönderilemedi.');
        }
      } else {
        if (res.whatsappSent) {
          toast.success(`Ödeme linki WhatsApp Business üzerinden ${editablePhone.trim()} numarasına gönderildi.`);
        } else if (res.messageText) {
          await copyToClipboard(res.messageText);
          toast.success('WhatsApp Business API bağlı değil — ödeme mesajı ve linki panoya kopyalandı.');
        } else {
          toast.error(res.whatsappError || 'WhatsApp gönderimi yapılamadı.');
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Gönderim sırasında hata oluştu.');
    } finally {
      setIsSendingEmail(false);
      setIsSendingWhatsapp(false);
    }
  };

  const moduleLabels: Record<PaytrModule, string> = {
    teklif: 'Teklif Tahsilatı',
    hizlisatis: 'Hızlı Satış Sanal POS',
    ariza: 'Arıza / Servis Tahsilatı',
    cari: 'Cari Hesap Ödeme Linki',
    genel: 'PayTR Online Tahsilat',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate flex items-center gap-2">
                <span>PayTR · {moduleLabels[module]}</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  3D Secure
                </span>
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {customerName || 'Müşteri'} {entityId ? `· Ref: #${entityId}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('iframe')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'iframe'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Kart ile Tahsil Et (iFrame)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('link')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'link'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Ödeme Linki Oluştur & Gönder
            </button>
          </div>

          <div className="text-sm font-bold text-emerald-700 tabular-nums">
            {parsedAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
            {currency === 'TL' || currency === 'TRY' ? '₺' : currency}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {iframeStatus === 'success' ? (
            <PaytrSuccessReceipt
              compact
              amount={
                settledPayment?.paidAmount && settledPayment.paidAmount > 0
                  ? settledPayment.paidAmount
                  : parsedAmount || amount
              }
              currency={settledPayment?.currency || currency}
              merchantOid={settledPayment?.merchantOid || settledOid || iframeOid || linkResult?.merchantOid}
              paidAt={settledPayment?.paidAt || new Date().toISOString()}
              title={settledPayment?.title || editableTitle || title}
              description={settledPayment?.description || description}
              moduleLabel={moduleLabels[module]}
              entityRef={settledPayment?.entityId || entityId}
              customerName={settledPayment?.customerName || customerName}
              customerEmail={settledPayment?.customerEmail || editableEmail}
              customerPhone={settledPayment?.customerPhone || editablePhone}
              paymentType={settledPayment?.paymentType}
              installmentCount={settledPayment?.installmentCount}
              testMode={settledPayment?.testMode ?? isTestMode}
              basket={
                basket && basket.length > 0 && Math.abs(parsedAmount - amount) < 0.01
                  ? basket
                  : undefined
              }
              accountingSummary={{
                kasaPosted: settledPayment?.kasaPosted ?? true,
                cariPosted: settledPayment?.cariPosted ?? Boolean(customerId),
                note: 'Cari ve kasa kayıtları otomatik güncellendi',
              }}
              primaryAction={{
                label: 'Tamam',
                onClick: onClose,
              }}
            />
          ) : (
          <>
          {/* Shared Editable Details (Amount / Customer Contact / Installment) */}
          {!iframeUrl && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tahsilat Tutarı ({currency === 'TL' || currency === 'TRY' ? '₺' : currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  disabled={!allowEditAmount && activeTab === 'iframe'}
                  value={editableAmount}
                  onChange={(e) => setEditableAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Maks. Taksit Seçeneği
                </label>
                <select
                  value={maxInstallment}
                  onChange={(e) => setMaxInstallment(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  <option value={0}>Mağaza Varsayılanı (Tümü)</option>
                  <option value={1}>Tek Çekim</option>
                  <option value={3}>En Fazla 3 Taksit</option>
                  <option value={6}>En Fazla 6 Taksit</option>
                  <option value={9}>En Fazla 9 Taksit</option>
                  <option value={12}>En Fazla 12 Taksit</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ödeme Açıklaması / Başlığı
                </label>
                <input
                  type="text"
                  value={editableTitle}
                  onChange={(e) => setEditableTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder="Örn: Cari Hesap Tahsilatı"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Müşteri E-Posta
                </label>
                <input
                  type="email"
                  value={editableEmail}
                  onChange={(e) => setEditableEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder="musteri@ornek.com"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Müşteri Telefon (WhatsApp)
                </label>
                <input
                  type="text"
                  value={editablePhone}
                  onChange={(e) => setEditablePhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  placeholder="05XX XXX XX XX"
                />
              </div>
            </div>
          )}

          {/* TAB 1: Direct PayTR iFrame Checkout */}
          {activeTab === 'iframe' && (
            <div className="space-y-4">
              {iframeError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-bold">PayTR Ödeme Başlatılamadı</div>
                    <p>{iframeError}</p>
                    {iframeErrorMeta && (iframeErrorMeta.errorCode || iframeErrorMeta.merchantOid) && (
                      <p className="text-[11px] font-mono text-red-700/80 break-all">
                        {[
                          iframeErrorMeta.errorCode ? `Kod: ${iframeErrorMeta.errorCode}` : '',
                          iframeErrorMeta.merchantOid ? `Ref: ${iframeErrorMeta.merchantOid}` : '',
                          iframeErrorMeta.testMode !== undefined ? `Mod: ${iframeErrorMeta.testMode ? 'Test' : 'Canlı'}` : '',
                          iframeErrorMeta.httpStatus ? `HTTP: ${iframeErrorMeta.httpStatus}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {!iframeUrl ? (
                <div className="text-center py-4 space-y-3">
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    PayTR 3D Secure kart ödeme ekranını bu pencere içinde açarak müşterinin kartından anında tahsilat alabilirsiniz.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartIframePayment}
                    disabled={isLoadingIframe || parsedAmount <= 0}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-sm inline-flex items-center gap-2 transition-colors"
                  >
                    {isLoadingIframe ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        PayTR Güvenli Form Yükleniyor...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        PayTR 3D Secure Ödeme Ekranını Aç
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                    <span className="font-mono">İşlem No: {iframeOid}</span>
                    <div className="flex items-center gap-2">
                      {isTestMode && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          TEST MODU
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIframeUrl('');
                          setIframeOid('');
                          setIframeStatus('idle');
                        }}
                        className="text-indigo-600 hover:underline font-medium"
                      >
                        Tutarı Değiştir
                      </button>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                    <iframe
                      src={iframeUrl}
                      title="PayTR 3D Secure Ödeme"
                      className="w-full h-[460px] border-0"
                      allow="payment *"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Payment Link Creation & Customer Delivery */}
          {activeTab === 'link' && (
            <div className="space-y-4">
              {!linkResult ? (
                <div className="text-center py-3 space-y-3">
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Müşteriye özel PayTR ödeme bağlantısı oluşturun; WhatsApp, E-Posta veya QR kod ile anında gönderin. Ödeme yapıldığında cari bakiye ve kasa otomatik güncellenir.
                  </p>
                  <button
                    type="button"
                    onClick={handleGeneratePaymentLink}
                    disabled={isCreatingLink || parsedAmount <= 0}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-sm inline-flex items-center gap-2 transition-colors"
                  >
                    {isCreatingLink ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Ödeme Linki Oluşturuluyor...
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        PayTR Ödeme Linki Oluştur
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Ödeme Linki Hazır
                      </span>
                      <span className="text-[11px] font-mono text-emerald-800">
                        Ref: {linkResult.merchantOid}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={linkResult.linkUrl}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-emerald-300 rounded-lg text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Kopyalandı' : 'Kopyala'}
                      </button>
                    </div>

                    {linkResult.paytrLinkUrl && linkResult.hostedLinkUrl !== linkResult.paytrLinkUrl && (
                      <div className="text-[11px] text-emerald-800">
                        Markalı Ödeme Sayfası:{' '}
                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboard(linkResult.hostedLinkUrl);
                            toast.success('Markalı ödeme linki kopyalandı.');
                          }}
                          className="underline font-mono"
                        >
                          {linkResult.hostedLinkUrl}
                        </button>
                      </div>
                    )}

                    {linkResult.warning && (
                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Not: PayTR Link API yerine markalı PayTR iFrame ödeme sayfanız kullanıldı ({linkResult.warning}).
                      </div>
                    )}
                  </div>

                  {/* QR + Send Channels */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                    <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col items-center justify-center">
                      <QRCodeSVG value={linkResult.linkUrl} size={116} level="M" />
                      <span className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1">
                        <QrCode className="w-3 h-3" /> QR ile Öde
                      </span>
                    </div>

                    <div className="sm:col-span-2 space-y-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Özel Mesaj Notu (İsteğe Bağlı)
                        </label>
                        <textarea
                          rows={2}
                          value={customMessage}
                          onChange={(e) => setCustomMessage(e.target.value)}
                          placeholder="Boş bırakırsanız standart ödeme linki mesajı gönderilir..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleSendViaChannel('whatsapp')}
                          disabled={isSendingWhatsapp}
                          className="px-3.5 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {isSendingWhatsapp ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <MessageCircle className="w-3.5 h-3.5" />
                          )}
                          WhatsApp ile Gönder
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendViaChannel('email')}
                          disabled={isSendingEmail}
                          className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {isSendingEmail ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          E-Posta ile Gönder
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            PayTR 256-bit SSL &amp; HMAC-SHA256 Bildirim Doğrulaması Aktif
          </span>
          <div className="flex items-center gap-2">
            {linkResult && (
              <button
                type="button"
                onClick={() => setLinkResult(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" />
                Yeni Link
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Kapat
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
