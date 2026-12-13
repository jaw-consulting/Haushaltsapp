import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { usePlus } from '@/components/plus-bits';
import { memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, ErrorText, Field, HeaderButton, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { formatMoney, parseMoney } from '@/lib/projects';
import { celebrationText, MILESTONES, recentMilestones } from '@/lib/savings';
import { supabase, GOAL_COLUMNS, type SavingsDeposit, type SavingsGoal, type SavingsMilestone, type SavingsSummary } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';
import { formatDate } from '@/lib/format';

export default function GoalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, members, me } = useHousehold();
  const plus = usePlus();
  const theme = useTheme();
  const goal = useLive<SavingsGoal>('savings_goals', GOAL_COLUMNS, (q) => q.eq('id', id), [id]);
  const deposits = useLive<SavingsDeposit>('savings_deposits', 'id, goal_id, amount, member_id, deposited_on, note', (q) =>
    q.eq('goal_id', id).order('deposited_on', { ascending: false }), [id]);
  const milestones = useLive<SavingsMilestone>('savings_milestones', 'goal_id, percent, reached_at', (q) => q.eq('goal_id', id), [id]);
  const [summary, setSummary] = useState<SavingsSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [who, setWho] = useState<string | null>(me?.id ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!household) return;
    let alive = true;
    supabase.rpc('savings_summary', { p_household_id: household.id }).then(({ data }) => {
      if (alive) setSummary(((data as SavingsSummary[]) ?? []).find((s) => s.goal_id === id) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [household, id, deposits.rows]);

  const g = goal.rows[0];
  if (!g) return null;
  const value = parseMoney(amount);
  const pct = Math.round(Number(summary?.progress ?? 0) * 100);
  const fresh = recentMilestones(milestones.rows, new Date())[0];

  async function deposit() {
    if (!household || !value) return;
    setError(null);
    if (!plus.active) return router.push('/plus');
    const { error } = await supabase.from('savings_deposits').insert({ household_id: household.id, goal_id: g.id, amount: value, member_id: who });
    if (error) return setError(friendlyError(error));
    setAmount('');
    deposits.reload();
    milestones.reload();
  }

  function removeDeposit(d: SavingsDeposit) {
    Alert.alert(tr('Einzahlung löschen?'), formatMoney(Number(d.amount), g.currency), [
      { text: tr('Abbrechen'), style: 'cancel' },
      { text: tr('Löschen'), style: 'destructive', onPress: async () => { await supabase.from('savings_deposits').delete().eq('id', d.id); deposits.reload(); } },
    ]);
  }

  async function archive() {
    await supabase.from('savings_goals').update({ archived_at: new Date().toISOString() }).eq('id', g.id);
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: g.title, headerRight: () => <HeaderButton title={tr('Bearbeiten')} onPress={() => router.push({ pathname: '/savings/edit', params: { id: g.id } })} /> }} />
      {fresh ? (
        <Card>
          <ThemedText style={{ fontSize: 20, lineHeight: 28 }}>{celebrationText(fresh.percent, g.title)}</ThemedText>
        </Card>
      ) : null}
      <Card>
        <ThemedText style={{ fontSize: 28, lineHeight: 34, fontWeight: 700 }}>{formatMoney(Number(summary?.saved ?? 0), g.currency)}</ThemedText>
        <Hint>{g.target_date ? tr('von {0} bis {1}', formatMoney(Number(g.target_amount), g.currency), formatDate(g.target_date)) : tr('von {0}', formatMoney(Number(g.target_amount), g.currency))}</Hint>
        <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.backgroundSelected }}>
          <View style={{ width: `${pct}%`, height: 12, borderRadius: 6, backgroundColor: Accent }} />
          {MILESTONES.slice(0, 3).map((m) => (
            <View key={m} style={{ position: 'absolute', left: `${m}%`, width: 2, height: 12, backgroundColor: theme.background }} />
          ))}
        </View>
        {summary?.per_month_needed ? <Hint>{tr('Noch {0} pro Monat, um das Ziel rechtzeitig zu erreichen.', formatMoney(Number(summary.per_month_needed), g.currency))}</Hint> : null}
      </Card>

      <SectionTitle>{tr('Einzahlung erfassen')}</SectionTitle>
      <Field label={tr('Betrag in CHF')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="100" onSubmitEditing={deposit} />
      <Chips options={members.filter((m) => m.user_id).map((m) => ({ key: m.id, label: m.display_name }))} value={who} onChange={(k) => setWho(k === who ? null : k)} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Einzahlen')} onPress={deposit} disabled={!value} />

      <SectionTitle>{tr('Verlauf')}</SectionTitle>
      {deposits.rows.length === 0 ? <Hint>{tr('Noch keine Einzahlungen.')}</Hint> : null}
      {deposits.rows.map((d) => (
        <Pressable key={d.id} onLongPress={() => removeDeposit(d)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.one }}>
          <Hint>{`${formatDate(d.deposited_on)}${d.member_id ? ` · ${memberName(members, d.member_id)}` : ''}`}</Hint>
          <ThemedText>{formatMoney(Number(d.amount), g.currency)}</ThemedText>
        </Pressable>
      ))}
      {deposits.rows.length > 0 ? <Hint>{tr('Lange drücken, um eine Einzahlung zu löschen.')}</Hint> : null}
      <Button title={tr('Sparziel archivieren')} variant="danger" onPress={archive} />
    </Screen>
  );
}
