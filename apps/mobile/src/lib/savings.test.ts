import { describe, expect, it } from 'vitest';

import { celebrationText, recentMilestones } from './savings';

describe('Sparziele', () => {
  it('Feiertexte', () => {
    expect(celebrationText(50, 'Velo')).toBe('50 % von «Velo» geschafft! 🎉');
    expect(celebrationText(100, 'Velo')).toBe('Geschafft! «Velo» ist erreicht. 🎉');
  });
  it('zeigt nur frische Meilensteine, höchster zuerst', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    const list = [
      { percent: 25, reached_at: '2026-11-01T00:00:00Z' },
      { percent: 50, reached_at: '2026-12-04T00:00:00Z' },
      { percent: 75, reached_at: '2026-12-05T10:00:00Z' },
    ];
    expect(recentMilestones(list, now).map((m) => m.percent)).toEqual([75, 50]);
  });
});
