import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Chips, SectionTitle, Segment } from '@/components/controls';
import { PriorityTiles } from '@/components/priority-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { guessCategory } from '@/lib/guess';
import { LIBRARY } from '@/lib/library';
import { PRIORITIES, suggestPriority, type Priority } from '@/lib/priority';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import {
  addDays,
  CATEGORIES,
  CATEGORY_META,
  categoryLabel,
  dueLabel,
  EFFORTS,
  isoDate,
  WEEKDAY_CHIPS,
  type Category,
  type Effort,
  type RepeatUnit,
} from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';
import { rememberSaved } from '@/lib/just-saved';

/** Auftrag 19 V3: die Häufigkeiten, die man ohne Nachdenken wählt; "Eigene" für alles andere. */
type Freq = 'none' | 'day' | 'week' | 'week2' | 'month' | 'year' | 'custom';
const FREQS: { key: Freq; unit: RepeatUnit; every: number }[] = [
  { key: 'none', unit: 'none', every: 1 },
  { key: 'day', unit: 'day', every: 1 },
  { key: 'week', unit: 'week', every: 1 },
  { key: 'week2', unit: 'week', every: 2 },
  { key: 'month', unit: 'month', every: 1 },
  { key: 'year', unit: 'year', every: 1 },
];
type CustomUnit = 'day' | 'week' | 'month';

function freqOf(unit: RepeatUnit, every: number): Freq {
  return FREQS.find((f) => f.unit === unit && f.every === every)?.key ?? 'custom';
}

function toggle<T>(list: T[], x: T): T[] {
  return list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
}

