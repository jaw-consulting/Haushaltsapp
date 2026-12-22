import { tr } from '../i18n';
import type { Category, RepeatUnit } from './tasks';

/** Ämtli-Priorität (spec 24): 1 = wichtig, 2 = normal, 3 = kann warten. */
export type Priority = 1 | 2 | 3;

export const PRIORITIES: { key: Priority; label: string; hint: string }[] = [
  { key: 1, label: tr('Wichtig'), hint: tr('Muss sein. Steht auf der Startseite in der Mitte vom Rad.') },
  { key: 2, label: tr('Normal'), hint: tr('Gehört dazu, darf aber mal einen Tag warten.') },
  { key: 3, label: tr('Kann warten'), hint: tr('Ab und zu. Nicht schlimm, wenn es liegen bleibt.') },
];

export function priorityLabel(p: Priority): string {
  return PRIORITIES[p - 1].label;
}

type PriorityInput = { category: Category; repeat_unit: RepeatUnit; repeat_every: number };

/** Was liegen bleibt, trifft jemanden: Tiere, Kinder, Kehrichttag, Rechnungen. */
const MATTERS: Category[] = ['pets', 'children', 'waste', 'planning'];
/** Selten, aber nicht egal: Service, Heizung, Fristen. */
const RARE_BUT_NEEDED: Category[] = ['planning', 'vehicle', 'heating', 'house', 'children', 'pets'];

/** Vorschlag, solange niemand selbst gewählt hat. Bewusst wenige «Wichtig», sonst ist wieder alles gleich laut. */
export function suggestPriority(t: PriorityInput): Priority {
  const rare = t.repeat_unit === 'year' || (t.repeat_unit === 'month' && t.repeat_every >= 2);
  if (rare) return RARE_BUT_NEEDED.includes(t.category) ? 2 : 3;
  return MATTERS.includes(t.category) ? 1 : 2;
}

export function priorityOf(t: PriorityInput & { priority?: number | null }): Priority {
  return t.priority === 1 || t.priority === 2 || t.priority === 3 ? t.priority : suggestPriority(t);
}
