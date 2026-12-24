import { tr } from '../i18n';

/** spec 28: Termine in der «Woche» (leichter Familienkalender). Leere member_ids = alle. */
export type HouseEvent = {
  id: string;
  household_id: string;
  title: string;
  starts_on: string;
  /** HH:MM:SS aus der Datenbank, null = ganzer Tag */
  starts_at: string | null;
  member_ids: string[];
  created_by: string | null;
};

export const EVENT_COLUMNS = 'id, household_id, title, starts_on, starts_at, member_ids, created_by';

/** «14:00» aus «14:00:00»; leer bei ganztägig */
export function timeLabel(t: string | null): string {
  return t ? t.slice(0, 5) : '';
}

/** Eingabe wie «14», «14.30», «1430», «14:30», «9:5» -> «14:30» bzw. null, wenn es keine gültige Zeit ist */
export function parseTime(input: string): string | null {
  const s = input.trim().replace(/\s*uhr$/i, '').replace(/[.h]/g, ':');
  if (!s) return null;
  let m = s.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) {
    const d = s.match(/^(\d{1,2})(\d{2})$/);
    if (d) m = [s, d[1], d[2]] as unknown as RegExpMatchArray;
  }
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Für wen: Namen oder «Alle» */
export function whoLabel(e: Pick<HouseEvent, 'member_ids'>, nameOf: (id: string) => string | undefined): string {
  const names = e.member_ids.map(nameOf).filter((n): n is string => !!n);
  return names.length ? names.join(', ') : tr('Alle');
}

/** Termine eines Tages: ganztägige zuerst, dann nach Zeit */
export function eventsOn<T extends Pick<HouseEvent, 'starts_on' | 'starts_at' | 'title'>>(events: T[], day: string): T[] {
  return events
    .filter((e) => e.starts_on === day)
    .sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? '') || a.title.localeCompare(b.title));
}

/** Einzeiler für Start und Druck: «14:00 Zahnarzt (Lia)» */
export function eventLine(e: HouseEvent, nameOf: (id: string) => string | undefined): string {
  const time = timeLabel(e.starts_at);
  const who = e.member_ids.length ? ` (${whoLabel(e, nameOf)})` : '';
  return `${time ? time + ' ' : ''}${e.title}${who}`;
}
