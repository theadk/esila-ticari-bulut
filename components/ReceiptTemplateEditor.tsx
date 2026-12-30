import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  EyeOff,
  Save,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Printer,
  Usb,
  Wifi,
  Monitor,
  FileText,
  Receipt,
  Settings2,
  RefreshCw,
  Scissors,
  Banknote,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import { Settings } from '../types';
import {
  isWebUsbSupported,
  pairUsbThermalPrinter,
  printViaWebUsb,
  testNetworkThermalPrinter,
} from '../lib/thermalPrinterClient';
import { printEArsivThermalCopy, printInfoReceiptThermal } from '../lib/autoEArsiv';
import { numberToTurkishWords } from '../lib/printUtils';

interface ReceiptTemplateEditorProps {
  store: any;
}

export const ReceiptTemplateEditor: React.FC<ReceiptTemplateEditorProps> = ({ store }) => {
  const [sectionTab, setSectionTab] = useState<'template' | 'port'>('template');
  const [templateType, setTemplateType] = useState<'earsiv' | 'bilgi_fisi'>('earsiv');

  const [formData, setFormData] = useState<Partial<Settings>>({
    receiptTemplate_logoPosition: 'center',
    receiptTemplate_logoSize: 120,
    receiptTemplate_showTaxInfo: true,
    receiptTemplate_showAddress: true,
    receiptTemplate_showPhone: true,
    receiptTemplate_fontSize: '11px',
    receiptTemplate_paperWidth: '300px',
    printer_header_text: '',
    printer_footer_text: 'Bizi tercih ettiğiniz için teşekkür ederiz.',

    // 80mm E-Arşiv template defaults
    earsiv80_title: 'E-ARŞİV FATURA',
    earsiv80_subtitle: 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ',
    earsiv80_show_qr: true,
    earsiv80_show_ettn: true,
    earsiv80_show_kdv_breakdown: true,
    earsiv80_show_words_total: true,
    earsiv80_show_waybill_note: true,
    earsiv80_legal_note: "509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.",
    earsiv80_footer_text: '',

    // Printer port & hardware defaults
    printer_connection_type: 'browser',
    printer_usb_device_name: '',
    printer_usb_vendor_id: '',
    printer_usb_product_id: '',
    printer_network_ip: '',
    printer_network_port: 9100,
    printer_char_width: 48,
    printer_codepage: 'CP857',
    printer_auto_cut: true,
    printer_open_drawer: false,
    printer_copies: 1,
    printer_auto_print_pos: true,
  });

  const [isSaved, setIsSaved] = useState(false);
  const [fitToScreen, setFitToScreen] = useState(true);
  const [scale, setScale] = useState(1);

  // Printer port test states
  const [isPairingUsb, setIsPairingUsb] = useState(false);
  const [isTestingUsb, setIsTestingUsb] = useState(false);
  const [isTestingNetwork, setIsTestingNetwork] = useState(false);
  const [networkTestResult, setNetworkTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const previewContainerRef = useRef<HTMLDivElement>(null);
  const receiptPaperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (store.settings) {
      const s = store.settings as Settings;
      setFormData({
        receiptTemplate_logoPosition: s.receiptTemplate_logoPosition || 'center',
        receiptTemplate_logoSize: s.receiptTemplate_logoSize || 120,
        receiptTemplate_showTaxInfo: s.receiptTemplate_showTaxInfo !== false,
        receiptTemplate_showAddress: s.receiptTemplate_showAddress !== false,
        receiptTemplate_showPhone: s.receiptTemplate_showPhone !== false,
        receiptTemplate_fontSize: s.receiptTemplate_fontSize || '11px',
        receiptTemplate_paperWidth: s.receiptTemplate_paperWidth || '300px',
        printer_header_text: s.printer_header_text || '',
        printer_footer_text: s.printer_footer_text || 'Bizi tercih ettiğiniz için teşekkür ederiz.',

        earsiv80_title: s.earsiv80_title || 'E-ARŞİV FATURA',
        earsiv80_subtitle: s.earsiv80_subtitle || 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ',
        earsiv80_show_qr: s.earsiv80_show_qr !== false,
        earsiv80_show_ettn: s.earsiv80_show_ettn !== false,
        earsiv80_show_kdv_breakdown: s.earsiv80_show_kdv_breakdown !== false,
        earsiv80_show_words_total: s.earsiv80_show_words_total !== false,
        earsiv80_show_waybill_note: s.earsiv80_show_waybill_note !== false,
        earsiv80_legal_note:
          s.earsiv80_legal_note ||
          "509 Sıra No'lu VUK Genel Tebliği uyarınca elektronik ortamda düzenlenmiştir.",
        earsiv80_footer_text: s.earsiv80_footer_text || '',

        printer_connection_type: s.printer_connection_type || 'browser',
        printer_usb_device_name: s.printer_usb_device_name || '',
        printer_usb_vendor_id: s.printer_usb_vendor_id || '',
        printer_usb_product_id: s.printer_usb_product_id || '',
        printer_network_ip: s.printer_network_ip || '',
        printer_network_port: Number(s.printer_network_port) || 9100,
        printer_char_width: Number(s.printer_char_width) === 32 ? 32 : 48,
        printer_codepage: s.printer_codepage || 'CP857',
        printer_auto_cut: s.printer_auto_cut !== false,
        printer_open_drawer: Boolean(s.printer_open_drawer),
        printer_copies: Number(s.printer_copies) || 1,
        printer_auto_print_pos: s.printer_auto_print_pos !== false,
      });
    }
  }, [store.settings]);

  useEffect(() => {
    const updateScale = () => {
      if (!fitToScreen || !previewContainerRef.current || !receiptPaperRef.current) {
        setScale(1);
        return;
      }
      const container = previewContainerRef.current;
      const paper = receiptPaperRef.current;

      const availableWidth = container.clientWidth - 28;
      const availableHeight = container.clientHeight - 52;

      const naturalWidth = paper.offsetWidth || 300;
      const naturalHeight = paper.offsetHeight || 520;

      const widthRatio = availableWidth / naturalWidth;
      const heightRatio = availableHeight / naturalHeight;

      const nextScale = Math.min(1, widthRatio, heightRatio);
      setScale(Number.isFinite(nextScale) && nextScale > 0.35 ? nextScale : 1);
    };

    const timer = setTimeout(updateScale, 40);
    window.addEventListener('resize', updateScale);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateScale);
    };
  }, [fitToScreen, formData, store.settings, templateType, sectionTab]);

  const mergedSettings: Settings = {
    ...(store.settings || {}),
    ...(formData as Settings),
  };

  const handleSave = () => {
    store.setSettings(mergedSettings);
    try {
      localStorage.setItem(
        'esila_hizlisatis_autoprint',
        String(mergedSettings.printer_auto_print_pos !== false)
      );
    } catch {}
    setIsSaved(true);
    toast.success('Yazıcı portu ve 80mm şablon ayarları kaydedildi.');
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handlePairUsb = async () => {
    setIsPairingUsb(true);
    try {
      const res = await pairUsbThermalPrinter();
      if (res.success) {
        setFormData((prev) => ({
          ...prev,
          printer_connection_type: 'usb',
          printer_usb_device_name: res.deviceName || '',
          printer_usb_vendor_id: res.vendorId || '',
          printer_usb_product_id: res.productId || '',
        }));
        toast.success(`USB yazıcı eşleştirildi: ${res.deviceName}`);
      } else {
        toast.error(res.error || 'USB yazıcı seçilemedi.');
      }
    } finally {
      setIsPairingUsb(false);
    }
  };

  const handleTestUsbPrint = async () => {
    setIsTestingUsb(true);
    try {
      const res = await printViaWebUsb({ kind: 'test' }, mergedSettings);
      if (res.success) {
        toast.success('USB 80mm test fişi yazıcıya gönderildi!');
      } else {
        toast.error(res.error || 'USB yazıcı testi başarısız.');
      }
    } finally {
      setIsTestingUsb(false);
    }
  };

  const handleTestNetwork = async (printTestPage: boolean) => {
    const ip = String(formData.printer_network_ip || '').trim();
    const port = Number(formData.printer_network_port) || 9100;
    if (!ip) {
      toast.error('Lütfen önce yazıcı IP adresini girin (Örn: 192.168.1.100).');
      return;
    }
    setIsTestingNetwork(true);
    setNetworkTestResult(null);
    try {
      const res = await testNetworkThermalPrinter({
        ip,
        port,
        printTestPage,
        charWidth: Number(formData.printer_char_width) === 32 ? 32 : 48,
        codepage: (formData.printer_codepage as any) || 'CP857',
        autoCut: formData.printer_auto_cut !== false,
        openDrawer: Boolean(formData.printer_open_drawer),
      });
      if (res.success) {
        const msg = res.message || `${ip}:${port} bağlantısı başarılı (${res.latencyMs ?? 0}ms).`;
        setNetworkTestResult({ success: true, message: msg });
        toast.success(msg);
      } else {
        const errMsg = res.error || 'Ağ yazıcısına ulaşılamadı.';
        setNetworkTestResult({ success: false, message: errMsg });
        toast.error(errMsg);
      }
    } finally {
      setIsTestingNetwork(false);
    }
  };

  const handleSamplePrint = () => {
    const sampleDate = new Date().toISOString();
    const sampleLines = [
      { name: 'Örnek Ürün A (KDV %20)', quantity: 2, unit: 'Adet', price: 120, total: 240, taxRate: 20 },
      { name: 'Örnek Ürün B (KDV %10)', quantity: 1, unit: 'Adet', price: 110, total: 110, taxRate: 10 },
    ];
    if (templateType === 'earsiv') {
      printEArsivThermalCopy({
        settings: mergedSettings,
        documentID: `${mergedSettings.prefix_earsiv || 'EAR'}${new Date().getFullYear()}000000101`,
        documentUUID: '8f3b2c4e-9a12-4d6b-8e71-5c90f12a34b8',
        orderId: 'HS-TEST-1001',
        customerName: 'Örnek Müşteri Ltd. Şti.',
        paymentMethod: 'Kredi Kartı',
        date: sampleDate,
        items: sampleLines,
        total: 350,
        pricesIncludeTax: true,
        autoPrint: true,
      });
      toast.success('80mm E-Arşiv örnek çıktısı yazıcıya gönderildi.');
    } else {
      printInfoReceiptThermal({
        settings: mergedSettings,
        receiptNumber: 'FS-1001',
        customerName: 'Örnek Müşteri',
        paymentMethod: 'Kredi Kartı',
        date: sampleDate,
        items: sampleLines,
        total: 350,
        autoPrint: true,
      });
      toast.success('80mm Bilgi Fişi örnek çıktısı yazıcıya gönderildi.');
    }
  };

  // Live preview computed values
  const storeName = store.settings?.companyName || 'ESİLA TİCARİ';
  const storeAddress = formData.receiptTemplate_showAddress
    ? store.settings?.address || 'Örnek Mah. Atatürk Cad. No:1, İstanbul'
    : '';
  const storePhone = formData.receiptTemplate_showPhone
    ? store.settings?.phone || '0850 123 45 67'
    : '';
  const taxOffice = formData.receiptTemplate_showTaxInfo
    ? store.settings?.taxOffice || 'Marmara Kurumlar V.D.'
    : '';
  const taxNumber = formData.receiptTemplate_showTaxInfo
    ? store.settings?.taxNumber || '1234567890'
    : '';
  const companyLogo =
    formData.receiptTemplate_logoPosition !== 'hidden' ? store.settings?.companyLogo : undefined;
  const fontSize = formData.receiptTemplate_fontSize || '11px';
  const fontPx = parseInt(fontSize, 10) || 11;
  const paperWidth = formData.receiptTemplate_paperWidth || '300px';
  const logoAlign =
    formData.receiptTemplate_logoPosition === 'left'
      ? 'left'
      : formData.receiptTemplate_logoPosition === 'right'
      ? 'right'
      : 'center';

  const sampleItems = [
    { name: 'Örnek Ürün A', quantity: 2, unit: 'Adet', price: 120.0, total: 240.0, taxRate: 20 },
    { name: 'Örnek Ürün B', quantity: 1, unit: 'Adet', price: 110.0, total: 110.0, taxRate: 10 },
  ];
  const sampleNet20 = 240 / 1.2;
  const sampleTax20 = 240 - sampleNet20;
  const sampleNet10 = 110 / 1.1;
  const sampleTax10 = 110 - sampleNet10;
  const sampleTotalMatrah = sampleNet20 + sampleNet10;
  const sampleTotalKdv = sampleTax20 + sampleTax10;
  const sampleGrandTotal = 350;

  const sampleQrPayload = JSON.stringify({
    vkntckn: taxNumber || '1234567890',
    avkntckn: '11111111111',
    senaryo: 'EARSIVFATURA',
    tip: 'SATIS',
    tarih: new Date().toISOString().slice(0, 10),
    no: `${mergedSettings.prefix_earsiv || 'EAR'}${new Date().getFullYear()}000000101`,
    ettn: '8f3b2c4e-9a12-4d6b-8e71-5c90f12a34b8',
    parabirimi: 'TRY',
    odenecek: '350.00',
  });

  const connType = formData.printer_connection_type || 'browser';

  return (
    <div className="space-y-5">
      {/* Üst Sekme ve Aktif Port Özeti */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
        <div className="inline-flex p-1 bg-white rounded-lg border border-gray-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setSectionTab('template')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors ${
              sectionTab === 'template'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText size={15} />
            80mm E-Arşiv & Bilgi Fişi Şablonu
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('port')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors ${
              sectionTab === 'port'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Settings2 size={15} />
            Yazıcı Portu & Donanım (USB / Network)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-gray-200 font-medium text-gray-700">
            {connType === 'usb' ? (
              <Usb size={13} className="text-indigo-600" />
            ) : connType === 'network' ? (
              <Wifi size={13} className="text-emerald-600" />
            ) : (
              <Monitor size={13} className="text-slate-600" />
            )}
            Aktif Port:{' '}
            <strong>
              {connType === 'usb'
                ? formData.printer_usb_device_name || 'USB (ESC/POS)'
                : connType === 'network'
                ? `${formData.printer_network_ip || 'IP Girilmedi'}:${formData.printer_network_port || 9100}`
                : 'Tarayıcı / Sistem Yazıcısı'}
            </strong>
          </span>
          <button
            type="button"
            onClick={handleSamplePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold transition-colors"
          >
            <Printer size={13} />
            Örnek 80mm Yazdır
          </button>
        </div>
      </div>

      {sectionTab === 'template' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Sol Kontroller */}
          <div className="lg:col-span-6 space-y-4">
            {/* Şablon Tipi Seçimi */}
            <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
              <label className="block text-xs font-bold text-gray-700 mb-2">
                Düzenlenen 80mm Belge Şablonu
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTemplateType('earsiv')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border-2 text-xs font-semibold transition-colors ${
                    templateType === 'earsiv'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <FileText size={15} />
                  80mm E-Arşiv Fatura
                </button>
                <button
                  type="button"
                  onClick={() => setTemplateType('bilgi_fisi')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border-2 text-xs font-semibold transition-colors ${
                    templateType === 'bilgi_fisi'
                      ? 'border-slate-700 bg-slate-100 text-slate-900'
                      : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <Receipt size={15} />
                  80mm Bilgi Fişi
                </button>
              </div>
            </div>

            {/* 80mm E-Arşiv Özel Alanları */}
            {templateType === 'earsiv' && (
              <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-2">
                  <FileText size={15} className="text-emerald-600" />
                  80mm E-Arşiv Fatura Şablon İçeriği
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Fatura Üst Başlığı
                    </label>
                    <input
                      type="text"
                      value={formData.earsiv80_title || ''}
                      onChange={(e) => setFormData({ ...formData, earsiv80_title: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="E-ARŞİV FATURA"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Alt Başlık
                    </label>
                    <input
                      type="text"
                      value={formData.earsiv80_subtitle || ''}
                      onChange={(e) => setFormData({ ...formData, earsiv80_subtitle: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                    <span className="text-xs font-medium text-gray-700">GİB Doğrulama QR Kodu</span>
                    <input
                      type="checkbox"
                      className="accent-emerald-600 w-4 h-4"
                      checked={formData.earsiv80_show_qr !== false}
                      onChange={(e) => setFormData({ ...formData, earsiv80_show_qr: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                    <span className="text-xs font-medium text-gray-700">ETTN (UUID) Göster</span>
                    <input
                      type="checkbox"
                      className="accent-emerald-600 w-4 h-4"
                      checked={formData.earsiv80_show_ettn !== false}
                      onChange={(e) => setFormData({ ...formData, earsiv80_show_ettn: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                    <span className="text-xs font-medium text-gray-700">KDV Oran Dökümü</span>
                    <input
                      type="checkbox"
                      className="accent-emerald-600 w-4 h-4"
                      checked={formData.earsiv80_show_kdv_breakdown !== false}
                      onChange={(e) =>
                        setFormData({ ...formData, earsiv80_show_kdv_breakdown: e.target.checked })
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                    <span className="text-xs font-medium text-gray-700">Yazıyla Tutar (Yalnız)</span>
                    <input
                      type="checkbox"
                      className="accent-emerald-600 w-4 h-4"
                      checked={formData.earsiv80_show_words_total !== false}
                      onChange={(e) =>
                        setFormData({ ...formData, earsiv80_show_words_total: e.target.checked })
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer sm:col-span-2">
                    <span className="text-xs font-medium text-gray-700">
                      "İrsaliye yerine geçer." ibaresini yazdır
                    </span>
                    <input
                      type="checkbox"
                      className="accent-emerald-600 w-4 h-4"
                      checked={formData.earsiv80_show_waybill_note !== false}
                      onChange={(e) =>
                        setFormData({ ...formData, earsiv80_show_waybill_note: e.target.checked })
                      }
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Yasal Dipnot Metni
                  </label>
                  <input
                    type="text"
                    value={formData.earsiv80_legal_note || ''}
                    onChange={(e) => setFormData({ ...formData, earsiv80_legal_note: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    E-Arşiv Özel Alt Mesaj (Boşsa Genel Alt Bilgi Kullanılır)
                  </label>
                  <input
                    type="text"
                    value={formData.earsiv80_footer_text || ''}
                    onChange={(e) => setFormData({ ...formData, earsiv80_footer_text: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Örn: Faturanızı gib.gov.tr üzerinden sorgulayabilirsiniz."
                  />
                </div>
              </div>
            )}

            {/* Logo ve Başlık Yerleşimi */}
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-gray-800">Logo ve Firma Bilgileri</h3>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1.5">Logo Konumu</label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'left', label: 'Sola Dayalı', icon: AlignLeft },
                    { id: 'center', label: 'Ortalı', icon: AlignCenter },
                    { id: 'right', label: 'Sağa Dayalı', icon: AlignRight },
                    { id: 'hidden', label: 'Gizli', icon: EyeOff },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = formData.receiptTemplate_logoPosition === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            receiptTemplate_logoPosition: opt.id as any,
                          })
                        }
                        className={`flex flex-col items-center py-2 px-2 rounded-lg border transition-colors ${
                          active
                            ? opt.id === 'hidden'
                              ? 'border-red-500 bg-red-50 text-red-700'
                              : 'border-emerald-500 bg-emerald-50 text-emerald-700'
                            : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        <Icon size={15} className="mb-1" />
                        <span className="text-[11px] font-medium">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formData.receiptTemplate_logoPosition !== 'hidden' && (
                <div>
                  <div className="flex justify-between items-center text-xs text-gray-600 mb-1">
                    <span>Logo Genişliği</span>
                    <span className="font-mono font-semibold text-gray-800">
                      {formData.receiptTemplate_logoSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="240"
                    step="10"
                    value={formData.receiptTemplate_logoSize || 120}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_logoSize: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="text-xs font-medium text-gray-700">Vergi / VKN</span>
                  <input
                    type="checkbox"
                    className="accent-emerald-600 w-4 h-4"
                    checked={Boolean(formData.receiptTemplate_showTaxInfo)}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_showTaxInfo: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="text-xs font-medium text-gray-700">Açık Adres</span>
                  <input
                    type="checkbox"
                    className="accent-emerald-600 w-4 h-4"
                    checked={Boolean(formData.receiptTemplate_showAddress)}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_showAddress: e.target.checked })
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 border border-gray-100 rounded-lg bg-gray-50 cursor-pointer">
                  <span className="text-xs font-medium text-gray-700">Telefon No</span>
                  <input
                    type="checkbox"
                    className="accent-emerald-600 w-4 h-4"
                    checked={Boolean(formData.receiptTemplate_showPhone)}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_showPhone: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Üst Başlık / Şube Notu
                  </label>
                  <input
                    type="text"
                    value={formData.printer_header_text || ''}
                    onChange={(e) => setFormData({ ...formData, printer_header_text: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Örn: MERKEZ ŞUBE"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Genel Alt Bilgi Metni
                  </label>
                  <input
                    type="text"
                    value={formData.printer_footer_text || ''}
                    onChange={(e) => setFormData({ ...formData, printer_footer_text: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Bizi tercih ettiğiniz için teşekkür ederiz."
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Font Boyutu</label>
                  <select
                    value={formData.receiptTemplate_fontSize || '11px'}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_fontSize: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    <option value="10px">Çok Küçük (10px)</option>
                    <option value="11px">80mm Standart (11px)</option>
                    <option value="12px">Normal (12px)</option>
                    <option value="14px">Büyük (14px)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Rulo Kağıt Genişliği
                  </label>
                  <select
                    value={formData.receiptTemplate_paperWidth || '300px'}
                    onChange={(e) =>
                      setFormData({ ...formData, receiptTemplate_paperWidth: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    <option value="200px">58mm Termal (200px)</option>
                    <option value="300px">80mm Termal (300px)</option>
                    <option value="400px">100mm (400px)</option>
                  </select>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className={`w-full flex justify-center items-center gap-2 py-2.5 px-4 rounded-xl shadow-sm text-sm font-semibold text-white transition-colors ${
                isSaved ? 'bg-green-600 hover:bg-green-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {isSaved ? (
                <>
                  <CheckCircle2 size={18} />
                  Ayarlar Kaydedildi
                </>
              ) : (
                <>
                  <Save size={18} />
                  Şablon ve Yazıcı Ayarlarını Kaydet
                </>
              )}
            </button>
          </div>

          {/* Sağ Canlı Önizleme */}
          <div
            ref={previewContainerRef}
            className="lg:col-span-6 bg-slate-100 p-4 rounded-xl flex flex-col items-center justify-between border border-gray-200 relative overflow-hidden min-h-[540px]"
          >
            <div className="w-full flex items-center justify-between mb-2 shrink-0">
              <h4 className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                Canlı Önizleme · {templateType === 'earsiv' ? '80mm E-Arşiv Fatura' : '80mm Bilgi Fişi'} (
                {paperWidth === '200px' ? '58mm' : paperWidth === '300px' ? '80mm' : paperWidth})
              </h4>
              <button
                type="button"
                onClick={() => setFitToScreen(!fitToScreen)}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-2xs"
              >
                {fitToScreen ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
                <span>{fitToScreen ? 'Ekrana Sığdırıldı' : '1:1 Boyut'}</span>
              </button>
            </div>

            <div className="flex-1 w-full flex items-start justify-center overflow-auto py-2">
              <div
                ref={receiptPaperRef}
                className="bg-white text-black shadow-xl border border-gray-200 transition-transform duration-150 origin-top"
                style={{
                  width: paperWidth,
                  maxWidth: '100%',
                  fontFamily: "'Courier New', Courier, monospace",
                  fontSize,
                  lineHeight: 1.3,
                  padding: '12px',
                  boxSizing: 'border-box',
                  transform: fitToScreen && scale < 1 ? `scale(${scale})` : 'none',
                }}
              >
                {templateType === 'earsiv' && (
                  <div style={{ textAlign: 'center', marginBottom: '4px' }}>
                    <img
                      src="/assets/aistudio/gib-logo_050ad036.png"
                      alt="T.C. Hazine ve Maliye Bakanlığı - Gelir İdaresi Başkanlığı"
                      style={{
                        width: '56px',
                        height: '56px',
                        display: 'inline-block',
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                )}

                {companyLogo && (
                  <div style={{ textAlign: logoAlign as any, marginBottom: '6px' }}>
                    <img
                      src={companyLogo}
                      alt="Logo"
                      style={{
                        maxWidth: `${formData.receiptTemplate_logoSize || 120}px`,
                        maxHeight: '64px',
                        display: 'inline-block',
                        objectFit: 'contain',
                      }}
                    />
                  </div>
                )}

                {templateType === 'earsiv' && (
                  <div
                    style={{
                      border: '1.5px solid #000',
                      textAlign: 'center',
                      padding: '4px 6px',
                      marginBottom: '6px',
                    }}
                  >
                    <div style={{ fontSize: `${fontPx + 2}px`, fontWeight: 700 }}>
                      {formData.earsiv80_title || 'E-ARŞİV FATURA'}
                    </div>
                    {formData.earsiv80_subtitle && (
                      <div style={{ fontSize: `${Math.max(8, fontPx - 2)}px`, fontWeight: 600 }}>
                        {formData.earsiv80_subtitle}
                      </div>
                    )}
                  </div>
                )}

                {templateType === 'bilgi_fisi' && formData.printer_header_text && (
                  <div
                    className="text-center font-bold"
                    style={{ fontSize: `${fontPx + 2}px`, marginBottom: '3px' }}
                  >
                    {formData.printer_header_text}
                  </div>
                )}

                <div
                  className="text-center font-bold uppercase"
                  style={{ fontSize: `${fontPx + 1}px`, marginBottom: '2px' }}
                >
                  {storeName}
                </div>

                {storeAddress && (
                  <div className="text-center" style={{ fontSize: `${Math.max(9, fontPx - 1.5)}px` }}>
                    {storeAddress}
                  </div>
                )}
                {storePhone && (
                  <div className="text-center" style={{ fontSize: `${Math.max(9, fontPx - 1.5)}px` }}>
                    Tel: {storePhone}
                  </div>
                )}
                {(taxOffice || taxNumber) && (
                  <div className="text-center" style={{ fontSize: `${Math.max(9, fontPx - 1.5)}px` }}>
                    {taxOffice ? `V.D: ${taxOffice}` : ''} {taxNumber ? `VKN: ${taxNumber}` : ''}
                  </div>
                )}
                {templateType === 'earsiv' && formData.printer_header_text && (
                  <div className="text-center" style={{ fontSize: `${Math.max(9, fontPx - 1.5)}px` }}>
                    {formData.printer_header_text}
                  </div>
                )}

                <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

                {templateType === 'earsiv' ? (
                  <>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Fatura No:</span>
                      <span className="font-bold">
                        {mergedSettings.prefix_earsiv || 'EAR'}
                        {new Date().getFullYear()}000000101
                      </span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Tarih:</span>
                      <span>{new Date().toLocaleString('tr-TR')}</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Senaryo / Tip:</span>
                      <span>EARSIVFATURA / SATIŞ</span>
                    </div>
                    {formData.earsiv80_show_ettn !== false && (
                      <div style={{ fontSize: `${Math.max(8, fontPx - 2.5)}px`, wordBreak: 'break-all', marginTop: '2px' }}>
                        <strong>ETTN:</strong> 8f3b2c4e-9a12-4d6b-8e71-5c90f12a34b8
                      </div>
                    )}
                    <div style={{ borderBottom: '1px dashed #000', margin: '5px 0' }} />
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Sayın:</span>
                      <span className="font-bold">Örnek Müşteri Ltd. Şti.</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>TCKN / VKN:</span>
                      <span>11111111111</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Tarih:</span>
                      <span>{new Date().toLocaleString('tr-TR')}</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Fiş No:</span>
                      <span>FS-1001</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Müşteri:</span>
                      <span>Perakende Müşteri</span>
                    </div>
                  </>
                )}

                <div style={{ borderBottom: '1px dashed #000', margin: '5px 0' }} />

                {sampleItems.map((item, idx) => (
                  <div key={idx} style={{ marginBottom: '4px' }}>
                    <div className="flex justify-between font-bold" style={{ fontSize: `${Math.max(9, fontPx - 0.5)}px` }}>
                      <span>{item.name}</span>
                      <span>{item.total.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(8.5, fontPx - 2)}px`, color: '#333' }}>
                      <span>
                        {item.quantity} {item.unit} x {item.price.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                      </span>
                      {templateType === 'earsiv' && <span>KDV %{item.taxRate}</span>}
                    </div>
                  </div>
                ))}

                <div style={{ borderTop: '1px dashed #000', margin: '5px 0' }} />

                {templateType === 'earsiv' ? (
                  <>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Mal/Hizmet Toplam:</span>
                      <span>{sampleTotalMatrah.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                    {formData.earsiv80_show_kdv_breakdown !== false && (
                      <>
                        <div className="flex justify-between" style={{ fontSize: `${Math.max(8.5, fontPx - 1.5)}px` }}>
                          <span>KDV (%10):</span>
                          <span>{sampleTax10.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                        </div>
                        <div className="flex justify-between" style={{ fontSize: `${Math.max(8.5, fontPx - 1.5)}px` }}>
                          <span>KDV (%20):</span>
                          <span>{sampleTax20.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px` }}>
                      <span>Toplam KDV:</span>
                      <span>{sampleTotalKdv.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                    <div
                      className="flex justify-between font-bold"
                      style={{
                        fontSize: `${fontPx + 2}px`,
                        borderTop: '1.5px solid #000',
                        borderBottom: '1.5px solid #000',
                        padding: '3px 0',
                        margin: '4px 0',
                      }}
                    >
                      <span>ÖDENECEK TUTAR:</span>
                      <span>{sampleGrandTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                    {formData.earsiv80_show_words_total !== false && (
                      <div style={{ fontSize: `${Math.max(8.5, fontPx - 2)}px`, marginTop: '3px' }}>
                        <strong>Yalnız:</strong> {numberToTurkishWords(sampleGrandTotal)}
                      </div>
                    )}
                    {formData.earsiv80_show_qr !== false && (
                      <div className="text-center py-2 my-1 border-y border-dashed border-black">
                        <div className="inline-block">
                          <QRCodeSVG value={sampleQrPayload} size={76} level="M" />
                        </div>
                        <div style={{ fontSize: '8.5px', fontWeight: 600, marginTop: '2px' }}>
                          GİB E-Arşiv Doğrulama Karekodu
                        </div>
                      </div>
                    )}
                    <div className="text-center" style={{ fontSize: '8.5px', marginTop: '4px' }}>
                      {formData.earsiv80_show_waybill_note !== false && (
                        <div className="font-bold">İrsaliye yerine geçer.</div>
                      )}
                      {formData.earsiv80_legal_note && <div>{formData.earsiv80_legal_note}</div>}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between font-bold" style={{ fontSize: `${fontPx + 2}px` }}>
                      <span>TOPLAM:</span>
                      <span>{sampleGrandTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</span>
                    </div>
                    <div className="flex justify-between" style={{ fontSize: `${Math.max(9, fontPx - 1)}px`, marginTop: '2px' }}>
                      <span>Ödeme Tipi:</span>
                      <span>Kredi Kartı</span>
                    </div>
                  </>
                )}

                <div style={{ borderTop: '1px dashed #000', margin: '5px 0' }} />
                <div className="text-center" style={{ fontSize: `${Math.max(8.5, fontPx - 1.5)}px`, whiteSpace: 'pre-wrap' }}>
                  {templateType === 'earsiv'
                    ? formData.earsiv80_footer_text ||
                      formData.printer_footer_text ||
                      'Bizi tercih ettiğiniz için teşekkür ederiz.'
                    : formData.printer_footer_text ||
                      'Bizi tercih ettiğiniz için teşekkür ederiz.\nMali değeri yoktur.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Yazıcı Portu & Donanım (USB / Network / Tarayıcı) Sekmesi */
        <div className="max-w-4xl space-y-5">
          {/* 1. Bağlantı Tipi Kartları */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-gray-900">
                80mm Termal Yazıcı Bağlantı Portu
              </h3>
              <p className="text-xs text-gray-600 mt-1">
                Hızlı Satış ve Sipariş ekranlarından 80mm E-Arşiv Fatura ve Bilgi Fişi çıktılarının hangi porttan yazdırılacağını seçin.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, printer_connection_type: 'browser' })}
                className={`text-left p-4 rounded-xl border-2 transition-all ${
                  connType === 'browser'
                    ? 'border-slate-800 bg-slate-50 shadow-xs'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Monitor size={20} className="text-slate-700" />
                  {connType === 'browser' && <CheckCircle2 size={17} className="text-slate-800" />}
                </div>
                <div className="font-bold text-sm text-gray-900">Tarayıcı / Sistem</div>
                <p className="text-xs text-gray-500 mt-1">
                  Windows / macOS sürücülü 80mm termal yazıcı (tüm yazıcılarla uyumlu).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormData({ ...formData, printer_connection_type: 'usb' })}
                className={`text-left p-4 rounded-xl border-2 transition-all ${
                  connType === 'usb'
                    ? 'border-indigo-600 bg-indigo-50/60 shadow-xs'
                    : 'border-gray-200 hover:border-indigo-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Usb size={20} className="text-indigo-600" />
                  {connType === 'usb' && <CheckCircle2 size={17} className="text-indigo-600" />}
                </div>
                <div className="font-bold text-sm text-gray-900">USB Doğrudan (ESC/POS)</div>
                <p className="text-xs text-gray-500 mt-1">
                  WebUSB ile doğrudan USB termal yazıcıya diyaloğsuz anında baskı.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormData({ ...formData, printer_connection_type: 'network' })}
                className={`text-left p-4 rounded-xl border-2 transition-all ${
                  connType === 'network'
                    ? 'border-emerald-600 bg-emerald-50/60 shadow-xs'
                    : 'border-gray-200 hover:border-emerald-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Wifi size={20} className="text-emerald-600" />
                  {connType === 'network' && <CheckCircle2 size={17} className="text-emerald-600" />}
                </div>
                <div className="font-bold text-sm text-gray-900">Ağ Yazıcısı (Network / LAN)</div>
                <p className="text-xs text-gray-500 mt-1">
                  Ethernet / Wi-Fi üzerinden IP:9100 Raw TCP ESC/POS doğrudan baskı.
                </p>
              </button>
            </div>
          </div>

          {/* 2. Seçili Port Ayarları */}
          {connType === 'usb' && (
            <div className="bg-white p-5 rounded-xl border border-indigo-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                    <Usb size={16} className="text-indigo-600" />
                    USB Termal Yazıcı Port Ayarları (WebUSB ESC/POS)
                  </h4>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Epson, Star, Xprinter, Bixolon, Rongta ve Posiflex USB yazıcıları doğrudan eşleştirin.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handlePairUsb}
                    disabled={isPairingUsb}
                    className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Usb size={14} />
                    {isPairingUsb ? 'Cihaz Bekleniyor...' : 'USB Yazıcı Seç & Eşleştir'}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestUsbPrint}
                    disabled={isTestingUsb}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Printer size={14} />
                    {isTestingUsb ? 'Yazdırılıyor...' : 'USB Test Fişi Yazdır'}
                  </button>
                </div>
              </div>

              {!isWebUsbSupported() && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                  <span>
                    Mevcut tarayıcı WebUSB API desteklemiyor. Doğrudan USB baskı için Google Chrome veya Microsoft Edge kullanın (USB erişilemezse sistem otomatik olarak Tarayıcı yazdırmasına düşer).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Eşleştirilen Yazıcı Adı
                  </label>
                  <input
                    type="text"
                    value={formData.printer_usb_device_name || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, printer_usb_device_name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                    placeholder="Örn: Xprinter XP-80C / Epson TM-T88"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    USB Vendor ID (Hex)
                  </label>
                  <input
                    type="text"
                    value={formData.printer_usb_vendor_id || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, printer_usb_vendor_id: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                    placeholder="0x04b8"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    USB Product ID (Hex)
                  </label>
                  <input
                    type="text"
                    value={formData.printer_usb_product_id || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, printer_usb_product_id: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                    placeholder="0x0202"
                  />
                </div>
              </div>
            </div>
          )}

          {connType === 'network' && (
            <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
                    <Wifi size={16} className="text-emerald-600" />
                    Ağ Yazıcısı (Network / LAN Raw TCP ESC/POS)
                  </h4>
                  <p className="text-xs text-gray-600 mt-0.5">
                    80mm termal yazıcınızın yerel ağ IP adresini ve Raw TCP portunu (genellikle 9100) tanımlayın.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestNetwork(false)}
                    disabled={isTestingNetwork}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={isTestingNetwork ? 'animate-spin' : ''} />
                    Bağlantıyı Test Et
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestNetwork(true)}
                    disabled={isTestingNetwork}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Printer size={14} />
                    Ağdan Test Fişi Yazdır
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Yazıcı IP Adresi (IPv4 veya Hostname)
                  </label>
                  <input
                    type="text"
                    value={formData.printer_network_ip || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, printer_network_ip: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="192.168.1.100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    TCP Port (Standart: 9100)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={formData.printer_network_port || 9100}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        printer_network_port: parseInt(e.target.value, 10) || 9100,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <span>Hızlı Port:</span>
                {[9100, 9101, 9102].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setFormData({ ...formData, printer_network_port: p })}
                    className={`px-2 py-0.5 rounded border font-mono ${
                      Number(formData.printer_network_port) === p
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-semibold'
                        : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              {networkTestResult && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    networkTestResult.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {networkTestResult.message}
                </div>
              )}
            </div>
          )}

          {connType === 'browser' && (
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Monitor size={15} />
                Tarayıcı / Sistem Yazıcısı Bilgisi
              </div>
              <p>
                Bilgisayarınızda kurulu 80mm termal yazıcıyı varsayılan yazıcı olarak seçtiğinizde tüm 80mm E-Arşiv Fatura ve Bilgi Fişi çıktıları doğrudan 80mm kağıt düzeniyle yazdırılır.
              </p>
              <p className="text-slate-500">
                İpucu: Yazdırma diyaloğu çıkmadan tamamen sessiz POS baskısı için Chrome kısayoluna <code className="bg-white px-1 py-0.5 rounded border">--kiosk-printing</code> parametresi ekleyebilir veya USB/Ağ ESC/POS modunu kullanabilirsiniz.
              </p>
            </div>
          )}

          {/* 3. ESC/POS Donanım ve Otomasyon Ayarları */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <Settings2 size={16} className="text-emerald-600" />
              ESC/POS Donanım ve Otomatik Yazdırma Seçenekleri
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Satır Karakter Genişliği
                </label>
                <select
                  value={formData.printer_char_width || 48}
                  onChange={(e) =>
                    setFormData({ ...formData, printer_char_width: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:ring-emerald-500 focus:border-emerald-500"
                >
                  <option value={48}>48 Karakter (80mm Rulo — Önerilen)</option>
                  <option value={32}>32 Karakter (58mm Rulo)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Türkçe Karakter Kodlaması
                </label>
                <select
                  value={formData.printer_codepage || 'CP857'}
                  onChange={(e) =>
                    setFormData({ ...formData, printer_codepage: e.target.value as any })
                  }
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:ring-emerald-500 focus:border-emerald-500"
                >
                  <option value="CP857">CP857 (Türkçe DOS — Epson/Xprinter)</option>
                  <option value="CP1254">CP1254 (Windows Türkçe)</option>
                  <option value="UTF8">UTF-8 (Yeni Nesil Yazıcılar)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Kopya Sayısı
                </label>
                <select
                  value={formData.printer_copies || 1}
                  onChange={(e) =>
                    setFormData({ ...formData, printer_copies: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white focus:ring-emerald-500 focus:border-emerald-500"
                >
                  <option value={1}>1 Kopya (Tek Nüsha)</option>
                  <option value={2}>2 Kopya (Müşteri + İşletme)</option>
                  <option value={3}>3 Kopya</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer">
                <span className="text-xs font-medium text-gray-800 flex items-center gap-2">
                  <Scissors size={14} className="text-gray-600" />
                  Otomatik Kağıt Kes
                </span>
                <input
                  type="checkbox"
                  className="accent-emerald-600 w-4 h-4"
                  checked={formData.printer_auto_cut !== false}
                  onChange={(e) => setFormData({ ...formData, printer_auto_cut: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer">
                <span className="text-xs font-medium text-gray-800 flex items-center gap-2">
                  <Banknote size={14} className="text-gray-600" />
                  Para Çekmecesi Aç
                </span>
                <input
                  type="checkbox"
                  className="accent-emerald-600 w-4 h-4"
                  checked={Boolean(formData.printer_open_drawer)}
                  onChange={(e) =>
                    setFormData({ ...formData, printer_open_drawer: e.target.checked })
                  }
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 cursor-pointer">
                <span className="text-xs font-medium text-emerald-950 flex items-center gap-2">
                  <Zap size={14} className="text-emerald-600" />
                  Her Satışta Otomatik Yazdır
                </span>
                <input
                  type="checkbox"
                  className="accent-emerald-600 w-4 h-4"
                  checked={formData.printer_auto_print_pos !== false}
                  onChange={(e) =>
                    setFormData({ ...formData, printer_auto_print_pos: e.target.checked })
                  }
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              className={`px-6 py-2.5 rounded-xl shadow-sm text-sm font-semibold text-white flex items-center gap-2 transition-colors ${
                isSaved ? 'bg-green-600 hover:bg-green-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {isSaved ? (
                <>
                  <CheckCircle2 size={18} />
                  Ayarlar Kaydedildi
                </>
              ) : (
                <>
                  <Save size={18} />
                  Yazıcı Portu ve Şablon Ayarlarını Kaydet
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
