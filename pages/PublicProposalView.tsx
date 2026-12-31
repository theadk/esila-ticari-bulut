import React, { useEffect, useState } from 'react';
import { useAppStore } from '../lib/store';
import { Proposal, ProposalStatus } from '../types';
import { CheckCircle, XCircle, CreditCard, Landmark, FileText, ShieldCheck, Loader2, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { PaytrSuccessReceipt } from '../components/PaytrSuccessReceipt';

interface Props {
  id: string;
  tenantId: string;
}

export const PublicProposalView: React.FC<Props> = ({ id, tenantId }) => {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'pos' | 'havale' | null>(null);

  // PayTR Live iFrame state
  const [payerEmail, setPayerEmail] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [payerName, setPayerName] = useState('');
  const [paytrLoading, setPaytrLoading] = useState(false);
  const [paytrIframeUrl, setPaytrIframeUrl] = useState('');
  const [paytrError, setPaytrError] = useState('');
  const [paytrPaid, setPaytrPaid] = useState(false);
  const [paytrReceiptInfo, setPaytrReceiptInfo] = useState<{
    merchantOid?: string;
    paidAt?: string;
    amount?: number;
    currency?: string;
    paymentType?: string;
    installmentCount?: number;
  } | null>(null);

  const [publicCompanyInfo, setPublicCompanyInfo] = useState<{
    companyName?: string;
    bankAccounts?: Array<{ id: string; bankName?: string; name?: string; iban?: string }>;
  } | null>(null);

  // Fallback to local store if not an API driven component
  const store = useAppStore();

  useEffect(() => {
    const fetchProposal = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/proposals/${encodeURIComponent(id)}/public?tenantId=${encodeURIComponent(tenantId)}`
        );
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();
        const found = data?.proposal || null;
        if (found) {
          if (typeof found.items === 'string') found.items = JSON.parse(found.items);
          setProposal(found);
          setPayerName(found.customerName || '');
          if (data?.company) {
            setPublicCompanyInfo(data.company);
          }
        } else {
          setError('Teklif bulunamadı.');
        }
      } catch (err) {
        console.error(err);
        const localProposal = store.proposals.find(p => p.id === id);
        if (localProposal) {
          setProposal(localProposal);
          setPayerName(localProposal.customerName || '');
        } else {
          setError('Teklif bulunamadı.');
        }
      } finally {
        setLoading(false);
      }
    };
    
    fetchProposal();
  }, [id, tenantId, store.proposals]);

  // Listen for PayTR return page postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== 'PAYTR_RESULT') return;
      if (data.status === 'success') {
        setPaytrPaid(true);
        setPaytrIframeUrl('');
        setPaytrReceiptInfo((prev) => ({
          merchantOid: data.merchantOid || prev?.merchantOid,
          paidAt: data.paidAt || new Date().toISOString(),
          amount: data.amount ? Number(data.amount) : prev?.amount,
          currency: data.currency || prev?.currency,
          paymentType: data.paymentType || prev?.paymentType,
          installmentCount: data.installmentCount ?? prev?.installmentCount,
        }));
        toast.success('Ödemeniz PayTR üzerinden başarıyla alındı!');
      } else if (data.status === 'fail' || data.status === 'failed') {
        setPaytrError('Ödeme işlemi tamamlanamadı veya iptal edildi. Tekrar deneyebilirsiniz.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleStartPaytrPayment = async () => {
    if (!proposal) return;
    setPaytrLoading(true);
    setPaytrError('');
    try {
      const res = await fetch(`/api/paytr/public/proposal/${encodeURIComponent(proposal.id)}/iframe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': tenantId,
        },
        body: JSON.stringify({
          tenantId,
          name: payerName.trim() || proposal.customerName,
          email: payerEmail.trim(),
          phone: payerPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.iframeUrl) {
        setPaytrError(data?.error || 'PayTR ödeme oturumu başlatılamadı.');
        return;
      }
      setPaytrIframeUrl(data.iframeUrl);
      if (data.merchantOid) {
        setPaytrReceiptInfo({ merchantOid: data.merchantOid });
      }
    } catch {
      setPaytrError('PayTR sunucusuna bağlanırken bir hata oluştu.');
    } finally {
      setPaytrLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!proposal) return;
    const updated = { ...proposal, status: ProposalStatus.ACCEPTED, updatedAt: new Date().toISOString() };
    
    try {
      const res = await fetch(`/api/proposals/${encodeURIComponent(proposal.id)}/public-response`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tenantId, status: ProposalStatus.ACCEPTED })
      });
      
      if (res.ok) {
        setProposal(updated);
        const newProposals = store.proposals.map(p => p.id === updated.id ? updated : p);
        store.setProposals(newProposals);
        toast.success('Teklif başarıyla onaylandı!');
      } else {
        toast.error('Onaylanırken bir hata oluştu.');
      }
    } catch {
      toast.error('Bağlantı hatası.');
    }
  };

  const handleReject = async () => {
    if (!proposal) return;
    const updated = { ...proposal, status: ProposalStatus.REJECTED, updatedAt: new Date().toISOString() };
    
    try {
      const res = await fetch(`/api/proposals/${encodeURIComponent(proposal.id)}/public-response`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tenantId, status: ProposalStatus.REJECTED })
      });
      
      if (res.ok) {
        setProposal(updated);
        const newProposals = store.proposals.map(p => p.id === updated.id ? updated : p);
        store.setProposals(newProposals);
        toast.success('Teklif reddedildi.');
      } else {
        toast.error('Reddedilirken bir hata oluştu.');
      }
    } catch {
      toast.error('Bağlantı hatası.');
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500">Yükleniyor...</div>;
  }

  if (error || !proposal) {
    return <div className="min-h-screen flex items-center justify-center bg-gray-50 text-red-500">{error || 'Hata'}</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl overflow-hidden flex flex-col md:flex-row">
        
        {/* Left Side: Proposal Details */}
        <div className="flex-1 p-6 md:p-10 border-r border-gray-100 bg-white">
          <div className="flex items-center gap-3 mb-8">
            <div className="bg-emerald-100 p-3 rounded-xl text-emerald-600">
              <FileText size={32} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">Teklif Detayı</h1>
              <p className="text-gray-500">#{proposal.id} - {proposal.customerName}</p>
            </div>
          </div>

          <div className="space-y-4 mb-8">
            <div className="flex justify-between pb-4 border-b border-gray-100">
              <span className="text-gray-500">Tarih</span>
              <span className="font-medium text-gray-800">{new Date(proposal.date).toLocaleDateString('tr-TR')}</span>
            </div>
            <div className="flex justify-between pb-4 border-b border-gray-100">
              <span className="text-gray-500">Geçerlilik</span>
              <span className="font-medium text-gray-800">{new Date(proposal.validUntil).toLocaleDateString('tr-TR')}</span>
            </div>
            <div className="flex justify-between pb-4 border-b border-gray-100">
              <span className="text-gray-500">Durum</span>
              <span className={`font-medium ${proposal.status === ProposalStatus.ACCEPTED ? 'text-emerald-600' : proposal.status === ProposalStatus.REJECTED ? 'text-red-600' : 'text-yellow-600'}`}>
                {proposal.status}
              </span>
            </div>
          </div>

          <h3 className="font-bold text-gray-800 mb-4">Hizmet / Ürün Kalemleri</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm mb-6">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-3 rounded-l-lg">Açıklama</th>
                  <th className="p-3 text-center">Miktar</th>
                  <th className="p-3 text-right rounded-r-lg">Tutar</th>
                </tr>
              </thead>
              <tbody>
                {(proposal.items || []).map((item, index) => {
                  const netPrice = item.price * (1 - item.discountRate / 100);
                  const curCode = (proposal.currency || 'TRY').toUpperCase();
                  const curLabel = curCode === 'TRY' ? 'TL' : curCode;
                  return (
                    <tr key={index} className="border-b border-gray-50">
                      <td className="p-3 text-gray-800 font-medium">
                        {item.productName}
                        {item.discountRate > 0 && <span className="text-xs text-gray-400 block">(-%{item.discountRate} İndirim)</span>}
                      </td>
                      <td className="p-3 text-center text-gray-600 tabular-nums">{item.quantity} {item.unit || 'Adet'}</td>
                      <td className="p-3 text-right font-medium text-gray-800 tabular-nums">
                        {Number((netPrice * item.quantity) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {curLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(() => {
            const curCode = (proposal.currency || 'TRY').toUpperCase();
            const curLabel = curCode === 'TRY' ? 'TL' : curCode;
            const rate = curCode === 'TRY' ? 1 : Number(proposal.exchangeRate || 1);
            return (
              <div className="bg-gray-50 rounded-xl p-4 space-y-2 tabular-nums">
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Ara Toplam:</span>
                  <span>{Number((proposal.subTotal - proposal.discountTotal) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {curLabel}</span>
                </div>
                <div className="flex justify-between text-sm text-gray-600">
                  <span>KDV:</span>
                  <span>{Number(proposal.taxTotal || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {curLabel}</span>
                </div>
                <div className="flex justify-between text-lg font-bold text-gray-800 pt-2 border-t border-gray-200 mt-2">
                  <span>Genel Toplam:</span>
                  <span className="text-emerald-600">{(proposal.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} {curLabel}</span>
                </div>
                {curCode !== 'TRY' && rate > 0 && (
                  <div className="flex justify-between text-xs text-gray-500 pt-1">
                    <span>TL Karşılığı (Kur: {rate.toFixed(4)}):</span>
                    <span className="font-medium text-gray-700">
                      {((Number(proposal.total) || 0) * rate).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {(proposal.paymentTerms || proposal.deliveryTerms || proposal.notes) && (
            <div className="mt-5 pt-4 border-t border-gray-100 space-y-1.5 text-xs text-gray-600">
              {proposal.paymentTerms && (
                <p><strong className="text-gray-800">Ödeme Koşulu:</strong> {proposal.paymentTerms}</p>
              )}
              {proposal.deliveryTerms && (
                <p><strong className="text-gray-800">Teslimat Koşulu:</strong> {proposal.deliveryTerms}</p>
              )}
              {proposal.notes && (
                <p className="whitespace-pre-line pt-1"><strong className="text-gray-800">Notlar:</strong> {proposal.notes}</p>
              )}
            </div>
          )}
        </div>

        {/* Right Side: Actions & Payment */}
        <div className="w-full md:w-[440px] bg-gray-50 p-6 md:p-8 flex flex-col justify-center">
          
          {proposal.status === ProposalStatus.PENDING ? (
            <div className="space-y-4">
               <h3 className="text-xl font-bold text-gray-800 mb-2">Kararınız</h3>
               <p className="text-sm text-gray-500 mb-6">Teklifi inceledikten sonra onaylayabilir veya reddedebilirsiniz. Onayladıktan sonra PayTR ile güvenli online ödeme yapabilirsiniz.</p>
               
               <button onClick={handleApprove} className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all hover:scale-[1.02]">
                 <CheckCircle size={20} />
                 Teklifi Onayla
               </button>
               
               <button onClick={handleReject} className="w-full py-4 bg-white border border-red-200 text-red-600 hover:bg-red-50 rounded-xl font-bold flex items-center justify-center gap-2 transition-all">
                 <XCircle size={20} />
                 Teklifi Reddet
               </button>
            </div>
          ) : proposal.status === ProposalStatus.ACCEPTED ? (
            <div className="space-y-5">
               <div className="bg-emerald-100 text-emerald-800 p-4 rounded-xl flex items-center gap-3">
                 <CheckCircle size={24} className="text-emerald-600 shrink-0" />
                 <div>
                    <p className="font-bold">Teklif Onaylandı</p>
                    <p className="text-sm opacity-90">Bizi tercih ettiğiniz için teşekkür ederiz.</p>
                 </div>
               </div>

               {paytrPaid ? (
                 <PaytrSuccessReceipt
                   compact
                   amount={Number(paytrReceiptInfo?.amount || proposal.total || 0)}
                   currency={paytrReceiptInfo?.currency || proposal.currency || 'TL'}
                   merchantOid={paytrReceiptInfo?.merchantOid}
                   paidAt={paytrReceiptInfo?.paidAt}
                   title={`Teklif #${proposal.id} Ödemesi`}
                   moduleLabel="Teklif Ödemesi"
                   entityRef={proposal.id}
                   customerName={payerName || proposal.customerName}
                   customerEmail={payerEmail}
                   customerPhone={payerPhone}
                   companyName={publicCompanyInfo?.companyName || store.settings?.companyName}
                   paymentType={paytrReceiptInfo?.paymentType}
                   installmentCount={paytrReceiptInfo?.installmentCount}
                   accountingSummary={{
                     note: 'Teklif ödemeniz onaylandı ve kayıtlara işlendi',
                   }}
                 />
               ) : (
                 <div className="pt-2">
                    <h3 className="font-bold text-gray-800 mb-3">Ödeme Yöntemi Seçin</h3>
                    
                    <div className="space-y-2.5">
                       <button 
                         onClick={() => setPaymentMethod('pos')}
                         className={`w-full p-4 rounded-xl border-2 flex items-center gap-4 transition-all ${paymentMethod === 'pos' ? 'border-indigo-500 bg-indigo-50/70' : 'border-gray-200 bg-white hover:border-indigo-200'}`}
                       >
                         <div className={`p-2 rounded-lg ${paymentMethod === 'pos' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                           <CreditCard size={22} />
                         </div>
                         <div className="text-left flex-1">
                            <p className="font-bold text-gray-800">PayTR ile Online Öde</p>
                            <p className="text-xs text-indigo-600 font-medium mt-0.5 flex items-center gap-1">
                              <ShieldCheck size={13} /> 3D Secure Kredi / Banka Kartı &amp; Taksit
                            </p>
                         </div>
                       </button>
                       
                       <button 
                         onClick={() => setPaymentMethod('havale')}
                         className={`w-full p-4 rounded-xl border-2 flex items-center gap-4 transition-all ${paymentMethod === 'havale' ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 bg-white hover:border-emerald-200'}`}
                       >
                         <div className={`p-2 rounded-lg ${paymentMethod === 'havale' ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
                           <Landmark size={22} />
                         </div>
                         <div className="text-left">
                            <p className="font-bold text-gray-800">Havale / EFT</p>
                            <p className="text-xs text-gray-500 mt-0.5">Banka hesaplarına transfer</p>
                         </div>
                       </button>
                    </div>

                    {paymentMethod === 'havale' && (
                      <div className="mt-4 bg-white p-4 rounded-xl border border-gray-200 text-sm animate-fade-in">
                         <p className="font-bold text-gray-800 mb-2">Banka Hesap Bilgilerimiz</p>
                         <div className="space-y-2 text-gray-600">
                            <p><strong>Alıcı:</strong> {publicCompanyInfo?.companyName || store.settings?.companyName || 'Esila Ticari'}</p>
                            {(() => {
                              const banks = (publicCompanyInfo?.bankAccounts && publicCompanyInfo.bankAccounts.length > 0)
                                ? publicCompanyInfo.bankAccounts
                                : (store.bankAccounts || []);
                              return banks.length > 0 ? (
                                banks.slice(0, 2).map((b: any) => (
                                  <div key={b.id} className="pt-1 border-t border-gray-100">
                                    <p><strong>Banka:</strong> {b.bankName || b.name}</p>
                                    {b.iban && <p className="font-mono text-xs">{b.iban}</p>}
                                  </div>
                                ))
                              ) : (
                                <p className="text-xs text-gray-500">Güncel IBAN bilgisi için lütfen işletme ile iletişime geçin.</p>
                              );
                            })()}
                            <p className="mt-2 text-xs text-gray-500 italic">Lütfen açıklama kısmına <strong>{proposal.id}</strong> numaralı teklif kodunu yazmayı unutmayın.</p>
                         </div>
                      </div>
                    )}

                    {paymentMethod === 'pos' && (
                      <div className="mt-4 bg-white p-4 rounded-xl border border-indigo-200 text-sm animate-fade-in space-y-3">
                        {!paytrIframeUrl ? (
                          <>
                            <div className="space-y-2.5">
                              <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">Ad Soyad / Ünvan</label>
                                <input
                                  type="text"
                                  value={payerName}
                                  onChange={(e) => setPayerName(e.target.value)}
                                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                  placeholder="Ad Soyad"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">E-posta (Makbuz için)</label>
                                <input
                                  type="email"
                                  value={payerEmail}
                                  onChange={(e) => setPayerEmail(e.target.value)}
                                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                  placeholder="ornek@firma.com"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">Telefon</label>
                                <input
                                  type="tel"
                                  value={payerPhone}
                                  onChange={(e) => setPayerPhone(e.target.value)}
                                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                  placeholder="05XX XXX XX XX"
                                />
                              </div>
                            </div>

                            {paytrError && (
                              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2">
                                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                                <span>{paytrError}</span>
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={paytrLoading}
                              onClick={handleStartPaytrPayment}
                              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
                            >
                              {paytrLoading ? <Loader2 size={18} className="animate-spin" /> : <CreditCard size={18} />}
                              {paytrLoading
                                ? 'PayTR Hazırlanıyor...'
                                : `${(proposal.total || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL Güvenli Öde`}
                            </button>
                          </>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs text-indigo-700 bg-indigo-50 px-3 py-2 rounded-lg">
                              <span className="flex items-center gap-1.5 font-medium">
                                <ShieldCheck size={14} /> PayTR 256-Bit SSL Güvenli Ödeme
                              </span>
                              <button
                                type="button"
                                onClick={() => setPaytrIframeUrl('')}
                                className="text-indigo-600 hover:underline font-medium"
                              >
                                Geri
                              </button>
                            </div>
                            <iframe
                              src={paytrIframeUrl}
                              title="PayTR Güvenli Ödeme"
                              className="w-full h-[460px] border border-gray-200 rounded-lg bg-white"
                              allow="payment *"
                            />
                          </div>
                        )}
                      </div>
                    )}
                 </div>
               )}
            </div>
          ) : (
             <div className="bg-red-50 text-red-800 p-4 rounded-xl flex items-center gap-3">
               <XCircle size={24} className="text-red-500 shrink-0" />
               <div>
                  <p className="font-bold">Teklif Reddedildi</p>
                  <p className="text-sm opacity-90">İlginiz için teşekkür ederiz.</p>
               </div>
             </div>
          )}
          
        </div>
      </div>
    </div>
  );
};
