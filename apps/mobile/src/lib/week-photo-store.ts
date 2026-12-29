import { supabase } from './supabase';
import type { PickedFile } from './upload';
import { namesOfWeek, pickWeekPhoto, weekPhotoDir } from './week-photo';

async function list(householdId: string, week: string): Promise<string[]> {
  const { data } = await supabase.storage.from('attachments').list(weekPhotoDir(householdId), { limit: 100, search: week });
  return (data ?? []).map((f) => f.name);
}

/** Pfad des Fotos der Woche oder null. */
export async function findWeekPhoto(householdId: string, week: string): Promise<string | null> {
  const name = pickWeekPhoto(await list(householdId, week), week);
  return name ? `${weekPhotoDir(householdId)}/${name}` : null;
}

export async function saveWeekPhoto(householdId: string, week: string, file: PickedFile): Promise<{ error: { message: string } | null; path: string | null }> {
  const old = namesOfWeek(await list(householdId, week), week);
  const body = await (await fetch(file.uri)).arrayBuffer();
  // Zeitstempel im Namen, damit das neuste beim Sortieren hinten steht
  const path = `${weekPhotoDir(householdId)}/${week}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
  const up = await supabase.storage.from('attachments').upload(path, body, { contentType: file.mime || 'image/jpeg', upsert: false });
  if (up.error) return { error: up.error, path: null };
  const stale = old.map((n) => `${weekPhotoDir(householdId)}/${n}`).filter((p) => p !== path);
  if (stale.length) await supabase.storage.from('attachments').remove(stale);
  return { error: null, path };
}

export async function removeWeekPhoto(path: string) {
  await supabase.storage.from('attachments').remove([path]);
}
