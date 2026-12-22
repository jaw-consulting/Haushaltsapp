import { router } from 'expo-router';

/**
 * Zurück, oder zur Startseite, wenn es keinen Verlauf gibt (Link geöffnet, Seite neu geladen, Kurzbefehl).
 * Nachtest 2026-12-22: «Speichern» blieb sonst auf der Seite stehen, obwohl gespeichert war.
 */
export function goBack(fallback: '/' | (string & {}) = '/'): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}
