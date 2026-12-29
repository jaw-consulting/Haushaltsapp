import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { MoneyCards, useMoneyRequests } from '@/components/money-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, ListGroup, ListRow } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { formatDayShort } from '@/lib/format';
import {
  cashOnHand,
  categoryInfo,
  depositDue,
  fixedPerMonth,
  money2,
  monthLabel,
  monthStart,
  nextDue,
  onTheWayFrom,
  personStatus,
  recentIncoming,
  settleUp,
  soloExpenses,
  inKasse,
  treatedExpenses,
  type Balance,
} from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import {
  supabase,
  CASH_DEPOSIT_COLUMNS,
  CASH_PLAN_COLUMNS,
  HOUSEHOLD_EXPENSE_COLUMNS,
  RECURRING_COLUMNS,
  SETTLEMENT_COLUMNS,
  type CashDeposit,
  type CashPlan,
  type ExpenseShare,
  type HouseholdExpense,
  type RecurringExpense,
  type Settlement,
} from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Alle Zahlen der Kasse, live. Bilanz seit Beginn (null) oder für einen Zeitraum. */
/** Avatar in der Personenfarbe (spec 20, D2). */
export function MemberAvatar({ id, name }: { id: string; name: string }) {
  const { members } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  return <Avatar name={name} color={colorOf(id)} emoji={figureOf(id)} size={36} />;
}

export function useKasse(range: { from: string | null; to: string | null } = { from: null, to: null }) {
  const { household } = useHousehold();
  const expenses = useLive<HouseholdExpense>(
    'household_expenses',
    HOUSEHOLD_EXPENSE_COLUMNS,
    (q) =>
      (range.from ? q.gte('spent_on', range.from) : q)
        .lte('spent_on', range.to ?? '9999-12-31')
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
    [range.from, range.to],
  );
  const deposits = useLive<CashDeposit>('cash_deposits', CASH_DEPOSIT_COLUMNS, (q) => q.order('month', { ascending: false }));
  const plans = useLive<CashPlan>('cash_plans', CASH_PLAN_COLUMNS);
  const settlements = useLive<Settlement>('settlements', SETTLEMENT_COLUMNS, (q) => q.order('settled_on', { ascending: false }));
  // Nutzertest R11 E40/E41: Anteile, um Ausgaben «nur für eine Person» zu erkennen
  const ids = expenses.rows.map((e) => e.id).join(',');
  const shares = useLive<ExpenseShare>('expense_shares', 'expense_id, member_id, amount', (q) => q.in('expense_id', ids ? ids.split(',') : []), [ids]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [total, setTotal] = useState<Balance[]>([]);

  const householdId = household?.id;
  useEffect(() => {
    if (!householdId) return;
    let alive = true;
    const num = (rows: unknown) =>
      ((rows as Balance[] | null) ?? []).map((b) => ({
        ...b,
        net: Number(b.net),
        deposited: Number(b.deposited),
        paid: Number(b.paid),
        share: Number(b.share),
        settled_in: Number(b.settled_in),
        settled_out: Number(b.settled_out),
      }));
    Promise.all([
      supabase.rpc('cash_balances', { p_household_id: householdId, p_from: range.from, p_to: range.to }),
      supabase.rpc('cash_balances', { p_household_id: householdId, p_to: range.to }),
    ]).then(([a, b]) => {
      if (!alive) return;
      setBalances(num(a.data));
      setTotal(num(b.data));
    });
    return () => {
      alive = false;
    };
  }, [householdId, range.from, range.to, expenses.rows, deposits.rows, settlements.rows]);

  return { expenses, deposits, plans, settlements, shares: shares.rows, balances, total };
}

/** K1: Erinnerung "Einzahlung für Dezember" mit einem Tipp erledigt. Auf Heute und in der Kasse. */
export function DepositReminder({ deposits, plans, compact }: { deposits: CashDeposit[]; plans: CashPlan[]; compact?: boolean }) {
  const { household, me } = useHousehold();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const month = monthStart(isoDate(new Date()));
  const plan = plans.find((p) => p.member_id === me?.id);
  const paid = deposits.filter((d) => d.member_id === me?.id && d.month === month).reduce((s, d) => s + Number(d.amount), 0);
  const due = depositDue(plan ? Number(plan.amount) : null, paid);
  if (!household || !me || !due) return null;

  async function confirm() {
    if (!household || !me) return;
    setBusy(true);
    const { error } = await supabase.from('cash_deposits').insert({ household_id: household.id, member_id: me.id, amount: due, month });
    setBusy(false);
    if (error) setError(friendlyError(error));
  }

  // Testkunden 29.12. (Pascal: «Die App will zuerst mein Geld»): auf Start nur eine ruhige Zeile, kein grosser Koralle-Knopf
  if (compact)
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="smallBold">{tr('💰 Einzahlung {0}', monthLabel(month))}</ThemedText>
            <Hint>{tr('{0} in die Kasse', money2(due))}</Hint>
          </View>
          <Pressable
            onPress={confirm}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={tr('Eingezahlt')}
            style={({ pressed }) => ({ paddingHorizontal: Spacing.three, minHeight: 44, justifyContent: 'center', borderRadius: Radius.control, backgroundColor: theme.accentSoft, opacity: pressed || busy ? 0.7 : 1 })}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>{tr('Eingezahlt')}</ThemedText>
          </Pressable>
        </View>
        <ErrorText>{error}</ErrorText>
      </Card>
    );
  return (
    <Card>
      <ThemedText type="smallBold">{tr('💰 Einzahlung {0}', monthLabel(month))}</ThemedText>
      <Hint>{tr('Dein Beitrag in die Haushaltskasse: {0}. Überweise ihn wie gewohnt und bestätige hier.', money2(due))}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Eingezahlt')} onPress={confirm} loading={busy} />
    </Card>
  );
}

