import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { FamilyGoal } from '@/components/family-goal';
import { StarCount, useKids } from '@/components/kid-bits';
import { KidOverlay, type Overlay } from '@/components/kid-overlay';
import { ParentGate } from '@/components/parent-gate';
import { ACT_MS, Burst, LivePet, StillPet, type PetAction } from '@/components/pet';
import { PetPicker } from '@/components/pet-picker';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Hint, useWide } from '@/components/ui';
import { areaColor, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { chorePicture } from '@/lib/chore-picture';
import { friendlyError } from '@/lib/errors';
import { playSound, preloadSounds, speak, stopAudio } from '@/lib/kid-audio';
import { lockToKid, unlockKid } from '@/lib/kid-lock';
import { setSoundOn, soundOn } from '@/lib/kid-sound-pref';
import { balance, kidTasks, rewardsFor, starsFor, type Kid } from '@/lib/kids';
import {
  celebration,
  nextWear,
  petOf,
  petScale,
  seenStars,
  setSeenStars,
  setWearChoice,
  unlockedWears,
  wearChoice,
  wornItem,
  type Pet,
  type WearKey,
} from '@/lib/pets';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** H6 und spec 22: Ansicht für das Kind. Eigenes Tier, grosse Bildkarten, Eltern bestätigen. */
export default function KidView() {
  const { member } = useLocalSearchParams<{ member: string }>();
  const { household } = useHousehold();
  const data = useKids();
  const kid = data.kids.find((k) => k.id === member);
  const exists = !!kid;
  // K2: Solange diese Ansicht offen ist, bleibt die App hier gesperrt (auch nach Zurück-Geste oder Neuladen)
  useEffect(() => {
    if (exists && member) lockToKid(member);
    // Kind wurde gelöscht: Sperre aufheben, sonst bliebe die App leer
    if (!exists && !data.kidsLoading) unlockKid();
  }, [exists, data.kidsLoading, member]);
  useEffect(() => stopAudio, []);
  if (!kid || !household) return null;
  return <KidRoom key={kid.id} kid={kid} data={data} />;
}

function KidRoom({ kid, data }: { kid: Kid; data: ReturnType<typeof useKids> }) {
  const theme = useTheme();
  const wide = useWide();
  const { claims, rewards, stars, reload } = data;
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.eq('assignee_id', kid.id).is('done_at', null).is('archived_at', null), [kid.id]);
  const [picked, setPicked] = useState<Pet | null>(null); // gerade gewählt, Datenbank zieht nach
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState(() => wearChoice(kid.id));
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState(false);
  const [sound, setSound] = useState(() => soundOn());

  const pet = picked ?? petOf(kid.avatar);
  const list = kidTasks(tasks.rows, kid.id, isoDate(new Date()), claims);
  const { have, pending } = balance(stars, kid.id);
  const mine = stars.find((s) => s.member_id === kid.id);
  const earned = mine ? Number(mine.earned) : null;
  const wear = wornItem(earned ?? 0, choice);
  const scale = petScale(earned ?? 0);

  // T3: Haben die Eltern seit dem letzten Mal bestätigt? Dann regnet es Sterne.
  const canParty = !!pet && !picking && !overlay && !gate;
  useEffect(() => {
    if (earned === null || !canParty) return;
    const fest = celebration(seenStars(kid.id), earned);
    if (!fest) {
      setSeenStars(kid.id, earned);
      return;
    }
    const t = setTimeout(() => {
      setSeenStars(kid.id, earned);
      if (fest.wear) {
        // Das neue Stück gleich anziehen
        setWearChoice(kid.id, fest.wear.key);
        setChoice(fest.wear.key);
      }
      setOverlay({ party: { kind: 'stars', ...fest } });
    }, 700);
    return () => clearTimeout(t);
  }, [canParty, earned, kid.id]);

  useEffect(() => preloadSounds(['pop', 'munch', 'star', 'heart', 'fanfare']), []);
  const petKind = pet?.kind;
  useEffect(() => {
    if (petKind) preloadSounds([petKind]);
  }, [petKind]);

  function leave() {
    stopAudio();
    unlockKid();
    router.replace('/kids');
  }

  async function pick(p: Pet) {
    setError(null);
    const { error: e } = await supabase.rpc('set_member_avatar', { p_member_id: kid.id, p_avatar: p.emoji });
    if (e) return setError(friendlyError(e));
    setPicked(p);
    setPicking(false);
    reload();
  }

  function ask(t: Task) {
    setError(null);
    playSound('pop');
    speak(`${t.title}. ${tr('Schon fertig?')}`);
    setOverlay({ ask: { id: t.id, title: t.title, picture: chorePicture(t), stars: starsFor(t.effort) } });
  }

  async function claim() {
    if (busy || !overlay || !('ask' in overlay)) return;
    const t = overlay.ask;
    setBusy(true);
    setError(null);
    stopAudio();
    playSound('pop');
    const { error: e } = await supabase.rpc('kid_claim', { p_task_id: t.id, p_member_id: kid.id });
    setBusy(false);
    if (e) return setError(friendlyError(e));
    tick();
    setOverlay({ party: { kind: 'food', stars: t.stars, name: kid.display_name } });
    reload();
  }

  // T6: Herz an Eltern oder Geschwister (die Eltern bekommen 5 XP, das Kind nichts)
  async function heart(toId: string, name: string) {
    setError(null);
    const { error: e } = await supabase.rpc('kid_heart', { p_kid_id: kid.id, p_to_member_id: toId });
    if (e) return setError(friendlyError(e));
    tick();
    setOverlay({ party: { kind: 'heart', to: name } });
  }

  function putOn(w: WearKey | 'none') {
    playSound('pop');
    setWearChoice(kid.id, w);
    setChoice(w);
  }

  function toggleSound() {
    setSoundOn(!sound);
    setSound(!sound);
    if (sound) stopAudio();
    else playSound(pet?.kind ?? 'pop');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.header}>
          <ThemedText type="subtitle" style={{ flex: 1 }}>
            {tr('Hallo {0}!', kid.display_name)}
          </ThemedText>
          <View style={[styles.pill, { backgroundColor: theme.joySoft }]}>
            <StarCount value={have} size={24} />
          </View>
          <Pressable
            onPress={toggleSound}
            accessibilityRole="button"
            accessibilityLabel={sound ? tr('Ton ausschalten') : tr('Ton einschalten')}
            style={[styles.round, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText style={{ fontSize: 24, lineHeight: 32 }}>{sound ? '🔊' : '🔇'}</ThemedText>
          </Pressable>
        </View>
        {error && !overlay && !picking && pet ? <Hint>{error}</Hint> : null}

        {!pet || picking ? (
          <PetPicker current={pet} error={error} onPick={pick} onCancel={pet ? () => setPicking(false) : undefined} />
        ) : (
          <View style={wide ? styles.columns : { gap: Spacing.four }}>
            <View style={wide ? styles.petColumn : { gap: Spacing.three }}>
              <PetCorner pet={pet} wear={wear} scale={scale} paused={!!overlay} />
              <Growth earned={earned ?? 0} />
            </View>
            <View style={[{ gap: Spacing.four }, wide ? { flex: 1 } : null]}>
              <Chores list={list} pending={pending} onAsk={ask} />
              <FamilyGoal kids={data.kids} />
              <Goals goals={rewardsFor(rewards, kid.id, have)} have={have} />
              <Hearts kidId={kid.id} onHeart={heart} />
              <Wardrobe pet={pet} wear={wear} earned={earned ?? 0} onPutOn={putOn} onChangePet={() => setPicking(true)} />
            </View>
          </View>
        )}

        {gate ? (
          <ParentGate onPass={leave} onCancel={() => setGate(false)} />
        ) : (
          <Pressable
            onPress={() => setGate(true)}
            accessibilityRole="button"
            accessibilityLabel={tr('Kinder-Modus verlassen (nur für Eltern)')}
            style={[styles.exit, { borderColor: theme.border }]}>
            <ThemedText type="small" themeColor="textSecondary">
              {tr('Kinder-Modus verlassen (nur für Eltern)')}
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>
      {pet ? (
        <KidOverlay overlay={overlay} pet={pet} wear={wear} scale={scale} busy={busy} error={error} onDone={claim} onClose={() => setOverlay(null)} />
      ) : null}
    </SafeAreaView>
  );
}

const SLEEP_AFTER_MS = 25_000;

/** T2: Antippen = hüpfen und Geräusch, jedes dritte Mal Herzen. Ohne Tippen schläft das Tier ein. */
function PetCorner({ pet, wear, scale, paused }: { pet: Pet; wear: WearKey | null; scale: number; paused: boolean }) {
  const theme = useTheme();
  const [taps, setTaps] = useState(0);
  const [action, setAction] = useState<PetAction>(null);
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setAsleep(true), SLEEP_AFTER_MS);
    return () => clearTimeout(t);
  }, [taps, paused]);

  function poke() {
    const n = taps + 1;
    setTaps(n);
    setAsleep(false);
    setAction({ act: 'hop', n });
    playSound(pet.kind);
  }
  const love = taps > 0 && taps % 3 === 0;
  return (
    <Pressable
      onPress={poke}
      accessibilityRole="button"
      accessibilityLabel={tr('{0} streicheln', pet.name)}
      style={[styles.meadow, { backgroundColor: theme.accentSoft }]}>
      <View style={[styles.ground, { backgroundColor: theme.accent }]} />
      <LivePet pet={pet} wear={wear} size={210 * scale} action={action} asleep={asleep && !paused} />
      {love ? <Burst key={taps} emojis={['❤️', '💛']} count={8} spread={120} delay={ACT_MS.hop / 6} /> : null}
    </Pressable>
  );
}

