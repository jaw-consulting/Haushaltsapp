import { tr } from '../i18n';
import { money2, monthLabel } from './kasse';

/**
 * Auftrag 21: Auto (spec 19, M1 bis M9). Reine Rechenlogik, damit sie ohne App testbar ist.
 */

export type Drive = 'electric' | 'petrol' | 'diesel' | 'hybrid' | 'plugin';
export type CostKind = 'energy' | 'service' | 'tyres' | 'insurance' | 'tax' | 'vignette' | 'parking' | 'leasing' | 'wash' | 'other';
export type ChargePlace = 'home' | 'away';

export type Vehicle = {
  id: string;
  name: string;
  drive: Drive;
  plate: string | null;
  monthly_budget: number | null;
  home_kwh_price: number | null;
  share_to_kasse: boolean;
  archived_at: string | null;
};

export type VehicleCost = {
  id: string;
  vehicle_id: string;
  kind: CostKind;
  amount: number;
  spent_on: string;
  odometer: number | null;
  kwh: number | null;
  liters: number | null;
  charge_place: ChargePlace | null;
  business: boolean;
  note: string | null;
  receipt_path: string | null;
  paid_by: string | null;
  household_expense_id: string | null;
};

export type VehicleTrip = { id: string; vehicle_id: string; trip_on: string; km: number; purpose: string; business: boolean };

export const DRIVES: { key: Drive; label: string; emoji: string }[] = [
  { key: 'electric', label: tr('Elektro'), emoji: '⚡' },
  { key: 'petrol', label: tr('Benzin'), emoji: '⛽' },
  { key: 'diesel', label: tr('Diesel'), emoji: '⛽' },
  { key: 'hybrid', label: tr('Hybrid'), emoji: '♻️' },
  { key: 'plugin', label: tr('Plug-in-Hybrid'), emoji: '🔌' },
];

/** Schweizer Durchschnitt Haushaltsstrom 2027, ca. 27 Rp./kWh (ElCom). Nur Vorschlag. */
export const DEFAULT_KWH_PRICE = 0.27;

export const canCharge = (d: Drive) => d === 'electric' || d === 'plugin';
export const canFuel = (d: Drive) => d !== 'electric';

export const COST_KINDS: { key: CostKind; label: string; emoji: string }[] = [
  { key: 'energy', label: tr('Laden / Tanken'), emoji: '⚡' },
  { key: 'service', label: tr('Service & Reparatur'), emoji: '🔧' },
  { key: 'tyres', label: tr('Reifen'), emoji: '🛞' },
  { key: 'insurance', label: tr('Versicherung'), emoji: '🛡️' },
  { key: 'tax', label: tr('Verkehrssteuer'), emoji: '🏛️' },
  { key: 'vignette', label: tr('Vignette'), emoji: '🎫' },
  { key: 'parking', label: tr('Parkieren'), emoji: '🅿️' },
  { key: 'leasing', label: tr('Leasing'), emoji: '📄' },
  { key: 'wash', label: tr('Waschen'), emoji: '🧼' },
  { key: 'other', label: tr('Anderes'), emoji: '📦' },
];

/** Name der Art, bei Energie passend zum Eintrag: Laden (mit Ladeort) oder Tanken. */
export function kindLabel(kind: string, c?: { charge_place: ChargePlace | null } | null, drive?: Drive): string {
  if (kind === 'energy') {
    if (c?.charge_place === 'home') return tr('Laden zuhause');
    if (c?.charge_place === 'away') return tr('Laden auswärts');
    if (c || (drive && canFuel(drive))) return tr('Tanken');
    return tr('Laden');
  }
  return (COST_KINDS.find((k) => k.key === kind) ?? COST_KINDS[COST_KINDS.length - 1]).label;
}

export function kindEmoji(kind: string, c?: { charge_place: ChargePlace | null } | null): string {
  if (kind === 'energy') return c?.charge_place ? '🔌' : '⛽';
  return (COST_KINDS.find((k) => k.key === kind) ?? COST_KINDS[COST_KINDS.length - 1]).emoji;
}

