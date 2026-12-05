import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Chips, SectionTitle, Toast } from '@/components/controls';
import { TaskRow } from '@/components/task-row';
import { Button, Hint, Screen } from '@/components/ui';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { CATEGORIES, dueState, isoDate, type Category } from '@/lib/tasks';
import { Spacing } from '@/constants/theme';
import { useHousehold } from '@/providers/household';

type StatusFilter = 'all' | 'due' | 'overdue';

export default function Tasks() {
  const { members, me } = useHousehold();
  const today = isoDate(new Date());
  const [person, setPerson] = useState<string>('all');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).eq('module', 'chores').order('due_on', { nullsFirst: false }));
  const { complete, undo, toast, hide } = useComplete(tasks.reload);

  const filtered = useMemo(
    () =>
      tasks.rows.filter((t) => {
        if (person === 'open' ? t.assignee_id !== null : person !== 'all' && t.assignee_id !== person) return false;
        if (category !== 'all' && t.category !== category) return false;
        const s = dueState(t.due_on, today);
        if (status === 'overdue' && s !== 'overdue') return false;
        if (status === 'due' && s !== 'overdue' && s !== 'today') return false;
        return true;
      }),
    [tasks.rows, person, category, status, today],
  );

  const personOptions = [
    { key: 'all', label: 'Alle' },
    ...(me ? [{ key: me.id, label: 'Ich' }] : []),
    ...members.filter((m) => m.id !== me?.id).map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: 'Niemand' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Ämtli' }} />
      <Screen>
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <Button title="Neues Ämtli" onPress={() => router.push('/task/edit')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Aus Vorlagen" variant="secondary" onPress={() => router.push('/setup')} />
          </View>
        </View>
        <Chips scroll options={personOptions} value={person} onChange={setPerson} />
        <Chips
          scroll
          options={[
            { key: 'all', label: 'Alle' },
            { key: 'due', label: 'Fällig' },
            { key: 'overdue', label: 'Überfällig' },
          ]}
          value={status}
          onChange={(k) => setStatus(k as StatusFilter)}
        />
        <Chips scroll options={[{ key: 'all', label: 'Alle Kategorien' }, ...CATEGORIES]} value={category} onChange={(k) => setCategory(k as Category | 'all')} />
        <SectionTitle>{`${filtered.length} Ämtli`}</SectionTitle>
        {filtered.length === 0 && !tasks.loading ? <Hint>Keine Ämtli für diesen Filter.</Hint> : null}
        {filtered.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={complete} />
        ))}
        <View style={{ height: 80 }} />
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? 'Rückgängig' : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}
