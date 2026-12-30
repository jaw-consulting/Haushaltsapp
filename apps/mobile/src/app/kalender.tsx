import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Hint, ListGroup, ListRow, Screen } from '@/components/ui';
import { WeekPlanRow } from '@/components/week-plan-row';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useWeek } from '@/hooks/use-week';
import { tr } from '@/i18n';
import { eventsOn, timeLabel, whoLabel } from '@/lib/events';
import { formatDayLong } from '@/lib/format';
import { MEAL_COLUMNS, mealsOn, type Meal } from '@/lib/meals';
import { addDays, isoDate } from '@/lib/tasks';
import { weekPlan } from '@/lib/week-plan';
import { useHousehold } from '@/providers/household';

const SHOW_TASKS = 5;

/**
 * spec 28: «Woche» als leichter Familienkalender. Sieben Tage ab heute: Termine, wer weg ist, fällige Ämtli.
 * Termine gehören allen im Haushalt.
 */
export default function Kalender() {
  const { members } = useHousehold();
  const today = isoDate(new Date());
  const [start, setStart] = useState(today);
  const { tasks, absences, events, deliveries } = useWeek(start);
  const meals = useLive<Meal>('meals', MEAL_COLUMNS, (q) => q.gte('day', start).lte('day', addDays(start, 6)), [start]);
  // nach «Termin eintragen» sofort frisch, auch wenn Realtime hängt
  const reloadEvents = events.reload;
  const reloadAbsences = absences.reload;
  useFocusEffect(
    useCallback(() => {
      reloadEvents();
      reloadAbsences();
    }, [reloadEvents, reloadAbsences]),
  );
  const nameOf = (id: string) => members.find((m) => m.id === id)?.display_name;
  const days = weekPlan(tasks.rows, members, absences.rows, start, today);

  const dayTitle = (d: string) =>
    d === today ? tr('Heute') : d === addDays(today, 1) ? tr('Morgen') : formatDayLong(d).replace(/\.\d{4}$/, '.');

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button title="‹" variant="secondary" disabled={start <= today} onPress={() => setStart(addDays(start, -7) < today ? today : addDays(start, -7))} />
        <ThemedText type="smallBold">{start === today ? tr('Nächste 7 Tage') : `${formatDayLong(start).replace(/\.\d{4}$/, '.')} …`}</ThemedText>
        <Button title="›" variant="secondary" onPress={() => setStart(addDays(start, 7))} />
      </View>
      <Button title={tr('Termin eintragen')} onPress={() => router.push({ pathname: '/event', params: { day: start } })} />

      {days.map((d) => {
        const evs = eventsOn(events.rows, d.date);
        const shown = d.items.slice(0, SHOW_TASKS);
        const food = mealsOn(meals.rows, d.date);
        // W1: Online bestellt, kommt an diesem Tag
        const parcels = deliveries.rows.filter((p) => p.delivery_on === d.date);
        return (
          <ListGroup key={d.date} title={dayTitle(d.date)}>
            {evs.map((e) => (
              <ListRow
                key={e.id}
                emoji="🗓️"
                title={e.title}
                hint={[timeLabel(e.starts_at) || tr('Ganzer Tag'), whoLabel(e, nameOf)].join(' · ')}
                onPress={() => router.push({ pathname: '/event', params: { id: e.id } })}
              />
            ))}
            {food.length ? (
              <ListRow emoji="🍽️" title={food.map((m) => m.title).join(', ')} hint={tr('Menüplan')} onPress={() => router.push('/menu')} />
            ) : null}
            {parcels.length ? (
              <ListRow
                emoji="📦"
                title={parcels.map((p) => p.title).join(', ')}
                hint={parcels.length === 1 ? tr('Paket kommt') : tr('{0} Pakete kommen', parcels.length)}
                onPress={() => router.navigate('/shopping')}
              />
            ) : null}
            {d.away.length ? <ListRow emoji="✈️" title={tr('Weg: {0}', d.away.join(', '))} onPress={() => router.push('/absence')} /> : null}
            {shown.length ? (
              <ListRow
                emoji="🧹"
                title={shown.map((i) => i.title).join(', ') + (d.items.length > shown.length ? ' ' + tr('und {0} weitere', d.items.length - shown.length) : '')}
                hint={d.items.length === 1 ? tr('1 Ämtli') : tr('{0} Ämtli', d.items.length)}
                onPress={() => router.navigate('/tasks')}
              />
            ) : null}
            {!evs.length && !food.length && !parcels.length && !d.away.length && !shown.length ? (
              <View style={{ padding: Spacing.three }}>
                <Hint>{tr('Nichts geplant')}</Hint>
              </View>
            ) : null}
          </ListGroup>
        );
      })}
      <WeekPlanRow />
    </Screen>
  );
}
