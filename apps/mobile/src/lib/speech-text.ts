/**
 * Setzt Teilergebnisse der Browser-Spracherkennung zusammen. Chrome auf Android liefert den Satz oft mehrmals,
 * jedes Mal etwas länger; einfaches Aneinanderhängen ergäbe «Bad Bad putzen Bad putzen am Montag». Reine Logik, testbar.
 */
export function joinSpeech(parts: string[]): string {
  let out = '';
  let last = '';
  for (const raw of parts) {
    const p = raw.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    const low = p.toLowerCase();
    if (last && low.startsWith(last.toLowerCase())) out = out.slice(0, out.length - last.length) + p;
    else if (last && last.toLowerCase().startsWith(low)) continue;
    else out = out ? `${out} ${p}` : p;
    last = p;
  }
  return out;
}

const OTHER_REGION: Record<string, string> = { 'de-CH': 'de-DE', 'fr-CH': 'fr-FR', 'en-GB': 'en-US' };
const GOOGLE = 'com.google.android.googlequicksearchbox';
export type SpeechTry = { lang: string; service?: string };

/**
 * Reihenfolge der Versuche auf Android: Standard-Dienst des Geräts, dann der von Google, zuletzt die Sprache ohne
 * Schweizer Region. Nicht jedes Gerät hat einen brauchbaren Standard-Dienst, nicht jeder Dienst kennt «de-CH».
 */
export function speechTries(lang: string, services: string[], standard: string): SpeechTry[] {
  const google = services.includes(GOOGLE) && standard !== GOOGLE ? [{ lang, service: GOOGLE }] : [];
  const other = OTHER_REGION[lang];
  return [{ lang }, ...google, ...(other ? [{ lang: other }, ...google.map((g) => ({ ...g, lang: other }))] : [])];
}
