import { describe, expect, it } from 'vitest';
import { deliveryDays, deliveryLabel, forgetItem, groupByStore, groupClaim, HISTORY_MAX, itemEdit, linkHost, linkItem, linkTitle, pastStore, rememberItems, sameStore, shopLink, shoppingKey, splitNew, splitStore, storeOptions, suggestItems, withoutLast } from './shopping';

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
  const item = { title: 'Milch', note: null, online: false, link: null, store: null };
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
  it('Produktname aus der Adresse (R16 E60)', () => {
    expect(linkTitle('https://www.digitec.ch/de/s1/product/varta-longlife-aa-8-stk-batterien-5768811?utm_source=a-b-c')).toBe('Varta Longlife aa 8 Stk Batterien');
    expect(linkTitle('https://www.amazon.de/Bosch-Professional-Akku/dp/B07XYZ1234/ref=sr_1_1')).toBe('Bosch Professional Akku');
    expect(linkTitle('https://shop.ch/k%C3%BCchen_waage-digital.html')).toBe('Küchen Waage Digital');
    for (const none of ['https://digitec.ch', 'https://digitec.ch/de/product/5768811', 'https://x.ch/3f2a9b1c-77aa-4b1c-9d2e-aabbccddeeff', 'https://x.ch/%E0%A4%A']) expect(linkTitle(none)).toBeNull();
    expect(linkItem('https://x.ch/' + 'sehr-langer-name-'.repeat(12))!.title.length).toBeLessThanOrEqual(80);
  });
  it('eingefügter Link wird ein Eintrag, auch mit Text darum und Komma im Link', () => {
    expect(linkItem('https://www.galaxus.ch/de/a,b')).toEqual({ title: 'galaxus.ch', link: 'https://www.galaxus.ch/de/a,b' });
    expect(linkItem('Kopfhörer: https://digitec.ch/1')).toEqual({ title: 'Kopfhörer', link: 'https://digitec.ch/1' });
    expect(linkItem('Milch, Brot')).toBeNull();
  });
});

describe('Frühere Artikel vorschlagen (R16 W4)', () => {
  const it0 = (title: string, note: string | null = null, online = false) => ({ title, note, online });
  it('merkt neuste zuerst, je Produkt einmal, mit der letzten Notiz', () => {
    const past = rememberItems([it0('Milch', 'alt'), it0('Reis')], [it0('Brot'), it0('Milch 2l', 'Bio')]);
    expect(past).toEqual([it0('Milch 2l', 'Bio'), it0('Brot'), it0('Reis')]);
    expect(rememberItems(past, [it0('Milch', null, true)])).toHaveLength(4);
    expect(rememberItems([], Array.from({ length: 300 }, (_, i) => it0('Ding' + String.fromCharCode(97 + (i % 26)) + 'x'.repeat(i))))).toHaveLength(HISTORY_MAX);
  });
  it('vergisst Gelöschtes', () => {
    expect(forgetItem([it0('Mlich'), it0('Brot')], it0('Mlich'))).toEqual([it0('Brot')]);
  });
  it('schlägt zum letzten Teil vor, Wortanfang zuerst, nichts Offenes', () => {
    const past = [it0('Dunkles Brot'), it0('Brot', 'Ruch'), it0('Broccoli'), it0('Brille', null, true)];
    expect(suggestItems('Milch, br', past, [], false).map((i) => i.title)).toEqual(['Brot', 'Broccoli', 'Dunkles Brot']);
    expect(suggestItems('Brot, br', past, [{ title: '2 Broccoli' }], false).map((i) => i.title)).toEqual(['Dunkles Brot']);
    expect(suggestItems('br', past, [], true).map((i) => i.title)).toEqual(['Brille']);
    for (const none of ['', 'Brot, ', 'rot', 'xy']) expect(suggestItems(none, past, [], false)).toEqual([]);
  });
  it('nimmt den angetippten Teil aus der Eingabe', () => {
    expect(withoutLast('br')).toBe('');
    expect(withoutLast('Milch, br')).toBe('Milch, ');
  });
});

