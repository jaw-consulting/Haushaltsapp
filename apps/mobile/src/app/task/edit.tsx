import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { ROOMS, roomInfo, roomOf } from '@/lib/rooms';
import { Pressable, View } from 'react-native';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { supabase, TASK_COLUMNS, type Area, type Task } from '@/lib/supabase';
import {
  addDays,
  CATEGORIES,
  CATEGORY_META,
  categoryLabel,
  dueLabel,
  EFFORTS,
  isoDate,
  repeatLabel,
  type Assignment,
  type Category,
  type Effort,
  type RepeatUnit,
} from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Neues Ämtli (ohne id) oder bearbeiten (mit id). */
export default function EditTask() {
  const { id, projectId, phaseId } = useLocalSearchParams<{
    id?: string;
    projectId?: string;
    phaseId?: string;
  }>();
  const { household, members, me } = useHousehold();
  const areas = useLive<Area>('areas', 'id, household_id, name, member_id', (q) => q.order('name'));
  const today = isoDate(new Date());

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [effort, setEffort] = useState<Effort>('m');
  const [assignment, setAssignment] = useState<Assignment>(id ? 'open' : 'person');
  const [assignee, setAssignee] = useState<string | null>(id ? null : (me?.id ?? null));
  const [rotation, setRotation] = useState<string[]>([]);
  const [areaId, setAreaId] = useState<string | null>(null);
  // Bau-Teilaufgaben sind meist einmalig, Ämtli meist wiederkehrend
  const [repeatUnit, setRepeatUnit] = useState<RepeatUnit>(projectId ? 'none' : 'week');
  const [repeatEvery, setRepeatEvery] = useState(1);
  const [due, setDue] = useState<string | null>(today);
  const [original, setOriginal] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [phase, setPhase] = useState<string | null>(phaseId ?? null);
  const [room, setRoom] = useState<string | null>(null);
  const theme = useTheme();
  // H5: Teilaufgaben eines Projekts lassen sich einer Phase zuordnen
  const project = projectId ?? original?.project_id ?? null;
  const phases = useLive<{ id: string; title: string }>(
    'project_phases',
    'id, title',
    (q) => q.eq('project_id', project ?? '00000000-0000-0000-0000-000000000000').order('position'),
    [project],
  );

  useEffect(() => {
    if (!id) return;
    supabase
      .from('tasks')
      .select(TASK_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const t = data as Task | null;
        if (!t) return;
        setOriginal(t);
        setTitle(t.title);
        setCategory(t.category);
        setEffort(t.effort);
        setAssignment(t.assignment);
        setAssignee(t.stand_in_for ?? t.assignee_id);
        setRotation(t.rotation_ids);
        setAreaId(t.area_id);
        setRepeatUnit(t.repeat_unit);
        setRepeatEvery(t.repeat_every);
        setDue(t.due_on);
        setRoom(t.room ?? null);
        if (t.project_id) {
          supabase
            .from('tasks')
            .select('phase_id')
            .eq('id', t.id)
            .single()
            .then(({ data: ph }) => setPhase((ph as { phase_id: string | null } | null)?.phase_id ?? null));
        }
      });
  }, [id]);

  const valid =
    title.trim().length > 0 &&
    (assignment !== 'person' || !!assignee) &&
    (assignment !== 'rotate' || rotation.length > 0) &&
    (assignment !== 'area' || !!areaId) &&
    (repeatUnit === 'none' || !!due);

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      title: title.trim(),
      category,
      effort,
      assignment,
      assignee_id: assignment === 'person' ? assignee : null,
      rotation_ids: assignment === 'rotate' ? rotation : [],
      area_id: assignment === 'area' ? areaId : null,
      repeat_unit: repeatUnit,
      repeat_every: repeatEvery,
      due_on: due,
      ...(projectId && !id ? { module: 'renovation' as const, project_id: projectId } : {}),
      ...(project && phases.rows.length > 0 ? { phase_id: phase } : {}),
      ...(!project ? { room } : {}),
    };
    // Zuweisung nur mitschicken, wenn sie geändert wurde, damit laufende Vertretungen erhalten bleiben
    const sameAssignment =
      original &&
      original.assignment === assignment &&
      (assignment !== 'person' || (original.stand_in_for ?? original.assignee_id) === row.assignee_id) &&
      original.rotation_ids.join() === row.rotation_ids.join() &&
      original.area_id === row.area_id;
    const { assignment: _a, assignee_id: _b, rotation_ids: _c, area_id: _d, ...rest } = row;
    const { error } = id
      ? await supabase
          .from('tasks')
          .update(sameAssignment ? rest : row)
          .eq('id', id)
      : await supabase.from('tasks').insert(row);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  function toggleRotation(memberId: string) {
    setRotation((r) => (r.includes(memberId) ? r.filter((x) => x !== memberId) : [...r, memberId]));
  }

  const memberOptions = members.map((m) => ({
    key: m.id,
    label: m.id === me?.id ? tr('Ich') : m.display_name,
  }));
  // L2: "Beide" bei zwei Erwachsenen, sonst "Alle"
  const adultCount = members.filter((m) => m.share_weight > 0).length;

  // U5: Wer-Auswahl in einer Reihe: Personen direkt, dazu "Abwechselnd", "Ressort", "Noch offen"
  const whoValue = assignment === 'person' ? assignee : assignment;
  function pickWho(k: string) {
    if (k === 'rotate' || k === 'area' || k === 'open' || k === 'all') {
      setAssignment(k);
    } else {
      setAssignment('person');
      setAssignee(k);
    }
  }

  return (
    <Screen>
      <Field
        label={tr('Was ist zu tun?')}
        value={title}
        onChangeText={setTitle}
        placeholder={tr('z. B. Bad putzen')}
        maxLength={80}
        autoFocus={!id}
      />

      <SectionTitle>{tr('Wer macht es?')}</SectionTitle>
      <Chips
        options={[
          ...memberOptions,
          { key: 'rotate', label: tr('Abwechselnd') },
          ...(adultCount > 1 ? [{ key: 'all', label: adultCount === 2 ? tr('Beide') : tr('Alle') }] : []),
          ...(areas.rows.length > 0 ? [{ key: 'area', label: tr('Ressort') }] : []),
          { key: 'open', label: tr('Später') },
        ]}
        value={whoValue}
        onChange={pickWho}
      />
      {assignment === 'rotate' ? (
        <>
          <Chips options={memberOptions} value={rotation} onChange={toggleRotation} />
          <Hint>
            {rotation.length > 0
              ? tr('Reihenfolge: {0}', rotation.map((r) => members.find((m) => m.id === r)?.display_name).join(' → '))
              : tr('Wähle, wer sich abwechselt.')}
          </Hint>
        </>
      ) : null}
      {assignment === 'all' ? <Hint>{tr('Erscheint bei allen. Wer es erledigt, bekommt die Gutschrift.')}</Hint> : null}
      {assignment === 'area' ? (
        <Chips
          options={areas.rows.map((a) => ({
            key: a.id,
            label: `${a.name} (${members.find((m) => m.id === a.member_id)?.display_name ?? tr('niemand')})`,
          }))}
          value={areaId}
          onChange={setAreaId}
        />
      ) : null}

      {project && phases.rows.length > 0 ? (
        <>
          <SectionTitle>{tr('Phase')}</SectionTitle>
          <Chips
            scroll
            options={phases.rows.map((p) => ({ key: p.id, label: p.title }))}
            value={phase}
            onChange={(k) => setPhase(k === phase ? null : k)}
          />
        </>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />

      <Pressable
        onPress={() => setMore((m) => !m)}
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        style={{ minHeight: 48, justifyContent: 'center' }}>
        <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>
          {more
            ? tr('Weniger Optionen')
            : tr(
                'Mehr Optionen ({0}, {1}, {2})',
                repeatLabel(repeatUnit, repeatEvery),
                due ? dueLabel(due, today) : tr('ohne Datum'),
                categoryLabel(category),
              )}
        </ThemedText>
      </Pressable>
      {more ? (
        <>
          <SectionTitle>{tr('Kategorie')}</SectionTitle>
          <Chips
            options={CATEGORIES.map((c) => ({
              key: c.key,
              label: `${CATEGORY_META[c.key].icon} ${c.label}`,
            }))}
            value={category}
            onChange={setCategory}
          />

          {!project ? (
            <>
              <SectionTitle>{tr('Raum')}</SectionTitle>
              <Chips
                scroll
                options={[
                  { key: 'auto', label: tr('Automatisch ({0})', roomInfo(roomOf({ title, category })).label) },
                  ...ROOMS.map((r) => ({ key: r.key, label: `${r.emoji} ${r.label}` })),
                ]}
                value={room ?? 'auto'}
                onChange={(k) => setRoom(k === 'auto' ? null : k)}
              />
            </>
          ) : null}

          <SectionTitle>{tr('Aufwand')}</SectionTitle>
          <Chips options={EFFORTS} value={effort} onChange={setEffort} />

          <SectionTitle>{tr('Wie oft?')}</SectionTitle>
          <Chips
            options={[
              { key: 'none', label: tr('Einmalig') },
              { key: 'day', label: tr('Täglich') },
              { key: 'week', label: tr('Wöchentlich') },
              { key: 'month', label: tr('Monatlich') },
            ]}
            value={repeatUnit}
            onChange={setRepeatUnit}
          />
          {repeatUnit !== 'none' ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.three,
              }}>
              <Button title="−" variant="secondary" onPress={() => setRepeatEvery((n) => Math.max(1, n - 1))} />
              <ThemedText>{`alle ${repeatEvery} ${{ day: 'Tag(e)', week: 'Woche(n)', month: 'Monat(e)' }[repeatUnit]}`}</ThemedText>
              <Button title="+" variant="secondary" onPress={() => setRepeatEvery((n) => Math.min(52, n + 1))} />
            </View>
          ) : null}

          <SectionTitle>{repeatUnit === 'none' ? tr('Bis wann?') : tr('Nächstes Mal')}</SectionTitle>
          <Chips
            options={[
              ...(repeatUnit === 'none' ? [{ key: 'none', label: tr('Ohne Datum') }] : []),
              { key: today, label: tr('Heute') },
              { key: addDays(today, 1), label: tr('Morgen') },
              { key: addDays(today, 7), label: tr('In einer Woche') },
            ]}
            value={due ?? 'none'}
            onChange={(k) => setDue(k === 'none' ? null : k)}
          />
          {due ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.three,
              }}>
              <Button title={tr('−1 Tag')} variant="secondary" onPress={() => setDue((d) => addDays(d ?? today, -1))} />
              <ThemedText>{dueLabel(due, today)}</ThemedText>
              <Button title={tr('+1 Tag')} variant="secondary" onPress={() => setDue((d) => addDays(d ?? today, 1))} />
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
