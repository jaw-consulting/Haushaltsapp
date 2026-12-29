import { describe, expect, it } from 'vitest';

import { favorHint, favorsDoneForMe, groupTodos, openRequests, splitTodos, todoCount, type Todo } from './todos';

const NOW = new Date('2026-12-23T12:00:00Z');
const t = (id: string, o: Partial<Todo> = {}): Todo => ({
  id, member_id: 'me', title: id, done_at: null, done_by: null, favor_to: null, favor_status: null, created_at: '2026-12-20T10:00:00Z', ...o,
});
const rows = [
  t('alt'),
  t('neu', { created_at: '2026-12-22T10:00:00Z' }),
  t('gefragt', { favor_to: 'ben', favor_status: 'asked' }),
  t('zugesagt', { favor_to: 'ben', favor_status: 'accepted' }),
  t('bitte', { member_id: 'ben', favor_to: 'me', favor_status: 'asked' }),
  t('gefallen', { member_id: 'ben', favor_to: 'me', favor_status: 'accepted' }),
  t('von-ben', { favor_to: 'ben', favor_status: 'accepted', done_at: '2026-12-22T10:00:00Z', done_by: 'ben' }),
  t('von-ben-alt', { favor_to: 'ben', favor_status: 'accepted', done_at: '2026-12-01T10:00:00Z', done_by: 'ben' }),
  t('selbst', { done_at: '2026-12-02T10:00:00Z', done_by: 'me' }),
  t('fuer-ben-alt', { member_id: 'ben', favor_to: 'me', favor_status: 'accepted', done_at: '2026-12-01T10:00:00Z', done_by: 'me' }),
];
const ids = (x: Todo[]) => x.map((r) => r.id);

describe('To-do-Liste (spec 26)', () => {
  it('ordnet Bitten, Offenes und Erledigtes', () => {
    const g = groupTodos(rows, 'me', NOW);
    expect(ids(g.requests)).toEqual(['bitte']);
    expect(ids(g.open)).toEqual(['neu', 'alt', 'gefragt', 'zugesagt', 'gefallen']);
    expect(ids(g.doneForMe)).toEqual(['von-ben']);
    expect(ids(g.done)).toEqual(['selbst', 'von-ben-alt']);
  });
  it('zählt nur, was bei mir liegt', () => {
    expect(todoCount(rows, 'me')).toBe(5); // alt, neu, gefragt, bitte, gefallen
    expect(todoCount(rows, null)).toBe(0);
    expect(ids(openRequests(rows, 'ben'))).toEqual(['gefragt']);
  });
  it('macht aus jeder Zeile ein To-do und lässt Kommas stehen', () => {
    expect(splitTodos('Milch, Brot holen')).toEqual(['Milch, Brot holen']);
    expect(splitTodos('- Zahnarzt\n\n• Velo pumpen\n[ ] Brief')).toEqual(['Zahnarzt', 'Velo pumpen', 'Brief']);
    expect(splitTodos('x'.repeat(300))[0]).toHaveLength(200);
  });
  it('sagt, wer gefragt ist', () => {
    const name = (id: string | null) => (id === 'ben' ? 'Ben' : 'Ich');
    expect(favorHint(rows[0], name, 'me')).toBeNull();
    expect(favorHint(rows[2], name, 'me')).toBe('Ben ist gefragt');
    expect(favorHint(rows[5], name, 'me')).toBe('Gefallen für Ben');
    expect(favorHint(t('x', { favor_status: 'accepted' }), name, 'me')).toBeNull(); // Person ausgetreten
  });
});

describe('favorsDoneForMe (R13 E47)', () => {
  const base = { title: 'Paket abholen', favor_status: 'accepted', created_at: '2026-12-24T08:00:00Z' } as const;
  const rows = [
    { ...base, id: 'a', member_id: 'me', done_by: 'elif', favor_to: 'elif', done_at: '2026-12-24T10:00:00Z' },
    { ...base, id: 'b', member_id: 'me', done_by: 'me', favor_to: null, done_at: '2026-12-24T11:00:00Z' },
    { ...base, id: 'c', member_id: 'elif', done_by: 'me', favor_to: 'me', done_at: '2026-12-24T12:00:00Z' },
  ] as unknown as Todo[];
  it('zeigt nur Gefallen, die andere für mich erledigt haben', () => {
    expect(favorsDoneForMe(rows, 'me', null).map((t) => t.id)).toEqual(['a']);
  });
  it('verschwindet, sobald gesehen', () => {
    expect(favorsDoneForMe(rows, 'me', '2026-12-24T10:00:00Z')).toEqual([]);
  });
});

