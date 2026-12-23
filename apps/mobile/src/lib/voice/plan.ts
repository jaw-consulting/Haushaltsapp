/** Von den Listen des Haushalts zum Kontext für die Erkennung, und von Aktionen zu Datenbankzeilen und Texten. Reine Logik, testbar. */
import { tr, type Lang } from '../../i18n';
import { money2 } from '../kasse';
import type { Household, Member, Task } from '../supabase';
import { dueLabel, repeatLabel } from '../tasks';
import { MAX_SHOPPING, MAX_TASKS, type VoiceAction, type VoiceContext, type VoiceScreen } from './types';

/** Alles, was für einen Befehl geladen wird */
export type Source = {
  household: Household;
  members: Member[];
  me: Member;
  tasks: Task[];
  shopping: { id: string; title: string }[];
  todo: boolean;
  today: string;
  lang: Lang;
};

export const isKid = (m: Member) => !m.user_id && !m.is_adult;
const index = (key: string) => Number(key.slice(1)) - 1;
export const memberOf = (src: Source, key: string | null) => (key ? src.members[index(key)] : undefined);
export const taskOf = (src: Source, key: string) => src.tasks[index(key)];
export const itemOf = (src: Source, key: string) => src.shopping[index(key)];

export function buildContext(src: Source): VoiceContext {
  const keyOf = (id: string) => `m${src.members.findIndex((m) => m.id === id) + 1}`;
  return {
    today: src.today,
    lang: src.lang,
    me: keyOf(src.me.id),
    members: src.members.map((m, i) => ({ key: `m${i + 1}`, name: m.display_name, child: isKid(m) })),
    tasks: src.tasks.slice(0, MAX_TASKS).map((t, i) => ({
      key: `t${i + 1}`,
      title: t.title,
      due: t.due_on,
      who: (t.assignment === 'all' ? t.rotation_ids : t.assignee_id ? [t.assignee_id] : []).map(keyOf).filter((k) => k !== 'm0'),
      repeat: repeatLabel(t.repeat_unit, t.repeat_every, t.repeat_weekdays),
    })),
    shopping: src.shopping.slice(0, MAX_SHOPPING).map((s, i) => ({ key: `s${i + 1}`, title: s.title })),
    todo: src.todo,
    finances: src.household.enabled_modules.includes('savings'),
  };
}

/** Zuständigkeit wie im Formular (task/edit.tsx): niemand = offen, eine Person, mehrere gemeinsam oder der Reihe nach. */
export function assignmentRow(src: Source, who: string[], inTurn: boolean): Pick<Task, 'assignment' | 'assignee_id' | 'rotation_ids'> {
  let ids = who.map((k) => memberOf(src, k)?.id).filter((id): id is string => !!id);
  if (ids.length === 0 && src.members.length === 1) ids = [src.me.id];
  const adults = src.members.filter((m) => m.share_weight > 0).map((m) => m.id);
  const everyone = ids.length === adults.length && adults.every((a) => ids.includes(a));
  if (ids.length === 0) return { assignment: 'open', assignee_id: null, rotation_ids: [] };
  if (ids.length === 1) return { assignment: 'person', assignee_id: ids[0], rotation_ids: [] };
  if (inTurn) return { assignment: 'rotate', assignee_id: ids[0], rotation_ids: ids };
  return { assignment: 'all', assignee_id: null, rotation_ids: everyone ? [] : ids };
}

export function newTaskRow(src: Source, a: Extract<VoiceAction, { type: 'create_task' }>) {
  return {
    household_id: src.household.id,
    title: a.title,
    category: a.category,
    effort: a.effort,
    priority: a.priority,
    ...assignmentRow(src, a.who, a.in_turn),
    area_id: null,
    repeat_unit: a.repeat.unit,
    repeat_every: a.repeat.every,
    repeat_weekdays: a.repeat.weekdays,
    due_on: a.due,
  };
}

/** Nur die geänderten Felder; `before` stellt sie wieder her. */
export function taskPatch(src: Source, a: Extract<VoiceAction, { type: 'update_task' }>): { patch: Partial<Task>; before: Partial<Task> } {
  const t = taskOf(src, a.task);
  const patch: Partial<Task> = {};
  if (a.title) patch.title = a.title;
  if (a.priority) patch.priority = a.priority;
  if (a.who) Object.assign(patch, assignmentRow(src, a.who, a.in_turn), { stand_in_for: null, area_id: null });
  if (a.repeat) {
    Object.assign(patch, { repeat_unit: a.repeat.unit, repeat_every: a.repeat.every, repeat_weekdays: a.repeat.weekdays });
    // Neue Wochentage gelten ab heute, Wiederkehrendes braucht ein Datum
    if (a.repeat.unit !== 'none' && (!t.due_on || a.repeat.weekdays.length > 0)) patch.due_on = src.today;
  }
  if (a.due) patch.due_on = a.due;
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, t[k as keyof Task] ?? (k === 'repeat_weekdays' ? [] : null)])) as Partial<Task>;
  return { patch, before };
}

