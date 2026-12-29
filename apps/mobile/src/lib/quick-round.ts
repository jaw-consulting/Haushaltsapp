import type { Effort, RepeatUnit } from './tasks';
import { addDays, daysBetween } from './tasks';

/** E-D: geschätzte Minuten pro Aufwand. */
export const EFFORT_MINUTES: Record<Effort, number> = { s: 5, m: 15, l: 30 };

type T = {
  id: string;
  effort: Effort;
  due_on: string | null;
  assignee_id: string | null;
  assignment?: string;
  rotation_ids?: string[] | null;
  repeat_unit: RepeatUnit;
  done_at?: string | null;
};

/**
 * "Ich hab 10 Minuten": kleine Ämtli, die jetzt oder bald dran sind, für mich oder offen.
 * Dringendes zuerst, so viele wie in die Zeit passen. Passt nichts, das kleinste.
 */
export function pickQuickRound<X extends T>(tasks: X[], today: string, minutes: number, meId: string | null): X[] {
  const soon = addDays(today, 2);
  const pool = tasks
    .filter((t) => !t.done_at && t.due_on && t.due_on <= soon && (t.assignee_id === null || t.assignee_id === meId))
    // spec 35: gemeinsame Ämtli anderer Personen gehören nicht in meine Runde
    .filter((t) => t.assignment !== 'all' || !meId || !t.rotation_ids?.length || t.rotation_ids.includes(meId))
    .sort((a, b) => daysBetween(today, a.due_on!) - daysBetween(today, b.due_on!) || EFFORT_MINUTES[a.effort] - EFFORT_MINUTES[b.effort]);
  const out: X[] = [];
  let left = minutes;
  for (const t of pool) {
    const m = EFFORT_MINUTES[t.effort];
    if (m <= left) {
      out.push(t);
      left -= m;
    }
  }
  if (!out.length && pool.length) out.push([...pool].sort((a, b) => EFFORT_MINUTES[a.effort] - EFFORT_MINUTES[b.effort])[0]);
  return out;
}

/** Restzeit als m:ss */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
