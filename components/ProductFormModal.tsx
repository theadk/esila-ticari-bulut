import React, { useState, useRef, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  X,
  Save,
  Upload,
  Camera,
  Trash2,
  Plus,
  Mic,
  MicOff,
  Package,
  Tag,
  Layers,
  Warehouse as WarehouseIcon,
  ScanBarcode,
  Sparkles,
  Zap,
  Hash,
  CalendarClock,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Check,
  Eye,
  Store,
  Image as ImageIcon,
  Loader2,
  Percent
} from 'lucide-react';
import { Product, Warehouse, Category, Brand } from '../types';
import toast from 'react-hot-toast';

interface ProductFormModalProps {
  isOpen: boolean;
  isEditing: boolean;
  formData: Product;
  setFormData: React.Dispatch<React.SetStateAction<Product>>;
  categories: Category[];
  brands: Brand[];
  warehouses: Warehouse[];
  exchangeRatesList: { Kod: string; Rate: number }[];
  barcodeType?: string;
  isQuickWhOpen: boolean;
  setIsQuickWhOpen: (open: boolean) => void;
  newWhName: string;
  setNewWhName: (name: string) => void;
  handleQuickWhAdd: () => Promise<void>;
  handleSave: (e: React.FormEvent) => Promise<void>;
  onClose: () => void;
  onOpenBarcodeScanner: () => void;
  speechSupported: boolean;
  isListening: boolean;
  activeSpeechField: string | null;
  startListening: (field: string, updateFn: (text: string) => void) => void;
  resizeImage: (file: File) => Promise<string>;
  uploadImageToServer: (base64String: string) => Promise<string>;
}

const COMMON_UNITS = ['Adet', 'Paket', 'Koli', 'Kutu', 'Kilo', 'Litre', 'Metre'];
const ALL_UNITS = [
  { value: 'Adet', label: 'Adet' },
  { value: 'Paket', label: 'Paket' },
  { value: 'Koli', label: 'Koli' },
  { value: 'Kutu', label: 'Kutu' },
  { value: 'Kilo', label: 'Kilogram (kg)' },
  { value: 'Gram', label: 'Gram (g)' },
  { value: 'Metre Kare', label: 'Metre Kare (m²)' },
  { value: 'Metre Tül', label: 'Metre Tül' },
  { value: 'Dakika', label: 'Dakika' },
  { value: 'Litre', label: 'Litre (L)' },
  { value: 'Metre', label: 'Metre (m)' },
  { value: 'Saat', label: 'Saat' },
  { value: 'Gün', label: 'Gün' }
];

const TAX_RATES = [0, 1, 10, 20];
const CURRENCIES = [
  { code: 'TRY', symbol: '₺', label: 'TRY' },
  { code: 'USD', symbol: '$', label: 'USD' },
  { code: 'EUR', symbol: '€', label: 'EUR' },
  { code: 'GBP', symbol: '£', label: 'GBP' }
];
const QUICK_MARGINS = [15, 25, 40, 60, 100];

const getCurrencySymbol = (code?: string) => {
  switch (code) {
    case 'USD': return '$';
    case 'EUR': return '€';
    case 'GBP': return '£';
    default: return '₺';
  }
};

