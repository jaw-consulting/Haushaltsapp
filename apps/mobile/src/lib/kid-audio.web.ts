/**
 * Geräusche, Musik und Vorlesen im Web. Web Audio statt <audio>, weil es auf dem iPhone auch dann sofort klingt,
 * wenn zwischen Tipp und Belohnung noch gespeichert wird.
 */
import { Asset } from 'expo-asset';

import { soundOn } from './kid-sound-pref';
import { SOUND_FILES, type SoundName } from './sound-files';
import { VOICE_FILES } from './voice-files';

let ctx: AudioContext | null = null;
let music: GainNode | null = null;
const files = new Map<number, Promise<ArrayBuffer>>();
const buffers = new Map<number, AudioBuffer>();
type Playing = { src: AudioBufferSourceNode; gain: GainNode };
let playing: Playing[] = [];
let voice: Playing | null = null;
let asked = 0; // zählt Vorlesen und Stopp, damit eine spät geladene Aufnahme nicht mehr startet

function load(file: number): Promise<ArrayBuffer> {
  let f = files.get(file);
  if (!f) {
    f = fetch(Asset.fromModule(file).uri).then((r) => r.arrayBuffer());
    // Ohne Netz: beim nächsten Mal neu versuchen
    f.catch(() => files.delete(file));
    files.set(file, f);
  }
  return f;
}

export function preloadSounds(names: SoundName[]): void {
  for (const n of names) load(SOUND_FILES[n]).catch(() => {});
}

/** Musik unter der Stimme leiser, damit man sie versteht. */
function duck(on: boolean): void {
  if (ctx && music) music.gain.setTargetAtTime(on ? 0.35 : 1, ctx.currentTime, 0.08);
}

function start(file: number, asVoice: boolean, wanted: () => boolean): void {
  if (!soundOn() || typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  const c = ctx;
  if (!music) {
    music = c.createGain();
    music.connect(c.destination);
  }
  const out = asVoice ? c.destination : music;
  const since = Date.now();
  // Browser erlauben Ton erst nach einem Tipp. resume() muss darum direkt im Tipp aufgerufen werden.
  const ready = c.state === 'running' ? Promise.resolve() : c.resume();
  Promise.all([ready, buffers.get(file) ?? load(file).then((b) => c.decodeAudioData(b.slice(0)))])
    .then(([, buffer]) => {
      buffers.set(file, buffer);
      // Kam die Erlaubnis viel später (erster Tipp irgendwann), passt das Geräusch nicht mehr
      if (Date.now() - since > 1500 || !soundOn() || !wanted()) return;
      const src = c.createBufferSource();
      src.buffer = buffer;
      const gain = c.createGain();
      src.connect(gain).connect(out);
      const me = { src, gain };
      src.onended = () => {
        playing = playing.filter((x) => x !== me);
        if (voice === me) {
          voice = null;
          duck(false);
        }
      };
      playing.push(me);
      if (asVoice) {
        voice = me;
        duck(true);
      }
      src.start();
    })
    .catch(() => {});
}

/** Kurz ausblenden statt abschneiden, sonst knackt es. */
function fadeOut({ src, gain }: Playing): void {
  if (!ctx) return;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
  src.stop(ctx.currentTime + 0.2);
}

export function playSound(name: SoundName): void {
  const mine = asked;
  // Nach einem Stopp startet nichts mehr, was vorher bestellt wurde
  start(SOUND_FILES[name], false, () => stops <= mine);
}

export const hasVoice = (text: string): boolean => text in VOICE_FILES;

/** Liest feste Sätze mit aufgenommener Stimme vor. Ohne Aufnahme bleibt es still, nie mit der Stimme des Geräts. */
export function speak(text: string): void {
  const mine = ++asked;
  if (voice) fadeOut(voice);
  if (hasVoice(text)) start(VOICE_FILES[text], true, () => asked === mine);
}

let stops = 0;
export function stopAudio(): void {
  stops = ++asked;
  playing.forEach(fadeOut);
  playing = [];
  voice = null;
  duck(false);
}
