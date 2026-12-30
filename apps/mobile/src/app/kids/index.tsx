import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { StarCount, useKids } from '@/components/kid-bits';
import { StillPet } from '@/components/pet';
import { ThemedText } from '@/components/themed-text';
import { Button, Hint, ListGroup, ListRow, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { balance, openClaims } from '@/lib/kids';
import { petOf, petScale, wearChoice, wornItem } from '@/lib/pets';

/** H6: Einstieg Kinder-Modus. Kind tippt sein Bild an; Eltern bestätigen und verwalten Belohnungen. */
export default function KidsHome() {
  const theme = useTheme();
  const { kids, claims, stars } = useKids();
  const waiting = openClaims(claims).length;

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Kinder-Modus') }} />
      {kids.length === 0 ? (
        <>
          <Hint>{tr('Füge zuerst ein Kind als «Person ohne Login» hinzu. Es braucht kein eigenes Handy und kein Konto.')}</Hint>
          <Button title={tr('Person ohne Login hinzufügen')} onPress={() => router.push('/add-person')} />
        </>
      ) : (
        <>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            {tr('Wer bist du?')}
          </ThemedText>
          <View style={styles.grid}>
            {kids.map((k) => {
              const pet = petOf(k.avatar);
              const earned = Number(stars.find((s) => s.member_id === k.id)?.earned ?? 0);
              return (
              <Pressable
                key={k.id}
                accessibilityRole="button"
                accessibilityLabel={tr('Ich bin {0}', k.display_name)}
                onPress={() => router.push({ pathname: '/kids/[member]', params: { member: k.id } })}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.8 : 1 },
                ]}>
                <View style={styles.pet}>
                  {/* Noch kein Tier gewählt: Ei, aus dem gleich eines schlüpft */}
                  {pet ? <StillPet pet={pet} wear={wornItem(earned, wearChoice(k.id))} size={120 * petScale(earned)} earned={earned} /> : <ThemedText style={styles.egg}>🥚</ThemedText>}
                </View>
                <ThemedText type="subtitle">{k.display_name}</ThemedText>
                <StarCount value={balance(stars, k.id).have} />
              </Pressable>
              );
            })}
          </View>
        </>
      )}
      <ListGroup title={tr('Für Eltern')}>
        <ListRow
          icon="check"
          title={tr('Bestätigen und Belohnungen')}
          hint={waiting > 0 ? `${waiting} ${waiting === 1 ? tr('Meldung wartet') : tr('Meldungen warten')}` : tr('Ämtli, Alter, Belohnungen')}
          onPress={() => router.push('/kids/parents')}
        />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pet: { height: 132, justifyContent: 'flex-end' },
  egg: { fontSize: 72, lineHeight: 100 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center' },
  tile: {
    width: 160,
    minHeight: 190,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
});
