/**
 * Bauplaner mit Massen (spec 23). Reine Logik, testbar: Objekte in einem Raum, Garten oder Laderaum,
 * alles in Zentimetern. Gespeichert wird der Plan in drawings.shapes (jsonb): zuerst die Fläche
 * (t = 'space'), danach die Objekte (t = 'item'). x läuft nach rechts, y nach vorne, z nach oben.
 */
import { tr } from '../i18n';

export type ProjectCategory = 'house' | 'garden' | 'car';
export type Side = 'left' | 'right' | 'back' | 'front';
/** Dachschräge: an der Seite `side` ist es `knee` hoch und steigt über `run` cm bis zur vollen Höhe. */
export type Slope = { side: Side; knee: number; run: number };
/** Radkästen links und rechts im Laderaum: Beginn, Länge, Breite je Seite, Höhe. */
export type Arch = { x: number; l: number; w: number; h: number };
export type Space = {
  t: 'space';
  cat: ProjectCategory;
  w: number;
  d: number;
  h: number;
  slope?: Slope | null;
  arch?: Arch | null;
  /** Vorlage, aus der der Plan entstand (für passende Hinweise, Nutzertest R2 E14) */
  tpl?: string | null;
  /** Zuladung in kg (nur Auto) */
  payload?: number | null;
  /** Plattenstärke für den Zuschnitt in mm */
  board?: number;
};
export type Item = {
  t: 'item';
  id: string;
  k: string;
  name?: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Drehung in Vierteln (0–3) */
  r?: number;
  tone?: Tone;
  kg?: number | null;
};
export type Plan = { space: Space; items: Item[] };
export type Tone = 'wood' | 'dark' | 'white' | 'metal' | 'fabric' | 'green' | 'stone' | 'water' | 'glass' | 'warm';

export const CATEGORIES: { key: ProjectCategory; label: string; hint: string; area: string }[] = [
  { key: 'house', label: tr('Haus'), hint: tr('Zimmer, Möbel, Estrich, Bad'), area: 'kitchen' },
  { key: 'garden', label: tr('Garten'), hint: tr('Terrasse, Hochbeet, Gartenhaus'), area: 'garden' },
  { key: 'car', label: tr('Auto'), hint: tr('Camper, Kofferraum, Ausbau'), area: 'vehicle' },
];
export function categoryOf(key: string | null | undefined) {
  return CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[0];
}

// --- Katalog -----------------------------------------------------------------

type Look = 'box' | 'bed' | 'bunk' | 'sofa' | 'table' | 'shelf' | 'cabinet' | 'kitchen' | 'tree' | 'hedge' | 'house' | 'pergola' | 'basin' | 'planter' | 'person' | 'chair' | 'bike' | 'fire' | 'fence';
export type Kind = {
  k: string;
  label: string;
  cats: ProjectCategory[];
  w: number;
  d: number;
  h: number;
  z?: number;
  tone: Tone;
  look: Look;
  /** liegt in der Wand (Tür, Fenster) und stösst nirgends an */
  opening?: boolean;
  /** flach am Boden, darf überbaut werden (Terrasse, Weg) */
  flat?: boolean;
  /** Bauart für den Zuschnitt; Zahl = Tablare */
  build?: 'box' | 'bed' | 'table';
  shelves?: number;
  /** ungefähres Gewicht für die Zuladung */
  kg?: number;
};

