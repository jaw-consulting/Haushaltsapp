import { describe, expect, it } from 'vitest';

import { figuresOf } from './figures';

const m = (id: string, over: { user_id?: string | null; is_adult?: boolean; avatar?: string | null } = {}) => ({ id, user_id: null, is_adult: false, avatar: null, created_at: `2026-01-0${id}`, ...over });

describe('Figur pro Person', () => {
  it('Kind ohne Tier ist ein Ei, Erwachsene bekommen ein festes Tier', () => {
    const f = figuresOf([m('1', { user_id: 'u' }), m('2'), m('3', { is_adult: true })]);
    expect([...f.values()]).toEqual(['🦊', '🥚', '🐻']);
  });
  it('gewähltes Tier bleibt und wird nicht doppelt vergeben', () => {
    const f = figuresOf([m('1', { user_id: 'u' }), m('2', { avatar: '🦊' })]);
    expect([...f.values()]).toEqual(['🐻', '🦊']);
  });
});
