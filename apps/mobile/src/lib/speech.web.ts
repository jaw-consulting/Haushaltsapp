import { joinSpeech } from './speech-text';
import type { SpeechEnd, SpeechHandlers, SpeechSession } from './speech';

export type { SpeechEnd, SpeechHandlers, SpeechSession } from './speech';

/** Nur, was wir von der Web Speech API brauchen (in Chrome und Safari mit Präfix webkit). */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function ctor(): (new () => Recognition) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function canListen(): boolean {
  return !!ctor();
}

/** Nach so langer Stille gilt der Befehl als fertig */
const PAUSE_MS = 2200;
const NOTHING_MS = 9000;

/** Muss direkt im Tipp auf den Knopf laufen, sonst verweigert Safari das Mikrofon. */
export function listen(lang: string, h: SpeechHandlers): SpeechSession {
  const C = ctor();
  if (!C) {
    h.onEnd('unavailable', '');
    return { stop: () => {}, cancel: () => {} };
  }
  const rec = new C();
  rec.lang = lang;
  // Android beendet selbst nach dem Satz und liefert mit continuous alles doppelt
  rec.continuous = !/android/i.test(navigator.userAgent);
  rec.interimResults = true;
  let text = '';
  let over = false;
  let reason: SpeechEnd | null = null;
  let timer = setTimeout(() => rec.stop(), NOTHING_MS);

  function finish() {
    if (over) return;
    over = true;
    clearTimeout(timer);
    h.onEnd(text ? 'done' : (reason ?? 'silent'), text);
  }

  rec.onresult = (e) => {
    if (over) return;
    text = joinSpeech(Array.from(e.results, (r) => r[0]?.transcript ?? ''));
    h.onText(text);
    clearTimeout(timer);
    timer = setTimeout(() => {
      rec.stop();
      // Safari meldet das Ende nicht immer
      timer = setTimeout(finish, 1200);
    }, PAUSE_MS);
  };
  rec.onerror = (e) => {
    reason =
      e.error === 'not-allowed' || e.error === 'audio-capture'
        ? 'blocked'
        : e.error === 'service-not-allowed' || e.error === 'language-not-supported'
          ? 'unavailable'
          : e.error === 'network'
            ? 'network'
            : 'silent';
  };
  rec.onend = finish;
  try {
    rec.start();
  } catch {
    reason = 'unavailable';
    setTimeout(finish, 0);
  }
  return {
    stop: () => {
      rec.stop();
      clearTimeout(timer);
      timer = setTimeout(finish, 1200);
    },
    cancel: () => {
      over = true;
      clearTimeout(timer);
      rec.abort();
    },
  };
}
