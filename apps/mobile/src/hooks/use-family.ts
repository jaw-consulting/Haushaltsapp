import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { familyEnabled } from '@/lib/family-login';
import { AWAY_MS, currentPerson, IDLE_MS, profileOf, setCurrentPerson, subscribeFamily } from '@/lib/family-tablet';
import { useHousehold } from '@/providers/household';

/** Familientablet: aktiv nur, wenn es jemanden zum Auswählen gibt. */
export function useFamily() {
  // Werte direkt als Schnappschuss lesen: der React Compiler merkt sich Aufrufe ohne Abhängigkeiten
  const enabled = useSyncExternalStore(subscribeFamily, familyEnabled, familyEnabled);
  const current = useSyncExternalStore(subscribeFamily, currentPerson, currentPerson);
  const { household, members } = useHousehold();
  const active = !!household && members.length > 1 && enabled;
  const person = members.find((m) => m.id === current) ?? null;
  return { active, person, locked: active && !person };
}

export function useHasPin(userId: string | undefined): boolean {
  const read = () => !!userId && !!profileOf(userId).pin;
  return useSyncExternalStore(subscribeFamily, read, read);
}

/** Fragt nach einer Pause wieder «Wer bist du?». Gibt zurück, was bei jeder Berührung aufzurufen ist. */
export function useFamilyIdle(on: boolean): () => void {
  const last = useRef(0);
  useEffect(() => {
    if (!on) return;
    last.current = Date.now();
    let away = 0;
    const timer = setInterval(() => {
      if (Date.now() - last.current > IDLE_MS) setCurrentPerson(null);
    }, 15_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') away ||= Date.now();
      else {
        if (away && Date.now() - away > AWAY_MS) setCurrentPerson(null);
        away = 0;
        last.current = Date.now();
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [on]);
  return () => {
    last.current = Date.now();
  };
}
