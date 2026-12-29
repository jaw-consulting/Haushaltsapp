import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { ScenePlay } from '@/components/chore-scene';
import { RiddleView } from '@/components/kid-riddle';
import { ACT_MS, Burst, FlyingFood, FlyingStar, LivePet, STAR_FLY_MS, type PetAction } from '@/components/pet';
import { randomStar } from '@/components/star-buddy';
import { ThemedText } from '@/components/themed-text';
import { ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Scene } from '@/lib/chore-scene';
import { playSound, speak, stopAudio } from '@/lib/kid-audio';
import type { Pet, Wear, WearKey } from '@/lib/pets';
import type { AgeBand } from '@/lib/riddles';

export type Party =
  | { kind: 'food'; stars: number; name: string }
  | { kind: 'stars'; stars: number; wear: Wear | null }
  | { kind: 'heart'; to: string }
  | { kind: 'reward'; title: string; emoji: string };
export type Overlay =
  | { ask: { id: string; title: string; scene: Scene; stars: number } }
  | { riddle: { rewardId: string; title: string; emoji: string } }
  | { party: Party }
  | null;

/** Eine Ebene über der Kinderansicht: Mitmach-Szene mit «Schon fertig?» (T5), Rätsel (spec 25) oder Feier (T3). */
export function KidOverlay({
  overlay,
  kidId,
  band,
  simple,
  pet,
  wear,
  scale,
  busy,
  error,
  onDone,
  onSolved,
  onClose,
}: {
  overlay: Overlay;
  kidId: string;
  band: AgeBand;
  /** Nutzertest R9 E32: ab 12 ohne Spiel-Szene, nur «Schon fertig?» */
  simple?: boolean;
  pet: Pet;
  wear: WearKey | null;
  scale: number;
  busy: boolean;
  error: string | null;
  onDone: () => void;
  onSolved: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible={!!overlay} animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        {overlay && 'ask' in overlay ? <Ask {...overlay.ask} simple={simple} pet={pet} wear={wear} busy={busy} error={error} onDone={onDone} onClose={onClose} /> : null}
        {overlay && 'riddle' in overlay ? (
          <RiddleView kidId={kidId} band={band} reward={overlay.riddle} pet={pet} wear={wear} busy={busy} error={error} onSolved={onSolved} onClose={onClose} />
        ) : null}
        {overlay && 'party' in overlay ? <PartyView party={overlay.party} pet={pet} wear={wear} scale={scale} onClose={onClose} /> : null}
      </SafeAreaView>
    </Modal>
  );
}

