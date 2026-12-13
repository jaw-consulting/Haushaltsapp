import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { EXPENSE_KINDS, parseMoney, type ExpenseKind } from '@/lib/projects';
import { supabase, type Contact, type Expense } from '@/lib/supabase';
import { pickFile, takePhoto, uploadAttachment, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';

/** F12/A6: Kosten mit Foto der Rechnung oder Offerte erfassen. */
export default function ExpenseScreen() {
  const { projectId, id } = useLocalSearchParams<{ projectId: string; id?: string }>();
  const { household } = useHousehold();
  const contacts = useLive<Contact>('contacts', 'id, household_id, name, trade, phone, email, notes', (q) => q.order('name'));
  const [kind, setKind] = useState<ExpenseKind>('invoice');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [contactId, setContactId] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('expenses')
      .select('id, project_id, kind, title, amount, spent_on, contact_id, paid')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const e = data as Expense | null;
        if (!e) return;
        setKind(e.kind);
        setTitle(e.title);
        setAmount(String(e.amount));
        setContactId(e.contact_id);
        setPaid(e.paid);
      });
  }, [id]);

  const value = parseMoney(amount);

  async function save() {
    if (!household || value === null) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      project_id: projectId,
      kind,
      title: title.trim(),
      amount: value,
      contact_id: contactId,
      paid,
    };
    const res = id
      ? await supabase.from('expenses').update(row).eq('id', id).select('id').single()
      : await supabase.from('expenses').insert(row).select('id').single();
    if (res.error) {
      setBusy(false);
      return setError(friendlyError(res.error));
    }
    if (file) {
      const upErr = await uploadAttachment(household.id, projectId, (res.data as { id: string }).id, file);
      if (upErr) {
        setBusy(false);
        return setError(`Gespeichert, aber der Beleg konnte nicht hochgeladen werden: ${friendlyError(upErr)}`);
      }
    }
    setBusy(false);
    router.back();
  }

  async function remove() {
    if (!id) return;
    await supabase.from('expenses').delete().eq('id', id);
    router.back();
  }

  return (
    <Screen>
      <Chips options={EXPENSE_KINDS} value={kind} onChange={setKind} />
      <Hint>
        {kind === 'offer' ? 'Offerten zählen nicht als Ausgabe, sie zeigen, was geplant ist.' : 'Zählt zu den effektiven Kosten.'}
      </Hint>
      <Field label="Wofür?" value={title} onChangeText={setTitle} placeholder="z. B. Schrauben und Haken" maxLength={120} />
      <Field label="Betrag in CHF" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="49.90" />
      {amount && value === null ? <ErrorText>Bitte einen Betrag wie 49.90 eingeben.</ErrorText> : null}
      {contacts.rows.length > 0 ? (
        <>
          <SectionTitle>Firma (optional)</SectionTitle>
          <Chips
            scroll
            options={contacts.rows.map((c) => ({ key: c.id, label: c.name }))}
            value={contactId}
            onChange={(k) => setContactId(k === contactId ? null : k)}
          />
        </>
      ) : null}
      {kind !== 'offer' ? <ToggleRow label="Bezahlt" value={paid} onChange={setPaid} /> : null}

      <SectionTitle>Beleg</SectionTitle>
      {file ? (
        <ThemedText>{`📎 ${file.name}`}</ThemedText>
      ) : (
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <Button title="Foto machen" variant="secondary" onPress={async () => setFile(await takePhoto())} />
          <Button title="Datei wählen" variant="secondary" onPress={async () => setFile(await pickFile())} />
        </View>
      )}

      <ErrorText>{error}</ErrorText>
      <Button title="Speichern" onPress={save} loading={busy} disabled={!title.trim() || value === null} />
      {id && household?.enabled_modules.includes('savings') && value ? (
        <Button
          title="Als Haushaltsausgabe übernehmen"
          variant="secondary"
          onPress={async () => {
            // K6: schon übernommen? Dann die bestehende Ausgabe öffnen
            const { data } = await supabase.from('household_expenses').select('id').eq('project_expense_id', id).maybeSingle();
            const existing = (data as { id: string } | null)?.id;
            router.push(
              existing
                ? { pathname: '/kasse/expense', params: { id: existing } }
                : {
                    pathname: '/kasse/expense',
                    params: { title: title.trim(), amount: String(value), category: 'renovation', projectExpenseId: id },
                  },
            );
          }}
        />
      ) : null}
      {id ? <Button title="Löschen" variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
