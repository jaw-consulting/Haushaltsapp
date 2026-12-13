import { Children, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { Icon, type IconName } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemeToggle } from '@/components/theme-toggle';
import { Colors, Spacing, TouchTarget, WideBreakpoint } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

export const Accent = Colors.light.accent;
export const Danger = Colors.light.danger;

/** Breiter Bildschirm (Tablet, Handy quer): Navigation seitlich, Inhalt zweispaltig. */
export function useWide() {
  const { width } = useWindowDimensions();
  return width >= WideBreakpoint;
}

/** Weicher Schatten im hellen Modus, feiner Rand im dunklen. */
export function useElevation(): ViewStyle {
  const dark = useColorScheme() === 'dark';
  const theme = useTheme();
  return dark
    ? { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border }
    : { boxShadow: '0 1px 2px rgba(20,24,30,0.06), 0 4px 14px rgba(20,24,30,0.05)' };
}

/** Formulare und Unterseiten: eine schmale, gut lesbare Spalte. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const theme = useTheme();
  const content = <View style={styles.content}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" focusable={Platform.OS === 'web'}>
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * Hauptbildschirme in den Tabs: eigener grosser Titel statt Kopfleiste, damit nichts über dem Inhalt schwebt.
 * Die Navigation liegt daneben (Tablet) oder darunter (Handy), nie darüber.
 */
export function TabScreen({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const wide = useWide();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={wide ? ['top', 'right'] : ['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Spacing.five }}>
          <View style={[styles.tabContent, { paddingHorizontal: wide ? Spacing.five : Spacing.three }]}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                {subtitle ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {subtitle}
                  </ThemedText>
                ) : null}
                <ThemedText style={styles.title} accessibilityRole="header">
                  {title}
                </ThemedText>
              </View>
              {right}
              <ThemeToggle />
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Zwei Spalten auf breiten Bildschirmen, sonst untereinander. Jedes Kind ist eine Spalte. */
export function Columns({ children }: { children: ReactNode }) {
  const wide = useWide();
  const cols = Children.toArray(children).filter(Boolean);
  if (!wide || cols.length < 2) return <View style={{ gap: Spacing.three }}>{cols}</View>;
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.four, alignItems: 'flex-start' }}>
      {cols.map((c, i) => (
        <View key={i} style={{ flex: 1, gap: Spacing.three, minWidth: 0 }}>
          {c}
        </View>
      ))}
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <ThemedText style={styles.title}>{children}</ThemedText>;
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <ThemedText type="small" themeColor="textSecondary">
      {children}
    </ThemedText>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  const theme = useTheme();
  if (!children) return null;
  return (
    <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="alert">
      {children}
    </ThemedText>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
        accessibilityLabel={label}
        {...props}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: IconName;
}) {
  const theme = useTheme();
  const bg = variant === 'primary' ? theme.accent : variant === 'secondary' ? theme.backgroundElement : 'transparent';
  const fg = variant === 'primary' ? theme.onAccent : variant === 'danger' ? theme.danger : variant === 'ghost' ? theme.accent : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        variant === 'secondary' ? { borderWidth: 1, borderColor: theme.border } : null,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} accessibilityLabel={tr('Lädt')} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg} /> : null}
          <ThemedText style={{ color: fg, fontWeight: 700 }}>{title}</ThemedText>
        </>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  const elevation = useElevation();
  return <View style={[styles.card, { backgroundColor: theme.backgroundElement }, elevation, style]}>{children}</View>;
}

/** Zeile in einer Liste (z. B. unter "Mehr"): Icon, Text, Pfeil. Ganze Zeile tippbar, mindestens 60 px hoch. */
export function ListRow({
  icon,
  emoji,
  title,
  hint,
  onPress,
  tone = 'default',
  right,
}: {
  icon?: IconName;
  emoji?: string;
  title: string;
  hint?: string;
  onPress?: () => void;
  tone?: 'default' | 'danger';
  right?: ReactNode;
}) {
  const theme = useTheme();
  const color = tone === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={hint ? `${title}, ${hint}` : title}
      style={({ pressed }) => [styles.listRow, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      {icon || emoji ? (
        <View style={[styles.rowIcon, { backgroundColor: tone === 'danger' ? 'transparent' : theme.accentSoft }]}>
          {icon ? <Icon name={icon} size={20} color={tone === 'danger' ? theme.danger : theme.accent} /> : <ThemedText>{emoji}</ThemedText>}
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <ThemedText style={{ color }} numberOfLines={1}>
          {title}
        </ThemedText>
        {hint ? <Hint>{hint}</Hint> : null}
      </View>
      {right ?? (onPress && tone !== 'danger' ? <Icon name="chevron" size={18} color={theme.textSecondary} /> : null)}
    </Pressable>
  );
}

/** Gruppe von Zeilen auf einer Karte, mit Trennlinien. */
export function ListGroup({ title, children }: { title?: string; children: ReactNode }) {
  const theme = useTheme();
  const elevation = useElevation();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: Spacing.two }}>
      {title ? (
        <ThemedText type="smallBold" themeColor="textSecondary" style={{ paddingHorizontal: Spacing.one }}>
          {title}
        </ThemedText>
      ) : null}
      <View style={[styles.group, { backgroundColor: theme.backgroundElement }, elevation]}>
        {rows.map((r, i) => (
          <View key={i} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border } : undefined}>
            {r}
          </View>
        ))}
      </View>
    </View>
  );
}

export function ToggleRow({
  label,
  description,
  value,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <ThemedText>{label}</ThemedText>
        {description ? <Hint>{description}</Hint> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
      />
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator accessibilityLabel={tr('Lädt')} />
    </View>
  );
}

export function HeaderButton({ title, onPress }: { title: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      style={{ minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.two }}>
      <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{title}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: 720, alignSelf: 'center' },
  tabContent: { gap: Spacing.three, width: '100%', maxWidth: 1100, alignSelf: 'center', paddingTop: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, marginBottom: Spacing.one },
  title: { fontSize: 30, lineHeight: 36, fontWeight: 800, letterSpacing: -0.5 },
  input: { borderRadius: 14, paddingHorizontal: Spacing.three, paddingVertical: 14, fontSize: 16, borderWidth: 1, minHeight: 50 },
  button: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    minHeight: 50,
  },
  card: { borderRadius: 20, padding: Spacing.three, gap: Spacing.two },
  group: { borderRadius: 20, overflow: 'hidden' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 60,
  },
  rowIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one, minHeight: TouchTarget },
});
