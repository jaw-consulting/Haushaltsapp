import { useState, useSyncExternalStore } from 'react';
import { APP_NAME } from '@/constants/brand';
import { tr } from '@/i18n';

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
          <ThemedText type="smallBold">{tr('Schon installiert')}</ThemedText>
          <Hint>{tr('{0} liegt auf deinem Home-Bildschirm. Öffne die App am besten immer von dort.', APP_NAME)}</Hint>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {canPrompt ? (
        <Card>
          <ThemedText type="smallBold">{tr('Mit einem Tipp installieren')}</ThemedText>
          <Hint>{tr('Die App bekommt ein eigenes Symbol, startet im Vollbild und ist auch ohne Browser schnell da.')}</Hint>
          <Button title={tr('Jetzt installieren')} onPress={async () => setDone(await promptInstall())} />
        </Card>
      ) : null}
      {kind === 'ios' ? (
        <Card>
          <ThemedText type="smallBold">{tr('iPhone und iPad')}</ThemedText>
          <Hint>{tr('1. Öffne diese Seite in Safari.')}</Hint>
          <Hint>{tr('2. Tippe unten auf «Teilen» (Quadrat mit Pfeil nach oben).')}</Hint>
          <Hint>{tr('3. Wähle «Zum Home-Bildschirm» und tippe auf «Hinzufügen».')}</Hint>
        </Card>
      ) : null}
      {kind === 'android' && !canPrompt ? (
        <Card>
          <ThemedText type="smallBold">{tr('Android')}</ThemedText>
          <Hint>{tr('1. Öffne diese Seite in Chrome.')}</Hint>
          <Hint>{tr('2. Tippe oben rechts auf die drei Punkte.')}</Hint>
          <Hint>{tr('3. Wähle «App installieren» oder «Zum Startbildschirm hinzufügen».')}</Hint>
        </Card>
      ) : null}
      {kind === 'desktop' && !canPrompt ? (
        <Card>
          <ThemedText type="smallBold">{tr('Computer')}</ThemedText>
          <Hint>
            {tr('In Chrome oder Edge: Symbol «Installieren» rechts in der Adresszeile anklicken. Safari auf dem Mac: Ablage › Zum Dock hinzufügen.')}
          </Hint>
        </Card>
      ) : null}
      <Card>
        <ThemedText type="smallBold">{tr('Gut zu wissen')}</ThemedText>
        <Hint>{tr('Deine Daten bleiben dieselben. Du kannst dich auf dem Home-Bildschirm einmal neu anmelden müssen.')}</Hint>
      </Card>
    </Screen>
  );
}
