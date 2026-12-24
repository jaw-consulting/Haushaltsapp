import { describe, expect, it } from 'vitest';

import {
  inKasse,
  addMonths,
  recentIncoming,
  soloExpenses,
  balanceText,
  cashOnHand,
  categoryInfo,
  depositDue,
  fixedPerMonth,
  money2,
  monthEnd,
  monthLabel,
  monthReportHtml,
  monthStart,
  parseReceipt,
  personStatus,
  planFromPercent,
  previewShares,
  settleUp,
  totalsByCategory,
} from './kasse';

describe('Monate', () => {
  it('rechnet Monatsanfang, -ende und Wechsel', () => {
    expect(monthStart('2026-12-05')).toBe('2026-12-01');
    expect(monthEnd('2026-02-10')).toBe('2026-02-28');
    expect(monthEnd('2028-02-10')).toBe('2028-02-29');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01');
    expect(monthLabel('2026-03-01')).toBe('März 2026');
  });
});

describe('Texte', () => {
  it('formatiert immer mit Rappen', () => {
    expect(money2(84.5)).toBe('CHF 84.50');
    expect(money2(1234)).toBe('CHF 1’234.00');
    expect(money2(-3)).toBe('−CHF 3.00');
  });
  it('sagt nie Schuld', () => {
    expect(balanceText(84.5)).toBe('bekommt CHF 84.50');
    expect(balanceText(-84.5)).toBe('gleicht CHF 84.50 aus');
    expect(balanceText(0.001)).toBe('ausgeglichen');
    expect(balanceText(-12)).not.toMatch(/schuld/i);
  });
  it('kennt Kategorien und fällt auf Anderes zurück', () => {
    expect(categoryInfo('groceries').label).toBe('Lebensmittel');
    expect(categoryInfo('xyz').key).toBe('other');
  });
});

describe('Ausgleich', () => {
  it('zwei Personen ohne Kasse: eine Zahlung', () => {
    const p = settleUp([
      { member_id: 'a', net: 100 },
      { member_id: 'b', net: -100 },
    ]);
    expect(p.transfers).toEqual([{ from: 'b', to: 'a', amount: 100 }]);
    expect(p.topUps).toEqual([]);
    expect(p.credits).toEqual([]);
  });
  it('drei Personen: höchstens n−1 Zahlungen, Summen stimmen', () => {
    const p = settleUp([
      { member_id: 'a', net: 50.25 },
      { member_id: 'b', net: -30.1 },
      { member_id: 'c', net: -20.15 },
    ]);
    expect(p.transfers.length).toBe(2);
    expect(p.transfers.reduce((s, t) => s + t.amount, 0)).toBeCloseTo(50.25, 2);
    expect(p.transfers.every((t) => t.to === 'a')).toBe(true);
  });
  it('Geld in der Kasse bleibt als Guthaben', () => {
    const p = settleUp([
      { member_id: 'a', net: 350 },
      { member_id: 'b', net: 150 },
    ]);
    expect(p.transfers).toEqual([]);
    expect(p.credits).toEqual([
      { member_id: 'a', amount: 350 },
      { member_id: 'b', amount: 150 },
    ]);
  });
  it('Kasse im Minus: Rest wird in die Kasse eingezahlt', () => {
    const p = settleUp([
      { member_id: 'a', net: 20 },
      { member_id: 'b', net: -50 },
    ]);
    expect(p.transfers).toEqual([{ from: 'b', to: 'a', amount: 20 }]);
    expect(p.topUps).toEqual([{ member_id: 'b', amount: 30 }]);
  });
  it('Kassenstand ist die Summe der Salden', () => {
    expect(cashOnHand([{ net: 0.1 }, { net: 0.2 }])).toBe(0.3);
  });
});

describe('Aufteilung', () => {
  it('Plan nach Anteil 60/40, Rappen an die erste Person', () => {
    expect(
      planFromPercent(1000.01, [
        { member_id: 'a', percent: 60 },
        { member_id: 'b', percent: 40 },
      ]),
    ).toEqual([
      { member_id: 'a', amount: 600.01 },
      { member_id: 'b', amount: 400 },
    ]);
  });
  it('Vorschau wie in der Datenbank', () => {
    expect(
      previewShares(10, 'equal', [
        { member_id: 'a', value: 0 },
        { member_id: 'b', value: 0 },
        { member_id: 'c', value: 0 },
      ]),
    ).toEqual([
      { member_id: 'a', amount: 3.34 },
      { member_id: 'b', amount: 3.33 },
      { member_id: 'c', amount: 3.33 },
    ]);
    expect(
      previewShares(100, 'percent', [
        { member_id: 'a', value: 70 },
        { member_id: 'b', value: 20 },
      ]),
    ).toBeNull();
    expect(
      previewShares(100, 'amount', [
        { member_id: 'a', value: 70 },
        { member_id: 'b', value: 30 },
      ])?.[1].amount,
    ).toBe(30);
    expect(previewShares(0, 'equal', [{ member_id: 'a', value: 0 }])).toBeNull();
  });
});

describe('Übersichten', () => {
  it('Kategorien summieren und sortieren', () => {
    const t = totalsByCategory([
      { category: 'groceries', amount: 10.1 },
      { category: 'rent', amount: 1500 },
      { category: 'groceries', amount: 0.2 },
    ]);
    expect(t.map((x) => [x.key, x.amount])).toEqual([
      ['rent', 1500],
      ['groceries', 10.3],
    ]);
  });
  it('Fixkosten pro Monat', () => {
    expect(
      fixedPerMonth([
        { amount: 1500, every_months: 1, active: true },
        { amount: 335, every_months: 12, active: true },
        { amount: 99, every_months: 1, active: false },
      ]),
    ).toBe(1527.92);
  });
  it('Einzahlung fällig', () => {
    expect(depositDue(800, 0)).toBe(800);
    expect(depositDue(800, 800)).toBe(0);
    expect(depositDue(null, 0)).toBe(0);
  });
});

