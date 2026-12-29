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
type Tint = { bg: string; fg: string };

export const Colors = {
  // 2026-12-29 Jamal: «wie ein CRM, zu kalt». Richtung A «Sonnig»: Creme, Koralle, warme Grautöne (claude/design/waermer/).
  // accent = Terrakotta-Koralle für Text, Symbole und Ränder (Kontrast ≥ 4.5 auf Creme); accentFill = helle Koralle für
  // Knöpfe und Flächen, darauf onAccent (dunkel, Kontrast 6.5).
  light: {
    text: '#3B2F2A',
    background: '#FFF7EE',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F7EADC',
    textSecondary: '#6E6058',
    textMuted: '#7A6B60',
    border: '#F0E2D3',
    accent: '#B23E22',
    accentSoft: '#FFE3D8',
    accentFill: '#FF7A59',
    onAccent: '#2A1A12',
    sunny: '#FF7A59',
    hero: '#B23E22',
    heroBorder: '#B23E22',
    onHero: '#FFFFFF',
    onHeroSoft: 'rgba(255,255,255,0.88)',
    joy: '#E8873A',
    joySoft: '#FFEBC7',
    onJoySoft: '#6B4A22',
    overdue: '#7E6250', // Testkunden 29.12.: grau-braun statt Warnfarbe
    warning: '#9A5200',
    warningSoft: '#FFF0DB',
    danger: '#B8322A',
    tabBar: '#FFFFFF',
    segmentOn: '#FFFFFF',
    toast: '#3B2F2A',
    onToast: '#FFF7EE',
    toastAction: '#FFB49C',
  },
  dark: {
    text: '#F6EEE8',
    background: '#1B1613',
    backgroundElement: '#26201C',
    backgroundSelected: '#332A24',
    textSecondary: '#BFB1A6',
    textMuted: '#857669',
    border: '#3A302A',
    accent: '#FF9A7A',
    accentSoft: '#4A2A20',
    accentFill: '#FF9A7A',
    onAccent: '#2A1A12',
    sunny: '#FF8A68',
    hero: '#4A2A20',
    heroBorder: '#6A3A2A',
    onHero: '#FFFFFF',
    onHeroSoft: 'rgba(255,255,255,0.82)',
    joy: '#F5A65B',
    joySoft: '#3A2A1C',
    onJoySoft: '#F5D2AE',
    overdue: '#CDB29E',
    warning: '#F0A443',
    warningSoft: '#3A2A14',
    danger: '#F26D66',
    tabBar: '#221C18',
    segmentOn: '#403630',
    toast: '#F6EEE8',
    onToast: '#3B2F2A',
    toastAction: '#B23E22',
  },
} as const;

/** Auswahlrad (Richtung A): jeder Bereich sein eigenes Pastell, Symbol in der passenden dunklen Farbe. */
export const WheelTints: Record<string, { light: Tint; dark: Tint }> = {
  tasks: { light: { bg: '#C9EEDB', fg: '#1E6B4A' }, dark: { bg: '#1F3A2E', fg: '#7FD3AC' } },
  todo: { light: { bg: '#FFD6E4', fg: '#9C2F57' }, dark: { bg: '#3E2230', fg: '#F29BBB' } },
  shopping: { light: { bg: '#FFD9C7', fg: '#A3401E' }, dark: { bg: '#43271C', fg: '#FFAD8C' } },
  savings: { light: { bg: '#FFF0B8', fg: '#7A5A00' }, dark: { bg: '#3B3216', fg: '#F2CF6B' } },
  projects: { light: { bg: '#E5DBFF', fg: '#5A3FB0' }, dark: { bg: '#2E2745', fg: '#B9A6F5' } },
  kids: { light: { bg: '#D3ECFF', fg: '#245F94' }, dark: { bg: '#1E3042', fg: '#8EC5F2' } },
  car: { light: { bg: '#DDE6F3', fg: '#3A5A8C' }, dark: { bg: '#232D3B', fg: '#93B1E0' } },
};
export function wheelTint(key: string, dark: boolean): Tint {
  const t = WheelTints[key] ?? WheelTints.tasks;
  return dark ? t.dark : t.light;
}

/** Bereichsfarben: Fläche (bg) und Symbol (fg) je Kategorie, hell und dunkel (D2). */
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
  // Seit Ozeanblau als Marke: Blau ans Ende, damit Person 2 nicht wie ein Knopf aussieht
  // Richtung A: warme, freundliche Töne, gut unterscheidbar
  light: ['#D9603E', '#2E8A64', '#7A5BD6', '#B7790F', '#2A7FA8', '#C2456E'],
  dark: ['#FF9A7A', '#6CC6A0', '#A898F0', '#F2C14E', '#6FB8E0', '#F08FAD'],
} as const;

/** Bauplaner (spec 23): Materialfarben der gezeichneten Objekte. Flächen werden in planner.shade() heller oder dunkler. */
export const PlanColors = {
  light: {
    wood: '#D9AE78', dark: '#55534E', white: '#F2EFE9', metal: '#B4BBC0', fabric: '#7FA8C9', green: '#7DB46C', stone: '#B9B2A6', water: '#7CC4DE',
    glass: '#BFE0EA', warm: '#E8873A', floor: '#EADFCB', grass: '#CFE3BE', van: '#D3D6D6', wall: '#F6F2EA', wallEdge: '#C9C1B2', sheet: '#FFFFFF',
  },
  dark: {
    wood: '#B98A55', dark: '#45443F', white: '#CFCBC3', metal: '#8B9398', fabric: '#5F88AA', green: '#5B8F4C', stone: '#8A8479', water: '#4F9AB5',
    glass: '#7FB2C0', warm: '#D9803C', floor: '#4A4335', grass: '#34472C', van: '#3E4343', wall: '#2F322E', wallEdge: '#565A53', sheet: '#1A1E24',
  },
} as const;

/** Radien: nur diese Werte (spec 20). */
export const Radius = { tag: 8, tile: 14, control: 18, card: 24, hero: 28, full: 999 } as const;

/** Richtung A «Sonnig»: Nunito (rund, freundlich) je Gewicht, Titel in Fredoka. Geladen in app/_layout.tsx. */
export const FontFamily: Record<number, string> = {
  400: 'Nunito_400Regular',
  500: 'Nunito_600SemiBold',
  600: 'Nunito_700Bold',
  700: 'Nunito_800ExtraBold',
  800: 'Nunito_800ExtraBold',
  900: 'Nunito_900Black',
};
export const HeadFamily = 'Fredoka_600SemiBold';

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
