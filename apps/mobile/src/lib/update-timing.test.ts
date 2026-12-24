import { describe, expect, it } from 'vitest';

import { AWAY_RELOAD_MS, CHECK_MS, checkDue, mayReload, QUIET_MS } from './update-timing';

describe('Selbst-Aktualisierung (spec 31)', () => {
  const now = 10_000_000;
  it('sucht höchstens stündlich', () => {
    expect(checkDue(now - CHECK_MS + 1, now)).toBe(false);
    expect(checkDue(now - CHECK_MS, now)).toBe(true);
  });
  it('startet nie neu, solange jemand die App benutzt', () => {
    expect(mayReload(now, { askingSince: 0, awaySince: 0 })).toBe(false);
  });
  it('wartet bei «Wer bist du?» eine ruhige Minute', () => {
    expect(mayReload(now, { askingSince: now - QUIET_MS + 1, awaySince: 0 })).toBe(false);
    expect(mayReload(now, { askingSince: now - QUIET_MS, awaySince: 0 })).toBe(true);
  });
  it('nach kurzem Wechsel (Kamera, Bank-App) bleibt alles stehen, nach langem nicht', () => {
    expect(mayReload(now, { askingSince: 0, awaySince: now - 5 * 60_000 })).toBe(false);
    expect(mayReload(now, { askingSince: 0, awaySince: now - AWAY_RELOAD_MS })).toBe(true);
  });
});
