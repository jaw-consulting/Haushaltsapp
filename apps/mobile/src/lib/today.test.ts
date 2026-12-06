import { describe, expect, it } from 'vitest';

import { forPerson } from './today';

describe('Ich-Liste', () => {
  it('eigene, gemeinsame und offene Ämtli', () => {
    expect(forPerson({ assignee_id: 'a', assignment: 'person', rotation_ids: [] }, 'a')).toBe(true);
    expect(forPerson({ assignee_id: 'b', assignment: 'person', rotation_ids: [] }, 'a')).toBe(false);
    expect(forPerson({ assignee_id: null, assignment: 'all', rotation_ids: [] }, 'a')).toBe(true);
    expect(forPerson({ assignee_id: null, assignment: 'all', rotation_ids: ['a', 'b'] }, 'a')).toBe(true);
    expect(forPerson({ assignee_id: null, assignment: 'all', rotation_ids: ['b', 'c'] }, 'a')).toBe(false);
    expect(forPerson({ assignee_id: null, assignment: 'open', rotation_ids: [] }, 'a')).toBe(true);
  });
});
