import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle } from '@/components/controls';
import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { CASH_CATEGORIES, categoryInfo, money2, previewShares, SPLIT_MODES, type CashCategory, type SplitMode } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { canScanReceipts, scanReceipt } from '@/lib/receipt-scan';
import { supabase, HOUSEHOLD_EXPENSE_COLUMNS, type ExpenseShare, type HouseholdExpense } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { pickFile, removeReceipt, signedUrl, takePhoto, uploadReceipt, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';

const KASSE = 'kasse';

/** K2: Ausgabe in Sekunden erfassen. Parameter für K6: title, amount, category, projectExpenseId. */
export default function ExpenseScreen() {
  const params = useLocalSearchParams<{ id?: string; title?: string; amount?: string; category?: string; projectExpenseId?: string }>();
  const { household, members, me } = useHousehold();
  const plus = usePlus();
  const adults = members.filter((m) => m.user_id);
  const [amountText, setAmountText] = useState(params.amount ?? '');
  const [title, setTitle] = useState(params.title ?? '');
  const [category, setCategory] = useState<CashCategory>((params.category as CashCategory) ?? 'groceries');
  const [spentOn, setSpentOn] = useState(isoDate(new Date()));
  const [paidBy, setPaidBy] = useState<string>(KASSE);
  const [forWhom, setForWhom] = useState<string[]>(adults.map((m) => m.id));
  const [mode, setMode] = useState<SplitMode>('equal');
  const [values, setValues] = useState<Record<string, string>>({});
  const [shop, setShop] = useState('');
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const [existingReceipt, setExistingReceipt] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bearbeiten: Ausgabe und Anteile laden
  useEffect(() => {
    if (!params.id) return;
    Promise.all([
      supabase.from('household_expenses').select(HOUSEHOLD_EXPENSE_COLUMNS).eq('id', params.id).single(),
      supabase.from('expense_shares').select('expense_id, member_id, amount').eq('expense_id', params.id),
    ]).then(([e, s]) => {
      const x = e.data as HouseholdExpense | null;
      if (!x) return;
      const shares = (s.data as ExpenseShare[] | null) ?? [];
      setAmountText(String(x.amount));
      setTitle(x.title);
      setCategory(x.category as CashCategory);
      setSpentOn(x.spent_on);
      setPaidBy(x.paid_by ?? KASSE);
      setMode(x.split_mode);
      setShop(x.shop ?? '');
      setExistingReceipt(x.receipt_path);
      if (shares.length) setForWhom(shares.map((r) => r.member_id));
      const v: Record<string, string> = {};
      for (const r of shares)
        v[r.member_id] = x.split_mode === 'percent' ? String(Math.round((Number(r.amount) / Number(x.amount)) * 100)) : String(r.amount);
      setValues(v);
    });
  }, [params.id]);

  const amount = parseMoney(amountText);
  const ordered = adults.filter((m) => forWhom.includes(m.id));
  const split = ordered.map((m) => ({
    member_id: m.id,
    value: mode === 'equal' ? 1 : (parseMoney(values[m.id] ?? '') ?? (values[m.id] === '0' ? 0 : NaN)),
  }));
  const preview = amount ? previewShares(amount, mode, split) : null;

  async function attach(file: PickedFile | null) {
    if (!file) return;
    setReceipt(file);
    setScanNote(null);
    if (!plus.active) {
      setScanNote(tr('Mit Haushalt Plus liest die App Betrag, Datum und Geschäft automatisch vom Beleg.'));
      return;
    }
    if (!canScanReceipts || !file.mime.startsWith('image/')) return;
    const g = await scanReceipt(file.uri);
    if (!g || (!g.amount && !g.date && !g.shop)) return setScanNote(tr('Der Beleg liess sich nicht lesen. Bitte von Hand ergänzen.'));
    if (g.amount) setAmountText(g.amount.toFixed(2));
    if (g.date) setSpentOn(g.date);
    if (g.shop) {
      setShop(g.shop);
      if (!title.trim()) setTitle(g.shop);
    }
    if (g.category) setCategory(g.category);
    setScanNote(tr('Vom Beleg gelesen. Bitte kurz prüfen.'));
  }

  async function save() {
    if (!household || !amount) return;
    setBusy(true);
    setError(null);
    let path: string | null = null;
    if (receipt) {
      const up = await uploadReceipt(household.id, receipt);
      if (up.error) {
        setBusy(false);
        return setError(friendlyError(up.error));
      }
      path = up.path;
    }
    const { error } = await supabase.rpc('save_household_expense', {
      p_household_id: household.id,
      p_title: title.trim() || shop.trim() || categoryInfo(category).label,
      p_amount: amount,
      p_category: category,
      p_spent_on: spentOn,
      p_paid_by: paidBy === KASSE ? null : paidBy,
      p_split_mode: mode,
      p_split: split,
      p_shop: shop.trim() || null,
      p_receipt_path: path,
      p_id: params.id ?? null,
      p_project_expense_id: params.projectExpenseId ?? null,
    });
    setBusy(false);
    if (error) {
      if (path) await removeReceipt(path);
      return setError(friendlyError(error));
    }
    if (path && existingReceipt) await removeReceipt(existingReceipt);
    router.back();
  }

  async function remove() {
    if (!params.id) return;
    setBusy(true);
    const { error } = await supabase.from('household_expenses').delete().eq('id', params.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    if (existingReceipt) await removeReceipt(existingReceipt);
    router.back();
  }

  const toggle = (id: string) => setForWhom((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Screen>
      <Stack.Screen options={{ title: params.id ? tr('Ausgabe') : tr('Ausgabe erfassen') }} />
      <Field
        label={tr('Betrag in CHF')}
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        placeholder="0.00"
        autoFocus={!params.id && !params.amount}
      />
      {amountText && !amount ? <ErrorText>{tr('Bitte einen Betrag wie 47.85 eingeben.')}</ErrorText> : null}
      <Field label={tr('Wofür?')} value={title} onChangeText={setTitle} placeholder={categoryInfo(category).label} maxLength={80} />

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
          { key: KASSE, label: tr('💰 Kasse') },
          ...adults.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('{0} (du)', m.display_name) : m.display_name })),
        ]}
        value={paidBy}
        onChange={setPaidBy}
      />

      {adults.length > 1 ? (
        <>
          <SectionTitle>{tr('Für wen?')}</SectionTitle>
          <Chips options={adults.map((m) => ({ key: m.id, label: m.display_name }))} value={forWhom} onChange={toggle} />
          <Chips options={SPLIT_MODES} value={mode} onChange={setMode} />
          {mode !== 'equal'
            ? ordered.map((m) => (
                <Field
                  key={m.id}
                  label={`${m.display_name} ${mode === 'percent' ? tr('in %') : tr('in CHF')}`}
                  value={values[m.id] ?? ''}
                  onChangeText={(v) => setValues((s) => ({ ...s, [m.id]: v }))}
                  keyboardType="decimal-pad"
                />
              ))
            : null}
          {amount && !preview ? (
            <ErrorText>
              {mode === 'percent'
                ? tr('Die Prozente müssen zusammen 100 ergeben.')
                : mode === 'amount'
                  ? tr('Die Beträge müssen zusammen {0} ergeben.', money2(amount))
                  : tr('Bitte mindestens eine Person wählen.')}
            </ErrorText>
          ) : null}
          {preview ? (
            <Hint>{preview.map((p) => `${adults.find((m) => m.id === p.member_id)?.display_name}: ${money2(p.amount)}`).join(' · ')}</Hint>
          ) : null}
        </>
      ) : null}

      <SectionTitle>{tr('Datum')}</SectionTitle>
      <DateStepper value={spentOn} onChange={setSpentOn} label={tr('Datum der Ausgabe')} />
      <Field label={tr('Geschäft (optional)')} value={shop} onChangeText={setShop} placeholder={tr('z. B. Migros')} maxLength={80} />

      <SectionTitle>{tr('Beleg')}</SectionTitle>
      <Card>
        {receipt ? <ThemedText type="smallBold">{`📎 ${receipt.name}`}</ThemedText> : null}
        {!receipt && existingReceipt ? (
          <Button
            title={tr('Beleg ansehen')}
            variant="ghost"
            onPress={async () => {
              const url = await signedUrl(existingReceipt);
              if (url) Linking.openURL(url);
            }}
          />
        ) : null}
        <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
          <Button title={tr('Fotografieren')} icon="plus" variant="secondary" onPress={async () => attach(await takePhoto())} />
          <Button title={tr('Datei wählen')} variant="secondary" onPress={async () => attach(await pickFile())} />
        </View>
        {scanNote ? (
          <Hint>{scanNote}</Hint>
        ) : plus.active && canScanReceipts ? (
          <Hint>{tr('Betrag, Datum und Geschäft werden automatisch vom Foto gelesen.')}</Hint>
        ) : null}
      </Card>

      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!amount || (adults.length > 1 && !preview)} />
      {params.id ? <Button title={tr('Ausgabe löschen')} variant="danger" onPress={remove} disabled={busy} /> : null}
    </Screen>
  );
}
