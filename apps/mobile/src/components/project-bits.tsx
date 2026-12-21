import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { ProjectCategoryTile } from '@/components/planner-bits';
import { memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Accent, Card, Danger, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { budgetState, formatMoney, statusLabel } from '@/lib/projects';
import { supabase, type Project, type ProjectSummary } from '@/lib/supabase';
import { dueLabel, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

export function useProjectSummaries(reloadKey: unknown) {
  const { household } = useHousehold();
  const [rows, setRows] = useState<ProjectSummary[]>([]);
  useEffect(() => {
    if (!household) return;
    let alive = true;
    supabase.rpc('project_summary', { p_household_id: household.id }).then(({ data }) => alive && setRows((data as ProjectSummary[]) ?? []));
    return () => {
      alive = false;
    };
  }, [household, reloadKey]);
  return rows;
}

export function BudgetBar({ spent, budget, currency }: { spent: number; budget: number | null; currency: string }) {
  const theme = useTheme();
  const s = budgetState(Number(spent), budget === null ? null : Number(budget));
  if (s.level === 'none') return <Hint>{tr('Ausgegeben: {0}', formatMoney(Number(spent), currency))}</Hint>;
  const color = s.level === 'over' ? Danger : s.level === 'warn' ? '#E08A00' : Accent;
  return (
    <View style={{ gap: Spacing.one }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.backgroundSelected }}>
        <View style={{ width: `${Math.min(100, Math.round((s.ratio ?? 0) * 100))}%`, height: 8, borderRadius: 4, backgroundColor: color }} />
      </View>
      <Hint>{`${formatMoney(Number(spent), currency)} von ${formatMoney(Number(budget), currency)}${s.level === 'over' ? tr(' · Budget überschritten') : ''}`}</Hint>
    </View>
  );
}


/** Ein Projekt in der Liste: Kategorie, Stand, nächster Termin, Budget. */
export function ProjectCard({ project: p, summary: s }: { project: Project; summary?: ProjectSummary }) {
  const { members } = useHousehold();
  const today = isoDate(new Date());
  return (
    <Pressable onPress={() => router.push({ pathname: '/project/[id]', params: { id: p.id } })} accessibilityRole="button">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
          <ProjectCategoryTile category={p.category} />
          <View style={{ flex: 1 }}>
            <ThemedText type="row">{p.title}</ThemedText>
            <Hint>
              {[
                statusLabel(p.status),
                memberName(members, p.owner_id),
                s ? tr('{0}/{1} Aufgaben', s.done_tasks, Number(s.open_tasks) + Number(s.done_tasks)) : null,
                s?.next_due ? tr('nächster Termin {0}', dueLabel(s.next_due, today)) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Hint>
          </View>
        </View>
        <BudgetBar spent={s?.spent ?? 0} budget={p.budget} currency={p.currency} />
      </Card>
    </Pressable>
  );
}
