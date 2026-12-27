/** Von Hand gebautes Beispiel (kein KI-Ergebnis), zeigt ohne Abo, was ein Entwurf kann. In der App immer als «Beispiel» angeschrieben. */
import { tr } from '../../i18n';
import type { Build, BuildPart } from './model';

const box = (step: number, name: string, x: number, y: number, z: number, w: number, d: number, h: number, more: Partial<BuildPart> = {}): BuildPart => ({
  name, material: tr('Lärche, 18 mm'), tone: 'wood', shape: 'box', axis: 'z', x, y, z, w, d, h, tilt_axis: 'x', tilt: 0, step, ...more,
});

/** Vogelhaus: 24 × 20 cm Grundfläche, Satteldach mit 45 Grad */
const T = 1.8;
// Die linke Dachplatte läuft über den First und deckt die Kante der rechten, darum ist sie um die Brettdicke länger
const roof = (side: 1 | -1): BuildPart => {
  const k = Math.SQRT1_2;
  const len = side > 0 ? 17.2 : 19;
  const along = side > 0 ? len / 2 : len / 2 - T; // First bis Plattenmitte
  return box(4, side > 0 ? tr('Dachplatte rechts') : tr('Dachplatte links'), 12 + side * (along + T / 2) * k - len / 2, -3, 30 + (T / 2 - along) * k - T / 2, len, 26, T, { tilt_axis: 'y', tilt: side * 45, tone: 'dark' });
};
export const sampleBuild = (): Build => ({
  title: tr('Vogelhaus mit Satteldach'),
  parts: [
    box(1, tr('Bodenplatte'), 0, 0, 0, 24, 20, T),
    box(2, tr('Seitenwand'), 0, 0, T, T, 20, 16.2),
    box(2, tr('Seitenwand'), 24 - T, 0, T, T, 20, 16.2),
    box(2, tr('Rückwand'), T, 0, T, 24 - 2 * T, T, 16.2),
    box(2, tr('Leiste vorne'), T, 20 - T, T, 24 - 2 * T, T, 4),
    box(3, tr('Giebel'), 0, 0, 18, 24, T, 12, { shape: 'prism', axis: 'y' }),
    box(3, tr('Giebel'), 0, 20 - T, 18, 24, T, 12, { shape: 'prism', axis: 'y' }),
    roof(-1),
    roof(1),
    box(5, tr('Sitzstange'), 4, 20, 3.5, 1.2, 8, 1.2, { shape: 'cylinder', axis: 'y', material: tr('Rundholz, 12 mm'), tone: 'warm' }),
  ],
  steps: [
    tr('Alle Bretter zuschneiden und die Kanten schleifen.'),
    tr('Seitenwände, Rückwand und die Leiste vorne auf die Bodenplatte schrauben.'),
    tr('Die beiden Giebel bündig auf die Wände setzen und verschrauben.'),
    tr('Die Dachplatten auf die Giebel legen, oben zusammenstossen lassen und anschrauben.'),
    tr('Ein Loch mit 12 mm bohren und die Sitzstange einleimen.'),
  ],
  extras: [tr('24 Holzschrauben 4 × 40 mm, rostfrei'), tr('Wasserfester Holzleim')],
  tools: [tr('Säge'), tr('Akkuschrauber'), tr('Schleifpapier')],
  note: tr('Aussen nur ungiftige Lasur verwenden und innen roh lassen.'),
});
