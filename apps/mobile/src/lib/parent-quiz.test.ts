import { describe, expect, it } from 'vitest';

import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { pickQuiz, QUIZ, quizPassed, quizWait, quizWrong } from './parent-quiz';

describe('Eltern-Prüfung mit Fremdwörtern', () => {
  it('vier verschiedene Antworten in allen Sprachen, ohne Rechnen', () => {
    for (const w of QUIZ) {
      expect(w.q).not.toMatch(/\d/);
      for (const dict of [null, fr, en]) {
        const all = [w.right, ...w.wrong].map((x) => (dict ? dict[x] : x));
        expect(all.every(Boolean), w.q).toBe(true);
        expect(new Set(all).size, w.q).toBe(4);
        if (dict) expect(dict[w.q], w.q).toBeTruthy();
      }
    }
  });
  it('nie zweimal dieselbe Frage hintereinander, Antwort an wechselnder Stelle', () => {
    const places = new Set<number>();
    let last: string | null = null;
    for (let i = 0; i < 300; i++) {
      const x = pickQuiz(last);
      expect(x.q).not.toBe(last);
      places.add(x.options.indexOf(x.right));
      last = x.q;
    }
    expect([...places].sort()).toEqual([0, 1, 2, 3]);
  });
  it('Pause wächst mit jeder falschen Antwort und endet bei Erfolg', () => {
    const waits = [0, 1, 2, 3, 4].map(() => {
      quizWrong(1000);
      return quizWait(1000);
    });
    expect(waits).toEqual([10, 20, 40, 60, 60]);
    expect(quizWait(1000 + 60_000)).toBe(0);
    quizPassed();
    expect(quizWait(1000)).toBe(0);
  });
});
