import { router } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';

import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { MODULES, type ModuleKey } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { HOUSEHOLD_TYPES, type HouseholdType } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

export default function CreateHousehold() {
  const { refresh } = useHousehold();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [type, setType] = useState<HouseholdType>('couple');
  // Bedienbarkeit: keine Funktions-Frage beim Start. Alles ist an, abschalten geht unter Einstellungen › Funktionen.
  // Nutzertest R2: Auto nicht von Anfang an (WG ohne Auto sah den Reiter), einschalten unter Finanzen oder Funktionen.
  const modules: ModuleKey[] = MODULES.map((m) => m.key).filter((k) => k !== 'car');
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
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Haushalt erstellen')} onPress={create} loading={busy} disabled={!name.trim() || !displayName.trim()} />
    </Screen>
  );
}
