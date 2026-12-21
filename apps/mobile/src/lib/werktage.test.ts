import { describe, expect, it } from 'vitest';
import { firstDue, isoWeekday, LIBRARY } from './library';
import { inWeekList } from './today';

describe('Werktage (Nutzertest H3)', () => {
  const school = LIBRARY.find((t) => t.id === 'kinder-in-kita-schule-bringen')!;
  it('Schule nur Mo–Fr: am Samstag eingerichtet, erst am Montag fällig', () => {
    expect(isoWeekday('2026-12-19')).toBe(6);
    expect(firstDue(school, 0, '2026-12-19')).toBe('2026-12-21');
  });
  it('kein geplantes Ämtli auf Sonntag, Weihnachten oder Neujahr', () => {
    const weekly = { repeat_unit: 'week' as const, repeat_every: 1 };
    for (let i = 0; i < 30; i++) {
      const d = firstDue(weekly, i, '2026-12-19');
      expect(isoWeekday(d), d).not.toBe(7);
      expect(['12-25', '12-26', '01-01']).not.toContain(d.slice(5));
    }
  });
  it('tägliche Ämtli bleiben heute', () => {
    expect(firstDue({ repeat_unit: 'day', repeat_every: 1 }, 5, '2026-12-20')).toBe('2026-12-20');
  });
});

describe('Diese Woche (Nutzertest M8)', () => {
  it('tägliche Ämtli erscheinen nicht zusätzlich unter «Diese Woche»', () => {
    expect(inWeekList({ due_on: '2026-12-22', repeat_unit: 'day', repeat_every: 1 }, '2026-12-21')).toBe(false);
    expect(inWeekList({ due_on: '2026-12-22', repeat_unit: 'week', repeat_every: 1 }, '2026-12-21')).toBe(true);
    expect(inWeekList({ due_on: '2026-12-21', repeat_unit: 'week', repeat_every: 1 }, '2026-12-21')).toBe(false);
  });
});
