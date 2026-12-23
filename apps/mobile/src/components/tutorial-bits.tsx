import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { endTutorial, nextTutorialStep, tutorialSteps, useTutorialStep, useTutorialTarget, type TutorialTarget } from '@/lib/tutorial';

/** spec 17 V12: Rahmen um das Element, das der Rundgang gerade erklärt. */
export function Highlight({ target, children, style }: { target: TutorialTarget; children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  const on = useTutorialTarget(target);
  return <View style={[style, on ? [styles.ring, { borderColor: theme.accent, shadowColor: theme.accent }] : null]}>{children}</View>;
}

/** Karte des Rundgangs über der Navigation. Lässt den Rest der App bedienbar (zum Ausprobieren). */
export function TutorialCard({ bottom, wide }: { bottom: number; wide: boolean }) {
  const theme = useTheme();
  const step = useTutorialStep();
  if (step === null) return null;
  const s = tutorialSteps()[step];
  const last = step === tutorialSteps().length - 1;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[
          styles.card,
          { backgroundColor: theme.backgroundElement, borderColor: theme.accent, marginBottom: bottom },
          wide ? { alignSelf: 'center', width: 420 } : null,
        ]}>
        <ThemedText type="small" themeColor="textSecondary">
          {tr('Rundgang {0} von {1}', step + 1, tutorialSteps().length)}
        </ThemedText>
        <ThemedText style={{ fontWeight: 800, fontSize: 18 }}>{s.title}</ThemedText>
        <ThemedText>{s.text}</ThemedText>
        <View style={{ flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end' }}>
          {!last ? <Button title={tr('Beenden')} variant="ghost" onPress={endTutorial} /> : null}
          <Button title={last ? tr('Fertig') : tr('Weiter')} onPress={nextTutorialStep} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: 3, borderRadius: 18, padding: 2, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  card: { marginHorizontal: Spacing.three, borderWidth: 2, borderRadius: 20, padding: Spacing.three, gap: Spacing.one, elevation: 8 },
});
