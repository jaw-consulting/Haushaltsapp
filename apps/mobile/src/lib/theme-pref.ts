import { Appearance, Platform } from 'react-native';

import { authStorage } from './storage';

/**
 * Hell/Dunkel von Hand wählen (Wunsch Jamal): 'auto' folgt dem Gerät.
 * Die Wahl bleibt auf dem Gerät gespeichert, auch nach dem Abmelden.
 */
export type ThemePref = 'auto' | 'light' | 'dark';

const KEY = 'pref:theme';
const listeners = new Set<() => void>();

function load(): ThemePref {
  try {
    const v = authStorage?.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

let current: ThemePref = load();
applyNative(current);

function applyNative(pref: ThemePref) {
  // Native Bedienelemente (Statusleiste, Tastatur, Datumsauswahl) folgen der Wahl
  if (Platform.OS === 'web') return;
  try {
    Appearance.setColorScheme(pref === 'auto' ? 'unspecified' : pref);
  } catch {
    // ältere Plattform: nur die eigenen Farben wechseln
  }
}

export function getThemePref(): ThemePref {
  return current;
}

export function setThemePref(pref: ThemePref) {
  current = pref;
  try {
    if (pref === 'auto') authStorage?.removeItem(KEY);
    else authStorage?.setItem(KEY, pref);
  } catch {
    // nicht speicherbar: gilt bis zum Neustart
  }
  applyNative(pref);
  listeners.forEach((l) => l());
}

export function subscribeThemePref(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
