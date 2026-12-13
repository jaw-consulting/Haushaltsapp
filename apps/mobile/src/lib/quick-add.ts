/**
 * Auftrag 12 H7: Schnellerfassung. Versteht Häufigkeiten und Termine im Satz, z. B.
 * "Reifen wechseln jeden Oktober", "Bad putzen alle 2 Wochen für Ben", "Abfall montags", "Arzttermin morgen".
 * Reine Logik, testbar.
 */
import { addDays, type RepeatUnit } from './tasks';

export type QuickParse = {
  title: string;
  repeat_unit: RepeatUnit;
  repeat_every: number;
  due_on: string;
  assignee: string | null; // Name, wie erkannt
  /** Erkannte Teile für die Vorschau, z. B. "alle 2 Wochen", "ab Do 01.10." */
  found: string[];
};

const NUMBERS: Record<string, number> = {
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
};
const MONTHS = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const MONTH_ALIASES: Record<string, number> = {
  jan: 1,
  feb: 2,
  mär: 3,
  maerz: 3,
  märz: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  okt: 10,
  nov: 11,
  dez: 12,
};
const WEEKDAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];

const num = (s: string) => NUMBERS[s] ?? Number(s);

function monthIndex(word: string): number | null {
  const w = word.toLowerCase();
  const i = MONTHS.indexOf(w);
  if (i >= 0) return i + 1;
  return MONTH_ALIASES[w] ?? null;
}

function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Nächster gegebener Wochentag ab heute (heute zählt mit). */
export function nextWeekday(today: string, wd: number): string {
  return addDays(today, (wd - weekdayOf(today) + 7) % 7);
}

