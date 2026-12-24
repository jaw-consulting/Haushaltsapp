import { tr } from '../i18n';
/** P1–P6: Haushalt Plus pro Haushalt. Preise nur zur Anzeige, verkauft wird später über App Store / Google Play. */
export const PLUS_PRICE = { monthly: tr('CHF 2.90 pro Monat'), yearly: tr('CHF 29 pro Jahr') };

/** Belegscan liest auf dem Gerät (Apple Vision / ML Kit) und fehlt im Browser: dort nicht bewerben. */
export const SCAN_FEATURE = tr('Belegscan und PDF in der Haushaltskasse');
export const SCAN_FEATURE_WEB = tr('PDF-Export der Haushaltskasse');

export const PLUS_FEATURES = [
  tr('Bau & Umbau mit Kosten und Handwerkern'),
  tr('Sparziele'),
  tr('Belege und Fotos'),
  SCAN_FEATURE,
  tr('Export der Autokosten für Steuern und Spesen'),
  tr('Mehrere Einkaufslisten'),
];

export type PlusState = { active: boolean; trial: boolean; daysLeft: number };

export function plusState(
  plusUntil: string | null | undefined,
  source: string | null | undefined,
  now: Date = new Date(),
  ultraUntil?: string | null,
): PlusState {
  // Web-Verkauf: Ultra schliesst Plus ein (wie has_plus in der Datenbank)
  const ultraMs = ultraUntil ? new Date(ultraUntil).getTime() - now.getTime() : 0;
  if (ultraMs > 0 && (!plusUntil || new Date(plusUntil).getTime() - now.getTime() < ultraMs)) {
    return { active: true, trial: false, daysLeft: Math.ceil(ultraMs / 86_400_000) };
  }
  if (!plusUntil) return { active: false, trial: false, daysLeft: 0 };
  const ms = new Date(plusUntil).getTime() - now.getTime();
  const daysLeft = Math.max(0, Math.ceil(ms / 86_400_000));
  return { active: ms > 0, trial: source === 'trial', daysLeft };
}

export function isPlusError(error: unknown): boolean {
  const e = error as { hint?: string; message?: string } | null;
  return e?.hint === 'plus_required' || /Haushalt Plus/.test(e?.message ?? '');
}
