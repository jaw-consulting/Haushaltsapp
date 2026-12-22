/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * Auftrag 22 (spec 20, Design «Warm Zuhause»): warme, ruhige Flächen, eine Markenfarbe (Tanne) für alles Tippbare,
 * Aprikose nur für Belohnung. Werte: claude/design/designsystem.md. Alte Namen (accent, backgroundElement …) bleiben,
 * damit alle Bildschirme automatisch das neue Design bekommen.
 */
export const Colors = {
  light: {
    text: '#1C1B19',
    background: '#F7F4EE',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#EFEBE3',
    textSecondary: '#5F5B53',
    textMuted: '#8C877D',
    border: '#E6E1D7',
    accent: '#12694F',
    accentSoft: '#DCEFE6',
    onAccent: '#FFFFFF',
    hero: '#12694F',
    heroBorder: '#12694F',
    onHero: '#FFFFFF',
    onHeroSoft: 'rgba(255,255,255,0.86)',
    joy: '#E8873A',
    joySoft: '#FCE9D6',
    onJoySoft: '#6B4A22',
    overdue: '#B4531A',
    warning: '#9A5200',
    warningSoft: '#FFF0DB',
    danger: '#C23B2E',
    tabBar: '#FFFFFF',
    segmentOn: '#FFFFFF',
    toast: '#1C1B19',
    onToast: '#F7F4EE',
    toastAction: '#7FD9B5',
  },
  dark: {
    text: '#F1EFEA',
    background: '#121412',
    backgroundElement: '#1C1F1C',
    backgroundSelected: '#262A26',
    textSecondary: '#A9A69E',
    textMuted: '#6F6B64',
    border: '#2E332E',
    accent: '#4CC49A',
    accentSoft: '#1F4A3A',
    onAccent: '#0C2219',
    hero: '#173A2E',
    heroBorder: '#24553F',
    onHero: '#FFFFFF',
    onHeroSoft: 'rgba(255,255,255,0.82)',
    joy: '#F5A65B',
    joySoft: '#3A2A1C',
    onJoySoft: '#F5D2AE',
    overdue: '#F0A060',
    warning: '#F0A443',
    warningSoft: '#3A2A14',
    danger: '#F26D66',
    tabBar: '#181B18',
    segmentOn: '#3A3F3A',
    toast: '#F1EFEA',
    onToast: '#1C1B19',
    toastAction: '#12694F',
  },
} as const;

/** Bereichsfarben: Fläche (bg) und Symbol (fg) je Kategorie, hell und dunkel (D2). */
type Tint = { bg: string; fg: string };
const T = (lbg: string, lfg: string, dfg: string) => ({ light: { bg: lbg, fg: lfg }, dark: { bg: dfg + '2E', fg: dfg } });
export const AreaColors: Record<string, { light: Tint; dark: Tint }> = {
  kitchen: T('#FDE7D3', '#B45A12', '#F2A867'),
  cleaning: T('#DCEBFB', '#2463A6', '#7DB4F0'),
  tidying: T('#FBE3EA', '#B03A5E', '#F08FAD'),
  laundry: T('#E6E1FB', '#5B47B8', '#A898F0'),
  shopping: T('#DCEFE6', '#12694F', '#4CC49A'),
  waste: T('#E4EBD9', '#4E6B2A', '#A8C47E'),
  heating: T('#FDE7D3', '#B45A12', '#F2A867'),
  garden: T('#DFF1DA', '#3B7A2C', '#8FD07C'),
  plants: T('#DFF1DA', '#3B7A2C', '#8FD07C'),
  pets: T('#F3E6D6', '#8A5A22', '#D9A86C'),
  planning: T('#EFEBE3', '#6F6A60', '#B9B4AA'),
  children: T('#FBE3EA', '#B03A5E', '#F08FAD'),
  vehicle: T('#DDE6F3', '#3A5A8C', '#93B1E0'),
  house: T('#EFEBE3', '#6F6A60', '#B9B4AA'),
  family: T('#FBE3EA', '#B03A5E', '#F08FAD'),
  other: T('#EFEBE3', '#6F6A60', '#B9B4AA'),
};
export function areaColor(category: string | null | undefined, dark: boolean): Tint {
  const a = AreaColors[category ?? 'other'] ?? AreaColors.other;
  return dark ? a.dark : a.light;
}

/** Personenfarben in Beitrittsreihenfolge (D2). */
export const PersonColors = {
  light: ['#12694F', '#2F6FD0', '#8E4FC4', '#D9574A', '#C98512', '#1E8A9A'],
  dark: ['#3FAF88', '#5B8EE0', '#A877D6', '#E27A6F', '#D9A040', '#3FA9B8'],
} as const;

/** Bauplaner (spec 23): Materialfarben der gezeichneten Objekte. Flächen werden in planner.shade() heller oder dunkler. */
export const PlanColors = {
  light: {
    wood: '#D9AE78', dark: '#55534E', white: '#F2EFE9', metal: '#B4BBC0', fabric: '#7FA8C9', green: '#7DB46C', stone: '#B9B2A6', water: '#7CC4DE',
    glass: '#BFE0EA', warm: '#E8873A', floor: '#EADFCB', grass: '#CFE3BE', van: '#D3D6D6', wall: '#F6F2EA', wallEdge: '#C9C1B2', sheet: '#FFFFFF',
  },
  dark: {
    wood: '#B98A55', dark: '#45443F', white: '#CFCBC3', metal: '#8B9398', fabric: '#5F88AA', green: '#5B8F4C', stone: '#8A8479', water: '#4F9AB5',
    glass: '#7FB2C0', warm: '#D9803C', floor: '#4A4335', grass: '#34472C', van: '#3E4343', wall: '#2F322E', wallEdge: '#565A53', sheet: '#1C1F1C',
  },
} as const;

/** Radien: nur diese Werte (spec 20). */
export const Radius = { tag: 8, tile: 12, control: 16, card: 20, hero: 24, full: 999 } as const;

/** Schrift Figtree je Gewicht (auf allen Plattformen geladen, siehe app/_layout.tsx). */
export const FontFamily: Record<number, string> = {
  400: 'Figtree_400Regular',
  500: 'Figtree_500Medium',
  600: 'Figtree_600SemiBold',
  700: 'Figtree_700Bold',
  800: 'Figtree_800ExtraBold',
  900: 'Figtree_800ExtraBold',
};

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;
/** Seitenrand links/rechts auf dem Handy. */
export const PageInset = 20;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 1100;
/** Tippflächen nach Apple/Google-Richtlinien (U2). */
export const TouchTarget = 44;
/** Ab dieser Breite: Navigation seitlich, Inhalt zweispaltig (U1). */
export const WideBreakpoint = 700;
