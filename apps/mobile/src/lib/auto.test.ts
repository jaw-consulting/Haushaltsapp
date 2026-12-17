import { describe, expect, it } from 'vitest';
import { budgetState, consumption, exportCsv, exportHtml, homeChargeCost, monthSummary, rappenPerKwh, yearSummary, type VehicleCost } from './auto';
import { fixedVsVariable, nextDue } from './kasse';

const base: Omit<VehicleCost, 'id' | 'kind' | 'amount' | 'spent_on'> = {
  vehicle_id: 'v',
  odometer: null,
  kwh: null,
  liters: null,
  charge_place: null,
  business: false,
  note: null,
  receipt_path: null,
  paid_by: null,
  household_expense_id: null,
};
const c = (id: string, x: Partial<VehicleCost>): VehicleCost => ({ id, kind: 'energy', amount: 0, spent_on: '2026-12-01', ...base, ...x });

describe('Auto (spec 19)', () => {
  it('Laden zuhause: kWh × Strompreis', () => {
    expect(homeChargeCost(40, 0.27)).toBe(10.8);
    expect(homeChargeCost(0, 0.27)).toBeNull();
    expect(homeChargeCost(40, null)).toBeNull();
  });
  it('Laden auswärts: Rappen pro kWh', () => {
    expect(rappenPerKwh(24.5, 50)).toBe(49);
    expect(rappenPerKwh(10, 0)).toBeNull();
  });
  it('Monatsübersicht trennt zuhause und auswärts', () => {
    const rows = [
      c('1', { amount: 10.8, kwh: 40, charge_place: 'home', odometer: 1000 }),
      c('2', { amount: 24.5, kwh: 50, charge_place: 'away', business: true }),
      c('3', { kind: 'service', amount: 300, spent_on: '2026-12-10' }),
      c('4', { kind: 'service', amount: 99, spent_on: '2026-11-10' }),
    ];
    const s = monthSummary(rows, [{ id: 't', vehicle_id: 'v', trip_on: '2026-12-02', km: 84.5, purpose: 'Kunde', business: true }], '2026-12-01');
    expect(s.total).toBe(335.3);
    expect(s.home).toEqual({ kwh: 40, amount: 10.8, rpPerKwh: 27, count: 1 });
    expect(s.away.rpPerKwh).toBe(49);
    expect(s.business).toBe(24.5);
    expect(s.businessKm).toBe(84.5);
    expect(s.byKind[0]).toMatchObject({ key: 'service', amount: 300 });
  });
  it('Budget: grün, orange ab 80 %, rot darüber', () => {
    expect(budgetState(100, 200)).toEqual({ pct: 50, level: 'ok', left: 100 });
    expect(budgetState(170, 200)?.level).toBe('warn');
    expect(budgetState(250, 200)).toEqual({ pct: 125, level: 'over', left: -50 });
    expect(budgetState(10, null)).toBeNull();
  });
  it('Verbrauch pro 100 km aus km-Ständen', () => {
    const rows = [
      c('1', { kwh: 30, odometer: 10000 }),
      c('2', { kwh: 18, odometer: 10100 }),
      c('3', { kwh: 16, odometer: 10200 }),
    ];
    expect(consumption(rows, 'kwh')).toEqual({ per100: 17, km: 200 });
    expect(consumption(rows.slice(0, 1), 'kwh')).toBeNull();
  });
  it('Jahrestotal und Durchschnitt pro Monat', () => {
    const rows = [c('1', { amount: 100, spent_on: '2026-01-05' }), c('2', { amount: 200, spent_on: '2026-02-05' }), c('3', { amount: 50, spent_on: '2025-12-05' })];
    expect(yearSummary(rows, '2026-02-01')).toEqual({ total: 300, perMonth: 150, months: 2 });
    expect(yearSummary([c('4', { amount: 215.3, spent_on: '2026-12-03' })], '2026-12-01')).toEqual({ total: 215.3, perMonth: 215.3, months: 1 });
  });
  it('Export: nur geschäftlich, CSV mit Semikolon und Total', () => {
    const input = {
      household: 'Test',
      title: '2026',
      onlyBusiness: true,
      vehicles: [{ id: 'v', name: 'Zoe', plate: 'ZH 1' }],
      costs: [c('1', { amount: 24.5, kwh: 50, charge_place: 'away', business: true, note: 'Kunde; Bern' }), c('2', { amount: 10 })],
      trips: [{ id: 't', vehicle_id: 'v', trip_on: '2026-12-02', km: 84.5, purpose: 'Kunde', business: true }],
    };
    const csv = exportCsv(input);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('01.12.2026;Zoe;Laden auswärts;24.50;50;;;ja;nein;"Kunde; Bern"');
    expect(csv).not.toContain(';10.00;');
    expect(csv).toContain('Total km;;;84.5');
    expect(exportHtml(input)).toContain('Zoe (ZH 1)');
  });
});

describe('Fixkosten (spec 18)', () => {
  it('trennt Fixkosten und Variables', () => {
    expect(fixedVsVariable([{ amount: 312, recurring_id: 'r' }, { amount: 80.5, recurring_id: null }])).toEqual({ fixed: 312, variable: 80.5 });
  });
  it('nächste Fälligkeiten nur aktive, früheste zuerst', () => {
    const r = nextDue([
      { id: 'a', next_on: '2027-01-01', active: true },
      { id: 'b', next_on: '2026-12-20', active: true },
      { id: 'c', next_on: '2026-12-18', active: false },
    ]);
    expect(r.map((x) => x.id)).toEqual(['b', 'a']);
  });
});
