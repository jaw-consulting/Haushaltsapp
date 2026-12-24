import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, dueLabel, dueState, repeatLabel, rescueDays, weekStart } from './tasks';
import { conditionsOf, firstDue, groupLibrary, LIBRARY, searchLibrary, seasonDue, setupTemplates, type HouseholdProfile } from './library';
import { buildTaskRows, sharePercents, weightFromDaysHome } from './templates';

describe('Datum', () => {
  it('rechnet Tage über Monats- und Jahresgrenzen', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // Zeitumstellung
  });
  it('beschriftet Fälligkeiten', () => {
    const today = '2026-12-04'; // Freitag
    expect(dueLabel('2026-12-04', today)).toBe('Heute');
    expect(dueLabel('2026-12-05', today)).toBe('Morgen');
    expect(dueLabel('2026-12-03', today)).toBe('Seit gestern fällig');
    expect(dueLabel('2026-12-01', today)).toBe('Seit 3 Tagen fällig');
    expect(dueLabel('2026-12-08', today)).toBe('Di 08.12.2026');
    expect(dueLabel(null, today)).toBe('Ohne Datum');
  });
  it('bestimmt Status', () => {
    expect(dueState('2026-12-03', '2026-12-04')).toBe('overdue');
    expect(dueState('2026-12-04', '2026-12-04')).toBe('today');
    expect(dueState('2026-12-05', '2026-12-04')).toBe('upcoming');
  });
  it('findet den Montag', () => {
    expect(weekStart('2026-12-04')).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
  });
  it('beschriftet Wiederholungen', () => {
    expect(repeatLabel('none', 1)).toBe('Einmalig');
    expect(repeatLabel('week', 1)).toBe('Jede Woche');
    expect(repeatLabel('day', 3)).toBe('Alle 3 Tage');
  });
});

