import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { LEVEL_TEXT, useLevelColor } from '@/components/room-bits';
import { TaskRow } from '@/components/task-row';
import { Toast } from '@/components/controls';
import { Hint, ListGroup, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { approxLabel, roomInfo, roomOf, taskLevel } from '@/lib/rooms';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** E-A: ein Raum mit seinen Ämtli, dringendste zuerst. */
export default function RoomScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { members } = useHousehold();
  const color = useLevelColor();
  const today = isoDate(new Date());
  const room = roomInfo(key);
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).eq('module', 'chores').order('due_on'),
  );
  const { complete, undo, toast, hide } = useComplete(tasks.reload);
  const order = { due: 0, soon: 1, fresh: 2 } as const;
  const list = tasks.rows
    .filter((t) => roomOf(t) === room.key)
    .map((t) => ({ t, level: taskLevel(t, today) }))
    .sort((a, b) => order[a.level] - order[b.level]);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Stack.Screen options={{ title: `${room.emoji} ${room.label}` }} />
        {list.length === 0 && !tasks.loading ? <Hint>{tr('In diesem Raum gibt es keine Ämtli.')}</Hint> : null}
        <ListGroup>
          {list.map(({ t, level }) => (
            <View key={t.id}>
              <TaskRow task={t} members={members} onComplete={complete} />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: Spacing.two,
                  paddingHorizontal: Spacing.three,
                  paddingBottom: Spacing.two,
                }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color(level) }} />
                <Hint>{`${LEVEL_TEXT[level]} · ${approxLabel(t.repeat_unit, t.repeat_every)}`}</Hint>
              </View>
            </View>
          ))}
        </ListGroup>
        <Hint>{tr('Grün: noch Zeit. Orange: ungefähr jetzt. Rot: deutlich drüber. Den Raum eines Ämtlis änderst du unter «Mehr Optionen».')}</Hint>
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? tr('Rückgängig') : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}