const cents = (n: number) => Math.round(Number(n) * 100);
const chf = (c: number) => c / 100;

/** M3: Laden zuhause kostet kWh × Strompreis. */
export function homeChargeCost(kwh: number, pricePerKwh: number | null | undefined): number | null {
  if (!(kwh > 0) || pricePerKwh == null || !(pricePerKwh >= 0)) return null;
  return chf(Math.round(kwh * pricePerKwh * 100));
}

/** M3: Preis pro kWh in Rappen, z. B. 49 für CHF 24.50 / 50 kWh. */
export function rappenPerKwh(amount: number, kwh: number | null | undefined): number | null {
  if (!kwh || !(kwh > 0) || !(amount >= 0)) return null;
  return Math.round((amount / kwh) * 100);
}

export function inMonth(iso: string, month: string): boolean {
  return iso.slice(0, 7) === month.slice(0, 7);
}

export type ChargeTotals = { kwh: number; amount: number; rpPerKwh: number | null; count: number };

export type MonthSummary = {
  total: number;
  byKind: { key: string; label: string; emoji: string; amount: number }[];
  home: ChargeTotals;
  away: ChargeTotals;
  liters: number;
  business: number;
  businessKm: number;
};

function chargeTotals(rows: VehicleCost[]): ChargeTotals {
  const kwh = Math.round(rows.reduce((s, r) => s + Number(r.kwh ?? 0), 0) * 100) / 100;
  const c = rows.reduce((s, r) => s + cents(r.amount), 0);
  return { kwh, amount: chf(c), rpPerKwh: kwh > 0 ? Math.round(c / kwh) : null, count: rows.length };
}

/** M4: Monatsübersicht eines Fahrzeugs (oder aller, wenn costs gemischt sind). */
export function monthSummary(costs: VehicleCost[], trips: VehicleTrip[], month: string): MonthSummary {
  const rows = costs.filter((c) => inMonth(c.spent_on, month));
  const map = new Map<string, { label: string; emoji: string; c: number }>();
  for (const r of rows) {
    const label = kindLabel(r.kind, r);
    const key = r.kind === 'energy' ? `energy-${r.charge_place ?? 'fuel'}` : r.kind;
    const cur = map.get(key) ?? { label, emoji: kindEmoji(r.kind, r), c: 0 };
    cur.c += cents(r.amount);
    map.set(key, cur);
  }
  return {
    total: chf(rows.reduce((s, r) => s + cents(r.amount), 0)),
    byKind: [...map.entries()]
      .map(([key, v]) => ({ key, label: v.label, emoji: v.emoji, amount: chf(v.c) }))
      .sort((a, b) => b.amount - a.amount),
    home: chargeTotals(rows.filter((r) => r.kind === 'energy' && r.charge_place === 'home')),
    away: chargeTotals(rows.filter((r) => r.kind === 'energy' && r.charge_place === 'away')),
    liters: Math.round(rows.reduce((s, r) => s + Number(r.liters ?? 0), 0) * 100) / 100,
    business: chf(rows.filter((r) => r.business).reduce((s, r) => s + cents(r.amount), 0)),
    businessKm: Math.round(trips.filter((t) => t.business && inMonth(t.trip_on, month)).reduce((s, t) => s + Number(t.km) * 10, 0)) / 10,
  };
}

export type BudgetState = { pct: number; level: 'ok' | 'warn' | 'over'; left: number };

/** M4: Budget-Balken: grün, ab 80 % orange, über 100 % rot. */
export function budgetState(spent: number, budget: number | null | undefined): BudgetState | null {
  if (!budget || budget <= 0) return null;
  const pct = Math.round((spent / budget) * 100);
  return { pct, level: pct > 100 ? 'over' : pct >= 80 ? 'warn' : 'ok', left: chf(cents(budget) - cents(spent)) };
}

