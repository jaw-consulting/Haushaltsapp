import { describe, expect, it } from 'vitest';
import { isKidPath, markParentOk, parentOk, parentQuestion } from './kid-lock';

describe('Kinder-Modus-Sperre (Auftrag 23, K2)', () => {
  it('Rechenaufgabe ist für Kinder zu schwer, aber lösbar', () => {
    for (const r of [0, 0.5, 0.999]) {
      const q = parentQuestion(() => r);
      expect(q.a).toBeGreaterThanOrEqual(6);
      expect(q.b).toBeGreaterThanOrEqual(12);
      expect(q.answer).toBe(q.a * q.b);
      expect(q.answer).toBeGreaterThanOrEqual(72);
    }
  });
  it('nur die Ansicht des gesperrten Kindes ist erlaubt', () => {
    expect(isKidPath('/kids/abc', 'abc')).toBe(true);
    expect(isKidPath('/kids/parents', 'abc')).toBe(false);
    expect(isKidPath('/', 'abc')).toBe(false);
  });
  it('Eltern-Prüfung gilt nur kurz', () => {
    markParentOk(1000);
    expect(parentOk(1000 + 60_000)).toBe(true);
    expect(parentOk(1000 + 3 * 60_000)).toBe(false);
  });
});
