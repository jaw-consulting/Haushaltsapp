import { tr } from '../i18n';
/**
 * Auftrag 14: Haushaltskasse (spec 14). Reine Rechenlogik, damit sie ohne App testbar ist.
 * Wortwahl: nie "Schuld". Positiv = "bekommt", negativ = "gleicht aus".
 */

/** Wer in der Kasse mitzählt: Erwachsene mit Konto oder als «Erwachsen» erfasst (ohne Handy, E30b). */
export const inKasse = (m: { user_id: string | null; is_adult?: boolean | null }) => !!m.user_id || !!m.is_adult;

export type CashCategory =
  | 'groceries'
  | 'household'
  | 'rent'
  | 'energy'
  | 'telecom'
  | 'fees'
  | 'insurance'
  | 'mobility'
  | 'kids'
  | 'leisure'
  | 'health'
  | 'renovation'
  | 'other';

export const CASH_CATEGORIES: { key: CashCategory; label: string; emoji: string }[] = [
  { key: 'groceries', label: tr('Lebensmittel'), emoji: '🛒' },
  { key: 'household', label: tr('Haushalt'), emoji: '🧽' },
  { key: 'rent', label: tr('Miete & Nebenkosten'), emoji: '🏠' },
  { key: 'energy', label: tr('Energie'), emoji: '⚡' },
  { key: 'telecom', label: tr('Telefon & Internet'), emoji: '📶' },
  { key: 'fees', label: tr('Abgaben & Gebühren'), emoji: '🧾' },
  { key: 'insurance', label: tr('Versicherungen'), emoji: '🛡️' },
  { key: 'mobility', label: tr('Mobilität'), emoji: '🚆' },
  { key: 'kids', label: tr('Kinder'), emoji: '🧸' },
  { key: 'leisure', label: tr('Freizeit & Ferien'), emoji: '🎈' },
  { key: 'health', label: tr('Gesundheit'), emoji: '💊' },
  { key: 'renovation', label: tr('Wohnen & Umbau'), emoji: '🔨' },
  { key: 'other', label: tr('Anderes'), emoji: '📦' },
];

export function categoryInfo(key: string) {
  return CASH_CATEGORIES.find((c) => c.key === key) ?? CASH_CATEGORIES[CASH_CATEGORIES.length - 1];
}

/** 'treat' (spec 37): eine Person übernimmt alles für alle, die Bilanz zeigt es als «spendiert». */
export type SplitMode = 'equal' | 'percent' | 'amount' | 'treat';
export const SPLIT_MODES: { key: Exclude<SplitMode, 'treat'>; label: string }[] = [
  { key: 'equal', label: tr('Gleich') },
  { key: 'percent', label: tr('In Prozent') },
  { key: 'amount', label: tr('In Beträgen') },
];

export const EVERY_MONTHS: { key: '1' | '2' | '3' | '6' | '12'; label: string }[] = [
  { key: '1', label: tr('Monatlich') },
  { key: '2', label: tr('Alle 2 Monate') },
  { key: '3', label: tr('Vierteljährlich') },
  { key: '6', label: tr('Halbjährlich') },
  { key: '12', label: tr('Jährlich') },
];

const cents = (n: number) => Math.round(n * 100);
const chf = (c: number) => c / 100;

/** Erster Tag des Monats als ISO-Datum (yyyy-mm-01). */
export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Letzter Tag des Monats. */
export function monthEnd(iso: string): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

export function addMonths(iso: string, n: number): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

const MONTHS = [
  tr('Januar'),
  tr('Februar'),
  tr('März'),
  tr('April'),
  tr('Mai'),
  tr('Juni'),
  tr('Juli'),
  tr('August'),
  tr('September'),
  tr('Oktober'),
  tr('November'),
  tr('Dezember'),
];
export function monthLabel(iso: string): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Betrag mit zwei Nachkommastellen, Schweizer Schreibweise: CHF 1’234.50 */
export function money2(amount: number): string {
  const fixed = Math.abs(amount).toFixed(2);
  const [int, dec] = fixed.split('.');
  return tr('{0}CHF {1}.{2}', amount < -0.004 ? '−' : '', int.replace(/\B(?=(\d{3})+(?!\d))/g, '’'), dec);
}

