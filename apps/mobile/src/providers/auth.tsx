import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { signInFromUrl } from '@/lib/auth-links';
import { clearCache } from '@/lib/cache';
import { familyEnabled, rememberSession, switchTo } from '@/lib/family-login';
import { forgetLogin, otherLogins, setCurrentPerson } from '@/lib/family-tablet';
import { setLocalReminders } from '@/lib/local-reminders';
import { supabase } from '@/lib/supabase';

type AuthState = { session: Session | null; loading: boolean };
const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    let last: string | null = null;
    supabase.auth.getSession().then(({ data }) => setState({ session: data.session, loading: false }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearCache();
        setLocalReminders([]); // keine Erinnerungen für jemanden, der abgemeldet ist
        // Familientablet: Abgemeldet ist nur diese Person, die anderen bleiben zur Auswahl
        setCurrentPerson(null);
        if (last) forgetLogin(last);
        const others = familyEnabled() ? otherLogins(last) : [];
        // Nicht im Rückruf selbst: supabase-js hält hier noch seine Sperre
        if (others.length) setTimeout(async () => { for (const id of others) if ((await switchTo(id).catch(() => null)) === 'ok') return; }, 0);
      }
      if (session && familyEnabled()) rememberSession(session);
      last = session?.user.id ?? null;
      setState({ session, loading: false });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // App: Rücksprung aus Bestätigungsmail, "Passwort vergessen" oder Apple/Google meldet an (Web macht das supabase-js selbst)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const handle = (url: string | null) => {
      if (url) signInFromUrl(url).catch(() => undefined);
    };
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