/** Neues Ämtli (ohne id) oder bearbeiten (mit id). Alles Wichtige auf einem Bildschirm. */
export default function EditTask() {
  const {
    id,
    projectId,
    phaseId,
    title: titleParam,
    template: templateId,
    multi: multiParam,
  } = useLocalSearchParams<{
    id?: string;
    projectId?: string;
    phaseId?: string;
    title?: string;
    /** Vorlage aus der Bibliothek (z. B. aus dem Hilfe-Chat): füllt Name, Kategorie, Aufwand und Häufigkeit vor */
    template?: string;
    /** «1» = gleich mit mehreren Personen öffnen (aus «Person ändern») */
    multi?: string;
  }>();
  const [template] = useState(() => (templateId ? LIBRARY.find((t) => t.id === templateId) : undefined));
  const presetTitle = template?.title ?? titleParam;
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const theme = useTheme();

  const [title, setTitle] = useState(presetTitle ?? '');
  const [category, setCategory] = useState<Category>(
    () => template?.category ?? (presetTitle ? (guessCategory(presetTitle) ?? 'other') : 'other'),
  );
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [effort, setEffort] = useState<Effort>(template?.effort ?? 's');
  // spec 24: null = noch nicht selbst gewählt, dann gilt der Vorschlag aus Kategorie und Häufigkeit
  const [ownPriority, setOwnPriority] = useState<Priority | null>(null);
  // V4: keine Person = offen, eine = zuständig, mehrere = gemeinsam
  const [who, setWho] = useState<string[]>([]);
  // spec 35: «Mehrere» schaltet von einer Person auf mehrere um
  const [multi, setMulti] = useState(false);
  // Nutzertest H1: mehrere Personen gemeinsam oder der Reihe nach (in einer WG der Reihe nach als Standard)
  const [inTurn, setInTurn] = useState<boolean | null>(null);
  // Bau-Teilaufgaben sind meist einmalig, Ämtli meist wiederkehrend
  const [freq, setFreq] = useState<Freq>(template ? freqOf(template.repeat_unit, template.repeat_every) : projectId ? 'none' : 'week');
  const [customUnit, setCustomUnit] = useState<CustomUnit>(() =>
    template && (template.repeat_unit === 'day' || template.repeat_unit === 'week' || template.repeat_unit === 'month')
      ? template.repeat_unit
      : 'day',
  );
  const [customEvery, setCustomEvery] = useState(template?.repeat_every ?? 3);
  const [weekdays, setWeekdays] = useState<number[]>(template?.weekdays ?? []);
  const [due, setDue] = useState<string | null>(today);
  const [original, setOriginal] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [picking, setPicking] = useState(false);
  const [phase, setPhase] = useState<string | null>(phaseId ?? null);
  // H5: Teilaufgaben eines Projekts lassen sich einer Phase zuordnen
  const project = projectId ?? original?.project_id ?? null;
  const phases = useLive<{ id: string; title: string }>(
    'project_phases',
    'id, title',
    (q) => q.eq('project_id', project ?? '00000000-0000-0000-0000-000000000000').order('position'),
    [project],
  );
  const adults = members.filter((m) => m.share_weight > 0).map((m) => m.id);
  const adultKey = adults.join();

  useEffect(() => {
    if (!id) return;
    supabase
      .from('tasks')
      .select(TASK_COLUMNS + ', phase_id')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const t = data as unknown as (Task & { phase_id: string | null }) | null;
        if (!t) return;
        setOriginal(t);
        setTitle(t.title);
        setCategory(t.category);
        setCategoryTouched(true);
        setEffort(t.effort);
        setOwnPriority((t.priority as Priority | null | undefined) ?? null);
        const person = t.stand_in_for ?? t.assignee_id;
        if (t.assignment === 'person' && person) setWho([person]);
        else if (t.assignment === 'all' || t.assignment === 'rotate')
          setWho(t.rotation_ids.length > 0 ? t.rotation_ids : adultKey.split(',').filter(Boolean));
        else setWho([]);
        const several = t.assignment === 'all' || t.assignment === 'rotate';
        setMulti(several || multiParam === '1');
        if (!several && multiParam === '1') setWho(adultKey.split(',').filter(Boolean));
        setInTurn(t.assignment === 'rotate');
        const f = freqOf(t.repeat_unit, t.repeat_every);
        setFreq(f);
        if (f === 'custom' && (t.repeat_unit === 'day' || t.repeat_unit === 'week' || t.repeat_unit === 'month')) {
          setCustomUnit(t.repeat_unit);
          setCustomEvery(t.repeat_every);
        }
        setWeekdays(t.repeat_weekdays ?? []);
        setDue(t.due_on);
        setPhase(t.phase_id ?? null);
      });
  }, [id, adultKey, multiParam]);

  const preset = FREQS.find((f) => f.key === freq);
  const repeatUnit: RepeatUnit = preset ? preset.unit : customUnit;
  const repeatEvery = preset ? preset.every : customEvery;
  const priority = ownPriority ?? suggestPriority({ category, repeat_unit: repeatUnit, repeat_every: repeatEvery });
  const showWeekdays = repeatUnit === 'week';
  const valid = title.trim().length > 0 && (!multi || who.length > 1) && (repeatUnit === 'none' || !!due);

  function changeTitle(v: string) {
    setTitle(v);
    if (categoryTouched) return;
    setCategory(guessCategory(v) ?? 'other');
  }

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const assignment: Task['assignment'] = who.length === 0 ? 'open' : who.length === 1 ? 'person' : rotate ? 'rotate' : 'all';
    // spec 35: Wer gewählt ist, steht ausdrücklich drin (sonst sähen es auch die Kinder und später Dazukommende).
    // Nur unveränderte Ämtli «für alle Erwachsenen» aus Vorlagen behalten ihre leere Liste.
    const stillAll =
      original?.assignment === 'all' && original.rotation_ids.length === 0 && who.length === adults.length && adults.every((a) => who.includes(a));
    // Reihenfolge wie in der Mitgliederliste; wer gerade dran ist, bleibt dran
    const order = members.map((m) => m.id).filter((m) => who.includes(m));
    const current = original?.assignment === 'rotate' ? (original.stand_in_for ?? original.assignee_id) : null;
    const row = {
      household_id: household.id,
      title: title.trim(),
      category,
      effort,
      priority: ownPriority,
      assignment,
      assignee_id: assignment === 'person' ? who[0] : assignment === 'rotate' ? (current && order.includes(current) ? current : order[0]) : null,
      rotation_ids: assignment === 'rotate' ? order : assignment === 'all' && !stillAll ? order : [],
      area_id: null,
      repeat_unit: repeatUnit,
      repeat_every: repeatEvery,
      repeat_weekdays: showWeekdays ? [...weekdays].sort((a, b) => a - b) : [],
      // Nutzertest M5: neue Wochentage gelten ab heute (Kehricht von Do auf Di: nächster Dienstag, nicht der übernächste)
      due_on:
        original && showWeekdays && due && due > today && [...weekdays].sort().join() !== [...(original.repeat_weekdays ?? [])].sort().join()
          ? today
          : due,
      ...(projectId && !id ? { module: 'renovation' as const, project_id: projectId } : {}),
      ...(project && phases.rows.length > 0 ? { phase_id: phase } : {}),
    };
    // Zuweisung nur mitschicken, wenn sie geändert wurde, damit laufende Vertretungen erhalten bleiben
    const sameAssignment =
      original &&
      original.assignment === assignment &&
      (assignment !== 'person' || (original.stand_in_for ?? original.assignee_id) === row.assignee_id) &&
      original.rotation_ids.join() === row.rotation_ids.join();
    const { assignment: _a, assignee_id: _b, rotation_ids: _c, area_id: _d, ...rest } = row;
    const { error } = id
      ? await supabase
          .from('tasks')
          .update(sameAssignment ? rest : row)
          .eq('id', id)
      : await supabase.from('tasks').insert(row);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    if (!project) rememberSaved({ priority, assignment: row.assignment, assignee_id: row.assignee_id, rotation_ids: row.rotation_ids });
    goBack();
  }

  // Eine Person antippen wählt sie allein; mit «Mehrere» tippt man alle an, die es betrifft (Erwachsene sind vorgewählt)
  function pickWho(k: string) {
    if (k !== 'multi') return setWho((w) => (multi ? toggle(w, k) : w[0] === k ? [] : [k]));
    if (multi) setWho((w) => w.slice(0, 1));
    else setWho(adults.length > 1 ? adults : members.map((m) => m.id));
    setMulti(!multi);
  }

  // Runde 19 E62: Einmaliges kann nicht abwechseln, das machen alle Gewählten gemeinsam
  const once = freq === 'none';
  const rotate = who.length > 1 && !once && (inTurn ?? household?.household_type === 'shared');
  const names = members
    .filter((m) => who.includes(m.id))
    .map((m) => (m.id === me?.id ? tr('du') : m.display_name));

  return (
    <Screen>
      <Field
        label={tr('Was?')}
        value={title}
        onChangeText={changeTitle}
        placeholder={tr('z. B. Bad putzen')}
        maxLength={80}
        autoFocus={!id && !presetTitle}
      />

      <SectionTitle>{tr('Wie wichtig?')}</SectionTitle>
      <PriorityTiles value={priority} onChange={setOwnPriority} />
      <Hint>{PRIORITIES[priority - 1].hint}</Hint>

      {/* Bedienbarkeit: allein im Haushalt gibt es nichts zu verteilen */}
      {members.length > 1 ? (
        <>
      <SectionTitle>{tr('Wer?')}</SectionTitle>
      <Chips
        options={[
          ...[...members]
            .sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id))
            .map((m) => ({ key: m.id, label: m.id === me?.id ? tr('Ich') : m.display_name })),
          { key: 'multi', label: `👥 ${members.length === 2 ? tr('Beide') : tr('Mehrere')}` },
        ]}
        value={multi ? [...who, 'multi'] : who}
        onChange={pickWho}
      />
      {who.length > 1 && !once ? (
        <Segment
          options={[
            { key: 'together', label: tr('Gemeinsam') },
            { key: 'turn', label: tr('Der Reihe nach') },
          ]}
          value={rotate ? 'turn' : 'together'}
          onChange={(k) => setInTurn(k === 'turn')}
        />
      ) : null}
      <Hint>
        {multi && who.length < 2
          ? tr('Wen betrifft es? Tippe mindestens zwei Personen an.')
          : who.length === 0
          ? tr('Niemand gewählt: Das Ämtli ist offen, wer Zeit hat, nimmt es.')
          : who.length === 1
            ? tr('Zuständig: {0}', names[0])
            : rotate
              ? tr('Der Reihe nach: {0}. Nach dem Abhaken ist die nächste Person dran.', names.join(' → '))
              : tr('Gemeinsam: {0}. Wer gerade Zeit hat, macht es und hakt für alle ab.', names.join(', '))}
      </Hint>
        </>
      ) : null}

      <SectionTitle>{tr('Wie oft?')}</SectionTitle>
      <Chips
        options={[
          { key: 'none', label: tr('Einmal') },
          { key: 'day', label: tr('Täglich') },
          { key: 'week', label: tr('Wöchentlich') },
          ...(freq === 'week2' ? [{ key: 'week2' as const, label: tr('Alle 2 Wochen') }] : []),
          { key: 'month', label: tr('Monatlich') },
          ...(freq === 'year' ? [{ key: 'year' as const, label: tr('Jährlich') }] : []),
          { key: 'custom', label: tr('Eigene') },
        ]}
        value={freq}
        onChange={(k) => setFreq(k)}
      />
      {freq === 'custom' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, flexWrap: 'wrap' }}>
          <Button title="−" variant="secondary" onPress={() => setCustomEvery((n) => Math.max(1, n - 1))} />
          <ThemedText>{tr('alle {0}', customEvery)}</ThemedText>
          <Button title="+" variant="secondary" onPress={() => setCustomEvery((n) => Math.min(99, n + 1))} />
          <Chips
            options={[
              { key: 'day', label: tr('Tage') },
              { key: 'week', label: tr('Wochen') },
              { key: 'month', label: tr('Monate') },
            ]}
            value={customUnit}
            onChange={(k) => setCustomUnit(k)}
          />
        </View>
      ) : null}
      {showWeekdays ? (
        <>
          <Chips
            options={WEEKDAY_CHIPS.map((w) => ({ key: String(w.key), label: w.label }))}
            value={weekdays.map(String)}
            onChange={(k) => setWeekdays((d) => toggle(d, Number(k)))}
          />
          <Hint>{weekdays.length === 0 ? tr('Kein Tag gewählt: irgendwann in der Woche.') : tr('An jedem gewählten Tag.')}</Hint>
        </>
      ) : null}

      <SectionTitle>{repeatUnit === 'none' ? tr('Wann?') : tr('Ab wann?')}</SectionTitle>
      <Chips
        options={[
          ...(repeatUnit === 'none' ? [{ key: 'none', label: tr('Ohne Datum') }] : []),
          { key: today, label: tr('Heute') },
          { key: addDays(today, 1), label: tr('Morgen') },
          { key: addDays(today, 7), label: tr('In einer Woche') },
          { key: 'pick', label: tr('Anderes Datum') },
        ]}
        value={picking ? 'pick' : (due ?? 'none')}
        onChange={(k) => {
          setPicking(k === 'pick');
          if (k !== 'pick') setDue(k === 'none' ? null : k);
        }}
      />
      {due && (picking || ![today, addDays(today, 1), addDays(today, 7)].includes(due)) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
          <Button title={tr('−1 Tag')} variant="secondary" onPress={() => setDue((d) => addDays(d ?? today, -1))} />
          <ThemedText>{dueLabel(due, today)}</ThemedText>
          <Button title={tr('+1 Tag')} variant="secondary" onPress={() => setDue((d) => addDays(d ?? today, 1))} />
        </View>
      ) : null}

      <Pressable
        onPress={() => setMore((m) => !m)}
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        style={{ minHeight: 48, justifyContent: 'center' }}>
        <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>
          {more ? tr('Weniger Angaben') : tr('Weitere Angaben ({0})', `${CATEGORY_META[category].icon} ${categoryLabel(category)}`)}
        </ThemedText>
      </Pressable>
      {more ? (
        <>
          <SectionTitle>{tr('Aufwand')}</SectionTitle>
          <Chips options={EFFORTS} value={effort} onChange={setEffort} />
          <SectionTitle>{tr('Kategorie')}</SectionTitle>
          <Chips
            options={CATEGORIES.map((c) => ({ key: c.key, label: `${CATEGORY_META[c.key].icon} ${c.label}` }))}
            value={category}
            onChange={(k) => {
              setCategory(k);
              setCategoryTouched(true);
            }}
          />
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
        </>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />
    </Screen>
  );
}
