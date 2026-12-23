import { Stack } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle, Segment } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, ListGroup, ListRow, Screen, ToggleRow } from '@/components/ui';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { formatDayShort } from '@/lib/format';
import { CASH_CATEGORIES, categoryInfo, EVERY_MONTHS, FIXED_SUGGESTIONS, fixedPerMonth, money2, previewShares, type CashCategory, inKasse } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { supabase, CASH_PLAN_COLUMNS, RECURRING_COLUMNS, type CashPlan, type RecurringExpense } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

const KASSE = 'kasse';

/** Nutzertest R2 E13: Miete & Co. sind am Monatsersten fällig, nicht heute. */
function nextFirst(today = new Date()): string {
  if (today.getDate() === 1) return isoDate(today);
  return isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 1));
}
// Die sechs häufigsten zuerst (Miete, Nebenkosten, Krankenkasse, Strom, Serafe, Internet), der Rest auf Wunsch
const TOP = [0, 1, 2, 4, 7, 9];
const SUGGESTIONS = [...TOP.map((i) => FIXED_SUGGESTIONS[i]), ...FIXED_SUGGESTIONS.filter((_, i) => !TOP.includes(i))];

/** K3/K10–K13: Fixkosten (wiederkehrende Ausgaben), gratis. */
export default function RecurringScreen() {
  const { household, members, me } = useHousehold();
  const adults = members.filter(inKasse);
  // Wie bei Ausgaben (M9): ohne monatliche Einzahlung gibt es keine Kasse, also bezahlt man selbst
  const plans = useLive<CashPlan>('cash_plans', CASH_PLAN_COLUMNS);
  const planned = plans.rows.some((p) => Number(p.amount) > 0);
  const defaultPayer = planned || !me ? KASSE : me.id;
  const items = useLive<RecurringExpense>('recurring_expenses', RECURRING_COLUMNS, (q) => q.order('next_on'));
  const [editing, setEditing] = useState<string | null>(null); // id oder 'new'
  const [allTips, setAllTips] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<CashCategory>('rent');
  const [paidBy, setPaidBy] = useState(KASSE);
  const [every, setEvery] = useState('1');
  const [nextOn, setNextOn] = useState(isoDate(new Date()));
  const [ask, setAsk] = useState(false);
  const [active, setActive] = useState(true);
  // Nutzertest R2 E12: WG-Zimmer haben feste Beträge (900/800/700), Prozent geht da nicht auf
  const [mode, setMode] = useState<'equal' | 'percent' | 'amount'>('equal');
  const [pct, setPct] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(r: RecurringExpense | null, s?: (typeof SUGGESTIONS)[number]) {
    setEditing(r?.id ?? 'new');
    setTitle(r?.title ?? s?.title ?? '');
    setAmount(r ? String(r.amount) : s?.amount ? String(s.amount) : '');
    setCategory((r?.category as CashCategory) ?? s?.category ?? 'other');
    setPaidBy(r ? (r.paid_by ?? KASSE) : defaultPayer);
    setEvery(String(r?.every_months ?? s?.every ?? 1));
    setNextOn(r?.next_on ?? nextFirst());
    setAsk(r?.ask_amount ?? s?.ask ?? false);
    setActive(r?.active ?? true);
    setMode(r?.split_mode === 'percent' || r?.split_mode === 'amount' ? r.split_mode : 'equal');
    const p: Record<string, string> = {};
    for (const x of r?.split ?? []) p[x.member_id] = String(x.value);
    setPct(p);
    setError(null);
  }

  const value = parseMoney(amount);
  const percent = mode !== 'equal';
  const split = percent ? adults.map((m) => ({ member_id: m.id, value: (mode === 'amount' ? parseMoney(pct[m.id] ?? '') : Number(pct[m.id] ?? '')) ?? NaN })) : [];
  const preview = percent && value ? previewShares(value, mode, split) : null;
  const splitOk = !percent || (adults.length > 1 && !!preview);
  const splitSum = mode === 'amount' ? split.reduce((t, x) => t + (Number.isFinite(x.value) ? x.value : 0), 0) : 0;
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
      split_mode: mode,
      split,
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
      <Stack.Screen options={{ title: tr('Fixkosten') }} />
      <Card>
        <Hint>{tr('Fixkosten pro Monat')}</Hint>
        <ThemedText style={{ fontSize: 28, lineHeight: 36, fontWeight: 800 }}>{money2(fixedPerMonth(items.rows))}</ThemedText>
        <Hint>{tr('Jährliche Kosten auf 12 Monate verteilt. Die App bucht Fälliges selbst und fragt bei wechselnden Beträgen nach.')}</Hint>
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
              onPress={() => open(r)}
            />
          ))}
        </ListGroup>
      ) : null}

      {editing ? (
        <Card>
          <Field label={tr('Was?')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Miete')} maxLength={80} />
          <Field
            label={ask ? tr('Ungefährer Betrag in CHF') : tr('Betrag in CHF')}
            size="large"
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
            options={[
              ...(planned || paidBy === KASSE ? [{ key: KASSE, label: tr('💰 Kasse') }] : []),
              ...adults.map((m) => ({ key: m.id, label: m.display_name })),
            ]}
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
          {adults.length > 1 ? (
            <>
              <SectionTitle>{tr('Aufteilung')}</SectionTitle>
              <Segment
                options={[
                  { key: 'equal', label: tr('Gleich') },
                  { key: 'amount', label: tr('In Beträgen') },
                  { key: 'percent', label: tr('In Prozent') },
                ]}
                value={mode}
                onChange={(k) => {
                  setMode(k as typeof mode);
                  setPct({});
                }}
              />
              {percent
                ? adults.map((m) => (
                    <Field
                      key={m.id}
                      label={`${m.display_name} ${mode === 'amount' ? tr('in CHF') : tr('in %')}`}
                      value={pct[m.id] ?? ''}
                      onChangeText={(v) => setPct((x) => ({ ...x, [m.id]: v }))}
                      keyboardType="decimal-pad"
                    />
                  ))
                : null}
              {mode === 'percent' && value && !preview ? <ErrorText>{tr('Die Prozente müssen zusammen 100 ergeben.')}</ErrorText> : null}
              {mode === 'amount' && value && !preview ? (
                <ErrorText>{`${tr('Die Beträge müssen zusammen {0} ergeben.', money2(value))} (${money2(splitSum)})`}</ErrorText>
              ) : null}
              {preview ? (
                <Hint>{preview.map((p) => `${adults.find((m) => m.id === p.member_id)?.display_name}: ${money2(p.amount)}`).join(' · ')}</Hint>
              ) : null}
            </>
          ) : null}
          <Hint>
            {percent || adults.length <= 1
              ? tr('Bezahlt von: {0}.', name(paidBy === KASSE ? null : paidBy))
              : tr('Wird auf alle Erwachsenen gleich aufgeteilt. Bezahlt von: {0}.', name(paidBy === KASSE ? null : paidBy))}
          </Hint>
          <ErrorText>{error}</ErrorText>
          <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!title.trim() || !value || !splitOk} />
          {editing !== 'new' ? <Button title={tr('Löschen')} variant="danger" onPress={remove} /> : null}
          <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <>
          <Button title={tr('Neue Fixkosten')} icon="plus" onPress={() => open(null)} />
          <SectionTitle>{tr('Häufig in der Schweiz')}</SectionTitle>
          {/* Ruhiger: zuerst die sechs häufigsten, der Rest auf Wunsch */}
          <Chips
            options={SUGGESTIONS.filter((s) => !items.rows.some((r) => r.title === s.title))
              .slice(0, allTips ? undefined : 6)
              .map((s) => ({ key: s.title, label: s.title }))}
            value={null}
            onChange={(k) =>
              open(
                null,
                SUGGESTIONS.find((s) => s.title === k),
              )
            }
          />
          {!allTips && SUGGESTIONS.filter((s) => !items.rows.some((r) => r.title === s.title)).length > 6 ? (
            <Button title={tr('Weitere Vorschläge')} variant="ghost" onPress={() => setAllTips(true)} />
          ) : null}
        </>
      )}
    </Screen>
  );
}
