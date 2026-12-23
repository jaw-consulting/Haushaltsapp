import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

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
  fixedVsVariable,
  money2,
  monthEnd,
  monthLabel,
  monthReportHtml,
  monthStart,
  personStatus,
  settleUp,
  soloExpenses,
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
  const { expenses, balances, total, settlements, deposits, shares } = useKasse(range);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig')) : tr('Kasse'));
  const plan = useMemo(() => settleUp(total), [total]);
  // Nutzertest R11 E40: Kategorien nur mit gemeinsamen Ausgaben, «nur für eine Person» separat
  const solo = soloExpenses(shares, members.filter((m) => m.user_id).length);
  const shared = expenses.rows.filter((e) => !solo.has(e.id));
  const soloSum = expenses.rows.filter((e) => solo.has(e.id)).reduce((s, e) => s + Number(e.amount), 0);
  const cats = totalsByCategory(shared);
  const maxCat = Math.max(1, ...cats.map((c) => c.amount));
  const split = fixedVsVariable(expenses.rows);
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
            ...plan.topUps.map((t) => tr('{0} zahlt {1} in die Kasse', name(t.member_id), money2(t.amount))),
          ],
        }),
      );
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Monatsabschluss') }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Button title="‹" variant="secondary" onPress={() => setMonth(addMonths(month, -1))} />
        <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'center' }}>
          {monthLabel(month)}
        </ThemedText>
        <Button title="›" variant="secondary" disabled={month >= thisMonth} onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <SectionTitle>{tr('Bilanz pro Person')}</SectionTitle>
      {balances.map((b) => (
        <Card key={b.member_id}>
          <ThemedText type="smallBold">{name(b.member_id)}</ThemedText>
          <Hint>{tr('Eingezahlt {0} · Bezahlt {1} · Anteil {2}', money2(b.deposited), money2(b.paid), money2(b.share))}</Hint>
          <ThemedText>{personStatus(plan, b.member_id)}</ThemedText>
        </Card>
      ))}

      <SectionTitle>{tr('Ausgleich')}</SectionTitle>
      {plan.transfers.length === 0 && plan.topUps.length === 0 ? <Hint>{tr('Alles ausgeglichen. Nichts zu tun.')}</Hint> : null}
      {plan.transfers.map((t) => (
        <Card key={`${t.from}-${t.to}`}>
          <ThemedText>{`${name(t.from)} gleicht ${money2(t.amount)} an ${name(t.to)} aus`}</ThemedText>
          <Hint>{tr('Per TWINT oder Überweisung, danach hier als erledigt markieren.')}</Hint>
          <Button
            title={tr('Erledigt')}
            variant="secondary"
            loading={busy === `${t.from}-${t.to}`}
            onPress={() => settle(t.from, t.to, t.amount)}
          />
        </Card>
      ))}
      {plan.topUps.map((t) => (
        <Card key={t.member_id}>
          <ThemedText>{tr('{0} zahlt {1} in die Kasse', name(t.member_id), money2(t.amount))}</ThemedText>
          <Button title={tr('Eingezahlt')} variant="secondary" loading={busy === t.member_id} onPress={() => topUp(t.member_id, t.amount)} />
        </Card>
      ))}
      {monthSettlements.length ? (
        <Hint>{tr('Erledigt: {0}', monthSettlements.map((s) => `${name(s.from_member)} → ${name(s.to_member)} ${money2(Number(s.amount))}`).join(' · '))}</Hint>
      ) : null}

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <ThemedText type="small">{tr('Fixkosten')}</ThemedText>
          <ThemedText type="smallBold">{money2(split.fixed)}</ThemedText>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <ThemedText type="small">{tr('Einkauf & Variables')}</ThemedText>
          <ThemedText type="smallBold">{money2(split.variable)}</ThemedText>
        </View>
      </Card>

      <SectionTitle>{tr('Ausgaben nach Kategorie ({0})', money2(cats.reduce((s, c) => s + c.amount, 0)))}</SectionTitle>
      {cats.length === 0 ? <Hint>{tr('Keine Ausgaben in diesem Monat.')}</Hint> : null}
      {soloSum > 0 ? <Hint>{tr('Dazu {0} nur für einzelne Personen.', money2(soloSum))}</Hint> : null}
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
        title={plus.active ? tr('Als PDF exportieren') : tr('Als PDF exportieren (Plus)')}
        variant="secondary"
        icon="download"
        onPress={plus.withPlus(exportPdf)}
      />
    </Screen>
  );
}
