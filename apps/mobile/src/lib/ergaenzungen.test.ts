import { describe, expect, it } from 'vitest';

import { clock, pickQuickRound } from './quick-round';
import { approxLabel, roomOf, roomStatuses, taskLevel } from './rooms';
import { pointsByWeek, showWeekCard, streak, suggestTarget, weekShareText } from './team';
import type { Effort, RepeatUnit } from './tasks';

const today = '2026-12-09'; // Mittwoch

describe('E-A Räume', () => {
  it('leitet den Raum aus Titel und Bereich ab', () => {
    expect(roomOf({ title: 'Bad putzen', category: 'cleaning' })).toBe('bath');
    expect(roomOf({ title: 'Geschirrspüler ausräumen', category: 'kitchen' })).toBe('kitchen');
    expect(roomOf({ title: 'Spielsachen im Haus wegräumen', category: 'tidying' })).toBe('kids');
    expect(roomOf({ title: 'Asche leeren', category: 'heating' })).toBe('heating');
    expect(roomOf({ title: 'Staubsaugen', category: 'cleaning' })).toBe('whole');
    expect(roomOf({ title: 'Rasen mähen', category: 'garden' })).toBe('outside');
    expect(roomOf({ title: 'Staubsaugen', category: 'cleaning', room: 'living' })).toBe('living');
  });
  it('sagt «ungefähr alle X Tage»', () => {
    expect(approxLabel('week', 2)).toBe('ungefähr alle 14 Tage');
    expect(approxLabel('day', 1)).toBe('täglich');
    expect(approxLabel('none', 1)).toBe('einmalig');
  });
  it('wird nicht gleich rot', () => {
    const w = (due: string) => ({ due_on: due, repeat_unit: 'week' as RepeatUnit, repeat_every: 1 });
    expect(taskLevel(w('2026-12-10'), today)).toBe('fresh');
    expect(taskLevel(w('2026-12-09'), today)).toBe('soon');
    expect(taskLevel(w('2026-12-07'), today)).toBe('soon'); // 2 Tage drüber bei wöchentlich: noch orange
    expect(taskLevel(w('2026-12-06'), today)).toBe('due');
    expect(taskLevel({ due_on: '2026-11-20', repeat_unit: 'month', repeat_every: 3 }, today)).toBe('soon'); // 19 Tage drüber bei 90
  });
  it('Kachel nach dem dringendsten Ämtli, Balken als Anteil', () => {
    const r = roomStatuses(
      [
        { title: 'Bad putzen', category: 'cleaning', due_on: '2026-12-01', repeat_unit: 'week', repeat_every: 1 },
        { title: 'WC putzen', category: 'cleaning', due_on: '2026-12-20', repeat_unit: 'week', repeat_every: 1 },
        { title: 'Kühlschrank', category: 'kitchen', due_on: '2026-12-20', repeat_unit: 'week', repeat_every: 2 },
      ],
      today,
    );
    expect(r.map((x) => [x.key, x.level, x.score, x.open])).toEqual([
      ['kitchen', 'fresh', 1, 0],
      ['bath', 'due', 0.5, 1],
    ]);
  });
});

describe('E-B Team-Ziel', () => {
  const c = (day: string, points: number) => ({ points, completed_at: `${day}T10:00:00` });
  const byWeek = pointsByWeek([c('2026-12-08', 10), c('2026-12-09', 15), c('2026-12-01', 30), c('2026-11-24', 22), c('2026-11-17', 5)]);
  it('summiert pro Woche ab Montag', () => {
    expect(byWeek.get('2026-12-07')).toBe(25);
    expect(byWeek.get('2026-11-30')).toBe(30);
  });
  it('Serie zählt Wochen in Folge', () => {
    expect(streak(byWeek, 20, '2026-12-07')).toBe(3);
    expect(streak(byWeek, 26, '2026-12-07')).toBe(1);
    expect(streak(byWeek, 40, '2026-12-07')).toBe(0);
  });
  it('schlägt ein erreichbares Ziel vor', () => {
    expect(suggestTarget(byWeek, '2026-12-07')).toBe(15);
    expect(suggestTarget(new Map(), '2026-12-07')).toBe(20);
  });
  it('Sonntags-Karte als Text', () => {
    const t = weekShareText(
      { done: 12, points: 25, target: 20, reached: true, thanks: 3, streak: 2, topRooms: ['Küche', 'Bad & WC'], reward: 'Pizza-Abend' },
      'Familie Weber',
    );
    expect(t).toContain('12 Ämtli erledigt (100 % vom gemeinsamen Ziel)');
    expect(t).toContain('Pizza-Abend');
    expect(t).toContain('2 Wochen in Folge');
    expect(t).toContain('3 Dankeschön');
  });
  it('erscheint am Wochenende, montags als Rückblick', () => {
    expect(showWeekCard(new Date(2026, 11, 13))).toBe('this');
    expect(showWeekCard(new Date(2026, 11, 14))).toBe('last');
    expect(showWeekCard(new Date(2026, 11, 9))).toBeNull();
  });
});

describe('E-D Schnell-Runde', () => {
  const t = (id: string, effort: Effort, due: string, assignee: string | null = null) => ({
    id,
    effort,
    due_on: due,
    assignee_id: assignee,
    repeat_unit: 'week' as RepeatUnit,
  });
  it('füllt 10 Minuten mit Dringendem', () => {
    const r = pickQuickRound(
      [
        t('a', 's', '2026-12-12'),
        t('b', 's', '2026-12-08'),
        t('c', 'm', '2026-12-09'),
        t('d', 's', '2026-12-10'),
        t('e', 's', '2026-12-09', 'other'),
      ],
      today,
      10,
      'me',
    );
    expect(r.map((x) => x.id)).toEqual(['b', 'd']);
  });
  it('nimmt das kleinste, wenn nichts passt', () => {
    expect(pickQuickRound([t('l', 'l', '2026-12-09'), t('m', 'm', '2026-12-09')], today, 10, 'me').map((x) => x.id)).toEqual(['m']);
    expect(pickQuickRound([], today, 10, 'me')).toEqual([]);
  });
  it('Uhr', () => {
    expect(clock(600)).toBe('10:00');
    expect(clock(65.4)).toBe('1:05');
    expect(clock(-3)).toBe('0:00');
  });
});
