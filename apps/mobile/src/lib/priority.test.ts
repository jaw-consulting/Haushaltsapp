import { describe, expect, it } from 'vitest';
import { LIBRARY } from './library';
import { priorityOf, suggestPriority } from './priority';

describe('Priorität (spec 24)', () => {
  it('eigene Wahl geht vor', () => {
    expect(priorityOf({ category: 'waste', repeat_unit: 'week', repeat_every: 1, priority: 3 })).toBe(3);
    expect(priorityOf({ category: 'cleaning', repeat_unit: 'year', repeat_every: 1, priority: 1 })).toBe(1);
  });
  it('schlägt ohne Wahl aus Kategorie und Häufigkeit vor', () => {
    expect(priorityOf({ category: 'waste', repeat_unit: 'week', repeat_every: 1, priority: null })).toBe(1);
    expect(priorityOf({ category: 'cleaning', repeat_unit: 'week', repeat_every: 1 })).toBe(2);
    expect(suggestPriority({ category: 'cleaning', repeat_unit: 'month', repeat_every: 3 })).toBe(3);
    expect(suggestPriority({ category: 'heating', repeat_unit: 'year', repeat_every: 1 })).toBe(2);
  });
  it('macht nur eine Minderheit der Vorlagen wichtig', () => {
    const important = LIBRARY.filter((t) => suggestPriority(t) === 1).length;
    expect(important / LIBRARY.length).toBeLessThan(0.35);
  });
});
