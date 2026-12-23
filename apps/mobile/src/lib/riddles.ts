/** spec 25: Rätsel vor der Belohnung, passend zur Altersspanne. Reine Logik, testbar. Kein Netz, keine fremden Inhalte. */
import { tr } from '../i18n';

export type AgeBand = '3-5' | '6-8' | '9-11' | '12+';
export const AGE_BANDS: { key: AgeBand; label: string; emoji: string }[] = [
  { key: '3-5', label: '3–5', emoji: '🐣' },
  { key: '6-8', label: '6–8', emoji: '🐥' },
  { key: '9-11', label: '9–11', emoji: '🦉' },
  { key: '12+', label: '12+', emoji: '🚀' },
];

/** Jüngere dürfen es beim selben Rätsel nochmals versuchen, ab 9 kommt gleich ein neues (sonst hilft Raten). */
export const triesFor = (band: AgeBand): number => (band === '3-5' || band === '6-8' ? 2 : 1);

type Raw = { id: string; q: string; picture?: string; right: string; wrong: string[] };
export type Riddle = { id: string; q: string; picture: string | null; options: string[]; answer: string };

type Rand = () => number;
const int = (r: Rand, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
const oneOf = <T>(r: Rand, list: T[]): T => list[Math.floor(r() * list.length)];

function shuffle<T>(list: T[], r: Rand): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Falsche Zahlen nahe an der richtigen, nie doppelt und nie negativ. */
function near(right: number, r: Rand, step = 1, count = 3): string[] {
  const pool = [-3, -2, -1, 1, 2, 3].map((d) => right + d * step).filter((n) => n >= 0);
  return shuffle(pool, r).slice(0, count).map(String);
}
const num = (id: string, q: string, right: number, r: Rand, step = 1, picture?: string): Raw => ({ id, q, picture, right: String(right), wrong: near(right, r, step) });

/** 3–5: nur Bilder und Zahlen bis 5, die Frage wird vorgelesen. */
const SMALL: Raw[] = [
  { id: 's-miau', q: tr('Wer macht Miau?'), right: '🐱', wrong: ['🐶', '🐮'] },
  { id: 's-wuff', q: tr('Wer macht Wuff?'), right: '🐶', wrong: ['🐱', '🐔'] },
  { id: 's-muh', q: tr('Wer macht Muh?'), right: '🐮', wrong: ['🐷', '🐔'] },
  { id: 's-quak', q: tr('Wer macht Quak?'), right: '🐸', wrong: ['🐱', '🐴'] },
  { id: 's-fliegen', q: tr('Wer kann fliegen?'), right: '🐦', wrong: ['🐟', '🐢'] },
  { id: 's-wasser', q: tr('Wer wohnt im Wasser?'), right: '🐟', wrong: ['🐱', '🐰'] },
  { id: 's-hals', q: tr('Wer hat einen langen Hals?'), right: '🦒', wrong: ['🐷', '🐭'] },
  { id: 's-ei', q: tr('Wer legt Eier?'), right: '🐔', wrong: ['🐶', '🐱'] },
  { id: 's-essen', q: tr('Was kann man essen?'), right: '🍎', wrong: ['👟', '🚗'] },
  { id: 's-fuesse', q: tr('Was ziehst du an die Füsse?'), right: '👟', wrong: ['🧢', '🧤'] },
  { id: 's-regen', q: tr('Was brauchst du, wenn es regnet?'), right: '☂️', wrong: ['🍦', '🕶️'] },
  { id: 's-gelb', q: tr('Was ist gelb?'), right: '🍌', wrong: ['🍓', '🥦'] },
  { id: 's-rot', q: tr('Was ist rot?'), right: '🍓', wrong: ['🍌', '🥦'] },
  { id: 's-gruen', q: tr('Was ist grün?'), right: '🥦', wrong: ['🍓', '🍌'] },
  { id: 's-kalt', q: tr('Was ist ganz kalt?'), right: '🍦', wrong: ['🔥', '☀️'] },
  { id: 's-nacht', q: tr('Was siehst du in der Nacht am Himmel?'), right: '🌙', wrong: ['☀️', '🌈'] },
  { id: 's-raeder', q: tr('Was hat Räder?'), right: '🚗', wrong: ['🏠', '🌳'] },
  { id: 's-zaehne', q: tr('Womit putzt du die Zähne?'), right: '🪥', wrong: ['🥄', '✏️'] },
];
const SMALL_GEN: ((r: Rand) => Raw)[] = [
  (r) => {
    const n = int(r, 1, 5);
    const wrong = shuffle([1, 2, 3, 4, 5].filter((x) => x !== n), r).slice(0, 2).map(String);
    return { id: `g-zaehlen-${n}`, q: tr('Wie viele sind es?'), picture: oneOf(r, ['🍎', '⭐', '🎈', '🐞']).repeat(n), right: String(n), wrong };
  },
  (r) => {
    const [a, b, c] = shuffle(['🔴', '🔵', '🟡', '🟢'], r);
    return { id: `g-muster-${a}${b}`, q: tr('Was kommt als Nächstes?'), picture: `${a}${b}${a}${b}${a}❓`, right: b, wrong: [a, c] };
  },
];

/** 6–8: Unterstufe. */
const PRIMARY: Raw[] = [
  { id: 'p-spinne', q: tr('Wie viele Beine hat eine Spinne?'), picture: '🕷️', right: '8', wrong: ['4', '6', '10'] },
  { id: 'p-woche', q: tr('Wie viele Tage hat eine Woche?'), right: '7', wrong: ['5', '6', '10'] },
  { id: 'p-jahr', q: tr('Wie viele Monate hat ein Jahr?'), right: '12', wrong: ['7', '10', '24'] },
  { id: 'p-dreieck', q: tr('Wie viele Ecken hat ein Dreieck?'), picture: '🔺', right: '3', wrong: ['2', '4', '5'] },
  { id: 'p-mittwoch', q: tr('Welcher Tag kommt nach dem Mittwoch?'), right: tr('Donnerstag'), wrong: [tr('Dienstag'), tr('Freitag'), tr('Montag')] },
  { id: 'p-kamm', q: tr('Was hat Zähne, kann aber nicht beissen?'), right: tr('Der Kamm'), wrong: [tr('Der Hund'), tr('Der Hai'), tr('Der Löwe')] },
  { id: 'p-handtuch', q: tr('Was wird beim Trocknen nass?'), right: tr('Das Handtuch'), wrong: [tr('Die Sonne'), tr('Der Ofen'), tr('Der Föhn')] },
  { id: 'p-tisch', q: tr('Was hat vier Beine und kann nicht laufen?'), right: tr('Der Tisch'), wrong: [tr('Die Katze'), tr('Das Huhn'), tr('Das Pferd')] },
  { id: 'p-vogel', q: tr('Welches Tier ist kein Vogel?'), right: tr('Fledermaus'), wrong: [tr('Pinguin'), tr('Ente'), tr('Eule')] },
  { id: 'p-kalb', q: tr('Wie heisst das Kind der Kuh?'), picture: '🐮', right: tr('Kalb'), wrong: [tr('Lamm'), tr('Fohlen'), tr('Küken')] },
  { id: 'p-raupe', q: tr('Was wird aus einer Raupe?'), picture: '🐛', right: tr('Schmetterling'), wrong: [tr('Schnecke'), tr('Spinne'), tr('Biene')] },
  { id: 'p-gruen', q: tr('Welche Farbe entsteht aus Blau und Gelb?'), picture: '🔵🟡', right: tr('Grün'), wrong: [tr('Rot'), tr('Orange'), tr('Violett')] },
  { id: 'p-herbst', q: tr('Wann fallen die Blätter von den Bäumen?'), picture: '🍂', right: tr('Im Herbst'), wrong: [tr('Im Frühling'), tr('Im Sommer'), tr('Nie')] },
  { id: 'p-pflanze', q: tr('Was braucht eine Pflanze zum Wachsen?'), picture: '🌱', right: tr('Wasser und Licht'), wrong: [tr('Milch und Brot'), tr('Schnee und Eis'), tr('Musik und Tanz')] },
  { id: 'p-klein', q: tr('Lia ist grösser als Tim. Tim ist grösser als Mia. Wer ist am kleinsten?'), right: 'Mia', wrong: ['Lia', 'Tim'] },
];
const PRIMARY_GEN: ((r: Rand) => Raw)[] = [
  (r) => {
    const a = int(r, 3, 12);
    const b = int(r, 2, 8);
    return num(`g-plus-${a}-${b}`, tr('Wie viel ist {0}?', `${a} + ${b}`), a + b, r);
  },
  (r) => {
    const a = int(r, 9, 20);
    const b = int(r, 2, 8);
    return num(`g-minus-${a}-${b}`, tr('Wie viel ist {0}?', `${a} − ${b}`), a - b, r);
  },
  (r) => {
    const step = oneOf(r, [2, 5, 10]);
    const s = step * int(r, 1, 4);
    return num(`g-reihe-${step}-${s}`, tr('Welche Zahl kommt als Nächstes?'), s + 3 * step, r, step === 2 ? 1 : step, `${s}, ${s + step}, ${s + 2 * step}, ?`);
  },
];

/** 9–11: Mittelstufe. */
const MIDDLE: Raw[] = [
  { id: 'm-bern', q: tr('Welche Stadt ist die Bundesstadt der Schweiz?'), picture: '🇨🇭', right: 'Bern', wrong: [tr('Zürich'), tr('Genf'), 'Basel'] },
  { id: 'm-merkur', q: tr('Welcher Planet ist der Sonne am nächsten?'), picture: '☀️', right: tr('Merkur'), wrong: [tr('Mars'), tr('Venus'), tr('Jupiter')] },
  { id: 'm-minuten', q: tr('Wie viele Minuten sind zweieinhalb Stunden?'), picture: '⏱️', right: '150', wrong: ['120', '130', '250'] },
  { id: 'm-delfin', q: tr('Welches Tier ist ein Säugetier?'), right: tr('Delfin'), wrong: [tr('Hai'), tr('Pinguin'), tr('Krokodil')] },
  { id: 'm-winkel', q: tr('Wie viele Grad hat ein rechter Winkel?'), picture: '📐', right: '90°', wrong: ['45°', '100°', '180°'] },
  { id: 'm-karte', q: tr('Ich habe Städte ohne Häuser und Flüsse ohne Wasser. Was bin ich?'), right: tr('Eine Landkarte'), wrong: [tr('Ein Traum'), tr('Eine Wüste'), tr('Ein Planet')] },
  { id: 'm-loch', q: tr('Je mehr du davon wegnimmst, desto grösser wird es. Was ist es?'), right: tr('Ein Loch'), wrong: [tr('Ein Kuchen'), tr('Ein Ballon'), tr('Ein Schneemann')] },
  { id: 'm-name', q: tr('Es gehört dir, aber andere benutzen es öfter als du. Was ist es?'), right: tr('Dein Name'), wrong: [tr('Dein Velo'), tr('Dein Bett'), tr('Deine Zahnbürste')] },
  { id: 'm-eis', q: tr('Bei wie viel Grad gefriert Wasser?'), picture: '🧊', right: '0 °C', wrong: ['10 °C', '−10 °C', '100 °C'] },
  { id: 'm-ozean', q: tr('Welcher Ozean ist der grösste?'), picture: '🌊', right: tr('Pazifik'), wrong: [tr('Atlantik'), tr('Indischer Ozean'), tr('Arktischer Ozean')] },
  { id: 'm-socken', q: tr('In einer Schublade liegen 5 blaue und 5 rote Socken. Wie viele nimmst du im Dunkeln, damit sicher zwei gleiche dabei sind?'), picture: '🧦', right: '3', wrong: ['2', '6', '10'] },
  { id: 'm-herz', q: tr('Welches Organ pumpt das Blut durch den Körper?'), right: tr('Das Herz'), wrong: [tr('Die Lunge'), tr('Der Magen'), tr('Das Gehirn')] },
  { id: 'm-bruder', q: tr('Anna ist 10, ihr Bruder ist halb so alt. Wie alt ist er, wenn Anna 20 ist?'), right: '15', wrong: ['10', '12', '20'] },
  { id: 'm-wuerfel', q: tr('Wie viele Flächen hat ein Würfel?'), picture: '🎲', right: '6', wrong: ['4', '8', '12'] },
  { id: 'm-aegypten', q: tr('Auf welchem Kontinent stehen die Pyramiden von Gizeh?'), picture: '🐪', right: tr('Afrika'), wrong: [tr('Asien'), tr('Europa'), tr('Südamerika')] },
];
const MIDDLE_GEN: ((r: Rand) => Raw)[] = [
  (r) => {
    const a = int(r, 4, 9);
    const b = int(r, 6, 9);
    return num(`g-mal-${a}-${b}`, tr('Wie viel ist {0}?', `${a} × ${b}`), a * b, r, a);
  },
  (r) => {
    const b = int(r, 3, 9);
    const x = int(r, 4, 9);
    return num(`g-durch-${b}-${x}`, tr('Wie viel ist {0}?', `${b * x} ÷ ${b}`), x, r);
  },
  (r) => {
    const a = int(r, 26, 78);
    const b = int(r, 15, 67);
    return num(`g-gross-${a}-${b}`, tr('Wie viel ist {0}?', `${a} + ${b}`), a + b, r, oneOf(r, [1, 10]));
  },
];

/** Ab 12: Oberstufe, mit ein paar Denkfallen. */
const TEEN: Raw[] = [
  { id: 't-ball', q: tr('Schläger und Ball kosten zusammen 11 Franken. Der Schläger kostet 10 Franken mehr als der Ball. Was kostet der Ball?'), picture: '🏓', right: '0.50', wrong: ['1.00', '1.50', '0.10'] },
  { id: 't-seerosen', q: tr('Seerosen verdoppeln sich jeden Tag. Am Tag 30 ist der See voll. An welchem Tag war er halb voll?'), picture: '🪷', right: '29', wrong: ['15', '20', '28'] },
  { id: 't-katzen', q: tr('3 Katzen fangen in 3 Minuten 3 Mäuse. Wie viele Minuten brauchen 100 Katzen für 100 Mäuse?'), picture: '🐈', right: '3', wrong: ['1', '33', '100'] },
  { id: 't-monate', q: tr('Wie viele Monate haben mindestens 28 Tage?'), picture: '📅', right: '12', wrong: ['1', '2', '11'] },
  { id: 't-rennen', q: tr('Du überholst in einem Rennen die Person auf Platz 2. Auf welchem Platz bist du jetzt?'), picture: '🏃', right: '2', wrong: ['1', '3', '4'] },
  { id: 't-fibonacci', q: tr('Welche Zahl kommt als Nächstes?'), picture: '1, 1, 2, 3, 5, 8, ?', right: '13', wrong: ['11', '12', '16'] },
  { id: 't-gold', q: tr('Welches chemische Zeichen hat Gold?'), picture: '🥇', right: 'Au', wrong: ['Go', 'Ag', 'Gd'] },
  { id: 't-jupiter', q: tr('Welcher Planet in unserem Sonnensystem ist der grösste?'), picture: '🪐', right: tr('Jupiter'), wrong: [tr('Saturn'), tr('Erde'), tr('Neptun')] },
  { id: 't-licht', q: tr('Wie lange braucht das Licht von der Sonne bis zur Erde?'), picture: '☀️', right: tr('Rund 8 Minuten'), wrong: [tr('Rund 1 Sekunde'), tr('Rund 1 Stunde'), tr('Rund 1 Tag')] },
  { id: 't-winkel', q: tr('Wie gross ist die Winkelsumme in einem Dreieck?'), picture: '📐', right: '180°', wrong: ['90°', '270°', '360°'] },
  { id: 't-mauer', q: tr('In welchem Jahr fiel die Berliner Mauer?'), right: '1989', wrong: ['1979', '1985', '1999'] },
  { id: 't-insulin', q: tr('Welches Organ stellt Insulin her?'), right: tr('Die Bauchspeicheldrüse'), wrong: [tr('Die Leber'), tr('Die Niere'), tr('Das Herz')] },
  { id: 't-canberra', q: tr('Wie heisst die Hauptstadt von Australien?'), picture: '🦘', right: 'Canberra', wrong: ['Sydney', 'Melbourne', 'Perth'] },
  { id: 't-zelle', q: tr('Wo in einer Tierzelle liegt der grösste Teil der DNA?'), picture: '🧬', right: tr('Im Zellkern'), wrong: [tr('In der Zellhaut'), tr('Im Blut'), tr('Im Zellplasma')] },
];
const TEEN_GEN: ((r: Rand) => Raw)[] = [
  (r) => {
    const p = oneOf(r, [15, 20, 25, 30, 40]);
    const n = 20 * int(r, 3, 12);
    return num(`g-prozent-${p}-${n}`, tr('Wie viel sind {0} % von {1}?', p, n), (p * n) / 100, r, 3);
  },
  (r) => {
    const a = int(r, 3, 8);
    const x = int(r, 4, 12);
    const b = int(r, 3, 15);
    return num(`g-gleichung-${a}-${x}-${b}`, tr('Wie gross ist x?'), x, r, 1, `${a}x + ${b} = ${a * x + b}`);
  },
  (r) => {
    const n = int(r, 11, 16);
    return num(`g-quadrat-${n}`, tr('Wie viel ist {0}?', `${n}²`), n * n, r, 6);
  },
];

const BANK: Record<AgeBand, { fixed: Raw[]; made: ((r: Rand) => Raw)[] }> = {
  '3-5': { fixed: SMALL, made: SMALL_GEN },
  '6-8': { fixed: PRIMARY, made: PRIMARY_GEN },
  '9-11': { fixed: MIDDLE, made: MIDDLE_GEN },
  '12+': { fixed: TEEN, made: TEEN_GEN },
};

/** Nächstes Rätsel: zwei von fünf sind frisch gerechnet, kürzlich gestellte kommen nicht nochmals. */
export function pickRiddle(band: AgeBand, recent: string[] = [], rand: Rand = Math.random): Riddle {
  const { fixed, made } = BANK[band];
  const fresh = fixed.filter((x) => !recent.includes(x.id));
  let raw = rand() < 0.4 || fresh.length === 0 ? oneOf(rand, made)(rand) : oneOf(rand, fresh);
  if (recent.includes(raw.id) && fresh.length > 0) raw = oneOf(rand, fresh);
  return { id: raw.id, q: raw.q, picture: raw.picture ?? null, options: shuffle([raw.right, ...raw.wrong], rand), answer: raw.right };
}

/** Für Tests: alle festen Rätsel. */
export const fixedRiddles = (band: AgeBand): Raw[] => BANK[band].fixed;

// Pro Gerät gemerkt, welche Rätsel ein Kind zuletzt hatte
const KEEP = 10;
const store = () => (globalThis as { localStorage?: Storage }).localStorage;
export function recentRiddles(kidId: string): string[] {
  try {
    return (store()?.getItem(`kid-riddles:${kidId}`) ?? '').split('|').filter(Boolean);
  } catch {
    return [];
  }
}
export function rememberRiddle(kidId: string, id: string): void {
  try {
    store()?.setItem(`kid-riddles:${kidId}`, [id, ...recentRiddles(kidId).filter((x) => x !== id)].slice(0, KEEP).join('|'));
  } catch {
    // Speicher nicht verfügbar: dann kann sich ein Rätsel wiederholen
  }
}

/**
 * Nutzertest R2 E26: Das offene Rätsel bleibt, bis es gelöst ist. Sonst blättert ein Kind mit «Später»
 * und neu Öffnen so lange, bis ein leichtes kommt. Neu gibt es erst nach den Fehlversuchen.
 */
export function openRiddle(kidId: string, band: AgeBand, rand: Rand = Math.random): Riddle {
  const key = `kid-riddle-open:${kidId}`;
  try {
    const saved = JSON.parse(store()?.getItem(key) ?? 'null') as { band: AgeBand; riddle: Riddle } | null;
    if (saved && saved.band === band && saved.riddle?.id && Array.isArray(saved.riddle.options)) return saved.riddle;
  } catch {
    // kaputter Eintrag: neu wählen
  }
  return keepRiddle(kidId, band, pickRiddle(band, recentRiddles(kidId), rand));
}
export function keepRiddle(kidId: string, band: AgeBand, riddle: Riddle): Riddle {
  try {
    store()?.setItem(`kid-riddle-open:${kidId}`, JSON.stringify({ band, riddle }));
  } catch {
    // ohne Speicher eben ein neues beim nächsten Mal
  }
  return riddle;
}
export function clearOpenRiddle(kidId: string): void {
  try {
    store()?.removeItem(`kid-riddle-open:${kidId}`);
  } catch {
    // nichts zu tun
  }
}
