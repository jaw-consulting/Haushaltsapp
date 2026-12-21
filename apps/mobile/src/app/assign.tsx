import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, TASK_COLUMNS, type Task } from '@/lib/supabase';
import { CATEGORY_META, repeatLabel } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/**
 * Bedienbarkeits-Test 2026-12-21: Nach der Einrichtung sind alle Ämtli «offen». Hier verteilt man sie mit je einem Tipp.
 * Was offen bleibt, nimmt, wer Zeit hat.
 */
export default function Assign() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { members, me } = useHousehold();
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.eq('assignment', 'open').is('archived_at', null).is('done_at', null).eq('module', 'chores').order('title'),
  );
  // Zugeteilte bleiben bis zum Verlassen sichtbar, damit sich die Liste beim Tippen nicht verschiebt
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);
  const rows = [...seen, ...tasks.rows.filter((t) => !seen.some((s) => s.id === t.id))];
  const people = [...members].sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id));

  async function give(t: Task, who: string) {
    setError(null);
    const open = who === 'open';
    setPicked((p) => ({ ...p, [t.id]: who }));
    if (!seen.some((s) => s.id === t.id)) setSeen((s) => [...s, t]);
    const { error: e } = await supabase
      .from('tasks')
      .update(open ? { assignment: 'open', assignee_id: null } : { assignment: 'person', assignee_id: who })
      .eq('id', t.id);
    if (e) setError(friendlyError(e));
  }

  // Nichts zu verteilen: direkt weiter, ohne leeren Zwischenschritt
  const nothing = !tasks.loading && rows.length === 0;
  useEffect(() => {
    if (nothing && first) router.replace('/');
  }, [nothing, first]);

  function done() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Ämtli verteilen') }} />
      <Hint>
        {first
          ? tr('Willkommen! Tippe bei jedem Ämtli, wer es übernimmt. Was offen bleibt, nimmt, wer gerade Zeit hat.')
          : tr('Tippe bei jedem Ämtli, wer es übernimmt. Was offen bleibt, nimmt, wer gerade Zeit hat.')}
      </Hint>
      {!tasks.loading && rows.length === 0 ? <Hint>{tr('Alle Ämtli sind verteilt.')}</Hint> : null}
      {rows.map((t) => (
        <Card key={t.id}>
          <View style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">{`${CATEGORY_META[t.category]?.icon ?? ''} ${t.title}`}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {repeatLabel(t.repeat_unit, t.repeat_every, t.repeat_weekdays)}
            </ThemedText>
          </View>
          <Chips
            options={[
              ...people.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('Ich') : m.display_name })),
              { key: 'open', label: tr('Offen') },
            ]}
            value={picked[t.id] ?? 'open'}
            onChange={(k) => give(t, k)}
          />
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Fertig')} onPress={done} />
    </Screen>
  );
}
