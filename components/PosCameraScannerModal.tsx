import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  X,
  RefreshCw,
  Zap,
  ZapOff,
  Volume2,
  VolumeX,
  Repeat,
  CheckCircle2,
  AlertCircle,
  Plus,
  Minus,
  ShoppingCart,
  Barcode,
  PlusCircle,
} from 'lucide-react';

export interface PosScanResult {
  success: boolean;
  code: string;
  productId?: string;
  productName?: string;
  price?: number;
  unit?: string;
  qtyInCart?: number;
  addedQty?: number;
  message: string;
  notFound?: boolean;
}

interface PosCameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => PosScanResult;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onQuickCreateBarcode?: (barcode: string) => void;
  cartItemCount: number;
  cartTotal: number;
  getCartQty: (productId: string) => number;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

const SUPPORTED_BARCODE_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

const READER_ELEMENT_ID = 'pos-camera-barcode-reader';

export const PosCameraScannerModal: React.FC<PosCameraScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  onUpdateCartQty,
  onQuickCreateBarcode,
  cartItemCount,
  cartTotal,
  getCartQty,
  soundEnabled,
  onToggleSound,
}) => {
  const [continuousMode, setContinuousMode] = useState(true);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [activeCameraIdx, setActiveCameraIdx] = useState<number>(0);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lastResult, setLastResult] = useState<(PosScanResult & { timestamp: number }) | null>(null);
  const [scanFlash, setScanFlash] = useState<'none' | 'success' | 'error'>('none');
  const [manualCode, setManualCode] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef(false);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const continuousModeRef = useRef(continuousMode);
  const lastDecodedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  const stopScannerSafe = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    scannerRef.current = null;
    try {
      if (isRunningRef.current) {
        isRunningRef.current = false;
        await instance.stop();
      }
    } catch {
      // ignore stop errors when already stopped
    }
    try {
      instance.clear();
    } catch {
      // ignore clear errors
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const triggerFlash = useCallback((type: 'success' | 'error') => {
    setScanFlash(type);
    if (flashTimerRef.current) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setScanFlash('none');
    }, 550);
  }, []);

  const handleDecoded = useCallback(
    (decodedText: string) => {
      const cleaned = decodedText.trim();
      if (!cleaned) return;

      const now = Date.now();
      const prev = lastDecodedRef.current;
      // Cooldown: 1400ms for identical barcode, 450ms between distinct barcodes
      if (prev.code === cleaned && now - prev.time < 1400) return;
      if (prev.code !== cleaned && now - prev.time < 450) return;

      lastDecodedRef.current = { code: cleaned, time: now };

      const result = onScanRef.current(cleaned);
      setLastResult({ ...result, timestamp: now });
      triggerFlash(result.success ? 'success' : 'error');

      if (result.success && !continuousModeRef.current) {
        stopScannerSafe().finally(() => {
          onCloseRef.current();
        });
      }
    },
    [stopScannerSafe, triggerFlash]
  );

  const startCamera = useCallback(
    async (preferredDeviceId?: string) => {
      await stopScannerSafe();
      setCameraStatus('starting');
      setCameraError('');
      setTorchOn(false);
      setTorchSupported(false);

      // Ensure DOM node exists
      const targetEl = document.getElementById(READER_ELEMENT_ID);
      if (!targetEl) {
        setCameraStatus('error');
        setCameraError('Kamera alanı hazırlanamadı. Lütfen tekrar deneyin.');
        return;
      }

      const scanner = new Html5Qrcode(READER_ELEMENT_ID, {
        formatsToSupport: SUPPORTED_BARCODE_FORMATS,
        verbose: false,
      });
      scannerRef.current = scanner;

      const scanConfig = {
        fps: 12,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const width = Math.max(180, Math.min(Math.floor(viewfinderWidth * 0.84), 340));
          const height = Math.max(110, Math.min(Math.floor(viewfinderHeight * 0.46), 170));
          return { width, height };
        },
        aspectRatio: 1.3333,
        disableFlip: false,
      };

      const checkTorchCapability = () => {
        try {
          const capabilities: any = scanner.getRunningTrackCameraCapabilities?.();
          if (capabilities?.torchFeature?.()?.isSupported?.()) {
            setTorchSupported(true);
            return;
          }
          const rawCaps: any = scanner.getRunningTrackCapabilities?.();
          if (rawCaps && 'torch' in rawCaps && rawCaps.torch) {
            setTorchSupported(true);
          }
        } catch {
          setTorchSupported(false);
        }
      };

      try {
        // Discover available cameras for switching
        let availableCameras: { id: string; label: string }[] = [];
        try {
          const devices = await Html5Qrcode.getCameras();
          availableCameras = devices.map((d, i) => ({
            id: d.id,
            label: d.label || `Kamera ${i + 1}`,
          }));
          setCameras(availableCameras);
        } catch {
          // Permission might still be requested via start()
        }

        const cameraConstraint: string | MediaTrackConstraints = preferredDeviceId
          ? preferredDeviceId
          : { facingMode: 'environment' };

        try {
          await scanner.start(
            cameraConstraint,
            scanConfig,
            (decodedText) => handleDecoded(decodedText),
            () => {
              // ignore frame-level decode misses
            }
          );
          isRunningRef.current = true;
          setCameraStatus('active');
          checkTorchCapability();

          // Refresh camera labels after permission is granted
          if (availableCameras.length === 0) {
            try {
              const devices = await Html5Qrcode.getCameras();
              const mapped = devices.map((d, i) => ({
                id: d.id,
                label: d.label || `Kamera ${i + 1}`,
              }));
              setCameras(mapped);
              const rearIdx = mapped.findIndex((c) => /back|rear|environment|arka/i.test(c.label));
              if (rearIdx >= 0) setActiveCameraIdx(rearIdx);
            } catch {
              // ignore
            }
          }
        } catch (primaryErr: any) {
          // Fallback to first enumerated camera (e.g. desktop webcam when facingMode: environment fails)
          if (!preferredDeviceId && availableCameras.length > 0) {
            const rearIdx = availableCameras.findIndex((c) => /back|rear|environment|arka/i.test(c.label));
            const fallbackIdx = rearIdx >= 0 ? rearIdx : 0;
            setActiveCameraIdx(fallbackIdx);
            await scanner.start(
              availableCameras[fallbackIdx].id,
              scanConfig,
              (decodedText) => handleDecoded(decodedText),
              () => {}
            );
            isRunningRef.current = true;
            setCameraStatus('active');
            checkTorchCapability();
          } else {
            throw primaryErr;
          }
        }
      } catch (err: any) {
        isRunningRef.current = false;
        const msg = String(err?.message || err || '');
        if (/NotAllowedError|Permission|denied/i.test(msg)) {
          setCameraError(
            'Kamera izni verilmedi. Tarayıcı adres çubuğundan kamera iznine izin verip tekrar deneyin.'
          );
        } else if (/NotFoundError|Requested device not found|no camera/i.test(msg)) {
          setCameraError('Bu cihazda kullanılabilir kamera bulunamadı. Aşağıdan barkodu elle girebilirsiniz.');
        } else if (/NotReadableError|TrackStartError|in use/i.test(msg)) {
          setCameraError('Kamera başka bir uygulama tarafından kullanılıyor. Kapatıp tekrar deneyin.');
        } else {
          setCameraError('Kamera başlatılamadı. Mobil cihazda HTTPS bağlantısı ve kamera izni gereklidir.');
        }
        setCameraStatus('error');
      }
    },
    [handleDecoded, stopScannerSafe]
  );

  useEffect(() => {
    if (!isOpen) return;
    setLastResult(null);
    setManualCode('');
    lastDecodedRef.current = { code: '', time: 0 };

    const timer = window.setTimeout(() => {
      startCamera();
    }, 80);

    return () => {
      window.clearTimeout(timer);
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
      }
      stopScannerSafe();
    };
  }, [isOpen, startCamera, stopScannerSafe]);

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const nextIdx = (activeCameraIdx + 1) % cameras.length;
    setActiveCameraIdx(nextIdx);
    await startCamera(cameras[nextIdx].id);
  };

  const handleToggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !isRunningRef.current) return;
    const nextTorch = !torchOn;
    try {
      const capabilities: any = instance.getRunningTrackCameraCapabilities?.();
      const torchFeature = capabilities?.torchFeature?.();
      if (torchFeature?.apply) {
        await torchFeature.apply(nextTorch);
        setTorchOn(nextTorch);
        return;
      }
      await instance.applyVideoConstraints({
        advanced: [{ torch: nextTorch } as any],
      });
      setTorchOn(nextTorch);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    const res = onScan(cleaned);
    setLastResult({ ...res, timestamp: Date.now() });
    triggerFlash(res.success ? 'success' : 'error');
    if (res.success) {
      setManualCode('');
      if (!continuousMode) {
        stopScannerSafe().finally(() => onClose());
      }
    }
  };

  if (!isOpen) return null;

  const liveQty = lastResult?.productId ? getCartQty(lastResult.productId) : 0;

  return (
    <div
      className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Camera size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base leading-tight">Mobil Kamera Barkod Okuyucu</h3>
              <p className="text-[11px] text-slate-300">
                {continuousMode ? 'Sürekli okutma açık — art arda ürün ekleyin' : 'Tekli okutma — ilk barkodda kapanır'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors"
            title="Kapat"
          >
            <X size={20} />
          </button>
        </div>

        {/* Camera Toolbar */}
        <div className="px-3 py-2 bg-slate-800 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setContinuousMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                continuousMode
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
              }`}
              title="Birden fazla ürünü kapatmadan art arda okut"
            >
              <Repeat size={14} />
              <span>{continuousMode ? 'Sürekli Okutma' : 'Tekli Okutma'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                soundEnabled
                  ? 'bg-slate-700 text-emerald-300 hover:bg-slate-600'
                  : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
              }`}
              title={soundEnabled ? 'Okutma sesini kapat' : 'Okutma sesini aç'}
            >
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span className="hidden sm:inline">{soundEnabled ? 'Ses Açık' : 'Sessiz'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                  torchOn
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                }`}
                title="Flaş / Fener"
              >
                {torchOn ? <Zap size={14} /> : <ZapOff size={14} />}
                <span>Flaş</span>
              </button>
            )}

            {cameras.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-700 text-slate-200 hover:bg-slate-600 font-medium transition-colors"
                title="Kamera Değiştir (Ön / Arka)"
              >
                <RefreshCw size={14} />
                <span>Kamera Değiştir</span>
              </button>
            )}
          </div>
        </div>

        {/* Camera Viewport */}
        <div
          className={`relative bg-black min-h-[250px] sm:min-h-[290px] flex items-center justify-center overflow-hidden transition-all border-y-4 ${
            scanFlash === 'success'
              ? 'border-emerald-500'
              : scanFlash === 'error'
                ? 'border-red-500'
                : 'border-slate-900'
          }`}
        >
          <div id={READER_ELEMENT_ID} className="w-full" />

          {cameraStatus === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-white gap-2 px-4 text-center">
              <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-medium">Kamera başlatılıyor...</p>
              <p className="text-xs text-slate-400">Tarayıcı izin isterse lütfen onaylayın.</p>
            </div>
          )}

          {cameraStatus === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 text-white gap-3 px-6 text-center">
              <AlertCircle size={36} className="text-amber-400" />
              <p className="text-sm font-medium text-slate-100">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                Kamerayı Tekrar Dene
              </button>
            </div>
          )}

          {cameraStatus === 'active' && (
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 bg-black/65 text-white text-[11px] px-3 py-1 rounded-full backdrop-blur-sm whitespace-nowrap">
              Barkodu çerçeve içine hizalayın (EAN, Code-128, QR)
            </div>
          )}
        </div>

        {/* Last Scanned Result & Live Cart Controls */}
        <div className="p-3 bg-gray-50 border-b border-gray-200 space-y-2.5">
          {lastResult ? (
            <div
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                lastResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {lastResult.success ? (
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">
                    {lastResult.productName || lastResult.message}
                  </div>
                  <div className="text-xs opacity-80 flex flex-wrap items-center gap-x-2">
                    <span className="font-mono">{lastResult.code}</span>
                    {lastResult.success && typeof lastResult.price === 'number' && (
                      <span>
                        • {lastResult.price.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                      </span>
                    )}
                    {!lastResult.success && lastResult.productName && (
                      <span>• {lastResult.message}</span>
                    )}
                  </div>
                </div>
              </div>

              {lastResult.success && lastResult.productId && liveQty > 0 && (
                <div className="flex items-center gap-1 bg-white border border-emerald-200 rounded-lg p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateCartQty(lastResult.productId!, -1)}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-700"
                    title="Azalt"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="min-w-[28px] text-center font-bold text-sm text-emerald-800">
                    {liveQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateCartQty(lastResult.productId!, 1)}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-700"
                    title="Artır"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              )}

              {lastResult.notFound && onQuickCreateBarcode && (
                <button
                  type="button"
                  onClick={() => {
                    const codeToCreate = lastResult.code;
                    stopScannerSafe().finally(() => {
                      onClose();
                      onQuickCreateBarcode(codeToCreate);
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shrink-0 transition-colors"
                >
                  <PlusCircle size={14} />
                  <span>Ürün Ekle</span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-xs text-gray-500 text-center py-1">
              Barkod okutulduğunda ürün anında sepete eklenir ve miktarı güncellenir.
            </div>
          )}

          {/* Manual barcode fallback */}
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Barkod okunamıyorsa elle yazın (örn. 3*8690...)"
                className="w-full pl-8 pr-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold transition-colors shrink-0"
            >
              Ekle
            </button>
          </form>
        </div>

        {/* Footer Live Cart Summary */}
        <div className="px-4 py-3 bg-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center relative">
              <ShoppingCart size={18} />
              {cartItemCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-emerald-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center">
                  {cartItemCount}
                </span>
              )}
            </div>
            <div>
              <div className="text-[11px] text-gray-500">Anlık Sepet Toplamı</div>
              <div className="font-bold text-gray-900 text-base leading-tight">
                {cartTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
          >
            Sepete Dön
          </button>
        </div>
      </div>
    </div>
  );
};
