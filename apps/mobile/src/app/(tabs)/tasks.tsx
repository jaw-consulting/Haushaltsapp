import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { categoryIcon } from '@/components/avatar';
import { Chips, Segment } from '@/components/controls';
import { PriorityTiles } from '@/components/priority-bits';
import { TaskRow } from '@/components/task-row';
import { TaskToast } from '@/components/task-toast';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, EmptyState, Hint, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { DoneToday, useDoneToday } from '@/components/done-today';
import { byDue, UpcomingList } from '@/components/upcoming';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { WeekPlanRow } from '@/components/week-plan-row';
import { tr } from '@/i18n';
import { takeSaved } from '@/lib/just-saved';
import { priorityOf, type Priority } from '@/lib/priority';
import { TASK_COLUMNS, type Member, type Task } from '@/lib/supabase';
import { CATEGORIES, isoDate } from '@/lib/tasks';
import { sharedIds } from '@/lib/today';
import { useHousehold } from '@/providers/household';

/** spec 17 V5: Ämtli eines Mitglieds (zuständig oder gemeinsam dabei); 'open' = niemand zuständig. */
export function matchesFilter(t: Pick<Task, 'assignee_id' | 'assignment' | 'rotation_ids'>, filter: string, members: Member[]): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return t.assignment !== 'all' && !t.assignee_id;
  if (t.assignment === 'all') return sharedIds(t, members).includes(filter);
  return t.assignee_id === filter;
}

/**
 * Bereich "Ämtli" (spec 24, Jamal 2026-12-22: geordnet statt erdrückend): «Nach Priorität» zeigt drei Felder und nur die
 * Ämtli der gewählten Stufe, «Nach Kategorie» zugeklappte Gruppen. Dazu ein Filter nach Person. Wischen = bearbeiten/löschen, lange drücken = Mehrfachauswahl (in «Alle»).
 * Neues Ämtli, Aus Vorlagen und Ich hab 10 Minuten liegen im Plus-Knopf.
 */
