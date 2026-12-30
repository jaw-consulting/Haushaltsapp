/** Selbst erzeugte Geräusche (scripts/make-sounds.js) und Musik (scripts/make-music.js), keine fremden Rechte. */
import type { PetKind } from './pets';

export type SoundName = 'star' | 'fanfare' | 'jingle' | 'fly' | 'catch' | 'pop' | 'munch' | 'heart' | 'egg' | NoteName | PetKind;
/** Tonleiter der Mitmach-Szene */
export type NoteName = 'note1' | 'note2' | 'note3' | 'note4' | 'note5' | 'note6';
export const NOTES: NoteName[] = ['note1', 'note2', 'note3', 'note4', 'note5', 'note6'];

export const SOUND_FILES: Record<SoundName, number> = {
  star: require('../../assets/sounds/star.mp3'),
  fanfare: require('../../assets/sounds/fanfare.mp3'),
  jingle: require('../../assets/sounds/jingle.mp3'),
  fly: require('../../assets/sounds/fly.mp3'),
  catch: require('../../assets/sounds/catch.mp3'),
  note1: require('../../assets/sounds/note1.mp3'),
  note2: require('../../assets/sounds/note2.mp3'),
  note3: require('../../assets/sounds/note3.mp3'),
  note4: require('../../assets/sounds/note4.mp3'),
  note5: require('../../assets/sounds/note5.mp3'),
  note6: require('../../assets/sounds/note6.mp3'),
  egg: require('../../assets/sounds/egg.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  munch: require('../../assets/sounds/munch.wav'),
  heart: require('../../assets/sounds/heart.mp3'),
  fox: require('../../assets/sounds/fox.wav'),
  cat: require('../../assets/sounds/cat.wav'),
  dog: require('../../assets/sounds/dog.wav'),
  bear: require('../../assets/sounds/bear.wav'),
  panda: require('../../assets/sounds/panda.wav'),
  rabbit: require('../../assets/sounds/rabbit.wav'),
  frog: require('../../assets/sounds/frog.wav'),
  lion: require('../../assets/sounds/lion.wav'),
  unicorn: require('../../assets/sounds/unicorn.wav'),
};