export const KINDS: Kind[] = [
  // Auto
  { k: 'vanbed', label: tr('Bett'), cats: ['car'], w: 130, d: 187, h: 45, tone: 'fabric', look: 'bed', build: 'bed', kg: 40 },
  { k: 'vankitchen', label: tr('Küchenblock'), cats: ['car'], w: 100, d: 45, h: 90, tone: 'wood', look: 'kitchen', build: 'box', shelves: 1, kg: 35 },
  { k: 'fridge', label: tr('Kühlbox'), cats: ['car'], w: 60, d: 40, h: 45, tone: 'white', look: 'box', kg: 18 },
  { k: 'vancloset', label: tr('Schrank'), cats: ['car'], w: 50, d: 45, h: 170, tone: 'wood', look: 'cabinet', build: 'box', shelves: 3, kg: 25 },
  { k: 'overhead', label: tr('Hängeschrank'), cats: ['car'], w: 100, d: 30, h: 30, z: 145, tone: 'wood', look: 'cabinet', build: 'box', shelves: 0, kg: 10 },
  { k: 'vanbench', label: tr('Sitzbank'), cats: ['car'], w: 100, d: 45, h: 45, tone: 'fabric', look: 'sofa', build: 'box', shelves: 0, kg: 18 },
  { k: 'vantable', label: tr('Tisch'), cats: ['car'], w: 80, d: 50, h: 70, tone: 'wood', look: 'table', build: 'table', kg: 8 },
  { k: 'water', label: tr('Wassertank'), cats: ['car'], w: 60, d: 35, h: 35, tone: 'water', look: 'box', kg: 65 },
  { k: 'battery', label: tr('Batterie und Strom'), cats: ['car'], w: 45, d: 30, h: 30, tone: 'dark', look: 'box', kg: 25 },
  { k: 'heater', label: tr('Standheizung'), cats: ['car'], w: 35, d: 20, h: 20, tone: 'metal', look: 'box', kg: 6 },
  { k: 'toilet', label: tr('Trenn-WC'), cats: ['car'], w: 40, d: 45, h: 40, tone: 'white', look: 'box', kg: 8 },
  { k: 'crate', label: tr('Stauraum-Kiste'), cats: ['car'], w: 60, d: 40, h: 35, tone: 'wood', look: 'box', build: 'box', shelves: 0, kg: 12 },
  { k: 'drawer', label: tr('Heckauszug'), cats: ['car'], w: 90, d: 50, h: 28, tone: 'wood', look: 'cabinet', build: 'box', shelves: 0, kg: 20 },
  { k: 'vanwindow', label: tr('Fenster'), cats: ['car'], w: 90, d: 4, h: 45, z: 95, tone: 'glass', look: 'box', opening: true, kg: 8 },
  { k: 'slidedoor', label: tr('Schiebetür'), cats: ['car'], w: 120, d: 4, h: 170, tone: 'glass', look: 'box', opening: true },
  // Haus
  { k: 'bed', label: tr('Bett'), cats: ['house'], w: 160, d: 205, h: 50, tone: 'fabric', look: 'bed' },
  // R14 E57: Geschwisterzimmer
  { k: 'bunkbed', label: tr('Etagenbett'), cats: ['house'], w: 100, d: 205, h: 165, tone: 'wood', look: 'bunk' },
  { k: 'sofa', label: tr('Sofa'), cats: ['house'], w: 210, d: 90, h: 80, tone: 'fabric', look: 'sofa' },
  { k: 'table', label: tr('Tisch'), cats: ['house', 'garden'], w: 160, d: 85, h: 75, tone: 'wood', look: 'table', build: 'table' },
  { k: 'chair', label: tr('Stuhl'), cats: ['house', 'garden'], w: 45, d: 45, h: 85, tone: 'wood', look: 'chair' },
  { k: 'shelf', label: tr('Regal'), cats: ['house'], w: 100, d: 40, h: 190, tone: 'wood', look: 'shelf', build: 'box', shelves: 3 },
  { k: 'closet', label: tr('Schrank'), cats: ['house'], w: 120, d: 60, h: 210, tone: 'white', look: 'cabinet', build: 'box', shelves: 4 },
  { k: 'dresser', label: tr('Kommode'), cats: ['house'], w: 120, d: 45, h: 85, tone: 'wood', look: 'cabinet', build: 'box', shelves: 2 },
  { k: 'shoes', label: tr('Schuhregal'), cats: ['house'], w: 120, d: 35, h: 60, tone: 'wood', look: 'shelf', build: 'box', shelves: 1 },
  { k: 'hooks', label: tr('Hakenleiste'), cats: ['house'], w: 120, d: 8, h: 12, z: 150, tone: 'wood', look: 'box' },
  { k: 'kitchen', label: tr('Küchenzeile'), cats: ['house'], w: 240, d: 60, h: 92, tone: 'white', look: 'kitchen' },
  { k: 'tallfridge', label: tr('Kühlschrank'), cats: ['house'], w: 60, d: 65, h: 185, tone: 'metal', look: 'cabinet' },
  { k: 'workbench', label: tr('Werkbank'), cats: ['house'], w: 150, d: 65, h: 90, tone: 'wood', look: 'table', build: 'table' },
  { k: 'bath', label: tr('Badewanne'), cats: ['house'], w: 170, d: 75, h: 58, tone: 'white', look: 'basin' },
  { k: 'shower', label: tr('Dusche'), cats: ['house'], w: 90, d: 90, h: 200, tone: 'glass', look: 'box' },
  { k: 'wc', label: tr('WC'), cats: ['house'], w: 38, d: 55, h: 42, tone: 'white', look: 'box' },
  { k: 'sink', label: tr('Lavabo'), cats: ['house'], w: 60, d: 48, h: 85, tone: 'white', look: 'kitchen' },
  { k: 'wall', label: tr('Trennwand'), cats: ['house'], w: 200, d: 10, h: 240, tone: 'stone', look: 'box' },
  { k: 'door', label: tr('Tür'), cats: ['house'], w: 90, d: 6, h: 205, tone: 'dark', look: 'box', opening: true },
  { k: 'window', label: tr('Fenster'), cats: ['house'], w: 120, d: 6, h: 120, z: 90, tone: 'glass', look: 'box', opening: true },
  // Garten
  { k: 'terrace', label: tr('Terrasse'), cats: ['garden'], w: 400, d: 300, h: 12, tone: 'wood', look: 'box', flat: true },
  { k: 'path', label: tr('Weg'), cats: ['garden'], w: 400, d: 80, h: 4, tone: 'stone', look: 'box', flat: true },
  { k: 'raised', label: tr('Hochbeet'), cats: ['garden'], w: 200, d: 100, h: 80, tone: 'wood', look: 'planter' },
  { k: 'bedding', label: tr('Beet'), cats: ['garden'], w: 250, d: 120, h: 15, tone: 'green', look: 'hedge' },
  { k: 'shed', label: tr('Gartenhaus'), cats: ['garden'], w: 300, d: 250, h: 240, tone: 'wood', look: 'house' },
  { k: 'pergola', label: tr('Pergola'), cats: ['garden'], w: 350, d: 300, h: 240, tone: 'wood', look: 'pergola' },
  { k: 'tree', label: tr('Baum'), cats: ['garden'], w: 250, d: 250, h: 400, tone: 'green', look: 'tree' },
  { k: 'shrub', label: tr('Strauch'), cats: ['garden'], w: 100, d: 100, h: 110, tone: 'green', look: 'tree' },
  { k: 'hedge', label: tr('Hecke'), cats: ['garden'], w: 300, d: 60, h: 160, tone: 'green', look: 'hedge' },
  { k: 'fence', label: tr('Zaun'), cats: ['garden'], w: 300, d: 8, h: 120, tone: 'wood', look: 'fence' },
  { k: 'pool', label: tr('Pool'), cats: ['garden'], w: 360, d: 360, h: 90, tone: 'water', look: 'basin' },
  { k: 'sandbox', label: tr('Sandkasten'), cats: ['garden'], w: 150, d: 150, h: 25, tone: 'warm', look: 'planter' },
  { k: 'fire', label: tr('Feuerstelle'), cats: ['garden'], w: 100, d: 100, h: 35, tone: 'stone', look: 'fire' },
  { k: 'bench', label: tr('Gartenbank'), cats: ['garden'], w: 150, d: 60, h: 85, tone: 'wood', look: 'sofa' },
  { k: 'lounge', label: tr('Lounge'), cats: ['garden'], w: 220, d: 85, h: 75, tone: 'fabric', look: 'sofa' },
  // überall
  { k: 'bike', label: tr('Velo'), cats: ['car', 'garden', 'house'], w: 180, d: 60, h: 105, tone: 'dark', look: 'bike', kg: 16 },
  { k: 'person', label: tr('Person (1.75 m)'), cats: ['car', 'house', 'garden'], w: 50, d: 35, h: 175, tone: 'warm', look: 'person' },
  { k: 'custom', label: tr('Eigenes Objekt'), cats: ['car', 'house', 'garden'], w: 60, d: 60, h: 60, tone: 'wood', look: 'box' },
];
const KIND_MAP = new Map(KINDS.map((k) => [k.k, k]));
export function kindOf(k: string): Kind {
  return KIND_MAP.get(k) ?? KIND_MAP.get('custom')!;
}
export function kindsFor(cat: ProjectCategory): Kind[] {
  return KINDS.filter((k) => k.cats.includes(cat));
}
export function itemName(i: Pick<Item, 'k' | 'name'>): string {
  return i.name?.trim() || kindOf(i.k).label;
}

export const TONES: { key: Tone; label: string }[] = [
  { key: 'wood', label: tr('Holz') },
  { key: 'white', label: tr('Weiss') },
  { key: 'dark', label: tr('Dunkel') },
  { key: 'metal', label: tr('Metall') },
  { key: 'fabric', label: tr('Stoff') },
  { key: 'stone', label: tr('Stein') },
  { key: 'green', label: tr('Grün') },
  { key: 'warm', label: tr('Orange') },
];

