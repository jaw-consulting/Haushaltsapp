// Edge Function "delete-account" (S9 / D7): löscht das Konto der angemeldeten Person.
// 1. Belege von Haushalten entfernen, die mit dem Konto ganz verschwinden (sonst bleiben Dateien im Speicher):
//    Projekt-Anhänge, Kassenbelege (<haushalt>/kasse) und die eigenen Feedback-Bildschirmfotos (<uid>/ im Bucket feedback).
// 2. prepare_account_deletion() als die Person: Admin-Übergabe, Austritt, Haushalte ohne weitere Konten löschen.
//    Frühere Beiträge bleiben im Haushalt, ohne Personenbezug ("Ehemaliges Mitglied").
// 3. Login (auth.users) mit der Service-Rolle löschen.
// Aufruf aus der App mit dem Login-Token (supabase.functions.invoke), JWT-Prüfung bleibt eingeschaltet.
import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !auth.user) return json({ error: 'Nicht angemeldet.' }, 401);
  const uid = auth.user.id;

  // Haushalte, in denen sonst niemand ein Konto hat: deren Belege verschwinden mit
  const { data: mine } = await admin.from('members').select('household_id').eq('user_id', uid);
  const lonely: string[] = [];
  for (const m of mine ?? []) {
    const { count } = await admin
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', m.household_id)
      .not('user_id', 'is', null)
      .neq('user_id', uid);
    if ((count ?? 0) === 0) lonely.push(m.household_id);
  }
  if (lonely.length > 0) {
    const { data: files } = await admin.from('attachments').select('storage_path').in('household_id', lonely);
    const { data: receipts } = await admin
      .from('household_expenses')
      .select('receipt_path')
      .in('household_id', lonely)
      .not('receipt_path', 'is', null);
    const set = new Set<string>([
      ...(files ?? []).map((f) => f.storage_path as string),
      ...(receipts ?? []).map((r) => r.receipt_path as string),
    ]);
    for (const hid of lonely) {
      for (const dir of ['kasse', 'auto', 'einkauf', 'woche']) {
        const { data: folder } = await admin.storage.from('attachments').list(`${hid}/${dir}`, { limit: 1000 });
        for (const f of folder ?? []) if (f.id) set.add(`${hid}/${dir}/${f.name}`);
      }
    }
    const paths = [...set];
    for (let i = 0; i < paths.length; i += 100) {
      await admin.storage.from('attachments').remove(paths.slice(i, i + 100));
    }
  }

  // Eigene Feedback-Bildschirmfotos (Pfad <uid>/…); die Nachricht selbst bleibt ohne Bild
  const { data: shots } = await admin.storage.from('feedback').list(uid, { limit: 1000 });
  const shotPaths = (shots ?? []).filter((f) => f.id).map((f) => `${uid}/${f.name}`);
  for (let i = 0; i < shotPaths.length; i += 100) {
    await admin.storage.from('feedback').remove(shotPaths.slice(i, i + 100));
  }

  // Nutzertest R2 E28: Beim Löschen eines Haushalts verteilt ein Trigger die Ämtli der Mitglieder noch um
  // und scheitert dann am fehlenden Haushalt. Was ohnehin verschwindet, vorher leeren.
  for (const hid of lonely) {
    await admin.from('projects').update({ owner_id: null }).eq('household_id', hid);
    const { error: tErr } = await admin.from('tasks').delete().eq('household_id', hid);
    if (tErr) return json({ error: tErr.message }, 400);
    await admin.from('areas').update({ member_id: null }).eq('household_id', hid);
  }

  // Als die Person ausführen, damit auth.uid() stimmt
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { error: prepError } = await asUser.rpc('prepare_account_deletion');
  if (prepError) return json({ error: prepError.message }, 400);

  const { error: delError } = await admin.auth.admin.deleteUser(uid);
  if (delError) return json({ error: delError.message }, 500);
  return json({ ok: true });
});
