import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import HeuteWidget from '@/widgets/heute';
import { widgetProps } from '@/lib/widget-data';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { GroupHeader, ProgressRing, SectionTitle } from '@/components/controls';
import { Icon } from '@/components/icons';
import { TodayDepositCard } from '@/components/kasse-bits';
import { SundayCard, TeamCard } from '@/components/team-bits';
import { ProposalCard, useOpenProposal } from '@/components/share-bits';
import { ThanksWall, useThanks } from '@/components/thanks-bits';
import { SurveyCard } from '@/components/survey-card';
import { TaskToast } from '@/components/task-toast';
import { LevelLine, useLevels } from '@/components/level-bits';
import { TaskRow, formerName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, Hint, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import type { Completion, ShoppingItem, Task } from '@/lib/supabase';
import { supabase, TASK_COLUMNS } from '@/lib/supabase';
import { addDays, dueLabel, isoDate, rescueDays } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** U3: höchstens so viele Ämtli stehen offen da, der Rest liegt unter "Diese Woche". */
const MAX_NOW = 5;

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

/** Dringendes zuerst: überfällig vor heute, ältestes zuerst, kleine Ämtli vor grossen. */
function byUrgency(a: Task, b: Task) {
  const d = (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999');
  if (d !== 0) return d;
  return EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort];
}

export default function Today() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const { proposal, reload: reloadProposal } = useOpenProposal();
  const now = new Date();
  const today = isoDate(now);
  const weekEnd = addDays(today, 6);
  const [weekOpen, setWeekOpen] = useState(false);

  const tasks = useLive<Task>(
    'tasks',
    TASK_COLUMNS,
    (q) => q.is('archived_at', null).is('done_at', null).lte('due_on', weekEnd).order('due_on'),
    [weekEnd],
    { cache: `heute:${weekEnd}` },
  );
  const offered = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.is('archived_at', null).not('swap_offered_by', 'is', null));
  const shopping = useLive<ShoppingItem>('shopping_items', 'id, title, checked_at', (q) => q.is('checked_at', null).is('list_id', null));
  // H7: Widget "Heute" auf dem Startbildschirm aktuell halten (iOS/Android, auf dem Web ohne Wirkung)
  const widgetKey = JSON.stringify(widgetProps(tasks.rows, members, me?.id ?? null, today));
  useEffect(() => {
    if (!tasks.loading) HeuteWidget.updateSnapshot(JSON.parse(widgetKey));
  }, [widgetKey, tasks.loading]);
  const kidClaims = useLive<{ id: string }>('kid_claims', 'id', (q) => q.is('confirmed_at', null).is('rejected_at', null));
  const recent = useLive<Completion>('completions', 'id, task_id, member_id, points, completed_at', (q) =>
    q.order('completed_at', { ascending: false }).limit(20),
  );
  const thanks = useThanks();
  const recentTasks = useLive<Task>(
    'tasks',
    'id, title',
    (q) =>
      q.in(
        'id',
        recent.rows.map((c) => c.task_id),
      ),
    [recent.rows],
  );

  const levels = useLevels();
  const actions = useComplete(() => {
    tasks.reload();
    recent.reload();
    levels.reload();
  });
  const { complete, remove } = actions;

  const meId = me?.id;
  const groups = (() => {
    const kids = new Set(members.filter((m) => !m.user_id).map((m) => m.id));
    const dueNow = tasks.rows.filter((t) => t.due_on && t.due_on <= today);
    // L2: "Beide/Alle" erscheint bei allen, wer abhakt, bekommt die Gutschrift
    const mineAll = tasks.rows.filter((t) => t.assignee_id === meId || (t.assignment === 'all' && !t.assignee_id)).sort(byUrgency);
    const mineNow = mineAll.filter((t) => t.due_on && t.due_on <= today);
    return {
      now: mineNow.slice(0, MAX_NOW),
      // Rest von heute plus was in den nächsten 6 Tagen kommt
      week: [...mineNow.slice(MAX_NOW), ...mineAll.filter((t) => t.due_on && t.due_on > today)],
      mineNowCount: mineNow.length,
      kids: dueNow.filter((t) => t.assignee_id && kids.has(t.assignee_id)),
      open: dueNow.filter((t) => !t.assignee_id && t.assignment !== 'all'),
      others: dueNow.filter((t) => t.assignee_id && t.assignee_id !== meId && !kids.has(t.assignee_id)),
    };
  })();

  // Fortschritt heute: was ich heute erledigt habe gegenüber dem, was heute noch offen ist
  const doneToday = recent.rows.filter((c) => c.member_id === me?.id && isoDate(new Date(c.completed_at)) === today).length;
  const totalToday = doneToday + groups.mineNowCount;
  const allDone = !tasks.loading && groups.mineNowCount === 0;

  // S4: freundlicher Vorschlag statt roter Rangliste
  const stuck = groups.now.find((t) => rescueDays(t.due_on, today) > 0);
  const swaps = offered.rows.filter((t) => t.swap_offered_by !== me?.id);
  const titleOf = (id: string) => recentTasks.rows.find((t) => t.id === id)?.title ?? tr('Ämtli');
  const nextUp = groups.week[0];

  // T3: Herz bei "Zuletzt erledigt" = Danke für Abgehaktes (Bonus); nochmals tippen nimmt es zurück
  async function sayThanks(c: Completion) {
    if (!me || !household) return;
    const mine = thanks.rows.find((t) => t.completion_id === c.id && t.member_id === me.id && !t.rejected_at);
    if (mine) await supabase.rpc('undo_thanks', { p_thanks_id: mine.id });
    else
      await supabase.rpc('send_thanks', { p_household_id: household.id, p_to_member_id: c.member_id, p_completion_id: c.id });
    thanks.reload();
    levels.reload();
  }

  const emptyHousehold = !tasks.loading && tasks.rows.length === 0 && recent.rows.length === 0;

  const main = (
    <View style={{ gap: Spacing.three }}>
      {/* Fortschritt des Tages */}
      <Card style={styles.hero}>
        <ProgressRing value={totalToday ? doneToday / totalToday : allDone ? 1 : 0} size={72} stroke={9}>
          <ThemedText style={{ fontWeight: 800 }}>{`${doneToday}/${totalToday}`}</ThemedText>
        </ProgressRing>
        <View style={{ flex: 1 }}>
          <ThemedText style={{ fontWeight: 800, fontSize: 18 }}>
            {allDone ? tr('Alles erledigt für heute') : tr('Noch {0} Ämtli für dich', groups.mineNowCount)}
          </ThemedText>
          <Hint>
            {allDone
              ? tr('Geniess den Rest des Tages.')
              : doneToday > 0
                ? tr('{0} schon geschafft. Weiter so!', doneToday)
                : tr('Kreis antippen oder nach rechts wischen zum Abhaken.')}
          </Hint>
        </View>
      </Card>
      <ListGroup>
        <ListRow
          icon="today"
          title={tr('Ich hab 10 Minuten')}
          hint={tr('Kleine Ämtli mit Timer')}
          onPress={() => router.push('/quick-round')}
        />
        {new Date().getDay() === 0 || new Date().getDay() === 6 ? (
          <ListRow
            icon="users"
            title={tr('Woche verteilen')}
            hint={tr("2 Minuten: Ich mach's, Du, Später")}
            onPress={() => router.push('/plan-week')}
          />
        ) : null}
        <ListRow
          icon="check"
          title={tr('Erledigt eintragen')}
          hint={tr('Etwas Ungeplantes gemacht? Zählt auch.')}
          onPress={() => router.push('/log-done')}
        />
        {kidClaims.rows.length > 0 ? (
          <ListRow
            icon="star"
            title={tr('{0} von Kindern gemeldet', kidClaims.rows.length)}
            hint={tr('Bestätigen gibt Sterne')}
            onPress={() => router.push('/kids/parents')}
          />
        ) : null}
      </ListGroup>

      {allDone && !emptyHousehold ? (
        <Celebration next={nextUp ? tr('Als Nächstes: {0}, {1}', nextUp.title, dueLabel(nextUp.due_on, today)) : null} />
      ) : null}

      {emptyHousehold ? (
        <Card>
          <ThemedText style={{ fontWeight: 700 }}>{tr('Noch keine Ämtli')}</ThemedText>
          <Hint>{tr('Wähle aus Vorlagen, was bei euch anfällt. Das dauert zwei Minuten.')}</Hint>
          <Button title={tr('Ämtli auswählen')} onPress={() => router.push('/setup')} />
        </Card>
      ) : null}

      {stuck ? (
        <Card style={{ backgroundColor: theme.warningSoft }}>
          <ThemedText style={{ fontWeight: 700 }}>
            {tr('«{0}» wartet seit {1} Tagen', stuck.title, rescueDays(stuck.due_on, today))}
          </ThemedText>
          <Hint>{tr('Verschieben, tauschen oder seltener machen? Alles ist okay.')}</Hint>
          <Button
            title={tr('Ansehen')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: stuck.id } })}
          />
        </Card>
      ) : null}

      {groups.now.length > 0 ? (
        <>
          <SectionTitle>{tr('Jetzt dran')}</SectionTitle>
          <ListGroup>
            {groups.now.map((t) => (
              <TaskRow key={t.id} task={t} members={members} onComplete={complete} onDelete={remove} showAssignee={!!t.stand_in_for} />
            ))}
          </ListGroup>
        </>
      ) : null}

      {groups.week.length > 0 ? (
        <Card style={{ paddingVertical: Spacing.one }}>
          <GroupHeader
            icon="📅"
            iconBg={theme.accentSoft}
            title={tr('Diese Woche')}
            count={`${groups.week.length} weitere Ämtli`}
            open={weekOpen}
            onToggle={() => setWeekOpen((o) => !o)}
          />
          {weekOpen
            ? groups.week.map((t) => (
                <View
                  key={t.id}
                  style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, marginHorizontal: -Spacing.three }}>
                  <TaskRow task={t} members={members} onComplete={complete} onDelete={remove} showAssignee={!!t.stand_in_for} />
                </View>
              ))
            : null}
        </Card>
      ) : null}
    </View>
  );

  const side = (
    <View style={{ gap: Spacing.three }}>
      {proposal && me && !proposal.approved_by.includes(me.id) ? <ProposalCard proposal={proposal} onDone={reloadProposal} /> : null}
      <SundayCard />
      <TeamCard />
      <TodayDepositCard />
      <SurveyCard />
      <ThanksWall thanks={thanks} onChanged={() => levels.reload()} />

      {groups.kids.length > 0 ? (
        <>
          <SectionTitle>{tr('Für die Kinder')}</SectionTitle>
          <ListGroup>
            {groups.kids.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                members={members}
                onComplete={(x) => complete(x, x.assignee_id ?? undefined)}
                onDelete={remove}
              />
            ))}
          </ListGroup>
        </>
      ) : null}

      {groups.open.length > 0 || swaps.length > 0 ? (
        <>
          <SectionTitle>{tr('Wer übernimmt?')}</SectionTitle>
          <ListGroup>
            {[...swaps, ...groups.open].slice(0, 3).map((t) => (
              <TaskRow key={t.id} task={t} members={members} onComplete={complete} onDelete={remove} />
            ))}
          </ListGroup>
          {groups.open.length + swaps.length > 3 ? (
            <Button
              title={tr('Alle {0} ansehen', groups.open.length + swaps.length)}
              variant="ghost"
              onPress={() => router.navigate('/tasks')}
            />
          ) : null}
        </>
      ) : null}

      <ListGroup>
        <ListRow
          icon="cart"
          title={
            shopping.rows.length === 0
              ? tr('Einkaufsliste ist leer')
              : tr('Einkaufen: {0} {1}', shopping.rows.length, shopping.rows.length === 1 ? tr('Sache') : tr('Sachen'))
          }
          hint={
            shopping.rows.length
              ? shopping.rows
                  .slice(0, 3)
                  .map((s) => s.title)
                  .join(', ') + (shopping.rows.length > 3 ? ' …' : '')
              : tr('Tippe zum Ergänzen')
          }
          onPress={() => router.navigate('/shopping')}
        />
        {groups.others.length > 0 ? (
          <ListRow
            icon="users"
            title={tr('Bei den anderen: {0} Ämtli heute', groups.others.length)}
            hint={tr('Alle Ämtli ansehen')}
            onPress={() => router.navigate('/tasks')}
          />
        ) : null}
      </ListGroup>

      {recent.rows.length > 0 ? (
        <>
          <SectionTitle>{tr('Zuletzt erledigt')}</SectionTitle>
          <ListGroup>
            {recent.rows.slice(0, 3).map((c) => {
              const count = thanks.rows.filter((t) => t.completion_id === c.id && !t.rejected_at).length;
              const mineThanks = thanks.rows.some((t) => t.completion_id === c.id && t.member_id === me?.id && !t.rejected_at);
              const own = c.member_id === me?.id;
              return (
                <View key={c.id} style={styles.recent}>
                  <View style={{ flex: 1 }}>
                    <ThemedText numberOfLines={1}>{titleOf(c.task_id)}</ThemedText>
                    <Hint>{formerName(members, c.member_id)}</Hint>
                  </View>
                  <Pressable
                    onPress={() => !own && sayThanks(c)}
                    disabled={own}
                    accessibilityRole="button"
                    accessibilityLabel={mineThanks ? tr('Danke zurücknehmen') : tr('Danke sagen')}
                    style={[
                      styles.thanks,
                      { backgroundColor: mineThanks ? theme.warningSoft : theme.backgroundSelected, opacity: own && count === 0 ? 0.4 : 1 },
                    ]}>
                    <ThemedText>{`${mineThanks ? '💛' : '🤍'}${count > 0 ? ` ${count}` : ''}`}</ThemedText>
                  </Pressable>
                </View>
              );
            })}
            <ListRow icon="list" title={tr('Ganzer Verlauf')} onPress={() => router.push('/history')} />
          </ListGroup>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <TabScreen
        title={`${greeting(now)}${me ? `, ${me.display_name}` : ''}`}
        subtitle={tr('{0}, {1}. {2}', DAYS[now.getDay()], now.getDate(), MONTHS[now.getMonth()])}>
        {me ? <LevelLine info={levels.of(me.id)} memberId={me.id} /> : null}
        <Columns>
          {main}
          {side}
        </Columns>
      </TabScreen>
      <TaskToast actions={actions} />
    </View>
  );
}

/** U3: kleine Feier statt leerer Seite. */
function Celebration({ next }: { next: string | null }) {
  const theme = useTheme();
  const [scale] = useState(() => new Animated.Value(0.4));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start();
  }, [scale]);
  return (
    <Card style={{ alignItems: 'center', paddingVertical: Spacing.four, backgroundColor: theme.accentSoft }}>
      <Animated.Text style={{ fontSize: 56, transform: [{ scale }] }} accessibilityElementsHidden>
        🎉
      </Animated.Text>
      <ThemedText style={{ fontWeight: 800, fontSize: 20, textAlign: 'center' }}>{tr('Super gemacht!')}</ThemedText>
      <Hint>{next ?? tr('Für diese Woche ist bei dir nichts mehr offen.')}</Hint>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: TouchTarget }}>
        <Icon name="star" size={18} color={theme.accent} />
        <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
          {tr('Danke im Namen des ganzen Haushalts')}
        </ThemedText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    minHeight: 60,
  },
  thanks: {
    minWidth: 56,
    minHeight: TouchTarget,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
});
