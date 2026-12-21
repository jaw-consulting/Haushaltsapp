import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { SectionTitle, Segment } from '@/components/controls';
import { PlusNotice, usePlus } from '@/components/plus-bits';
import { Button, ErrorText, Hint, Screen } from '@/components/ui';
import { exportCsv, exportHtml, periodTitle, type Vehicle, type VehicleCost, type VehicleTrip } from '@/lib/auto';
import { friendlyError } from '@/lib/errors';
import { monthEnd, monthStart } from '@/lib/kasse';
import { sharePdf, shareText } from '@/lib/share-file';
import { supabase, VEHICLE_COLUMNS, VEHICLE_COST_COLUMNS, VEHICLE_TRIP_COLUMNS } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** M6 (Plus): Autokosten und Fahrtenbuch für Steuern und Spesen exportieren. */
export default function AutoExport() {
  const params = useLocalSearchParams<{ month?: string }>();
  const { household } = useHousehold();
  const plus = usePlus();
  const month = params.month ?? monthStart(isoDate(new Date()));
  const [period, setPeriod] = useState<'month' | 'year'>('year');
  const [scope, setScope] = useState<'business' | 'all'>('business');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!household) throw new Error(tr('Haushalt nicht gefunden.'));
    const from = period === 'year' ? `${month.slice(0, 4)}-01-01` : month;
    const to = period === 'year' ? `${month.slice(0, 4)}-12-31` : monthEnd(month);
    const [v, c, t] = await Promise.all([
      supabase.from('vehicles').select(VEHICLE_COLUMNS).eq('household_id', household.id),
      supabase.from('vehicle_costs').select(VEHICLE_COST_COLUMNS).eq('household_id', household.id).gte('spent_on', from).lte('spent_on', to),
      supabase.from('vehicle_trips').select(VEHICLE_TRIP_COLUMNS).eq('household_id', household.id).gte('trip_on', from).lte('trip_on', to),
    ]);
    const err = v.error ?? c.error ?? t.error;
    if (err) throw err;
    return {
      household: household.name,
      title: periodTitle(period, month),
      onlyBusiness: scope === 'business',
      vehicles: (v.data as Vehicle[]) ?? [],
      costs: (c.data as VehicleCost[]) ?? [],
      trips: (t.data as VehicleTrip[]) ?? [],
    };
  }

  const fileBase = `Autokosten-${period === 'year' ? month.slice(0, 4) : month.slice(0, 7)}${scope === 'business' ? '-geschaeftlich' : ''}`;

  async function run(kind: 'csv' | 'pdf') {
    setBusy(kind);
    setError(null);
    try {
      const input = await load();
      if (kind === 'csv') await shareText(`${fileBase}.csv`, exportCsv(input), 'text/csv');
      else await sharePdf(`${fileBase}.pdf`, exportHtml(input));
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(null);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Export für Steuern') }} />
      <PlusNotice />
      <SectionTitle>{tr('Zeitraum')}</SectionTitle>
      <Segment
        options={[
          { key: 'year', label: tr('Jahr {0}', month.slice(0, 4)) },
          { key: 'month', label: periodTitle('month', month) },
        ]}
        value={period}
        onChange={setPeriod}
      />
      <SectionTitle>{tr('Welche Einträge?')}</SectionTitle>
      <Segment
        options={[
          { key: 'business', label: tr('Nur geschäftlich') },
          { key: 'all', label: tr('Alles') },
        ]}
        value={scope}
        onChange={setScope}
      />
      <Hint>{tr('Enthält alle Fahrzeuge: Kosten mit kWh, Liter, km-Stand und Notiz sowie das Fahrtenbuch. Belege bleiben in der App und lassen sich einzeln öffnen.')}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Als Excel (CSV) exportieren')} icon="download" onPress={plus.withPlus(() => run('csv'))} loading={busy === 'csv'} />
      <Button title={tr('Als PDF exportieren')} icon="download" variant="secondary" onPress={plus.withPlus(() => run('pdf'))} loading={busy === 'pdf'} />
      <Hint>{tr('Ob und wie viel du abziehen kannst, entscheidet das Steueramt bzw. deine Firma. Die App liefert die Zahlen, keine Steuerberatung.')}</Hint>
    </Screen>
  );
}
