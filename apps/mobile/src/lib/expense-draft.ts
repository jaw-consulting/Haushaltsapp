/**
 * Angefangene Ausgabe der Haushaltskasse zwischenspeichern.
 *
 * Lädt die Web-App neu (z. B. weil Android den Browser beendet, während die Kamera-App offen ist)
 * oder schliesst Android die App, gehen Betrag, Geschäft usw. sonst verloren. Der Entwurf bleibt
 * 2 Stunden auf dem Gerät. War beim Neustart gerade die Kamera offen, öffnet die App das Formular
 * wieder (resumeAfterCamera).
 */
const KEY = 'kasse-entwurf-v1';
const MAX_AGE = 2 * 60 * 60 * 1000;
const CAMERA_WINDOW = 15 * 60 * 1000;

export type ExpenseDraft = {
  amountText: string;
  title: string;
  category: string;
  spentOn: string;
  paidBy: string;
  forWhom: string[];
  mode: string;
  /** spec 37: wer alles übernimmt (mode 'treat') */
  treatBy?: string | null;
  values: Record<string, string>;
  shop: string;
  householdId: string;
  /** Zeitpunkt, zu dem die Kamera geöffnet wurde */
  cameraAt?: number | null;
  savedAt: number;
};

const store = () => (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);

export function readDraft(householdId: string, now = Date.now()): ExpenseDraft | null {
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as ExpenseDraft;
    if (d.householdId !== householdId || now - d.savedAt > MAX_AGE) return null;
    return d;
  } catch {
    return null;
  }
}

export function writeDraft(d: Omit<ExpenseDraft, 'savedAt'>, now = Date.now()) {
  try {
    store()?.setItem(KEY, JSON.stringify({ ...d, savedAt: now }));
  } catch {
    // Speicher voll oder gesperrt: ohne Entwurf weiter
  }
}

export function clearDraft() {
  try {
    store()?.removeItem(KEY);
  } catch {}
}

/** Wurde die App neu gestartet, während die Kamera für einen Beleg offen war? Dann true (nur einmal). */
export function resumeAfterCamera(householdId: string, now = Date.now()): boolean {
  const d = readDraft(householdId, now);
  if (!d?.cameraAt || now - d.cameraAt > CAMERA_WINDOW) return false;
  writeDraft({ ...d, cameraAt: null }, now);
  return true;
}

/** Hat der Entwurf etwas, das sich zu behalten lohnt? */
export function draftHasContent(d: Pick<ExpenseDraft, 'amountText' | 'shop'>): boolean {
  return !!(d.amountText.trim() || d.shop.trim());
}
