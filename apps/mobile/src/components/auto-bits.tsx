import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips } from '@/components/controls';
import { usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/icons';
import { Button, Card, Hint, ListGroup, ListRow } from '@/components/ui';
import { areaColor, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import {
  budgetState,
  canCharge,
  canFuel,
  consumption,
  DRIVES,
  kindLabel,
  monthSummary,
  rappenPerKwh,
  yearSummary,
  type Vehicle,
  type VehicleCost,
  type VehicleTrip,
} from '@/lib/auto';
import { formatDayShort } from '@/lib/format';
import { addMonths, money2, monthLabel, monthStart } from '@/lib/kasse';
import { useHousehold } from '@/providers/household';
import { VEHICLE_COLUMNS, VEHICLE_COST_COLUMNS, VEHICLE_TRIP_COLUMNS } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';

/** Auftrag 21 (spec 19): Bereich "Auto" in Finanzen. M4 Monatsübersicht pro Fahrzeug. */
export function AutoSection() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const area = areaColor('vehicle', dark);
  const { household } = useHousehold();
  const plus = usePlus();
  const thisMonth = monthStart(isoDate(new Date()));
  const [month, setMonth] = useState(thisMonth);
  const vehicles = useLive<Vehicle>('vehicles', VEHICLE_COLUMNS, (q) => q.is('archived_at', null).order('created_at'));
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const vehicle = vehicles.rows.find((v) => v.id === vehicleId) ?? vehicles.rows[0] ?? null;
  const vid = vehicle?.id ?? null;

  // Ein Jahr zurück reicht für Monat, Jahr und Verbrauch
  const from = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
  const costs = useLive<VehicleCost>(
    'vehicle_costs',
    VEHICLE_COST_COLUMNS,
    (q) => (vid ? q.eq('vehicle_id', vid) : q).gte('spent_on', from).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
    [vid, from],
  );
  const trips = useLive<VehicleTrip>(
    'vehicle_trips',
    VEHICLE_TRIP_COLUMNS,
    (q) => (vid ? q.eq('vehicle_id', vid) : q).gte('trip_on', from).order('trip_on', { ascending: false }),
    [vid, from],
  );

  const rows = useMemo(() => costs.rows.filter((c) => c.vehicle_id === vid), [costs.rows, vid]);
  const tripRows = useMemo(() => trips.rows.filter((t) => t.vehicle_id === vid), [trips.rows, vid]);
  const sum = monthSummary(rows, tripRows, month);
  const year = yearSummary(rows, month);
  const budget = budgetState(sum.total, vehicle?.monthly_budget ? Number(vehicle.monthly_budget) : null);
  const per100 = vehicle ? consumption(rows, vehicle.drive === 'electric' ? 'kwh' : 'liters') : null;
  const per100kwh = vehicle?.drive === 'plugin' ? consumption(rows, 'kwh') : null;

  if (vehicles.loading) return null;

  if (!vehicle) {
    return (
      <View style={{ gap: Spacing.three }}>
        <Card>
          <View style={{ width: 64, height: 64, borderRadius: Radius.tile, backgroundColor: area.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="catCar" size={32} color={area.fg} />
          </View>
          <ThemedText type="smallBold">{tr('Autokosten im Griff')}</ThemedText>
          <Hint>
            {tr(
              'Budget pro Monat, Laden zuhause und auswärts, Tanken, Service, Versicherung. Belege fotografieren und fürs Steueramt oder die Spesen exportieren.',
            )}
          </Hint>
          <Button title={tr('Fahrzeug hinzufügen')} icon="plus" onPress={() => router.push('/auto/vehicle')} />
        </Card>
        <Hint>{tr('Nur von Hand erfasst, kein GPS. Kinder sehen das Auto nicht.')}</Hint>
      </View>
    );
  }

  const barColor = budget?.level === 'over' ? theme.overdue : budget?.level === 'warn' ? theme.joy : theme.accent;
  const monthRows = rows.filter((c) => c.spent_on.slice(0, 7) === month.slice(0, 7));
  const monthTrips = tripRows.filter((t) => t.trip_on.slice(0, 7) === month.slice(0, 7));
  const drive = DRIVES.find((d) => d.key === vehicle.drive);

  return (
    <View style={{ gap: Spacing.three }}>
      <Chips
        scroll
        options={[
          ...vehicles.rows.map((v) => ({ key: v.id, label: v.name })),
          { key: '+', label: tr('+ Fahrzeug') },
        ]}
        value={vehicle.id}
        onChange={(k) => (k === '+' ? router.push('/auto/vehicle') : setVehicleId(k))}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Button title="‹" variant="secondary" onPress={() => setMonth(addMonths(month, -1))} />
        <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'center' }}>
          {monthLabel(month)}
        </ThemedText>
        <Button title="›" variant="secondary" disabled={month >= thisMonth} onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <Card>
        <Hint>{tr('{0} · ausgegeben', `${vehicle.name} · ${drive?.label ?? ''}`)}</Hint>
        <ThemedText style={{ fontSize: 34, lineHeight: 42, fontWeight: 800, fontVariant: ['tabular-nums'] }} accessibilityLabel={tr('Ausgegeben {0}', money2(sum.total))}>
          {money2(sum.total)}
        </ThemedText>
        {budget ? (
          <>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.backgroundSelected }}>
              <View style={{ width: `${Math.min(100, budget.pct)}%`, height: 10, borderRadius: 5, backgroundColor: barColor }} />
            </View>
            <Hint>
              {budget.left >= 0
                ? tr('{0} % vom Budget {1}, noch {2}', budget.pct, money2(Number(vehicle.monthly_budget)), money2(budget.left))
                : tr('Budget {0} um {1} überschritten', money2(Number(vehicle.monthly_budget)), money2(-budget.left))}
            </Hint>
          </>
        ) : (
          <Hint>{tr('Kein Monatsbudget festgelegt.')}</Hint>
        )}
        <Hint>{tr('{0} bisher: {1} · Ø {2} pro Monat', month.slice(0, 4), money2(year.total), money2(year.perMonth))}</Hint>
        <Button title={tr('Kosten erfassen')} icon="plus" onPress={() => router.push({ pathname: '/auto/cost', params: { vehicle: vehicle.id } })} />
      </Card>

      {canCharge(vehicle.drive) ? (
        <Card>
          <ThemedText type="smallBold">{tr('Laden {0}', monthLabel(month))}</ThemedText>
          <ChargeLine label={tr('Zuhause')} t={sum.home} />
          <ChargeLine label={tr('Auswärts')} t={sum.away} />
          {sum.home.kwh + sum.away.kwh > 0 ? (
            <Hint>
              {tr(
                'Total {0} kWh, {1} % zuhause geladen',
                Math.round((sum.home.kwh + sum.away.kwh) * 10) / 10,
                Math.round((sum.home.kwh / (sum.home.kwh + sum.away.kwh)) * 100),
              )}
            </Hint>
          ) : null}
          {vehicle.drive === 'electric' && per100 ? <Hint>{tr('Verbrauch Ø {0} kWh/100 km', per100.per100)}</Hint> : null}
          {per100kwh ? <Hint>{tr('Verbrauch Ø {0} kWh/100 km', per100kwh.per100)}</Hint> : null}
        </Card>
      ) : null}
      {canFuel(vehicle.drive) && (sum.liters > 0 || per100) ? (
        <Card>
          <ThemedText type="smallBold">{tr('Tanken {0}', monthLabel(month))}</ThemedText>
          {sum.liters > 0 ? <Hint>{tr('{0} Liter', sum.liters)}</Hint> : null}
          {per100 ? <Hint>{tr('Verbrauch Ø {0} l/100 km', per100.per100)}</Hint> : null}
        </Card>
      ) : null}

      {sum.byKind.length ? (
        <ListGroup title={tr('Nach Art')}>
          {sum.byKind.map((k) => (
            <ListRow key={k.key} icon="catCar" tint="vehicle" title={k.label} right={<ThemedText type="smallBold">{money2(k.amount)}</ThemedText>} />
          ))}
        </ListGroup>
      ) : null}

      <ListGroup title={tr('Einträge {0}', monthLabel(month))}>
        {monthRows.length === 0 && !costs.loading ? (
          <ListRow title={tr('Noch keine Kosten in diesem Monat')} hint={tr('Tippe auf «Kosten erfassen»')} />
        ) : null}
        {monthRows.map((c) => (
          <ListRow
            key={c.id}
            icon="catCar"
            tint="vehicle"
            title={kindLabel(c.kind, c)}
            hint={[
              formatDayShort(c.spent_on),
              c.kwh ? `${c.kwh} kWh${c.charge_place === 'away' && rappenPerKwh(Number(c.amount), Number(c.kwh)) != null ? tr(' · {0} Rp./kWh', rappenPerKwh(Number(c.amount), Number(c.kwh))) : ''}` : '',
              c.liters ? `${c.liters} l` : '',
              c.business ? tr('geschäftlich') : '',
              c.receipt_path ? tr('Beleg') : '',
              c.note ?? '',
            ]
              .filter(Boolean)
              .join(' · ')}
            right={<ThemedText type="smallBold">{money2(Number(c.amount))}</ThemedText>}
            onPress={() => router.push({ pathname: '/auto/cost', params: { vehicle: vehicle.id, id: c.id } })}
          />
        ))}
      </ListGroup>

      <ListGroup title={tr('Fahrtenbuch')}>
        <ListRow
          icon="plus"
          title={tr('Geschäftsfahrt erfassen')}
          hint={sum.businessKm ? tr('{0} km geschäftlich in diesem Monat', sum.businessKm) : tr('Für Aussendienst, Spesen und Steuern')}
          onPress={() => router.push({ pathname: '/auto/trip', params: { vehicle: vehicle.id } })}
        />
        {monthTrips.map((t) => (
          <ListRow
            key={t.id}
            icon="list"
            tint="vehicle"
            title={t.purpose}
            hint={formatDayShort(t.trip_on)}
            right={<ThemedText type="smallBold">{`${Number(t.km).toFixed(1)} km`}</ThemedText>}
            onPress={() => router.push({ pathname: '/auto/trip', params: { vehicle: vehicle.id, id: t.id } })}
          />
        ))}
      </ListGroup>

      <ListGroup>
        <ListRow
          icon="download"
          title={plus.active ? tr('Export für Steuern und Spesen') : tr('Export für Steuern und Spesen (Plus)')}
          hint={tr('Monat oder Jahr, als Excel (CSV) oder PDF')}
          onPress={plus.withPlus(() => router.push({ pathname: '/auto/export', params: { month } }))}
        />
        {household?.enabled_modules.includes('renovation') ? (
          <ListRow icon="hammer" tint="vehicle" title={tr('Umbau oder Ausbau planen?')} hint={tr('In den Projekten, z. B. Camper-Ausbau')} onPress={() => router.push('/project/area?category=car')} />
        ) : null}
        <ListRow
          icon="edit"
          title={tr('Fahrzeug bearbeiten')}
          hint={[
            drive?.label,
            vehicle.plate,
            vehicle.monthly_budget ? tr('Budget {0}', money2(Number(vehicle.monthly_budget))) : null,
            vehicle.share_to_kasse ? tr('in der Haushaltskasse') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={() => router.push({ pathname: '/auto/vehicle', params: { id: vehicle.id } })}
        />
      </ListGroup>
      <Hint>{tr('Nur von Hand erfasst, kein GPS. Kinder sehen das Auto nicht.')}</Hint>
    </View>
  );
}

function ChargeLine({ label, t }: { label: string; t: { kwh: number; amount: number; rpPerKwh: number | null; count: number } }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two }}>
      <ThemedText type="small" style={{ flex: 1 }}>
        {t.count ? tr('{0}: {1} kWh{2}', label, t.kwh, t.rpPerKwh != null ? tr(' · Ø {0} Rp./kWh', t.rpPerKwh) : '') : `${label}: –`}
      </ThemedText>
      <ThemedText type="smallBold">{money2(t.amount)}</ThemedText>
    </View>
  );
}
