import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { SectionTitle } from '@/components/controls';
import { Button, ErrorText, Field, Screen, ToggleRow } from '@/components/ui';
import { type VehicleTrip } from '@/lib/auto';
import { friendlyError } from '@/lib/errors';
import { parseMoney } from '@/lib/projects';
import { supabase, VEHICLE_TRIP_COLUMNS } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** M5: Fahrtenbuch, einfach: Datum, km, Zweck. */
export default function TripScreen() {
  const params = useLocalSearchParams<{ vehicle: string; id?: string }>();
  const { household } = useHousehold();
  const [tripOn, setTripOn] = useState(isoDate(new Date()));
  const [kmText, setKmText] = useState('');
  const [purpose, setPurpose] = useState('');
  const [business, setBusiness] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    supabase
      .from('vehicle_trips')
      .select(VEHICLE_TRIP_COLUMNS)
      .eq('id', params.id)
      .single()
      .then(({ data }) => {
        const t = data as VehicleTrip | null;
        if (!t) return;
        setTripOn(t.trip_on);
        setKmText(String(t.km));
        setPurpose(t.purpose);
        setBusiness(t.business);
      });
  }, [params.id]);

  const km = parseMoney(kmText);

  async function save() {
    if (!household || !km) return;
    setBusy(true);
    const row = { household_id: household.id, vehicle_id: params.vehicle, trip_on: tripOn, km, purpose: purpose.trim(), business };
    const { error } = params.id
      ? await supabase.from('vehicle_trips').update(row).eq('id', params.id)
      : await supabase.from('vehicle_trips').insert(row);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  async function remove() {
    if (!params.id) return;
    const { error } = await supabase.from('vehicle_trips').delete().eq('id', params.id);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Geschäftsfahrt') }} />
      <Field label={tr('Zweck')} value={purpose} onChangeText={setPurpose} placeholder={tr('z. B. Kunde Müller, Bern')} maxLength={120} autoFocus={!params.id} />
      <Field label={tr('Distanz in km')} value={kmText} onChangeText={setKmText} keyboardType="decimal-pad" placeholder={tr('z. B. 84')} />
      {kmText && !km ? <ErrorText>{tr('Bitte die Distanz wie 84 oder 84.5 eingeben.')}</ErrorText> : null}
      <SectionTitle>{tr('Datum')}</SectionTitle>
      <DateStepper value={tripOn} onChange={setTripOn} label={tr('Datum der Fahrt')} />
      <ToggleRow label={tr('Geschäftlich')} value={business} onChange={setBusiness} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!km || !purpose.trim()} />
      {params.id ? <Button title={tr('Fahrt löschen')} variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
