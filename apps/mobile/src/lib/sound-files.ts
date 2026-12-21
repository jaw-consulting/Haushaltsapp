/** Selbst erzeugte Geräusche (scripts/make-sounds.js), keine fremden Rechte. */
import type { PetKind } from './pets';

export type SoundName = 'star' | 'fanfare' | 'pop' | 'munch' | 'heart' | PetKind;

export const SOUND_FILES: Record<SoundName, number> = {
  star: require('../../assets/sounds/star.wav'),
  fanfare: require('../../assets/sounds/fanfare.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  munch: require('../../assets/sounds/munch.wav'),
  heart: require('../../assets/sounds/heart.wav'),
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
