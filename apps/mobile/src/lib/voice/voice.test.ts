import { describe, expect, it } from 'vitest';

import { calendar, parseJson, parseRequest, SCHEMA } from '../../../netlify/voice-ai';
import { joinSpeech, speechTries } from '../speech-text';
import { cleanResult, needsConfirm, validDate } from './clean';
import { splitSentences, understandLocal } from './local';
import { findBest } from './match';
import { CASH_CATEGORIES } from '../kasse';
import { CATEGORIES } from '../tasks';
import { CASH_KEYS, CATEGORY_KEYS, type VoiceContext } from './types';

const ctx: VoiceContext = {
  today: '2026-12-23', // Mittwoch
  lang: 'de',
  me: 'm1',
  members: [
    { key: 'm1', name: 'Anna', child: false },
    { key: 'm2', name: 'Ben', child: false },
    { key: 'm3', name: 'Lia', child: true },
  ],
  tasks: [
    { key: 't1', title: 'Bad putzen', due: '2026-12-23', who: ['m1'], repeat: '' },
    { key: 't2', title: 'Fenster putzen', due: null, who: [], repeat: '' },
    { key: 't3', title: 'Abfall rausbringen', due: '2026-12-23', who: ['m2'], repeat: '' },
    { key: 't4', title: 'Geschirrspüler ausräumen', due: '2026-12-23', who: ['m1'], repeat: '' },
  ],
  shopping: [
    { key: 's1', title: 'Milch' },
    { key: 's2', title: 'Brot' },
  ],
  todo: true,
  finances: true,
};
const L = (s: string, c = ctx) => understandLocal(s, c);

describe('eingebaute Erkennung', () => {
  it('neues Ämtli mit Person, Häufigkeit und Tag', () => {
    expect(L('Neues Ämtli Rasen mähen jeden Samstag für Ben').actions).toEqual([
      expect.objectContaining({ type: 'create_task', title: 'Rasen mähen', who: ['m2'], due: '2026-12-26', repeat: { unit: 'week', every: 1, weekdays: [6] }, category: 'garden' }),
    ]);
    expect(L('Erstelle ein neues Ämtli Keller aufräumen morgen').actions[0]).toMatchObject({ title: 'Keller aufräumen', who: [], due: '2026-12-24', repeat: { unit: 'none' } });
    expect(L('Ich muss die Steuererklärung machen').actions[0]).toMatchObject({ type: 'create_task', who: ['m1'] });
  });
  it('mehrere Sätze', () => {
    expect(splitSentences('Bad putzen am 24.12. und dann Milch auf die Einkaufsliste. Fertig')).toHaveLength(3);
    expect(L('Bitte Velo flicken morgen und dann Milch, Eier und Käse auf die Einkaufsliste').actions).toEqual([
      expect.objectContaining({ type: 'create_task', title: 'Velo flicken' }),
      { type: 'add_shopping', items: ['Milch', 'Eier', 'Käse'] },
    ]);
  });
  it('Einkauf', () => {
    expect(L('Setz Butter und Mehl auf die Einkaufsliste').actions).toEqual([{ type: 'add_shopping', items: ['Butter', 'Mehl'] }]);
    expect(L('Wir brauchen noch Zahnpasta').actions).toEqual([{ type: 'add_shopping', items: ['Zahnpasta'] }]);
    expect(L('Ich habe Milch und Brot gekauft').actions).toEqual([{ type: 'check_shopping', items: ['s1', 's2'] }]);
    expect(L('add milk and bread to the shopping list').actions).toEqual([{ type: 'add_shopping', items: ['milk', 'bread'] }]);
  });
  it('erledigt: abhaken, sonst eintragen', () => {
    expect(L('Ich habe das Bad geputzt').actions).toEqual([{ type: 'complete_task', task: 't1', who: null }]);
    expect(L('Abfall ist erledigt').actions).toEqual([{ type: 'complete_task', task: 't3', who: null }]);
    expect(L('Ich habe die Garage gemacht').actions[0]).toMatchObject({ type: 'log_done', title: 'Garage' });
  });
  it('fragt nach, wenn zwei gleich gut passen', () => {
    const r = L('Lösche putzen');
    expect(r.actions).toEqual([]);
    expect(r.question).toContain('«Bad putzen»');
  });
  it('verschieben, löschen, öffnen, Ausgabe, To-do', () => {
    expect(L('Verschiebe Bad putzen auf Freitag').actions[0]).toMatchObject({ type: 'update_task', task: 't1', due: '2026-12-25', who: null });
    expect(L('Lösche das Ämtli Geschirrspüler').actions).toEqual([{ type: 'delete_task', task: 't4' }]);
    expect(L('Zeig mir die Finanzen').actions).toEqual([{ type: 'open', screen: 'finances' }]);
    expect(L('Ich habe 45.50 Franken bei der Migros ausgegeben').actions[0]).toMatchObject({ type: 'expense', amount: 45.5, category: 'groceries' });
    expect(L('To-do Zahnarzt anrufen').actions).toEqual([{ type: 'add_todo', titles: ['Zahnarzt anrufen'] }]);
    expect(L('To-do Geschenk für Ben', { ...ctx, todo: false }).actions).toEqual([]);
  });
  it('Fragen und Unsinn legen kein Ämtli an', () => {
    expect(L('Was muss ich heute machen?').actions).toEqual([]);
    expect(L('Was muss ich heute machen').say).toContain('KI');
    expect(L('äh').say || L('äh').actions).toBeTruthy();
  });
});

