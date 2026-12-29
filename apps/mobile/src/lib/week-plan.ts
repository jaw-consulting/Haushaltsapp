import { tr } from '../i18n';
import { addDays, daysBetween } from './tasks';
import { eventLine, eventsOn, type HouseEvent } from './events';
import type { Task } from './supabase';
import { sharedNames } from './today';

/**
 * Nutzertest R13 Idee 3: Wochenplan zum Ausdrucken (Kühlschrank), für Kinder und Grosseltern ohne Handy.
 * Rechnet aus den Ämtli die Termine von sieben Tagen (ab heute) und baut daraus eine schlichte HTML-Seite.
 */

export type PlanTask = Pick<
  Task,
  'id' | 'title' | 'assignment' | 'assignee_id' | 'repeat_unit' | 'repeat_every' | 'repeat_weekdays' | 'season_months' | 'due_on' | 'archived_at' | 'module'
> & { done_at?: string | null; rotation_ids?: string[] | null; stand_in_for?: string | null };
export type PlanMember = { id: string; display_name: string; share_weight?: number };
export type PlanAbsence = { member_id: string; starts_on: string; ends_on: string };
export type PlanDay = { date: string; items: { title: string; who: string }[]; away: string[]; events: string[] };

const MAX_PER_DAY = 14;

/** ISO-Wochentag 1 = Mo … 7 = So */
function isoWeekday(iso: string): number {
  const d = new Date(iso + 'T12:00:00');
  return ((d.getDay() + 6) % 7) + 1;
}

function monthOf(iso: string): number {
  return Number(iso.slice(5, 7));
}

/** An welchen Tagen der Woche (ab `start`, 7 Tage) ist das Ämtli fällig? Überfälliges zählt für `today`. */
export function occurrencesInWeek(t: PlanTask, start: string, today: string): string[] {
  if (!t.due_on || t.archived_at) return [];
  // R13 E50: Einmaliges, das schon erledigt ist (z. B. ein Danke für «Einen Gefallen»), gehört nicht in den Plan
  if (t.repeat_unit === 'none' && t.done_at) return [];
  const end = addDays(start, 6);
  const out = new Set<string>();
  const first = t.due_on < today && today >= start && today <= end ? today : t.due_on;
  if (first >= start && first <= end) out.add(first);
  const every = Math.max(1, t.repeat_every || 1);
  if (t.repeat_unit === 'day') {
    for (let d = addDays(first, every); d <= end; d = addDays(d, every)) if (d >= start) out.add(d);
  } else if (t.repeat_unit === 'week') {
    const days = t.repeat_weekdays?.length ? t.repeat_weekdays : null;
    if (days && every === 1) {
      for (let i = 0; i < 7; i++) {
        const d = addDays(start, i);
        if (d > first && days.includes(isoWeekday(d))) out.add(d);
      }
    } else {
      for (let d = addDays(first, 7 * every); d <= end; d = addDays(d, 7 * every)) if (d >= start) out.add(d);
    }
  }
  // Monat und Jahr: höchstens einmal pro Woche, also nur das Fälligkeitsdatum
  return [...out]
    .filter((d) => !t.season_months?.length || t.season_months.includes(monthOf(d)))
    .sort();
}

export function weekPlan(
  tasks: PlanTask[],
  members: PlanMember[],
  absences: PlanAbsence[],
  start: string,
  today: string,
  events: HouseEvent[] = [],
): PlanDay[] {
  const name = (id: string | null) => members.find((m) => m.id === id)?.display_name ?? '';
  // R13 E52: «der Reihe nach» vorausrechnen wie die Datenbank beim Abhaken (nächste Person in rotation_ids)
  const who = (t: PlanTask, k: number) => {
    if (t.assignment === 'all') return sharedNames(t, members);
    const ring = t.rotation_ids ?? [];
    if (t.assignment === 'rotate' && k > 0 && ring.length > 1) {
      const pos = Math.max(0, ring.indexOf(t.stand_in_for ?? t.assignee_id ?? ''));
      return name(ring[(pos + k) % ring.length]) || tr('Wer Zeit hat');
    }
    return t.assignee_id ? name(t.assignee_id) : tr('Wer Zeit hat');
  };
  const days: PlanDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return {
      date,
      items: [],
      away: absences.filter((a) => a.starts_on <= date && a.ends_on >= date).map((a) => name(a.member_id)).filter(Boolean),
      events: eventsOn(events, date).map((e) => eventLine(e, (id) => members.find((m) => m.id === id)?.display_name)),
    };
  });
  for (const t of tasks) {
    if (t.module && t.module !== 'chores') continue;
    occurrencesInWeek(t, start, today).forEach((d, k) => {
      const day = days[daysBetween(start, d)];
      if (day) day.items.push({ title: t.title, who: who(t, k) });
    });
  }
  for (const d of days) d.items.sort((a, b) => a.who.localeCompare(b.who) || a.title.localeCompare(b.title));
  return days;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const DAY_NAMES = () => [tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag'), tr('Sonntag')];

function shortDate(iso: string): string {
  return `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
}

/** Eine A4-Seite quer: sieben Spalten, je Ämtli ein Kästchen zum Abhaken mit dem Stift. */
export function weekPlanHtml(householdName: string, days: PlanDay[]): string {
  const names = DAY_NAMES();
  const cols = days
    .map((d) => {
      const shown = d.items.slice(0, MAX_PER_DAY);
      const more = d.items.length - shown.length;
      return `<td><div class="day">${esc(names[isoWeekday(d.date) - 1])} <span>${shortDate(d.date)}</span></div>
${d.events.map((e) => `<div class="event">🗓️ ${esc(e)}</div>`).join('\n')}
${d.away.length ? `<div class="away">✈ ${esc(tr('Weg: {0}', d.away.join(', ')))}</div>` : ''}
${shown.map((it) => `<div class="item"><span class="box"></span><div><b>${esc(it.title).replace(/\//g, '/<wbr>')}</b><br><small>${esc(it.who)}</small></div></div>`).join('\n')}
${more > 0 ? `<div class="more">${esc(tr('und {0} weitere', more))}</div>` : ''}
${d.items.length === 0 && d.events.length === 0 ? `<div class="free">${esc(tr('Frei'))}</div>` : ''}</td>`;
    })
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(tr('Wochenplan'))}</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1d1d1b; margin: 0; }
h1 { font-size: 20px; margin: 0 0 8px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td { vertical-align: top; border: 1px solid #c9c6bd; padding: 6px; }
.day { font-weight: 700; font-size: 14px; margin-bottom: 6px; }
.day span { font-weight: 400; color: #6b6960; }
.event { font-size: 12px; font-weight: 700; background: #f1efe8; border-radius: 4px; padding: 3px 5px; margin-bottom: 4px; }
.away { font-size: 11px; color: #6b6960; margin-bottom: 4px; }
.item { display: flex; gap: 6px; align-items: flex-start; font-size: 12px; margin-bottom: 6px; break-inside: avoid; }
.item > div { min-width: 0; overflow-wrap: anywhere; }
.item small { color: #6b6960; }
.box { flex: 0 0 auto; width: 12px; height: 12px; border: 1.5px solid #1d1d1b; border-radius: 3px; margin-top: 1px; }
.free, .more { font-size: 11px; color: #6b6960; }
</style></head><body>
<h1>${esc(tr('Wochenplan {0}', householdName))} · ${shortDate(days[0].date)}–${shortDate(days[6].date)}</h1>
<table><tr>${cols}</tr></table>
</body></html>`;
}
