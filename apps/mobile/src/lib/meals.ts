import { addDays } from './tasks';
import { shoppingKey } from './shopping';

/** Testkunden Runde 23, Wunsch 1: Menüplan der Woche mit Zutaten für die Einkaufsliste. */
export type Meal = { id: string; household_id: string; day: string; title: string; ingredients: string[] };
export const MEAL_COLUMNS = 'id, household_id, day, title, ingredients';
export const MEAL_TITLE_MAX = 80;
export const MEAL_INGREDIENTS_MAX = 40;

/** Sieben Tage ab dem Starttag */
export function planDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Zutaten aus der Eingabe: Komma oder neue Zeile trennt, doppelte fallen weg, höchstens 40. */
export function parseIngredients(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n;]/)) {
    const t = raw.trim().replace(/^[-•*]\s*/, '').slice(0, 80);
    const k = shoppingKey(t);
    if (!t || !k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= MEAL_INGREDIENTS_MAX) break;
  }
  return out;
}

/** Frühere Gerichte als Vorschläge: jedes nur einmal, das zuletzt geplante zuerst, mit seinen letzten Zutaten. */
export function mealSuggestions(meals: Meal[], max = 8): { title: string; ingredients: string[] }[] {
  const seen = new Set<string>();
  const out: { title: string; ingredients: string[] }[] = [];
  for (const m of [...meals].sort((a, b) => b.day.localeCompare(a.day))) {
    const k = shoppingKey(m.title);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ title: m.title, ingredients: m.ingredients });
    if (out.length >= max) break;
  }
  return out;
}

/** Alle Zutaten der Gerichte, jede nur einmal (Gross/Klein und Satzzeichen egal) */
export function allIngredients(meals: Meal[]): string[] {
  return dedupe(meals.flatMap((m) => m.ingredients));
}

function dedupe(list: string[]): string[] {
  const seen = new Set<string>();
  return list.filter((t) => {
    const k = shoppingKey(t);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function mealsOn(meals: Meal[], day: string): Meal[] {
  return meals.filter((m) => m.day === day);
}
