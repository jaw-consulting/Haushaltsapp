import { describe, expect, it } from 'vitest';

import { planReminders } from './local-plan';
import { REMINDER_DEFAULT, shiftTime } from './reminder-times';
import type { ReminderContext, ReminderTask } from './reminders';

const me = { id: 'm', household_id: 'h', display_name: 'Mami', share_weight: 1 };
const task: ReminderTask = { id: 't', title: 'Abfall', household_id: 'h', due_on: '2026-12-29', priority: 1, category: 'waste', repeat_unit: 'week', repeat_every: 1, assignment: 'person', assignee_id: 'm', rotation_ids: [] };
const ctx: Omit<ReminderContext, 'tone'> = { me: [me], members: [me], tasks: [task], items: [], absences: [], importantDone: 0, lang: 'de' };

describe('Erinnerungen auf dem Handy planen (spec 36)', () => {
  it('nur was noch kommt, höchstens drei Tage', () => {
    const p = planReminders(new Date(2026, 11, 29, 12, 0), { ...REMINDER_DEFAULT, midday_push: true }, ctx);
    expect(p.map((x) => x.id)).toEqual(['midday:2026-12-29', 'evening:2026-12-29', 'morning:2026-12-30', 'midday:2026-12-30', 'evening:2026-12-30', 'morning:2026-12-31', 'midday:2026-12-31', 'evening:2026-12-31']);
    expect(p[0].at).toEqual(new Date(2026, 11, 29, 12, 15));
    expect(p[0].url).toBe('/task/t');
  });
  it('Ausgeschaltetes bleibt still, Lob nur für heute', () => {
    const off = { ...REMINDER_DEFAULT, daily_push: false, midday_push: false, evening_push: false };
    expect(planReminders(new Date(2026, 11, 29, 6, 0), off, ctx)).toEqual([]);
    const done = planReminders(new Date(2026, 11, 29, 14, 0), REMINDER_DEFAULT, { ...ctx, tasks: [], importantDone: 2 });
    expect(done.map((x) => x.id)).toEqual(['evening:2026-12-29']);
  });
  it('Zeiten bleiben im Abschnitt, nie nachts', () => {
    expect(shiftTime('evening', '20:45:00', 30)).toBe('21:00:00');
    expect(shiftTime('morning', '05:10:00', -30)).toBe('05:00:00');
    expect(shiftTime('midday', '12:15:00', 30)).toBe('12:45:00');
  });
});

describe('Standard (Runde 23 E69)', () => {
  it('Lieb und höchstens zwei am Tag', () => {
    expect(REMINDER_DEFAULT.reminder_tone).toBe('kind');
    const p = planReminders(new Date(2026, 11, 29, 6, 0), REMINDER_DEFAULT, ctx);
    const today = p.filter((x) => x.id.endsWith('2026-12-29')).map((x) => x.id);
    expect(today).toEqual(['morning:2026-12-29', 'evening:2026-12-29']);
  });
});
