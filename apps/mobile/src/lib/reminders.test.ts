import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { suggestPriority } from './priority';
import { isImportant, reminderFor, reminderTexts, remindsAnyOf, type ReminderContext, type ReminderItem, type ReminderLang, type ReminderMember, type ReminderTask, type Slot, type Tone } from './reminders';
import { CATEGORIES } from './tasks';

const TUE = '2026-12-29';
const SAT = '2027-01-02';
const SUN = '2027-01-03';
const papi: ReminderMember = { id: 'p', household_id: 'h', display_name: 'Papi', share_weight: 1 };
const mami: ReminderMember = { id: 'm', household_id: 'h', display_name: 'Mami', share_weight: 1 };
const jaden: ReminderMember = { id: 'j', household_id: 'h', display_name: 'Jaden', share_weight: 0 };
const task = (x: Partial<ReminderTask> = {}): ReminderTask => ({
  id: 't1', title: 'Abfall', household_id: 'h', due_on: TUE, priority: 1, category: 'other', repeat_unit: 'week', repeat_every: 1,
  assignment: 'person', assignee_id: 'm', rotation_ids: [], created_by: 'p', ...x,
});
const item = (title: string, x: Partial<ReminderItem> = {}): ReminderItem => ({ title, household_id: 'h', online: false, claimed_by: null, created_at: `${TUE}T08:00:00Z`, ...x });
const ctx = (x: Partial<ReminderContext> = {}): ReminderContext => ({
  me: [mami], members: [papi, mami, jaden], tasks: [], items: [], absences: [], importantDone: 0, lang: 'de', tone: 'cheeky', ...x,
});
const text = (slot: Slot, date: string, c: ReminderContext) => {
  const r = reminderFor(slot, date, c);
  return r ? `${r.title} ${r.body}` : null;
};
const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${TUE}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

