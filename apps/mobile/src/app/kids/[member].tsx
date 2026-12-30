import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { SceneFilm } from '@/components/chore-scene';
import { FamilyGoal } from '@/components/family-goal';
import { StarCount, useKids } from '@/components/kid-bits';
import { KidOverlay, type Overlay } from '@/components/kid-overlay';
import { AgePicker } from '@/components/kid-riddle';
import { ParentGate } from '@/components/parent-gate';
import { ACT_MS, Burst, LivePet, StillPet, type PetAction } from '@/components/pet';
import { PetPicker } from '@/components/pet-picker';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Hint, useWide } from '@/components/ui';
import { areaColor, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useFamily } from '@/hooks/use-family';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { sceneFor } from '@/lib/chore-scene';
import { friendlyError } from '@/lib/errors';
import { setCurrentPerson } from '@/lib/family-tablet';
import { hasVoice, playSound, preloadSounds, speak, stopAudio } from '@/lib/kid-audio';
import { lockToKid, unlockKid } from '@/lib/kid-lock';
import { setSoundOn, soundOn } from '@/lib/kid-sound-pref';
import { NOTES } from '@/lib/sound-files';
import { balance, kidTasks, rewardsFor, starsFor, type Kid, type KidReward } from '@/lib/kids';
import {
  celebration,
  GROWN,
  nextSurprise,
  petOf,
  petScale,
  PETS,
  seenStars,
  setSeenStars,
  stageIndex,
  stageOf,
  STAGES,
  setWearChoice,
  unlockedWears,
  wearChoice,
  wornItem,
  type Pet,
  type WearKey,
} from '@/lib/pets';
import type { AgeBand } from '@/lib/riddles';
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
  const { claims, rewards, stars, solved, reload } = data;
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.or(`assignee_id.eq.${kid.id},rotation_ids.cs.{${kid.id}}`).is('done_at', null).is('archived_at', null), [kid.id]);
  const [picked, setPicked] = useState<Pet | null>(null); // gerade gewählt, Datenbank zieht nach
  const [age, setAge] = useState<AgeBand | null>(null); // gerade gewählt
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState(() => wearChoice(kid.id));
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState(false);
  const [sound, setSound] = useState(() => soundOn());

  const band = age ?? kid.age_band;
  // Nutzertest R9 E32: ab 12 schlichte Liste ohne Tierbaby; die Feste brauchen trotzdem ein Tier
  const teen = band === '12+';
  const pet = picked ?? petOf(kid.avatar) ?? (teen ? PETS[0] : null);
  const list = kidTasks(tasks.rows, kid.id, isoDate(new Date()), claims);
  const { have, pending } = balance(stars, kid.id);
  const mine = stars.find((s) => s.member_id === kid.id);
  const earned = mine ? Number(mine.earned) : null;
  const goals = rewardsFor(rewards, kid.id, have, solved);
  const wear = wornItem(earned ?? 0, choice);
  // Jugendliche sehen in den Feiern ein grosses Tier, kein Ei (E32)
  const petStars = teen ? Math.max(GROWN, earned ?? 0) : (earned ?? 0);

  // T3: Haben die Eltern seit dem letzten Mal bestätigt? Dann regnet es Sterne.
  const canParty = !!pet && !!band && !picking && !overlay && !gate;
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
      setOverlay({ party: { kind: 'stars', ...fest, grew: teen ? null : fest.grew } });
    }, 700);
    return () => clearTimeout(t);
  }, [canParty, earned, kid.id, teen]);

  useEffect(() => preloadSounds(['pop', 'egg', 'munch', 'star', 'fly', 'catch', 'jingle', 'heart', 'fanfare', ...NOTES]), []);
  const petKind = pet?.kind;
  useEffect(() => {
    if (petKind) preloadSounds([petKind]);
  }, [petKind]);

  // spec 30: Auf dem Familientablet wechselt das Kind selbst zurück zu «Wer bist du?». Die Eltern-Profile sind dort geschützt.
  const family = useFamily();
  function leave() {
    stopAudio();
    if (family.active) return setCurrentPerson(null);
    unlockKid();
    router.replace('/kids');
  }

  const exitLabel = family.active ? tr('Profil wechseln') : tr('Kinder-Modus verlassen (nur für Eltern)');

  async function pick(p: Pet) {
    setError(null);
    const { error: e } = await supabase.rpc('set_member_avatar', { p_member_id: kid.id, p_avatar: p.emoji });
    if (e) return setError(friendlyError(e));
    setPicked(p);
    setPicking(false);
    reload();
  }

  async function pickAge(b: AgeBand) {
    setError(null);
    const { error: e } = await supabase.rpc('set_kid_age', { p_member_id: kid.id, p_band: b });
    if (e) return setError(friendlyError(e));
    setAge(b);
    reload();
  }

  function openRiddle(r: KidReward) {
    setError(null);
    playSound('pop');
    setOverlay({ riddle: { rewardId: r.id, title: r.title, emoji: r.emoji ?? '🎁' } });
  }

  async function riddleSolved() {
    if (busy || !overlay || !('riddle' in overlay)) return;
    const r = overlay.riddle;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc('solve_reward_riddle', { p_reward_id: r.rewardId, p_member_id: kid.id });
    setBusy(false);
    if (e) return setError(friendlyError(e));
    tick();
    setOverlay({ party: { kind: 'reward', title: r.title, emoji: r.emoji } });
    reload();
  }

  function ask(t: Task) {
    setError(null);
    playSound('pop');
    // Namen der Standard-Ämtli sind aufgenommen, selbst geschriebene nicht
    if (!teen) speak(hasVoice(t.title) ? t.title : tr('Hilf mir! Tippe alles an.'));
    setOverlay({ ask: { id: t.id, title: t.title, scene: sceneFor(t), stars: starsFor(t.effort) } });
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
        {error && !overlay && !picking && pet && band ? <Hint>{error}</Hint> : null}

        {!band ? (
          <AgePicker name={kid.display_name} error={error} onPick={pickAge} />
        ) : teen ? (
          <View style={{ gap: Spacing.four }}>
            <Prizes goals={goals} onRiddle={openRiddle} />
            <Chores list={list} pending={pending} playing={!overlay && !gate} onAsk={ask} />
            <FamilyGoal kids={data.kids} stars={stars} />
            <Goals goals={goals.filter((g) => !g.ready)} have={have} />
            <Hearts kidId={kid.id} onHeart={heart} />
          </View>
        ) : !pet || picking ? (
          <PetPicker current={pet} error={error} onPick={pick} onCancel={pet ? () => setPicking(false) : undefined} />
        ) : (
          <View style={wide ? styles.columns : { gap: Spacing.four }}>
            <View style={wide ? styles.petColumn : { gap: Spacing.three }}>
              <PetCorner pet={pet} wear={wear} earned={petStars} paused={!!overlay} />
              <Growth pet={pet} earned={petStars} />
            </View>
            <View style={[{ gap: Spacing.four }, wide ? { flex: 1 } : null]}>
              <Prizes goals={goals} onRiddle={openRiddle} />
              <Chores list={list} pending={pending} playing={!overlay && !gate} onAsk={ask} />
              <FamilyGoal kids={data.kids} stars={stars} />
              <Goals goals={goals.filter((g) => !g.ready)} have={have} />
              <Hearts kidId={kid.id} onHeart={heart} />
              <Wardrobe pet={pet} wear={wear} earned={earned ?? 0} onPutOn={putOn} onChangePet={() => setPicking(true)} />
            </View>
          </View>
        )}

        {gate ? (
          <ParentGate onPass={leave} onCancel={() => setGate(false)} />
        ) : (
          <Pressable
            onPress={() => (family.active ? leave() : setGate(true))}
            accessibilityRole="button"
            accessibilityLabel={exitLabel}
            style={[styles.exit, { borderColor: theme.border }]}>
            <ThemedText type="small" themeColor="textSecondary">
              {exitLabel}
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>
      {pet && band ? (
        <KidOverlay overlay={overlay} kidId={kid.id} band={band} simple={teen} pet={pet} wear={wear} earned={petStars} busy={busy} error={error} onDone={claim} onSolved={riddleSolved} onClose={() => setOverlay(null)} />
      ) : null}
    </SafeAreaView>
  );
}

const SLEEP_AFTER_MS = 25_000;

/** T2: Antippen = hüpfen und Geräusch, jedes dritte Mal Herzen. Ohne Tippen schläft das Tier ein. */
function PetCorner({ pet, wear, earned, paused }: { pet: Pet; wear: WearKey | null; earned: number; paused: boolean }) {
  const theme = useTheme();
  const [taps, setTaps] = useState(0);
  const [action, setAction] = useState<PetAction>(null);
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setAsleep(true), SLEEP_AFTER_MS);
    return () => clearTimeout(t);
  }, [taps, paused]);

  const egg = stageOf(earned) === 'egg';
  function poke() {
    const n = taps + 1;
    setTaps(n);
    setAsleep(false);
    // T10: Das Ei wackelt und klopft; jedes dritte Mal verrät es, wer drin ist
    setAction({ act: egg ? 'wobble' : 'hop', n });
    playSound(egg && n % 3 !== 0 ? 'egg' : pet.kind);
  }
  const love = taps > 0 && taps % 3 === 0;
  return (
    <Pressable
      onPress={poke}
      accessibilityRole="button"
      accessibilityLabel={egg ? tr('Ei streicheln') : tr('{0} streicheln', pet.name)}
      style={[styles.meadow, { backgroundColor: theme.accentSoft }]}>
      <View style={[styles.ground, { backgroundColor: theme.accentFill }]} />
      <LivePet pet={pet} wear={wear} size={210 * petScale(earned)} action={action} asleep={asleep && !paused} earned={earned} />
      {love ? <Burst key={taps} emojis={['❤️', '💛']} count={8} spread={120} delay={ACT_MS.hop / 6} /> : null}
    </Pressable>
  );
}

