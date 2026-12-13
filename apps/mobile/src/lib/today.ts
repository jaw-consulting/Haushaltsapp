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
