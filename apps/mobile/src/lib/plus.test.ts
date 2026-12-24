import { describe, expect, it } from 'vitest';

import { isPlusError, plusState } from './plus';

describe('Haushalt Plus', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  it('Testphase mit verbleibenden Tagen', () => {
    expect(plusState('2027-01-03T12:00:00Z', 'trial', now)).toEqual({ active: true, trial: true, daysLeft: 29 });
  });
  it('abgelaufen', () => {
    expect(plusState('2026-12-01T00:00:00Z', 'trial', now)).toEqual({ active: false, trial: true, daysLeft: 0 });
    expect(plusState(null, null, now).active).toBe(false);
  });
  it('erkennt Plus-Fehler aus der Datenbank', () => {
    expect(isPlusError({ message: 'Dafür braucht ihr Haushalt Plus.', hint: 'plus_required' })).toBe(true);
    expect(isPlusError({ message: 'anderes' })).toBe(false);
  });
  it('Ultra schliesst Plus ein', () => {
    const now = new Date('2027-08-01T00:00:00Z');
    expect(plusState('2027-06-30T00:00:00Z', 'trial', now).active).toBe(false);
    expect(plusState('2027-06-30T00:00:00Z', 'trial', now, '2027-08-31T00:00:00Z')).toEqual({ active: true, trial: false, daysLeft: 30 });
  });
});