/** Erster Tag des nächsten gegebenen Monats; im laufenden Monat: heute. */
export function nextMonthStart(today: string, month: number): string {
  const [y, m] = today.split('-').map(Number);
  if (m === month) return today;
  const year = month > m ? y : y + 1;
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

type Rule = { re: RegExp; apply: (m: RegExpMatchArray, r: QuickParse, today: string) => void };

const N = '(\\d{1,2}|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)';
const MONTH_RE =
  '(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|apr|jun|jul|aug|sept?|okt|nov|dez)';
const WD_RE = '(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)';

// Reihenfolge: spezifisch vor allgemein
const RULES: Rule[] = [
  { re: new RegExp(`\\b(?:jeden|jeweils im|im|ab)\\s+${MONTH_RE}\\b`, 'i'), apply: (m, r, t) => setYearly(r, t, monthIndex(m[1])!) },
  {
    re: new RegExp(`\\b(?:jedes jahr|jährlich|einmal im jahr)(?:\\s+im)?\\s+${MONTH_RE}\\b`, 'i'),
    apply: (m, r, t) => setYearly(r, t, monthIndex(m[1])!),
  },
  { re: /\b(?:jedes jahr|jährlich|einmal im jahr)\b/i, apply: (_, r) => setRepeat(r, 'month', 12) },
  { re: /\b(?:halbjährlich|alle halbe(?:n)? jahre?)\b/i, apply: (_, r) => setRepeat(r, 'month', 6) },
  { re: /\b(?:vierteljährlich|quartalsweise|jedes quartal)\b/i, apply: (_, r) => setRepeat(r, 'month', 3) },
  { re: new RegExp(`\\balle\\s+${N}\\s+monate?\\b`, 'i'), apply: (m, r) => setRepeat(r, 'month', num(m[1])) },
  { re: /\b(?:monatlich|jeden monat|einmal im monat)\b/i, apply: (_, r) => setRepeat(r, 'month', 1) },
  { re: new RegExp(`\\balle\\s+${N}\\s+wochen?\\b`, 'i'), apply: (m, r) => setRepeat(r, 'week', num(m[1])) },
  { re: /\b(?:zweiwöchentlich|vierzehntäglich|alle 14 tage)\b/i, apply: (_, r) => setRepeat(r, 'week', 2) },
  {
    re: new RegExp(`\\b(?:jeden|immer am)\\s+${WD_RE}\\b`, 'i'),
    apply: (m, r, t) => setWeekly(r, t, WEEKDAYS.indexOf(m[1].toLowerCase())),
  },
  { re: new RegExp(`\\b${WD_RE}s\\b`, 'i'), apply: (m, r, t) => setWeekly(r, t, WEEKDAYS.indexOf(m[1].toLowerCase())) },
  { re: /\b(?:wöchentlich|jede woche|einmal pro woche|einmal in der woche)\b/i, apply: (_, r) => setRepeat(r, 'week', 1) },
  { re: new RegExp(`\\balle\\s+${N}\\s+tage?\\b`, 'i'), apply: (m, r) => setRepeat(r, 'day', num(m[1])) },
  { re: /\b(?:täglich|jeden tag|jeden abend|jeden morgen)\b/i, apply: (_, r) => setRepeat(r, 'day', 1) },
  { re: /\beinmalig\b/i, apply: (_, r) => setRepeat(r, 'none', 1) },
  // Termine
  { re: /\bübermorgen\b/i, apply: (_, r, t) => (r.due_on = addDays(t, 2)) },
  { re: /\bmorgen\b/i, apply: (_, r, t) => (r.due_on = addDays(t, 1)) },
  { re: /\bheute\b/i, apply: (_, r, t) => (r.due_on = t) },
  { re: /\bnächste woche\b/i, apply: (_, r, t) => (r.due_on = addDays(t, 7)) },
  { re: new RegExp(`\\bam\\s+${WD_RE}\\b`, 'i'), apply: (m, r, t) => (r.due_on = nextWeekday(t, WEEKDAYS.indexOf(m[1].toLowerCase()))) },
  {
    re: /\b(?:am\s+)?(\d{1,2})\.\s?(\d{1,2})\.(\d{2,4})?(?=\s|$)/,
    apply: (m, r, t) => {
      const [ty] = t.split('-').map(Number);
      let y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ty;
      const iso = (yy: number) => `${yy}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      if (!m[3] && iso(y) < t) y += 1;
      r.due_on = iso(y);
    },
  },
];

// \b kennt keine Umlaute: eigene Wortgrenze für "übermorgen", "jährlich" usw.
const BOUNDARY = '(?:(?<![\\p{L}\\d])(?=[\\p{L}\\d])|(?<=[\\p{L}\\d])(?![\\p{L}\\d]))';
for (const rule of RULES) rule.re = new RegExp(rule.re.source.split('\\b').join(BOUNDARY), 'iu');

function setRepeat(r: QuickParse, unit: RepeatUnit, every: number) {
  r.repeat_unit = unit;
  r.repeat_every = Math.max(1, Math.min(unit === 'month' ? 24 : unit === 'week' ? 52 : 365, every || 1));
}
function setYearly(r: QuickParse, today: string, month: number) {
  setRepeat(r, 'month', 12);
  r.due_on = nextMonthStart(today, month);
}
function setWeekly(r: QuickParse, today: string, wd: number) {
  setRepeat(r, 'week', r.repeat_unit === 'week' ? r.repeat_every : 1);
  r.due_on = nextWeekday(today, wd);
}

/** Zerlegt die Eingabe. Unbekanntes bleibt im Titel. `names` = Vornamen im Haushalt für "für Ben" oder "@Ben". */
export function parseQuick(input: string, today: string, names: string[] = []): QuickParse {
  let text = ` ${input.trim()} `;
  const r: QuickParse = { title: '', repeat_unit: 'none', repeat_every: 1, due_on: today, assignee: null, found: [] };

  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = text.match(new RegExp(`(?:\\s(?:für|von)\\s+|\\s@)${esc}(?=[\\s,.!]|$)`, 'i'));
    if (m) {
      r.assignee = name;
      r.found.push(`für ${name}`);
      text = text.replace(m[0], ' ');
      break;
    }
  }

  // "alle 2 Wochen ab Montag": Häufigkeit und Wochentag kombinieren
  for (const rule of RULES) {
    const m = text.match(rule.re);
    if (!m) continue;
    rule.apply(m, r, today);
    r.found.push(m[0].trim());
    text = text.replace(m[0], ' ');
  }

  r.title = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!])/g, '$1')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '')
    .trim();
  r.title = r.title.charAt(0).toUpperCase() + r.title.slice(1);
  return r;
}

/** Kurztext für die Vorschau: "alle 2 Wochen" / "jedes Jahr" / "einmalig". */
export function repeatText(unit: RepeatUnit, every: number): string {
  if (unit === 'none') return 'einmalig';
  if (unit === 'day') return every === 1 ? 'täglich' : `alle ${every} Tage`;
  if (unit === 'week') return every === 1 ? 'wöchentlich' : `alle ${every} Wochen`;
  if (every === 12) return 'jedes Jahr';
  if (every === 6) return 'halbjährlich';
  if (every === 3) return 'vierteljährlich';
  return every === 1 ? 'monatlich' : `alle ${every} Monate`;
}
