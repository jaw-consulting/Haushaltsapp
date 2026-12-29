import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icons';
import { formerName } from '@/components/task-row';
import { useThanks } from '@/components/thanks-bits';
import { ThemedText } from '@/components/themed-text';
import { ListGroup } from '@/components/ui';
import { SectionHead } from '@/components/upcoming';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { formatDateTime } from '@/lib/format';
import type { Completion, Task } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

type DoneTask = Pick<Task, 'id' | 'title' | 'assignment' | 'assignee_id' | 'rotation_ids'>;
type Done = Pick<Completion, 'id' | 'task_id' | 'member_id' | 'completed_at'> & { together_of: string | null };
type Given = { completion_id: string | null; member_id: string | null; rejected_at?: string | null };

const SHORT = 3;

/** spec 35: was heute im Haushalt abgehakt wurde, live auf allen Geräten. */
export function useDoneToday() {
  const [dayStart] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  });
  const done = useLive<Done>(
    'completions',
    'id, task_id, member_id, completed_at, together_of',
    (q) => q.gte('completed_at', dayStart).order('completed_at', { ascending: false }),
    [dayStart],
  );
  const ids = [...new Set(done.rows.map((c) => c.task_id))].sort();
  const tasks = useLive<DoneTask>('tasks', 'id, title, assignment, assignee_id, rotation_ids', (q) => q.in('id', ids), [ids.join()]);
  const thanks = useThanks();
  return { done: done.rows, tasks: tasks.rows, thanks: thanks.rows, reload: done.reload };
}

/** «Heute erledigt»: durchgestrichen, mit Name und Danke. Höchstens drei Zeilen, der Rest auf Antippen. */
export function DoneToday({ data, match }: { data: ReturnType<typeof useDoneToday>; match: (t: DoneTask, doer: string | null) => boolean }) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  // «Zusammen gemacht» ist ein zweiter Eintrag zum selben Ämtli: nur den ersten zeigen, mit beiden Namen
  const rows = data.done
    .filter((c) => !c.together_of)
    .map((c) => ({ c, task: data.tasks.find((t) => t.id === c.task_id), partners: data.done.filter((x) => x.together_of === c.id) }))
    .filter((r) => r.task && [r.c, ...r.partners].some((x) => match(r.task!, x.member_id)));
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, SHORT);
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionHead title={tr('Heute erledigt')} count={String(rows.length)} />
      <ListGroup>
        {shown.map(({ c, task, partners }) => (
          <DoneNote key={c.id} completion={c} partners={partners.map((p) => p.member_id)} title={task!.title} thanks={data.thanks} showTitle />
        ))}
        {rows.length > shown.length ? (
          <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={styles.row}>
            <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('{0} weitere', rows.length - shown.length)}</ThemedText>
          </Pressable>
        ) : null}
      </ListGroup>
    </View>
  );
}

/** «Erledigt von Mami, 14:03», bei anderen mit Danke-Knopf. */
export function DoneNote({
  completion,
  partners = [],
  title,
  thanks,
  showTitle = false,
}: {
  completion: Pick<Completion, 'id' | 'member_id' | 'completed_at'>;
  partners?: (string | null)[];
  title: string;
  thanks: Given[];
  showTitle?: boolean;
}) {
  const theme = useTheme();
  const { members, me } = useHousehold();
  const doers = [completion.member_id, ...partners];
  const names = doers.map((id) => (id === me?.id ? tr('dir') : formerName(members, id))).join(' & ');
  const time = formatDateTime(completion.completed_at).slice(-5);
  const other = !doers.includes(me?.id ?? '') && members.some((m) => m.id === completion.member_id);
  const thanked = thanks.some((x) => x.completion_id === completion.id && x.member_id === me?.id && !x.rejected_at);
  const by = tr('Erledigt von {0}, {1}', names, time);
  return (
    <View style={styles.row}>
      <View style={[styles.check, { backgroundColor: theme.accent }]}>
        <Icon name="check" size={16} color={theme.onAccent} strokeWidth={3} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {showTitle ? (
          <ThemedText type="row" numberOfLines={2} style={{ textDecorationLine: 'line-through', color: theme.textMuted }}>
            {title}
          </ThemedText>
        ) : null}
        <ThemedText type={showTitle ? 'small' : 'row'} themeColor="textSecondary">
          {by}
        </ThemedText>
      </View>
      {other && thanked ? <ThemedText type="small" themeColor="textSecondary">{tr('💚 Gedankt')}</ThemedText> : null}
      {other && !thanked ? (
        <Pressable
          onPress={() => router.push({ pathname: '/thanks', params: { to: completion.member_id!, completion: completion.id, title } })}
          accessibilityRole="button"
          accessibilityLabel={tr('Danke sagen für {0}', title)}
          style={styles.thank}>
          <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Danke')}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: Spacing.two },
  check: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  thank: { minWidth: TouchTarget, minHeight: TouchTarget, alignItems: 'center', justifyContent: 'center' },
});