describe('Laden (R16 W3)', () => {
  it('Auswahl: benutzte zuerst, dann die üblichen im Land', () => {
    expect(storeOptions(['Hofladen', null, 'migros'], 'Europe/Zurich')).toEqual(['Hofladen', 'migros', 'Coop', 'Denner', 'Aldi', 'Lidl', 'Volg', 'Landi', 'Jumbo', 'Apotheke', 'Baumarkt']);
    expect(storeOptions([], 'Europe/Vienna')).toContain('Billa');
    expect(storeOptions([], 'Europe/Berlin')).toContain('Rewe');
  });
  it('gleicher Laden trotz Schreibweise, leer = keiner', () => {
    expect(sameStore(' migros', ['Migros'])).toBe('Migros');
    expect(sameStore('Hofladen ', ['Migros'])).toBe('Hofladen');
    expect(sameStore('  ', ['Migros'])).toBeNull();
  });
  it('«Migros: Milch, Brot», auch mit eigenem Laden (E64)', () => {
    expect(splitStore('Hofladen: Eier', ['Migros'])).toEqual({ store: 'Hofladen', text: 'Eier' });
    expect(splitStore('migros: Milch, Brot', ['Migros'])).toEqual({ store: 'Migros', text: 'Milch, Brot' });
    for (const t of ['Abholen 10:30', 'Migros:', 'Milch, Migros: Brot', ': Brot']) expect(splitStore(t, ['Migros'])).toEqual({ store: null, text: t });
  });
  it('«Ich gehe hin» nimmt nur Freies, danach zurücknehmen (W10)', () => {
    const free = { claimed_by: null };
    const mine = { claimed_by: 'ich' };
    const other = { claimed_by: 'du' };
    expect(groupClaim([free, mine, other], 'ich')).toEqual({ items: [free], claimed_by: 'ich' });
    expect(groupClaim([mine, other], 'ich')).toEqual({ items: [mine], claimed_by: null });
    expect(groupClaim([other], 'ich')).toBeNull();
  });
  it('ordnet nach Laden, ohne Laden zuletzt', () => {
    const items = [{ store: null }, { store: 'Migros' }, { store: 'Coop' }, { store: 'migros' }];
    expect(groupByStore(items).map((g) => [g.store, g.items.length])).toEqual([['Coop', 1], ['Migros', 2], [null, 1]]);
    expect(groupByStore([{ store: null }])).toHaveLength(1);
  });
  it('merkt sich den Laden zum Produkt', () => {
    const past = rememberItems([], [{ title: 'Milch', store: 'Migros' }]);
    expect(pastStore(past, '2l Milch')).toBe('Migros');
    expect(pastStore(past, 'Brot')).toBeNull();
  });
  it('online hat keinen Laden', () => {
    const base = { title: 'A', note: null, online: false, link: null, store: 'Coop' };
    expect(itemEdit(base, { ...base, online: true })).toEqual({ ...base, online: true, store: null });
    expect(itemEdit(base, { ...base, store: ' ' })?.store).toBeNull();
  });
});

describe('Liefertag (W1)', () => {
  it('zwei Wochen ab heute, über den Monatswechsel', () => {
    const d = deliveryDays('2026-12-30');
    expect(d).toHaveLength(14);
    expect(d.slice(0, 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
  it('heute, morgen, sonst Wochentag und Datum', () => {
    expect(deliveryLabel('2026-12-30', '2026-12-30')).toBe('heute');
    expect(deliveryLabel('2026-12-31', '2026-12-30')).toBe('morgen');
    expect(deliveryLabel('2027-01-01', '2026-12-30')).toMatch(/^Fr 01\.01\.$/);
  });
  it('Liefertag zählt als Änderung, nur bei online', () => {
    const it0 = { title: 'Kopfhörer', note: null, online: true, link: null, store: null, delivery_on: null };
    expect(itemEdit(it0, { ...it0, delivery_on: '2027-01-02' })?.delivery_on).toBe('2027-01-02');
    expect(itemEdit(it0, { ...it0 })).toBeNull();
    expect(itemEdit({ ...it0, delivery_on: '2027-01-02' }, { ...it0, online: false, delivery_on: '2027-01-02' })?.delivery_on).toBeNull();
  });
});
