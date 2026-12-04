import { router, Stack } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { MODULES } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Home() {
  const { household, members, me, isAdmin, refresh } = useHousehold();
  if (!household) return null;

  const active = MODULES.filter((m) => household.enabled_modules.includes(m.key));

  function leave() {
    Alert.alert('Haushalt verlassen?', `Du verlässt «${household!.name}».`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Verlassen',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('members').delete().eq('id', me!.id);
          if (error) Alert.alert('Nicht möglich', friendlyError(error));
          else refresh();
        },
      },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: household.name }} />
      <View style={{ gap: Spacing.two }}>
        <Button title="Eure Woche" variant="secondary" onPress={() => router.push('/week')} />
        <Button title="Abwesenheit eintragen" variant="secondary" onPress={() => router.push('/absence')} />
        <Button title="Ressorts" variant="secondary" onPress={() => router.push('/areas')} />
        <Button title="Erinnerungen" variant="secondary" onPress={() => router.push('/settings')} />
      </View>
      <Card>
        <ThemedText type="smallBold">Mitglieder ({members.length})</ThemedText>
        {members.map((m) => (
          <Pressable
            key={m.id}
            disabled={!isAdmin}
            onPress={() => router.push({ pathname: '/member/[id]', params: { id: m.id } })}
            accessibilityRole={isAdmin ? 'button' : undefined}
            style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.one }}>
            <ThemedText>
              {m.display_name}
              {m.id === me?.id ? ' (du)' : ''}
            </ThemedText>
            <Hint>{m.role === 'admin' ? 'Admin' : m.user_id ? 'Mitglied' : 'ohne Login'}</Hint>
          </Pressable>
        ))}
      </Card>
      {isAdmin ? (
        <View style={{ gap: Spacing.two }}>
          <Button title="Mitglieder einladen" onPress={() => router.push('/invite')} />
          <Button title="Person ohne Login hinzufügen" variant="secondary" onPress={() => router.push('/add-person')} />
        </View>
      ) : null}

      <Card>
        <ThemedText type="smallBold">Aktive Module</ThemedText>
        {active.map((m) => (
          <ThemedText key={m.key}>{m.label}</ThemedText>
        ))}
        {isAdmin ? <Button title="Module ändern" variant="secondary" onPress={() => router.push('/modules')} /> : null}
      </Card>

      <Button title="Haushalt verlassen" variant="danger" onPress={leave} />
      <Button title="Abmelden" variant="danger" onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
