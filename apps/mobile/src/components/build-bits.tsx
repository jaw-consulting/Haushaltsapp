/** Bausteine des KI-Entwurfs (spec 32), die auch ausserhalb seines Bildschirms vorkommen. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { Build3D } from '@/components/build-view';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, ListGroup, ListRow, useElevation } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Drawing } from '@/lib/bauplaner';
import { useBuildQuota } from '@/lib/build/client';
import { currentBuild, MAX_ASK, readBuild } from '@/lib/build/model';
import type { ProjectCategory } from '@/lib/planner';
import { pickImage, takePhoto, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';

/** Einstieg. Erscheint nur, wenn die Datenbank den KI-Entwurf kennt; ohne Ultra führt er zum Beispiel. */
export function BuildEntry({ projectId, category }: { projectId?: string; category?: ProjectCategory }) {
  const { household } = useHousehold();
  const { quota } = useBuildQuota(household?.id);
  if (!quota) return null;
  return (
    <ListGroup>
      <ListRow
        icon="cube"
        title={tr('Mit KI entwerfen')}
        hint={quota.active ? tr('Beschreibe es, und es steht in 3D da') : tr('Beschreibe es, und es steht in 3D da. Mit Abo Ultra.')}
        onPress={() => router.push({ pathname: '/project/build', params: { ...(projectId ? { projectId } : {}), ...(category ? { category } : {}) } })}
      />
    </ListGroup>
  );
}

/** Ein gespeicherter Entwurf als Bild, ein Tipp öffnet ihn. */
export function BuildCard({ drawing, height }: { drawing: Drawing; height: number }) {
  const theme = useTheme();
  const elevation = useElevation();
  const doc = readBuild(drawing.shapes);
  const model = doc ? currentBuild(doc) : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/project/build', params: { id: drawing.id } })}
      accessibilityRole="button"
      accessibilityLabel={tr('KI-Entwurf {0} öffnen', drawing.title)}
      style={({ pressed }) => [{ borderRadius: Radius.card, backgroundColor: theme.backgroundElement, padding: Spacing.two, opacity: pressed ? 0.85 : 1 }, elevation]}>
      <View pointerEvents="none">
        {model ? <Build3D model={model} height={height} /> : <View style={{ height, alignItems: 'center', justifyContent: 'center' }}><Icon name="cube" size={44} color={theme.textSecondary} /></View>}
      </View>
      <View style={{ padding: Spacing.two }}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {drawing.title}
        </ThemedText>
        <Hint>{doc?.head.busy ? tr('Die KI baut gerade …') : model ? tr('KI-Entwurf · {0} Teile', model.parts.length) : tr('KI-Entwurf')}</Hint>
      </View>
    </Pressable>
  );
}

/** Wunsch als Text, dazu wenn gewünscht ein Foto oder eine Skizze. */
export function AskBox({
  label,
  placeholder,
  button,
  left,
  initial = '',
  onSend,
}: {
  label: string;
  placeholder: string;
  button: string;
  left: number;
  initial?: string;
  /** Gibt einen Fehlertext zurück oder null. Der Text bleibt stehen, geleert wird über einen neuen key. */
  onSend: (ask: string, photo: PickedFile | null) => Promise<string | null>;
}) {
  const [ask, setAsk] = useState(initial);
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (get: () => Promise<PickedFile | null>) => {
    const f = await get();
    if (f) setPhoto(f);
  };
  return (
    <Card>
      <Field label={label} value={ask} onChangeText={setAsk} multiline maxLength={MAX_ASK} placeholder={placeholder} style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.two + 4 }} />
      {photo ? (
        <ListRow icon="check" title={tr('Foto ist dabei')} right={<Button title={tr('Entfernen')} variant="ghost" onPress={() => setPhoto(null)} />} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
          <Button title={tr('Foto machen')} variant="secondary" onPress={() => choose(takePhoto)} />
          <Button title={tr('Bild wählen')} variant="secondary" onPress={() => choose(pickImage)} />
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      <Button
        title={button}
        icon="cube"
        loading={busy}
        disabled={ask.trim().length < 3 || left <= 0}
        onPress={async () => {
          setBusy(true);
          setError(null);
          const e = await onSend(ask, photo);
          setBusy(false);
          setError(e);
        }}
      />
      <Hint>{left > 0 ? tr('Noch {0} Entwürfe oder Änderungen diesen Monat.', left) : tr('Die KI-Entwürfe für diesen Monat sind aufgebraucht. Am 1. geht es weiter.')}</Hint>
      <Hint>{tr('Dein Text und dein Foto gehen an die KI Claude von Anthropic in den USA und werden dort höchstens 30 Tage gespeichert.')}</Hint>
    </Card>
  );
}
