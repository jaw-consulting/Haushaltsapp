export type Effort = 's' | 'm' | 'l';
export type RepeatUnit = 'none' | 'day' | 'week' | 'month';
export type Assignment = 'person' | 'rotate' | 'area' | 'open';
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
  { key: 'kitchen', label: 'Küche' },
  { key: 'cleaning', label: 'Putzen' },
  { key: 'tidying', label: 'Aufräumen' },
  { key: 'laundry', label: 'Wäsche' },
  { key: 'shopping', label: 'Einkauf & Vorrat' },
  { key: 'waste', label: 'Abfall & Recycling' },
  { key: 'children', label: 'Kinder' },
  { key: 'vehicle', label: 'Auto & Velo' },
  { key: 'house', label: 'Haus & Technik' },
  { key: 'heating', label: 'Heizen' },
  { key: 'garden', label: 'Garten & Aussen' },
  { key: 'plants', label: 'Pflanzen' },
  { key: 'pets', label: 'Haustiere' },
  { key: 'planning', label: 'Admin & Finanzen' },
  { key: 'family', label: 'Familie & Soziales' },
  { key: 'other', label: 'Sonstiges' },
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
  { key: 's', label: 'Klein', points: 1 },
  { key: 'm', label: 'Mittel', points: 2 },
  { key: 'l', label: 'Gross', points: 3 },
];

export function categoryLabel(c: string): string {
  return CATEGORIES.find((x) => x.key === c)?.label ?? 'Sonstiges';
}

export function repeatLabel(unit: RepeatUnit, every: number): string {
  if (unit === 'none') return 'Einmalig';
  if (every === 1) return { day: 'Täglich', week: 'Jede Woche', month: 'Jeden Monat' }[unit];
  return `Alle ${every} ${{ day: 'Tage', week: 'Wochen', month: 'Monate' }[unit]}`;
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

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function dueLabel(due: string | null, today: string): string {
  if (!due) return 'Ohne Datum';
  const diff = daysBetween(today, due);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Seit gestern fällig';
  if (diff < 0) return `Seit ${-diff} Tagen fällig`;
  const [y, m, d] = due.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

/** Kurze Fälligkeit für Marken in Listen: "Heute", "Morgen", "Seit 2 Tagen", "Di", "12.12.". */
export function dueShort(due: string | null, today: string): string {
  if (!due) return 'Ohne Datum';
  const diff = daysBetween(today, due);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Seit gestern';
  if (diff < 0) return `Seit ${-diff} Tagen`;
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
