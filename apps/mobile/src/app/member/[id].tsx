import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { Button, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { members, me, refresh } = useHousehold();
  const member = members.find((m) => m.id === id);
  const [name, setName] = useState(member?.display_name ?? '');
  const [error, setError] = useState<string | null>(null);
  if (!member) return null;

  async function save(patch: { display_name?: string; role?: 'admin' | 'member' }) {
    setError(null);
    const { error } = await supabase.from('members').update(patch).eq('id', member!.id);
    if (error) setError(friendlyError(error));
    await refresh();
  }

  function remove() {
    Alert.alert('Entfernen?', `${member!.display_name} wird aus dem Haushalt entfernt.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('members').delete().eq('id', member!.id);
          if (error) return setError(friendlyError(error));
          await refresh();
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen>
      <Field label="Name" value={name} onChangeText={setName} maxLength={50} onEndEditing={() => name.trim() && save({ display_name: name.trim() })} />
      {member.user_id ? (
        <ToggleRow
          label="Admin"
          description="Darf einladen, Module ändern und Mitglieder verwalten"
          value={member.role === 'admin'}
          onChange={(v) => save({ role: v ? 'admin' : 'member' })}
        />
      ) : (
        <>
          <Hint>Person ohne Login. Möchte sie die App selbst nutzen, schick ihr eine persönliche Einladung. Ihr bisheriger Verlauf bleibt erhalten.</Hint>
          <Button title={`${member.display_name} einladen`} variant="secondary" onPress={() => router.push({ pathname: '/invite', params: { memberId: member.id } })} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
      {member.id !== me?.id ? <Button title="Aus dem Haushalt entfernen" variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
