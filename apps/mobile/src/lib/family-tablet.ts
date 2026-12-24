/**
 * Familientablet (spec 30): ein Gerät für alle. Beim Öffnen fragt die App «Wer bist du?» und öffnet das Profil dieser Person.
 * Hier liegt nur der Zustand auf diesem Gerät: an/aus, gemerkte Anmeldungen und PIN der Erwachsenen, wer gerade dran ist.
 * Die PIN schützt vor neugierigen Blicken in der Familie. Sie ist kein Ersatz für die Bildschirmsperre des Tablets.
 */
export type SavedLogin = { access: string; refresh: string; expiresAt: number };
export type Profile = { login?: SavedLogin; pin?: string; asked?: boolean; fails?: number; until?: number };
type Profiles = Record<string, Profile>;

const MODE = 'family:mode';
const PROFILES = 'family:profiles';
export const PIN_LENGTH = 4;
const PIN_TRIES = 5;
const PIN_WAIT_MS = 30_000;
/** So lange unbenutzt (offen bzw. im Hintergrund), dann fragt die App wieder, wer da ist. */
export const IDLE_MS = 10 * 60_000;
export const AWAY_MS = 5 * 60_000;

const store = () => (globalThis as { localStorage?: Storage }).localStorage;
const listeners = new Set<() => void>();
let current: string | null = null;

function changed() {
  listeners.forEach((l) => l());
}
export function subscribeFamily(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function read(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) store()?.removeItem(key);
    else store()?.setItem(key, value);
  } catch {
    // nicht speicherbar: gilt dann nicht über den Neustart hinaus
  }
}

/** null = noch nie gewählt (dann entscheidet die Art des Geräts). */
export function familyMode(): boolean | null {
  const v = read(MODE);
  return v === 'on' ? true : v === 'off' ? false : null;
}

/** Ausschalten vergisst die Anmeldungen und PINs aller Personen auf diesem Gerät. */
export function setFamilyMode(on: boolean): void {
  write(MODE, on ? 'on' : 'off');
  if (!on) write(PROFILES, null);
  changed();
}

function profiles(): Profiles {
  try {
    const p = JSON.parse(read(PROFILES) ?? '{}');
    return p && typeof p === 'object' ? (p as Profiles) : {};
  } catch {
    return {};
  }
}
export function profileOf(userId: string): Profile {
  return profiles()[userId] ?? {};
}
function patch(userId: string, p: Partial<Profile>) {
  const all = profiles();
  all[userId] = { ...all[userId], ...p };
  write(PROFILES, JSON.stringify(all));
  changed();
}

export const saveLogin = (userId: string, login: SavedLogin) => patch(userId, { login });
/** Anmeldung ungültig oder abgemeldet: Die PIN bleibt, geöffnet wird wieder mit Passwort. */
export function forgetLogin(userId: string): void {
  if (profiles()[userId]?.login) patch(userId, { login: undefined });
}
export const otherLogins = (userId: string | null) =>
  Object.entries(profiles())
    .filter(([id, p]) => id !== userId && p.login)
    .map(([id]) => id);

/** pin null = bewusst ohne PIN. */
export const setPin = (userId: string, pin: string | null) => patch(userId, { pin: pin ?? undefined, asked: true, fails: 0, until: 0 });
/** Nach «PIN vergessen» und richtigem Passwort: neu wählen lassen. */
export const resetPin = (userId: string) => patch(userId, { pin: undefined, asked: false, fails: 0, until: 0 });

/** Sekunden bis zum nächsten Versuch, 0 = jetzt. */
export function pinWait(userId: string, now = Date.now()): number {
  return Math.max(0, Math.ceil(((profileOf(userId).until ?? 0) - now) / 1000));
}
export function checkPin(userId: string, pin: string, now = Date.now()): boolean {
  const p = profileOf(userId);
  if (pinWait(userId, now) > 0) return false;
  if (p.pin === pin) {
    if (p.fails) patch(userId, { fails: 0, until: 0 });
    return true;
  }
  const fails = (p.fails ?? 0) + 1;
  patch(userId, fails >= PIN_TRIES ? { fails: 0, until: now + PIN_WAIT_MS } : { fails });
  return false;
}

/** Wer gerade am Tablet ist (Mitglied). Nur im Arbeitsspeicher: nach jedem Start wird neu gefragt. */
export const currentPerson = () => current;
export function setCurrentPerson(memberId: string | null): void {
  if (current === memberId) return;
  current = memberId;
  changed();
}

/** Schlüssel pro Person, damit sich gesehene Hinweise auf dem gemeinsamen Gerät nicht vermischen. */
export const personKey = (key: string) => (familyMode() !== false && current ? `${key}:${current}` : key);
