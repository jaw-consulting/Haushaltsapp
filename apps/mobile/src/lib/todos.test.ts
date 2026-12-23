import { describe, expect, it } from 'vitest';

import { favorHint, groupTodos, openRequests, splitTodos, todoCount, type Todo } from './todos';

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
