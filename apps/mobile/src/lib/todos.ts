import { tr } from '../i18n';
import { formatDayShort } from './format';

/** spec 26: privates To-do, wahlweise mit einer Bitte um einen Gefallen an eine andere Person. */
export type Todo = {
  id: string;
  member_id: string;
  title: string;
  done_at: string | null;
  done_by: string | null;
  favor_to: string | null;
  favor_status: 'asked' | 'accepted' | 'declined' | null;
  created_at: string;
  /** spec 29: bis wann (freiwillig) */
  due_on?: string | null;
  /** spec 29: wann die Erinnerung kommt (freiwillig) */
  remind_at?: string | null;
};
export const TODO_COLUMNS = 'id, member_id, title, done_at, done_by, favor_to, favor_status, created_at, due_on, remind_at';
export const TODO_MAX = 200;

const DAY = 86_400_000;

/** Jemand ist gefragt oder hat zugesagt. Tritt die Person aus, ist favor_to leer und das To-do wieder frei. */
export function hasFavor(t: Todo): boolean {
  return !!t.favor_to && (t.favor_status === 'asked' || t.favor_status === 'accepted');
}

/** Bitten an mich, auf die ich noch nicht geantwortet habe. */
export function openRequests(rows: Todo[], meId?: string | null): Todo[] {
  return rows.filter((t) => !t.done_at && !!meId && t.favor_to === meId && t.favor_status === 'asked');
}

/** Was gerade bei mir liegt: Eigenes, das niemand übernommen hat, Zugesagtes und unbeantwortete Bitten. */
export function todoCount(rows: Todo[], meId?: string | null): number {
  if (!meId) return 0;
  return rows.filter((t) => !t.done_at && (t.member_id === meId ? !(t.favor_to && t.favor_status === 'accepted') : t.favor_to === meId)).length;
}

export type TodoGroups = {
  /** Bitten an mich ohne Antwort */
  requests: Todo[];
  /** Offen: Eigenes und zugesagte Gefallen, Neuestes zuoberst */
  open: Todo[];
  /** In den letzten 7 Tagen von jemandem für mich erledigt */
  doneForMe: Todo[];
  /** Übriges Erledigtes, zuletzt Erledigtes zuoberst */
  done: Todo[];
};

export function groupTodos(rows: Todo[], meId: string | null | undefined, now: Date = new Date()): TodoGroups {
  const weekAgo = new Date(now.getTime() - 7 * DAY).getTime();
  const recent = (t: Todo) => new Date(t.done_at!).getTime() >= weekAgo;
  const requests = openRequests(rows, meId);
  // spec 29: mit Datum zuerst, das nächste zuoberst; ohne Datum das Neueste zuoberst
  const open = rows.filter((t) => !t.done_at && !requests.includes(t)).sort(compareOpen);
  const finished = rows.filter((t) => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!));
  const doneForMe = finished.filter((t) => t.member_id === meId && !!t.done_by && t.done_by !== meId && recent(t));
  // Gefallen für andere verschwinden nach einer Woche von selbst: löschen kann sie nur, wem das To-do gehört
  const done = finished.filter((t) => !doneForMe.includes(t) && (t.member_id === meId || recent(t)));
  return { requests, open, doneForMe, done };
}

/** Nutzertest R13 E47 (spec G6): Gefallen, die jemand für mich erledigt hat und die ich auf dem Start noch nicht gesehen habe. */
export function favorsDoneForMe(rows: Todo[], meId: string | null | undefined, seenUntil: string | null): Todo[] {
  if (!meId) return [];
  return rows
    .filter((t) => t.member_id === meId && !!t.done_at && !!t.done_by && t.done_by !== meId && (!seenUntil || t.done_at > seenUntil))
    .sort((a, b) => b.done_at!.localeCompare(a.done_at!));
}

/** Eingabe in einzelne To-dos: jede Zeile eines. Kommas trennen nicht, sie gehören oft zum Gedanken. */
export function splitTodos(text: string): string[] {
  return text
    .split('\n')
    .map((t) => t.trim().replace(/^(?:[-*•]|\[[ xX]?\])\s+/, '').slice(0, TODO_MAX).trim())
    .filter(Boolean)
    .slice(0, 50);
}

/** Zweite Zeile unter einem To-do, nur wenn ein Gefallen im Spiel ist. */
export function favorHint(t: Todo, nameOf: (id: string | null) => string, meId?: string | null): string | null {
  if (t.member_id !== meId) return tr('Gefallen für {0}', nameOf(t.member_id));
  if (!t.favor_to) return null;
  const who = nameOf(t.favor_to);
  if (t.favor_status === 'asked') return tr('{0} ist gefragt', who);
  if (t.favor_status === 'accepted') return t.done_at ? null : tr('{0} übernimmt das für dich', who);
  return t.done_at ? null : tr('{0} kann gerade nicht', who);
}

// spec 29: To-do mit Datum und Erinnerung

function compareOpen(a: Todo, b: Todo): number {
  if (a.due_on && b.due_on) return a.due_on.localeCompare(b.due_on) || b.created_at.localeCompare(a.created_at);
  if (a.due_on) return -1;
  if (b.due_on) return 1;
  return b.created_at.localeCompare(a.created_at);
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};

