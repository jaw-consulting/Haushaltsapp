import { describe, expect, it } from 'vitest';

import { eventLine, eventsOn, parseTime, timeLabel, whoLabel, type HouseEvent } from './events';

const ev = (p: Partial<HouseEvent>): HouseEvent => ({
  id: 'e', household_id: 'h', title: 'Zahnarzt', starts_on: '2026-12-24', starts_at: null, member_ids: [], created_by: null, ...p,
});
const names: Record<string, string> = { a: 'Anna', l: 'Lia' };

describe('parseTime', () => {
  it.each([
    ['14', '14:00'], ['14:30', '14:30'], ['14.30', '14:30'], ['1430', '14:30'], ['930', '09:30'], ['9:5', '09:05'], ['14 Uhr', '14:00'], ['14h30', '14:30'],
  ])('%s -> %s', (i, o) => expect(parseTime(i)).toBe(o));
  it.each(['25:00', '14:61', 'abc', '12345'])('%s ist ungültig', (i) => expect(parseTime(i)).toBeNull());
});

describe('Termine', () => {
  it('Zeit und Personen', () => {
    expect(timeLabel('14:00:00')).toBe('14:00');
    expect(whoLabel(ev({}), (id) => names[id])).toBe('Alle');
    expect(eventLine(ev({ starts_at: '14:00:00', member_ids: ['l'] }), (id) => names[id])).toBe('14:00 Zahnarzt (Lia)');
    expect(eventLine(ev({}), (id) => names[id])).toBe('Zahnarzt');
  });
  it('sortiert ganztägig zuerst, dann nach Zeit', () => {
    const list = [ev({ id: '1', title: 'B', starts_at: '18:00:00' }), ev({ id: '2', title: 'A', starts_at: '08:00:00' }), ev({ id: '3', title: 'C' }), ev({ id: '4', starts_on: '2026-12-25' })];
    expect(eventsOn(list, '2026-12-24').map((e) => e.id)).toEqual(['3', '2', '1']);
  });
});
