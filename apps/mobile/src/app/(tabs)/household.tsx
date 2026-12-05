import { router, Stack } from 'expo-router';
import { Pressable, View } from 'react-native';

import { usePlus } from '@/components/plus-bits';
import { ProposalCard, ShareStats, useOpenProposal } from '@/components/share-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { MODULES } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Home() {
  const { household, members, me, isAdmin } = useHousehold();
  const plus = usePlus();
  const { proposal, reload } = useOpenProposal();
  if (!household) return null;

  // S7: Single-Haushalt ohne Fairness-Übersicht
  const adults = members.filter((m) => m.user_id && m.share_weight > 0).length;
  const active = MODULES.filter((m) => household.enabled_modules.includes(m.key));

  return (
    <Screen>
      <Stack.Screen options={{ title: household.name }} />
      {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}
      {adults > 1 ? <ShareStats compact /> : null}
      <View style={{ gap: Spacing.two }}>
        <Button title="Abwesenheit eintragen" variant="secondary" onPress={() => router.push('/absence')} />
        <Button title="Ressorts" variant="secondary" onPress={() => router.push('/areas')} />
        <Button title="Erinnerungen und Statistik" variant="secondary" onPress={() => router.push('/settings')} />
        <Button title="Daten exportieren" variant="secondary" onPress={() => router.push('/export')} />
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

      <Pressable onPress={() => router.push('/plus')} accessibilityRole="button">
        <Card>
          <ThemedText type="smallBold">Haushalt Plus</ThemedText>
          <Hint>
            {plus.active
              ? plus.trial
                ? `Gratis-Test: noch ${plus.daysLeft} ${plus.daysLeft === 1 ? 'Tag' : 'Tage'}`
                : 'Aktiv für alle im Haushalt'
              : 'Nicht aktiv. Alles bleibt lesbar.'}
          </Hint>
        </Card>
      </Pressable>

      <Card>
        <ThemedText type="smallBold">Aktive Module</ThemedText>
        {active.map((m) => (
          <ThemedText key={m.key}>{m.label}</ThemedText>
        ))}
        {isAdmin ? <Button title="Module ändern" variant="secondary" onPress={() => router.push('/modules')} /> : null}
      </Card>

      <Button title="Feedback an das Team" variant="secondary" onPress={() => router.push('/feedback')} />
      <Button title="Abmelden" variant="secondary" onPress={() => supabase.auth.signOut()} />
      <Button title="Haushalt verlassen" variant="danger" onPress={() => router.push('/leave')} />
      {isAdmin ? <Button title="Haushalt löschen" variant="danger" onPress={() => router.push('/delete-household')} /> : null}
      <Button title="Konto löschen" variant="danger" onPress={() => router.push('/delete-account')} />
    </Screen>
  );
}
