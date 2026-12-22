import { firstDue, type LibraryTemplate } from './library';
import { tr } from '../i18n';

export type HouseholdType = 'single' | 'couple' | 'family' | 'shared';

export const HOUSEHOLD_TYPES: { key: HouseholdType; label: string }[] = [
  { key: 'single', label: tr('Single') },
  { key: 'couple', label: tr('Paar') },
  { key: 'family', label: tr('Familie') },
  { key: 'shared', label: tr('WG') },
];

/** Wer öfter zuhause ist, übernimmt mehr: Vorschlag für den Zielanteil aus Tagen pro Woche tagsüber zuhause. */
export function weightFromDaysHome(days: number): number {
  return Math.min(10, 3 + Math.max(0, Math.min(7, Math.round(days))));
}

/** Gewichte in Prozent (gerundet, Summe 100). */
export function sharePercents(weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (w * 100) / sum);
  const out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => ({ i, f: r - Math.floor(r) }))
    .sort((a, b) => b.f - a.f)
    .forEach(({ i }) => {
      if (rest > 0) {
        out[i] += 1;
        rest -= 1;
      }
    });
  return out;
}

/** spec 17 V4: eine Person, gemeinsam (alle Erwachsenen) oder offen. Abwechselnd gibt es nicht mehr. */
export type AssignChoice = { kind: 'person'; memberId: string } | { kind: 'all' } | { kind: 'open' };

/**
 * Baut die Zeilen für die Tabelle `tasks`. Erste Fälligkeit über den Rhythmus verteilt (firstDue),
 * saisonale Ämtli im nächsten Saisonmonat.
 */
export function buildTaskRows(
  householdId: string,
  picks: { template: LibraryTemplate; assign: AssignChoice }[],
  rotationIds: string[],
  today: string,
  opts: { rotate?: boolean } = {},
) {
  return picks.map(({ template: t, assign }, i) => {
    const base = {
      household_id: householdId,
      title: t.title,
      category: t.category,
      effort: t.effort,
      repeat_unit: t.repeat_unit,
      repeat_every: t.repeat_every,
      repeat_weekdays: t.repeat_unit === 'week' && t.weekdays?.length ? t.weekdays : [],
      season_months: t.season && t.season.length ? t.season : null,
      due_on: firstDue(t, i, today),
    };
    if (assign.kind === 'person') return { ...base, assignment: 'person' as const, assignee_id: assign.memberId, rotation_ids: [] };
    // WG (Nutzertest R2 E3): «Alle» heisst der Reihe nach; wer anfängt, wechselt von Ämtli zu Ämtli
    if (assign.kind === 'all' && rotationIds.length > 1 && opts.rotate)
      return { ...base, assignment: 'rotate' as const, assignee_id: rotationIds[i % rotationIds.length], rotation_ids: rotationIds };
    // leere Liste = alle Erwachsenen, auch später Dazukommende
    if (assign.kind === 'all' && rotationIds.length > 1)
      return { ...base, assignment: 'all' as const, assignee_id: null, rotation_ids: [] };
    return { ...base, assignment: 'open' as const, assignee_id: null, rotation_ids: [] };
  });
}
