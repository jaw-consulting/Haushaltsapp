import { describe, expect, it } from 'vitest';
import { itemEdit, shoppingKey, splitNew } from './shopping';

describe('Einkauf doppelt (R2 E27)', () => {
  it('erkennt gleiche Dinge trotz Menge und Schreibweise', () => {
    expect(shoppingKey('Milch 2l')).toBe('milch');
    expect(shoppingKey('milch')).toBe('milch');
    expect(shoppingKey('2 x Brot')).toBe('brot');
    expect(shoppingKey('500 g Hackfleisch')).toBe('hackfleisch');
    expect(shoppingKey('WC-Papier')).toBe('wc papier');
  });
  it('lässt Doppelte weg, auch innerhalb einer Eingabe', () => {
    expect(splitNew(['milch', 'Eier', 'eier 6 Stk'], [{ title: 'Milch 2l' }])).toEqual({ add: ['Eier'], dup: ['milch', 'eier 6 Stk'] });
  });
});

describe('Eintrag bearbeiten (spec 34)', () => {
  const item = { title: 'Milch', note: null };
  it('speichert neuen Namen und Notiz ohne Leerzeichen am Rand', () => {
    expect(itemEdit(item, ' Vollmilch ', ' 2 Liter ')).toEqual({ title: 'Vollmilch', note: '2 Liter' });
    expect(itemEdit({ title: 'Milch', note: 'Bio' }, 'Milch', '  ')).toEqual({ title: 'Milch', note: null });
  });
  it('nichts zu speichern: unverändert oder ohne Namen', () => {
    expect(itemEdit(item, 'Milch ', '')).toBeNull();
    expect(itemEdit(item, '  ', 'Bio')).toBeNull();
    expect(itemEdit(item, '  ', '', true)).toBeNull();
  });
  it('nur das Foto geändert reicht zum Speichern', () => {
    expect(itemEdit(item, 'Milch', '', true)).toEqual({ title: 'Milch', note: null });
  });
});
