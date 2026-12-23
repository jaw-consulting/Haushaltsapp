/** Spracherkennung (spec 27). Native Apps haben hier keine: dort tippt oder diktiert man mit der Tastatur. Web: speech.web.ts. */
export type SpeechEnd = 'done' | 'silent' | 'blocked' | 'unavailable' | 'network';
export type SpeechHandlers = { onText: (text: string) => void; onEnd: (reason: SpeechEnd, text: string) => void };
export type SpeechSession = { stop: () => void; cancel: () => void };

export function canListen(): boolean {
  return false;
}

export function listen(_lang: string, h: SpeechHandlers): SpeechSession {
  h.onEnd('unavailable', '');
  return { stop: () => {}, cancel: () => {} };
}
