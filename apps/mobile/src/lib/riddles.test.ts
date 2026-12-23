import { describe, expect, it } from 'vitest';

import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { AGE_BANDS, clearOpenRiddle, fixedRiddles, openRiddle, pickRiddle, triesFor } from './riddles';

/** Zufall mit festem Start, damit Fehler wiederholbar sind. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('Rätsel vor der Belohnung (spec 25)', () => {
  for (const { key } of AGE_BANDS) {
    it(`${key}: immer genau eine richtige Antwort, keine doppelten`, () => {
      const rand = seeded(7);
      for (let i = 0; i < 2000; i++) {
        const r = pickRiddle(key, [], rand);
        expect(r.options.length, r.id).toBeGreaterThanOrEqual(3);
        expect(new Set(r.options).size, `${r.id}: ${r.options}`).toBe(r.options.length);
        expect(r.options.filter((o) => o === r.answer).length, r.id).toBe(1);
        expect(r.options.some((o) => /NaN|undefined|^-|\.\d{3,}/.test(o)), `${r.id}: ${r.options}`).toBe(false);
      }
    });
    it(`${key}: Kennungen sind eindeutig, Kürzliches kommt nicht nochmals`, () => {
      const ids = fixedRiddles(key).map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
      const recent = ids.slice(0, 10);
      const rand = seeded(3);
      for (let i = 0; i < 500; i++) expect(recent).not.toContain(pickRiddle(key, recent, rand).id);
    });
  }
  it('Kleine dürfen zweimal raten, Grosse einmal', () => {
    expect(triesFor('3-5')).toBe(2);
    expect(triesFor('12+')).toBe(1);
  });
});

describe('Rätsel sind vollständig übersetzt', () => {
  it('jeder Text hat Französisch und Englisch, und die Antworten bleiben verschieden', () => {
    for (const { key } of AGE_BANDS)
      for (const x of fixedRiddles(key))
        for (const dict of [fr, en]) {
          expect(dict[x.q], x.q).toBeTruthy();
          const options = [x.right, ...x.wrong].map((o) => dict[o] ?? o);
          expect(new Set(options).size, x.id).toBe(options.length);
        }
  });
  it('R2 E26: offenes Rätsel bleibt bis gelöst', () => {
    const mem = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const a = openRiddle('kid', '6-8');
    expect(openRiddle('kid', '6-8')).toEqual(a);
    clearOpenRiddle('kid');
    expect(mem.has('kid-riddle-open:kid')).toBe(false);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});
