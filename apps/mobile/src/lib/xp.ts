import { tr } from '../i18n';

/**
 * L5: XP für Erwachsene. Abhaken: klein 10, mittel 20, gross 30 XP (= Punkte × 10), "Erledigt eintragen" gleich.
 * Projektarbeit 30 XP pro Stunde. Level n braucht n × 100 XP mehr als Level n−1 (Level 2 ab 100, Level 3 ab 300 …).
 * Alles wird aus dem Verlauf berechnet: bestehende Einträge zählen rückwirkend.
 */
export const XP_PER_POINT = 10;
export const XP_PER_HOUR = 30;

const NAMES = [
  tr('Hausmaus'),
  tr('Ordnungsfuchs'),
  tr('Putzprofi'),
  tr('Waschbär'),
  tr('Küchenchef'),
  tr('Haushaltsheld'),
  tr('Ämtli-Meister'),
  tr('Hauslegende'),
];

export function levelName(level: number): string {
  return tr(NAMES[Math.min(level, NAMES.length) - 1]);
}

/** Gesamte XP, ab der ein Level erreicht ist: 0, 100, 300, 600, 1000 … */
export function levelStart(level: number): number {
  return (100 * level * (level - 1)) / 2;
}

export type LevelInfo = { xp: number; level: number; name: string; into: number; need: number; progress: number };

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  while (xp >= levelStart(level + 1)) level++;
  const into = xp - levelStart(level);
  const need = levelStart(level + 1) - levelStart(level);
  return { xp, level, name: levelName(level), into, need, progress: need ? into / need : 0 };
}

/** XP pro Person aus Erledigtem und Arbeitszeit. */
export function xpByMember(
  completions: { member_id: string | null; points: number }[],
  workLogs: { member_id: string | null; minutes: number }[] = [],
  thanks: { member_id: string; to_member_id: string; recipient_xp: number; giver_xp: number }[] = [],
): Map<string, number> {
  const map = new Map<string, number>();
  const add = (id: string | null, xp: number) => id && map.set(id, (map.get(id) ?? 0) + xp);
  for (const c of completions) add(c.member_id, Number(c.points) * XP_PER_POINT);
  for (const w of workLogs) add(w.member_id, Math.round((w.minutes / 60) * XP_PER_HOUR));
  // T2-T4/T6: Danke-Bonus für Empfänger, 5 XP fürs Hinschauen (Limits prüft die Datenbank)
  for (const t of thanks) {
    add(t.to_member_id, Number(t.recipient_xp) || 0);
    add(t.member_id, Number(t.giver_xp) || 0);
  }
  return map;
}

/** Neues Level seit dem letzten Mal? (für die kleine Feier) */
export function levelUp(prev: number | null, now: number): boolean {
  return prev !== null && now > prev;
}
