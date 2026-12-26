// Von Hand gebaute Modelle für die Tests des KI-Entwurfs (spec 32). Keine echten KI-Antworten.
const part = (step, name, material, x, y, z, w, d, h, more = {}) => ({ name, material, tone: 'wood', shape: 'box', axis: 'z', x, y, z, w, d, h, tilt_axis: 'x', tilt: 0, step, ...more });

/** Schuhregal, w cm breit, n Tablare */
function shelf(w = 80, n = 4) {
  const M = 'Fichte, 18 mm';
  const H = 20 + (n - 1) * 24;
  return {
    title: 'Schuhregal aus Fichte',
    parts: [
      part(1, 'Seite', M, 0, 0, 0, 1.8, 30, H), part(1, 'Seite', M, w - 1.8, 0, 0, 1.8, 30, H),
      ...Array.from({ length: n }, (_, i) => part(2, 'Tablar', M, 1.8, 0.4, 6 + i * 24, w - 3.6, 29.6, 1.8)),
      part(3, 'Rückwand', 'Sperrholz, 4 mm', 1.8, 0, 0, w - 3.6, 0.4, H, { tone: 'warm' }),
    ],
    steps: ['Alle Teile zuschneiden, Kanten schleifen und die Seiten aufstellen.', 'Die Tablare zwischen die Seiten schrauben.', 'Die Rückwand einsetzen und festschrauben.'],
    extras: ['32 Holzschrauben 4 × 40 mm'],
    tools: ['Akkuschrauber', 'Schleifpapier'],
    note: 'Angenommen ist ein Abstand von 24 cm zwischen den Tablaren.',
  };
}

/** Gartenbank mit schräger Lehne und runden Stäben */
function bench(w = 140) {
  const M = 'Lärche, 40 mm';
  const legs = [4, w - 12].flatMap((x) => [part(1, 'Bein vorne', M, x, 44, 0, 8, 6, 41), part(1, 'Bein hinten', M, x, 4, 0, 8, 6, 41), part(1, 'Querholz', M, x, 10, 33, 8, 34, 8)]);
  return {
    title: 'Gartenbank mit schräger Lehne',
    parts: [
      ...legs,
      ...[4, 15, 26, 37.4].map((y) => part(2, 'Sitzlatte', M, 0, y, 41, w, 10.4, 4)),
      ...[10, w - 18].map((x) => part(3, 'Lehnenstütze', M, x, 0.2, 40, 8, 4, 50, { tilt: 12 })),
      ...[53, 65, 77].map((z) => part(4, 'Lehnenlatte', M, 0, 5.87 - (z - 53) * 0.2126, z, w, 2.6, 9, { tilt: 12, tone: 'warm' })),
    ],
    steps: ['Beine und Querhölzer zu zwei Gestellen verschrauben.', 'Sitzlatten mit 6 mm Abstand auf die Gestelle schrauben.', 'Stützen für die Lehne mit 12 Grad Neigung anschrauben.', 'Lehnenlatten montieren und alles ölen.'],
    extras: ['40 Edelstahlschrauben 5 × 70 mm', 'Holzöl für aussen'], tools: ['Säge', 'Akkuschrauber', 'Winkelmesser'],
    note: 'Sitzhöhe 45 cm. Vor dem ersten Sitzen alle Schrauben nachziehen.',
  };
}
const saved = (...versions) => [{ t: 'build', at: versions.length - 1, busy: null, err: null }, ...versions.map(([ask, model]) => ({ t: 'version', ask, model }))];
module.exports = { shelf, bench, saved };
