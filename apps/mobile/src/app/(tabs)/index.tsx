import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import HeuteWidget from '@/widgets/heute';
import { widgetProps } from '@/lib/widget-data';

import { Chips, SectionTitle } from '@/components/controls';
import { useOpenProposal } from '@/components/share-bits';
import { ThanksLine, useThanks } from '@/components/thanks-bits';
import { TodayDepositCard } from '@/components/kasse-bits';
import { Highlight } from '@/components/tutorial-bits';
import { TaskToast } from '@/components/task-toast';
import { useLevels } from '@/components/level-bits';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, ListGroup, TabScreen } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import type { Task } from '@/lib/supabase';
import { TASK_COLUMNS } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { forPerson, inWeekList } from '@/lib/today';
import { useHousehold } from '@/providers/household';

const DAYS = [tr('Sonntag'), tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag')];
const MONTHS = [
  tr('Januar'),
  tr('Februar'),
  tr('März'),
  tr('April'),
  tr('Mai'),
  tr('Juni'),
  tr('Juli'),
  tr('August'),
  tr('September'),
  tr('Oktober'),
  tr('November'),
  tr('Dezember'),
];

function greeting(d: Date) {
  const h = d.getHours();
  return h < 11 ? tr('Guten Morgen') : h < 17 ? tr('Hallo') : tr('Guten Abend');
}

const EFFORT_ORDER = { s: 0, m: 1, l: 2 } as const;
/** Überfälliges zuerst, dann nach Tag, kleine Ämtli vor grossen. */
function byDue(a: Task, b: Task) {
  const d = (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999');
  return d !== 0 ? d : EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort];
}

/**
 * spec 17 V1: Dashboard mit nur zwei Listen, Heute und Diese Woche (immer offen, nach Tag).
 * Umschalter Ich/Alle. Darüber höchstens schmale Hinweise (neues Danke, Kinder-Meldungen, Aufteilung bestätigen).
 */
export default function Today() {
  const theme = useTheme();
  const { members, me } = useHousehold();
  const { proposal } = useOpenProposal();
  const now = new Date();
  const today = isoDate(now);
  const weekEnd = addDays(today, 6);
  const [who, setWho] = useState<'me' | 'all'>('me');

  const tasks = useLive<Task>(
    'tasks',
    TASK_COLUMNS,
    (q) => q.is('archived_at', null).is('done_at', null).lte('due_on', weekEnd).order('due_on'),
    [weekEnd],
    { cache: `heute:${weekEnd}` },
  );
  const anyTask = useLive<{ id: string }>('tasks', 'id', (q) => q.is('archived_at', null).limit(1));
  const kidClaims = useLive<{ id: string }>('kid_claims', 'id', (q) => q.is('confirmed_at', null).is('rejected_at', null));
  const thanks = useThanks();
  const levels = useLevels();
  const actions = useComplete(() => {
    tasks.reload();
    levels.reload();
  });
  const { complete, remove } = actions;

  // H7: Widget "Heute" auf dem Startbildschirm aktuell halten (iOS/Android, auf dem Web ohne Wirkung)
  const widgetKey = JSON.stringify(widgetProps(tasks.rows, members, me?.id ?? null, today));
  useEffect(() => {
    if (!tasks.loading) HeuteWidget.updateSnapshot(JSON.parse(widgetKey));
  }, [widgetKey, tasks.loading]);

  // React Compiler merkt sich das Ergebnis selbst
  const lists = (() => {
    const shown = who === 'me' && me ? tasks.rows.filter((t) => forPerson(t, me.id)) : tasks.rows;
    const sorted = [...shown].sort(byDue);
    const todayList = sorted.filter((t) => t.due_on && t.due_on <= today);
    const week = sorted.filter((t) => inWeekList(t, today));
    const days: { day: string; items: Task[] }[] = [];
    for (const t of week) {
      const last = days[days.length - 1];
      if (last && last.day === t.due_on) last.items.push(t);
      else days.push({ day: t.due_on!, items: [t] });
    }
    return { today: todayList, days };
  })();

  const emptyHousehold = !anyTask.loading && anyTask.rows.length === 0;
  const allDone = !tasks.loading && lists.today.length === 0;
  const showWho = who === 'all';
  const kidIds = new Set(members.filter((m) => !m.user_id).map((m) => m.id));
  const dayLabel = (d: string) => (d === addDays(today, 1) ? tr('Morgen') : DAYS[new Date(`${d}T12:00:00`).getDay()]);
  // Ämtli eines Kindes zählen für das Kind (die Eltern haken es nur ab)
  const doneFor = (t: Task) => complete(t, t.assignee_id && kidIds.has(t.assignee_id) ? t.assignee_id : undefined);

  const row = (t: Task) => (
    <TaskRow
      key={t.id}
      task={t}
      members={members}
      onComplete={doneFor}
      onDelete={remove}
      showAssignee={showWho || !t.assignee_id || !!t.stand_in_for}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <TabScreen
        title={`${greeting(now)}${me ? `, ${me.display_name}` : ''}`}
        subtitle={tr('{0}, {1}. {2}', DAYS[now.getDay()], now.getDate(), MONTHS[now.getMonth()])}
        right={
          <Highlight target="help" style={{ borderRadius: TouchTarget }}>
            <Pressable
              onPress={() => router.push({ pathname: '/support', params: { from: '/' } })}
              accessibilityRole="button"
              accessibilityLabel={tr('Hilfe und Support')}
              style={[styles.help, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={{ fontWeight: 800, fontSize: 18, color: theme.accent }}>?</ThemedText>
            </Pressable>
          </Highlight>
        }>
        <View style={{ gap: Spacing.three }}>
          <Chips
            options={[
              { key: 'me', label: tr('Ich') },
              { key: 'all', label: tr('Alle') },
            ]}
            value={who}
            onChange={(k) => setWho(k as 'me' | 'all')}
          />

          <ThanksLine thanks={thanks} onChanged={() => levels.reload()} />
          {kidClaims.rows.length > 0 ? (
            <Notice
              emoji="⭐"
              text={tr('{0} von Kindern gemeldet: bestätigen', kidClaims.rows.length)}
              onPress={() => router.push('/kids/parents')}
            />
          ) : null}
          {proposal && me && !proposal.approved_by.includes(me.id) ? (
            <Notice emoji="⚖️" text={tr('Neue Aufteilung vorgeschlagen: ansehen')} onPress={() => router.push('/shares')} />
          ) : null}

          {/* Monatliche Einzahlung in die Haushaltskasse ist eine Aufgabe von heute: nur wenn fällig */}
          <TodayDepositCard />

          {emptyHousehold ? (
            <Card>
              <ThemedText style={{ fontWeight: 700 }}>{tr('Noch keine Ämtli')}</ThemedText>
              <Hint>{tr('Wähle aus Vorlagen, was bei euch anfällt. Das dauert zwei Minuten.')}</Hint>
              <Button title={tr('Ämtli auswählen')} onPress={() => router.push('/setup')} />
            </Card>
          ) : (
            <>
              <Highlight target="dashboard" style={{ gap: Spacing.two }}>
                <SectionTitle>{tr('Heute')}</SectionTitle>
                {allDone ? (
                  <Celebration />
                ) : (
                  <ListGroup>
                    {lists.today.map((t, i) =>
                      i === 0 ? (
                        <Highlight key={t.id} target="row">
                          {row(t)}
                        </Highlight>
                      ) : (
                        row(t)
                      ),
                    )}
                  </ListGroup>
                )}
              </Highlight>

              <SectionTitle>{tr('Diese Woche')}</SectionTitle>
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
          )}
        </View>
      </TabScreen>
      <TaskToast actions={actions} />
    </View>
  );
}

/** Schmale Hinweiszeile statt Aktionskarte. */
function Notice({ emoji, text, onPress }: { emoji: string; text: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.notice, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ThemedText>{emoji}</ThemedText>
      <ThemedText style={{ flex: 1 }} numberOfLines={2}>
        {text}
      </ThemedText>
      <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>›</ThemedText>
    </Pressable>
  );
}

/** Kleine Feier statt leerer Liste. */
function Celebration() {
  const theme = useTheme();
  const [scale] = useState(() => new Animated.Value(0.4));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start();
  }, [scale]);
  return (
    <Card style={{ alignItems: 'center', paddingVertical: Spacing.three, backgroundColor: theme.accentSoft }}>
      <Animated.Text style={{ fontSize: 44, transform: [{ scale }] }} accessibilityElementsHidden>
        🎉
      </Animated.Text>
      <ThemedText style={{ fontWeight: 800, fontSize: 18, textAlign: 'center' }}>{tr('Super gemacht!')}</ThemedText>
      <Hint>{tr('Für heute ist nichts mehr offen.')}</Hint>
    </Card>
  );
}

const styles = StyleSheet.create({
  help: { width: TouchTarget, height: TouchTarget, borderRadius: TouchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    minHeight: TouchTarget,
  },
});
