import { ExpoSpeechRecognitionModule as Native } from 'expo-speech-recognition';
import { Platform } from 'react-native';

import { speechTries } from './speech-text';

/** Spracherkennung (spec 27) in der installierten App: der Dienst des Geräts (Android: meist Google). Web: speech.web.ts. */
export type SpeechEnd = 'done' | 'silent' | 'blocked' | 'unavailable' | 'network';
export type SpeechHandlers = { onText: (text: string) => void; onEnd: (reason: SpeechEnd, text: string) => void };
export type SpeechSession = { stop: () => void; cancel: () => void };

/** So lange warten wir auf das erste Wort und nach dem letzten; meist beendet der Dienst früher selbst */
const NOTHING_MS = 9000;
const PAUSE_MS = 4000;
/** Nach dem Stopp kommt der fertige Satz noch nach */
const FINAL_MS = 2500;
const REASON: Record<string, SpeechEnd> = {
  'not-allowed': 'blocked',
  'audio-capture': 'blocked',
  'service-not-allowed': 'unavailable',
  'language-not-supported': 'unavailable',
  client: 'unavailable',
  network: 'network',
};

export function canListen(): boolean {
  try {
    return Native.isRecognitionAvailable();
  } catch {
    return false;
  }
}

function tries(lang: string) {
  if (Platform.OS !== 'android') return [{ lang }];
  try {
    return speechTries(lang, Native.getSpeechRecognitionServices(), Native.getDefaultRecognitionService().packageName);
  } catch {
    return speechTries(lang, [], '');
  }
}

export function listen(lang: string, h: SpeechHandlers): SpeechSession {
  const todo = tries(lang);
  let text = '';
  let over = false;
  let reason: SpeechEnd | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function release() {
    over = true;
    clearTimeout(timer);
    subs.forEach((s) => s.remove());
  }
  function finish() {
    if (over) return;
    release();
    h.onEnd(text ? 'done' : (reason ?? 'silent'), text);
  }
  function stop() {
    if (over) return;
    clearTimeout(timer);
    Native.stop();
    // Nicht jeder Dienst meldet das Ende
    timer = setTimeout(finish, FINAL_MS);
  }
  function next() {
    const t = todo.shift();
    if (!t) return finish();
    clearTimeout(timer);
    timer = setTimeout(stop, NOTHING_MS);
    try {
      Native.start({ lang: t.lang, interimResults: true, maxAlternatives: 1, ...(t.service ? { androidRecognitionServicePackage: t.service } : {}) });
    } catch {
      reason = 'unavailable';
      finish();
    }
  }

  const subs = [
    Native.addListener('result', (e) => {
      const heard = e.results[0]?.transcript.trim();
      if (over || !heard) return;
      text = heard;
      reason = null;
      h.onText(text);
      if (e.isFinal) return;
      clearTimeout(timer);
      timer = setTimeout(stop, PAUSE_MS);
    }),
    Native.addListener('error', (e) => {
      reason = REASON[e.error] ?? 'silent';
    }),
    Native.addListener('end', () => {
      if (over) return;
      // Dienst fehlt oder kennt die Sprache nicht: nächster Versuch, ohne dass man etwas merkt
      if (!text && reason === 'unavailable' && todo.length) setTimeout(() => !over && next(), 0);
      else finish();
    }),
  ];

  Native.requestPermissionsAsync()
    .then((p) => {
      if (over) return;
      if (p.granted) return next();
      reason = 'blocked';
      finish();
    })
    .catch(() => {
      reason = 'unavailable';
      finish();
    });

  return {
    stop,
    cancel: () => {
      if (over) return;
      release();
      Native.abort();
    },
  };
}