/** T4: wie viele Sterne noch bis zur nächsten Überraschung fehlen. */
function Growth({ earned }: { earned: number }) {
  const theme = useTheme();
  const next = nextWear(earned);
  if (!next) return null;
  return (
    <View
      style={[styles.growth, { backgroundColor: theme.joySoft }]}
      accessible
      accessibilityLabel={tr('Noch {0} Sterne bis zur nächsten Überraschung für dein Tier', next.missing)}>
      <View style={[styles.track, { flex: 1, backgroundColor: theme.backgroundElement }]}>
        <View style={[styles.fill, { width: `${Math.max(4, next.progress * 100)}%`, backgroundColor: theme.joy }]} />
      </View>
      <ThemedText type="smallBold">{tr('noch {0} ⭐', next.missing)}</ThemedText>
      <ThemedText style={{ fontSize: 28, lineHeight: 36 }}>🎁</ThemedText>
    </View>
  );
}

function Chores({ list, pending, onAsk }: { list: ReturnType<typeof kidTasks>; pending: number; onAsk: (t: Task) => void }) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={styles.cards}>
        {list.length === 0 ? (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText style={styles.emoji}>🎉</ThemedText>
            <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
              {tr('Alles erledigt für heute!')}
            </ThemedText>
          </View>
        ) : null}
        {list.map(({ task, claimed }) => (
          <Pressable
            key={task.id}
            disabled={claimed}
            onPress={() => onAsk(task)}
            accessibilityRole="button"
            accessibilityLabel={claimed ? tr('{0}, gemeldet, wartet auf Bestätigung', task.title) : task.title}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: claimed ? theme.backgroundElement : areaColor(task.category, dark).bg, transform: [{ scale: pressed ? 0.97 : 1 }] },
            ]}>
            <ThemedText style={styles.emoji}>{claimed ? '✅' : chorePicture(task)}</ThemedText>
            <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
              {task.title}
            </ThemedText>
            <ThemedText style={{ fontSize: 20, lineHeight: 28, textAlign: 'center' }}>
              {claimed ? `⏳ ${'⭐'.repeat(starsFor(task.effort))}` : '⭐'.repeat(starsFor(task.effort))}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      {pending > 0 ? <Hint>{tr('⏳ {0} {1} auf Bestätigung', pending, pending === 1 ? tr('Stern wartet') : tr('Sterne warten'))}</Hint> : null}
    </View>
  );
}