describe('Beleg lesen', () => {
  it('Migros-Kassenzettel', () => {
    const g = parseReceipt(`MIGROS
Genossenschaft Migros Zürich
Bananen 2.40
Milch 1.65
TOTAL CHF 47.85
Bar 50.00
Rückgeld 2.15
MWST 2.6% 1.21
05.12.2026 17:31`);
    expect(g).toEqual({ amount: 47.85, date: '2026-12-05', shop: 'Migros', category: 'groceries' });
  });
  it('Betrag auf der nächsten Zeile, kurzes Datum, unbekanntes Geschäft', () => {
    const g = parseReceipt(`Bäckerei Huber
Gipfeli 3x 1.80
Zu bezahlen
CHF 5,40
3.1.27`);
    expect(g.amount).toBe(5.4);
    expect(g.date).toBe('2027-01-03');
    expect(g.shop).toBe('Bäckerei Huber');
    expect(g.category).toBeNull();
  });
  it('ohne Total: grösster Betrag, Tausender mit Apostroph', () => {
    expect(parseReceipt(`Jumbo\nBohrmaschine 1'249.00\nSchrauben 9.90`).amount).toBe(1249);
  });
  it('liest nichts aus leerem Text', () => {
    expect(parseReceipt('')).toEqual({ amount: null, date: null, shop: null, category: null });
  });
});

describe('Status pro Person', () => {
  it('beschreibt Zahlungen, Einzahlung und Guthaben', () => {
    const p = settleUp([
      { member_id: 'a', net: 20 },
      { member_id: 'b', net: -50 },
      { member_id: 'c', net: 0 },
    ]);
    expect(personStatus(p, 'a')).toBe('bekommt CHF 20.00');
    expect(personStatus(p, 'b')).toBe('gleicht CHF 20.00 aus, zahlt CHF 30.00 in die Kasse');
    expect(personStatus(p, 'c')).toBe('ausgeglichen');
    expect(personStatus(settleUp([{ member_id: 'a', net: 5 }]), 'a')).toBe('CHF 5.00 Guthaben in der Kasse');
  });
});

describe('PDF Monatsabschluss', () => {
  it('enthält Bilanz, Ausgleich und maskiert Text', () => {
    const html = monthReportHtml({
      household: 'WG <Sonne>',
      month: '2026-12-01',
      people: [{ name: 'Anna', deposited: 800, paid: 50, share: 400, net: 450, status: 'bekommt CHF 20.00' }],
      categories: [{ emoji: '🛒', label: 'Lebensmittel', amount: 400 }],
      expenses: [{ spent_on: '2026-12-05', title: 'Migros', category: 'groceries', paidBy: 'Kasse', amount: 47.85 }],
      transfers: ['Ben gleicht CHF 20.00 an Anna aus'],
    });
    expect(html).toContain('Monatsabschluss Dezember 2026');
    expect(html).toContain('WG &lt;Sonne&gt;');
    expect(html).toContain('CHF 47.85');
    expect(html).toContain('Ben gleicht CHF 20.00 an Anna aus');
    expect(html).not.toMatch(/schuld/i);
  });
});

describe('R11 E40/E42', () => {
  it('erkennt Ausgaben nur für eine Person', () => {
    const shares = [
      { expense_id: 'a', member_id: 'elif' },
      { expense_id: 'a', member_id: 'dario' },
      { expense_id: 'b', member_id: 'dario' },
    ];
    const solo = soloExpenses(shares, 2);
    expect(solo.get('b')).toBe('dario');
    expect(solo.has('a')).toBe(false);
    expect(soloExpenses(shares, 1).size).toBe(0);
  });
  it('zeigt Ausgleich an mich der letzten 7 Tage', () => {
    const list = [
      { to_member: 'dario', settled_on: '2026-12-22' },
      { to_member: 'dario', settled_on: '2026-12-01' },
      { to_member: 'elif', settled_on: '2026-12-22' },
    ];
    expect(recentIncoming(list, 'dario', '2026-12-23')).toHaveLength(1);
  });
});

describe('inKasse (E30b)', () => {
  it('zählt Erwachsene mit Konto oder ohne Handy, keine Kinder', () => {
    expect(inKasse({ user_id: 'u1', is_adult: false })).toBe(true);
    expect(inKasse({ user_id: null, is_adult: true })).toBe(true);
    expect(inKasse({ user_id: null, is_adult: false })).toBe(false);
    expect(inKasse({ user_id: null })).toBe(false);
  });
});

describe('R14 E56 Aufteilung wie die Einzahlung', () => {
  it('60/40 aus den Einzahlungen, gleich = nichts', async () => {
    const { percentsFromPlan } = await import('./kasse');
    expect(percentsFromPlan([{ member_id: 'n', amount: 1200 }, { member_id: 'p', amount: '800' }], ['n', 'p'])).toEqual({ n: 60, p: 40 });
    expect(percentsFromPlan([{ member_id: 'n', amount: 1 }, { member_id: 'p', amount: 2 }], ['n', 'p'])).toEqual({ n: 33, p: 67 });
    expect(percentsFromPlan([{ member_id: 'n', amount: 500 }, { member_id: 'p', amount: 500 }], ['n', 'p'])).toBeNull();
    expect(percentsFromPlan([], ['n', 'p'])).toBeNull();
  });
});
