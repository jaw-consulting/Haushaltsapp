import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { CheckCircle, Chips } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, ErrorText, Hint, ListGroup, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { clock, EFFORT_MINUTES, pickQuickRound } from '@/lib/quick-round';
import { roomInfo, roomOf } from '@/lib/rooms';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** E-D: "Ich hab 10 Minuten": passende kleine Ämtli und ein Timer mit Fortschrittsbalken. */
export default function QuickRound() {
  const today = isoDate(new Date());
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).eq('module', 'chores').lte('due_on', addDays(today, 2)).order('due_on'),
  );
  if (tasks.loading) return <Loading />;
  return <Round all={tasks.rows} today={today} />;
}

function Round({ all, today }: { all: Task[]; today: string }) {
  const theme = useTheme();
  const { me } = useHousehold();
  const [minutes, setMinutes] = useState<'5' | '10' | '15'>('10');
  const [picked, setPicked] = useState<Task[]>(() => pickQuickRound(all, today, 10, me?.id ?? null));
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [endsAt]);

  const total = Number(minutes) * 60;
  const left = endsAt ? Math.max(0, (endsAt - now) / 1000) : total;
  const over = !!endsAt && now > 0 && left <= 0;
  const allDone = picked.length > 0 && done.size === picked.length;

  function choose(m: '5' | '10' | '15') {
    setMinutes(m);
    setPicked(pickQuickRound(all, today, Number(m), me?.id ?? null));
  }

  async function check(t: Task) {
    if (done.has(t.id)) return;
    tick();
    const { error } = await supabase.rpc('complete_task_once', { p_task_id: t.id, p_seen_due: t.due_on, p_member_id: null });
    if (error) return setError(friendlyError(error));
    setDone((s) => new Set(s).add(t.id));
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Schnell-Runde') }} />
      {!endsAt ? (
        <>
          <ThemedText style={{ fontSize: 22, lineHeight: 28, fontWeight: 800 }}>{tr('Wie viel Zeit hast du?')}</ThemedText>
          <Chips
            options={[
              { key: '5', label: tr('5 Minuten') },
              { key: '10', label: tr('10 Minuten') },
              { key: '15', label: tr('15 Minuten') },
            ]}
            value={minutes}
            onChange={choose}
          />
        </>
      ) : (
        <Card>
          <ThemedText
            style={{ fontSize: 44, lineHeight: 52, fontWeight: 800, textAlign: 'center' }}
            accessibilityLabel={tr('Noch {0}', clock(left))}>
            {clock(left)}
          </ThemedText>
          <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.backgroundSelected }}>
            <View style={{ width: `${Math.round((1 - left / total) * 100)}%`, height: 12, borderRadius: 6, backgroundColor: Accent }} />
          </View>
          <Hint>
            {allDone
              ? tr('Alles geschafft! Stark.')
              : over
                ? tr('Zeit um. Super gemacht, der Rest kann warten.')
                : `${done.size} von ${picked.length} erledigt`}
          </Hint>
        </Card>
      )}

      {picked.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: Spacing.four }}>
          <ThemedText style={{ fontSize: 40, lineHeight: 48 }}>☕</ThemedText>
          <ThemedText style={{ fontWeight: 700 }}>{tr('Gerade steht nichts Kleines an')}</ThemedText>
          <Hint>{tr('Geniess die Pause.')}</Hint>
        </Card>
      ) : (
        <ListGroup
          title={tr('{0} {1}, zusammen etwa {2} Minuten', picked.length, picked.length === 1 ? tr('kleines Ämtli') : tr('kleine Ämtli'), picked.reduce((s, t) => s + EFFORT_MINUTES[t.effort], 0))}>
          {picked.map((t) => (
            <View
              key={t.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.two, minHeight: 60 }}>
              <CheckCircle checked={done.has(t.id)} onPress={() => (endsAt ? check(t) : undefined)} label={t.title} />
              <View style={{ flex: 1 }}>
                <ThemedText style={done.has(t.id) ? { textDecorationLine: 'line-through', opacity: 0.5 } : { fontWeight: 600 }}>
                  {t.title}
                </ThemedText>
                <Hint>{tr('{0} {1} · ca. {2} Min.', roomInfo(roomOf(t)).emoji, roomInfo(roomOf(t)).label, EFFORT_MINUTES[t.effort])}</Hint>
              </View>
            </View>
          ))}
        </ListGroup>
      )}
      <ErrorText>{error}</ErrorText>
      {!endsAt && picked.length > 0 ? (
        <Button
          title={tr('Los geht\'s')}
          onPress={() => {
            const t = Date.now();
            setNow(t);
            setEndsAt(t + total * 1000);
          }}
        />
      ) : null}
      {endsAt && (allDone || over) ? <Button title={tr('Fertig')} onPress={() => goBack()} /> : null}
    </Screen>
  );
}
