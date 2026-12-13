import React, { useState, useEffect } from 'react';
import { X, Printer, Download, FileText, ShoppingCart, CreditCard, Activity, CheckCircle, TrendingUp } from 'lucide-react';
import { Customer, Reconciliation } from '../types';
import { useAppStore } from '../lib/store';
import { apiFetch } from '../lib/api';
import { escapeHtml, printHtmlDocument, downloadHtmlAsPdf, wrapPrintableHtml } from '../lib/printUtils';
import toast from 'react-hot-toast';

interface CariRaporModalProps {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer | null;
}

export const CariRaporModal: React.FC<CariRaporModalProps> = ({ isOpen, onClose, customer }) => {
  const store = useAppStore();
  const [reconciliations, setReconciliations] = useState<Reconciliation[]>([]);
  const [loading, setLoading] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  useEffect(() => {
    if (isOpen && customer) {
      setLoading(true);
      apiFetch('/api/reconciliations')
        .then(res => res.json())
        .then(data => {
          setReconciliations(Array.isArray(data) ? data.filter((r: Reconciliation) => r.customerId === customer.id) : []);
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    }
  }, [isOpen, customer]);

  if (!isOpen || !customer) return null;

  const orders = store.orders.filter(o => o.customerId === customer.id);
  const proposals = store.proposals.filter(p => p.customerId === customer.id);
  const transactions = store.transactions.filter(t => t.customerId === customer.id);
  const tickets = store.serviceTickets.filter(t => t.customerId === customer.id);

  // Summaries
  const totalOrderAmount = orders.reduce((sum, o) => sum + (o.total || 0), 0);
  const totalProposalAmount = proposals.reduce((sum, p) => sum + (p.total || 0), 0);

  const buildReportBodyHtml = () => {
    const companyName = store.settings?.companyName || 'ESİLA TİCARİ';
    const recentTx = [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 20);

    const txRows =
      recentTx.length === 0
        ? `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #6b7280; border: 1px solid #e5e7eb;">Hesap hareketi bulunamadı.</td></tr>`
        : recentTx
            .map(
              (tx, i) => `
              <tr style="background: ${i % 2 === 1 ? '#f9fafb' : '#ffffff'};">
                <td style="padding: 7px 9px; border: 1px solid #e5e7eb;">${escapeHtml(new Date(tx.date).toLocaleDateString('tr-TR'))}</td>
                <td style="padding: 7px 9px; border: 1px solid #e5e7eb; font-weight: 600;">${escapeHtml(tx.type)}</td>
                <td style="padding: 7px 9px; border: 1px solid #e5e7eb;">${escapeHtml(tx.description || '-')}</td>
                <td style="padding: 7px 9px; border: 1px solid #e5e7eb; text-align: right; font-weight: 700; color: ${tx.type === 'Satış' || tx.type === 'Alış' ? '#b91c1c' : '#047857'};">
                  ${escapeHtml((Number(tx.amount) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺
                </td>
              </tr>`
            )
            .join('');

    const orderRows =
      orders.length === 0
        ? `<tr><td colspan="3" style="padding: 10px; text-align: center; color: #6b7280; border: 1px solid #e5e7eb;">Kayıt bulunamadı.</td></tr>`
        : orders
            .slice(0, 10)
            .map(
              (o) => `
              <tr>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb;">${escapeHtml(new Date(o.date).toLocaleDateString('tr-TR'))}</td>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb;">${escapeHtml(o.status)}</td>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb; text-align: right; font-weight: 600;">${escapeHtml((Number(o.total) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</td>
              </tr>`
            )
            .join('');

    const proposalRows =
      proposals.length === 0
        ? `<tr><td colspan="3" style="padding: 10px; text-align: center; color: #6b7280; border: 1px solid #e5e7eb;">Kayıt bulunamadı.</td></tr>`
        : proposals
            .slice(0, 10)
            .map(
              (p) => `
              <tr>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb;">${escapeHtml(new Date(p.date).toLocaleDateString('tr-TR'))}</td>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb;">${escapeHtml(p.status)}</td>
                <td style="padding: 6px 8px; border: 1px solid #e5e7eb; text-align: right; font-weight: 600;">${escapeHtml((Number(p.total) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</td>
              </tr>`
            )
            .join('');

    const bal = Number(customer.balance) || 0;
    return `
      <div style="padding: 26px; background: #ffffff; color: #111827; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1f2937; padding-bottom: 14px; margin-bottom: 18px;">
          <div>
            <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: #111827;">${escapeHtml(companyName)}</h1>
            <div style="font-size: 14px; color: #4b5563; margin-top: 3px;">Kapsamlı Cari Raporu</div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 15px; font-weight: 700;">${escapeHtml(customer.companyName || customer.name)}</div>
            <div style="font-size: 11px; color: #4b5563;">Telefon: ${escapeHtml(customer.phone || '-')}</div>
            <div style="font-size: 11px; color: #6b7280;">Rapor Tarihi: ${escapeHtml(new Date().toLocaleDateString('tr-TR'))}</div>
          </div>
        </div>

        <div style="display: flex; gap: 10px; margin-bottom: 18px;">
          <div style="flex: 1; padding: 10px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb;">
            <div style="font-size: 11px; color: #6b7280;">Teklifler (${proposals.length})</div>
            <div style="font-size: 15px; font-weight: 700; margin-top: 2px;">${escapeHtml(totalProposalAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</div>
          </div>
          <div style="flex: 1; padding: 10px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb;">
            <div style="font-size: 11px; color: #6b7280;">Siparişler (${orders.length})</div>
            <div style="font-size: 15px; font-weight: 700; margin-top: 2px;">${escapeHtml(totalOrderAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</div>
          </div>
          <div style="flex: 1; padding: 10px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb;">
            <div style="font-size: 11px; color: #6b7280;">Arıza & Servis</div>
            <div style="font-size: 15px; font-weight: 700; margin-top: 2px;">${tickets.length} kayıt</div>
          </div>
          <div style="flex: 1; padding: 10px; border: 1px solid #bfdbfe; border-radius: 8px; background: #eff6ff;">
            <div style="font-size: 11px; color: #1e40af;">Güncel Bakiye</div>
            <div style="font-size: 15px; font-weight: 800; color: ${bal >= 0 ? '#047857' : '#b91c1c'}; margin-top: 2px;">${escapeHtml(bal.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</div>
          </div>
        </div>

        <div style="display: flex; gap: 14px; margin-bottom: 18px;">
          <div style="flex: 1;">
            <div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">Son Teklifler</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
              <thead><tr style="background: #f3f4f6;"><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: left;">Tarih</th><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: left;">Durum</th><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: right;">Tutar</th></tr></thead>
              <tbody>${proposalRows}</tbody>
            </table>
          </div>
          <div style="flex: 1;">
            <div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">Son Siparişler</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
              <thead><tr style="background: #f3f4f6;"><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: left;">Tarih</th><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: left;">Durum</th><th style="padding: 6px 8px; border: 1px solid #d1d5db; text-align: right;">Tutar</th></tr></thead>
              <tbody>${orderRows}</tbody>
            </table>
          </div>
        </div>

        <div style="font-size: 13px; font-weight: 700; margin-bottom: 6px;">Son Hesap Hareketleri</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead>
            <tr style="background: #1f2937; color: #ffffff;">
              <th style="padding: 7px 9px; border: 1px solid #1f2937; text-align: left; width: 95px;">Tarih</th>
              <th style="padding: 7px 9px; border: 1px solid #1f2937; text-align: left; width: 100px;">İşlem Türü</th>
              <th style="padding: 7px 9px; border: 1px solid #1f2937; text-align: left;">Açıklama</th>
              <th style="padding: 7px 9px; border: 1px solid #1f2937; text-align: right; width: 115px;">Tutar</th>
            </tr>
          </thead>
          <tbody>${txRows}</tbody>
        </table>
      </div>
    `;
  };

  const handlePrint = async () => {
    await printHtmlDocument(
      wrapPrintableHtml(`Cari Raporu - ${customer.companyName || customer.name}`, buildReportBodyHtml(), 'portrait')
    );
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    const toastId = toast.loading('Cari raporu PDF hazırlanıyor...');
    try {
      const safeName = (customer.companyName || customer.name || 'Cari')
        .replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]+/g, '_')
        .slice(0, 60);
      await downloadHtmlAsPdf(buildReportBodyHtml(), `Cari_Rapor_${safeName}.pdf`, 'portrait');
      toast.success('PDF başarıyla indirildi.', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('PDF oluşturulurken hata oluştu.', { id: toastId });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="print-target fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4 sm:p-6 animate-fade-in print:bg-white print:p-0 print:block">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col print:shadow-none print:max-w-full print:rounded-none print:h-auto overflow-hidden">
        {/* Header */}
        <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50 print:hidden">
          <div>
            <h2 className="text-2xl font-bold text-gray-800">Cari Raporu</h2>
            <p className="text-gray-500 mt-1">{customer.companyName || customer.name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button 
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2 bg-gray-800 text-white hover:bg-gray-900 rounded-lg transition-colors font-medium text-sm"
            >
              <Printer size={16} />
              <span className="hidden sm:inline">Yazdır</span>
            </button>
            <button 
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 rounded-lg transition-colors font-medium text-sm"
            >
              <Download size={16} />
              <span className="hidden sm:inline">{isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}</span>
            </button>
            <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
              <X size={24} />
            </button>
          </div>
        </div>

        {/* Print Header */}
        <div className="hidden print:block p-8 border-b-2 border-gray-800 mb-8">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-3xl font-bold text-black mb-2">{store.settings.companyName || 'ESİLA TİCARİ'}</h1>
              <h2 className="text-xl text-gray-700">Kapsamlı Cari Raporu</h2>
            </div>
            <div className="text-right">
              <p className="font-bold text-lg">{customer.companyName || customer.name}</p>
              <p className="text-sm mt-1">Telefon: {customer.phone || '-'}</p>
              <p className="text-sm">Rapor Tarihi: {new Date().toLocaleDateString('tr-TR')}</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-8 bg-gray-50/30 print:bg-white print:p-0">
          
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-4">
            <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm print:border-gray-300">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-lg print:bg-transparent print:p-0"><FileText size={20} /></div>
                <h3 className="font-semibold text-gray-700">Teklifler</h3>
              </div>
              <p className="text-2xl font-bold text-gray-900">{proposals.length}</p>
              <p className="text-sm text-gray-500 mt-1">Toplam: {totalProposalAmount.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm print:border-gray-300">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg print:bg-transparent print:p-0"><ShoppingCart size={20} /></div>
                <h3 className="font-semibold text-gray-700">Siparişler</h3>
              </div>
              <p className="text-2xl font-bold text-gray-900">{orders.length}</p>
              <p className="text-sm text-gray-500 mt-1">Toplam: {totalOrderAmount.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm print:border-gray-300">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-orange-50 text-orange-600 rounded-lg print:bg-transparent print:p-0"><Activity size={20} /></div>
                <h3 className="font-semibold text-gray-700">Arıza & Servis</h3>
              </div>
              <p className="text-2xl font-bold text-gray-900">{tickets.length}</p>
              <p className="text-sm text-gray-500 mt-1">Kayıtlı işlem</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm print:border-gray-300">
              <div className="flex items-center gap-3 mb-2">
                <div className={`p-2 rounded-lg print:bg-transparent print:p-0 ${customer.balance >= 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                  <TrendingUp size={20} />
                </div>
                <h3 className="font-semibold text-gray-700">Güncel Bakiye</h3>
              </div>
              <p className={`text-2xl font-bold ${customer.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {customer.balance.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}
              </p>
              <p className="text-sm text-gray-500 mt-1">{customer.balance >= 0 ? 'Alacaklısınız' : 'Borçlusunuz'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 print:block print:space-y-8">
            
            {/* Teklifler Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden print:mb-8">
              <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-2 print:bg-white print:border-b-2">
                <FileText className="text-gray-500" size={18} />
                <h3 className="font-semibold text-gray-800">Son Teklifler</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/50 text-gray-500 font-medium">
                    <tr>
                      <th className="px-5 py-3">Tarih</th>
                      <th className="px-5 py-3">Durum</th>
                      <th className="px-5 py-3 text-right">Tutar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {proposals.length > 0 ? proposals.slice(0, 5).map(p => (
                      <tr key={p.id}>
                        <td className="px-5 py-3 text-gray-600">{new Date(p.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{p.status}</span>
                        </td>
                        <td className="px-5 py-3 text-right font-medium">{p.total?.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={3} className="px-5 py-8 text-center text-gray-500">Kayıt bulunamadı.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Siparişler Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden print:mb-8">
              <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-2 print:bg-white print:border-b-2">
                <ShoppingCart className="text-gray-500" size={18} />
                <h3 className="font-semibold text-gray-800">Son Siparişler</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/50 text-gray-500 font-medium">
                    <tr>
                      <th className="px-5 py-3">Tarih</th>
                      <th className="px-5 py-3">Durum</th>
                      <th className="px-5 py-3 text-right">Tutar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {orders.length > 0 ? orders.slice(0, 5).map(o => (
                      <tr key={o.id}>
                        <td className="px-5 py-3 text-gray-600">{new Date(o.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{o.status}</span>
                        </td>
                        <td className="px-5 py-3 text-right font-medium">{o.total?.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={3} className="px-5 py-8 text-center text-gray-500">Kayıt bulunamadı.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Arıza & Servis Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden print:mb-8">
              <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-2 print:bg-white print:border-b-2">
                <Activity className="text-gray-500" size={18} />
                <h3 className="font-semibold text-gray-800">Son Arıza/Servis Kayıtları</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/50 text-gray-500 font-medium">
                    <tr>
                      <th className="px-5 py-3">Tarih</th>
                      <th className="px-5 py-3">Konu / Cihaz</th>
                      <th className="px-5 py-3">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {tickets.length > 0 ? tickets.slice(0, 5).map(t => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 text-gray-600">{new Date(t.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-5 py-3 text-gray-800 max-w-[150px] truncate">{t.deviceInfo || 'Belirtilmedi'}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{t.status}</span>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan={3} className="px-5 py-8 text-center text-gray-500">Kayıt bulunamadı.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mutabakatlar Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden print:mb-8">
              <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-2 print:bg-white print:border-b-2">
                <CheckCircle className="text-gray-500" size={18} />
                <h3 className="font-semibold text-gray-800">Mutabakat Kayıtları</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50/50 text-gray-500 font-medium">
                    <tr>
                      <th className="px-5 py-3">Tarih</th>
                      <th className="px-5 py-3 text-right">Bakiye</th>
                      <th className="px-5 py-3">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      <tr><td colSpan={3} className="px-5 py-8 text-center text-gray-500">Yükleniyor...</td></tr>
                    ) : reconciliations.length > 0 ? reconciliations.slice(0, 5).map(r => (
                      <tr key={r.id}>
                        <td className="px-5 py-3 text-gray-600">{new Date(r.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-5 py-3 text-right font-medium">
                          {r.balance.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})} 
                          <span className="text-xs text-gray-500 ml-1">({r.balanceType})</span>
                        </td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{r.status}</span>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan={3} className="px-5 py-8 text-center text-gray-500">Kayıt bulunamadı.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* Ödemeler / Hesap Hareketleri Summary */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden print:mb-8">
            <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-2 print:bg-white print:border-b-2">
              <CreditCard className="text-gray-500" size={18} />
              <h3 className="font-semibold text-gray-800">Son 10 Hesap Hareketi</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50/50 text-gray-500 font-medium">
                  <tr>
                    <th className="px-5 py-3">Tarih</th>
                    <th className="px-5 py-3">İşlem Türü</th>
                    <th className="px-5 py-3">Açıklama</th>
                    <th className="px-5 py-3 text-right">Tutar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {transactions.length > 0 ? [...transactions].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10).map(tx => (
                    <tr key={tx.id}>
                      <td className="px-5 py-3 text-gray-600">{new Date(tx.date).toLocaleDateString('tr-TR')}</td>
                      <td className="px-5 py-3">
                         <span className={`px-2 py-1 rounded-full text-xs font-medium ${tx.type === 'Satış' || tx.type === 'Alış' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                           {tx.type}
                         </span>
                      </td>
                      <td className="px-5 py-3 text-gray-600">{tx.description || '-'}</td>
                      <td className={`px-5 py-3 text-right font-medium ${tx.type === 'Satış' || tx.type === 'Alış' ? 'text-red-700' : 'text-emerald-700'}`}>
                        {tx.amount.toLocaleString('tr-TR', {style: 'currency', currency: 'TRY'})}
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan={4} className="px-5 py-8 text-center text-gray-500">Hesap hareketi bulunamadı.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
