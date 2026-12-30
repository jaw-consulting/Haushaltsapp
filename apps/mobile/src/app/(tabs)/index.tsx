import { router } from 'expo-router';
import { Children, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { tr } from '@/i18n';

import HeuteWidget from '@/widgets/heute';
import { widgetProps } from '@/lib/widget-data';

import { AreaWheel, type WheelArea } from '@/components/area-wheel';
import { ProgressRing } from '@/components/controls';
import { ImportantSheet } from '@/components/important-sheet';
import { Icon, type IconName } from '@/components/icons';
import { useOpenProposal } from '@/components/share-bits';
import { ThanksLine, useThanks } from '@/components/thanks-bits';
import { TodayDepositCard } from '@/components/kasse-bits';
import { useMoneyNotices } from '@/components/money-bits';
import { Highlight } from '@/components/tutorial-bits';
import { TaskToast } from '@/components/task-toast';
import { LevelHome, useLevels } from '@/components/level-bits';
import { FamilyGoalHome, useTeam } from '@/components/team-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, TabScreen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { personKey, setCurrentPerson } from '@/lib/family-tablet';
import { MODULES, toggleModule } from '@/lib/modules';
import { byDue, DAYS } from '@/components/upcoming';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useFamily } from '@/hooks/use-family';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import type { Task } from '@/lib/supabase';
import { priorityOf } from '@/lib/priority';
import { supabase, TASK_COLUMNS } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { forPerson, inWeekList, sharedIds } from '@/lib/today';
import { fixedPerMonth } from '@/lib/kasse';
import { formatMoney } from '@/lib/projects';
import { formatDayShort } from '@/lib/format';
import { EVENT_COLUMNS, eventLine, eventsOn, type HouseEvent } from '@/lib/events';
import { hasFavor, favorsDoneForMe, openRequests, TODO_COLUMNS, todoCount, type Todo } from '@/lib/todos';
import { remindersSeen } from '@/lib/push';
import { wrapSeason, wrapYear } from '@/lib/wrapped';
import type { LevelInfo } from '@/lib/xp';
import { useHousehold } from '@/providers/household';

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

/** Richtung A (Jamal 2026-12-29): locker «Hey», auch für DE/AT verständlich; das Zeichen zeigt die Tageszeit. */
function greeting(d: Date, name?: string) {
  const h = d.getHours();
  const sign = h < 5 || h >= 21 ? '🌙' : h < 11 ? '☀️' : '👋'; // 🌇 sah auf dem iPhone wie ein Stadtfoto aus (Testkunden 29.12.)
  return `${name ? tr('Hey {0}!', name) : tr('Hey!')} ${sign}`;
}

/**
 * spec 20 (D10), Jamal 2026-12-22: Startseite schlicht. Ein Auswahlrad mit den Bereichen, in der Mitte das
 * Wichtigste von heute (Prio 1, antippen = Schnellübersicht zum Abhaken, spec 24); darunter nur, was gerade zählt (Danke, fällige Einzahlung). Abhaken im Bereich Ämtli.
 * Zahnrad oben rechts = Einstellungen (dort auch Mitglieder und Statistik). Single-Haushalt ohne Danke und in Du-Form (Nutzertest H5).
 */
