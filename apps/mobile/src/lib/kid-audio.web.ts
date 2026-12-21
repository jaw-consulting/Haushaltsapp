/**
 * Geräusche und Vorlesen im Web. Web Audio statt <audio>, weil es auf dem iPhone auch dann sofort klingt,
 * wenn zwischen Tipp und Belohnung noch gespeichert wird.
 */
import { Asset } from 'expo-asset';

import { getLang } from '@/i18n';
import { soundOn } from './kid-sound-pref';
import { SOUND_FILES, type SoundName } from './sound-files';

let ctx: AudioContext | null = null;
const files = new Map<SoundName, Promise<ArrayBuffer>>();
const buffers = new Map<SoundName, AudioBuffer>();
let playing: AudioBufferSourceNode[] = [];

function load(name: SoundName): Promise<ArrayBuffer> {
  let f = files.get(name);
  if (!f) {
    f = fetch(Asset.fromModule(SOUND_FILES[name]).uri).then((r) => r.arrayBuffer());
    // Ohne Netz: beim nächsten Mal neu versuchen
    f.catch(() => files.delete(name));
    files.set(name, f);
  }
  return f;
}

export function preloadSounds(names: SoundName[]): void {
  for (const n of names) load(n).catch(() => {});
}

export function playSound(name: SoundName): void {
  if (!soundOn() || typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  const c = ctx;
  const asked = Date.now();
  // Browser erlauben Ton erst nach einem Tipp. resume() muss darum direkt im Tipp aufgerufen werden.
  const ready = c.state === 'running' ? Promise.resolve() : c.resume();
  Promise.all([ready, buffers.get(name) ?? load(name).then((b) => c.decodeAudioData(b.slice(0)))])
    .then(([, buffer]) => {
      buffers.set(name, buffer);
      // Kam die Erlaubnis viel später (erster Tipp irgendwann), passt das Geräusch nicht mehr
      if (Date.now() - asked > 1500 || !soundOn()) return;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(c.destination);
      src.onended = () => (playing = playing.filter((s) => s !== src));
      playing.push(src);
      src.start();
    })
    .catch(() => {});
}

/**
 * Nur Stimmen auf dem Gerät: Manche Browser-Stimmen schicken den Text an einen fremden Dienst (T5).
 * undefined = Liste noch nicht geladen, null = keine passende Stimme.
 */
function localVoice(lang: string): SpeechSynthesisVoice | null | undefined {
  const all = window.speechSynthesis.getVoices();
  if (all.length === 0) return undefined;
  return all.find((v) => v.localService && v.lang.toLowerCase().startsWith(lang)) ?? null;
}

export function speak(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  if (!soundOn()) return;
  const lang = getLang();
  const voice = localVoice(lang);
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.9;
  u.pitch = 1.1;
  window.speechSynthesis.speak(u);
}

export function stopAudio(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  for (const s of playing) s.stop();
  playing = [];
}

// Stimmen-Liste früh anstossen, sie kommt im Browser verzögert
if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.getVoices();
