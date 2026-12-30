import { Children, useState, type ReactNode } from 'react';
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
import { router, usePathname } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { Huesli } from '@/components/huesli';
import { Icon, type IconName } from '@/components/icons';
import { fontFor, ThemedText } from '@/components/themed-text';
import { areaColor, Colors, PageInset, Radius, Spacing, TouchTarget, WideBreakpoint } from '@/constants/theme';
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
    : { boxShadow: '0 1px 2px rgba(28,27,25,0.05), 0 6px 18px rgba(28,27,25,0.05)' };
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
  // spec 20 (D10): jeder Bereich führt oben links zurück zum Dashboard «Start»
  const home = usePathname() === '/';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 112 }}>
          <View style={[styles.tabContent, { paddingHorizontal: wide ? Spacing.five : PageInset }]}>
            {home ? null : (
              <Pressable
                onPress={() => router.navigate('/')}
                accessibilityRole="link"
                accessibilityLabel={tr('Zurück zur Startseite')}
                hitSlop={8}
                style={({ pressed }) => [styles.back, { opacity: pressed ? 0.6 : 1 }]}>
                <Icon name="back" size={20} color={theme.accent} strokeWidth={2.4} />
                <ThemedText style={{ color: theme.accent, fontWeight: 700, fontSize: 17 }}>{tr('Startseite')}</ThemedText>
              </Pressable>
            )}
            {/* Knöpfe rechts stehen neben der Unterzeile, damit der Titel die ganze Breite hat (grosse Schrift, kleine Handys) */}
            <View style={[styles.header, home ? null : { minHeight: 0 }, { flexDirection: 'column', alignItems: 'stretch', gap: 2 }]}>
              {subtitle || right ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 15, flex: 1 }}>
                    {subtitle ?? ''}
                  </ThemedText>
                  {right}
                </View>
              ) : null}
              <ThemedText style={styles.title} accessibilityRole="header">
                {title}
              </ThemedText>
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

