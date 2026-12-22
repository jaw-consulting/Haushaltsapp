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
  /** Nutzertest H3: feste Wochentage (1 = Mo … 7 = So), z. B. Schule nur Mo–Fr. Nur mit repeat_unit 'week'. */
  weekdays?: number[];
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

/** Nutzertest H3: Tage, an denen niemand ein geplantes Ämtli will (Läden zu, Feiertag). */
function isRestDay(iso: string): boolean {
  const md = iso.slice(5);
  if (md === '12-25' || md === '12-26' || md === '01-01') return true;
  return new Date(`${iso}T12:00:00Z`).getUTCDay() === 0; // Sonntag
}

/** ISO-Wochentag 1 = Mo … 7 = So */
export function isoWeekday(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * Erste Fälligkeit: tägliche heute; andere über ihren Rhythmus verteilt (höchstens 60 Tage),
 * damit am Anfang nicht alles gleichzeitig fällig ist. Saisonale im nächsten Saisonmonat.
 * Nutzertest H3: feste Wochentage werden eingehalten; sonst landet nichts auf einem Sonntag oder Feiertag
 * (Weihnachten, Neujahr), weil sich der Wochenrhythmus danach richtet.
 */
export function firstDue(
  t: Pick<LibraryTemplate, 'repeat_unit' | 'repeat_every' | 'season' | 'weekdays'>,
  index: number,
  today: string,
): string {
  let spread = 0;
  if (t.repeat_unit === 'week') spread = 7 * t.repeat_every;
  if (t.repeat_unit === 'month') spread = Math.min(60, 30 * t.repeat_every);
  if (t.repeat_unit === 'day') spread = t.repeat_every;
  // Schritt 11 ist teilerfremd zu 7, 14, 30 und 60: verteilt gleichmässig über den Rhythmus
  const offset = spread > 1 ? (index * 11) % spread : 0;
  let due = seasonDue(addDays(today, offset), t.season);
  if (t.repeat_unit === 'week' && t.weekdays?.length) {
    // ab heute der nächste erlaubte Tag (Schule am Montag, nicht am Samstag)
    due = today;
    for (let i = 0; i < 14 && (!t.weekdays.includes(isoWeekday(due)) || isRestDay(due)); i++) due = addDays(due, 1);
    return due;
  }
  if (t.repeat_unit !== 'day') for (let i = 0; i < 3 && isRestDay(due); i++) due = addDays(due, 1);
  return due;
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
 * spec 17 V6 + Nutzertest H2: Starterpaket. Nur diese typischen Ämtli sind in der Einrichtung vorausgewählt (etwa 12),
 * der Rest bleibt abgewählt und ist jederzeit unter "Aus Vorlagen" holbar.
 * 1. Grundliste, die jeder Haushalt braucht (wird nie verdrängt): Geschirr, Küche, Boden, Bad, Wäsche, Kehricht, Einkauf.
 * 2. Was aus den Antworten folgt (Tiere, Kinder, Garten, Holz): höchstens 4.
 * 3. Auffüllen bis etwa 12. In einer WG nichts, was jede Person für sich macht (Kochen, Bettwäsche).
 */
const STARTER_CORE = [
  'geschirrspueler-ausraeumen',
  'abwaschen-von-hand',
  'kuechenablage-und-herd-abwischen',
  'staubsaugen-ganze-wohnung',
  'bad-wc-putzen',
  'waesche-waschen',
  'kehrichtsack-rausstellen-abfuhrtag',
  'wocheneinkauf',
];
const STARTER_EXTRA = [
  'katzenklo-reinigen',
  'hund-gassi-morgens-abends',
  'tier-fuettern',
  'kinderzimmer-aufraeumen',
  'kinder-ins-bett-bringen',
  'rasen-maehen',
  'asche-leeren',
];
const STARTER_FILL = [
  'boeden-feucht-aufnehmen',
  'bad-dusche-badewanne',
  'glas-pet-alu-zur-sammelstelle',
  'staub-wischen',
  'kochen-abendessen',
  'bettwaesche-wechseln',
];
/** In einer WG macht das jede Person für sich, gemeinsam geplant führt es nur zu Streit (Nutzertest R2 E7: auch Wäsche und Einkauf). */
const NOT_SHARED = new Set(['kochen-abendessen', 'bettwaesche-wechseln', 'kinder-ins-bett-bringen', 'waesche-waschen', 'wocheneinkauf']);
/** Was in einer WG wirklich gemeinsam anfällt. */
const SHARED_EXTRA = ['gemeinsame-vorraete-auffuellen', 'treppenhaus-putzen', 'kuehlschrank-ausmisten-abgelaufenes'];
export const STARTER_SIZE = 12;

export function starterIds(available: Pick<LibraryTemplate, 'id' | 'when'>[], type?: string | null): Set<string> {
  const have = new Set(available.map((t) => t.id));
  const ok = (id: string) => have.has(id) && !(type === 'shared' && NOT_SHARED.has(id));
  // nur eines von beiden: mit Geschirrspüler ausräumen, sonst abwaschen
  const core = STARTER_CORE.filter(ok).filter((id) => id !== 'abwaschen-von-hand' || !have.has('geschirrspueler-ausraeumen'));
  // Katze: Katzenklo statt allgemeinem "Tier füttern", ausser es gibt noch andere Tiere (Hund füttert man auch)
  let extra = STARTER_EXTRA.filter(ok);
  if (extra.includes('katzenklo-reinigen') && !have.has('hund-gassi-morgens-abends')) extra = extra.filter((id) => id !== 'tier-fuettern');
  extra = extra.slice(0, 4);
  const out = [...core, ...(type === 'shared' ? SHARED_EXTRA.filter(ok) : []), ...extra];
  for (const id of STARTER_FILL) if (out.length < STARTER_SIZE && ok(id)) out.push(id);
  return new Set(out);
}