describe('Vorlagen-Bibliothek (H1/H2)', () => {
  const ids = (p: HouseholdProfile) => new Set(setupTemplates(p).map((t) => t.title));
  it('hat alle Bereiche aus vorlagen.md und eindeutige IDs', () => {
    expect(LIBRARY.length).toBeGreaterThan(150);
    expect(new Set(LIBRARY.map((t) => t.id)).size).toBe(LIBRARY.length);
    const cats = new Set(LIBRARY.map((t) => t.category));
    for (const c of ['kitchen', 'cleaning', 'children', 'vehicle', 'house', 'heating', 'garden', 'pets', 'planning', 'family'])
      expect(cats.has(c as never)).toBe(true);
  });
  it('Auto-Ämtli nur mit Auto, Kindersitz nur mit Kind und Auto', () => {
    expect(ids({}).has('Reifendruck prüfen')).toBe(false);
    expect(ids({ car: true }).has('Reifendruck prüfen')).toBe(true);
    expect(ids({ car: true }).has('Kindersitz prüfen/anpassen')).toBe(false);
    expect(ids({ car: true, kids: ['baby'] }).has('Kindersitz prüfen/anpassen')).toBe(true);
  });
  it('Oder- und Nicht-Bedingungen', () => {
    expect(ids({ balcony: true }).has('Grill reinigen')).toBe(true);
    expect(ids({ dishwasher: true }).has('Abwaschen von Hand')).toBe(false);
    expect(ids({ dishwasher: false }).has('Abwaschen von Hand')).toBe(true);
    expect(ids({ cat: true }).has('Futter kaufen')).toBe(false); // bei Bedarf: nicht in der Einrichtung
    expect(ids({ home: 'house', tenure: 'owner' }).has('Dach kontrollieren (Ziegel, Schneefang)')).toBe(true);
    expect(ids({ home: 'house', tenure: 'renter' }).has('Dach kontrollieren (Ziegel, Schneefang)')).toBe(false);
  });
  it('Baby zählt als Kind, Schulkind-Ämtli nur mit Schulkind', () => {
    expect(conditionsOf({ kids: ['baby'] }).has('kids')).toBe(true);
    expect(ids({ kids: ['baby'] }).has('Hausaufgaben begleiten')).toBe(false);
    expect(ids({ kids: ['school'] }).has('Hausaufgaben begleiten')).toBe(true);
  });
  it('Saison: ausserhalb auf den nächsten Saisonmonat', () => {
    expect(seasonDue('2026-12-05', [4, 5, 6, 7, 8, 9, 10])).toBe('2027-04-01');
    expect(seasonDue('2026-05-10', [4, 5])).toBe('2026-05-10');
    expect(seasonDue('2026-05-01', [10, 11, 12, 1, 2, 3, 4])).toBe('2026-10-01');
    const rasen = LIBRARY.find((t) => t.title === 'Rasen mähen')!;
    expect(firstDue(rasen, 0, '2026-12-05')).toBe('2027-04-01');
    const vignette = LIBRARY.find((t) => t.title === 'Autobahnvignette kaufen')!;
    expect(vignette.season).toEqual([12]);
  });
  it('verteilt erste Fälligkeiten, tägliche heute', () => {
    const daily = { repeat_unit: 'day' as const, repeat_every: 1 };
    expect(firstDue(daily, 5, '2026-12-05')).toBe('2026-12-05');
    const weekly = { repeat_unit: 'week' as const, repeat_every: 1 };
    const dues = [0, 1, 2, 3, 4, 5, 6].map((i) => firstDue(weekly, i, '2026-12-05'));
    // Nutzertest H3: verteilt auf die sechs Tage ohne Sonntag
    expect(new Set(dues).size).toBe(6);
    expect(dues.some((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0)).toBe(false);
    const yearly = { repeat_unit: 'month' as const, repeat_every: 12 };
    expect(firstDue(yearly, 20, '2026-12-05') <= '2027-02-03').toBe(true);
  });
  it('Suche findet beim Tippen', () => {
    expect(searchLibrary('wind')[0].title).toBe('Windeln und Feuchttücher kaufen');
    expect(searchLibrary('reifen').map((t) => t.title)).toContain('Reifenwechsel auf Winterreifen (O bis O)');
    expect(searchLibrary('kuhlschrank').length).toBeGreaterThan(0);
    expect(searchLibrary('')).toEqual([]);
  });
  it('gruppiert nach Kategorie in fester Reihenfolge', () => {
    const groups = groupLibrary(setupTemplates({ kids: ['school'], car: true }));
    expect(groups[0].label).toBe('Küche');
    expect(groups.map((g) => g.label)).toEqual(expect.arrayContaining(['Kinder', 'Auto & Velo']));
  });
  it('Zielanteil: mehr Tage zuhause = mehr Anteil, Prozent ergeben 100', () => {
    expect(weightFromDaysHome(5)).toBeGreaterThan(weightFromDaysHome(1));
    expect(weightFromDaysHome(9)).toBe(10);
    expect(sharePercents([7, 3])).toEqual([70, 30]);
    expect(sharePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(sharePercents([0, 0])).toEqual([0, 0]);
  });
  it('baut Zeilen gemeinsam, mit Saison und verteilten Fälligkeiten', () => {
    const t = LIBRARY.filter((x) => x.repeat_unit === 'week' && !x.season).slice(0, 3);
    const rows = buildTaskRows(
      'hh',
      t.map((template) => ({ template, assign: { kind: 'all' as const } })),
      ['a', 'b'],
      '2026-12-04',
    );
    expect(rows[0].assignment).toBe('all');
    expect(rows[1].rotation_ids).toEqual([]);
    expect(new Set(rows.map((r) => r.due_on)).size).toBe(3);
    const rasen = buildTaskRows(
      'hh',
      [{ template: LIBRARY.find((x) => x.title === 'Rasen mähen')!, assign: { kind: 'open' } }],
      [],
      '2026-12-04',
    );
    expect(rasen[0].season_months).toEqual([4, 5, 6, 7, 8, 9, 10]);
  });
  it('WG: «Alle» heisst der Reihe nach, Beginn wechselt reihum', () => {
    const t = LIBRARY.filter((x) => x.repeat_unit === 'week' && !x.season).slice(0, 3);
    const rows = buildTaskRows('hh', t.map((template) => ({ template, assign: { kind: 'all' as const } })), ['a', 'b'], '2026-12-04', { rotate: true });
    expect(rows.map((r) => r.assignment)).toEqual(['rotate', 'rotate', 'rotate']);
    expect(rows.map((r) => r.assignee_id)).toEqual(['a', 'b', 'a']);
    expect(rows[0].rotation_ids).toEqual(['a', 'b']);
  });
  it('fällt auf "offen" zurück, wenn nur eine erwachsene Person da ist', () => {
    const rows = buildTaskRows('hh', [{ template: LIBRARY[0], assign: { kind: 'all' } }], ['a'], '2026-12-04');
    expect(rows[0].assignment).toBe('open');
  });
});

describe('rescueDays (S4)', () => {
  it('ab drei Tagen überfällig', () => {
    expect(rescueDays('2026-12-01', '2026-12-04')).toBe(3);
    expect(rescueDays('2026-12-02', '2026-12-04')).toBe(0);
  });
  it('nicht für Erledigtes oder ohne Datum', () => {
    expect(rescueDays('2026-11-01', '2026-12-04', '2026-12-01T10:00:00Z')).toBe(0);
    expect(rescueDays(null, '2026-12-04')).toBe(0);
  });
});

describe('R13 E54b erste Woche ausgeglichen', () => {
  it('WG mit 3: Wochen-Ämtli nicht alle bei einer Person', async () => {
    const { balancedStarts } = await import('./tasks');
    const t = (id: string, repeat_unit: string, every = 1, effort = 'm') =>
      ({ id, assignment: 'open', assignee_id: null, repeat_unit, repeat_every: every, repeat_weekdays: null, effort }) as never;
    const tasks = [t('geschirr', 'day', 1, 's'), t('kueche', 'day', 1, 's'), t('wc', 'week'), t('dusche', 'week'), t('boeden', 'week'), t('kuehlschrank', 'week', 2), t('kehricht', 'week'), t('saugen', 'week'), t('fenster', 'week', 2)];
    const people = ['a', 'b', 'c'];
    const starts = balancedStarts(tasks, people);
    const weekly: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (const x of tasks as { id: string; repeat_unit: string }[]) if (x.repeat_unit === 'week') weekly[starts[x.id]]++;
    const v = Object.values(weekly);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(1);
  });
});
