import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { ThemedText } from '@/components/themed-text';
import { Button, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { timeline, type Phase } from '@/lib/bauplaner';
import { formatDayShort } from '@/lib/format';
import { addDays } from '@/lib/tasks';

/** Datum mit −/+ Knöpfen (Tag und Woche). */
export function DateStepper({ value, onChange, label }: { value: string; onChange: (iso: string) => void; label: string }) {
  return (
    <View style={styles.stepper} accessibilityLabel={label}>
      <Button title="−7" variant="secondary" onPress={() => onChange(addDays(value, -7))} />
      <Button title="−1" variant="secondary" onPress={() => onChange(addDays(value, -1))} />
      <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'center' }}>
        {formatDayShort(value)}
      </ThemedText>
      <Button title="+1" variant="secondary" onPress={() => onChange(addDays(value, 1))} />
      <Button title="+7" variant="secondary" onPress={() => onChange(addDays(value, 7))} />
    </View>
  );
}

/** Zeitachse der Phasen: ein Balken pro Phase, Linie für heute. */
export function PhaseTimeline({ phases, today, onPress }: { phases: Phase[]; today: string; onPress: (p: Phase) => void }) {
  const theme = useTheme();
  const t = timeline(phases, today);
  if (t.bars.length === 0 && t.undated.length === 0) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      {t.bars.length > 0 ? (
        <View style={styles.axisLabels}>
          <Hint>{formatDayShort(t.from)}</Hint>
          <Hint>{formatDayShort(t.to)}</Hint>
        </View>
      ) : null}
      <View style={{ gap: Spacing.one }}>
        {t.bars.map((b) => {
          const phase = phases.find((p) => p.id === b.id)!;
          const color = b.done ? theme.textSecondary : b.current ? theme.accent : theme.warning;
          return (
            <Pressable
              key={b.id}
              onPress={() => onPress(phase)}
              accessibilityRole="button"
              accessibilityLabel={tr('Phase {0}, {1} bis {2}{3}', b.title, formatDayShort(b.from), formatDayShort(b.to), b.done ? ', erledigt' : '')}
              style={styles.row}>
              <ThemedText
                type="small"
                numberOfLines={1}
                style={[styles.rowTitle, b.done ? { textDecorationLine: 'line-through', opacity: 0.6 } : null]}>
                {b.title}
              </ThemedText>
              <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                <View style={[styles.bar, { left: `${b.left * 100}%`, width: `${Math.max(b.width * 100, 2)}%`, backgroundColor: color }]} />
                {t.today !== null ? <View style={[styles.today, { left: `${t.today * 100}%`, backgroundColor: theme.danger }]} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {t.today !== null ? <Hint>{tr('Rote Linie = heute')}</Hint> : null}
      {t.undated.map((p) => (
        <Pressable key={p.id} onPress={() => onPress(p)} accessibilityRole="button" style={styles.row}>
          <ThemedText type="small" style={styles.rowTitle}>
            {p.title}
          </ThemedText>
          <Hint>{tr('ohne Datum')}</Hint>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  axisLabels: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: '35%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  rowTitle: { width: '33%' },
  track: { flex: 1, height: 14, borderRadius: 7, overflow: 'hidden' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 7 },
  today: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1 },
});
