import { tr } from '../i18n';
import { categoryLabel } from './tasks';

/**
 * Familien-Jahresrückblick («Wrapped»), Wunsch der Testkunden Runde 23. Reine Rechnung, ohne Datenbank-Änderung:
 * zählt, was im Jahr erledigt, verdankt und gemeinsam gemacht wurde.
 */
export type WrapDone = { member_id: string | null; task_id: string; completed_at: string; together_of?: string | null };
export type WrapThanks = { member_id: string; to_member_id: string | null; kind: string; created_at: string; rejected_at?: string | null };
export type WrapTask = { id: string; title: string; category: string };
export type WrapPerson = { id: string; display_name: string };

export type Wrapped = {
  year: number;
  /** Erledigte Ämtli (ohne die «zusammen gemacht»-Einträge) */
  done: number;
  /** Davon zusammen gemacht */
  together: number;
  /** Wer wie oft dabei war, absteigend */
  people: { id: string; count: number }[];
  /** Das häufigste Ämtli */
  topTask: { title: string; count: number } | null;
  /** Häufigste Kategorie */
  topCategory: { label: string; count: number } | null;
  /** 0 = Sonntag */
  busiestWeekday: number | null;
  /** 1–12 */
  busiestMonth: number | null;
  thanks: number;
  stars: number;
  topThanker: { id: string; count: number } | null;
  /** Längste Serie von Tagen in Folge mit mindestens einem erledigten Ämtli */
  streak: number;
};

const zurichDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });

/** Welches Jahr der Rückblick zeigt: im Januar das vergangene, sonst das laufende. */
export function wrapYear(today: string): number {
  const y = Number(today.slice(0, 4));
  return today.slice(5, 7) === '01' ? y - 1 : y;
}

/** Zeit für den Rückblick auf dem Start: 15. Dezember bis 31. Januar. */
export function wrapSeason(today: string): boolean {
  const md = today.slice(5);
  return md >= '12-15' || md <= '01-31';
}

function top<K>(counts: Map<K, number>): { key: K; count: number } | null {
  let best: { key: K; count: number } | null = null;
  for (const [key, count] of counts) if (!best || count > best.count) best = { key, count };
  return best;
}

function add<K>(m: Map<K, number>, k: K, n = 1) {
  m.set(k, (m.get(k) ?? 0) + n);
}

export function wrapUp(year: number, done: WrapDone[], thanks: WrapThanks[], tasks: WrapTask[]): Wrapped {
  const inYear = (iso: string) => zurichDay(iso).startsWith(`${year}-`);
  const rows = done.filter((c) => inYear(c.completed_at));
  const main = rows.filter((c) => !c.together_of);
  const byTask = new Map(tasks.map((t) => [t.id, t]));

  const people = new Map<string, number>();
  for (const c of rows) if (c.member_id) add(people, c.member_id);
  const titles = new Map<string, number>();
  const cats = new Map<string, number>();
  const weekdays = new Map<number, number>();
  const months = new Map<number, number>();
  const days = new Set<string>();
  for (const c of main) {
    const t = byTask.get(c.task_id);
    if (t) {
      add(titles, t.title);
      add(cats, t.category);
    }
    const day = zurichDay(c.completed_at);
    days.add(day);
    add(weekdays, new Date(`${day}T12:00:00Z`).getUTCDay());
    add(months, Number(day.slice(5, 7)));
  }

  // längste Serie
  let streak = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of [...days].sort()) {
    const n = Date.parse(`${d}T12:00:00Z`) / 86400000;
    run = prev !== null && Math.round(n - prev) === 1 ? run + 1 : 1;
    streak = Math.max(streak, run);
    prev = n;
  }

  const thx = thanks.filter((t) => inYear(t.created_at) && !t.rejected_at);
  const givers = new Map<string, number>();
  for (const t of thx) if (t.kind !== 'star') add(givers, t.member_id);
  const topTask = top(titles);
  const topCat = top(cats);
  const topGiver = top(givers);
  return {
    year,
    done: main.length,
    together: rows.length - main.length,
    people: [...people].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    topTask: topTask ? { title: topTask.key, count: topTask.count } : null,
    topCategory: topCat ? { label: categoryLabel(topCat.key), count: topCat.count } : null,
    busiestWeekday: top(weekdays)?.key ?? null,
    busiestMonth: top(months)?.key ?? null,
    thanks: thx.filter((t) => t.kind !== 'star').length,
    stars: thx.filter((t) => t.kind === 'star').length,
    topThanker: topGiver ? { id: topGiver.key, count: topGiver.count } : null,
    streak,
  };
}

const WEEKDAYS = () => [tr('Sonntag'), tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag')];
const MONTHS = () => [
  tr('Januar'), tr('Februar'), tr('März'), tr('April'), tr('Mai'), tr('Juni'),
  tr('Juli'), tr('August'), tr('September'), tr('Oktober'), tr('November'), tr('Dezember'),
];
export const weekdayName = (d: number) => WEEKDAYS()[d];
export const monthName = (m: number) => MONTHS()[m - 1];

/** Text zum Teilen (WhatsApp, Familienchat), ohne Beträge und ohne Kindernamen. */
export function wrapShareText(w: Wrapped, household: string, nameOf: (id: string) => string | undefined): string {
  const lines = [tr('🎉 {0}: unser Jahr {1}', household, w.year), tr('✅ {0} Ämtli erledigt', w.done)];
  if (w.together) lines.push(tr('🤝 {0}-mal zusammen angepackt', w.together));
  if (w.topTask) lines.push(tr('🏆 Am häufigsten: {0} ({1}-mal)', w.topTask.title, w.topTask.count));
  if (w.thanks) lines.push(tr('💚 {0}-mal Danke gesagt', w.thanks));
  if (w.streak > 1) lines.push(tr('🔥 {0} Tage am Stück dran', w.streak));
  const mvp = w.people.map((p) => nameOf(p.id)).find(Boolean);
  if (mvp) lines.push(tr('⭐ Fleissigste Hände: {0}', mvp));
  return lines.join('\n');
}

/** Testkunden 30.12.: Jedes Teilen nennt die App und den Link (sonst verschenkte Werbung). */
export function shareFooter(url: string | undefined): string {
  return url ? tr('Gemacht mit Diheime 🏡 {0}', url.replace(/^https?:\/\//, '').replace(/\/+$/, '')) : tr('Gemacht mit Diheime 🏡');
}
