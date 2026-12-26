import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleBuild } from '../src/lib/build/sample';
import { newJob, readBuild, writeBuild, type BuildDoc } from '../src/lib/build/model';

type Reply = { stop_reason: string; content: unknown[]; usage: { input_tokens: number; output_tokens: number } } | Error;
const ai = { calls: [] as { messages: { role: string; content: unknown }[] }[], replies: [] as Reply[] };
const db = { row: null as null | { household_id: string; title: string; shapes: unknown }, allowed: 'ok', used: 0, onUse: () => {} };

vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {}
  return {
    default: class {
      static APIError = APIError;
      messages = {
        stream: (req: { messages: { role: string; content: unknown }[] }) => ({
          finalMessage: async () => {
            ai.calls.push(structuredClone(req));
            const r = ai.replies.shift()!;
            if (r instanceof Error) throw r;
            return r;
          },
        }),
      };
    },
  };
});
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async () => {
      db.used++;
      db.onUse();
      return { data: db.allowed, error: null };
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(db.row) }) }) }),
      update: (v: object) => ({
        eq: async () => {
          Object.assign(db.row!, structuredClone(v));
          return { error: null };
        },
      }),
    }),
  }),
}));

// Als Text, weil TypeScript die Endung .mts im Import nicht erlaubt
const { default: handler } = (await import('./functions/build.mts' as string)) as { default: (req: Request) => Promise<void> };
const { parseBuildRequest, repairMessage } = await import('./build-ai');

const ID = '11111111-1111-4111-8111-111111111111';
const answer = (v: unknown, stop_reason = 'end_turn'): Reply => ({ stop_reason, content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) }], usage: { input_tokens: 1, output_tokens: 1 } });
const call = (job: string) => handler(new Request('https://x.test/api/build', { method: 'POST', headers: { authorization: 'Bearer ' + 'a'.repeat(30) }, body: JSON.stringify({ drawing: ID, job, lang: 'de' }) }));
const doc = () => readBuild(db.row!.shapes)!;
let job = newJob('Ein Vogelhaus', null);

beforeEach(() => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://db.test');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'k');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Object.assign(ai, { calls: [], replies: [] });
  job = newJob('Ein Vogelhaus', null);
  const start: BuildDoc = { head: { t: 'build', at: 0, busy: job, err: null }, versions: [] };
  Object.assign(db, { row: { household_id: 'h', title: 'Ein Vogelhaus', shapes: writeBuild(start) }, allowed: 'ok', used: 0, onUse: () => {} });
});

describe('Funktion /api/build', () => {
  it('schreibt den Entwurf und den Titel', async () => {
    ai.replies = [answer(sampleBuild())];
    await call(job.id);
    expect(doc().versions).toHaveLength(1);
    expect(doc().head).toMatchObject({ busy: null, err: null, at: 0 });
    expect(db.row!.title).toBe('Vogelhaus mit Satteldach');
    // Zweiter Aufruf mit demselben Auftrag kostet nichts
    await call(job.id);
    expect(db.used).toBe(1);
    expect(ai.calls).toHaveLength(1);
  });
  it('lässt schwebende Teile einmal nachbessern', async () => {
    const bad = sampleBuild();
    bad.parts[9] = { ...bad.parts[9], y: 60 };
    ai.replies = [answer(bad), answer(sampleBuild())];
    await call(job.id);
    expect(ai.calls).toHaveLength(2);
    expect(JSON.stringify(ai.calls[1].messages.at(-1))).toContain('Sitzstange');
    expect(repairMessage(doc().versions[0].model)).toBeNull();
    // Geht die Nachbesserung schief, gilt der erste Entwurf
    expect(db.used).toBe(1);
  });
  it('behält den ersten Entwurf, wenn die Nachbesserung scheitert', async () => {
    const bad = sampleBuild();
    bad.parts[9] = { ...bad.parts[9], y: 60 };
    ai.replies = [answer(bad), new Error('weg')];
    await call(job.id);
    expect(doc().versions[0].model.parts[9].y).toBe(60);
  });
  it.each([
    ['refusal', answer('', 'refusal'), 'refused'],
    ['zu lang', answer('{', 'max_tokens'), 'failed'],
    ['Schema nicht erfüllt', answer('{', 'schema_enforcement_failed'), 'failed'],
    ['kaputtes JSON', answer('{'), 'failed'],
    ['Netz', new Error('x'), 'failed'],
    ['nichts zu bauen', answer({ parts: [], note: 'Das ist ein Gedicht.' }), 'empty'],
  ])('meldet Fehler: %s', async (_n, reply, code) => {
    ai.replies = [reply];
    await call(job.id);
    expect(doc().head).toMatchObject({ busy: null, err: { code, ask: 'Ein Vogelhaus' } });
    if (code === 'empty') expect(doc().head.err!.msg).toBe('Das ist ein Gedicht.');
  });
  it.each(['limit', 'ultra_required'])('fragt die KI nicht ohne Erlaubnis: %s', async (code) => {
    db.allowed = code;
    await call(job.id);
    expect(ai.calls).toHaveLength(0);
    expect(doc().head.err!.code).toBe(code);
  });
  it('verwirft das Ergebnis eines abgebrochenen Auftrags', async () => {
    ai.replies = [answer(sampleBuild())];
    db.onUse = () => {
      db.row!.shapes = writeBuild({ ...doc(), head: { ...doc().head, busy: null } });
    };
    await call(job.id);
    expect(doc().versions).toHaveLength(0);
  });
  it('prüft die Anfrage', () => {
    expect(parseBuildRequest({ drawing: ID, job: 'j', lang: 'xx' })).toEqual({ drawing: ID, job: 'j', lang: 'de' });
    expect(parseBuildRequest({ drawing: 'x', job: 'j' })).toBeNull();
    expect(parseBuildRequest(null)).toBeNull();
  });
});
