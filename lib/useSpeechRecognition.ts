import { useState, useEffect, useCallback, useRef } from 'react';

export interface SpeechListenOptions {
  continuous?: boolean;
  interimResults?: boolean;
  /**
   * When true, onResult is also invoked for non-final (interim) speech chunks.
   * Defaults to false so text-field dictation callers only receive finalized,
   * clean phrases and never append duplicate/garbled partial words.
   */
  emitInterim?: boolean;
  lang?: string;
  autoRestart?: boolean;
}

const ERROR_MESSAGES_TR: Record<string, string> = {
  'not-allowed': 'Mikrofon erişimi reddedildi. Tarayıcı ayarlarından mikrofon izni verin.',
  'service-not-allowed': 'Ses tanıma servisi bu ortamda kısıtlı. Komutu aşağıdaki kutuya yazabilirsiniz.',
  'audio-capture': 'Mikrofon cihazı bulunamadı veya başka bir uygulama tarafından kullanılıyor.',
  'no-speech': 'Ses algılanamadı. Mikrofona yakın konuşup tekrar deneyin.',
  'network': 'Ses tanıma için internet bağlantısı gerekli.',
  'aborted': 'Ses dinleme durduruldu.',
};

export function getSpeechErrorMessage(errorCode: string): string {
  return ERROR_MESSAGES_TR[errorCode] || 'Ses tanıma sırasında bir hata oluştu.';
}

export function speakTurkish(text: string, enabled = true): void {
  if (!enabled || !text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'tr-TR';
    const voices = window.speechSynthesis.getVoices();
    const turkishVoices = voices.filter((v) => v.lang.toLowerCase().includes('tr'));
    const preferredVoice = turkishVoices.find((v) =>
      /yelda|zeynep|filiz|emre|tolga|female|google/i.test(v.name)
    );
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    } else if (turkishVoices.length > 0) {
      utterance.voice = turkishVoices[0];
    }
    utterance.rate = 1.04;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis failures silently
  }
}

function cleanTranscriptText(raw: string): string {
  let cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();

  // Strip accidental multi-word (2+ words) immediate phrase stuttering from mobile Chrome,
  // while preserving legitimate single-word Turkish reduplications (e.g. "yavaş yavaş", "tek tek").
  const words = cleaned.split(' ');
  if (words.length >= 4) {
    const out: string[] = [];
    let i = 0;
    while (i < words.length) {
      let skipped = false;
      const maxSpan = Math.min(8, Math.floor((words.length - i) / 2));
      for (let span = maxSpan; span >= 2; span--) {
        let matches = true;
        for (let k = 0; k < span; k++) {
          if (words[i + k].toLocaleLowerCase('tr-TR') !== words[i + span + k].toLocaleLowerCase('tr-TR')) {
            matches = false;
            break;
          }
        }
        if (matches) {
          for (let k = 0; k < span; k++) {
            out.push(words[i + k]);
          }
          i += span * 2;
          skipped = true;
          break;
        }
      }
      if (!skipped) {
        out.push(words[i]);
        i += 1;
      }
    }
    cleaned = out.join(' ');
  }

  return cleaned;
}

/**
 * Computes the genuinely new delta text compared to the previously emitted final chunk
 * in the same listening session (protects against Android Chrome cumulative final results).
 */
function extractNonOverlappingDelta(
  incoming: string,
  previous: string,
  elapsedMs: number
): string {
  const cleanIncoming = cleanTranscriptText(incoming);
  if (!cleanIncoming) return '';
  if (!previous) return cleanIncoming;

  const normIn = cleanIncoming.toLocaleLowerCase('tr-TR');
  const normPrev = previous.toLocaleLowerCase('tr-TR');

  // Exact duplicate event fired shortly after the previous final event
  if (normIn === normPrev && elapsedMs < 4000) {
    return '';
  }

  // Android Chrome cumulative result bug: new final starts with entire previous final
  if (elapsedMs < 10000 && normIn.startsWith(normPrev + ' ')) {
    return cleanIncoming.slice(previous.length).trim();
  }

  // Overlap check: suffix of previous matches prefix of incoming (2+ words)
  if (elapsedMs < 6000) {
    const prevWords = previous.split(' ');
    const inWords = cleanIncoming.split(' ');
    const maxOverlap = Math.min(prevWords.length, inWords.length);
    for (let k = maxOverlap; k >= 2; k--) {
      let allMatch = true;
      for (let j = 0; j < k; j++) {
        const pw = prevWords[prevWords.length - k + j].toLocaleLowerCase('tr-TR');
        const iw = inWords[j].toLocaleLowerCase('tr-TR');
        if (pw !== iw) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        return inWords.slice(k).join(' ').trim();
      }
    }
  }

  return cleanIncoming;
}

