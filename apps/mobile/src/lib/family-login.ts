import { createClient, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { Dimensions, Platform } from 'react-native';

import { clearCache } from './cache';
import { familyMode, forgetLogin, profileOf, saveLogin } from './family-tablet';
import { supabase } from './supabase';

/** Ohne Wahl: an auf Tablets mit installierter App, aus auf Handys und im Browser. */
export function familyEnabled(): boolean {
  const mode = familyMode();
  if (mode !== null) return mode;
  if (Platform.OS === 'web') return false;
  const { width, height } = Dimensions.get('screen');
  return Math.min(width, height) >= 600;
}

/**
 * Eigener Client ohne Speicher: prüft Passwort oder Anmeldung, ohne die offene Sitzung anzufassen.
 * Schlägt es fehl, bleibt die bisherige Person angemeldet.
 */
function probe() {
  return createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'family-probe' },
  });
}

export function rememberSession(s: Session): void {
  const login = { access: s.access_token, refresh: s.refresh_token, expiresAt: s.expires_at ?? 0 };
  if (profileOf(s.user.id).login?.refresh !== login.refresh) saveLogin(s.user.id, login);
}

export type LoginResult = 'ok' | 'wrong-person' | { error: unknown };

export async function loginWithPassword(userId: string, email: string, password: string): Promise<LoginResult> {
  const client = probe();
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error || !data.session) return { error };
  if (data.session.user.id !== userId) {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return 'wrong-person';
  }
  rememberSession(data.session);
  return 'ok';
}

/** Wechselt zur gemerkten Anmeldung. 'password' = abgelaufen, bitte neu anmelden. */
export async function switchTo(userId: string): Promise<'ok' | 'password' | { error: unknown }> {
  const { data: now } = await supabase.auth.getSession();
  if (now.session?.user.id === userId) return 'ok';
  let login = profileOf(userId).login;
  if (!login) return 'password';
  if (login.expiresAt * 1000 < Date.now() + 120_000) {
    const { data, error } = await probe().auth.refreshSession({ refresh_token: login.refresh });
    if (error && isAuthRetryableFetchError(error)) return { error };
    if (error || !data.session) {
      forgetLogin(userId);
      return 'password';
    }
    rememberSession(data.session);
    login = profileOf(userId).login!;
  }
  if (now.session) rememberSession(now.session);
  // Zwischengespeichertes gehört der vorigen Person
  clearCache();
  const { error } = await supabase.auth.setSession({ access_token: login.access, refresh_token: login.refresh });
  if (!error) return 'ok';
  if (isAuthRetryableFetchError(error)) return { error };
  forgetLogin(userId);
  return 'password';
}
