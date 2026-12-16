import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  Building2,
  Receipt,
  Phone,
  Mail,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface PublicPaymentViewProps {
  linkId: string;
}

interface PublicPaymentData {
  id: string;
  linkId: string;
  merchantOid: string;
  module: string;
  title: string;
  description?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  amount: number;
  currency: string;
  status: string;
  paidAt?: string | null;
  basket?: Array<{ name: string; price: number; quantity: number }>;
  companyName?: string;
  companyLogo?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyAddress?: string;
  paytrEnabled?: boolean;
  testMode?: boolean;
  maxInstallment?: number;
}

const MODULE_LABELS: Record<string, string> = {
  cari: 'Cari Hesap Tahsilatı',
  teklif: 'Teklif Ödemesi',
  hizlisatis: 'Hızlı Satış Ödemesi',
  ariza: 'Teknik Servis / Arıza Ödemesi',
  genel: 'Online Tahsilat',
};

export const PublicPaymentView: React.FC<PublicPaymentViewProps> = ({ linkId }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payment, setPayment] = useState<PublicPaymentData | null>(null);

  const [payerName, setPayerName] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [payerPhone, setPayerPhone] = useState('');

  const [startingPaytr, setStartingPaytr] = useState(false);
  const [iframeUrl, setIframeUrl] = useState('');
  const [paytrError, setPaytrError] = useState('');
  const [paidSuccess, setPaidSuccess] = useState(false);

  const loadPayment = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/paytr/public/link/${encodeURIComponent(linkId)}`);
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.payment) {
        setError(data?.error || 'Ödeme bağlantısı bulunamadı veya geçersiz.');
        return;
      }
      const p: PublicPaymentData = {
        ...data.payment,
        companyName: data.company?.companyName || data.payment.companyName || 'Esila Ticari',
        companyLogo: data.company?.companyLogo || data.payment.companyLogo || '',
        companyPhone: data.company?.phone || data.payment.companyPhone || '',
        companyEmail: data.company?.email || data.payment.companyEmail || '',
        companyAddress: data.company?.address || data.payment.companyAddress || '',
        paytrEnabled: data.paytrReady !== false,
        testMode: Boolean(data.testMode),
      };
      setPayment(p);
      setPayerName(p.customerName || '');
      setPayerEmail(p.customerEmail || '');
      setPayerPhone(p.customerPhone || '');
      if (p.status === 'success') {
        setPaidSuccess(true);
      }
    } catch {
      setError('Ödeme bilgileri yüklenirken bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayment();
  }, [linkId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || msg.type !== 'PAYTR_RESULT') return;
      if (msg.status === 'success') {
        setPaidSuccess(true);
        setIframeUrl('');
        toast.success('Ödemeniz PayTR 3D Secure ile başarıyla tamamlandı!');
      } else if (msg.status === 'fail') {
        setPaytrError('Ödeme işlemi başarısız oldu veya iptal edildi. Kart bilgilerinizi kontrol ederek tekrar deneyebilirsiniz.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleStartPaytr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    setStartingPaytr(true);
    setPaytrError('');
    try {
      const res = await fetch(`/api/paytr/public/link/${encodeURIComponent(linkId)}/iframe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payerName.trim() || payment.customerName || 'Müşteri',
          email: payerEmail.trim(),
          phone: payerPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.iframeUrl) {
        setPaytrError(data?.error || 'PayTR ödeme oturumu başlatılamadı.');
        return;
      }
      setIframeUrl(data.iframeUrl);
    } catch {
      setPaytrError('PayTR sunucusuna bağlanırken bir hata oluştu.');
    } finally {
      setStartingPaytr(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 flex flex-col items-center gap-3 max-w-sm w-full">
          <Loader2 size={32} className="animate-spin text-indigo-600" />
          <p className="text-slate-600 font-medium">Ödeme bilgileri yükleniyor...</p>
        </div>
      </div>
    );
  }

  if (error || !payment) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-red-100 p-8 max-w-md w-full text-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <AlertCircle size={28} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Ödeme Linki Bulunamadı</h1>
          <p className="text-sm text-slate-600">{error || 'Bu ödeme bağlantısı geçersiz veya süresi dolmuş olabilir.'}</p>
        </div>
      </div>
    );
  }

  const currencyLabel = payment.currency === 'USD' ? '$' : payment.currency === 'EUR' ? '€' : payment.currency === 'GBP' ? '£' : 'TL';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Merchant Header */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {payment.companyLogo ? (
              <img
                src={payment.companyLogo}
                alt={payment.companyName || 'Firma Logosu'}
                className="h-12 w-auto max-w-[140px] object-contain rounded-lg"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Building2 size={24} />
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">{payment.companyName || 'Esila Ticari'}</h1>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-emerald-600" />
                PayTR 256-Bit SSL &amp; 3D Secure Güvenli Ödeme Sayfası
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
              <Receipt size={13} />
              {MODULE_LABELS[payment.module] || 'Online Ödeme'}
            </span>
            {Boolean(payment.testMode) && (
              <span className="block text-[11px] text-amber-600 font-medium mt-1">Test Modu Aktif</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Left: Payment Summary */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 space-y-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Ödeme Özeti</p>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{payment.title || 'Online Ödeme'}</h2>
                {payment.description && (
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{payment.description}</p>
                )}
              </div>

              {Array.isArray(payment.basket) && payment.basket.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Kalemler</p>
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {payment.basket.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-sm gap-2">
                        <span className="text-slate-700 truncate">
                          {item.name} <span className="text-slate-400">×{item.quantity}</span>
                        </span>
                        <span className="font-medium text-slate-900 shrink-0">
                          {Number((item.price || 0) * (item.quantity || 1)).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {currencyLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-slate-600">Ödenecek Tutar</span>
                  <span className="text-2xl font-extrabold text-indigo-700">
                    {Number(payment.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {currencyLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 font-mono">Referans: {payment.merchantOid}</p>
              </div>

              {(payment.companyPhone || payment.companyEmail) && (
                <div className="border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-1">
                  <p className="font-semibold text-slate-600">İşletme İletişim</p>
                  {payment.companyPhone && <p>{payment.companyPhone}</p>}
                  {payment.companyEmail && <p>{payment.companyEmail}</p>}
                </div>
              )}
            </div>
          </div>

          {/* Right: PayTR Checkout Area */}
          <div className="lg:col-span-3">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6">
              {paidSuccess || payment.status === 'success' ? (
                <div className="py-10 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 size={36} />
                  </div>
                  <div>
                    <h3 className="text-2xl font-bold text-slate-900">Ödeme Başarıyla Tamamlandı</h3>
                    <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
                      <strong>
                        {Number(payment.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {currencyLabel}
                      </strong>{' '}
                      tutarındaki ödemeniz PayTR 3D Secure ile güvenli şekilde alınmıştır.
                    </p>
                    {payment.paidAt && (
                      <p className="text-xs text-slate-400 mt-2">
                        İşlem Tarihi: {new Date(payment.paidAt).toLocaleString('tr-TR')}
                      </p>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-4 py-2 rounded-xl">
                    <ShieldCheck size={15} /> Cari ve kasa kayıtları otomatik güncellenmiştir.
                  </div>
                </div>
              ) : iframeUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between bg-indigo-50 border border-indigo-100 px-4 py-2.5 rounded-xl text-xs text-indigo-800">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Lock size={14} /> PayTR Güvenli Kart Ödeme Ekranı
                    </span>
                    <button
                      type="button"
                      onClick={() => setIframeUrl('')}
                      className="text-indigo-600 hover:underline font-semibold"
                    >
                      Bilgileri Düzenle
                    </button>
                  </div>
                  <iframe
                    src={iframeUrl}
                    title="PayTR 3D Secure Ödeme"
                    className="w-full h-[540px] border border-slate-200 rounded-xl bg-white"
                    allow="payment *"
                  />
                </div>
              ) : (
                <form onSubmit={handleStartPaytr} className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                    <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                      <CreditCard size={20} />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900">Kredi / Banka Kartı ile Öde</h3>
                      <p className="text-xs text-slate-500">Bilgilerinizi onaylayın ve PayTR 3D Secure ödeme ekranına geçin.</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1.5">
                        <User size={13} /> Ad Soyad / Firma Ünvanı
                      </label>
                      <input
                        type="text"
                        required
                        value={payerName}
                        onChange={(e) => setPayerName(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                        placeholder="Ad Soyad"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1.5">
                          <Mail size={13} /> E-posta Adresi
                        </label>
                        <input
                          type="email"
                          value={payerEmail}
                          onChange={(e) => setPayerEmail(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                          placeholder="ornek@firma.com"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1.5">
                          <Phone size={13} /> Telefon Numarası
                        </label>
                        <input
                          type="tel"
                          value={payerPhone}
                          onChange={(e) => setPayerPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                          placeholder="05XX XXX XX XX"
                        />
                      </div>
                    </div>
                  </div>

                  {paytrError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-start gap-2">
                      <AlertCircle size={17} className="shrink-0 mt-0.5" />
                      <span>{paytrError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={startingPaytr}
                    className="w-full py-3.5 px-6 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-bold text-base flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 transition-all"
                  >
                    {startingPaytr ? (
                      <>
                        <Loader2 size={20} className="animate-spin" />
                        PayTR Güvenli Ödeme Hazırlanıyor...
                      </>
                    ) : (
                      <>
                        <Lock size={18} />
                        {Number(payment.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {currencyLabel} — PayTR ile Güvenli Öde
                      </>
                    )}
                  </button>

                  <div className="pt-2 flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <ShieldCheck size={13} className="text-emerald-600" /> 3D Secure Doğrulama
                    </span>
                    <span className="flex items-center gap-1">
                      <Lock size={13} className="text-indigo-500" /> Kart Bilgileri Saklanmaz
                    </span>
                    <span>PCI-DSS Uyumlu PayTR Altyapısı</span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
