import { CATEGORIES, type Category, type Effort, type RepeatUnit } from './tasks';

export type HouseholdType = 'single' | 'couple' | 'family' | 'shared';

export const HOUSEHOLD_TYPES: { key: HouseholdType; label: string }[] = [
  { key: 'single', label: 'Single' },
  { key: 'couple', label: 'Paar' },
  { key: 'family', label: 'Familie' },
  { key: 'shared', label: 'WG' },
];

export type Template = {
  id: string;
  title: string;
  category: Category;
  effort: Effort;
  repeat_unit: RepeatUnit;
  repeat_every: number;
  /** Für welche Haushaltstypen vorgeschlagen; vorausgewählt, wenn in `preselect` */
  for: HouseholdType[];
  preselect: HouseholdType[];
  /** Nur zeigen, wenn die Einrichtungsfrage mit Ja beantwortet ist */
  extra?: Extra;
};

const ALL: HouseholdType[] = ['single', 'couple', 'family', 'shared'];
const MULTI: HouseholdType[] = ['couple', 'family', 'shared'];

/** Fragen bei der Einrichtung, die Kategorien einblenden (Liste kurz halten). */
export type Extra = 'wood' | 'garden' | 'pets';
export const EXTRAS: { key: Extra; question: string; category: Category }[] = [
  { key: 'wood', question: 'Habt ihr eine Holzheizung oder ein Cheminée?', category: 'heating' },
  { key: 'garden', question: 'Habt ihr einen Garten oder Balkon?', category: 'garden' },
  { key: 'pets', question: 'Habt ihr Haustiere?', category: 'pets' },
];

const FAM: HouseholdType[] = ['family'];

