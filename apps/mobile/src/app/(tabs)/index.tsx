import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import HeuteWidget from '@/widgets/heute';
import { widgetProps } from '@/lib/widget-data';

import { ProgressRing, Segment } from '@/components/controls';
import { Icon } from '@/components/icons';
import { useOpenProposal } from '@/components/share-bits';
import { ThanksLine, useThanks } from '@/components/thanks-bits';
import { TodayDepositCard } from '@/components/kasse-bits';
import { Highlight } from '@/components/tutorial-bits';
import { TaskToast } from '@/components/task-toast';
import { useLevels } from '@/components/level-bits';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, ListGroup, TabScreen } from '@/components/ui';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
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
 * spec 20 (D5): oben eine Hero-Karte mit Fortschritt und dem, was die anderen heute erledigt haben (Nutzertest H4),
 * darunter Segment Meine/Alle. Single-Haushalt ohne Segment, ohne Danke und in Du-Form (Nutzertest H5).
 */
export default function Today() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const single = household?.household_type === 'single' || members.filter((m) => m.user_id).length < 2;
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
  // H4: was heute erledigt wurde (für Fortschritt und "Marco hat 2 erledigt")
  const [dayStart] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  });
  const doneToday = useLive<{ id: string; task_id: string; member_id: string | null; completed_at: string }>(
    'completions',
    'id, task_id, member_id, completed_at',
    (q) => q.gte('completed_at', dayStart).order('completed_at', { ascending: false }),
    [dayStart],
  );
  const doneTaskIds = [...new Set(doneToday.rows.map((c) => c.task_id))];
  const doneTitles = useLive<{ id: string; title: string }>('tasks', 'id, title', (q) => q.in('id', doneTaskIds), [doneTaskIds.join()]);
  const kidClaims = useLive<{ id: string }>('kid_claims', 'id', (q) => q.is('confirmed_at', null).is('rejected_at', null));
  const thanks = useThanks();
  const levels = useLevels();
  const actions = useComplete(() => {
    tasks.reload();
    levels.reload();
    doneToday.reload();
  });
  const { complete, remove } = actions;

  // H7: Widget "Heute" auf dem Startbildschirm aktuell halten (iOS/Android, auf dem Web ohne Wirkung)
  const widgetKey = JSON.stringify(widgetProps(tasks.rows, members, me?.id ?? null, today));
  useEffect(() => {
    if (!tasks.loading) HeuteWidget.updateSnapshot(JSON.parse(widgetKey));
  }, [widgetKey, tasks.loading]);

  // React Compiler merkt sich das Ergebnis selbst
  const lists = (() => {
    const shown = who === 'me' && me && !single ? tasks.rows.filter((t) => forPerson(t, me.id)) : tasks.rows;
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
  const showWho = who === 'all' && !single;
  const mineDone = doneToday.rows.filter((c) => single || who === 'all' || c.member_id === me?.id).length;
  const progress = { done: mineDone, total: mineDone + lists.today.length };
  // Andere Erwachsene, die heute etwas erledigt haben (neueste zuerst)
  const others = (() => {
    const by = new Map<string, { count: number; latest: string; task: string }>();
    for (const c of doneToday.rows) {
      if (!c.member_id || c.member_id === me?.id) continue;
      const e = by.get(c.member_id);
      if (e) e.count += 1;
      else by.set(c.member_id, { count: 1, latest: c.id, task: c.task_id });
    }
    return [...by.entries()].map(([id, v]) => ({ member: members.find((m) => m.id === id), ...v })).filter((o) => o.member);
  })();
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
      showAssignee={showWho || (!single && (!t.assignee_id || !!t.stand_in_for))}
      showDue={false}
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
              style={[styles.help, { backgroundColor: theme.backgroundSelected }]}>
              <Icon name="help" size={22} color={theme.text} />
            </Pressable>
          </Highlight>
        }>
        <View style={{ gap: 14 }}>
          {!emptyHousehold && !tasks.loading ? (
            <Hero
              done={progress.done}
              total={progress.total}
              single={single}
              others={single ? [] : others.map((o) => ({ id: o.member!.id, name: o.member!.display_name, count: o.count, completion: o.latest, title: doneTitles.rows.find((t) => t.id === o.task)?.title ?? '' }))}
            />
          ) : null}
          {single ? null : (
            <Segment
              options={[
                { key: 'me', label: tr('Meine') },
                { key: 'all', label: tr('Alle') },
              ]}
              value={who}
              onChange={setWho}
            />
          )}

          {single ? null : <ThanksLine thanks={thanks} onChanged={() => levels.reload()} />}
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
                <SectionHead title={tr('Heute')} count={lists.today.length > 0 ? tr('{0} offen', lists.today.length) : undefined} />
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
          )}
        </View>
      </TabScreen>
      <TaskToast actions={actions} />
    </View>
  );
}

