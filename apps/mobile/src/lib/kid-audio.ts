/** Geräusche und Vorlesen auf dem Handy (nativ). Web: kid-audio.web.ts */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';

import { getLang } from '@/i18n';
import { soundOn } from './kid-sound-pref';
import { SOUND_FILES, type SoundName } from './sound-files';

const players = new Map<SoundName, AudioPlayer>();

export function preloadSounds(names: SoundName[]): void {
  for (const n of names) if (!players.has(n)) players.set(n, createAudioPlayer(SOUND_FILES[n]));
}

export function playSound(name: SoundName): void {
  if (!soundOn()) return;
  preloadSounds([name]);
  const p = players.get(name)!;
  p.seekTo(0)
    .then(() => p.play())
    .catch(() => {});
}

export function speak(text: string): void {
  Speech.stop();
  if (!soundOn()) return;
  Speech.speak(text, { language: { de: 'de-DE', fr: 'fr-FR', en: 'en-GB' }[getLang()], rate: 0.9, pitch: 1.1 });
}

export function stopAudio(): void {
  Speech.stop();
  players.forEach((p) => p.pause());
}