/** T4/T10: Weg vom Ei zum grossen Tier und wie viele Sterne bis zur nächsten Überraschung fehlen. */
function Growth({ pet, earned }: { pet: Pet; earned: number }) {
  const theme = useTheme();
  const next = nextSurprise(earned);
  if (!next) return null;
  const now = stageIndex(earned);
  const text = next.hatch ? tr('noch {0} ⭐, dann schlüpft dein Tier', next.missing) : tr('noch {0} ⭐ bis zur Tier-Überraschung', next.missing);
  return (
    <View
      style={[styles.growth, { backgroundColor: theme.joySoft }]}
      accessible
      accessibilityLabel={next.hatch ? tr('Noch {0} Sterne, dann schlüpft dein Tier', next.missing) : tr('Noch {0} Sterne bis zur nächsten Überraschung für dein Tier', next.missing)}>
      <View style={styles.stages}>
        {STAGES.map((s, i) => (
          <View key={s.key} style={[styles.stage, { borderColor: i === now ? theme.joy : 'transparent', backgroundColor: i === now ? theme.backgroundElement : 'transparent', opacity: i > now ? 0.4 : 1 }]}>
            <StillPet pet={pet} size={30 + i * 5} earned={s.stars} />
          </View>
        ))}
      </View>
      <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
        <View style={[styles.fill, { width: `${Math.max(4, next.progress * 100)}%`, backgroundColor: theme.joy }]} />
      </View>
      <ThemedText type="smallBold" style={{ textAlign: 'center' }}>
        {text}
      </ThemedText>
    </View>
  );
}

