import { describe, expect, it } from 'vitest';

import { fit, sceneToSvg, wrapScene } from './wrap-image';
import type { Wrapped } from './wrapped';

const w: Wrapped = {
  year: 2026,
  done: 312,
  together: 41,
  people: [{ id: 'anna', count: 200 }, { id: 'lia', count: 112 }],
  topTask: { title: 'Geschirrspüler ausräumen <sofort>', count: 90 },
  topCategory: null,
  busiestWeekday: 6,
  busiestMonth: 3,
  thanks: 55,
  stars: 12,
  topThanker: { id: 'anna', count: 30 },
  streak: 17,
};

describe('Rückblick als Bild', () => {
  const svg = sceneToSvg(wrapScene(w, 'Gemacht mit Diheime 🏡'));
  it('zeigt Zahlen und Lieblings-Ämtli', () => {
    expect(svg).toContain('>2026<');
    expect(svg).toContain('>312<');
    expect(svg).toContain('Dauerbrenner: Geschirrspüler ausräumen…');
    expect(svg).toContain('Stärkster Monat: März');
    expect(svg).toContain('Gemacht mit Diheime');
  });
  it('ohne Personennamen und Beträge', () => {
    expect(svg).not.toMatch(/anna|lia|CHF/i);
  });
  it('mit Haushaltsnamen, Stern in der Einzahl, Kalender ohne Datum', () => {
    const x = sceneToSvg(wrapScene({ ...w, together: 0, streak: 0, stars: 1 }, '', 'Familie Graf'));
    expect(x).toContain('Familie Graf · unser Jahr');
    expect(x).toContain('>Stern für die Kinder<');
    expect(x).toContain('🗓️ Fleissigster Tag');
    expect(x).not.toContain('📅');
  });
  it('höchstens vier Kacheln', () => {
    expect(wrapScene(w, '').filter((s) => s.t === 'rect').length).toBe(1 + 1 + 4);
  });
  it('maskiert Sonderzeichen', () => {
    expect(sceneToSvg(wrapScene({ ...w, topTask: { title: 'A <b> & C', count: 1 } }, ''))).toContain('A &lt;b&gt; &amp; C');
  });
  it('kürzt lange Texte', () => {
    expect(fit('abcdefghij', 5)).toBe('abcd…');
    expect(fit('abc', 5)).toBe('abc');
  });
});
