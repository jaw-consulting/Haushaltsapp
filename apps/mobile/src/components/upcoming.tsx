import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';

import { Icon } from '@/components/icons';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Card, Hint, ListGroup } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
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

/** Heute, Rest der Woche und alles danach oder ohne Datum (spec 24: nichts geht verloren, «Später» ist zugeklappt). */
export function splitLater(rows: Task[], today: string) {
  const week = splitWeek(rows, today);
  const shown = new Set([...week.today, ...week.days.flatMap((d) => d.items)].map((t) => t.id));
  // Nutzertest R12 E45: Tägliches, heute schon erledigt (fällig morgen), kommt morgen wieder unter «Heute».
  // Nicht unter «Später» zeigen, sonst steht es an einer anderen Stelle als die übrigen Ämtli von morgen.
  const tomorrow = addDays(today, 1);
  const dailyTomorrow = (t: Task) => t.repeat_unit === 'day' && t.repeat_every === 1 && t.due_on === tomorrow;
  return { ...week, later: [...rows].sort(byDue).filter((t) => !shown.has(t.id) && !dailyTomorrow(t)) };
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
 * Ämtli einer Priorität (spec 24): Heute und Diese Woche nach Tag (spec 17 V1), der Rest zugeklappt unter «Später».
 */
export function UpcomingList({
  rows,
  allDone,
  today,
  members,
  showWho,
  onComplete,
  onDelete,
  onEdit,
  afterToday,
}: {
  rows: Task[];
  /** spec 35: «Heute erledigt» gleich unter den offenen von heute */
  afterToday?: ReactNode;
  /** In keiner Priorität ist heute noch etwas offen: feiern statt nur «nichts offen» */
  allDone: boolean;
  today: string;
  members: Member[];
  showWho: (t: Task) => boolean;
  onComplete: (t: Task) => void | Promise<void>;
  onDelete: (t: Task, mode: 'all' | 'once') => void | Promise<void>;
  onEdit: (t: Task) => void;
}) {
  const theme = useTheme();
  const [laterOpen, setLaterOpen] = useState(false);
  const lists = splitLater(rows, today);
  const dayLabel = (d: string) => (d === addDays(today, 1) ? tr('Morgen') : DAYS[new Date(`${d}T12:00:00`).getDay()]);
  const row = (t: Task, showDue = false) => (
    <TaskRow
      key={t.id}
      task={t}
      members={members}
      onComplete={onComplete}
      onDelete={onDelete}
      onEdit={onEdit}
      showAssignee={showWho(t)}
      showDue={showDue}
    />
  );
  return (
    <>
      <SectionHead title={tr('Heute')} count={lists.today.length > 0 ? tr('{0} offen', lists.today.length) : undefined} />
      {lists.today.length > 0 ? (
        <ListGroup>{lists.today.map((t) => row(t))}</ListGroup>
      ) : allDone ? (
        <Celebration />
      ) : (
        <Hint>{tr('Hier ist heute nichts offen.')}</Hint>
      )}
      {afterToday}
      <SectionHead title={tr('Diese Woche')} />
      {lists.days.length === 0 ? (
        <Hint>{tr('Für den Rest der Woche ist nichts geplant.')}</Hint>
      ) : (
        lists.days.map((g) => (
          <View key={g.day} style={{ gap: Spacing.one }}>
            <ThemedText type="small" themeColor="textSecondary" style={{ fontWeight: 700 }}>
              {dayLabel(g.day)}
            </ThemedText>
            <ListGroup>{g.items.map((t) => row(t))}</ListGroup>
          </View>
        ))
      )}
      {lists.later.length > 0 ? (
        <>
          <Pressable
            onPress={() => setLaterOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: laterOpen }}
            aria-expanded={laterOpen}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: TouchTarget }}
          >
            <ThemedText type="section" style={{ flex: 1 }}>
              {tr('Später ({0})', lists.later.length)}
            </ThemedText>
            <View style={{ transform: [{ rotate: laterOpen ? '180deg' : '0deg' }] }}>
              <Icon name="chevronDown" size={20} color={theme.textSecondary} />
            </View>
          </Pressable>
          {laterOpen ? <ListGroup>{lists.later.map((t) => row(t, true))}</ListGroup> : null}
        </>
      ) : null}
    </>
  );
}
