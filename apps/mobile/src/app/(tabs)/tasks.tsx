import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chips, SectionTitle, Segment } from '@/components/controls';
import { TaskRow } from '@/components/task-row';
import { TaskToast } from '@/components/task-toast';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { UpcomingList } from '@/components/upcoming';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { CATEGORIES, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** spec 17 V5: Ämtli eines Mitglieds (zuständig oder gemeinsam dabei); 'open' = niemand zuständig. */
export function matchesFilter(t: Pick<Task, 'assignee_id' | 'assignment' | 'rotation_ids'>, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return t.assignment !== 'all' && !t.assignee_id;
  if (t.assignment === 'all') return t.rotation_ids.length === 0 || t.rotation_ids.includes(filter);
  return t.assignee_id === filter;
}

/**
 * Bereich "Ämtli" (spec 20, D10): oben «Anstehend» (Heute und Diese Woche, nach Tag) oder «Alle» (nach Kategorie),
 * darunter ein Filter nach Person. Wischen = bearbeiten/löschen, lange drücken = Mehrfachauswahl (in «Alle»).
 * Neues Ämtli, Aus Vorlagen und Ich hab 10 Minuten liegen im Plus-Knopf.
 */
export default function TasksTab() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const [person, setPerson] = useState<string>('all');
  const [view, setView] = useState<'upcoming' | 'all'>('upcoming');
  const single = household?.household_type === 'single' || members.filter((m) => m.user_id).length < 2;
  const today = isoDate(new Date());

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
    return CATEGORIES.map((c) => ({
      ...c,
      items: filtered.filter((t) => t.category === c.key),
    })).filter((g) => g.items.length > 0);
  }, [tasks.rows, person]);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const unassigned = tasks.rows.filter((t) => matchesFilter(t, 'open')).length;
  const kidIds = new Set(members.filter((m) => !m.user_id).map((m) => m.id));
  // Ämtli eines Kindes zählen für das Kind (die Eltern haken es nur ab)
  const doneFor = (t: Task) => complete(t, t.assignee_id && kidIds.has(t.assignee_id) ? t.assignee_id : undefined);
  const edit = (x: Task) => router.push({ pathname: '/task/edit', params: { id: x.id } });

  const personOptions = [
    { key: 'all', label: tr('Alle') },
    ...(me ? [{ key: me.id, label: tr('Ich') }] : []),
    ...members.filter((m) => m.id !== me?.id).map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: tr('offen') },
  ];

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title={tr('Ämtli')}>
        <Segment
          options={[
            { key: 'upcoming', label: tr('Anstehend') },
            { key: 'all', label: tr('Nach Kategorie') },
          ]}
          value={view}
          onChange={(v) => {
            setView(v);
            setSelected(new Set());
          }}
        />
        {/* Nutzertest: offene Ämtli (ohne Person) mit einem Tipp verteilen */}
        {!single && unassigned > 0 ? (
          <ListGroup>
            <ListRow
              icon="users"
              tint="laundry"
              title={tr('Offene Ämtli verteilen')}
              hint={unassigned === 1 ? tr('1 Ämtli hat noch niemanden') : tr('{0} Ämtli haben noch niemanden', unassigned)}
              onPress={() => router.push('/assign' as never)}
            />
          </ListGroup>
        ) : null}
        {single ? null : <Chips scroll options={personOptions} value={person} onChange={setPerson} />}
        {view === 'upcoming' ? (
          <UpcomingList
            rows={tasks.rows.filter((t) => matchesFilter(t, person))}
            today={today}
            members={members}
            showWho={(t) => !single && person === 'all' && (!!t.assignee_id || t.assignment === 'all' || !t.assignee_id)}
            onComplete={doneFor}
            onDelete={remove}
            onEdit={edit}
          />
        ) : selecting ? (
          <Card
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.two,
              flexWrap: 'wrap',
            }}
          >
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

        {view === 'upcoming'
          ? null
          : groups.map((g) => (
              <View key={g.key} style={{ gap: Spacing.one }}>
                <SectionTitle>{`${g.label} (${g.items.length})`}</SectionTitle>
                <Card style={{ paddingVertical: 0, overflow: 'hidden' }}>
                  {g.items.map((t, i) => (
                    <View
                      key={t.id}
                      style={[
                        styles.inCard,
                        i > 0
                          ? {
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: theme.border,
                            }
                          : null,
                      ]}
                    >
                      <TaskRow
                        task={t}
                        members={members}
                        onComplete={doneFor}
                        onDelete={remove}
                        onEdit={edit}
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