/** K4: neutral formulierter Saldo. */
export function balanceText(net: number): string {
  if (Math.abs(net) < 0.005) return 'ausgeglichen';
  return net > 0 ? `bekommt ${money2(net)}` : `gleicht ${money2(-net)} aus`;
}

export type Balance = {
  member_id: string;
  deposited: number;
  paid: number;
  share: number;
  settled_out: number;
  settled_in: number;
  net: number;
};

/** Kassenstand = Summe aller Salden (Einzahlungen minus Ausgaben aus der Kasse). */
export function cashOnHand(balances: Pick<Balance, 'net'>[]): number {
  return chf(balances.reduce((s, b) => s + cents(Number(b.net)), 0));
}

export type Transfer = { from: string; to: string; amount: number };
export type SettlePlan = {
  /** Zahlungen zwischen Personen (TWINT, Überweisung) */
  transfers: Transfer[];
  /** Wer zusätzlich in die Kasse einzahlt, weil sie im Minus ist */
  topUps: { member_id: string; amount: number }[];
  /** Guthaben, das in der Kasse bleibt */
  credits: { member_id: string; amount: number }[];
};

/**
 * K5: Ausgleich mit möglichst wenigen Zahlungen. Wer im Plus ist, bekommt von denen im Minus.
 * Hat die Kasse Geld, bleibt der Rest als Guthaben in der Kasse; ist sie im Minus, zahlt der Rest dort ein.
 */
export function settleUp(balances: Pick<Balance, 'member_id' | 'net'>[]): SettlePlan {
  const pos = balances
    .map((b) => ({ id: b.member_id, c: cents(Number(b.net)) }))
    .filter((b) => b.c > 0)
    .sort((a, b) => b.c - a.c || a.id.localeCompare(b.id));
  const neg = balances
    .map((b) => ({ id: b.member_id, c: -cents(Number(b.net)) }))
    .filter((b) => b.c > 0)
    .sort((a, b) => b.c - a.c || a.id.localeCompare(b.id));
  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < pos.length && j < neg.length) {
    const c = Math.min(pos[i].c, neg[j].c);
    if (c > 0) transfers.push({ from: neg[j].id, to: pos[i].id, amount: chf(c) });
    pos[i].c -= c;
    neg[j].c -= c;
    if (pos[i].c === 0) i++;
    if (neg[j].c === 0) j++;
  }
  return {
    transfers,
    topUps: neg.filter((n) => n.c > 0).map((n) => ({ member_id: n.id, amount: chf(n.c) })),
    credits: pos.filter((p) => p.c > 0).map((p) => ({ member_id: p.id, amount: chf(p.c) })),
  };
}

/** K1: Monatsbetrag nach Anteil (z. B. 60/40) in Beträge umrechnen. Rappen-Rest an die erste Person. */
export function planFromPercent(
  total: number,
  percents: { member_id: string; percent: number }[],
): { member_id: string; amount: number }[] {
  const t = cents(total);
  const out = percents.map((p) => ({ member_id: p.member_id, c: Math.floor((t * p.percent) / 100) }));
  const sum = out.reduce((s, o) => s + o.c, 0);
  const pctSum = percents.reduce((s, p) => s + p.percent, 0);
  if (out.length && pctSum === 100) out[0].c += t - sum;
  return out.map((o) => ({ member_id: o.member_id, amount: chf(o.c) }));
}

