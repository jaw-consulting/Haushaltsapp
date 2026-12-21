import { describe, expect, it } from 'vitest';

import { chorePicture } from './chore-picture';
import { celebration, nextWear, petOf, PETS, petScale, unlockedWears, WEARS, wornItem } from './pets';

describe('Tierfreund (spec 22)', () => {
  it('neun Tiere, jedes Bild passt in members.avatar', () => {
    expect(PETS).toHaveLength(9);
    for (const p of PETS) expect(petOf(p.emoji)).toBe(p);
    expect(petOf('🚀')).toBeNull();
    expect(petOf(null)).toBeNull();
  });
  it('wächst mit den Sternen und schrumpft nie', () => {
    let last = 0;
    for (let s = 0; s <= 120; s++) {
      expect(petScale(s)).toBeGreaterThanOrEqual(last);
      last = petScale(s);
    }
    expect(petScale(0)).toBeCloseTo(0.74);
    expect(petScale(100)).toBeCloseTo(1);
  });
  it('Kleider: freigeschaltet, nächstes, getragen', () => {
    expect(unlockedWears(4)).toEqual([]);
    expect(unlockedWears(12).map((w) => w.key)).toEqual(['scarf', 'party']);
    expect(nextWear(0)).toMatchObject({ missing: 5, progress: 0 });
    expect(nextWear(8)).toMatchObject({ wear: { key: 'party' }, missing: 4 });
    expect(nextWear(WEARS[WEARS.length - 1].stars)).toBeNull();
    expect(wornItem(0, 'crown')).toBeNull();
    expect(wornItem(12, null)).toBe('party');
    expect(wornItem(12, 'scarf')).toBe('scarf');
    expect(wornItem(12, 'none')).toBeNull();
  });
  it('feiert nur neue Sterne', () => {
    expect(celebration(null, 10)).toBeNull();
    expect(celebration(10, 10)).toBeNull();
    expect(celebration(10, 8)).toBeNull();
    expect(celebration(3, 4)).toEqual({ stars: 1, wear: null });
    expect(celebration(3, 6)).toMatchObject({ stars: 3, wear: { key: 'scarf' } });
  });
});

describe('Bilder für Ämtli', () => {
  it.each([
    ['Tisch decken', 'other', '🍽️'],
    ['Zähne putzen', 'cleaning', '🪥'],
    ['Kinderzimmer aufräumen', 'tidying', '🧸'],
    ['Bettwäsche wechseln', 'laundry', '🛏️'],
    ['Bett machen', 'other', '🛏️'],
    ['Katze füttern', 'pets', '🐈'],
    ['Pflanzen giessen', 'plants', '🪴'],
  ] as const)('%s', (title, category, pic) => expect(chorePicture({ title, category })).toBe(pic));
  it('sonst das Bild der Kategorie', () => expect(chorePicture({ title: 'Xyz', category: 'other' })).toBeTruthy());
});
