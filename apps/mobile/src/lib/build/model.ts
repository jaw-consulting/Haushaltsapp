/**
 * KI-Entwurf im Bauplaner (spec 32): Aufbau eines Entwurfs und Prüfung der KI-Antwort. Läuft in der App und in der
 * Netlify-Funktion, darum ohne Übersetzungen und ohne React. Alles in Zentimetern: x nach rechts, y nach vorne, z nach oben.
 * Gespeichert wird in drawings.shapes: zuerst der Kopf (t = 'build'), danach die Versionen (t = 'version').
 */
export const BUILD_TONES = ['wood', 'dark', 'white', 'metal', 'fabric', 'green', 'stone', 'water', 'glass', 'warm'] as const;
export type BuildTone = (typeof BUILD_TONES)[number];
export const AXES = ['x', 'y', 'z'] as const;
export type Axis = (typeof AXES)[number];
/** box = Brett, Latte, Platte; cylinder = Rundholz, Rohr, Rad entlang axis; prism = Giebel: Dreieck mit Spitze oben, Dicke entlang axis (x oder y) */
export const SHAPES = ['box', 'cylinder', 'prism'] as const;
export type BuildPart = {
  name: string;
  material: string;
  tone: BuildTone;
  shape: (typeof SHAPES)[number];
  axis: Axis;
  /** Ecke mit den kleinsten Werten vor dem Kippen */
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Drehung um die eigene Mitte */
  tilt_axis: Axis;
  tilt: number;
  /** Bauschritt, ab 1 */
  step: number;
};
export type Build = { title: string; parts: BuildPart[]; steps: string[]; extras: string[]; tools: string[]; note: string };

/** since: ISO-Zeit; id trennt einen abgebrochenen Auftrag vom nächsten */
export type BuildJob = { id: string; ask: string; photo: string | null; since: string };
export type BuildErrorCode = 'ultra_required' | 'limit' | 'refused' | 'empty' | 'failed';
export type BuildHead = { t: 'build'; at: number; busy: BuildJob | null; err: { code: BuildErrorCode; ask: string; msg?: string } | null };
export type BuildVersion = { t: 'version'; ask: string; model: Build };
export type BuildDoc = { head: BuildHead; versions: BuildVersion[] };

export const MAX_ASK = 2000;
export const MAX_PARTS = 120;
export const MAX_VERSIONS = 12;
const MAX_CM = 3000;

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);
const round = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const texts = (v: unknown, count: number, max: number) => list(v).map((s) => str(s, max)).filter(Boolean).slice(0, count);

function cleanPart(raw: unknown): BuildPart | null {
  const r = rec(raw);
  const [x, y, z, w, d, h] = [r.x, r.y, r.z, r.w, r.d, r.h].map(num);
  if (x === null || y === null || z === null || w === null || d === null || h === null) return null;
  if (Math.min(w, d, h) <= 0 || Math.max(w, d, h) > MAX_CM || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > MAX_CM) return null;
  const shape = oneOf(r.shape, SHAPES, 'box');
  const axis = oneOf(r.axis, AXES, 'z');
  return {
    name: str(r.name, 60) || '–',
    material: str(r.material, 60),
    tone: oneOf(r.tone, BUILD_TONES, 'wood'),
    shape,
    axis: shape === 'prism' && axis === 'z' ? 'y' : axis,
    x: round(x), y: round(y), z: round(z),
    w: Math.max(0.05, round(w)), d: Math.max(0.05, round(d)), h: Math.max(0.05, round(h)),
    tilt_axis: oneOf(r.tilt_axis, AXES, 'x'),
    tilt: round((num(r.tilt) ?? 0) % 360),
    step: Math.max(1, Math.round(num(r.step) ?? 1)),
  };
}

/** Prüft eine KI-Antwort oder Gespeichertes. null = kein brauchbares Modell. */
export function cleanBuild(raw: unknown): Build | null {
  const r = rec(raw);
  const parts = list(r.parts).slice(0, MAX_PARTS).map(cleanPart).filter((p) => p !== null);
  if (parts.length === 0) return null;
  const steps = texts(r.steps, 20, 500);
  // Jedes Teil gehört zu einem Schritt, den es gibt
  for (const p of parts) p.step = Math.min(p.step, Math.max(1, steps.length));
  return { title: str(r.title, 80), parts, steps, extras: texts(r.extras, 20, 80), tools: texts(r.tools, 15, 60), note: str(r.note, 600) };
}

const CODES: BuildErrorCode[] = ['ultra_required', 'limit', 'refused', 'empty', 'failed'];

export function readBuild(shapes: unknown): BuildDoc | null {
  const [first, ...rest] = list(shapes);
  const h = rec(first);
  if (h.t !== 'build') return null;
  const versions = rest.flatMap((v): BuildVersion[] => {
    const model = rec(v).t === 'version' ? cleanBuild(rec(v).model) : null;
    return model ? [{ t: 'version', ask: str(rec(v).ask, MAX_ASK), model }] : [];
  });
  const b = rec(h.busy);
  const e = rec(h.err);
  return {
    head: {
      t: 'build',
      at: Math.min(versions.length - 1, Math.max(0, Math.round(num(h.at) ?? versions.length - 1))),
      busy: typeof b.id === 'string' ? { id: b.id, ask: str(b.ask, MAX_ASK), photo: typeof b.photo === 'string' ? b.photo : null, since: str(b.since, 40) } : null,
      err: e.code ? { code: oneOf(e.code, CODES, 'failed'), ask: str(e.ask, MAX_ASK), msg: str(e.msg, 600) || undefined } : null,
    },
    versions,
  };
}

export const writeBuild = (d: BuildDoc): (BuildHead | BuildVersion)[] => [d.head, ...d.versions];
export const currentBuild = (d: BuildDoc): Build | null => d.versions[d.head.at]?.model ?? null;

/** Neue Version anhängen. Ältere bleiben, auch wenn man vorher zurückgegangen ist; nur die ältesten fallen irgendwann weg. */
export function addVersion(d: BuildDoc, ask: string, model: Build): BuildDoc {
  const versions = [...d.versions, { t: 'version' as const, ask, model }].slice(-MAX_VERSIONS);
  return { head: { t: 'build', at: versions.length - 1, busy: null, err: null }, versions };
}

export function newJob(ask: string, photo: string | null): BuildJob {
  return { id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, ask: ask.trim().slice(0, MAX_ASK), photo, since: new Date().toISOString() };
}

/** So lange darf die KI bauen, danach gilt der Auftrag als gescheitert. */
export const JOB_LIMIT_MS = 6 * 60_000;
export const jobExpired = (j: BuildJob, now = Date.now()) => !(now - Date.parse(j.since) < JOB_LIMIT_MS);

/** «Ein Schuhregal, 80 cm breit …» → «Ein Schuhregal»: Name für ein neues Projekt */
export function nameFromAsk(ask: string): string {
  const first = ask.trim().split(/[,.;:!?\n]/)[0].trim();
  if (first.length <= 40) return first;
  const cut = first.slice(0, 40);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 20)).trim();
}
