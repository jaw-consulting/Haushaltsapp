import { useState } from 'react';
import { View } from 'react-native';

import { CategoryTile } from '@/components/avatar';
import { Icon } from '@/components/icons';
import { SignInForm } from '@/components/sign-in-form';
import { ThemedText } from '@/components/themed-text';
import { Hint, Screen } from '@/components/ui';
import { APP_NAME } from '@/constants/brand';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';

/** spec 20: erster Eindruck. Markenzeichen, ein Satz, drei Gründe, dann gleich das Formular. */
export default function SignIn() {
  const theme = useTheme();
  const [farewell] = useState(() => {
    try {
      const v = globalThis.sessionStorage?.getItem('account-deleted') === '1';
      globalThis.sessionStorage?.removeItem('account-deleted');
      return v;
    } catch {
      return false;
    }
  });
  const reasons: { category: string; text: string }[] = [
    { category: 'cleaning', text: tr('Ämtli fair verteilen, alle sehen, wer was macht') },
    { category: 'shopping', text: tr('Einkauf und Ausgaben gemeinsam im Griff') },
    { category: 'children', text: tr('Danke sagen und Sterne sammeln, auch für Kinder') },
  ];
  return (
    <Screen>
      {farewell ? <Hint>{tr('Dein Konto ist gelöscht. Danke fürs Ausprobieren!')}</Hint> : null}
      <View style={{ gap: Spacing.three, paddingTop: Spacing.four }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 56, height: 56, borderRadius: Radius.card, backgroundColor: theme.accentFill, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="home" size={30} color={theme.onAccent} strokeWidth={2.2} />
          </View>
          <ThemedText style={{ fontSize: 28, lineHeight: 34, fontWeight: 800, letterSpacing: -0.5, color: theme.accent }}>{APP_NAME}</ThemedText>
        </View>
        <View style={{ gap: Spacing.one }}>
          <ThemedText type="title" accessibilityRole="header" style={{ fontSize: 32, lineHeight: 38 }}>
            {tr('Willkommen')}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={{ fontSize: 17, lineHeight: 24 }}>
            {tr('Plant Ämtli, Projekte und Sparziele gemeinsam als Haushalt.')}
          </ThemedText>
        </View>
        <View style={{ gap: 12, marginBottom: Spacing.two }}>
          {reasons.map((r) => (
            <View key={r.category} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <CategoryTile category={r.category} size={36} />
              <ThemedText style={{ flex: 1 }}>{r.text}</ThemedText>
            </View>
          ))}
        </View>
      </View>
      <SignInForm />
    </Screen>
  );
}
