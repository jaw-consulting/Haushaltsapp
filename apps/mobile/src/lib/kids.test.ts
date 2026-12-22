import { describe, expect, it } from 'vitest';

import { avatarOf, balance, kidTasks, openClaims, rewardsFor, starsFor, type KidClaim, type KidReward } from './kids';
import type { Task } from './supabase';

const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id,
    title: id,
    assignee_id: 'k',
    done_at: null,
    archived_at: null,
    due_on: '2026-12-05',
    effort: 'm',
    category: 'tidying',
    ...over,
  }) as Task;
const claim = (task_id: string, over: Partial<KidClaim> = {}): KidClaim => ({
  id: 'c' + task_id,
  task_id,
  member_id: 'k',
  stars: 2,
  claimed_at: '2026-12-05T10:00:00Z',
  confirmed_at: null,
  rejected_at: null,
  ...over,
});

describe('Kinder-Modus', () => {
  it('zeigt fällige Ämtli des Kindes, gemeldete zuletzt', () => {
    const list = kidTasks([task('a'), task('b'), task('c', { due_on: '2026-12-09' }), task('d', { assignee_id: 'x' })], 'k', '2026-12-05', [
      claim('a'),
    ]);
    expect(list.map((x) => [x.task.id, x.claimed])).toEqual([
      ['b', false],
      ['a', true],
    ]);
  });
  it('zeigt auch «Gemeinsam»-Ämtli, bei denen das Kind dabei ist', () => {
    const list = kidTasks(
      [
        task('mit', { assignee_id: null, assignment: 'all', rotation_ids: ['p', 'k'] }),
        task('ohne', { assignee_id: null, assignment: 'all', rotation_ids: ['p', 'x'] }),
        task('alleErwachsenen', { assignee_id: null, assignment: 'all', rotation_ids: [] }),
      ],
      'k',
      '2026-12-05',
      [],
    );
    expect(list.map((x) => x.task.id)).toEqual(['mit']);
  });
  it('bestätigte Meldungen gelten nicht mehr als offen', () => {
    expect(openClaims([claim('a', { confirmed_at: 'x' }), claim('b'), claim('c', { rejected_at: 'x' })]).map((c) => c.task_id)).toEqual([
      'b',
    ]);
  });
  it('Sterne und Belohnungen', () => {
    expect(starsFor('s')).toBe(1);
    expect(starsFor('l')).toBe(3);
    expect(balance([{ member_id: 'k', earned: 12, spent: 5, pending: 2 }], 'k')).toEqual({ have: 7, pending: 2 });
    expect(balance([], 'k')).toEqual({ have: 0, pending: 0 });
    const rewards: KidReward[] = [
      { id: '1', member_id: null, title: 'Kino', emoji: null, stars: 20, archived_at: null },
      { id: '2', member_id: 'k', title: 'Glace', emoji: null, stars: 5, archived_at: null },
      { id: '3', member_id: 'y', title: 'Andere', emoji: null, stars: 1, archived_at: null },
      { id: '4', member_id: null, title: 'Alt', emoji: null, stars: 1, archived_at: 'x' },
    ];
    const r = rewardsFor(rewards, 'k', 7);
    expect(r.map((x) => [x.reward.title, x.ready])).toEqual([
      ['Glace', true],
      ['Kino', false],
    ]);
    expect(r[1].progress).toBeCloseTo(0.35);
  });
  it('Bild ohne Auswahl ist pro Name stabil', () => {
    expect(avatarOf({ avatar: null, display_name: 'Lia' })).toBe(avatarOf({ avatar: null, display_name: 'Lia' }));
    expect(avatarOf({ avatar: '🦄', display_name: 'Lia' })).toBe('🦄');
  });
});
