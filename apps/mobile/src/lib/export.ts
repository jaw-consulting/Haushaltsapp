/**
 * D7: Export aller Haushaltsdaten als CSV (pro Bereich eine Datei) und als PDF (ein Bericht).
 * Reine Funktionen, damit sie ohne Gerät testbar sind. CSV mit Semikolon und BOM, damit Excel (de-CH) es direkt öffnet.
 */
import { formatDate } from './format';
import { EXPENSE_KINDS } from './projects';
import { categoryLabel } from './tasks';
import { tr } from '../i18n';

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
  /** Nur die eigenen To-dos der exportierenden Person (spec 26) */
  todos?: Row[];
};

export type Section = { key: string; title: string; headers: string[]; rows: string[][] };

/** TT.MM.JJJJ (de-CH), Zeitstempel in Zürcher Zeit. */
export function formatDateCH(value: unknown, withTime = false): string {
  if (value === null || value === undefined || value === '') return '';
  return formatDate(String(value), withTime);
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
  const name = (id: unknown) => (d.members.find((m) => m.id === id)?.display_name as string) ?? (id ? tr('Ehemaliges Mitglied') : '');
  // Verlauf und Kommentare haben immer eine Person; fehlt sie, ist sie ausgetreten oder hat das Konto gelöscht
  const former = (id: unknown) => (d.members.find((m) => m.id === id)?.display_name as string) ?? tr('Ehemaliges Mitglied');
  const taskTitle = (id: unknown) => (d.tasks.find((t) => t.id === id)?.title as string) ?? '';
  const projectTitle = (id: unknown) => (d.projects.find((p) => p.id === id)?.title as string) ?? '';
  const goalTitle = (id: unknown) => (d.savings_goals.find((g) => g.id === id)?.title as string) ?? '';
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));

  const sections: Section[] = [
    {
      key: 'mitglieder',
      title: tr('Mitglieder'),
      headers: [tr('Name'), tr('Rolle'), tr('Konto'), tr('Dabei seit')],
      rows: d.members.map((m) => [
        s(m.display_name),
        m.role === 'admin' ? tr('Admin') : tr('Mitglied'),
        m.user_id ? 'ja' : tr('ohne Login'),
        formatDateCH(m.created_at),
      ]),
    },
    {
      key: 'aemtli',
      title: tr('Ämtli'),
      headers: [
        tr('Titel'),
        tr('Bereich'),
        tr('Kategorie'),
        tr('Zuständig'),
        tr('Fällig'),
        tr('Wiederholung'),
        tr('Aufwand'),
        tr('Status'),
      ],
      rows: d.tasks.map((t) => [
        s(t.title),
        t.module === 'renovation' ? tr('Bau: {0}', projectTitle(t.project_id)) : tr('Haushalt'),
        categoryLabel(s(t.category)),
        name(t.assignee_id),
        formatDateCH(t.due_on),
        t.repeat_unit === 'none' ? 'einmalig' : `alle ${s(t.repeat_every)} ${s(t.repeat_unit)}`,
        s(t.effort),
        t.archived_at ? tr('gelöscht') : t.done_at ? tr('erledigt') : tr('offen'),
      ]),
    },
    {
      key: 'verlauf',
      title: tr('Verlauf'),
      headers: [tr('Erledigt am'), tr('Ämtli'), tr('Wer'), tr('XP')],
      rows: d.completions.map((c) => [
        formatDateCH(c.completed_at, true),
        taskTitle(c.task_id),
        former(c.member_id),
        s(Number(c.points) * 10),
      ]),
    },
    {
      key: 'kommentare',
      title: tr('Kommentare'),
      headers: [tr('Datum'), tr('Ämtli'), tr('Wer'), tr('Text')],
      rows: d.comments.map((c) => [formatDateCH(c.created_at, true), taskTitle(c.task_id), former(c.member_id), s(c.body)]),
    },
    {
      key: 'abwesenheiten',
      title: tr('Abwesenheiten'),
      headers: [tr('Wer'), tr('Von'), tr('Bis'), tr('Grund')],
      rows: d.absences.map((a) => [
        name(a.member_id),
        formatDateCH(a.starts_on),
        formatDateCH(a.ends_on),
        ({ vacation: tr('Ferien'), sick: 'krank', other: 'anderes' } as Record<string, string>)[s(a.reason)] ?? '',
      ]),
    },
    {
      key: 'einkauf',
      title: tr('Einkaufsliste'),
      headers: [tr('Artikel'), tr('Erfasst'), tr('Abgehakt')],
      rows: d.shopping_items.map((i) => [s(i.title), formatDateCH(i.created_at), formatDateCH(i.checked_at)]),
    },
  ];

  if (d.todos?.length) {
    sections.push({
      key: 'todos',
      title: tr('Meine To-dos'),
      headers: [tr('To-do'), tr('Von'), tr('Erfasst'), tr('Erledigt am')],
      rows: d.todos.map((t) => [s(t.title), name(t.member_id), formatDateCH(t.created_at), formatDateCH(t.done_at)]),
    });
  }

  if (d.projects.length > 0) {
    sections.push(
      {
        key: 'projekte',
        title: tr('Projekte'),
        headers: [tr('Titel'), tr('Status'), tr('Verantwortlich'), tr('Start'), tr('Ziel'), tr('Budget'), tr('Währung')],
        rows: d.projects.map((p) => [
          s(p.title),
          s(p.status),
          name(p.owner_id),
          formatDateCH(p.starts_on),
          formatDateCH(p.due_on),
          csvAmount(p.budget),
          s(p.currency),
        ]),
      },
      {
        key: 'kosten',
        title: tr('Kosten'),
        headers: [tr('Projekt'), tr('Art'), tr('Titel'), tr('Betrag'), tr('Datum'), tr('Handwerker'), tr('Bezahlt')],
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
        title: tr('Handwerker'),
        headers: [tr('Name'), tr('Gewerk'), tr('Telefon'), 'E-Mail', tr('Notizen')],
        rows: d.contacts.map((c) => [s(c.name), s(c.trade), s(c.phone), s(c.email), s(c.notes)]),
      },
    );
  }
  if (d.savings_goals.length > 0) {
    sections.push(
      {
        key: 'sparziele',
        title: tr('Sparziele'),
        headers: [tr('Titel'), tr('Ziel'), tr('Währung'), tr('Bis'), tr('Archiviert')],
        rows: d.savings_goals.map((g) => [
          s(g.title),
          csvAmount(g.target_amount),
          s(g.currency),
          formatDateCH(g.target_date),
          formatDateCH(g.archived_at),
        ]),
      },
      {
        key: 'einzahlungen',
        title: tr('Einzahlungen'),
        headers: [tr('Sparziel'), tr('Datum'), tr('Betrag'), tr('Wer'), tr('Notiz')],
        rows: d.savings_deposits.map((x) => [
          goalTitle(x.goal_id),
          formatDateCH(x.deposited_on),
          csvAmount(x.amount),
          name(x.member_id),
          s(x.note),
        ]),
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
      (sec) =>
        `<h2>${esc(sec.title)} (${sec.rows.length})</h2>` +
        (sec.rows.length === 0
          ? tr('<p class="empty">Keine Einträge</p>')
          : `<table><thead><tr>${sec.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${sec.rows
              .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
              .join('')}</tbody></table>`),
    )
    .join('\n');
  return tr(
    '<!DOCTYPE html><html lang="de-CH"><head><meta charset="utf-8"><title>{0}</title>\n<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:10pt;color:#222;margin:24px}\nh1{font-size:18pt;margin:0 0 4px}h2{font-size:12pt;margin:20px 0 6px}p.meta,p.empty{color:#666}\ntable{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:3px 6px;text-align:left;vertical-align:top}\nth{background:#f3f3f3}tr{page-break-inside:avoid}</style></head><body>\n<h1>{1}</h1><p class="meta">Export vom {2}</p>\n{3}</body></html>',
    esc(householdName),
    esc(householdName),
    esc(formatDateCH(createdAt.toISOString(), true)),
    body,
  );
}

export function fileNameFor(householdName: string, key: string, ext: 'csv' | 'pdf', day: string): string {
  const base =
    householdName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'haushalt';
  return `${base}-${key}-${day}.${ext}`;
}