/** Abschnittskopf in Satzschreibung mit Zähler rechts (spec 20, D3). */
function SectionHead({ title, count }: { title: string; count?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: Spacing.one }}>
      <ThemedText type="section" accessibilityRole="header">
        {title}
      </ThemedText>
      {count ? (
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 15 }}>
          {count}
        </ThemedText>
      ) : null}
    </View>
  );
}

/**
 * Hero-Karte "Heute" (spec 20, D5): Fortschrittsring, wie viel noch offen ist, und wer sonst schon etwas gemacht hat,
 * mit direktem "Danke sagen" (Nutzertest H4).
 */
function Hero({
  done,
  total,
  single,
  others,
}: {
  done: number;
  total: number;
  single: boolean;
  others: { id: string; name: string; count: number; completion: string; title: string }[];
}) {
  const theme = useTheme();
  const open = total - done;
  const headline =
    total === 0
      ? tr('Heute ist nichts geplant')
      : open === 0
        ? tr('Alles erledigt für heute')
        : open === 1
          ? tr('Noch 1 Ämtli heute')
          : tr('Noch {0} Ämtli heute', open);
  const first = others[0];
  const line = first
    ? others.length === 1
      ? first.count === 1
        ? tr('{0} hat heute schon 1 erledigt.', first.name)
        : tr('{0} hat heute schon {1} erledigt.', first.name, first.count)
      : tr('{0} und {1} haben heute schon {2} erledigt.', first.name, others.length - 1 === 1 ? others[1].name : tr('{0} weitere', others.length - 1), others.reduce((n, o) => n + o.count, 0))
    : done > 0
      ? single
        ? tr('Stark, du bist dran geblieben.')
        : tr('Du hast heute schon {0} erledigt.', done)
      : single
        ? tr('Eins nach dem anderen.')
        : null;
  return (
    <View style={[styles.hero, { backgroundColor: theme.hero, borderColor: theme.heroBorder }]}>
      <ProgressRing value={total ? done / total : 0} size={72} stroke={8} color={theme.joy} track="rgba(255,255,255,0.2)">
        <ThemedText style={{ color: theme.onHero, fontWeight: 800, fontSize: 18 }}>{`${done}/${total}`}</ThemedText>
      </ProgressRing>
      <View style={{ flex: 1, gap: 4 }}>
        <ThemedText style={{ color: theme.onHero, fontWeight: 800, fontSize: 20, lineHeight: 24 }}>{headline}</ThemedText>
        {line ? (
          <ThemedText style={{ color: theme.onHeroSoft, fontSize: 15, lineHeight: 20 }}>{line}</ThemedText>
        ) : null}
        {first ? (
          <Pressable
            onPress={() => router.push({ pathname: '/thanks', params: { to: first.id, completion: first.completion, title: first.title } })}
            accessibilityRole="button"
            hitSlop={8}
            style={{ alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' }}>
            <ThemedText style={{ color: theme.onHero, fontWeight: 700, fontSize: 15 }}>{tr('Danke sagen ›')}</ThemedText>
          </Pressable>
        ) : null}
      </View>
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
    <Card style={{ alignItems: 'center', paddingVertical: Spacing.three, backgroundColor: theme.joySoft }}>
      <Animated.Text style={{ fontSize: 44, transform: [{ scale }] }} accessibilityElementsHidden>
        🎉
      </Animated.Text>
      <ThemedText type="section" style={{ textAlign: 'center' }}>{tr('Super gemacht!')}</ThemedText>
      <Hint>{tr('Für heute ist nichts mehr offen.')}</Hint>
    </Card>
  );
}

const styles = StyleSheet.create({
  help: { width: TouchTarget, height: TouchTarget, borderRadius: TouchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: Radius.hero, padding: 18, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    minHeight: TouchTarget,
  },
});
