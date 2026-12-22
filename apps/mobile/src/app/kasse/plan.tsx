import { Stack } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, ListGroup, ListRow, Loading, Screen } from '@/components/ui';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { money2, monthLabel, monthStart, planFromPercent } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { supabase, CASH_DEPOSIT_COLUMNS, CASH_PLAN_COLUMNS, type CashDeposit, type CashPlan } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** K1: Wer zahlt monatlich wie viel in die Kasse (fester Betrag oder nach Anteil). Einzahlungen nachtragen. */
export default function CashPlanScreen() {
  const plans = useLive<CashPlan>('cash_plans', CASH_PLAN_COLUMNS);
  if (plans.loading) return <Loading />;
  return <PlanForm saved={plans.rows} />;
}

function PlanForm({ saved }: { saved: CashPlan[] }) {
  const { household, members } = useHousehold();
  const adults = members.filter((m) => m.user_id);
  const savedSum = saved.reduce((s, p) => s + Number(p.amount), 0);
  const deposits = useLive<CashDeposit>('cash_deposits', CASH_DEPOSIT_COLUMNS, (q) =>
    q.order('month', { ascending: false }).order('deposited_on', { ascending: false }).limit(24),
  );
  const [mode, setMode] = useState<'fixed' | 'percent'>('fixed');
  const [fixed, setFixed] = useState<Record<string, string>>(() => Object.fromEntries(saved.map((p) => [p.member_id, String(p.amount)])));
  const [total, setTotal] = useState(savedSum > 0 ? String(savedSum) : '');
  const [percent, setPercent] = useState<Record<string, string>>(() =>
    savedSum > 0 ? Object.fromEntries(saved.map((p) => [p.member_id, String(Math.round((Number(p.amount) / savedSum) * 100))])) : {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualWho, setManualWho] = useState<string | null>(null);
  const [manualAmount, setManualAmount] = useState('');

  const totalAmount = parseMoney(total);
  const pctList = adults.map((m) => ({ member_id: m.id, percent: Number(percent[m.id] || 0) }));
  const pctSum = pctList.reduce((s, p) => s + p.percent, 0);
  const fromPercent = totalAmount && pctSum === 100 ? planFromPercent(totalAmount, pctList) : null;
  const result = mode === 'fixed' ? adults.map((m) => ({ member_id: m.id, amount: parseMoney(fixed[m.id] || '0') })) : fromPercent;
  const valid = !!result && result.every((r) => r.amount !== null);

  async function save() {
    if (!household || !result || !valid) return;
    setBusy(true);
    const rows = result.map((r) => ({ household_id: household.id, member_id: r.member_id, amount: r.amount ?? 0 }));
    const { error } = await supabase.from('cash_plans').upsert(rows, { onConflict: 'household_id,member_id' });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  const month = monthStart(isoDate(new Date()));
  const manual = parseMoney(manualAmount);
  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig');

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Monatliche Einzahlung') }} />
      <Hint>
        {tr('Jede Person zahlt monatlich in die gemeinsame Kasse ein. Die App erinnert am Monatsanfang und ihr bestätigt mit einem Tipp.')}
      </Hint>
      <Chips
        options={[
          { key: 'fixed', label: tr('Fester Betrag') },
          { key: 'percent', label: tr('Nach Anteil, z. B. 60/40') },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'fixed' ? (
        adults.map((m) => (
          <Field
            key={m.id}
            label={tr('{0} pro Monat (CHF)', m.display_name)}
            value={fixed[m.id] ?? ''}
            onChangeText={(v) => setFixed((s) => ({ ...s, [m.id]: v }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
        ))
      ) : (
        <>
          <Field label={tr('Gesamt pro Monat (CHF)')} value={total} onChangeText={setTotal} keyboardType="decimal-pad" placeholder="2000" />
          {adults.map((m) => (
            <Field
              key={m.id}
              label={tr('Anteil {0} in %', m.display_name)}
              value={percent[m.id] ?? ''}
              onChangeText={(v) => setPercent((s) => ({ ...s, [m.id]: v.replace(/[^\d]/g, '') }))}
              keyboardType="number-pad"
            />
          ))}
          {pctSum !== 100 && totalAmount ? <ErrorText>{tr('Zusammen {0} %. Es braucht 100 %.', pctSum)}</ErrorText> : null}
          {fromPercent ? <Hint>{fromPercent.map((r) => `${name(r.member_id)}: ${money2(r.amount)}`).join(' · ')}</Hint> : null}
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />

      <SectionTitle>{tr('Einzahlung nachtragen')}</SectionTitle>
      <Chips options={adults.map((m) => ({ key: m.id, label: m.display_name }))} value={manualWho} onChange={setManualWho} />
      <Field
        label={tr('Betrag für {0} (CHF)', monthLabel(month))}
        value={manualAmount}
        onChangeText={setManualAmount}
        keyboardType="decimal-pad"
      />
      <Button
        title={tr('Einzahlung erfassen')}
        variant="secondary"
        disabled={!manualWho || !manual}
        onPress={async () => {
          if (!household || !manualWho || !manual) return;
          const { error } = await supabase
            .from('cash_deposits')
            .insert({ household_id: household.id, member_id: manualWho, amount: manual, month });
          if (error) return setError(friendlyError(error));
          setManualAmount('');
        }}
      />

      {deposits.rows.length ? (
        <ListGroup title={tr('Letzte Einzahlungen')}>
          {deposits.rows.map((d) => (
            <ListRow
              key={d.id}
              emoji="💰"
              title={name(d.member_id)}
              hint={monthLabel(d.month)}
              right={<ThemedText type="smallBold">{money2(Number(d.amount))}</ThemedText>}
            />
          ))}
        </ListGroup>
      ) : null}
    </Screen>
  );
}