/** K3: fällige wiederkehrende Ausgaben buchen; solche mit wechselndem Betrag fragen nach. */
function RecurringAsk() {
  const { household } = useHousehold();
  const [asks, setAsks] = useState<{ recurring_id: string; title: string; due_on: string }[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const householdId = household?.id;

  const fetchAsks = useCallback(async () => {
    if (!householdId) return [];
    const { data } = await supabase.rpc('run_recurring', { p_household_id: householdId });
    const rows = (data as { recurring_id: string; title: string; due_on: string; booked: boolean }[] | null) ?? [];
    return rows.filter((r) => !r.booked);
  }, [householdId]);
  const run = useCallback(() => fetchAsks().then(setAsks), [fetchAsks]);

  useEffect(() => {
    let alive = true;
    fetchAsks().then((rows) => alive && setAsks(rows));
    return () => {
      alive = false;
    };
  }, [fetchAsks]);

  if (!asks.length) return null;
  return (
    <Card>
      <ThemedText type="smallBold">{tr('Neue Beträge')}</ThemedText>
      {asks.map((a) => {
        const amount = parseMoney(values[a.recurring_id] ?? '');
        return (
          <View key={a.recurring_id} style={{ gap: Spacing.two }}>
            <Field
              label={tr('{0} (fällig {1})', a.title, formatDayShort(a.due_on))}
              value={values[a.recurring_id] ?? ''}
              onChangeText={(v) => setValues((s) => ({ ...s, [a.recurring_id]: v }))}
              keyboardType="decimal-pad"
              placeholder={tr('Betrag in CHF')}
            />
            <Button
              title={tr('Buchen')}
              variant="secondary"
              disabled={!amount}
              onPress={async () => {
                const { error } = await supabase.rpc('book_recurring', { p_recurring_id: a.recurring_id, p_amount: amount });
                if (error) return setError(friendlyError(error));
                run();
              }}
            />
          </View>
        );
      })}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** Kasse im Bereich Finanzen: Kassenstand, Bilanz live, letzte Ausgaben. */
export function KasseSection() {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const month = monthStart(today);
  const { expenses, deposits, plans, settlements, shares, total } = useKasse({ from: month, to: null });
  const adults = members.filter(inKasse);
  const treated = treatedExpenses(expenses.rows, shares);
  const solo = soloExpenses(shares, adults.length, treated);
  const soloSum = expenses.rows.filter((e) => solo.has(e.id)).reduce((s, e) => s + Number(e.amount), 0);
  const incoming = me ? recentIncoming(settlements.rows, me.id, today).filter((s) => s.created_by !== me.id) : []; // selbst bestätigte nicht nochmals melden
  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig')) : tr('Kasse'));
  const plan = useMemo(() => settleUp(total), [total]);
  const moneyRequests = useMoneyRequests();
  const onHand = cashOnHand(total);
  const monthSum = expenses.rows.filter((e) => !solo.has(e.id)).reduce((s, e) => s + Number(e.amount), 0);
  // Gemeinsame Kasse in Gebrauch: Einzahlungsplan oder Geld drin
  const kitty = plans.rows.length > 0 || deposits.rows.length > 0 || Math.abs(onHand) > 0.004;
  // Runde 23 E68: Als bezahlt Gemeldetes steht beim Ausgleich als «unterwegs», bis es bestätigt ist
  const withOnTheWay = (status: string, id: string) => {
    const way = onTheWayFrom(id, moneyRequests.rows);
    return way > 0 ? `${status}, ${tr('{0} unterwegs', money2(way))}` : status;
  };

  return (
    <View style={{ gap: Spacing.three }}>
      <DepositReminder deposits={deposits.rows} plans={plans.rows} />
      {incoming.map((s) => (
        <Card key={s.id}>
          <ThemedText type="smallBold">{tr('{0} hat dir {1} geschickt.', name(s.from_member), money2(Number(s.amount)))}</ThemedText>
          <Hint>{tr('Als Ausgleich eingetragen am {0}. Schau kurz nach, ob das Geld angekommen ist.', formatDayShort(s.settled_on))}</Hint>
        </Card>
      ))}
      <MoneyCards
        transfers={plan.transfers}
        onChanged={() => {
          settlements.reload();
          moneyRequests.reload();
        }}
      />
      <RecurringAsk />
      {/* Nutzertest R2 (WG): Kassenstand nur, wenn es eine gemeinsame Kasse gibt; sonst gleich der Ausgleich */}
      <Card>
        {kitty ? (
          <>
            <Hint>{tr('In der Kasse')}</Hint>
            <ThemedText
              style={{ fontSize: 34, lineHeight: 42, fontWeight: 800, color: onHand < 0 ? theme.overdue : theme.text }}
              accessibilityLabel={tr('In der Kasse: {0}', money2(onHand))}>
              {money2(onHand)}
            </ThemedText>
            <Hint>{tr('{0}: {1} ausgegeben', monthLabel(month), money2(monthSum))}</Hint>
            {soloSum > 0 ? <Hint>{tr('Dazu {0} nur für einzelne Personen.', money2(soloSum))}</Hint> : null}
          </>
        ) : (
          <>
            <Hint>{tr('Ausgegeben im {0}', monthLabel(month))}</Hint>
            <ThemedText style={{ fontSize: 34, lineHeight: 42, fontWeight: 800 }}>{money2(monthSum)}</ThemedText>
            {soloSum > 0 ? <Hint>{tr('Dazu {0} nur für einzelne Personen.', money2(soloSum))}</Hint> : null}
          </>
        )}
        <Button title={tr('Ausgabe erfassen')} icon="plus" onPress={() => router.push('/kasse/expense')} />
      </Card>

      {adults.length > 1 ? (
        <ListGroup title={tr('Ausgleich')}>
          {adults.map((m) => (
            <ListRow key={m.id} leading={<MemberAvatar id={m.id} name={m.display_name} />} title={m.display_name} hint={withOnTheWay(personStatus(plan, m.id), m.id)} />
          ))}
          <ListRow emoji="💸" title={tr('Geld fordern')} hint={tr('Etwas ausgelegt? Hol es dir freundlich zurück.')} onPress={() => router.push('/kasse/request')} />
          <ListRow icon="check" title={tr('Monatsbilanz')} hint={tr('Wer gibt wem wie viel, wer hat spendiert')} onPress={() => router.push('/kasse/month')} />
        </ListGroup>
      ) : (
        <ListGroup>
          <ListRow icon="check" title={tr('Monatsbilanz')} hint={tr('Bilanz und Kategorien')} onPress={() => router.push('/kasse/month')} />
        </ListGroup>
      )}

      <FixedCostsCard />

      {/* D29: allein lebend gibt es keine Einzahlung in eine gemeinsame Kasse */}
      {household?.household_type === 'single' ? null : (
        <ListGroup title={tr('Einstellungen der Kasse')}>
          <ListRow
            icon="users"
            title={tr('Monatliche Einzahlung')}
            hint={plans.rows.length ? tr('{0} pro Monat', money2(plans.rows.reduce((s, p) => s + Number(p.amount), 0))) : tr('Noch nicht festgelegt')}
            onPress={() => router.push('/kasse/plan')}
          />
        </ListGroup>
      )}

      <ListGroup title={tr('Ausgaben {0}', monthLabel(month))}>
        {expenses.rows.length === 0 && !expenses.loading ? (
          <ListRow title={tr('Noch keine Ausgaben')} hint={tr('Tippe auf «Ausgabe erfassen»')} />
        ) : null}
        {expenses.rows.slice(0, 30).map((e) => (
          <ListRow
            key={e.id}
            emoji={categoryInfo(e.category).emoji}
            title={e.title}
            hint={`${formatDayShort(e.spent_on)} · ${e.paid_by ? tr('bezahlt von {0}', name(e.paid_by)) : tr('aus der Kasse')}${solo.has(e.id) ? tr(' · nur für {0}', name(solo.get(e.id)!)) : ''}${treated.has(e.id) && adults.length > 1 ? tr(' · 🎁 spendiert von {0}', name(treated.get(e.id)!)) : ''}${e.receipt_path ? tr(' · Beleg') : ''}`}
            right={<ThemedText type="smallBold">{money2(Number(e.amount))}</ThemedText>}
            onPress={() => router.push({ pathname: '/kasse/expense', params: { id: e.id } })}
          />
        ))}
      </ListGroup>
      <Hint>
        {/* Nutzertest R10 E38: allein ohne «alle Erwachsenen» */}
        {members.filter(inKasse).length > 1
          ? tr('Nur von Hand erfasst, keine Bankanbindung. Alle Erwachsenen im Haushalt sehen dasselbe. Ausgaben zählen nicht zum Ämtli-Beitrag.')
          : tr('Nur von Hand erfasst, keine Bankanbindung.')}
      </Hint>
    </View>
  );
}

/**
 * K11: Fixkosten direkt unter dem Kassenstand (Miete, Strom, Serafe …). Schlicht als eine Zeile (Jamal: weniger ist mehr):
 * Betrag pro Monat und die nächste Buchung, Tipp öffnet die Liste.
 */
function FixedCostsCard() {
  const items = useLive<RecurringExpense>('recurring_expenses', RECURRING_COLUMNS, (q) => q.order('next_on'));
  if (items.loading) return null;
  const next = nextDue(items.rows)[0];
  return (
    <ListGroup>
      <ListRow
        icon="rotate"
        tint="kitchen"
        title={items.rows.length ? tr('Fixkosten {0} pro Monat', money2(fixedPerMonth(items.rows))) : tr('Fixkosten erfassen')}
        hint={
          next
            ? tr('Nächste: {0} am {1}', next.title, formatDayShort(next.next_on))
            : items.rows.length
              ? undefined
              : tr('Miete, Strom, Serafe einmal erfassen')
        }
        onPress={() => router.push('/kasse/recurring')}
      />
    </ListGroup>
  );
}

/** K1 auf Heute: nur wenn Finanzen aktiv ist und ein Plan für mich besteht. */
export function TodayDepositCard() {
  const { household, me } = useHousehold();
  if (!household?.enabled_modules.includes('savings') || !me?.user_id) return null;
  return <TodayDepositInner />;
}

function TodayDepositInner() {
  const month = monthStart(isoDate(new Date()));
  const deposits = useLive<CashDeposit>('cash_deposits', CASH_DEPOSIT_COLUMNS, (q) => q.eq('month', month), [month]);
  const plans = useLive<CashPlan>('cash_plans', CASH_PLAN_COLUMNS);
  if (deposits.loading || plans.loading) return null;
  return <DepositReminder deposits={deposits.rows} plans={plans.rows} compact />;
}
