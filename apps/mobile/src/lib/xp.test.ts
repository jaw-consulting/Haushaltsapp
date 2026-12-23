import { describe, expect, it } from 'vitest';

import { levelFor, levelStart, levelUp, xpByMember, xpPartsByMember, XP_PER_POINT } from './xp';

describe('XP und Levels (Auftrag 17)', () => {
  it('Schwellen: Level n braucht n × 100 mehr', () => {
    expect([1, 2, 3, 4, 5].map(levelStart)).toEqual([0, 100, 300, 600, 1000]);
    expect(levelFor(0)).toMatchObject({ level: 1, name: 'Frischling', into: 0, need: 100 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toMatchObject({ level: 2, name: 'Helfende Hand', into: 0, need: 200 });
    expect(levelFor(450)).toMatchObject({ level: 3, into: 150, need: 300 });
    expect(levelFor(100000).name).toBe('Haushaltslegende');
  });
  it('rechnet Erledigtes und Projektarbeit', () => {
    const m = xpByMember(
      [
        { member_id: 'a', points: 1 },
        { member_id: 'a', points: 3 },
        { member_id: 'b', points: 2 },
        { member_id: null, points: 2 },
      ],
      [{ member_id: 'b', minutes: 90 }],
    );
    expect(m.get('a')).toBe(40);
    expect(m.get('b')).toBe(20 + 45);
  });
  it('erkennt Aufstieg', () => {
    expect(levelUp(null, 3)).toBe(false);
    expect(levelUp(2, 3)).toBe(true);
    expect(levelUp(3, 3)).toBe(false);
  });
  it('R2 E22: zeigt, wofür es XP gab', () => {
    const p = xpPartsByMember([{ member_id: 'a', points: 2 }], [], [{ member_id: 'b', to_member_id: 'a', recipient_xp: 3, giver_xp: 5 }]);
    expect(p.get('a')).toEqual({ chores: 2 * XP_PER_POINT, work: 0, thanks: 3 });
    expect(p.get('b')).toEqual({ chores: 0, work: 0, thanks: 5 });
  });
});
