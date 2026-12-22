import { describe, expect, it } from 'vitest';

import { budgetState, fileExtension, formatMoney, parseMoney } from './projects';

describe('Geld', () => {
  it('formatiert Schweizer Beträge', () => {
    expect(formatMoney(1500)).toBe('CHF 1’500');
    expect(formatMoney(1234567.5)).toBe('CHF 1’234’567.50');
    expect(formatMoney(49.9)).toBe('CHF 49.90');
    expect(formatMoney(0)).toBe('CHF 0');
  });
  it('liest Eingaben', () => {
    expect(parseMoney("1'234.50")).toBe(1234.5);
    expect(parseMoney('1234,5')).toBe(1234.5);
    expect(parseMoney('CHF 49.90')).toBe(49.9);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
  });
  it('bewertet das Budget', () => {
    expect(budgetState(100, null).level).toBe('none');
    expect(budgetState(500, 1000).level).toBe('ok');
    expect(budgetState(800, 1000).level).toBe('warn');
    expect(budgetState(1001, 1000).level).toBe('over');
  });
  it('findet Dateiendungen', () => {
    expect(fileExtension('Rechnung.PDF', 'application/pdf')).toBe('pdf');
    expect(fileExtension('IMG_1', 'image/jpeg')).toBe('jpg');
  });
});

describe('Schweizer Beträge', () => {
  it('versteht 20.– und 20.- als ganze Franken', () => {
    expect(parseMoney('20.–')).toBe(20);
    expect(parseMoney('20.-')).toBe(20);
    expect(parseMoney("1'500.50")).toBe(1500.5);
  });
});
