import { describe, expect, it } from 'vitest';

import { forPerson, sharedIds, sharedNames } from './today';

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

describe('gemeinsame Ämtli (spec 35)', () => {
  const fam = [
    { id: 'p', display_name: 'Papi', share_weight: 1 },
    { id: 'm', display_name: 'Mami', share_weight: 1 },
    { id: 'j', display_name: 'Jaden', share_weight: 0 },
  ];
  it('gewählte Personen mit Namen', () => {
    expect(sharedNames({ assignment: 'all', rotation_ids: ['p', 'm'] }, fam)).toBe('Papi & Mami');
    expect(sharedIds({ assignment: 'all', rotation_ids: ['p', 'j'] }, fam)).toEqual(['p', 'j']);
  });
  it('leere Liste = alle Erwachsenen, das Kind ist nicht dabei', () => {
    expect(sharedIds({ assignment: 'all', rotation_ids: [] }, fam)).toEqual(['p', 'm']);
    expect(sharedNames({ assignment: 'all', rotation_ids: [] }, [])).toBe('Alle');
  });
});
