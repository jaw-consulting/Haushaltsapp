/** Findet Einträge auch, wenn sie nicht wortgleich gesagt wurden («das Bad» → «Bad putzen»). Reine Logik, testbar. */
const STOP = new Set(['der', 'die', 'das', 'den', 'dem', 'ein', 'eine', 'einen', 'ämtli', 'aufgabe', 'und', 'mit', 'im', 'in', 'am', 'bitte', 'noch', 'the', 'a', 'le', 'la', 'les']);

export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !STOP.has(w));
}

/** Gleicher Wortstamm: «putze», «geputzt» und «putzen» */
function stem(w: string): string {
  const s = w.replace(/^ge(?=.{4})/, '').replace(/(en|et|st|es|er|e|t|n|s)$/, '');
  return s.length >= 3 ? s : w;
}

function same(a: string, b: string): boolean {
  if (a === b) return true;
  const x = stem(a);
  const y = stem(b);
  return x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)));
}

/** Bester Treffer oder null; gleich gute Treffer liefern `many`. */
export function findBest<T extends { title: string }>(said: string, rows: T[]): { hit: T | null; many: T[] } {
  const q = words(said);
  if (q.length === 0) return { hit: null, many: [] };
  const scored = rows
    .map((row) => {
      const t = words(row.title);
      const inTitle = q.filter((w) => t.some((x) => same(w, x))).length;
      const inSaid = t.filter((w) => q.some((x) => same(w, x))).length;
      // Alles Gesagte muss vorkommen, oder der ganze Titel wurde gesagt
      const full = inTitle === q.length || (t.length > 0 && inSaid === t.length);
      return { row, score: full ? inTitle / q.length + inSaid / Math.max(1, t.length) : 0 };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { hit: null, many: [] };
  const top = scored.filter((x) => x.score === scored[0].score).map((x) => x.row);
  return top.length === 1 ? { hit: top[0], many: [] } : { hit: null, many: top };
}
