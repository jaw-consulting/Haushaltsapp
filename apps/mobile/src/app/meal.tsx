import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { formatDayLong } from '@/lib/format';
import { MEAL_COLUMNS, MEAL_TITLE_MAX, mealSuggestions, parseIngredients, type Meal } from '@/lib/meals';
import { addToShopping } from '@/lib/meals-store';
import { supabase } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Gericht planen oder ändern: was, wann, Zutaten. Frühere Gerichte als Vorschlag mit ihren Zutaten. */
export default function MealScreen() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const { household, me } = useHousehold();
  const today = isoDate(new Date());
  const [loaded, setLoaded] = useState(!id);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(day && day >= today ? day : today);
  const [ingredients, setIngredients] = useState('');
  const [earlier, setEarlier] = useState<Meal[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hid = household?.id;

  useEffect(() => {
    if (!hid) return;
    let alive = true;
    supabase
      .from('meals')
      .select(MEAL_COLUMNS)
      .eq('household_id', hid)
      .order('day', { ascending: false })
      .limit(200)
      .then(({ data }) => alive && setEarlier((data ?? []) as Meal[]));
    return () => {
      alive = false;
    };
  }, [hid]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    supabase
      .from('meals')
      .select(MEAL_COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        const m = data as Meal | null;
        if (!m) return setMissing(true);
        setTitle(m.title);
        setDate(m.day);
        setIngredients(m.ingredients.join(', '));
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const list = parseIngredients(ingredients);
  const valid = title.trim().length > 0 && !!household;
  const suggestions = id ? [] : mealSuggestions(earlier.filter((m) => m.id !== id), 8);

  async function save(andShop: boolean) {
    if (!valid || busy || !household) return;
    setBusy(true);
    setError(null);
    const row = { title: title.trim(), day: date, ingredients: list };
    const { error: err } = id ? await supabase.from('meals').update(row).eq('id', id) : await supabase.from('meals').insert({ ...row, household_id: household.id });
    if (!err && andShop && me && list.length) {
      try {
        await addToShopping(household.id, me.id, list);
      } catch (e) {
        setBusy(false);
        return setError(friendlyError(e));
      }
    }
    setBusy(false);
    if (err) setError(friendlyError(err));
    else router.back();
  }

  async function remove() {
    if (!id || busy) return;
    setBusy(true);
    const { error: err } = await supabase.from('meals').delete().eq('id', id);
    setBusy(false);
    if (err) setError(friendlyError(err));
    else router.back();
  }

  if (id && !loaded) return <Screen>{missing ? <Hint>{tr('Gericht nicht gefunden.')}</Hint> : null}</Screen>;

  return (
    <Screen>
      <Field label={tr('Gericht')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Spaghetti, Älplermagronen, Curry')} maxLength={MEAL_TITLE_MAX} autoFocus={!id} />
      {suggestions.length ? (
        <>
          <SectionTitle>{tr('Schon mal gekocht')}</SectionTitle>
          <Chips
            options={suggestions.map((s) => ({ key: s.title, label: s.title }))}
            value={null}
            onChange={(k) => {
              const s = suggestions.find((x) => x.title === k);
              if (!s) return;
              setTitle(s.title);
              setIngredients(s.ingredients.join(', '));
            }}
          />
        </>
      ) : null}

      <SectionTitle>{tr('Wann?')}</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Button title={tr('−1 Tag')} variant="secondary" disabled={date <= today} onPress={() => setDate(addDays(date, -1))} />
        <ThemedText style={{ flexGrow: 1, textAlign: 'center' }}>{date === today ? tr('Heute') : formatDayLong(date)}</ThemedText>
        <Button title={tr('+1 Tag')} variant="secondary" onPress={() => setDate(addDays(date, 1))} />
      </View>

      <Field
        label={tr('Zutaten')}
        value={ingredients}
        onChangeText={setIngredients}
        placeholder={tr('z. B. Spaghetti, Hackfleisch, Tomaten')}
        multiline
        maxLength={2000}
      />
      <Hint>{list.length ? tr('{0} Zutaten. Komma oder neue Zeile trennt.', list.length) : tr('Komma oder neue Zeile trennt. Gewürze im Haus einfach weglassen.')}</Hint>

      <ErrorText>{error}</ErrorText>
      {list.length ? <Button title={tr('Speichern und Zutaten einkaufen')} onPress={() => save(true)} loading={busy} disabled={!valid} /> : null}
      <Button title={tr('Speichern')} variant={list.length ? 'secondary' : 'primary'} onPress={() => save(false)} loading={busy} disabled={!valid} />
      {id ? <Button title={tr('Gericht löschen')} variant="ghost" onPress={remove} disabled={busy} /> : null}
    </Screen>
  );
}
