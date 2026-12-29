/** Auftrag 12 H5: Bauplaner (Phasen, Zeitachse, Skizzen, Material, Arbeitszeit, Feed). Reine Logik, testbar. */
import { addDays, daysBetween } from './tasks';
import { tr } from '../i18n';

export type Phase = {
  id: string;
  project_id: string;
  title: string;
  position: number;
  starts_on: string | null;
  ends_on: string | null;
  done_at: string | null;
};
export const PHASE_COLUMNS = 'id, project_id, title, position, starts_on, ends_on, done_at';

export type Material = {
  id: string;
  project_id: string;
  phase_id: string | null;
  title: string;
  quantity: number | null;
  unit: string | null;
  price: number | null;
  shopping_item_id: string | null;
  bought_at: string | null;
};
export const MATERIAL_COLUMNS = 'id, project_id, phase_id, title, quantity, unit, price, shopping_item_id, bought_at';

export type WorkLog = { id: string; project_id: string; member_id: string | null; worked_on: string; minutes: number; note: string | null };
export const WORK_LOG_COLUMNS = 'id, project_id, member_id, worked_on, minutes, note';

export type PostKind = 'update' | 'before' | 'after';
export type ProjectPost = {
  id: string;
  project_id: string;
  kind: PostKind;
  body: string | null;
  attachment_id: string | null;
  created_by: string | null;
  created_at: string;
};
export const POST_COLUMNS = 'id, project_id, kind, body, attachment_id, created_by, created_at';
export const POST_KINDS: { key: PostKind; label: string }[] = [
  { key: 'update', label: tr('Neuigkeit') },
  { key: 'before', label: tr('Vorher') },
  { key: 'after', label: tr('Nachher') },
];

export type Drawing = {
  id: string;
  project_id: string;
  attachment_id: string | null;
  title: string;
  width: number;
  height: number;
  shapes: Shape[];
  updated_at: string;
};
export const DRAWING_COLUMNS = 'id, project_id, attachment_id, title, width, height, shapes, updated_at';

// Skizzen-Formen (Variante A): Notiz, Pfeil, Mass, Linie (Wand), Rechteck (Raum/Möbel)
export type ShapeColor = 'red' | 'blue' | 'green' | 'black';
export type Shape =
  | { t: 'note'; x: number; y: number; text: string; c: ShapeColor }
  | { t: 'arrow' | 'measure' | 'line' | 'rect'; x1: number; y1: number; x2: number; y2: number; label?: string; c: ShapeColor };
export type Tool = Shape['t'];
export const SHAPE_COLORS: Record<ShapeColor, string> = { red: '#D2423B', blue: '#2F6FDE', green: '#14916F', black: '#1B1D22' };
export const ANNOTATE_TOOLS: { key: Tool; label: string }[] = [
  { key: 'note', label: tr('Notiz') },
  { key: 'arrow', label: tr('Pfeil') },
  { key: 'measure', label: tr('Mass') },
];
export const SKETCH_TOOLS: { key: Tool; label: string }[] = [
  { key: 'line', label: tr('Wand') },
  { key: 'rect', label: tr('Rechteck') },
  ...ANNOTATE_TOOLS,
];

/**
 * spec 38: Drei Reiter statt sieben, der Rest steht als Zeile unter «Mehr» und öffnet eine eigene Seite.
 * Links mit den früheren Namen (`?section=material`) landen am passenden Ort.
 */
export type ProjectTab = 'plan' | 'tasks' | 'costs';
export type ProjectPage = 'plans' | 'feed' | 'time' | 'helpers';
export const PROJECT_TABS: { key: ProjectTab; label: string }[] = [
  { key: 'plan', label: tr('Plan') },
  { key: 'tasks', label: tr('Aufgaben') },
  { key: 'costs', label: tr('Kosten') },
];