/** Anteile wie die Datenbank (compute_shares) für die Vorschau beim Erfassen. */
export function previewShares(
  amount: number,
  mode: SplitMode,
  split: { member_id: string; value: number }[],
): { member_id: string; amount: number }[] | null {
  const n = split.length;
  if (!n || !(amount > 0)) return null;
  const t = cents(amount);
  let out: number[];
  if (mode === 'treat' && n !== 1) return null;
  if (mode === 'equal' || mode === 'treat') out = split.map(() => Math.floor(t / n));
  else if (mode === 'percent') {
    if (split.reduce((s, x) => s + x.value, 0) !== 100 || split.some((x) => x.value < 0)) return null;
    out = split.map((x) => Math.floor((t * x.value) / 100));
  } else {
    out = split.map((x) => cents(x.value));
    if (out.reduce((s, x) => s + x, 0) !== t || out.some((x) => x < 0)) return null;
  }
  out[0] += t - out.reduce((s, x) => s + x, 0);
  return split.map((x, k) => ({ member_id: x.member_id, amount: chf(out[k]) }));
}

/** K5: Ausgaben nach Kategorie, grösste zuerst. */
export function totalsByCategory(
  expenses: { category: string; amount: number }[],
): { key: CashCategory; label: string; emoji: string; amount: number }[] {
  const map = new Map<string, number>();
  for (const e of expenses) map.set(e.category, (map.get(e.category) ?? 0) + cents(Number(e.amount)));
  return [...map.entries()].map(([k, c]) => ({ ...categoryInfo(k), amount: chf(c) })).sort((a, b) => b.amount - a.amount);
}

/** K3: Fixkosten pro Monat (jährliche Kosten auf 12 Monate verteilt). */
export function fixedPerMonth(items: { amount: number; every_months: number; active: boolean }[]): number {
  return chf(Math.round(items.filter((i) => i.active).reduce((s, i) => s + cents(Number(i.amount)) / i.every_months, 0)));
}

/** K12: häufige Fixkosten in der Schweiz. amount = bekannter Betrag (Serafe 2027), sonst leer. */
export const FIXED_SUGGESTIONS: { title: string; category: CashCategory; every: number; ask?: boolean; amount?: number }[] = [
  { title: tr('Miete'), category: 'rent', every: 1 },
  { title: tr('Nebenkosten'), category: 'rent', every: 1 },
  // Nutzertest R10 E39: oft die grösste Rechnung
  { title: tr('Krankenkasse'), category: 'health', every: 1, ask: true },
  { title: tr('Hypothekarzins'), category: 'rent', every: 3 },
  { title: tr('Strom'), category: 'energy', every: 3, ask: true },
  { title: tr('Heizung (Öl, Gas, Fernwärme)'), category: 'energy', every: 12, ask: true },
  { title: tr('Wasser, Abwasser, Kehricht'), category: 'fees', every: 12, ask: true },
  { title: tr('Serafe'), category: 'fees', every: 12, amount: 312 },
  { title: tr('Gebührensäcke'), category: 'fees', every: 3 },
  { title: tr('Internet & TV'), category: 'telecom', every: 1 },
  { title: tr('Handy-Abos'), category: 'telecom', every: 1 },
  { title: tr('Hausrat & Privathaftpflicht'), category: 'insurance', every: 12 },
  { title: tr('Gebäudeversicherung'), category: 'insurance', every: 12 },
  { title: tr('Streaming-Abos'), category: 'leisure', every: 1 },
  { title: tr('Halbtax / GA'), category: 'mobility', every: 12 },
  { title: tr('Kita / Betreuung'), category: 'kids', every: 1 },
];

/** K11: nächste Fälligkeiten der aktiven Fixkosten. */
export function nextDue<T extends { next_on: string; active: boolean }>(items: T[], n = 3): T[] {
  return items
    .filter((i) => i.active)
    .sort((a, b) => a.next_on.localeCompare(b.next_on))
    .slice(0, n);
}

/** K11: Ausgaben eines Monats getrennt in Fixkosten (aus wiederkehrenden Ausgaben) und Variables. */
export function fixedVsVariable(expenses: { amount: number; recurring_id: string | null }[]): { fixed: number; variable: number } {
  let f = 0;
  let v = 0;
  for (const e of expenses) {
    if (e.recurring_id) f += cents(Number(e.amount));
    else v += cents(Number(e.amount));
  }
  return { fixed: chf(f), variable: chf(v) };
}

