import { describe, expect, it } from 'vitest';

import { shareFooter, wrapSeason, wrapShareText, wrapUp, wrapYear } from './wrapped';

const tasks = [
  { id: 'abfall', title: 'Abfall rausbringen', category: 'waste' },
  { id: 'bad', title: 'Bad putzen', category: 'cleaning' },
];
const c = (member_id: string, task_id: string, completed_at: string, together_of: string | null = null) => ({ member_id, task_id, completed_at, together_of });

describe('Jahresrückblick', () => {
  const done = [
    c('anna', 'abfall', '2026-03-02T08:00:00Z'), // Montag
    c('anna', 'abfall', '2026-03-03T08:00:00Z'),
    c('ben', 'abfall', '2026-03-04T08:00:00Z'),
    c('ben', 'bad', '2026-03-09T08:00:00Z', 'x'), // zusammen
    c('ben', 'bad', '2026-03-09T08:00:00Z'),
    c('anna', 'abfall', '2025-12-31T23:30:00Z'), // in Zürich schon 2026-01-01
    c('anna', 'abfall', '2025-06-01T08:00:00Z'), // anderes Jahr
  ];
  const thanks = [
    { member_id: 'ben', to_member_id: 'anna', kind: 'thanks', created_at: '2026-03-02T09:00:00Z' },
    { member_id: 'ben', to_member_id: 'anna', kind: 'thanks', created_at: '2026-03-03T09:00:00Z', rejected_at: '2026-03-03T10:00:00Z' },
    { member_id: 'anna', to_member_id: 'lia', kind: 'star', created_at: '2026-04-01T09:00:00Z' },
  ];
  const w = wrapUp(2026, done, thanks, tasks);
  it('zählt das Jahr in Zürcher Zeit', () => {
    expect(w.done).toBe(5);
    expect(w.together).toBe(1);
    expect(w.people).toEqual([{ id: 'anna', count: 3 }, { id: 'ben', count: 3 }]);
  });
  it('findet Lieblings-Ämtli, Tag, Monat und Serie', () => {
    expect(w.topTask).toEqual({ title: 'Abfall rausbringen', count: 4 });
    expect(w.busiestMonth).toBe(3);
    expect(w.streak).toBe(3);
  });
  it('Danke und Sterne, Zurückgewiesenes zählt nicht', () => {
    expect(w.thanks).toBe(1);
    expect(w.stars).toBe(1);
    expect(w.topThanker).toEqual({ id: 'ben', count: 1 });
  });
  it('Text zum Teilen', () => {
    const t = wrapShareText(w, 'Familie Graf', (id) => ({ anna: 'Anna', ben: 'Ben' })[id]);
    expect(t).toContain('Familie Graf: unser Jahr 2026');
    expect(t).toContain('5 Ämtli erledigt');
    expect(t).toContain('Abfall rausbringen (4-mal)');
    expect(t).not.toMatch(/CHF/);
  });
  it('Jahr und Saison', () => {
    expect(wrapYear('2027-01-10')).toBe(2026);
    expect(wrapYear('2026-12-30')).toBe(2026);
    expect(wrapSeason('2026-12-20')).toBe(true);
    expect(wrapSeason('2027-01-31')).toBe(true);
    expect(wrapSeason('2027-02-01')).toBe(false);
  });
  it('Fusszeile mit App und Link', () => {
    expect(shareFooter('https://haushaltsapp-jaw.netlify.app/')).toBe('Gemacht mit Diheime 🏡 haushaltsapp-jaw.netlify.app');
    expect(shareFooter(undefined)).toBe('Gemacht mit Diheime 🏡');
  });
  it('leeres Jahr', () => {
    const e = wrapUp(2026, [], [], []);
    expect(e.done).toBe(0);
    expect(e.topTask).toBeNull();
    expect(e.streak).toBe(0);
  });
});
