import { deCH, type TextKey } from './de-CH';

/** Sprache der App. V1: nur de-CH. FR/EN: Wörterbuch ergänzen und hier auswählen (z. B. per expo-localization). */
export const LOCALE = 'de-CH';
export const TIME_ZONE = 'Europe/Zurich';
export const CURRENCY = 'CHF';

type Dict = Partial<Record<TextKey, string>>;
const dictionaries: Record<string, Dict> = { 'de-CH': deCH };

/** Text holen, {name}-Platzhalter ersetzen. */
export function t(key: TextKey, params?: Record<string, string | number>, locale: string = LOCALE): string {
  const text = dictionaries[locale]?.[key] ?? deCH[key];
  return params ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`)) : text;
}

export type { TextKey };
