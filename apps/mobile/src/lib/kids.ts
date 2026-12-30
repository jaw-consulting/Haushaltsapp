/** Auftrag 12 H6: Kinder-Modus (ohne eigenes Konto, Sterne, Eltern bestätigen). Reine Logik, testbar. */
import { UNHATCHED } from './figures';
import { PETS } from './pets';
import type { AgeBand } from './riddles';
import type { Task } from './supabase';
import { tr } from '../i18n';

export type Kid = { id: string; display_name: string; user_id: string | null; avatar: string | null; age_band: AgeBand | null; is_adult?: boolean };
export const KID_COLUMNS = 'id, display_name, user_id, avatar, age_band, is_adult';

export type KidClaim = {
  id: string;
  task_id: string;
  member_id: string;
  stars: number;
  claimed_at: string;
  confirmed_at: string | null;
  rejected_at: string | null;
};
export const CLAIM_COLUMNS = 'id, task_id, member_id, stars, claimed_at, confirmed_at, rejected_at';

export type KidReward = {
  id: string;
  member_id: string | null;
  title: string;
  emoji: string | null;
  stars: number;
  archived_at: string | null;
};
export const REWARD_COLUMNS = 'id, member_id, title, emoji, stars, archived_at';

/** spec 25: Zeile vorhanden = Rätsel gelöst, Belohnung noch nicht eingelöst. */
export type SolvedRiddle = { reward_id: string; member_id: string };

export type KidStars = { member_id: string; earned: number; spent: number; pending: number };

/** Bilder zur Auswahl = die neun Tiere (spec 22 T1). Ältere Bilder wie 🚀 bleiben gültig, bis das Kind ein Tier wählt. */
export const AVATARS = PETS.map((p) => p.emoji);

export const REWARD_IDEAS: { title: string; emoji: string; stars: number }[] = [
  { title: tr('Glace'), emoji: '🍦', stars: 10 },
  { title: tr('Länger aufbleiben'), emoji: '🌙', stars: 15 },
  { title: tr('Film aussuchen'), emoji: '🎬', stars: 20 },
  { title: tr('Ausflug aussuchen'), emoji: '🏞️', stars: 40 },
];

/** Gewähltes Bild, sonst das Ei: so sieht das Kind überall gleich aus. */
export const avatarOf = (k: Pick<Kid, 'avatar'>): string => k.avatar || UNHATCHED;

export const starsFor = (effort: Task['effort']): number => ({ s: 1, m: 2, l: 3 })[effort] ?? 1;

/** Ämtli des Kindes für heute (fällig oder überfällig), mit Zustand "gemeldet". */
export function kidTasks(tasks: Task[], kidId: string, today: string, claims: KidClaim[]): { task: Task; claimed: boolean }[] {
  const open = new Set(claims.filter((c) => !c.confirmed_at && !c.rejected_at).map((c) => c.task_id));
  return tasks
    // Auch «Gemeinsam» mit dem Kind (assignment all, Kind in rotation_ids), nicht nur Ämtli nur fürs Kind
    .filter((t) => (t.assignee_id === kidId || (t.assignment === 'all' && (t.rotation_ids ?? []).includes(kidId))) && !t.done_at && !t.archived_at && t.due_on != null && t.due_on <= today)
    .sort((a, b) => Number(open.has(a.id)) - Number(open.has(b.id)) || (a.due_on ?? '').localeCompare(b.due_on ?? ''))
    .map((task) => ({ task, claimed: open.has(task.id) }));
}

export function balance(stars: KidStars[], kidId: string): { have: number; pending: number } {
  const s = stars.find((x) => x.member_id === kidId);
  return { have: s ? Number(s.earned) - Number(s.spent) : 0, pending: s ? Number(s.pending) : 0 };
}

/** Belohnungen für ein Kind (eigene und für alle), günstigste zuerst, mit Fortschritt 0..1. */
export function rewardsFor(
  rewards: KidReward[],
  kidId: string,
  have: number,
  solved: SolvedRiddle[] = [],
): { reward: KidReward; progress: number; ready: boolean; solved: boolean }[] {
  const done = new Set(solved.filter((x) => x.member_id === kidId).map((x) => x.reward_id));
  return rewards
    .filter((r) => !r.archived_at && (r.member_id === null || r.member_id === kidId))
    .sort((a, b) => a.stars - b.stars)
    .map((reward) => ({ reward, progress: Math.min(1, have / reward.stars), ready: have >= reward.stars, solved: done.has(reward.id) }));
}

export function openClaims(claims: KidClaim[]): KidClaim[] {
  return claims.filter((c) => !c.confirmed_at && !c.rejected_at).sort((a, b) => a.claimed_at.localeCompare(b.claimed_at));
}
