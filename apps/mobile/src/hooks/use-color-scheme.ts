import { useSyncExternalStore } from 'react';
import { useColorScheme as useSystemScheme } from 'react-native';

import { getThemePref, subscribeThemePref } from '@/lib/theme-pref';

/** Farbschema der App: eigene Wahl (Sonne/Mond) vor der Einstellung des Geräts. */
export function useColorScheme(): 'light' | 'dark' {
  const system = useSystemScheme();
  const pref = useSyncExternalStore(subscribeThemePref, getThemePref, getThemePref);
  if (pref !== 'auto') return pref;
  return system === 'dark' ? 'dark' : 'light';
}