/** K1: Erinnerung, wenn für den Monat noch nichts eingezahlt ist. */
export function depositDue(planAmount: number | null | undefined, depositsThisMonth: number): number {
  if (!planAmount || planAmount <= 0) return 0;
  return Math.max(0, chf(cents(planAmount) - cents(depositsThisMonth)));
}

// ---------- K2 (Plus): Beleg lesen ----------

const SHOPS: { re: RegExp; name: string; category: CashCategory }[] = [
  { re: /migrolino/i, name: tr('Migrolino'), category: 'groceries' },
  { re: /migros/i, name: tr('Migros'), category: 'groceries' },
  { re: /\bcoop\s*pronto/i, name: tr('Coop Pronto'), category: 'groceries' },
  { re: /\bcoop\b/i, name: tr('Coop'), category: 'groceries' },
  { re: /denner/i, name: tr('Denner'), category: 'groceries' },
  { re: /\baldi\b/i, name: tr('Aldi'), category: 'groceries' },
  { re: /\blidl\b/i, name: tr('Lidl'), category: 'groceries' },
  { re: /\bvolg\b/i, name: tr('Volg'), category: 'groceries' },
  { re: /\bspar\b/i, name: tr('Spar'), category: 'groceries' },
  { re: /\bmanor\b/i, name: tr('Manor'), category: 'household' },
  { re: /\bikea\b/i, name: 'IKEA', category: 'household' },
  { re: /\blandi\b/i, name: tr('Landi'), category: 'renovation' },
  { re: /\bjumbo\b/i, name: tr('Jumbo'), category: 'renovation' },
  { re: /hornbach/i, name: tr('Hornbach'), category: 'renovation' },
  { re: /bauhaus/i, name: tr('Bauhaus'), category: 'renovation' },
  { re: /\bobi\b/i, name: 'OBI', category: 'renovation' },
  { re: /do\s*it\s*\+?\s*garden/i, name: tr('Do it + Garden'), category: 'renovation' },
  { re: /apotheke|amavita|sun\s*store|pharmacie/i, name: tr('Apotheke'), category: 'health' },
  { re: /drogerie|\bdm\b|müller/i, name: tr('Drogerie'), category: 'household' },
  { re: /\bsbb\b/i, name: 'SBB', category: 'mobility' },
  { re: /interdiscount|digitec|galaxus|media\s*markt/i, name: tr('Elektronik'), category: 'household' },
];

const AMOUNT = /(\d{1,3}(?:['’ ]\d{3})*|\d+)[.,](\d{2})(?!\d)/g;
const TOTAL_WORDS = /\b(total|summe|gesamt|zu\s*bezahlen|zahlbetrag|betrag|montant|totale)\b/i;
const NOT_TOTAL = /mwst|mws|tva|iva|rabatt|rückgeld|retour|bar\b|gegeben|zwischentotal|subtotal|cumulus|supercard|punkte/i;

function amountsIn(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(AMOUNT)) out.push(Number(`${m[1].replace(/['’ ]/g, '')}.${m[2]}`));
  return out;
}

export type ReceiptGuess = { amount: number | null; date: string | null; shop: string | null; category: CashCategory | null };

/** Liest Betrag, Datum und Geschäft aus dem erkannten Text eines Kassenzettels. Alles bleibt korrigierbar. */
export function parseReceipt(text: string): ReceiptGuess {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Betrag: Zeile mit "Total" o. ä. (nicht MwSt/Rückgeld), letzte Zahl darin; sonst die grösste Zahl
  let amount: number | null = null;
  for (let k = 0; k < lines.length && amount === null; k++) {
    const l = lines[k];
    if (!TOTAL_WORDS.test(l) || NOT_TOTAL.test(l)) continue;
    const here = amountsIn(l);
    const next = here.length ? here : amountsIn(lines[k + 1] ?? '');
    if (next.length) amount = next[next.length - 1];
  }
  if (amount === null) {
    const all = lines.filter((l) => !NOT_TOTAL.test(l)).flatMap(amountsIn);
    if (all.length) amount = Math.max(...all);
  }
  if (amount !== null && !(amount > 0 && amount <= 100000)) amount = null;

  // Datum: 05.12.2026, 5.12.26, 2026-12-05
  let date: string | null = null;
  const dm = text.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})\b/);
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (dm) {
    const y = dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]);
    const m = Number(dm[2]);
    const d = Number(dm[1]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  } else if (iso) date = `${iso[1]}-${iso[2]}-${iso[3]}`;

  // Geschäft: bekannter Name irgendwo im Text, sonst erste Zeile mit Buchstaben
  const known = SHOPS.find((s) => s.re.test(text));
  let shop = known?.name ?? null;
  if (!shop) {
    const first = lines.find((l) => /[a-zäöü]{3,}/i.test(l) && !amountsIn(l).length && !/quittung|beleg|kassenzettel|receipt/i.test(l));
    shop = first ? first.slice(0, 40) : null;
  }
  return { amount, date, shop, category: known?.category ?? null };
}

