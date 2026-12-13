import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing, TouchTarget } from '@/constants/theme';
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
      style={[
        styles.chip,
        selected(o.key)
          ? { backgroundColor: theme.accent, borderColor: theme.accent }
          : { backgroundColor: theme.backgroundElement, borderColor: theme.border },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected(o.key) ? theme.onAccent : theme.text }}>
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

/** Abhaken-Kreis: sichtbar 30 px, Tippfläche 44 px (U2). */
export function CheckCircle({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={label}
      style={styles.checkHit}>
      {({ pressed }) => (
        <View
          style={[
            styles.circle,
            {
              borderColor: checked || pressed ? theme.accent : theme.textSecondary,
              backgroundColor: checked ? theme.accent : pressed ? theme.accentSoft : 'transparent',
            },
          ]}>
          {checked ? <Icon name="check" size={18} color={theme.onAccent} strokeWidth={3} /> : null}
        </View>
      )}
    </Pressable>
  );
}

/** Kurze Meldung unten mit optionaler Aktion (z. B. "Rückgängig"), 5 Sekunden sichtbar (U4). */
export function Toast({
  message,
  action,
  onAction,
  onHide,
  extra,
}: {
  message: string | null;
  action?: string;
  onAction?: () => void;
  onHide: () => void;
  /** Weitere Knöpfe, z. B. "Zusammen gemacht" */
  extra?: { label: string; onPress: () => void }[];
}) {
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
      {(extra ?? []).map((x) => (
        <Pressable key={x.label} onPress={x.onPress} accessibilityRole="button" style={styles.toastAction}>
          <ThemedText style={{ color: '#7FE0BF', fontWeight: 800 }}>{x.label}</ThemedText>
        </Pressable>
      ))}
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={styles.toastAction}>
          <ThemedText style={{ color: '#7FE0BF', fontWeight: 800 }}>{action}</ThemedText>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: Spacing.two, gap: Spacing.two }}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {children}
      </ThemedText>
      {right}
    </View>
  );
}

/** Fortschrittsring, z. B. "3 von 5 heute erledigt". */
export function ProgressRing({
  value,
  size = 64,
  stroke = 8,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.backgroundSelected} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.accent}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - v)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Kopfzeile einer einklappbaren Gruppe: ganze Zeile tippbar. */
export function GroupHeader({
  icon,
  iconBg,
  title,
  count,
  open,
  onToggle,
}: {
  icon: string;
  iconBg: string;
  title: string;
  count: string;
  open: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}, ${count}`}
      style={({ pressed }) => [styles.groupHeader, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.emoji, { backgroundColor: iconBg }]}>
        <ThemedText style={{ fontSize: 20, lineHeight: 26 }}>{icon}</ThemedText>
      </View>
      <View style={{ flex: 1 }}>
        <ThemedText style={{ fontWeight: 700 }}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {count}
        </ThemedText>
      </View>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
        <Icon name="chevronDown" size={20} color={theme.textSecondary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', gap: Spacing.two },
  chip: { paddingHorizontal: 16, minHeight: TouchTarget, justifyContent: 'center', borderRadius: 999, borderWidth: 1 },
  checkHit: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  toast: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.three,
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: '#1E2228',
    borderRadius: 16,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    paddingVertical: Spacing.one,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
    boxShadow: '0 6px 24px rgba(0,0,0,0.25)',
  },
  toastAction: { minHeight: TouchTarget, paddingHorizontal: Spacing.three, justifyContent: 'center' },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 60, paddingVertical: Spacing.one },
  emoji: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
