import { router, Stack } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { SectionTitle, Toast } from '@/components/controls';
import { ProposalCard, useOpenProposal } from '@/components/share-bits';
import { SurveyCard } from '@/components/survey-card';
import { TaskRow, formerName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import type { Completion, ShoppingItem, Task, Thanks } from '@/lib/supabase';
import { supabase, TASK_COLUMNS } from '@/lib/supabase';
import { isoDate, rescueDays } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

export default function Today() {
  const { household, members, me } = useHousehold();
  const { proposal, reload: reloadProposal } = useOpenProposal();
  const today = isoDate(new Date());

  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.is('archived_at', null).is('done_at', null).lte('due_on', today).order('due_on'),
  [today]);
  const offered = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.is('archived_at', null).not('swap_offered_by', 'is', null));
  const shopping = useLive<ShoppingItem>('shopping_items', 'id, title, checked_at', (q) => q.is('checked_at', null).is('list_id', null));
  const recent = useLive<Completion>('completions', 'id, task_id, member_id, points, completed_at', (q) =>
    q.order('completed_at', { ascending: false }).limit(5));
  const thanks = useLive<Thanks>('thanks', 'id, completion_id, member_id');
  const recentTasks = useLive<Task>('tasks', 'id, title', (q) => q.in('id', recent.rows.map((c) => c.task_id)), [recent.rows]);

  const { complete, undo, toast, hide } = useComplete(() => {
    tasks.reload();
    recent.reload();
  });

  const groups = useMemo(() => {
    const kids = new Set(members.filter((m) => !m.user_id).map((m) => m.id));
    return {
      mine: tasks.rows.filter((t) => t.assignee_id === me?.id),
      kids: tasks.rows.filter((t) => t.assignee_id && kids.has(t.assignee_id)),
      open: tasks.rows.filter((t) => !t.assignee_id),
      others: tasks.rows.filter((t) => t.assignee_id && t.assignee_id !== me?.id && !kids.has(t.assignee_id)),
    };
  }, [tasks.rows, members, me]);

  // S4: freundlicher Vorschlag statt roter Rangliste
  const stuck = groups.mine.find((t) => rescueDays(t.due_on, today) > 0);
  const swaps = offered.rows.filter((t) => t.swap_offered_by !== me?.id);
  const titleOf = (id: string) => recentTasks.rows.find((t) => t.id === id)?.title ?? 'Ämtli';

  async function sayThanks(c: Completion) {
    if (!me || !household) return;
    const mine = thanks.rows.find((t) => t.completion_id === c.id && t.member_id === me.id);
    if (mine) await supabase.from('thanks').delete().eq('id', mine.id);
    else await supabase.from('thanks').insert({ household_id: household.id, completion_id: c.id, member_id: me.id });
    thanks.reload();
  }

  const nothing = !tasks.loading && groups.mine.length + groups.kids.length + groups.open.length === 0;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Heute' }} />
      <Screen>
        {proposal && me && !proposal.approved_by.includes(me.id) ? <ProposalCard proposal={proposal} onDone={reloadProposal} /> : null}
        <SurveyCard />
        <SectionTitle>{`Meine Ämtli (${groups.mine.length})`}</SectionTitle>
        {nothing ? (
          <Card>
            <ThemedText>Heute ist nichts mehr fällig. 🎉</ThemedText>
            {tasks.rows.length === 0 && !tasks.loading ? (
              <Button title="Ämtli aus Vorlagen auswählen" variant="secondary" onPress={() => router.push('/setup')} />
            ) : null}
          </Card>
        ) : null}
        {stuck ? (
          <Card>
            <ThemedText>{`«${stuck.title}» ist seit ${rescueDays(stuck.due_on, today)} Tagen offen.`}</ThemedText>
            <Hint>Verschieben, tauschen oder seltener machen? Alles ist okay.</Hint>
            <Button title="Ansehen" variant="secondary" onPress={() => router.push({ pathname: '/task/[id]', params: { id: stuck.id } })} />
          </Card>
        ) : null}
        {groups.mine.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={complete} showAssignee={!!t.stand_in_for} />
        ))}

        {groups.kids.length > 0 ? <SectionTitle>Kinder</SectionTitle> : null}
        {groups.kids.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={(x) => complete(x, x.assignee_id ?? undefined)} />
        ))}

        {groups.open.length > 0 ? <SectionTitle>Noch niemand zuständig</SectionTitle> : null}
        {groups.open.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={complete} />
        ))}

        {swaps.length > 0 ? <SectionTitle>Zum Tausch angeboten</SectionTitle> : null}
        {swaps.map((t) => (
          <TaskRow key={t.id} task={t} members={members} onComplete={complete} />
        ))}

        <SectionTitle>Einkaufsliste</SectionTitle>
        <Pressable onPress={() => router.push('/shopping')} accessibilityRole="button">
          <Card>
            <ThemedText>
              {shopping.rows.length === 0
                ? 'Nichts auf der Liste'
                : shopping.rows.slice(0, 4).map((s) => s.title).join(', ') + (shopping.rows.length > 4 ? ` und ${shopping.rows.length - 4} mehr` : '')}
            </ThemedText>
          </Card>
        </Pressable>

        {groups.others.length > 0 ? (
          <Hint>{`Bei den anderen heute fällig: ${groups.others.length} Ämtli`}</Hint>
        ) : null}

        <SectionTitle>Zuletzt erledigt</SectionTitle>
        {recent.rows.length === 0 ? <Hint>Noch nichts erledigt.</Hint> : null}
        {recent.rows.map((c) => {
          const count = thanks.rows.filter((t) => t.completion_id === c.id).length;
          const mineThanks = thanks.rows.some((t) => t.completion_id === c.id && t.member_id === me?.id);
          const own = c.member_id === me?.id;
          return (
            <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
              <View style={{ flex: 1 }}>
                <ThemedText numberOfLines={1}>{titleOf(c.task_id)}</ThemedText>
                <Hint>{formerName(members, c.member_id)}</Hint>
              </View>
              <Pressable
                onPress={() => !own && sayThanks(c)}
                disabled={own}
                accessibilityRole="button"
                accessibilityLabel={mineThanks ? 'Danke zurücknehmen' : 'Danke sagen'}
                hitSlop={8}>
                <ThemedText style={{ opacity: own && count === 0 ? 0.3 : 1 }}>
                  {mineThanks ? '💛' : '🤍'} {count > 0 ? count : ''}
                </ThemedText>
              </Pressable>
            </View>
          );
        })}
        <Button title="Ganzer Verlauf" variant="secondary" onPress={() => router.push('/history')} />
        <View style={{ height: 80 }} />
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? 'Rückgängig' : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}