/** spec 25: Genug Sterne gesammelt? Erst das Rätsel macht die Belohnung fest, danach geben sie die Eltern. */
function Prizes({ goals, onRiddle }: { goals: ReturnType<typeof rewardsFor>; onRiddle: (r: KidReward) => void }) {
  const theme = useTheme();
  const ready = goals.filter((g) => g.ready);
  if (ready.length === 0) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      {ready.map(({ reward, solved }) => {
        const name = `${reward.emoji ?? '🎁'} ${reward.title}`;
        if (solved)
          return (
            <View key={reward.id} style={[styles.prize, { backgroundColor: theme.accentSoft }]}>
              <ThemedText style={styles.prizeIcon}>🎟️</ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText type="subtitle">{name}</ThemedText>
                <ThemedText>{tr('Geschafft! Zeig es deinen Eltern.')}</ThemedText>
              </View>
            </View>
          );
        return (
          <Pressable
            key={reward.id}
            onPress={() => onRiddle(reward)}
            accessibilityRole="button"
            accessibilityLabel={tr('Rätsel lösen für {0}', reward.title)}
            style={({ pressed }) => [styles.prize, { backgroundColor: theme.joySoft, borderColor: theme.joy, borderWidth: 2, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
            <ThemedText style={styles.prizeIcon}>🧩</ThemedText>
            <View style={{ flex: 1 }}>
              <ThemedText type="subtitle">{name}</ThemedText>
              <ThemedText>{tr('Löse das Rätsel und hol es dir!')}</ThemedText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Chores({ list, pending, playing, onAsk }: { list: ReturnType<typeof kidTasks>; pending: number; playing: boolean; onAsk: (t: Task) => void }) {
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
            {claimed ? <ThemedText style={styles.emoji}>✅</ThemedText> : <SceneFilm scene={sceneFor(task)} playing={playing} />}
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
      {goals.map(({ reward, progress }) => (
        <View key={reward.id} style={styles.goal}>
          <ThemedText style={{ fontSize: 28, lineHeight: 36 }}>{reward.emoji ?? '🎁'}</ThemedText>
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText>{reward.title}</ThemedText>
            <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
              <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.joy }]} />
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
                  <StillPet pet={pet} wear={o.key === 'none' ? null : o.key} size={60} earned={earned} />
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
  growth: { gap: Spacing.two, borderRadius: Radius.card, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three },
  stages: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  stage: { width: 62, height: 62, borderRadius: Radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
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
  prize: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.hero, padding: Spacing.three, minHeight: 88 },
  prizeIcon: { fontSize: 44, lineHeight: 56 },
  emoji: { fontSize: 56, lineHeight: 68 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { height: 12, borderRadius: Radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.full },
  hearts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  heart: { minWidth: 96, minHeight: 88, borderRadius: Radius.card, alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
  wear: { width: 76, minHeight: 88, borderRadius: Radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: Spacing.one },
  exit: { marginTop: 'auto', minHeight: 44, borderWidth: 1, borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
});
