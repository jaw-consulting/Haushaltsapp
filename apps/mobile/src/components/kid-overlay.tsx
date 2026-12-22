import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { Burst, FlyingFood, LivePet, type PetAction } from '@/components/pet';
import { ThemedText } from '@/components/themed-text';
import { ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { playSound, speak } from '@/lib/kid-audio';
import type { Pet, Wear, WearKey } from '@/lib/pets';

export type Party =
  | { kind: 'food'; stars: number; name: string }
  | { kind: 'stars'; stars: number; wear: Wear | null }
  | { kind: 'heart'; to: string };
export type Overlay = { ask: { id: string; title: string; picture: string; stars: number } } | { party: Party } | null;

/** Eine Ebene über der Kinderansicht: Nachfrage «Schon fertig?» (T5) oder Feier (T3). */
export function KidOverlay({
  overlay,
  pet,
  wear,
  scale,
  busy,
  error,
  onDone,
  onClose,
}: {
  overlay: Overlay;
  pet: Pet;
  wear: WearKey | null;
  scale: number;
  busy: boolean;
  error: string | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible={!!overlay} animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        {overlay && 'ask' in overlay ? <Ask {...overlay.ask} busy={busy} error={error} onDone={onDone} onClose={onClose} /> : null}
        {overlay && 'party' in overlay ? <PartyView party={overlay.party} pet={pet} wear={wear} scale={scale} onClose={onClose} /> : null}
      </SafeAreaView>
    </Modal>
  );
}

function Ask({
  title,
  picture,
  stars,
  busy,
  error,
  onDone,
  onClose,
}: {
  title: string;
  picture: string;
  stars: number;
  busy: boolean;
  error: string | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const text = `${title}. ${tr('Schon fertig?')}`;
  return (
    <View style={styles.page}>
      <Pressable onPress={() => speak(text)} accessibilityRole="button" accessibilityLabel={tr('Vorlesen')} style={styles.askTop}>
        <ThemedText style={styles.picture}>{picture}</ThemedText>
        <ThemedText type="title" style={{ textAlign: 'center' }}>
          {title}
        </ThemedText>
        <ThemedText style={styles.stars}>{'⭐'.repeat(stars)}</ThemedText>
        <View style={[styles.listen, { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText style={{ fontSize: 24, lineHeight: 32 }}>🔊</ThemedText>
        </View>
      </Pressable>
      <ThemedText type="subtitle">{tr('Schon fertig?')}</ThemedText>
      <ErrorText>{error}</ErrorText>
      <View style={styles.answers}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={tr('Noch nicht fertig')}
          style={({ pressed }) => [styles.no, { backgroundColor: theme.backgroundSelected, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <ThemedText style={{ fontSize: 36, lineHeight: 46 }}>✋</ThemedText>
          <ThemedText type="smallBold">{tr('Noch nicht')}</ThemedText>
        </Pressable>
        <Pressable
          onPress={onDone}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={tr('{0} ist fertig', title)}
          style={({ pressed }) => [styles.yes, { backgroundColor: theme.accent, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <ThemedText style={{ fontSize: 52, lineHeight: 60, fontWeight: 800, color: theme.onAccent }}>✓</ThemedText>
          <ThemedText style={{ fontSize: 22, lineHeight: 28, fontWeight: 800, color: theme.onAccent }}>{tr('Fertig!')}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

function PartyView({ party, pet, wear, scale, onClose }: { party: Party; pet: Pet; wear: WearKey | null; scale: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const theme = useTheme();
  const food = party.kind === 'food';
  const [phase, setPhase] = useState<'eat' | 'cheer'>(food ? 'eat' : 'cheer');
  const size = Math.min(width * 0.72, height * 0.42, 340) * scale;
  const action: PetAction = phase === 'eat' ? { act: 'eat', n: 1 } : { act: 'dance', n: 2 };
  const newWear = party.kind === 'stars' ? party.wear : null;
  const [stableAction, setStableAction] = useState<PetAction>(action);
  if (stableAction?.n !== action.n) setStableAction(action);

  // Ablauf einmal pro Feier; onClose darf sich zwischendurch ändern, ohne neu zu starten
  const [close] = useState(() => onClose);
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    if (food) {
      at(1050, () => playSound('munch'));
      at(2250, () => {
        setPhase('cheer');
        playSound('star');
      });
      at(5200, close);
    } else {
      playSound(party.kind === 'heart' ? 'heart' : 'fanfare');
      if (newWear) at(2300, () => speak(tr('Neu für dein Tier: {0}!', newWear.name)));
      at(party.kind === 'heart' ? 2800 : newWear ? 6000 : 4200, close);
    }
    return () => timers.forEach(clearTimeout);
  }, [close, food, newWear, party.kind]);

  const text =
    party.kind === 'food'
      ? phase === 'eat'
        ? tr('Mmh, fein!')
        : tr('Super, {0}! {1}', party.name, '⭐'.repeat(party.stars))
      : party.kind === 'heart'
        ? tr('❤️ für {0}!', party.to)
        : party.stars === 1
          ? tr('Ein neuer Stern! ⭐')
          : tr('{0} neue Sterne! ⭐', party.stars);
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Weiter')} style={[styles.page, styles.party, { backgroundColor: theme.joySoft }]}>
      <View style={{ height: size * 1.1, justifyContent: 'flex-end' }}>
        <LivePet pet={pet} wear={newWear?.key ?? wear} size={size} action={stableAction} asleep={false} />
        {phase === 'eat' ? <FlyingFood emoji={pet.food} from={height * 0.4} /> : null}
        {phase === 'cheer' ? (
          <Burst
            emojis={party.kind === 'heart' ? ['❤️', '💛', '💚'] : ['⭐', '🌟', '✨']}
            count={party.kind === 'food' ? 6 + party.stars * 4 : 16}
            spread={Math.min(width, 520) * 0.5}
          />
        ) : null}
      </View>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: Spacing.two }}>
        <ThemedText type="title" style={{ textAlign: 'center' }}>
          {text}
        </ThemedText>
        {newWear ? (
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            {tr('Neu für dein Tier: {0}!', newWear.name)}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.four },
  // ganzer Bildschirm tippbar: ohne Fokusrahmen im Browser
  party: { outlineStyle: 'none' as 'solid' },
  askTop: { alignItems: 'center', gap: Spacing.two },
  picture: { fontSize: 120, lineHeight: 144 },
  stars: { fontSize: 32, lineHeight: 42 },
  listen: { width: 56, height: 56, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  answers: { flexDirection: 'row', gap: Spacing.three, alignSelf: 'stretch', justifyContent: 'center' },
  no: { flexBasis: 120, minHeight: 120, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'center' },
  yes: { flexGrow: 1, maxWidth: 280, minHeight: 120, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'center' },
});
