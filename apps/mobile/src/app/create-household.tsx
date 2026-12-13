import { useState } from 'react';

import { Button, Card, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { MODULES, toggleModule, type ModuleKey } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function CreateHousehold() {
  const { refresh } = useHousehold();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [modules, setModules] = useState<ModuleKey[]>(['chores']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('create_household', {
      p_name: name.trim(),
      p_display_name: displayName.trim(),
      p_modules: modules,
    });
    if (error) {
      setBusy(false);
      setError(friendlyError(error));
      return;
    }
    await refresh(); // wechselt automatisch zur Haushaltsübersicht
  }

  return (
    <Screen>
      <Field label="Name des Haushalts" value={name} onChangeText={setName} placeholder="z. B. Familie Weber" maxLength={80} />
      <Field label="Dein Name im Haushalt" value={displayName} onChangeText={setDisplayName} placeholder="z. B. Jamal" maxLength={50} />
      <Card>
        <Hint>Welche Bereiche wollt ihr nutzen? Du kannst das später ändern.</Hint>
        {MODULES.map((m) => (
          <ToggleRow
            key={m.key}
            label={m.label}
            description={m.description}
            value={modules.includes(m.key)}
            disabled={m.required}
            onChange={() => setModules((cur) => toggleModule(cur, m.key))}
          />
        ))}
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title="Haushalt erstellen" onPress={create} loading={busy} disabled={!name.trim() || !displayName.trim()} />
    </Screen>
  );
}
