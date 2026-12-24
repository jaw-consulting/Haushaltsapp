import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { applyUpdate, fetchUpdate, updateReady } from '@/lib/app-update';
import { checkDue, mayReload } from '@/lib/update-timing';

// Beim Start sucht expo-updates selbst; darum zählt der Start als letzte Prüfung
let lastCheck = Date.now();

/**
 * Hält die installierte App aktuell (spec 31). Ein Familientablet wird nie ganz geschlossen,
 * darum sucht die offene App stündlich und startet neu, wenn niemand sie benutzt.
 */
export function useAppUpdate(asking: boolean): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const askingSince = asking ? Date.now() : 0;
    let awaySince = 0;
    const tick = () => {
      const now = Date.now();
      if (updateReady()) {
        if (mayReload(now, { askingSince, awaySince })) applyUpdate();
      } else if (checkDue(lastCheck, now)) {
        lastCheck = now;
        fetchUpdate();
      }
    };
    const timer = setInterval(() => AppState.currentState === 'active' && tick(), 30_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') awaySince ||= Date.now();
      else {
        tick();
        awaySince = 0;
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [asking]);
}
