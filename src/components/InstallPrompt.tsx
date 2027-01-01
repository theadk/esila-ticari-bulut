import React, { useState, useEffect } from 'react';
import { Download, Share, PlusSquare, X, Check, Copy, Compass, ExternalLink } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const IOS_DISMISS_KEY = 'esila_ios_install_dismissed_at';
const ANDROID_DISMISS_KEY = 'esila_android_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

function isRecentlyDismissed(key: string): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markDismissed(key: string) {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // Ignore storage errors in private browsing mode on iOS Safari
  }
}

export const InstallPrompt: React.FC = () => {
  const {
    isInstalled,
    isIOS,
    isIPad,
    iosBrowser,
    canNativePrompt,
    guideOpenRequestId,
    promptInstall,
  } = usePWAInstall();

  const [showBanner, setShowBanner] = useState(false);
  const [showIOSGuideModal, setShowIOSGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [lastHandledRequestId, setLastHandledRequestId] = useState(0);

  // Open full iOS guide whenever user clicks "Uygulamayı Yükle" in Header/Login
  useEffect(() => {
    if (guideOpenRequestId > lastHandledRequestId && !isInstalled) {
      setLastHandledRequestId(guideOpenRequestId);
      setShowIOSGuideModal(true);
      setShowBanner(false);
    }
  }, [guideOpenRequestId, lastHandledRequestId, isInstalled]);

  // Auto-show compact install banner on first mobile visit (not standalone)
  useEffect(() => {
    if (isInstalled) {
      setShowBanner(false);
      setShowIOSGuideModal(false);
      return;
    }

    if (isIOS) {
      if (!isRecentlyDismissed(IOS_DISMISS_KEY)) {
        const timer = window.setTimeout(() => setShowBanner(true), 1200);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    if (canNativePrompt && !isRecentlyDismissed(ANDROID_DISMISS_KEY)) {
      setShowBanner(true);
    }
  }, [isInstalled, isIOS, canNativePrompt]);

  if (isInstalled) return null;

  const handleDismissBanner = () => {
    setShowBanner(false);
    markDismissed(isIOS ? IOS_DISMISS_KEY : ANDROID_DISMISS_KEY);
  };

  const handleNativeInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      setShowBanner(false);
    } else if (outcome === 'ios-guide') {
      setShowIOSGuideModal(true);
      setShowBanner(false);
    }
  };

  const handleCopyLink = async () => {
    const url = window.location.origin + '/';
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback for older iOS WebViews without clipboard API
      try {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2500);
      } catch {
        // Ignore if copy is blocked
      }
    }
  };

  const shareLocationText = isIPad
    ? 'sağ üst köşedeki'
    : 'ekranın altındaki';

  return (
    <>
      {/* Compact bottom install banner (iOS & Android/Desktop) */}
      {showBanner && !showIOSGuideModal && (
        <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-5 sm:w-96 z-[70] pb-[env(safe-area-inset-bottom)] print:hidden">
          <div className="bg-white border border-emerald-200 rounded-2xl shadow-2xl p-4 flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <img
                src="/apple-touch-icon.png"
                alt="Esila Ticari"
                className="w-11 h-11 rounded-xl shadow-sm border border-emerald-100 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-slate-900 text-sm leading-tight">
                  Esila Ticari&apos;yi Ana Ekrana Ekle
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {isIOS
                    ? 'iPhone ve iPad\'de tam ekran uygulama deneyimi için ana ekranınıza ekleyin.'
                    : 'Hızlı erişim ve tam ekran deneyim için cihazınıza yükleyin.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label="Kapat"
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={isIOS ? () => { setShowIOSGuideModal(true); setShowBanner(false); } : handleNativeInstall}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white py-2.5 px-3.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                {isIOS ? <Share size={16} /> : <Download size={16} />}
                <span>{isIOS ? 'Nasıl Yüklenir?' : 'Uygulamayı Yükle'}</span>
              </button>
              <button
                type="button"
                onClick={handleDismissBanner}
                className="px-3 py-2.5 text-xs font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Sonra
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detailed iOS Safari / iPadOS / In-App Browser Install Guide Modal */}
      {showIOSGuideModal && (
        <div
          className="fixed inset-0 z-[90] bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] print:hidden"
          onClick={() => setShowIOSGuideModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/apple-touch-icon.png"
                  alt="Esila Ticari"
                  className="w-10 h-10 rounded-xl border border-white/25 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-bold text-base leading-tight truncate">
                    iOS Cihaza Yükle
                  </h3>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {isIPad ? 'iPad Ana Ekran Kurulumu' : 'iPhone Ana Ekran Kurulumu'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuideModal(false)}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {iosBrowser === 'in-app' ? (
                <>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-sm text-amber-900 leading-relaxed">
                    <strong>Uygulama içi tarayıcıdasınız.</strong> Apple güvenlik kuralları gereği uygulama kurulumu yalnızca <strong>Safari</strong> üzerinden yapılabilir.
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0 text-blue-600">
                        <Compass size={18} />
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">
                        <strong className="text-slate-900">1.</strong> Sağ alt veya sağ üst köşedeki <strong className="text-slate-900">Safari&apos;de Aç</strong> simgesine dokunun (veya aşağıdaki adresi kopyalayıp Safari&apos;ye yapıştırın).
                      </p>
                    </div>

                    <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0 text-blue-600">
                        <Share size={18} />
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">
                        <strong className="text-slate-900">2.</strong> Safari&apos;de <strong className="text-slate-900">Paylaş</strong> simgesine dokunun ve <strong className="text-slate-900">Ana Ekrana Ekle</strong> seçeneğini seçin.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="w-full py-2.5 px-4 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedUrl ? <Check size={16} /> : <Copy size={16} />}
                    <span>{copiedUrl ? 'Bağlantı Kopyalandı — Safari\'ye Yapıştırın' : 'Uygulama Bağlantısını Kopyala'}</span>
                  </button>
                </>
              ) : (
                <>
                  {iosBrowser !== 'safari' && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 leading-relaxed flex items-start gap-2.5">
                      <ExternalLink size={16} className="shrink-0 mt-0.5 text-blue-600" />
                      <div>
                        iOS&apos;ta <strong>Safari</strong> kullanmanız önerilir. Mevcut tarayıcınızda <strong>Ana Ekrana Ekle</strong> görünmüyorsa bağlantıyı kopyalayıp Safari&apos;de açın.
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-start gap-3.5 p-3.5 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0 text-blue-600">
                        <Share size={19} strokeWidth={2.2} />
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">
                        <strong className="text-slate-900">1. Adım:</strong> Safari&apos;de {shareLocationText} <strong className="text-slate-900">Paylaş</strong> simgesine dokunun.
                      </p>
                    </div>

                    <div className="flex items-start gap-3.5 p-3.5 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 shadow-sm flex items-center justify-center shrink-0 text-slate-800">
                        <PlusSquare size={19} strokeWidth={2.2} />
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">
                        <strong className="text-slate-900">2. Adım:</strong> Açılan menüde aşağı kaydırıp <strong className="text-slate-900">Ana Ekrana Ekle</strong> seçeneğine dokunun.
                      </p>
                    </div>

                    <div className="flex items-start gap-3.5 p-3.5 bg-emerald-50/70 rounded-xl border border-emerald-100">
                      <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white shadow-sm flex items-center justify-center shrink-0">
                        <Check size={19} strokeWidth={2.5} />
                      </div>
                      <p className="text-sm text-slate-700 leading-snug">
                        <strong className="text-slate-900">3. Adım:</strong> Sağ üstteki <strong className="text-emerald-700">Ekle</strong> butonuna dokunun. Esila Ticari ana ekranınıza uygulama olarak eklenecektir.
                      </p>
                    </div>
                  </div>

                  {iosBrowser !== 'safari' && (
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      {copiedUrl ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                      <span>{copiedUrl ? 'Bağlantı Kopyalandı' : 'Safari İçin Bağlantıyı Kopyala'}</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setShowIOSGuideModal(false)}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-colors"
              >
                Anladım
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
