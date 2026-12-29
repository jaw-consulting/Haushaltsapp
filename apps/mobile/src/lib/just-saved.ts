import type { Priority } from './priority';
import type { Task } from './supabase';

/** Runde 19 E61: Das eben gespeicherte Ämtli, damit die Liste danach seine Stufe zeigt und es nicht hinter einem Filter verschwindet. */
export type JustSaved = Pick<Task, 'assignee_id' | 'assignment' | 'rotation_ids'> & { priority: Priority };

let last: JustSaved | null = null;

export function rememberSaved(s: JustSaved) {
  last = s;
}

/** Einmal abholen: danach gilt wieder die eigene Wahl. */
export function takeSaved(): JustSaved | null {
  const s = last;
  last = null;
  return s;
}
