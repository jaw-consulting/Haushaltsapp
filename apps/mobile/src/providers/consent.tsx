import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';

type ConsentState = { needed: boolean; loading: boolean; answered: () => void };
const ConsentContext = createContext<ConsentState>({ needed: false, loading: false, answered: () => {} });

/**
 * D8: Ob die Person die Statistik-Frage noch beantworten muss. Die Navigation zeigt die Frage per Guard,
 * so erscheint sie genau einmal und nicht erneut nach Ab- und Anmelden.
 */
export function ConsentProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<{ for: string | null; needed: boolean }>({ for: null, needed: false });
  // Nutzertest M1: eine Antwort gilt, auch wenn eine ältere Abfrage erst danach zurückkommt
  const answeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    supabase
      .from('profiles')
      .select('analytics_consent_at')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Bei Fehler nicht blockieren: lieber nicht fragen als die App sperren
        if (!alive) return;
        if (answeredFor.current === userId) return setState({ for: userId, needed: false });
        setState({ for: userId, needed: !error && !data?.analytics_consent_at });
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const answered = useCallback(() => {
    answeredFor.current = userId;
    setState({ for: userId, needed: false });
  }, [userId]);
  const loading = !!userId && state.for !== userId;
  const needed = !!userId && state.for === userId && state.needed;

  return <ConsentContext.Provider value={{ needed, loading, answered }}>{children}</ConsentContext.Provider>;
}

export const useConsent = () => useContext(ConsentContext);
