/**
 * Auftrag 19 V3: Kategorie aus dem Namen vorschlagen ("Bad putzen" -> Putzen).
 * Zuerst die Vorlagen-Bibliothek, dann Stichworte. Reine Logik, testbar.
 */
import { searchLibrary } from './library';
import type { Category } from './tasks';

const BY_WORD: [RegExp, Category][] = [
  [/geschirr|abwasch|spülmaschine|kochen|znacht|zmittag|zmorge|znüni|kühlschrank|backofen|küche|tisch decken|tisch abräumen|abtrocknen/i, 'kitchen'],
  [/wäsche|waschen|bügeln|tumbler|aufhängen|zusammenlegen/i, 'laundry'],
  [/putzen|staubsaugen|saugen|wischen|fegen|staub|fenster|bad\b|wc|toilette|dusche/i, 'cleaning'],
  [/aufräumen|ordnung|ausmisten|spielsachen|versorgen/i, 'tidying'],
  [/abfall|müll|kehricht|karton|papier|glas|pet\b|altöl|kompost|grüngut|recycling|entsorgen/i, 'waste'],
  [/einkauf|einkaufen|posten|vorrat|migros|coop|lidl|aldi/i, 'shopping'],
  [/heizen|holz|ofen|pellets|cheminée|asche/i, 'heating'],
  [/garten|rasen|hecke|unkraut|laub|schnee|balkon|terrasse/i, 'garden'],
  [/pflanzen|giessen|blumen/i, 'plants'],
  [/katze|hund|futter|katzenklo|tierarzt|hamster|fisch/i, 'pets'],
  [/kind|kita|schule|hausaufgaben|windeln|baden|elternabend/i, 'children'],
  [/auto|velo|reifen|tanken|service|vignette|mfk/i, 'vehicle'],
  [/rechnung|steuer|versicherung|budget|bank|post\b|admin|termin/i, 'planning'],
  [/geburtstag|geschenk|besuch|einladung|grosseltern/i, 'family'],
  [/reparieren|lampe|glühbirne|filter|entkalken|rauchmelder|boiler|handwerker/i, 'house'],
];

export function guessCategory(title: string): Category | null {
  const t = title.trim();
  if (t.length < 3) return null;
  const hit = searchLibrary(t, 1)[0];
  if (hit) return hit.category;
  for (const [re, c] of BY_WORD) if (re.test(t)) return c;
  return null;
}