/** K4: Was der Ausgleichsvorschlag für eine Person bedeutet, in einem Satz. */
export function personStatus(plan: SettlePlan, memberId: string): string {
  const parts: string[] = [];
  const getC = plan.transfers.filter((t) => t.to === memberId).reduce((s, t) => s + cents(t.amount), 0);
  const giveC = plan.transfers.filter((t) => t.from === memberId).reduce((s, t) => s + cents(t.amount), 0);
  const top = plan.topUps.find((t) => t.member_id === memberId);
  const credit = plan.credits.find((c) => c.member_id === memberId);
  if (getC) parts.push(tr('bekommt {0}', money2(chf(getC))));
  if (giveC) parts.push(tr('gleicht {0} aus', money2(chf(giveC))));
  if (top) parts.push(tr('zahlt {0} in die Kasse', money2(top.amount)));
  if (credit) parts.push(tr('{0} Guthaben in der Kasse', money2(credit.amount)));
  return parts.length ? parts.join(', ') : tr('ausgeglichen');
}

const escHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** K5 (Plus): Monatsabschluss als druckbares HTML für das PDF. */
export function monthReportHtml(input: {
  household: string;
  month: string;
  people: { name: string; deposited: number; paid: number; share: number; net: number; status: string }[];
  categories: { emoji: string; label: string; amount: number }[];
  expenses: { spent_on: string; title: string; category: string; paidBy: string; amount: number }[];
  transfers: string[];
}): string {
  const td = (v: string, right = false) => `<td${right ? ' style="text-align:right"' : ''}>${escHtml(v)}</td>`;
  const total = input.categories.reduce((s, c) => s + cents(c.amount), 0);
  const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
  return tr(
    '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Monatsabschluss {0}</title>\n<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#1d1d1f;margin:32px;font-size:12px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:24px 0 8px}\ntable{width:100%;border-collapse:collapse}th,td{padding:6px 4px;border-bottom:1px solid #ddd;text-align:left}th{font-size:11px;color:#555}.muted{color:#666}</style></head><body>\n<h1>Monatsabschluss {1}</h1><div class="muted">{2} · Haushaltskasse</div>\n<h2>Bilanz pro Person</h2><table><tr><th>Person</th><th style="text-align:right">Eingezahlt</th><th style="text-align:right">Bezahlt</th><th style="text-align:right">Anteil</th><th style="text-align:right">Saldo</th><th>Stand</th></tr>\n{3}</table>\n<h2>Ausgleich</h2>{4}\n<h2>Ausgaben nach Kategorie ({5})</h2><table>{6}</table>\n<h2>Alle Ausgaben</h2><table><tr><th>Datum</th><th>Was</th><th>Kategorie</th><th>Bezahlt von</th><th style="text-align:right">Betrag</th></tr>\n{7}</table>\n<p class="muted">Nur von Hand erfasst. Ausgleich ausserhalb der App (TWINT, Überweisung).</p></body></html>',
    escHtml(monthLabel(input.month)),
    escHtml(monthLabel(input.month)),
    escHtml(input.household),
    input.people
      .map(
        (p) =>
          `<tr>${td(p.name)}${td(money2(p.deposited), true)}${td(money2(p.paid), true)}${td(money2(p.share), true)}${td(money2(p.net), true)}${td(p.status)}</tr>`,
      )
      .join(''),
    input.transfers.length ? `<ul>${input.transfers.map((t) => `<li>${escHtml(t)}</li>`).join('')}</ul>` : tr('<p>Alles ausgeglichen.</p>'),
    escHtml(money2(chf(total))),
    input.categories.map((c) => `<tr>${td(`${c.emoji} ${c.label}`)}${td(money2(c.amount), true)}</tr>`).join(''),
    input.expenses
      .map(
        (e) =>
          `<tr>${td(day(e.spent_on))}${td(e.title)}${td(categoryInfo(e.category).label)}${td(e.paidBy)}${td(money2(e.amount), true)}</tr>`,
      )
      .join(''),
  );
}