export default function Start() {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  // Breite aus dem Layout (stimmt auch bei Zoom und schmalen Spalten), vorher grob aus dem Fenster
  const [noticesH, setNoticesH] = useState(0);
  const [boxWidth, setBoxWidth] = useState(0);
  // Auch an der Höhe messen: Rad, Level und Hinweis passen ohne Scrollen über den Plus-Knopf
  const { household, members, me } = useHousehold();
  const family = useFamily().active;
  const single = household?.household_type === 'single' || members.filter((m) => m.user_id).length < 2;
  const team = useTeam();
  const hasGoal = !single && !team.loading && !!team.goal?.reward;
  const has = (k: string) => !!household?.enabled_modules.includes(k as never);
  const { proposal } = useOpenProposal();
  // Nutzertest: ausgeschalteten Bereich direkt hier einschalten statt in die Einstellungen zu schicken
  const [offer, setOffer] = useState<'savings' | 'renovation' | null>(null);
  const now = new Date();
  const today = isoDate(now);
  const weekEnd = addDays(today, 6);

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
  const doneToday = useLive<{
    id: string;
    task_id: string;
    member_id: string | null;
    completed_at: string;
  }>(
    'completions',
    'id, task_id, member_id, completed_at',
    (q) => q.gte('completed_at', dayStart).order('completed_at', { ascending: false }),
    [dayStart],
  );
  const doneTaskIds = [...new Set(doneToday.rows.map((c) => c.task_id))];
  const doneTitles = useLive<Pick<Task, 'id' | 'title' | 'category' | 'repeat_unit' | 'repeat_every' | 'priority' | 'assignment' | 'rotation_ids'>>('tasks', 'id, title, category, repeat_unit, repeat_every, priority, assignment, rotation_ids', (q) => q.in('id', doneTaskIds), [doneTaskIds.join()]);
  const kidClaims = useLive<{ id: string }>('kid_claims', 'id', (q) => q.is('confirmed_at', null).is('rejected_at', null));
  // Nutzertest R12 E46: gelöste Rätsel warten aufs Einlösen der Belohnung
  const riddlesSolved = useLive<{ reward_id: string }>('reward_riddles', 'reward_id');
  const kidTodo = kidClaims.rows.length + riddlesSolved.rows.length;
  // Zahlen für die Kacheln
  const shopping = useLive<{ id: string }>('shopping_items', 'id', (q) => q.is('checked_at', null));
  const recurring = useLive<{ amount: number; every_months: number; active: boolean }>(
    'recurring_expenses',
    'amount, every_months, active',
    (q) => q.eq('active', true),
  );
  const fixed = fixedPerMonth(recurring.rows);
  // Nutzertest R2 E16: wer gerade weg ist, sehen die anderen auf dem Start
  const absences = useLive<{ id: string; member_id: string; starts_on: string; ends_on: string }>(
    'absences',
    'id, member_id, starts_on, ends_on',
    (q) => q.gte('ends_on', isoDate(new Date())).lte('starts_on', addDays(isoDate(new Date()), 1)),
  );
  const projects = useLive<{ id: string; status: string }>('projects', 'id, status', (q) => q.is('archived_at', null));
  // spec 26: private To-dos und Gefallen (die Datenbank gibt nur eigene und an mich gerichtete heraus)
  const todos = useLive<Todo>('todos', TODO_COLUMNS, (q) => q.is('done_at', null));
  const todoOpen = todoCount(todos.rows, me?.id);
  const favors = openRequests(todos.rows, me?.id);
  // spec 29: eigene To-dos, die heute fällig oder überfällig sind
  const todayIsoTodo = isoDate(new Date());
  const dueTodos = todos.rows.filter((t) => t.member_id === me?.id && !!t.due_on && t.due_on <= todayIsoTodo && !hasFavor(t));
  // R13 E47: erledigte Gefallen der letzten zwei Tage, bis ich sie auf dem Start angetippt habe
  const [since] = useState(() => new Date(Date.now() - 2 * 86400000).toISOString());
  const todosDone = useLive<Todo>('todos', TODO_COLUMNS, (q) => q.not('done_by', 'is', null).gte('done_at', since), [since]);
  const [favorSeen, setFavorSeen] = useState<string | null>(() => readFavorSeen());
  const [goalHintSeen, setGoalHintSeen] = useState(() => readGoalHintSeen());
  const favorsDone = favorsDoneForMe(todosDone.rows, me?.id, favorSeen);
  // spec 28 W3: Termine von heute
  const todayIso = isoDate(new Date());
  const eventsToday = useLive<HouseEvent>('events', EVENT_COLUMNS, (q) => q.eq('starts_on', todayIso), [todayIso]);
  const todayEvents = eventsOn(eventsToday.rows, todayIso);
  const money = useMoneyNotices(); // spec 37
  const thanks = useThanks();
  const levels = useLevels();
  const actions = useComplete(() => {
    tasks.reload();
    levels.reload();
    doneToday.reload();
  });

  // H7: Widget "Heute" auf dem Startbildschirm aktuell halten (iOS/Android, auf dem Web ohne Wirkung)
  const widgetKey = JSON.stringify(widgetProps(tasks.rows, members, me?.id ?? null, today));
  useEffect(() => {
    if (!tasks.loading) HeuteWidget.updateSnapshot(JSON.parse(widgetKey));
  }, [widgetKey, tasks.loading]);

  const mine = (single || !me ? tasks.rows : tasks.rows.filter((t) => forPerson(t, me.id))).sort(byDue);
  const mineToday = mine.filter((t) => t.due_on && t.due_on <= today);
  const allWeek = tasks.rows.length;

  const emptyHousehold = !anyTask.loading && anyTask.rows.length === 0;
  // spec 24: die Radmitte zählt nur Prio 1, passend zur Schnellübersicht dahinter
  const important = mineToday.filter((t) => priorityOf(t) === 1);
  const importantNext = mine.filter((t) => inWeekList(t, today) && priorityOf(t) === 1);
  const importantIds = new Set(doneTitles.rows.filter((t) => priorityOf(t) === 1).map((t) => t.id));
  const importantDone = doneToday.rows.filter((c) => (single || c.member_id === me?.id) && importantIds.has(c.task_id)).length;
  const [sheet, setSheet] = useState(false);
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
  const kidIds = new Set(members.filter((m) => !m.user_id && !m.is_adult).map((m) => m.id));
  const kids = kidIds.size;

  const activeProjects = projects.rows.filter((p) => p.status !== 'done').length;
  const areas: WheelArea[] = [
    {
      key: 'tasks',
      icon: 'list', // Nutzertest R2: Liste statt Wassertropfen, klar «Ämtli»
      title: tr('Ämtli'),
      badge: allWeek > 0 ? String(allWeek) : undefined,
      caption: allWeek > 0 ? tr('offen diese Woche') : tr('Alles erledigt'),
      onPress: () => router.navigate('/tasks'),
    },
    {
      key: 'todo',
      icon: 'todo',
      title: tr('To-do'),
      badge: todoOpen > 0 ? String(todoOpen) : undefined,
      caption: todoOpen > 0 ? tr('offen, nur für dich') : tr('Deine private Liste'),
      onPress: () => router.navigate('/todo'),
    },
    {
      key: 'shopping',
      icon: 'cart',
      title: tr('Einkauf'),
      badge: shopping.rows.length > 0 ? String(shopping.rows.length) : undefined,
      caption: shopping.rows.length > 0 ? tr('auf der Liste') : tr('Liste ist leer'),
      onPress: () => router.navigate('/shopping'),
    },
    {
      key: 'savings',
      icon: 'piggy',
      title: tr('Finanzen'),
      // Fixkosten pro Monat (spec 18): die Zahl, die man im Haushalt am ehesten wissen will
      caption: !has('savings')
        ? tr('Antippen zum Einschalten')
        : fixed > 0
          ? tr('Fixkosten {0} pro Monat', formatMoney(Math.round(fixed)))
          : tr('Kasse und Sparziele'),
      onPress: () => (has('savings') ? router.navigate('/savings') : setOffer('savings')),
      ghost: !has('savings'),
    },
    {
      key: 'projects',
      icon: 'hammer',
      title: tr('Projekte'),
      badge: has('renovation') && activeProjects > 0 ? String(activeProjects) : undefined,
      caption: !has('renovation') ? tr('Antippen zum Einschalten') : activeProjects > 0 ? tr('aktiv') : tr('Bauplaner für Haus und Garten'),
      onPress: () => (has('renovation') ? router.navigate('/projects') : setOffer('renovation')),
      ghost: !has('renovation'),
    },
    // Nachtest 2026-12-22: Familie mit Kindern im Profil sieht die Kachel schon, bevor das Kind erfasst ist
    ...(kids === 0 &&
    (single || household?.household_type === 'shared') &&
    !household?.profile?.kids?.length &&
    household?.household_type !== 'family'
      ? []
      : [
          {
            key: 'kids',
            icon: 'star',
            title: tr('Kinder'),
            badge: kidTodo > 0 ? String(kidTodo) : undefined,
            caption:
              kids === 0
                ? tr('Kind hinzufügen')
                : kidClaims.rows.length > 0
                  ? tr('zu bestätigen')
                  : riddlesSolved.rows.length > 0
                    ? tr('Belohnung einlösen')
                    : tr('Kinder-Modus'),
            onPress: () => router.push(kids === 0 ? '/add-person' : kidTodo > 0 ? '/kids/parents' : '/kids'),
          } as WheelArea,
        ]),
  ];

  const first = single ? undefined : others[0];
  // spec 35: hat jemand unser gemeinsames Ämtli erledigt, steht das mit Titel da, bis ich gedankt habe
  const sharedDone = single
    ? undefined
    : doneToday.rows
        .filter((c) => c.member_id && c.member_id !== me?.id && !thanks.rows.some((x) => x.completion_id === c.id && x.member_id === me?.id))
        .map((c) => ({ ...c, task: doneTitles.rows.find((t) => t.id === c.task_id), member: members.find((m) => m.id === c.member_id) }))
        .find((c) => c.member && c.task?.assignment === 'all' && !!me && sharedIds(c.task, members).includes(me.id));
  // Nutzertest R2 E2: bei «Der Reihe nach» sieht die Person, dass sie jetzt dran ist (auch wenn es erst später fällig ist)
  const meAway = absences.rows.some((a) => a.member_id === me?.id && a.starts_on <= today);
  const away = single
    ? []
    : absences.rows
        .filter((a) => a.member_id !== me?.id)
        .map((a) => ({
          ...a,
          member: members.find((m) => m.id === a.member_id && m.user_id),
          // Nutzertest R2 E16: konkret sagen, was jetzt bei mir ist
          mineNow: tasks.rows
            .filter((t) => t.stand_in_for === a.member_id && t.assignee_id === me?.id)
            .slice(0, 2)
            .map((t) => t.title),
        }))
        .filter((a) => a.member);
  const myTurn = single || !me ? undefined : mine.find((t) => t.assignment === 'rotate' && t.assignee_id === me.id && t.due_on && t.due_on <= addDays(today, 7));

  // Nutzertest R2: Rad nimmt nur, was nach Kopf, Hinweisen, Level-Karte und Plus übrig bleibt (auch iPhone SE 375×667)
  // Höhe der Hinweise wird gemessen (Danke-Zeile, Abwesenheit usw. sind unterschiedlich hoch). Unter 230 wird das Rad unleserlich: dann scrollt die Seite.
  // Wird es eng, fällt die Level-Karte weg (sie füllt nur leeren Platz, Jamal 2026-12-22); Level bleibt unter Einstellungen › Statistik.
  const roomWithLevel = height - 350 - noticesH;
  const showLevel = roomWithLevel >= 230;
  const wheelSize = Math.min(
    boxWidth || width - 2 * PageInset,
    360,
    // ohne Level-Karte: Rad endet über dem Plus (Nutzertest D12), notfalls bis 200 klein
    showLevel ? Math.min(height * 0.42, roomWithLevel) : Math.max(200, Math.min(height * 0.42, height - 255 - noticesH)),
  );

  return (
    <View style={{ flex: 1 }}>
      <TabScreen
        title={greeting(now, me?.display_name)}
        subtitle={tr('{0}, {1}. {2}', DAYS[now.getDay()], now.getDate(), MONTHS[now.getMonth()])}
        right={
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            {family ? <RoundButton icon="users" label={tr('Profil wechseln')} onPress={() => setCurrentPerson(null)} /> : null}
            {/* Testkunden 29.12. (Noah: «Das Level war das einzige Spiel»): ohne Level-Karte bleibt das Level oben sichtbar */}
            {me && !(showLevel && !hasGoal) ? <LevelBadge info={levels.of(me.id)} /> : null}
            <Highlight target="help" style={{ borderRadius: TouchTarget }}>
              <RoundButton
                icon="help"
                label={tr('Hilfe und Support')}
                onPress={() => router.push({ pathname: '/support', params: { from: '/' } })}
              />
            </Highlight>
            <RoundButton icon="settings" label={tr('Einstellungen')} onPress={() => router.push('/settings')} />
          </View>
        }
      >
        <View style={{ gap: 20 }}>

          {/* Nutzertest R2: Hinweise (Danke, Aufteilung, Einzahlung) über dem Rad, damit der Plus-Knopf sie nie verdeckt */}
          <View style={{ gap: 20 }} onLayout={(e) => setNoticesH(Math.round(e.nativeEvent.layout.height))}>
          {emptyHousehold ? (
            <Card>
              <ThemedText style={{ fontWeight: 700 }}>{tr('Noch keine Ämtli')}</ThemedText>
              <Hint>{household?.household_type === 'single' ? tr('Wähle aus Vorlagen, was bei dir anfällt. Das dauert zwei Minuten.') : tr('Wähle aus Vorlagen, was bei euch anfällt. Das dauert zwei Minuten.')}</Hint>
              <Button title={tr('Ämtli auswählen')} onPress={() => router.push('/setup')} />
            </Card>
          ) : null}
          {/* D23: alle Hinweise in einer Karte, Heutiges zuerst; Testkunden 30.12. («schon wieder voll»): höchstens 2 sichtbar */}
          <NoticeGroup max={2}>
            {dueTodos.length > 0 ? (
              <Notice
                emoji="📝"
                text={dueTodos.length === 1 ? tr('Heute fällig: {0}', dueTodos[0].title) : tr('{0} To-dos sind heute fällig', dueTodos.length)}
                onPress={() => router.navigate('/todo')}
              />
            ) : null}
            {money.map((n) => (
              <Notice
                key={n.key}
                emoji={n.emoji}
                text={n.text}
                onPress={() => (n.month ? router.push({ pathname: '/kasse/month', params: { month: n.month } }) : router.navigate({ pathname: '/savings', params: { tab: 'kasse' } }))}
              />
            ))}
            {todayEvents.length > 0 ? (
              <Notice
                emoji="🗓️"
                text={tr('Heute: {0}', todayEvents.map((e) => eventLine(e, (id) => members.find((m) => m.id === id)?.display_name)).join(' · '))}
                onPress={() => router.push('/kalender')}
              />
            ) : null}
            {myTurn ? (
              <Notice
                emoji="🔁"
                text={
                  myTurn.due_on! <= today
                    ? tr('Du bist dran: {0} (heute)', myTurn.title)
                    : tr('Du bist dran: {0} (bis {1})', myTurn.title, formatDayShort(myTurn.due_on!))
                }
                onPress={() => router.push({ pathname: '/task/[id]', params: { id: myTurn.id } })}
              />
            ) : null}
            {favors.length > 0 ? (
              <Notice
                emoji="🙏"
                text={
                  favors.length === 1
                    ? tr('{0} bittet dich um einen Gefallen: {1}', members.find((m) => m.id === favors[0].member_id)?.display_name ?? tr('Jemand'), favors[0].title)
                    : tr('{0} Bitten um einen Gefallen warten auf dich', favors.length)
                }
                onPress={() => router.navigate('/todo')}
              />
            ) : null}
            {away.map((a) => (
              <Notice
                key={a.id}
                emoji="✈️"
                text={
                  // Nutzertest R2 E23: alle Erwachsenen weg, dann übernimmt niemand
                  meAway && a.starts_on <= today
                    ? tr('Du und {0} seid weg. Die Ämtli warten, bis ihr zurück seid.', a.member!.display_name)
                    : a.starts_on > today
                    ? tr('{0} ist ab morgen bis {1} weg. Die Ämtli werden verteilt.', a.member!.display_name, formatDayShort(a.ends_on))
                    : a.mineNow.length > 0
                      ? tr('{0} ist bis {1} weg. Du übernimmst: {2}.', a.member!.display_name, formatDayShort(a.ends_on), a.mineNow.join(', '))
                      : tr('{0} ist bis {1} weg.', a.member!.display_name, formatDayShort(a.ends_on))
                }
                onPress={() => router.push('/absence')}
              />
            ))}
            {proposal && me && !proposal.approved_by.includes(me.id) ? (
              <Notice emoji="⚖️" text={tr('Neue Aufteilung vorgeschlagen: ansehen')} onPress={() => router.push('/shares')} />
            ) : null}
            {favorsDone.length > 0 ? (
              <Notice
                emoji="🎉"
                text={
                  favorsDone.length === 1
                    ? tr('{0} hat deinen Gefallen erledigt: {1}', members.find((m) => m.id === favorsDone[0].done_by)?.display_name ?? tr('Jemand'), favorsDone[0].title)
                    : tr('{0} Gefallen wurden für dich erledigt', favorsDone.length)
                }
                action={favorsDone.length === 1 ? tr('Danke') : undefined}
                onPress={() => {
                  const latest = favorsDone[0].done_at!;
                  writeFavorSeen(latest);
                  setFavorSeen(latest);
                  if (favorsDone.length === 1) {
                    router.push({ pathname: '/thanks', params: { to: favorsDone[0].done_by!, title: tr('Einen Gefallen'), todo: favorsDone[0].id } });
                  } else {
                    router.navigate('/todo');
                  }
                }}
              />
            ) : null}
            {/* D18: höchstens eine Danke-Karte; der eigene erledigte Gefallen geht vor */}
            {sharedDone && favorsDone.length === 0 ? (
              <Notice
                emoji="✅"
                text={tr('{0} hat «{1}» erledigt.', sharedDone.member!.display_name, sharedDone.task!.title)}
                action={tr('Danke')}
                onPress={() =>
                  router.push({ pathname: '/thanks', params: { to: sharedDone.member!.id, completion: sharedDone.id, title: sharedDone.task!.title } })
                }
              />
            ) : first && favorsDone.length === 0 ? (
              <Notice
                emoji="👏"
                text={
                  first.count === 1
                    ? tr('{0} hat heute schon 1 erledigt.', first.member!.display_name)
                    : tr('{0} hat heute schon {1} erledigt.', first.member!.display_name, first.count)
                }
                action={tr('Danke')}
                onPress={() =>
                  router.push({
                    pathname: '/thanks',
                    params: {
                      to: first.member!.id,
                      completion: first.latest,
                      title: doneTitles.rows.find((t) => t.id === first.task)?.title ?? '',
                    },
                  })
                }
              />
            ) : null}
            {/* spec 36: Erinnerungen sind das Herz der App, darum einmal deutlich anbieten */}
            {!emptyHousehold && !anyTask.loading && !family && !remindersSeen() ? (
              <Notice emoji="🔔" text={tr('Neu: Ich erinnere dich an Wichtiges, lieb oder frech. Wähle deinen Ton.')} onPress={() => router.push('/reminders')} />
            ) : null}
            {/* Testkunden 30.12.: das gemeinsame Ziel fand niemand. Hinweis, bis ein Ziel gewählt oder der Hinweis einmal angetippt ist */}
            {!emptyHousehold && !anyTask.loading && !single && !family && !team.loading && !team.goal?.reward && !goalHintSeen ? (
              <Notice
                emoji="🍕"
                text={tr('Worauf freut ihr euch diese Woche? Wählt ein gemeinsames Ziel.')}
                onPress={() => {
                  writeGoalHintSeen();
                  setGoalHintSeen(true);
                  router.push('/team');
                }}
              />
            ) : null}
            {/* Testkunden Runde 23: Sonntagsrückblick mit Foto der Woche (sonntags und montags) */}
            {!emptyHousehold && !anyTask.loading && !single && (now.getDay() === 0 || now.getDay() === 1) ? (
              <Notice emoji="📸" text={now.getDay() === 0 ? tr('Eure Woche im Rückblick, mit Foto der Woche') : tr('Eure letzte Woche im Rückblick')} onPress={() => router.push('/week')} />
            ) : null}
            {/* Testkunden Runde 23: Jahresrückblick zum Jahreswechsel */}
            {!emptyHousehold && !anyTask.loading && !single && wrapSeason(today) ? (
              <Notice emoji="🎉" text={tr('Euer Jahr {0} im Rückblick', wrapYear(today))} onPress={() => router.push('/jahr')} />
            ) : null}
          </NoticeGroup>
          {single ? null : <ThanksLine thanks={thanks} onChanged={() => levels.reload()} />}
          {/* Monatliche Einzahlung in die Haushaltskasse ist eine Aufgabe von heute: nur wenn fällig */}
          <TodayDepositCard />
          </View>
          <View onLayout={(e) => setBoxWidth(Math.floor(e.nativeEvent.layout.width))} style={{ alignItems: 'center' }}>
            <Highlight target="dashboard" style={{ borderRadius: wheelSize / 2 }}>
              <AreaWheel
                areas={areas}
                size={wheelSize}
                center={
                  <Pressable
                    onPress={() => setSheet(true)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      important.length > 0 ? tr('Das Wichtigste: {0} heute offen', important.length) : tr('Das Wichtigste: nichts offen')
                    }
                    style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.94 : 1 }] })}
                  >
                    <ProgressRing
                      value={important.length + importantDone ? importantDone / (important.length + importantDone) : 0}
                      size={wheelSize * 0.42 - 26}
                      stroke={6}
                      color={theme.accent}
                    >
                      <ThemedText style={[styles.centerValue, wheelSize < 260 && styles.centerValueSmall]}>{tasks.loading ? ' ' : important.length > 0 ? String(important.length) : '✓'}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={[{ textAlign: 'center' }, wheelSize < 260 && { fontSize: 12, lineHeight: 14 }]}>
                        {important.length > 0 ? tr('wichtig') : tr('alles im Griff')}
                      </ThemedText>
                    </ProgressRing>
                  </Pressable>
                }
              />
            </Highlight>
          </View>

          {/* Jamal 2026-12-22: unter dem Rad das eigene Level statt leerer Fläche */}
          {/* Richtung A 29.12.: mit gewählter Familien-Belohnung zeigt Start das gemeinsame Ziel statt des eigenen Levels */}
          {me && showLevel ? hasGoal ? <FamilyGoalHome team={team} /> : <LevelHome info={levels.of(me.id)} memberId={me.id} /> : null}
          {offer ? <EnableOffer module={offer} onClose={() => setOffer(null)} /> : null}
        </View>
      </TabScreen>
      {sheet ? null : <TaskToast actions={actions} />}
      <ImportantSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        onAll={() => {
          setSheet(false);
          router.navigate('/tasks');
        }}
        onOpen={(t) => {
          setSheet(false);
          router.push({ pathname: '/task/[id]', params: { id: t.id } });
        }}
        onComplete={(t) => actions.complete(t)}
        today={today}
        open={important}
        otherToday={mineToday.length - important.length}
        next={importantNext}
        done={importantDone}
        members={members}
        meId={me?.id}
        showWho={!single}
        actions={actions}
      />
    </View>
  );
}