const formatMoney = (value: number, currency?: string) => {
  const num = Number.isFinite(value) ? value : 0;
  return `${getCurrencySymbol(currency)}${num.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

// Generates a valid EAN-13 barcode (Turkey GS1 prefix 869)
const generateEAN13 = (): string => {
  const prefix = '869';
  let digits = prefix;
  for (let i = 0; i < 9; i++) {
    digits += Math.floor(Math.random() * 10).toString();
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = parseInt(digits[i], 10);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return digits + checkDigit.toString();
};

// Standard Code 128 bar/space width patterns (indices 0..106)
const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112'
];

const Code128BarcodeSvg: React.FC<{ value: string; height?: number }> = ({ value, height = 38 }) => {
  const { bars, totalWidth } = useMemo(() => {
    const clean = value.replace(/[^\x20-\x7E]/g, '') || '0';
    const codes: number[] = [104]; // Start Code B
    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i) - 32;
      codes.push(code);
      checksum += code * (i + 1);
    }
    codes.push(checksum % 103);
    codes.push(106); // Stop

    const quietZone = 8;
    let x = quietZone;
    const rects: { x: number; w: number }[] = [];
    for (const c of codes) {
      const pattern = CODE128_PATTERNS[c] || CODE128_PATTERNS[0];
      for (let j = 0; j < pattern.length; j++) {
        const w = parseInt(pattern[j], 10);
        if (j % 2 === 0) {
          rects.push({ x, w });
        }
        x += w;
      }
    }
    return { bars: rects, totalWidth: x + quietZone };
  }, [value]);

  return (
    <div className="flex flex-col items-center w-full">
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="w-full max-w-[230px] h-[40px]"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Barkod ${value}`}
      >
        <rect x={0} y={0} width={totalWidth} height={height} fill="#ffffff" />
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="#0f172a" />
        ))}
      </svg>
      <span className="text-[11px] font-mono tracking-[0.14em] text-slate-800 mt-1 tabular-nums">
        {value}
      </span>
    </div>
  );
};

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  isOpen,
  isEditing,
  formData,
  setFormData,
  categories,
  brands,
  warehouses,
  exchangeRatesList,
  barcodeType,
  isQuickWhOpen,
  setIsQuickWhOpen,
  newWhName,
  setNewWhName,
  handleQuickWhAdd,
  handleSave,
  onClose,
  onOpenBarcodeScanner,
  speechSupported,
  isListening,
  activeSpeechField,
  startListening,
  resizeImage,
  uploadImageToServer
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [previewMode, setPreviewMode] = useState<'catalog' | 'pos'>('catalog');
  const [mobileView, setMobileView] = useState<'form' | 'preview'>('form');
  const [variantInput, setVariantInput] = useState('');
  const [activeSection, setActiveSection] = useState<'identity' | 'pricing' | 'inventory' | 'tracking'>('identity');
  const [isSaving, setIsSaving] = useState(false);

  const formScrollRef = useRef<HTMLDivElement>(null);
  const identityRef = useRef<HTMLElement>(null);
  const pricingRef = useRef<HTMLElement>(null);
  const inventoryRef = useRef<HTMLElement>(null);
  const trackingRef = useRef<HTMLElement>(null);

  const subCategories = useMemo(() => {
    return categories.find((c) => c.name === formData.category)?.subCategories || [];
  }, [categories, formData.category]);

  const metrics = useMemo(() => {
    const purchase = Number(formData.purchasePrice) || 0;
    const sell = Number(formData.price) || 0;
    const taxRate = Number(formData.taxRate ?? 20);
    const stock = Number(formData.stock) || 0;

    const profitPerUnit = sell - purchase;
    const marginPercent = sell > 0 ? (profitPerUnit / sell) * 100 : 0;
    const markupPercent = purchase > 0 ? (profitPerUnit / purchase) * 100 : 0;
    const priceExclTax = taxRate > 0 ? sell / (1 + taxRate / 100) : sell;
    const taxAmount = sell - priceExclTax;
    const totalInventoryValue = sell * stock;
    const totalInventoryCost = purchase * stock;

    // Bar breakdown percentages relative to selling price
    const safeSell = Math.max(sell, purchase, 1);
    const costShare = Math.min(100, Math.max(0, (purchase / safeSell) * 100));
    const taxShare = sell > 0 ? Math.min(100 - costShare, Math.max(0, (taxAmount / safeSell) * 100)) : 0;
    const netProfitShare = sell > purchase ? Math.max(0, 100 - costShare - taxShare) : 0;

    return {
      purchase,
      sell,
      taxRate,
      stock,
      profitPerUnit,
      marginPercent,
      markupPercent,
      priceExclTax,
      taxAmount,
      totalInventoryValue,
      totalInventoryCost,
      costShare,
      taxShare,
      netProfitShare
    };
  }, [formData.purchasePrice, formData.price, formData.taxRate, formData.stock]);

  const completion = useMemo(() => {
    const checks = [
      { label: 'Görsel', done: Boolean(formData.image) },
      { label: 'Ürün Adı', done: Boolean(formData.name?.trim()) },
      { label: 'Kod', done: Boolean(formData.code?.trim()) },
      { label: 'Kategori', done: Boolean(formData.category?.trim()) },
      { label: 'Fiyat', done: Number(formData.price) > 0 },
      { label: 'Depo', done: Boolean(formData.warehouseStocks?.some((w) => w.warehouseId?.trim())) }
    ];
    const doneCount = checks.filter((c) => c.done).length;
    return {
      checks,
      doneCount,
      total: checks.length,
      percent: Math.round((doneCount / checks.length) * 100)
    };
  }, [formData]);

  const activeRate = useMemo(() => {
    if (!formData.currency || formData.currency === 'TRY') return null;
    return exchangeRatesList.find((r) => r.Kod === formData.currency) || null;
  }, [formData.currency, exchangeRatesList]);

  if (!isOpen) return null;

  const scrollToSection = (section: 'identity' | 'pricing' | 'inventory' | 'tracking') => {
    setActiveSection(section);
    const map = {
      identity: identityRef,
      pricing: pricingRef,
      inventory: inventoryRef,
      tracking: trackingRef
    };
    map[section].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const processImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Lütfen geçerli bir görsel dosyası seçin.');
      return;
    }
    try {
      setIsUploadingImage(true);
      const resized = await resizeImage(file);
      const serverUrl = await uploadImageToServer(resized);
      setFormData((prev) => ({ ...prev, image: serverUrl }));
      toast.success('Ürün görseli yüklendi.');
    } catch {
      toast.error('Resim işlenirken hata oluştu');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processImageFile(file);
    }
  };

  const handleCurrencyChange = (newCurrency: string) => {
    const oldCurrency = formData.currency || 'TRY';
    if (oldCurrency === newCurrency) return;

    let newPrice = formData.price;
    let newPurchasePrice = formData.purchasePrice || 0;

    if (oldCurrency === 'TRY' && newCurrency !== 'TRY') {
      const rateObj = exchangeRatesList.find((r) => r.Kod === newCurrency);
      if (rateObj && rateObj.Rate > 0) {
        newPrice = Number((formData.price / rateObj.Rate).toFixed(2));
        newPurchasePrice = Number((newPurchasePrice / rateObj.Rate).toFixed(2));
      }
    } else if (oldCurrency !== 'TRY' && newCurrency === 'TRY') {
      const rateObj = exchangeRatesList.find((r) => r.Kod === oldCurrency);
      if (rateObj && rateObj.Rate > 0) {
        newPrice = Number((formData.price * rateObj.Rate).toFixed(2));
        newPurchasePrice = Number((newPurchasePrice * rateObj.Rate).toFixed(2));
      }
    } else if (oldCurrency !== 'TRY' && newCurrency !== 'TRY') {
      const oldRate = exchangeRatesList.find((r) => r.Kod === oldCurrency)?.Rate;
      const newRate = exchangeRatesList.find((r) => r.Kod === newCurrency)?.Rate;
      if (oldRate && newRate && newRate > 0) {
        newPrice = Number(((formData.price * oldRate) / newRate).toFixed(2));
        newPurchasePrice = Number(((newPurchasePrice * oldRate) / newRate).toFixed(2));
      }
    }

    setFormData((prev) => ({
      ...prev,
      currency: newCurrency,
      price: newPrice,
      purchasePrice: newPurchasePrice
    }));
  };

  const applyQuickMarkup = (markupPercent: number) => {
    const base = Number(formData.purchasePrice) || 0;
    if (base <= 0) {
      toast.error('Önce alış fiyatını girin.');
      return;
    }
    const calculated = Number((base * (1 + markupPercent / 100)).toFixed(2));
    setFormData((prev) => ({ ...prev, price: calculated }));
  };

  const addVariantTokens = (raw: string) => {
    const tokens = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    setFormData((prev) => {
      const existing = prev.variants || [];
      const merged = [...existing];
      tokens.forEach((t) => {
        if (!merged.includes(t)) merged.push(t);
      });
      return { ...prev, variants: merged };
    });
    setVariantInput('');
  };

  const removeVariant = (variantToRemove: string) => {
    setFormData((prev) => ({
      ...prev,
      variants: (prev.variants || []).filter((v) => v !== variantToRemove)
    }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await handleSave(e);
    } finally {
      setIsSaving(false);
    }
  };

  const stockState =
    metrics.stock <= 0
      ? { label: 'Stok Yok', color: 'text-red-600', dot: 'bg-red-500', bar: 'bg-red-500' }
      : metrics.stock <= 10
      ? { label: 'Kritik Stok', color: 'text-amber-600', dot: 'bg-amber-500', bar: 'bg-amber-500' }
      : { label: 'Stokta Hazır', color: 'text-emerald-600', dot: 'bg-emerald-500', bar: 'bg-emerald-500' };

  const activeWarehouses = (formData.warehouseStocks || []).filter((w) => w.warehouseId?.trim());
  const isQR = barcodeType === 'QR';

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-50 flex items-center justify-center p-2 sm:p-4 lg:p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-studio-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl h-[94vh] max-h-[900px] flex flex-col overflow-hidden">
        {/* Top Studio Bar */}
        <header className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              <span>Ürün Yönetimi</span>
              <span className="text-slate-300">/</span>
              <span className="text-emerald-700">{isEditing ? 'Ürün Düzenle' : 'Yeni Ürün Stüdyosu'}</span>
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              <h3 id="product-studio-title" className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {formData.name?.trim() || (isEditing ? 'Ürün Düzenle' : 'Yeni Ürün Ekle')}
              </h3>
              <span className="hidden md:inline-flex items-center text-xs text-slate-500 font-mono tabular-nums">
                {formData.code || 'KOD-YOK'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Real form readiness indicator */}
            <div className="hidden lg:flex items-center gap-2.5 pr-3 border-r border-slate-200">
              <div className="text-right">
                <div className="text-[11px] font-medium text-slate-500">Kart Hazırlığı</div>
                <div className="text-xs font-semibold text-slate-800 tabular-nums">
                  {completion.doneCount}/{completion.total} alan
                </div>
              </div>
              <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${completion.percent}%` }}
                />
              </div>
            </div>

            {/* Mobile Form / Preview Switch */}
            <div className="flex lg:hidden bg-slate-100 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setMobileView('form')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mobileView === 'form' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Bilgiler
              </button>
              <button
                type="button"
                onClick={() => setMobileView('preview')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1 ${
                  mobileView === 'preview' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Eye size={13} />
                Önizleme
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex px-3.5 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              İptal
            </button>
            <button
              type="submit"
              form="visual-product-form"
              disabled={isSaving || isUploadingImage}
              className="px-4 sm:px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shadow-sm"
            >
              {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>{isEditing ? 'Güncelle' : 'Ürünü Kaydet'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {/* Split-Pane Studio Body */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* LEFT COLUMN: Structured Visual Form */}
          <div
            className={`flex-1 flex flex-col min-w-0 min-h-0 bg-white ${
              mobileView === 'preview' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Section Anchor Navigation */}
            <nav className="px-4 sm:px-6 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-1 overflow-x-auto shrink-0">
              {[
                { id: 'identity', label: 'Görsel & Kimlik', icon: ImageIcon },
                { id: 'pricing', label: 'Fiyat & Kârlılık', icon: Tag },
                { id: 'inventory', label: 'Depo & Stok', icon: WarehouseIcon },
                { id: 'tracking', label: 'Varyant & Takip', icon: Layers }
              ].map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id as typeof activeSection)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-white text-emerald-700 border border-slate-200 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Scrollable Form Content */}
            <form
              id="visual-product-form"
              onSubmit={handleFormSubmit}
              className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 divide-y divide-slate-100"
            >
              <div ref={formScrollRef} />

              {/* SECTION 1: GÖRSEL & KİMLİK */}
              <section ref={identityRef} className="pb-6 space-y-5 scroll-mt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Ürün Görseli ve Temel Kimlik</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Fotoğrafı sürükleyip bırakın veya kamerayla çekin; görseller otomatik 600×600px optimize edilir.
                    </p>
                  </div>
                </div>

                {/* Visual Media Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed transition-all p-4 flex flex-col sm:flex-row items-center gap-5 ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/60'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                  }`}
                >
                  {/* Visual Preview Square */}
                  <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-xl border border-slate-200 bg-white overflow-hidden relative group shrink-0 flex items-center justify-center">
                    {isUploadingImage ? (
                      <div className="flex flex-col items-center gap-2 text-emerald-600">
                        <Loader2 size={24} className="animate-spin" />
                        <span className="text-xs font-medium">Yükleniyor...</span>
                      </div>
                    ) : formData.image ? (
                      <>
                        <img
                          src={formData.image}
                          alt={formData.name || 'Ürün önizlemesi'}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-slate-900/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, image: undefined }))}
                            className="p-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                            title="Görseli Kaldır"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400 p-3 text-center">
                        <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center mb-2">
                          <Package size={22} className="text-slate-400" />
                        </div>
                        <span className="text-[11px] font-medium text-slate-500">Görsel Yok</span>
                      </div>
                    )}
                  </div>

                  {/* Upload Controls */}
                  <div className="flex-1 w-full space-y-3 text-center sm:text-left">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {formData.image ? 'Ürün görseli hazır' : 'Görseli buraya sürükleyin veya yükleyin'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        PNG, JPG veya WEBP · Katalog, Hızlı Satış ve E-Ticaret ekranlarında görünür.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      <label className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-2 transition-colors">
                        <Upload size={15} />
                        <span>{formData.image ? 'Görseli Değiştir' : 'Dosya Seç'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) processImageFile(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <label className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer inline-flex items-center gap-2 transition-colors">
                        <Camera size={15} />
                        <span>Kamera ile Çek</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) processImageFile(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {formData.image && (
                        <button
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, image: undefined }))}
                          className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 size={14} />
                          <span>Kaldır</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Product Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ürün Adı <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="Örn: Kablosuz Barkod Okuyucu Pro 2D"
                    value={formData.name}
                    onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all"
                  />
                </div>

                {/* Code & Barcode */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Ürün Kodu (SKU) <span className="text-red-500">*</span>
                    </label>
                    <input
                      required
                      type="text"
                      value={formData.code}
                      onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
                      className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">Barkod</label>
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, barcode: generateEAN13() }))}
                        className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                      >
                        <Sparkles size={12} />
                        <span>Otomatik EAN-13 Üret</span>
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="869..."
                        value={formData.barcode || ''}
                        onChange={(e) => setFormData((prev) => ({ ...prev, barcode: e.target.value }))}
                        className="w-full px-3.5 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={onOpenBarcodeScanner}
                        className="px-3 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors flex items-center justify-center shrink-0"
                        title="Kamera ile Barkod Oku"
                      >
                        <ScanBarcode size={18} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Visual Unit Selector */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Ölçü Birimi</label>
                    <select
                      value={formData.unit || 'Adet'}
                      onChange={(e) => setFormData((prev) => ({ ...prev, unit: e.target.value }))}
                      className="text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-emerald-500"
                    >
                      {ALL_UNITS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_UNITS.map((unit) => {
                      const selected = (formData.unit || 'Adet') === unit;
                      return (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, unit }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            selected
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {unit}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Category, Subcategory & Brand */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Kategori <span className="text-red-500">*</span>
                    </label>
                    <select
                      required
                      value={formData.category}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, category: e.target.value, subCategory: '' }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
                    >
                      <option value="">Kategori Seçin</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Alt Kategori</label>
                    <select
                      value={formData.subCategory || ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, subCategory: e.target.value }))}
                      disabled={!formData.category}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">Alt Kategori Seçin</option>
                      {subCategories.map((sc) => (
                        <option key={sc} value={sc}>
                          {sc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Marka</label>
                    <select
                      value={formData.brand || ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, brand: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
                    >
                      <option value="">Marka Seçin</option>
                      {brands.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Short Description with Speech Recognition */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Kısa Açıklama</label>
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          startListening('urunDescription', (text) =>
                            setFormData((prev) => ({
                              ...prev,
                              description: prev.description ? `${prev.description} ${text}` : text
                            }))
                          )
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          isListening && activeSpeechField === 'urunDescription'
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {isListening && activeSpeechField === 'urunDescription' ? (
                          <>
                            <MicOff size={13} />
                            <span>Durdur</span>
                          </>
                        ) : (
                          <>
                            <Mic size={13} />
                            <span>Sesle Yazdır</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Teknik özellikler, ambalaj notu veya kısa satış açıklaması..."
                    value={formData.description || ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 resize-none"
                  />
                </div>
              </section>

              {/* SECTION 2: FİYATLANDIRMA & KÂRLILIK */}
              <section ref={pricingRef} className="py-6 space-y-5 scroll-mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Fiyatlandırma ve Vergi</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Alış ve satış fiyatlarını girin; kâr marjı ve KDV dağılımı sağda anlık hesaplanır.
                    </p>
                  </div>
                  {activeRate && (
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      1 {activeRate.Kod} = ₺{activeRate.Rate.toFixed(2)}
                    </span>
                  )}
                </div>

                {/* Currency & Tax Rate Visual Segmented Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Para Birimi</label>
                    <div className="grid grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-lg">
                      {CURRENCIES.map((cur) => {
                        const active = (formData.currency || 'TRY') === cur.code;
                        return (
                          <button
                            key={cur.code}
                            type="button"
                            onClick={() => handleCurrencyChange(cur.code)}
                            className={`py-1.5 rounded-md text-xs font-semibold transition-all tabular-nums ${
                              active
                                ? 'bg-white text-emerald-700 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {cur.symbol} {cur.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">KDV Oranı</label>
                    <div className="grid grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-lg">
                      {TAX_RATES.map((rate) => {
                        const active = Number(formData.taxRate ?? 20) === rate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, taxRate: rate }))}
                            className={`py-1.5 rounded-md text-xs font-semibold transition-all tabular-nums ${
                              active
                                ? 'bg-white text-emerald-700 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            %{rate}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Price Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Alış Fiyatı</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                        {getCurrencySymbol(formData.currency)}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={formData.purchasePrice || ''}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, purchasePrice: Number(e.target.value) }))
                        }
                        className="w-full pl-8 pr-3 py-2 text-sm font-semibold tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Satış Fiyatı <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-emerald-600">
                        {getCurrencySymbol(formData.currency)}
                      </span>
                      <input
                        required
                        type="number"
                        step="0.01"
                        min="0"
                        value={formData.price}
                        onChange={(e) => setFormData((prev) => ({ ...prev, price: Number(e.target.value) }))}
                        className="w-full pl-8 pr-3 py-2 text-sm font-bold tabular-nums text-slate-900 border border-emerald-400 bg-emerald-50/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tedarikçi Satış Fiyatı
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                        {getCurrencySymbol(formData.currency)}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Opsiyonel"
                        value={formData.supplierPrice || ''}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, supplierPrice: Number(e.target.value) }))
                        }
                        className="w-full pl-8 pr-3 py-2 text-sm font-semibold tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Markup Helper */}
                {metrics.purchase > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                      <Percent size={12} />
                      Alışa kâr ekle:
                    </span>
                    {QUICK_MARGINS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyQuickMarkup(pct)}
                        className="px-2.5 py-1 text-xs font-medium tabular-nums text-slate-700 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-md transition-colors"
                      >
                        +%{pct}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* SECTION 3: DEPO & STOK DAĞILIMI */}
              <section ref={inventoryRef} className="py-6 space-y-4 scroll-mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Depo ve Stok Dağılımı</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ürünün bulunduğu depoları ve açılış stok miktarlarını belirleyin.
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-500 mr-2">Toplam Stok</span>
                    <span className="text-sm font-bold text-emerald-700 tabular-nums">
                      {formData.stock} {formData.unit || 'Adet'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {(formData.warehouseStocks || []).map((ws, i) => {
                    const share =
                      metrics.stock > 0 ? Math.round(((Number(ws.stock) || 0) / metrics.stock) * 100) : 0;
                    return (
                      <div
                        key={i}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <select
                            required
                            value={ws.warehouseId}
                            onChange={(e) => {
                              const newStocks = [...(formData.warehouseStocks || [])];
                              newStocks[i] = { ...newStocks[i], warehouseId: e.target.value };
                              setFormData((prev) => ({
                                ...prev,
                                warehouseStocks: newStocks,
                                warehouse: newStocks[0]?.warehouseId
                              }));
                            }}
                            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
                          >
                            <option value="">Depo Seçin</option>
                            {warehouses.map((wh) => (
                              <option key={wh.id} value={wh.name}>
                                {wh.name}
                              </option>
                            ))}
                          </select>
                          <div className="relative w-28 sm:w-32">
                            <input
                              required
                              type="number"
                              step="0.01"
                              placeholder="Miktar"
                              value={ws.stock === 0 ? '' : ws.stock}
                              onChange={(e) => {
                                const newStocks = [...(formData.warehouseStocks || [])];
                                newStocks[i] = { ...newStocks[i], stock: Number(e.target.value) };
                                const totalStock = newStocks.reduce(
                                  (sum, s) => sum + (Number(s.stock) || 0),
                                  0
                                );
                                setFormData((prev) => ({
                                  ...prev,
                                  warehouseStocks: newStocks,
                                  stock: totalStock
                                }));
                              }}
                              className="w-full px-3 py-2 text-sm font-semibold tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const newStocks = [...(formData.warehouseStocks || [])];
                              newStocks.splice(i, 1);
                              const totalStock = newStocks.reduce(
                                (sum, s) => sum + (Number(s.stock) || 0),
                                0
                              );
                              setFormData((prev) => ({
                                ...prev,
                                warehouseStocks: newStocks,
                                stock: totalStock,
                                warehouse: newStocks[0]?.warehouseId || ''
                              }));
                            }}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Depo Satırını Kaldır"
                          >
                            <X size={18} />
                          </button>
                        </div>

                        {metrics.stock > 0 && ws.warehouseId && (
                          <div className="flex items-center gap-2.5">
                            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${share}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums w-9 text-right">
                              %{share}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        warehouseStocks: [...(prev.warehouseStocks || []), { warehouseId: '', stock: 0 }]
                      }))
                    }
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1.5"
                  >
                    <Plus size={15} />
                    <span>Başka Depo Ekle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsQuickWhOpen(true)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
                  >
                    <Plus size={15} />
                    <span>Yeni Depo Tanımla</span>
                  </button>
                </div>

                {isQuickWhOpen && (
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      type="text"
                      value={newWhName}
                      onChange={(e) => setNewWhName(e.target.value)}
                      placeholder="Yeni depo adı (Örn: Merkez Depo)"
                      className="flex-1 px-3 py-1.5 border border-slate-300 bg-white rounded-lg text-sm focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={handleQuickWhAdd}
                      className="bg-emerald-600 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-emerald-700 transition-colors"
                    >
                      Depo Ekle
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsQuickWhOpen(false)}
                      className="bg-white border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-100 transition-colors"
                    >
                      İptal
                    </button>
                  </div>
                )}
              </section>

              {/* SECTION 4: VARYANTLAR & İZLENEBİLİRLİK */}
              <section ref={trackingRef} className="pt-6 pb-4 space-y-5 scroll-mt-4">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Durum, Varyasyonlar ve Satış Seçenekleri</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ürünün aktif/pasif durumunu belirleyin, varyasyon ekleyin ve izlenebilirlik modlarını seçin.
                  </p>
                </div>

                {/* Product Status (Aktif / Pasif) */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Ürün Durumu</div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {(formData.status || 'Aktif') === 'Pasif'
                        ? 'Pasif ürünler satış, sipariş, teklif, transfer ve diğer işlemlerde kullanılamaz.'
                        : 'Aktif ürün tüm satış, stok ve sipariş işlemlerinde kullanılabilir.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0 w-full sm:w-44">
                    {(['Aktif', 'Pasif'] as const).map((st) => {
                      const isSelected = (formData.status || 'Aktif') === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, status: st }))}
                          className={`py-1.5 text-xs font-semibold rounded-md transition-all ${
                            isSelected
                              ? st === 'Aktif'
                                ? 'bg-emerald-700 text-white shadow-xs'
                                : 'bg-slate-700 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Variant Chips Input */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Varyasyonlar (Enter veya virgül ile ekleyin)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={variantInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.includes(',')) {
                          addVariantTokens(val);
                        } else {
                          setVariantInput(val);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addVariantTokens(variantInput);
                        }
                      }}
                      placeholder="Örn: S, M, L, Siyah, Beyaz..."
                      className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => addVariantTokens(variantInput)}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                    >
                      Ekle
                    </button>
                  </div>
                  {(formData.variants || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2.5">
                      {(formData.variants || []).map((variant) => (
                        <span
                          key={variant}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200"
                        >
                          <span>{variant}</span>
                          <button
                            type="button"
                            onClick={() => removeVariant(variant)}
                            className="text-slate-400 hover:text-red-600 transition-colors"
                            aria-label={`${variant} varyantını kaldır`}
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Visual Interactive Toggle Tiles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      key: 'showInQuickSale' as const,
                      title: 'Hızlı Satışta Göster',
                      desc: 'POS ekranında tek dokunuşla satışa çıkar.',
                      icon: Zap
                    },
                    {
                      key: 'hasSerialTracking' as const,
                      title: 'Seri No Takibi',
                      desc: 'Her adet için benzersiz seri numarası izle.',
                      icon: Hash
                    },
                    {
                      key: 'hasLotTracking' as const,
                      title: 'Lot / Parti Takibi',
                      desc: 'Üretim partisi bazlı stok hareketi tut.',
                      icon: ShieldCheck
                    },
                    {
                      key: 'hasExpirationTracking' as const,
                      title: 'SKT Takibi',
                      desc: 'Son kullanma tarihine göre uyarı al.',
                      icon: CalendarClock
                    }
                  ].map((item) => {
                    const Icon = item.icon;
                    const checked = Boolean(formData[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() =>
                          setFormData((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                          checked
                            ? 'border-emerald-500 bg-emerald-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                            checked ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Icon size={16} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                                checked
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check size={11} strokeWidth={3} />}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </form>
          </div>

          {/* RIGHT COLUMN: Sticky Live Visual Preview Studio */}
          <aside
            className={`w-full lg:w-[400px] xl:w-[430px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50 overflow-y-auto p-4 sm:p-5 space-y-5 ${
              mobileView === 'form' ? 'hidden lg:block' : 'block flex-1'
            }`}
          >
            {/* Preview Mode Switcher */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Canlı Görsel Önizleme
              </span>
              <div className="flex bg-slate-200/70 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('catalog')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                    previewMode === 'catalog'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  <Eye size={12} />
                  Katalog
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('pos')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                    previewMode === 'pos'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  <Store size={12} />
                  Hızlı Satış
                </button>
              </div>
            </div>

            {/* 1. LIVE PRODUCT CARD PREVIEW */}
            {previewMode === 'catalog' ? (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="aspect-[16/10] bg-slate-100 relative flex items-center justify-center overflow-hidden">
                  {formData.image ? (
                    <img
                      src={formData.image}
                      alt={formData.name || 'Ürün görseli'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Package size={40} strokeWidth={1.5} className="text-slate-300 mb-2" />
                      <span className="text-xs font-medium text-slate-400">
                        Görsel yüklendiğinde burada görünür
                      </span>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between">
                    <span className="px-2 py-0.5 bg-slate-900/75 text-white text-[11px] font-mono rounded backdrop-blur-sm">
                      {formData.code || 'URN-0000'}
                    </span>
                    <span className="px-2 py-0.5 bg-white/95 text-slate-800 text-[11px] font-semibold rounded border border-slate-200/80 flex items-center gap-1.5 tabular-nums">
                      <span className={`w-1.5 h-1.5 rounded-full ${stockState.dot}`} />
                      {metrics.stock} {formData.unit || 'Adet'}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 truncate">
                      {[
                        formData.category || 'Kategori seçilmedi',
                        formData.subCategory,
                        formData.brand
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    <h5 className="text-base font-bold text-slate-900 mt-0.5 leading-snug line-clamp-2 flex items-center justify-between gap-2">
                      <span className="truncate">{formData.name?.trim() || 'Yeni Ürün Adı'}</span>
                      {(formData.status || 'Aktif') === 'Pasif' && (
                        <span className="text-[11px] font-semibold text-red-600 shrink-0">Pasif</span>
                      )}
                    </h5>
                    {formData.description?.trim() && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                        {formData.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        KDV Dahil (%{metrics.taxRate})
                      </div>
                      <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                        {formatMoney(metrics.sell, formData.currency)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-xs font-semibold ${stockState.color}`}>
                        {stockState.label}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        KDV Hariç: {formatMoney(metrics.priceExclTax, formData.currency)}
                      </div>
                    </div>
                  </div>

                  {(formData.variants || []).length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-600">
                      <span className="text-slate-400 mr-1.5">Seçenekler:</span>
                      <span className="font-medium">{(formData.variants || []).join(' · ')}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* POS Quick-Sale Tile Preview */
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Hızlı Satış (POS) Ekran Görünümü</span>
                  <span className={formData.showInQuickSale ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                    {formData.showInQuickSale ? 'Aktif' : 'Kapalı'}
                  </span>
                </div>
                <div className="w-48 mx-auto rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="h-28 bg-slate-100 relative flex items-center justify-center overflow-hidden">
                    {formData.image ? (
                      <img src={formData.image} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Package size={28} className="text-slate-300" />
                    )}
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-semibold tabular-nums">
                      {metrics.stock} {formData.unit || 'Adet'}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {formData.name?.trim() || 'Ürün Adı'}
                    </div>
                    <div className="text-sm font-bold text-emerald-700 mt-1 tabular-nums">
                      {formatMoney(metrics.sell, formData.currency)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. LIVE PROFITABILITY & TAX BREAKDOWN */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Kârlılık ve Fiyat Analizi</span>
                {metrics.sell > 0 && metrics.purchase > 0 && (
                  <span
                    className={`text-xs font-bold tabular-nums inline-flex items-center gap-1 ${
                      metrics.profitPerUnit < 0
                        ? 'text-red-600'
                        : metrics.marginPercent < 15
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {metrics.profitPerUnit < 0 ? (
                      <TrendingDown size={14} />
                    ) : metrics.marginPercent < 15 ? (
                      <AlertTriangle size={14} />
                    ) : (
                      <TrendingUp size={14} />
                    )}
                    %{metrics.marginPercent.toFixed(1)} marj
                  </span>
                )}
              </div>

              {/* Stacked Visual Bar: Cost / Tax / Net Profit */}
              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  {metrics.costShare > 0 && (
                    <div
                      className="h-full bg-slate-500 transition-all duration-300"
                      style={{ width: `${metrics.costShare}%` }}
                      title="Alış Maliyeti"
                    />
                  )}
                  {metrics.taxShare > 0 && (
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${metrics.taxShare}%` }}
                      title="KDV Tutarı"
                    />
                  )}
                  {metrics.netProfitShare > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${metrics.netProfitShare}%` }}
                      title="Brüt Kâr Payı"
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-slate-500" />
                    Maliyet
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-amber-400" />
                    KDV (%{metrics.taxRate})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-sm bg-emerald-500" />
                    Kâr
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Birim Brüt Kâr</div>
                  <div
                    className={`text-sm font-bold tabular-nums mt-0.5 ${
                      metrics.profitPerUnit < 0 ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {metrics.profitPerUnit >= 0 ? '+' : ''}
                    {formatMoney(metrics.profitPerUnit, formData.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">KDV Tutarı</div>
                  <div className="text-sm font-bold tabular-nums text-slate-900 mt-0.5">
                    {formatMoney(metrics.taxAmount, formData.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Stok Satış Değeri</div>
                  <div className="text-sm font-semibold tabular-nums text-slate-800 mt-0.5">
                    {formatMoney(metrics.totalInventoryValue, formData.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Alışa Göre Artış</div>
                  <div className="text-sm font-semibold tabular-nums text-slate-800 mt-0.5">
                    {metrics.purchase > 0 ? `%${metrics.markupPercent.toFixed(1)}` : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. LIVE THERMAL BARCODE LABEL PREVIEW */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Raf Etiketi Önizlemesi ({isQR ? 'QR' : 'Barkod'})
                </span>
                {!formData.barcode && (
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, barcode: generateEAN13() }))}
                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    <Sparkles size={12} />
                    Üret
                  </button>
                )}
              </div>

              <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 text-center">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {formData.name?.trim() || 'Ürün Adı Önizlemesi'}
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  {formData.code || 'URN-0000'}
                </div>

                <div className="my-2 flex items-center justify-center min-h-[54px] overflow-hidden">
                  {formData.barcode?.trim() ? (
                    isQR ? (
                      <QRCodeSVG value={formData.barcode.trim()} size={58} />
                    ) : (
                      <Code128BarcodeSvg value={formData.barcode.trim()} height={38} />
                    )
                  ) : (
                    <div className="text-[11px] text-slate-400 flex flex-col items-center gap-1">
                      <ScanBarcode size={24} className="text-slate-300" />
                      <span>Barkod girildiğinde etiket oluşur</span>
                    </div>
                  )}
                </div>

                <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                  {formatMoney(metrics.sell, formData.currency)}
                </div>
              </div>
            </div>

            {/* 4. WAREHOUSE DISTRIBUTION PREVIEW */}
            {activeWarehouses.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">Depo Dağılımı</span>
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    {metrics.stock} {formData.unit || 'Adet'}
                  </span>
                </div>
                <div className="space-y-2">
                  {activeWarehouses.map((w, idx) => {
                    const qty = Number(w.stock) || 0;
                    const pct = metrics.stock > 0 ? Math.round((qty / metrics.stock) * 100) : 0;
                    return (
                      <div key={`${w.warehouseId}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-700 font-medium truncate">{w.warehouseId}</span>
                          <span className="text-slate-600 font-semibold tabular-nums">
                            {qty} {formData.unit || 'Adet'} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${stockState.bar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
