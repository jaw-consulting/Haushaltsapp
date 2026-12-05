import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { ThemedText } from '@/components/themed-text';
import { useElevation, useWide } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Level, RoomStatus } from '@/lib/rooms';

export function useLevelColor() {
  const theme = useTheme();
  return (l: Level) => (l === 'fresh' ? theme.accent : l === 'soon' ? theme.warning : theme.danger);
}

export const LEVEL_TEXT: Record<Level, string> = { fresh: 'alles gut', soon: 'bald dran', due: 'wartet' };

/** E-A: Raum-Kacheln mit Farbbalken grün/orange/rot. */
export function RoomGrid({ rooms }: { rooms: RoomStatus[] }) {
  const theme = useTheme();
  const wide = useWide();
  const elevation = useElevation();
  const color = useLevelColor();
  return (
    <View style={styles.grid}>
      {rooms.map((r) => (
        <Pressable
          key={r.key}
          onPress={() => router.push({ pathname: '/room/[key]', params: { key: r.key } })}
          accessibilityRole="button"
          accessibilityLabel={tr('{0}, {1}, {2} von {3} Ämtli dran', r.label, LEVEL_TEXT[r.level], r.open, r.count)}
          style={({ pressed }) => [
            styles.tile,
            { width: wide ? '31.5%' : '48%', backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 },
            elevation,
          ]}>
          <ThemedText style={{ fontSize: 28, lineHeight: 34 }}>{r.emoji}</ThemedText>
          <ThemedText style={{ fontWeight: 700 }} numberOfLines={1}>
            {r.label}
          </ThemedText>
          <View style={[styles.bar, { backgroundColor: theme.backgroundSelected }]}>
            <View style={[styles.bar, { width: `${Math.max(6, Math.round(r.score * 100))}%`, backgroundColor: color(r.level) }]} />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {r.open ? `${r.open} von ${r.count} dran` : tr('{0} Ämtli, alles gut', r.count)}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'space-between' },
  tile: { borderRadius: 20, padding: Spacing.three, gap: Spacing.one, minHeight: 132 },
  bar: { height: 8, borderRadius: 4 },
});
