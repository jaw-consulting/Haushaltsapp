import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { SectionTitle } from '@/components/controls';
import { formerName, memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, HeaderButton, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, TASK_COLUMNS, type Comment, type Completion, type Task, type Thanks } from '@/lib/supabase';
import { addDays, categoryLabel, dueLabel, EFFORTS, isoDate, repeatLabel, rescueDays } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

function formatTime(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}.${d.getMonth() + 1}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const task = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.eq('id', id), [id]);
  const comments = useLive<Comment>('comments', 'id, task_id, member_id, body, created_at', (q) => q.eq('task_id', id).order('created_at'), [id]);
  const history = useLive<Completion>('completions', 'id, task_id, member_id, recorded_by, points, completed_at', (q) =>
    q.eq('task_id', id).order('completed_at', { ascending: false }).limit(20), [id]);
  const thanks = useLive<Thanks>('thanks', 'id, completion_id, member_id');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const done = useComplete(() => {
    task.reload();
    history.reload();
  });

  const t = task.rows[0];
  if (!t) return null;

  const mine = t.assignee_id === me?.id;
  const who = memberName(members, t.assignee_id);
  const standIn = memberName(members, t.stand_in_for);
  const assignText =
    t.assignment === 'rotate'
      ? `Abwechselnd: ${t.rotation_ids.map((r) => memberName(members, r)).join(' → ')}`
      : t.assignment === 'area'
        ? 'Über Ressort'
        : t.assignment === 'open'
          ? 'Noch niemand zuständig'
          : 'Feste Person';

  async function rpc(fn: string, args: Record<string, unknown>, ok: string) {
    setError(null);
    setInfo(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(friendlyError(error));
    else setInfo(ok);
    task.reload();
    history.reload();
  }

  async function postpone(days: number) {
    setError(null);
    const { error } = await supabase.from('tasks').update({ due_on: addDays(today, days) }).eq('id', t.id);
    if (error) setError(friendlyError(error));
    else setInfo(days === 1 ? 'Auf morgen verschoben.' : `Um ${days} Tage verschoben.`);
    task.reload();
  }

  const late = rescueDays(t.due_on, today, t.done_at);
  const doer = !members.find((m) => m.id === t.assignee_id)?.user_id ? t.assignee_id : null;

  async function addComment() {
    if (!comment.trim() || !household || !me) return;
    const { error } = await supabase.from('comments').insert({ household_id: household.id, task_id: t.id, member_id: me.id, body: comment.trim() });
    if (error) return setError(friendlyError(error));
    setComment('');
    comments.reload();
  }

  function archive() {
    Alert.alert('Ämtli löschen?', `«${t.title}» verschwindet für alle. Der Verlauf bleibt erhalten.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).eq('id', t.id);
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t.title, headerRight: () => <HeaderButton title="Bearbeiten" onPress={() => router.push({ pathname: '/task/edit', params: { id: t.id } })} /> }} />
      <Card>
        <ThemedText type="smallBold">{who ? (standIn ? `${who} (für ${standIn})` : who) : 'Noch niemand'}</ThemedText>
        <Hint>{assignText}</Hint>
        <Hint>{`${t.done_at ? 'Erledigt' : dueLabel(t.due_on, today)} · ${repeatLabel(t.repeat_unit, t.repeat_every)}`}</Hint>
        <Hint>{`${categoryLabel(t.category)} · Aufwand ${EFFORTS.find((e) => e.key === t.effort)?.label.toLowerCase()}`}</Hint>
      </Card>

      {late > 0 ? (
        <Card>
          <ThemedText type="smallBold">{`Seit ${late} Tagen offen`}</ThemedText>
          <Hint>Passt es gerade nicht? Kein Problem. Such dir aus, was hilft:</Hint>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button title="Auf morgen" variant="secondary" onPress={() => postpone(1)} />
            <Button title="In einer Woche" variant="secondary" onPress={() => postpone(7)} />
            {mine && !t.swap_offered_by ? (
              <Button title="Tauschen" variant="secondary" onPress={() => rpc('offer_swap', { p_task_id: t.id, p_offer: true }, 'Die anderen sehen jetzt, dass du tauschen möchtest.')} />
            ) : null}
            {t.repeat_unit !== 'none' ? (
              <Button title="Seltener machen" variant="secondary" onPress={() => router.push({ pathname: '/task/edit', params: { id: t.id } })} />
            ) : null}
          </View>
        </Card>
      ) : null}

      {!t.done_at ? (
        <View style={{ gap: Spacing.two }}>
          <Button title="Erledigt" onPress={() => done.complete(t, doer ?? undefined)} />
          {mine && !t.swap_offered_by ? (
            <Button title="Zum Tausch anbieten" variant="secondary" onPress={() => rpc('offer_swap', { p_task_id: t.id, p_offer: true }, 'Die anderen sehen jetzt, dass du tauschen möchtest.')} />
          ) : null}
          {mine && t.swap_offered_by ? (
            <Button title="Tauschangebot zurückziehen" variant="secondary" onPress={() => rpc('offer_swap', { p_task_id: t.id, p_offer: false }, 'Angebot zurückgezogen.')} />
          ) : null}
          {!mine && t.swap_offered_by ? (
            <Button title="Ich übernehme" onPress={() => rpc('take_swap', { p_task_id: t.id }, 'Du hast übernommen. Danach geht es normal weiter.')} />
          ) : null}
          {!mine && t.assignee_id && members.find((m) => m.id === t.assignee_id)?.user_id ? (
            <Button title="Anstupsen" variant="secondary" onPress={() => rpc('nudge_task', { p_task_id: t.id }, `${who} bekommt eine freundliche Erinnerung.`)} />
          ) : null}
        </View>
      ) : null}
      {info ? <Hint>{info}</Hint> : null}
      {done.toast ? <Hint>{done.toast.message}</Hint> : null}
      <ErrorText>{error}</ErrorText>

      <SectionTitle>Kommentare</SectionTitle>
      {comments.rows.map((c) => (
        <View key={c.id}>
          <ThemedText type="smallBold">{formerName(members, c.member_id)}</ThemedText>
          <ThemedText>{c.body}</ThemedText>
        </View>
      ))}
      <Field label="Kommentar" value={comment} onChangeText={setComment} placeholder="z. B. Kartonsammlung ist am Mittwoch" multiline onSubmitEditing={addComment} />
      <Button title="Senden" variant="secondary" onPress={addComment} disabled={!comment.trim()} />

      <SectionTitle>Verlauf</SectionTitle>
      {history.rows.length === 0 ? <Hint>Noch nie erledigt.</Hint> : null}
      {history.rows.map((c) => {
        const n = thanks.rows.filter((x) => x.completion_id === c.id).length;
        return (
          <Hint key={c.id}>
            {`${formatTime(c.completed_at)} · ${formerName(members, c.member_id)}${c.recorded_by && c.recorded_by !== c.member_id ? ` (eingetragen von ${formerName(members, c.recorded_by)})` : ''}${n ? ` · 💛 ${n}` : ''}`}
          </Hint>
        );
      })}

      <Button title="Ämtli löschen" variant="danger" onPress={archive} />
    </Screen>
  );
}
