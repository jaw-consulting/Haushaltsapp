import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { SundayCard, TeamCard } from '@/components/team-bits';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';
import { addDays, isoDate, weekStart } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { formatDate } from '@/lib/format';

type Row = {
  member_id: string;
  display_name: string;
  points: number;
  done: number;
  expected_share: number | null;
  actual_share: number | null;
};

/**
 * F5/A4: Beitrag pro Person, neutral dargestellt (alphabetisch, gleiche Farbe, keine Rangliste).
 * Die Markierung zeigt den vereinbarten Anteil.
 */
export default function Week() {
  const { household } = useHousehold();
  const theme = useTheme();
  const [start, setStart] = useState(weekStart(isoDate(new Date())));
  const [rows, setRows] = useState<Row[]>([]);
  const [alert, setAlert] = useState(false);
  const thisWeek = weekStart(isoDate(new Date()));

  useEffect(() => {
    if (!household) return;
    let alive = true;
    Promise.all([
      supabase.rpc('weekly_review', { p_household_id: household.id, p_week_start: start }),
      supabase.rpc('balance_alert', { p_household_id: household.id, p_last_week_start: addDays(thisWeek, -7) }),
    ]).then(([r, a]) => {
      if (!alive) return;
      setRows((r.data as Row[]) ?? []);
      setAlert(!!a.data);
    });
    return () => {
      alive = false;
    };
  }, [household, start, thisWeek]);

  const adults = rows.filter((r) => r.expected_share !== null);
  const total = adults.reduce((s, r) => s + Number(r.points), 0);

  return (
    <Screen>
      {start === thisWeek ? (
        <>
          <TeamCard />
          <SundayCard always />
          <Button title={tr('Gemeinsames Ziel ändern')} variant="ghost" onPress={() => router.push('/team')} />
        </>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button title="‹" variant="secondary" onPress={() => setStart(addDays(start, -7))} />
        <ThemedText>{start === thisWeek ? tr('Diese Woche') : `${formatDate(start)} – ${formatDate(addDays(start, 6))}`}</ThemedText>
        <Button title="›" variant="secondary" disabled={start >= thisWeek} onPress={() => setStart(addDays(start, 7))} />
      </View>

      {alert ? (
        <Card>
          <ThemedText type="smallBold">{tr('Vorschlag zum Ausgleich')}</ThemedText>
          <Hint>
            {tr('Seit drei Wochen ist die Verteilung deutlich anders als vereinbart. Wie wäre es, ein, zwei Ämtli neu zu verteilen oder auf «abwechselnd» zu stellen?')}
          </Hint>
          <Button title={tr('Ämtli ansehen')} variant="secondary" onPress={() => router.push('/tasks')} />
        </Card>
      ) : null}

      <Card>
        {adults.length === 0 || total === 0 ? <Hint>{tr('In dieser Woche wurde noch nichts erledigt.')}</Hint> : null}
        {total > 0 &&
          adults.map((r) => (
            <View key={r.member_id} style={{ gap: Spacing.one, paddingVertical: Spacing.one }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText>{r.display_name}</ThemedText>
                <Hint>{tr('{0} erledigt · {1} %', r.done, Math.round(Number(r.actual_share ?? 0) * 100))}</Hint>
              </View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.backgroundSelected }}>
                <View
                  style={{
                    width: `${Math.round(Number(r.actual_share ?? 0) * 100)}%`,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: Accent,
                  }}
                />
                <View
                  accessibilityRole="image"
                  accessibilityLabel={tr('Vereinbart {0} Prozent', Math.round(Number(r.expected_share) * 100))}
                  style={{
                    position: 'absolute',
                    left: `${Math.round(Number(r.expected_share) * 100)}%`,
                    top: -3,
                    width: 2,
                    height: 16,
                    backgroundColor: theme.text,
                  }}
                />
              </View>
            </View>
          ))}
      </Card>
      <Hint>
        {tr('Gezählt wird nach Aufwand: klein 1, mittel 2, gross 3 Punkte. Der Strich zeigt den vereinbarten Anteil, Abwesenheiten sind berücksichtigt.')}
      </Hint>
      {rows.some((r) => r.expected_share === null && Number(r.done) > 0) ? (
        <Hint>{tr('Kinder: {0}', rows
          .filter((r) => r.expected_share === null && Number(r.done) > 0)
          .map((r) => `${r.display_name} ${r.done}×`)
          .join(', '))}</Hint>
      ) : null}
    </Screen>
  );
}
