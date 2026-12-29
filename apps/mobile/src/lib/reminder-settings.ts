import { getLang } from '../i18n';
import { supabase } from './supabase';
import { REMINDER_DEFAULT, type ReminderSettings } from './reminder-times';
import type { ReminderLang } from './reminders';

export * from './reminder-times';
const COLUMNS = Object.keys(REMINDER_DEFAULT).join(', ');

export async function loadReminderSettings(userId: string): Promise<ReminderSettings> {
  const { data } = await supabase.from('profiles').select(COLUMNS).eq('user_id', userId).maybeSingle();
  const row = (data ?? {}) as Partial<ReminderSettings>;
  return { ...REMINDER_DEFAULT, ...Object.fromEntries(Object.entries(row).filter(([k, v]) => k in REMINDER_DEFAULT && v != null)) };
}

const listeners = new Set<() => void>();
export function onReminderSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export async function saveReminderSettings(userId: string, patch: Partial<ReminderSettings>) {
  const { error } = await supabase.from('profiles').upsert({ user_id: userId, lang: reminderLang(), ...patch });
  if (!error) listeners.forEach((l) => l());
  return error;
}

export const reminderLang = (): ReminderLang => getLang();

/** Der Server schreibt in der Sprache, die in der App gewählt ist. */
export async function syncReminderLang(userId: string) {
  const lang = reminderLang();
  await supabase.from('profiles').update({ lang }).eq('user_id', userId).neq('lang', lang);
}

