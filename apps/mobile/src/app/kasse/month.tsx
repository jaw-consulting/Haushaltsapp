import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { SectionTitle } from '@/components/controls';
import { MemberAvatar, useKasse } from '@/components/kasse-bits';
import { markReportSeen, TransferCard, useMoneyRequests } from '@/components/money-bits';
import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, ErrorText, Hint, ListGroup, ListRow, Screen } from '@/components/ui';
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
  inKasse,
  stillOpen,
  totalsByCategory,
  treatedExpenses,
  treatsByPerson,
  unevenExpenses,
} from '@/lib/kasse';
import { sharePdf } from '@/lib/share-file';
import { supabase } from '@/lib/supabase';
import { formatDayShort } from '@/lib/format';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** K5, spec 37: Monatsbilanz: wer gibt wem noch wie viel, wer hat spendiert, Bilanz pro Person, Kategorien, Ausgleich mit wenigen Zahlungen, PDF (Plus). */
export default function MonthScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ month?: string }>();
  const { household, members, me } = useHousehold();
  const plus = usePlus();
  const thisMonth = monthStart(isoDate(new Date()));
  const [month, setMonth] = useState(params.month && /^\d{4}-\d{2}-01$/.test(params.month) && params.month <= thisMonth ? params.month : thisMonth);
  const past = month < thisMonth;
  useEffect(() => {
    if (past) markReportSeen(month);
  }, [past, month]);
  const requests = useMoneyRequests();
  const range = useMemo(() => ({ from: month, to: monthEnd(month) }), [month]);
  const { expenses, balances, total, settlements, deposits, shares } = useKasse(range);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig')) : tr('Kasse'));
  const plan = useMemo(() => settleUp(total), [total]);
  // Nutzertest R11 E40: Kategorien nur mit gemeinsamen Ausgaben, «nur für eine Person» separat
  const adults = members.filter(inKasse).length;
  const treated = treatedExpenses(expenses.rows, shares);
  const solo = soloExpenses(shares, adults, treated);
  const treats = adults > 1 ? treatsByPerson(expenses.rows, treated) : [];
  const uneven = unevenExpenses(expenses.rows, shares);
  const shared = expenses.rows.filter((e) => !solo.has(e.id));
  const soloSum = expenses.rows.filter((e) => solo.has(e.id)).reduce((s, e) => s + Number(e.amount), 0);
  const cats = totalsByCategory(shared);
  const maxCat = Math.max(1, ...cats.map((c) => c.amount));
  const split = fixedVsVariable(shared);
  const monthSettlements = settlements.rows.filter((s) => s.month === month);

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
            title: treated.has(e.id) && adults > 1 ? tr('{0} (spendiert von {1})', e.title, name(treated.get(e.id)!)) : e.title,
            category: e.category,
            paidBy: name(e.paid_by),
            amount: Number(e.amount),
          })),
          transfers: [
            ...plan.transfers.map((t) => tr('{0} gibt {1} noch {2}', name(t.from), name(t.to), money2(t.amount))),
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
      <Stack.Screen options={{ title: tr('Monatsbilanz') }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Button title="‹" variant="secondary" onPress={() => setMonth(addMonths(month, -1))} />
        <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'center' }}>
          {monthLabel(month)}
        </ThemedText>
        <Button title="›" variant="secondary" disabled={month >= thisMonth} onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      {adults > 1 ? (
<>
      <SectionTitle>{tr('Wer gibt wem noch wie viel?')}</SectionTitle>
      {plan.transfers.length === 0 && plan.topUps.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">{tr('🎉 Alles ausgeglichen')}</ThemedText>
          <Hint>{tr('Niemand muss etwas zahlen.')}</Hint>
        </Card>
      ) : null}
      {plan.transfers.map((t) => {
        const left = past ? stillOpen(t, settlements.rows, range.to) : t.amount;
        const pair = requests.rows.find((r) => r.creditor_id === t.to && r.debtor_id === t.from && r.status !== 'declined');
        const text =
          t.to === me?.id
            ? tr('{0} gibt dir noch {1}', name(t.from), money2(left || t.amount))
            : t.from === me?.id
              ? tr('Du gibst {0} noch {1}', name(t.to), money2(left || t.amount))
              : tr('{0} gibt {1} noch {2}', name(t.from), name(t.to), money2(left || t.amount));
        if (left === 0)
          return (
            <Card key={`${t.from}-${t.to}`}>
              <ThemedText type="smallBold">{tr('{0} an {1}: {2}', name(t.from), name(t.to), money2(t.amount))}</ThemedText>
              <Hint>{tr('✓ Inzwischen bezahlt')}</Hint>
            </Card>
          );
        // läuft schon eine Forderung, geht es bei Finanzen weiter
        if (pair)
          return (
            <Card key={`${t.from}-${t.to}`}>
              <ThemedText type="smallBold">{text}</ThemedText>
              <Hint>{pair.status === 'sent' ? tr('Als bezahlt gemeldet, der Eingang ist noch nicht bestätigt.') : tr('Schon angefragt.')}</Hint>
              <Button title={tr('Ansehen')} variant="secondary" onPress={() => router.navigate({ pathname: '/savings', params: { tab: 'kasse' } })} />
            </Card>
          );
        return (
          <TransferCard
            key={`${t.from}-${t.to}`}
            t={{ ...t, amount: left }}
            month={month}
            onChanged={() => {
              requests.reload();
              settlements.reload();
            }}
          />
        );
      })}
      {plan.topUps.map((t) => (
        <Card key={t.member_id}>
          <ThemedText>{tr('{0} zahlt {1} in die Kasse', name(t.member_id), money2(t.amount))}</ThemedText>
          <Button title={tr('Eingezahlt')} variant="secondary" loading={busy === t.member_id} onPress={() => topUp(t.member_id, t.amount)} />
        </Card>
      ))}
      {monthSettlements.length ? (
        <Hint>{tr('Erledigt: {0}', monthSettlements.map((s) => `${name(s.from_member)} → ${name(s.to_member)} ${money2(Number(s.amount))}`).join(' · '))}</Hint>
      ) : null}

</>
) : null}

      {treats.length ? (
        <>
          <SectionTitle>{tr('🎁 Spendiert')}</SectionTitle>
          {treats.map((x) => (
            <Card key={x.member_id}>
              <ThemedText type="smallBold">
                {x.member_id === me?.id ? tr('Du hast {0} für alle übernommen', money2(x.total)) : tr('{0} hat {1} für alle übernommen', name(x.member_id), money2(x.total))}
              </ThemedText>
              {x.items.slice(0, 5).map((e) => (
                <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two }}>
                  <ThemedText type="small" style={{ flex: 1 }}>{`${e.title} · ${formatDayShort(e.spent_on)}`}</ThemedText>
                  <ThemedText type="small">{money2(Number(e.amount))}</ThemedText>
                </View>
              ))}
              {x.items.length > 5 ? <Hint>{tr('und {0} weitere', x.items.length - 5)}</Hint> : null}
              {x.member_id === me?.id ? null : (
                <Button
                  title={tr('Danke sagen')}
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/thanks', params: { to: x.member_id, title: x.items.length === 1 ? x.items[0].title : tr('Fürs Spendieren') } })}
                />
              )}
            </Card>
          ))}
        </>
      ) : null}
      {uneven.length ? (
        <ListGroup title={tr('Anders aufgeteilt')}>
          {uneven.slice(0, 5).map(({ expense, parts }) => (
            <ListRow
              key={expense.id}
              title={expense.title}
              hint={parts.map((p) => `${name(p.member_id)} ${p.percent} %`).join(' · ')}
              right={<ThemedText type="smallBold">{money2(Number(expense.amount))}</ThemedText>}
              onPress={() => router.push({ pathname: '/kasse/expense', params: { id: expense.id } })}
            />
          ))}
        </ListGroup>
      ) : null}

      <SectionTitle>{tr('Bilanz pro Person')}</SectionTitle>
      {balances.map((b) => (
        <Card key={b.member_id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
            <MemberAvatar id={b.member_id} name={name(b.member_id)} />
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText type="smallBold">{name(b.member_id)}</ThemedText>
              <ThemedText>{personStatus(plan, b.member_id)}</ThemedText>
              <Hint>{tr('Eingezahlt {0} · Bezahlt {1} · Anteil {2}', money2(b.deposited), money2(b.paid), money2(b.share))}</Hint>
            </View>
          </View>
        </Card>
      ))}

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
