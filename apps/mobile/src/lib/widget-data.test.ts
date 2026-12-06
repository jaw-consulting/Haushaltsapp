import { describe, expect, it } from 'vitest';

import type { Member, Task } from './supabase';
import { widgetProps } from './widget-data';

const t = (id: string, assignee: string | null, due: string, over: Partial<Task> = {}) =>
  ({ id, title: id, assignee_id: assignee, due_on: due, done_at: null, archived_at: null, category: 'kitchen', ...over }) as Task;
const members = [
  { id: 'a', display_name: 'Anna' },
  { id: 'b', display_name: 'Ben' },
] as Member[];

describe('Widget Heute', () => {
  it('meine zuerst, höchstens 4, nur fällige', () => {
    const p = widgetProps(
      [
        t('x', 'b', '2026-12-04'),
        t('y', 'a', '2026-12-05'),
        t('z', 'a', '2026-12-09'),
        t('w', null, '2026-12-05'),
        t('v', 'b', '2026-12-05'),
        t('u', 'b', '2026-12-05'),
      ],
      members,
      'a',
      '2026-12-05',
    );
    expect(p.open).toBe(5);
    expect(p.headline).toBe('5 Ämtli heute');
    expect(p.items.map((i) => [i.title, i.who])).toEqual([
      ['y', 'Ich'],
      ['x', 'Ben'],
      ['w', 'Offen'],
      ['v', 'Ben'],
    ]);
    expect(p.items[0].icon).toBe('🍳');
  });
  it('alles erledigt', () => {
    expect(widgetProps([t('x', 'a', '2026-12-05', { done_at: 'x' })], members, 'a', '2026-12-05')).toEqual({
      headline: 'Alles erledigt',
      open: 0,
      items: [],
    });
  });
});
