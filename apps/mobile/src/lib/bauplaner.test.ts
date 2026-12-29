import { describe, expect, it } from 'vitest';

import {
  hitShape,
  isTooShort,
  materialState,
  materialTotals,
  measureLabel,
  nextPhaseStart,
  parseDuration,
  parseQuantity,
  quantityLabel,
  snap,
  sumMinutesBy,
  timeline,
  formatMinutes,
  type Material,
  type Phase,
  type Shape, projectPlace } from './bauplaner';
import { planIssues } from './planner';
import { paintLiters, planFrom, templateByKey, vanSurface } from './project-templates';

const phase = (id: string, starts: string | null, ends: string | null, position = 0, done: string | null = null): Phase => ({
  id,
  project_id: 'p',
  title: id,
  position,
  starts_on: starts,
  ends_on: ends,
  done_at: done,
});

describe('Zeitachse', () => {
  it('legt Phasen auf eine gemeinsame Achse', () => {
    const t = timeline([phase('a', '2026-12-01', '2026-12-05'), phase('b', '2026-12-06', '2026-12-10', 1)], '2026-12-03');
    expect(t.from).toBe('2026-12-01');
    expect(t.to).toBe('2026-12-10');
    expect(t.bars[0]).toMatchObject({ left: 0, width: 0.5, current: true });
    expect(t.bars[1]).toMatchObject({ left: 0.5, width: 0.5, current: false });
    expect(t.today).toBeCloseTo(0.25);
  });
  it('Phasen ohne Datum separat, heute ausserhalb ohne Linie', () => {
    const t = timeline([phase('a', '2026-12-01', null), phase('x', null, null)], '2027-01-01');
    expect(t.bars[0].width).toBe(1);
    expect(t.undated.map((p) => p.id)).toEqual(['x']);
    expect(t.today).toBeNull();
  });
  it('leer ohne datierte Phasen', () => {
    expect(timeline([], '2026-12-01').bars).toEqual([]);
  });
  it('neue Phase beginnt nach der letzten', () => {
    expect(nextPhaseStart([phase('a', '2026-12-01', '2026-12-05')], '2026-12-02')).toBe('2026-12-06');
    expect(nextPhaseStart([phase('a', '2026-11-01', '2026-11-05')], '2026-12-02')).toBe('2026-12-02');
    expect(nextPhaseStart([], '2026-12-02')).toBe('2026-12-02');
  });
});

describe('Arbeitszeit', () => {
  it('versteht übliche Eingaben', () => {
    expect(parseDuration('90')).toBe(90);
    expect(parseDuration('1.5 h')).toBe(90);
    expect(parseDuration('1,5h')).toBe(90);
    expect(parseDuration('1:30')).toBe(90);
    expect(parseDuration('2 h 15')).toBe(135);
    expect(parseDuration('45 min')).toBe(45);
    expect(parseDuration('3 Stunden')).toBe(180);
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('viel')).toBeNull();
    expect(parseDuration('0')).toBeNull();
    expect(parseDuration('25 h')).toBeNull();
  });
  it('formatiert Minuten', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(95)).toBe('1 h 35 min');
  });
  it('summiert pro Person', () => {
    const s = sumMinutesBy([
      { id: '1', project_id: 'p', member_id: 'a', worked_on: '2026-12-01', minutes: 30, note: null },
      { id: '2', project_id: 'p', member_id: 'a', worked_on: '2026-12-02', minutes: 60, note: null },
      { id: '3', project_id: 'p', member_id: 'b', worked_on: '2026-12-02', minutes: 15, note: null },
    ]);
    expect(s.total).toBe(105);
    expect(s.byMember.get('a')).toBe(90);
  });
});

describe('Material', () => {
  const m = (over: Partial<Material>): Material => ({
    id: 'x',
    project_id: 'p',
    phase_id: null,
    title: 't',
    quantity: null,
    unit: null,
    price: null,
    shopping_item_id: null,
    bought_at: null,
    ...over,
  });
  it('Menge', () => {
    expect(parseQuantity('6')).toBe(6);
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('abc')).toBeUndefined();
    expect(parseQuantity('-1')).toBeUndefined();
    expect(quantityLabel({ quantity: 6, unit: 'Stk' })).toBe('6 Stk');
    expect(quantityLabel({ quantity: 1.5, unit: null })).toBe('1.5');
    expect(quantityLabel({ quantity: null, unit: null })).toBeNull();
  });
  it('Zustand und Summen', () => {
    const list = [m({ price: 36 }), m({ price: 12.5, shopping_item_id: 's' }), m({ price: 10, bought_at: '2026-12-01' })];
    expect(list.map(materialState)).toEqual(['open', 'listed', 'bought']);
    expect(materialTotals(list)).toEqual({ planned: 58.5, bought: 10, open: 1 });
  });
});

