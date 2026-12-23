import { useEffect, useState } from 'react';

import { tr } from '@/i18n';
import { readCache, writeCache } from '@/lib/cache';
import { authStorage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';

/** spec 27: Abo über Plus, einziger Unterschied ist die Sprachsteuerung. Preis nur zur Anzeige (Jamal 2026-12-23). */
export const ULTRA_PRICE = { monthly: tr('CHF 7.90 pro Monat'), yearly: tr('CHF 79 pro Jahr') };

export type UltraState = { active: boolean; left: number };
const NONE: UltraState = { active: false, left: 0 };

/** Fragt die Datenbank. Fehler (offline, Ultra noch nicht eingerichtet) heisst: letzter bekannter Stand, sonst kein Ultra. */
export function useUltra(householdId: string | undefined): UltraState {
  const key = `ultra:${householdId}`;
  const [state, setState] = useState<{ id?: string; value: UltraState }>({ value: NONE });
  useEffect(() => {
    if (!householdId) return;
    let alive = true;
    supabase.rpc('ultra_state', { p_household_id: householdId }).then(({ data, error }) => {
      const value = data as UltraState | null;
      if (error || typeof value?.active !== 'boolean') return;
      writeCache(key, value);
      if (alive) setState({ id: householdId, value });
    });
    return () => {
      alive = false;
    };
  }, [householdId, key]);
  if (!householdId) return NONE;
  return state.id === householdId ? state.value : (readCache<UltraState>(key) ?? NONE);
}

/** Einwilligung: Gesagtes, Namen und Listen gehen zum Verstehen an die KI. null = noch nicht gefragt. */
const AI_KEY = 'pref:voice-ai';
export function aiChoice(): boolean | null {
  try {
    const v = authStorage?.getItem(AI_KEY);
    return v === 'yes' ? true : v === 'no' ? false : null;
  } catch {
    return null;
  }
}
export function setAiChoice(on: boolean) {
  try {
    authStorage?.setItem(AI_KEY, on ? 'yes' : 'no');
  } catch {
    // ohne Speicher fragt die App nächstes Mal wieder
  }
}
