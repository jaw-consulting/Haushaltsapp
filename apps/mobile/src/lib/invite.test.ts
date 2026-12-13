import { describe, expect, it } from 'vitest';
import { daysLeft, invitePath, parseInviteToken } from './invite';

const T = 'a'.repeat(32) + '0123456789abcdef0123456789abcdef';

describe('Einladung', () => {
  it('baut den Pfad', () => expect(invitePath(T)).toBe(`join/${T}`));
  it('liest Token aus App-Link, Web-Link und Rohtext', () => {
    expect(parseInviteToken(`haushaltsapp://join/${T}`)).toBe(T);
    expect(parseInviteToken(`https://example.ch/join/${T}?x=1`)).toBe(T);
    expect(parseInviteToken(`  ${T.toUpperCase()} `)).toBe(T);
  });
  it('lehnt Unsinn ab', () => {
    expect(parseInviteToken('hallo')).toBeNull();
    expect(parseInviteToken(`join/${T}zz`)).toBeNull();
  });
  it('rechnet Resttage', () => {
    const now = new Date('2026-12-04T12:00:00Z');
    expect(daysLeft('2026-12-11T12:00:00Z', now)).toBe(7);
    expect(daysLeft('2026-12-04T13:00:00Z', now)).toBe(1);
    expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0);
  });
});
