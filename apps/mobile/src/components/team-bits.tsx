import { XP_PER_POINT } from '@/lib/xp';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { tr } from '@/i18n';

import { ProgressRing } from '@/components/controls';
import { Bar } from '@/components/level-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLive } from '@/hooks/use-live';
import { roomInfo, roomOf } from '@/lib/rooms';
import type { Completion } from '@/lib/supabase';
import { thanksLine, type ThanksRow } from '@/lib/thanks';
import { addDays, isoDate, weekStart } from '@/lib/tasks';
import { rewardEmoji, pointsByWeek, showWeekCard, streak, suggestTarget, weekShareText, type WeekCard } from '@/lib/team';
import { useHousehold } from '@/providers/household';

export type TeamGoal = { household_id: string; weekly_points: number; reward: string | null };

/** E-B: Wochenpunkte des ganzen Haushalts, Serie, Belohnung und die Zahlen für die Sonntags-Karte. */
export function useTeam() {
  const thisWeek = weekStart(isoDate(new Date()));
  const since = addDays(thisWeek, -7 * 12);
  const goal = useLive<TeamGoal>('team_goals', 'household_id, weekly_points, reward');
  const completions = useLive<Completion>(
    'completions',
    'id, task_id, member_id, points, completed_at',
    (q) => q.gte('completed_at', `${since}T00:00:00`),
    [since],
  );
  const { members } = useHousehold();
  const thanks = useLive<ThanksRow>(
    'thanks',
    'id, completion_id, member_id, to_member_id, kind, title, note, recipient_xp, giver_xp, rejected_at, created_at',
    (q) => q.gte('created_at', `${since}T00:00:00`).is('rejected_at', null),
    [since],
  );
  const tasks = useLive<{ id: string; title: string; category: string; room: string | null }>('tasks', 'id, title, category, room');

  return useMemo(() => {
    const byWeek = pointsByWeek(completions.rows);
    const g = goal.rows[0] ?? null;
    const target = g?.weekly_points ?? suggestTarget(byWeek, thisWeek);
    const card = (week: string): WeekCard => {
      const inWeek = completions.rows.filter((c) => weekStart(isoDate(new Date(c.completed_at))) === week);
      const weekThanks = thanks.rows.filter((t) => weekStart(isoDate(new Date(t.created_at))) === week);
      const roomCount = new Map<string, number>();
      for (const c of inWeek) {
        const t = tasks.rows.find((x) => x.id === c.task_id);
        if (!t) continue;
        const r = roomOf(t);
        roomCount.set(r, (roomCount.get(r) ?? 0) + 1);
      }
      const points = byWeek.get(week) ?? 0;
      return {
        done: inWeek.length,
        points,
        target,
        reached: points >= target,
        thanks: weekThanks.length,
        thanksHighlights: weekThanks.slice(0, 3).map((t) => `${t.kind === 'heart' ? '❤️' : t.kind === 'star' ? '⭐' : '💚'} ${thanksLine(t, members)}`),
        streak: streak(byWeek, target, week),
        topRooms: [...roomCount.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2)
          .map(([k]) => roomInfo(k).label),
        reward: g?.reward ?? null,
      };
    };
    return { loading: goal.loading || completions.loading, goal: g, target, byWeek, thisWeek, card };
  }, [goal.rows, goal.loading, completions.rows, completions.loading, thanks.rows, tasks.rows, thisWeek, members]);
}

/**
 * Richtung A (Testkunden 29.12.): «Ein gemeinsames Ziel wie Pizzaabend motiviert mehr als Punkte.» Auf Start unter dem Rad,
 * nur wenn eine Belohnung gewählt ist. Gleiche Höhe wie die Level-Karte, damit das Rad nicht springt.
 */
