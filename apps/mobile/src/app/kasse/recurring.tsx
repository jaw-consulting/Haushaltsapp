import { Stack } from 'expo-router';
import { useState } from 'react';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle } from '@/components/controls';
import { PlusNotice, usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, ListGroup, ListRow, Screen, ToggleRow } from '@/components/ui';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { formatDayShort } from '@/lib/format';
import { CASH_CATEGORIES, categoryInfo, EVERY_MONTHS, fixedPerMonth, money2, type CashCategory } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { supabase, RECURRING_COLUMNS, type RecurringExpense } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

const KASSE = 'kasse';
const SUGGESTIONS: { title: string; category: CashCategory; every: number; ask?: boolean }[] = [
  { title: 'Miete', category: 'rent', every: 1 },
  { title: 'Strom', category: 'energy', every: 3, ask: true },
  { title: 'Internet & Handy', category: 'energy', every: 1 },
  { title: 'Serafe', category: 'energy', every: 12 },
  { title: 'Hausrat & Haftpflicht', category: 'insurance', every: 12 },
  { title: 'Halbtax / GA', category: 'mobility', every: 12 },
];

/** K3 (Plus): wiederkehrende Ausgaben, Fixkosten pro Monat. */
export default function RecurringScreen() {
  const { household, members } = useHousehold();
  const plus = usePlus();
  const adults = members.filter((m) => m.user_id);
  const items = useLive<RecurringExpense>('recurring_expenses', RECURRING_COLUMNS, (q) => q.order('next_on'));
  const [editing, setEditing] = useState<string | null>(null); // id oder 'new'
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<CashCategory>('rent');
  const [paidBy, setPaidBy] = useState(KASSE);
  const [every, setEvery] = useState('1');
  const [nextOn, setNextOn] = useState(isoDate(new Date()));
  const [ask, setAsk] = useState(false);
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(r: RecurringExpense | null, s?: (typeof SUGGESTIONS)[number]) {
    setEditing(r?.id ?? 'new');
    setTitle(r?.title ?? s?.title ?? '');
    setAmount(r ? String(r.amount) : '');
    setCategory((r?.category as CashCategory) ?? s?.category ?? 'other');
    setPaidBy(r?.paid_by ?? KASSE);
    setEvery(String(r?.every_months ?? s?.every ?? 1));
    setNextOn(r?.next_on ?? isoDate(new Date()));
    setAsk(r?.ask_amount ?? s?.ask ?? false);
    setActive(r?.active ?? true);
    setError(null);
  }

  const value = parseMoney(amount);
  async function save() {
    if (!household || !value) return;
    setBusy(true);
    const row = {
      household_id: household.id,
      title: title.trim(),
      amount: value,
      category,
      paid_by: paidBy === KASSE ? null : paidBy,
      every_months: Number(every),
      next_on: nextOn,
      ask_amount: ask,
      active,
    };
    const { error } =
      editing === 'new'
        ? await supabase.from('recurring_expenses').insert(row)
        : await supabase.from('recurring_expenses').update(row).eq('id', editing);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setEditing(null);
  }

  async function remove() {
    if (!editing || editing === 'new') return;
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', editing);
    if (error) return setError(friendlyError(error));
    setEditing(null);
  }

  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? 'Ehemalig') : 'Kasse');
  const everyLabel = (n: number) => EVERY_MONTHS.find((e) => Number(e.key) === n)?.label ?? `alle ${n} Monate`;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Wiederkehrende Ausgaben' }} />
      <PlusNotice />
      <Card>
        <Hint>Fixkosten pro Monat</Hint>
        <ThemedText style={{ fontSize: 28, lineHeight: 36, fontWeight: 800 }}>{money2(fixedPerMonth(items.rows))}</ThemedText>
        <Hint>Jährliche Kosten sind auf 12 Monate verteilt. Fällige Beträge bucht die App beim Öffnen der Kasse selbst.</Hint>
      </Card>

      {items.rows.length ? (
        <ListGroup>
          {items.rows.map((r) => (
            <ListRow
              key={r.id}
              emoji={categoryInfo(r.category).emoji}
              title={r.title}
              hint={`${everyLabel(r.every_months)} · nächstes Mal ${formatDayShort(r.next_on)}${r.ask_amount ? ' · fragt nach Betrag' : ''}${r.active ? '' : ' · pausiert'}`}
              right={<ThemedText type="smallBold">{money2(Number(r.amount))}</ThemedText>}
              onPress={plus.withPlus(() => open(r))}
            />
          ))}
        </ListGroup>
      ) : null}

      {editing ? (
        <Card>
          <Field label="Was?" value={title} onChangeText={setTitle} placeholder="z. B. Miete" maxLength={80} />
          <Field
            label={ask ? 'Ungefährer Betrag in CHF' : 'Betrag in CHF'}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <SectionTitle>Wie oft?</SectionTitle>
          <Chips options={EVERY_MONTHS} value={every as (typeof EVERY_MONTHS)[number]['key']} onChange={setEvery} />
          <SectionTitle>Nächstes Mal</SectionTitle>
          <DateStepper value={nextOn} onChange={setNextOn} label="Nächste Fälligkeit" />
          <SectionTitle>Kategorie</SectionTitle>
          <Chips
            scroll
            options={CASH_CATEGORIES.map((c) => ({ key: c.key, label: `${c.emoji} ${c.label}` }))}
            value={category}
            onChange={setCategory}
          />
          <SectionTitle>Bezahlt von</SectionTitle>
          <Chips
            options={[{ key: KASSE, label: '💰 Kasse' }, ...adults.map((m) => ({ key: m.id, label: m.display_name }))]}
            value={paidBy}
            onChange={setPaidBy}
          />
          <ToggleRow
            label="Jedes Mal nach dem Betrag fragen"
            description="Für Rechnungen mit wechselndem Betrag, z. B. Strom"
            value={ask}
            onChange={setAsk}
          />
          {editing !== 'new' ? <ToggleRow label="Aktiv" value={active} onChange={setActive} /> : null}
          <Hint>{`Wird auf alle Erwachsenen gleich aufgeteilt. Bezahlt von: ${name(paidBy === KASSE ? null : paidBy)}.`}</Hint>
          <ErrorText>{error}</ErrorText>
          <Button title="Speichern" onPress={save} loading={busy} disabled={!title.trim() || !value} />
          {editing !== 'new' ? <Button title="Löschen" variant="danger" onPress={remove} /> : null}
          <Button title="Abbrechen" variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <>
          <Button title="Neue wiederkehrende Ausgabe" icon="plus" onPress={plus.withPlus(() => open(null))} />
          <SectionTitle>Häufig in der Schweiz</SectionTitle>
          <Chips
            options={SUGGESTIONS.filter((s) => !items.rows.some((r) => r.title === s.title)).map((s) => ({ key: s.title, label: s.title }))}
            value={null}
            onChange={(k) =>
              plus.withPlus(() =>
                open(
                  null,
                  SUGGESTIONS.find((s) => s.title === k),
                ),
              )()
            }
          />
        </>
      )}
    </Screen>
  );
}
