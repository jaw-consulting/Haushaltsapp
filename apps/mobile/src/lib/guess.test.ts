import { describe, expect, it } from 'vitest';

import { guessCategory } from './guess';

import { setupTemplates, starterIds } from './library';

describe('guessCategory', () => {
  it('schlägt aus dem Namen vor', () => {
    expect(guessCategory('Bad putzen')).toBe('cleaning');
    expect(guessCategory('Karton entsorgen')).toBe('waste');
    expect(guessCategory('Wäsche aufhängen')).toBe('laundry');
    expect(guessCategory('Reifen wechseln')).toBe('vehicle');
  });
  it('gibt nichts vor, wenn unklar', () => {
    expect(guessCategory('xy')).toBeNull();
    expect(guessCategory('Blablub')).toBeNull();
  });
});

describe('Starterpaket (spec 17 V6, Nutzertest H2)', () => {
  it('wählt etwa 12 typische Ämtli vor', () => {
    const s = starterIds(setupTemplates({ home: 'apartment', dishwasher: true }), 'couple');
    expect(s.size).toBe(12);
    expect(s.has('bad-wc-putzen')).toBe(true);
    expect(s.has('abwaschen-von-hand')).toBe(false);
  });
  it('Familie mit Katze und Kindern: Kehricht, Wäsche und Katzenklo sind dabei, «Tier füttern» nicht', () => {
    const s = starterIds(setupTemplates({ home: 'apartment', kids: ['school', 'toddler'], cat: true, bike: true, dishwasher: true }), 'family');
    for (const id of ['kehrichtsack-rausstellen-abfuhrtag', 'waesche-waschen', 'katzenklo-reinigen', 'wocheneinkauf', 'bad-wc-putzen'])
      expect(s.has(id), id).toBe(true);
    expect(s.has('tier-fuettern')).toBe(false);
    expect(s.size).toBeLessThanOrEqual(13);
  });
  it('nimmt Passendes aus den Antworten dazu', () => {
    const s = starterIds(setupTemplates({ home: 'house', kids: ['school'], dog: true, garden: true, dishwasher: false }), 'family');
    expect(s.has('kinder-ins-bett-bringen')).toBe(true);
    expect(s.has('abwaschen-von-hand')).toBe(true);
    expect(s.has('kehrichtsack-rausstellen-abfuhrtag')).toBe(true);
  });
  it('WG: kein gemeinsames Kochen und keine Bettwäsche', () => {
    const s = starterIds(setupTemplates({ home: 'apartment', dishwasher: true }), 'shared');
    expect(s.has('kochen-abendessen')).toBe(false);
    expect(s.has('bettwaesche-wechseln')).toBe(false);
    expect(s.has('glas-pet-alu-zur-sammelstelle')).toBe(true);
  });
  it('WG-Paket: gemeinsame Vorräte statt eigener Wäsche und Einkauf (R2 E7)', () => {
    const s = starterIds(setupTemplates({ home: 'apartment', dishwasher: true }), 'shared');
    expect(s.has('waesche-waschen')).toBe(false);
    expect(s.has('wocheneinkauf')).toBe(false);
    expect(s.has('gemeinsame-vorraete-auffuellen')).toBe(true);
    expect(s.has('treppenhaus-putzen')).toBe(true);
  });
});