/**
 * M4: Verbrauch pro 100 km aus km-Ständen der Lade-/Tankeinträge (voll-zu-voll):
 * Distanz zwischen erstem und letztem km-Stand, Energie aller Einträge nach dem ersten.
 */
export function consumption(costs: VehicleCost[], unit: 'kwh' | 'liters'): { per100: number; km: number } | null {
  const rows = costs
    .filter((c) => c.kind === 'energy' && c.odometer != null && Number(c[unit] ?? 0) > 0)
    .sort((a, b) => Number(a.odometer) - Number(b.odometer) || a.spent_on.localeCompare(b.spent_on));
  if (rows.length < 2) return null;
  const km = Number(rows[rows.length - 1].odometer) - Number(rows[0].odometer);
  if (km < 50) return null;
  const energy = rows.slice(1).reduce((s, r) => s + Number(r[unit] ?? 0), 0);
  return { per100: Math.round((energy / km) * 1000) / 10, km };
}

/** Jahrestotal und Ø pro Monat (über die Monate seit dem ersten Eintrag im Jahr bis zum gewählten Monat). */
export function yearSummary(costs: VehicleCost[], month: string): { total: number; perMonth: number; months: number } {
  const year = month.slice(0, 4);
  const rows = costs.filter((c) => c.spent_on.slice(0, 4) === year && c.spent_on.slice(0, 7) <= month.slice(0, 7));
  const total = rows.reduce((s, r) => s + cents(r.amount), 0);
  // Ab dem ersten Eintrag im Jahr zählen, sonst wirkt ein Start im Dezember wie ein Jahr mit 11 leeren Monaten
  const first = rows.reduce((m, r) => (r.spent_on < m ? r.spent_on : m), month);
  const months = rows.length ? Number(month.slice(5, 7)) - Number(first.slice(5, 7)) + 1 : Number(month.slice(5, 7));
  return { total: chf(total), perMonth: chf(Math.round(total / Math.max(1, months))), months };
}

// ---------- M6: Export ----------

export type ExportInput = {
  household: string;
  title: string; // z. B. "Dezember 2026" oder "2026"
  onlyBusiness: boolean;
  vehicles: Pick<Vehicle, 'id' | 'name' | 'plate'>[];
  costs: VehicleCost[];
  trips: VehicleTrip[];
};

const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const num2 = (n: number) => Number(n).toFixed(2);