/** Laderaum-Richtwerte in cm. Baujahr und Ausstattung ändern sie, darum immer nachmessen. */
export const VEHICLES: { key: string; label: string; w: number; d: number; h: number; between: number }[] = [
  { key: 'ducato-l2h2', label: 'Ducato / Boxer / Jumper L2H2', w: 312, d: 187, h: 193, between: 142 },
  { key: 'ducato-l3h2', label: 'Ducato / Boxer / Jumper L3H2', w: 370, d: 187, h: 193, between: 142 },
  { key: 'crafter-m', label: tr('VW Crafter / MAN TGE mittel'), w: 345, d: 183, h: 186, between: 138 },
  { key: 't6-short', label: tr('VW T5 / T6 kurz'), w: 257, d: 170, h: 141, between: 124 },
  { key: 't6-long', label: tr('VW T5 / T6 lang'), w: 297, d: 170, h: 141, between: 124 },
  { key: 'caddy', label: 'VW Caddy', w: 180, d: 161, h: 127, between: 118 },
];
export function vanSpace(v: { w: number; d: number; h: number; between?: number }): Space {
  const side = v.between ? Math.max(0, Math.round((v.d - v.between) / 2)) : 0;
  const l = 80;
  return {
    t: 'space',
    cat: 'car',
    w: v.w,
    d: v.d,
    h: v.h,
    arch: side > 0 && v.w >= 150 ? { x: Math.round(v.w * 0.62) - l / 2, l, w: side, h: 28 } : null,
    payload: null,
    board: 15,
  };
}
export function defaultSpace(cat: ProjectCategory): Space {
  if (cat === 'car') return vanSpace(VEHICLES[0]);
  if (cat === 'garden') return { t: 'space', cat, w: 1200, d: 800, h: 300 };
  return { t: 'space', cat, w: 400, d: 350, h: 240, board: 18 };
}

// --- Lesen und Speichern -----------------------------------------------------

const num = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export function isPlan(shapes: unknown): boolean {
  return Array.isArray(shapes) && (shapes[0] as { t?: string } | undefined)?.t === 'space';
}

/** Liest einen gespeicherten Plan und ersetzt kaputte Werte, damit die Zeichnung nie abstürzt. */
export function readPlan(shapes: unknown): Plan | null {
  if (!isPlan(shapes)) return null;
  const [s, ...rest] = shapes as [Space, ...Item[]];
  const base = defaultSpace(categoryOf(s.cat).key);
  const space: Space = { ...s, cat: base.cat, w: num(s.w, base.w, 30, 10000), d: num(s.d, base.d, 30, 10000), h: num(s.h, base.h, 20, 3000) };
  const items = rest
    .filter((i) => i && i.t === 'item' && typeof i.id === 'string')
    .map((i) => {
      const k = kindOf(i.k);
      return {
        ...i,
        x: num(i.x, 0, -10000, 10000),
        y: num(i.y, 0, -10000, 10000),
        z: num(i.z, 0, 0, 3000),
        w: num(i.w, k.w, 1, 10000),
        d: num(i.d, k.d, 1, 10000),
        h: num(i.h, k.h, 1, 3000),
      };
    });
  return { space, items };
}
export function writePlan(p: Plan): { shapes: (Space | Item)[]; width: number; height: number } {
  const c = (v: number) => Math.round(Math.min(10000, Math.max(100, v)));
  return { shapes: [p.space, ...p.items], width: c(p.space.w), height: c(p.space.d) };
}

let counter = 0;
export function newId(): string {
  counter += 1;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}
export function makeItem(k: string, over: Partial<Item> = {}): Item {
  const kind = kindOf(k);
  return { t: 'item', id: newId(), k, x: 0, y: 0, z: kind.z ?? 0, w: kind.w, d: kind.d, h: kind.h, r: 0, ...(kind.kg ? { kg: kind.kg } : {}), ...over };
}

// --- Masse -------------------------------------------------------------------