describe('spec 29 To-do mit Datum', () => {
  // Mittwoch, 23.12.2026, 10 Uhr
  const now = new Date('2026-12-23T10:00:00');
  it('Schnellwahl Datum', async () => {
    const { dueFromChoice, choiceOfDue } = await import('./todos');
    expect(dueFromChoice('today', now)).toBe('2026-12-23');
    expect(dueFromChoice('tomorrow', now)).toBe('2026-12-24');
    expect(dueFromChoice('weekend', now)).toBe('2026-12-26');
    expect(dueFromChoice('nextweek', now)).toBe('2026-12-28');
    expect(dueFromChoice('weekend', new Date('2026-12-26T10:00:00'))).toBe('2026-12-27');
    expect(dueFromChoice('nextweek', new Date('2026-12-28T10:00:00'))).toBe('2027-01-04');
    expect(choiceOfDue('2026-12-26', now)).toBe('weekend');
    expect(choiceOfDue(null, now)).toBe('none');
    expect(choiceOfDue('2027-02-01', now)).toBeNull();
  });
  it('Erinnerung morgens oder am Vorabend', async () => {
    const { remindFromChoice, choiceOfRemind } = await import('./todos');
    expect(remindFromChoice(null, 'morning')).toBeNull();
    expect(remindFromChoice('2026-12-24', 'morning')).toBe(new Date('2026-12-24T08:00:00').toISOString());
    expect(remindFromChoice('2026-12-24', 'evening')).toBe(new Date('2026-12-23T19:00:00').toISOString());
    expect(choiceOfRemind('2026-12-24', new Date('2026-12-23T19:00:00').toISOString())).toBe('evening');
    expect(choiceOfRemind('2026-12-24', null)).toBe('none');
  });
  it('R15 E58: abends um 23 Uhr keine vergangenen Zeiten, dafür «In 1 Stunde»', async () => {
    const { remindChoices, remindFromChoice, movedRemind, remindText } = await import('./todos');
    const late = new Date('2026-12-24T23:02:00');
    expect(remindChoices('2026-12-24', late)).toEqual(['none', 'soon']);
    expect(remindFromChoice('2026-12-24', 'soon', late)).toBe(new Date('2026-12-25T00:05:00').toISOString());
    // morgen fällig: Vorabend ist vorbei, 8 Uhr kommt noch
    expect(remindChoices('2026-12-25', late)).toEqual(['none', 'morning', 'soon']);
    // nächste Woche: beide Zeiten, kein «In 1 Stunde»
    expect(remindChoices('2026-12-30', late)).toEqual(['none', 'evening', 'morning']);
    // Datum auf heute verschoben: aus «8 Uhr» wird «In 1 Stunde» statt einer Zeit in der Vergangenheit
    expect(movedRemind('2026-12-24', 'morning', late)).toBe(new Date('2026-12-25T00:05:00').toISOString());
    expect(movedRemind('2026-12-25', 'morning', late)).toBe(new Date('2026-12-25T08:00:00').toISOString());
    expect(remindText(new Date('2026-12-25T00:05:00').toISOString(), late)).toBe('Erinnerung um 00:05');
    expect(remindText(new Date('2026-12-24T22:00:00').toISOString(), late)).toBe('Erinnerung um 22:00 ist vorbei');
  });
  it('Datum-Text und Reihenfolge', async () => {
    const { dueLabel, groupTodos } = await import('./todos');
    expect(dueLabel('2026-12-22', now)).toEqual({ text: 'Wartet seit gestern', late: true });
    expect(dueLabel('2026-12-23', now)?.text).toBe('Heute');
    expect(dueLabel('2026-12-24', now)?.text).toBe('Morgen');
    expect(dueLabel('2026-12-28', now)?.text).toMatch(/^Mo 28\.12\.2026/);
    const t = (id: string, due: string | null, created: string) =>
      ({ id, member_id: 'm', title: id, done_at: null, done_by: null, favor_to: null, favor_status: null, created_at: created, due_on: due });
    const { open } = groupTodos([t('a', null, '2026-12-23'), t('b', '2026-12-30', '2026-12-01'), t('c', '2026-12-24', '2026-12-02'), t('d', null, '2026-12-22')], 'm', now);
    expect(open.map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('R13 E49 Danke pro Gefallen', () => {
  it('zweiter Gefallen am selben Tag bekommt einen eigenen Titel, ohne privaten Text', async () => {
    const { favorThanksTitle } = await import('./todos');
    const names: [string, string, string] = ['Einen Gefallen', 'Noch einen Gefallen', 'Gefallen Nr. {0}'];
    expect(favorThanksTitle(names, [])).toBe('Einen Gefallen');
    expect(favorThanksTitle(names, ['einen gefallen'])).toBe('Noch einen Gefallen');
    expect(favorThanksTitle(names, ['Einen Gefallen', 'Noch einen Gefallen'])).toBe('Gefallen Nr. 3');
  });
});
