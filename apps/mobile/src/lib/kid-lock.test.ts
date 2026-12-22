import { describe, expect, it } from 'vitest';
import { isKidPath, markParentOk, parentOk } from './kid-lock';

describe('Kinder-Modus-Sperre (Auftrag 23, K2)', () => {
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
