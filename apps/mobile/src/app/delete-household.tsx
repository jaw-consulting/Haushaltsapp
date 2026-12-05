import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { tr } from '@/i18n';

import { Button, Card, ErrorText, Field, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** S2: Haushalt löschen, nur Admin, doppelt bestätigt (Name eintippen und nochmals bestätigen). */
export default function DeleteHousehold() {
  const { household, isAdmin, refresh } = useHousehold();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!household) return null;
  if (!isAdmin) {
    return (
      <Screen>
        <Hint>{tr('Nur Admins können den Haushalt löschen.')}</Hint>
      </Screen>
    );
  }

  const matches = name.trim().toLowerCase() === household.name.trim().toLowerCase();

  async function remove() {
    setBusy(true);
    setError(null);
    // Belege im Speicher zuerst entfernen (danach fehlt die Berechtigung dafür)
    await removeAttachments(household!.id);
    const { error } = await supabase.rpc('delete_household', { p_household_id: household!.id, p_confirm_name: name });
    if (error) {
      setBusy(false);
      return setError(friendlyError(error));
    }
    await refresh();
    router.replace('/');
  }

  function confirm() {
    Alert.alert(tr('Wirklich löschen?'), tr('«{0}» wird für alle Mitglieder endgültig gelöscht.', household!.name), [
      { text: tr('Abbrechen'), style: 'cancel' },
      { text: tr('Endgültig löschen'), style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <Screen>
      <Title>{tr('Haushalt löschen')}</Title>
      <Card>
        <Hint>{tr('Alle Ämtli, der Verlauf, Projekte, Sparziele und Belege werden für alle Mitglieder gelöscht. Das lässt sich nicht rückgängig machen.')}</Hint>
        <Hint>{tr('Tipp: Exportiere vorher, was du behalten möchtest.')}</Hint>
      </Card>
      <Field label={tr('Zum Bestätigen «{0}» eintippen', household.name)} value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Haushalt löschen')} variant="danger" loading={busy} disabled={!matches} onPress={confirm} />
    </Screen>
  );
}

async function removeAttachments(householdId: string) {
  const { data } = await supabase.from('attachments').select('storage_path').eq('household_id', householdId);
  const paths = (data ?? []).map((a) => a.storage_path as string);
  for (let i = 0; i < paths.length; i += 100) {
    await supabase.storage.from('attachments').remove(paths.slice(i, i + 100));
  }
}
