/** Bauplaner (spec 22): Plan mit Massen, Objektliste und Zuschnitt zum Drucken oder als PDF. */
import { tr } from '../i18n';
import { archBoxes, cutList, formatLength, itemName, materialNeeds, sizeLabel, type Plan } from './planner';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const row = (cells: (string | number)[], tag = 'td') => '<tr>' + cells.map((c) => '<' + tag + '>' + esc(String(c)) + '</' + tag + '>').join('') + '</tr>';
const table = (head: string[], rows: (string | number)[][]) => '<table>' + row(head, 'th') + rows.map((r) => row(r)).join('') + '</table>';

export function planSvg(plan: Plan): string {
  const { space: s, items } = plan;
  const u = Math.max(s.w, s.d) / 100;
  const m = u * 7;
  const text = (x: number, y: number, t: string, size: number, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" ${extra}>${esc(t)}</text>`;
  const box = (x: number, y: number, w: number, d: number, extra: string) => `<rect x="${x}" y="${y}" width="${w}" height="${d}" ${extra}/>`;
  const sorted = [...items].sort((a, b) => b.w * b.d - a.w * a.d);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${s.w + 2 * m} ${s.d + 2 * m}" font-family="Helvetica, Arial, sans-serif">`,
    box(0, 0, s.w, s.d, `fill="white" stroke="black" stroke-width="${u * 0.6}"`),
    ...archBoxes(s).map((a) => box(a.x, a.y, a.w, a.d, `fill="lightgray" stroke="gray" stroke-width="${u * 0.2}"`)),
    ...sorted.flatMap((i) => {
      const n = String(items.indexOf(i) + 1);
      return [box(i.x, i.y, i.w, i.d, `fill="whitesmoke" fill-opacity="0.8" stroke="black" stroke-width="${u * 0.25}"`), text(i.x + i.w / 2, i.y + i.d / 2 + u, n, u * 3, 'font-weight="bold"')];
    }),
    text(s.w / 2, -m * 0.4, formatLength(s.w), u * 3),
    text(-m * 0.4, s.d / 2, formatLength(s.d), u * 3, `transform="rotate(-90 ${-m * 0.4} ${s.d / 2})"`),
    '</svg>',
  ].join('');
}

export function planHtml(title: string, plan: Plan): string {
  const { space: s, items } = plan;
  const cuts = cutList(plan);
  const h2 = (t: string) => '<h2>' + esc(t) + '</h2>';
  return [
    '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title>',
    '<style>body{font-family:Helvetica,Arial,sans-serif;margin:24px}h1{font-size:22px}h2{font-size:16px;margin-top:24px}svg{width:100%;max-height:480px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border-bottom:1px solid silver;text-align:left;padding:5px}</style></head><body>',
    '<h1>' + esc(title) + '</h1>',
    '<p>' + esc([formatLength(s.w), formatLength(s.d), ...(s.cat === 'garden' ? [] : [formatLength(s.h)])].join(' × ')) + '</p>',
    planSvg(plan),
    items.length
      ? h2(tr('Objekte')) +
        table(
          ['Nr.', tr('Objekt'), tr('Breite × Tiefe × Höhe'), tr('von links'), tr('von hinten'), tr('ab Boden')],
          items.map((i, k) => [k + 1, itemName(i), sizeLabel(i), formatLength(i.x), formatLength(i.y), formatLength(i.z)]),
        )
      : '',
    cuts.length ? h2(tr('Zuschnitt (mm)')) + table([tr('Möbel'), tr('Teil'), tr('Anzahl'), tr('Länge'), tr('Breite')], cuts.map((c) => [c.item, c.part, c.count, c.l, c.b])) : '',
    h2(tr('Material')) + table([tr('Material'), tr('Menge')], materialNeeds(plan).map((n) => [n.title, `${n.quantity} ${n.unit}`])),
    '</body></html>',
  ].join('');
}
