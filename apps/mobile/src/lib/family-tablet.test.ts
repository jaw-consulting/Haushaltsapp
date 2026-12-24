import { beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => mem.set(k, v),
  removeItem: (k: string) => mem.delete(k),
};
import { checkPin, currentPerson, familyMode, forgetLogin, otherLogins, personKey, pinWait, profileOf, resetPin, saveLogin, setCurrentPerson, setFamilyMode, setPin } from './family-tablet';

const login = { access: 'a', refresh: 'r', expiresAt: 1 };

describe('Familientablet (spec 29)', () => {
  beforeEach(() => {
    mem.clear();
    setCurrentPerson(null);
  });
  it('ohne Wahl entscheidet das Gerät, danach gilt die Wahl', () => {
    expect(familyMode()).toBeNull();
    setFamilyMode(true);
    expect(familyMode()).toBe(true);
  });
  it('Ausschalten vergisst Anmeldungen und PINs', () => {
    saveLogin('u1', login);
    setPin('u1', '1234');
    setFamilyMode(false);
    expect(profileOf('u1')).toEqual({});
  });
  it('PIN: fünf falsche Versuche sperren 30 Sekunden, auch für die richtige', () => {
    setPin('u1', '1234');
    for (let i = 0; i < 5; i++) expect(checkPin('u1', '0000', 1000)).toBe(false);
    expect(pinWait('u1', 1000)).toBe(30);
    expect(checkPin('u1', '1234', 1000)).toBe(false);
    expect(checkPin('u1', '1234', 31_001)).toBe(true);
  });
  it('Abmelden behält die PIN, vergisst aber die Anmeldung', () => {
    saveLogin('u1', login);
    saveLogin('u2', login);
    setPin('u1', '1234');
    forgetLogin('u1');
    expect(profileOf('u1').login).toBeUndefined();
    expect(profileOf('u1').pin).toBe('1234');
    expect(otherLogins('u1')).toEqual(['u2']);
    resetPin('u1');
    expect(profileOf('u1').asked).toBe(false);
  });
  it('gesehene Hinweise pro Person', () => {
    setCurrentPerson('m1');
    expect(currentPerson()).toBe('m1');
    expect(personKey('x')).toBe('x:m1');
  });
});