/** "240" -> 240 cm, "2.4 m" oder "2,40" -> 240 cm, "600 mm" -> 60 cm. Ungültig -> null. */
export function parseLength(input: string): number | null {
  const m = input
    .trim()
    .toLowerCase()
    .replace(/(\d)['’ ](?=\d{3}\b)/g, '$1')
    .replace(',', '.')
    .match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  // "2.40" ohne Einheit meint fast immer Meter
  const f = m[2] === 'm' ? 100 : m[2] === 'mm' ? 0.1 : !m[2] && m[1].includes('.') && n < 20 ? 100 : 1;
  const cm = Math.round(n * f * 10) / 10;
  return cm >= 0 && cm <= 10000 ? cm : null;
}
/** Unter 6 m in cm, darüber in Metern: "187 cm", "12.5 m". */
export function formatLength(cm: number): string {
  const v = Math.round(cm * 10) / 10;
  return Math.abs(v) >= 600 ? `${Number((v / 100).toFixed(2))} m` : `${v} cm`;
}
export function sizeLabel(i: { w: number; d: number; h: number }): string {
  const f = (v: number) => String(Math.round(v * 10) / 10);
  return `${f(i.w)} × ${f(i.d)} × ${f(i.h)} cm`;
}

/** Raumhöhe an einer Stelle, mit Dachschräge. */
export function ceilingAt(s: Space, x: number, y: number): number {
  if (!s.slope || s.slope.run <= 0) return s.h;
  const { side, knee, run } = s.slope;
  const dist = side === 'left' ? x : side === 'right' ? s.w - x : side === 'back' ? y : s.d - y;
  return Math.min(s.h, knee + ((s.h - knee) * Math.max(0, dist)) / run);
}
/** Niedrigste Decke über einem Objekt. */
export function clearanceAbove(s: Space, i: Pick<Item, 'x' | 'y' | 'w' | 'd'>): number {
  return Math.min(ceilingAt(s, i.x, i.y), ceilingAt(s, i.x + i.w, i.y), ceilingAt(s, i.x, i.y + i.d), ceilingAt(s, i.x + i.w, i.y + i.d));
}

export type Box = { x: number; y: number; z: number; w: number; d: number; h: number };
const EPS = 0.05;
export function overlap3d(a: Box, b: Box): boolean {
  return (
    a.x + a.w > b.x + EPS && b.x + b.w > a.x + EPS && a.y + a.d > b.y + EPS && b.y + b.d > a.y + EPS && a.z + a.h > b.z + EPS && b.z + b.h > a.z + EPS
  );
}
export function archBoxes(s: Space): Box[] {
  if (!s.arch) return [];
  const { x, l, w, h } = s.arch;
  return [
    { x, y: 0, z: 0, w: l, d: w, h },
    { x, y: s.d - w, z: 0, w: l, d: w, h },
  ];
}

const solid = (i: Item) => {
  const k = kindOf(i.k);
  return !k.opening && !k.flat && k.look !== 'person';
};
/** Unter Tisch und Pergola ist Platz: dort zählt nur die Platte oben. */
function solidBoxes(i: Item): Box[] {
  const look = kindOf(i.k).look;
  if (look === 'table') return [{ ...i, z: i.z + i.h - 4, h: 4 }];
  if (look === 'pergola') return [{ ...i, z: i.z + i.h - 15, h: 15 }];
  return [i];
}
export function itemsCollide(a: Item, b: Item): boolean {
  if (!solid(a) || !solid(b)) return false;
  return solidBoxes(a).some((x) => solidBoxes(b).some((y) => overlap3d(x, y)));
}

export type Issue = { id: string; level: 'error' | 'hint'; text: string; items: string[] };
/** Prüft, ob alles passt: Wände, Decke, Schräge, Radkästen, Überschneidungen, Bettlänge, Zuladung. */
export function planIssues(p: Plan): Issue[] {
  const { space: s, items } = p;
  const out: Issue[] = [];
  for (const i of items) {
    const n = itemName(i);
    const over = Math.max(-i.x, -i.y, i.x + i.w - s.w, i.y + i.d - s.d);
    if (over > 0.5) out.push({ id: `out-${i.id}`, level: 'error', text: tr('{0} ragt {1} über den Rand.', n, formatLength(over)), items: [i.id] });
    if (s.cat !== 'garden') {
      const top = i.z + i.h - clearanceAbove(s, i);
      if (top > 0.5) out.push({ id: `top-${i.id}`, level: 'error', text: tr('{0} ist {1} zu hoch für diese Stelle.', n, formatLength(top)), items: [i.id] });
    }
    // Ein Bettrahmen überbrückt den Radkasten, wenn er hoch genug ist
    const bridges = kindOf(i.k).look === 'bed' && !!s.arch && i.z + i.h - 16 > s.arch.h;
    if (solid(i) && !bridges && archBoxes(s).some((a) => solidBoxes(i).some((b) => overlap3d(a, b)))) {
      out.push({ id: `arch-${i.id}`, level: 'hint', text: tr('{0} steht auf dem Radkasten. Aussparung einplanen oder höher setzen.', n), items: [i.id] });
    }
    if (kindOf(i.k).look === 'bed' && Math.max(i.w, i.d) < 185) {
      out.push({ id: `bed-${i.id}`, level: 'hint', text: tr('{0}: {1} Liegelänge. Ab etwa 1.75 m Körpergrösse wird es knapp.', n, formatLength(Math.max(i.w, i.d))), items: [i.id] });
    }
  }
  for (let a = 0; a < items.length; a++)
    for (let b = a + 1; b < items.length; b++)
      if (itemsCollide(items[a], items[b]))
        out.push({
          id: `hit-${items[a].id}-${items[b].id}`,
          level: 'error',
          text: tr('{0} und {1} überschneiden sich.', itemName(items[a]), itemName(items[b])),
          items: [items[a].id, items[b].id],
        });
  const kg = totalWeight(items);
  if (s.cat === 'car' && s.payload && kg > s.payload)
    out.push({ id: 'kg', level: 'error', text: tr('{0} kg Ausbau sind mehr als die Zuladung von {1} kg.', kg, s.payload), items: [] });
  return out.sort((x, y) => (x.level === y.level ? 0 : x.level === 'error' ? -1 : 1));
}
export function totalWeight(items: Item[]): number {
  return Math.round(items.reduce((a, i) => a + (kindOf(i.k).look === 'person' ? 0 : Number(i.kg ?? 0)), 0));
}

// --- Bearbeiten --------------------------------------------------------------

export function gridFor(s: Space): number {
  const m = Math.max(s.w, s.d);
  return m <= 600 ? 5 : m <= 1500 ? 10 : 25;
}

/** Position beim Ziehen: zuerst an Wände und Nachbarn einrasten, sonst aufs Raster. Bleibt in der Fläche. */
export function snapPosition(p: Plan, item: Item, x: number, y: number, tol: number): { x: number; y: number } {
  const g = gridFor(p.space);
  const others = p.items.filter((o) => o.id !== item.id && kindOf(o.k).look !== 'person');
  const axis = (v: number, size: number, max: number, edges: number[]) => {
    let best: number | null = null;
    for (const e of [0, max, ...edges]) for (const c of [e, e - size]) if (Math.abs(c - v) <= tol && (best === null || Math.abs(c - v) < Math.abs(best - v))) best = c;
    const r = best ?? Math.round(v / g) * g;
    return Math.round(Math.min(Math.max(0, max - size), Math.max(0, r)) * 10) / 10;
  };
  const near = (a0: number, a1: number, b0: number, b1: number) => a0 <= b1 + tol && b0 <= a1 + tol;
  return {
    x: axis(x, item.w, p.space.w, others.filter((o) => near(y, y + item.d, o.y, o.y + o.d)).flatMap((o) => [o.x, o.x + o.w])),
    y: axis(y, item.d, p.space.d, others.filter((o) => near(x, x + item.w, o.x, o.x + o.w)).flatMap((o) => [o.y, o.y + o.d])),
  };
}

export function rotateItem(i: Item, s: Space): Item {
  const cx = i.x + i.w / 2;
  const cy = i.y + i.d / 2;
  const next = { ...i, w: i.d, d: i.w, r: ((i.r ?? 0) + 1) % 4 };
  return clampItem({ ...next, x: Math.round(cx - next.w / 2), y: Math.round(cy - next.d / 2) }, s);
}
export function clampItem(i: Item, s: Space): Item {
  return { ...i, x: Math.min(Math.max(0, s.w - i.w), Math.max(0, i.x)), y: Math.min(Math.max(0, s.d - i.d), Math.max(0, i.y)) };
}

/** Neues Objekt an die erste freie Stelle; passt es nirgends, in die Mitte. */
export function placeNew(p: Plan, k: string): Item {
  const s = p.space;
  const item = makeItem(k);
  if (s.cat !== 'garden' && item.z + item.h > s.h) {
    item.z = Math.max(0, Math.min(item.z, s.h - item.h));
    if (item.h > s.h) item.h = s.h;
  }
  const step = gridFor(s) * 2;
  const arches = archBoxes(s);
  for (let y = 0; y <= s.d - item.d; y += step)
    for (let x = 0; x <= s.w - item.w; x += step) {
      const c = { ...item, x, y };
      const fits = c.z + c.h <= (s.cat === 'garden' ? Infinity : clearanceAbove(s, c)) + 0.5;
      const blocked = kindOf(k).opening
        ? p.items.some((o) => kindOf(o.k).opening && overlap3d(o, c))
        : p.items.some((o) => !kindOf(o.k).opening && !kindOf(o.k).flat && overlap3d(o, c)) || arches.some((a) => overlap3d(a, c));
      if (fits && !blocked) return c;
    }
  return clampItem({ ...item, x: Math.round((s.w - item.w) / 2), y: Math.round((s.d - item.d) / 2) }, s);
}

/** Oberstes Objekt unter dem Finger; kleine Objekte bekommen etwas Rand. */
export function hitItem(items: Item[], x: number, y: number, tol: number): Item | null {
  const hits = items.filter((i) => {
    const mx = Math.max(0, (tol * 2 - i.w) / 2);
    const my = Math.max(0, (tol * 2 - i.d) / 2);
    return x >= i.x - mx && x <= i.x + i.w + mx && y >= i.y - my && y <= i.y + i.d + my;
  });
  // das kleinste zuerst: so bleibt der Tisch auf der Terrasse greifbar
  return hits.sort((a, b) => a.w * a.d - b.w * b.d)[0] ?? null;
}

// --- Teile für die Darstellung -----------------------------------------------

export type Part = Box & { tone: Tone; round?: boolean; disc?: boolean; shade?: number; item?: string; soft?: boolean };

/** Zerlegt ein Objekt in Quader (Beine, Matratze, Tablare …), damit Plan und 3D-Bild erkennbar aussehen. */
export function partsOf(i: Item): Part[] {
  const kind = kindOf(i.k);
  const tone = i.tone ?? kind.tone;
  const r = (i.r ?? 0) % 4;
  const w = r % 2 ? i.d : i.w;
  const d = r % 2 ? i.w : i.d;
  const h = i.h;
  const P = (x: number, y: number, z: number, pw: number, pd: number, ph: number, t: Tone = tone, extra: Partial<Part> = {}): Part => ({
    x, y, z, w: pw, d: pd, h: ph, tone: t, ...extra,
  });
  let parts: Part[];
  const wood: Tone = tone === 'fabric' ? 'wood' : tone;
  switch (kind.look) {
    case 'bed': {
      const m = Math.min(16, h * 0.4);
      const long = d >= w;
      const pl = Math.min(40, (long ? d : w) * 0.2);
      const n = (long ? w : d) >= 120 ? 2 : 1;
      parts = [P(0, 0, 0, w, d, h - m, 'wood'), P(1, 1, h - m, w - 2, d - 2, m)];
      for (let j = 0; j < n; j++) {
        const span = (long ? w : d) / n;
        // Nutzertest D14: Kissen weich gezeichnet, damit man es im Plan als Kissen erkennt
        parts.push({ ...(long ? P(j * span + 5, 5, h, span - 10, pl, 7, 'white') : P(5, j * span + 5, h, pl, span - 10, 7, 'white')), soft: true });
      }
      break;
    }
    case 'bunk': {
      // R14 E57: zwei Liegeflächen übereinander, vier Pfosten, Kissen am Kopfende
      const post = Math.min(6, w / 10, d / 10);
      const long = d >= w;
      const pl = Math.min(40, (long ? d : w) * 0.2);
      const top = Math.max(30, Math.round(h * 0.6));
      parts = [
        P(0, 0, 0, post, post, h, 'wood'),
        P(w - post, 0, 0, post, post, h, 'wood'),
        P(0, d - post, 0, post, post, h, 'wood'),
        P(w - post, d - post, 0, post, post, h, 'wood'),
      ];
      for (const z of [10, top]) {
        parts.push(P(1, 1, z, w - 2, d - 2, 8, 'wood'), P(2, 2, z + 8, w - 4, d - 4, 12, 'fabric'));
        parts.push({ ...(long ? P(6, 6, z + 20, w - 12, pl, 7, 'white') : P(6, 6, z + 20, pl, d - 12, 7, 'white')), soft: true });
      }
      break;
    }
    case 'sofa': {
      const seat = Math.min(h, Math.max(20, h > 60 ? h * 0.55 : h));
      parts = [P(0, 0, 0, w, d, seat - 8, wood), P(1, 1, seat - 8, w - 2, d - 2, 8)];
      if (h > 60) parts.push(P(0, 0, seat, w, Math.min(18, d * 0.25), h - seat));
      break;
    }
    case 'table': {
      const leg = Math.min(6, w / 6, d / 6);
      parts = [
        P(3, 3, 0, leg, leg, h - 4, tone, { shade: -0.15 }),
        P(w - 3 - leg, 3, 0, leg, leg, h - 4, tone, { shade: -0.15 }),
        P(3, d - 3 - leg, 0, leg, leg, h - 4, tone, { shade: -0.15 }),
        P(w - 3 - leg, d - 3 - leg, 0, leg, leg, h - 4, tone, { shade: -0.15 }),
        P(0, 0, h - 4, w, d, 4),
      ];
      break;
    }
    case 'chair':
      parts = [P(4, 4, 0, w - 8, d - 8, h * 0.45, tone, { shade: -0.2 }), P(0, 0, h * 0.45, w, d, 5), P(0, 0, h * 0.45 + 5, w, 5, h * 0.55 - 5)];
      break;
    case 'shelf': {
      const t = 2.5;
      const n = Math.max(1, Math.round(h / 45));
      parts = [P(0, 0, 0, t, d, h), P(w - t, 0, 0, t, d, h), P(t, 0, 0, w - 2 * t, 1, h, tone, { shade: -0.18 })];
      for (let j = 0; j <= n; j++) parts.push(P(t, 1, (j * (h - t)) / n, w - 2 * t, d - 1, t));
      break;
    }
    case 'cabinet': {
      const f = 1.5;
      const doors = Math.max(1, Math.round(w / 55));
      const rows = h < 100 && w >= 80 && h > 40 ? 3 : 1;
      parts = [P(0, 0, 0, w, d - f, h, tone, { shade: -0.12 })];
      for (let a = 0; a < doors; a++)
        for (let b = 0; b < rows; b++) parts.push(P((a * w) / doors + 0.8, d - f, (b * h) / rows + 0.8, w / doors - 1.6, f, h / rows - 1.6));
      break;
    }
    case 'kitchen':
      parts = [P(0, 0, 0, w, d - 2, h - 4), P(0, 0, h - 4, w, d, 4, tone === 'dark' ? 'stone' : 'dark')];
      parts.push(P(w * 0.1, d * 0.2, h, Math.min(45, w * 0.35), d * 0.55, 0.6, 'metal'));
      if (w >= 90) parts.push(P(w * 0.6, d * 0.2, h, Math.min(50, w * 0.3), d * 0.55, 1, 'metal', { shade: -0.35 }));
      break;
    case 'tree': {
      const trunk = Math.min(18, w * 0.12);
      const th = h * 0.35;
      parts = [P(w / 2 - trunk / 2, d / 2 - trunk / 2, 0, trunk, trunk, th, 'wood', { shade: -0.25 }), P(0, 0, th * 0.75, w, d, h - th * 0.75, tone, { round: true })];
      break;
    }
    case 'hedge': {
      const n = Math.max(1, Math.round(w / 70));
      parts = [];
      for (let j = 0; j < n; j++) parts.push(P((j * w) / n, 0, 0, w / n, d, h * (j % 2 ? 0.93 : 1), tone, { shade: j % 2 ? -0.05 : 0.03 }));
      break;
    }
    case 'house': {
      const roof = Math.min(20, h * 0.1);
      parts = [
        P(8, 8, 0, w - 16, d - 18, h - roof),
        P(w * 0.38, d - 10, 0, Math.min(90, w * 0.32), 2, (h - roof) * 0.85, 'dark'),
        P(w * 0.1, d - 10, h * 0.42, Math.min(60, w * 0.2), 2, h * 0.25, 'glass'),
        P(0, 0, h - roof, w, d, roof, 'dark'),
      ];
      break;
    }
    case 'pergola': {
      const q = 12;
      parts = [P(0, 0, 0, q, q, h - 15), P(w - q, 0, 0, q, q, h - 15), P(0, d - q, 0, q, q, h - 15), P(w - q, d - q, 0, q, q, h - 15)];
      const n = Math.max(3, Math.round(w / 50));
      parts.push(P(0, 0, h - 15, w, 8, 10), P(0, d - 8, h - 15, w, 8, 10));
      for (let j = 0; j < n; j++) parts.push(P((j * (w - 6)) / (n - 1), 0, h - 5, 6, d, 5));
      break;
    }
    case 'basin':
      parts = [P(0, 0, 0, w, d, h - 1, tone === 'water' ? 'stone' : tone), P(8, 8, h - 1, w - 16, d - 16, 1, 'water')];
      break;
    case 'planter':
      parts = [P(0, 0, 0, w, d, h - 2, 'wood'), P(5, 5, h - 2, w - 10, d - 10, h > 40 ? 12 : 3, tone === 'warm' ? 'warm' : 'green')];
      break;
    case 'fire':
      parts = [P(0, 0, 0, w, d, h * 0.6), P(w * 0.2, d * 0.2, h * 0.6, w * 0.6, d * 0.6, h * 0.4, 'warm')];
      break;
    case 'fence': {
      const n = Math.max(2, Math.round(w / 15));
      parts = [P(0, d * 0.4, h * 0.25, w, d * 0.2, 6), P(0, d * 0.4, h * 0.75, w, d * 0.2, 6)];
      for (let j = 0; j < n; j++) parts.push(P((j * w) / n + 1, d * 0.6, 0, Math.min(10, w / n - 2), d * 0.4, h));
      break;
    }
    case 'bike':
      parts = [
        P(0, d / 2 - 1, 0, w * 0.38, 2, h * 0.65, tone, { disc: true }),
        P(w * 0.62, d / 2 - 1, 0, w * 0.38, 2, h * 0.65, tone, { disc: true }),
        P(w * 0.22, d / 2 - 2, h * 0.3, w * 0.55, 4, 5, 'warm'),
        P(w * 0.34, d / 2 - 2, h * 0.68, w * 0.4, 4, 5, 'warm'),
        P(w * 0.34, d / 2 - 2, h * 0.3, 4, 4, h * 0.5, 'warm'),
        P(w * 0.74, d / 2 - 2, h * 0.3, 4, 4, h * 0.6, 'warm'),
        P(w * 0.72, 0, h * 0.9, 6, d, h * 0.1),
        P(w * 0.28, d / 2 - 6, h * 0.8, 22, 12, h * 0.1),
      ];
      break;
    case 'person':
      parts = [
        P(w * 0.22, d * 0.25, 0, w * 0.24, d * 0.5, h * 0.47, 'dark'),
        P(w * 0.54, d * 0.25, 0, w * 0.24, d * 0.5, h * 0.47, 'dark'),
        P(w * 0.15, d * 0.15, h * 0.47, w * 0.7, d * 0.7, h * 0.36, tone),
        P(w * 0.25, d * 0.12, h * 0.85, w * 0.5, w * 0.5, h * 0.15, 'warm', { round: true, shade: 0.35 }),
      ];
      break;
    default:
      parts = [P(0, 0, 0, w, d, h)];
  }
  return parts
    .filter((p) => p.w > 0 && p.d > 0 && p.h > 0)
    .map((p) => {
      const q =
        r === 1
          ? { x: d - (p.y + p.d), y: p.x, w: p.d, d: p.w }
          : r === 2
            ? { x: w - (p.x + p.w), y: d - (p.y + p.d), w: p.w, d: p.d }
            : r === 3
              ? { x: p.y, y: w - (p.x + p.w), w: p.d, d: p.w }
              : { x: p.x, y: p.y, w: p.w, d: p.d };
      return { ...p, ...q, x: q.x + i.x, y: q.y + i.y, z: p.z + i.z, item: i.id };
    });
}

// --- 3D ----------------------------------------------------------------------

export type Camera = { az: number; el: number };
export type Pt = [number, number];

/** Parallelprojektion um die Mitte der Fläche. az = Drehung, el = Blickhöhe (Bogenmass). */
export function projector(s: Pick<Space, 'w' | 'd'>, cam: Camera): (x: number, y: number, z: number) => Pt {
  const [ca, sa, ce, se] = [Math.cos(cam.az), Math.sin(cam.az), Math.cos(cam.el), Math.sin(cam.el)];
  return (x, y, z) => {
    const X = x - s.w / 2;
    const Y = y - s.d / 2;
    return [X * ca - Y * sa, (X * sa + Y * ca) * se - z * ce];
  };
}

/** Rand eines stehenden Rads (disc) als Punkte im Raum. */
export function discPoints(b: Box): [number, number, number][] {
  return Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * 2 * Math.PI;
    const z = b.z + (b.h / 2) * (1 + Math.sin(a));
    return b.w >= b.d ? [b.x + (b.w / 2) * (1 + Math.cos(a)), b.y + b.d / 2, z] : [b.x + b.w / 2, b.y + (b.d / 2) * (1 + Math.cos(a)), z];
  });
}

