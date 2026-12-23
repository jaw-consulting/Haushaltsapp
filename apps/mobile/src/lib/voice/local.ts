/**
 * Eingebaute Erkennung ohne KI (spec 27): für «Ohne KI», ohne Netz oder wenn die KI nicht antwortet.
 * Versteht einfache Sätze auf Deutsch, Einkauf und Erledigtes auch auf Französisch und Englisch. Reine Logik, testbar.
 */
import { guessCategory } from '../guess';
import { parseQuick } from '../quick-add';
import { tr } from '../../i18n';
import { findBest } from './match';
import type { VoiceAction, VoiceContext, VoiceResult, VoiceScreen } from './types';

const SCREEN_WORDS: [RegExp, VoiceScreen][] = [
  [/einkauf|poschti|shopping|courses/i, 'shopping'],
  [/to-?\s?do/i, 'todo'],
  [/finanz|kasse|geld|ausgaben|finance|dépenses|expenses/i, 'finances'],
  [/projekt|bauplan|umbau|proje[ct]/i, 'projects'],
  [/kinder|kids|enfants/i, 'kids'],
  [/danke|merci|thanks/i, 'thanks'],
  [/ferien|abwesen|absen[ct]e|holiday/i, 'absence'],
  [/mitglied|personen|members|membres/i, 'members'],
  [/statistik|statisti|stats/i, 'stats'],
  [/einstellung|settings|réglages/i, 'settings'],
  [/hilfe|support|help|aide/i, 'help'],
  [/ämtli|aufgaben|tasks|chores|tâches/i, 'tasks'],
  [/start|home|accueil/i, 'start'],
];