/** Angebot, einen ausgeschalteten Bereich einzuschalten (für alle im Haushalt). */
function EnableOffer({ module, onClose }: { module: 'savings' | 'renovation'; onClose: () => void }) {
  const { household, refresh } = useHousehold();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = MODULES.find((m) => m.key === module)!;
  async function enable() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const next = toggleModule(household.enabled_modules, module);
    const { error } = await supabase.from('households').update({ enabled_modules: next }).eq('id', household.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    onClose();
    router.navigate(module === 'savings' ? '/savings' : '/projects');
  }
  return (
    <Card style={{ gap: Spacing.two }}>
      <ThemedText type="section">{tr('{0} einschalten?', meta.label)}</ThemedText>
      <Hint>{`${meta.description}. ${tr('Gilt für alle im Haushalt, jederzeit wieder ausschaltbar.')}`}</Hint>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title={tr('Abbrechen')} variant="secondary" onPress={onClose} />
        <Button title={tr('Einschalten')} onPress={enable} disabled={busy} />
      </View>
    </Card>
  );
}

function LevelBadge({ info }: { info: LevelInfo }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/stats')}
      accessibilityRole="button"
      accessibilityLabel={tr('Level {0}, {1}: noch {2} XP bis Level {3}', info.level, info.name, info.need - info.into, info.level + 1)}
      style={({ pressed }) => [styles.round, { width: undefined, paddingHorizontal: 14, flexDirection: 'row', gap: 4, backgroundColor: theme.joySoft, opacity: pressed ? 0.7 : 1 }]}
    >
      {/* Testkunden 30.12.: ⭐ hielten alle für einen Kinder-Stern, darum Medaille */}
      <ThemedText style={{ fontSize: 16, lineHeight: 20 }}>🏅</ThemedText>
      <ThemedText style={{ color: theme.text, fontWeight: 800, fontSize: 17, lineHeight: 22 }}>{info.level}</ThemedText>
    </Pressable>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.round,
        {
          backgroundColor: theme.backgroundSelected,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name={icon} size={22} color={theme.text} />
    </Pressable>
  );
}

