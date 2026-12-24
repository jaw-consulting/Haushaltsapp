import { tr } from '../i18n';
export type Effort = 's' | 'm' | 'l';
export type RepeatUnit = 'none' | 'day' | 'week' | 'month' | 'year';
/** rotate/area nur noch in Altdaten (Auftrag 19 wandelt sie um). */
export type Assignment = 'person' | 'rotate' | 'area' | 'open' | 'all';
export type Category =
  | 'cleaning'
  | 'tidying'
  | 'laundry'
  | 'kitchen'
  | 'waste'
  | 'shopping'
  | 'heating'
  | 'garden'
  | 'children'
  | 'vehicle'
  | 'house'
  | 'family'
  | 'plants'
  | 'pets'
  | 'planning'
  | 'other';

export const CATEGORIES: { key: Category; label: string }[] = [
  { key: 'kitchen', label: tr('Küche') },
  { key: 'cleaning', label: tr('Putzen') },
  { key: 'tidying', label: tr('Aufräumen') },
  { key: 'laundry', label: tr('Wäsche') },
  { key: 'shopping', label: tr('Einkauf & Vorrat') },
  { key: 'waste', label: tr('Abfall & Recycling') },
  { key: 'children', label: tr('Kinder') },
  { key: 'vehicle', label: tr('Auto & Velo') },
  { key: 'house', label: tr('Haus & Technik') },
  { key: 'heating', label: tr('Heizen') },
  { key: 'garden', label: tr('Garten & Aussen') },
  { key: 'plants', label: tr('Pflanzen') },
  { key: 'pets', label: tr('Haustiere') },
  { key: 'planning', label: tr('Admin & Finanzen') },
  { key: 'family', label: tr('Familie & Soziales') },
  { key: 'other', label: tr('Sonstiges') },
];

/** U6: Icon und Farbe je Kategorie (Farbe als Hintergrund des Icons, hell und dunkel lesbar). */
export const CATEGORY_META: Record<Category, { icon: string; color: string }> = {
  kitchen: { icon: '🍳', color: '#FFE3C2' },
  cleaning: { icon: '🧽', color: '#D6ECFF' },
  tidying: { icon: '🧸', color: '#FFDDE6' },
  laundry: { icon: '👕', color: '#E3DEFF' },
  shopping: { icon: '🛒', color: '#DDF3EB' },
  waste: { icon: '♻️', color: '#DCF2D3' },
  heating: { icon: '🔥', color: '#FFD9CC' },
  garden: { icon: '🌿', color: '#D9F0D2' },
  plants: { icon: '🪴', color: '#E2F2D5' },
  pets: { icon: '🐾', color: '#F3E5D3' },
  planning: { icon: '📋', color: '#E6E8EE' },
  children: { icon: '🧒', color: '#FFE9C7' },
  vehicle: { icon: '🚗', color: '#DCE6F5' },
  house: { icon: '🔧', color: '#E4E1DA' },
  family: { icon: '🎁', color: '#F6DDF0' },
  other: { icon: '✨', color: '#EFE8D8' },
};

export const EFFORTS: { key: Effort; label: string; points: number }[] = [
  { key: 's', label: tr('Klein'), points: 1 },
  { key: 'm', label: tr('Mittel'), points: 2 },
  { key: 'l', label: tr('Gross'), points: 3 },
];

export function categoryLabel(c: string): string {
  return CATEGORIES.find((x) => x.key === c)?.label ?? tr('Sonstiges');
}

/** Kurznamen der Wochentage, ISO 1 = Mo … 7 = So. */
export const WEEKDAY_CHIPS: { key: number; label: string }[] = [
  { key: 1, label: tr('Mo') },
  { key: 2, label: tr('Di') },
  { key: 3, label: tr('Mi') },
  { key: 4, label: tr('Do') },
  { key: 5, label: tr('Fr') },
  { key: 6, label: tr('Sa') },
  { key: 7, label: tr('So') },
];

export function repeatLabel(unit: RepeatUnit, every: number, weekdays?: number[] | null): string {
  if (unit === 'none') return tr('Einmalig');
  const days =
    unit === 'week' && weekdays && weekdays.length > 0
      ? ' (' +
        WEEKDAY_CHIPS.filter((w) => weekdays.includes(w.key))
          .map((w) => w.label)
          .join(', ') +
        ')'
      : '';
  if (every === 1) return { day: tr('Täglich'), week: tr('Jede Woche'), month: tr('Jeden Monat'), year: tr('Jedes Jahr') }[unit] + days;
  return tr('Alle {0} {1}', every, { day: tr('Tage'), week: tr('Wochen'), month: tr('Monate'), year: tr('Jahre') }[unit]) + days;
}

/** Datum als YYYY-MM-DD in lokaler Zeit (so speichert die Datenbank Fälligkeiten). */
export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

export function daysBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

const WEEKDAYS = [tr('So'), tr('Mo'), tr('Di'), tr('Mi'), tr('Do'), tr('Fr'), tr('Sa')];