/**
 * Nutzertest R11 E40/E41: Ausgaben, die nur eine Person betreffen (genau ein Anteil), statt gemeinsamer Ausgaben.
 * Gibt je Ausgabe die Person zurück. Bei nur einer erwachsenen Person ist alles gemeinsam.
 * Spendiertes (treated) war für alle und zählt darum als gemeinsam.
 */
export function soloExpenses(shares: { expense_id: string; member_id: string }[], adults: number, treated: Map<string, string> = new Map()): Map<string, string> {
  const out = new Map<string, string>();
  if (adults <= 1) return out;
  const count = new Map<string, number>();
  for (const s of shares) count.set(s.expense_id, (count.get(s.expense_id) ?? 0) + 1);
  for (const s of shares) if (count.get(s.expense_id) === 1 && !treated.has(s.expense_id)) out.set(s.expense_id, s.member_id);
  return out;
}

/** Nutzertest R11 E42: Ausgleich, den jemand in den letzten Tagen an mich geschickt hat. */
export function recentIncoming<T extends { to_member: string; settled_on: string }>(list: T[], me: string, today: string, days = 7): T[] {
  const from = new Date(today);
  from.setDate(from.getDate() - days);
  const limit = from.toISOString().slice(0, 10);
  return list.filter((s) => s.to_member === me && s.settled_on >= limit);
}

/**
 * R14 E56: Aufteilung wie die monatliche Einzahlung (z. B. 60/40 nach Lohn), in ganzen Prozent mit Summe 100.
 * Nur wenn die Einzahlungen der gewählten Personen ungleich sind, sonst reicht «gleich».
 */
export function percentsFromPlan(plans: { member_id: string; amount: number | string }[], who: string[]): Record<string, number> | null {
  const rows = who.map((id) => ({ id, a: Number(plans.find((p) => p.member_id === id)?.amount ?? 0) }));
  const total = rows.reduce((s, r) => s + r.a, 0);
  if (rows.length < 2 || total <= 0 || rows.every((r) => r.a === rows[0].a)) return null;
  const out: Record<string, number> = {};
  let sum = 0;
  rows.forEach((r, i) => {
    const p = i === rows.length - 1 ? 100 - sum : Math.round((r.a / total) * 100);
    out[r.id] = p;
    sum += p;
  });
  return out;
}

// ---------- spec 37: Spendiert, Geld fordern, Monatsbilanz ----------

/** Spendierte Ausgaben: Ausgabe -> Person, die alles übernommen hat. */
export function treatedExpenses(
  expenses: { id: string; split_mode: string }[],
  shares: { expense_id: string; member_id: string }[],
): Map<string, string> {
  const ids = new Set(expenses.filter((e) => e.split_mode === 'treat').map((e) => e.id));
  return new Map(shares.filter((s) => ids.has(s.expense_id)).map((s) => [s.expense_id, s.member_id]));
}

export type Treats<E> = { member_id: string; total: number; items: E[] };

/** Wer hat wie viel spendiert, grosszügigste Person zuerst. */
export function treatsByPerson<E extends { id: string; amount: number }>(expenses: E[], treated: Map<string, string>): Treats<E>[] {
  const by = new Map<string, E[]>();
  for (const e of expenses) {
    const who = treated.get(e.id);
    if (who) by.set(who, [...(by.get(who) ?? []), e]);
  }
  return [...by.entries()]
    .map(([member_id, items]) => ({ member_id, items, total: chf(items.reduce((s, e) => s + cents(Number(e.amount)), 0)) }))
    .sort((a, b) => b.total - a.total);
}

