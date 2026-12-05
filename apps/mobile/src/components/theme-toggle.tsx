import { Pressable, StyleSheet } from 'react-native';
import { tr } from '@/i18n';

import { Icon } from '@/components/icons';
import { TouchTarget } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { setThemePref } from '@/lib/theme-pref';

/** Sonne/Mond oben rechts: wechselt zwischen hellem und dunklem Design. */
export function ThemeToggle() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <Pressable
      onPress={() => setThemePref(dark ? 'light' : 'dark')}
      accessibilityRole="button"
      accessibilityLabel={dark ? tr('Helles Design einschalten') : tr('Dunkles Design einschalten')}
      hitSlop={8}
      style={({ pressed }) => [styles.btn, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={dark ? 'sun' : 'moon'} size={20} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: TouchTarget, height: TouchTarget, borderRadius: TouchTarget / 2, alignItems: 'center', justifyContent: 'center' },
});
