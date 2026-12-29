// spec 37: Texte rund ums Geld (rein, mit Vitest testbar). Sachlich und freundlich, nie als Mahnung.
import type { PushMessage } from './messages.ts';

const CASH = { url: '/savings?tab=kasse' };

export function chf(amount: number): string {
  const [int, dec] = Math.abs(amount).toFixed(2).split('.');
  return `CHF ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '’')}.${dec}`;
}

export type MoneyEvent = 'asked' | 'sent' | 'partial' | 'paid' | 'declined';

/** Wer die Mitteilung bekommt: Anfrage und Bestätigung die zahlende Person, der Rest die andere. */
export const goesToDebtor = (e: MoneyEvent) => e === 'asked' || e === 'partial' || e === 'paid';

/** `name` ist die andere Person. */
export function moneyMessage(e: MoneyEvent, name: string, amount: number, received: number, note: string | null): PushMessage {
  const rest = amount - received;
  const what = note ? `«${note}»` : 'Ausgleich in der Kasse';
  if (e === 'asked') return { title: `💸 ${name} bittet dich um ${chf(rest)}`, body: note ? `Für ${what}` : `Für den ${what}`, data: CASH };
  if (e === 'sent') return { title: `💸 ${name} hat dir ${chf(rest)} überwiesen`, body: 'Ist das Geld angekommen? Bestätige es kurz.', data: CASH };
  if (e === 'partial') return { title: `${name} hat ${chf(received)} erhalten`, body: `Danke! Offen bleiben ${chf(rest)}.`, data: CASH };
  if (e === 'paid') return { title: `✅ ${name} hat dein Geld erhalten`, body: `${what}: alles beglichen. Danke!`, data: CASH };
  return { title: `${name} sieht das anders`, body: `${what}, ${chf(rest)}. Redet am besten kurz miteinander.`, data: CASH };
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** Vorheriger Monat zu einem Datum, als erster und letzter Tag. */
export function previousMonth(date: string): { from: string; to: string } {
  const [y, m] = date.split('-').map(Number);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: iso(new Date(Date.UTC(y, m - 1, 0))) };
}

/**
 * Bilanz am Monatsanfang. Den eigenen Saldo nennt sie nur, wenn sich alle Salden aufheben:
 * liegt Geld in einer gemeinsamen Kasse, wäre «du bekommst» falsch.
 */
export function monthlyMessage(from: string, nets: { member_id: string; net: number }[], me: string): PushMessage {
  const sum = nets.reduce((s, n) => s + Number(n.net), 0);
  const mine = Number(nets.find((n) => n.member_id === me)?.net ?? 0);
  let body = 'Schau nach, was ihr ausgegeben habt und wer spendiert hat.';
  if (nets.length === 1) body = 'Schau nach, was du ausgegeben hast.';
  else if (Math.abs(sum) < 0.005) {
    body = Math.abs(mine) < 0.005 ? 'Bei dir ist alles ausgeglichen.' : mine > 0 ? `Du bekommst noch ${chf(mine)}.` : `Von dir sind noch ${chf(mine)} offen.`;
  }
  return { title: `🧾 Die Bilanz für ${MONTHS[Number(from.slice(5, 7)) - 1]} ist da`, body, data: { url: `/kasse/month?month=${from}` } };
}
