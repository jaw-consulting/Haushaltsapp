import { describe as group, expect, it } from 'vitest';

import type { Household, Member, Task } from '../supabase';
import { assignmentRow, buildContext, describe, newTaskRow, routeOf, taskPatch, type Source } from './plan';
import type { VoiceAction } from './types';

const member = (id: string, name: string, extra: Partial<Member> = {}) =>
  ({ id, household_id: 'h', user_id: `u-${id}`, display_name: name, role: 'member', share_weight: 1, created_at: '', ...extra }) as Member;
const task = (id: string, extra: Partial<Task> = {}) =>
  ({ id, title: id, assignment: 'open', assignee_id: null, rotation_ids: [], repeat_unit: 'none', repeat_every: 1, repeat_weekdays: null, due_on: null, stand_in_for: null, area_id: null, priority: null, ...extra }) as Task;

const anna = member('anna', 'Anna');
const ben = member('ben', 'Ben');
const lia = member('lia', 'Lia', { user_id: null, share_weight: 0 });
const src: Source = {
  household: { id: 'h', enabled_modules: ['chores', 'savings'] } as unknown as Household,
  members: [anna, ben, lia],
  me: ben,
  tasks: [task('Bad putzen', { assignment: 'person', assignee_id: 'lia', due_on: '2026-12-23' }), task('Fenster', { assignment: 'all', rotation_ids: ['anna', 'weg'] })],
  shopping: [{ id: 'x', title: 'Milch' }],
  todo: false,
  today: '2026-12-23',
  lang: 'de',
};

group('Kontext', () => {
  it('nutzt Schlüssel statt Ids', () => {
    const c = buildContext(src);
    expect(c.me).toBe('m2');
    expect(c.members[2]).toEqual({ key: 'm3', name: 'Lia', child: true });
    expect(c.tasks[0].who).toEqual(['m3']);
    expect(c.tasks[1].who).toEqual(['m1']);
    expect(c.finances).toBe(true);
    expect(JSON.stringify(c)).not.toContain('u-anna');
  });
});

group('Zuständigkeit wie im Formular', () => {
  it('offen, eine Person, gemeinsam, der Reihe nach', () => {
    expect(assignmentRow(src, [], false).assignment).toBe('open');
    expect(assignmentRow(src, ['m1'], false)).toEqual({ assignment: 'person', assignee_id: 'anna', rotation_ids: [] });
    expect(assignmentRow(src, ['m1', 'm2'], false)).toEqual({ assignment: 'all', assignee_id: null, rotation_ids: [] });
    expect(assignmentRow(src, ['m1', 'm3'], false).rotation_ids).toEqual(['anna', 'lia']);
    expect(assignmentRow(src, ['m2', 'm1'], true)).toEqual({ assignment: 'rotate', assignee_id: 'ben', rotation_ids: ['ben', 'anna'] });
  });
  it('allein im Haushalt gehört alles mir', () => {
    expect(assignmentRow({ ...src, members: [ben] }, [], false).assignee_id).toBe('ben');
  });
});

group('Ändern', () => {
  const base = { type: 'update_task', task: 't1', title: '', who: null, in_turn: false, due: null, repeat: null, priority: null } as const;
  it('ändert nur Gesagtes und kennt den alten Stand', () => {
    expect(taskPatch(src, { ...base, due: '2026-12-25' })).toEqual({ patch: { due_on: '2026-12-25' }, before: { due_on: '2026-12-23' } });
    const { patch, before } = taskPatch(src, { ...base, who: ['m1'] });
    expect(patch.assignee_id).toBe('anna');
    expect(before).toMatchObject({ assignment: 'person', assignee_id: 'lia', rotation_ids: [] });
  });
  it('neue Wochentage gelten ab heute', () => {
    const { patch } = taskPatch(src, { ...base, task: 't2', repeat: { unit: 'week', every: 1, weekdays: [2] } });
    expect(patch).toMatchObject({ repeat_unit: 'week', repeat_weekdays: [2], due_on: '2026-12-23' });
  });
});

it('Texte und Ziele', () => {
  const create: VoiceAction = { type: 'create_task', title: 'Abfall', who: ['m1', 'm2'], in_turn: true, repeat: { unit: 'week', every: 1, weekdays: [1] }, due: '2026-12-28', priority: 1, category: 'waste', effort: 's' };
  expect(newTaskRow(src, create)).toMatchObject({ household_id: 'h', assignment: 'rotate', due_on: '2026-12-28', repeat_weekdays: [1] });
  expect(describe(src, create).detail).toBe('Jede Woche (Mo) · Mo 28.12.2026 · Anna, Du (Der Reihe nach) · Prio 1');
  expect(routeOf({ type: 'expense', title: 'Coop & Co', amount: 42.5, category: 'groceries' })).toBe('/kasse/expense?title=Coop+%26+Co&category=groceries&amount=42.50');
});
