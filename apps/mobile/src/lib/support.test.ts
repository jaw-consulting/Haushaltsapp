import { describe, expect, it } from 'vitest';

import faqData from '../../e2e/faq.json';
import { distance, FAQ_ROUTES, indexFaq, normalize, parseCommand, searchFaq, templatesFor, type Faq } from './support';

const FAQ: Faq[] = [
  {
    nr: 3,
    section: 'Start',
    question: 'Wie lade ich meinen Partner / meine Familie ein?',
    keywords: 'einladen, partner, familie, link, whatsapp',
    answer: 'Mehr > Mitglieder > Einladen.',
    button: 'Einladen',
  },
  {
    nr: 12,
    section: 'Ämtli',
    question: 'Wie stelle ich ein, wie oft ein Ämtli anfällt?',
    keywords: 'regelmässig, wiederholen, täglich, wöchentlich',
    answer: 'Unter "Wie oft?".',
    button: null,
  },
  {
    nr: 30,
    section: 'Einkauf',
    question: 'Wie funktioniert die Einkaufsliste?',
    keywords: 'einkauf, liste, posten, migros',
    answer: 'Im Tab Einkauf.',
    button: 'Einkauf',
  },
  {
    nr: 40,
    section: 'Wäsche',
    question: 'Wo trage ich Wäsche ein?',
    keywords: 'wäsche, waschen',
    answer: 'Erledigt eintragen.',
    button: 'Erledigt eintragen',
  },
];
const index = indexFaq(FAQ);

describe('Support-Chat (spec 17 V10/V11)', () => {
  it('normalisiert Umlaute und Satzzeichen', () => {
    expect(normalize('Wäsche!')).toBe('wasche');
    expect(normalize('Waesche')).toBe('wasche');
    expect(normalize('Regelmässig?')).toBe('regelmassig');
  });
  it('Levenshtein mit Abbruch', () => {
    expect(distance('einladen', 'einlden')).toBe(1);
    expect(distance('abc', 'xyzxyz', 2)).toBe(3);
  });
  it('findet mit Tippfehlern und ohne Umlaute', () => {
    expect(searchFaq('partner einlden', index)[0].nr).toBe(3);
    expect(searchFaq('waesche', index)[0].nr).toBe(40);
    expect(searchFaq('wie oft wiederholen', index)[0].nr).toBe(12);
    expect(searchFaq('Einkaufslist', index)[0].nr).toBe(30);
  });
  it('findet nichts bei Unsinn', () => {
    expect(searchFaq('blablub quark', index)).toEqual([]);
    expect(searchFaq('wie', index)).toEqual([]);
  });
  it('erkennt #feedback und tutorial', () => {
    expect(parseCommand('#feedback Ich hätte gern einen Kalender')).toEqual({ kind: 'feedback', message: 'Ich hätte gern einen Kalender' });
    expect(parseCommand('#Feedback: super App')).toEqual({ kind: 'feedback', message: 'super App' });
    expect(parseCommand('#feedback')).toEqual({ kind: 'feedback', message: '' });
    expect(parseCommand(' Tutorial ')).toEqual({ kind: 'tutorial' });
    expect(parseCommand('tutorial bitte erklären')).toEqual({ kind: 'question', text: 'tutorial bitte erklären' });
  });
  it('hat für jeden Knopf ein Ziel', () => {
    for (const b of ['Einladen', 'Neues Ämtli', 'Tutorial starten', 'Kindermodus']) expect(FAQ_ROUTES[b]).toBeTruthy();
  });
  it('jeder Knopf in der FAQ (alle Sprachen) hat ein Ziel', () => {
    for (const f of faqData as (Faq & { lang: string })[]) if (f.button) expect(FAQ_ROUTES[f.button], f.button).toBeTruthy();
  });
  it('findet in der echten FAQ "Wäsche" (Frage 74/75)', () => {
    const de = indexFaq((faqData as (Faq & { lang: string })[]).filter((f) => f.lang === 'de'));
    expect(searchFaq('Wäsche', de).map((f) => f.nr)).toContain(74);
    const en = indexFaq((faqData as (Faq & { lang: string })[]).filter((f) => f.lang === 'en'));
    expect(searchFaq('laundry', en).map((f) => f.nr)).toContain(74);
  });
  it('bietet passende Vorlagen an', () => {
    const titles = templatesFor('Wäsche').map((t) => t.title);
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.every((t) => /wäsche/i.test(t))).toBe(true);
    expect(templatesFor('Wie lade ich jemanden ein?')).toEqual([]);
    expect(templatesFor('Ämtli anlegen')).toEqual([]);
  });
});
