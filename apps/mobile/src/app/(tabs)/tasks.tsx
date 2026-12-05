import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chips, GroupHeader, Toast } from '@/components/controls';
import { RoomGrid } from '@/components/room-bits';
import { TaskRow } from '@/components/task-row';
import { Card, Hint, ListGroup, ListRow, TabScreen, useWide } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { roomStatuses } from '@/lib/rooms';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { CATEGORIES, CATEGORY_META, dueState, isoDate, type Category } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/**
 * "Zuhause": alle Ämtli nach Bereichen gruppiert und eingeklappt (U3/U5), statt einer endlosen Liste.
 * E-A: Standard ist die Raum-Ansicht mit Kacheln grün/orange/rot.
 */
export default function Home() {
  const theme = useTheme();
  const wide = useWide();
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const [person, setPerson] = useState<string>('all');
  const [open, setOpen] = useState<Set<Category>>(new Set());
  const [view, setView] = useState<'rooms' | 'areas'>('rooms');

  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).eq('module', 'chores').order('due_on', { nullsFirst: false }), [], { cache: 'zuhause' },
  );
  const { complete, undo, toast, hide } = useComplete(tasks.reload);

  const groups = useMemo(() => {
    const filtered = tasks.rows.filter((t) =>
      person === 'all' ? true : person === 'open' ? t.assignee_id === null : t.assignee_id === person,
    );
    return CATEGORIES.map((c) => {
      const items = filtered.filter((t) => t.category === c.key);
      const due = items.filter((t) => ['overdue', 'today'].includes(dueState(t.due_on, today))).length;
      return { ...c, items, due };
    }).filter((g) => g.items.length > 0);
  }, [tasks.rows, person, today]);

  const rooms = useMemo(
    () =>
      roomStatuses(
        tasks.rows.filter((t) => (person === 'all' ? true : person === 'open' ? t.assignee_id === null : t.assignee_id === person)),
        today,
      ),
    [tasks.rows, person, today],
  );

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const dueTotal = groups.reduce((n, g) => n + g.due, 0);

  const personOptions = [
    { key: 'all', label: 'Alle' },
    ...(me ? [{ key: me.id, label: 'Ich' }] : []),
    ...members.filter((m) => m.id !== me?.id).map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: 'Niemand' },
  ];

  function toggle(c: Category) {
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  }

  const cards = groups.map((g) => {
    const meta = CATEGORY_META[g.key];
    const isOpen = open.has(g.key);
    return (
      <Card key={g.key} style={{ paddingVertical: Spacing.one }}>
        <GroupHeader
          icon={meta.icon}
          iconBg={meta.color}
          title={g.label}
          count={`${g.items.length} Ämtli${g.due ? ` · ${g.due} fällig` : ''}`}
          open={isOpen}
          onToggle={() => toggle(g.key)}
        />
        {isOpen
          ? g.items.map((t) => (
              <View key={t.id} style={[styles.inCard, { borderTopColor: theme.border }]}>
                <TaskRow task={t} members={members} onComplete={complete} />
              </View>
            ))
          : null}
      </Card>
    );
  });

  // Auf breiten Bildschirmen zwei Spalten mit abwechselnd verteilten Bereichen
  const left = cards.filter((_, i) => i % 2 === 0);
  const right = cards.filter((_, i) => i % 2 === 1);

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title="Zuhause" subtitle={household?.name}>
        <Hint>
          {total === 0 && !tasks.loading
            ? 'Keine Ämtli für diese Auswahl.'
            : `${total} Ämtli in ${groups.length} Bereichen · ${dueTotal} heute fällig`}
        </Hint>
        <Chips scroll options={personOptions} value={person} onChange={setPerson} />
        <ListGroup>
          <ListRow
            icon="users"
            title="Woche verteilen"
            hint="Ämtli durchwischen: Ich mach's, Du, Später"
            onPress={() => router.push('/plan-week')}
          />
        </ListGroup>
        <Chips
          options={[
            { key: 'rooms', label: 'Räume' },
            { key: 'areas', label: 'Bereiche' },
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'rooms' ? (
          <RoomGrid rooms={rooms} />
        ) : wide ? (
          <View style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: Spacing.three }}>{left}</View>
            <View style={{ flex: 1, gap: Spacing.three }}>{right}</View>
          </View>
        ) : (
          <View style={{ gap: Spacing.three }}>{cards}</View>
        )}
        <ListGroup title="Ämtli verwalten">
          <ListRow icon="plus" title="Neues Ämtli" hint="Nur Name und Person, den Rest später" onPress={() => router.push('/task/edit')} />
          <ListRow
            icon="grid"
            title="Aus Vorlagen auswählen"
            hint="Typische Ämtli nach Bereichen, mit einem Tipp übernehmen"
            onPress={() => router.push('/setup')}
          />
        </ListGroup>
      </TabScreen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? 'Rückgängig' : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  inCard: { borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: -Spacing.three },
});
