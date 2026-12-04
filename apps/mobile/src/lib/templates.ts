import type { Category, Effort, RepeatUnit } from './tasks';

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
};

const ALL: HouseholdType[] = ['single', 'couple', 'family', 'shared'];
const MULTI: HouseholdType[] = ['couple', 'family', 'shared'];

export const TEMPLATES: Template[] = [
  { id: 'dishes', title: 'Geschirrspüler ausräumen', category: 'kitchen', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: MULTI },
  { id: 'kitchen', title: 'Küche aufräumen und abwischen', category: 'kitchen', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'trash', title: 'Abfall rausbringen', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'recycling', title: 'Altpapier und Karton bündeln', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'glass', title: 'Glas, PET und Alu entsorgen', category: 'waste', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'laundry', title: 'Wäsche waschen und aufhängen', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'fold', title: 'Wäsche zusammenlegen und versorgen', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: MULTI, preselect: ['couple', 'family'] },
  { id: 'beds', title: 'Bettwäsche wechseln', category: 'laundry', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'vacuum', title: 'Staubsaugen', category: 'cleaning', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'mop', title: 'Böden feucht aufnehmen', category: 'cleaning', effort: 'm', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ALL },
  { id: 'bathroom', title: 'Bad putzen', category: 'cleaning', effort: 'l', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'toilet', title: 'WC putzen', category: 'cleaning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: MULTI, preselect: ['family', 'shared'] },
  { id: 'dust', title: 'Staub wischen', category: 'cleaning', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: [] },
  { id: 'fridge', title: 'Kühlschrank ausmisten', category: 'kitchen', effort: 's', repeat_unit: 'week', repeat_every: 2, for: ALL, preselect: ['couple', 'family', 'shared'] },
  { id: 'groceries', title: 'Wocheneinkauf', category: 'shopping', effort: 'm', repeat_unit: 'week', repeat_every: 1, for: ALL, preselect: ALL },
  { id: 'mealplan', title: 'Menüplan für die Woche', category: 'planning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ['couple', 'family'], preselect: ['family'] },
  { id: 'plants', title: 'Pflanzen giessen', category: 'plants', effort: 's', repeat_unit: 'day', repeat_every: 3, for: ALL, preselect: [] },
  { id: 'bills', title: 'Rechnungen bezahlen', category: 'planning', effort: 's', repeat_unit: 'month', repeat_every: 1, for: ALL, preselect: ['single', 'couple', 'family'] },
  { id: 'school', title: 'Schulsachen und Termine der Kinder prüfen', category: 'planning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ['family'], preselect: ['family'] },
  { id: 'kidsroom', title: 'Kinderzimmer aufräumen', category: 'cleaning', effort: 's', repeat_unit: 'week', repeat_every: 1, for: ['family'], preselect: ['family'] },
  { id: 'windows', title: 'Fenster putzen', category: 'cleaning', effort: 'l', repeat_unit: 'month', repeat_every: 3, for: ALL, preselect: [] },
  { id: 'pets', title: 'Haustier füttern', category: 'pets', effort: 's', repeat_unit: 'day', repeat_every: 1, for: ALL, preselect: [] },
  { id: 'supplies', title: 'Putzmittel und WC-Papier nachkaufen', category: 'shopping', effort: 's', repeat_unit: 'month', repeat_every: 1, for: ['shared'], preselect: ['shared'] },
];

export function templatesFor(type: HouseholdType): { template: Template; selected: boolean }[] {
  return TEMPLATES.filter((t) => t.for.includes(type)).map((t) => ({ template: t, selected: t.preselect.includes(type) }));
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
