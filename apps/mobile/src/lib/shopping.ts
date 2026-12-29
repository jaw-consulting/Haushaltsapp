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
export type ItemEdit = { title: string; note: string | null; online: boolean; link: string | null };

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
  const next = { ...input, title: input.title.trim(), note: input.note?.trim() || null };
  const same = next.title === item.title && next.note === (item.note || null) && next.online === item.online && next.link === item.link;
  return !next.title || (same && !photoChanged) ? null : next;
}
