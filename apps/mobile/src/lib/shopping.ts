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
export type ItemEdit = { title: string; note: string | null };

/** spec 34: Was beim Bearbeiten zu speichern ist. null = nichts geändert (auch kein Foto) oder Name leer. */
export function itemEdit(item: { title: string; note: string | null }, title: string, note: string, photoChanged = false): ItemEdit | null {
  const next = { title: title.trim(), note: note.trim() || null };
  if (!next.title || (!photoChanged && next.title === item.title && next.note === (item.note || null))) return null;
  return next;
}
