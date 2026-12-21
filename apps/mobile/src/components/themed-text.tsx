import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { FontFamily, Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  /**
   * Schriftskala «Warm Zuhause» (spec 20, D3). Alte Namen bleiben gültig:
   * title = Bildschirmtitel, subtitle/section = Abschnitt, small = Metazeile.
   */
  type?:
    | 'default'
    | 'display'
    | 'title'
    | 'subtitle'
    | 'section'
    | 'row'
    | 'small'
    | 'smallBold'
    | 'label'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

/** Figtree je Gewicht: auf iOS/Android braucht jedes Gewicht seinen eigenen Schriftnamen. */
function withFont(style: TextStyle): TextStyle {
  if (style.fontFamily && !style.fontFamily.startsWith('Figtree')) return style;
  const w = Number(style.fontWeight === 'bold' ? 700 : style.fontWeight === 'normal' ? 400 : (style.fontWeight ?? 500)) || 500;
  const family = FontFamily[Math.min(900, Math.max(400, Math.round(w / 100) * 100))];
  // Auf dem Web regelt fontWeight die Stärke weiter mit; nativ würde es die eigene Schrift überschreiben.
  return Platform.OS === 'web' ? { ...style, fontFamily: `${family}, Figtree, system-ui, sans-serif` } : { ...style, fontFamily: family, fontWeight: undefined };
}

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const flat = StyleSheet.flatten([{ color: theme[themeColor ?? 'text'] }, styles[type], type === 'linkPrimary' ? { color: theme.accent } : null, style]) as TextStyle;
  return <Text style={type === 'code' ? flat : withFont(flat)} {...rest} />;
}

/** Für TextInput und andere Texte ausserhalb von ThemedText. */
export function fontFor(weight: 400 | 500 | 600 | 700 | 800 = 500): TextStyle {
  return withFont({ fontWeight: weight });
}

const styles = StyleSheet.create({
  default: { fontSize: 16, lineHeight: 22, fontWeight: 500 },
  display: { fontSize: 48, lineHeight: 56, fontWeight: 800, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  title: { fontSize: 28, lineHeight: 34, fontWeight: 800, letterSpacing: -0.4 },
  subtitle: { fontSize: 20, lineHeight: 26, fontWeight: 800 },
  section: { fontSize: 20, lineHeight: 26, fontWeight: 800 },
  row: { fontSize: 17, lineHeight: 22, fontWeight: 600 },
  small: { fontSize: 14, lineHeight: 18, fontWeight: 500 },
  smallBold: { fontSize: 14, lineHeight: 18, fontWeight: 700 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: 700 },
  link: { lineHeight: 30, fontSize: 14 },
  linkPrimary: { lineHeight: 30, fontSize: 14, fontWeight: 700 },
  code: { fontFamily: Fonts.mono, fontWeight: Platform.select({ android: 700 }) ?? 500, fontSize: 12 },
});
