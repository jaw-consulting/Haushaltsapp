import { Platform } from 'react-native';

import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen, Title } from '@/components/ui';
import { PLUS_FEATURES, PLUS_PRICE } from '@/lib/plus';

/** P3–P6: Was Plus bringt, was gratis bleibt. Kauf kommt mit dem Store-Release (In-App-Abo). */
export default function Plus() {
  const { active, trial, daysLeft } = usePlus();
  const store = Platform.OS === 'ios' ? 'App Store' : Platform.OS === 'android' ? 'Google Play' : 'App Store oder Google Play';

  return (
    <Screen>
      <Title>Haushalt Plus</Title>
      {active && trial ? <Hint>{`Ihr testet Plus gratis, noch ${daysLeft} ${daysLeft === 1 ? 'Tag' : 'Tage'}.`}</Hint> : null}
      {active && !trial ? <Hint>Plus ist für euren Haushalt aktiv. Danke!</Hint> : null}
      {!active ? <Hint>Die Testphase ist vorbei. Alles bleibt lesbar, für Neues in diesen Bereichen braucht ihr Plus.</Hint> : null}
      <Card>
        <ThemedText type="smallBold">Mit Plus</ThemedText>
        {PLUS_FEATURES.map((f) => (
          <ThemedText key={f}>{`• ${f}`}</ThemedText>
        ))}
        <Hint>Ein Abo gilt für alle im Haushalt.</Hint>
      </Card>
      <Card>
        <ThemedText type="smallBold">Immer gratis</ThemedText>
        <Hint>Ämtli, Fairness-Übersicht, Wochenrückblick, Erinnerungen, Einkaufsliste, Kommentare und Datenexport. Nie Werbung.</Hint>
      </Card>
      <Card>
        <ThemedText>{PLUS_PRICE.monthly}</ThemedText>
        <ThemedText>{`oder ${PLUS_PRICE.yearly}`}</ThemedText>
      </Card>
      <Button title={`Abschliessen über ${store}`} disabled onPress={() => {}} />
      <Hint>Das Abo kann man abschliessen, sobald die App im Store ist.</Hint>
    </Screen>
  );
}
