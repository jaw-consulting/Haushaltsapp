/** P1–P6: Haushalt Plus pro Haushalt. Preise nur zur Anzeige, verkauft wird später über App Store / Google Play. */
export const PLUS_PRICE = { monthly: 'CHF 3.50 pro Monat', yearly: 'CHF 29 pro Jahr' };

export const PLUS_FEATURES = ['Bau & Umbau mit Kosten und Handwerkern', 'Sparziele', 'Belege und Fotos', 'Belegscan, Daueraufträge und PDF in der Haushaltskasse', 'Mehrere Einkaufslisten'];

export type PlusState = { active: boolean; trial: boolean; daysLeft: number };

export function plusState(plusUntil: string | null | undefined, source: string | null | undefined, now: Date = new Date()): PlusState {
  if (!plusUntil) return { active: false, trial: false, daysLeft: 0 };
  const ms = new Date(plusUntil).getTime() - now.getTime();
  const daysLeft = Math.max(0, Math.ceil(ms / 86_400_000));
  return { active: ms > 0, trial: source === 'trial', daysLeft };
}

export function isPlusError(error: unknown): boolean {
  const e = error as { hint?: string; message?: string } | null;
  return e?.hint === 'plus_required' || /Haushalt Plus/.test(e?.message ?? '');
}
