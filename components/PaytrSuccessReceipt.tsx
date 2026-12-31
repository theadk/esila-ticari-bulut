import React, { useState } from 'react';
import {
  Check,
  Copy,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { copyToClipboard } from '../lib/utils';

export interface PaytrReceiptBasketItem {
  name: string;
  price: number;
  quantity: number;
}

export interface PaytrSuccessReceiptProps {
  amount: number;
  currency?: string;
  merchantOid?: string;
  paidAt?: string | null;
  title?: string;
  description?: string;
  moduleLabel?: string;
  entityRef?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  companyName?: string;
  companyLogo?: string;
  companyPhone?: string;
  companyEmail?: string;
  paymentType?: string;
  installmentCount?: number;
  testMode?: boolean;
  basket?: PaytrReceiptBasketItem[];
  accountingSummary?: {
    kasaPosted?: boolean;
    cariPosted?: boolean;
    note?: string;
  };
  compact?: boolean;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
}

function formatCurrencySymbol(currency?: string): string {
  const c = String(currency || 'TL').toUpperCase();
  if (c === 'USD') return '$';
  if (c === 'EUR') return '€';
  if (c === 'GBP') return '£';
  return '₺';
}

function formatPaymentMethod(paymentType?: string, installmentCount?: number): string {
  const typeNorm = String(paymentType || '').toLowerCase();
  const base =
    typeNorm === 'eft' || typeNorm === 'havale'
      ? 'Havale / EFT'
      : 'Kredi / Banka Kartı';
  const inst = Number(installmentCount || 0);
  if (inst > 1) return `${base} · ${inst} Taksit`;
  if (inst === 1) return `${base} · Tek Çekim`;
  return base;
}

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const PaytrSuccessReceipt: React.FC<PaytrSuccessReceiptProps> = ({
  amount,
  currency = 'TL',
  merchantOid,
  paidAt,
  title,
  description,
  moduleLabel,
  entityRef,
  customerName,
  customerEmail,
  customerPhone,
  companyName,
  companyLogo,
  companyPhone,
  companyEmail,
  paymentType,
  installmentCount,
  testMode,
  basket,
  accountingSummary,
  compact = false,
  primaryAction,
}) => {
  const [copiedRef, setCopiedRef] = useState(false);

  const symbol = formatCurrencySymbol(currency);
  const formattedAmount = Number(amount || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const resolvedDate = paidAt ? new Date(paidAt) : new Date();
  const formattedDate = Number.isNaN(resolvedDate.getTime())
    ? new Date().toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : resolvedDate.toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

  const paymentMethodText = formatPaymentMethod(paymentType, installmentCount);

  const handleCopyOid = async () => {
    if (!merchantOid) return;
    await copyToClipboard(merchantOid);
    setCopiedRef(true);
    toast.success('İşlem referans numarası kopyalandı.');
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const handlePrintReceipt = () => {
    // Render a crisp standalone receipt printout via a hidden iframe so it works seamlessly inside modals and embeds
    const itemsRows =
      Array.isArray(basket) && basket.length > 0
        ? `<div class="section">
            <div class="section-title">Ödeme Kalemleri</div>
            <table class="items">
              <thead><tr><th>Kalem</th><th class="num">Adet</th><th class="num">Tutar</th></tr></thead>
              <tbody>
                ${basket
                  .map(
                    (it) => `<tr>
                      <td>${escHtml(it.name)}</td>
                      <td class="num">${Number(it.quantity || 1)}</td>
                      <td class="num">${Number((it.price || 0) * (it.quantity || 1)).toLocaleString('tr-TR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} ${escHtml(symbol)}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>Ödeme Makbuzu${merchantOid ? ` - ${escHtml(merchantOid)}` : ''}</title>
<style>
  @page { size: A4 portrait; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; background: #fff; }
  .sheet { max-width: 640px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
  .head { padding: 28px 32px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .company { font-size: 16px; font-weight: 700; color: #0f172a; }
  .meta { font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.5; }
  .status { font-size: 12px; font-weight: 700; color: #047857; text-align: right; }
  .hero { padding: 28px 32px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
  .hero-label { font-size: 12px; color: #64748b; font-weight: 600; }
  .amount { font-size: 32px; font-weight: 800; color: #0f172a; margin-top: 6px; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .hero-sub { font-size: 13px; color: #475569; margin-top: 6px; }
  .section { padding: 24px 32px; border-bottom: 1px solid #e2e8f0; }
  .section:last-child { border-bottom: none; }
  .section-title { font-size: 12px; font-weight: 700; color: #475569; margin-bottom: 12px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; }
  .field-label { font-size: 11px; color: #64748b; }
  .field-val { font-size: 13px; font-weight: 600; color: #0f172a; margin-top: 2px; word-break: break-word; }
  .mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  table.items { width: 100%; border-collapse: collapse; font-size: 13px; }
  table.items th { text-align: left; color: #64748b; font-weight: 600; padding: 8px 0; border-bottom: 1px solid #e2e8f0; }
  table.items td { padding: 10px 0; border-bottom: 1px solid #f1f5f9; }
  table.items .num { text-align: right; font-variant-numeric: tabular-nums; }
  .foot { padding: 18px 32px; background: #f8fafc; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; align-items: center; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="company">${escHtml(companyName || 'Ödeme Tahsilat Makbuzu')}</div>
        ${companyPhone || companyEmail ? `<div class="meta">${[companyPhone, companyEmail].filter(Boolean).map(escHtml).join(' · ')}</div>` : ''}
      </div>
      <div class="status">Ödeme Onaylandı<br/><span style="font-weight:500;color:#64748b;">PayTR 3D Secure</span></div>
    </div>
    <div class="hero">
      <div class="hero-label">Tahsil Edilen Tutar</div>
      <div class="amount">${escHtml(formattedAmount)} ${escHtml(symbol)}</div>
      <div class="hero-sub">${escHtml(title || moduleLabel || 'Online Ödeme')}${description ? ` — ${escHtml(description)}` : ''}</div>
    </div>
    <div class="section">
      <div class="section-title">İşlem Detayları</div>
      <div class="grid">
        ${merchantOid ? `<div><div class="field-label">İşlem Referans No</div><div class="field-val mono">${escHtml(merchantOid)}</div></div>` : ''}
        <div><div class="field-label">İşlem Tarihi</div><div class="field-val mono">${escHtml(formattedDate)}</div></div>
        <div><div class="field-label">Ödeme Yöntemi</div><div class="field-val">${escHtml(paymentMethodText)}</div></div>
        ${customerName ? `<div><div class="field-label">Ödeyen / Müşteri</div><div class="field-val">${escHtml(customerName)}</div></div>` : ''}
        ${entityRef ? `<div><div class="field-label">Belge / Kayıt No</div><div class="field-val mono">#${escHtml(entityRef)}</div></div>` : ''}
        ${moduleLabel ? `<div><div class="field-label">İşlem Türü</div><div class="field-val">${escHtml(moduleLabel)}</div></div>` : ''}
      </div>
    </div>
    ${itemsRows}
    <div class="foot">
      <span>PayTR 256-Bit SSL &amp; 3D Secure ile doğrulandı.</span>
      <span class="mono">${escHtml(formattedDate)}</span>
    </div>
  </div>
</body>
</html>`;

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => {
            try {
              document.body.removeChild(iframe);
            } catch {
              // ignore
            }
          }, 1000);
        }, 150);
        return;
      }
    } catch {
      // Fallback to window.print if iframe print is unavailable
    }
    window.print();
  };

  const detailRows: Array<{ label: string; value: string; mono?: boolean; copyable?: boolean }> = [];
  if (merchantOid) {
    detailRows.push({ label: 'İşlem Referans No', value: merchantOid, mono: true, copyable: true });
  }
  detailRows.push({ label: 'İşlem Tarihi', value: formattedDate, mono: true });
  detailRows.push({ label: 'Ödeme Yöntemi', value: paymentMethodText });
  if (customerName) {
    detailRows.push({ label: 'Ödeyen / Müşteri', value: customerName });
  }
  if (moduleLabel) {
    detailRows.push({ label: 'İşlem Türü', value: moduleLabel });
  }
  if (entityRef) {
    detailRows.push({ label: 'Belge / Form No', value: `#${entityRef}`, mono: true });
  }
  if (customerEmail) {
    detailRows.push({ label: 'E-posta', value: customerEmail });
  }
  if (customerPhone) {
    detailRows.push({ label: 'Telefon', value: customerPhone, mono: true });
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden text-left">
      {/* Top Confirmation Header */}
      <div className={`${compact ? 'p-5' : 'p-6 sm:p-8'} border-b border-slate-200 bg-slate-50/70`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div
              className={`${
                compact ? 'w-11 h-11' : 'w-12 h-12'
              } rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 transition-transform duration-200`}
              aria-hidden="true"
            >
              <Check className={compact ? 'w-6 h-6' : 'w-7 h-7'} strokeWidth={2.75} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-emerald-700">
                <span>Ödeme Onaylandı</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-500">PayTR 3D Secure</span>
                {testMode && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-amber-700">Test Modu</span>
                  </>
                )}
              </div>
              <h3
                className={`${
                  compact ? 'text-lg' : 'text-xl sm:text-2xl'
                } font-bold text-slate-900 tracking-tight mt-1 text-balance`}
              >
                {title ? 'Tahsilatınız Başarıyla Alındı' : 'Ödemeniz Başarıyla Tamamlandı'}
              </h3>
              {(title || description) && (
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  {title}
                  {title && description ? ' — ' : ''}
                  {description}
                </p>
              )}
            </div>
          </div>

          <div className="sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
            <p className="text-xs text-slate-500 font-medium">Ödenen Tutar</p>
            <p
              className={`${
                compact ? 'text-2xl' : 'text-3xl sm:text-4xl'
              } font-extrabold text-slate-900 tracking-tight tabular-nums mt-0.5`}
            >
              {formattedAmount}{' '}
              <span className="text-emerald-700 font-bold">{symbol}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Structured Transaction Details Grid */}
      <div className={`${compact ? 'p-5' : 'p-6 sm:p-8'} space-y-6`}>
        <div>
          <h4 className="text-xs font-semibold text-slate-500 mb-3">
            İşlem Özeti ve Makbuz Bilgileri
          </h4>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 border-t border-slate-100 pt-4">
            {detailRows.map((row) => (
              <div key={row.label} className="min-w-0">
                <dt className="text-xs text-slate-500">{row.label}</dt>
                <dd className="mt-1 flex items-center gap-2 min-w-0">
                  <span
                    className={`text-sm font-semibold text-slate-900 truncate ${
                      row.mono ? 'font-mono tabular-nums' : ''
                    }`}
                    title={row.value}
                  >
                    {row.value}
                  </span>
                  {row.copyable && (
                    <button
                      type="button"
                      onClick={handleCopyOid}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                      title="Referans numarasını kopyala"
                    >
                      {copiedRef ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Kopyalandı</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Kopyala</span>
                        </>
                      )}
                    </button>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Itemized Ledger Table (when basket items are present) */}
        {Array.isArray(basket) && basket.length > 0 && (
          <div className="border-t border-slate-100 pt-5">
            <h4 className="text-xs font-semibold text-slate-500 mb-3">
              Ödeme Kalemleri
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Açıklama</th>
                    <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Adet</th>
                    <th className="py-2 pl-3 font-semibold text-right whitespace-nowrap">Tutar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {basket.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-4 text-slate-800 font-medium">
                        {item.name}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums font-mono text-xs">
                        {Number(item.quantity || 1)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-slate-900 tabular-nums font-mono text-xs whitespace-nowrap">
                        {Number((item.price || 0) * (item.quantity || 1)).toLocaleString('tr-TR', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        {symbol}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Merchant & Accounting Verification Line */}
        {(companyName || accountingSummary) && (
          <div className="border-t border-slate-100 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            {companyName && (
              <div className="flex items-center gap-2.5 min-w-0">
                {companyLogo ? (
                  <img
                    src={companyLogo}
                    alt={companyName}
                    referrerPolicy="no-referrer"
                    className="h-7 w-auto max-w-[96px] object-contain shrink-0"
                  />
                ) : (
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800">{companyName}</span>
                  {(companyPhone || companyEmail) && (
                    <span className="text-slate-500">
                      {' · '}
                      {[companyPhone, companyEmail].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
              </div>
            )}

            {accountingSummary && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-emerald-700 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {accountingSummary.note ||
                    'Cari ve kasa kayıtları otomatik güncellendi'}
                </span>
                {accountingSummary.kasaPosted && (
                  <span className="text-slate-500 font-normal">
                    Kasa İşlendi
                  </span>
                )}
                {accountingSummary.cariPosted && (
                  <span className="text-slate-500 font-normal">
                    Cari İşlendi
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions & Verification Notice */}
      <div
        className={`${
          compact ? 'px-5 py-3.5' : 'px-6 sm:px-8 py-4'
        } border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden`}
      >
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>256-Bit SSL ve PayTR 3D Secure ile doğrulandı</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintReceipt}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Printer className="w-3.5 h-3.5" />
            Makbuzu Yazdır
          </button>

          {merchantOid && (
            <button
              type="button"
              onClick={handleCopyOid}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              {copiedRef ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedRef ? 'Referans Kopyalandı' : 'Referansı Kopyala'}
            </button>
          )}

          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
            >
              {primaryAction.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
