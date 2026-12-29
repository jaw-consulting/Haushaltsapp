/** Auftrag 25 (spec 22): Tierfreund im Kindermodus. Reine Logik, testbar. */
import { tr } from '../i18n';

export type PetKind = 'fox' | 'cat' | 'dog' | 'bear' | 'panda' | 'rabbit' | 'frog' | 'lion' | 'unicorn';
export type Pet = { kind: PetKind; emoji: string; name: string; food: string };

/** T1: Das Emoji steht in members.avatar, darum braucht das Tier keine neue Spalte. */
export const PETS: Pet[] = [
  { kind: 'fox', emoji: '🦊', name: tr('Fuchs'), food: '🍇' },
  { kind: 'cat', emoji: '🐱', name: tr('Katze'), food: '🐟' },
  { kind: 'dog', emoji: '🐶', name: tr('Hund'), food: '🦴' },
  { kind: 'bear', emoji: '🐻', name: tr('Bär'), food: '🍯' },
  { kind: 'panda', emoji: '🐼', name: tr('Panda'), food: '🎋' },
  { kind: 'rabbit', emoji: '🐰', name: tr('Hase'), food: '🥕' },
  { kind: 'frog', emoji: '🐸', name: tr('Frosch'), food: '🍓' },
  { kind: 'lion', emoji: '🦁', name: tr('Löwe'), food: '🍗' },
  { kind: 'unicorn', emoji: '🦄', name: tr('Einhorn'), food: '🍎' },
];

/** Tier des Kindes, oder null, wenn es noch keines gewählt hat (auch bei älteren Bildern wie 🚀). */
export function petOf(avatar: string | null | undefined): Pet | null {
  return PETS.find((p) => p.emoji === avatar) ?? null;
}

export type WearKey = 'scarf' | 'party' | 'glasses' | 'cape' | 'wizard' | 'crown';
export type Wear = { key: WearKey; name: string; emoji: string; stars: number };

/** T4: Kleider kommen mit allen je verdienten Sternen dazu und kosten nichts. */
export const WEARS: Wear[] = [
  { key: 'scarf', name: tr('Halstuch'), emoji: '🧣', stars: 5 },
  { key: 'party', name: tr('Partyhut'), emoji: '🥳', stars: 12 },
  { key: 'glasses', name: tr('Sonnenbrille'), emoji: '😎', stars: 25 },
  { key: 'cape', name: tr('Heldenumhang'), emoji: '🦸', stars: 45 },
  { key: 'wizard', name: tr('Zauberhut'), emoji: '🧙', stars: 70 },
  { key: 'crown', name: tr('Krone'), emoji: '👑', stars: 100 },
];

export const unlockedWears = (earned: number): Wear[] => WEARS.filter((w) => earned >= w.stars);

export type StageKey = 'egg' | 'baby' | 'child' | 'big';
/** T10: Das Tier wächst mit allen je verdienten Sternen. Die Stufen liegen zwischen den Kleidern, damit es oft etwas Neues gibt. */
export const STAGES: { key: StageKey; stars: number; scale: number }[] = [
  { key: 'egg', stars: 0, scale: 0.6 },
  { key: 'baby', stars: 3, scale: 0.66 },
  { key: 'child', stars: 18, scale: 0.78 },
  { key: 'big', stars: 35, scale: 0.88 },
];
/** Sterne eines ausgewachsenen Tiers, für Bilder ohne Kind (Auswahl) und für Jugendliche. */
export const GROWN = STAGES[STAGES.length - 1].stars;
export const stageIndex = (earned: number): number => Math.max(0, STAGES.findLastIndex((s) => earned >= s.stars));
export const stageOf = (earned: number): StageKey => STAGES[stageIndex(earned)].key;

/** Nächste Überraschung (Wachsen oder Kleid) mit Fortschritt seit der letzten (0..1), null wenn alles da ist. */
export function nextSurprise(earned: number): { hatch: boolean; missing: number; progress: number } | null {
  const all = [...STAGES, ...WEARS].map((x) => x.stars).sort((a, b) => a - b);
  const next = all.find((n) => n > earned);
  if (next === undefined) return null;
  const from = Math.max(...all.filter((n) => n <= earned), 0);
  return { hatch: stageOf(earned) === 'egg', missing: next - earned, progress: (Math.max(0, earned) - from) / (next - from) };
}

/** Grösse des Tiers: vom Ei (0.6) bis ausgewachsen mit allen Kleidern (1). Es schrumpft nie (T6). */
export const petScale = (earned: number): number => STAGES[stageIndex(earned)].scale + 0.02 * unlockedWears(earned).length;

/** Was das Tier trägt: die Wahl des Kindes, sonst das neuste Stück. 'none' = nichts. */
export function wornItem(earned: number, choice: string | null): WearKey | null {
  const have = unlockedWears(earned);
  if (choice === 'none') return null;
  return (have.find((w) => w.key === choice) ?? have[have.length - 1])?.key ?? null;
}

/** T3: Was gibt es zu feiern, seit das Kind zuletzt hier war? */
export function celebration(seen: number | null, earned: number): { stars: number; wear: Wear | null; grew: StageKey | null } | null {
  if (seen === null || earned <= seen) return null;
  const fresh = WEARS.filter((w) => w.stars > seen && w.stars <= earned);
  return { stars: earned - seen, wear: fresh[fresh.length - 1] ?? null, grew: stageOf(earned) === stageOf(seen) ? null : stageOf(earned) };
}

// Pro Gerät gemerkt: getragene Kleider und zuletzt gesehene Sterne (rein spielerisch, keine Personendaten)
const store = () => (globalThis as { localStorage?: Storage }).localStorage;
function read(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    store()?.setItem(key, value);
  } catch {
    // Speicher nicht verfügbar: gilt dann nur bis zum Schliessen
  }
}
export const wearChoice = (kidId: string) => read(`kid-wear:${kidId}`);
export const setWearChoice = (kidId: string, w: WearKey | 'none') => write(`kid-wear:${kidId}`, w);
export function seenStars(kidId: string): number | null {
  const v = read(`kid-seen:${kidId}`);
  return v === null || Number.isNaN(Number(v)) ? null : Number(v);
}
export const setSeenStars = (kidId: string, n: number) => write(`kid-seen:${kidId}`, String(n));
