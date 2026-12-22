import { searchLibrary, type LibraryTemplate } from './library';

/**
 * spec 17 V10/V11: Support-Chat ohne KI. Stichwortsuche über die FAQ, tolerant bei Tippfehlern und Umlauten,
 * dazu die Befehle "#feedback …" und "tutorial". Reine Logik, testbar.
 */

export type Faq = { nr: number; section: string | null; question: string; keywords: string; answer: string; button: string | null };

/** Klein, ohne Akzente, Umlaute auch als ae/oe/ue gleich ("Wäsche" = "waesche" = "wasche"), ohne Satzzeichen. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .replace(/[^a-z0-9#]+/g, ' ')
    .trim();
}

const STOP = new Set(
  'ja je wo du er es am um zu im in an ob so da der die das ein eine einer einen und oder wie was wo wer ich du er sie es wir ihr mein meine dein deine kann konnen muss ist sind bei mit von fur auf im in an zu den dem des nicht noch auch man mir mich dir dich hat habe wird werden gibt geht the a an is how what can le la les un une de des et est comment je'.split(
    ' ',
  ),
);

function words(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

/** Levenshtein-Abstand, früh abgebrochen ab `max + 1`. */
export function distance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Wie gut passt ein Suchwort zu einem Wort der FAQ? 1 = gleich, weniger bei Anfang/Tippfehler. */
function wordScore(q: string, t: string): number {
  if (q === t) return 1;
  if (t.startsWith(q) && q.length >= 4) return 0.8;
  if (q.startsWith(t) && t.length >= 5) return 0.7;
  // Teil eines zusammengesetzten Worts ("putzplan" in "wochenputzplan")
  if (q.length >= 5 && t.includes(q)) return 0.6;
  const allowed = q.length >= 8 ? 2 : q.length >= 5 ? 1 : 0;
  if (allowed && distance(q, t, allowed) <= allowed) return 0.7;
  return 0;
}

type Indexed = { faq: Faq; strong: string[]; weak: string[] };

export function indexFaq(list: Faq[]): Indexed[] {
  return list.map((faq) => ({
    faq,
    strong: [...new Set([...words(faq.question), ...words(faq.keywords)])],
    weak: [...new Set(words(faq.answer))],
  }));
}

/** Wörter der Frage ohne Füllwörter (für die Vorlagen-Suche). */
export function keywordsOf(query: string): string[] {
  return words(query).filter(
    (w) => !['amtli', 'aufgabe', 'eintragen', 'anlegen', 'erstellen', 'machen', 'tache', 'chore', 'task'].includes(w),
  );
}

/**
 * Vorlagen zu einem Stichwort der Frage ("Wäsche" -> "Wäsche waschen", ...). Nur Wörter ab 4 Zeichen,
 * die ein ganzes Wort im Vorlagentitel sind (ab 5 Zeichen auch der Wortanfang), damit "lade" nicht "Laden" findet. Höchstens 3.
 */
export function templatesFor(query: string, limit = 3): LibraryTemplate[] {
  const out = new Map<string, LibraryTemplate>();
  for (const kw of keywordsOf(query)) {
    if (kw.length < 4) continue;
    for (const t of searchLibrary(kw, limit)) {
      const parts = t.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[\s/(),-]+/);
      if (parts.some((p) => p === kw || (kw.length >= 5 && p.startsWith(kw)))) out.set(t.id, t);
    }
  }
  return [...out.values()].slice(0, limit);
}

/** Beste Antworten zuerst. Leere Liste, wenn nichts genug passt. */
export function searchFaq(query: string, index: Indexed[], limit = 3): Faq[] {
  const q = words(query);
  if (q.length === 0) return [];
  const scored = index.map((x) => {
    let score = 0;
    for (const w of q) {
      let best = 0;
      for (const t of x.strong) best = Math.max(best, wordScore(w, t) * 2);
      if (best < 2) for (const t of x.weak) best = Math.max(best, wordScore(w, t) * 0.6);
      score += best;
    }
    return { faq: x.faq, score: score / q.length };
  });
  return scored
    .filter((s) => s.score >= 0.9)
    .sort((a, b) => b.score - a.score || a.faq.nr - b.faq.nr)
    .slice(0, limit)
    .map((s) => s.faq);
}

export type Command = { kind: 'feedback'; message: string } | { kind: 'tutorial' } | { kind: 'question'; text: string };

/** "#feedback Text" geht ans Team, "tutorial" startet den Rundgang, alles andere ist eine Frage. */
export function parseCommand(input: string): Command {
  const text = input.trim();
  const fb = /^#\s*feed\s*back\b[\s:,-]*/i.exec(text);
  if (fb) return { kind: 'feedback', message: text.slice(fb[0].length).trim() };
  if (/^(tutorial|tutoriel|rundgang|einführung|einfuhrung|tour)[.!]?$/i.test(text)) return { kind: 'tutorial' };
  return { kind: 'question', text };
}

/** Knöpfe in den FAQ-Antworten: Sprung an die passende Stelle der App. */
export const FAQ_ROUTES: Record<string, string> = {
  Abwesenheit: '/absence',
  Aufteilung: '/shares',
  Auto: '/savings?tab=auto',
  'Aus Vorlagen': '/setup',
  'App installieren': '/install',
  'Danke sagen': '/thanks',
  Einkauf: '/shopping',
  Einladen: '/invite',
  'Erledigt eintragen': '/log-done',
  Export: '/export',
  Fixkosten: '/kasse/recurring',
  'Haushalt Plus': '/plus',
  Haushaltskasse: '/savings',
  Kindermodus: '/kids',
  'Neues Ämtli': '/task/edit',
  'Person hinzufügen': '/add-person',
  Projekte: '/projects',
  Sparziele: '/savings',
  Statistik: '/stats',
  Vorlagen: '/setup',
  Wochenbilanz: '/week',
  'Tutorial starten': 'tutorial',
};
