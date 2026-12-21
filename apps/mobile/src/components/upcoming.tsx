import { useEffect, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';

import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Card, Hint, ListGroup } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import type { Member, Task } from '@/lib/supabase';
import { addDays } from '@/lib/tasks';
import { inWeekList } from '@/lib/today';

export const DAYS = [tr('Sonntag'), tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag')];

const EFFORT_ORDER = { s: 0, m: 1, l: 2 } as const;
/** Überfälliges zuerst, dann nach Tag, kleine Ämtli vor grossen. */
export function byDue(a: Task, b: Task) {
  const d = (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999');
  return d !== 0 ? d : EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort];
}

/** Heute (inkl. Überfälliges) und der Rest der Woche, nach Tag gruppiert. */
export function splitWeek(rows: Task[], today: string) {
  const sorted = [...rows].sort(byDue);
  const todayList = sorted.filter((t) => t.due_on && t.due_on <= today);
  const weekEnd = addDays(today, 6);
  const days: { day: string; items: Task[] }[] = [];
  for (const t of sorted) {
    if (!inWeekList(t, today) || t.due_on! > weekEnd) continue;
    const last = days[days.length - 1];
    if (last && last.day === t.due_on) last.items.push(t);
    else days.push({ day: t.due_on!, items: [t] });
  }
  return { today: todayList, days };
}

/** Abschnittskopf in Satzschreibung, rechts ein Zähler oder ein Link (spec 20, D3). */
export function SectionHead({ title, count, action }: { title: string; count?: string; action?: { label: string; onPress: () => void } }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        marginTop: Spacing.one,
      }}
    >
      <ThemedText type="section" accessibilityRole="header">
        {title}
      </ThemedText>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="link" hitSlop={10}>
          <ThemedText style={{ color: theme.accent, fontWeight: 700, fontSize: 15 }}>{action.label}</ThemedText>
        </Pressable>
      ) : count ? (
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 15 }}>
          {count}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Kleine Feier statt leerer Liste. */
export function Celebration() {
  const theme = useTheme();
  const [scale] = useState(() => new Animated.Value(0.4));
  useEffect(() => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 4,
      tension: 80,
      useNativeDriver: true,
    }).start();
  }, [scale]);
  return (
    <Card
      style={{
        alignItems: 'center',
        paddingVertical: Spacing.three,
        backgroundColor: theme.joySoft,
      }}
    >
      <Animated.Text style={{ fontSize: 44, transform: [{ scale }] }} accessibilityElementsHidden>
        🎉
      </Animated.Text>
      <ThemedText type="section" style={{ textAlign: 'center' }}>
        {tr('Super gemacht!')}
      </ThemedText>
      <Hint>{tr('Für heute ist nichts mehr offen.')}</Hint>
    </Card>
  );
}

/**
 * Ämtli › «Anstehend»: Heute und Diese Woche (spec 17 V1), seit D10 im Bereich Ämtli statt auf dem Dashboard.
 */
export function UpcomingList({
  rows,
  today,
  members,
  showWho,
  onComplete,
  onDelete,
  onEdit,
}: {
  rows: Task[];
  today: string;
  members: Member[];
  showWho: (t: Task) => boolean;
  onComplete: (t: Task) => void | Promise<void>;
  onDelete: (t: Task, mode: 'all' | 'once') => void | Promise<void>;
  onEdit: (t: Task) => void;
}) {
  const lists = splitWeek(rows, today);
  const dayLabel = (d: string) => (d === addDays(today, 1) ? tr('Morgen') : DAYS[new Date(`${d}T12:00:00`).getDay()]);
  const row = (t: Task) => (
    <TaskRow
      key={t.id}
      task={t}
      members={members}
      onComplete={onComplete}
      onDelete={onDelete}
      onEdit={onEdit}
      showAssignee={showWho(t)}
      showDue={false}
    />
  );
  return (
    <>
      <SectionHead title={tr('Heute')} count={lists.today.length > 0 ? tr('{0} offen', lists.today.length) : undefined} />
      {lists.today.length === 0 ? <Celebration /> : <ListGroup>{lists.today.map(row)}</ListGroup>}
      <SectionHead title={tr('Diese Woche')} />
      {lists.days.length === 0 ? (
        <Hint>{tr('Für den Rest der Woche ist nichts geplant.')}</Hint>
      ) : (
        lists.days.map((g) => (
          <View key={g.day} style={{ gap: Spacing.one }}>
            <ThemedText type="small" themeColor="textSecondary" style={{ fontWeight: 700 }}>
              {dayLabel(g.day)}
            </ThemedText>
            <ListGroup>{g.items.map(row)}</ListGroup>
          </View>
        ))
      )}
    </>
  );
}
