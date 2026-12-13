import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Toast } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { SHORTCUTS, shortcutUrl } from '@/lib/shortcuts';

/** H8: Kurzbefehle erklären und Links zum Kopieren für Siri-Kurzbefehle und andere Automationen. */
export default function Shortcuts() {
  const [toast, setToast] = useState<string | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Card>
          <ThemedText type="smallBold">App-Symbol lange drücken</ThemedText>
          <Hint>
            {Platform.OS === 'android'
              ? 'Halte das Symbol der App gedrückt. Du kannst einen Eintrag auch als eigenes Symbol auf den Startbildschirm ziehen.'
              : 'Halte das Symbol der App gedrückt, dann erscheinen diese vier Kurzbefehle.'}
          </Hint>
        </Card>
        <Card>
          <ThemedText type="smallBold">Mit Siri</ThemedText>
          <Hint>
            Öffne die App «Kurzbefehle», tippe auf +, wähle «URL öffnen» und füge den Link ein. Gib dem Kurzbefehl einen Namen, z. B. «Ämtli
            erfassen». Dann reicht: «Hey Siri, Ämtli erfassen».
          </Hint>
        </Card>
        {SHORTCUTS.map((s) => (
          <Card key={s.id}>
            <ThemedText type="smallBold">{s.title}</ThemedText>
            <Hint>{shortcutUrl(s)}</Hint>
            <Button
              title="Link kopieren"
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(shortcutUrl(s));
                setToast('Link kopiert');
              }}
            />
          </Card>
        ))}
        <View style={{ height: Spacing.five }} />
      </Screen>
      <Toast message={toast} onHide={() => setToast(null)} />
    </View>
  );
}
