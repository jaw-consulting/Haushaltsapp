import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chips, SectionTitle } from '@/components/controls';
import { TaskRow } from '@/components/task-row';
import { TaskToast } from '@/components/task-toast';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { CATEGORIES, CATEGORY_META } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** spec 17 V5: Ämtli eines Mitglieds (zuständig oder gemeinsam dabei); 'open' = niemand zuständig. */
export function matchesFilter(t: Pick<Task, 'assignee_id' | 'assignment' | 'rotation_ids'>, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return t.assignment !== 'all' && !t.assignee_id;
  if (t.assignment === 'all') return t.rotation_ids.length === 0 || t.rotation_ids.includes(filter);
  return t.assignee_id === filter;
}

/**
 * spec 17 V5: Tab "Ämtli". Eine Liste nach Kategorie, Filter nach Person, wischen = bearbeiten/löschen,
 * lange drücken = Mehrfachauswahl. Oben: Neues Ämtli, Aus Vorlagen, Ich hab 10 Minuten.
 */
export default function TasksTab() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const [person, setPerson] = useState<string>('all');

  const tasks = useLive<Task>(
    'tasks',
    TASK_COLUMNS,
    (q) => q.is('archived_at', null).is('done_at', null).eq('module', 'chores').order('due_on', { nullsFirst: false }),
    [],
    { cache: 'zuhause' },
  );
  const actions = useComplete(tasks.reload);
  const { complete, remove, removeMany } = actions;
  // L1: lange drücken startet die Mehrfachauswahl zum Löschen
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selecting = selected.size > 0;
  const toggleSelect = (t: Task) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(t.id)) n.delete(t.id);
      else n.add(t.id);
      return n;
    });

  const groups = useMemo(() => {
    const filtered = tasks.rows.filter((t) => matchesFilter(t, person));
    return CATEGORIES.map((c) => ({ ...c, items: filtered.filter((t) => t.category === c.key) })).filter((g) => g.items.length > 0);
  }, [tasks.rows, person]);
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  const personOptions = [
    { key: 'all', label: tr('Alle') },
    ...(me ? [{ key: me.id, label: tr('Ich') }] : []),
    ...members.filter((m) => m.id !== me?.id).map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: tr('offen') },
  ];

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title={tr('Ämtli')} subtitle={household?.name}>
        <ListGroup>
          <ListRow icon="plus" title={tr('Neues Ämtli')} onPress={() => router.push('/task/edit')} />
          <ListRow
            icon="grid"
            title={tr('Aus Vorlagen')}
            hint={tr('Typische Ämtli, mit einem Tipp übernehmen')}
            onPress={() => router.push('/setup')}
          />
          <ListRow
            icon="today"
            title={tr('Ich hab 10 Minuten')}
            hint={tr('Schlägt vor, was gerade passt')}
            onPress={() => router.push('/quick-round')}
          />
        </ListGroup>

        <Chips scroll options={personOptions} value={person} onChange={setPerson} />
        {selecting ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' }}>
            <ThemedText style={{ flex: 1, fontWeight: 600 }}>{tr('{0} ausgewählt', selected.size)}</ThemedText>
            <Button title={tr('Abbrechen')} variant="secondary" onPress={() => setSelected(new Set())} />
            <Button
              title={tr('Löschen')}
              variant="danger"
              onPress={async () => {
                const ids = [...selected];
                setSelected(new Set());
                await removeMany(ids);
              }}
            />
          </Card>
        ) : (
          <Hint>
            {total === 0 && !tasks.loading
              ? tr('Keine Ämtli für diese Auswahl.')
              : tr('{0} Ämtli. Nach links wischen zum Bearbeiten oder Löschen, lange drücken für mehrere.', total)}
          </Hint>
        )}

        {groups.map((g) => (
          <View key={g.key} style={{ gap: Spacing.one }}>
            <SectionTitle>{`${CATEGORY_META[g.key].icon}  ${g.label} (${g.items.length})`}</SectionTitle>
            <Card style={{ paddingVertical: 0, overflow: 'hidden' }}>
              {g.items.map((t, i) => (
                <View
                  key={t.id}
                  style={[styles.inCard, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border } : null]}>
                  <TaskRow
                    task={t}
                    members={members}
                    onComplete={complete}
                    onDelete={remove}
                    onEdit={(x) => router.push({ pathname: '/task/edit', params: { id: x.id } })}
                    selecting={selecting}
                    selected={selected.has(t.id)}
                    onSelect={toggleSelect}
                  />
                </View>
              ))}
            </Card>
          </View>
        ))}
      </TabScreen>
      <TaskToast actions={actions} />
    </View>
  );
}

const styles = StyleSheet.create({
  inCard: { marginHorizontal: -Spacing.three },
});
