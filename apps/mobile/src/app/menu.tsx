import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Hint, ListGroup, ListRow, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { formatDayLong } from '@/lib/format';
import { allIngredients, MEAL_COLUMNS, mealsOn, planDays, type Meal } from '@/lib/meals';
import { addToShopping } from '@/lib/meals-store';
import { addDays, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Testkunden Runde 23, Wunsch 1: Menüplan der Woche. Sieben Tage ab heute, Zutaten mit einem Tipp auf die Einkaufsliste. */
export default function Menu() {
  const { household, me } = useHousehold();
  const today = isoDate(new Date());
  const [start, setStart] = useState(today);
  const days = planDays(start);
  const meals = useLive<Meal>('meals', MEAL_COLUMNS, (q) => q.gte('day', start).lte('day', days[6]).order('day'), [start]);
  const reload = meals.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const need = allIngredients(meals.rows);

  const dayTitle = (d: string) => (d === today ? tr('Heute') : d === addDays(today, 1) ? tr('Morgen') : formatDayLong(d).replace(/\.\d{4}$/, '.'));

  async function shop() {
    if (!household || !me || !need.length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await addToShopping(household.id, me.id, need);
      setNote(
        [
          r.added.length ? tr('{0} auf die Einkaufsliste gesetzt.', r.added.length === 1 ? tr('1 Zutat') : tr('{0} Zutaten', r.added.length)) : '',
          r.dup.length ? tr('Steht schon drauf: {0}', r.dup.join(', ')) : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button title="‹" variant="secondary" disabled={start <= today} onPress={() => setStart(addDays(start, -7) < today ? today : addDays(start, -7))} />
        <ThemedText type="smallBold">{start === today ? tr('Nächste 7 Tage') : `${formatDayLong(start).replace(/\.\d{4}$/, '.')} …`}</ThemedText>
        <Button title="›" variant="secondary" onPress={() => setStart(addDays(start, 7))} />
      </View>
      <ListGroup>
        {days.map((d) => {
          const list = mealsOn(meals.rows, d);
          if (!list.length) return <ListRow key={d} emoji="➕" title={dayTitle(d)} hint={tr('Noch nichts geplant')} onPress={() => router.push({ pathname: '/meal', params: { day: d } })} />;
          return list.map((m, i) => (
            <ListRow
              key={m.id}
              emoji="🍽️"
              title={i === 0 ? `${dayTitle(d)}: ${m.title}` : m.title}
              hint={m.ingredients.length ? m.ingredients.join(', ') : tr('Ohne Zutaten')}
              onPress={() => router.push({ pathname: '/meal', params: { id: m.id } })}
            />
          ));
        })}
      </ListGroup>
      <Button title={tr('Weiteres Gericht')} variant="secondary" onPress={() => router.push({ pathname: '/meal', params: { day: start } })} />
      {need.length ? (
        <Button title={tr('🛒 Alle Zutaten einkaufen ({0})', need.length)} onPress={shop} loading={busy} />
      ) : (
        <Hint>{tr('Plant ein Gericht und schreibt die Zutaten dazu. Mit einem Tipp kommen sie auf die Einkaufsliste.')}</Hint>
      )}
      {note ? <Hint>{note}</Hint> : null}
      <ErrorText>{error}</ErrorText>
      {note ? <Button title={tr('Zur Einkaufsliste')} variant="ghost" onPress={() => router.navigate('/shopping')} /> : null}
      <View style={{ height: Spacing.two }} />
    </Screen>
  );
}
