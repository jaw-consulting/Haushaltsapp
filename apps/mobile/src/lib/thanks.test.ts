import { describe, expect, it } from 'vitest';

import { thanksLine, thanksSince, type ThanksRow } from './thanks';
import { xpByMember } from './xp';

const members = [
  { id: 'p', display_name: 'Papi' },
  { id: 'm', display_name: 'Mami' },
  { id: 'k', display_name: 'Lia' },
];
const row = (x: Partial<ThanksRow>): ThanksRow => ({
  id: 'x',
  completion_id: null,
  member_id: 'p',
  to_member_id: 'm',
  kind: 'thanks',
  title: 'Bett gemacht',
  note: null,
  recipient_xp: 0,
  giver_xp: 5,
  rejected_at: null,
  created_at: '2026-12-06T08:00:00Z',
  ...x,
});

describe('Danke', () => {
  it('Zeilen für die Danke-Wand', () => {
    expect(thanksLine(row({}), members, 'k')).toBe('Papi dankt Mami: Bett gemacht');
    expect(thanksLine(row({}), members, 'm')).toBe('Papi dankt dir: Bett gemacht');
    expect(thanksLine(row({}), members, 'p')).toBe('Du dankst Mami: Bett gemacht');
    expect(thanksLine(row({ kind: 'heart', member_id: 'k' }), members, 'p')).toBe('Lia schickt Mami ein Herz');
    expect(thanksLine(row({ kind: 'star', to_member_id: 'k', title: 'Zimmer' }), members, 'm')).toBe(
      'Papi schenkt Lia einen Stern: Zimmer',
    );
  });
  it('XP für Empfänger und Dankende', () => {
    const xp = xpByMember([], [], [row({ recipient_xp: 5 }), row({ giver_xp: 0, recipient_xp: 5, member_id: 'k', kind: 'heart' })]);
    expect(xp.get('m')).toBe(10);
    expect(xp.get('p')).toBe(5);
    expect(xp.get('k') ?? 0).toBe(0);
  });
  it('Woche ohne zurückgegebene', () => {
    expect(thanksSince([row({}), row({ rejected_at: 'x' }), row({ created_at: '2026-11-01T00:00:00Z' })], '2026-12-01').length).toBe(1);
  });
});
