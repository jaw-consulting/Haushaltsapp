import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { formatMoney, parseMoney } from '@/lib/projects';
import { supabase, GOAL_COLUMNS, type SavingsGoal } from '@/lib/supabase';
import { addDays, daysBetween, dueLabel, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

export default function EditGoal() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { household } = useHousehold();
  const today = isoDate(new Date());
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('savings_goals')
      .select(GOAL_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const g = data as SavingsGoal | null;
        if (!g) return;
        setTitle(g.title);
        setTarget(String(g.target_amount));
        setDate(g.target_date);
      });
  }, [id]);

  const amount = parseMoney(target);

  async function save() {
    if (!household || !amount) return;
    setBusy(true);
    const row = { household_id: household.id, title: title.trim(), target_amount: amount, target_date: date };
    const { error } = id ? await supabase.from('savings_goals').update(row).eq('id', id) : await supabase.from('savings_goals').insert(row);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  // Nutzertest R2 E18: mit Datum gleich sehen, was das pro Monat heisst
  const months = date ? Math.max(1, Math.round(daysBetween(today, date) / 30.44)) : 0;
  const presets = [addDays(today, 90), addDays(today, 182), addDays(today, 365)];
  return (
    <Screen>
      <Field label={tr('Wofür spart ihr?')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Sommerferien')} maxLength={80} autoFocus={!id} />
      <Field label={tr('Zielbetrag in CHF')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="3000" />
      {target && !amount ? <ErrorText>{tr('Bitte einen Betrag wie 3000 eingeben.')}</ErrorText> : null}
      <SectionTitle>{tr('Bis wann?')}</SectionTitle>
      <Chips
        options={[
          { key: 'none', label: tr('Ohne Datum') },
          { key: presets[0], label: tr('In 3 Monaten') },
          { key: presets[1], label: tr('In 6 Monaten') },
          { key: presets[2], label: tr('In einem Jahr') },
          ...(date && !presets.includes(date) ? [{ key: date, label: dueLabel(date, today) }] : []),
        ]}
        value={date ?? 'none'}
        onChange={(k) => setDate(k === 'none' ? null : k)}
      />
      {amount && months ? <Hint>{tr('Das sind etwa {0} pro Monat.', formatMoney(Math.ceil(amount / months), 'CHF'))}</Hint> : null}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!title.trim() || !amount} />
    </Screen>
  );
}
