/** Führt geprüfte Sprachbefehle aus (spec 27). Jede Änderung bringt ihr «Rückgängig» mit. */
import { queueCompletion } from '@/hooks/use-outbox';
import { getLang, tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { isNetworkError } from '@/lib/outbox';
import { splitNew } from '@/lib/shopping';
import { supabase, TASK_COLUMNS, type Household, type Member, type Task } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { cleanResult } from './clean';
import { describe, isKid, itemOf, memberOf, newTaskRow, routeOf, taskOf, taskPatch, type Described, type Source } from './plan';
import type { VoiceAction, VoiceRequest, VoiceResult } from './types';

export type Line = Described & { error?: string; route?: string; undo?: () => Promise<void> };

type DbError = { message: string } | null;
function check(error: DbError) {
  if (error) throw error;
}

export async function loadSource(household: Household, members: Member[], me: Member): Promise<Source> {
  const [tasks, shopping, todo] = await Promise.all([
    supabase
      .from('tasks')
      .select(TASK_COLUMNS)
      .eq('household_id', household.id)
      .is('archived_at', null)
      .is('done_at', null)
      .eq('module', 'chores')
      .order('due_on', { nullsFirst: false }),
    supabase.from('shopping_items').select('id, title').eq('household_id', household.id).is('checked_at', null).order('created_at'),
    // Die private To-do-Liste gibt es erst, wenn ihre Tabelle in der Datenbank ist
    supabase.from('todos').select('id').limit(1),
  ]);
  check(tasks.error);
  check(shopping.error);
  return {
    household,
    members,
    me,
    tasks: (tasks.data ?? []) as unknown as Task[],
    shopping: (shopping.data ?? []) as { id: string; title: string }[],
    todo: !todo.error,
    today: isoDate(new Date()),
    lang: getLang(),
  };
}

const AI_TIMEOUT = 28_000;
// Im Browser liegt die Funktion auf derselben Adresse wie die App
const API = `${typeof document === 'undefined' ? (process.env.EXPO_PUBLIC_WEB_URL ?? '').replace(/\/+$/, '') : ''}/api/voice`;

export type AiAnswer = { ok: true; result: VoiceResult } | { ok: false; reason: 'ultra_required' | 'limit' | 'failed' };

export async function askAi(household: string, req: VoiceRequest): Promise<AiAnswer> {
  const { data } = await supabase.auth.getSession();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), AI_TIMEOUT);
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token ?? '') },
      body: JSON.stringify({ household, ...req }),
      signal: stop.signal,
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) return { ok: false, reason: body.error === 'ultra_required' || body.error === 'limit' ? body.error : 'failed' };
    return { ok: true, result: cleanResult(body, req.context) };
  } catch {
    return { ok: false, reason: 'failed' };
  } finally {
    clearTimeout(timer);
  }
}

/** Nacheinander in der gesagten Reihenfolge; ein Fehler stoppt die übrigen nicht. */
export async function runActions(src: Source, actions: VoiceAction[]): Promise<Line[]> {
  const lines: Line[] = [];
  for (const a of actions) {
    const line: Line = describe(src, a);
    try {
      Object.assign(line, await runOne(src, a));
    } catch (e) {
      line.error = friendlyError(e);
    }
    lines.push(line);
  }
  return lines;
}

async function insertAll(table: string, rows: object[], undo: (ids: string[]) => PromiseLike<{ error: DbError }>): Promise<Partial<Line>> {
  const { data, error } = await supabase.from(table).insert(rows).select('id');
  check(error);
  const ids = (data ?? []).map((r) => r.id as string);
  return { undo: async () => check((await undo(ids)).error) };
}

