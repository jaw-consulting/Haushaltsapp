import { describe, expect, it } from 'vitest';

import { t } from '../i18n';

import { formatDate, formatDateTime, formatDayLong, formatDayShort } from './format';

describe('Formate de-CH', () => {
  it('TT.MM.JJJJ', () => {
    expect(formatDate('2026-12-07')).toBe('07.12.2026');
    expect(formatDate('2026-12-31T23:30:00Z')).toBe('01.01.2027');
    expect(formatDate(null)).toBe('');
  });
  it('mit Zeit in Zürcher Zeit, 24 Stunden', () => {
    expect(formatDateTime('2026-07-01T16:05:00Z')).toBe('01.07.2026 18:05');
  });
  it('Wochentage', () => {
    expect(formatDayShort('2026-12-07')).toBe('Mo 07.12.2026');
    expect(formatDayLong('2026-12-13')).toBe('Sonntag, 13.12.2026');
  });
  it('Texte mit Platzhaltern und Rückfall auf Deutsch', () => {
    expect(t('tab.tasks')).toBe('Zuhause');
    expect(t('survey.thanks', undefined, 'fr-CH')).toBe('Danke für deine Antwort!');
  });
});