/** Sortiert Quader von hinten nach vorne (exakt für achsparallele Quader, die sich nicht schneiden). */
export function sortBackToFront<T extends Box>(boxes: T[], cam: Camera): T[] {
  const v = [Math.sin(cam.az), Math.cos(cam.az), Math.tan(cam.el)];
  const pr = projector({ w: 0, d: 0 }, cam);
  const info = boxes.map((b) => {
    const pts = [0, 1].flatMap((a) => [0, 1].flatMap((c) => [0, 1].map((e) => pr(b.x + a * b.w, b.y + c * b.d, b.z + e * b.h))));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return {
      lo: [b.x, b.y, b.z],
      hi: [b.x + b.w, b.y + b.d, b.z + b.h],
      l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys),
      depth: (b.x + b.w / 2) * v[0] + (b.y + b.d / 2) * v[1] + (b.z + b.h / 2) * v[2],
    };
  });
  // true, wenn a nie vor b liegen kann (trennende Achse, auf der a weiter weg ist)
  const behind = (a: number, b: number) => {
    for (let k = 0; k < 3; k++) {
      if (info[a].hi[k] <= info[b].lo[k] + EPS && v[k] >= -1e-9) return true;
      if (info[a].lo[k] >= info[b].hi[k] - EPS && v[k] <= 1e-9) return true;
    }
    return false;
  };
  const n = boxes.length;
  const before: number[][] = boxes.map(() => []);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const A = info[a];
      const B = info[b];
      if (A.r <= B.l + EPS || B.r <= A.l + EPS || A.b <= B.t + EPS || B.b <= A.t + EPS) continue;
      const ab = behind(a, b);
      const ba = behind(b, a);
      if (ab && ba) continue;
      if (ab || (!ba && A.depth <= B.depth)) before[b].push(a);
      else before[a].push(b);
    }
  const out: T[] = [];
  const state = new Uint8Array(n);
  const visit = (k: number) => {
    if (state[k]) return; // 1 = in Arbeit (Zyklus): Kante ignorieren
    state[k] = 1;
    for (const p of before[k].sort((x, y) => info[x].depth - info[y].depth)) visit(p);
    state[k] = 2;
    out.push(boxes[k]);
  };
  [...boxes.keys()].sort((x, y) => info[x].depth - info[y].depth).forEach(visit);
  return out;
}

