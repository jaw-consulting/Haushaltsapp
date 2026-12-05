/** Einheitliche Formate de-CH: TT.MM.JJJJ, 24-Stunden-Zeit, Wochenstart Montag, Zeitzone Zürich. */
import { LOCALE, TIME_ZONE, tr } from '../i18n';

const WEEKDAYS_SHORT = [tr('So'), tr('Mo'), tr('Di'), tr('Mi'), tr('Do'), tr('Fr'), tr('Sa')];
const WEEKDAYS_LONG = [tr('Sonntag'), tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag')];

function isoParts(iso: string): [number, number, number] | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** TT.MM.JJJJ. Reine Daten (JJJJ-MM-TT) ohne Zeitzonen-Verschiebung, Zeitstempel in Zürcher Zeit. */
export function formatDate(value: string | Date | null | undefined, withTime = false): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') {
    const p = isoParts(value);
    if (p) return `${String(p[2]).padStart(2, '0')}.${String(p[1]).padStart(2, '0')}.${p[0]}`;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
  })
    .format(d)
    .replace(',', '');
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, true);
}

/** Wochentag für ein JJJJ-MM-TT-Datum (unabhängig von der Gerätezeitzone). */
function weekday(iso: string): number {
  const p = isoParts(iso);
  if (!p) return new Date(iso).getDay();
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

/** "Mo 07.12.2026" */
export function formatDayShort(iso: string): string {
  return `${WEEKDAYS_SHORT[weekday(iso)]} ${formatDate(iso)}`;
}

/** "Montag, 07.12.2026" */
export function formatDayLong(iso: string): string {
  return `${WEEKDAYS_LONG[weekday(iso)]}, ${formatDate(iso)}`;
}
