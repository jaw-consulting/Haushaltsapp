import { describe, expect, it } from 'vitest';

import { planHtml } from './plan-html';
import {
  ceilingAt, cutList, defaultSpace, hitItem, isPlan, itemsCollide, KINDS, makeItem, materialNeeds, parseLength, partsOf, placeNew, planIssues,
  planStats, readPlan, rotateItem, snapPosition, sortBackToFront, vanSpace, VEHICLES, wallFaces, writePlan, type Box, type Plan, type Space,
} from './planner';
import { CHECKS, planFrom, TEMPLATES } from './project-templates';

const room: Space = { t: 'space', cat: 'house', w: 400, d: 300, h: 240, board: 20 };
const plan = (items = [] as Plan['items'], space = room): Plan => ({ space, items });

describe('Masse eingeben', () => {
  it('versteht cm, m und mm', () => {
    expect(parseLength('240')).toBe(240);
    expect(parseLength('2,40')).toBe(240);
    expect(parseLength('2.4 m')).toBe(240);
    expect(parseLength('600 mm')).toBe(60);
    expect(parseLength('62.5')).toBe(62.5);
    expect(parseLength('12.5 cm')).toBe(12.5);
    expect(parseLength('0')).toBe(0);
  });
  it('lehnt Unsinn ab', () => {
    for (const s of ['', 'abc', '-5', '2 x 3', '200 m']) expect(parseLength(s)).toBeNull();
  });
});

describe('Speichern und Lesen', () => {
  it('liest zurück, was geschrieben wurde', () => {
    const p = plan([makeItem('table', { x: 10 })]);
    const w = writePlan(p);
    expect(readPlan(JSON.parse(JSON.stringify(w.shapes)))).toEqual(p);
    expect([w.width, w.height]).toEqual([400, 300]);
  });
  it('hält die Grenzen der Datenbank ein (100 bis 10000)', () => {
    const w = writePlan(plan([], { ...room, w: 60, d: 45.5 }));
    expect([w.width, w.height]).toEqual([100, 100]);
  });
  it('erkennt alte Skizzen und repariert kaputte Werte', () => {
    expect(isPlan([{ t: 'line' }])).toBe(false);
    expect(readPlan([])).toBeNull();
    const p = readPlan([{ t: 'space', cat: 'boot', w: 'x', d: null, h: 240 }, { t: 'item', id: 'a', k: 'weg', x: null }, { t: 'line' }])!;
    expect(p.space.cat).toBe('house');
    expect(p.space.w).toBe(400);
    expect(p.items).toHaveLength(1);
    expect(p.items[0].w).toBe(60);
  });
});

describe('Passt es?', () => {
  it('meldet Überschneidungen, aber nicht bei Berührung', () => {
    const a = makeItem('closet', { x: 0, y: 0 });
    expect(itemsCollide(a, makeItem('closet', { x: 120, y: 0 }))).toBe(false);
    expect(itemsCollide(a, makeItem('closet', { x: 119, y: 0 }))).toBe(true);
    expect(itemsCollide(a, makeItem('window', { x: 0, y: 0 }))).toBe(false);
  });
  it('lässt Stühle unter den Tisch und Möbel auf die Terrasse', () => {
    expect(itemsCollide(makeItem('table'), makeItem('crate', { h: 40 }))).toBe(false);
    expect(itemsCollide(makeItem('terrace'), makeItem('table'))).toBe(false);
  });
  it('kennt Rand, Decke und Dachschräge', () => {
    const s: Space = { ...room, slope: { side: 'left', knee: 100, run: 200 } };
    expect(ceilingAt(s, 0, 0)).toBe(100);
    expect(ceilingAt(s, 100, 0)).toBe(170);
    expect(ceilingAt(s, 300, 0)).toBe(240);
    const shelf = makeItem('shelf', { x: 0, y: 0, h: 190 });
    expect(planIssues(plan([shelf], s)).some((i) => i.id.startsWith('top-'))).toBe(true);
    expect(planIssues(plan([{ ...shelf, x: 200 }], s))).toEqual([]);
    expect(planIssues(plan([{ ...shelf, x: 350 }]))[0].text).toContain('50 cm');
  });
  it('warnt bei Radkasten, kurzem Bett und Übergewicht', () => {
    const van = { ...vanSpace(VEHICLES[0]), payload: 30 };
    const arch = van.arch!;
    const ids = planIssues(plan([makeItem('vancloset', { x: arch.x, y: 0 }), makeItem('vanbed', { x: 0, y: 0, d: 170, z: 40 })], van)).map((i) => i.id.split('-')[0]);
    expect(ids).toEqual(expect.arrayContaining(['arch', 'bed', 'kg']));
  });
});

describe('Bearbeiten', () => {
  it('rastet an Wand und Nachbar ein und bleibt im Raum', () => {
    const a = makeItem('closet', { x: 0, y: 0 });
    const b = makeItem('dresser', { x: 200, y: 100 });
    const p = plan([a, b]);
    expect(snapPosition(p, b, 123, 3, 8)).toEqual({ x: 120, y: 0 });
    expect(snapPosition(p, b, 900, -50, 8)).toEqual({ x: 280, y: 0 });
    expect(snapPosition(p, b, 201, 152, 1)).toEqual({ x: 200, y: 150 });
  });
  it('dreht viermal zurück zum Anfang', () => {
    let i = makeItem('sofa', { x: 100, y: 100 });
    const start = { w: i.w, d: i.d, r: i.r };
    for (let n = 0; n < 4; n++) i = rotateItem(i, room);
    expect({ w: i.w, d: i.d, r: i.r }).toEqual(start);
  });
  it('stellt Neues an einen freien Platz', () => {
    let p = plan();
    for (const k of ['closet', 'dresser', 'bed']) p = { ...p, items: [...p.items, placeNew(p, k)] };
    expect(planIssues(p)).toEqual([]);
  });
  it('trifft das kleinere Objekt zuerst', () => {
    const t = makeItem('terrace', { x: 0, y: 0 });
    const c = makeItem('chair', { x: 50, y: 50 });
    expect(hitItem([t, c], 60, 60, 5)?.id).toBe(c.id);
    expect(hitItem([t, c], 900, 900, 5)).toBeNull();
  });
});

