import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Accent, Danger, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { budgetState, formatMoney } from '@/lib/projects';
import { supabase, type ProjectSummary } from '@/lib/supabase';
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

