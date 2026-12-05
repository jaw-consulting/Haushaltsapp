import { useCallback, useEffect, useRef, useState } from 'react';

import { AppState, Platform } from 'react-native';

import { readCache, writeCache } from '@/lib/cache';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

// Der Query-Builder von supabase-js ist ohne generierte DB-Typen nicht sinnvoll typisierbar
type Query = any;

/**
 * Lädt Zeilen einer Tabelle des aktuellen Haushalts und hält sie per Realtime aktuell.
 * `build` bekommt die Grundabfrage (bereits auf den Haushalt gefiltert) und kann sie verfeinern.
 */
export function useLive<T>(
  table: string,
  columns: string,
  build: (q: Query) => Query = (q) => q,
  deps: unknown[] = [],
  opts: { cache?: string } = {},
): { rows: T[]; loading: boolean; reload: () => Promise<void> } {
  const { household } = useHousehold();
  const householdId = household?.id;
  // Auftrag 15: mit opts.cache zeigt der Bildschirm sofort die zuletzt geladenen Zeilen
  const cacheKey = opts.cache && householdId ? `live:${householdId}:${opts.cache}` : null;
  const [state, setState] = useState<{ rows: T[]; loading: boolean }>(() => {
    const cached = cacheKey ? readCache<T[]>(cacheKey) : null;
    return cached ? { rows: cached, loading: false } : { rows: [], loading: true };
  });

  // build ist meist eine Inline-Funktion; sie wird über eine Ref gelesen, neu geladen wird bei Änderung von deps
  const buildRef = useRef(build);
  useEffect(() => {
    buildRef.current = build;
  });
  const depsKey = JSON.stringify(deps);

  const fetchRows = useCallback(async (): Promise<T[]> => {
    if (!householdId) return [];
    const { data, error } = await buildRef.current(supabase.from(table).select(columns).eq('household_id', householdId));
    const rows = (data as T[] | null) ?? [];
    if (cacheKey && !error) writeCache(cacheKey, rows);
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId, table, columns, depsKey, cacheKey]);

  const reload = useCallback(async () => {
    const rows = await fetchRows();
    setState({ rows, loading: false });
  }, [fetchRows]);

  useEffect(() => {
    let alive = true;
    fetchRows().then((rows) => alive && setState({ rows, loading: false }));
    if (!householdId) return;
    const channel = supabase
      .channel(`${table}:${householdId}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, () => {
        fetchRows().then((rows) => alive && setState({ rows, loading: false }));
      })
      .subscribe();
    // Nach der Rückkehr in die App frisch laden: Realtime-Ereignisse im Hintergrund können verloren gehen
    const refresh = () => fetchRows().then((rows) => alive && setState({ rows, loading: false }));
    let stopForeground: () => void;
    if (Platform.OS === 'web') {
      const onVisible = () => document.visibilityState === 'visible' && refresh();
      document.addEventListener('visibilitychange', onVisible);
      stopForeground = () => document.removeEventListener('visibilitychange', onVisible);
    } else {
      const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
      stopForeground = () => sub.remove();
    }
    return () => {
      alive = false;
      stopForeground();
      supabase.removeChannel(channel);
    };
  }, [fetchRows, householdId, table]);

  return { ...state, reload };
}
