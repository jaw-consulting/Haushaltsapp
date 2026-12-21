import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { KidAvatar, StarCount, useKids } from '@/components/kid-bits';
import { ParentGate } from '@/components/parent-gate';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Hint } from '@/components/ui';
import { areaColor, MaxContentWidth, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { lockToKid, unlockKid } from '@/lib/kid-lock';
import { balance, kidTasks, rewardsFor, starsFor } from '@/lib/kids';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import { guessCategory } from '@/lib/guess';
import { CATEGORY_META, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Nutzertest M10: Kinder lesen nicht, also auch bei «Sonstiges» ein passendes Bild. */
function kidIcon(t: Task): string {
  const cat = t.category === 'other' ? (guessCategory(t.title) ?? 'other') : t.category;
  return CATEGORY_META[cat]?.icon ?? '✨';
}

/** H6: Ansicht für das Kind. Grosse Bildkarten, antippen = fertig gemeldet, Eltern bestätigen. */
export default function KidView() {
  const { member } = useLocalSearchParams<{ member: string }>();
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const { household, members } = useHousehold();
  const { kids, kidsLoading, claims, rewards, stars, reload } = useKids();
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.eq('assignee_id', member).is('done_at', null).is('archived_at', null), [
    member,
  ]);
  const [cheer, setCheer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState(false);
  const kid = kids.find((k) => k.id === member);
  const exists = !!kid;
  // K2: Solange diese Ansicht offen ist, bleibt die App hier gesperrt (auch nach Zurück-Geste oder Neuladen)
  useEffect(() => {
    if (exists && member) lockToKid(member);
    // Kind wurde gelöscht: Sperre aufheben, sonst bliebe die App leer
    if (!exists && !kidsLoading) unlockKid();
  }, [exists, kidsLoading, member]);
  if (!kid || !household) return null;

  function leave() {
    unlockKid();
    router.replace('/kids');
  }

  const today = isoDate(new Date());
  const list = kidTasks(tasks.rows, kid.id, today, claims);
  const { have, pending } = balance(stars, kid.id);
  const goals = rewardsFor(rewards, kid.id, have);

  async function claim(t: Task) {
    setError(null);
    const { error: e } = await supabase.rpc('kid_claim', { p_task_id: t.id, p_member_id: kid!.id });
    if (e) return setError(friendlyError(e));
    tick();
    setCheer(tr('Super, {0}! {1}', kid!.display_name, '⭐'.repeat(starsFor(t.effort))));
    setTimeout(() => setCheer(null), 2200);
    reload();
  }

  // T6: Herz an Eltern oder Geschwister (die Eltern bekommen 5 XP, das Kind nichts)
  async function heart(toId: string, name: string) {
    setError(null);
    const { error: e } = await supabase.rpc('kid_heart', { p_kid_id: kid!.id, p_to_member_id: toId });
    if (e) return setError(friendlyError(e));
    tick();
    setCheer(tr('❤️ für {0}!', name));
    setTimeout(() => setCheer(null), 2200);
  }
  const heartTo = members.filter((m) => m.id !== kid.id);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.header}>
          <KidAvatar kid={kid} size={72} />
          <View style={{ flex: 1 }}>
            <ThemedText type="subtitle">{tr('Hallo {0}!', kid.display_name)}</ThemedText>
            <StarCount value={have} size={26} />
            {pending > 0 ? <Hint>{tr('{0} {1} auf Bestätigung', pending, pending === 1 ? tr('Stern wartet') : tr('Sterne warten'))}</Hint> : null}
          </View>
        </View>

        {cheer ? (
          <View style={[styles.cheer, { backgroundColor: theme.accent }]} accessibilityLiveRegion="polite">
            <ThemedText style={{ color: theme.onAccent, fontSize: 24, fontWeight: 800, textAlign: 'center' }}>{cheer}</ThemedText>
          </View>
        ) : null}
        {error ? <Hint>{error}</Hint> : null}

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
              onPress={() => claim(task)}
              accessibilityRole="button"
              accessibilityLabel={claimed ? tr('{0}, gemeldet, wartet auf Bestätigung', task.title) : `${task.title} ist fertig`}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: claimed ? theme.accentSoft : areaColor(task.category, dark).bg,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <ThemedText style={styles.emoji}>{claimed ? '✅' : kidIcon(task)}</ThemedText>
              <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
                {task.title}
              </ThemedText>
              <ThemedText style={{ fontSize: 20 }}>
                {claimed ? tr('Wartet auf Bestätigung') : '⭐'.repeat(starsFor(task.effort))}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {goals.length > 0 ? (
          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold">{tr('Dafür sammelst du')}</ThemedText>
            {goals.map(({ reward, progress, ready }) => (
              <View key={reward.id} style={styles.goal}>
                <ThemedText style={{ fontSize: 28 }}>{reward.emoji ?? '🎁'}</ThemedText>
                <View style={{ flex: 1, gap: 4 }}>
                  <ThemedText>{`${reward.title}${ready ? tr(' – geschafft!') : ''}`}</ThemedText>
                  <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                    <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: ready ? theme.accent : theme.warning }]} />
                  </View>
                </View>
                <ThemedText type="smallBold">{`${Math.min(have, reward.stars)}/${reward.stars} ⭐`}</ThemedText>
              </View>
            ))}
          </View>
        ) : null}

        {heartTo.length > 0 ? (
          <View style={{ gap: Spacing.two }}>
            <ThemedText type="smallBold">{tr('Herz schicken')}</ThemedText>
            <View style={styles.hearts}>
              {heartTo.map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => heart(m.id, m.display_name)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Herz an {0} schicken', m.display_name)}
                  style={({ pressed }) => [styles.heart, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 }]}>
                  <ThemedText style={{ fontSize: 32, lineHeight: 40 }}>❤️</ThemedText>
                  <ThemedText>{m.display_name}</ThemedText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.four },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  cheer: { borderRadius: 20, padding: Spacing.three },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  card: {
    flexGrow: 1,
    flexBasis: 150,
    minHeight: 170,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  emoji: { fontSize: 56, lineHeight: 68 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { height: 12, borderRadius: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  hearts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  heart: { minWidth: 96, minHeight: 88, borderRadius: 20, alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
  exit: { marginTop: 'auto', minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