export function dueLabel(due: string | null, today: string): string {
  if (!due) return tr('Ohne Datum');
  const diff = daysBetween(today, due);
  if (diff === 0) return tr('Heute');
  if (diff === 1) return tr('Morgen');
  if (diff === -1) return tr('Seit gestern fällig');
  if (diff < 0) return tr('Seit {0} Tagen fällig', -diff);
  const [y, m, d] = due.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

/** Kurze Fälligkeit für Marken in Listen: "Heute", "Morgen", "Seit 2 Tagen", "Di", "12.12.". */
export function dueShort(due: string | null, today: string): string {
  if (!due) return tr('Ohne Datum');
  const diff = daysBetween(today, due);
  if (diff === 0) return tr('Heute');
  if (diff === 1) return tr('Morgen');
  if (diff === -1) return tr('Seit gestern');
  if (diff < 0) return tr('Seit {0} Tagen', -diff);
  const [y, m, d] = due.split('-').map(Number);
  if (diff < 7) return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${d}.${m}.`;
}

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none';

export function dueState(due: string | null, today: string): DueState {
  if (!due) return 'none';
  const diff = daysBetween(today, due);
  return diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'upcoming';
}

/** Montag der Woche, in der das Datum liegt. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = (new Date(y, m - 1, d).getDay() + 6) % 7; // Mo = 0
  return addDays(iso, -wd);
}

/** S4: Ab so vielen Tagen Überfälligkeit schlägt die App Hilfe vor (verschieben, tauschen, Häufigkeit). */
export const RESCUE_AFTER_DAYS = 3;

/** Tage überfällig, wenn die Hilfe angezeigt werden soll, sonst 0. */
export function rescueDays(due: string | null, today: string, doneAt: string | null = null): number {
  if (!due || doneAt) return 0;
  const late = daysBetween(due, today);
  return late >= RESCUE_AFTER_DAYS ? late : 0;
}

type LoadTask = { repeat_unit: string; repeat_every: number; repeat_weekdays?: number[] | null; effort: string };

/** Ungefähre Last pro Woche: wie oft fällig mal Aufwand (R13 E54, gleichmässig verteilen). */
export function weeklyLoad(t: LoadTask): number {
  const every = Math.max(1, t.repeat_every || 1);
  const times =
    t.repeat_unit === 'day' ? 7 / every
    : t.repeat_unit === 'week' ? (t.repeat_weekdays?.length || 1) / every
    : t.repeat_unit === 'month' ? 0.25 / every
    : t.repeat_unit === 'year' ? 0.02 / every
    : 0.1;
  return times * (EFFORTS.find((e) => e.key === t.effort)?.points ?? 1);
}

/** Wie oft ein Ämtli in der ersten Woche dran ist (mindestens einmal). */
function firstWeekCount(t: LoadTask): number {
  const every = Math.max(1, t.repeat_every || 1);
  if (t.repeat_unit === 'day') return Math.ceil(7 / every);
  if (t.repeat_unit === 'week' && every === 1) return t.repeat_weekdays?.length || 1;
  return 1;
}

/**
 * R13 E54: Startperson für «der Reihe nach» so wählen, dass in der ersten Woche alle ähnlich viel haben.
 * Rechnet wie die Datenbank: jedes Mal ist die nächste Person in der Reihe dran. Tägliche Ämtli verteilen sich
 * so von selbst; die seltenen kommen dorthin, wo noch Platz ist. Wer schon dran ist, bleibt dran.
 */
export function balancedStarts<T extends LoadTask & { id: string; assignment: string; assignee_id: string | null }>(
  tasks: T[],
  people: string[],
): Record<string, string> {
  const n = people.length;
  const load = new Array<number>(n).fill(0);
  const out: Record<string, string> = {};
  const add = (t: T, start: number, into: number[]) => {
    const w = EFFORTS.find((e) => e.key === t.effort)?.points ?? 1;
    for (let j = 0; j < firstWeekCount(t); j++) into[(start + j) % n] += w;
  };
  const free: T[] = [];
  for (const t of tasks) {
    const pos = t.assignee_id ? people.indexOf(t.assignee_id) : -1;
    if (t.assignment === 'rotate' && pos >= 0) {
      out[t.id] = people[pos];
      add(t, pos, load);
    } else free.push(t);
  }
  // Häufige zuerst (verteilen sich selbst), dann die seltenen und schweren in die Lücken
  free.sort((a, b) => weeklyLoad(b) - weeklyLoad(a) || a.id.localeCompare(b.id));
  for (const t of free) {
    let best = 0;
    let bestScore = Infinity;
    for (let s = 0; s < n; s++) {
      const trial = [...load];
      add(t, s, trial);
      const score = Math.max(...trial) * 1000 + trial.reduce((a, x) => a + x * x, 0);
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    out[t.id] = people[best];
    add(t, best, load);
  }
  return out;
}
