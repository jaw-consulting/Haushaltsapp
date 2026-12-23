import { router } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Chips } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function AddPerson() {
  const { household, refresh } = useHousehold();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // Nutzertest R9 E30: Erwachsene ohne Handy (z. B. Grosspapi) sind keine Kinder
  const [kind, setKind] = useState<'kid' | 'adult' | null>(null);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/members');
  }

  if (added) {
    return (
      <Screen>
        <Card>
          <ThemedText type="subtitle">{tr('{0} hinzugefügt ✓', added)}</ThemedText>
          <Hint>{tr('{0} steht jetzt in der Mitgliederliste und kann Ämtli bekommen.', added)}</Hint>
        </Card>
        <Button title={tr('Fertig')} onPress={close} />
        <Button title={tr('Weitere Person hinzufügen')} variant="secondary" onPress={() => setAdded(null)} />
      </Screen>
    );
  }

  async function add() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('members').insert({ household_id: household!.id, display_name: name.trim(), is_adult: kind === 'adult' });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    // Nutzertest M7: klare Bestätigung, damit niemand ein Kind doppelt anlegt
    setAdded(name.trim());
    setName('');
    setKind(null);
  }

  return (
    <Screen>
      <Hint>{tr('Für Personen ohne eigenes Handy. Ihnen können später Ämtli zugewiesen werden.')}</Hint>
      <Chips
        options={[
          { key: 'kid', label: tr('Kind') },
          { key: 'adult', label: tr('Erwachsen') },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === 'kid' ? <Hint>{tr('Kinder bekommen den Kinder-Modus mit Sternen und Belohnungen.')}</Hint> : null}
      <Field label={tr('Vor- oder Spitzname')} value={name} onChangeText={setName} placeholder={tr('z. B. Lia')} maxLength={30} autoFocus />
      <Hint>{tr('Bitte nur den Vor- oder Spitznamen. Mehr braucht die App nicht.')}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Hinzufügen')} onPress={add} loading={busy} disabled={!name.trim() || !kind} />
    </Screen>
  );
}
