import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { EVENT_COLUMNS, parseTime, timeLabel, type HouseEvent } from '@/lib/events';
import { formatDayLong } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** spec 28 W2: Termin eintragen oder ändern. Was, Tag, Zeit (freiwillig), für wen (leer = alle). */
export default function EventScreen() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const { household, members } = useHousehold();
  const today = isoDate(new Date());
  const [loaded, setLoaded] = useState(!id);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(day && day >= today ? day : today);
  const [time, setTime] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        const e = data as HouseEvent | null;
        if (!e) {
          setMissing(true);
          return;
        }
        setTitle(e.title);
        setDate(e.starts_on);
        setTime(timeLabel(e.starts_at));
        setWho(e.member_ids);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const parsed = time.trim() ? parseTime(time) : null;
  const timeBad = !!time.trim() && !parsed;
  const valid = title.trim().length > 0 && !timeBad && !!household;

  const save = async () => {
    if (!valid || busy || !household) return;
    setBusy(true);
    setError(null);
    const row = { title: title.trim(), starts_on: date, starts_at: parsed, member_ids: who };
    const { error: err } = id
      ? await supabase.from('events').update(row).eq('id', id)
      : await supabase.from('events').insert({ ...row, household_id: household.id });
    setBusy(false);
    if (err) setError(friendlyError(err));
    else router.back();
  };

  const remove = async () => {
    if (!id || busy) return;
    setBusy(true);
    const { error: err } = await supabase.from('events').delete().eq('id', id);
    setBusy(false);
    if (err) setError(friendlyError(err));
    else router.back();
  };

  if (id && !loaded) return <Screen>{missing ? <Hint>{tr('Termin nicht gefunden.')}</Hint> : null}</Screen>;

  const quick = [today, addDays(today, 1), addDays(today, 2)];
  return (
    <Screen>
      <Field label={tr('Was?')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Zahnarzt, Elternabend, Training')} maxLength={80} autoFocus={!id} />

      <SectionTitle>{tr('Wann?')}</SectionTitle>
      <Chips
        options={[
          { key: today, label: tr('Heute') },
          { key: addDays(today, 1), label: tr('Morgen') },
          { key: addDays(today, 2), label: tr('Übermorgen') },
        ]}
        value={quick.includes(date) ? date : null}
        onChange={setDate}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Button title={tr('−1 Tag')} variant="secondary" disabled={date <= today} onPress={() => setDate(addDays(date, -1))} />
        <ThemedText style={{ flexGrow: 1, textAlign: 'center' }}>{formatDayLong(date)}</ThemedText>
        <Button title={tr('+1 Tag')} variant="secondary" onPress={() => setDate(addDays(date, 1))} />
        <Button title={tr('+1 Woche')} variant="secondary" onPress={() => setDate(addDays(date, 7))} />
      </View>
      <Field
        label={tr('Zeit (freiwillig)')}
        value={time}
        onChangeText={setTime}
        placeholder={tr('z. B. 14:30, leer = ganzer Tag')}
        keyboardType="numbers-and-punctuation"
        maxLength={8}
      />
      {timeBad ? <ErrorText>{tr('Bitte die Zeit so eingeben: 14:30')}</ErrorText> : null}

      <SectionTitle>{tr('Für wen?')}</SectionTitle>
      <Chips
        options={members.map((m) => ({ key: m.id, label: m.display_name }))}
        value={who}
        onChange={(k) => setWho((w) => (w.includes(k) ? w.filter((x) => x !== k) : [...w, k]))}
      />
      <Hint>{who.length ? tr('Nur die Gewählten') : tr('Niemand gewählt: gilt für alle')}</Hint>

      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={id ? tr('Speichern') : tr('Termin eintragen')} onPress={save} loading={busy} disabled={!valid} />
      {id ? <Button title={tr('Termin löschen')} variant="ghost" onPress={remove} disabled={busy} /> : null}
    </Screen>
  );
}