function names(src: Source, keys: string[]): string {
  return keys.map((k) => (memberOf(src, k)?.id === src.me.id ? tr('Du') : (memberOf(src, k)?.display_name ?? ''))).filter(Boolean).join(', ');
}

const priorityText = (p: 1 | 2 | 3 | null) => (p ? tr('Prio {0}', p) : '');

export const SCREEN_ROUTES: Record<VoiceScreen, string> = {
  start: '/',
  tasks: '/tasks',
  todo: '/todo',
  shopping: '/shopping',
  finances: '/savings',
  projects: '/projects',
  kids: '/kids',
  thanks: '/thanks',
  absence: '/absence',
  members: '/members',
  stats: '/stats',
  settings: '/settings',
  help: '/support',
};

export type Described = { label: string; title: string; detail: string };

/** Eine Zeile je Aktion, für die Nachfrage vor dem Löschen und für das Ergebnis. */
export function describe(src: Source, a: VoiceAction): Described {
  const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
  const multi = src.members.length > 1;
  switch (a.type) {
    case 'create_task':
      return {
        label: tr('Neues Ämtli'),
        title: a.title,
        detail: join(
          a.repeat.unit === 'none' ? '' : repeatLabel(a.repeat.unit, a.repeat.every, a.repeat.weekdays),
          dueLabel(a.due, src.today),
          !multi ? '' : a.who.length ? names(src, a.who) + (a.in_turn && a.who.length > 1 ? ` (${tr('Der Reihe nach')})` : '') : tr('offen für alle'),
          priorityText(a.priority),
        ),
      };
    case 'update_task':
      return {
        label: tr('Geändert'),
        title: a.title || taskOf(src, a.task).title,
        detail: join(
          a.repeat ? repeatLabel(a.repeat.unit, a.repeat.every, a.repeat.weekdays) : '',
          a.due ? dueLabel(a.due, src.today) : '',
          a.who ? (a.who.length ? names(src, a.who) + (a.in_turn && a.who.length > 1 ? ` (${tr('Der Reihe nach')})` : '') : tr('offen für alle')) : '',
          priorityText(a.priority),
        ),
      };
    case 'complete_task':
      return { label: tr('Erledigt'), title: taskOf(src, a.task).title, detail: a.who ? names(src, [a.who]) : '' };
    case 'skip_task':
      return { label: tr('Diesmal ausgelassen'), title: taskOf(src, a.task).title, detail: '' };
    case 'delete_task':
      return { label: tr('Gelöscht'), title: taskOf(src, a.task).title, detail: '' };
    case 'log_done':
      return { label: tr('Erledigt'), title: a.title, detail: a.who ? names(src, [a.who]) : '' };
    case 'add_shopping':
      return { label: tr('Auf die Einkaufsliste'), title: a.items.join(', '), detail: '' };
    case 'check_shopping':
      return { label: tr('Gekauft'), title: a.items.map((k) => itemOf(src, k).title).join(', '), detail: '' };
    case 'remove_shopping':
      return { label: tr('Von der Einkaufsliste genommen'), title: a.items.map((k) => itemOf(src, k).title).join(', '), detail: '' };
    case 'add_todo':
      return { label: tr('To-do, nur für dich'), title: a.titles.join(', '), detail: '' };
    case 'expense':
      return { label: tr('Ausgabe, noch nicht gespeichert'), title: a.title || tr('Ausgabe'), detail: a.amount ? money2(a.amount) : '' };
    case 'open':
      return { label: tr('Öffnen'), title: '', detail: '' };
  }
}

/** Vor dem Ausführen: «Löschen» statt «Gelöscht» */
export function describePlan(src: Source, a: VoiceAction): Described {
  const label = { update_task: tr('Ändern'), complete_task: tr('Abhaken'), skip_task: tr('Diesmal auslassen'), delete_task: tr('Löschen') }[a.type as string];
  const d = describe(src, a);
  return label ? { ...d, label } : d;
}

/** Ziel für Aktionen, die nur etwas öffnen */
export function routeOf(a: VoiceAction): string | null {
  if (a.type === 'open') return SCREEN_ROUTES[a.screen];
  if (a.type !== 'expense') return null;
  const q = new URLSearchParams({ title: a.title, category: a.category });
  if (a.amount) q.set('amount', a.amount.toFixed(2));
  return `/kasse/expense?${q.toString()}`;
}
