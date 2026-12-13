import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { CheckCircle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Danger } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { t } from '@/i18n';
import { usePendingTaskIds } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import type { Member, Task } from '@/lib/supabase';
import { dueLabel, dueState, isoDate, repeatLabel } from '@/lib/tasks';

export function memberName(members: Member[], id: string | null): string | null {
  return members.find((m) => m.id === id)?.display_name ?? null;
}

/** S2: Personen, die nicht mehr im Haushalt sind, erscheinen im Verlauf als "Ehemaliges Mitglied". */
export function formerName(members: Member[], id: string | null): string {
  return memberName(members, id) ?? t('common.formerMember');
}

export function TaskRow({
  task,
  members,
  onComplete,
  showAssignee = true,
}: {
  task: Task;
  members: Member[];
  onComplete: (task: Task) => void;
  showAssignee?: boolean;
}) {
  const theme = useTheme();
  const pending = usePendingTaskIds().has(task.id);
  const today = isoDate(new Date());
  const state = dueState(task.due_on, today);
  const who = memberName(members, task.assignee_id);
  const standIn = memberName(members, task.stand_in_for);
  const parts = [
    showAssignee ? (who ? (standIn ? `${who} für ${standIn}` : who) : 'Noch niemand') : null,
    task.repeat_unit !== 'none' ? repeatLabel(task.repeat_unit, task.repeat_every) : null,
    pending ? 'wird gesendet' : null,
  ].filter(Boolean);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${task.title}, ${dueLabel(task.due_on, today)}`}>
      <CheckCircle checked={!!task.done_at || pending} onPress={() => !pending && onComplete(task)} label={`${task.title} erledigt`} />
      <View style={{ flex: 1 }}>
        <ThemedText numberOfLines={2}>{task.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {parts.join(' · ')}
        </ThemedText>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <ThemedText type="small" style={{ color: state === 'overdue' ? Danger : theme.textSecondary }}>
          {dueLabel(task.due_on, today)}
        </ThemedText>
        {task.swap_offered_by ? <ThemedText type="small" style={{ color: '#E08A00' }}>Zum Tausch</ThemedText> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
});
