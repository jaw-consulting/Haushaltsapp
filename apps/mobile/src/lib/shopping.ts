import { tr } from '../i18n';
import { formatDayShort } from './format';

/**
 * Nutzertest R2 E27: «Milch 2l», «milch» und «Milch» sind dasselbe. Vergleich ohne Gross/klein, Mengen und Einheiten.
 */
const UNIT = '(?:x|stk\\.?|stück|l|dl|cl|ml|g|kg|pack|pkg|bund|flaschen?|dosen?)';
export function shoppingKey(title: string): string {
  return title
    .toLowerCase()
    .replace(new RegExp(`\\b\\d+(?:[.,]\\d+)?\\s*${UNIT}?\\b`, 'g'), ' ')
    .replace(new RegExp(`\\b${UNIT}\\b`, 'g'), ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Teilt neue Einträge in neue und solche, die schon (offen) auf der Liste stehen. */
export function splitNew(titles: string[], open: { title: string }[]): { add: string[]; dup: string[] } {
  const have = new Set(open.map((o) => shoppingKey(o.title)));
  const add: string[] = [];
  const dup: string[] = [];
  for (const t of titles) {
    const k = shoppingKey(t);
    if (k && have.has(k)) dup.push(t);
    else {
      add.push(t);
      if (k) have.add(k);
    }
  }
  return { add, dup };
}

/** Eingabe in einzelne Produkte: Komma oder neue Zeile trennt, höchstens 30 auf einmal. */
export function splitItems(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** Grenzen wie in der Datenbank (shopping_items) */
export const ITEM_TITLE_MAX = 80;
export const ITEM_NOTE_MAX = 200;
export const ITEM_LINK_MAX = 1000;
export const ITEM_STORE_MAX = 40;
export type ItemEdit = {
  title: string;
  note: string | null;
  online: boolean;
  link: string | null;
  store: string | null;
  /** W1: erwarteter Liefertag (nur online) */
  delivery_on?: string | null;
};

/** Link zum Shop: «digitec.ch/x» wird zu «https://digitec.ch/x». null = leer, undefined = kein gültiger Link. */
export function shopLink(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  return url.length <= ITEM_LINK_MAX && /^https?:\/\/[^\s/:@]+\.[a-z]{2,}(?:[:/?#]\S*)?$/i.test(url) ? url : undefined;
}

/** «https://www.digitec.ch/de/…» -> «digitec.ch» */
export function linkHost(link: string): string {
  return link.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/:?#]/)[0];
}

/**
 * Nutzertest R16 E60: Produktname aus der Adresse, «…/varta-longlife-aa-8-stk-batterien-5768811?x=1» -> «Varta Longlife aa 8 Stk Batterien».
 * Nimmt den Teil mit den meisten Wörtern. null, wenn nichts nach einem Namen aussieht (nur Nummern oder ein einzelnes Wort).
 */
export function linkTitle(link: string): string | null {
  const path = link.replace(/^https?:\/\/[^/?#]*/i, '').split(/[?#]/)[0];
  let best: string[] = [];
  let most = 1;
  for (const part of path.split('/')) {
    let text = part;
    try {
      text = decodeURIComponent(part);
    } catch {
      // kaputte Kodierung: so nehmen, wie es dasteht
    }
    const words = text
      .replace(/\.(?:html?|php|aspx?)$/i, '')
      .split(/[-_+\s]+/)
      .filter((w) => w && !/^(?=.*\d)[a-z0-9]{5,}$/i.test(w));
    const real = words.filter((w) => /^\p{L}{3,}$/u.test(w)).length;
    if (real > most) {
      best = words;
      most = real;
    }
  }
  if (best.length === 0) return null;
  return best.map((w) => (/^\p{Ll}{3,}$/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

/** Eingefügter oder geteilter Shop-Link: Der Text darum wird der Name, sonst der Name aus der Adresse, sonst der Shop. null = kein Link darin. */
export function linkItem(text: string): { title: string; link: string } | null {
  const found = text.match(/https?:\/\/\S+/i)?.[0];
  const link = found ? shopLink(found) : null;
  if (!found || !link) return null;
  const rest = text.replace(found, ' ').replace(/\s+/g, ' ').replace(/^[\s,:–-]+|[\s,:–-]+$/g, '');
  return { title: (rest || linkTitle(link) || linkHost(link)).slice(0, ITEM_TITLE_MAX).trim(), link };
}

/** spec 34: Was beim Bearbeiten zu speichern ist. null = nichts geändert (auch kein Foto) oder Name leer. */
export function itemEdit(item: ItemEdit, input: ItemEdit, photoChanged = false): ItemEdit | null {
  const next = {
    ...input,
    title: input.title.trim(),
    note: input.note?.trim() || null,
    store: (!input.online && input.store?.trim()) || null,
    ...('delivery_on' in input ? { delivery_on: (input.online && input.delivery_on) || null } : null),
  };
  const same =
    next.title === item.title &&
    next.note === (item.note || null) &&
    next.online === item.online &&
    next.link === item.link &&
    next.store === (item.store || null) &&
    (next.delivery_on ?? null) === (item.delivery_on ?? null);
  return !next.title || (same && !photoChanged) ? null : next;
}

/** Frühere Artikel (Nutzertest R16 W4), je Haushalt auf dem Gerät gemerkt, neuste zuerst. */
export type PastItem = { title: string; note: string | null; online: boolean; store?: string | null };
export const HISTORY_MAX = 200;
const pastKey = (i: { title: string; online: boolean }) => `${i.online ? 'o' : 's'}:${shoppingKey(i.title) || i.title.toLowerCase()}`;

/** Ergänzt die gemerkten Artikel um die aktuelle Liste (älteste zuerst). Der neuste Eintrag bestimmt Schreibweise und Notiz. */
export function rememberItems(past: PastItem[], rows: { title: string; note?: string | null; online?: boolean; store?: string | null }[]): PastItem[] {
  const seen = new Set<string>();
  const now = [...rows].reverse().map((r) => ({ title: r.title, note: r.note || null, online: !!r.online, ...(r.store ? { store: r.store } : null) }));
  return [...now, ...past].filter((i) => !seen.has(pastKey(i)) && !!seen.add(pastKey(i))).slice(0, HISTORY_MAX);
}

/** Wer einen Eintrag löscht (statt abhakt), will ihn auch nicht mehr vorgeschlagen bekommen, z. B. einen Tippfehler. */
export function forgetItem(past: PastItem[], item: { title: string; online: boolean }): PastItem[] {
  return past.filter((i) => pastKey(i) !== pastKey(item));
}

/** Vorschläge zum letzten Teil der Eingabe («Milch, br» -> Brot). Was schon offen oder davor getippt ist, fehlt. */
export function suggestItems(text: string, past: PastItem[], open: { title: string }[], online: boolean, max = 4): PastItem[] {
  const parts = text.split(/[,\n]/);
  const typed = parts.pop()!.trim().toLowerCase();
  if (!typed) return [];
  const have = new Set([...open.map((o) => o.title), ...parts].map(shoppingKey));
  const starts = (i: PastItem) => i.title.toLowerCase().startsWith(typed);
  const hits = past.filter(
    (i) => i.online === online && !have.has(shoppingKey(i.title)) && (starts(i) || i.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(typed))),
  );
  return [...hits.filter(starts), ...hits.filter((i) => !starts(i))].slice(0, max);
}

/** Eingabe ohne den letzten Teil, nachdem ein Vorschlag angetippt wurde: «Milch, br» -> «Milch, ». */
export function withoutLast(text: string): string {
  const cut = Math.max(text.lastIndexOf(','), text.lastIndexOf('\n'));
  return cut < 0 ? '' : `${text.slice(0, cut)}, `;
}

/** Der zuletzt gewählte Laden zu einem Produkt, damit «Milch» beim nächsten Mal wieder bei Migros steht. */
export function pastStore(past: PastItem[], title: string): string | null {
  return past.find((i) => !i.online && shoppingKey(i.title) === shoppingKey(title))?.store ?? null;
}

/** Läden zur Auswahl (W3): schon benutzte zuerst, danach übliche Läden im Land des Geräts. */
export function storeOptions(used: (string | null | undefined)[], timeZone: string, others = ['Apotheke', 'Baumarkt']): string[] {
  const usual =
    timeZone === 'Europe/Vienna'
      ? ['Spar', 'Billa', 'Hofer', 'Lidl', 'dm']
      : timeZone === 'Europe/Berlin'
        ? ['Rewe', 'Edeka', 'Aldi', 'Lidl', 'dm']
        : ['Migros', 'Coop', 'Denner', 'Aldi', 'Lidl', 'Volg', 'Landi', 'Jumbo'];
  const seen = new Set<string>();
  return [...used, ...usual, ...others].filter((s): s is string => !!s && !seen.has(s.toLowerCase()) && !!seen.add(s.toLowerCase()));
}

/** «migros » -> «Migros», damit nicht zwei Gruppen entstehen. Leer = null. */
export function sameStore(text: string, options: string[]): string | null {
  const t = text.trim();
  return options.find((o) => o.toLowerCase() === t.toLowerCase()) ?? (t || null);
}

/** «Migros: Milch, Brot» -> Laden Migros. Auch unbekannte Namen (E64), aber nichts mit Ziffern («10:30»). */
export function splitStore(text: string, options: string[]): { store: string | null; text: string } {
  const m = text.match(/^\s*([^:,\n]{1,40}):\s*(\S[\s\S]*)$/);
  if (!m) return { store: null, text };
  const store = sameStore(m[1], options);
  return store && (options.includes(store) || !/\d/.test(store)) ? { store, text: m[2] } : { store: null, text };
}

/** Nach Laden geordnet (alphabetisch), ohne Laden zuletzt. Eine einzige Gruppe mit store null = noch nirgends ein Laden. */
export function groupByStore<T extends { store?: string | null }>(items: T[]): { store: string | null; items: T[] }[] {
  const groups = new Map<string, { store: string | null; items: T[] }>();
  for (const i of items) {
    const key = i.store?.toLowerCase() ?? '';
    const g = groups.get(key);
    if (g) g.items.push(i);
    else groups.set(key, { store: i.store || null, items: [i] });
  }
  return [...groups.values()].sort((a, b) => (a.store === null ? 1 : b.store === null ? -1 : a.store.localeCompare(b.store, 'de')));
}

/** «Ich gehe hin» (W10): welche Artikel eines Ladens ich übernehme. Was andere schon holen, bleibt bei ihnen. Alles schon meins = zurücknehmen. */
export function groupClaim<T extends { claimed_by: string | null }>(items: T[], me: string): { items: T[]; claimed_by: string | null } | null {
  const free = items.filter((i) => !i.claimed_by);
  if (free.length) return { items: free, claimed_by: me };
  const mine = items.filter((i) => i.claimed_by === me);
  return mine.length ? { items: mine, claimed_by: null } : null;
}

/** W1: Liefertage zur Auswahl, ab heute zwei Wochen. */
export function deliveryDays(today: string, n = 14): string[] {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

/** W1: «heute», «morgen», sonst «Do 31.12.» */
export function deliveryLabel(day: string, today: string): string {
  const [d0, d1] = deliveryDays(today, 2);
  if (day === d0) return tr('heute');
  if (day === d1) return tr('morgen');
  return formatDayShort(day).replace(/\d{4}$/, '');
}
