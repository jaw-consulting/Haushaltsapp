/** Auftrag 25 (spec 22, T5): ein passendes Bild pro Ämtli, damit Kinder es ohne Lesen erkennen. */
import { guessCategory } from './guess';
import type { Task } from './supabase';
import { CATEGORY_META } from './tasks';

// Reihenfolge zählt: das Genauere steht vor dem Allgemeinen
const BY_WORD: [RegExp, string][] = [
  [/zähne|dents|teeth/i, '🪥'],
  [/hände|händ |mains|hands/i, '🧼'],
  [/hausaufgabe|ufzgi|devoirs|homework/i, '✏️'],
  [/lesen|buch|bücher|lire|read/i, '📚'],
  [/schulsack|schulthek|rucksack|cartable|backpack/i, '🎒'],
  [/znünibox|znüni|lunchbox/i, '🥪'],
  [/haustier|animal|\bfeed (the|your) pet/i, '🐹'],
  [/\bzimmer aufr|ranger (la|ta|sa) chambre|tidy (your|the) room/i, '🧸'],
  [/tisch|\btable/i, '🍽️'],
  [/katzenklo|litière|litter/i, '🐈'],
  [/katze|chat\b|\bcat\b/i, '🐈'],
  [/hund|chien|\bdog/i, '🐕'],
  [/hamster/i, '🐹'],
  [/meerschweinchen|hase|kaninchen|lapin|rabbit/i, '🐇'],
  [/huhn|hühner|poules|chicken/i, '🐔'],
  [/fische? füttern|aquarium/i, '🐠'],
  [/kinderzimmer|spielsachen|spielzeug|lego|jouets|toys/i, '🧸'],
  [/bettwäsche|bett|\blit\b|\bbed\b/i, '🛏️'],
  [/schuhe|chaussures|shoes/i, '👟'],
  [/socken|chaussettes|socks/i, '🧦'],
  [/wäsche|lessive|laundry/i, '🧺'],
  [/kleider|anziehen|pyjama|habits|vêtements|clothes/i, '👕'],
  [/geschirr|abwasch|abtrocknen|spülmaschine|vaisselle|dish/i, '🍽️'],
  [/kochen|cuisiner|\bcook/i, '🍳'],
  [/backen|guetzli|gâteau|\bbak/i, '🍪'],
  [/altpapier|papier|karton|carton|cardboard/i, '📦'],
  [/altglas|flaschen|pet\b|bouteilles|bottles/i, '🍾'],
  [/abfall|kehricht|müll|güsel|poubelle|trash|rubbish/i, '🗑️'],
  [/kompost|compost/i, '🍂'],
  [/fenster|fenêtre|window/i, '🪟'],
  [/saugen|wischen|fegen|boden|böden|aspirateur|balai|vacuum|sweep/i, '🧹'],
  [/bad\b|baden|dusche|bain|douche|\bbath|shower/i, '🛁'],
  [/\bwc\b|toilette|toilet/i, '🚽'],
  [/giessen|pflanze|blume|plante|fleurs|plants|flowers/i, '🪴'],
  [/schnee|neige|snow/i, '⛄'],
  [/laub|feuilles|leaves/i, '🍂'],
  [/rasen|garten|jardin|garden/i, '🌻'],
  [/holz|\bbois\b|wood/i, '🪵'],
  [/einkauf|posten|courses|shopping/i, '🛒'],
  [/briefkasten|post\b|courrier|mail\b/i, '📬'],
  [/velo|vélo|bike/i, '🚲'],
  [/auto\b|voiture|\bcar\b/i, '🚗'],
];

export function chorePicture(t: Pick<Task, 'title' | 'category'>): string {
  for (const [re, pic] of BY_WORD) if (re.test(t.title)) return pic;
  const cat = t.category === 'other' ? (guessCategory(t.title) ?? 'other') : t.category;
  return CATEGORY_META[cat]?.icon ?? '✨';
}
