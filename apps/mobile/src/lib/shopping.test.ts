import { describe, expect, it } from 'vitest';
import { itemEdit, linkHost, linkItem, shopLink, shoppingKey, splitNew } from './shopping';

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
  const item = { title: 'Milch', note: null, online: false, link: null };
  it('speichert neuen Namen und Notiz ohne Leerzeichen am Rand', () => {
    expect(itemEdit(item, { ...item, title: ' Vollmilch ', note: ' 2 Liter ' })).toEqual({ ...item, title: 'Vollmilch', note: '2 Liter' });
    expect(itemEdit({ ...item, note: 'Bio' }, { ...item, note: '  ' })).toEqual(item);
  });
  it('nichts zu speichern: unverändert oder ohne Namen', () => {
    expect(itemEdit(item, { ...item, title: 'Milch ', note: '' })).toBeNull();
    expect(itemEdit(item, { ...item, title: '  ', note: 'Bio' })).toBeNull();
    expect(itemEdit(item, { ...item, title: '  ' }, true)).toBeNull();
  });
  it('nur Foto, Online oder Link geändert reicht zum Speichern', () => {
    expect(itemEdit(item, item, true)).toEqual(item);
    expect(itemEdit(item, { ...item, online: true })).toEqual({ ...item, online: true });
    expect(itemEdit(item, { ...item, link: 'https://a.ch' })).toEqual({ ...item, link: 'https://a.ch' });
  });
});

describe('Online-Einkauf (spec 34)', () => {
  it('Link prüfen und ergänzen', () => {
    expect(shopLink('')).toBeNull();
    expect(shopLink(' digitec.ch/de/1 ')).toBe('https://digitec.ch/de/1');
    expect(shopLink('http://shop.example.com')).toBe('http://shop.example.com');
    for (const bad of ['Kopfhörer', 'javascript:alert(1)', 'https://', 'a b.ch', 'https://x.ch/' + 'a'.repeat(1000)]) expect(shopLink(bad)).toBeUndefined();
  });
  it('Shop aus dem Link', () => {
    expect(linkHost('https://www.digitec.ch/de/s1?x=1')).toBe('digitec.ch');
  });
  it('eingefügter Link wird ein Eintrag, auch mit Text darum und Komma im Link', () => {
    expect(linkItem('https://www.galaxus.ch/de/a,b')).toEqual({ title: 'galaxus.ch', link: 'https://www.galaxus.ch/de/a,b' });
    expect(linkItem('Kopfhörer: https://digitec.ch/1')).toEqual({ title: 'Kopfhörer', link: 'https://digitec.ch/1' });
    expect(linkItem('Milch, Brot')).toBeNull();
  });
});
