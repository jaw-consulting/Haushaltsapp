import { deCH, type TextKey } from './de-CH';
import { en } from './en';
import { fr } from './fr';

/**
 * Sprachen (Auftrag 16): Deutsch (Schweiz), Französisch (Romandie), Englisch.
 * Deutsch ist der Schlüssel: tr('Heute') sucht die Übersetzung, fehlt sie, bleibt der deutsche Text.
 * Die Sprache folgt dem Gerät und kann unter Mehr › Sprache geändert werden (App lädt dann neu).
 * Zahlen, Daten und CHF bleiben im Schweizer Format (TT.MM.JJJJ, 1’500.50) – in allen drei Sprachen üblich.
 */
export type Lang = 'de' | 'fr' | 'en';
export const LANGS: { key: Lang; label: string }[] = [
  { key: 'de', label: 'Deutsch' },
  { key: 'fr', label: 'Français' },
  { key: 'en', label: 'English' },
];

export const LOCALE = 'de-CH';
export const TIME_ZONE = 'Europe/Zurich';
export const CURRENCY = 'CHF';

const KEY = 'pref:lang';
// Native: localStorage kommt von expo-sqlite (in app/_layout zuerst geladen); in Tests fehlt er
const authStorage: Storage | undefined = (globalThis as { localStorage?: Storage }).localStorage;

function deviceLang(): Lang {
  // Unit-Tests laufen auf Deutsch (Node meldet sonst en-US)
  if (typeof process !== 'undefined' && process.env?.VITEST) return 'de';
  let tag = 'de';
  try {
    tag = (typeof navigator !== 'undefined' && navigator.language) || Intl.DateTimeFormat().resolvedOptions().locale || 'de';
  } catch {
    // Standard Deutsch
  }
  const l = tag.slice(0, 2).toLowerCase();
  return l === 'fr' ? 'fr' : l === 'en' ? 'en' : l === 'de' ? 'de' : 'en';
}

function storedLang(): Lang | null {
  try {
    const v = authStorage?.getItem(KEY);
    return v === 'de' || v === 'fr' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

let lang: Lang = storedLang() ?? deviceLang();
const dicts: Record<Lang, Record<string, string>> = { de: {}, fr, en };

export function getLang(): Lang {
  return lang;
}

/** Gewählte Sprache ('auto' = wie das Gerät). */
export function getLangPref(): Lang | 'auto' {
  return storedLang() ?? 'auto';
}

/** Sprache wechseln und die App neu laden, damit alle Texte neu gesetzt werden. */
export async function setLang(pref: Lang | 'auto') {
  try {
    if (pref === 'auto') authStorage?.removeItem(KEY);
    else authStorage?.setItem(KEY, pref);
  } catch {
    // nicht speicherbar
  }
  lang = pref === 'auto' ? deviceLang() : pref;
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload();
    return;
  }
  const { reloadAppAsync } = await import('expo');
  await reloadAppAsync('Sprache geändert');
}

/** Nur für Tests. */
export function __setLangForTest(l: Lang) {
  lang = l;
}

/** Text in der aktuellen Sprache; {0}, {1} … werden durch args ersetzt. */
export function tr(key: string, ...args: (string | number | null | undefined)[]): string {
  const text = dicts[lang][key] ?? key;
  return args.length ? text.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? '')) : text;
}

type Dict = Partial<Record<TextKey, string>>;
const keyed: Record<Lang, Dict> = { de: deCH, fr: {}, en: {} };

/** Ältere Schlüssel-Texte (tab.today …). Gehen über tr, damit es nur eine Übersetzungsquelle gibt. */
export function t(key: TextKey, params?: Record<string, string | number>): string {
  const base = keyed[lang][key] ?? tr(deCH[key]);
  return params ? base.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`)) : base;
}

export type { TextKey };