export function projectPlace(section?: string): { tab: ProjectTab; page: ProjectPage | null } {
  if (section === 'plans' || section === 'feed' || section === 'time' || section === 'helpers') return { tab: 'plan', page: section };
  if (section === 'tasks') return { tab: 'tasks', page: null };
  if (section === 'costs' || section === 'material') return { tab: 'costs', page: null };
  return { tab: 'plan', page: null };
}

// --- Zeitachse ---------------------------------------------------------------

export type TimelineBar = {
  id: string;
  title: string;
  left: number;
  width: number;
  done: boolean;
  current: boolean;
  from: string;
  to: string;
};
export type Timeline = { from: string; to: string; bars: TimelineBar[]; today: number | null; undated: Phase[] };

/** Ordnet Phasen auf einer gemeinsamen Achse an (Anteile 0..1). Phasen ohne Start landen in `undated`. */
export function timeline(phases: Phase[], today: string): Timeline {
  const dated = phases.filter((p) => p.starts_on).sort((a, b) => a.position - b.position || a.starts_on!.localeCompare(b.starts_on!));
  const undated = phases.filter((p) => !p.starts_on).sort((a, b) => a.position - b.position);
  if (dated.length === 0) return { from: today, to: today, bars: [], today: null, undated };
  const ends = dated.map((p) => p.ends_on ?? p.starts_on!);
  const from = dated.map((p) => p.starts_on!).sort()[0];
  const to = ends.sort()[ends.length - 1];
  const span = daysBetween(from, to) + 1;
  const bars = dated.map((p) => {
    const end = p.ends_on ?? p.starts_on!;
    return {
      id: p.id,
      title: p.title,
      left: daysBetween(from, p.starts_on!) / span,
      width: (daysBetween(p.starts_on!, end) + 1) / span,
      done: !!p.done_at,
      current: !p.done_at && p.starts_on! <= today && today <= end,
      from: p.starts_on!,
      to: end,
    };
  });
  const t = daysBetween(from, today);
  return { from, to, bars, today: t >= 0 && t < span ? (t + 0.5) / span : null, undated };
}

/** Vorschlag für eine neue Phase: beginnt nach der letzten. */
export function nextPhaseStart(phases: Phase[], today: string): string {
  const ends = phases
    .map((p) => p.ends_on ?? p.starts_on)
    .filter((d): d is string => !!d)
    .sort();
  const last = ends[ends.length - 1];
  return last && last >= today ? addDays(last, 1) : today;
}

// --- Arbeitszeit -------------------------------------------------------------

/** 90 -> "1 h 30 min", 45 -> "45 min", 120 -> "2 h" */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Versteht "90", "1.5 h", "1,5h", "1:30", "2 h 15", "45 min". Ergebnis in Minuten oder null. */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(',', '.').replace(/\.$/, '');
  if (!s) return null;
  let m: RegExpMatchArray | null;
  let min: number | null = null;
  if ((m = s.match(/^(\d{1,2}):(\d{2})$/))) min = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:h|std|stunden?)\s*(?:(\d{1,2})\s*(?:min|m)?)?$/)))
    min = Number(m[1]) * 60 + Number(m[2] ?? 0);
  else if ((m = s.match(/^(\d+)\s*(?:min|m|minuten)?$/))) min = Number(m[1]);
  if (min === null || !Number.isFinite(min)) return null;
  min = Math.round(min);
  return min >= 1 && min <= 1440 ? min : null;
}

export function sumMinutesBy(logs: WorkLog[]): { total: number; byMember: Map<string | null, number> } {
  const byMember = new Map<string | null, number>();
  let total = 0;
  for (const l of logs) {
    total += l.minutes;
    byMember.set(l.member_id, (byMember.get(l.member_id) ?? 0) + l.minutes);
  }
  return { total, byMember };
}

// --- Material ----------------------------------------------------------------

