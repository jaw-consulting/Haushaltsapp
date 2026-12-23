/** Prüft Aktionen, bevor sie etwas ändern: nur bekannte Schlüssel, gültige Daten, sinnvolle Grenzen. Reine Logik, testbar. */
import type { Category, Effort, RepeatUnit } from '../tasks';
import { CASH_KEYS, CATEGORY_KEYS, SCREENS, type Repeat, type VoiceAction, type VoiceContext, type VoiceResult, type VoiceScreen } from './types';

type Raw = Record<string, unknown>;
const MAX_ACTIONS = 25;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const uniq = <T>(a: T[]) => [...new Set(a)];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function validDate(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

function priorityFrom(v: unknown): 1 | 2 | 3 | null {
  return v === 1 || v === 2 || v === 3 ? v : null;
}

function repeatFrom(v: unknown): Repeat | null {
  const r = v as Raw | null;
  const units: RepeatUnit[] = ['none', 'day', 'week', 'month', 'year'];
  const unit = units.find((u) => u === r?.unit);
  if (!r || !unit) return null;
  const every = Number.isInteger(r.every) ? Math.max(1, Math.min(99, r.every as number)) : 1;
  const weekdays = unit === 'week' ? uniq(list(r.weekdays).filter((d): d is number => Number.isInteger(d) && (d as number) >= 1 && (d as number) <= 7)).sort() : [];
  return { unit, every: unit === 'none' ? 1 : every, weekdays };
}

export function cleanResult(raw: unknown, ctx: VoiceContext): VoiceResult {
  const r = (raw ?? {}) as Raw;
  const members = new Set(ctx.members.map((m) => m.key));
  const tasks = new Set(ctx.tasks.map((t) => t.key));
  const items = new Set(ctx.shopping.map((s) => s.key));
  const people = (v: unknown) => uniq(list(v).filter((k): k is string => typeof k === 'string' && members.has(k)));
  const person = (v: unknown) => (typeof v === 'string' && members.has(v) ? v : null);
  const category = (v: unknown): Category => CATEGORY_KEYS.find((c) => c === v) ?? 'other';
  const effort = (v: unknown): Effort => (v === 'm' || v === 'l' ? v : 's');

  function one(v: unknown): VoiceAction | null {
    const a = (v ?? {}) as Raw;
    const task = typeof a.task === 'string' && tasks.has(a.task) ? a.task : null;
    switch (a.type) {
      case 'create_task': {
        const title = capital(str(a.title, 80));
        if (!title) return null;
        const repeat = repeatFrom(a.repeat) ?? { unit: 'none', every: 1, weekdays: [] };
        const due = validDate(a.due);
        return {
          type: 'create_task',
          title,
          who: people(a.who),
          in_turn: a.in_turn === true,
          repeat,
          // Wiederkehrendes braucht in der Datenbank ein Startdatum
          due: due ?? (repeat.unit === 'none' ? null : ctx.today),
          priority: priorityFrom(a.priority),
          category: category(a.category),
          effort: effort(a.effort),
        };
      }
      case 'update_task': {
        if (!task) return null;
        const u = {
          type: 'update_task' as const,
          task,
          title: capital(str(a.title, 80)),
          who: Array.isArray(a.who) ? people(a.who) : null,
          in_turn: a.in_turn === true,
          due: validDate(a.due),
          repeat: repeatFrom(a.repeat),
          priority: priorityFrom(a.priority),
        };
        // Unbekannte Person darf ein Ämtli nicht auf «offen» setzen
        if (u.who && u.who.length === 0 && list(a.who).length > 0) u.who = null;
        return u.title || u.who || u.due || u.repeat || u.priority ? u : null;
      }
      case 'complete_task':
        return task ? { type: 'complete_task', task, who: person(a.who) } : null;
      case 'skip_task':
      case 'delete_task':
        return task ? { type: a.type, task } : null;
      case 'log_done': {
        const title = capital(str(a.title, 80));
        return title ? { type: 'log_done', title, who: person(a.who), category: category(a.category), effort: effort(a.effort) } : null;
      }
      case 'add_shopping': {
        const titles = uniq(list(a.items).map((x) => capital(str(x, 80))).filter(Boolean)).slice(0, 30);
        return titles.length ? { type: 'add_shopping', items: titles } : null;
      }
      case 'check_shopping':
      case 'remove_shopping': {
        const keys = uniq(list(a.items).filter((k): k is string => typeof k === 'string' && items.has(k)));
        return keys.length ? { type: a.type, items: keys } : null;
      }
      case 'add_todo': {
        const titles = uniq(list(a.titles).map((x) => capital(str(x, 200))).filter(Boolean)).slice(0, 20);
        return ctx.todo && titles.length ? { type: 'add_todo', titles } : null;
      }
      case 'expense': {
        const amount = typeof a.amount === 'number' && a.amount > 0 && a.amount < 1_000_000 ? Math.round(a.amount * 100) / 100 : null;
        const cat = CASH_KEYS.find((c) => c === a.category) ?? 'other';
        return ctx.finances ? { type: 'expense', title: capital(str(a.title, 80)), amount, category: cat } : null;
      }
      case 'open': {
        const screen = SCREENS.find((s) => s === a.screen) as VoiceScreen | undefined;
        return screen && (screen !== 'todo' || ctx.todo) ? { type: 'open', screen } : null;
      }
      default:
        return null;
    }
  }

  const actions: VoiceAction[] = [];
  const seen = new Set<string>();
  for (const x of list(r.actions).slice(0, MAX_ACTIONS)) {
    const a = one(x);
    const id = JSON.stringify(a);
    if (!a || seen.has(id)) continue;
    seen.add(id);
    actions.push(a);
  }
  return { actions, say: str(r.say, 600), question: str(r.question, 300) };
}

/** Löschen und grössere Umbauten zuerst zeigen: ein Hörfehler soll nichts verschwinden lassen. */
export function needsConfirm(actions: VoiceAction[]): boolean {
  if (actions.some((a) => a.type === 'delete_task')) return true;
  return actions.filter((a) => a.type === 'update_task' || a.type === 'complete_task' || a.type === 'skip_task').length > 3;
}
