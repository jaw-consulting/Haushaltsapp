import { describe, expect, it } from 'vitest';

import { goesToDebtor, moneyMessage, monthlyMessage, previousMonth } from '../../../../supabase/functions/notify/money';

describe('Mitteilungen rund ums Geld (spec 37)', () => {
  it('Forderung, Zahlung, Teilzahlung', () => {
    expect(moneyMessage('asked', 'Anna', 1245.5, 0, null)).toMatchObject({ title: '💸 Anna bittet dich um CHF 1’245.50', body: 'Für den Ausgleich in der Kasse' });
    expect(moneyMessage('asked', 'Anna', 20, 0, 'Kino').body).toBe('Für «Kino»');
    expect(moneyMessage('partial', 'Anna', 45, 30, null)).toMatchObject({ title: 'Anna hat CHF 30.00 erhalten', body: 'Danke! Offen bleiben CHF 15.00.' });
    expect([goesToDebtor('asked'), goesToDebtor('sent'), goesToDebtor('declined'), goesToDebtor('paid')]).toEqual([true, false, false, true]);
  });
  it('vorheriger Monat, auch über Neujahr und im Schaltjahr', () => {
    expect(previousMonth('2027-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(previousMonth('2028-03-01')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
  it('Bilanz nennt den eigenen Betrag nur ohne gemeinsame Kasse', () => {
    const nets = [{ member_id: 'a', net: 45 }, { member_id: 'b', net: -45 }];
    expect(monthlyMessage('2026-12-01', nets, 'a')).toMatchObject({ title: '🧾 Die Bilanz für Dezember ist da', body: 'Du bekommst noch CHF 45.00.' });
    expect(monthlyMessage('2026-12-01', nets, 'b').body).toBe('Von dir sind noch CHF 45.00 offen.');
    expect(monthlyMessage('2026-12-01', [{ member_id: 'a', net: 500 }, { member_id: 'b', net: -3 }], 'a').body).not.toContain('bekommst');
  });
});
