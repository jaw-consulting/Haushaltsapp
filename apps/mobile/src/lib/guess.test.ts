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

describe('Starterpaket (spec 17 V6)', () => {
  it('wählt etwa 12 typische Ämtli vor', () => {
    const s = starterIds(setupTemplates({ home: 'apartment', dishwasher: true }));
    expect(s.size).toBe(12);
    expect(s.has('bad-wc-putzen')).toBe(true);
    expect(s.has('abwaschen-von-hand')).toBe(false);
  });
  it('nimmt Passendes aus den Antworten dazu', () => {
    const s = starterIds(setupTemplates({ home: 'house', kids: ['school'], dog: true, garden: true, dishwasher: false }));
    expect(s.size).toBeLessThanOrEqual(13);
    expect(s.has('kinder-ins-bett-bringen')).toBe(true);
    expect(s.has('abwaschen-von-hand')).toBe(true);
  });
});
