import { addDays, isoDate, weekStart } from './tasks';
import { tr } from '../i18n';

/** E-B: Team-Ziel statt Wettkampf. Punkte des ganzen Haushalts pro Woche (Montag bis Sonntag). */
export function pointsByWeek(completions: { points: number; completed_at: string }[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const c of completions) {
    const w = weekStart(isoDate(new Date(c.completed_at)));
    map.set(w, (map.get(w) ?? 0) + Number(c.points));
  }
  return map;
}

/** Wochen in Folge mit erreichtem Ziel. Die laufende Woche zählt erst, wenn sie geschafft ist. */
export function streak(byWeek: Map<string, number>, target: number, thisWeek: string): number {
  let n = (byWeek.get(thisWeek) ?? 0) >= target ? 1 : 0;
  let w = addDays(thisWeek, -7);
  while ((byWeek.get(w) ?? 0) >= target) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

/** Vorschlag fürs Wochenziel: knapp unter dem Schnitt der letzten vier ganzen Wochen, sonst 20. */
export function suggestTarget(byWeek: Map<string, number>, thisWeek: string): number {
  const past = [1, 2, 3, 4].map((i) => byWeek.get(addDays(thisWeek, -7 * i)) ?? 0).filter((p) => p > 0);
  if (!past.length) return 20;
  const avg = past.reduce((s, p) => s + p, 0) / past.length;
  return Math.max(5, Math.round((avg * 0.9) / 5) * 5);
}

export const REWARD_IDEAS = ['Pizza-Abend', tr('Glace essen'), tr('Filmabend'), tr('Ausflug am Sonntag'), tr('Brunch'), tr('Spielabend')];
const REWARD_ICONS = ['🍕', '🍦', '🎬', '🌲', '🥐', '🎲'];
/** Richtung A: Bild zur Belohnung (Start-Karte, Auswahl). Eigene Ideen bekommen das Glas. */
export function rewardEmoji(reward: string | null | undefined): string {
  const i = REWARD_IDEAS.indexOf(reward?.trim() ?? '');
  if (i >= 0) return REWARD_ICONS[i];
  if (/pizza/i.test(reward ?? '')) return '🍕';
  return '🫙';
}

export type WeekCard = {
  done: number;
  points: number;
  target: number;
  reached: boolean;
  thanks: number;
  /** T7: Danke der Woche als Highlights (z. B. "Papi dankt Mami: Bett gemacht") */
  thanksHighlights?: string[];
  streak: number;
  topRooms: string[];
  reward: string | null;
};

/** Sonntags-Karte "Eure Woche" als Text zum Teilen. */
export function weekShareText(c: WeekCard, household: string): string {
  const lines = [
    tr('🏠 Eure Woche · {0}', household),
    tr('✅ {0} Ämtli erledigt ({1} % vom gemeinsamen Ziel)', c.done, Math.min(100, Math.round((c.points / Math.max(1, c.target)) * 100))),
  ];
  if (c.reached && c.reward) lines.push(`🎉 Ziel geschafft: ${c.reward}!`);
  if (c.streak > 1) lines.push(`🔥 ${c.streak} Wochen in Folge`);
  if (c.thanks) lines.push(`💚 ${c.thanks} Dankeschön verteilt`);
  for (const h of c.thanksHighlights ?? []) lines.push(`   ${h}`);
  if (c.topRooms.length) lines.push(`✨ Am meisten gemacht: ${c.topRooms.join(', ')}`);
  return lines.join('\n');
}

/** Die Karte erscheint am Wochenende (Samstag und Sonntag) und am Montag als Rückblick. */
export function showWeekCard(today: Date): 'this' | 'last' | null {
  const d = today.getDay();
  return d === 0 || d === 6 ? 'this' : d === 1 ? 'last' : null;
}
