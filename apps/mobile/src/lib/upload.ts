import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { fileExtension } from './projects';
import { supabase } from './supabase';

export type PickedFile = { uri: string; name: string; mime: string; size: number };

export async function takePhoto(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.fileName ?? 'Foto.jpg', mime: a.mimeType ?? 'image/jpeg', size: a.fileSize ?? 0 };
}

export async function pickFile(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.name, mime: a.mimeType ?? 'application/octet-stream', size: a.size ?? 0 };
}

/** Lädt eine Datei in den privaten Bucket und legt den Eintrag in `attachments` an. */
export async function uploadAttachment(householdId: string, projectId: string, expenseId: string | null, file: PickedFile) {
  return (await uploadProjectFile(householdId, projectId, file, { expenseId })).error;
}

/** Wie uploadAttachment, liefert zusätzlich die id (Pläne, Fotos im Projekt-Feed). */
export async function uploadProjectFile(
  householdId: string,
  projectId: string,
  file: PickedFile,
  opts: { expenseId?: string | null; kind?: 'file' | 'plan' | 'photo'; caption?: string | null } = {},
): Promise<{ error: { message: string } | null; id: string | null }> {
  const body = await (await fetch(file.uri)).arrayBuffer();
  const size = file.size || body.byteLength;
  const path = `${householdId}/${projectId}/${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}.${fileExtension(file.name, file.mime)}`;
  const up = await supabase.storage.from('attachments').upload(path, body, { contentType: file.mime, upsert: false });
  if (up.error) return { error: up.error, id: null };
  const { data, error } = await supabase
    .from('attachments')
    .insert({
      household_id: householdId,
      project_id: projectId,
      expense_id: opts.expenseId ?? null,
      storage_path: path,
      file_name: file.name.slice(0, 200),
      mime_type: file.mime,
      size_bytes: size,
      ...(opts.kind ? { kind: opts.kind } : {}),
      ...(opts.caption ? { caption: opts.caption.slice(0, 200) } : {}),
    })
    .select('id')
    .single();
  if (error) await supabase.storage.from('attachments').remove([path]);
  return { error, id: (data as { id: string } | null)?.id ?? null };
}

/** Kurzlebige Adresse zum Anzeigen eines Anhangs. */
export async function signedUrl(path: string, seconds = 600): Promise<string | null> {
  const { data } = await supabase.storage.from('attachments').createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

/** Bild aus der Mediathek (z. B. ein Screenshot für Feedback). */
export async function pickImage(): Promise<PickedFile | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.fileName ?? 'Bild.jpg', mime: a.mimeType ?? 'image/jpeg', size: a.fileSize ?? 0 };
}

/** K2: Beleg-Foto der Haushaltskasse. Pfad <haushalt>/kasse/<id>.<endung>, gratis (ohne Plus). */
export async function uploadReceipt(
  householdId: string,
  file: PickedFile,
  folder: 'kasse' | 'auto' = 'kasse',
): Promise<{ error: { message: string } | null; path: string | null }> {
  const body = await (await fetch(file.uri)).arrayBuffer();
  const path = `${householdId}/${folder}/${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}.${fileExtension(file.name, file.mime)}`;
  const up = await supabase.storage.from('attachments').upload(path, body, { contentType: file.mime, upsert: false });
  return up.error ? { error: up.error, path: null } : { error: null, path };
}

export async function removeReceipt(path: string) {
  await supabase.storage.from('attachments').remove([path]);
}
