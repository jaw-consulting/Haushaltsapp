import { Stack } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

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
  { title: tr('Miete'), category: 'rent', every: 1 },
  { title: tr('Strom'), category: 'energy', every: 3, ask: true },
  { title: tr('Internet & Handy'), category: 'energy', every: 1 },
  { title: tr('Serafe'), category: 'energy', every: 12 },
  { title: tr('Hausrat & Haftpflicht'), category: 'insurance', every: 12 },
  { title: tr('Halbtax / GA'), category: 'mobility', every: 12 },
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

  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig')) : tr('Kasse'));
  const everyLabel = (n: number) => EVERY_MONTHS.find((e) => Number(e.key) === n)?.label ?? tr('alle {0} Monate', n);

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Wiederkehrende Ausgaben') }} />
      <PlusNotice />
      <Card>
        <Hint>{tr('Fixkosten pro Monat')}</Hint>
        <ThemedText style={{ fontSize: 28, lineHeight: 36, fontWeight: 800 }}>{money2(fixedPerMonth(items.rows))}</ThemedText>
        <Hint>{tr('Jährliche Kosten sind auf 12 Monate verteilt. Fällige Beträge bucht die App beim Öffnen der Kasse selbst.')}</Hint>
      </Card>

      {items.rows.length ? (
        <ListGroup>
          {items.rows.map((r) => (
            <ListRow
              key={r.id}
              emoji={categoryInfo(r.category).emoji}
              title={r.title}
              hint={tr('{0} · nächstes Mal {1}{2}{3}', everyLabel(r.every_months), formatDayShort(r.next_on), r.ask_amount ? tr(' · fragt nach Betrag') : '', r.active ? '' : tr(' · pausiert'))}
              right={<ThemedText type="smallBold">{money2(Number(r.amount))}</ThemedText>}
              onPress={plus.withPlus(() => open(r))}
            />
          ))}
        </ListGroup>
      ) : null}

      {editing ? (
        <Card>
          <Field label={tr('Was?')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Miete')} maxLength={80} />
          <Field
            label={ask ? tr('Ungefährer Betrag in CHF') : tr('Betrag in CHF')}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <SectionTitle>{tr('Wie oft?')}</SectionTitle>
          <Chips options={EVERY_MONTHS} value={every as (typeof EVERY_MONTHS)[number]['key']} onChange={setEvery} />
          <SectionTitle>{tr('Nächstes Mal')}</SectionTitle>
          <DateStepper value={nextOn} onChange={setNextOn} label={tr('Nächste Fälligkeit')} />
          <SectionTitle>{tr('Kategorie')}</SectionTitle>
          <Chips
            scroll
            options={CASH_CATEGORIES.map((c) => ({ key: c.key, label: `${c.emoji} ${c.label}` }))}
            value={category}
            onChange={setCategory}
          />
          <SectionTitle>{tr('Bezahlt von')}</SectionTitle>
          <Chips
            options={[{ key: KASSE, label: tr('💰 Kasse') }, ...adults.map((m) => ({ key: m.id, label: m.display_name }))]}
            value={paidBy}
            onChange={setPaidBy}
          />
          <ToggleRow
            label={tr('Jedes Mal nach dem Betrag fragen')}
            description={tr('Für Rechnungen mit wechselndem Betrag, z. B. Strom')}
            value={ask}
            onChange={setAsk}
          />
          {editing !== 'new' ? <ToggleRow label={tr('Aktiv')} value={active} onChange={setActive} /> : null}
          <Hint>{tr('Wird auf alle Erwachsenen gleich aufgeteilt. Bezahlt von: {0}.', name(paidBy === KASSE ? null : paidBy))}</Hint>
          <ErrorText>{error}</ErrorText>
          <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!title.trim() || !value} />
          {editing !== 'new' ? <Button title={tr('Löschen')} variant="danger" onPress={remove} /> : null}
          <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <>
          <Button title={tr('Neue wiederkehrende Ausgabe')} icon="plus" onPress={plus.withPlus(() => open(null))} />
          <SectionTitle>{tr('Häufig in der Schweiz')}</SectionTitle>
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
