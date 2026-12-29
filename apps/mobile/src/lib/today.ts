import { tr } from '../i18n';
import type { Task } from './supabase';

type Shared = { assignment: string; rotation_ids?: string[] | null };
type Person = { id: string; display_name: string; share_weight?: number };

/** spec 35: Wen betrifft ein gemeinsames Ämtli? Leere Liste (Vorlagen, Altdaten) = alle Erwachsenen. */
export function sharedIds(t: Shared, members: Person[]): string[] {
  return t.rotation_ids?.length ? t.rotation_ids : members.filter((m) => (m.share_weight ?? 0) > 0).map((m) => m.id);
}

/** Runde 19 W8: Wer ist bei «Der Reihe nach» als Nächstes dran? null, wenn es niemand anderes ist. */
export function nextInTurn(t: { assignment: string; rotation_ids?: string[] | null; assignee_id: string | null; stand_in_for?: string | null }): string | null {
  const ids = t.rotation_ids ?? [];
  if (t.assignment !== 'rotate' || ids.length < 2) return null;
  const now = t.stand_in_for ?? t.assignee_id;
  const i = now ? ids.indexOf(now) : -1;
  const next = ids[(i + 1) % ids.length];
  return next === now ? null : next;
}

/** «Papi & Mami», bei leerer Liste und mehr als drei Personen «Alle». */
export function sharedNames(t: Shared, members: Person[]): string {
  const ids = sharedIds(t, members);
  if (ids.length === 0 || (!t.rotation_ids?.length && ids.length > 3)) return tr('Alle');
  return ids.map((id) => members.find((m) => m.id === id)?.display_name ?? '?').join(' & ');
}

/**
 * spec 17 V1/V4: Gehört ein Ämtli in "Ich"? Eigene, gemeinsame (wenn ich dabei bin oder alle gemeint sind)
 * und noch offene Ämtli (mit Kennzeichnung "offen").
 */
export function forPerson(t: Pick<Task, 'assignee_id' | 'assignment' | 'rotation_ids'>, meId: string): boolean {
  if (t.assignee_id === meId) return true;
  if (t.assignment === 'all') return !t.rotation_ids?.length || t.rotation_ids.includes(meId);
  return !t.assignee_id;
}

/**
 * Nutzertest M8: Gehört ein Ämtli in "Diese Woche"? Tägliche Ämtli nicht: Sie stehen jeden Tag unter "Heute",
 * sonst wird die Liste nach dem Abhaken nie kürzer.
 */
export function inWeekList(t: Pick<Task, 'due_on' | 'repeat_unit' | 'repeat_every'>, today: string): boolean {
  if (!t.due_on || t.due_on <= today) return false;
  return !(t.repeat_unit === 'day' && t.repeat_every === 1);
}