const LEAD = /^(?:(?:hey|hallo|also|ähm?|okay|ok|bitte|dann|und|noch|ausserdem|kannst du|könntest du|ich möchte(?: gern(?:e)?)?|ich will|ich muss|wir müssen|please|s'il te plaît)[\s,]+)+/i;
const NEW_TASK = /^(?:(?:erstell\w*|mach\w*|leg\w*|füg\w*|neu\w*|add|create|ajoute)\s+)?(?:mir\s+)?(?:(?:ein|eine|einen|a|an|une?)\s+)?(?:(?:neu\w*|new|nouvelle)\s+)?(?:ämtli|ämtchen|amtli|aufgabe|task|chore|tâche)(?:\s+(?:an|hinzu))?[\s:,]+/i;

function splitItems(s: string): string[] {
  return s
    .split(/\s*,\s*|\s+(?:und|sowie|and|et)\s+/i)
    .map((x) => x.replace(/^(?:noch|bitte|auch|etwas|some|du|de la|des)\s+/i, '').trim())
    .filter(Boolean);
}

/** Sätze und «und dann …» trennen; ein einfaches «und» kann zum Titel oder zur Einkaufsliste gehören. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=\p{L}{2})[.!?;]+\s+|\s+(?:und dann|und danach|und ausserdem|ausserdem|and then|et puis)\s+/iu)
    .map((s) => s.trim().replace(/[.!;]+$/, ''))
    .filter(Boolean);
}

export function understandLocal(text: string, ctx: VoiceContext): VoiceResult {
  const out: VoiceResult = { actions: [], say: '', question: '' };
  const names = ctx.members.map((m) => m.name);

  const pick = (said: string): string | null => {
    const { hit, many } = findBest(said, ctx.tasks);
    if (hit) return hit.key;
    if (many.length > 1) out.question = tr('Welches meinst du: {0}?', many.slice(0, 4).map((m) => `«${m.title}»`).join(', '));
    else out.say = tr('«{0}» habe ich nicht gefunden.', said);
    return null;
  };

  for (const part of splitSentences(text)) {
    const s = part.replace(LEAD, '').trim();
    const a = clause(s);
    if (a) out.actions.push(...a);
  }
  if (out.actions.length === 0 && !out.say && !out.question) out.say = tr('Das habe ich nicht verstanden. Sag zum Beispiel «Bad putzen jeden Montag».');
  return out;

  function clause(s: string): VoiceAction[] | null {
    let m: RegExpMatchArray | null;
    if (!s) return null;

    // Bereich öffnen
    if ((m = s.match(/^(?:öffne|zeig\w*(?: mir)?|geh\w*(?: zu[rm]?| in)?|open|show(?: me)?|ouvre|montre(?:-moi)?)\s+(.+)$/i))) {
      const hit = SCREEN_WORDS.find(([re]) => re.test(m![1]));
      if (hit) return [{ type: 'open', screen: hit[1] }];
    }
    // Einkaufsliste
    if (
      (m = s.match(/^(?:setz\w*|schreib\w*|tu\w*|pack\w*|füg\w*|nimm|put|add|mets|ajoute)?\s*(.+?)\s+(?:auf|zu[rm]?|on|to|sur)\s+(?:die|der|unsere[r]?|meine[r]?|the|my|our|la|ma|notre)?\s*(?:einkaufsliste|einkaufszettel|poschtiliste|liste|shopping list|list|liste de courses)\b.*$/i)) ||
      (m = s.match(/^(?:einkaufsliste|einkauf|shopping list)[\s:,]+(.+)$/i)) ||
      (m = s.match(/^(?:wir brauchen|ich brauche|es fehl(?:t|en)|we need|il faut)\s+(.+)$/i))
    )
      return [{ type: 'add_shopping', items: splitItems(m[1]) }];
    // Ausgabe: Betrag und Franken
    if (ctx.finances && (m = s.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:franken|chf|stutz|fr\.?|francs?)(?=\s|$)/i)) && /ausgegeben|bezahlt|gekostet|zahlt|ausgabe|kostet|spent|paid|dépensé|payé/i.test(s)) {
      const title = s
        .replace(m[0], ' ')
        .replace(/ausgegeben|bezahlt|gekostet|ausgabe|spent|paid|dépensé|payé/gi, ' ')
        .replace(/^\s*(?:ich habe?|wir haben|i|we|j'ai)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^(?:für|bei|im|in der|am|for|at|pour|chez)\s+/i, '');
      return [{ type: 'expense', title, amount: Number(m[1].replace(',', '.')), category: /migros|coop|lidl|aldi|denner|volg|lebensmittel|einkauf/i.test(title) ? 'groceries' : 'other' }];
    }
    // Gekauft
    if ((m = s.match(/^(?:ich habe?|wir haben)?\s*(.+?)\s+(?:ist |sind )?(?:gekauft|eingekauft)$/i))) {
      const keys = splitItems(m[1]).map((x) => findBest(x, ctx.shopping).hit?.key).filter((k): k is string => !!k);
      if (keys.length) return [{ type: 'check_shopping', items: keys }];
      out.say = tr('«{0}» habe ich nicht gefunden.', m[1]);
      return null;
    }
    // Löschen
    if ((m = s.match(/^(?:lösch\w*|entfern\w*|delete|remove|supprime)\s+(.+)$/i))) {
      const said = m[1].replace(/^(?:das|the|le)?\s*(?:ämtli|task|chore)\s+/i, '');
      const key = pick(said);
      return key ? [{ type: 'delete_task', task: key }] : null;
    }
    // Verschieben
    if ((m = s.match(/^(?:verschieb\w*|schieb\w*|verleg\w*)\s+(.+?)\s+auf\s+(.+)$/i))) {
      const when = parseQuick(`x ${/^(?:morgen|übermorgen|heute|nächste)/i.test(m[2]) ? m[2] : `am ${m[2].replace(/^(?:den|nächsten)\s+/i, '')}`}`, ctx.today);
      if (when.found.length === 0) {
        out.say = tr('Das Datum habe ich nicht verstanden.');
        return null;
      }
      const key = pick(m[1]);
      return key ? [{ type: 'update_task', task: key, title: '', who: null, in_turn: false, due: when.due_on, repeat: null, priority: null }] : null;
    }
    // Erledigt: auf der Liste abhaken, sonst eintragen
    if (
      (m = s.match(/^(?:ich habe?|hab)\s+(.+?)\s*(?:gemacht|erledigt|fertig)$/i)) ||
      (m = s.match(/^ich habe?\s+(.+\sge\p{L}{3,}t)$/iu)) ||
      (m = s.match(/^(?:hak\w*)\s+(.+?)\s+ab$/i)) ||
      (m = s.match(/^(.+?)\s+(?:ist\s+)?(?:erledigt|abhaken|gemacht|fertig|done|fait)$/i))
    ) {
      const { hit, many } = findBest(m[1], ctx.tasks);
      if (hit) return [{ type: 'complete_task', task: hit.key, who: null }];
      if (many.length > 1) return pick(m[1]) ? [] : null;
      const title = m[1].replace(/^(?:das|die|den|der)\s+/i, '');
      return [{ type: 'log_done', title, who: null, category: guessCategory(title) ?? 'other', effort: 's' }];
    }
    // Private To-do-Liste
    if ((m = s.match(/^(?:(?:neues?|new)\s+)?(?:to-?\s?do|notier\w*(?: mir)?|merk\w* dir)[\s:,]+(.+)$/i)) || (m = s.match(/^(?:setz\w*|schreib\w*)?\s*(.+?)\s+auf (?:die|meine) to-?\s?do(?:[- ]?liste)?$/i))) {
      if (ctx.todo) return [{ type: 'add_todo', titles: [m[1]] }];
      out.say = tr('Die To-do-Liste gibt es noch nicht.');
      return null;
    }
    // Fragen beantwortet nur die KI
    if (/\?$/.test(s) || /^(?:was|wer|wann|wie|welche\w*|wo|warum|what|who|when|how|qui|quand|quel\w*)\s/i.test(s)) {
      out.say = tr('Fragen kann ich nur mit KI beantworten.');
      return null;
    }

    // Sonst: neues Ämtli
    const body = s.replace(NEW_TASK, '');
    const q = parseQuick(body, ctx.today, names);
    if (!q.title) return null;
    const who = ctx.members.find((x) => x.name === q.assignee)?.key ?? (/\b(?:für mich|ich muss)\b/i.test(part(text, s)) ? ctx.me : null);
    const title = q.title.replace(/\s*\bfür mich\b/i, '').trim() || q.title;
    // Lange Erzählungen nicht als ein einziges Ämtli anlegen
    if (title.split(' ').length > 7) {
      out.say = tr('Das war zu lang für mich. Sag es bitte in kurzen Sätzen.');
      return null;
    }
    const weekday = q.repeat_unit === 'week' && /(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch/i.test(q.found.join(' '));
    return [
      {
        type: 'create_task',
        title,
        who: who ? [who] : [],
        in_turn: false,
        repeat: { unit: q.repeat_unit, every: q.repeat_every, weekdays: weekday ? [isoWeekday(q.due_on)] : [] },
        due: q.due_on,
        priority: /\b(?:sehr |extrem |ganz )?wichtig\b/i.test(s) ? 1 : null,
        category: guessCategory(title) ?? 'other',
        effort: 's',
      },
    ];
  }
}

/** Satz inklusive Anfang («ich muss …»), aus dem `s` stammt */
function part(text: string, s: string): string {
  return splitSentences(text).find((p) => p.endsWith(s)) ?? s;
}

function isoWeekday(iso: string): number {
  return ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}
