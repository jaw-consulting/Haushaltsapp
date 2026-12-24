import { useCallback, useEffect, useState } from 'react';

import { tr } from '@/i18n';
import { supabase } from '@/lib/supabase';

/**
 * Web-Verkauf (Verkaufsplan, Tab «Web-Verkauf»). Bleibt aus, bis man wirklich kaufen kann:
 * EXPO_PUBLIC_WEB_SALES=1 im Netlify-Build schaltet die Kauf-Knöpfe ein.
 */
export const WEB_SALES = process.env.EXPO_PUBLIC_WEB_SALES === '1';

export type AboState = {
  product: 'ultra' | 'plus';
  billing: 'month' | 'year';
  status: string;
  period_end: string | null;
  cancel_at_period_end: boolean;
  payer: string | null;
  mine: boolean;
} | null;

/** Abo des Haushalts, wie die Datenbank es der App zeigen darf. */
export function useAbo(householdId: string | undefined) {
  const [state, setState] = useState<{ loading: boolean; abo: AboState }>({ loading: true, abo: null });
  const fetchAbo = useCallback(async (): Promise<AboState> => {
    if (!householdId) return null;
    const { data, error } = await supabase.rpc('subscription_state', { p_household_id: householdId });
    return error ? null : ((data as AboState) ?? null);
  }, [householdId]);
  const load = useCallback(async () => {
    const abo = await fetchAbo();
    setState({ loading: false, abo });
    return abo;
  }, [fetchAbo]);
  useEffect(() => {
    let alive = true;
    fetchAbo().then((abo) => alive && setState({ loading: false, abo }));
    return () => {
      alive = false;
    };
  }, [fetchAbo]);
  return { ...state, reload: load };
}

/** Öffnet die Bezahlseite (abo-start) oder die Verwaltung (abo-verwalten). Gibt eine Fehlermeldung zurück oder null. */
export async function openStripe(fn: 'abo-start' | 'abo-verwalten', body: Record<string, string>): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke(fn, { method: 'POST', body });
  const url = (data as { url?: string } | null)?.url;
  if (error || !url) {
    const ctx = (error as { context?: Response } | null)?.context;
    const msg = ctx ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error : null;
    return serverMessage(msg ?? (data as { error?: string } | null)?.error ?? null);
  }
  if (typeof window !== 'undefined') window.location.href = url;
  return null;
}

/** Meldungen der Edge Functions abo-start und abo-verwalten in der Sprache der App. */
function serverMessage(msg: string | null): string {
  switch (msg) {
    case 'Der Kauf ist noch nicht verfügbar.':
      return tr('Der Kauf ist noch nicht verfügbar.');
    case 'Euer Haushalt hat schon ein Abo.':
      return tr('Euer Haushalt hat schon ein Abo.');
    case 'Das Abo verwaltet die Person, die bezahlt.':
      return tr('Das Abo verwaltet die Person, die bezahlt.');
    case 'Nicht angemeldet.':
      return tr('Bitte melde dich nochmals an.');
    default:
      return tr('Das hat nicht geklappt. Bitte später nochmals versuchen.');
  }
}
