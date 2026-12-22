import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { DateStepper } from '@/components/bau-bits';
import { Chips, SectionTitle } from '@/components/controls';
import { Button, ErrorText, Field, Hint, Screen, ToggleRow } from '@/components/ui';
import { nextPhaseStart, PHASE_COLUMNS, type Phase } from '@/lib/bauplaner';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { addDays, daysBetween, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

const SUGGESTIONS = [tr('Planen'), tr('Material besorgen'), tr('Vorbereiten'), tr('Bauen'), tr('Aufräumen')];
const DURATIONS = [1, 3, 7, 14, 30];

/** H5: Phase anlegen oder bearbeiten (Titel, Start, Dauer, erledigt). */
export default function PhaseScreen() {
  const { projectId, id } = useLocalSearchParams<{ projectId: string; id?: string }>();
  const { household } = useHousehold();
  const today = isoDate(new Date());
  const [title, setTitle] = useState('');
  const [dated, setDated] = useState(true);
  const [start, setStart] = useState(today);
  const [days, setDays] = useState(7);
  const [done, setDone] = useState(false);
  const [doneAt, setDoneAt] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('project_phases')
      .select(PHASE_COLUMNS)
      .eq('project_id', projectId)
      .then(({ data }) => {
        const all = (data as Phase[] | null) ?? [];
        setCount(all.length);
        const p = all.find((x) => x.id === id);
        if (!id) return setStart(nextPhaseStart(all, today));
        if (!p) return;
        setTitle(p.title);
        setDated(!!p.starts_on);
        if (p.starts_on) {
          setStart(p.starts_on);
          setDays(daysBetween(p.starts_on, p.ends_on ?? p.starts_on) + 1);
        }
        setDone(!!p.done_at);
        setDoneAt(p.done_at);
      });
  }, [id, projectId, today]);

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      project_id: projectId,
      title: title.trim(),
      starts_on: dated ? start : null,
      ends_on: dated ? addDays(start, days - 1) : null,
      done_at: done ? (doneAt ?? new Date().toISOString()) : null,
      ...(id ? {} : { position: count }),
    };
    const res = id ? await supabase.from('project_phases').update(row).eq('id', id) : await supabase.from('project_phases').insert(row);
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    goBack();
  }

  async function remove() {
    if (!id) return;
    await supabase.from('project_phases').delete().eq('id', id);
    goBack();
  }

  const durationOptions = [...new Set([...DURATIONS, days])]
    .sort((a, b) => a - b)
    .map((d) => ({ key: String(d), label: d === 1 ? tr('1 Tag') : tr('{0} Tage', d) }));

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? tr('Phase') : tr('Neue Phase') }} />
      <Field label={tr('Phase')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Material besorgen')} maxLength={60} autoFocus={!id} />
      {!id && !title ? <Chips options={SUGGESTIONS.map((s) => ({ key: s, label: s }))} value={null} onChange={setTitle} /> : null}
      <ToggleRow label={tr('Mit Datum')} description={tr('Erscheint auf der Zeitachse.')} value={dated} onChange={setDated} />
      {dated ? (
        <>
          <SectionTitle>{tr('Beginnt')}</SectionTitle>
          <DateStepper label={tr('Beginn')} value={start} onChange={setStart} />
          <SectionTitle>{tr('Dauer')}</SectionTitle>
          <Chips options={durationOptions} value={String(days)} onChange={(k) => setDays(Number(k))} />
          <Hint>{tr('Bis {0}', addDays(start, days - 1)
            .split('-')
            .reverse()
            .join('.'))}</Hint>
        </>
      ) : null}
      {id ? <ToggleRow label={tr('Phase abgeschlossen')} value={done} onChange={setDone} /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!title.trim()} />
      {id ? <Button title={tr('Phase löschen')} variant="danger" onPress={remove} /> : null}
      {id ? <Hint>{tr('Teilaufgaben und Material der Phase bleiben im Projekt.')}</Hint> : null}
    </Screen>
  );
}
