/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** Auftrag 11 (U6): warme, freundliche Farben; Karten heben sich vom Hintergrund ab. */
export const Colors = {
  light: {
    text: '#1B1D22',
    background: '#F4F3EF',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E7E5DF',
    textSecondary: '#6A6E76',
    border: '#E4E2DC',
    accent: '#14916F',
    accentSoft: '#DDF3EB',
    onAccent: '#FFFFFF',
    warning: '#C76A00',
    warningSoft: '#FFF0DB',
    danger: '#D2423B',
    tabBar: '#FFFFFF',
  },
  dark: {
    text: '#F2F3F5',
    background: '#111316',
    backgroundElement: '#1C1F24',
    backgroundSelected: '#2A2E35',
    textSecondary: '#A3A8B0',
    border: '#2C3038',
    accent: '#3CC79E',
    accentSoft: '#173A30',
    onAccent: '#0B1F18',
    warning: '#F0A443',
    warningSoft: '#3A2A14',
    danger: '#F26D66',
    tabBar: '#181B1F',
  },
} as const;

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

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 1100;
/** Tippflächen nach Apple/Google-Richtlinien (U2). */
export const TouchTarget = 44;
/** Ab dieser Breite: Navigation seitlich, Inhalt zweispaltig (U1). */
export const WideBreakpoint = 700;