async function runOne(src: Source, a: VoiceAction): Promise<Partial<Line>> {
  const now = () => new Date().toISOString();
  switch (a.type) {
    case 'create_task': {
      // Die Datenbank schiebt den Start auf den ersten passenden Wochentag: diesen Termin zeigen
      const { data, error } = await supabase.from('tasks').insert(newTaskRow(src, a)).select('id, due_on').single();
      check(error);
      const made = data as { id: string; due_on: string | null };
      return {
        detail: describe(src, { ...a, due: made.due_on }).detail,
        undo: async () => check((await supabase.from('tasks').update({ archived_at: now() }).eq('id', made.id)).error),
      };
    }
    case 'update_task': {
      const { patch, before } = taskPatch(src, a);
      const update = (row: Partial<Task>) => supabase.from('tasks').update(row).eq('id', taskOf(src, a.task).id);
      check((await update(patch)).error);
      return { undo: async () => check((await update(before)).error) };
    }
    case 'complete_task': {
      const t = taskOf(src, a.task);
      // Ämtli eines Kindes zählt für das Kind, sonst für die sprechende oder genannte Person
      const owner = src.members.find((m) => m.id === t.assignee_id);
      const member = memberOf(src, a.who)?.id ?? (owner && isKid(owner) ? owner.id : null);
      const { data, error } = await supabase.rpc('complete_task_once', { p_task_id: t.id, p_seen_due: t.due_on, p_member_id: member });
      if (error && isNetworkError(error)) {
        queueCompletion({ taskId: t.id, title: t.title, seenDue: t.due_on, memberId: member });
        return { detail: tr('Wird gesendet, sobald du online bist.') };
      }
      check(error);
      return {
        ...(member && member !== src.me.id ? { detail: src.members.find((m) => m.id === member)?.display_name ?? '' } : {}),
        undo: async () => check((await supabase.rpc('undo_completion', { p_completion_id: data })).error),
      };
    }
    case 'skip_task': {
      const id = taskOf(src, a.task).id;
      const { data, error } = await supabase.rpc('skip_task', { p_task_id: id });
      check(error);
      return { undo: async () => check((await supabase.from('tasks').update({ due_on: data }).eq('id', id)).error) };
    }
    case 'delete_task': {
      const set = (archived_at: string | null) => supabase.from('tasks').update({ archived_at }).eq('id', taskOf(src, a.task).id);
      check((await set(now())).error);
      return { undo: async () => check((await set(null)).error) };
    }
    case 'log_done': {
      const { data, error } = await supabase.rpc('log_done', {
        p_household_id: src.household.id,
        p_title: a.title,
        p_category: a.category,
        p_effort: a.effort,
        p_member_id: memberOf(src, a.who)?.id ?? null,
      });
      check(error);
      return { undo: async () => check((await supabase.rpc('undo_completion', { p_completion_id: data })).error) };
    }
    case 'add_shopping': {
      const { add, dup } = splitNew(a.items, src.shopping);
      const known = dup.length ? tr('Schon auf der Liste: {0}', dup.join(', ')) : '';
      if (add.length === 0) return { title: '', detail: known };
      const rows = add.map((title) => ({ household_id: src.household.id, list_id: null, title, created_by: src.me.id }));
      const done = await insertAll('shopping_items', rows, (ids) => supabase.from('shopping_items').delete().in('id', ids));
      return { ...done, title: add.join(', '), detail: known };
    }
    case 'check_shopping': {
      const ids = a.items.map((k) => itemOf(src, k).id);
      const set = (row: object) => supabase.from('shopping_items').update(row).in('id', ids);
      check((await set({ checked_at: now(), checked_by: src.me.id })).error);
      return { undo: async () => check((await set({ checked_at: null, checked_by: null })).error) };
    }
    case 'remove_shopping': {
      const ids = a.items.map((k) => itemOf(src, k).id);
      const { data, error } = await supabase.from('shopping_items').select('*').in('id', ids);
      check(error);
      check((await supabase.from('shopping_items').delete().in('id', ids)).error);
      return { undo: async () => check((await supabase.from('shopping_items').insert(data ?? [])).error) };
    }
    case 'add_todo':
      return insertAll(
        'todos',
        a.titles.map((title) => ({ household_id: src.household.id, member_id: src.me.id, title })),
        (ids) => supabase.from('todos').delete().in('id', ids),
      );
    case 'expense':
    case 'open':
      return { route: routeOf(a) ?? undefined };
  }
}

