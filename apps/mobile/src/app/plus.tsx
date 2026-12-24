import { router } from 'expo-router';
import { Platform } from 'react-native';
import { tr } from '@/i18n';

import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen, Title } from '@/components/ui';
import { PLUS_FEATURES, PLUS_PRICE, SCAN_FEATURE, SCAN_FEATURE_WEB } from '@/lib/plus';
import { canScanReceipts } from '@/lib/receipt-scan';
import { WEB_SALES } from '@/lib/abo';
import { ULTRA_PRICE, useUltra } from '@/lib/ultra';
import { useHousehold } from '@/providers/household';

/** P3–P6: Was Plus bringt, was gratis bleibt. Kauf kommt mit dem Store-Release (In-App-Abo). */
export default function Plus() {
  const { active, trial, daysLeft } = usePlus();
  const ultra = useUltra(useHousehold().household?.id);
  const store = Platform.OS === 'ios' ? tr('App Store') : Platform.OS === 'android' ? tr('Google Play') : tr('App Store oder Google Play');

  return (
    <Screen>
      <Title>{tr('Haushalt Plus')}</Title>
      {active && trial ? <Hint>{tr('Ihr testet Plus gratis, noch {0} {1}.', daysLeft, daysLeft === 1 ? tr('Tag') : tr('Tage'))}</Hint> : null}
      {active && !trial ? <Hint>{tr('Plus ist für euren Haushalt aktiv. Danke!')}</Hint> : null}
      {!active ? <Hint>{tr('Die Testphase ist vorbei. Alles bleibt lesbar, für Neues in diesen Bereichen braucht ihr Plus.')}</Hint> : null}
      <Card>
        <ThemedText type="smallBold">{tr('Mit Plus')}</ThemedText>
        {PLUS_FEATURES.map((f) => (f === SCAN_FEATURE && !canScanReceipts ? SCAN_FEATURE_WEB : f)).map((f) => (
          <ThemedText key={f}>{`• ${f}`}</ThemedText>
        ))}
        <Hint>{tr('Ein Abo gilt für alle im Haushalt.')}</Hint>
      </Card>
      <Card>
        <ThemedText type="smallBold">{tr('Immer gratis')}</ThemedText>
        <Hint>{tr('Ämtli, Fairness-Übersicht, Wochenrückblick, Erinnerungen, Einkaufsliste, Kommentare und Datenexport. Nie Werbung.')}</Hint>
      </Card>
      <Card>
        <ThemedText>{PLUS_PRICE.monthly}</ThemedText>
        <ThemedText>{tr('oder {0}', PLUS_PRICE.yearly)}</ThemedText>
      </Card>
      <Card>
        <ThemedText type="smallBold">{tr('Haushalt Ultra')}</ThemedText>
        <ThemedText>{tr('Alles aus Plus, dazu die App mit der Stimme steuern: Ämtli, Einkauf und mehr. Die KI versteht auch lange Sätze.')}</ThemedText>
        {ultra.active ? <Hint>{tr('Ultra ist für euren Haushalt aktiv. Noch {0} Sprachbefehle diesen Monat.', ultra.left)}</Hint> : null}
        <ThemedText>{ULTRA_PRICE.monthly}</ThemedText>
        <ThemedText>{tr('oder {0}', ULTRA_PRICE.yearly)}</ThemedText>
      </Card>
      {WEB_SALES && Platform.OS === 'web' ? (
        <Button title={ultra.active ? tr('Abo ansehen') : tr('Ultra abonnieren')} onPress={() => router.push('/abo')} />
      ) : (
        <>
          <Button title={tr('Abschliessen über {0}', store)} disabled onPress={() => {}} />
          <Hint>{tr('Das Abo kann man abschliessen, sobald die App im Store ist.')}</Hint>
        </>
      )}
    </Screen>
  );
}
