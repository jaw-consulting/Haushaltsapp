/** Geräusche, Musik und Vorlesen auf dem Handy (nativ). Web: kid-audio.web.ts */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { soundOn } from './kid-sound-pref';
import { SOUND_FILES, type SoundName } from './sound-files';
import { VOICE_FILES } from './voice-files';

const players = new Map<SoundName, AudioPlayer>();
let voice: AudioPlayer | null = null;

/** Leiser unter der Stimme, damit man sie versteht. */
const DUCKED = 0.35;
function setMusic(volume: number): void {
  players.forEach((p) => (p.volume = volume));
}

export function preloadSounds(names: SoundName[]): void {
  for (const n of names) if (!players.has(n)) players.set(n, createAudioPlayer(SOUND_FILES[n]));
}

export function playSound(name: SoundName): void {
  if (!soundOn()) return;
  preloadSounds([name]);
  const p = players.get(name)!;
  p.volume = voice ? DUCKED : 1;
  p.seekTo(0)
    .then(() => p.play())
    .catch(() => {});
}

function endVoice(): void {
  voice?.remove();
  voice = null;
  setMusic(1);
}

export const hasVoice = (text: string): boolean => text in VOICE_FILES;

/** Liest feste Sätze mit aufgenommener Stimme vor. Ohne Aufnahme bleibt es still, nie mit der Stimme des Geräts. */
export function speak(text: string): void {
  endVoice();
  if (!soundOn() || !hasVoice(text)) return;
  const p = createAudioPlayer(VOICE_FILES[text]);
  voice = p;
  setMusic(DUCKED);
  p.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish && voice === p) endVoice();
  });
  p.play();
}

export function stopAudio(): void {
  endVoice();
  players.forEach((p) => p.pause());
}
