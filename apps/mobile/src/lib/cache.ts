import { authStorage } from './storage';

/**
 * Auftrag 15 (Tempo): zuletzt geladene Daten lokal merken, damit "Heute" beim Start sofort etwas zeigt.
 * Danach wird wie gewohnt frisch geladen. Beim Abmelden wird alles gelöscht (geteilte Geräte).
 */
const PREFIX = 'cache:v1:';

export function readCache<T>(key: string): T | null {
  try {
    const raw = authStorage?.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: unknown) {
  try {
    authStorage?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Speicher voll oder nicht verfügbar: ohne Zwischenspeicher weiter
  }
}

export function clearCache() {
  try {
    const s = authStorage;
    if (!s) return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => s.removeItem(k));
  } catch {
    // nichts zu tun
  }
}
