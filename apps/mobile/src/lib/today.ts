import type { Task } from './supabase';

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