export function Field({ label, size = 'normal', style, ...props }: TextInputProps & { label: string; size?: 'normal' | 'large' }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const large = size === 'large';
  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="small" themeColor="textSecondary" style={{ fontWeight: 600 }}>
        {label}
      </ThemedText>
      <TextInput
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          fontFor(large ? 800 : 500),
          large ? styles.inputLarge : null,
          // spec 20: Fokus mit Tanne-Rand statt Browser-Umrandung
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: focused ? theme.accent : theme.border },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          style,
        ]}
        accessibilityLabel={label}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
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
  const bg = variant === 'primary' ? theme.accentFill : variant === 'secondary' ? theme.backgroundElement : 'transparent';
  const fg = variant === 'primary' ? theme.onAccent : variant === 'danger' ? theme.danger : variant === 'ghost' ? theme.accent : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' ? { minHeight: 56 } : null,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        variant === 'secondary' ? { borderWidth: 1.5, borderColor: theme.border } : null,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} accessibilityLabel={tr('Lädt')} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg} /> : null}
          <ThemedText style={{ color: fg, fontWeight: 700, fontSize: 17 }}>{title}</ThemedText>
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
  leading,
  tint,
  expanded,
  label,
}: {
  icon?: IconName;
  emoji?: string;
  /** Eigenes Element links, z. B. ein Avatar (spec 20, D2) */
  leading?: ReactNode;
  /** Bereichsfarbe für die Symbol-Kachel (Schlüssel aus AreaColors), sonst Tanne */
  tint?: string;
  /** Vorlesetext, wenn rechts eine Zahl steht, die sonst fehlen würde */
  label?: string;
  /** Zeile klappt darunter etwas auf: Pfeil nach unten statt nach rechts */
  expanded?: boolean;
  title: string;
  hint?: string;
  onPress?: () => void;
  tone?: 'default' | 'danger';
  right?: ReactNode;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const color = tone === 'danger' ? theme.danger : theme.text;
  const area = tint ? areaColor(tint, dark) : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label ?? (hint ? `${title}, ${hint}` : title)}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      aria-expanded={expanded}
      style={({ pressed }) => [styles.listRow, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      {leading ?? null}
      {!leading && (icon || emoji) ? (
        <View style={[styles.rowIcon, { backgroundColor: tone === 'danger' ? 'transparent' : area ? area.bg : emoji ? theme.backgroundSelected : theme.accentSoft }]}>
          {icon ? <Icon name={icon} size={20} color={tone === 'danger' ? theme.danger : area ? area.fg : theme.accent} /> : <ThemedText>{emoji}</ThemedText>}
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <ThemedText style={{ color, fontWeight: 600 }} numberOfLines={3}>
          {title}
        </ThemedText>
        {hint ? <Hint>{hint}</Hint> : null}
      </View>
      {right ?? (expanded === undefined && onPress && tone !== 'danger' ? <Icon name="chevron" size={18} color={theme.textSecondary} /> : null)}
      {expanded !== undefined ? (
        <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={20} color={theme.textSecondary} />
        </View>
      ) : null}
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
    // Nutzertest M3: die ganze Zeile schaltet, nicht nur der kleine Schalter
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      accessibilityLabel={label}
      style={styles.row}>
      <View style={{ flex: 1 }}>
        <ThemedText>{label}</ThemedText>
        {description ? <Hint>{description}</Hint> : null}
      </View>
      {Platform.OS === 'web' ? (
        // Im Browser nur ein Bild des Schalters: ein echtes Eingabefeld in der Zeile wäre für Vorleseprogramme doppelt
        <View
          aria-hidden
          style={[styles.webSwitch, { backgroundColor: value ? theme.accentFill : theme.backgroundSelected, opacity: disabled ? 0.5 : 1 }]}>
          <View style={[styles.webKnob, { alignSelf: value ? 'flex-end' : 'flex-start' }]} />
        </View>
      ) : (
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          accessibilityElementsHidden
          importantForAccessibility="no"
          trackColor={{ true: theme.accentFill, false: theme.backgroundSelected }}
        />
      )}
    </Pressable>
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
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', minHeight: 32, marginLeft: -4, marginBottom: -Spacing.two },
  webSwitch: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  webKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF', boxShadow: '0 1px 3px rgba(0,0,0,0.25)' },
  tabContent: { gap: 14, width: '100%', maxWidth: 880, alignSelf: 'center', paddingTop: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, marginBottom: Spacing.two },
  title: { fontSize: 28, lineHeight: 34, fontWeight: 800, letterSpacing: -0.4 },
  inputLarge: { fontSize: 40, lineHeight: 48, minHeight: 76, textAlign: 'center', letterSpacing: -0.8 },
  input: { borderRadius: 14, paddingHorizontal: Spacing.three, paddingVertical: 14, fontSize: 17, borderWidth: 1.5, minHeight: 52 },
  button: {
    borderRadius: Radius.control,
    paddingVertical: 12,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    minHeight: 52,
  },
  card: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  group: { borderRadius: Radius.card, overflow: 'hidden' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    minHeight: 60,
  },
  rowIcon: { width: 40, height: 40, borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one, minHeight: TouchTarget },
});

/** Leerer Zustand (spec 20): Bereichskachel, ein Satz, optional ein Knopf. Ruhig statt Emoji. */
export function EmptyState({
  tint,
  icon,
  title,
  text,
  action,
}: {
  tint: string;
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onPress: () => void };
}) {
  const dark = useColorScheme() === 'dark';
  const c = areaColor(tint, dark);
  return (
    <Card style={{ alignItems: 'center', paddingVertical: Spacing.four, gap: Spacing.two }}>
      {/* Richtung A Schritt 3: Hüsli begrüsst auf leeren Seiten, das Bereichs-Symbol sitzt klein daneben */}
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Huesli size={76} />
        <View style={{ position: 'absolute', right: -10, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={16} color={c.fg} />
        </View>
      </View>
      <ThemedText type="section" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      {text ? (
        <ThemedText themeColor="textSecondary" style={{ textAlign: 'center', maxWidth: 320 }}>
          {text}
        </ThemedText>
      ) : null}
      {action ? <Button title={action.label} variant="secondary" onPress={action.onPress} /> : null}
    </Card>
  );
}