describe('findBest', () => {
  it('Wortstamm und unbekannt', () => {
    expect(findBest('Fenster geputzt', ctx.tasks).hit?.key).toBe('t2');
    expect(findBest('Rasen', ctx.tasks)).toEqual({ hit: null, many: [] });
  });
});

describe('Prüfung der KI-Antwort', () => {
  it('verwirft erfundene Schlüssel, falsche Daten und Unbekanntes', () => {
    const r = cleanResult(
      {
        actions: [
          { type: 'complete_task', task: 't99', who: null },
          { type: 'complete_task', task: 't1', who: 'm9' },
          { type: 'update_task', task: 't1', title: '', who: ['m9'], in_turn: false, due: null, repeat: null, priority: null },
          { type: 'create_task', title: ' keller  aufräumen ', who: ['m2', 'm9'], in_turn: false, repeat: { unit: 'week', every: 0, weekdays: [6, 9, 6] }, due: '2026-02-31', priority: 5, category: 'x', effort: 'x' },
          { type: 'drop_table' },
          { type: 'check_shopping', items: ['s1', 's7'] },
          { type: 'open', screen: 'admin' },
        ],
        say: 4,
        question: '',
      },
      ctx,
    );
    expect(r.actions).toEqual([
      { type: 'complete_task', task: 't1', who: null },
      { type: 'create_task', title: 'Keller aufräumen', who: ['m2'], in_turn: false, repeat: { unit: 'week', every: 1, weekdays: [6] }, due: '2026-12-23', priority: null, category: 'other', effort: 's' },
      { type: 'check_shopping', items: ['s1'] },
    ]);
    expect(r.say).toBe('');
    expect(cleanResult(null, ctx)).toEqual({ actions: [], say: '', question: '' });
  });
  it('ohne To-do und Finanzen keine solchen Aktionen', () => {
    const raw = { actions: [{ type: 'add_todo', titles: ['x'] }, { type: 'expense', title: 'x', amount: 5, category: 'other' }, { type: 'open', screen: 'todo' }] };
    expect(cleanResult(raw, { ...ctx, todo: false, finances: false }).actions).toEqual([]);
  });
  it('Löschen und viele Änderungen brauchen ein Ja', () => {
    expect(needsConfirm([{ type: 'delete_task', task: 't1' }])).toBe(true);
    expect(needsConfirm([{ type: 'complete_task', task: 't1', who: null }])).toBe(false);
    expect(needsConfirm(['t1', 't2', 't3', 't4'].map((task) => ({ type: 'complete_task', task, who: null })))).toBe(true);
  });
  it('Datum', () => {
    expect(validDate('2028-02-29')).toBe('2028-02-29');
    expect(validDate('2027-02-29')).toBeNull();
  });
});

