import { useState, useEffect, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type IOSBrowserKind = 'safari' | 'chrome' | 'firefox' | 'edge' | 'in-app' | 'other';

interface PWASharedState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  guideOpenRequestId: number;
}

const sharedState: PWASharedState = {
  deferredPrompt: null,
  isInstalled: false,
  guideOpenRequestId: 0,
};

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function detectIsInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMedia || iosStandalone;
}

export function detectIOSDevice(): { isIOS: boolean; isIPad: boolean; browser: IOSBrowserKind } {
  if (typeof window === 'undefined') {
    return { isIOS: false, isIPad: false, browser: 'other' };
  }
  const ua = window.navigator.userAgent || '';
  const platform = window.navigator.platform || '';
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isIOS = isIPhoneOrIPod || isIPad;

  if (!isIOS) {
    return { isIOS: false, isIPad: false, browser: 'other' };
  }

  // In-app WebViews (WhatsApp, Instagram, Facebook, X, Line, LinkedIn, etc.)
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|Twitter|LinkedInApp|Snapchat|MicroMessenger/i.test(ua)) {
    return { isIOS: true, isIPad, browser: 'in-app' };
  }
  if (/CriOS/i.test(ua)) {
    return { isIOS: true, isIPad, browser: 'chrome' };
  }
  if (/FxiOS/i.test(ua)) {
    return { isIOS: true, isIPad, browser: 'firefox' };
  }
  if (/EdgiOS/i.test(ua)) {
    return { isIOS: true, isIPad, browser: 'edge' };
  }
  if (/Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua)) {
    return { isIOS: true, isIPad, browser: 'safari' };
  }
  return { isIOS: true, isIPad, browser: 'other' };
}

let initialized = false;
function initGlobalListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  sharedState.isInstalled = detectIsInstalled();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    sharedState.deferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedState.deferredPrompt = null;
    sharedState.isInstalled = true;
    notifyListeners();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        sharedState.isInstalled = true;
        sharedState.deferredPrompt = null;
        notifyListeners();
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
    }
  }
}

export function openPWAInstallGuide() {
  sharedState.guideOpenRequestId += 1;
  notifyListeners();
}

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [{ isIOS, isIPad, browser }] = useState(() => detectIOSDevice());

  useEffect(() => {
    initGlobalListeners();
    const onUpdate = () => setTick((n) => n + 1);
    listeners.add(onUpdate);
    // Sync initial state in case event fired before mount
    setTick((n) => n + 1);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios-guide' | 'unavailable'> => {
    if (sharedState.isInstalled) return 'unavailable';

    if (sharedState.deferredPrompt) {
      try {
        await sharedState.deferredPrompt.prompt();
        const { outcome } = await sharedState.deferredPrompt.userChoice;
        sharedState.deferredPrompt = null;
        if (outcome === 'accepted') {
          sharedState.isInstalled = true;
        }
        notifyListeners();
        return outcome;
      } catch {
        return 'unavailable';
      }
    }

    if (isIOS) {
      openPWAInstallGuide();
      return 'ios-guide';
    }

    return 'unavailable';
  }, [isIOS]);

  const canInstall = !sharedState.isInstalled && (Boolean(sharedState.deferredPrompt) || isIOS);

  return {
    deferredPrompt: sharedState.deferredPrompt,
    isInstalled: sharedState.isInstalled,
    isIOS,
    isIPad,
    iosBrowser: browser,
    canInstall,
    canNativePrompt: Boolean(sharedState.deferredPrompt),
    guideOpenRequestId: sharedState.guideOpenRequestId,
    promptInstall,
    openInstallGuide: openPWAInstallGuide,
  };
}