/** Schmale Hinweiszeile statt Aktionskarte. */
const FAVOR_SEEN = 'todo:favor-done-seen';
function readFavorSeen(): string | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(personKey(FAVOR_SEEN)) ?? null;
  } catch {
    return null;
  }
}
function writeFavorSeen(v: string) {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(personKey(FAVOR_SEEN), v);
  } catch {
    // nicht speicherbar: Hinweis kommt beim nächsten Start wieder
  }
}

const GOAL_HINT = 'team:goal-hint-seen';
function readGoalHintSeen(): boolean {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(GOAL_HINT) === '1';
  } catch {
    return false;
  }
}
function writeGoalHintSeen() {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(GOAL_HINT, '1');
  } catch {
    // nicht speicherbar: Hinweis kommt wieder, bis ein Ziel gewählt ist
  }
}

/** D23: Hinweise als Zeilen einer einzigen Karte. Mehr als drei: der Rest hinter «N weitere». */
function NoticeGroup({ children, max }: { children: ReactNode; max: number }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  const MAX = max;
  const cut = items.length > MAX + 1 && !open;
  const shown = cut ? items.slice(0, MAX) : items;
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border };
  return (
    <View style={[styles.group, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      {shown.map((el, i) => (
        <View key={i} style={i > 0 ? line : undefined}>
          {el}
        </View>
      ))}
      {cut ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[styles.notice, line]}>
          <ThemedText style={{ flex: 1, color: theme.accent, fontWeight: 700 }}>{tr('{0} weitere', items.length - MAX)}</ThemedText>
          <Icon name="chevronDown" size={18} color={theme.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Notice({ emoji, text, action, onPress }: { emoji: string; text: string; action?: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.notice, { opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText>{emoji}</ThemedText>
      <ThemedText style={{ flex: 1 }} numberOfLines={3}>
        {text}
      </ThemedText>
      <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{action ? `${action} ›` : '›'}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: TouchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.control, overflow: 'hidden' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: TouchTarget,
  },
  centerValue: { fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8, textAlign: 'center' },
  // Nutzertest D13: kleines Rad (iPhone SE mit Hinweisen), Text berührte den Ring
  centerValueSmall: { fontSize: 26, lineHeight: 30 },
});
