/** KI-Entwurf (spec 32) zum Drucken oder als PDF: Bild, Zuschnitt, Material und Bauanleitung. */
import { PlanColors } from '../../constants/theme';
import { tr } from '../../i18n';
import { shade, type Pt } from '../planner';
import type { Build } from './model';
import { boundsOf, buildCuts, buildSize, drawOrder, faceLight, pairsOf, projectAt, solidOf, viewDir } from './solid';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const cutSize = (c: { mm: number[]; round: boolean }) => (c.round ? c.mm[0] + ' mm, ⌀ ' + c.mm[1] + ' mm' : `${c.mm.join(' × ')} mm`);
const cm = (n: number) => String(Math.round(n * 10) / 10);
export const buildSizeLabel = (m: Build) => {
  const s = buildSize(m);
  return `${cm(s.w)} × ${cm(s.d)} × ${cm(s.h)} cm`;
};

/** Standbild; step = nur Teile bis zu diesem Schritt */
export function buildSvg(m: Build, step = Infinity): string {
  const cam = { az: 0.6, el: 0.5 };
  const parts = m.parts.filter((p) => p.step <= step);
  const solids = parts.map((p) => solidOf(p));
  const { lo, hi } = boundsOf(m.parts.map((p) => solidOf(p)));
  const pr = projectAt(cam, [0, 0]);
  const eye = viewDir(cam);
  const all = [lo[0], hi[0]].flatMap((x) => [lo[1], hi[1]].flatMap((y) => [lo[2], hi[2]].map((z) => pr([x, y, z]))));
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const lw = Math.max(w, h) / 500;
  const poly = (l: Pt[], fill: string, stroke: string) => `<polygon points="${l.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${lw}" stroke-linejoin="round"/>`;
  const body = drawOrder(solids, pairsOf(solids), cam).flatMap((k) =>
    solids[k].faces.flatMap((f) => {
      if (f.n[0] * eye[0] + f.n[1] * eye[1] + f.n[2] * eye[2] <= 1e-6) return [];
      const base = PlanColors.light[parts[k].tone];
      const fill = shade(base, faceLight(f.n));
      return [poly(f.idx.map((i) => pr(solids[k].verts[i])), fill, f.smooth ? fill : shade(base, -0.3))];
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - lw} ${y0 - lw} ${w + 2 * lw} ${h + 2 * lw}">${body.join('')}</svg>`;
}

export function buildHtml(title: string, m: Build): string {
  const h2 = (t: string) => `<h2>${esc(t)}</h2>`;
  const ul = (l: string[]) => `<ul>${l.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`;
  const cuts = buildCuts(m);
  return [
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>`,
    '<style>body{font-family:Helvetica,Arial,sans-serif;margin:24px}h1{font-size:22px}h2{font-size:16px;margin-top:24px}.big svg{width:100%;height:340px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border-bottom:1px solid silver;text-align:left;padding:5px}li{margin:4px 0}.step{display:flex;gap:16px;align-items:center;break-inside:avoid;margin:12px 0}.step svg{width:150px;height:110px;flex:none}</style></head><body>',
    `<h1>${esc(title)}</h1><p>${esc(tr('Breite × Tiefe × Höhe'))}: ${esc(buildSizeLabel(m))}</p>`,
    `<div class="big">${buildSvg(m)}</div>`,
    m.note ? `<p>${esc(m.note)}</p>` : '',
    h2(tr('Zuschnitt')),
    '<table><tr>' + [tr('Anzahl'), tr('Teil'), tr('Material'), tr('Masse')].map((t) => `<th>${esc(t)}</th>`).join('') + '</tr>',
    ...cuts.map((c) => `<tr><td>${c.count}</td><td>${esc(c.name)}</td><td>${esc(c.material)}</td><td>${esc(cutSize(c))}</td></tr>`),
    '</table>',
    m.extras.length ? h2(tr('Dazu brauchst du')) + ul(m.extras) : '',
    m.tools.length ? h2(tr('Werkzeug')) + ul(m.tools) : '',
    m.steps.length ? h2(tr('Bauanleitung')) : '',
    ...m.steps.map((s, i) => `<div class="step">${buildSvg(m, i + 1)}<p><b>${i + 1}.</b> ${esc(s)}</p></div>`),
    '</body></html>',
  ].join('');
}
