import { tr } from '../i18n';

/** spec 16: ein Danke, eine Herz-Nachricht oder ein geschenkter Stern. */
export type ThanksKind = 'thanks' | 'bonus' | 'heart' | 'star';
export type ThanksRow = {
  id: string;
  completion_id: string | null;
  member_id: string;
  to_member_id: string;
  kind: ThanksKind;
  title: string | null;
  note: string | null;
  recipient_xp: number;
  giver_xp: number;
  rejected_at: string | null;
  created_at: string;
};
export const THANKS_COLUMNS =
  'id, completion_id, member_id, to_member_id, kind, title, note, recipient_xp, giver_xp, rejected_at, created_at';

type Named = { id: string; display_name: string };
const nameOf = (members: Named[], id: string, meId?: string | null) =>
  id === meId ? tr('Du') : (members.find((m) => m.id === id)?.display_name ?? tr('Jemand'));

/** Eine Zeile für die Danke-Wand, z. B. "Papi dankt Mami: Bett gemacht". */
export function thanksLine(t: ThanksRow, members: Named[], meId?: string | null): string {
  const from = nameOf(members, t.member_id, meId);
  const toMe = t.to_member_id === meId;
  const to = nameOf(members, t.to_member_id);
  if (t.kind === 'heart') return toMe ? tr('{0} schickt dir ein Herz', from) : tr('{0} schickt {1} ein Herz', from, to);
  if (t.kind === 'star') return tr('{0} schenkt {1} einen Stern: {2}', from, to, t.title ?? '');
  if (t.member_id === meId) return tr('Du dankst {0}: {1}', to, t.title ?? '');
  return toMe ? tr('{0} dankt dir: {1}', from, t.title ?? '') : tr('{0} dankt {1}: {2}', from, to, t.title ?? '');
}

export function thanksEmoji(kind: ThanksKind): string {
  return kind === 'heart' ? '❤️' : kind === 'star' ? '⭐' : '💚';
}

/** Danke dieser Woche (für den Wochenrückblick), zurückgegebene zählen nicht. */
export function thanksSince(rows: ThanksRow[], fromIso: string): ThanksRow[] {
  return rows.filter((t) => !t.rejected_at && t.created_at >= fromIso);
}
