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
        // spec 20 (D4): gewählt = helle Tanne mit Rand, keine grüne Vollfläche
        selected(o.key)
          ? { backgroundColor: theme.accentSoft, borderColor: theme.accent }
          : { backgroundColor: theme.backgroundElement, borderColor: theme.border },
      ]}>
      <ThemedText style={{ fontSize: 15, fontWeight: selected(o.key) ? 700 : 600, color: selected(o.key) ? theme.accent : theme.text }}>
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

/** Abhaken-Kreis: sichtbar 28 px, Tippfläche 44 px (U2), Tanne-Rand (spec 20). */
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
              borderColor: theme.accent,
              backgroundColor: checked ? theme.accentFill : pressed ? theme.accentSoft : 'transparent',
            },
          ]}>
          {checked ? <Icon name="check" size={16} color={theme.onAccent} strokeWidth={3} /> : null}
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
  lift,
}: {
  message: string | null;
  /** D27: über dem schwebenden Plus anzeigen, damit es keine Knöpfe der Meldung verdeckt */
  lift?: boolean;
  action?: string;
  onAction?: () => void;
  onHide: () => void;
  /** Weitere Knöpfe, z. B. "Zusammen gemacht" */
  extra?: { label: string; onPress: () => void }[];
}) {
  const theme = useTheme();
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
    <Animated.View style={[styles.toast, lift && { bottom: Spacing.three + 72 }, { opacity, backgroundColor: theme.toast }]} accessibilityLiveRegion="polite">
      <ThemedText style={{ color: theme.onToast, flex: 1 }}>{message}</ThemedText>
      {(extra ?? []).map((x) => (
        <Pressable key={x.label} onPress={x.onPress} accessibilityRole="button" style={styles.toastAction}>
          <ThemedText style={{ color: theme.toastAction, fontWeight: 800 }}>{x.label}</ThemedText>
        </Pressable>
      ))}
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={styles.toastAction}>
          <ThemedText style={{ color: theme.toastAction, fontWeight: 800 }}>{action}</ThemedText>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: Spacing.two, gap: Spacing.two }}>
      <ThemedText style={{ flex: 1, fontSize: 17, lineHeight: 22, fontWeight: 700 }}>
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
  color,
  track,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? theme.backgroundSelected} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? theme.accent}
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
  chip: { paddingHorizontal: 16, minHeight: TouchTarget, justifyContent: 'center', borderRadius: 999, borderWidth: 1.5 },
  checkHit: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  toast: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.three,
    maxWidth: 560,
    alignSelf: 'center',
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
  emoji: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

/**
 * Segment (spec 20, D4): zwei bis drei gleichwertige Ansichten, z. B. Meine/Alle, Woche/Monat.
 * Ersetzt Pillen-Paare. Das aktive Feld ist hell und leicht erhaben.
 */
export function Segment<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="tablist" style={[segStyles.track, { backgroundColor: theme.backgroundSelected }]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[
              segStyles.item,
              on ? { backgroundColor: theme.segmentOn, boxShadow: '0 1px 3px rgba(28,27,25,0.12)' } : null,
            ]}>
            <ThemedText style={{ fontSize: 15, fontWeight: on ? 700 : 600, color: on ? theme.text : theme.textSecondary }}>{o.label}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const segStyles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  item: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.two },
});
