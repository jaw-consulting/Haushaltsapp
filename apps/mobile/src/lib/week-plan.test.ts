import { describe, expect, it } from 'vitest';

import { occurrencesInWeek, weekPlan, weekPlanHtml, type PlanTask } from './week-plan';

const MON = '2026-12-21';
const base: PlanTask = {
  id: 't', title: 'X', assignment: 'person', assignee_id: 'a', repeat_unit: 'none', repeat_every: 1,
  repeat_weekdays: null, season_months: null, due_on: MON, archived_at: null, module: 'chores',
};

describe('occurrencesInWeek', () => {
  it('täglich: jeden Tag ab Fälligkeit', () => {
    expect(occurrencesInWeek({ ...base, repeat_unit: 'day', due_on: '2026-12-23' }, MON, MON)).toEqual([
      '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27',
    ]);
  });
  it('wöchentlich an Mo und Do', () => {
    expect(occurrencesInWeek({ ...base, repeat_unit: 'week', repeat_weekdays: [1, 4] }, MON, MON)).toEqual(['2026-12-21', '2026-12-24']);
  });
  it('überfällig erscheint heute', () => {
    expect(occurrencesInWeek({ ...base, due_on: '2026-12-10' }, MON, '2026-12-23')).toEqual(['2026-12-23']);
  });
  it('nächste Woche: nicht drin, ausser Saison passt nicht', () => {
    expect(occurrencesInWeek({ ...base, due_on: '2026-12-29' }, MON, MON)).toEqual([]);
    expect(occurrencesInWeek({ ...base, season_months: [6] }, MON, MON)).toEqual([]);
  });
});

describe('weekPlan', () => {
  it('ordnet Personen, Alle und Abwesenheiten zu', () => {
    const days = weekPlan(
      [{ ...base, title: 'Abfall' }, { ...base, id: 'u', title: 'Znacht', assignment: 'all', assignee_id: null }],
      [{ id: 'a', display_name: 'Anna' }, { id: 'b', display_name: 'Ben' }],
      [{ member_id: 'b', starts_on: '2026-12-20', ends_on: '2026-12-22' }],
      MON,
      MON,
    );
    expect(days[0].items).toEqual([{ title: 'Znacht', who: 'Alle' }, { title: 'Abfall', who: 'Anna' }]);
    expect(days[0].away).toEqual(['Ben']);
    expect(days[2].away).toEqual([]);
    const html = weekPlanHtml('Familie <Test>', days);
    expect(html).toContain('Familie &lt;Test&gt;');
    expect(html).toContain('Weg: Ben');
  });

  it('R13 E50: erledigtes Einmaliges (Danke) steht nicht im Plan', () => {
    const t = { id: 'x', title: 'Einen Gefallen', assignment: 'person', assignee_id: 'a', repeat_unit: 'none', repeat_every: 1, repeat_weekdays: null, season_months: null, due_on: '2026-12-24', archived_at: null, module: 'chores', done_at: '2026-12-24T10:00:00Z' } as unknown as Parameters<typeof occurrencesInWeek>[0];
    expect(occurrencesInWeek(t, '2026-12-21', '2026-12-21')).toEqual([]);
    expect(occurrencesInWeek({ ...t, done_at: null }, '2026-12-21', '2026-12-21')).toEqual(['2026-12-24']);
  });

  it('R13 E52: der Reihe nach wechselt die Person von Tag zu Tag', () => {
    const t = { id: 'r', title: 'Geschirrspüler', assignment: 'rotate', assignee_id: 'b', rotation_ids: ['a', 'b', 'c'], stand_in_for: null, repeat_unit: 'day', repeat_every: 1, repeat_weekdays: null, season_months: null, due_on: '2026-12-21', archived_at: null, module: 'chores' } as unknown as PlanTask;
    const members = [{ id: 'a', display_name: 'Elif' }, { id: 'b', display_name: 'Dario' }, { id: 'c', display_name: 'Noé' }];
    const days = weekPlan([t], members, [], '2026-12-21', '2026-12-21');
    expect(days.map((d) => d.items[0]?.who)).toEqual(['Dario', 'Noé', 'Elif', 'Dario', 'Noé', 'Elif', 'Dario']);
  });
});

