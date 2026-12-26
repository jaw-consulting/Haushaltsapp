/**
 * KI-Entwurf im Bauplaner (spec 32), nur für Haushalte mit «Ultra». Ein Entwurf braucht oft länger als eine Minute, darum
 * läuft die Funktion im Hintergrund (Netlify antwortet sofort mit 202) und schreibt das Ergebnis mit dem Login der Person in
 * die Zeichnung. So darf man die App unterdessen schliessen. Zugang zur KI wie bei voice.mts über das Netlify AI Gateway.
 * Wunsch und Foto werden nicht protokolliert.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '@netlify/functions';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { addVersion, cleanBuild, currentBuild, jobExpired, readBuild, writeBuild, type Build, type BuildDoc, type BuildErrorCode } from '../../src/lib/build/model';
import { looseParts } from '../../src/lib/build/solid';
import { buildMessage, parseBuildRequest, repairMessage, SCHEMA, SYSTEM } from '../build-ai';

const MODEL = process.env.BUILD_MODEL || 'claude-opus-5-6';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
const MAX_PHOTO = 3_500_000;

class Stop extends Error {
  constructor(public code: BuildErrorCode, public note = '') {
    super(code);
  }
}

async function photoBlock(db: SupabaseClient, id: string): Promise<Anthropic.ImageBlockParam | null> {
  const { data } = await db.from('attachments').select('storage_path, mime_type').eq('id', id).maybeSingle();
  const type = PHOTO_TYPES.find((t) => t === data?.mime_type);
  if (!data || !type) return null;
  const file = await db.storage.from('attachments').download(data.storage_path);
  if (!file.data || file.data.size > MAX_PHOTO) return null;
  return { type: 'image', source: { type: 'base64', media_type: type, data: Buffer.from(await file.data.arrayBuffer()).toString('base64') } };
}

async function design(messages: Anthropic.MessageParam[]): Promise<{ build: Build; content: Anthropic.ContentBlock[] }> {
  const message = await new Anthropic({ timeout: 240_000, maxRetries: 1 }).messages
    .stream({ model: MODEL, max_tokens: 32_000, system: SYSTEM, messages, output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } } })
    .finalMessage();
  // Für die Kostenrechnung: nur Zahlen
  console.log('build:', MODEL, message.usage.input_tokens, message.usage.output_tokens, message.stop_reason);
  if (message.stop_reason === 'refusal') throw new Stop('refused');
  if (message.stop_reason !== 'end_turn') throw new Stop('failed');
  const raw = JSON.parse(message.content.filter((b) => b.type === 'text').at(-1)?.text ?? 'null') as { note?: unknown } | null;
  const build = cleanBuild(raw);
  if (!build) throw new Stop('empty', typeof raw?.note === 'string' ? raw.note.slice(0, 600) : '');
  return { build, content: message.content };
}

async function run(db: SupabaseClient, household: string, doc: BuildDoc, lang: string): Promise<Build> {
  const job = doc.head.busy!;
  // Mitgliedschaft, Ultra und Monatsgrenze prüft die Datenbank
  const { data: allowed, error } = await db.rpc('use_build', { p_household_id: household });
  if (error) throw new Stop('failed');
  if (allowed !== 'ok') throw new Stop(allowed === 'limit' ? 'limit' : 'ultra_required');

  const photo = job.photo ? await photoBlock(db, job.photo) : null;
  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: [...(photo ? [photo] : []), { type: 'text', text: buildMessage(job.ask, lang, currentBuild(doc), !!photo) }] },
  ];
  const first = await design(messages);
  const repair = repairMessage(first.build);
  if (!repair) return first.build;
  // Höchstens eine Nachbesserung. Klappt sie nicht, gilt der erste Entwurf.
  try {
    const second = await design([...messages, { role: 'assistant', content: first.content }, { role: 'user', content: repair }]);
    return looseParts(second.build).length < looseParts(first.build).length ? second.build : first.build;
  } catch (e) {
    report(e);
    return first.build;
  }
}

/** Nur die Art des Fehlers, nie den Inhalt */
const report = (e: unknown) => console.error('build:', e instanceof Stop ? e.code : e instanceof Anthropic.APIError ? `API ${e.status}` : e instanceof Error ? e.name : 'unbekannt');

export default async (req: Request) => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const auth = req.headers.get('authorization') ?? '';
  const input = parseBuildRequest(await req.json().catch(() => null));
  if (!url || !key || !input || !/^Bearer .{20,}/.test(auth)) return;

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth } } });
  const load = async () => {
    const { data } = await db.from('drawings').select('household_id, title, shapes').eq('id', input.drawing).maybeSingle();
    const doc = readBuild(data?.shapes);
    // Nur der Auftrag, der noch wartet: abgebrochene, erledigte und wiederholte Aufrufe kosten nichts
    return data && doc?.head.busy?.id === input.job && !jobExpired(doc.head.busy) ? { household: data.household_id as string, title: data.title as string, doc } : null;
  };
  try {
    const start = await load();
    if (!start) return;
    let build: Build | null = null;
    let stop: Stop | null = null;
    try {
      build = await run(db, start.household, start.doc, input.lang);
    } catch (e) {
      report(e);
      stop = e instanceof Stop ? e : new Stop('failed');
    }
    const now = await load();
    if (!now) return;
    const ask = now.doc.head.busy!.ask;
    const next: BuildDoc = build
      ? addVersion(now.doc, ask, build)
      : { ...now.doc, head: { ...now.doc.head, busy: null, err: { code: stop!.code, ask, ...(stop!.note ? { msg: stop!.note } : {}) } } };
    const { error } = await db
      .from('drawings')
      .update({ shapes: writeBuild(next), ...(build?.title && now.doc.versions.length === 0 ? { title: build.title } : {}) })
      .eq('id', input.drawing);
    if (error) console.error('build: speichern', error.code);
  } catch (e) {
    // Nie einen Fehler zurückgeben: Netlify würde den bezahlten Auftrag sonst wiederholen
    report(e);
  }
};

export const config: Config = {
  path: '/api/build',
  method: 'POST',
  background: true,
  rateLimit: { windowSize: 60, windowLimit: 6, aggregateBy: ['ip', 'domain'] },
};