/** "6" -> 6, "1,5" -> 1.5, "" -> null, Unsinn -> undefined (ungültig) */
export function parseQuantity(input: string): number | null | undefined {
  const s = input.trim().replace(/['’]/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 1e8 ? Math.round(n * 100) / 100 : undefined;
}

export function quantityLabel(m: Pick<Material, 'quantity' | 'unit'>): string | null {
  if (m.quantity == null) return m.unit || null;
  const q = String(Number(m.quantity));
  return m.unit ? `${q} ${m.unit}` : q;
}

export type MaterialState = 'open' | 'listed' | 'bought';
export function materialState(m: Pick<Material, 'shopping_item_id' | 'bought_at'>): MaterialState {
  if (m.bought_at) return 'bought';
  return m.shopping_item_id ? 'listed' : 'open';
}

export function materialTotals(list: Material[]): { planned: number; bought: number; open: number } {
  let planned = 0;
  let bought = 0;
  for (const m of list) {
    const p = Number(m.price ?? 0);
    planned += p;
    if (m.bought_at) bought += p;
  }
  return { planned, bought, open: list.filter((m) => materialState(m) === 'open').length };
}

// --- Zeichnen ----------------------------------------------------------------

export function distance(s: { x1: number; y1: number; x2: number; y2: number }): number {
  return Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
}

/** Pfeilspitze als Polygon-Punkte am Ende (x2, y2). */
export function arrowHead(s: { x1: number; y1: number; x2: number; y2: number }, size: number): string {
  const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const p = (da: number) => `${s.x2 - size * Math.cos(a + da)},${s.y2 - size * Math.sin(a + da)}`;
  return `${s.x2},${s.y2} ${p(0.45)} ${p(-0.45)}`;
}

/** Endstriche einer Masslinie (senkrecht zur Linie). */
export function measureTicks(s: { x1: number; y1: number; x2: number; y2: number }, size: number): [number, number, number, number][] {
  const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1) + Math.PI / 2;
  const dx = Math.cos(a) * size;
  const dy = Math.sin(a) * size;
  return [
    [s.x1 - dx, s.y1 - dy, s.x1 + dx, s.y1 + dy],
    [s.x2 - dx, s.y2 - dy, s.x2 + dx, s.y2 + dy],
  ];
}

/** Auf Raster einrasten (Skizze). */
export function snap(v: number, grid: number): number {
  return Math.round(v / grid) * grid;
}

/** Linien kürzer als `min` sind ein Fehltipp. */
export function isTooShort(s: { x1: number; y1: number; x2: number; y2: number }, min: number): boolean {
  return distance(s) < min;
}

/** Index der Form, die einem Punkt am nächsten liegt (innerhalb `tol`), sonst -1. */
export function hitShape(shapes: Shape[], x: number, y: number, tol: number): number {
  let best = -1;
  let bestD = tol;
  shapes.forEach((s, i) => {
    let d: number;
    if (s.t === 'note') d = Math.hypot(s.x - x, s.y - y);
    else if (s.t === 'rect') {
      const [l, r] = [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)];
      const [t, b] = [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)];
      const inside = x >= l - tol && x <= r + tol && y >= t - tol && y <= b + tol;
      d = inside ? Math.min(Math.abs(x - l), Math.abs(x - r), Math.abs(y - t), Math.abs(y - b)) : Infinity;
    } else d = pointToSegment(x, y, s);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function pointToSegment(px: number, py: number, s: { x1: number; y1: number; x2: number; y2: number }): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / len2));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
}

/** Eingabe für ein Mass vereinheitlichen: "240" -> "240 cm", "2.4m" -> "2.4 m", sonst wie eingegeben. */
export function measureLabel(input: string): string {
  const s = input.trim().replace(',', '.');
  if (/^\d+(\.\d+)?$/.test(s)) return `${s} cm`;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)$/i);
  return m ? `${m[1]} ${m[2].toLowerCase()}` : input.trim().slice(0, 40);
}
