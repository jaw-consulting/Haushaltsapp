import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { MATERIAL_COLUMNS, materialState, parseQuantity, PHASE_COLUMNS, type Material, type Phase } from '@/lib/bauplaner';
import { friendlyError } from '@/lib/errors';
import { parseMoney } from '@/lib/projects';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

const UNITS = [tr('Stk'), 'm', 'm²', 'kg', 'l', tr('Pack')];

/** H5: Material für ein Projekt erfassen. */
export default function MaterialScreen() {
  const { projectId, id, phaseId } = useLocalSearchParams<{ projectId: string; id?: string; phaseId?: string }>();
  const { household } = useHousehold();
  const phases = useLive<Phase>('project_phases', PHASE_COLUMNS, (q) => q.eq('project_id', projectId).order('position'), [projectId]);
  const [title, setTitle] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [phase, setPhase] = useState<string | null>(phaseId ?? null);
  const [original, setOriginal] = useState<Material | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('materials')
      .select(MATERIAL_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const m = data as Material | null;
        if (!m) return;
        setOriginal(m);
        setTitle(m.title);
        setQuantity(m.quantity == null ? '' : String(Number(m.quantity)));
        setUnit(m.unit);
        setPrice(m.price == null ? '' : String(m.price));
        setPhase(m.phase_id);
      });
  }, [id]);

  const qty = parseQuantity(quantity);
  const money = price.trim() ? parseMoney(price) : null;
  const invalid = qty === undefined || (price.trim() !== '' && money === null);

  async function save(again: boolean) {
    if (!household || invalid) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      project_id: projectId,
      title: title.trim(),
      quantity: qty,
      unit,
      price: money,
      phase_id: phase,
    };
    const res = id ? await supabase.from('materials').update(row).eq('id', id) : await supabase.from('materials').insert(row);
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    if (!again) return goBack();
    setTitle('');
    setQuantity('');
    setPrice('');
  }

  async function remove() {
    if (!id) return;
    await supabase.from('materials').delete().eq('id', id);
    goBack();
  }

  async function toggleBought() {
    if (!original) return;
    const bought = original.bought_at ? null : new Date().toISOString();
    await supabase.from('materials').update({ bought_at: bought }).eq('id', original.id);
    if (original.shopping_item_id) await supabase.from('shopping_items').update({ checked_at: bought }).eq('id', original.shopping_item_id);
    goBack();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? tr('Material') : tr('Material erfassen') }} />
      <Field label={tr('Was?')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Dachlatten 24x48')} maxLength={80} autoFocus={!id} />
      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <View style={{ flex: 1 }}>
          <Field label={tr('Menge (optional)')} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="6" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={tr('Preis CHF (optional)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="36.00" />
        </View>
      </View>
      {invalid ? <ErrorText>{tr('Bitte Menge und Preis als Zahl eingeben, z. B. 6 oder 36.50.')}</ErrorText> : null}
      <SectionTitle>{tr('Einheit')}</SectionTitle>
      <Chips
        options={[...new Set([...UNITS, ...(unit ? [unit] : [])])].map((u) => ({ key: u, label: u }))}
        value={unit}
        onChange={(u) => setUnit(u === unit ? null : u)}
      />
      {phases.rows.length > 0 ? (
        <>
          <SectionTitle>{tr('Phase (optional)')}</SectionTitle>
          <Chips
            scroll
            options={phases.rows.map((p) => ({ key: p.id, label: p.title }))}
            value={phase}
            onChange={(k) => setPhase(k === phase ? null : k)}
          />
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={() => save(false)} loading={busy} disabled={!title.trim() || invalid} />
      {!id ? (
        <Button title={tr('Speichern und nächstes')} variant="secondary" onPress={() => save(true)} disabled={busy || !title.trim() || invalid} />
      ) : null}
      {original ? (
        <>
          <Hint>
            {materialState(original) === 'bought'
              ? tr('Gekauft.')
              : materialState(original) === 'listed'
                ? tr('Steht auf der Einkaufsliste.')
                : tr('Noch nicht auf der Einkaufsliste.')}
          </Hint>
          <Button title={original.bought_at ? tr('Doch nicht gekauft') : tr('Als gekauft markieren')} variant="secondary" onPress={toggleBought} />
          <Button title={tr('Löschen')} variant="danger" onPress={remove} />
        </>
      ) : null}
    </Screen>
  );
}
