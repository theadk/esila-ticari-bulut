import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

export const ThermalEArsiv = ({ previewInvoice, invoiceOrder, store, invoiceCustomer }: any) => {
  const qrDate = previewInvoice?.date ? new Date(previewInvoice.date).toISOString().split('T')[0] : "2026-01-03";
  const docCurrency = String(previewInvoice?.currency || 'TRY').toUpperCase();
  const hasInvoiceItems = Array.isArray(previewInvoice?.items) && previewInvoice.items.length > 0;
  const effectiveItems = hasInvoiceItems
    ? previewInvoice.items
    : (Array.isArray(invoiceOrder?.items) && invoiceOrder.items.length > 0 ? invoiceOrder.items : []);

  const isForeignOrderConverted =
    Boolean(previewInvoice?.originalCurrency && String(previewInvoice.originalCurrency).toUpperCase() !== 'TRY') ||
    (docCurrency === 'TRY' && invoiceOrder?.currency && String(invoiceOrder.currency).toUpperCase() !== 'TRY');

  const resolvedTotal = Number(
    previewInvoice?.total ??
      previewInvoice?.amount ??
      (!isForeignOrderConverted ? invoiceOrder?.total : 0) ??
      0
  );
  const resolvedSubTotal = Number(
    previewInvoice?.subTotal !== undefined && previewInvoice?.subTotal !== null
      ? previewInvoice.subTotal
      : (!isForeignOrderConverted && invoiceOrder?.subTotal !== undefined
          ? invoiceOrder.subTotal
          : resolvedTotal / 1.2)
  );
  const resolvedTaxTotal = Number(
    previewInvoice?.taxTotal !== undefined && previewInvoice?.taxTotal !== null
      ? previewInvoice.taxTotal
      : (!isForeignOrderConverted && invoiceOrder?.taxTotal !== undefined
          ? invoiceOrder.taxTotal
          : resolvedTotal - resolvedSubTotal)
  );

  const origCurrency = String(
    previewInvoice?.originalCurrency ||
      (isForeignOrderConverted ? invoiceOrder?.currency : '') ||
      ''
  ).toUpperCase();
  const exchangeRate = Number(previewInvoice?.exchangeRate || invoiceOrder?.exchangeRate || 0);
  const origTotal = Number(
    previewInvoice?.originalTotal || (isForeignOrderConverted ? invoiceOrder?.total : 0) || 0
  );
  const rateDateRaw = String(previewInvoice?.exchangeRateDate || previewInvoice?.date || '');
  const rateDateMatch = rateDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const rateDateTr = rateDateMatch ? `${rateDateMatch[3]}.${rateDateMatch[2]}.${rateDateMatch[1]}` : '';

  const tcmbInfoLine =
    ((origCurrency && origCurrency !== 'TRY') || docCurrency !== 'TRY') && exchangeRate > 0
      ? `TCMB Döviz Kuru${rateDateTr ? ` (${rateDateTr})` : ''}: 1 ${origCurrency && origCurrency !== 'TRY' ? origCurrency : docCurrency} = ${exchangeRate.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} TL${
          origCurrency && origCurrency !== 'TRY' && origTotal > 0
            ? ` · Orijinal: ${origTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${origCurrency}`
            : ''
        }`
      : '';

  const qrDataObj = {
    vkntckn: store.settings?.taxNumber || store.settings?.companyVkn || "3790894905",
    avkntckn: invoiceCustomer?.taxNumber || invoiceCustomer?.tcNo || "11111111111",
    senaryo: previewInvoice?.scenario || "EARSIVFATURA",
    tip: previewInvoice?.invoiceType || "SATIS",
    tarih: qrDate,
    no: previewInvoice?.id || "ESI2026000002001",
    ettn: previewInvoice?.uuid || (previewInvoice?.id ? `${previewInvoice.id.toLowerCase()}-e-fatura-ettn` : "e9baec5d-f923-4f06-894b-e3de911a16c2"),
    parabirimi: docCurrency,
    "malhizmettoplam": resolvedSubTotal.toFixed(2),
    "kdvmatrah(20)": resolvedSubTotal.toFixed(2),
    "hesaplanankdv(20)": resolvedTaxTotal.toFixed(2),
    vergidahil: resolvedTotal.toFixed(2),
    odenecek: resolvedTotal.toFixed(2)
  };

  return (
    <div className="bg-white p-4 mx-auto w-[300px] text-[11px] font-sans text-black shadow-sm print:shadow-none print:m-0 print-target" id="invoice-preview-80mm" style={{ fontSize: '11px' }}>
      <div className="flex flex-col items-center mb-4 text-center">
        <img 
          src="https://upload.wikimedia.org/wikipedia/tr/b/bf/Gelir_%C4%B0daresi_Ba%C5%9Fkanl%C4%B1%C4%9F%C4%B1_Amblemi.png" 
          alt="GİB Logo" 
          className="w-16 object-contain mix-blend-multiply flex-shrink-0 mb-1" 
        />
        {store.settings?.invoiceTemplate_showQR !== false && (
          <div className="flex justify-center mb-2 mt-2">
            <QRCodeSVG value={JSON.stringify(qrDataObj)} size={110} />
          </div>
        )}
        <div className="font-bold text-sm tracking-wide">
          {previewInvoice?.scenario === 'TEMELFATURA' || previewInvoice?.scenario === 'TICARIFATURA' ? 'e-Fatura' : 'e-Arşiv Fatura'}
        </div>
      </div>
      
      <div className="text-center mb-4 border-b border-black pb-4 border-dashed">
        <p className="font-bold text-sm">{store.settings?.companyName || "ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ"}</p>
        <p>{store.settings?.address || "YENİŞEHİR MAHALLESİ KARDEŞLER CADDE DIŞ KAPI NO: TEKNO KENT ARGE 7 /2 İÇ KAPI NO: B06 MERKEZ / SİVAS"}</p>
        <p>Tel: {store.settings?.phone || "+908506060724"}</p>
        <p>Vergi Dairesi: {store.settings?.taxOffice || "SİTE VD."}</p>
        <p>VKN: {store.settings?.taxNumber || store.settings?.companyVkn || "3790894905"}</p>
      </div>

      <div className="mb-4 border-b border-black pb-4 border-dashed">
        <div className="mb-1"><span className="font-bold">Sayın: </span>{previewInvoice?.customerName}</div>
        <div>{invoiceCustomer?.taxOffice && `${invoiceCustomer.taxOffice} - VKN/TCKN: ${invoiceCustomer.taxNumber || invoiceCustomer.tcNo}`}</div>
        <div className="mt-2">
            <div><span className="font-bold">Fatura Tarihi: </span>{new Date(previewInvoice?.date || new Date()).toLocaleDateString("tr-TR")} {new Date(previewInvoice?.date || new Date()).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</div>
            <div><span className="font-bold">Fatura No: </span>{previewInvoice?.id}</div>
            <div className="break-all"><span className="font-bold">ETTN: </span>{previewInvoice?.uuid || `${previewInvoice?.id?.toLowerCase()}-e-fatura-ettn`}</div>
            {(previewInvoice?.orderId || invoiceOrder?.id) && (
                <div><span className="font-bold">Sipariş No: </span>{previewInvoice?.orderId || invoiceOrder?.id}</div>
            )}
            {(previewInvoice?.proposalId || invoiceOrder?.proposalId) && (
                <div><span className="font-bold">Teklif No: </span>{previewInvoice?.proposalId || invoiceOrder?.proposalId}</div>
            )}
        </div>
      </div>

      <table className="w-full mb-4">
        <thead>
          <tr className="border-b border-black text-left font-bold">
            <th className="py-1">Ürün</th>
            <th className="py-1 text-right">Mik.</th>
            <th className="py-1 text-right">Tutar</th>
          </tr>
        </thead>
        <tbody>
          {effectiveItems.length > 0 ? (
            effectiveItems.map((item: any, idx: number) => {
              const qty = Number(item.quantity) || 1;
              const lineTotal = hasInvoiceItems
                ? Number(item.price ?? item.unitPrice ?? 0) * qty
                : (Number(item.price) * qty) + (Number(item.price) * qty * ((Number(item.taxRate) || 0) / 100));
              return (
                <tr key={idx} className="border-b border-gray-300 border-dashed">
                  <td className="py-1 pl-0 pr-1">{item.productName || item.name || 'Ürün / Hizmet'}</td>
                  <td className="py-1 text-right">{qty}</td>
                  <td className="py-1 text-right pr-0">
                    {Number(lineTotal || 0).toLocaleString('tr-TR', { style: 'currency', currency: docCurrency })}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr className="border-b border-gray-300 border-dashed">
              <td className="py-1 pl-0 pr-1">Sistem Faturası Hizmet Modülü</td>
              <td className="py-1 text-right">1</td>
              <td className="py-1 text-right pr-0">
                {resolvedTotal.toLocaleString('tr-TR', { style: 'currency', currency: docCurrency })}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="flex justify-end mb-4">
        <div className="text-right w-full pt-1">
          <div className="flex justify-between items-center mb-1">
            <span>Mal Hizmet Toplam Tutarı:</span>
            <span>{resolvedSubTotal.toLocaleString('tr-TR', { style: 'currency', currency: docCurrency })}</span>
          </div>
          <div className="flex justify-between items-center mb-1">
            <span>Hesaplanan KDV Toplamı:</span>
            <span>{resolvedTaxTotal.toLocaleString('tr-TR', { style: 'currency', currency: docCurrency })}</span>
          </div>
          <div className="flex justify-between items-center font-bold text-[13px] border-t border-black pt-1 mt-1">
            <span>Ödenecek Tutar:</span>
            <span>{resolvedTotal.toLocaleString('tr-TR', { style: 'currency', currency: docCurrency })}</span>
          </div>
        </div>
      </div>

      {tcmbInfoLine && (
        <div className="text-[10px] border border-dashed border-black p-1.5 mb-3 text-center">
          <p className="font-semibold">{tcmbInfoLine}</p>
        </div>
      )}

      {(previewInvoice?.notes || previewInvoice?.note) && !tcmbInfoLine && (
        <div className="text-center text-[10px] whitespace-pre-line mb-3">
          <p>{previewInvoice?.notes || previewInvoice?.note}</p>
        </div>
      )}

      {store.settings?.invoiceTemplate_notes && (
        <div className="text-center text-[10px] whitespace-pre-line mt-4">
          <p>{store.settings.invoiceTemplate_notes}</p>
        </div>
      )}

      <div className="text-center text-[10px] whitespace-pre-line mt-4 border-t border-dashed border-gray-300 pt-2">
        <p className="mt-2 font-bold uppercase tracking-widest text-xs">esila e-fatura</p>
      </div>

    </div>
  );
};

