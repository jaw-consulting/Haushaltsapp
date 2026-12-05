import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { Chips } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Loading, Screen, useElevation } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { approxLabel } from '@/lib/rooms';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import { addDays, CATEGORY_META, dueLabel, EFFORTS, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

const SWIPE = 90;

/** E-C: Woche verteilen in zwei Minuten. Rechts = Ich mach's, links = Du, hoch = Später. */
export default function PlanWeek() {
  const today = isoDate(new Date());
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).eq('module', 'chores').lte('due_on', addDays(today, 6)).order('due_on'),
  );
  if (tasks.loading) return <Loading />;
  return <Deck initial={tasks.rows} today={today} />;
}

function Deck({ initial, today }: { initial: Task[]; today: string }) {
  const theme = useTheme();
  const elevation = useElevation();
  const { members, me } = useHousehold();
  const adults = members.filter((m) => m.user_id);
  const kids = new Set(members.filter((m) => !m.user_id).map((m) => m.id));
  // Kinder-Ämtli bleiben wie sie sind
  const [deck] = useState(() => initial.filter((t) => !t.assignee_id || !kids.has(t.assignee_id)));
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Record<string, number>>({});
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = adults.filter((m) => m.id !== me?.id);
  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig')) : tr('Offen'));
  const card = deck[index];

  const [pos] = useState(() => new Animated.ValueXY());

  async function act(kind: 'me' | 'you' | 'later', memberId?: string) {
    if (!card || !me) return;
    if (kind === 'you' && !memberId) {
      if (others.length === 1) memberId = others[0].id;
      else {
        setChoosing(true);
        Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        return;
      }
    }
    const target = kind === 'me' ? me.id : (memberId ?? null);
    tick();
    const { error } = await supabase.rpc('plan_task', { p_task_id: card.id, p_member_id: target, p_later: kind === 'later' });
    if (error) {
      setError(friendlyError(error));
      Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
      return;
    }
    setError(null);
    setChoosing(false);
    const k = kind === 'later' ? 'later' : target!;
    setResult((r) => ({ ...r, [k]: (r[k] ?? 0) + 1 }));
    pos.setValue({ x: 0, y: 0 });
    setIndex((i) => i + 1);
  }
  // Bei jeder Karte neu, damit die Geste die aktuelle Karte meint
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          const fly = (x: number, y: number, k: 'me' | 'you' | 'later') =>
            Animated.timing(pos, { toValue: { x, y }, duration: 160, useNativeDriver: false }).start(() => act(k));
          if (g.dx > SWIPE) fly(500, g.dy, 'me');
          else if (g.dx < -SWIPE) fly(-500, g.dy, 'you');
          else if (g.dy < -SWIPE) fly(g.dx, -600, 'later');
          else Animated.spring(pos, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pos, card?.id, choosing],
  );

  if (!card) {
    const lines = Object.entries(result).map(([k, n]) =>
      k === 'later' ? tr('Später: {0}', n) : `${name(k)}${k === me?.id ? ' (du)' : ''}: ${n}`,
    );
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Woche verteilen') }} />
        <Card style={{ alignItems: 'center', paddingVertical: Spacing.four }}>
          <ThemedText style={{ fontSize: 44, lineHeight: 52 }}>🗓️</ThemedText>
          <ThemedText style={{ fontWeight: 800, fontSize: 20 }}>{deck.length ? tr('Woche verteilt') : tr('Nichts zu verteilen')}</ThemedText>
          <Hint>{deck.length ? lines.join(' · ') : tr('Für die nächsten sieben Tage steht nichts an.')}</Hint>
        </Card>
        <Button title={tr('Fertig')} onPress={() => router.back()} />
      </Screen>
    );
  }

  const rotate = pos.x.interpolate({ inputRange: [-300, 0, 300], outputRange: ['-12deg', '0deg', '12deg'] });
  const meOpacity = pos.x.interpolate({ inputRange: [0, SWIPE], outputRange: [0, 1], extrapolate: 'clamp' });
  const youOpacity = pos.x.interpolate({ inputRange: [-SWIPE, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  const meta = CATEGORY_META[card.category];
  const youLabel = others.length === 1 ? tr('Du ({0})', others[0].display_name) : tr('Jemand anderes');

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title: tr('Woche verteilen') }} />
      <Hint>{tr('{0} von {1} · Rechts: Ich mach\'s · Links: {2} · Hoch: Später', index + 1, deck.length, others.length === 1 ? others[0].display_name : tr('jemand anderes'))}</Hint>
      <View style={{ flex: 1, justifyContent: 'center', minHeight: 320 }}>
        <Animated.View
          {...pan.panHandlers}
          accessibilityLabel={tr('Karte {0}', card.title)}
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement, transform: [{ translateX: pos.x }, { translateY: pos.y }, { rotate }] },
            elevation,
          ]}>
          <Animated.View style={[styles.stamp, { left: Spacing.three, borderColor: theme.accent, opacity: meOpacity }]}>
            <ThemedText style={{ color: theme.accent, fontWeight: 800 }}>ICH</ThemedText>
          </Animated.View>
          <Animated.View style={[styles.stamp, { right: Spacing.three, borderColor: theme.warning, opacity: youOpacity }]}>
            <ThemedText style={{ color: theme.warning, fontWeight: 800 }}>DU</ThemedText>
          </Animated.View>
          <View style={[styles.icon, { backgroundColor: meta.color }]}>
            <ThemedText style={{ fontSize: 40, lineHeight: 48 }}>{meta.icon}</ThemedText>
          </View>
          <ThemedText style={{ fontSize: 22, lineHeight: 28, fontWeight: 800, textAlign: 'center' }}>{card.title}</ThemedText>
          <Hint>{`${dueLabel(card.due_on, today)} · ${approxLabel(card.repeat_unit, card.repeat_every)} · ${EFFORTS.find((e) => e.key === card.effort)?.label ?? ''}`}</Hint>
          <Hint>{card.assignment === 'open' && !card.assignee_id ? tr('Bisher offen') : tr('Bisher: {0}', name(card.assignee_id))}</Hint>
        </Animated.View>
      </View>
      {choosing ? (
        <Card>
          <ThemedText type="smallBold">{tr('Wer übernimmt?')}</ThemedText>
          <Chips options={others.map((m) => ({ key: m.id, label: m.display_name }))} value={null} onChange={(k) => act('you', k)} />
        </Card>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Button title={youLabel} variant="secondary" onPress={() => act('you')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={tr('Später')} variant="ghost" onPress={() => act('later')} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={tr('Ich mach\'s')} onPress={() => act('me')} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: Spacing.four, gap: Spacing.two, alignItems: 'center', minHeight: 300, justifyContent: 'center' },
  icon: { width: 84, height: 84, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  stamp: { position: 'absolute', top: Spacing.three, borderWidth: 3, borderRadius: 10, paddingHorizontal: Spacing.two },
  buttons: { flexDirection: 'row', gap: Spacing.two, paddingBottom: Spacing.three },
});
