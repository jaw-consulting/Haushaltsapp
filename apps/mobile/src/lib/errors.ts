/** Übersetzt Fehler aus Supabase in verständliche Meldungen. */
export function friendlyError(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  const msg = e?.message ?? '';
  if (/Einladung ist abgelaufen/.test(msg)) return 'Diese Einladung ist abgelaufen. Bitte um einen neuen Link.';
  if (/Einladung nicht gefunden/.test(msg)) return 'Diese Einladung gibt es nicht. Prüfe den Link.';
  if (/mindestens eine Admin-Person/.test(msg)) return 'Ein Haushalt braucht mindestens eine Admin-Person. Ernenne zuerst jemand anderen.';
  if (/otp_expired|Email link is invalid or has expired/i.test(msg)) return 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen an.';
  if (/provider is not enabled/i.test(msg)) return 'Diese Anmeldeart ist noch nicht eingerichtet. Nimm E-Mail und Passwort.';
  if (/Invalid login credentials/i.test(msg)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/User already registered/i.test(msg)) return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an oder setz das Passwort zurück.';
  if (/Email not confirmed/i.test(msg)) return 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Mail.';
  if (/Password should be at least/i.test(msg)) return 'Das Passwort braucht mindestens 8 Zeichen.';
  if (/rate limit/i.test(msg)) return 'Zu viele Versuche. Bitte warte kurz.';
  if (/Network request failed|fetch/i.test(msg)) return 'Keine Verbindung. Bitte später nochmals versuchen.';
  return msg || 'Etwas ist schiefgelaufen.';
}