function filtered(input: ExportInput) {
  const costs = input.costs
    .filter((c) => !input.onlyBusiness || c.business)
    .sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  const trips = input.trips
    .filter((t) => !input.onlyBusiness || t.business)
    .sort((a, b) => a.trip_on.localeCompare(b.trip_on));
  return { costs, trips };
}

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV für Excel (Semikolon, UTF-8 mit BOM), Kosten und Fahrten untereinander. */
export function exportCsv(input: ExportInput): string {
  const { costs, trips } = filtered(input);
  const vname = (id: string) => input.vehicles.find((v) => v.id === id)?.name ?? '';
  const lines: string[] = [];
  lines.push(
    [tr('Datum'), tr('Fahrzeug'), tr('Art'), tr('Betrag CHF'), tr('kWh'), tr('Liter'), tr('km-Stand'), tr('Geschäftlich'), tr('Beleg'), tr('Notiz')]
      .map(csvCell)
      .join(';'),
  );
  for (const c of costs)
    lines.push(
      [
        day(c.spent_on),
        vname(c.vehicle_id),
        kindLabel(c.kind, c),
        num2(c.amount),
        c.kwh ?? '',
        c.liters ?? '',
        c.odometer ?? '',
        c.business ? tr('ja') : tr('nein'),
        c.receipt_path ? tr('ja') : tr('nein'),
        c.note ?? '',
      ]
        .map(csvCell)
        .join(';'),
    );
  lines.push([tr('Total'), '', '', num2(chf(costs.reduce((s, c) => s + cents(c.amount), 0)))].map(csvCell).join(';'));
  if (trips.length) {
    lines.push('');
    lines.push([tr('Datum'), tr('Fahrzeug'), tr('Zweck'), tr('km'), tr('Geschäftlich')].map(csvCell).join(';'));
    for (const t of trips)
      lines.push([day(t.trip_on), vname(t.vehicle_id), t.purpose, Number(t.km).toFixed(1), t.business ? tr('ja') : tr('nein')].map(csvCell).join(';'));
    lines.push([tr('Total km'), '', '', (Math.round(trips.reduce((s, t) => s + Number(t.km) * 10, 0)) / 10).toFixed(1)].map(csvCell).join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const escHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** PDF-Vorlage (HTML) für Steuern und Spesen. */
export function exportHtml(input: ExportInput): string {
  const { costs, trips } = filtered(input);
  const vname = (id: string) => {
    const v = input.vehicles.find((x) => x.id === id);
    return v ? (v.plate ? `${v.name} (${v.plate})` : v.name) : '';
  };
  const td = (v: string, right = false) => `<td${right ? ' style="text-align:right"' : ''}>${escHtml(v)}</td>`;
  const total = chf(costs.reduce((s, c) => s + cents(c.amount), 0));
  const km = Math.round(trips.reduce((s, t) => s + Number(t.km) * 10, 0)) / 10;
  const costRows = costs
    .map(
      (c) =>
        `<tr>${td(day(c.spent_on))}${td(vname(c.vehicle_id))}${td(kindLabel(c.kind, c))}${td(
          [c.kwh ? `${c.kwh} kWh` : '', c.liters ? `${c.liters} l` : '', c.note ?? ''].filter(Boolean).join(' · '),
        )}${td(c.receipt_path ? '📎' : '')}${td(money2(c.amount), true)}</tr>`,
    )
    .join('');
  const tripRows = trips
    .map((t) => `<tr>${td(day(t.trip_on))}${td(vname(t.vehicle_id))}${td(t.purpose)}${td(`${Number(t.km).toFixed(1)} km`, true)}</tr>`)
    .join('');
  return tr('<!DOCTYPE html><html><head><meta charset="utf-8"><title>{0}</title>\n<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1d1d1f;margin:32px;font-size:12px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:24px 0 8px}\ntable{width:100%;border-collapse:collapse}th,td{padding:6px 4px;border-bottom:1px solid #ddd;text-align:left}th{font-size:11px;color:#555}.muted{color:#666}</style></head><body>\n<h1>{1}</h1><div class="muted">{2}{3}</div>\n<h2>{4}</h2>\n<table><tr><th>{5}</th><th>{6}</th><th>{7}</th><th>{8}</th><th>{9}</th><th style="text-align:right">{10}</th></tr>{11}</table>\n{12}\n<p class="muted">{13}</p></body></html>', escHtml(tr('Autokosten {0}', input.title)), escHtml(tr('Autokosten {0}', input.title)), escHtml(input.household), input.onlyBusiness ? escHtml(tr(' · nur geschäftlich')) : '', escHtml(tr('Kosten ({0})', money2(total))), escHtml(tr('Datum')), escHtml(tr('Fahrzeug')), escHtml(tr('Art')), escHtml(tr('Details')), escHtml(tr('Beleg')), escHtml(tr('Betrag')), costRows || tr('<tr><td colspan="6">{0}</td></tr>', escHtml(tr('Keine Einträge.'))), trips.length ? tr('<h2>{0}</h2><table><tr><th>{1}</th><th>{2}</th><th>{3}</th><th style="text-align:right">{4}</th></tr>{5}</table>', escHtml(tr('Fahrtenbuch ({0} km)', km.toFixed(1))), escHtml(tr('Datum')), escHtml(tr('Fahrzeug')), escHtml(tr('Zweck')), escHtml(tr('Distanz')), tripRows) : '', escHtml(tr('Von Hand erfasst. 📎 = Beleg in der App gespeichert, einzeln abrufbar.')));
}

export function periodTitle(period: 'month' | 'year', month: string): string {
  return period === 'year' ? month.slice(0, 4) : monthLabel(month);
}
