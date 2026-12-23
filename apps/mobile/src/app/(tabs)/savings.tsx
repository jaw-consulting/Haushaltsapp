import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { Segment as SegmentControl } from '@/components/controls';
import { AutoSection } from '@/components/auto-bits';
import { KasseSection } from '@/components/kasse-bits';
import { PlusNotice, usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, EmptyState, Hint, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { toggleModule } from '@/lib/modules';
import { setPlusHandler } from '@/lib/plus-button';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney } from '@/lib/projects';
import { celebrationText, recentMilestones } from '@/lib/savings';
import { supabase, GOAL_COLUMNS, type SavingsGoal, type SavingsMilestone, type SavingsSummary } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

type Area = 'kasse' | 'goals' | 'auto';

/** Auftrag 14/21: Bereich "Finanzen" mit Haushaltskasse und Fixkosten (gratis), Sparzielen (Plus) und Auto. */
export default function Finance() {
  const { withPlus } = usePlus();
  const { household, refresh } = useHousehold();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const money = !!household?.enabled_modules.includes('savings');
  const car = !!household?.enabled_modules.includes('car');
  const options: { key: Area; label: string }[] = [
    ...(money
      ? [
          { key: 'kasse' as const, label: tr('Kasse') },
          { key: 'goals' as const, label: tr('Sparziele') },
        ]
      : []),
    ...(car ? [{ key: 'auto' as const, label: tr('Auto') }] : []),
  ];
  const fromTab = (t?: string): Area => (t === 'goals' || t === 'auto' ? t : 'kasse');
  const [picked, setSegment] = useState<Area>(fromTab(tab));
  // Kachel «Auto» auf Start öffnet denselben Bildschirm mit ?tab=auto, auch wenn er schon offen war
  const [seenTab, setSeenTab] = useState(tab);
  if (tab !== seenTab) {
    setSeenTab(tab);
    setSegment(fromTab(tab));
  }
  // Nutzertest R10 E37: Auto direkt einschalten und öffnen, statt in die Einstellungen zu springen
  async function addCar() {
    if (!household) return;
    const { error } = await supabase.from('households').update({ enabled_modules: toggleModule(household.enabled_modules, 'car') }).eq('id', household.id);
    if (error) return router.push('/modules');
    await refresh();
    setSegment('auto');
  }
  const segment: Area = options.some((o) => o.key === picked) ? picked : (options[0]?.key ?? 'kasse');
  // Plus-Knopf der Navigation legt hier ein neues Element an
  useFocusEffect(
    useCallback(() => {
      setPlusHandler(
        '/savings',
        segment === 'kasse'
          ? () => router.push('/kasse/expense')
          : segment === 'auto'
            ? null
            : withPlus(() => router.push('/savings/edit')),
      );
      return () => setPlusHandler('/savings', null);
    }, [withPlus, segment]),
  );
  return (
    <TabScreen title={tr('Finanzen')}>
      {options.length > 1 ? <SegmentControl options={options} value={segment} onChange={setSegment} /> : null}
      {segment === 'kasse' ? <KasseSection /> : segment === 'auto' ? <AutoSection /> : <Goals />}
      {/* Auto ist nicht von Anfang an dabei: hier leise anbieten, statt einen leeren Reiter zu zeigen */}
      {!car && segment === 'kasse' ? (
        <ListGroup>
          <ListRow
            icon="catCar"
            tint="vehicle"
            title={tr('Auto dazunehmen')}
            hint={tr('Kosten, Laden, Fahrtenbuch')}
            onPress={addCar}
          />
        </ListGroup>
      ) : null}
      <View style={{ height: Spacing.four }} />
    </TabScreen>
  );
}

function Goals() {
  const { household } = useHousehold();
  const { withPlus } = usePlus();
  const theme = useTheme();
  const goals = useLive<SavingsGoal>('savings_goals', GOAL_COLUMNS, (q) => q.is('archived_at', null).order('created_at'));
  const deposits = useLive<{ id: string }>('savings_deposits', 'id');
  const milestones = useLive<SavingsMilestone>('savings_milestones', 'goal_id, percent, reached_at');
  const [summary, setSummary] = useState<SavingsSummary[]>([]);

  useEffect(() => {
    if (!household) return;
    let alive = true;
    supabase
      .rpc('savings_summary', { p_household_id: household.id })
      .then(({ data }) => alive && setSummary((data as SavingsSummary[]) ?? []));
    return () => {
      alive = false;
    };
  }, [household, goals.rows, deposits.rows]);

  const fresh = recentMilestones(milestones.rows, new Date());

  return (
    <View style={{ gap: Spacing.three }}>
      {fresh.slice(0, 1).map((m) => (
        <Card key={`${m.goal_id}-${m.percent}`}>
          <ThemedText style={{ fontSize: 20, lineHeight: 28 }}>
            {celebrationText(m.percent, goals.rows.find((g) => g.id === m.goal_id)?.title ?? tr('Sparziel'))}
          </ThemedText>
        </Card>
      ))}
      <PlusNotice />
      <Button title={tr('Neues Sparziel')} onPress={withPlus(() => router.push('/savings/edit'))} />
      {goals.rows.length === 0 && !goals.loading ? (
        <EmptyState tint="kitchen" icon="piggy" title={tr('Noch kein Sparziel')} text={household?.household_type === 'single' ? tr('Spar auf etwas Schönes: Ferien, ein neues Sofa, ein Notgroschen.') : tr('Spart gemeinsam auf etwas Schönes: Ferien, ein neues Sofa, ein Notgroschen.')} />
      ) : null}
      {goals.rows.map((g) => {
        const s = summary.find((x) => x.goal_id === g.id);
        const pct = Math.round(Number(s?.progress ?? 0) * 100);
        return (
          <Pressable key={g.id} onPress={() => router.push({ pathname: '/savings/[id]', params: { id: g.id } })} accessibilityRole="button">
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  {g.title}
                </ThemedText>
                <ThemedText type="smallBold">{`${pct} %`}</ThemedText>
              </View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.backgroundSelected }}>
                <View style={{ width: `${pct}%`, height: 10, borderRadius: 5, backgroundColor: Accent }} />
              </View>
              <Hint>{`${formatMoney(Number(s?.saved ?? 0), g.currency)} von ${formatMoney(Number(g.target_amount), g.currency)}`}</Hint>
              {s?.per_month_needed ? (
                <Hint>{tr('Noch {0} pro Monat bis zum Zieldatum', formatMoney(Number(s.per_month_needed), g.currency))}</Hint>
              ) : null}
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}
