/** Geometrie der KI-Entwürfe (spec 32): Körper, Reihenfolge beim Zeichnen, lose Teile, Zuschnitt und STL. */
import type { Camera, Pt } from '../planner';
import type { Axis, Build, BuildPart } from './model';

export type V3 = [number, number, number];
/** Konvexer Körper: Ecken, Flächen (gegen den Uhrzeigersinn, von aussen gesehen), Normalen und Kantenrichtungen */
export type Solid = { verts: V3[]; faces: { idx: number[]; n: V3; smooth?: boolean }[]; normals: V3[]; edges: V3[]; mid: V3 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function turn(v: V3, axis: Axis, deg: number): V3 {
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  if (axis === 'x') return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
  if (axis === 'y') return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

const ROUND_SIDES = 20;

/** Querschnitt (u, v) von 0 bis 1, gezogen entlang der Achse */
function profile(p: BuildPart): { ring: Pt[]; axis: Axis } {
  if (p.shape === 'cylinder')
    return { axis: p.axis, ring: Array.from({ length: ROUND_SIDES }, (_, i): Pt => [0.5 + Math.cos((i / ROUND_SIDES) * 2 * Math.PI) / 2, 0.5 + Math.sin((i / ROUND_SIDES) * 2 * Math.PI) / 2]) };
  if (p.shape === 'prism') return { axis: p.axis === 'x' ? 'x' : 'y', ring: [[0, 0], [1, 0], [0.5, 1]] };
  return { axis: 'z', ring: [[0, 0], [1, 0], [1, 1], [0, 1]] };
}

export function solidOf(p: BuildPart, shift: V3 = [0, 0, 0]): Solid {
  const { ring, axis } = profile(p);
  const at = (u: number, v: number, t: number): V3 => (axis === 'z' ? [u, v, t] : axis === 'y' ? [u, t, v] : [t, u, v]);
  const half: V3 = [p.w / 2, p.d / 2, p.h / 2];
  const mid = add([p.x + half[0], p.y + half[1], p.z + half[2]], shift);
  const place = (q: V3) => add(turn([(q[0] * 2 - 1) * half[0], (q[1] * 2 - 1) * half[1], (q[2] * 2 - 1) * half[2]], p.tilt_axis, p.tilt), mid);
  const n = ring.length;
  const verts = [...ring.map(([u, v]) => place(at(u, v, 0))), ...ring.map(([u, v]) => place(at(u, v, 1)))];
  const centre = verts.reduce(add, [0, 0, 0]).map((c) => c / verts.length) as V3;
  const face = (idx: number[], smooth?: boolean) => {
    const nrm = unit(cross(sub(verts[idx[1]], verts[idx[0]]), sub(verts[idx[2]], verts[idx[0]])));
    // Ring kann je nach Achse gespiegelt sein: Normale immer nach aussen drehen
    return dot(nrm, sub(verts[idx[0]], centre)) >= 0 ? { idx, n: nrm, smooth } : { idx: [...idx].reverse(), n: nrm.map((c) => -c) as V3, smooth };
  };
  const up = Array.from({ length: n }, (_, i) => i);
  const faces = [face(up), face(up.map((i) => i + n)), ...up.map((i) => face([i, (i + 1) % n, ((i + 1) % n) + n, i + n], p.shape === 'cylinder'))];
  const basis = (['x', 'y', 'z'] as const).map((_, k) => turn([k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0], p.tilt_axis, p.tilt));
  return {
    verts,
    faces,
    mid,
    normals: p.shape === 'prism' ? faces.map((f) => f.n) : p.shape === 'cylinder' ? faces.slice(0, 2 + ROUND_SIDES / 2).map((f) => f.n) : basis,
    edges: p.shape === 'prism' ? faces.flatMap((f) => (f.idx.length === 3 ? f.idx.map((a, i) => unit(sub(verts[f.idx[(i + 1) % 3]], verts[a]))) : [])).concat(basis) : basis,
  };
}

/** Bester trennender Schnitt zwischen zwei Körpern: gap > 0 = Abstand, < 0 = sie stecken ineinander. n zeigt von a nach b. */
export function separation(a: Solid, b: Solid): { gap: number; n: V3 } {
  let best = { gap: -Infinity, n: [0, 0, 1] as V3 };
  const test = (axis: V3) => {
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const v of a.verts) {
      const k = dot(v, axis);
      if (k < a0) a0 = k;
      if (k > a1) a1 = k;
    }
    for (const v of b.verts) {
      const k = dot(v, axis);
      if (k < b0) b0 = k;
      if (k > b1) b1 = k;
    }
    if (b0 - a1 > best.gap) best = { gap: b0 - a1, n: axis };
    if (a0 - b1 > best.gap) best = { gap: a0 - b1, n: [-axis[0], -axis[1], -axis[2]] };
  };
  a.normals.forEach(test);
  b.normals.forEach(test);
  if (best.gap < -0.01)
    for (const e of a.edges)
      for (const f of b.edges) {
        const c = cross(e, f);
        if (Math.hypot(...c) > 1e-6) test(unit(c));
      }
  return best;
}

/** Richtung zum Auge; passt zu projector() im Bauplaner */
export const viewDir = (cam: Camera): V3 => [Math.sin(cam.az) * Math.cos(cam.el), Math.cos(cam.az) * Math.cos(cam.el), Math.sin(cam.el)];

export function projectAt(cam: Camera, mid: Pt): (v: V3) => Pt {
  const [ca, sa, ce, se] = [Math.cos(cam.az), Math.sin(cam.az), Math.cos(cam.el), Math.sin(cam.el)];
  return ([x, y, z]) => {
    const X = x - mid[0];
    const Y = y - mid[1];
    return [X * ca - Y * sa, (X * sa + Y * ca) * se - z * ce];
  };
}

/** Stück eines Teils im Bild. edge[i] = Kante von Punkt i zum nächsten ist eine echte Kante, keine Schnittlinie. */
export type PieceFace = { pts: V3[]; edge: boolean[]; n: V3; smooth?: boolean };
export type Piece = { part: number; faces: PieceFace[] };
/** Baum aus trennenden Ebenen: lo liegt gegen die Normale, hi in ihre Richtung */
export type Scene = { pieces: Piece[] } | { n: V3; lo: Scene; hi: Scene };

const TOUCH = 0.05; // so weit dürfen Teile ineinanderstecken, ohne dass sie zerschnitten werden

function cutPiece(p: Piece, n: V3, t: number, keepHigh: boolean): Piece {
  const side = (v: V3) => (keepHigh ? dot(v, n) - t : t - dot(v, n));
  const faces = p.faces.flatMap((f): PieceFace[] => {
    const pts: V3[] = [];
    const edge: boolean[] = [];
    f.pts.forEach((a, i) => {
      const b = f.pts[(i + 1) % f.pts.length];
      const [da, db] = [side(a), side(b)];
      if (da >= 0) {
        pts.push(a);
        edge.push(f.edge[i]);
      }
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const k = da / (da - db);
        pts.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
        // Austritt: ab hier läuft die Schnittlinie. Eintritt: der Rest der alten Kante.
        edge.push(da < 0 && f.edge[i]);
      } else if (da >= 0 && da < 1e-9 && db < 0) edge[edge.length - 1] = false;
    });
    return pts.length >= 3 ? [{ ...f, pts, edge }] : [];
  });
  return { part: p.part, faces };
}