export const TEMPLATES: Template[] = [
  // Küche
  { id: 'dishes', title: 'Geschirrspüler ausräumen', category: 'kitchen', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: MULTI },
  { id: 'kitchen', title: 'Küche aufräumen und abwischen', category: 'kitchen', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'kitchen_deep', title: 'Küche putzen und entfetten', category: 'kitchen', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'fridge', title: 'Kühlschrank ausmisten', category: 'kitchen', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: MULTI },
  { id: 'oven', title: 'Herd und Backofen reinigen', category: 'kitchen', effort: 'm', repeat_unit: 'month', repeat_every: 1, for: ALL, preselect: [] },
  // Putzen
  { id: 'vacuum', title: 'Staubsaugen', category: 'cleaning', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'mop', title: 'Böden feucht aufnehmen', category: 'cleaning', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'bathroom', title: 'Bad putzen', category: 'cleaning', effort: 'l', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'toilet', title: 'WC putzen', category: 'cleaning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: MULTI, preselect: ['family', 'shared'] },
  { id: 'dust', title: 'Staub wischen', category: 'cleaning', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: [] },
  { id: 'windows', title: 'Fenster putzen', category: 'cleaning', effort: 'l', repeat_unit: 'month', repeat_every: 3, for: ALL, preselect: [] },
  // Aufräumen
  { id: 'kidsroom', title: 'Kinderzimmer aufräumen', category: 'tidying', effort: 's', repeat_unit: 'week', repeat_every: 1, for: FAM, preselect: FAM },
  { id: 'toys', title: 'Spielsachen im Haus wegräumen', category: 'tidying', effort: 's', repeat_unit: 'day', repeat_every: 1, for: FAM, preselect: FAM },
  { id: 'clothes', title: 'Herumliegende Kleider versorgen', category: 'tidying', effort: 's', repeat_unit: 'day', repeat_every: 1, for: MULTI, preselect: FAM },
  { id: 'living', title: 'Wohnzimmer aufräumen', category: 'tidying', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: [] },
  { id: 'entrance', title: 'Eingang und Schuhe ordnen', category: 'tidying', effort: 's', repeat_unit: 'week', repeat_every: 1, for: MULTI, preselect: [] },
  // Wäsche
  { id: 'laundry', title: 'Wäsche waschen und aufhängen', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'fold', title: 'Wäsche zusammenlegen und versorgen', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: MULTI, preselect: ['couple', 'family'] },
  { id: 'beds', title: 'Bettwäsche wechseln', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  // Einkauf & Vorrat
  { id: 'groceries', title: 'Wocheneinkauf', category: 'shopping', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'supplies', title: 'Putzmittel und WC-Papier nachkaufen', category: 'shopping', effort: 's', repeat_unit: 'month', repeat_every: 1, for: ALL, preselect: ['shared'] },
  // Abfall & Recycling
  { id: 'trash', title: 'Abfall rausbringen', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'recycling', title: 'Altpapier und Karton bündeln', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'glass', title: 'Glas, PET und Alu entsorgen', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  // Heizen (nur mit Holzheizung)
  { id: 'wood_fire', title: 'Holz heizen', category: 'heating', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: ALL, extra: 'wood' },
  { id: 'wood_carry', title: 'Holz ins Haus tragen', category: 'heating', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL, extra: 'wood' },
  { id: 'ash', title: 'Asche leeren', category: 'heating', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL, extra: 'wood' },
  // Garten & Aussen
  { id: 'lawn', title: 'Rasen mähen', category: 'garden', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL, extra: 'garden' },
  { id: 'weeds', title: 'Jäten und Beete pflegen', category: 'garden', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: [], extra: 'garden' },
  { id: 'balcony', title: 'Balkon oder Sitzplatz wischen', category: 'garden', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL, extra: 'garden' },
  // Pflanzen, Haustiere, Planung
  { id: 'plants', title: 'Pflanzen giessen', category: 'plants', effort: 's', repeat_unit: 'day', repeat_every: 3, for: ALL, preselect: [] },
  { id: 'pets', title: 'Haustier füttern', category: 'pets', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: ALL, extra: 'pets' },
  { id: 'litter', title: 'Katzenklo oder Käfig reinigen', category: 'pets', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: [], extra: 'pets' },
  { id: 'mealplan', title: 'Menüplan für die Woche', category: 'planning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ['couple', 'family'], preselect: FAM },
  { id: 'bills', title: 'Rechnungen bezahlen', category: 'planning', effort: 's', repeat_unit: 'month', repeat_every: 1, for: ALL, preselect: ['single', 'couple', 'family'] },
  { id: 'school', title: 'Schulsachen und Termine der Kinder prüfen', category: 'planning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: FAM, preselect: FAM },
];

export function templatesFor(type: HouseholdType, extras: Extra[] = []): { template: Template; selected: boolean }[] {
  return TEMPLATES.filter((t) => t.for.includes(type) && (!t.extra || extras.includes(t.extra))).map((t) => ({
    template: t,
    selected: t.preselect.includes(type),
  }));
}

/** Vorlagen nach Kategorie gruppiert, in der Reihenfolge von CATEGORIES. */
export function groupByCategory<T extends { template: Template }>(list: T[]): { category: Category; label: string; items: T[] }[] {
  return CATEGORIES.map((c) => ({ category: c.key, label: c.label, items: list.filter((x) => x.template.category === c.key) })).filter((g) => g.items.length > 0);
}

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
  raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f).forEach(({ i }) => {
    if (rest > 0) {
      out[i] += 1;
      rest -= 1;
    }
  });
  return out;
}

export type AssignChoice = { kind: 'person'; memberId: string } | { kind: 'rotate' } | { kind: 'open' };

/**
 * Baut die Zeilen für die Tabelle `tasks`. Erste Fälligkeit: tägliche heute, andere über die
 * ersten Tage verteilt, damit nicht alles am gleichen Tag kommt.
 */
export function buildTaskRows(
  householdId: string,
  picks: { template: Template; assign: AssignChoice }[],
  rotationIds: string[],
  today: string,
) {
  return picks.map(({ template: t, assign }, i) => {
    const offset = t.repeat_unit === 'day' ? 0 : i % 7;
    const [y, m, d] = today.split('-').map(Number);
    const due = new Date(y, m - 1, d + offset);
    const dueIso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
    const base = {
      household_id: householdId,
      title: t.title,
      category: t.category,
      effort: t.effort,
      repeat_unit: t.repeat_unit,
      repeat_every: t.repeat_every,
      due_on: dueIso,
    };
    if (assign.kind === 'person') return { ...base, assignment: 'person' as const, assignee_id: assign.memberId, rotation_ids: [] };
    if (assign.kind === 'rotate' && rotationIds.length > 0) {
      // Startperson pro Ämtli versetzen, damit nicht alle bei derselben Person beginnen
      const shift = i % rotationIds.length;
      return { ...base, assignment: 'rotate' as const, rotation_ids: [...rotationIds.slice(shift), ...rotationIds.slice(0, shift)] };
    }
    return { ...base, assignment: 'open' as const, rotation_ids: [] };
  });
}
