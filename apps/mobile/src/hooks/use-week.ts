import { useLive } from '@/hooks/use-live';
import { EVENT_COLUMNS, type HouseEvent } from '@/lib/events';
import { TASK_COLUMNS, type ShoppingItem, type Task } from '@/lib/supabase';
import { addDays } from '@/lib/tasks';
import type { PlanAbsence } from '@/lib/week-plan';

/** spec 28: alles für sieben Tage ab `start`: Ämtli, Abwesenheiten, Termine */
export function useWeek(start: string) {
  const end = addDays(start, 6);
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.is('archived_at', null).eq('module', 'chores'));
  const absences = useLive<PlanAbsence>(
    'absences',
    'member_id, starts_on, ends_on',
    (q) => q.gte('ends_on', start).lte('starts_on', end),
    [start, end],
  );
  const events = useLive<HouseEvent>('events', EVENT_COLUMNS, (q) => q.gte('starts_on', start).lte('starts_on', end), [start, end]);
  // W1: Pakete, die in dieser Woche kommen
  const deliveries = useLive<Pick<ShoppingItem, 'id' | 'title' | 'delivery_on'>>(
    'shopping_items',
    'id, title, delivery_on',
    (q) => q.gte('delivery_on', start).lte('delivery_on', end),
    [start, end],
  );
  return { tasks, absences, events, deliveries, end };
}
