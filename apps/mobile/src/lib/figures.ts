import type { Member } from '@/lib/supabase';

export const ADULT_FIGURES = ['🦊', '🐻', '🐼', '🦉', '🐨', '🐢', '🦔', '🐧'] as const;
/** T10: Ein Kind ohne gewähltes Tier ist überall noch ein Ei, wie im Kindermodus. */
export const UNHATCHED = '🥚';

/**
 * Testkunden 29.12.: «Ich bin ein Frosch, Mama ist nur ein N.» Jede Person hat eine Figur: die gewählte (members.avatar)
 * oder eine feste nach Beitrittsreihenfolge, damit auch Erwachsene ohne Wahl ein Tier haben.
 */
export function figuresOf(members: Pick<Member, 'id' | 'user_id' | 'is_adult' | 'avatar' | 'created_at'>[]): Map<string, string> {
  const order = [...members].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  // Feste Tiere nur aus denen, die niemand selbst gewählt hat (sonst zwei Füchse)
  const taken = new Set(order.map((m) => m.avatar?.trim()).filter(Boolean));
  const free = ADULT_FIGURES.filter((f) => !taken.has(f));
  const pool = free.length ? free : [...ADULT_FIGURES];
  const fig = new Map<string, string>();
  let n = 0;
  for (const m of order) {
    const kid = !m.user_id && !m.is_adult;
    fig.set(m.id, m.avatar?.trim() || (kid ? UNHATCHED : pool[n++ % pool.length]));
  }
  return fig;
}
