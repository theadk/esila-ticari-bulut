import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../lib/store';
import {
  Save,
  Image as ImageIcon,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Plus,
  Printer,
  Download,
  RotateCcw,
  Palette,
  Layers,
  Landmark,
  Stamp,
  Check,
  ZoomIn,
  ZoomOut,
  FileText,
  Building2,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { InvoiceTemplateConfig, InvoiceTemplateTheme } from '../types';
import {
  EFaturaDocument,
  DEFAULT_INVOICE_TEMPLATE_CONFIG,
  resolveInvoiceTemplate,
  type InvoiceDocumentData,
  type InvoiceBankItem,
} from './EFaturaDocument';

const THEME_PRESETS: Array<{
  id: InvoiceTemplateTheme;
  name: string;
  desc: string;
  recommendedColor: string;
  defaults: Partial<InvoiceTemplateConfig>;
}> = [
  {
    id: 'kurumsal-zumrut',
    name: 'Kurumsal Zümrüt',
    desc: 'Modern renkli üst şerit, dengeli tablo ve net toplamlar',
    recommendedColor: '#065f46',
    defaults: { borderStyle: 'subtle', zebraRows: true, fontFamily: 'manrope', fontSize: 'normal' },
  },
  {
    id: 'klasik-gib',
    name: 'Klasik GİB Resmi',
    desc: 'Resmi GİB UBL-TR çerçeveli siyah çizgili standart düzen',
    recommendedColor: '#0f172a',
    defaults: { borderStyle: 'solid', zebraRows: false, fontFamily: 'system', fontSize: 'normal' },
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal',
    desc: 'Ferah boşluklar, ince yatay çizgiler ve zarif tipografi',
    recommendedColor: '#0f766e',
    defaults: { borderStyle: 'minimal', zebraRows: false, fontFamily: 'manrope', fontSize: 'normal' },
  },
  {
    id: 'finansal-antrasit',
    name: 'Finansal Antrasit',
    desc: 'Koyu kurumsal tablo başlıkları ve yüksek kontrastlı özet',
    recommendedColor: '#1e3a8a',
    defaults: { borderStyle: 'subtle', zebraRows: true, fontFamily: 'manrope', fontSize: 'normal' },
  },
  {
    id: 'kompakt-ticari',
    name: 'Kompakt Ticari',
    desc: 'Çok kalemli toptan faturalar için yüksek satır kapasitesi',
    recommendedColor: '#059669',
    defaults: { borderStyle: 'subtle', zebraRows: true, fontFamily: 'manrope', fontSize: 'compact' },
  },
];

const COLOR_SWATCHES = [
  { name: 'Zümrüt', hex: '#065f46' },
  { name: 'Esila Yeşil', hex: '#059669' },
  { name: 'Petrol', hex: '#0f766e' },
  { name: 'Lacivert', hex: '#1e3a8a' },
  { name: 'Antrasit', hex: '#0f172a' },
  { name: 'Bordo', hex: '#991b1b' },
  { name: 'Bronz', hex: '#92400e' },
];

const QUICK_NOTE_TEMPLATES = [
  {
    label: '7 Gün Vade',
    text: 'Bu fatura, düzenleme tarihinden itibaren 7 gün içerisinde ödenmelidir. Süresinde ödenmeyen tutarlar için aylık yasal vade farkı uygulanır.',
  },
  {
    label: 'e-Arşiv İletim',
    text: 'Bu e-Arşiv fatura elektronik ortamda düzenlenmiş olup GİB portalı üzerinden ETTN numarası ile doğrulanabilir.',
  },
  {
    label: 'İade & Garanti',
    text: 'Teslim alınan ürünlerle ilgili itiraz süresi 8 iş günüdür. İade işlemlerinde fatura ibrazı zorunludur.',
  },
  {
    label: 'Havale Açıklaması',
    text: 'Havale / EFT ödemelerinizde açıklama kısmına fatura numaranızı yazmanızı rica ederiz.',
  },
];

type PreviewScenarioMode = 'efatura' | 'earsiv' | 'tevkifat' | 'iade';

export const InvoiceTemplateEditor: React.FC = () => {
  const store = useAppStore();
  const [activeInspectorTab, setActiveInspectorTab] = useState<'theme' | 'brand' | 'sections' | 'banks'>('theme');
  const [previewMode, setPreviewMode] = useState<PreviewScenarioMode>('efatura');
  const [selectedRealInvoiceId, setSelectedRealInvoiceId] = useState<string>('demo');
  const [zoom, setZoom] = useState<number>(0.78);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const initial = useMemo(() => resolveInvoiceTemplate(store.settings), [store.settings]);

  const [color, setColor] = useState(initial.color);
  const [showQR, setShowQR] = useState(initial.showQR);
  const [showLogo, setShowLogo] = useState(initial.showLogo);
  const [logoUrl, setLogoUrl] = useState(store.settings?.invoiceTemplate_logoUrl || '');
  const [stampUrl, setStampUrl] = useState(store.settings?.invoiceTemplate_stamp || '');
  const [notes, setNotes] = useState(initial.notes);
  const [banks, setBanks] = useState<InvoiceBankItem[]>(initial.banks);
  const [layoutOrder, setLayoutOrder] = useState<('info' | 'gib' | 'logo')[]>(initial.layoutOrder);
  const [config, setConfig] = useState<InvoiceTemplateConfig>(initial.config);

  useEffect(() => {
    const resolved = resolveInvoiceTemplate(store.settings);
    setColor(resolved.color);
    setShowQR(resolved.showQR);
    setShowLogo(resolved.showLogo);
    setLogoUrl(store.settings?.invoiceTemplate_logoUrl || '');
    setStampUrl(store.settings?.invoiceTemplate_stamp || '');
    setNotes(resolved.notes);
    setBanks(resolved.banks);
    setLayoutOrder(resolved.layoutOrder);
    setConfig(resolved.config);
    setHasUnsavedChanges(false);
  }, [store.settings]);

  const markDirty = () => setHasUnsavedChanges(true);

  const updateConfig = <K extends keyof InvoiceTemplateConfig>(key: K, value: InvoiceTemplateConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    markDirty();
  };

  const applyThemePreset = (preset: (typeof THEME_PRESETS)[number]) => {
    setColor(preset.recommendedColor);
    setConfig((prev) => ({
      ...prev,
      ...preset.defaults,
      theme: preset.id,
    }));
    markDirty();
    toast.success(`"${preset.name}" teması uygulandı.`);
  };

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
    label: string
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(`${label} boyutu en fazla 2 MB olabilir.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        setter(ev.target.result);
        markDirty();
        toast.success(`${label} yüklendi.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const moveLayoutSection = (index: number, direction: number) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= layoutOrder.length) return;
    const arr = [...layoutOrder];
    const tmp = arr[index];
    arr[index] = arr[nextIdx];
    arr[nextIdx] = tmp;
    setLayoutOrder(arr);
    markDirty();
  };

  const addBank = () => {
    setBanks((prev) => [
      ...prev,
      {
        id: `bnk-${Date.now()}`,
        bankName: '',
        accountName: store.settings?.companyName || '',
        iban: '',
        currency: 'TRY',
      },
    ]);
    markDirty();
  };

  const importStoreBanks = () => {
    const existingAccounts = (store as any).bankAccounts || [];
    if (!Array.isArray(existingAccounts) || existingAccounts.length === 0) {
      toast.error('Kasa / Banka modülünde kayıtlı banka hesabı bulunamadı.');
      return;
    }
    const existingIbans = new Set(banks.map((b) => (b.iban || '').replace(/\s+/g, '')));
    const imported: InvoiceBankItem[] = [];
    for (const acc of existingAccounts) {
      const iban = String(acc.iban || '').trim();
      const norm = iban.replace(/\s+/g, '');
      if (iban && !existingIbans.has(norm)) {
        existingIbans.add(norm);
        imported.push({
          id: `imp-${acc.id || Date.now()}-${imported.length}`,
          bankName: acc.bankName || acc.name || 'Banka Hesabı',
          accountName: acc.accountHolder || store.settings?.companyName || '',
          iban,
          currency: acc.currency || 'TRY',
        });
      }
    }
    if (imported.length === 0) {
      toast('Aktarılacak yeni IBAN bulunamadı.');
      return;
    }
    setBanks((prev) => [...prev, ...imported]);
    markDirty();
    toast.success(`${imported.length} banka hesabı eklendi.`);
  };

  const updateBank = (id: string, field: keyof InvoiceBankItem, value: string) => {
    setBanks((prev) => prev.map((b) => (b.id === id ? { ...b, [field]: value } : b)));
    markDirty();
  };

  const removeBank = (id: string) => {
    setBanks((prev) => prev.filter((b) => b.id !== id));
    markDirty();
  };

  const handleSave = () => {
    store.setSettings({
      ...(store.settings || ({} as any)),
      invoiceTemplate_color: color,
      invoiceTemplate_showQR: showQR,
      invoiceTemplate_showLogo: showLogo,
      invoiceTemplate_logoUrl: logoUrl,
      invoiceTemplate_stamp: stampUrl,
      invoiceTemplate_notes: notes,
      invoiceTemplate_banks: banks,
      invoiceTemplate_layoutOrder: layoutOrder,
      invoiceTemplate_config: config,
    });
    setHasUnsavedChanges(false);
    toast.success('e-Fatura tasarım şablonu kaydedildi ve tüm faturalara uygulandı.');
  };

  const handleResetDefaults = () => {
    setColor('#065f46');
    setShowQR(true);
    setShowLogo(true);
    setLayoutOrder(['info', 'gib', 'logo']);
    setConfig({ ...DEFAULT_INVOICE_TEMPLATE_CONFIG });
    markDirty();
    toast.success('Varsayılan Kurumsal Zümrüt şablon ayarları yüklendi.');
  };

  const handlePrintPreview = () => {
    const el = document.getElementById('studio-invoice-preview');
    if (!el) return;

    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML)
      .join('\n');

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!frameDoc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }

    frameDoc.open();
    frameDoc.write(`<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>e-Fatura Şablon Yazdırma Önizlemesi</title>
  ${styles}
  <style>
    @page { size: A4 portrait; margin: 0; }
    body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #studio-invoice-preview { box-shadow: none !important; border: none !important; margin: 0 auto !important; }
  </style>
</head>
<body>${el.outerHTML}</body>
</html>`);
    frameDoc.close();

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    iframe.contentWindow.onafterprint = cleanup;
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(cleanup, 1500);
      }
    }, 300);
  };

  const handleExportHtml = () => {
    const el = document.getElementById('studio-invoice-preview');
    if (!el) return;
    const html = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>Esila e-Fatura Şablonu (${config.theme})</title>
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    @page { size: A4 portrait; margin: 0; }
    body { margin: 0; padding: 16px; background: #f1f5f9; font-family: 'Manrope', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @media print { body { background: #fff; padding: 0; } }
  </style>
</head>
<body>
${el.outerHTML}
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esila-efatura-sablon-${config.theme}.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Yazdırılabilir HTML fatura şablonu indirildi.');
  };

  // Build either rich demo invoice or real selected invoice from store
  const previewInvoiceData: InvoiceDocumentData = useMemo(() => {
    if (selectedRealInvoiceId !== 'demo') {
      const realInv = (store.eInvoices || []).find((i) => i.id === selectedRealInvoiceId);
      if (realInv) {
        const order = (store.orders || []).find((o) => o.id === realInv.orderId);
        const cust = (store.customers || []).find(
          (c) =>
            (order?.customerId && c.id === order.customerId) ||
            c.name === realInv.customerName
        );
        const rawItems = (realInv as any).items?.length
          ? (realInv as any).items
          : order?.items?.length
          ? order.items
          : [];

        const mappedItems =
          rawItems.length > 0
            ? rawItems.map((it: any) => {
                const taxRate = Number(it.taxRate ?? 20);
                const unitPriceExclTax = Number(it.price || 0) / (1 + taxRate / 100);
                return {
                  code: store.products?.find((p) => p.id === it.productId)?.code || it.code || '',
                  name: it.productName || it.name || 'Mal / Hizmet',
                  quantity: Number(it.quantity || 1),
                  unit: it.unit || 'Adet',
                  unitPriceExclTax,
                  discountRate: Number(it.discountRate || 0),
                  taxRate,
                };
              })
            : [
                {
                  code: 'HZM-01',
                  name: 'Muhtelif Ürün / Hizmet Satışı',
                  quantity: 1,
                  unit: 'Adet',
                  unitPriceExclTax: Number(realInv.amount || 0) / 1.2,
                  taxRate: 20,
                },
              ];

        return {
          invoiceNo: realInv.id,
          ettn: (realInv as any).uuid || `${realInv.id.toLowerCase()}-e-fatura-ettn`,
          date: realInv.date,
          scenario: realInv.scenario || 'TICARIFATURA',
          invoiceType: realInv.invoiceType || 'SATIS',
          currency: (order as any)?.currency || 'TRY',
          orderNo: realInv.orderId || order?.id,
          proposalNo: (realInv as any).proposalId || (order as any)?.proposalId,
          customer: {
            name: realInv.customerName || cust?.name || 'Müşteri',
            address: cust?.address || '',
            district: cust?.district || '',
            city: cust?.city || '',
            taxOffice: cust?.taxOffice || '',
            taxNumber: cust?.taxNumber || (cust as any)?.tcNo || '',
            phone: cust?.phone || '',
            email: cust?.email || '',
          },
          items: mappedItems,
        };
      }
    }

    const scenarioMap: Record<PreviewScenarioMode, { scenario: string; type: string; no: string; withholdingRate?: number }> = {
      efatura: { scenario: 'TICARIFATURA', type: 'SATIS', no: 'ESL2026000002048' },
      earsiv: { scenario: 'EARSIVFATURA', type: 'SATIS', no: 'EAR2026000000912' },
      tevkifat: { scenario: 'TICARIFATURA', type: 'TEVKIFAT', no: 'ESL2026000002049', withholdingRate: 0.5 },
      iade: { scenario: 'TEMELFATURA', type: 'IADE', no: 'ESL2026000002050' },
    };
    const meta = scenarioMap[previewMode];

    return {
      invoiceNo: meta.no,
      ettn: 'be795dfc-d66b-42c5-8e6b-ab07a8896b6b',
      date: new Date().toISOString(),
      scenario: meta.scenario,
      invoiceType: meta.type,
      currency: 'TRY',
      orderNo: 'SIP-2026-0412',
      waybillNo: 'IRS2026000000318',
      waybillDate: new Date().toLocaleDateString('tr-TR'),
      dueDate: new Date(Date.now() + 7 * 86400000).toLocaleDateString('tr-TR'),
      paymentMethod: 'Havale / EFT',
      withholdingRate: meta.withholdingRate,
      customer: {
        name: 'ANADOLU ENDÜSTRİ VE TİCARET ANONİM ŞİRKETİ',
        address: 'Mustafa Kemal Mah. Dumlupınar Blv. No: 266 Kat: 4',
        district: 'Çankaya',
        city: 'Ankara',
        country: 'Türkiye',
        taxOffice: 'ÇANKAYA VERGİ DAİRESİ',
        taxNumber: '1234567890',
        phone: '+90 312 440 12 34',
        email: 'muhasebe@anadoluendustri.com.tr',
      },
      items: [
        {
          code: 'ESL-ERP-01',
          name: 'Kurumsal Bulut ERP Yıllık Lisans Paketi',
          description: 'Çoklu depo, muhasebe, e-Fatura ve CRM modülleri dahil',
          quantity: 1,
          unit: 'Adet',
          unitPriceExclTax: 12000,
          discountRate: 10,
          taxRate: 20,
        },
        {
          code: 'HZM-KUR-02',
          name: 'Yerinde Kurulum, Veri Aktarımı ve Kullanıcı Eğitimi',
          description: '2 gün uzman danışmanlık ve stok şablon aktarım hizmeti',
          quantity: 4,
          unit: 'Saat',
          unitPriceExclTax: 1150,
          discountRate: 0,
          taxRate: 20,
        },
        {
          code: 'KIT-KLV-03',
          name: 'Basılı Kullanıcı El Kitabı ve Hızlı Başvuru Dokümanı',
          quantity: 5,
          unit: 'Adet',
          unitPriceExclTax: 180,
          discountRate: 0,
          taxRate: 10,
        },
      ],
    };
  }, [selectedRealInvoiceId, previewMode, store.eInvoices, store.orders, store.customers, store.products]);

  const resolvedPreviewTemplate = useMemo(
    () => ({
      color,
      showQR,
      showLogo,
      logoUrl: logoUrl || store.settings?.companyLogo || '',
      stampUrl,
      notes,
      banks,
      layoutOrder,
      config,
    }),
    [color, showQR, showLogo, logoUrl, store.settings?.companyLogo, stampUrl, notes, banks, layoutOrder, config]
  );

  const sellerInfo = useMemo(
    () => ({
      companyName: store.settings?.companyName || 'ESİLA YAZILIM TEKNOLOJİLERİ LİMİTED ŞİRKETİ',
      address: store.settings?.address || 'Yenişehir Mah. Kardeşler Cad. Teknokent Ar-Ge 7/2 B06',
      city: (store.settings as any)?.city || 'Sivas',
      district: (store.settings as any)?.district || 'Merkez',
      phone: store.settings?.phone || '+90 850 606 07 24',
      email: store.settings?.email || 'bilgi@e-esila.com',
      taxOffice: store.settings?.taxOffice || 'SİTE VERGİ DAİRESİ MÜDÜRLÜĞÜ',
      taxNumber: store.settings?.taxNumber || '3790894905',
    }),
    [store.settings]
  );

  return (
    <div className="space-y-5 mt-4">
      {/* Studio Top Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              e-Fatura & e-Arşiv Tasarım Stüdyosu
            </h2>
            {hasUnsavedChanges && (
              <span className="text-xs font-semibold text-amber-700">· Kaydedilmemiş değişiklik var</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            GİB UBL-TR uyumlu A4 fatura şablonunuzu özelleştirin; tüm önizleme ve yazdırma çıktıları anında güncellenir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw size={14} /> Sıfırla
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download size={14} /> HTML İndir
          </button>
          <button
            type="button"
            onClick={handlePrintPreview}
            className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Printer size={14} /> Test Yazdır
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-xs"
          >
            <Save size={14} /> Tasarımı Kaydet
          </button>
        </div>
      </div>

      {/* Main 2-Pane Designer Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT INSPECTOR */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {/* Inspector Navigation Tabs */}
          <div className="p-2 bg-slate-50 border-b border-slate-200 grid grid-cols-4 gap-1">
            {(
              [
                { id: 'theme', label: 'Tema', icon: Palette },
                { id: 'brand', label: 'Marka', icon: Stamp },
                { id: 'sections', label: 'Bölümler', icon: Layers },
                { id: 'banks', label: 'Banka/Not', icon: Landmark },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeInspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveInspectorTab(tab.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon size={13} className="shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-6 max-h-[820px] overflow-y-auto">
            {/* TAB 1: TEMA & DÜZEN */}
            {activeInspectorTab === 'theme' && (
              <>
                {/* Theme Presets */}
                <div className="space-y-2.5">
                  <label className="text-xs font-bold text-slate-800 block">Hazır Tasarım Temaları</label>
                  <div className="space-y-2">
                    {THEME_PRESETS.map((preset) => {
                      const active = config.theme === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyThemePreset(preset)}
                          className={`w-full p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                            active
                              ? 'border-emerald-700 bg-emerald-50/50 ring-1 ring-emerald-700/20'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          {/* Mini visual thumbnail */}
                          <div className="w-11 h-14 rounded border border-slate-200 bg-white p-1 shrink-0 flex flex-col justify-between overflow-hidden">
                            <div
                              className="w-full h-1.5 rounded-xs"
                              style={{
                                backgroundColor:
                                  preset.id === 'klasik-gib'
                                    ? '#0f172a'
                                    : preset.id === 'modern-minimal'
                                    ? '#e2e8f0'
                                    : preset.recommendedColor,
                              }}
                            />
                            <div className="space-y-0.5">
                              <div className="h-1 bg-slate-200 rounded-xs w-3/4" />
                              <div className="h-1 bg-slate-100 rounded-xs w-full" />
                            </div>
                            <div className="space-y-0.5 border-t border-slate-200 pt-0.5">
                              <div className="h-1 bg-slate-300 rounded-xs w-full" />
                              <div className="h-1 bg-slate-200 rounded-xs w-full" />
                              <div className="h-1 bg-slate-100 rounded-xs w-5/6" />
                            </div>
                            <div
                              className="h-1.5 rounded-xs w-1/2 ml-auto"
                              style={{ backgroundColor: preset.recommendedColor }}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                              {active && <Check size={14} className="text-emerald-700 shrink-0" />}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{preset.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Picker & Swatches */}
                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">Kurumsal Vurgu Rengi</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() => {
                          setColor(sw.hex);
                          markDirty();
                        }}
                        className={`w-7 h-7 rounded-lg border-2 transition-transform flex items-center justify-center ${
                          color.toLowerCase() === sw.hex.toLowerCase()
                            ? 'border-slate-900 scale-110'
                            : 'border-white shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      >
                        {color.toLowerCase() === sw.hex.toLowerCase() && (
                          <Check size={13} className="text-white" />
                        )}
                      </button>
                    ))}
                    <label className="flex items-center gap-1.5 pl-2 ml-1 border-l border-slate-200 cursor-pointer">
                      <input
                        type="color"
                        value={color}
                        onChange={(e) => {
                          setColor(e.target.value);
                          markDirty();
                        }}
                        className="w-7 h-7 rounded cursor-pointer border border-slate-300 p-0"
                      />
                      <span className="text-[11px] font-mono uppercase text-slate-600">{color}</span>
                    </label>
                  </div>
                </div>

                {/* Typography & Table Density */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">Tipografi & Tablo Stili</label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-600 block mb-1">Yazı Tipi</span>
                      <select
                        value={config.fontFamily}
                        onChange={(e) =>
                          updateConfig('fontFamily', e.target.value as InvoiceTemplateConfig['fontFamily'])
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="manrope">Manrope (Modern)</option>
                        <option value="serif">Georgia (Resmi Serif)</option>
                        <option value="system">Sistem Sans</option>
                      </select>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-600 block mb-1">Yazı Boyutu</span>
                      <select
                        value={config.fontSize}
                        onChange={(e) =>
                          updateConfig('fontSize', e.target.value as InvoiceTemplateConfig['fontSize'])
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="compact">Kompakt (Çok Satır)</option>
                        <option value="normal">Standart (Önerilen)</option>
                        <option value="large">Geniş Okunaklı</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-600 block mb-1">Çizgi Çerçevesi</span>
                      <select
                        value={config.borderStyle}
                        onChange={(e) =>
                          updateConfig('borderStyle', e.target.value as InvoiceTemplateConfig['borderStyle'])
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="subtle">İnce Kurumsal</option>
                        <option value="solid">Belirgin Resmi</option>
                        <option value="minimal">Minimal Yatay</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer bg-slate-50/70">
                      <input
                        type="checkbox"
                        checked={config.zebraRows}
                        onChange={(e) => updateConfig('zebraRows', e.target.checked)}
                        className="rounded text-emerald-700 focus:ring-emerald-600"
                      />
                      <span className="text-xs font-semibold text-slate-700">Zebra Satırlar</span>
                    </label>
                  </div>
                </div>

                {/* Header 3-Zone Reorder */}
                <div className="space-y-2 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">
                    Üst Başlık Blok Sıralaması
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1.5">
                    {layoutOrder.map((key, i) => (
                      <div
                        key={key}
                        className="bg-white border border-slate-200 rounded-md px-1.5 py-2 flex items-center justify-between text-[11px] font-bold text-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() => moveLayoutSection(i, -1)}
                          disabled={i === 0}
                          className="p-0.5 hover:bg-slate-100 disabled:opacity-25 rounded"
                          aria-label="Sola taşı"
                        >
                          <ArrowLeft size={12} />
                        </button>
                        <span className="truncate">
                          {key === 'info' ? 'Firma' : key === 'gib' ? 'GİB' : 'Logo/QR'}
                        </span>
                        <button
                          type="button"
                          onClick={() => moveLayoutSection(i, 1)}
                          disabled={i === layoutOrder.length - 1}
                          className="p-0.5 hover:bg-slate-100 disabled:opacity-25 rounded"
                          aria-label="Sağa taşı"
                        >
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: MARKA & KİMLİK */}
            {activeInspectorTab === 'brand' && (
              <>
                {/* Logo Upload */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800">Firma Logosu</label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showLogo}
                        onChange={(e) => {
                          setShowLogo(e.target.checked);
                          markDirty();
                        }}
                        className="rounded text-emerald-700"
                      />
                      Göster
                    </label>
                  </div>

                  <div className="flex items-center gap-3.5 p-3 border border-slate-200 rounded-xl bg-slate-50/70">
                    {logoUrl || store.settings?.companyLogo ? (
                      <img
                        src={logoUrl || store.settings?.companyLogo}
                        alt="Logo"
                        className="h-12 w-24 object-contain bg-white border border-slate-200 rounded-lg p-1"
                      />
                    ) : (
                      <div className="h-12 w-24 border border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-400 bg-white text-[10px]">
                        <ImageIcon size={14} />
                        <span>Logo Yok</span>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <input
                        type="file"
                        accept="image/*"
                        id="studio-logo-upload"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, setLogoUrl, 'Firma logosu')}
                      />
                      <label
                        htmlFor="studio-logo-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <ImageIcon size={13} /> Logo Yükle
                      </label>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoUrl('');
                            markDirty();
                          }}
                          className="block text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          Özel Logoyu Kaldır
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                      <span>Logo Yüksekliği</span>
                      <span className="font-mono">{config.logoHeight}px</span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={76}
                      value={config.logoHeight}
                      onChange={(e) => updateConfig('logoHeight', Number(e.target.value))}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                </div>

                {/* Stamp / Signature Image */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800">Kaşe & Yetkili İmza Görseli</label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showStamp}
                        onChange={(e) => updateConfig('showStamp', e.target.checked)}
                        className="rounded text-emerald-700"
                      />
                      Göster
                    </label>
                  </div>

                  <div className="flex items-center gap-3.5 p-3 border border-slate-200 rounded-xl bg-slate-50/70">
                    {stampUrl ? (
                      <img
                        src={stampUrl}
                        alt="Kaşe"
                        className="h-14 w-24 object-contain bg-white border border-slate-200 rounded-lg p-1"
                      />
                    ) : (
                      <div className="h-14 w-24 border border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-slate-400 bg-white text-[10px]">
                        <Stamp size={15} />
                        <span>Kaşe Yok</span>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <input
                        type="file"
                        accept="image/*"
                        id="studio-stamp-upload"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, setStampUrl, 'Kaşe / İmza görseli')}
                      />
                      <label
                        htmlFor="studio-stamp-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Stamp size={13} /> Kaşe / İmza Yükle
                      </label>
                      {stampUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setStampUrl('');
                            markDirty();
                          }}
                          className="block text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          Kaşeyi Kaldır
                        </button>
                      )}
                    </div>
                  </div>

                  {stampUrl && (
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Kaşe Boyutu</span>
                        <span className="font-mono">{config.stampSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={56}
                        max={130}
                        value={config.stampSize}
                        onChange={(e) => updateConfig('stampSize', Number(e.target.value))}
                        className="w-full accent-emerald-700"
                      />
                    </div>
                  )}
                </div>

                {/* Corporate Legal Fields */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">
                    Kurumsal & Ticaret Sicil Bilgileri
                  </label>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block mb-1">Web Sitesi</span>
                    <input
                      type="text"
                      value={config.sellerWebsite}
                      onChange={(e) => updateConfig('sellerWebsite', e.target.value)}
                      placeholder="www.firmaniz.com.tr"
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-600 block mb-1">MERSİS No</span>
                      <input
                        type="text"
                        value={config.sellerMersis}
                        onChange={(e) => updateConfig('sellerMersis', e.target.value)}
                        placeholder="0379089490500001"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-600 block mb-1">Ticaret Sicil No</span>
                      <input
                        type="text"
                        value={config.sellerTicaretSicil}
                        onChange={(e) => updateConfig('sellerTicaretSicil', e.target.value)}
                        placeholder="24589"
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block mb-1">Marka Sloganı (Logo Altı)</span>
                    <input
                      type="text"
                      value={config.brandSlogan}
                      onChange={(e) => updateConfig('brandSlogan', e.target.value)}
                      placeholder="Örn: Güvenilir Ticaret Çözümleri"
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block mb-1">Müşteri Destek Hattı</span>
                    <input
                      type="text"
                      value={config.supportLine}
                      onChange={(e) => updateConfig('supportLine', e.target.value)}
                      placeholder="Örn: Destek: 0850 606 07 24"
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block mb-1">Alt Bilgi (Footer) Metni</span>
                    <input
                      type="text"
                      value={config.footerText}
                      onChange={(e) => updateConfig('footerText', e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: BÖLÜMLER & SÜTUNLAR */}
            {activeInspectorTab === 'sections' && (
              <>
                <div className="space-y-2.5">
                  <label className="text-xs font-bold text-slate-800 block">Üst Bilgi & GİB Öğeleri</label>
                  {[
                    {
                      label: 'GİB Resmi Amblemi',
                      checked: config.showGibLogo,
                      onChange: (v: boolean) => updateConfig('showGibLogo', v),
                    },
                    {
                      label: 'GİB Standart Karekod (QR)',
                      checked: showQR,
                      onChange: (v: boolean) => {
                        setShowQR(v);
                        markDirty();
                      },
                    },
                    {
                      label: 'ETTN UUID Doğrulama Şeridi',
                      checked: config.showEttn,
                      onChange: (v: boolean) => updateConfig('showEttn', v),
                    },
                    {
                      label: 'İrsaliye / Sipariş / Vade Satırları',
                      checked: config.showOrderMeta,
                      onChange: (v: boolean) => updateConfig('showOrderMeta', v),
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-slate-700">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600"
                      />
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">Kalem Tablosu Sütunları</label>
                  {[
                    {
                      label: 'Ürün / Stok Kodu Sütunu',
                      checked: config.showProductCode,
                      onChange: (v: boolean) => updateConfig('showProductCode', v),
                    },
                    {
                      label: 'İskonto Oranı & Tutarı Sütunu',
                      checked: config.showDiscountColumn,
                      onChange: (v: boolean) => updateConfig('showDiscountColumn', v),
                    },
                    {
                      label: 'Diğer Vergiler (ÖTV / ÖİV) Sütunu',
                      checked: config.showOtherTaxesColumn,
                      onChange: (v: boolean) => updateConfig('showOtherTaxesColumn', v),
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-slate-700">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600"
                      />
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">Alt Toplam, Yasal & İmza Blokları</label>
                  {[
                    {
                      label: 'Çoklu KDV Matrah Dağılım Tablosu',
                      checked: config.showKdvBreakdown,
                      onChange: (v: boolean) => updateConfig('showKdvBreakdown', v),
                    },
                    {
                      label: 'Yazıyla Tutar ("YALNIZ ...")',
                      checked: config.showAmountInWords,
                      onChange: (v: boolean) => updateConfig('showAmountInWords', v),
                    },
                    {
                      label: '"İrsaliye Yerine Geçer" İbaresi',
                      checked: config.showWaybillNotice,
                      onChange: (v: boolean) => updateConfig('showWaybillNotice', v),
                    },
                    {
                      label: 'Banka / IBAN Hesapları Bloğu',
                      checked: config.showBankSection,
                      onChange: (v: boolean) => updateConfig('showBankSection', v),
                    },
                    {
                      label: 'Teslim Eden / Teslim Alan İmza Kutuları',
                      checked: config.showSignatureBoxes,
                      onChange: (v: boolean) => updateConfig('showSignatureBoxes', v),
                    },
                    {
                      label: 'Kurumsal Alt Bilgi (Footer)',
                      checked: config.showFooter,
                      onChange: (v: boolean) => updateConfig('showFooter', v),
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-slate-700">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600"
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {/* TAB 4: BANKA & NOTLAR */}
            {activeInspectorTab === 'banks' && (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-800">Faturada Görünecek IBAN Hesapları</label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={importStoreBanks}
                        className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                        title="Kasa / Banka modülündeki hesapları aktar"
                      >
                        <Building2 size={11} /> Aktar
                      </button>
                      <button
                        type="button"
                        onClick={addBank}
                        className="px-2 py-1 text-[11px] font-bold bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md hover:bg-emerald-100 flex items-center gap-1"
                      >
                        <Plus size={12} /> Ekle
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {banks.map((bank) => (
                      <div
                        key={bank.id}
                        className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-2 relative"
                      >
                        <button
                          type="button"
                          onClick={() => removeBank(bank.id)}
                          aria-label="Bankayı sil"
                          className="absolute top-2.5 right-2.5 text-slate-400 hover:text-red-600 p-1 rounded"
                        >
                          <Trash2 size={14} />
                        </button>
                        <div className="grid grid-cols-3 gap-2 pr-7">
                          <input
                            type="text"
                            placeholder="Banka Adı"
                            value={bank.bankName}
                            onChange={(e) => updateBank(bank.id, 'bankName', e.target.value)}
                            className="col-span-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                          />
                          <select
                            value={bank.currency || 'TRY'}
                            onChange={(e) => updateBank(bank.id, 'currency', e.target.value)}
                            className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono"
                          >
                            <option value="TRY">TRY</option>
                            <option value="USD">USD</option>
                            <option value="EUR">EUR</option>
                          </select>
                        </div>
                        <input
                          type="text"
                          placeholder="Hesap Sahibi / Unvan"
                          value={bank.accountName}
                          onChange={(e) => updateBank(bank.id, 'accountName', e.target.value)}
                          className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="TR00 0000 0000 0000 0000 0000 00"
                          value={bank.iban}
                          onChange={(e) => updateBank(bank.id, 'iban', e.target.value.toUpperCase())}
                          className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    ))}
                    {banks.length === 0 && (
                      <div className="text-xs text-slate-500 text-center py-4 border border-dashed border-slate-200 rounded-xl">
                        Henüz banka IBAN bilgisi eklenmedi.
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes & Quick Legal Templates */}
                <div className="space-y-2.5 pt-4 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 block">Fatura Alt Notları & Yasal Şartlar</label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_NOTE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.text}` : tpl.text));
                          markDirty();
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-900 rounded-md flex items-center gap-1 transition-colors"
                      >
                        <Sparkles size={10} /> + {tpl.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={5}
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      markDirty();
                    }}
                    placeholder="Her satır ayrı bir not maddesi olarak fatura altında listelenir..."
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs leading-relaxed focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* RIGHT LIVE A4 PREVIEW STAGE */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {/* Preview Controls Bar */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Scenario Simulator */}
              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg text-[11px]">
                {(
                  [
                    { id: 'efatura', label: 'e-Fatura' },
                    { id: 'earsiv', label: 'e-Arşiv' },
                    { id: 'tevkifat', label: 'Tevkifatlı' },
                    { id: 'iade', label: 'İade' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setSelectedRealInvoiceId('demo');
                      setPreviewMode(mode.id);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition-colors whitespace-nowrap ${
                      selectedRealInvoiceId === 'demo' && previewMode === mode.id
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {/* Real Invoice Picker */}
              {(store.eInvoices || []).length > 0 && (
                <div className="flex items-center gap-1.5">
                  <FileText size={13} className="text-slate-400" />
                  <select
                    value={selectedRealInvoiceId}
                    onChange={(e) => setSelectedRealInvoiceId(e.target.value)}
                    className="border border-slate-300 bg-white rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 max-w-[200px]"
                  >
                    <option value="demo">Örnek Çoklu-KDV Fatura</option>
                    {(store.eInvoices || []).slice(0, 15).map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.id} · {inv.customerName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[11px] font-mono text-slate-500 mr-1 hidden sm:inline">
                A4 · 210×297mm
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.1) * 100) / 100))}
                className="p-1.5 border border-slate-200 bg-white hover:bg-slate-100 rounded-md text-slate-600"
                aria-label="Uzaklaştır"
              >
                <ZoomOut size={13} />
              </button>
              <span className="font-mono font-bold tabular-nums text-slate-700 w-11 text-center">
                %{Math.round(zoom * 100)}
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.05, Math.round((z + 0.1) * 100) / 100))}
                className="p-1.5 border border-slate-200 bg-white hover:bg-slate-100 rounded-md text-slate-600"
                aria-label="Yakınlaştır"
              >
                <ZoomIn size={13} />
              </button>
            </div>
          </div>

          {/* Interactive A4 Canvas */}
          <div
            className="p-6 overflow-auto flex justify-center items-start min-h-[760px]"
            style={{
              backgroundColor: '#eef2f6',
              backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          >
            <div
              style={{
                width: `${210 * zoom}mm`,
                minHeight: `${297 * zoom}mm`,
              }}
              className="relative shrink-0"
            >
              <div
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
              >
                <EFaturaDocument
                  id="studio-invoice-preview"
                  invoice={previewInvoiceData}
                  template={resolvedPreviewTemplate}
                  seller={sellerInfo}
                  isPreviewBanner
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
