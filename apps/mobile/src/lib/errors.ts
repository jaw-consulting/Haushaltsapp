/** Übersetzt Fehler aus Supabase in verständliche Meldungen. */
export function friendlyError(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  const msg = e?.message ?? '';
  if (/Einladung ist abgelaufen/.test(msg)) return 'Diese Einladung ist abgelaufen. Bitte um einen neuen Link.';
  if (/Einladung nicht gefunden/.test(msg)) return 'Diese Einladung gibt es nicht. Prüfe den Link.';
  if (/mindestens eine Admin-Person/.test(msg)) return 'Ein Haushalt braucht mindestens eine Admin-Person. Ernenne zuerst jemand anderen.';
  if (/Token has expired|otp_expired|invalid/i.test(msg) && /otp|token/i.test(msg)) return 'Der Code ist falsch oder abgelaufen.';
  if (/rate limit/i.test(msg)) return 'Zu viele Versuche. Bitte warte kurz.';
  if (/Network request failed|fetch/i.test(msg)) return 'Keine Verbindung. Bitte später nochmals versuchen.';
  return msg || 'Etwas ist schiefgelaufen.';
}