/**
 * Ordnet die Körper für jede Blickrichtung gleichzeitig. Mit einer Reihenfolge allein geht das nicht immer: Drei Teile
 * können sich im Kreis verdecken (Latte vor Pfosten vor Träger vor Latte). Dann wird ein Teil unsichtbar zerschnitten.
 */
export function sceneOf(solids: Solid[]): Scene {
  const normals: V3[] = [];
  for (const s of solids)
    for (const n of s.normals.length > 8 ? s.edges : s.normals) if (!normals.some((m) => Math.abs(dot(m, n)) > 0.99999)) normals.push(n);
  const split = (pieces: Piece[], depth: number): Scene => {
    if (pieces.length < 2 || depth > 60) return { pieces };
    let best: { n: V3; t: number; cost: number } | null = null;
    const range = (p: Piece, n: V3) => {
      let [lo, hi] = [Infinity, -Infinity];
      for (const f of p.faces)
        for (const v of f.pts) {
          const k = dot(v, n);
          if (k < lo) lo = k;
          if (k > hi) hi = k;
        }
      return [lo, hi];
    };
    for (const n of normals) {
      const r = pieces.map((p) => range(p, n));
      for (const t of new Set(r.flat())) {
        let [below, above, cut] = [0, 0, 0];
        for (const [lo, hi] of r)
          if (hi <= t + TOUCH && lo < t - 1e-6) below++;
          else if (lo >= t - TOUCH) above++;
          else if (hi <= t + TOUCH) below++;
          else cut++;
        if (!(below && above) && !(cut && below + above)) continue;
        const cost = cut * 1000 + Math.abs(below - above);
        if (!best || cost < best.cost) best = { n, t, cost };
      }
    }
    // Was übrig bleibt, steckt ineinander: das Kleine zuerst, damit das Grosse es verdeckt
    if (!best) return { pieces: [...pieces].sort((a, b) => spread(a) - spread(b)) };
    const { n, t } = best;
    const [lo, hi]: [Piece[], Piece[]] = [[], []];
    for (const p of pieces) {
      const [a, b] = range(p, n);
      if (b <= t + TOUCH && a < t - 1e-6) lo.push(p);
      else if (a >= t - TOUCH) hi.push(p);
      else if (b <= t + TOUCH) lo.push(p);
      else {
        lo.push(cutPiece(p, n, t, false));
        hi.push(cutPiece(p, n, t, true));
      }
    }
    return { n, lo: split(lo, depth + 1), hi: split(hi, depth + 1) };
  };
  return split(
    solids.map((s, part) => ({ part, faces: s.faces.map((f) => ({ pts: f.idx.map((i) => s.verts[i]), edge: f.idx.map(() => !f.smooth), n: f.n, smooth: f.smooth })) })),
    0,
  );
}

