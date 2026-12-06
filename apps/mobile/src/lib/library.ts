import { LIBRARY as RAW_LIBRARY } from './library-data';
import { addDays, CATEGORIES, type Category, type Effort, type RepeatUnit } from './tasks';
import { tr } from '../i18n';

/** Vorlagen in der aktuellen Sprache (Titel per tr übersetzt; Deutsch = Original). */
export const LIBRARY: LibraryTemplate[] = RAW_LIBRARY.map((x) => ({ ...x, title: tr(x.title) }));

/**
 * H1/H2: Vorlagen-Bibliothek (spec 13, claude/vorlagen.md) und Einrichtungsfragen.
 * Bedingungen: `when` sind UND-verknüpft; "a|b" heisst a oder b; "!a" heisst nicht a.
 */
export type Condition =
  | 'house'
  | 'apartment'
  | 'owner'
  | 'kids'
  | 'baby'
  | 'toddler'
  | 'school'
  | 'car'
  | 'bike'
  | 'garden'
  | 'balcony'
  | 'dog'
  | 'cat'
  | 'pet'
  | 'wood'
  | 'pool'
  | 'dishwasher'
  | 'dryer';

export type LibraryTemplate = {
  id: string;
  title: string;
  category: Category;
  effort: Effort;
  repeat_unit: RepeatUnit;
  repeat_every: number;
  /** Monate (1–12), in denen das Ämtli fällig sein kann. Leer = ganzjährig. */
  season?: number[];
  /** Nur bei Bedarf: nicht planbar, nur über "Erledigt eintragen" oder einmalig. */
  onDemand?: boolean;
  when?: string[];
};

/** Antworten der Einrichtung, gespeichert in households.profile. */
export type HouseholdProfile = {
  home?: 'house' | 'apartment';
  tenure?: 'owner' | 'renter';
  kids?: ('baby' | 'toddler' | 'school')[];
  car?: boolean;
  bike?: boolean;
  garden?: boolean;
  balcony?: boolean;
  dog?: boolean;
  cat?: boolean;
  otherPets?: boolean;
  wood?: boolean;
  pool?: boolean;
  dishwasher?: boolean;
  dryer?: boolean;
};

export const DEFAULT_PROFILE: HouseholdProfile = { home: 'apartment', tenure: 'renter', kids: [], dishwasher: true };

/** Ja/Nein-Fragen der Einrichtung, in dieser Reihenfolge (ein Bildschirm). */
export const YES_NO: { key: keyof HouseholdProfile; label: string; icon: string }[] = [
  { key: 'car', label: tr('Auto'), icon: '🚗' },
  { key: 'bike', label: tr('Velo / E-Bike'), icon: '🚲' },
  { key: 'garden', label: tr('Garten'), icon: '🌿' },
  { key: 'balcony', label: tr('Balkon / Terrasse'), icon: '🪴' },
  { key: 'dog', label: tr('Hund'), icon: '🐕' },
  { key: 'cat', label: tr('Katze'), icon: '🐈' },
  { key: 'otherPets', label: tr('Andere Tiere'), icon: '🐇' },
  { key: 'wood', label: tr('Holzheizung / Cheminée'), icon: '🔥' },
  { key: 'pool', label: tr('Pool / Whirlpool'), icon: '🏊' },
  { key: 'dishwasher', label: tr('Geschirrspüler'), icon: '🍽️' },
  { key: 'dryer', label: tr('Tumbler'), icon: '🌀' },
];

export const KID_AGES: { key: 'baby' | 'toddler' | 'school'; label: string }[] = [
  { key: 'baby', label: tr('Baby (0–2)') },
  { key: 'toddler', label: tr('Kleinkind (3–6)') },
  { key: 'school', label: tr('Schulkind (7+)') },
];

/** Welche Bedingungen ein Profil erfüllt. */
export function conditionsOf(p: HouseholdProfile): Set<Condition> {
  const s = new Set<Condition>();
  if (p.home === 'house') s.add('house');
  if (p.home === 'apartment') s.add('apartment');
  if (p.tenure === 'owner') s.add('owner');
  for (const k of p.kids ?? []) {
    s.add('kids');
    s.add(k);
  }
  const flags: [keyof HouseholdProfile, Condition][] = [
    ['car', 'car'],
    ['bike', 'bike'],
    ['garden', 'garden'],
    ['balcony', 'balcony'],
    ['dog', 'dog'],
    ['cat', 'cat'],
    ['wood', 'wood'],
    ['pool', 'pool'],
    ['dishwasher', 'dishwasher'],
    ['dryer', 'dryer'],
  ];
  for (const [k, c] of flags) if (p[k]) s.add(c);
  if (p.dog || p.cat || p.otherPets) s.add('pet');
  return s;
}

