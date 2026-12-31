import React, { useEffect, useMemo, useState } from 'react';
import {
  Printer,
  X,
  Plus,
  Minus,
  Trash2,
  Search,
  Check,
  QrCode,
  Barcode,
  Layers,
  Package,
  AlertTriangle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import { Product } from '../types';
import {
  BARCODE_LABEL_TEMPLATES,
  BarcodeCodeFormat,
  BarcodeLabelTemplate,
  BarcodePrintConfig,
  BarcodePrintItem,
  BarcodeTemplateId,
  encodeBarcodeBars,
  formatProductPrice,
  getBarcodeTemplateById,
  loadSavedBarcodePrintConfig,
  printBarcodeLabelsInIframe,
  resolveProductBarcodeValue,
  saveBarcodePrintConfig,
} from '../lib/barcodeLabelTemplates';
import { turkishIncludes } from '../lib/turkishText';

interface BulkBarcodePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialItems: BarcodePrintItem[];
  allProducts: Product[];
  companyName?: string;
  defaultBarcodeType?: '1D' | 'QR';
  getProductStock: (product: Product) => number;
}

const LiveBarcodeSvg: React.FC<{ value: string; heightClass?: string }> = ({
  value,
  heightClass = 'h-10',
}) => {
  const { bars, totalWidth } = useMemo(() => encodeBarcodeBars(value), [value]);
  const barHeight = 36;
  const fullHeight = 40;

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${fullHeight}`}
      preserveAspectRatio="none"
      className={`w-full ${heightClass} block`}
      role="img"
      aria-label={`Barkod ${value}`}
    >
      <rect x={0} y={0} width={totalWidth} height={fullHeight} fill="#ffffff" />
      {bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.w}
          height={bar.tall ? fullHeight : barHeight}
          fill="#0f172a"
        />
      ))}
    </svg>
  );
};

const LabelLivePreviewCard: React.FC<{
  product: Product;
  template: BarcodeLabelTemplate;
  config: BarcodePrintConfig;
  companyName: string;
}> = ({ product, template, config, companyName }) => {
  const { value: barcodeValue } = resolveProductBarcodeValue(product);
  const priceText = formatProductPrice(product);
  const useQr = config.codeFormat === 'QR' || Boolean(template.isQrSplit);

  const metaParts: string[] = [];
  if (config.showCode && product.code) metaParts.push(product.code);
  if (config.showCategory) {
    const catBrand = [product.brand, product.category].filter(Boolean).join(' / ');
    if (catBrand) metaParts.push(catBrand);
  }
  const metaLine = metaParts.join(' · ');

  // Proportional preview dimensions scaled nicely to ~300px wide max
  const scale = Math.min(310 / template.widthMm, 175 / template.heightMm);
  const previewW = Math.round(template.widthMm * scale);
  const previewH = Math.round(template.heightMm * scale);

  const borderStyle = config.showBorder
    ? 'border-dashed border-slate-400'
    : 'border-slate-300';

  if (template.isQrSplit || (useQr && template.widthMm >= 50 && !template.isShelfStyle)) {
    const qrSize = Math.max(54, Math.min(86, Math.round(previewH * 0.68)));
    return (
      <div
        style={{ width: `${previewW}px`, height: `${previewH}px` }}
        className={`bg-white border ${borderStyle} rounded-sm px-3 py-2 flex items-center gap-3 overflow-hidden shadow-xs select-none`}
      >
        <div className="shrink-0 flex items-center justify-center">
          <QRCodeSVG value={barcodeValue} size={qrSize} level="M" bgColor="#ffffff" fgColor="#0f172a" />
        </div>
        <div className="flex-1 min-w-0 flex flex-col justify-center gap-1 text-left">
          {config.showCompanyName && companyName && (
            <div className="text-[9px] font-semibold text-slate-500 uppercase truncate">
              {companyName}
            </div>
          )}
          <div className="text-xs font-bold text-slate-900 leading-tight line-clamp-2">
            {product.name}
          </div>
          {metaLine && (
            <div className="text-[10px] text-slate-500 truncate">{metaLine}</div>
          )}
          <div className="text-[10px] font-mono text-slate-700 truncate tabular-nums">
            {barcodeValue}
          </div>
          {config.showPrice && (
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-sm font-extrabold text-slate-950 tabular-nums">
                {priceText}
              </span>
              {config.showTaxInfo && (
                <span className="text-[9px] font-medium text-slate-500">KDV Dahil</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (template.isShelfStyle) {
    return (
      <div
        style={{ width: `${previewW}px`, height: `${previewH}px` }}
        className={`bg-white border ${borderStyle} rounded-sm px-3.5 py-2.5 flex flex-col justify-between overflow-hidden shadow-xs select-none`}
      >
        <div className="flex items-start justify-between gap-2.5 border-b border-slate-200 pb-2">
          <div className="flex-1 min-w-0 text-left">
            {config.showCompanyName && companyName && (
              <div className="text-[9px] font-semibold text-slate-500 uppercase truncate">
                {companyName}
              </div>
            )}
            <div className="text-[13px] font-extrabold text-slate-900 leading-tight line-clamp-2">
              {product.name}
            </div>
            {metaLine && (
              <div className="text-[10px] text-slate-500 truncate mt-0.5">{metaLine}</div>
            )}
          </div>
          {config.showPrice && (
            <div className="shrink-0 bg-slate-900 text-white px-2.5 py-1.5 rounded text-right">
              <div className="text-base font-extrabold leading-none tabular-nums whitespace-nowrap">
                {priceText}
              </div>
              <div className="text-[9px] text-slate-300 mt-0.5 whitespace-nowrap">
                {product.unit || 'Adet'}
                {config.showTaxInfo ? ' · KDV Dahil' : ''}
              </div>
            </div>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center pt-1.5">
          {useQr ? (
            <QRCodeSVG value={barcodeValue} size={52} level="M" bgColor="#ffffff" fgColor="#0f172a" />
          ) : (
            <div className="w-4/5 flex flex-col items-center">
              <LiveBarcodeSvg value={barcodeValue} heightClass="h-10" />
              <span className="text-[10px] font-mono font-semibold text-slate-800 tracking-wider mt-0.5 tabular-nums">
                {barcodeValue}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isCompact = template.heightMm <= 22;
  const isLarge = template.heightMm >= 37;

  return (
    <div
      style={{ width: `${previewW}px`, height: `${previewH}px` }}
      className={`bg-white border ${borderStyle} rounded-sm ${
        isCompact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      } flex flex-col justify-between items-center text-center overflow-hidden shadow-xs select-none`}
    >
      <div className="w-full">
        {config.showCompanyName && companyName && !isCompact && (
          <div className="text-[9px] font-semibold text-slate-500 uppercase truncate">
            {companyName}
          </div>
        )}
        <div
          className={`font-bold text-slate-900 leading-tight w-full ${
            isCompact ? 'text-[11px] truncate' : isLarge ? 'text-xs line-clamp-2' : 'text-[11px] truncate'
          }`}
        >
          {product.name}
        </div>
        {metaLine && !isCompact && (
          <div className="text-[9px] text-slate-500 truncate mt-0.5">{metaLine}</div>
        )}
      </div>

      <div className="w-full flex-1 min-h-0 flex flex-col items-center justify-center my-1">
        {useQr ? (
          <QRCodeSVG
            value={barcodeValue}
            size={isCompact ? 42 : isLarge ? 66 : 52}
            level="M"
            bgColor="#ffffff"
            fgColor="#0f172a"
          />
        ) : (
          <div className="w-[90%]">
            <LiveBarcodeSvg
              value={barcodeValue}
              heightClass={isCompact ? 'h-8' : isLarge ? 'h-12' : 'h-10'}
            />
          </div>
        )}
        <span
          className={`font-mono font-semibold text-slate-800 tracking-wider leading-none mt-1 tabular-nums ${
            isCompact ? 'text-[9px]' : 'text-[10px]'
          }`}
        >
          {barcodeValue}
        </span>
      </div>

      {config.showPrice && (
        <div className="flex items-baseline justify-center gap-1.5 w-full">
          <span
            className={`font-extrabold text-slate-950 leading-none tabular-nums ${
              isCompact ? 'text-xs' : isLarge ? 'text-sm' : 'text-[13px]'
            }`}
          >
            {priceText}
          </span>
          {config.showTaxInfo && !isCompact && (
            <span className="text-[9px] font-medium text-slate-500">
              KDV %{Number(product.taxRate ?? 20)} Dahil
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const BulkBarcodePrintModal: React.FC<BulkBarcodePrintModalProps> = ({
  isOpen,
  onClose,
  initialItems,
  allProducts,
  companyName = '',
  defaultBarcodeType = '1D',
  getProductStock,
}) => {
  const normalizedBarcodeType: BarcodeCodeFormat =
    defaultBarcodeType === 'QR' ? 'QR' : '1D';
  const [items, setItems] = useState<BarcodePrintItem[]>([]);
  const [config, setConfig] = useState<BarcodePrintConfig>(() =>
    loadSavedBarcodePrintConfig(normalizedBarcodeType)
  );
  const [templateFilter, setTemplateFilter] = useState<'all' | 'thermal' | 'a4'>('all');
  const [productQuery, setProductQuery] = useState('');
  const [previewProductId, setPreviewProductId] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setItems(initialItems);
    setPreviewProductId(initialItems[0]?.product.id || '');
    setProductQuery('');
    setConfig(loadSavedBarcodePrintConfig(normalizedBarcodeType));
  }, [isOpen, initialItems, normalizedBarcodeType]);

  const activeTemplate = useMemo(
    () => getBarcodeTemplateById(config.templateId),
    [config.templateId]
  );

  const visibleTemplates = useMemo(() => {
    if (templateFilter === 'all') return BARCODE_LABEL_TEMPLATES;
    return BARCODE_LABEL_TEMPLATES.filter((t) => t.category === templateFilter);
  }, [templateFilter]);

  const addableProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    const existingIds = new Set(items.map((it) => it.product.id));
    return allProducts
      .filter(
        (p) =>
          !existingIds.has(p.id) &&
          (turkishIncludes(p.name || '', q) ||
            turkishIncludes(p.code || '', q) ||
            turkishIncludes(p.barcode || '', q))
      )
      .slice(0, 8);
  }, [allProducts, items, productQuery]);

  const totalLabels = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0),
    [items]
  );

  const activeProductCount = useMemo(
    () => items.filter((item) => item.count > 0).length,
    [items]
  );

  const missingBarcodeCount = useMemo(
    () => items.filter((item) => item.count > 0 && !String(item.product.barcode || '').trim()).length,
    [items]
  );

  const pageEstimate = useMemo(() => {
    if (totalLabels === 0) return 0;
    if (activeTemplate.category === 'a4') {
      const perPage = (activeTemplate.columns || 3) * (activeTemplate.rows || 8);
      return Math.ceil(totalLabels / perPage);
    }
    return totalLabels;
  }, [totalLabels, activeTemplate]);

  const previewProduct = useMemo(() => {
    const found = items.find((i) => i.product.id === previewProductId)?.product;
    return found || items[0]?.product || allProducts[0] || null;
  }, [items, previewProductId, allProducts]);

  if (!isOpen) return null;

  const updateConfig = (patch: Partial<BarcodePrintConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveBarcodePrintConfig(next);
      return next;
    });
  };

  const handleSelectTemplate = (tpl: BarcodeLabelTemplate) => {
    updateConfig({
      templateId: tpl.id,
      codeFormat: tpl.defaultCodeFormat,
    });
  };

  const handleCountChange = (productId: string, nextCount: number) => {
    const safe = Math.max(0, Math.min(500, Math.floor(Number(nextCount) || 0)));
    setItems((prev) =>
      prev.map((it) => (it.product.id === productId ? { ...it, count: safe } : it))
    );
  };

  const handleRemoveItem = (productId: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.product.id !== productId);
      if (previewProductId === productId) {
        setPreviewProductId(next[0]?.product.id || '');
      }
      return next;
    });
  };

  const handleAddProduct = (product: Product) => {
    setItems((prev) => [{ product, count: 1 }, ...prev]);
    setPreviewProductId(product.id);
    setProductQuery('');
  };

  const handleSetAllCount = (count: number) => {
    setItems((prev) => prev.map((it) => ({ ...it, count })));
  };

  const handleIncrementAll = () => {
    setItems((prev) =>
      prev.map((it) => ({ ...it, count: Math.min(500, (Number(it.count) || 0) + 1) }))
    );
  };

  const handleSetCountFromStock = () => {
    let adjustedCount = 0;
    setItems((prev) =>
      prev.map((it) => {
        const stock = Math.max(0, Math.floor(getProductStock(it.product)));
        const nextQty = Math.min(500, stock > 0 ? stock : 0);
        if (nextQty > 0) adjustedCount++;
        return { ...it, count: nextQty };
      })
    );
    toast.success(
      adjustedCount > 0
        ? `${adjustedCount} ürün için etiket adedi mevcut stok miktarına eşitlendi.`
        : 'Stok miktarı 0 olan ürünler için adet 0 olarak ayarlandı.'
    );
  };

  const handlePrint = () => {
    if (totalLabels <= 0) {
      toast.error('Yazdırmak için en az 1 adet etiket belirleyin.');
      return;
    }
    saveBarcodePrintConfig(config);
    const ok = printBarcodeLabelsInIframe({
      items,
      config,
      companyName,
    });
    if (ok) {
      toast.success(
        `${totalLabels} adet etiket "${activeTemplate.name}" şablonu ile yazdırmaya hazırlandı.`
      );
    } else {
      toast.error('Yazdırma penceresi başlatılamadı.');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px] z-50 flex items-center justify-center p-3 sm:p-5 text-left">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Printer size={19} className="text-emerald-600 shrink-0" />
              <span>Toplu Barkod Etiketi Yazdırma</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Termal rulo veya A4 tabaka şablonunu seçin, ürün başına etiket adedini belirleyin ve canlı önizleyerek yazdırın.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X size={20} />
          </button>
        </div>

        {/* Workspace 2-Column Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* LEFT PANE: Selected Products & Copy Counts */}
          <div className="lg:col-span-6 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-slate-200">
            {/* Search & Add Product Bar */}
            <div className="p-4 border-b border-slate-200 space-y-3 bg-white shrink-0">
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Listeye başka ürün ekle (ad, stok kodu veya barkod)..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                {addableProducts.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {addableProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAddProduct(p)}
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono truncate">
                            {p.code || '-'} · {p.barcode || 'Barkodsuz'}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                          <Plus size={13} />
                          Ekle
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Bulk Quantity Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Listede <strong className="text-slate-900">{items.length}</strong> ürün
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetAllCount(1)}
                    disabled={items.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
                  >
                    Tümü 1 Adet
                  </button>
                  <button
                    type="button"
                    onClick={handleSetCountFromStock}
                    disabled={items.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
                  >
                    Stok Kadar
                  </button>
                  <button
                    type="button"
                    onClick={handleIncrementAll}
                    disabled={items.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
                  >
                    +1 Artır
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAllCount(0)}
                    disabled={items.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
                  >
                    Sıfırla
                  </button>
                </div>
              </div>
            </div>

            {/* Missing Barcode Notice */}
            {missingBarcodeCount > 0 && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-900 shrink-0">
                <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                <span>
                  <strong>{missingBarcodeCount}</strong> üründe barkod tanımlı değil — bu etiketlerde otomatik olarak <strong>Stok Kodu</strong> barkoda dönüştürülecek.
                </span>
              </div>
            )}

            {/* Product Items List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
              {items.length === 0 ? (
                <div className="py-16 px-6 text-center text-slate-500">
                  <Package size={32} className="mx-auto text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-slate-700">Yazdırılacak ürün seçilmedi</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Yukarıdaki arama kutusundan ürün arayarak listeye ekleyebilirsiniz.
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const { value: resolvedCode, isFallbackCode } = resolveProductBarcodeValue(
                    item.product
                  );
                  const stockQty = getProductStock(item.product);
                  const isPreviewing = previewProduct?.id === item.product.id;

                  return (
                    <div
                      key={item.product.id}
                      onClick={() => setPreviewProductId(item.product.id)}
                      className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isPreviewing ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {item.product.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono tabular-nums text-slate-700">
                            {resolvedCode}
                          </span>
                          {isFallbackCode && (
                            <span className="text-amber-700 font-medium">
                              (Stok kodu)
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Stok: {stockQty} {item.product.unit || 'Adet'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700 tabular-nums">
                            {formatProductPrice(item.product)}
                          </span>
                        </div>
                      </div>

                      {/* Stepper & Remove */}
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleCountChange(item.product.id, item.count - 1)}
                          className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors"
                          aria-label="Adet azalt"
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          aria-label={`${item.product.name} etiket adedi`}
                          value={item.count}
                          onChange={(e) =>
                            handleCountChange(item.product.id, Number(e.target.value))
                          }
                          className="w-14 h-7 border border-slate-200 rounded-md text-center text-xs font-semibold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleCountChange(item.product.id, item.count + 1)}
                          className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors"
                          aria-label="Adet artır"
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.product.id)}
                          className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors ml-0.5"
                          title="Listeden çıkar"
                          aria-label="Listeden çıkar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT PANE: Template Selector, Options & Live Preview */}
          <div className="lg:col-span-6 flex flex-col min-h-0 overflow-y-auto bg-slate-50/70 p-4 sm:p-5 space-y-5">
            {/* 1. Template Selection */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Layers size={14} className="text-emerald-600" />
                  <span>Barkod Etiket Şablonu</span>
                </div>
                <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg">
                  {[
                    { id: 'all', label: 'Tümü' },
                    { id: 'thermal', label: 'Termal Rulo' },
                    { id: 'a4', label: 'A4 Tabaka' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTemplateFilter(tab.id as any)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        templateFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visibleTemplates.map((tpl) => {
                  const selected = tpl.id === config.templateId;
                  const metaText =
                    tpl.category === 'a4'
                      ? `A4 · ${tpl.columns}×${tpl.rows} (${(tpl.columns || 1) * (tpl.rows || 1)}/sayfa)`
                      : `Rulo · ${tpl.widthMm} × ${tpl.heightMm} mm`;

                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 leading-snug">
                          {tpl.name}
                        </span>
                        {selected && (
                          <Check size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-700 mt-0.5 tabular-nums">
                        {metaText}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        {tpl.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Code Format & Field Visibility Options */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-800">Barkod Türü</span>
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: '1D', label: '1D Barkod (EAN / Code128)', icon: Barcode },
                      { id: 'QR', label: 'Karekod (QR)', icon: QrCode },
                    ] as Array<{ id: BarcodeCodeFormat; label: string; icon: any }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active =
                      (activeTemplate.isQrSplit ? 'QR' : config.codeFormat) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(activeTemplate.isQrSplit) && opt.id === '1D'}
                        onClick={() => updateConfig({ codeFormat: opt.id })}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40 ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon size={13} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2 gap-x-3 text-xs text-slate-700">
                {[
                  { key: 'showPrice', label: 'Satış Fiyatı' },
                  { key: 'showCode', label: 'Stok Kodu' },
                  { key: 'showCompanyName', label: 'Firma Adı' },
                  { key: 'showTaxInfo', label: 'KDV Dahil Notu' },
                  { key: 'showCategory', label: 'Marka / Kategori' },
                  { key: 'showBorder', label: 'Kesim Çizgisi' },
                ].map((field) => (
                  <label
                    key={field.key}
                    className="inline-flex items-center gap-2 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean((config as any)[field.key])}
                      onChange={(e) =>
                        updateConfig({ [field.key]: e.target.checked } as Partial<BarcodePrintConfig>)
                      }
                      className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 accent-emerald-600 focus:ring-emerald-500"
                    />
                    <span>{field.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 3. Live Proportional Preview */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">Canlı Etiket Önizlemesi</span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {activeTemplate.widthMm} × {activeTemplate.heightMm} mm
                  {activeTemplate.category === 'a4'
                    ? ` · ${activeTemplate.columns}×${activeTemplate.rows} A4`
                    : ''}
                </span>
              </div>

              <div className="bg-slate-100/90 border border-slate-200/80 rounded-lg py-6 px-4 flex flex-col items-center justify-center min-h-[190px]">
                {previewProduct ? (
                  <>
                    <LabelLivePreviewCard
                      product={previewProduct}
                      template={activeTemplate}
                      config={config}
                      companyName={companyName}
                    />
                    <div className="text-[11px] text-slate-500 mt-3 text-center">
                      Önizlenen ürün: <strong className="text-slate-700">{previewProduct.name}</strong>
                      {items.length > 1 && ' · Diğer ürünleri önizlemek için soldan satıra tıklayın'}
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-slate-500">
                    Önizleme için en az bir ürün seçin.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
            <span>
              <strong className="text-slate-900">{activeProductCount}</strong> ürün
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900">{totalLabels}</strong> toplam etiket
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeTemplate.category === 'a4' ? (
                <>
                  <strong className="text-slate-900">{pageEstimate}</strong> A4 sayfa
                </>
              ) : (
                <>
                  <strong className="text-slate-900">{pageEstimate}</strong> rulo etiket
                </>
              )}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={totalLabels <= 0}
              className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Printer size={16} />
              <span>Etiketleri Yazdır ({totalLabels})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