describe('Darstellung', () => {
  it('Teile bleiben in jeder Drehung im Objekt', () => {
    for (const k of KINDS)
      for (const r of [0, 1, 2, 3]) {
        const i = makeItem(k.k, r % 2 ? { r, w: k.d, d: k.w, x: 10, y: 20 } : { r, x: 10, y: 20 });
        for (const p of partsOf(i)) {
          expect(p.x, `${k.k} r${r}`).toBeGreaterThanOrEqual(i.x - 0.01);
          expect(p.y, `${k.k} r${r}`).toBeGreaterThanOrEqual(i.y - 0.01);
          expect(p.x + p.w, `${k.k} r${r}`).toBeLessThanOrEqual(i.x + i.w + 0.01);
          expect(p.y + p.d, `${k.k} r${r}`).toBeLessThanOrEqual(i.y + i.d + 0.01);
        }
      }
  });
  it('zeichnet Hinteres und Unteres zuerst, aus jeder Richtung', () => {
    const back: Box = { x: 0, y: 0, z: 0, w: 100, d: 50, h: 100 };
    const front: Box = { x: 0, y: 60, z: 0, w: 100, d: 50, h: 50 };
    const top: Box = { x: 0, y: 60, z: 50, w: 100, d: 50, h: 10 };
    expect(sortBackToFront([top, front, back], { az: 0.5, el: 0.6 })).toEqual([back, front, top]);
    expect(sortBackToFront([top, back, front], { az: 0.5 + Math.PI, el: 0.6 })).toEqual([front, top, back]);
  });
  it('zeigt nur die hinteren Wände', () => {
    expect(wallFaces(room, { az: 0.5, el: 0.6 }).filter((f) => f.back).map((f) => f.side)).toEqual(['back', 'left']);
  });
});

describe('Material und Zuschnitt', () => {
  it('rechnet den Schrank in Platten um', () => {
    const cuts = cutList(plan([makeItem('closet', { w: 100, d: 50, h: 200 })]));
    expect(cuts.find((c) => c.part === 'Seite')).toMatchObject({ count: 2, l: 2000, b: 500 });
    expect(cuts.find((c) => c.part === 'Boden und Deckel')).toMatchObject({ count: 2, l: 960, b: 500 });
    expect(cuts.find((c) => c.thin)).toMatchObject({ l: 2000, b: 1000 });
  });
  it('bleibt gleich, wenn man das Möbel dreht', () => {
    const c = makeItem('closet');
    expect(cutList(plan([rotateItem(c, room)]))).toEqual(cutList(plan([c])));
  });
  it('zieht Türen und Fenster von der Wandfläche ab', () => {
    // 2 × (4 + 3) m × 2.4 m = 33.6 m², zweimal streichen bei 7 m² pro Liter = 9.6 l
    const paint = (p: Plan) => materialNeeds(p).find((n) => n.title.startsWith('Wandfarbe'))!.quantity;
    expect(paint(plan())).toBe(9.6);
    expect(paint(plan([makeItem('door')]))).toBeLessThan(9.6);
    expect(materialNeeds(plan()).find((n) => n.title.startsWith('Bodenbelag'))!.quantity).toBe(13.2);
  });
  it('rechnet die Terrasse', () => {
    const p = plan([makeItem('terrace', { w: 400, d: 300 })], defaultSpace('garden'));
    expect(materialNeeds(p).find((n) => n.title.startsWith('Terrassendielen'))).toMatchObject({ quantity: 13.2, unit: 'm²', fromItems: true });
  });
  it('zieht die Dachschräge vom Volumen ab', () => {
    expect(planStats(plan()).volume).toBe(28.8);
    expect(planStats(plan([], { ...room, slope: { side: 'back', knee: 140, run: 300 } })).volume).toBe(22.8);
  });
  it('schreibt Namen im Ausdruck sicher', () => {
    const html = planHtml('A <b>', plan([makeItem('table', { name: '<script>x</script>' })]));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&#60;b&#62;');
  });
});

describe('Vorlagen', () => {
  it('passen in ihre vorgeschlagene Fläche', () => {
    for (const t of TEMPLATES) expect(planIssues(planFrom(t, t.space)).filter((i) => i.level === 'error'), t.key).toEqual([]);
  });
  it('der Camper passt in jedes Fahrzeug', () => {
    const camper = TEMPLATES.find((t) => t.key === 'camper')!;
    for (const v of VEHICLES) expect(planIssues(planFrom(camper, vanSpace(v))).filter((i) => i.level === 'error').map((i) => i.text), v.label).toEqual([]);
  });
  it('halten die Längen der Datenbank ein', () => {
    for (const t of TEMPLATES)
      for (const p of t.phases) {
        expect(p.title.length).toBeLessThanOrEqual(60);
        for (const x of p.tasks) expect(x.length, x).toBeLessThanOrEqual(80);
      }
    for (const c of Object.values(CHECKS).flat()) expect(c.title.length).toBeLessThanOrEqual(80);
  });
});

describe('Schweizer Längen', () => {
  it('versteht Tausender-Apostroph', () => {
    expect(parseLength("1'200")).toBe(1200);
    expect(parseLength('1’200 cm')).toBe(1200);
  });
});
