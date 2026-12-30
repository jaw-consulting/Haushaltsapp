import { describe, expect, it } from 'vitest';

import { allIngredients, mealSuggestions, parseIngredients, planDays, type Meal } from './meals';

const m = (day: string, title: string, ingredients: string[]): Meal => ({ id: day + title, household_id: 'h', day, title, ingredients });

describe('Menüplan', () => {
  it('sieben Tage ab Start', () => {
    expect(planDays('2026-12-30')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']);
  });
  it('Zutaten aus Komma, Zeilen und Aufzählung, ohne Doppelte', () => {
    expect(parseIngredients('Spaghetti, Hackfleisch\n- Tomaten\n• tomaten;  Parmesan ,,')).toEqual(['Spaghetti', 'Hackfleisch', 'Tomaten', 'Parmesan']);
    expect(parseIngredients('')).toEqual([]);
  });
  it('frühere Gerichte als Vorschläge, das letzte zuerst', () => {
    const s = mealSuggestions([
      m('2026-12-01', 'Pizza', ['Teig']),
      m('2026-12-20', 'Spaghetti', ['Spaghetti']),
      m('2026-12-10', 'pizza', ['Teig', 'Mozzarella']),
    ]);
    expect(s.map((x) => x.title)).toEqual(['Spaghetti', 'pizza']);
    expect(s[1].ingredients).toEqual(['Teig', 'Mozzarella']);
  });
  it('alle Zutaten der Woche, jede einmal', () => {
    expect(allIngredients([m('a', 'A', ['Milch', 'Eier']), m('b', 'B', ['milch', 'Mehl'])])).toEqual(['Milch', 'Eier', 'Mehl']);
  });
});
