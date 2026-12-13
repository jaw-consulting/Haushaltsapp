import { describe, expect, it } from 'vitest';

import { buildSections, fileNameFor, formatDateCH, toCsv, toHtml, type ExportData } from './export';

const data: ExportData = {
  household: { name: 'Familie Müller' },
  members: [{ id: 'm1', display_name: 'Anna', role: 'admin', user_id: 'u1', created_at: '2026-12-01T10:00:00Z' }],
  tasks: [
    {
      id: 't1',
      title: 'Abfall; "gelb"',
      module: 'chores',
      category: 'waste',
      assignee_id: 'm1',
      due_on: '2026-12-05',
      repeat_unit: 'week',
      repeat_every: 1,
      effort: 's',
    },
  ],
  completions: [
    { task_id: 't1', member_id: 'm1', points: 1, completed_at: '2026-12-04T18:30:00Z' },
    { task_id: 't1', member_id: null, points: 1, completed_at: '2026-12-03T18:30:00Z' },
  ],
  shopping_items: [],
  comments: [],
  absences: [],
  projects: [],
  expenses: [],
  contacts: [],
  savings_goals: [],
  savings_deposits: [],
};

describe('Export', () => {
  it('formatiert Daten als TT.MM.JJJJ in Zürcher Zeit', () => {
    expect(formatDateCH('2026-12-05')).toBe('05.12.2026');
    expect(formatDateCH('2026-12-04T23:30:00Z')).toBe('05.12.2026');
    expect(formatDateCH('2026-12-04T18:30:00Z', true)).toBe('04.12.2026 19:30');
    expect(formatDateCH(null)).toBe('');
  });

  it('baut CSV mit Semikolon, BOM und Maskierung', () => {
    const tasks = buildSections(data).find((s) => s.key === 'aemtli')!;
    const csv = toCsv(tasks);
    expect(csv.startsWith('﻿Titel;Bereich;')).toBe(true);
    expect(csv).toContain('"Abfall; ""gelb""";Haushalt;');
    expect(csv).toContain(';Anna;05.12.2026;');
  });

  it('zeigt entfernte Personen als ehemaliges Mitglied', () => {
    const verlauf = buildSections(data).find((s) => s.key === 'verlauf')!;
    expect(verlauf.rows.map((r) => r[2])).toEqual(['Anna', 'Ehemaliges Mitglied']);
  });

  it('lässt leere Plus-Bereiche weg', () => {
    expect(buildSections(data).map((s) => s.key)).not.toContain('kosten');
  });

  it('maskiert HTML im PDF-Bericht', () => {
    const html = toHtml('<Test>', buildSections(data), new Date('2026-12-05T08:00:00Z'));
    expect(html).toContain('&lt;Test&gt;');
    expect(html).toContain('Export vom 05.12.2026 09:00');
  });

  it('macht sichere Dateinamen', () => {
    expect(fileNameFor('Familie Müller', 'verlauf', 'csv', '2026-12-05')).toBe('familie-muller-verlauf-2026-12-05.csv');
  });
});
