import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { Button, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { canCharge, DEFAULT_KWH_PRICE, DRIVES, type Drive, type Vehicle } from '@/lib/auto';
import { friendlyError } from '@/lib/errors';
import { parseMoney } from '@/lib/projects';
import { supabase, VEHICLE_COLUMNS } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** M1: Fahrzeug anlegen oder bearbeiten. */
export default function VehicleScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { household } = useHousehold();
  const kasse = !!household?.enabled_modules.includes('savings');
  const [name, setName] = useState('');
  const [drive, setDrive] = useState<Drive>('electric');
  const [plate, setPlate] = useState('');
  const [budget, setBudget] = useState('');
  const [rp, setRp] = useState(String(Math.round(DEFAULT_KWH_PRICE * 100)));
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('vehicles')
      .select(VEHICLE_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const v = data as Vehicle | null;
        if (!v) return;
        setName(v.name);
        setDrive(v.drive);
        setPlate(v.plate ?? '');
        setBudget(v.monthly_budget != null ? String(v.monthly_budget) : '');
        if (v.home_kwh_price != null) setRp(String(Math.round(Number(v.home_kwh_price) * 10000) / 100));
        setShare(v.share_to_kasse);
      });
  }, [id]);

  const budgetValue = budget.trim() ? parseMoney(budget) : null;
  const rpValue = rp.trim() ? parseMoney(rp) : null;

  async function save() {
    if (!household || !name.trim()) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      name: name.trim(),
      drive,
      plate: plate.trim() || null,
      monthly_budget: budgetValue,
      home_kwh_price: canCharge(drive) && rpValue != null ? Math.round(rpValue * 100) / 10000 : null,
      share_to_kasse: kasse && share,
    };
    const { error } = id
      ? await supabase.from('vehicles').update(row).eq('id', id)
      : await supabase.from('vehicles').insert(row);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  async function archive() {
    if (!id) return;
    setBusy(true);
    const { error } = await supabase.from('vehicles').update({ archived_at: new Date().toISOString() }).eq('id', id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? tr('Fahrzeug') : tr('Neues Fahrzeug') }} />
      <Field label={tr('Name')} value={name} onChangeText={setName} placeholder={tr('z. B. Tesla, Familienauto')} maxLength={40} autoFocus={!id} />
      <SectionTitle>{tr('Antrieb')}</SectionTitle>
      <Chips options={DRIVES.map((d) => ({ key: d.key, label: d.label }))} value={drive} onChange={setDrive} />
      <Field
        label={tr('Budget pro Monat in CHF (optional)')}
        value={budget}
        onChangeText={setBudget}
        keyboardType="decimal-pad"
        placeholder={tr('z. B. 400')}
      />
      {budget.trim() && budgetValue == null ? <ErrorText>{tr('Bitte einen Betrag wie 400 eingeben.')}</ErrorText> : null}
      {canCharge(drive) ? (
        <>
          <Field label={tr('Strompreis zuhause in Rp./kWh')} value={rp} onChangeText={setRp} keyboardType="decimal-pad" />
          <Hint>{tr('Steht auf der Stromrechnung. Schweizer Durchschnitt 2027: rund 27 Rp./kWh. Damit rechnet die App das Laden zuhause selbst aus.')}</Hint>
        </>
      ) : null}
      <Field label={tr('Kontrollschild (optional)')} value={plate} onChangeText={setPlate} placeholder={tr('z. B. ZH 123 456')} maxLength={20} autoCapitalize="characters" />
      {kasse ? (
        <ToggleRow
          label={tr('Gemeinsames Auto: Kosten auch in der Haushaltskasse')}
          description={tr('Jede Auto-Ausgabe erscheint zusätzlich in der Kasse (Mobilität, gleich aufgeteilt).')}
          value={share}
          onChange={setShare}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!name.trim() || (!!budget.trim() && budgetValue == null)} />
      {id ? <Button title={tr('Fahrzeug entfernen')} variant="danger" onPress={archive} disabled={busy} /> : null}
      {id ? <Hint>{tr('Erfasste Kosten bleiben für Export und Kasse erhalten.')}</Hint> : null}
    </Screen>
  );
}
