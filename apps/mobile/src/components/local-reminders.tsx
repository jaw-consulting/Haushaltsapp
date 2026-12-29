import { useEffect, useState } from 'react';

import { useLive } from '@/hooks/use-live';
import { planReminders } from '@/lib/local-plan';
import { setLocalReminders } from '@/lib/local-reminders';
import { priorityOf } from '@/lib/priority';
import { loadReminderSettings, onReminderSettings, reminderLang, type ReminderSettings } from '@/lib/reminder-settings';
import type { ReminderAbsence, ReminderItem } from '@/lib/reminders';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { TODO_COLUMNS, type Todo } from '@/lib/todos';
import { useHousehold } from '@/providers/household';
import { tr } from '@/i18n';

type Done = { completed_at: string; member_id: string | null; task: Pick<Task, 'priority' | 'category' | 'repeat_unit' | 'repeat_every'> | null };

/** spec 36: stellt die Erinnerungen auf dem Handy, sobald sich Ämtli, Einkauf oder Einstellungen ändern. Zeigt nichts an. */
export function LocalReminders({ userId }: { userId: string }) {
  const { members, me } = useHousehold();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void loadReminderSettings(userId).then((s) => alive && setSettings(s));
    load();
    const off = onReminderSettings(load);
    return () => {
      alive = false;
      off();
    };
  }, [userId]);

  const today = isoDate(new Date());
  const until = addDays(today, 3);
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.is('archived_at', null).is('done_at', null).lte('due_on', until), [until]);
  const items = useLive<ReminderItem>('shopping_items', 'title, household_id, online, claimed_by, created_at', (q) => q.is('checked_at', null).order('created_at'));
  const absences = useLive<ReminderAbsence>('absences', 'member_id, starts_on, ends_on', (q) => q.gte('ends_on', today), [today]);
  const done = useLive<Done>('completions', 'completed_at, member_id, task:tasks(priority, category, repeat_unit, repeat_every)', (q) => q.gte('completed_at', new Date(`${today}T00:00:00`).toISOString()), [today]);
  const todos = useLive<Todo>('todos', TODO_COLUMNS, (q) => q.is('done_at', null).not('remind_at', 'is', null));
  const loading = tasks.loading || items.loading || absences.loading || done.loading || todos.loading;

  useEffect(() => {
    if (!settings || !me || loading) return;
    const timer = setTimeout(() => {
      const now = new Date();
      const plan = planReminders(now, settings, {
        me: [me],
        members,
        tasks: tasks.rows,
        items: items.rows,
        absences: absences.rows,
        importantDone: done.rows.filter((d) => d.member_id === me.id && d.task && priorityOf(d.task) === 1).length,
        lang: reminderLang(),
      });
      for (const t of todos.rows) {
        const at = new Date(t.remind_at!);
        if (at > now && (t.member_id === me.id || t.favor_status === 'accepted')) plan.push({ id: `todo:${t.id}`, at, title: `⏰ ${tr('Erinnerung')}`, body: t.title, url: '/todo' });
      }
      setLocalReminders(plan);
    }, 800);
    return () => clearTimeout(timer);
  }, [settings, me, members, loading, tasks.rows, items.rows, absences.rows, done.rows, todos.rows]);
  return null;
}