function spread(p: Piece): number {
  const v = p.faces.flatMap((f) => f.pts);
  return [0, 1, 2].reduce((k, i) => k * (Math.max(...v.map((q) => q[i])) - Math.min(...v.map((q) => q[i])) + 0.01), 1);
}

export type DrawFace = { part: number; face: PieceFace };
/** Sichtbare Flächen von hinten nach vorne */
export function visibleFaces(scene: Scene, cam: Camera): DrawFace[] {
  const eye = viewDir(cam);
  const out: DrawFace[] = [];
  const walk = (s: Scene) => {
    if ('pieces' in s) {
      for (const p of s.pieces) for (const face of p.faces) if (dot(face.n, eye) > 1e-6) out.push({ part: p.part, face });
      return;
    }
    const near = dot(s.n, eye) > 0;
    walk(near ? s.lo : s.hi);
    walk(near ? s.hi : s.lo);
  };
  walk(scene);
  return out;
}

/** Echte Kanten einer Fläche als SVG-Pfad; null = keine Schnittlinie, der Rand der Fläche genügt */
export function edgePath(f: PieceFace, pr: (v: V3) => Pt): string | null {
  if (f.edge.every(Boolean)) return null;
  const s = (v: V3) => pr(v).map((c) => c.toFixed(2)).join(' ');
  return f.pts.map((p, i) => (f.edge[i] ? `M${s(p)}L${s(f.pts[(i + 1) % f.pts.length])}` : '')).join('');
}

export type Bounds = { lo: V3; hi: V3 };
export function boundsOf(solids: Solid[]): Bounds {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const s of solids)
    for (const v of s.verts)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], v[k]);
        hi[k] = Math.max(hi[k], v[k]);
      }
  return { lo, hi };
}
export function buildSize(m: Build): { w: number; d: number; h: number } {
  const { lo, hi } = boundsOf(m.parts.map((p) => solidOf(p)));
  return { w: hi[0] - lo[0], d: hi[1] - lo[1], h: hi[2] - lo[2] };
}