function Ask({
  title,
  scene,
  stars,
  simple,
  pet,
  wear,
  busy,
  error,
  onDone,
  onClose,
}: {
  title: string;
  scene: Scene;
  stars: number;
  simple?: boolean;
  pet: Pet;
  wear: WearKey | null;
  busy: boolean;
  error: string | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [action, setAction] = useState<PetAction>(null);
  const [played, setPlayed] = useState(false);
  const say = played ? tr('So geht’s! Jetzt du in echt.') : tr('Hilf mir! Tippe alles an.');
  const sceneWidth = Math.min(width - Spacing.four * 2, height * 0.52, 520);
  return (
    <ScrollView contentContainerStyle={styles.ask}>
      <View style={styles.askTop}>
        <ThemedText type="title" style={{ textAlign: 'center' }}>
          {title}
        </ThemedText>
        <ThemedText style={styles.stars}>{'⭐'.repeat(stars)}</ThemedText>
      </View>
      {simple ? null : (
        <>
          <ScenePlay
            scene={scene}
            width={sceneWidth}
            onStep={() => setAction((a) => ({ act: 'hop', n: (a?.n ?? 0) + 1 }))}
            onComplete={() => {
              setPlayed(true);
              setAction((a) => ({ act: 'dance', n: (a?.n ?? 0) + 1 }));
              speak(tr('So geht’s! Jetzt du in echt.'));
            }}
          />
          <View style={styles.coach} accessibilityLiveRegion="polite">
            <LivePet pet={pet} wear={wear} size={76} action={action} asleep={false} />
            <Pressable
              onPress={() => speak(say)}
              accessibilityRole="button"
              accessibilityLabel={`${say} ${tr('Vorlesen')}`}
              style={[styles.bubble, { backgroundColor: theme.joySoft }]}>
              <ThemedText type="smallBold">{`${say}  🔊`}</ThemedText>
            </Pressable>
          </View>
        </>
      )}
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
          style={({ pressed }) => [styles.yes, { backgroundColor: theme.accentFill, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          <ThemedText style={{ fontSize: 52, lineHeight: 60, fontWeight: 800, color: theme.onAccent }}>✓</ThemedText>
          <ThemedText style={{ fontSize: 22, lineHeight: 28, fontWeight: 800, color: theme.onAccent }}>{tr('Fertig!')}</ThemedText>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function PartyView({ party, pet, wear, scale, onClose }: { party: Party; pet: Pet; wear: WearKey | null; scale: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const theme = useTheme();
  const food = party.kind === 'food';
  const heart = party.kind === 'heart';
  // Ablauf: (fressen) → neuer Stern fliegt herbei → fangen und mit dem Stern in der Pfote springen
  const [phase, setPhase] = useState<'eat' | 'fly' | 'cheer'>(food ? 'eat' : heart ? 'cheer' : 'fly');
  const [star] = useState(randomStar);
  const [action, setAction] = useState<PetAction>(food ? { act: 'eat', n: 1 } : heart ? { act: 'dance', n: 1 } : null);
  const size = Math.min(width * 0.72, height * 0.42, 340) * scale;
  const newWear = party.kind === 'stars' ? party.wear : null;

  // Ablauf einmal pro Feier; onClose darf sich zwischendurch ändern, ohne neu zu starten
  const [close] = useState(() => onClose);
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    if (heart) {
      playSound('heart');
      at(3200, close);
    } else {
      const big = !!newWear || party.kind === 'reward';
      const start = food ? 2250 : 0;
      const caught = start + STAR_FLY_MS;
      if (food) at(1050, () => playSound('munch'));
      at(start, () => {
        setPhase('fly');
        playSound('fly');
      });
      at(caught, () => {
        setPhase('cheer');
        setAction({ act: 'leap', n: 2 });
        playSound('catch');
      });
      at(caught + 250, () => playSound(big ? 'fanfare' : 'jingle'));
      at(caught + ACT_MS.leap, () => setAction({ act: 'dance', n: 3 }));
      if (newWear) at(caught + 1700, () => speak(tr('Neu für dein Tier: {0}!', newWear.name)));
      if (party.kind === 'reward') at(caught + 1700, () => speak(tr('Geschafft! Zeig es deinen Eltern.')));
      at(caught + (big ? 8600 : 5000), close);
    }
    return () => {
      timers.forEach(clearTimeout);
      stopAudio();
    };
  }, [close, food, heart, newWear, party.kind]);

  const text =
    party.kind === 'food'
      ? phase === 'eat'
        ? tr('Mmh, fein!')
        : tr('Super, {0}! {1}', party.name, '⭐'.repeat(party.stars))
      : party.kind === 'heart'
        ? tr('❤️ für {0}!', party.to)
        : party.kind === 'reward'
          ? `${party.emoji} ${party.title}`
          : party.stars === 1
          ? tr('Ein neuer Stern! ⭐')
          : tr('{0} neue Sterne! ⭐', party.stars);
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Weiter')} style={[styles.page, styles.party, { backgroundColor: theme.joySoft }]}>
      <View style={{ height: size * 1.1, justifyContent: 'flex-end' }}>
        <LivePet pet={pet} wear={newWear?.key ?? wear} size={size} action={action} asleep={false} reach={phase === 'fly'} star={phase === 'cheer' && !heart ? star : null} />
        {phase === 'fly' ? <FlyingStar look={star} size={size} from={{ x: Math.min(width, 700) * 0.6, y: -height * 0.35 }} /> : null}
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
        {party.kind === 'reward' ? (
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            {tr('Geschafft! Zeig es deinen Eltern.')}
          </ThemedText>
        ) : null}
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
  ask: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  coach: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  bubble: { flexShrink: 1, borderRadius: Radius.card, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  askTop: { alignItems: 'center', gap: Spacing.one },
  stars: { fontSize: 32, lineHeight: 42 },
  answers: { flexDirection: 'row', gap: Spacing.three, alignSelf: 'stretch', justifyContent: 'center' },
  no: { flexBasis: 120, minHeight: 120, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'center' },
  yes: { flexGrow: 1, maxWidth: 280, minHeight: 120, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'center' },
});
