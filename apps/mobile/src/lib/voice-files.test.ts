// @ts-expect-error Node gibt es nur im Test, nicht in der App
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { KID_CHORES } from './kid-chores';
import { WEARS } from './pets';
import { fixedRiddles } from './riddles';

// Metro löst die Tonaufnahmen auf, Node kann das nicht: darum die Datei als Text lesen
const src = readFileSync(new URL('./voice-files.ts', import.meta.url), 'utf8');
const files = new Map([...src.matchAll(/^ {2}("(?:[^"\\]|\\.)*"): require\('\.\.\/\.\.\/(.+)'\),$/gm)].map((m) => [JSON.parse(m[1]) as string, m[2]]));

describe('Vorlesestimme', () => {
  it('jede Aufnahme gibt es wirklich', () => {
    expect(files.size).toBeGreaterThan(100);
    for (const f of files.values()) expect(existsSync(new URL(`../../${f}`, import.meta.url)), f).toBe(true);
  });
  it('alle Rätsel bis 8 Jahre und alle Sätze in de, fr und en', () => {
    const lines = [...fixedRiddles('3-5'), ...fixedRiddles('6-8')].map((r) => r.q);
    lines.push(...KID_CHORES.map((c) => c.title));
    lines.push('Wie viele sind es?', 'Was kommt als Nächstes?', 'Hilf mir! Tippe alles an.', 'So geht’s! Jetzt du in echt.', 'Fast! Probier es nochmals.', 'Hier kommt ein neues Rätsel.', 'Geschafft! Zeig es deinen Eltern.');
    for (const l of lines) for (const t of [l, fr[l], en[l]]) expect(files.has(t), `${l} -> ${t}`).toBe(true);
    const wear = 'Neu für dein Tier: {0}!';
    for (const w of WEARS)
      for (const t of [wear.replace('{0}', w.name), fr[wear].replace('{0}', fr[w.name]), en[wear].replace('{0}', en[w.name])]) expect(files.has(t), t).toBe(true);
  });
});