/** Hellt auf (f > 0) oder dunkelt ab (f < 0). */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f >= 0 ? v + (255 - v) * Math.min(1, f) : v * (1 + Math.max(-1, f))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export type WallFace = { side: Side; pts: [number, number, number][]; back: boolean };
/** Wände mit Dachschräge als Polygone; back = steht hinter dem Inhalt und darf gezeichnet werden. */
export function wallFaces(s: Space, cam: Camera): WallFace[] {
  const { w, d, h } = s;
  const H = (x: number, y: number) => ceilingAt(s, x, y);
  const sl = s.slope && s.slope.run > 0 ? s.slope : null;
  // Knick der Schräge entlang einer Wand
  const kx = sl?.side === 'left' ? Math.min(w, sl.run) : sl?.side === 'right' ? Math.max(0, w - sl.run) : null;
  const ky = sl?.side === 'back' ? Math.min(d, sl.run) : sl?.side === 'front' ? Math.max(0, d - sl.run) : null;
  const alongX = (y: number): [number, number, number][] => [
    [0, y, 0], [w, y, 0], [w, y, H(w, y)], ...(kx !== null ? [[kx, y, H(kx, y)] as [number, number, number]] : []), [0, y, H(0, y)],
  ];
  const alongY = (x: number): [number, number, number][] => [
    [x, 0, 0], [x, d, 0], [x, d, H(x, d)], ...(ky !== null ? [[x, ky, H(x, ky)] as [number, number, number]] : []), [x, 0, H(x, 0)],
  ];
  const [vx, vy] = [Math.sin(cam.az), Math.cos(cam.az)];
  const out: WallFace[] = [
    { side: 'back', pts: alongX(0), back: vy > 1e-6 },
    { side: 'front', pts: alongX(d), back: vy < -1e-6 },
    { side: 'left', pts: alongY(0), back: vx > 1e-6 },
    { side: 'right', pts: alongY(w), back: vx < -1e-6 },
  ];
  return h > 0 ? out : [];
}
/** Dachfläche der Schräge als Polygon, falls vorhanden. */
export function slopeFace(s: Space): [number, number, number][] | null {
  if (!s.slope || s.slope.run <= 0) return null;
  const { side } = s.slope;
  const run = Math.min(s.slope.run, side === 'left' || side === 'right' ? s.w : s.d);
  const [x0, x1] = side === 'left' ? [0, run] : side === 'right' ? [s.w, s.w - run] : [0, s.w];
  const [y0, y1] = side === 'back' ? [0, run] : side === 'front' ? [s.d, s.d - run] : [0, s.d];
  const z = (x: number, y: number) => ceilingAt(s, x, y);
  return side === 'left' || side === 'right'
    ? [[x0, 0, z(x0, 0)], [x1, 0, z(x1, 0)], [x1, s.d, z(x1, s.d)], [x0, s.d, z(x0, s.d)]]
    : [[0, y0, z(0, y0)], [s.w, y0, z(s.w, y0)], [s.w, y1, z(s.w, y1)], [0, y1, z(0, y1)]];
}

