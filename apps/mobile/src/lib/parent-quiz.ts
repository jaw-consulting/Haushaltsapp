/** spec 21 K2, geändert 2026-12-22 (Jamal: kein Mathe): Fremdwörter, die Erwachsene kennen und Kinder nicht. */
import { tr } from '../i18n';

export type QuizWord = { q: string; right: string; wrong: string[] };
export const QUIZ: QuizWord[] = [
  { q: tr('Was heisst «obsolet»?'), right: tr('Veraltet'), wrong: [tr('Riesig'), tr('Lecker'), tr('Geheim')] },
  { q: tr('Was ist eine Hypothek?'), right: tr('Ein Kredit fürs Haus'), wrong: [tr('Ein Laden für Medikamente'), tr('Eine Brücke'), tr('Ein Musikinstrument')] },
  { q: tr('Was bedeutet Inflation?'), right: tr('Alles wird teurer'), wrong: [tr('Ein Reifen platzt'), tr('Man hat Grippe'), tr('Man fliegt weg')] },
  { q: tr('Was heisst «ambivalent»?'), right: tr('Zwiespältig'), wrong: [tr('Sehr schnell'), tr('Gut gelaunt'), tr('Aus Holz')] },
  { q: tr('Was ist Prokrastination?'), right: tr('Dinge aufschieben'), wrong: [tr('Zähne richten'), tr('Pflanzen züchten'), tr('Tief schlafen')] },
  { q: tr('Was heisst «redundant»?'), right: tr('Mehrfach vorhanden'), wrong: [tr('Knallrot'), tr('Kugelrund'), tr('Weit weg')] },
  { q: tr('Was heisst «kulant»?'), right: tr('Entgegenkommend'), wrong: [tr('Eiskalt'), tr('Neugierig'), tr('Wasserdicht')] },
  { q: tr('Was ist die Franchise bei der Krankenkasse?'), right: tr('Was man selbst bezahlt'), wrong: [tr('Der Name der Ärztin'), tr('Ein Pflaster'), tr('Die Farbe der Karte')] },
  { q: tr('Was heisst «amortisieren»?'), right: tr('Schulden abzahlen'), wrong: [tr('Sich verlieben'), tr('Laut singen'), tr('Den Motor ölen')] },
  { q: tr('Was bedeutet Diskretion?'), right: tr('Verschwiegenheit'), wrong: [tr('Tanzmusik'), tr('Unordnung'), tr('Grosser Hunger')] },
  { q: tr('Was bedeutet Prävention?'), right: tr('Vorbeugung'), wrong: [tr('Vorspeise'), tr('Vorhang'), tr('Vorsprung')] },
  { q: tr('Was ist ein Affront?'), right: tr('Eine Beleidigung'), wrong: [tr('Eine Affenart'), tr('Eine Hauswand'), tr('Ein Gewitter')] },
  { q: tr('Was ist ein Konsens?'), right: tr('Eine Einigung'), wrong: [tr('Ein Konzert'), tr('Eine Konserve'), tr('Ein Witz')] },
  { q: tr('Was ist eine Rendite?'), right: tr('Der Ertrag einer Geldanlage'), wrong: [tr('Ein junges Rentier'), tr('Ein Wettrennen'), tr('Ein Ferienhaus')] },
];

/** So viele richtige Antworten am Stück braucht es: Mit Raten käme ein Kind sonst bei jedem vierten Tipp durch. */
export const QUIZ_NEEDED = 2;

export function pickQuiz(last: string | null, rand: () => number = Math.random): { q: string; right: string; options: string[] } {
  const pool = QUIZ.filter((x) => x.q !== last);
  const { q, right, wrong } = pool[Math.floor(rand() * pool.length)];
  const options = [...wrong];
  options.splice(Math.floor(rand() * (wrong.length + 1)), 0, right);
  return { q, right, options };
}

// Pause nach falschen Antworten: 10, 20, 40, höchstens 60 Sekunden. Gilt auch, wenn das Fenster neu geöffnet wird.
let misses = 0;
let waitUntil = 0;
export function quizWrong(now = Date.now()): void {
  waitUntil = now + Math.min(60, 10 * 2 ** misses) * 1000;
  misses += 1;
}
export function quizPassed(): void {
  misses = 0;
  waitUntil = 0;
}
export const quizWait = (now = Date.now()): number => Math.max(0, Math.ceil((waitUntil - now) / 1000));
