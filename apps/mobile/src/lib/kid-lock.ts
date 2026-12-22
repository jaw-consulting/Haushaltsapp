/**
 * Auftrag 23 (K2): Kinder-Modus absichern.
 * Solange ein Kind seine Ansicht offen hat, ist die App auf diese Ansicht gesperrt
 * (auch nach Zurück-Geste, Browser-Zurück oder Neuladen). Entsperren nur über die Eltern-Prüfung.
 */
const KEY = 'kid-lock';
const PARENT_OK_MS = 2 * 60 * 1000;
let parentOkUntil = 0;
const listeners = new Set<() => void>();

function store(): Storage | undefined {
  return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : undefined;
}

export function lockedKid(): string | null {
  try {
    return store()?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export function lockToKid(kidId: string): void {
  try {
    store()?.setItem(KEY, kidId);
  } catch {
    // Speicher nicht verfügbar: Sperre gilt dann nur, solange die Ansicht offen ist
  }
  parentOkUntil = 0;
  listeners.forEach((l) => l());
}

export function unlockKid(): void {
  try {
    store()?.removeItem(KEY);
  } catch {
    // egal
  }
  listeners.forEach((l) => l());
}

export function subscribeKidLock(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Eltern haben die Prüfung gerade bestanden (gilt kurz, damit sie nicht zweimal antworten müssen). */
export function markParentOk(now = Date.now()): void {
  parentOkUntil = now + PARENT_OK_MS;
}
export function parentOk(now = Date.now()): boolean {
  return now < parentOkUntil;
}

export function isKidPath(path: string, kidId: string): boolean {
  return path === `/kids/${kidId}`;
}
