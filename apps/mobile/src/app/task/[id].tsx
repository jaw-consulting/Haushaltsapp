import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { formerName, memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, HeaderButton, Hint, ListGroup, ListRow, Screen, Title } from '@/components/ui';
import { CategoryTile } from '@/components/avatar';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { priorityLabel, priorityOf } from '@/lib/priority';
import { supabase, TASK_COLUMNS, type Comment, type Completion, type Task, type Thanks } from '@/lib/supabase';
import { sharedNames } from '@/lib/today';
import { DoneNote } from '@/components/done-today';
import { addDays, categoryLabel, dueLabel, EFFORTS, isoDate, repeatLabel, rescueDays } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { formatDateTime } from '@/lib/format';

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const task = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.eq('id', id), [id]);
  const comments = useLive<Comment>(
    'comments',
    'id, task_id, member_id, body, created_at',
    (q) => q.eq('task_id', id).order('created_at'),
    [id],
  );
  const history = useLive<Completion>(
    'completions',
    'id, task_id, member_id, recorded_by, points, completed_at',
    (q) => q.eq('task_id', id).order('completed_at', { ascending: false }).limit(20),
    [id],
  );
  const thanks = useLive<Thanks>('thanks', 'id, completion_id, member_id');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const done = useComplete(() => {
    task.reload();
    history.reload();
  });

  const t = task.rows[0];
  if (!t) return null;

  const mine = t.assignee_id === me?.id;
  const who = memberName(members, t.assignee_id);
  const standIn = memberName(members, t.stand_in_for);
  // spec 17 V4: eine Person zuständig, mehrere gemeinsam, sonst offen
  const turnNames = t.rotation_ids.map((r) => memberName(members, r) ?? '?').join(' → ');
  const assignText =
    t.assignment === 'rotate'
      ? tr('Der Reihe nach: {0}. Jetzt ist {1} dran.', turnNames, who ?? '?')
      : t.assignment === 'all'
      ? tr('Gemeinsam: Wer gerade Zeit hat, macht es und hakt für alle ab.')
      : t.assignee_id
        ? tr('Zuständig: {0}', who ?? '?')
        : tr('Offen: wer Zeit hat, nimmt es.');

  async function rpc(fn: string, args: Record<string, unknown>, ok: string) {
    setError(null);
    setInfo(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(friendlyError(error));
    else setInfo(ok);
    task.reload();
    history.reload();
  }

  // Nutzertest R2 D5: «Person ändern» zeigt nur die Personenwahl statt des ganzen Formulars
  async function reassign(to: string) {
    // spec 35: mehrere Personen wählt man im Formular
    if (to === 'multi') {
      setPicking(false);
      return router.push({ pathname: '/task/edit', params: { id: t.id, multi: '1' } });
    }
    setError(null);
    const keepTurn = t.assignment === 'rotate' && t.rotation_ids.includes(to);
    const patch =
      to === 'open'
        ? { assignment: 'open', assignee_id: null, stand_in_for: null, rotation_ids: [] }
        : keepTurn
          ? { assignee_id: to, stand_in_for: null }
          : { assignment: 'person', assignee_id: to, stand_in_for: null, rotation_ids: [] };
    const { error } = await supabase.from('tasks').update(patch).eq('id', t.id);
    setPicking(false);
    if (error) return setError(friendlyError(error));
    setInfo(to === 'open' ? tr('Jetzt für alle offen.') : tr('Jetzt bei {0}.', memberName(members, to) ?? ''));
    task.reload();
  }
  const pickOptions = [
    ...members.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('Ich') : m.display_name })),
    ...(members.length > 1 ? [{ key: 'multi', label: `👥 ${members.length === 2 ? tr('Beide') : tr('Mehrere')}` }] : []),
    { key: 'open', label: tr('offen') },
  ];
  const picker = picking ? (
    <Card>
      <ThemedText type="smallBold">{tr('Wer macht es?')}</ThemedText>
      <Chips options={pickOptions} value={t.assignment === 'all' ? 'multi' : (t.assignee_id ?? 'open')} onChange={reassign} />
      <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setPicking(false)} />
    </Card>
  ) : null;

  async function postpone(days: number) {
    setError(null);
    const { error } = await supabase
      .from('tasks')
      .update({ due_on: addDays(today, days) })
      .eq('id', t.id);
    if (error) setError(friendlyError(error));
    else setInfo(days === 1 ? tr('Auf morgen verschoben.') : tr('Um {0} Tage verschoben.', days));
    task.reload();
  }

  const late = rescueDays(t.due_on, today, t.done_at);
  const doer = !members.find((m) => m.id === t.assignee_id)?.user_id ? t.assignee_id : null;

  async function addComment() {
    if (!comment.trim() || !household || !me) return;
    const { error } = await supabase
      .from('comments')
      .insert({ household_id: household.id, task_id: t.id, member_id: me.id, body: comment.trim() });
    if (error) return setError(friendlyError(error));
    setComment('');
    comments.reload();
  }

  // L1: Löschen ohne Rückfrage. 5 Sekunden "Rückgängig", danach zurück zur Liste.
  async function removeTask(mode: 'all' | 'once') {
    await done.remove(t, mode);
    setTimeout(() => router.canGoBack() && router.back(), 5000);
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: tr('Ämtli'),
          headerRight: () => (
            <HeaderButton title={tr('Bearbeiten')} onPress={() => router.push({ pathname: '/task/edit', params: { id: t.id } })} />
          ),
        }}
      />
      {/* Ruhiger: Kategorie als Symbol neben dem Titel, Angaben als drei klare Zeilen statt fünf grauer Sätze */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <CategoryTile category={t.category} size={48} />
        <View style={{ flex: 1 }}>
          <Title>{t.title}</Title>
        </View>
      </View>
      <ListGroup>
        <ListRow
          icon="users"
          title={
            t.assignment === 'all'
              ? sharedNames(t, members)
              : who
                ? standIn
                  ? tr('{0} (für {1})', who, standIn)
                  : who
                : tr('offen')
          }
          hint={t.assignment === 'person' && t.assignee_id ? undefined : assignText}
        />
        <ListRow icon="today" title={`${t.done_at ? tr('Erledigt') : dueLabel(t.due_on, today)} · ${repeatLabel(t.repeat_unit, t.repeat_every, t.repeat_weekdays)}`} />
        <ListRow
          icon="star"
          title={tr('Priorität {0}, {1}', priorityOf(t), priorityLabel(priorityOf(t)))}
          hint={tr('{0} · Aufwand {1}', categoryLabel(t.category), EFFORTS.find((e) => e.key === t.effort)?.label.toLowerCase())}
        />
      </ListGroup>

      {history.rows[0] && (t.done_at || isoDate(new Date(history.rows[0].completed_at)) === today) ? (
        <ListGroup>
          <DoneNote completion={history.rows[0]} title={t.title} thanks={thanks.rows} />
        </ListGroup>
      ) : null}

      {late > 0 ? (
        <Card>
          <ThemedText type="smallBold">{tr('Seit {0} Tagen offen', late)}</ThemedText>
          <Hint>{tr('Passt es gerade nicht? Kein Problem. Such dir aus, was hilft:')}</Hint>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button title={tr('Auf morgen')} variant="secondary" onPress={() => postpone(1)} />
            <Button title={tr('In einer Woche')} variant="secondary" onPress={() => postpone(7)} />
            <Button title={tr('Person ändern')} variant="secondary" onPress={() => setPicking(true)} />
            {t.repeat_unit !== 'none' ? (
              <Button
                title={tr('Seltener machen')}
                variant="secondary"
                onPress={() => router.push({ pathname: '/task/edit', params: { id: t.id } })}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {!t.done_at ? (
        <View style={{ gap: Spacing.two }}>
          <Button title={tr('Erledigt')} onPress={() => done.complete(t, doer ?? undefined)} />
          {/* spec 17 / Fund 9: statt Tauschangebot einfach die Person ändern */}
          {picker ?? <Button title={tr('Person ändern')} variant="secondary" onPress={() => setPicking(true)} />}
          {mine && t.swap_offered_by ? (
            <Button
              title={tr('Tauschangebot zurückziehen')}
              variant="secondary"
              onPress={() => rpc('offer_swap', { p_task_id: t.id, p_offer: false }, 'Angebot zurückgezogen.')}
            />
          ) : null}
          {!mine && t.swap_offered_by ? (
            <Button
              title={tr('Ich übernehme')}
              onPress={() => rpc('take_swap', { p_task_id: t.id }, 'Du hast übernommen. Danach geht es normal weiter.')}
            />
          ) : null}
          {!mine && t.assignee_id && members.find((m) => m.id === t.assignee_id)?.user_id ? (
            <Button
              title={tr('Anstupsen')}
              variant="secondary"
              onPress={() => rpc('nudge_task', { p_task_id: t.id }, `${who} bekommt eine freundliche Erinnerung.`)}
            />
          ) : null}
        </View>
      ) : null}
      {info ? <Hint>{info}</Hint> : null}
      {done.toast && !done.toast.deleted ? <Hint>{done.toast.message}</Hint> : null}
      <ErrorText>{error}</ErrorText>

      <SectionTitle>{tr('Kommentare')}</SectionTitle>
      {comments.rows.map((c) => (
        <View key={c.id}>
          <ThemedText type="smallBold">{formerName(members, c.member_id)}</ThemedText>
          <ThemedText>{c.body}</ThemedText>
        </View>
      ))}
      <Field
        label={tr('Kommentar')}
        value={comment}
        onChangeText={setComment}
        placeholder={tr('z. B. Kartonsammlung ist am Mittwoch')}
        multiline
        onSubmitEditing={addComment}
      />
      {comment.trim() ? <Button title={tr('Senden')} variant="secondary" onPress={addComment} /> : null}

      <SectionTitle>{tr('Verlauf')}</SectionTitle>
      {history.rows.length === 0 ? <Hint>{tr('Noch nie erledigt.')}</Hint> : null}
      {history.rows.map((c) => {
        const n = thanks.rows.filter((x) => x.completion_id === c.id).length;
        return (
          <Hint key={c.id}>
            {`${formatDateTime(c.completed_at)} · ${formerName(members, c.member_id)}${c.recorded_by && c.recorded_by !== c.member_id ? tr(' (eingetragen von {0})', formerName(members, c.recorded_by)) : ''}${n ? ` · 💛 ${n}` : ''}`}
          </Hint>
        );
      })}

      {done.toast?.deleted ? (
        <Card>
          <Hint>{done.toast.message}</Hint>
          <Button title={tr('Rückgängig')} variant="secondary" onPress={done.undo} />
        </Card>
      ) : (
        <>
          {t.repeat_unit !== 'none' ? (
            <Button title={tr('Nur dieses Mal auslassen')} variant="secondary" onPress={() => removeTask('once')} />
          ) : null}
          <Button title={tr('Ämtli löschen')} variant="danger" onPress={() => removeTask('all')} />
        </>
      )}
    </Screen>
  );
}