// --- Material und Zuschnitt --------------------------------------------------

export type Cut = { item: string; part: string; count: number; l: number; b: number; thin?: boolean };
/** Zuschnittliste in mm für alles, was man aus Platten baut. */
export function cutList(p: Plan): Cut[] {
  const t = (p.space.board ?? 18) / 10;
  const out: Cut[] = [];
  const add = (item: string, part: string, count: number, a: number, b: number, thin = false) => {
    if (count > 0 && a > 0 && b > 0) out.push({ item, part, count, l: Math.round(Math.max(a, b) * 10), b: Math.round(Math.min(a, b) * 10), thin });
  };
  for (const i of p.items) {
    const kind = kindOf(i.k);
    if (!kind.build) continue;
    const n = itemName(i);
    const [w, d] = (i.r ?? 0) % 2 ? [i.d, i.w] : [i.w, i.d];
    if (kind.build === 'box') {
      add(n, tr('Seite'), 2, i.h, d);
      add(n, tr('Boden und Deckel'), 2, w - 2 * t, d);
      add(n, tr('Tablar'), kind.shelves ?? 0, w - 2 * t, d);
      add(n, tr('Rückwand'), 1, w, i.h, true);
    } else if (kind.build === 'table') {
      add(n, tr('Tischplatte'), 1, w, d);
    } else {
      const frame = Math.max(5, i.h - 16 - t); // 16 cm Matratze
      add(n, tr('Liegefläche'), 1, w, d);
      add(n, tr('Rahmen lang'), 2, Math.max(w, d), frame);
      add(n, tr('Rahmen kurz und Mitte'), 3, Math.min(w, d) - 2 * t, frame);
    }
  }
  return out;
}

