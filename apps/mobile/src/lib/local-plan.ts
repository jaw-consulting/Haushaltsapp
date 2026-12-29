import { reminderFor, type ReminderContext, type Slot } from './reminders';
import { minutesOf, SLOT_FIELDS, type ReminderSettings } from './reminder-times';
import { addDays, isoDate } from './tasks';

export type Planned = { id: string; at: Date; title: string; body: string; url: string };
/** So viele Tage im Voraus: länger wäre geraten, weil andere inzwischen etwas erledigen können. */
export const PLAN_DAYS = 3;

/** spec 36: Welche Erinnerungen stellt sich das Handy selbst? Gleiche Regeln und Texte wie auf dem Server. */
export function planReminders(now: Date, s: ReminderSettings, c: Omit<ReminderContext, 'tone'>): Planned[] {
  const out: Planned[] = [];
  const today = isoDate(now);
  for (let d = 0; d < PLAN_DAYS; d++) {
    const date = addDays(today, d);
    for (const slot of ['morning', 'midday', 'evening'] as Slot[]) {
      const { on, at } = SLOT_FIELDS[slot];
      if (!s[on]) continue;
      const min = minutesOf(s[at]);
      const [y, m, day] = date.split('-').map(Number);
      const when = new Date(y, m - 1, day, Math.floor(min / 60), min % 60);
      if (when <= now) continue;
      const r = reminderFor(slot, date, { ...c, tone: s.reminder_tone, items: s.shopping_push ? c.items : [], importantDone: d === 0 ? c.importantDone : 0 });
      if (r) out.push({ id: `${slot}:${date}`, at: when, title: r.title, body: r.body, url: r.data.url });
    }
  }
  return out;
}