/** Verschiebung je Teil beim Auseinanderziehen (f = 0 bis 1): weg von der Mitte, nach oben etwas stärker */
export function explodeShift(p: BuildPart, b: Bounds, f: number): V3 {
  const c: V3 = [p.x + p.w / 2, p.y + p.d / 2, p.z + p.h / 2];
  return [(c[0] - (b.lo[0] + b.hi[0]) / 2) * f * 0.8, (c[1] - (b.lo[1] + b.hi[1]) / 2) * f * 0.8, (c[2] - b.lo[2]) * f];
}

/** Teile, die nichts berühren: alles ausserhalb der grössten zusammenhängenden Gruppe */
export function looseParts(m: Build): number[] {
  const solids = m.parts.map((p) => solidOf(p));
  const group = solids.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let a = 0; a < solids.length; a++)
    for (let b = a + 1; b < solids.length; b++) if (root(a) !== root(b) && separation(solids[a], solids[b]).gap <= 0.3) group[root(a)] = root(b);
  const size = new Map<number, number>();
  solids.forEach((_, i) => size.set(root(i), (size.get(root(i)) ?? 0) + 1));
  const main = [...size].sort((x, y) => y[1] - x[1])[0]?.[0];
  return solids.flatMap((_, i) => (root(i) === main ? [] : [i]));
}

export type CutRow = { name: string; material: string; count: number; mm: number[]; round: boolean; parts: number[] };
/** Gleiche Teile zusammengefasst; Masse in mm, längstes zuerst (Rundes: Länge, Durchmesser) */
export function buildCuts(m: Build): CutRow[] {
  const rows = new Map<string, CutRow>();
  m.parts.forEach((p, i) => {
    const dims = [p.w, p.d, p.h].map((v) => Math.round(v * 10));
    const k = { x: 0, y: 1, z: 2 }[p.axis];
    const mm = p.shape === 'cylinder' ? [dims[k], Math.max(...dims.filter((_, j) => j !== k))] : [...dims].sort((a, b) => b - a);
    const key = [p.material, p.shape, ...mm].join('|');
    const row = rows.get(key);
    if (row) {
      row.count++;
      row.parts.push(i);
      if (!row.name.split(', ').includes(p.name) && row.name.length + p.name.length < 60) row.name += ', ' + p.name;
    } else rows.set(key, { name: p.name, material: p.material, count: 1, mm, round: p.shape === 'cylinder', parts: [i] });
  });
  return [...rows.values()];
}

/** STL (Text) in Millimetern für Slicer; scale 0.1 = Modell 1:10 */
export function buildStl(m: Build, scale = 1): string {
  const k = 10 * scale;
  const solids = m.parts.map((p) => solidOf(p));
  const { lo } = boundsOf(solids);
  const f = (n: number) => String(Math.round(n * 1000) / 1000);
  const out = ['solid entwurf'];
  for (const s of solids)
    for (const { idx, n } of s.faces)
      for (let i = 1; i < idx.length - 1; i++) {
        out.push(`facet normal ${n.map(f).join(' ')}`, 'outer loop');
        for (const v of [idx[0], idx[i], idx[i + 1]]) out.push('vertex ' + s.verts[v].map((c, j) => f((c - lo[j]) * k)).join(' '));
        out.push('endloop', 'endfacet');
      }
  out.push('endsolid entwurf');
  return out.join('\n');
}

/** Helligkeit einer Fläche nach ihrer Richtung, gleich wie bei den Quadern im Bauplaner */
export const faceLight = (n: V3) => -0.2 * n[0] * n[0] - 0.07 * n[1] * n[1] + (n[2] > 0 ? 0.16 : -0.3) * n[2] * n[2];

/** Punkt im Bild (gleiche Einheit wie projectAt) in einer konvexen Fläche? */
export function inFace(p: Pt, poly: Pt[]): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const k = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (Math.abs(k) < 1e-9) continue;
    if (sign && Math.sign(k) !== sign) return false;
    sign = Math.sign(k);
  }
  return true;
}