describe('Erinnerungen (spec 36)', () => {
  it('Kopie in der Edge Function ist gleich', () => {
    expect(readFileSync('../../supabase/functions/notify/reminders.ts', 'utf8')).toBe(readFileSync('src/lib/reminders.ts', 'utf8'));
  });
  it('wichtig heisst dasselbe wie in der App', () => {
    for (const c of CATEGORIES)
      for (const [repeat_unit, repeat_every] of [['none', 1], ['day', 1], ['week', 2], ['month', 1], ['month', 3], ['year', 1]] as const)
        expect(isImportant({ category: c.key, repeat_unit, repeat_every, priority: null })).toBe(suggestPriority({ category: c.key, repeat_unit, repeat_every }) === 1);
  });

  it('Prio 1 meldet sich am Morgen, Mittag und Abend, bis es erledigt ist', () => {
    for (const s of ['morning', 'midday', 'evening'] as const) {
      const r = reminderFor(s, TUE, ctx({ tasks: [task()] }));
      expect(`${r?.title} ${r?.body}`).toContain('«Abfall»');
      expect(r?.data.url).toBe('/task/t1');
      expect(reminderFor(s, TUE, ctx())).toBeNull();
    }
  });
  it('Normales nur am Morgen', () => {
    const c = ctx({ tasks: [task({ priority: 2 })] });
    expect(text('morning', TUE, c)).toContain('«Abfall»');
    expect(reminderFor('midday', TUE, c)).toBeNull();
    expect(reminderFor('evening', TUE, c)).toBeNull();
  });
  it('«nur ein Ämtli» sagt es nie, wenn mehrere offen sind', () => {
    for (const d of days(12)) for (const slot of ['morning', 'evening'] as const) {
      const t = text(slot, d, ctx({ tasks: [task({ due_on: d }), task({ due_on: d, id: 't2' })] }))!;
      expect(t).toContain('Dazu noch 1 weiteres.');
      expect(t).not.toMatch(/Nur ein Ämtli|Nur noch/);
    }
  });
  it('fremde Ämtli stören nicht, gemeinsame und offene wichtige schon', () => {
    expect(reminderFor('midday', TUE, ctx({ tasks: [task({ assignee_id: 'p' })] }))).toBeNull();
    expect(reminderFor('midday', TUE, ctx({ tasks: [task({ assignment: 'all', assignee_id: null })] }))).not.toBeNull();
    expect(reminderFor('midday', TUE, ctx({ tasks: [task({ assignment: 'open', assignee_id: null })] }))).not.toBeNull();
    expect(reminderFor('morning', TUE, ctx({ tasks: [task({ assignment: 'open', assignee_id: null, priority: 3 })] }))).toBeNull();
  });
  it('nach drei Tagen wird verhandelt statt gedrängt, nach einer Woche ist Ruhe', () => {
    const c = (due_on: string) => ctx({ tasks: [task({ due_on })] });
    expect(text('morning', TUE, c('2026-12-26'))).toMatch(/abgeben|gib es ab/);
    expect(reminderFor('evening', TUE, c('2026-12-26'))).toBeNull();
    expect(reminderFor('morning', TUE, c('2026-12-20'))).toBeNull();
  });
  it('in den Ferien ist Ruhe', () => {
    const c = ctx({ tasks: [task()], absences: [{ member_id: 'm', starts_on: '2026-12-28', ends_on: '2026-12-30' }] });
    expect(reminderFor('morning', TUE, c)).toBeNull();
    expect(reminderFor('morning', '2026-12-31', c)).not.toBeNull();
  });

  it('Jamals Beispiel kommt im Ton «Klartext» vor', () => {
    const all = days(5).map((d) => text('morning', d, ctx({ tone: 'straight', tasks: [task({ due_on: d })] })));
    expect(all).toContain('Vergiss heute bitte nicht: «Abfall» Sonst wird Papi enttäuscht sein.');
  });
  it('jeden Tag ein anderer Spruch', () => {
    const all = days(5).map((d) => reminderFor('morning', d, ctx({ tasks: [task({ due_on: d })] }))!.title);
    expect(new Set(all).size).toBe(5);
  });
  it('Kinder bekommen nie ein schlechtes Gewissen', () => {
    const guilt = Object.values(reminderTexts('de')).flatMap((p) => Object.values(p).flat()).filter((x) => x.startsWith('!')).map((x) => x.slice(1).split('|')[1].replace(/\{t\}/g, '«Abfall»').replace(/\{n\}/g, 'Papi'));
    const kid = { ...jaden, share_weight: 1, age_band: '12+' };
    for (const me of [jaden, kid])
      for (const tone of ['kind', 'cheeky', 'straight'] as const)
        for (const d of days(12))
          for (const s of ['morning', 'midday', 'evening'] as const) {
            const r = reminderFor(s, d, ctx({ me: [me], members: [papi, mami, me], tone, tasks: [task({ assignee_id: 'j', due_on: d })] }))!;
            expect(r.body).not.toMatch(/enttäuscht/);
            expect(guilt).not.toContain(r.body);
          }
  });
  it('allein im Haushalt: keine Namen, keine anderen Leute', () => {
    const c = ctx({ members: [mami, jaden], tasks: [task({ assignment: 'open', assignee_id: null })] });
    for (const d of days(12)) for (const tone of ['kind', 'cheeky', 'straight'] as const) {
      const t = text('morning', d, { ...c, tone, tasks: [task({ due_on: d, assignee_id: 'm' })] })!;
      expect(t).not.toMatch(/Papi|Jaden|undefined|null|\{/);
    }
  });

  it('Einkauf: unter der Woche am Abend, samstags am Morgen, sonntags nie', () => {
    const c = ctx({ items: ['Milch', 'Windeln', 'Brot', 'Eier', 'Käse'].map((t) => item(t)) });
    const r = reminderFor('evening', TUE, c)!;
    expect(r.body).toContain('Milch, Windeln, Brot und 2 mehr');
    expect(r.data.url).toBe('/shopping');
    expect(reminderFor('morning', TUE, c)).toBeNull();
    expect(text('morning', SAT, c)).toContain('Milch');
    expect(reminderFor('evening', SAT, c)).toBeNull();
    expect(reminderFor('morning', SUN, c)).toBeNull();
    expect(reminderFor('evening', SUN, c)).toBeNull();
  });
  it('Einkauf: Versprochenes immer, was andere holen oder online ist nie, Altes und Weniges nicht', () => {
    const old = { created_at: '2026-12-20T08:00:00Z' };
    expect(text('evening', TUE, ctx({ items: [item('Milch', { ...old, claimed_by: 'm' })] }))).toContain('Milch');
    expect(reminderFor('evening', TUE, ctx({ items: [item('Milch', { claimed_by: 'p' }), item('Kabel', { online: true })] }))).toBeNull();
    expect(reminderFor('evening', TUE, ctx({ items: [item('Milch', old)] }))).toBeNull();
    expect(text('evening', TUE, ctx({ tasks: [task()], items: [item('Milch')] }))).toMatch(/«Abfall».*🛒 Einkauf: Milch\./);
  });
  it('Lob am Abend, wenn alles Wichtige erledigt ist', () => {
    expect(text('evening', TUE, ctx({ importantDone: 1 }))).toMatch(/wichtige/i);
    expect(text('evening', TUE, ctx({ importantDone: 1, tasks: [task()] }))).toContain('«Abfall»');
  });

  it('alle Texte sind vollständig, in allen Sprachen und kurz genug', () => {
    for (const lang of ['de', 'fr', 'en'] as ReminderLang[])
      for (const [kind, pool] of Object.entries(reminderTexts(lang)))
        for (const tone of ['kind', 'cheeky', 'straight'] as Tone[]) {
          const list = pool[tone];
          // Es bleibt immer ein Text ohne Namen und ohne schlechtes Gewissen
          expect(list.some((x) => !/^[!+~]|\{n\}/.test(x)), `${lang} ${kind} ${tone}`).toBe(true);
          for (const x of list) {
            const parts = x.replace(/^[!+~]/, '').split('|');
            expect(parts.length, x).toBe(2);
            expect(parts[0].replace(/\{t\}/, '').length, x).toBeLessThanOrEqual(52);
            expect(x.length, x).toBeLessThanOrEqual(170);
            const need = kind === 'done' ? null : ['normal', 'shop', 'shopMine'].includes(kind) ? '{l}' : '{t}';
            if (need) expect(x, x).toContain(need);
            expect(x).not.toContain('ß');
          }
        }
  });
});

describe('remindsAnyOf (spec 35)', () => {
  const t = (assignment: string, assignee_id: string | null, rotation_ids: string[]) => ({ household_id: 'h', assignment, assignee_id, rotation_ids });
  it('gemeinsam: nur die gewählten Personen, ohne Liste alle Erwachsenen', () => {
    expect(remindsAnyOf(t('all', null, ['p', 'm']), [papi])).toBe(true);
    expect(remindsAnyOf(t('all', null, ['m', 'j']), [papi])).toBe(false);
    expect(remindsAnyOf(t('all', null, []), [papi])).toBe(true);
    expect(remindsAnyOf(t('all', null, []), [jaden])).toBe(false);
  });
  it('eine Person und fremde Haushalte', () => {
    expect(remindsAnyOf(t('person', 'p', []), [papi])).toBe(true);
    expect(remindsAnyOf(t('person', 'm', []), [papi])).toBe(false);
    expect(remindsAnyOf({ ...t('all', null, []), household_id: 'x' }, [papi])).toBe(false);
  });
});
