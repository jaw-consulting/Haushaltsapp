import { tr } from '../i18n';
export const MILESTONES = [25, 50, 75, 100] as const;

/** Text für die Feier (A7). Neutral und für alle gleich. */
export function celebrationText(percent: number, title: string): string {
  if (percent >= 100) return tr('Geschafft! «{0}» ist erreicht. 🎉', title);
  return tr('{0} % von «{1}» geschafft! 🎉', percent, title);
}

/** Meilensteine, die in den letzten `days` Tagen erreicht wurden: höchster zuerst. */
export function recentMilestones<T extends { percent: number; reached_at: string }>(list: T[], now: Date, days = 3): T[] {
  const since = now.getTime() - days * 86_400_000;
  return list.filter((m) => new Date(m.reached_at).getTime() >= since).sort((a, b) => b.percent - a.percent);
}