export const useSpeechRecognition = () => {
  const [isListening, setIsListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const shouldKeepListeningRef = useRef(false);
  const emitInterimRef = useRef(false);
  const isStoppedManuallyRef = useRef(false);
  const lastProcessedFinalIndexRef = useRef(-1);
  const lastEmittedFinalRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const callbacksRef = useRef<{
    onResult?: (text: string, isFinal: boolean) => void;
    onError?: (err: string) => void;
  }>({});

  const resetSessionTracking = () => {
    lastProcessedFinalIndexRef.current = -1;
    lastEmittedFinalRef.current = { text: '', at: 0 };
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    setSupported(true);
    const recog = new SpeechRecognition();
    recog.continuous = true;
    recog.interimResults = true;
    recog.lang = 'tr-TR';
    recog.maxAlternatives = 1;

    recog.onresult = (event: any) => {
      if (isStoppedManuallyRef.current) return;

      const results = event?.results;
      if (!results || results.length === 0) return;

      const finalParts: string[] = [];
      const interimParts: string[] = [];

      const startIdx = Math.max(0, Number(event.resultIndex) || 0);

      for (let i = startIdx; i < results.length; i++) {
        const res = results[i];
        const transcript = String(res?.[0]?.transcript || '').trim();
        if (!transcript) continue;

        if (res.isFinal) {
          // Guard against browsers re-emitting already-processed final indices
          if (i > lastProcessedFinalIndexRef.current) {
            finalParts.push(transcript);
            lastProcessedFinalIndexRef.current = i;
          }
        } else {
          interimParts.push(transcript);
        }
      }

      const cleanInterim = cleanTranscriptText(interimParts.join(' '));
      setInterimTranscript(cleanInterim);
      setError(null);

      const onResult = callbacksRef.current.onResult;
      if (!onResult) return;

      if (finalParts.length > 0) {
        const rawFinal = cleanTranscriptText(finalParts.join(' '));
        const now = Date.now();
        const prev = lastEmittedFinalRef.current;
        const delta = extractNonOverlappingDelta(rawFinal, prev.text, now - prev.at);

        if (delta) {
          lastEmittedFinalRef.current = { text: rawFinal, at: now };
          onResult(delta, true);
        }
      } else if (emitInterimRef.current && cleanInterim) {
        onResult(cleanInterim, false);
      }
    };

    recog.onerror = (event: any) => {
      const code = String(event?.error || 'unknown');
      if (code === 'no-speech' && shouldKeepListeningRef.current) {
        return;
      }
      if (code === 'aborted' && (isStoppedManuallyRef.current || !shouldKeepListeningRef.current)) {
        setIsListening(false);
        return;
      }
      const msg = getSpeechErrorMessage(code);
      setError(msg);
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
        shouldKeepListeningRef.current = false;
      }
      setIsListening(false);
      if (callbacksRef.current.onError) {
        callbacksRef.current.onError(code);
      }
    };

    recog.onend = () => {
      setInterimTranscript('');
      lastProcessedFinalIndexRef.current = -1;

      if (shouldKeepListeningRef.current && !isStoppedManuallyRef.current) {
        try {
          recog.start();
          setIsListening(true);
          return;
        } catch {
          shouldKeepListeningRef.current = false;
        }
      }
      setIsListening(false);
    };

    recognitionRef.current = recog;

    return () => {
      shouldKeepListeningRef.current = false;
      isStoppedManuallyRef.current = true;
      try {
        recog.abort();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const listen = useCallback(
    (
      onResult: (text: string, isFinal: boolean) => void,
      onError?: (err: any) => void,
      options?: SpeechListenOptions
    ) => {
      const recog = recognitionRef.current;
      if (!recog) {
        const msg = 'Tarayıcınız ses tanıma özelliğini desteklemiyor.';
        setError(msg);
        if (onError) onError('not-supported');
        return;
      }

      isStoppedManuallyRef.current = false;
      resetSessionTracking();
      callbacksRef.current = { onResult, onError };
      emitInterimRef.current = Boolean(options?.emitInterim);
      recog.continuous = options?.continuous ?? true;
      recog.interimResults = options?.interimResults ?? true;
      recog.lang = options?.lang ?? 'tr-TR';
      shouldKeepListeningRef.current = Boolean(options?.autoRestart);
      setError(null);
      setInterimTranscript('');

      try {
        recog.start();
        setIsListening(true);
      } catch (err: any) {
        if (err?.name === 'InvalidStateError') {
          try {
            recog.abort();
          } catch {
            // ignore
          }
          setTimeout(() => {
            if (isStoppedManuallyRef.current) return;
            resetSessionTracking();
            try {
              recog.start();
              setIsListening(true);
            } catch {
              setIsListening(false);
            }
          }, 180);
        } else {
          setIsListening(false);
          if (onError) onError(err?.message || 'start-error');
        }
      }
    },
    []
  );

  const stop = useCallback(() => {
    shouldKeepListeningRef.current = false;
    isStoppedManuallyRef.current = true;
    emitInterimRef.current = false;
    callbacksRef.current = {};
    resetSessionTracking();
    setInterimTranscript('');
    const recog = recognitionRef.current;
    if (!recog) {
      setIsListening(false);
      return;
    }
    try {
      recog.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
  }, []);

  return { isListening, supported, interimTranscript, error, listen, stop };
};
