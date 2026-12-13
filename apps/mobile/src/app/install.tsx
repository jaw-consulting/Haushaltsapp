import { useState, useSyncExternalStore } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen } from '@/components/ui';
import { canPromptInstall, deviceKind, isInstalled, promptInstall, subscribeInstall } from '@/lib/pwa';

/** Web-App auf den Home-Bildschirm holen: Vollbild, eigenes Symbol, startet wie eine App. */
export default function Install() {
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, canPromptInstall);
  const [done, setDone] = useState(isInstalled());
  const kind = deviceKind();

  if (done) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">Schon installiert</ThemedText>
          <Hint>Die Haushaltsapp liegt auf deinem Home-Bildschirm. Öffne sie am besten immer von dort.</Hint>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {canPrompt ? (
        <Card>
          <ThemedText type="smallBold">Mit einem Tipp installieren</ThemedText>
          <Hint>Die App bekommt ein eigenes Symbol, startet im Vollbild und ist auch ohne Browser schnell da.</Hint>
          <Button title="Jetzt installieren" onPress={async () => setDone(await promptInstall())} />
        </Card>
      ) : null}
      {kind === 'ios' ? (
        <Card>
          <ThemedText type="smallBold">iPhone und iPad</ThemedText>
          <Hint>1. Öffne diese Seite in Safari.</Hint>
          <Hint>2. Tippe unten auf «Teilen» (Quadrat mit Pfeil nach oben).</Hint>
          <Hint>3. Wähle «Zum Home-Bildschirm» und tippe auf «Hinzufügen».</Hint>
        </Card>
      ) : null}
      {kind === 'android' && !canPrompt ? (
        <Card>
          <ThemedText type="smallBold">Android</ThemedText>
          <Hint>1. Öffne diese Seite in Chrome.</Hint>
          <Hint>2. Tippe oben rechts auf die drei Punkte.</Hint>
          <Hint>3. Wähle «App installieren» oder «Zum Startbildschirm hinzufügen».</Hint>
        </Card>
      ) : null}
      {kind === 'desktop' && !canPrompt ? (
        <Card>
          <ThemedText type="smallBold">Computer</ThemedText>
          <Hint>
            In Chrome oder Edge: Symbol «Installieren» rechts in der Adresszeile anklicken. Safari auf dem Mac: Ablage › Zum Dock
            hinzufügen.
          </Hint>
        </Card>
      ) : null}
      <Card>
        <ThemedText type="smallBold">Gut zu wissen</ThemedText>
        <Hint>Deine Daten bleiben dieselben. Du kannst dich auf dem Home-Bildschirm einmal neu anmelden müssen.</Hint>
      </Card>
    </Screen>
  );
}
