import { tr } from '../i18n';
import { monthName, weekdayName, type Wrapped } from './wrapped';

/**
 * Jahresrückblick als teilbares Bild (Testkunden 30.12.: «ein Text geht im Familienchat unter»).
 * Bewusst ohne Haushaltsnamen, ohne Personennamen und ohne Beträge: nur Zahlen und das Lieblings-Ämtli.
 * Eine Szene, zwei Ausgaben: SVG-Text (Web, Tests) und react-native-svg (App).
 */
export const IMG_W = 1080;
export const IMG_H = 1350;

export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number; r: number; fill: string }
  | { t: 'text'; x: number; y: number; size: number; weight: number; fill: string; text: string; anchor?: 'start' | 'middle' };

const BG = '#FFF7EE';
const HERO = '#B23E22';
const TILES = [
  { bg: '#C9EEDB', fg: '#1E6B4A' },
  { bg: '#FFD9C7', fg: '#A3401E' },
  { bg: '#D3ECFF', fg: '#245F94' },
  { bg: '#FFF0B8', fg: '#7A5A00' },
  { bg: '#E5DBFF', fg: '#5A3FB0' },
  { bg: '#FFD6E4', fg: '#9C2F57' },
];

/** Kürzt auf eine Zeile im Bild */
export function fit(text: string, max: number): string {
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

export function wrapScene(w: Wrapped, footer: string, household?: string): Shape[] {
  const s: Shape[] = [{ t: 'rect', x: 0, y: 0, w: IMG_W, h: IMG_H, r: 0, fill: BG }];
  s.push({ t: 'rect', x: 60, y: 60, w: 960, h: 330, r: 56, fill: HERO });
  s.push({ t: 'text', x: 120, y: 160, size: 44, weight: 700, fill: '#FFE3D8', text: household?.trim() ? fit(tr('{0} · unser Jahr', household.trim()), 34) : tr('Unser Familienjahr') });
  s.push({ t: 'text', x: 120, y: 300, size: 150, weight: 800, fill: '#FFFFFF', text: String(w.year) });
  s.push({ t: 'text', x: 120, y: 356, size: 38, weight: 600, fill: '#FFE3D8', text: tr('Was wir zusammen geschafft haben') });

  const tiles: { emoji: string; big: string; label: string }[] = [{ emoji: '✅', big: String(w.done), label: tr('Ämtli erledigt') }];
  if (w.together) tiles.push({ emoji: '🤝', big: String(w.together), label: tr('zusammen angepackt') });
  if (w.streak > 1) tiles.push({ emoji: '🔥', big: String(w.streak), label: tr('Tage am Stück') });
  if (w.thanks) tiles.push({ emoji: '💚', big: String(w.thanks), label: tr('Mal Danke') });
  if (w.stars) tiles.push({ emoji: '⭐', big: String(w.stars), label: w.stars === 1 ? tr('Stern für die Kinder') : tr('Sterne für die Kinder') });
  if (w.people.length > 1) tiles.push({ emoji: '👨‍👩‍👧', big: String(w.people.length), label: tr('haben mitgeholfen') });
  const shown = tiles.slice(0, 4);
  shown.forEach((tile, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 60 + col * 490;
    const y = 430 + row * 290;
    const c = TILES[i];
    // ungerade Zahl: die letzte Kachel geht über die ganze Breite
    const wide = i === shown.length - 1 && shown.length % 2 === 1;
    s.push({ t: 'rect', x, y, w: wide ? 960 : 470, h: 260, r: 48, fill: c.bg });
    s.push({ t: 'text', x: x + 44, y: y + 100, size: 60, weight: 400, fill: c.fg, text: tile.emoji });
    s.push({ t: 'text', x: x + 44, y: y + 185, size: 88, weight: 800, fill: c.fg, text: tile.big });
    s.push({ t: 'text', x: x + 44, y: y + 232, size: 34, weight: 700, fill: c.fg, text: fit(tile.label, 22) });
  });

  const rows = Math.ceil(shown.length / 2);
  let y = 430 + rows * 290 + 10;
  const bottom: string[] = [];
  if (w.topTask) bottom.push(tr('🏆 Dauerbrenner: {0}', fit(w.topTask.title, 26)));
  if (w.busiestWeekday !== null) bottom.push(tr('🗓️ Fleissigster Tag: {0}', weekdayName(w.busiestWeekday)));
  if (w.busiestMonth !== null) bottom.push(tr('🌟 Stärkster Monat: {0}', monthName(w.busiestMonth)));
  for (const line of bottom.slice(0, 3)) {
    if (y + 60 > IMG_H - 110) break;
    s.push({ t: 'text', x: 80, y: y + 50, size: 42, weight: 700, fill: '#3B2F2A', text: line });
    y += 74;
  }
  s.push({ t: 'text', x: IMG_W / 2, y: IMG_H - 60, size: 34, weight: 600, fill: '#7A6B60', text: footer, anchor: 'middle' });
  return s;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sceneToSvg(scene: Shape[]): string {
  const body = scene
    .map((sh) =>
      sh.t === 'rect'
        ? `<rect x="${sh.x}" y="${sh.y}" width="${sh.w}" height="${sh.h}" rx="${sh.r}" fill="${sh.fill}"/>`
        : `<text x="${sh.x}" y="${sh.y}" font-size="${sh.size}" font-weight="${sh.weight}" fill="${sh.fill}"${sh.anchor === 'middle' ? ' text-anchor="middle"' : ''} font-family="Nunito, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">${esc(sh.text)}</text>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMG_W}" height="${IMG_H}" viewBox="0 0 ${IMG_W} ${IMG_H}">${body}</svg>`;
}
