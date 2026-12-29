import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { levelFor, levelUp, xpByMember, xpPartsByMember, type LevelInfo, type XpParts } from '@/lib/xp';

/** L5: XP aller Personen im Haushalt, rückwirkend aus dem ganzen Verlauf. */
export function useLevels() {
  const completions = useLive<{ member_id: string | null; points: number }>('completions', 'member_id, points', (q) => q, [], {
    cache: 'xp',
  });
  const work = useLive<{ member_id: string | null; minutes: number }>('work_logs', 'member_id, minutes', (q) => q, [], {
    cache: 'xp-work',
  });
  const thanks = useLive<{ member_id: string; to_member_id: string; recipient_xp: number; giver_xp: number }>(
    'thanks',
    'member_id, to_member_id, recipient_xp, giver_xp',
    (q) => q.or('recipient_xp.gt.0,giver_xp.gt.0'),
    [],
    { cache: 'xp-thanks' },
  );
  const map = useMemo(() => xpByMember(completions.rows, work.rows, thanks.rows), [completions.rows, work.rows, thanks.rows]);
  const of = (memberId: string | null | undefined): LevelInfo => levelFor((memberId && map.get(memberId)) || 0);
  const partsMap = useMemo(() => xpPartsByMember(completions.rows, work.rows, thanks.rows), [completions.rows, work.rows, thanks.rows]);
  const parts = (memberId: string | null | undefined): XpParts => (memberId && partsMap.get(memberId)) || { chores: 0, work: 0, thanks: 0 };
  const reload = () => {
    completions.reload();
    thanks.reload();
  };
  return { of, parts, loading: completions.loading, reload };
}

export function Bar({ progress, height = 6 }: { progress: number; height?: number }) {
  const theme = useTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: theme.backgroundSelected, overflow: 'hidden' }}>
      <View
        style={{ width: `${Math.round(Math.max(0.03, progress) * 100)}%`, height, backgroundColor: theme.accentFill, borderRadius: height }}
      />
    </View>
  );
}

/** Merkt sich das zuletzt gesehene Level und sagt, ob gerade ein Aufstieg zu feiern ist (L5). */
function useLevelUp(info: LevelInfo, memberId: string) {
  const key = `xp:level:${memberId}`;
  // Letztes gesehenes Level einmal beim Start lesen
  const [prev] = useState<number | null>(() => {
    try {
      const v = globalThis.localStorage?.getItem(key);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [dismissed, setDismissed] = useState(false);
  const celebrate = !dismissed && levelUp(prev, info.level);
  useEffect(() => {
    if (info.xp === 0 && prev === null) return; // noch nicht geladen
    try {
      globalThis.localStorage?.setItem(key, String(info.level));
    } catch {
      // ohne Speicher keine Feier
    }
  }, [key, info.level, info.xp, prev]);
  return { celebrate, dismiss: () => setDismissed(true) };
}

/** Klein unter der Begrüssung auf "Heute": Level, Name, Fortschritt. Feiert einen Aufstieg (L5). */
export function LevelLine({ info, memberId }: { info: LevelInfo; memberId: string }) {
  const { celebrate, dismiss } = useLevelUp(info, memberId);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two }}>
        <ThemedText type="smallBold" themeColor="accent">
          {info.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {tr('{0} / {1} XP', info.into, info.need)}
        </ThemedText>
      </View>
      <Bar progress={info.progress} />
      {celebrate ? <LevelUp info={info} onDone={dismiss} /> : null}
    </View>
  );
}

/** Kleine Feier beim Aufstieg. */
function LevelUp({ info, onDone }: { info: LevelInfo; onDone: () => void }) {
  const theme = useTheme();
  const [scale] = useState(() => new Animated.Value(0.6));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [scale, onDone]);
  return (
    <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel={tr('Schliessen')}>
      <Animated.View style={[styles.levelUp, { backgroundColor: theme.accentFill, transform: [{ scale }] }]} accessibilityLiveRegion="polite">
        <ThemedText style={{ fontSize: 32, lineHeight: 40 }}>🎉</ThemedText>
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
            {tr('Level {0} erreicht!', info.level)}
          </ThemedText>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Startseite unter dem Rad (Jamal 2026-12-22): eigenes Level mit Name und Balken, schlicht. Tipp öffnet die Statistik.
 */
export function LevelHome({ info, memberId }: { info: LevelInfo; memberId: string }) {
  const theme = useTheme();
  const { celebrate, dismiss } = useLevelUp(info, memberId);
  return (
    <View style={{ gap: Spacing.two }}>
      <Pressable
        onPress={() => router.push('/stats')}
        accessibilityRole="button"
        accessibilityLabel={tr('Level {0}, {1}: noch {2} XP bis Level {3}', info.level, info.name, info.need - info.into, info.level + 1)}
        style={({ pressed }) => [
          styles.home,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <View style={[styles.badge, { backgroundColor: theme.accentFill }]}>
          <ThemedText style={{ fontSize: 20, fontWeight: 800, color: theme.onAccent }}>{info.level}</ThemedText>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          {/* XP direkt nach dem Namen (links), damit der schwebende Plus sie auf kleinen Handys nicht verdeckt */}
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two }}>
            <ThemedText style={{ fontWeight: 700, flexShrink: 1 }} numberOfLines={1}>
              {info.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {tr('{0} / {1} XP', info.into, info.need)}
            </ThemedText>
          </View>
          <Bar progress={info.progress} height={8} />
        </View>
      </Pressable>
      {celebrate ? <LevelUp info={info} onDone={dismiss} /> : null}
    </View>
  );
}

/** Gross unter "Mehr": eigenes Level mit Fortschritt (L7: persönlich, keine Rangliste). */
export function LevelCard({ info, parts }: { info: LevelInfo; parts?: XpParts }) {
  const from = parts
    ? [
        parts.chores ? tr('Ämtli {0}', parts.chores) : null,
        parts.thanks ? tr('Danke {0}', parts.thanks) : null,
        parts.work ? tr('Projekte {0}', parts.work) : null,
      ].filter(Boolean)
    : [];
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
        <ThemedText style={{ fontSize: 22, fontWeight: 800, color: theme.accent }}>{info.level}</ThemedText>
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <ThemedText style={{ fontWeight: 700 }}>{info.name}</ThemedText>
        <Bar progress={info.progress} height={8} />
        <ThemedText type="small" themeColor="textSecondary">
          {tr('{0} XP · noch {1} XP bis Level {2}', info.xp, info.need - info.into, info.level + 1)}
        </ThemedText>
        {from.length ? (
          <ThemedText type="small" themeColor="textSecondary">
            {tr('XP aus: {0}', from.join(' · '))}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  levelUp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: 16,
    padding: Spacing.three,
    marginTop: Spacing.two,
  },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: 20, padding: Spacing.three },
  home: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: Spacing.three,
  },
  badge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
