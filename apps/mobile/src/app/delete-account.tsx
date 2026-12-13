import { useState } from 'react';
import { Alert } from 'react-native';

import { Button, Card, ErrorText, Field, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

const CONFIRM = 'LÖSCHEN';

/** S9 / D7: Konto löschen. Persönliche Daten weg, frühere Beiträge bleiben im Haushalt anonym. */
export default function DeleteAccount() {
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastLogin = !!me && !members.some((m) => m.id !== me.id && m.user_id);

  async function remove() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
    if (error) {
      setBusy(false);
      return setError(friendlyError(error));
    }
    await supabase.auth.signOut();
  }

  function confirm() {
    Alert.alert('Konto endgültig löschen?', 'Das lässt sich nicht rückgängig machen.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Konto löschen', style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <Screen>
      <Title>Konto löschen</Title>
      <Card>
        <Hint>Gelöscht werden deine E-Mail-Adresse, dein Name, deine Einstellungen und Geräte für Mitteilungen.</Hint>
        <Hint>Was du im Haushalt erledigt oder eingezahlt hast, bleibt für die anderen sichtbar, aber ohne deinen Namen («Ehemaliges Mitglied»).</Hint>
        {household && lastLogin ? (
          <Hint>{`Du bist die letzte Person mit Konto in «${household.name}». Der Haushalt wird mit allen Daten gelöscht.`}</Hint>
        ) : null}
        <Hint>Sicherungskopien werden nach spätestens 30 Tagen überschrieben.</Hint>
      </Card>
      <Field label={`Zum Bestätigen ${CONFIRM} eintippen`} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} />
      <ErrorText>{error}</ErrorText>
      <Button title="Konto löschen" variant="danger" loading={busy} disabled={text.trim().toUpperCase() !== CONFIRM} onPress={confirm} />
    </Screen>
  );
}
