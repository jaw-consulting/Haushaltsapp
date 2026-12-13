import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, dueLabel, dueState, repeatLabel, rescueDays, weekStart } from './tasks';
import { buildTaskRows, templatesFor, TEMPLATES } from './templates';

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

describe('Vorlagen', () => {
  it('hat für jeden Haushaltstyp Vorschläge mit Vorauswahl', () => {
    for (const type of ['single', 'couple', 'family', 'shared'] as const) {
      const list = templatesFor(type);
      expect(list.length).toBeGreaterThan(8);
      expect(list.filter((x) => x.selected).length).toBeGreaterThan(5);
    }
  });
  it('Familie bekommt Kinder-Ämtli, Single nicht', () => {
    expect(templatesFor('family').some((x) => x.template.id === 'school')).toBe(true);
    expect(templatesFor('single').some((x) => x.template.id === 'school')).toBe(false);
  });
  it('IDs sind eindeutig', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });
  it('baut Zeilen mit versetzter Rotation und verteilten Fälligkeiten', () => {
    const t = TEMPLATES.filter((x) => x.repeat_unit === 'week').slice(0, 3);
    const rows = buildTaskRows('hh', t.map((template) => ({ template, assign: { kind: 'rotate' as const } })), ['a', 'b'], '2026-12-04');
    expect(rows[0].rotation_ids).toEqual(['a', 'b']);
    expect(rows[1].rotation_ids).toEqual(['b', 'a']);
    expect(rows.map((r) => r.due_on)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06']);
  });
  it('fällt auf "offen" zurück, wenn niemand zum Abwechseln da ist', () => {
    const rows = buildTaskRows('hh', [{ template: TEMPLATES[0], assign: { kind: 'rotate' } }], [], '2026-12-04');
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
