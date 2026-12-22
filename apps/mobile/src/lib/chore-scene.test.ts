import { describe, expect, it } from 'vitest';

import { SCENE_BOX, sceneFor, sceneKind } from './chore-scene';
import { KID_CHORES } from './kid-chores';

const kind = (title: string) => sceneKind({ title, category: 'other' });

describe('Ämtli-Szenen (spec 25)', () => {
  it('jedes Kinder-Ämtli hat eine eigene Szene, auch auf Französisch und Englisch', () => {
    expect(KID_CHORES.map((c) => sceneKind(c))).toEqual([
      'room', 'teeth', 'clothes', 'table', 'tableClear', 'bed', 'shoes', 'hands', 'school', 'pet', 'plants',
    ]);
    expect([kind('Tischen'), kind('Mettre la table'), kind('Set the table')]).toEqual(['table', 'table', 'table']);
    expect([kind('Débarrasser la table'), kind('Clear the table')]).toEqual(['tableClear', 'tableClear']);
    expect([kind('Ranger ta chambre'), kind('Tidy your room')]).toEqual(['room', 'room']);
    expect([kind('Se brosser les dents'), kind('Brush your teeth')]).toEqual(['teeth', 'teeth']);
  });
  it('ähnliche Titel landen nicht in der falschen Szene', () => {
    expect(kind('Geschirr abtrocknen')).toBe('dishes');
    expect(kind('Etwas ganz anderes')).toBe('other');
  });
  it('alle Gegenstände starten und enden im Bild', () => {
    for (const title of [...KID_CHORES.map((c) => c.title), 'Geschirr abwaschen', 'Boden wischen', 'Abfall rausbringen', 'Etwas']) {
      const { items } = sceneFor({ title, category: 'other' });
      expect(items.length, title).toBeGreaterThanOrEqual(3);
      for (const [x, y] of items.flatMap((i) => [i.from, i.to])) {
        expect(x > 0 && x < SCENE_BOX.w && y > 0 && y < SCENE_BOX.h, title).toBe(true);
      }
    }
  });
});