export function FamilyGoalHome({ team }: { team: ReturnType<typeof useTeam> }) {
  const theme = useTheme();
  if (team.loading || !team.goal?.reward) return null;
  const c = team.card(team.thisWeek);
  const pct = Math.min(100, Math.round((c.points / Math.max(1, c.target)) * 100));
  return (
    <Pressable
      onPress={() => router.push('/team')}
      accessibilityRole="button"
      accessibilityLabel={c.reached ? tr('Geschafft! Zeit für: {0}', team.goal.reward) : tr('Familienziel «{0}»: {1} % geschafft', team.goal.reward, pct)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.three,
        borderRadius: Radius.card,
        borderWidth: 1,
        padding: Spacing.three,
        backgroundColor: theme.joySoft,
        borderColor: theme.border,
        opacity: pressed ? 0.8 : 1,
      })}>
      <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.backgroundElement }}>
        <ThemedText style={{ fontSize: 28, lineHeight: 34 }}>{c.reached ? '🎉' : rewardEmoji(team.goal.reward)}</ThemedText>
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two }}>
          <ThemedText style={{ fontWeight: 700, flexShrink: 1 }} numberOfLines={1}>
            {c.reached ? tr('Geschafft: {0}!', team.goal.reward) : team.goal.reward}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {c.reached ? tr('Gemeinsam') : tr('{0} % gemeinsam', pct)}
          </ThemedText>
        </View>
        <Bar progress={pct / 100} height={8} />
      </View>
    </Pressable>
  );
}

/** E-B: Fortschrittsring "Diese Woche als Haushalt", Serie, gemeinsame Belohnung. */
export function TeamCard() {
  const team = useTeam();
  if (team.loading) return null;
  const c = team.card(team.thisWeek);
  const pct = Math.min(100, Math.round((c.points / Math.max(1, c.target)) * 100));
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'center' }}>
        <ProgressRing value={pct / 100} size={64} stroke={8}>
          <ThemedText type="smallBold">{`${pct} %`}</ThemedText>
        </ProgressRing>
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText style={{ fontWeight: 800 }}>
            {c.reached ? tr('Wochenziel geschafft!') : tr('Diese Woche als Haushalt {0} % geschafft', pct)}
          </ThemedText>
          <Hint>
            {c.reached && c.reward
              ? tr('🎉 Zeit für: {0}', c.reward)
              : team.goal?.reward
                ? tr('Ziel: {0} XP für «{1}»', c.target * XP_PER_POINT, team.goal.reward)
                : tr('Gemeinsames Ziel: {0} XP pro Woche', c.target * XP_PER_POINT)}
          </Hint>
          {c.streak > 1 ? <Hint>{tr('🔥 {0} Wochen in Folge', c.streak)}</Hint> : null}
        </View>
      </View>
      {!team.goal ? <Button title={tr('Belohnung wählen')} variant="secondary" onPress={() => router.push('/team')} /> : null}
    </Card>
  );
}

/** E-B: teilbare Sonntags-Karte "Eure Woche". Am Wochenende für diese, montags für die letzte Woche. */
export function SundayCard({ always = false }: { always?: boolean }) {
  const { household } = useHousehold();
  const team = useTeam();
  const [copied, setCopied] = useState(false);
  const mode = always ? 'this' : showWeekCard(new Date());
  if (!mode || team.loading || !household) return null;
  const week = mode === 'this' ? team.thisWeek : addDays(team.thisWeek, -7);
  const c = team.card(week);
  if (!always && c.done === 0) return null;
  const text = weekShareText(c, household.name);

  async function share() {
    if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      return;
    }
    try {
      await Share.share({ message: text });
    } catch {
      await Clipboard.setStringAsync(text);
      setCopied(true);
    }
  }

  return (
    <Card>
      <ThemedText style={{ fontWeight: 800, fontSize: 18 }}>{mode === 'this' ? tr('Eure Woche') : tr('Eure letzte Woche')}</ThemedText>
      {text
        .split('\n')
        .slice(1)
        .map((l) => (
          <ThemedText key={l}>{l}</ThemedText>
        ))}
      <Button title={copied ? tr('Kopiert') : tr('Teilen')} variant="secondary" icon="send" onPress={share} />
    </Card>
  );
}
