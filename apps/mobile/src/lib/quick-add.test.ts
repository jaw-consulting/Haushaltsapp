import { describe, expect, it } from 'vitest';

import { nextMonthStart, nextWeekday, parseQuick, repeatText } from './quick-add';

const T = '2026-12-05'; // Samstag
const p = (s: string) => parseQuick(s, T, ['Ben', 'Anna', 'Lia']);

describe('Schnellerfassung', () => {
  it('jeden Oktober = jährlich ab 1. Oktober', () => {
    expect(p('Reifen wechseln jeden Oktober')).toMatchObject({
      title: 'Reifen wechseln',
      repeat_unit: 'month',
      repeat_every: 12,
      due_on: '2027-10-01',
    });
    expect(p('Fenster putzen im März')).toMatchObject({ title: 'Fenster putzen', repeat_every: 12, due_on: '2027-03-01' });
    expect(p('Guetzli backen jeden Dezember').due_on).toBe(T);
  });
  it('alle N Wochen/Tage/Monate, auch als Wort', () => {
    expect(p('Bad putzen alle 2 Wochen')).toMatchObject({ title: 'Bad putzen', repeat_unit: 'week', repeat_every: 2 });
    expect(p('alle drei Tage Pflanzen giessen')).toMatchObject({ title: 'Pflanzen giessen', repeat_unit: 'day', repeat_every: 3 });
    expect(p('Filter wechseln alle 6 Monate')).toMatchObject({ repeat_unit: 'month', repeat_every: 6 });
    expect(p('Steuererklärung jährlich')).toMatchObject({ title: 'Steuererklärung', repeat_every: 12 });
    expect(p('Kühlschrank zweiwöchentlich')).toMatchObject({ repeat_unit: 'week', repeat_every: 2 });
  });
  it('täglich, wöchentlich, Wochentage', () => {
    expect(p('Holz heizen täglich')).toMatchObject({ title: 'Holz heizen', repeat_unit: 'day', repeat_every: 1 });
    expect(p('Abfall rausbringen montags')).toMatchObject({ title: 'Abfall rausbringen', repeat_unit: 'week', due_on: '2026-12-07' });
    expect(p('Wocheneinkauf jeden Samstag')).toMatchObject({ repeat_unit: 'week', due_on: T });
  });
  it('Termine einmalig', () => {
    expect(p('Arzttermin übermorgen')).toMatchObject({ title: 'Arzttermin', repeat_unit: 'none', due_on: '2026-12-07' });
    expect(p('Velo flicken morgen')).toMatchObject({ due_on: '2026-12-06' });
    expect(p('Paket abholen am Dienstag').due_on).toBe('2026-12-08');
    expect(p('Geschenk kaufen 20.12.').due_on).toBe('2026-12-20');
    expect(p('Vignette kaufen am 1.1.').due_on).toBe('2027-01-01');
    expect(p('Milch')).toMatchObject({ title: 'Milch', repeat_unit: 'none', due_on: T, found: [] });
  });
  it('Person', () => {
    expect(p('Bad putzen alle 2 Wochen für Ben')).toMatchObject({ title: 'Bad putzen', assignee: 'Ben' });
    expect(p('@lia Zimmer aufräumen täglich')).toMatchObject({ title: 'Zimmer aufräumen', assignee: 'Lia' });
    expect(p('Benzin tanken').assignee).toBeNull();
  });
  it('Hilfsfunktionen', () => {
    expect(nextWeekday(T, 6)).toBe(T);
    expect(nextWeekday(T, 0)).toBe('2026-12-06');
    expect(nextMonthStart(T, 1)).toBe('2027-01-01');
    expect(repeatText('month', 12)).toBe('jedes Jahr');
    expect(repeatText('week', 2)).toBe('alle 2 Wochen');
  });
});
