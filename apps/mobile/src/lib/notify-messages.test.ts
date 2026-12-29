import { describe, expect, it } from 'vitest';

import {
  dailyMessage,
  remindsAnyOf,
  favorMessage,
  isDue,
  localParts,
  milestoneMessage,
  nudgeMessage,
  timeToMinutes,
  weeklyMessage,
} from '../../../../supabase/functions/notify/messages';

describe('Push-Texte', () => {
  it('Morgen-Push listet Ämtli und Überfälliges', () => {
    expect(dailyMessage([], [])).toBeNull();
    expect(dailyMessage(['Abfall'], [])).toEqual({ title: '1 Ämtli für heute', body: 'Heute: «Abfall».', data: { url: '/' } });
    const m = dailyMessage(['A', 'B', 'C', 'D'], ['X']);
    expect(m?.title).toBe('5 Ämtli für heute');
    expect(m?.body).toBe('Heute: «A», «B», «C» und 1 weitere. Noch offen: «X».');
    expect(dailyMessage(['A', 'B'], [])?.body).toBe('Heute: «A» und «B».');
  });
  it('Anstupsen ist neutral und nennt niemanden', () => {
    const m = nudgeMessage('Bad putzen', 't1');
    expect(m.body).toBe('«Bad putzen» steht noch an.');
    expect(m.data?.url).toBe('/task/t1');
  });
  it('Wochenrückblick alphabetisch, ohne Rangliste, mit Ausgleichstipp', () => {
    const rows = [
      { display_name: 'Ben', done: 4, actual_share: 0.3, expected_share: 0.5 },
      { display_name: 'Anna', done: 10, actual_share: 0.7, expected_share: 0.5 },
      { display_name: 'Lia', done: 2, actual_share: null, expected_share: null },
    ];
    const m = weeklyMessage(rows, true);
    expect(m?.body).toBe(
      '16 Ämtli erledigt. Beitrag: Anna 70 %, Ben 30 %. Seit drei Wochen ist es ungleich verteilt. Vielleicht ein, zwei Ämtli neu verteilen?',
    );
    expect(weeklyMessage([{ display_name: 'A', done: 0, actual_share: null, expected_share: 0.5 }], false)).toBeNull();
  });
  it('Single-Haushalt bekommt keine Fairness-Übersicht (S7)', () => {
    const m = weeklyMessage([{ display_name: 'Sam', done: 5, actual_share: 1, expected_share: 1 }], false);
    expect(m).toEqual({ title: 'Deine Woche', body: '5 Ämtli erledigt. Gut gemacht!', data: { url: '/history' } });
  });
});

describe('Gefallen (spec 26)', () => {
  it('nennt die andere Person und das To-do und öffnet die Liste', () => {
    expect(favorMessage('asked', 'Anna', 'Paket zur Post')).toEqual({
      title: '🙏 Anna bittet dich um einen Gefallen',
      body: '«Paket zur Post»',
      data: { url: '/todo' },
    });
    expect(favorMessage('accepted', 'Ben', 'X').title).toContain('Ben übernimmt');
    expect(favorMessage('declined', 'Ben', 'X').body).toBe('«X» steht wieder auf deiner Liste.');
    expect(favorMessage('done', 'Ben', 'X').title).toContain('Ben hat es erledigt');
  });
});

describe('Sparziel-Feier', () => {
  it('feiert Zwischenstufen und das Ziel', () => {
    expect(milestoneMessage(50, 'Velo', 'g1')).toEqual({
      title: '50 % geschafft! 🎉',
      body: 'Ihr habt 50 % von «Velo» zusammen.',
      data: { url: '/savings/g1' },
    });
    expect(milestoneMessage(100, 'Velo', 'g1').title).toBe('Sparziel erreicht! 🎉');
  });
});

describe('Zeitplan', () => {
  it('rechnet in Zürcher Zeit, auch über die Zeitumstellung', () => {
    expect(localParts(new Date('2026-12-04T06:30:00Z'), 'Europe/Zurich')).toEqual({ date: '2026-12-04', minutes: 7 * 60 + 30, weekday: 5 });
    expect(localParts(new Date('2026-07-04T05:30:00Z'), 'Europe/Zurich').minutes).toBe(7 * 60 + 30);
    expect(localParts(new Date('2026-12-06T18:00:00Z'), 'Europe/Zurich').weekday).toBe(0);
  });
  it('schickt einmal pro Tag ab der eingestellten Zeit', () => {
    const t = timeToMinutes('07:30:00');
    expect(isDue(7 * 60 + 29, t, null, '2026-12-04')).toBe(false);
    expect(isDue(7 * 60 + 30, t, null, '2026-12-04')).toBe(true);
    expect(isDue(7 * 60 + 45, t, '2026-12-04', '2026-12-04')).toBe(false);
    expect(isDue(7 * 60 + 45, t, '2026-12-03', '2026-12-04')).toBe(true);
    expect(isDue(11 * 60, t, null, '2026-12-04')).toBe(false);
  });
});

describe('remindsAnyOf (spec 35)', () => {
  const papi = [{ id: 'p', household_id: 'h', share_weight: 1 }];
  const kid = [{ id: 'j', household_id: 'h', share_weight: 0 }];
  const t = (assignment: string, assignee_id: string | null, rotation_ids: string[]) => ({ household_id: 'h', assignment, assignee_id, rotation_ids });
  it('gemeinsam: nur die gewählten Personen, ohne Liste alle Erwachsenen', () => {
    expect(remindsAnyOf(t('all', null, ['p', 'm']), papi)).toBe(true);
    expect(remindsAnyOf(t('all', null, ['m', 'j']), papi)).toBe(false);
    expect(remindsAnyOf(t('all', null, []), papi)).toBe(true);
    expect(remindsAnyOf(t('all', null, []), kid)).toBe(false);
  });
  it('eine Person und fremde Haushalte', () => {
    expect(remindsAnyOf(t('person', 'p', []), papi)).toBe(true);
    expect(remindsAnyOf(t('person', 'm', []), papi)).toBe(false);
    expect(remindsAnyOf({ ...t('all', null, []), household_id: 'x' }, papi)).toBe(false);
  });
});
