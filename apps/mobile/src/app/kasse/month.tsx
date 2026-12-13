import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { SectionTitle } from '@/components/controls';
import { useKasse } from '@/components/kasse-bits';
import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import {
  addMonths,
  money2,
  monthEnd,
  monthLabel,
  monthReportHtml,
  monthStart,
  personStatus,
  settleUp,
  totalsByCategory,
} from '@/lib/kasse';
import { sharePdf } from '@/lib/share-file';
import { supabase } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** K5: Monatsabschluss: Bilanz pro Person, Kategorien, Ausgleich mit wenigen Zahlungen, PDF (Plus). */
export default function MonthScreen() {
  const theme = useTheme();
  const { household, members } = useHousehold();
  const plus = usePlus();
  const thisMonth = monthStart(isoDate(new Date()));
  const [month, setMonth] = useState(thisMonth);
  const range = useMemo(() => ({ from: month, to: monthEnd(month) }), [month]);
  const { expenses, balances, total, settlements, deposits } = useKasse(range);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? 'Ehemalig') : 'Kasse');
  const plan = useMemo(() => settleUp(total), [total]);
  const cats = totalsByCategory(expenses.rows);
  const maxCat = Math.max(1, ...cats.map((c) => c.amount));
  const monthSettlements = settlements.rows.filter((s) => s.month === month);

  async function settle(from: string, to: string, amount: number) {
    if (!household) return;
    setBusy(`${from}-${to}`);
    const { error } = await supabase
      .from('settlements')
      .insert({ household_id: household.id, from_member: from, to_member: to, amount, month });
    setBusy(null);
    if (error) setError(friendlyError(error));
    else settlements.reload();
  }

  async function topUp(memberId: string, amount: number) {
    if (!household) return;
    setBusy(memberId);
    const { error } = await supabase.from('cash_deposits').insert({ household_id: household.id, member_id: memberId, amount, month });
    setBusy(null);
    if (error) setError(friendlyError(error));
    else deposits.reload();
  }

  async function exportPdf() {
    if (!household) return;
    try {
      await sharePdf(
        `Monatsabschluss-${month.slice(0, 7)}.pdf`,
        monthReportHtml({
          household: household.name,
          month,
          people: balances.map((b) => ({
            name: name(b.member_id),
            deposited: b.deposited,
            paid: b.paid,
            share: b.share,
            net: b.net,
            status: personStatus(plan, b.member_id),
          })),
          categories: cats,
          expenses: [...expenses.rows].reverse().map((e) => ({
            spent_on: e.spent_on,
            title: e.title,
            category: e.category,
            paidBy: name(e.paid_by),
            amount: Number(e.amount),
          })),
          transfers: [
            ...plan.transfers.map((t) => `${name(t.from)} gleicht ${money2(t.amount)} an ${name(t.to)} aus`),
            ...plan.topUps.map((t) => `${name(t.member_id)} zahlt ${money2(t.amount)} in die Kasse`),
          ],
        }),
      );
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Monatsabschluss' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Button title="‹" variant="secondary" onPress={() => setMonth(addMonths(month, -1))} />
        <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'center' }}>
          {monthLabel(month)}
        </ThemedText>
        <Button title="›" variant="secondary" disabled={month >= thisMonth} onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <SectionTitle>Bilanz pro Person</SectionTitle>
      {balances.map((b) => (
        <Card key={b.member_id}>
          <ThemedText type="smallBold">{name(b.member_id)}</ThemedText>
          <Hint>{`Eingezahlt ${money2(b.deposited)} · Bezahlt ${money2(b.paid)} · Anteil ${money2(b.share)}`}</Hint>
          <ThemedText>{personStatus(plan, b.member_id)}</ThemedText>
        </Card>
      ))}

      <SectionTitle>Ausgleich</SectionTitle>
      {plan.transfers.length === 0 && plan.topUps.length === 0 ? <Hint>Alles ausgeglichen. Nichts zu tun.</Hint> : null}
      {plan.transfers.map((t) => (
        <Card key={`${t.from}-${t.to}`}>
          <ThemedText>{`${name(t.from)} gleicht ${money2(t.amount)} an ${name(t.to)} aus`}</ThemedText>
          <Hint>Per TWINT oder Überweisung, danach hier als erledigt markieren.</Hint>
          <Button
            title="Erledigt"
            variant="secondary"
            loading={busy === `${t.from}-${t.to}`}
            onPress={() => settle(t.from, t.to, t.amount)}
          />
        </Card>
      ))}
      {plan.topUps.map((t) => (
        <Card key={t.member_id}>
          <ThemedText>{`${name(t.member_id)} zahlt ${money2(t.amount)} in die Kasse`}</ThemedText>
          <Button title="Eingezahlt" variant="secondary" loading={busy === t.member_id} onPress={() => topUp(t.member_id, t.amount)} />
        </Card>
      ))}
      {monthSettlements.length ? (
        <Hint>{`Erledigt: ${monthSettlements.map((s) => `${name(s.from_member)} → ${name(s.to_member)} ${money2(Number(s.amount))}`).join(' · ')}`}</Hint>
      ) : null}

      <SectionTitle>{`Ausgaben nach Kategorie (${money2(cats.reduce((s, c) => s + c.amount, 0))})`}</SectionTitle>
      {cats.length === 0 ? <Hint>Keine Ausgaben in diesem Monat.</Hint> : null}
      {cats.map((c) => (
        <View key={c.key} style={{ gap: Spacing.one }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <ThemedText type="small">{`${c.emoji} ${c.label}`}</ThemedText>
            <ThemedText type="smallBold">{money2(c.amount)}</ThemedText>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.backgroundSelected }}>
            <View style={{ width: `${Math.round((c.amount / maxCat) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: Accent }} />
          </View>
        </View>
      ))}

      <ErrorText>{error}</ErrorText>
      <Button
        title={plus.active ? 'Als PDF exportieren' : 'Als PDF exportieren (Plus)'}
        variant="secondary"
        icon="download"
        onPress={plus.withPlus(exportPdf)}
      />
    </Screen>
  );
}
