import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import HeuteWidget from '@/widgets/heute';
import { widgetProps } from '@/lib/widget-data';

import { ProgressRing } from '@/components/controls';
import { Icon, type IconName } from '@/components/icons';
import { useOpenProposal } from '@/components/share-bits';
import { ThanksLine, useThanks } from '@/components/thanks-bits';
import { TodayDepositCard } from '@/components/kasse-bits';
import { Highlight } from '@/components/tutorial-bits';
import { TaskToast } from '@/components/task-toast';
import { useLevels } from '@/components/level-bits';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, ListGroup, TabScreen, useWide } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { MODULES, toggleModule } from '@/lib/modules';
import { byDue, Celebration, DAYS, SectionHead } from '@/components/upcoming';
import { areaColor, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import type { Task } from '@/lib/supabase';
import { supabase, TASK_COLUMNS } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { forPerson } from '@/lib/today';
import { fixedPerMonth } from '@/lib/kasse';
import { formatMoney } from '@/lib/projects';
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

function greeting(d: Date) {
  const h = d.getHours();
  return h < 11 ? tr('Guten Morgen') : h < 17 ? tr('Hallo') : tr('Guten Abend');
}

/** So viele eigene Ämtli zeigt «Als Nächstes» höchstens; der Rest liegt im Bereich Ämtli. */
const NEXT_MAX = 3;

/**
 * spec 20 (D10): Dashboard «Start». Oben der Tag (Fortschritt, wer was gemacht hat), dann «Als Nächstes» mit den
 * nächsten eigenen Ämtli zum direkten Abhaken, darunter Kacheln für jeden Bereich mit der wichtigsten Zahl.
 * Zahnrad oben rechts = Einstellungen. Single-Haushalt ohne Danke und in Du-Form (Nutzertest H5).
 */
export default function Start() {
  const theme = useTheme();
  const wide = useWide();
  const { household, members, me } = useHousehold();
  const single = household?.household_type === 'single' || members.filter((m) => m.user_id).length < 2;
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
  const doneTitles = useLive<{ id: string; title: string }>('tasks', 'id, title', (q) => q.in('id', doneTaskIds), [doneTaskIds.join()]);
  const kidClaims = useLive<{ id: string }>('kid_claims', 'id', (q) => q.is('confirmed_at', null).is('rejected_at', null));
  // Zahlen für die Kacheln
  const shopping = useLive<{ id: string }>('shopping_items', 'id', (q) => q.is('checked_at', null));
  const recurring = useLive<{ amount: number; every_months: number; active: boolean }>('recurring_expenses', 'amount, every_months, active', (q) =>
    q.eq('active', true),
  );
  const fixed = fixedPerMonth(recurring.rows);
  const projects = useLive<{ id: string; status: string }>('projects', 'id, status', (q) => q.is('archived_at', null));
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

  const mine = (single || !me ? tasks.rows : tasks.rows.filter((t) => forPerson(t, me.id))).sort(byDue);
  const mineToday = mine.filter((t) => t.due_on && t.due_on <= today);
  const allWeek = tasks.rows.length;
  const nextUp = mine.find((t) => t.due_on && t.due_on > today);

  const emptyHousehold = !anyTask.loading && anyTask.rows.length === 0;
  const mineDone = doneToday.rows.filter((c) => single || c.member_id === me?.id).length;
  const progress = { done: mineDone, total: mineDone + mineToday.length };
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
  const kids = kidIds.size;
  // Ämtli eines Kindes zählen für das Kind (die Eltern haken es nur ab)
  const doneFor = (t: Task) => complete(t, t.assignee_id && kidIds.has(t.assignee_id) ? t.assignee_id : undefined);

  const row = (t: Task, showDue = false) => (
    <TaskRow
      key={t.id}
      task={t}
      members={members}
      onComplete={doneFor}
      onDelete={remove}
      showAssignee={!single && (!t.assignee_id || !!t.stand_in_for)}
      showDue={showDue}
    />
  );

  const activeProjects = projects.rows.filter((p) => p.status !== 'done').length;
  const tiles: TileProps[] = [
    {
      icon: 'catCleaning',
      tint: 'cleaning',
      title: tr('Ämtli'),
      value: allWeek > 0 ? String(allWeek) : undefined,
      caption: allWeek > 0 ? tr('offen diese Woche') : tr('Alles erledigt'),
      onPress: () => router.navigate('/tasks'),
    },
    {
      icon: 'cart',
      tint: 'shopping',
      title: tr('Einkauf'),
      value: shopping.rows.length > 0 ? String(shopping.rows.length) : undefined,
      caption: shopping.rows.length > 0 ? tr('auf der Liste') : tr('Liste ist leer'),
      onPress: () => router.navigate('/shopping'),
    },
    {
      icon: 'piggy',
      tint: 'kitchen',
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
    ...(has('car')
      ? [
          {
            icon: 'catCar',
            tint: 'vehicle',
            title: tr('Auto'),
            caption: tr('Kosten, Laden, Fahrten'),
            onPress: () => router.navigate('/savings?tab=auto'),
          } as TileProps,
        ]
      : []),
    {
      icon: 'hammer',
      tint: 'garden',
      title: tr('Projekte'),
      value: has('renovation') && activeProjects > 0 ? String(activeProjects) : undefined,
      caption: !has('renovation') ? tr('Antippen zum Einschalten') : activeProjects > 0 ? tr('aktiv') : tr('Bauplaner für Haus und Garten'),
      onPress: () => (has('renovation') ? router.navigate('/projects') : setOffer('renovation')),
      ghost: !has('renovation'),
    },
    // Nachtest 2026-12-22: Familie mit Kindern im Profil sieht die Kachel schon, bevor das Kind erfasst ist
    ...(kids === 0 && (single || household?.household_type === 'shared') && !(household?.profile?.kids?.length) && household?.household_type !== 'family'
      ? []
      : [
          {
            icon: 'star',
            tint: 'children',
            title: tr('Kinder'),
            value: kidClaims.rows.length > 0 ? String(kidClaims.rows.length) : undefined,
            caption: kids === 0 ? tr('Kind hinzufügen') : kidClaims.rows.length > 0 ? tr('zu bestätigen') : tr('Kinder-Modus'),
            onPress: () => router.push(kids === 0 ? '/add-person' : kidClaims.rows.length > 0 ? '/kids/parents' : '/kids'),
          } as TileProps,
        ]),
    {
      icon: 'chart',
      tint: 'laundry',
      title: tr('Statistik'),
      caption: tr('Wer macht wie viel'),
      onPress: () => router.push('/stats'),
    },
  ];

  return (
    <View style={{ flex: 1 }}>
      <TabScreen
        title={me ? `${greeting(now)}, ${me.display_name}` : greeting(now)}
        subtitle={tr('{0}, {1}. {2}', DAYS[now.getDay()], now.getDate(), MONTHS[now.getMonth()])}
        right={
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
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
        <View style={{ gap: 14 }}>
          {emptyHousehold ? (
            <Card>
              <ThemedText style={{ fontWeight: 700 }}>{tr('Noch keine Ämtli')}</ThemedText>
              <Hint>{tr('Wähle aus Vorlagen, was bei euch anfällt. Das dauert zwei Minuten.')}</Hint>
              <Button title={tr('Ämtli auswählen')} onPress={() => router.push('/setup')} />
            </Card>
          ) : tasks.loading ? null : (
            <Hero
              done={progress.done}
              total={progress.total}
              single={single}
              others={
                single
                  ? []
                  : others.map((o) => ({
                      id: o.member!.id,
                      name: o.member!.display_name,
                      count: o.count,
                      completion: o.latest,
                      title: doneTitles.rows.find((t) => t.id === o.task)?.title ?? '',
                    }))
              }
            />
          )}

          {single ? null : <ThanksLine thanks={thanks} onChanged={() => levels.reload()} />}
          {proposal && me && !proposal.approved_by.includes(me.id) ? (
            <Notice emoji="⚖️" text={tr('Neue Aufteilung vorgeschlagen: ansehen')} onPress={() => router.push('/shares')} />
          ) : null}
          {/* Monatliche Einzahlung in die Haushaltskasse ist eine Aufgabe von heute: nur wenn fällig */}
          <TodayDepositCard />

          <View style={styles.grid}>
            {tiles.map((t) => (
              <Tile key={t.title} {...t} wide={wide} />
            ))}
          </View>
          {offer ? <EnableOffer module={offer} onClose={() => setOffer(null)} /> : null}
          {emptyHousehold || tasks.loading ? null : (
            <Highlight target="dashboard" style={{ gap: Spacing.two }}>
              <SectionHead
                title={tr('Als Nächstes')}
                action={{
                  label: tr('Alle Ämtli ›'),
                  onPress: () => router.navigate('/tasks'),
                }}
              />
              {mineToday.length > 0 ? (
                <ListGroup>
                  {mineToday.slice(0, NEXT_MAX).map((t, i) =>
                    i === 0 ? (
                      <Highlight key={t.id} target="row">
                        {row(t)}
                      </Highlight>
                    ) : (
                      row(t)
                    ),
                  )}
                </ListGroup>
              ) : progress.done > 0 ? (
                <Celebration />
              ) : nextUp ? (
                <ListGroup>{row(nextUp, true)}</ListGroup>
              ) : (
                <Hint>{tr('Für diese Woche ist nichts geplant.')}</Hint>
              )}
              {mineToday.length > NEXT_MAX ? <Hint>{tr('Und {0} weitere heute.', mineToday.length - NEXT_MAX)}</Hint> : null}
            </Highlight>
          )}

          <Pressable
            onPress={() => router.push('/members')}
            accessibilityRole="button"
            style={[styles.members, { borderColor: theme.border }]}
          >
            <Icon name="users" size={20} color={theme.textSecondary} />
            <ThemedText style={{ flex: 1, fontWeight: 600 }}>{tr('Mitglieder')}</ThemedText>
            <ThemedText themeColor="textSecondary">{tr('{0} im Haushalt ›', members.length)}</ThemedText>
          </Pressable>
        </View>
      </TabScreen>
      <TaskToast actions={actions} />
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

type TileProps = {
  icon: IconName;
  tint: string;
  title: string;
  value?: string;
  caption: string;
  onPress: () => void;
  wide?: boolean;
  ghost?: boolean;
};

/** Bereichskachel (D10): Farbkachel und Zahl oben, Name und Erklärung unten. */
function Tile({ icon, tint, title, value, caption, onPress, wide, ghost }: TileProps) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const c = areaColor(tint, dark);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}: ${value} ${caption}` : `${title}: ${caption}`}
      style={({ pressed }) => [
        styles.tile,
        { flexBasis: wide ? '31%' : '46%' },
        ghost
          ? {
              borderStyle: 'dashed',
              borderColor: theme.border,
              backgroundColor: 'transparent',
            }
          : {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
            },
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <View style={styles.tileTop}>
        <View style={[styles.tileIcon, { backgroundColor: c.bg }]}>
          <Icon name={icon} size={24} color={c.fg} />
        </View>
        {value ? <ThemedText style={[styles.tileValue, { color: theme.text }]}>{value}</ThemedText> : null}
      </View>
      <View style={{ gap: 2 }}>
        <ThemedText style={{ fontWeight: 700, fontSize: 17, lineHeight: 22 }} numberOfLines={1}>
          {title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {caption}
        </ThemedText>
      </View>
    </Pressable>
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
  others: {
    id: string;
    name: string;
    count: number;
    completion: string;
    title: string;
  }[];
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
      : tr(
          '{0} und {1} haben heute schon {2} erledigt.',
          first.name,
          others.length - 1 === 1 ? others[1].name : tr('{0} weitere', others.length - 1),
          others.reduce((n, o) => n + o.count, 0),
        )
    : done > 0
      ? single
        ? tr('Stark, du bist dran geblieben.')
        : tr('Du hast heute schon {0} erledigt.', done)
      : single
        ? tr('Eins nach dem anderen.')
        : null;
  return (
    <View style={[styles.hero, { backgroundColor: theme.hero, borderColor: theme.heroBorder }]}>
      <ProgressRing value={total ? done / total : 0} size={60} stroke={7} color={theme.joy} track="rgba(255,255,255,0.2)">
        <ThemedText style={{ color: theme.onHero, fontWeight: 800, fontSize: 16 }}>{`${done}/${total}`}</ThemedText>
      </ProgressRing>
      <View style={{ flex: 1, gap: 4 }}>
        <ThemedText
          style={{
            color: theme.onHero,
            fontWeight: 800,
            fontSize: 20,
            lineHeight: 24,
          }}
        >
          {headline}
        </ThemedText>
        {line ? <ThemedText style={{ color: theme.onHeroSoft, fontSize: 15, lineHeight: 20 }}>{line}</ThemedText> : null}
        {first ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/thanks',
                params: {
                  to: first.id,
                  completion: first.completion,
                  title: first.title,
                },
              })
            }
            accessibilityRole="button"
            hitSlop={8}
            style={{
              alignSelf: 'flex-start',
              minHeight: 28,
              justifyContent: 'center',
            }}
          >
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
      style={[styles.notice, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      <ThemedText>{emoji}</ThemedText>
      <ThemedText style={{ flex: 1 }} numberOfLines={2}>
        {text}
      </ThemedText>
      <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>›</ThemedText>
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
  hero: {
    borderRadius: Radius.hero,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderWidth: 1,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    minHeight: TouchTarget,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexGrow: 1,
    minHeight: 108,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: Spacing.three,
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: Radius.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileValue: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: 800,
    letterSpacing: -0.6,
  },
  members: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: TouchTarget + 4,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.control,
    borderWidth: 1,
  },
});
