/** H7: Daten für das Startbildschirm-Widget "Heute". Reine Logik, testbar. */
import type { Member, Task } from './supabase';
import { CATEGORY_META } from './tasks';
import { sharedIds, sharedNames } from './today';
import { tr } from '../i18n';

export type WidgetItem = { title: string; icon: string; who: string };
export type HeuteWidgetProps = { headline: string; open: number; items: WidgetItem[] };

export const EMPTY_WIDGET: HeuteWidgetProps = { headline: tr('Heute'), open: 0, items: [] };

/** Meine fälligen Ämtli zuerst, dann die übrigen des Haushalts; höchstens 4 Einträge. */
export function widgetProps(tasks: Task[], members: Member[], meId: string | null, today: string): HeuteWidgetProps {
  const due = tasks.filter((t) => !t.done_at && !t.archived_at && t.due_on != null && t.due_on <= today);
  const mine = (t: Task) => t.assignee_id === meId || (t.assignment === 'all' && !!meId && sharedIds(t, members).includes(meId));
  due.sort((a, b) => Number(mine(b)) - Number(mine(a)) || (a.due_on ?? '').localeCompare(b.due_on ?? ''));
  const name = (id: string | null) => (id === meId ? tr('Ich') : (members.find((m) => m.id === id)?.display_name ?? tr('Offen')));
  const open = due.length;
  return {
    headline: open === 0 ? tr('Alles erledigt') : open === 1 ? tr('1 Ämtli heute') : tr('{0} Ämtli heute', open),
    open,
    items: due.slice(0, 4).map((t) => ({ title: t.title, icon: CATEGORY_META[t.category]?.icon ?? '✨', who: t.assignment === 'all' ? sharedNames(t, members) : name(t.assignee_id) })),
  };
}
