import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle, Segment } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import {
  canCharge,
  canFuel,
  COST_KINDS,
  homeChargeCost,
  kindLabel,
  rappenPerKwh,
  type ChargePlace,
  type CostKind,
  type Vehicle,
  type VehicleCost,
} from '@/lib/auto';
import { friendlyError } from '@/lib/errors';
import { money2 } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { supabase, VEHICLE_COLUMNS, VEHICLE_COST_COLUMNS } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { pickFile, removeReceipt, signedUrl, takePhoto, uploadReceipt, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

const KASSE = 'kasse';
type Energy = 'home' | 'away' | 'fuel';

/** M2/M3: Autokosten in Sekunden erfassen. Laden zuhause rechnet sich aus kWh × Strompreis. */
export default function CostScreen() {
  const params = useLocalSearchParams<{ vehicle: string; id?: string }>();
  const { household, members, me } = useHousehold();
  const adults = members.filter((m) => m.user_id);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [kind, setKind] = useState<CostKind>('energy');
  const [energy, setEnergy] = useState<Energy>('home');
  const [amountText, setAmountText] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [kwhText, setKwhText] = useState('');
  const [litersText, setLitersText] = useState('');
  const [odoText, setOdoText] = useState('');
  const [spentOn, setSpentOn] = useState(isoDate(new Date()));
  const [business, setBusiness] = useState(false);
  const [note, setNote] = useState('');
  const [paidBy, setPaidBy] = useState<string>(me?.id ?? KASSE);
  const [receipt, setReceipt] = useState<PickedFile | null>(null);
  const [existingReceipt, setExistingReceipt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.vehicle) return;
    supabase
      .from('vehicles')
      .select(VEHICLE_COLUMNS)
      .eq('id', params.vehicle)
      .single()
      .then(({ data }) => {
        const v = data as Vehicle | null;
        setVehicle(v);
        if (v && !params.id) setEnergy(canCharge(v.drive) ? 'home' : 'fuel');
      });
  }, [params.vehicle, params.id]);

  useEffect(() => {
    if (!params.id) return;
    supabase
      .from('vehicle_costs')
      .select(VEHICLE_COST_COLUMNS)
      .eq('id', params.id)
      .single()
      .then(({ data }) => {
        const c = data as VehicleCost | null;
        if (!c) return;
        setKind(c.kind);
        setEnergy(c.charge_place ?? 'fuel');
        setAmountText(String(c.amount));
        setAmountTouched(true);
        setKwhText(c.kwh != null ? String(c.kwh) : '');
        setLitersText(c.liters != null ? String(c.liters) : '');
        setOdoText(c.odometer != null ? String(c.odometer) : '');
        setSpentOn(c.spent_on);
        setBusiness(c.business);
        setNote(c.note ?? '');
        setPaidBy(c.paid_by ?? KASSE);
        setExistingReceipt(c.receipt_path);
      });
  }, [params.id]);

  const isEnergy = kind === 'energy';
  const charging = isEnergy && energy !== 'fuel';
  const kwh = kwhText.trim() ? parseMoney(kwhText) : null;
  const liters = litersText.trim() ? parseMoney(litersText) : null;
  const odometer = odoText.trim() ? Math.round(Number(odoText.replace(/['’\s]/g, ''))) : null;
  const odoBad = odoText.trim() !== '' && !(odometer != null && odometer >= 0 && Number.isFinite(odometer));
  const homePrice = vehicle?.home_kwh_price != null ? Number(vehicle.home_kwh_price) : null;
  const autoHome = charging && energy === 'home' && kwh ? homeChargeCost(kwh, homePrice) : null;

  // Laden zuhause: Betrag aus kWh, solange niemand ihn selbst geändert hat
  const shownAmount = !amountTouched && autoHome != null ? autoHome.toFixed(2) : amountText;
  const amount = parseMoney(shownAmount) ?? (shownAmount.trim() === '0' ? 0 : null);
  const rp = charging && energy === 'away' && amount != null && kwh ? rappenPerKwh(amount, kwh) : null;
  const valid = amount != null && (!charging || !!kwh) && !odoBad;

  async function attach(file: PickedFile | null) {
    if (file) setReceipt(file);
  }

  async function save() {
    if (!household || !vehicle || amount == null) return;
    setBusy(true);
    setError(null);
    let path: string | null = null;
    if (receipt) {
      const up = await uploadReceipt(household.id, receipt, 'auto');
      if (up.error) {
        setBusy(false);
        return setError(friendlyError(up.error));
      }
      path = up.path;
    }
    const place: ChargePlace | null = charging ? (energy as ChargePlace) : null;
    const { error } = await supabase.rpc('save_vehicle_cost', {
      p_vehicle_id: vehicle.id,
      p_kind: kind,
      p_amount: amount,
      p_spent_on: spentOn,
      p_odometer: odometer,
      p_kwh: charging ? kwh : null,
      p_liters: isEnergy && energy === 'fuel' ? liters : null,
      p_charge_place: place,
      p_business: business,
      p_note: note.trim() || null,
      p_receipt_path: path,
      p_paid_by: paidBy === KASSE ? null : paidBy,
      p_kasse_title: `${vehicle.name}: ${kindLabel(kind, isEnergy ? { charge_place: place } : null)}`,
      p_id: params.id ?? null,
    });
    setBusy(false);
    if (error) {
      if (path) await removeReceipt(path);
      return setError(friendlyError(error));
    }
    if (path && existingReceipt) await removeReceipt(existingReceipt);
    goBack();
  }

  async function remove() {
    if (!params.id) return;
    setBusy(true);
    const { error } = await supabase.from('vehicle_costs').delete().eq('id', params.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    if (existingReceipt) await removeReceipt(existingReceipt);
    goBack();
  }

  if (!vehicle) return <Screen>{null}</Screen>;

  const energyOptions: { key: Energy; label: string }[] = [
    ...(canCharge(vehicle.drive)
      ? [
          { key: 'home' as const, label: tr('Zuhause') },
          { key: 'away' as const, label: tr('Auswärts') },
        ]
      : []),
    ...(canFuel(vehicle.drive) ? [{ key: 'fuel' as const, label: tr('Tanken') }] : []),
  ];

  return (
    <Screen>
      <Stack.Screen options={{ title: params.id ? tr('Autokosten') : tr('Kosten erfassen: {0}', vehicle.name) }} />
      <SectionTitle>{tr('Art')}</SectionTitle>
      <Chips
        scroll
        options={COST_KINDS.map((k) => ({
          key: k.key,
          label: k.key === 'energy' ? (canCharge(vehicle.drive) ? (canFuel(vehicle.drive) ? tr('Laden / Tanken') : tr('Laden')) : tr('Tanken')) : k.label,
        }))}
        value={kind}
        onChange={setKind}
      />
      {isEnergy && energyOptions.length > 1 ? <Segment options={energyOptions} value={energy} onChange={setEnergy} /> : null}

      {charging ? (
        <Field label={tr('Geladen in kWh')} value={kwhText} onChangeText={setKwhText} keyboardType="decimal-pad" placeholder={tr('z. B. 42')} autoFocus={!params.id} />
      ) : null}
      {isEnergy && energy === 'fuel' ? (
        <Field label={tr('Liter (optional)')} value={litersText} onChangeText={setLitersText} keyboardType="decimal-pad" placeholder={tr('z. B. 45')} />
      ) : null}

      <Field
        label={tr('Betrag in CHF')}
        size="large"
        value={shownAmount}
        onChangeText={(v) => {
          setAmountText(v);
          setAmountTouched(true);
        }}
        keyboardType="decimal-pad"
        placeholder="0.00"
        autoFocus={!params.id && !charging}
      />
      {shownAmount && amount == null ? <ErrorText>{tr('Bitte einen Betrag wie 47.85 eingeben.')}</ErrorText> : null}
      {charging && energy === 'home' ? (
        homePrice != null ? (
          <Hint>
            {tr('Berechnet mit {0} Rp./kWh aus den Fahrzeug-Einstellungen.', Math.round(homePrice * 10000) / 100)}
            {amountTouched && autoHome != null && amount !== autoHome ? tr(' Vorschlag: {0}.', money2(autoHome)) : ''}
          </Hint>
        ) : (
          <Hint>{tr('Tipp: Strompreis beim Fahrzeug hinterlegen, dann rechnet die App selbst.')}</Hint>
        )
      ) : null}
      {rp != null ? <Hint>{tr('Das sind {0} Rp./kWh.', rp)}</Hint> : null}
      {charging && !kwh && kwhText.trim() ? <ErrorText>{tr('Bitte die kWh wie 42.5 eingeben.')}</ErrorText> : null}

      <SectionTitle>{tr('Datum')}</SectionTitle>
      <DateStepper value={spentOn} onChange={setSpentOn} label={tr('Datum der Ausgabe')} />
      <Field
        label={tr('km-Stand (optional)')}
        value={odoText}
        onChangeText={setOdoText}
        keyboardType="number-pad"
        placeholder={tr('für den Verbrauch pro 100 km')}
      />
      {odoBad ? <ErrorText>{tr('Bitte den km-Stand als Zahl eingeben.')}</ErrorText> : null}
      <ToggleRow
        label={tr('Geschäftlich')}
        description={tr('Für Spesen, Aussendienst oder die eigene Firma. Erscheint im Export.')}
        value={business}
        onChange={setBusiness}
      />
      <Field label={tr('Notiz (optional)')} value={note} onChangeText={setNote} placeholder={tr('z. B. Kunde Bern, Winterreifen')} maxLength={200} />

      {vehicle.share_to_kasse && adults.length ? (
        <>
          <SectionTitle>{tr('Bezahlt von')}</SectionTitle>
          <Chips
            options={[
              { key: KASSE, label: tr('💰 Kasse') },
              ...adults.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('{0} (du)', m.display_name) : m.display_name })),
            ]}
            value={paidBy}
            onChange={setPaidBy}
          />
          <Hint>{tr('Wird auch in der Haushaltskasse gebucht und gleich aufgeteilt.')}</Hint>
        </>
      ) : null}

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
        <Hint>{tr('Quittung oder Rechnung als Foto oder PDF. Bleibt privat im Haushalt.')}</Hint>
      </Card>

      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />
      {params.id ? <Button title={tr('Eintrag löschen')} variant="danger" onPress={remove} disabled={busy} /> : null}
    </Screen>
  );
}