function Goals({ goals, have }: { goals: ReturnType<typeof rewardsFor>; have: number }) {
  const theme = useTheme();
  if (goals.length === 0) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="smallBold">{tr('Dafür sammelst du')}</ThemedText>
      {goals.map(({ reward, progress, ready }) => (
        <View key={reward.id} style={styles.goal}>
          <ThemedText style={{ fontSize: 28, lineHeight: 36 }}>{reward.emoji ?? '🎁'}</ThemedText>
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText>{`${reward.title}${ready ? tr(' – geschafft!') : ''}`}</ThemedText>
            <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
              <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: ready ? theme.accent : theme.joy }]} />
            </View>
          </View>
          <ThemedText type="smallBold">{`${Math.min(have, reward.stars)}/${reward.stars} ⭐`}</ThemedText>
        </View>
      ))}
    </View>
  );
}

function Hearts({ kidId, onHeart }: { kidId: string; onHeart: (id: string, name: string) => void }) {
  const theme = useTheme();
  const { members } = useHousehold();
  const to = members.filter((m) => m.id !== kidId);
  if (to.length === 0) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="smallBold">{tr('Herz schicken')}</ThemedText>
      <View style={styles.hearts}>
        {to.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => onHeart(m.id, m.display_name)}
            accessibilityRole="button"
            accessibilityLabel={tr('Herz an {0} schicken', m.display_name)}
            style={({ pressed }) => [styles.heart, { backgroundColor: theme.backgroundElement, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
            <ThemedText style={{ fontSize: 32, lineHeight: 40 }}>❤️</ThemedText>
            <ThemedText>{m.display_name}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** T4: freigeschaltete Kleider anziehen, Tier wechseln. */
function Wardrobe({
  pet,
  wear,
  earned,
  onPutOn,
  onChangePet,
}: {
  pet: Pet;
  wear: WearKey | null;
  earned: number;
  onPutOn: (w: WearKey | 'none') => void;
  onChangePet: () => void;
}) {
  const theme = useTheme();
  const have = unlockedWears(earned);
  const options: { key: WearKey | 'none'; label: string }[] = [{ key: 'none', label: tr('Nichts anziehen') }, ...have.map((w) => ({ key: w.key, label: w.name }))];
  return (
    <View style={{ gap: Spacing.two }}>
      <ThemedText type="smallBold">{tr('Dein Tier')}</ThemedText>
      <View style={styles.hearts}>
        {have.length > 0 ? (
          <View style={[styles.hearts, { width: '100%' }]} accessibilityRole="radiogroup" accessibilityLabel={tr('Dein Tier')}>
            {options.map((o) => {
              const on = (wear ?? 'none') === o.key;
              return (
                <Pressable
                  key={o.key}
                  onPress={() => onPutOn(o.key)}
                  accessibilityRole="radio"
                  accessibilityLabel={o.label}
                  aria-checked={on}
                  style={[styles.wear, { backgroundColor: on ? theme.accentSoft : theme.backgroundElement, borderColor: on ? theme.accent : theme.border }]}>
                  <StillPet pet={pet} wear={o.key === 'none' ? null : o.key} size={60} />
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Pressable
          onPress={onChangePet}
          accessibilityRole="button"
          accessibilityLabel={tr('Anderes Tier wählen')}
          style={[styles.wear, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <ThemedText style={{ fontSize: 30, lineHeight: 40 }}>🔄</ThemedText>
          <ThemedText type="small">{tr('Wechseln')}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.four },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pill: { borderRadius: Radius.full, paddingHorizontal: Spacing.three, minHeight: 48, justifyContent: 'center' },
  round: { width: 48, height: 48, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  columns: { flexDirection: 'row', gap: Spacing.five, alignItems: 'flex-start' },
  petColumn: { width: '42%', gap: Spacing.three },
  meadow: { minHeight: 270, borderRadius: Radius.hero, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: Spacing.three, overflow: 'hidden' },
  ground: { position: 'absolute', bottom: -70, width: '130%', height: 130, borderRadius: Radius.full, opacity: 0.22 },
  growth: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.card, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  card: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 170,
    borderRadius: Radius.hero,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  emoji: { fontSize: 56, lineHeight: 68 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { height: 12, borderRadius: Radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.full },
  hearts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  heart: { minWidth: 96, minHeight: 88, borderRadius: Radius.card, alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
  wear: { width: 76, minHeight: 88, borderRadius: Radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: Spacing.one },
  exit: { marginTop: 'auto', minHeight: 44, borderWidth: 1, borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
});
