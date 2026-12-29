import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle } from '@/components/controls';
import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { CASH_CATEGORIES, categoryInfo, money2, percentsFromPlan, previewShares, SPLIT_MODES, type CashCategory, type SplitMode, inKasse } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { canScanReceipts, scanReceipt } from '@/lib/receipt-scan';
import { supabase, CASH_PLAN_COLUMNS, HOUSEHOLD_EXPENSE_COLUMNS, type CashPlan, type ExpenseShare, type HouseholdExpense } from '@/lib/supabase';
import { useLive } from '@/hooks/use-live';
import { isoDate } from '@/lib/tasks';
import { clearDraft, draftHasContent, readDraft, writeDraft } from '@/lib/expense-draft';
import { pendingPhoto, pickFile, removeReceipt, signedUrl, takePhoto, uploadReceipt, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

const KASSE = 'kasse';

/** K2: Ausgabe in Sekunden erfassen. Parameter für K6: title, amount, category, projectExpenseId. */
export default function ExpenseScreen() {
  const params = useLocalSearchParams<{ id?: string; title?: string; amount?: string; category?: string; projectExpenseId?: string }>();
  const { household, members, me } = useHousehold();
  const plus = usePlus();
  const adults = members.filter(inKasse);
  // Neue Ausgabe: angefangenen Entwurf wiederherstellen (z. B. nach einem Neustart während der Kamera)
  const [splitOpen, setSplitOpen] = useState(false);
  const [saved] = useState(() => (!params.id && household ? readDraft(household.id) : null));
  const [amountText, setAmountText] = useState(saved?.amountText ?? params.amount ?? '');
  const [title, setTitle] = useState(saved?.title ?? params.title ?? '');
  const [category, setCategory] = useState<CashCategory>((saved?.category ?? params.category ?? 'groceries') as CashCategory);
  const [spentOn, setSpentOn] = useState(saved?.spentOn ?? isoDate(new Date()));
  // Nutzertest M9: Standard ist «du»; die Kasse erscheint nur, wenn jemand eine monatliche Einzahlung festgelegt hat
  // Wer eine Kasse mit Einzahlungen führt, zahlt meist aus der Kasse; sonst bezahlt man selbst.
  const plans = useLive<CashPlan>('cash_plans', CASH_PLAN_COLUMNS);
  const planned = plans.rows.some((p) => Number(p.amount) > 0);
  const [chosenPaidBy, setPaidBy] = useState<string | null>(saved?.paidBy ?? null);
  const paidBy = chosenPaidBy ?? (planned ? KASSE : (me?.id ?? KASSE));
  const hasKasse = planned || paidBy === KASSE;
  const [forWhom, setForWhom] = useState<string[]>(saved?.forWhom ?? adults.map((m) => m.id));
  const [mode, setMode] = useState<SplitMode>((saved?.mode ?? 'equal') as SplitMode);
  const [values, setValues] = useState<Record<string, string>>(saved?.values ?? {});
  // spec 37: eine Person übernimmt alles; ohne Wahl die, die bezahlt hat
  const [chosenTreat, setTreatBy] = useState<string | null>(saved?.treatBy ?? null);
  const treatBy = chosenTreat ?? (paidBy === KASSE ? (me?.id ?? null) : paidBy);
  const [shop, setShop] = useState(saved?.shop ?? '');
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const [existingReceipt, setExistingReceipt] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(!!saved && draftHasContent(saved));
  const cameraAt = useRef<number | null>(null);

  // Android: Foto nachliefern, falls die App während der Kamera beendet wurde
  useEffect(() => {
    if (params.id) return;
    pendingPhoto().then((f) => f && attach(f));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draft = { amountText, title, category, spentOn, paidBy, forWhom, mode, values, treatBy: chosenTreat, shop, householdId: household?.id ?? '' };
  // Jede Änderung sofort auf dem Gerät sichern
  useEffect(() => {
    if (params.id || !household) return;
    if (draftHasContent(draft) || cameraAt.current) writeDraft({ ...draft, cameraAt: cameraAt.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountText, title, category, spentOn, paidBy, forWhom, mode, values, chosenTreat, shop, household, params.id]);

  async function photo() {
    if (!params.id && household) {
      cameraAt.current = Date.now();
      writeDraft({ ...draft, cameraAt: cameraAt.current });
    }
    const f = await takePhoto();
    cameraAt.current = null;
    if (!params.id && household) {
      if (draftHasContent(draft)) writeDraft({ ...draft, cameraAt: null });
      else clearDraft();
    }
    attach(f);
  }

  function discardDraft() {
    clearDraft();
    setRestored(false);
    setAmountText(params.amount ?? '');
    setTitle(params.title ?? '');
    setCategory((params.category as CashCategory) ?? 'groceries');
    setSpentOn(isoDate(new Date()));
    setPaidBy(KASSE);
    setForWhom(adults.map((m) => m.id));
    setMode('equal');
    setSplitOpen(false);
    setTreatBy(null);
    setValues({});
    setShop('');
    setReceipt(null);
    setScanNote(null);
  }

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
      if (x.split_mode === 'treat') return setTreatBy(shares[0]?.member_id ?? null);
      if (shares.length) setForWhom(shares.map((r) => r.member_id));
      const v: Record<string, string> = {};
      for (const r of shares)
        v[r.member_id] = x.split_mode === 'percent' ? String(Math.round((Number(r.amount) / Number(x.amount)) * 100)) : String(r.amount);
      setValues(v);
    });
  }, [params.id]);

  const amount = parseMoney(amountText);
  const ordered = adults.filter((m) => forWhom.includes(m.id));
  const planSplit = percentsFromPlan(plans.rows, ordered.map((m) => m.id));
  const planSplitActive = !!planSplit && mode === 'percent' && Object.entries(planSplit).every(([k, v]) => values[k] === String(v));
  const split = mode === 'treat' ? (treatBy ? [{ member_id: treatBy, value: 1 }] : []) : ordered.map((m) => ({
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
    if (!params.id) clearDraft();
    goBack();
  }

  async function remove() {
    if (!params.id) return;
    setBusy(true);
    const { error } = await supabase.from('household_expenses').delete().eq('id', params.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    if (existingReceipt) await removeReceipt(existingReceipt);
    goBack();
  }

  const nameOf = (id: string | null) => adults.find((m) => m.id === id)?.display_name ?? '';
  const toggle = (id: string) => setForWhom((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Screen>
      <Stack.Screen options={{ title: params.id ? tr('Ausgabe') : tr('Ausgabe erfassen') }} />
      {restored ? (
        <Card>
          <Hint>{tr('Deine angefangene Ausgabe ist wieder da.')}</Hint>
          <Button title={tr('Neu beginnen')} variant="ghost" onPress={discardDraft} />
        </Card>
      ) : null}
      <Field
        label={tr('Betrag in CHF')}
        size="large"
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
          ...(hasKasse ? [{ key: KASSE, label: tr('💰 Kasse') }] : []),
          ...adults.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('{0} (du)', m.display_name) : m.display_name })),
        ]}
        value={paidBy}
        onChange={setPaidBy}
      />

      {adults.length > 1 ? (
        <>
          {/* spec 37: halb/halb, anders oder eine Person übernimmt alles */}
          <SectionTitle>{tr('Wie teilt ihr auf?')}</SectionTitle>
          <Chips
            options={[
              { key: 'equal' as const, label: adults.length === 2 ? tr('Halb/halb') : tr('Gleich') },
              { key: 'other' as const, label: tr('Anders') },
              { key: 'treat' as const, label: tr('🎁 Eine Person zahlt alles') },
            ]}
            value={mode === 'treat' ? 'treat' : mode !== 'equal' || splitOpen ? 'other' : 'equal'}
            onChange={(k) => {
              setSplitOpen(k === 'other');
              if (k !== 'other') setMode(k);
              else if (mode === 'equal' || mode === 'treat') setMode('percent');
            }}
          />
          {mode === 'treat' ? (
            <>
              <SectionTitle>{tr('Wer übernimmt alles?')}</SectionTitle>
              <Chips options={adults.map((m) => ({ key: m.id, label: m.display_name }))} value={treatBy} onChange={setTreatBy} />
              <Hint>
                {treatBy && paidBy !== KASSE && treatBy !== paidBy
                  ? tr('{0} gibt {1} den ganzen Betrag zurück. In der Monatsbilanz steht es als spendiert.', nameOf(treatBy), nameOf(paidBy))
                  : tr('Niemand muss etwas zurückzahlen. In der Monatsbilanz sehen alle, dass {0} spendiert hat.', nameOf(treatBy))}
              </Hint>
            </>
          ) : (
            <>
              <SectionTitle>{tr('Für wen?')}</SectionTitle>
              <Chips options={adults.map((m) => ({ key: m.id, label: m.display_name }))} value={forWhom} onChange={toggle} />
            </>
          )}
          {mode === 'percent' || mode === 'amount' ? <Chips options={SPLIT_MODES} value={mode} onChange={setMode} /> : null}
          {/* R14 E56: ein Tipp für die übliche Aufteilung, wie bei der monatlichen Einzahlung */}
          {planSplit && mode !== 'treat' && !planSplitActive ? (
            <Button
              title={tr('Wie die Einzahlung: {0}', ordered.filter((m) => planSplit[m.id] !== undefined).map((m) => `${m.display_name} ${planSplit[m.id]} %`).join(' · '))}
              variant="secondary"
              onPress={() => {
                setMode('percent');
                setValues(Object.fromEntries(Object.entries(planSplit).map(([k, v]) => [k, String(v)])));
              }}
            />
          ) : null}
          {mode === 'percent' || mode === 'amount'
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
          {preview && mode !== 'treat' ? (
            <Hint>{preview.map((p) => `${adults.find((m) => m.id === p.member_id)?.display_name}: ${money2(p.amount)}`).join(' · ')}</Hint>
          ) : null}
        </>
      ) : null}

      <SectionTitle>{tr('Datum')}</SectionTitle>
      <DateStepper value={spentOn} onChange={setSpentOn} label={tr('Datum der Ausgabe')} />
      <Field label={tr('Geschäft (optional)')} value={shop} onChangeText={setShop} placeholder={tr('z. B. Migros')} maxLength={80} />

      <SectionTitle>{tr('Beleg')}</SectionTitle>
      <Card>
        {receipt && receipt.mime.startsWith('image/') ? (
          <Image
            source={{ uri: receipt.uri }}
            style={{ width: 120, height: 160, borderRadius: 8 }}
            resizeMode="cover"
            accessibilityLabel={tr('Foto vom Beleg')}
          />
        ) : null}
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
        {/* Beide Wege nebeneinander statt untereinander */}
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <Button title={tr('Fotografieren')} variant="secondary" onPress={photo} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={tr('Datei wählen')} variant="secondary" onPress={async () => attach(await pickFile({ shrink: true }))} />
          </View>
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
