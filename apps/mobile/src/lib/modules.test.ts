import { describe, expect, it } from 'vitest';
import { normalizeModules, toggleModule } from './modules';

describe('Module', () => {
  it('ergänzt Ämtli immer', () => {
    expect(normalizeModules([])).toEqual(['chores']);
    expect(normalizeModules(['savings'])).toEqual(['chores', 'savings']);
  });
  it('ignoriert Unbekanntes und Duplikate', () => {
    expect(normalizeModules(['renovation', 'casino', 'renovation'])).toEqual(['chores', 'renovation']);
  });
  it('Ämtli lässt sich nicht abwählen', () => {
    expect(toggleModule(['chores', 'savings'], 'chores')).toEqual(['chores', 'savings']);
  });
  it('optionale Module an- und abwählen', () => {
    expect(toggleModule(['chores'], 'renovation')).toEqual(['chores', 'renovation']);
    expect(toggleModule(['chores', 'renovation'], 'renovation')).toEqual(['chores']);
  });
});
