import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Mic,
  MicOff,
  X,
  Volume2,
  VolumeX,
  Send,
  History,
  BookOpen,
  Check,
  ArrowRight,
  RotateCcw,
  Trash2,
  Repeat,
  AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../lib/store';
import { useSpeechRecognition, speakTurkish } from '../lib/useSpeechRecognition';
import {
  interpretVoiceCommand,
  VOICE_COMMAND_GUIDE,
  VoiceCommandResult,
  PendingVoiceAction,
  VoiceGuideItem,
} from '../lib/voiceCommandEngine';
import { CashTransaction, ReminderNote } from '../types';

interface VoiceNavigatorProps {
  setActivePage: (page: string) => void;
  activePage?: string;
  onOpenCommandPalette?: () => void;
}

interface CommandHistoryEntry {
  id: string;
  command: string;
  title: string;
  matched: boolean;
  timestamp: string;
}

const HISTORY_STORAGE_KEY = 'esila_voice_history_v1';
const PREFS_STORAGE_KEY = 'esila_voice_prefs_v1';

const GUIDE_CATEGORIES: Array<VoiceGuideItem['category']> = [
  'Navigasyon',
  'Canlı Sorgular',
  'Hızlı İşlemler',
];

export const VoiceNavigator: React.FC<VoiceNavigatorProps> = ({
  setActivePage,
  onOpenCommandPalette,
}) => {
  const store = useAppStore();
  const { isListening, supported, interimTranscript, error: speechError, listen, stop } =
    useSpeechRecognition();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'guide' | 'history'>('guide');
  const [guideCategory, setGuideCategory] = useState<VoiceGuideItem['category']>('Canlı Sorgular');
  const [manualInput, setManualInput] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastResult, setLastResult] = useState<VoiceCommandResult | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingVoiceAction | null>(null);
  const [floatingNotice, setFloatingNotice] = useState<string | null>(null);

  const [voiceFeedback, setVoiceFeedback] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      return saved.voiceFeedback !== false;
    } catch {
      return true;
    }
  });

  const [continuousMode, setContinuousMode] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}');
      return Boolean(saved.continuousMode);
    } catch {
      return false;
    }
  });

  const [history, setHistory] = useState<CommandHistoryEntry[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
    } catch {
      return [];
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const lastExecutedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ voiceFeedback, continuousMode })
      );
    } catch {
      // ignore storage errors
    }
  }, [voiceFeedback, continuousMode]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 15)));
    } catch {
      // ignore storage errors
    }
  }, [history]);

  useEffect(() => {
    if (!floatingNotice) return;
    const timer = setTimeout(() => setFloatingNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [floatingNotice]);

  const currentUser =
    store.users.find((u) => u.id === localStorage.getItem('esila_user_id')) || store.users[0];

  const executeCommand = useCallback(
    (rawCommand: string, source: 'voice' | 'manual' = 'voice') => {
      const trimmed = rawCommand.trim();
      if (!trimmed) return;

      // Guard against duplicate rapid-fire events from Web Speech API
      const now = Date.now();
      if (
        source === 'voice' &&
        lastExecutedRef.current.text.toLowerCase() === trimmed.toLowerCase() &&
        now - lastExecutedRef.current.at < 1400
      ) {
        return;
      }
      lastExecutedRef.current = { text: trimmed, at: now };

      setLastTranscript(trimmed);
      setPendingAction(null);

      const result = interpretVoiceCommand(trimmed, {
        currentUser,
        products: store.products || [],
        customers: store.customers || [],
        orders: store.orders || [],
        proposals: store.proposals || [],
        eInvoices: store.eInvoices || [],
        cashTransactions: store.cashTransactions || [],
        bankAccounts: store.bankAccounts || [],
        serviceTickets: store.serviceTickets || [],
        reminderNotes: store.reminderNotes || [],
        transactions: store.transactions || [],
      });

      setLastResult(result);

      const entry: CommandHistoryEntry = {
        id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
        command: trimmed,
        title: result.title,
        matched: result.matched,
        timestamp: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 15));

      if (result.stopListening) {
        stop();
      }

      if (result.navigateTo) {
        setActivePage(result.navigateTo);
        setFloatingNotice(`${result.title} açıldı`);
      }

      if (result.openCommandPalette && onOpenCommandPalette) {
        setIsOpen(false);
        onOpenCommandPalette();
      }

      if (result.triggerPrint) {
        setTimeout(() => window.print(), 150);
      }

      if (result.showGuide) {
        setActiveTab('guide');
        setIsOpen(true);
      }

      if (result.createReminder) {
        const newNote: ReminderNote = {
          id: `rem_${Date.now()}`,
          title: result.createReminder.title,
          description: result.createReminder.description,
          date: result.createReminder.date,
          type: 'Genel',
          isCompleted: false,
        };
        store.setReminderNotes((prev: ReminderNote[]) => [newNote, ...(prev || [])]);
        toast.success('Sesli not ajandaya kaydedildi.');
      }

      if (result.pendingAction) {
        setPendingAction(result.pendingAction);
        setIsOpen(true);
      }

      if (result.spokenText && voiceFeedback) {
        speakTurkish(result.spokenText, true);
      }

      if (!isOpen && result.category !== 'navigation') {
        setIsOpen(true);
      }
    },
    [currentUser, isOpen, onOpenCommandPalette, setActivePage, stop, store, voiceFeedback]
  );

  const startVoiceListening = useCallback(() => {
    if (!supported) {
      toast.error('Tarayıcınız mikrofonla ses tanımayı desteklemiyor. Komutunuzu yazarak çalıştırabilirsiniz.');
      setIsOpen(true);
      return;
    }

    listen(
      (text, isFinal) => {
        if (isFinal && text.trim()) {
          executeCommand(text, 'voice');
          if (!continuousMode) {
            stop();
          }
        }
      },
      (errCode) => {
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          toast.error('Mikrofon izni verilmedi. Komutu paneldeki metin kutusundan yazabilirsiniz.');
          setIsOpen(true);
        }
      },
      {
        continuous: continuousMode,
        interimResults: true,
        autoRestart: continuousMode,
        lang: 'tr-TR',
      }
    );
  }, [continuousMode, executeCommand, listen, stop, supported]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      startVoiceListening();
    }
  }, [isListening, startVoiceListening, stop]);

  // Global Alt+V shortcut to open and toggle voice command
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          if (supported && !isListening) {
            startVoiceListening();
          }
        } else {
          toggleListening();
        }
      } else if (e.key === 'Escape' && isOpen) {
        if (isListening) stop();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isListening, isOpen, startVoiceListening, stop, supported, toggleListening]);

  const handleConfirmPendingAction = () => {
    if (!pendingAction) return;

    if (pendingAction.kind === 'cash_transaction') {
      const newTx: CashTransaction = {
        id: `cash_${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        type: pendingAction.type,
        accountId: 'KASA',
        category: pendingAction.category,
        amount: pendingAction.amount,
        description: pendingAction.description,
      };
      store.setCashTransactions((prev: CashTransaction[]) => [newTx, ...(prev || [])]);
      const msg = `${pendingAction.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺ ${pendingAction.type.toLowerCase()} kasaya kaydedildi.`;
      toast.success(msg);
      setLastResult({
        matched: true,
        category: 'action',
        title: `Kasa ${pendingAction.type} Kaydedildi`,
        message: `${pendingAction.description} · ${pendingAction.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺`,
        ctaLabel: 'Kasa & Bankaya Git',
        ctaPage: 'kasa',
      });
      if (voiceFeedback) speakTurkish('Kasa kaydı başarıyla eklendi.', true);
    } else if (pendingAction.kind === 'toggle_product_status') {
      store.setProducts((prev: any[]) =>
        (prev || []).map((p) =>
          String(p.id) === String(pendingAction.productId)
            ? { ...p, status: pendingAction.nextStatus }
            : p
        )
      );
      toast.success(`"${pendingAction.productName}" ${pendingAction.nextStatus} durumuna alındı.`);
      setLastResult({
        matched: true,
        category: 'action',
        title: 'Ürün Durumu Güncellendi',
        message: `${pendingAction.productName} artık ${pendingAction.nextStatus}.`,
        ctaLabel: 'Ürünlere Git',
        ctaPage: 'urunler',
      });
      if (voiceFeedback) speakTurkish(`${pendingAction.productName} ${pendingAction.nextStatus.toLowerCase()} yapıldı.`, true);
    } else if (pendingAction.kind === 'toggle_customer_status') {
      store.setCustomers((prev: any[]) =>
        (prev || []).map((c) =>
          String(c.id) === String(pendingAction.customerId)
            ? { ...c, status: pendingAction.nextStatus }
            : c
        )
      );
      toast.success(`"${pendingAction.customerName}" ${pendingAction.nextStatus} durumuna alındı.`);
      setLastResult({
        matched: true,
        category: 'action',
        title: 'Cari Durumu Güncellendi',
        message: `${pendingAction.customerName} artık ${pendingAction.nextStatus}.`,
        ctaLabel: 'Carilere Git',
        ctaPage: 'cariler',
      });
      if (voiceFeedback) speakTurkish(`${pendingAction.customerName} ${pendingAction.nextStatus.toLowerCase()} yapıldı.`, true);
    }

    setPendingAction(null);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    executeCommand(manualInput, 'manual');
    setManualInput('');
  };

  const filteredGuide = VOICE_COMMAND_GUIDE.filter((g) => g.category === guideCategory);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5 print:hidden">
      {/* Compact floating confirmation toast when drawer is closed */}
      {!isOpen && (interimTranscript || floatingNotice) && (
        <div className="max-w-xs bg-slate-900 text-white px-3.5 py-2 rounded-lg border border-slate-700 shadow-lg text-xs font-medium">
          {interimTranscript ? `"${interimTranscript}"` : floatingNotice}
        </div>
      )}

      {/* Expanded Voice Command Studio Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Sesli Komut Paneli"
          className="w-[calc(100vw-2.5rem)] sm:w-[410px] max-h-[82vh] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold tracking-tight whitespace-nowrap">
                  Sesli Komut
                </h3>
                <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                <span className={`text-xs font-medium whitespace-nowrap ${isListening ? 'text-emerald-400' : 'text-slate-300'}`}>
                  {isListening ? 'Dinleniyor' : 'Hazır'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                Türkçe komutla gezin, sorgulayın veya hızlı kayıt ekleyin
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setVoiceFeedback((v) => !v)}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title={voiceFeedback ? 'Sesli yanıtı kapat' : 'Sesli yanıtı aç'}
                aria-label={voiceFeedback ? 'Sesli yanıtı kapat' : 'Sesli yanıtı aç'}
              >
                {voiceFeedback ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                onClick={() => setContinuousMode((v) => !v)}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  continuousMode
                    ? 'bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
                title={continuousMode ? 'Sürekli dinleme açık' : 'Tek komut modu (Sürekli dinlemeyi aç)'}
                aria-label="Sürekli dinleme modu"
              >
                <Repeat size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isListening) stop();
                  setIsOpen(false);
                }}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Paneli kapat"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Live Mic Control + Manual Input */}
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleListening}
                className={`h-11 px-4 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isListening
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isListening ? <MicOff size={17} /> : <Mic size={17} />}
                <span>{isListening ? 'Durdur' : 'Konuş'}</span>
              </button>

              <div className="flex-1 min-w-0">
                {isListening ? (
                  <div className="flex items-center gap-2.5">
                    <div className="flex items-end gap-0.5 h-5 shrink-0" aria-hidden="true">
                      <span className="w-1 h-2 bg-emerald-600 rounded-sm motion-safe:animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1 h-4 bg-emerald-600 rounded-sm motion-safe:animate-bounce" style={{ animationDelay: '120ms' }} />
                      <span className="w-1 h-3 bg-emerald-600 rounded-sm motion-safe:animate-bounce" style={{ animationDelay: '240ms' }} />
                      <span className="w-1 h-5 bg-emerald-600 rounded-sm motion-safe:animate-bounce" style={{ animationDelay: '80ms' }} />
                    </div>
                    <p className="text-xs text-slate-700 truncate">
                      {interimTranscript ? `"${interimTranscript}"` : 'Sizi dinliyorum...'}
                    </p>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 truncate">
                    {lastTranscript ? (
                      <span>
                        Son komut: <strong className="text-slate-800 font-medium">"{lastTranscript}"</strong>
                      </span>
                    ) : (
                      <span>Kısayol: Alt + V · Örn: "Kritik stoklar"</span>
                    )}
                  </div>
                )}
                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <span>{continuousMode ? 'Sürekli dinleme' : 'Tek komut'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{voiceFeedback ? 'Sesli yanıt açık' : 'Sesli yanıt sessiz'}</span>
                </div>
              </div>
            </div>

            {speechError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{speechError}</span>
              </div>
            )}

            {/* Hybrid typed command input */}
            <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Komut yazın (örn: Kasa durumu, Gider ekle 500 kargo)..."
                className="flex-1 min-w-0 h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={!manualInput.trim()}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Send size={13} />
                <span>Çalıştır</span>
              </button>
            </form>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Pending Action Confirmation */}
            {pendingAction && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5">
                <div className="text-xs font-semibold text-amber-900">
                  İşlem Onayı Bekleniyor
                </div>
                {pendingAction.kind === 'cash_transaction' && (
                  <div className="text-xs text-amber-900/90 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span>Tür / Hesap</span>
                      <span className="font-semibold">
                        Kasa {pendingAction.type} · {pendingAction.category}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Tutar</span>
                      <span className="font-semibold font-mono tabular-nums">
                        {pendingAction.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Açıklama</span>
                      <span className="font-medium truncate max-w-[200px]">{pendingAction.description}</span>
                    </div>
                  </div>
                )}
                {(pendingAction.kind === 'toggle_product_status' ||
                  pendingAction.kind === 'toggle_customer_status') && (
                  <p className="text-xs text-amber-900">
                    <strong>
                      {pendingAction.kind === 'toggle_product_status'
                        ? pendingAction.productName
                        : pendingAction.customerName}
                    </strong>{' '}
                    kaydı <strong>{pendingAction.nextStatus}</strong> durumuna geçirilecek.
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleConfirmPendingAction}
                    className="flex-1 h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Check size={14} />
                    <span>Onayla ve Kaydet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium cursor-pointer transition-colors"
                  >
                    Vazgeç
                  </button>
                </div>
              </div>
            )}

            {/* Latest Result Card */}
            {lastResult && (
              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {lastResult.title}
                  </span>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      lastResult.matched ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {lastResult.matched ? 'Tamamlandı' : 'Eşleşmedi'}
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">{lastResult.message}</p>

                  {lastResult.metrics && lastResult.metrics.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      {lastResult.metrics.map((m, idx) => (
                        <div
                          key={idx}
                          className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-100"
                        >
                          <div className="text-[11px] text-slate-500">{m.label}</div>
                          <div
                            className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                              m.tone === 'positive'
                                ? 'text-emerald-700'
                                : m.tone === 'negative'
                                  ? 'text-red-600'
                                  : m.tone === 'warning'
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                            }`}
                          >
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {lastResult.rows && lastResult.rows.length > 0 && (
                    <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                      {lastResult.rows.map((row) => (
                        <div
                          key={row.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{row.title}</div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                              {row.subtitle && <span className="truncate">{row.subtitle}</span>}
                              {row.status && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      row.status === 'Pasif'
                                        ? 'text-red-600 font-medium'
                                        : 'text-emerald-700'
                                    }
                                  >
                                    {row.status}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          {row.value && (
                            <span
                              className={`font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${
                                row.tone === 'negative'
                                  ? 'text-red-600'
                                  : row.tone === 'warning'
                                    ? 'text-amber-700'
                                    : row.tone === 'positive'
                                      ? 'text-emerald-700'
                                      : 'text-slate-800'
                              }`}
                            >
                              {row.value}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {lastResult.ctaPage && lastResult.ctaLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        setActivePage(lastResult.ctaPage!);
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span>{lastResult.ctaLabel}</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Segmented Tabs: Guide vs History */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setActiveTab('guide')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'guide'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BookOpen size={13} />
                    <span>Komut Rehberi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'history'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <History size={13} />
                    <span>Geçmiş ({history.length})</span>
                  </button>
                </div>

                {activeTab === 'history' && history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[11px] text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 size={12} />
                    <span>Temizle</span>
                  </button>
                )}
              </div>

              {activeTab === 'guide' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1 border-b border-slate-100 pb-2">
                    {GUIDE_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setGuideCategory(cat)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          guideCategory === cat
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {filteredGuide.map((item) => {
                      const isTemplate = item.command.includes('[');
                      return (
                        <button
                          key={item.command}
                          type="button"
                          onClick={() => {
                            if (isTemplate) {
                              const prefix = item.command.split('[')[0];
                              setManualInput(prefix);
                              inputRef.current?.focus();
                            } else {
                              executeCommand(item.command, 'manual');
                            }
                          }}
                          className="w-full py-2 px-2 -mx-2 rounded-lg text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 truncate">
                              "{item.command}"
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.description}
                            </div>
                          </div>
                          <ArrowRight size={13} className="text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : history.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Henüz sesli komut geçmişiniz bulunmuyor.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {history.map((entry) => (
                    <div
                      key={entry.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 truncate">
                          "{entry.command}"
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span className="truncate">{entry.title}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{entry.timestamp}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => executeCommand(entry.command, 'manual')}
                        className="p-1.5 rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors shrink-0 cursor-pointer"
                        title="Komutu tekrar çalıştır"
                        aria-label="Komutu tekrar çalıştır"
                      >
                        <RotateCcw size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Launcher */}
      <div className="flex items-center gap-2">
        {!isOpen && (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="h-11 px-3.5 rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            title="Sesli Komut Panelini Aç (Alt+V)"
          >
            <span>Sesli Komut</span>
            <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">Alt+V</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (isListening) {
              stop();
            } else {
              setIsOpen(true);
              startVoiceListening();
            }
          }}
          className={`h-12 w-12 rounded-full shadow-lg transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500 ${
            isListening
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }`}
          title={isListening ? 'Sesli komutu durdur' : 'Sesli komutu başlat (Alt+V)'}
          aria-label={isListening ? 'Sesli komutu durdur' : 'Sesli komutu başlat'}
        >
          {isListening ? <Mic size={20} /> : <MicOff size={20} />}
        </button>
      </div>
    </div>
  );
};
