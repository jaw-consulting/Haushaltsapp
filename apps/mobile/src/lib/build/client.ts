/** KI-Entwurf (spec 32): Kontingent lesen, Auftrag speichern und die Netlify-Funktion anstossen. */
import { useCallback, useEffect, useState } from 'react';

import { getLang, tr } from '@/i18n';
import type { Drawing } from '@/lib/bauplaner';
import { friendlyError } from '@/lib/errors';
import type { ProjectCategory } from '@/lib/planner';
import { supabase } from '@/lib/supabase';
import { uploadProjectFile, type PickedFile } from '@/lib/upload';
import { nameFromAsk, newJob, writeBuild, type BuildDoc, type BuildErrorCode } from './model';

export type BuildQuota = { active: boolean; left: number };
/** null = noch nicht geladen oder in der Datenbank nicht eingerichtet: dann zeigt die App den KI-Entwurf nicht */
export function useBuildQuota(householdId: string | undefined): { quota: BuildQuota | null; loaded: boolean; reload: () => void } {
  const [state, setState] = useState<{ quota: BuildQuota | null; loaded: boolean }>({ quota: null, loaded: false });
  const load = useCallback(async () => {
    if (!householdId) return null;
    const { data, error } = await supabase.rpc('build_state', { p_household_id: householdId });
    const v = data as BuildQuota | null;
    return error || typeof v?.active !== 'boolean' ? null : v;
  }, [householdId]);
  useEffect(() => {
    let alive = true;
    load().then((quota) => alive && setState({ quota, loaded: true }));
    return () => {
      alive = false;
    };
  }, [load]);
  const reload = useCallback(() => {
    load().then((quota) => quota && setState({ quota, loaded: true }));
  }, [load]);
  return { ...state, reload };
}

export function errorText(code: BuildErrorCode): string {
  switch (code) {
    case 'ultra_required':
      return tr('Der KI-Entwurf gehört zum Abo Ultra.');
    case 'limit':
      return tr('Die KI-Entwürfe für diesen Monat sind aufgebraucht. Am 1. geht es weiter.');
    case 'refused':
      return tr('Das kann die KI nicht entwerfen. Beschreibe es anders.');
    case 'empty':
      return tr('Daraus konnte die KI nichts bauen. Beschreibe das Objekt und seine Masse genauer.');
    case 'failed':
      return tr('Das hat nicht geklappt. Versuche es nochmals.');
  }
}

// Im Browser liegt die Funktion auf derselben Adresse wie die App
const API = `${typeof document === 'undefined' ? (process.env.EXPO_PUBLIC_WEB_URL ?? '').replace(/\/+$/, '') : ''}/api/build`;

export const saveBuild = (id: string, doc: BuildDoc) => supabase.from('drawings').update({ shapes: writeBuild(doc) }).eq('id', id);

type Target = Pick<Drawing, 'id' | 'project_id'> & { household_id: string };
/** Auftrag speichern und losschicken. Das Ergebnis schreibt der Server in die Zeichnung. Gibt den neuen Stand oder einen Fehlertext zurück. */
export async function startJob(target: Target, doc: BuildDoc, ask: string, photo: PickedFile | null): Promise<{ doc: BuildDoc } | { error: string }> {
  let photoId: string | null = null;
  if (photo) {
    const up = await uploadProjectFile(target.household_id, target.project_id, photo, { kind: 'photo' });
    if (up.error) return { error: friendlyError(up.error) };
    photoId = up.id;
  }
  const job = newJob(ask, photoId);
  const waiting: BuildDoc = { ...doc, head: { ...doc.head, busy: job, err: null } };
  const saved = await saveBuild(target.id, waiting);
  if (saved.error) return { error: friendlyError(saved.error) };
  try {
    const { data } = await supabase.auth.getSession();
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token ?? '') },
      body: JSON.stringify({ drawing: target.id, job: job.id, lang: getLang() }),
    });
    // Hintergrund-Funktion: nur 202 heisst angenommen
    if (res.status !== 202) throw new Error(String(res.status));
    return { doc: waiting };
  } catch {
    const failed: BuildDoc = { ...doc, head: { ...doc.head, busy: null, err: { code: 'failed', ask } } };
    await saveBuild(target.id, failed);
    return { doc: failed };
  }
}

/** Neuer Entwurf: legt wenn nötig ein Projekt an, dann die Zeichnung, dann den Auftrag. */
export async function createBuild(
  o: { householdId: string; ownerId: string | null; projectId: string | null; category: ProjectCategory; ask: string; photo: PickedFile | null },
): Promise<{ id: string; projectId: string } | { error: string }> {
  const title = nameFromAsk(o.ask) || tr('KI-Entwurf');
  let projectId = o.projectId;
  if (!projectId) {
    const p = await supabase.from('projects').insert({ household_id: o.householdId, title, category: o.category, status: 'planned', owner_id: o.ownerId }).select('id').single();
    if (p.error || !p.data) return { error: friendlyError(p.error) };
    projectId = (p.data as { id: string }).id;
  }
  const empty: BuildDoc = { head: { t: 'build', at: 0, busy: null, err: null }, versions: [] };
  const d = await supabase.from('drawings').insert({ household_id: o.householdId, project_id: projectId, title, shapes: writeBuild(empty) }).select('id').single();
  if (d.error || !d.data) return { error: friendlyError(d.error) };
  const id = (d.data as { id: string }).id;
  const started = await startJob({ id, project_id: projectId, household_id: o.householdId }, empty, o.ask, o.photo);
  return 'error' in started ? started : { id, projectId };
}
