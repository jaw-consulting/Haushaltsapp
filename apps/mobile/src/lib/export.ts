/**
 * D7: Export aller Haushaltsdaten als CSV (pro Bereich eine Datei) und als PDF (ein Bericht).
 * Reine Funktionen, damit sie ohne Gerät testbar sind. CSV mit Semikolon und BOM, damit Excel (de-CH) es direkt öffnet.
 */
import { EXPENSE_KINDS } from './projects';
import { categoryLabel } from './tasks';

type Row = Record<string, unknown>;

export type ExportData = {
  household: { name: string };
  members: Row[];
  tasks: Row[];
  completions: Row[];
  shopping_items: Row[];
  comments: Row[];
  absences: Row[];
  projects: Row[];
  expenses: Row[];
  contacts: Row[];
  savings_goals: Row[];
  savings_deposits: Row[];
};

export type Section = { key: string; title: string; headers: string[]; rows: string[][] };

/** TT.MM.JJJJ (de-CH). Zeitstempel bekommen die Zürcher Uhrzeit dazu. */
export function formatDateCH(value: unknown, withTime = false): string {
  if (value === null || value === undefined || value === '') return '';
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const parts = new Intl.DateTimeFormat('de-CH', {
    timeZone: 'Europe/Zurich',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(d);
  return parts.replace(',', '');
}

/** Betrag für CSV: Punkt als Dezimaltrenner, zwei Stellen. */
export function csvAmount(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  return Number(value).toFixed(2);
}

function cell(v: string): string {
  return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(section: Section): string {
  const lines = [section.headers, ...section.rows].map((r) => r.map(cell).join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function buildSections(d: ExportData): Section[] {
  const name = (id: unknown) => (d.members.find((m) => m.id === id)?.display_name as string) ?? (id ? 'Ehemaliges Mitglied' : '');
  // Verlauf und Kommentare haben immer eine Person; fehlt sie, ist sie ausgetreten oder hat das Konto gelöscht
  const former = (id: unknown) => (d.members.find((m) => m.id === id)?.display_name as string) ?? 'Ehemaliges Mitglied';
  const taskTitle = (id: unknown) => (d.tasks.find((t) => t.id === id)?.title as string) ?? '';
  const projectTitle = (id: unknown) => (d.projects.find((p) => p.id === id)?.title as string) ?? '';
  const goalTitle = (id: unknown) => (d.savings_goals.find((g) => g.id === id)?.title as string) ?? '';
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));

  const sections: Section[] = [
    {
      key: 'mitglieder',
      title: 'Mitglieder',
      headers: ['Name', 'Rolle', 'Konto', 'Dabei seit'],
      rows: d.members.map((m) => [s(m.display_name), m.role === 'admin' ? 'Admin' : 'Mitglied', m.user_id ? 'ja' : 'ohne Login', formatDateCH(m.created_at)]),
    },
    {
      key: 'aemtli',
      title: 'Ämtli',
      headers: ['Titel', 'Bereich', 'Kategorie', 'Zuständig', 'Fällig', 'Wiederholung', 'Aufwand', 'Status'],
      rows: d.tasks.map((t) => [
        s(t.title),
        t.module === 'renovation' ? `Bau: ${projectTitle(t.project_id)}` : 'Haushalt',
        categoryLabel(s(t.category)),
        name(t.assignee_id),
        formatDateCH(t.due_on),
        t.repeat_unit === 'none' ? 'einmalig' : `alle ${s(t.repeat_every)} ${s(t.repeat_unit)}`,
        s(t.effort),
        t.archived_at ? 'gelöscht' : t.done_at ? 'erledigt' : 'offen',
      ]),
    },
    {
      key: 'verlauf',
      title: 'Verlauf',
      headers: ['Erledigt am', 'Ämtli', 'Wer', 'Punkte'],
      rows: d.completions.map((c) => [formatDateCH(c.completed_at, true), taskTitle(c.task_id), former(c.member_id), s(c.points)]),
    },
    {
      key: 'kommentare',
      title: 'Kommentare',
      headers: ['Datum', 'Ämtli', 'Wer', 'Text'],
      rows: d.comments.map((c) => [formatDateCH(c.created_at, true), taskTitle(c.task_id), former(c.member_id), s(c.body)]),
    },
    {
      key: 'abwesenheiten',
      title: 'Abwesenheiten',
      headers: ['Wer', 'Von', 'Bis', 'Grund'],
      rows: d.absences.map((a) => [name(a.member_id), formatDateCH(a.starts_on), formatDateCH(a.ends_on), ({ vacation: 'Ferien', sick: 'krank', other: 'anderes' } as Record<string, string>)[s(a.reason)] ?? '']),
    },
    {
      key: 'einkauf',
      title: 'Einkaufsliste',
      headers: ['Artikel', 'Erfasst', 'Abgehakt'],
      rows: d.shopping_items.map((i) => [s(i.title), formatDateCH(i.created_at), formatDateCH(i.checked_at)]),
    },
  ];

  if (d.projects.length > 0) {
    sections.push(
      {
        key: 'projekte',
        title: 'Projekte',
        headers: ['Titel', 'Status', 'Verantwortlich', 'Start', 'Ziel', 'Budget', 'Währung'],
        rows: d.projects.map((p) => [s(p.title), s(p.status), name(p.owner_id), formatDateCH(p.starts_on), formatDateCH(p.due_on), csvAmount(p.budget), s(p.currency)]),
      },
      {
        key: 'kosten',
        title: 'Kosten',
        headers: ['Projekt', 'Art', 'Titel', 'Betrag', 'Datum', 'Handwerker', 'Bezahlt'],
        rows: d.expenses.map((e) => [
          projectTitle(e.project_id),
          EXPENSE_KINDS.find((k) => k.key === e.kind)?.label ?? s(e.kind),
          s(e.title),
          csvAmount(e.amount),
          formatDateCH(e.spent_on),
          s(d.contacts.find((c) => c.id === e.contact_id)?.name),
          e.paid ? 'ja' : 'nein',
        ]),
      },
      {
        key: 'handwerker',
        title: 'Handwerker',
        headers: ['Name', 'Gewerk', 'Telefon', 'E-Mail', 'Notizen'],
        rows: d.contacts.map((c) => [s(c.name), s(c.trade), s(c.phone), s(c.email), s(c.notes)]),
      },
    );
  }
  if (d.savings_goals.length > 0) {
    sections.push(
      {
        key: 'sparziele',
        title: 'Sparziele',
        headers: ['Titel', 'Ziel', 'Währung', 'Bis', 'Archiviert'],
        rows: d.savings_goals.map((g) => [s(g.title), csvAmount(g.target_amount), s(g.currency), formatDateCH(g.target_date), formatDateCH(g.archived_at)]),
      },
      {
        key: 'einzahlungen',
        title: 'Einzahlungen',
        headers: ['Sparziel', 'Datum', 'Betrag', 'Wer', 'Notiz'],
        rows: d.savings_deposits.map((x) => [goalTitle(x.goal_id), formatDateCH(x.deposited_on), csvAmount(x.amount), name(x.member_id), s(x.note)]),
      },
    );
  }
  return sections;
}

function esc(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Ein druckbarer Bericht für das PDF. */
export function toHtml(householdName: string, sections: Section[], createdAt: Date = new Date()): string {
  const body = sections
    .map(
      (sec) => `<h2>${esc(sec.title)} (${sec.rows.length})</h2>` +
        (sec.rows.length === 0
          ? '<p class="empty">Keine Einträge</p>'
          : `<table><thead><tr>${sec.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${sec.rows
              .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
              .join('')}</tbody></table>`),
    )
    .join('\n');
  return `<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>${esc(householdName)}</title>
<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:10pt;color:#222;margin:24px}
h1{font-size:18pt;margin:0 0 4px}h2{font-size:12pt;margin:20px 0 6px}p.meta,p.empty{color:#666}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:3px 6px;text-align:left;vertical-align:top}
th{background:#f3f3f3}tr{page-break-inside:avoid}</style></head><body>
<h1>${esc(householdName)}</h1><p class="meta">Export vom ${esc(formatDateCH(createdAt.toISOString(), true))}</p>
${body}</body></html>`;
}

export function fileNameFor(householdName: string, key: string, ext: 'csv' | 'pdf', day: string): string {
  const base = householdName.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'haushalt';
  return `${base}-${key}-${day}.${ext}`;
}
