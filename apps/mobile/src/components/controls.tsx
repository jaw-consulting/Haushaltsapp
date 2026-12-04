import { useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Accent } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Chips<K extends string>({
  options,
  value,
  onChange,
  scroll = false,
}: {
  options: { key: K; label: string }[];
  value: K | K[] | null;
  onChange: (key: K) => void;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const selected = (k: K) => (Array.isArray(value) ? value.includes(k) : value === k);
  const chips = options.map((o) => (
    <Pressable
      key={o.key}
      onPress={() => onChange(o.key)}
      accessibilityRole="button"
      accessibilityState={{ selected: selected(o.key) }}
      style={[styles.chip, { backgroundColor: selected(o.key) ? Accent : theme.backgroundElement }]}>
      <ThemedText type="small" style={{ color: selected(o.key) ? '#fff' : theme.text }}>
        {o.label}
      </ThemedText>
    </Pressable>
  ));
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {chips}
      </ScrollView>
    );
  }
  return <View style={[styles.chipRow, { flexWrap: 'wrap' }]}>{chips}</View>;
}

export function CheckCircle({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={[styles.circle, { borderColor: checked ? Accent : theme.textSecondary, backgroundColor: checked ? Accent : 'transparent' }]}>
      {checked ? <ThemedText style={{ color: '#fff', fontSize: 14, lineHeight: 16 }}>✓</ThemedText> : null}
    </Pressable>
  );
}

/** Kurze Meldung unten mit optionaler Aktion (z. B. "Rückgängig"). */
export function Toast({ message, action, onAction, onHide }: { message: string | null; action?: string; onAction?: () => void; onHide: () => void }) {
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!message) return;
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => onHide());
    }, 5000);
    return () => clearTimeout(t);
  }, [message, opacity, onHide]);

  if (!message) return null;
  return (
    <Animated.View style={[styles.toast, { opacity }]} accessibilityLiveRegion="polite">
      <ThemedText style={{ color: '#fff', flex: 1 }}>{message}</ThemedText>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <ThemedText style={{ color: '#8EC5FF', fontWeight: 700 }}>{action}</ThemedText>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: Spacing.two, textTransform: 'uppercase', letterSpacing: 0.5 }}>
      {children}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', gap: Spacing.two },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  circle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  toast: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.four,
    backgroundColor: '#222',
    borderRadius: 12,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
});
