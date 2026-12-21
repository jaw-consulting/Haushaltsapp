import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';
import { ThemedText } from '@/components/themed-text';

import { Chips, SectionTitle } from '@/components/controls';

import { Button, Card, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { MODULES, toggleModule, type ModuleKey } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { HOUSEHOLD_TYPES, type HouseholdType } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

export default function CreateHousehold() {
  const { refresh } = useHousehold();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [type, setType] = useState<HouseholdType>('couple');
  const [modules, setModules] = useState<ModuleKey[]>(['chores']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const { data: id, error } = await supabase.rpc('create_household', {
      p_name: name.trim(),
      p_display_name: displayName.trim(),
      p_modules: modules,
    });
    if (error) {
      setBusy(false);
      setError(friendlyError(error));
      return;
    }
    await supabase.from('households').update({ household_type: type }).eq('id', id as string);
    await refresh();
    router.replace('/setup'); // A1: weiter zu den Vorlagen
  }

  return (
    <Screen>
      <Field label={tr('Name des Haushalts')} value={name} onChangeText={setName} placeholder={tr('z. B. Familie Weber')} maxLength={80} />
      <Field label={tr('Dein Name im Haushalt')} value={displayName} onChangeText={setDisplayName} placeholder={tr('z. B. Sandra')} maxLength={50} />
      <SectionTitle>{tr('Wer wohnt hier?')}</SectionTitle>
      <Chips options={HOUSEHOLD_TYPES} value={type} onChange={setType} />
      <Card>
        <Hint>{tr('Welche Bereiche wollt ihr nutzen? Du kannst das später ändern.')}</Hint>
        {MODULES.map((m) =>
          // Nutzertest M3: was immer dabei ist, braucht keinen Schalter
          m.required ? (
            <View key={m.key} style={{ gap: 2 }}>
              <ThemedText type="smallBold">{`${m.label} ✓`}</ThemedText>
              <Hint>{tr('Immer dabei')}</Hint>
            </View>
          ) : (
          <ToggleRow
            key={m.key}
            label={m.label}
            description={m.description}
            value={modules.includes(m.key)}
            disabled={m.required}
            onChange={() => setModules((cur) => toggleModule(cur, m.key))}
          />
          ),
        )}
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Haushalt erstellen')} onPress={create} loading={busy} disabled={!name.trim() || !displayName.trim()} />
    </Screen>
  );
}
