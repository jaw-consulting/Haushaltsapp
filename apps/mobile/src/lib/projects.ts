import { tr } from '../i18n';
export type ProjectStatus = 'idea' | 'planned' | 'in_progress' | 'done';
export type ExpenseKind = 'offer' | 'invoice' | 'purchase';

export const PROJECT_STATUSES: { key: ProjectStatus; label: string }[] = [
  { key: 'idea', label: tr('Idee') },
  { key: 'planned', label: tr('Geplant') },
  { key: 'in_progress', label: tr('In Arbeit') },
  { key: 'done', label: tr('Erledigt') },
];

export const EXPENSE_KINDS: { key: ExpenseKind; label: string }[] = [
  { key: 'invoice', label: tr('Rechnung') },
  { key: 'purchase', label: tr('Einkauf') },
  { key: 'offer', label: tr('Offerte') },
];

export function statusLabel(s: ProjectStatus): string {
  return PROJECT_STATUSES.find((x) => x.key === s)?.label ?? s;
}

/** Schweizer Schreibweise: CHF 1’234.50, ganze Beträge ohne Rappen. */
export function formatMoney(amount: number, currency = 'CHF'): string {
  const fixed = Math.abs(amount).toFixed(2);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '’');
  return `${amount < 0 ? '−' : ''}${currency} ${grouped}${dec === '00' ? '' : `.${dec}`}`;
}

/** Liest Beträge wie "1'234.50", "1234,5" oder "CHF 49.90". */
export function parseMoney(input: string): number | null {
  // Schweizer Schreibweise: 1'500.50, 1’500, Fr. 20, 20.– oder 20.- (ganze Franken)
  const cleaned = input
    .replace(/CHF|Fr\.?|\s|['’]/gi, '')
    .replace(',', '.')
    .replace(/\.[-–—]$/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type BudgetState = { spent: number; budget: number | null; ratio: number | null; level: 'none' | 'ok' | 'warn' | 'over' };

/** Budget gegen effektive Kosten: ab 80 % Warnung, über 100 % überschritten. */
export function budgetState(spent: number, budget: number | null): BudgetState {
  if (!budget) return { spent, budget, ratio: null, level: 'none' };
  const ratio = spent / budget;
  return { spent, budget, ratio, level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' };
}

export function fileExtension(name: string, mime: string): string {
  const fromName = name.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime] ?? 'bin';
}
