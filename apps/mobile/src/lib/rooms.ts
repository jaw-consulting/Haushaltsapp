import type { Category, RepeatUnit } from './tasks';
import { daysBetween } from './tasks';
import { tr } from '../i18n';

/** E-A: Räume für die Zuhause-Ansicht (Vorbild Tody/Sweepy). */
export type RoomKey = 'kitchen' | 'bath' | 'living' | 'bedroom' | 'kids' | 'hall' | 'laundry' | 'outside' | 'heating' | 'office' | 'whole';

export const ROOMS: { key: RoomKey; label: string; emoji: string }[] = [
  { key: 'kitchen', label: tr('Küche'), emoji: '🍳' },
  { key: 'bath', label: tr('Bad & WC'), emoji: '🛁' },
  { key: 'living', label: tr('Wohnzimmer'), emoji: '🛋️' },
  { key: 'bedroom', label: tr('Schlafzimmer'), emoji: '🛏️' },
  { key: 'kids', label: tr('Kinderzimmer'), emoji: '🧸' },
  { key: 'hall', label: tr('Eingang & Gang'), emoji: '🚪' },
  { key: 'laundry', label: tr('Waschküche'), emoji: '👕' },
  { key: 'outside', label: tr('Aussen & Garten'), emoji: '🌿' },
  { key: 'heating', label: tr('Heizen'), emoji: '🔥' },
  { key: 'office', label: tr('Büro & Admin'), emoji: '📋' },
  { key: 'whole', label: tr('Ganzes Zuhause'), emoji: '🏠' },
];

export function roomInfo(key: string) {
  return ROOMS.find((r) => r.key === key) ?? ROOMS[ROOMS.length - 1];
}

const BY_TITLE: [RegExp, RoomKey][] = [
  [/\b(bad|badezimmer|wc|toilette|dusche|badewanne|lavabo|spiegel)/i, 'bath'],
  [/kinderzimmer|spielsachen|spielzeug|kinderbett/i, 'kids'],
  [/küche|geschirr|kühlschrank|backofen|herd|abwasch|spüle|kaffeemaschine|znüni|kochen|znacht|zmittag/i, 'kitchen'],
  [/wohnzimmer|sofa|couch|stube/i, 'living'],
  [/schlafzimmer|bettwäsche|\bbett\b|matratze/i, 'bedroom'],
  [/eingang|gang\b|flur|garderobe|schuhe/i, 'hall'],
  [/wäsche|bügeln|tumbler|waschmaschine/i, 'laundry'],
  [/garten|rasen|balkon|terrasse|hecke|unkraut|schnee|laub|velo|auto|garage/i, 'outside'],
  [/heizen|holz|asche|ofen|cheminée|pellets/i, 'heating'],
  [/rechnung|steuer|post\b|admin|versicherung|termin/i, 'office'],
];

const BY_CATEGORY: Partial<Record<Category, RoomKey>> = {
  kitchen: 'kitchen',
  laundry: 'laundry',
  heating: 'heating',
  garden: 'outside',
  vehicle: 'outside',
  children: 'kids',
  planning: 'office',
  plants: 'living',
};

/** Raum eines Ämtlis: gespeichert, sonst aus dem Titel, sonst aus dem Bereich. */
export function roomOf(task: { room?: string | null; title: string; category: Category | string }): RoomKey {
  if (task.room && ROOMS.some((r) => r.key === task.room)) return task.room as RoomKey;
  const hit = BY_TITLE.find(([re]) => re.test(task.title));
  if (hit) return hit[1];
  return BY_CATEGORY[task.category as Category] ?? 'whole';
}

/** Ungefähres Intervall in Tagen. Einmalige Ämtli zählen wie wöchentlich. */
export function intervalDays(unit: RepeatUnit, every: number): number {
  if (unit === 'day') return every;
  if (unit === 'week') return 7 * every;
  if (unit === 'month') return 30 * every;
  if (unit === 'year') return 365 * every;
  return 7;
}

/** "ungefähr alle X Tage" statt starrer Termine. */
export function approxLabel(unit: RepeatUnit, every: number): string {
  if (unit === 'none') return 'einmalig';
  const d = intervalDays(unit, every);
  return d <= 1 ? tr('täglich') : tr('ungefähr alle {0} Tage', d);
}

export type Level = 'fresh' | 'soon' | 'due';

/**
 * Grün = noch Zeit, Orange = ungefähr jetzt (bis etwa ein Viertel des Intervalls drüber), Rot = deutlich drüber.
 * So wird nicht alles rot, nur weil ein Tag vergangen ist.
 */
export function taskLevel(task: { due_on: string | null; repeat_unit: RepeatUnit; repeat_every: number }, today: string): Level {
  if (!task.due_on) return 'fresh';
  const d = daysBetween(today, task.due_on);
  if (d > 0) return 'fresh';
  const grace = Math.max(1, Math.round(intervalDays(task.repeat_unit, task.repeat_every) * 0.25));
  return d >= -grace ? 'soon' : 'due';
}

export type RoomStatus = { key: RoomKey; label: string; emoji: string; level: Level; score: number; count: number; open: number };

/** Kacheln: Farbe nach dem dringendsten Ämtli, Balken als Anteil "frisch" (orange zählt halb). */
export function roomStatuses(
  tasks: { room?: string | null; title: string; category: string; due_on: string | null; repeat_unit: RepeatUnit; repeat_every: number }[],
  today: string,
): RoomStatus[] {
  const map = new Map<RoomKey, Level[]>();
  for (const t of tasks) {
    const k = roomOf(t);
    map.set(k, [...(map.get(k) ?? []), taskLevel(t, today)]);
  }
  return ROOMS.filter((r) => map.has(r.key)).map((r) => {
    const levels = map.get(r.key)!;
    const level: Level = levels.includes('due') ? 'due' : levels.includes('soon') ? 'soon' : 'fresh';
    const score = levels.reduce((s, l) => s + (l === 'fresh' ? 1 : l === 'soon' ? 0.5 : 0), 0) / levels.length;
    return { ...r, level, score, count: levels.length, open: levels.filter((l) => l !== 'fresh').length };
  });
}
