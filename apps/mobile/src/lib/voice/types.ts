/**
 * Sprachbefehle (spec 27): gemeinsame Sprache zwischen App, eingebauter Erkennung (local.ts) und KI (netlify/functions/voice.mts).
 * Beide liefern dieselben Aktionen; ausgeführt wird nur, was clean.ts geprüft hat.
 */
import type { Category, Effort, RepeatUnit } from '../tasks';
import type { CashCategory } from '../kasse';

export type Repeat = { unit: RepeatUnit; every: number; weekdays: number[] };

export const SCREENS = ['start', 'tasks', 'todo', 'shopping', 'finances', 'projects', 'kids', 'thanks', 'absence', 'members', 'stats', 'settings', 'help'] as const;
export type VoiceScreen = (typeof SCREENS)[number];

/**
 * Dieselben Schlüssel wie CATEGORIES (tasks.ts) und CASH_CATEGORIES (kasse.ts), hier ohne Texte: die Server-Funktion soll
 * die Übersetzungen und damit Expo nicht mitladen. voice.test.ts prüft, dass sie gleich bleiben.
 */
export const CATEGORY_KEYS: Category[] = ['kitchen', 'cleaning', 'tidying', 'laundry', 'shopping', 'waste', 'children', 'vehicle', 'house', 'heating', 'garden', 'plants', 'pets', 'planning', 'family', 'other'];
export const CASH_KEYS: CashCategory[] = ['groceries', 'household', 'rent', 'energy', 'telecom', 'fees', 'insurance', 'mobility', 'kids', 'leisure', 'health', 'renovation', 'other'];

export type VoiceAction =
  | {
      type: 'create_task';
      title: string;
      /** Schlüssel der Personen (m1 …); leer = offen */
      who: string[];
      /** mehrere Personen: der Reihe nach statt gemeinsam */
      in_turn: boolean;
      repeat: Repeat;
      due: string | null;
      priority: 1 | 2 | 3 | null;
      category: Category;
      effort: Effort;
    }
  | {
      type: 'update_task';
      task: string;
      /** leer = unverändert */
      title: string;
      /** null = unverändert, leer = offen für alle */
      who: string[] | null;
      in_turn: boolean;
      due: string | null;
      repeat: Repeat | null;
      priority: 1 | 2 | 3 | null;
    }
  | { type: 'complete_task'; task: string; who: string | null }
  | { type: 'skip_task'; task: string }
  | { type: 'delete_task'; task: string }
  | { type: 'log_done'; title: string; who: string | null; category: Category; effort: Effort }
  | { type: 'add_shopping'; items: string[] }
  | { type: 'check_shopping'; items: string[] }
  | { type: 'remove_shopping'; items: string[] }
  | { type: 'add_todo'; titles: string[] }
  | { type: 'expense'; title: string; amount: number | null; category: CashCategory }
  | { type: 'open'; screen: VoiceScreen };

export type VoiceResult = {
  actions: VoiceAction[];
  /** Antwort auf eine Frage oder kurzer Hinweis, was nicht geht */
  say: string;
  /** Rückfrage, wenn etwas unklar ist */
  question: string;
};

/** Was die App zum Verstehen mitgibt. Kurze Schlüssel statt Datenbank-Ids. */
export type VoiceContext = {
  today: string;
  lang: 'de' | 'fr' | 'en';
  /** Schlüssel der sprechenden Person */
  me: string;
  members: { key: string; name: string; child: boolean }[];
  tasks: { key: string; title: string; due: string | null; who: string[]; repeat: string }[];
  shopping: { key: string; title: string }[];
  /** Private To-do-Liste vorhanden */
  todo: boolean;
  /** Bereich Finanzen eingeschaltet */
  finances: boolean;
};

export type VoiceRequest = {
  text: string;
  context: VoiceContext;
  /** Direkt davor Gesagtes, für «nein, doch am Freitag» oder die Antwort auf eine Rückfrage */
  previous: { text: string; done: string[]; question: string } | null;
};

export const MAX_TEXT = 800;
export const MAX_TASKS = 150;
export const MAX_SHOPPING = 100;
