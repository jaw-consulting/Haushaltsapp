import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { StillPet } from '@/components/pet';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { playSound, preloadSounds } from '@/lib/kid-audio';
import { PETS, type Pet } from '@/lib/pets';

/** spec 22 T1: Das Kind wählt sein Tier. Antippen macht das Geräusch des Tiers. */
export function PetPicker({ current, error, onPick, onCancel }: { current: Pet | null; error: string | null; onPick: (p: Pet) => Promise<void>; onCancel?: () => void }) {
  const theme = useTheme();
  const [pet, setPet] = useState<Pet | null>(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => preloadSounds(PETS.map((p) => p.kind)), []);

  return (
    <View style={{ gap: Spacing.four }}>
      <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
        {tr('Welches Tier kommt zu dir?')}
      </ThemedText>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={tr('Welches Tier kommt zu dir?')}>
        {PETS.map((p) => {
          const on = pet?.kind === p.kind;
          return (
            <Pressable
              key={p.kind}
              onPress={() => {
                setPet(p);
                playSound(p.kind);
              }}
              accessibilityRole="radio"
              accessibilityLabel={p.name}
              aria-checked={on}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: on ? theme.accentSoft : theme.backgroundElement,
                  borderColor: on ? theme.accent : theme.border,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                },
              ]}>
              <StillPet pet={p} size={84} />
            </Pressable>
          );
        })}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button
        title={pet ? tr('{0} nehmen', pet.name) : tr('Tippe ein Tier an')}
        icon={pet ? 'check' : undefined}
        disabled={!pet || busy}
        onPress={async () => {
          setBusy(true);
          await onPick(pet!);
          setBusy(false);
        }}
      />
      {onCancel ? <Button title={tr('Abbrechen')} variant="secondary" onPress={onCancel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center', maxWidth: 420, alignSelf: 'center' },
  tile: { width: '31%', minHeight: 112, borderRadius: Radius.card, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', padding: Spacing.one },
});
