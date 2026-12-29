import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useElevation } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { PRIORITIES, priorityLabel, type Priority } from '@/lib/priority';

/**
 * Zahl 1, 2 oder 3 im Kreis. Eine Farbe in drei Stärken (weniger ist mehr): 1 voll, 2 hell, 3 nur Umriss.
 * Damit ist die Stufe auch ohne Farbsehen an Zahl und Füllung erkennbar.
 */
export function PriorityBadge({ priority, size = 22 }: { priority: Priority; size?: number }) {
  const theme = useTheme();
  const look =
    priority === 1
      ? { bg: theme.accentFill, border: theme.accentFill, fg: theme.onAccent }
      : priority === 2
        ? { bg: theme.accentSoft, border: theme.accentSoft, fg: theme.accent }
        : { bg: 'transparent', border: theme.border, fg: theme.textSecondary };
  return (
    <View
      accessible
      accessibilityLabel={tr('Priorität {0}, {1}', priority, priorityLabel(priority))}
      style={[styles.badge, { width: size, height: size, borderRadius: size / 2, backgroundColor: look.bg, borderColor: look.border }]}
    >
      <ThemedText style={{ fontSize: size * 0.58, lineHeight: size * 0.76, fontWeight: 800, color: look.fg }}>{String(priority)}</ThemedText>
    </View>
  );
}

/** Drei gleich breite Felder für Prio 1, 2, 3: in der Ämtli-Liste als Filter (mit Zahl), im Formular zur Auswahl. */
export function PriorityTiles({
  value,
  onChange,
  captions,
}: {
  value: Priority;
  onChange: (p: Priority) => void;
  /** Kurztext unter dem Namen, z. B. «2 heute» */
  captions?: Record<Priority, string>;
}) {
  const theme = useTheme();
  const elevation = useElevation();
  return (
    <View style={styles.tiles}>
      {PRIORITIES.map((p) => {
        const on = p.key === value;
        return (
          <Pressable
            key={p.key}
            onPress={() => onChange(p.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            aria-pressed={on}
            accessibilityLabel={[tr('Priorität {0}, {1}', p.key, p.label), captions?.[p.key]].filter(Boolean).join(', ')}
            style={({ pressed }) => [
              styles.tile,
              elevation,
              {
                backgroundColor: on ? theme.accentSoft : theme.backgroundElement,
                borderWidth: 2,
                borderColor: on ? theme.accent : 'transparent',
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}
          >
            <PriorityBadge priority={p.key} size={30} />
            <ThemedText numberOfLines={2} style={[styles.label, { color: on ? theme.accent : theme.text }]}>
              {p.label}
            </ThemedText>
            {captions ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={{ textAlign: 'center' }}>
                {captions[p.key]}
              </ThemedText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.card,
  },
  label: { fontSize: 15, lineHeight: 20, fontWeight: 700, maxWidth: '100%', textAlign: 'center' }, // kleines Handy: zwei Zeilen statt «Kann war…»
});