export function matches(t: LibraryTemplate, conds: Set<Condition>): boolean {
  return (t.when ?? []).every((w) => {
    if (w.startsWith('!')) return !conds.has(w.slice(1) as Condition);
    return w.split('|').some((x) => conds.has(x as Condition));
  });
}

/** Vorlagen für die Einrichtung: passend zum Profil, nur planbare. Alle vorausgewählt, abwählbar. */
export function setupTemplates(p: HouseholdProfile): LibraryTemplate[] {
  const conds = conditionsOf(p);
  return LIBRARY.filter((t) => !t.onDemand && matches(t, conds));
}

/** Vorlagen nach Kategorie, in der Reihenfolge von CATEGORIES. */
export function groupLibrary<T extends { category: Category }>(list: T[]): { category: Category; label: string; items: T[] }[] {
  return CATEGORIES.map((c) => ({ category: c.key, label: c.label, items: list.filter((x) => x.category === c.key) })).filter(
    (g) => g.items.length > 0,
  );
}

function monthOf(iso: string): number {
  return Number(iso.slice(5, 7));
}

/** Gleiche Regel wie public.season_due in der Datenbank: liegt das Datum ausserhalb der Saison, auf den 1. des nächsten Saisonmonats. */
export function seasonDue(iso: string, season?: number[]): string {
  if (!season || season.length === 0 || season.includes(monthOf(iso))) return iso;
  let [y, m] = iso.split('-').map(Number);
  for (let i = 0; i < 12; i++) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (season.includes(m)) return `${y}-${String(m).padStart(2, '0')}-01`;
  }
  return iso;
}

/**
 * Erste Fälligkeit: tägliche heute; andere über ihren Rhythmus verteilt (höchstens 60 Tage),
 * damit am Anfang nicht alles gleichzeitig fällig ist. Saisonale im nächsten Saisonmonat.
 */
export function firstDue(t: Pick<LibraryTemplate, 'repeat_unit' | 'repeat_every' | 'season'>, index: number, today: string): string {
  let spread = 0;
  if (t.repeat_unit === 'week') spread = 7 * t.repeat_every;
  if (t.repeat_unit === 'month') spread = Math.min(60, 30 * t.repeat_every);
  if (t.repeat_unit === 'day') spread = t.repeat_every;
  // Schritt 11 ist teilerfremd zu 7, 14, 30 und 60: verteilt gleichmässig über den Rhythmus
  const offset = spread > 1 ? (index * 11) % spread : 0;
  return seasonDue(addDays(today, offset), t.season);
}

/** H3: Suche in der Bibliothek beim Tippen ("wind" findet "Windeln und Feuchttücher kaufen"). */
export function searchLibrary(q: string, limit = 8): LibraryTemplate[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return LIBRARY.map((t) => {
    const title = norm(t.title);
    if (!words.every((w) => title.includes(w))) return null;
    const score = title.startsWith(words[0]) ? 0 : title.split(/[\s/(),-]+/).some((p) => p.startsWith(words[0])) ? 1 : 2;
    return { t, score };
  })
    .filter((x): x is { t: LibraryTemplate; score: number } => x !== null)
    .sort((a, b) => a.score - b.score || a.t.title.length - b.t.title.length)
    .slice(0, limit)
    .map((x) => x.t);
}

/**
 * spec 17 V6: Starterpaket. Nur diese typischen Ämtli sind in der Einrichtung vorausgewählt (etwa 12),
 * der Rest bleibt abgewählt und ist jederzeit unter "Aus Vorlagen" holbar.
 */
const STARTER_BASE = [
  'geschirrspueler-ausraeumen',
  'abwaschen-von-hand',
  'kochen-abendessen',
  'kuechenablage-und-herd-abwischen',
  'staubsaugen-ganze-wohnung',
  'boeden-feucht-aufnehmen',
  'bad-wc-putzen',
  'bad-dusche-badewanne',
  'bettwaesche-wechseln',
  'wocheneinkauf',
  'kehrichtsack-rausstellen-abfuhrtag',
  'staub-wischen',
  'glas-pet-alu-zur-sammelstelle',
];
/** Passend zu den Antworten (Kinder, Tiere, Garten …), nur wenn die Vorlage zum Profil passt. */
const STARTER_EXTRA = [
  'kinder-ins-bett-bringen',
  'kinderzimmer-aufraeumen',
  'hund-gassi-morgens-abends',
  'tier-fuettern',
  'katzenklo-reinigen',
  'rasen-maehen',
  'asche-leeren',
];
export const STARTER_SIZE = 12;

export function starterIds(available: Pick<LibraryTemplate, 'id'>[]): Set<string> {
  const have = new Set(available.map((t) => t.id));
  const extra = STARTER_EXTRA.filter((id) => have.has(id)).slice(0, 3);
  const base = STARTER_BASE.filter((id) => have.has(id)).slice(0, Math.max(9, STARTER_SIZE - extra.length));
  return new Set([...base, ...extra]);
}