describe('Anfrage an die KI', () => {
  it('Kalender nennt Wochentage richtig', () => {
    expect(calendar('2026-12-23')).toMatch(/^Mittwoch 2026-12-23 \(heute\), Donnerstag 2026-12-24 \(morgen\)/);
  });
  it('begrenzt die Eingabe', () => {
    const household = '00000000-0000-0000-0000-000000000001';
    expect(parseRequest({ text: 'x', context: ctx })).toBeNull();
    expect(parseRequest({ text: '', household, context: ctx })).toBeNull();
    const big = parseRequest({ text: 'a'.repeat(5000), household, context: { ...ctx, tasks: Array(900).fill(ctx.tasks[0]) } });
    expect(big?.text).toHaveLength(800);
    expect(big?.context.tasks).toHaveLength(150);
  });
  it('Schema: jedes Objekt streng, jedes Feld Pflicht', () => {
    const walk = (n: unknown): void => {
      if (!n || typeof n !== 'object') return;
      const o = n as Record<string, unknown>;
      if (o.type === 'object') {
        expect(o.additionalProperties).toBe(false);
        expect(o.required).toEqual(Object.keys(o.properties as object));
      }
      Object.values(o).forEach(walk);
    };
    walk(SCHEMA);
  });
});

describe('Spracherkennung zusammensetzen', () => {
  it('Android-Wiederholungen und normale Teile', () => {
    expect(joinSpeech(['Bad', 'Bad putzen', 'Bad putzen am Montag'])).toBe('Bad putzen am Montag');
    expect(joinSpeech(['Bad putzen', ' und Milch kaufen'])).toBe('Bad putzen und Milch kaufen');
    expect(joinSpeech(['Milch', '', 'milch und Brot'])).toBe('milch und Brot');
  });
});

it('Schlüssel der Kategorien stimmen mit der App überein', () => {
  expect([...CATEGORY_KEYS].sort()).toEqual(CATEGORIES.map((c) => c.key).sort());
  expect([...CASH_KEYS].sort()).toEqual(CASH_CATEGORIES.map((c) => c.key).sort());
});

it('legt ohne KI keine langen Erzählungen als Ämtli an', () => {
  const r = understandLocal('gestern war Besuch da und jetzt sieht die ganze Wohnung furchtbar aus', ctx);
  expect(r.actions).toEqual([]);
  expect(r.say).toContain('kurzen Sätzen');
});

it('liest JSON auch aus einer freien Antwort', () => {
  const json = '{"actions":[{"type":"add_shopping","items":["Brot"]}],"say":"","question":""}';
  for (const text of [json, '```json\n' + json + '\n```']) expect(cleanResult(parseJson(text), ctx).actions).toEqual([{ type: 'add_shopping', items: ['Brot'] }]);
  expect(() => parseJson('Das kann ich nicht.')).toThrow();
});

it('versucht auf Android andere Dienste und Regionen, bevor es aufgibt', () => {
  const google = 'com.google.android.googlequicksearchbox';
  expect(speechTries('de-CH', [], '')).toEqual([{ lang: 'de-CH' }, { lang: 'de-DE' }]);
  expect(speechTries('de-CH', [google, 'com.samsung.x'], 'com.samsung.x')).toEqual([
    { lang: 'de-CH' },
    { lang: 'de-CH', service: google },
    { lang: 'de-DE' },
    { lang: 'de-DE', service: google },
  ]);
  expect(speechTries('de-CH', [google], google)).toHaveLength(2);
});