export type Need = { title: string; quantity: number; unit: string; fromItems: boolean };
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Materialbedarf aus dem Plan. fromItems = kommt von gezeichneten Objekten, sonst von der Fläche selbst. */
export function materialNeeds(p: Plan): Need[] {
  const { space: s, items } = p;
  const out: Need[] = [];
  const add = (title: string, quantity: number, unit: string, fromItems = false) => {
    const q = unit === tr('Stk') ? Math.ceil(quantity) : r1(quantity);
    if (q > 0) out.push({ title, quantity: q, unit, fromItems });
  };
  const by = (...ks: string[]) => items.filter((i) => ks.includes(i.k));
  const area = (l: Item[]) => l.reduce((a, i) => a + (i.w * i.d) / 1e4, 0);
  const cuts = cutList(p);
  const sum = (thin: boolean) => cuts.filter((c) => !!c.thin === thin).reduce((a, c) => a + (c.count * c.l * c.b) / 1e6, 0);
  add(tr('Holzplatten {0} mm (mit 15 % Verschnitt)', s.board ?? 18), sum(false) * 1.15, 'm²', true);
  add(tr('Rückwandplatten dünn (mit 15 % Verschnitt)'), sum(true) * 1.15, 'm²', true);
  add(tr('Tischbeine'), items.filter((i) => kindOf(i.k).build === 'table').length * 4, tr('Stk'), true);

  const floor = (s.w * s.d) / 1e4;
  const walls = wallFaces(s, { az: 0.5, el: 0.5 }).reduce((a, f) => a + polygonArea(f), 0) / 1e4;
  const openings = items.filter((i) => kindOf(i.k).opening).reduce((a, i) => a + (Math.max(i.w, i.d) * i.h) / 1e4, 0);
  const wallNet = Math.max(0, walls - openings);
  if (s.cat === 'house') {
    const doors = by('door').reduce((a, i) => a + Math.max(i.w, i.d), 0);
    add(tr('Wandfarbe (2 Anstriche)'), (wallNet * 2) / 7, 'l');
    add(tr('Bodenbelag (mit 10 % Reserve)'), floor * 1.1, 'm²');
    add(tr('Sockelleisten'), Math.max(0, 2 * (s.w + s.d) - doors) / 100, 'm');
    const partition = by('wall');
    add(tr('Ständerprofile für Trennwand'), partition.reduce((a, i) => a + (Math.ceil(Math.max(i.w, i.d) / 62.5) + 1) * (i.h / 100) + (2 * Math.max(i.w, i.d)) / 100, 0), 'm', true);
    add(tr('Gipsplatten für Trennwand (mit 10 % Reserve)'), partition.reduce((a, i) => a + (2 * Math.max(i.w, i.d) * i.h) / 1e4, 0) * 1.1, 'm²', true);
  } else if (s.cat === 'car') {
    add(tr('Bodenplatte (mit 10 % Reserve)'), floor * 1.1, 'm²');
    add(tr('Isolation Boden, Wände und Dach (mit 10 % Reserve)'), (wallNet + 2 * floor) * 1.1, 'm²');
    add(tr('Verkleidung Wände und Dach (mit 10 % Reserve)'), (wallNet + floor) * 1.1, 'm²');
    add(tr('Matratze {0} cm', by('vanbed').map((i) => `${i.w}×${i.d}`).join(', ')), by('vanbed').length, tr('Stk'), true);
  } else {
    const terrace = by('terrace');
    add(tr('Terrassendielen (mit 10 % Reserve)'), area(terrace) * 1.1, 'm²', true);
    add(tr('Unterkonstruktion Terrasse (alle 40 cm)'), terrace.reduce((a, i) => a + (Math.ceil(Math.max(i.w, i.d) / 40) + 1) * (Math.min(i.w, i.d) / 100), 0), 'm', true);
    add(tr('Platten für den Weg (mit 10 % Reserve)'), area(by('path')) * 1.1, 'm²', true);
    const raised = by('raised');
    add(tr('Bretter für Hochbeet'), raised.reduce((a, i) => a + (2 * (i.w + i.d) * i.h) / 1e4, 0) * 1.1, 'm²', true);
    add(tr('Füllung Hochbeet'), raised.reduce((a, i) => a + (i.w * i.d * i.h) / 1e3, 0), 'l', true);
    add(tr('Spielsand'), by('sandbox').reduce((a, i) => a + (i.w * i.d * i.h) / 1e3, 0), 'l', true);
    add(tr('Zaunelemente'), by('fence').reduce((a, i) => a + Math.max(i.w, i.d) / 100, 0), 'm', true);
    add(tr('Heckenpflanzen (2 pro Meter)'), by('hedge').reduce((a, i) => a + Math.max(i.w, i.d) / 50, 0), tr('Stk'), true);
  }
  return out;
}

function polygonArea(f: WallFace): number {
  const pts = f.pts.map((p) => (f.side === 'back' || f.side === 'front' ? [p[0], p[2]] : [p[1], p[2]]));
  return Math.abs(pts.reduce((a, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return a + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2;
}

/** Kennzahlen für die Zusammenfassung. */
export function planStats(p: Plan): { area: number; volume: number; used: number; count: number } {
  const { space: s, items } = p;
  const area = (s.w * s.d) / 1e4;
  const ground = items.filter((i) => solid(i) && i.z < 50).reduce((a, i) => a + (i.w * i.d) / 1e4, 0);
  const real = items.filter((i) => kindOf(i.k).look !== 'person');
  const run = s.slope ? Math.min(s.slope.run, s.slope.side === 'left' || s.slope.side === 'right' ? s.w : s.d) : 0;
  const cross = s.slope ? run / (s.slope.side === 'left' || s.slope.side === 'right' ? s.w : s.d) : 0;
  const lost = s.slope ? ((s.h - s.slope.knee) / 200) * cross * area : 0;
  return { area: r1(area), volume: r1((area * s.h) / 100 - lost), used: Math.min(1, area > 0 ? ground / area : 0), count: real.length };
}
