import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, Pressable, View } from 'react-native';

import { Chips, SectionTitle, Toast } from '@/components/controls';
import { BudgetBar, useProjectSummaries } from '@/components/project-bits';
import { usePlus } from '@/components/plus-bits';
import { TaskRow, memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, HeaderButton, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { EXPENSE_KINDS, formatMoney, PROJECT_STATUSES, type ProjectStatus } from '@/lib/projects';
import { supabase, PROJECT_COLUMNS, TASK_COLUMNS, type Attachment, type Contact, type Expense, type Project, type Task } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function ProjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { members } = useHousehold();
  const { withPlus } = usePlus();
  const project = useLive<Project>('projects', PROJECT_COLUMNS, (q) => q.eq('id', id), [id]);
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.eq('project_id', id).is('archived_at', null).order('due_on', { nullsFirst: false }), [id]);
  const expenses = useLive<Expense>('expenses', 'id, project_id, kind, title, amount, spent_on, contact_id, paid', (q) =>
    q.eq('project_id', id).order('spent_on', { ascending: false }), [id]);
  const attachments = useLive<Attachment>('attachments', 'id, project_id, expense_id, storage_path, file_name, mime_type, size_bytes, created_at', (q) =>
    q.eq('project_id', id).order('created_at', { ascending: false }), [id]);
  const contacts = useLive<Contact>('contacts', 'id, household_id, name, trade, phone, email, notes', (q) => q.order('name'));
  const links = useLive<{ contact_id: string }>('project_contacts', 'contact_id', (q) => q.eq('project_id', id), [id]);
  const summaries = useProjectSummaries([tasks.rows, expenses.rows]);
  const { complete, undo, toast, hide } = useComplete(tasks.reload);

  const p = project.rows[0];
  if (!p) return null;
  const s = summaries.find((x) => x.project_id === p.id);
  const open = tasks.rows.filter((t) => !t.done_at);
  const done = tasks.rows.filter((t) => t.done_at);
  const linked = contacts.rows.filter((c) => links.rows.some((l) => l.contact_id === c.id));

  async function setStatus(status: ProjectStatus) {
    await supabase.from('projects').update({ status }).eq('id', p.id);
    project.reload();
  }

  async function openAttachment(a: Attachment) {
    const { data } = await supabase.storage.from('attachments').createSignedUrl(a.storage_path, 300);
    if (data?.signedUrl) Linking.openURL(data.signedUrl);
  }

  function remove() {
    Alert.alert('Projekt löschen?', `«${p.title}» mit allen Teilaufgaben, Kosten und Belegen wird gelöscht.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          const paths = attachments.rows.map((a) => a.storage_path);
          if (paths.length) await supabase.storage.from('attachments').remove(paths);
          await supabase.from('projects').delete().eq('id', p.id);
          router.back();
        },
      },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{ title: p.title, headerRight: () => <HeaderButton title="Bearbeiten" onPress={() => router.push({ pathname: '/project/edit', params: { id: p.id } })} /> }}
      />
      <Screen>
        <Chips options={PROJECT_STATUSES} value={p.status} onChange={setStatus} />
        {p.description ? <ThemedText>{p.description}</ThemedText> : null}
        <Card>
          <Hint>{`Verantwortlich: ${memberName(members, p.owner_id) ?? 'niemand'}`}</Hint>
          <BudgetBar spent={s?.spent ?? 0} budget={p.budget} currency={p.currency} />
          {s && Number(s.offered) > 0 ? <Hint>{`Offerten: ${formatMoney(Number(s.offered), p.currency)}`}</Hint> : null}
        </Card>

        <SectionTitle>{`Teilaufgaben (${open.length} offen)`}</SectionTitle>
        {open.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={complete} />
        ))}
        <Button title="Teilaufgabe hinzufügen" variant="secondary" onPress={withPlus(() => router.push({ pathname: '/task/edit', params: { projectId: p.id } }))} />
        {done.length > 0 ? <Hint>{`${done.length} erledigt: ${done.map((t) => t.title).join(', ')}`}</Hint> : null}

        <SectionTitle>Kosten</SectionTitle>
        {expenses.rows.map((e) => (
          <Pressable key={e.id} onPress={() => router.push({ pathname: '/project/expense', params: { projectId: p.id, id: e.id } })}>
            <View style={{ flexDirection: 'row', gap: Spacing.two, paddingVertical: Spacing.one }}>
              <View style={{ flex: 1 }}>
                <ThemedText>{e.title}</ThemedText>
                <Hint>
                  {[EXPENSE_KINDS.find((k) => k.key === e.kind)?.label, contacts.rows.find((c) => c.id === e.contact_id)?.name, attachments.rows.some((a) => a.expense_id === e.id) ? '📎' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Hint>
              </View>
              <ThemedText style={e.kind === 'offer' ? { opacity: 0.6 } : undefined}>{formatMoney(Number(e.amount), p.currency)}</ThemedText>
            </View>
          </Pressable>
        ))}
        <Button title="Kosten oder Offerte erfassen" variant="secondary" onPress={withPlus(() => router.push({ pathname: '/project/expense', params: { projectId: p.id } }))} />

        <SectionTitle>Belege und Fotos</SectionTitle>
        {attachments.rows.length === 0 ? <Hint>Belege hängst du beim Erfassen der Kosten an.</Hint> : null}
        {attachments.rows.map((a) => (
          <Pressable key={a.id} onPress={() => openAttachment(a)} accessibilityRole="link">
            <ThemedText style={{ textDecorationLine: 'underline' }}>{a.file_name}</ThemedText>
          </Pressable>
        ))}

        <SectionTitle>Handwerker</SectionTitle>
        {linked.map((c) => (
          <Card key={c.id}>
            <ThemedText type="smallBold">{c.name}</ThemedText>
            {c.trade ? <Hint>{c.trade}</Hint> : null}
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              {c.phone ? <Button title="Anrufen" variant="secondary" onPress={() => Linking.openURL(`tel:${c.phone}`)} /> : null}
              {c.email ? <Button title="E-Mail" variant="secondary" onPress={() => Linking.openURL(`mailto:${c.email}`)} /> : null}
            </View>
          </Card>
        ))}
        <Button title="Handwerker verknüpfen" variant="secondary" onPress={() => router.push({ pathname: '/contacts', params: { projectId: p.id } })} />

        <Button title="Projekt löschen" variant="danger" onPress={remove} />
        <View style={{ height: 80 }} />
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? 'Rückgängig' : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}
