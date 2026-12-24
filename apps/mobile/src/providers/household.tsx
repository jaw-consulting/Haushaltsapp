import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { readCache, writeCache } from '@/lib/cache';
import { supabase, type Household, type Member } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';

type HouseholdState = {
  loading: boolean;
  household: Household | null;
  members: Member[];
  me: Member | null;
  isAdmin: boolean;
  refresh: () => Promise<void>;
};

const HouseholdContext = createContext<HouseholdState>({
  loading: true,
  household: null,
  members: [],
  me: null,
  isAdmin: false,
  refresh: async () => {},
});

type Loaded = { userId: string | null; household: Household | null; members: Member[] };

async function fetchHousehold(userId: string | null): Promise<Loaded> {
  const empty = { userId, household: null, members: [] };
  if (!userId) return empty;
  const { data: mine } = await supabase
    .from('members')
    .select('household_id')
    .eq('user_id', userId)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (!mine) return empty;
  const [{ data: hh }, { data: list }] = await Promise.all([
    supabase.from('households').select('id, name, enabled_modules, household_type, profile, created_at, plus_until, plus_source, ultra_until').eq('id', mine.household_id).single(),
    supabase
      .from('members')
      .select('id, household_id, user_id, display_name, role, share_weight, is_adult, created_at')
      .eq('household_id', mine.household_id)
      .order('created_at'),
  ]);
  return { userId, household: (hh as Household) ?? null, members: (list as Member[]) ?? [] };
}

/**
 * Lädt den Haushalt der angemeldeten Person und hält Haushalt und Mitgliederliste per Realtime aktuell.
 * V1: eine Person gehört zu einem Haushalt. Mehrere Haushalte pro Person sind im Datenmodell möglich.
 */
export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // Für welche Person zuletzt geladen wurde; solange das nicht die aktuelle ist, gilt "lädt"
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const [loadedHousehold, setHousehold] = useState<Household | null>(null);
  const [loadedMembers, setMembers] = useState<Member[]>([]);
  // Auftrag 15: zuletzt bekannten Haushalt sofort zeigen, bis frisch geladen ist
  const cached = useMemo(() => (userId ? readCache<Loaded>(`household:${userId}`) : null), [userId]);
  const fresh = loadedFor === userId;
  const household = fresh ? loadedHousehold : (cached?.household ?? null);
  const members = fresh ? loadedMembers : (cached?.members ?? []);

  const apply = useCallback((result: Loaded) => {
    setHousehold(result.household);
    setMembers(result.members);
    setLoadedFor(result.userId);
    if (result.userId) writeCache(`household:${result.userId}`, result);
  }, []);

  const refresh = useCallback(async () => {
    apply(await fetchHousehold(userId));
  }, [userId, apply]);

  useEffect(() => {
    let alive = true;
    fetchHousehold(userId).then((result) => {
      if (alive) apply(result);
    });
    return () => {
      alive = false;
    };
  }, [userId, apply]);

  const householdId = household?.id;
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`household:${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `household_id=eq.${householdId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'households', filter: `id=eq.${householdId}` }, refresh)
      // DELETE-Ereignisse lassen sich nicht filtern; sie enthalten nur die ID und lösen ein Neuladen aus
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'members' }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, refresh]);

  const loading = !fresh && !cached?.household;
  const me = members.find((m) => m.user_id === userId) ?? null;
  return (
    <HouseholdContext.Provider value={{ loading, household, members, me, isAdmin: me?.role === 'admin', refresh }}>
      {children}
    </HouseholdContext.Provider>
  );
}

export const useHousehold = () => useContext(HouseholdContext);
