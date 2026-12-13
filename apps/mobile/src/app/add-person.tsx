import { router } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function AddPerson() {
  const { household, refresh } = useHousehold();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('members').insert({ household_id: household!.id, display_name: name.trim() });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    router.back();
  }

  return (
    <Screen>
      <Hint>Für Personen ohne eigenes Handy, zum Beispiel Kinder. Ihnen können später Ämtli zugewiesen werden.</Hint>
      <Field label="Vor- oder Spitzname" value={name} onChangeText={setName} placeholder="z. B. Lia" maxLength={30} autoFocus />
      <Hint>Bitte nur den Vor- oder Spitznamen. Mehr braucht die App nicht.</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title="Hinzufügen" onPress={add} loading={busy} disabled={!name.trim()} />
    </Screen>
  );
}