/** Einzelne Ausgaben, die weder gleich noch spendiert sind, mit den Anteilen in ganzen Prozent. Fixkosten nicht. */
export function unevenExpenses<E extends { id: string; amount: number; split_mode: string; recurring_id: string | null }>(
  expenses: E[],
  shares: { expense_id: string; member_id: string; amount: number }[],
): { expense: E; parts: { member_id: string; percent: number }[] }[] {
  return expenses
    .filter((e) => !e.recurring_id && (e.split_mode === 'percent' || e.split_mode === 'amount'))
    .map((e) => ({
      expense: e,
      parts: shares
        .filter((s) => s.expense_id === e.id)
        .map((s) => ({ member_id: s.member_id, percent: Math.round((Number(s.amount) / Number(e.amount)) * 100) })),
    }))
    .filter((x) => x.parts.length > 1 && x.parts.some((p) => p.percent !== x.parts[0].percent));
}

/** Bilanz eines vergangenen Monats: was davon seither schon überwiesen und bestätigt ist. */
export function stillOpen(
  t: Transfer,
  settlements: { from_member: string; to_member: string; amount: number; month: string | null; settled_on: string }[],
  until: string,
): number {
  const later = settlements
    .filter((s) => s.from_member === t.from && s.to_member === t.to && (s.month ?? s.settled_on) > until)
    .reduce((sum, s) => sum + cents(Number(s.amount)), 0);
  return Math.max(0, chf(cents(t.amount) - later));
}

/** Was von einer Forderung noch fehlt. */
export function requestRest(r: { amount: number; received: number }): number {
  return chf(cents(Number(r.amount)) - cents(Number(r.received)));
}

/** Offener Ausgleich ohne das, was zwischen den beiden schon gefordert oder als bezahlt gemeldet ist. */
export function notYetRequested(
  t: Transfer,
  requests: { creditor_id: string; debtor_id: string; amount: number; received: number; status: string }[],
): number {
  const asked = requests
    .filter((r) => r.creditor_id === t.to && r.debtor_id === t.from && (r.status === 'open' || r.status === 'sent'))
    .reduce((s, r) => s + cents(requestRest(r)), 0);
  return Math.max(0, chf(cents(t.amount) - asked));
}

/** Monat, dessen Bilanz gerade fertig ist: vom 1. bis 10. der vorherige Monat, sonst nichts. */
export function freshReport(today: string): string | null {
  return Number(today.slice(8, 10)) <= 10 ? addMonths(today, -1) : null;
}

type ReqLike = { creditor_id: string; debtor_id: string; amount: number; received: number; status: string; note: string | null };

/** Runde 23 E67/E68: Was ich jemandem insgesamt gebe, mit den Anfragen darin und dem, was schon unterwegs ist. Nur wo es mehr als eine Zahl gibt. */
export type Owed = { to: string; total: number; asked: { amount: number; note: string | null }[]; onTheWay: number };
export function owedByMe(meId: string, transfers: Transfer[], requests: ReqLike[]): Owed[] {
  return transfers
    .filter((t) => t.from === meId)
    .map((t) => {
      const between = requests.filter((r) => r.creditor_id === t.to && r.debtor_id === meId);
      const asked = between.filter((r) => r.status === 'open').map((r) => ({ amount: requestRest(r), note: r.note }));
      return { to: t.to, total: t.amount, asked, onTheWay: onTheWayFrom(meId, between) };
    })
    .filter((o) => o.asked.length > 0 || o.onTheWay > 0);
}

/** Runde 23 E68: Als bezahlt gemeldet, aber noch nicht bestätigt. */
export function onTheWayFrom(memberId: string, requests: ReqLike[]): number {
  return chf(requests.filter((r) => r.debtor_id === memberId && r.status === 'sent').reduce((s, r) => s + cents(requestRest(r)), 0));
}
