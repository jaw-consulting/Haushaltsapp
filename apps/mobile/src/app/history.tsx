import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { formerName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { supabase, type Completion, type Task } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { formatDayLong } from '@/lib/format';

/** F8 Verlauf: wer hat was erledigt, mit Danke (F9). */
export default function History() {
  const { household, members, me } = useHousehold();
  const [person, setPerson] = useState('all');
  const list = useLive<Completion>('completions', 'id, task_id, member_id, recorded_by, points, completed_at', (q) =>
    (person === 'all' ? q : q.eq('member_id', person)).order('completed_at', { ascending: false }).limit(100), [person]);
  const tasks = useLive<Task>('tasks', 'id, title', (q) => q.in('id', [...new Set(list.rows.map((c) => c.task_id))]), [list.rows]);
  const thanks = useLive<{ id: string; completion_id: string | null; member_id: string; kind: string; rejected_at: string | null }>(
    'thanks',
    'id, completion_id, member_id, kind, rejected_at',
    (q) => q.is('rejected_at', null),
  );

  const byDay = useMemo(() => {
    const groups = new Map<string, Completion[]>();
    for (const c of list.rows) {
      const day = isoDate(new Date(c.completed_at));
      groups.set(day, [...(groups.get(day) ?? []), c]);
    }
    return [...groups.entries()];
  }, [list.rows]);

  async function toggleThanks(c: Completion) {
    if (!me || !household || c.member_id === me.id) return;
    const mine = thanks.rows.find((t) => t.completion_id === c.id && t.member_id === me.id);
    if (mine) await supabase.rpc('undo_thanks', { p_thanks_id: mine.id });
    else await supabase.rpc('send_thanks', { p_household_id: household.id, p_to_member_id: c.member_id, p_completion_id: c.id });
    thanks.reload();
  }

  const today = isoDate(new Date());
  return (
    <Screen>
      <Chips scroll options={[{ key: 'all', label: tr('Alle') }, ...members.map((m) => ({ key: m.id, label: m.display_name }))]} value={person} onChange={setPerson} />
      {list.rows.length === 0 && !list.loading ? <Hint>{tr('Noch nichts erledigt.')}</Hint> : null}
      {byDay.map(([day, items]) => (
        <View key={day} style={{ gap: Spacing.two }}>
          <SectionTitle>{day === today ? tr('Heute') : formatDayLong(day)}</SectionTitle>
          {items.map((c) => {
            const n = thanks.rows.filter((t) => t.completion_id === c.id).length;
            const mine = thanks.rows.some((t) => t.completion_id === c.id && t.member_id === me?.id);
            return (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                <View style={{ flex: 1 }}>
                  <ThemedText>{tasks.rows.find((t) => t.id === c.task_id)?.title ?? tr('Ämtli')}</ThemedText>
                  <Hint>
                    {thanks.rows.some((t) => t.completion_id === c.id && t.kind === 'thanks')
                      ? tr('{0} · als Danke eingetragen', formerName(members, c.member_id))
                      : formerName(members, c.member_id)}
                  </Hint>
                </View>
                <Pressable onPress={() => toggleThanks(c)} disabled={c.member_id === me?.id} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('Danke')}>
                  <ThemedText>{`${mine ? '💛' : '🤍'} ${n || ''}`}</ThemedText>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