export default function TasksTab() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const [person, setPerson] = useState<string>('all');
  const [view, setView] = useState<'priority' | 'category'>('priority');
  const single = household?.household_type === 'single' || members.filter((m) => m.user_id).length < 2;
  const today = isoDate(new Date());

  const tasks = useLive<Task>(
    'tasks',
    TASK_COLUMNS,
    (q) => q.is('archived_at', null).is('done_at', null).eq('module', 'chores').order('due_on', { nullsFirst: false }),
    [],
    { cache: 'zuhause' },
  );
  const doneToday = useDoneToday();
  const actions = useComplete(async () => {
    await tasks.reload();
    doneToday.reload();
  });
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

  const mine = useMemo(() => tasks.rows.filter((t) => matchesFilter(t, person, members)), [tasks.rows, person, members]);
  const groups = CATEGORIES.map((c) => ({
    ...c,
    items: mine.filter((t) => t.category === c.key).sort((a, b) => priorityOf(a) - priorityOf(b) || byDue(a, b)),
  })).filter((g) => g.items.length > 0);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (k: string) =>
    setOpenGroups((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const dueToday = (p: Priority) => mine.filter((t) => t.due_on && t.due_on <= today && priorityOf(t) === p).length;
  const counts: Record<Priority, number> = { 1: dueToday(1), 2: dueToday(2), 3: dueToday(3) };
  const caption = (n: number) => (n > 0 ? tr('{0} heute', n) : tr('nichts heute'));
  // Ohne eigene Wahl: die wichtigste Stufe, in der heute etwas offen ist
  const [chosen, setChosen] = useState<Priority | null>(null);
  const priority = chosen ?? ([1, 2, 3] as const).find((p) => counts[p] > 0) ?? 1;
  // Runde 19 E61: nach dem Speichern zur Stufe des Ämtli springen, auch wenn der Personen-Filter es ausblenden würde
  useFocusEffect(
    useCallback(() => {
      const saved = takeSaved();
      if (!saved) return;
      setChosen(saved.priority);
      setView('priority');
      if (!matchesFilter(saved, person, members)) setPerson('all');
    }, [person, members]),
  );
  const unassigned = tasks.rows.filter((t) => matchesFilter(t, 'open', members)).length;
  const kidIds = new Set(members.filter((m) => !m.user_id && !m.is_adult).map((m) => m.id));
  // Ämtli eines Kindes zählen für das Kind (die Eltern haken es nur ab)
  const doneFor = (t: Task) => {
    // Nach dem letzten Haken nicht von selbst in die nächste Stufe springen
    setChosen(priority);
    return complete(t, t.assignee_id && kidIds.has(t.assignee_id) ? t.assignee_id : undefined);
  };
  const edit = (x: Task) => router.push({ pathname: '/task/edit', params: { id: x.id } });

  // spec 35: Erledigtes bleibt heute bei allen sichtbar, die es betrifft, mit Name und Danke
  const doneList = single ? null : (
    <DoneToday
      data={doneToday}
      match={(t, doer) => person === 'all' || doer === person || (person !== 'open' && t.assignment === 'all' && matchesFilter(t, person, members))}
    />
  );

  const personOptions = [
    { key: 'all', label: tr('Alle') },
    ...(me ? [{ key: me.id, label: tr('Ich') }] : []),
    ...members.filter((m) => m.id !== me?.id).map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: tr('offen') },
  ];

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title={tr('Ämtli')}>
        {/* Erster Eindruck: neuer Haushalt ohne Ämtli sieht nicht «Super gemacht», sondern den Weg zu den Vorlagen */}
        {!tasks.loading && tasks.rows.length === 0 ? (
          <EmptyState
            tint="cleaning"
            icon="list"
            title={tr('Noch keine Ämtli')}
            text={household?.household_type === 'single' ? tr('Wähle aus Vorlagen, was bei dir anfällt. Das dauert zwei Minuten.') : tr('Wähle aus Vorlagen, was bei euch anfällt. Das dauert zwei Minuten.')}
            action={{ label: tr('Ämtli auswählen'), onPress: () => router.push('/setup') }}
          />
        ) : (
          <>
        <Segment
          options={[
            { key: 'priority', label: tr('Nach Priorität') },
            { key: 'category', label: tr('Nach Kategorie') },
          ]}
          value={view}
          onChange={(v) => {
            setView(v);
            setSelected(new Set());
          }}
        />
        {single ? null : <Chips scroll options={personOptions} value={person} onChange={setPerson} />}
        {view === 'priority' ? (
          <>
            <PriorityTiles value={priority} onChange={setChosen} captions={{ 1: caption(counts[1]), 2: caption(counts[2]), 3: caption(counts[3]) }} />
            <UpcomingList
              key={priority}
              rows={mine.filter((t) => priorityOf(t) === priority)}
              allDone={!tasks.loading && counts[1] + counts[2] + counts[3] === 0}
              today={today}
              members={members}
              showWho={() => !single && person === 'all'}
              onComplete={doneFor}
              onDelete={remove}
              onEdit={edit}
              afterToday={doneList}
            />
          </>
        ) : selecting ? (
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
        ) : mine.length === 0 && !tasks.loading ? (
          <Hint>{tr('Keine Ämtli für diese Auswahl.')}</Hint>
        ) : null}

        {view === 'category' && groups.length > 0 ? (
          <ListGroup>
            {groups.map((g) => {
              const open = openGroups.has(g.key);
              const now = g.items.filter((t) => t.due_on && t.due_on <= today).length;
              return (
                <View key={g.key}>
                  <ListRow
                    icon={categoryIcon(g.key)}
                    tint={g.key}
                    title={`${g.label} (${g.items.length})`}
                    hint={now > 0 ? tr('{0} heute', now) : undefined}
                    expanded={open}
                    onPress={() => toggleGroup(g.key)}
                  />
                  {open
                    ? g.items.map((t) => (
                        <View key={t.id} style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }}>
                          <TaskRow
                            task={t}
                            members={members}
                            onComplete={doneFor}
                            onDelete={remove}
                            onEdit={edit}
                            showPriority
                            selecting={selecting}
                            selected={selected.has(t.id)}
                            onSelect={toggleSelect}
                          />
                        </View>
                      ))
                    : null}
                </View>
              );
            })}
          </ListGroup>
        ) : null}
        {view === 'category' && !selecting ? doneList : null}
        {/* Nutzertest: offene Ämtli (ohne Person) mit einem Tipp verteilen */}
        {!single && unassigned > 0 ? (
          <ListGroup>
            <ListRow
              icon="users"
              tint="laundry"
              title={tr('Offene Ämtli verteilen')}
              hint={unassigned === 1 ? tr('1 Ämtli hat noch niemanden') : tr('{0} Ämtli haben noch niemanden', unassigned)}
              onPress={() => router.push('/assign')}
            />
          </ListGroup>
        ) : null}
        <ListGroup>
          <ListRow icon="today" tint="planning" title={tr('Woche')} hint={tr('Termine, wer weg ist und die Ämtli')} onPress={() => router.push('/kalender')} />
        </ListGroup>
        <WeekPlanRow />
          </>
        )}
      </TabScreen>
      <TaskToast actions={actions} />
    </View>
  );
}