describe('Zeichnen', () => {
  const shapes: Shape[] = [
    { t: 'note', x: 100, y: 100, text: 'Steckdose', c: 'red' },
    { t: 'line', x1: 0, y1: 500, x2: 400, y2: 500, c: 'black' },
    { t: 'rect', x1: 600, y1: 100, x2: 800, y2: 300, c: 'blue' },
  ];
  it('findet die nächste Form', () => {
    expect(hitShape(shapes, 105, 98, 20)).toBe(0);
    expect(hitShape(shapes, 200, 510, 20)).toBe(1);
    expect(hitShape(shapes, 605, 200, 20)).toBe(2);
    expect(hitShape(shapes, 700, 200, 20)).toBe(-1); // Mitte des Rechtecks ist kein Treffer
    expect(hitShape(shapes, 500, 50, 20)).toBe(-1);
  });
  it('Raster, Fehltipp, Masse', () => {
    expect(snap(237, 10)).toBe(240);
    expect(isTooShort({ x1: 0, y1: 0, x2: 3, y2: 4 }, 10)).toBe(true);
    expect(measureLabel('240')).toBe('240 cm');
    expect(measureLabel('2,4m')).toBe('2.4 m');
    expect(measureLabel(' ca. 3 Meter ')).toBe('ca. 3 Meter');
  });
});

describe('Eingaben mit Punkt und Apostroph', () => {
  it('Dauer mit Abkürzungspunkt, Menge mit Tausender-Apostroph', () => {
    expect(parseDuration('2 Std.')).toBe(120);
    expect(parseDuration('30 Min.')).toBe(30);
    expect(parseQuantity("1'000")).toBe(1000);
  });
  it('R2 E15: Farbmenge aus den Raummassen', () => {
    // 400 × 350 × 240: 36 m² Wand, zwei Anstriche à 8 m²/l
    expect(paintLiters({ w: 400, d: 350, h: 240 })).toBe(9);
    expect(paintLiters({ w: 350, d: 300, h: 250 })).toBe(9);
  });
  it('R2 E14/D7: Kinderzimmer mit Einzelbett, Streichen ohne Baubewilligung', () => {
    const t = templateByKey('kidsroom')!;
    const plan = planFrom(t, t.space);
    expect(plan.space.tpl).toBe('kidsroom');
    const bed = plan.items.find((i) => i.k === 'bed')!;
    expect([bed.w, bed.d]).toEqual([90, 200]);
    expect(t.checks).not.toContain('permit');
    expect(templateByKey('roomreno')!.checks).not.toContain('asbestos');
  });
  it('R14 E57: Geschwisterzimmer mit Etagenbett, alles im Raum', () => {
    const t = templateByKey('siblingsroom')!;
    const plan = planFrom(t, t.space);
    const bunk = plan.items.find((i) => i.k === 'bunkbed')!;
    expect(bunk.h).toBeGreaterThan(150);
    expect(plan.items.filter((i) => i.k === 'table')).toHaveLength(2);
    expect(planIssues(plan).filter((x) => x.level !== 'hint')).toEqual([]);
    for (const i of plan.items) {
      expect(i.x).toBeGreaterThanOrEqual(0);
      expect(i.y).toBeGreaterThanOrEqual(0);
      expect(i.x + ((i.r ?? 0) % 180 ? i.d : i.w)).toBeLessThanOrEqual(t.space.w);
      expect(i.y + ((i.r ?? 0) % 180 ? i.w : i.d)).toBeLessThanOrEqual(t.space.d);
    }
  });
  it('R9 E33: Camper bekommt Material aus den Massen', () => {
    // 330 × 170 × 180: Wände 18 m² + Dach 5.6 m², 10 % Verschnitt
    expect(vanSurface({ w: 330, d: 170, h: 180 })).toBe(26);
    for (const key of ['camper', 'minicamper']) {
      const t = templateByKey(key)!;
      const list = t.materials!(t.space);
      expect(list.length).toBeGreaterThan(3);
      expect(list.every((m) => m.quantity > 0)).toBe(true);
    }
  });
});

describe('projectPlace (spec 33)', () => {
  it('führt frühere Links an den passenden Ort', () => {
    expect(projectPlace()).toEqual({ tab: 'plan', page: null });
    expect(projectPlace('overview')).toEqual({ tab: 'plan', page: null });
    expect(projectPlace('material')).toEqual({ tab: 'costs', page: null });
    expect(projectPlace('tasks')).toEqual({ tab: 'tasks', page: null });
    expect(projectPlace('feed')).toEqual({ tab: 'plan', page: 'feed' });
    expect(projectPlace('quatsch')).toEqual({ tab: 'plan', page: null });
  });
});
