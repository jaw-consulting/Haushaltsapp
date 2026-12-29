import { describe, expect, it } from 'vitest';

import { namesOfWeek, pickWeekPhoto } from './week-photo';

describe('Foto der Woche', () => {
  const names = ['2026-12-21-a.jpg', '2026-12-28-k1.jpg', '2026-12-28-k9.jpg', '2026-12-280.jpg'];
  it('nimmt das neuste der Woche', () => {
    expect(pickWeekPhoto(names, '2026-12-28')).toBe('2026-12-28-k9.jpg');
    expect(pickWeekPhoto(names, '2027-01-04')).toBeNull();
  });
  it('findet alle alten der Woche, nicht die der anderen', () => {
    expect(namesOfWeek(names, '2026-12-28')).toEqual(['2026-12-28-k1.jpg', '2026-12-28-k9.jpg']);
  });
});
