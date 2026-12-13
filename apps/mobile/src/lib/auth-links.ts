import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { supabase } from './supabase';

export type OAuthProvider = 'google' | 'apple';

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '');

/** Adresse, auf die Mails (Bestätigung, Passwort vergessen) und Apple/Google zurückleiten. */
export function returnUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/${clean}`;
  return Linking.createURL(clean);
}

/** Link zum Teilen (Einladung): immer die Web-Adresse, damit er auch ohne installierte App funktioniert. */
export function shareUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  if (WEB_URL) return `${WEB_URL}/${clean}`;
  return returnUrl(clean);
}

/** Liest Tokens oder Code aus einem Rücksprung-Link und meldet an. Gibt true zurück, wenn etwas gefunden wurde. */
export async function signInFromUrl(url: string): Promise<boolean> {
  const params = new URLSearchParams();
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash.split('?')[1] ?? '';
  for (const part of [query, hash]) new URLSearchParams(part).forEach((v, k) => params.set(k, v));

  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
    return true;
  }
  const code = params.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return true;
  }
  const description = params.get('error_description');
  if (description) throw new Error(description);
  return false;
}

/** Welche Logins (Apple, Google) im Supabase-Projekt eingeschaltet sind. Nur diese zeigen wir an. */
export async function enabledProviders(): Promise<OAuthProvider[]> {
  try {
    const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '' },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { external?: Record<string, boolean> };
    return (['apple', 'google'] as const).filter((p) => json.external?.[p]);
  } catch {
    return [];
  }
}

/** Mit Apple oder Google anmelden. Web: Weiterleitung. App: Browserfenster, danach Rücksprung in die App. */
export async function signInWithProvider(provider: OAuthProvider, path: string): Promise<void> {
  const redirectTo = returnUrl(path);
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) throw error;
    return;
  }
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === 'success') await signInFromUrl(result.url);
}
