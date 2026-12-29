import { describe, expect, it, vi } from 'vitest';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

import { shoppingWidget, todoWidget } from './home-widgets';
import type { Todo } from './todos';

const NOW = new Date(2026, 11, 27, 9, 5);
const todo = (id: string, over: Partial<Todo> = {}): Todo => ({
  id,
  member_id: 'a',
  title: id,
  done_at: null,
  done_by: null,
  favor_to: null,
  favor_status: null,
  created_at: '2026-12-01T00:00:00Z',
  ...over,
});

describe('Widgets', () => {
  it('Einkauf: nur Offenes der Hauptliste, höchstens 12 Zeilen, aber die ganze Zahl', () => {
    const row = (title: string, over = {}) => ({ title, list_id: null, online: false, checked_at: null, ...over });
    const w = shoppingWidget([row('Milch\n2 l'), row('Schrauben', { list_id: 'bau' }), row('Kopfhörer', { online: true }), row('Brot', { checked_at: 'x' })], NOW);
    expect(w).toEqual({ items: ['Milch 2 l'], total: 1, stand: '27.12., 09:05' });
    const many = shoppingWidget(Array.from({ length: 20 }, (_, i) => row(`S${i}`)), NOW);
    expect([many.items.length, many.total]).toEqual([12, 20]);
  });

  it('To-do: was bei mir liegt, ohne Abgegebenes', () => {
    const rows = [
      todo('eigenes'),
      todo('abgegeben', { favor_to: 'b', favor_status: 'accepted' }),
      todo('gefragt', { favor_to: 'b', favor_status: 'asked' }),
      todo('für Ben', { member_id: 'b', favor_to: 'a', favor_status: 'accepted' }),
    ];
    expect(todoWidget(rows, 'a', false, NOW).items.sort()).toEqual(['eigenes', 'für Ben', 'gefragt']);
  });

  it('To-do: auf dem Familientablet steht nie etwas Privates', () => {
    const w = todoWidget([todo('Geschenk für Ben')], 'a', true, NOW);
    expect(JSON.stringify(w)).not.toContain('Geschenk');
    expect(w.message).toBeTruthy();
  });
});