export type DueChoice = 'none' | 'today' | 'tomorrow' | 'weekend' | 'nextweek';
/** Schnellwahl «Bis wann?» in ein Datum. Wochenende = nächster Samstag, nächste Woche = nächster Montag. */
export function dueFromChoice(choice: DueChoice, now: Date = new Date()): string | null {
  const today = isoDay(now);
  const wd = now.getDay(); // 0 = Sonntag
  if (choice === 'today') return today;
  if (choice === 'tomorrow') return plusDays(today, 1);
  if (choice === 'weekend') return plusDays(today, wd === 6 ? 1 : 6 - wd);
  if (choice === 'nextweek') return plusDays(today, ((8 - wd) % 7) || 7);
  return null;
}
export function choiceOfDue(due: string | null | undefined, now: Date = new Date()): DueChoice | null {
  if (!due) return 'none';
  const all: DueChoice[] = ['today', 'tomorrow', 'weekend', 'nextweek'];
  return all.find((c) => dueFromChoice(c, now) === due) ?? null;
}

export type RemindChoice = 'none' | 'soon' | 'morning' | 'evening';
/**
 * Erinnerung: am Tag um 8 Uhr, am Abend vorher um 19 Uhr oder (R15 E58) in einer Stunde, auf 5 Minuten gerundet.
 * Ortszeit des Geräts.
 */
export function remindFromChoice(due: string | null, choice: RemindChoice, now: Date = new Date()): string | null {
  if (!due || choice === 'none') return null;
  if (choice === 'soon') {
    const d = new Date(now.getTime() + 3_600_000);
    d.setSeconds(0, 0);
    d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5);
    return d.toISOString();
  }
  const d = choice === 'morning' ? new Date(`${due}T08:00:00`) : new Date(`${plusDays(due, -1)}T19:00:00`);
  return d.toISOString();
}
/** R15 E58: nur Zeiten anbieten, die noch kommen. «In 1 Stunde» gibt es, solange das To-do heute oder morgen fällig ist. */
export function remindChoices(due: string | null, now: Date = new Date()): RemindChoice[] {
  if (!due) return [];
  const future = (c: RemindChoice) => new Date(remindFromChoice(due, c, now)!).getTime() > now.getTime();
  const out: RemindChoice[] = ['none'];
  if (future('evening')) out.push('evening');
  if (future('morning')) out.push('morning');
  if (due <= plusDays(isoDay(now), 1)) out.push('soon');
  return out;
}
export function choiceOfRemind(due: string | null | undefined, remindAt: string | null | undefined): RemindChoice | null {
  if (!remindAt) return 'none';
  if (!due) return null;
  if (remindFromChoice(due, 'morning') === new Date(remindAt).toISOString()) return 'morning';
  if (remindFromChoice(due, 'evening') === new Date(remindAt).toISOString()) return 'evening';
  return null;
}
/** Text zu einer Erinnerung, die keiner Schnellwahl entspricht, z. B. «In 1 Stunde» von vorhin. */
export function remindText(remindAt: string, now: Date = new Date()): string {
  const d = new Date(remindAt);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.getTime() > now.getTime() ? tr('Erinnerung um {0}', time) : tr('Erinnerung um {0} ist vorbei', time);
}
/** Neues Datum: die Erinnerung wandert mit. Liegt sie dann in der Vergangenheit, die nächste noch mögliche Zeit nehmen. */
export function movedRemind(due: string | null, keep: RemindChoice, now: Date = new Date()): string | null {
  if (!due) return null;
  const options = remindChoices(due, now);
  const pick = options.includes(keep) ? keep : (['evening', 'morning', 'soon'] as RemindChoice[]).find((c) => options.includes(c));
  return pick ? remindFromChoice(due, pick, now) : null;
}

/** Kurzer Text zum Datum: «Heute», «Morgen», «Überfällig», sonst Wochentag und Datum. */
export function dueLabel(due: string | null | undefined, now: Date = new Date()): { text: string; late: boolean } | null {
  if (!due) return null;
  const today = isoDay(now);
  if (due < today) {
    // D28: «Wartet schon» allein wirkte abgeschnitten
    const days = Math.round((Date.parse(today) - Date.parse(due)) / 86400000);
    return { text: days <= 1 ? tr('Wartet seit gestern') : tr('Wartet seit {0} Tagen', days), late: true };
  }
  if (due === today) return { text: tr('Heute'), late: false };
  if (due === plusDays(today, 1)) return { text: tr('Morgen'), late: false };
  return { text: formatDayShort(due), late: false };
}

// R13 E49: jeder erledigte Gefallen bekommt sein eigenes Danke. Gemerkt wird auf dem Gerät, welche schon verdankt sind.
const FAVOR_THANKED = 'todo:favor-thanked';

/**
 * Danke-Titel für einen Gefallen, ohne den privaten Text. Die Datenbank nimmt pro Person und Titel nur ein Danke am Tag,
 * darum bekommt der zweite Gefallen am selben Tag einen anderen Titel.
 */
export function favorThanksTitle(names: [string, string, string], takenToday: string[]): string {
  const taken = new Set(takenToday.map((t) => t.toLowerCase()));
  const [first, second, numbered] = names;
  if (!taken.has(first.toLowerCase())) return first;
  if (!taken.has(second.toLowerCase())) return second;
  for (let n = 3; n < 100; n++) {
    const t = numbered.replace('{0}', String(n));
    if (!taken.has(t.toLowerCase())) return t;
  }
  return numbered.replace('{0}', String(Date.now() % 1000));
}

export function readThankedFavors(): string[] {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(FAVOR_THANKED);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markFavorThanked(id: string): void {
  try {
    const list = [id, ...readThankedFavors().filter((x) => x !== id)].slice(0, 100);
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(FAVOR_THANKED, JSON.stringify(list));
  } catch {
    // nicht speicherbar: Danke-Knopf bleibt sichtbar, ein zweites Danke lehnt die Datenbank ab
  }
}
