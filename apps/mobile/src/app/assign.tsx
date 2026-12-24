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
import { balancedStarts, CATEGORY_META, repeatLabel } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/**
 * Bedienbarkeits-Test 2026-12-21: Nach der Einrichtung sind alle Ämtli «offen». Hier verteilt man sie mit je einem Tipp.
 * Was offen bleibt, nimmt, wer Zeit hat.
 */
export default function Assign() {
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { members, me, household } = useHousehold();
  const all = useLive<Task>('tasks', TASK_COLUMNS, (q) =>
    q.in('assignment', ['open', 'rotate']).is('archived_at', null).is('done_at', null).eq('module', 'chores').order('title'),
  );
  const tasks = { loading: all.loading, rows: all.rows.filter((t) => t.assignment === 'open') };
  // Nutzertest R2 E4: In der WG gehört alles «der Reihe nach» allen; wer neu dazukommt, wird in die Reihen aufgenommen
  const wg = household?.household_type === 'shared';
  const adults = members.filter((m) => m.user_id).map((m) => m.id);
  const missing = (t: Task) => t.assignment === 'rotate' && adults.some((id) => !(t.rotation_ids ?? []).includes(id));
  // R14 E55: auch in Familien mit einem Tipp abwechselnd unter den Erwachsenen (nur offene Ämtli, bestehende Reihen bleiben)
  const toRotate = adults.length > 1 ? all.rows.filter((t) => t.assignment === 'open' || (wg && missing(t))) : [];
  const [rotated, setRotated] = useState<number | null>(null);

  // R13 E53: alles auf einmal speichern; solange es läuft, ist «Fertig» gesperrt
  const [busy, setBusy] = useState(false);
  async function rotateAll() {
    if (busy) return;
    setError(null);
    setBusy(true);
    const list = toRotate;
    // Wer gerade dran ist, bleibt dran; die übrigen so, dass alle pro Woche ähnlich viel haben (R13 E54)
    const starts = balancedStarts(all.rows.filter((t) => t.assignment === 'rotate' || list.includes(t)), adults);
    const jobs = list.map((t) => {
      const current = starts[t.id] ?? adults[0];
      return supabase.from('tasks').update({ assignment: 'rotate', rotation_ids: adults, assignee_id: current }).eq('id', t.id);
    });
    const results = await Promise.all(jobs);
    setBusy(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) return setError(friendlyError(failed.error));
    setRotated(list.length);
    setSeen([]);
  }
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
  const nothing = !tasks.loading && rows.length === 0 && toRotate.length === 0 && rotated === null;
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
      {toRotate.length > 0 && rotated === null ? (
        <Card>
          {/* D19: kein Titel, der gleich lautet wie der Knopf: sonst tippt man auf den Titel und nichts passiert */}
          <Hint>
            {wg
              ? tr('{0} Ämtli wechseln danach reihum unter allen {1}. Wer dran ist, sieht es auf der Startseite.', toRotate.length, adults.length)
              : tr('{0} offene Ämtli wechseln danach unter den {1} Erwachsenen ab. Wer dran ist, sieht es auf der Startseite.', toRotate.length, adults.length)}
          </Hint>
          <Button title={wg ? tr('Alle der Reihe nach') : tr('Abwechselnd unter den Erwachsenen')} onPress={rotateAll} loading={busy} disabled={busy} />
        </Card>
      ) : null}
      {rotated !== null ? <Hint>{tr('Erledigt: {0} Ämtli wechseln jetzt der Reihe nach.', rotated)}</Hint> : null}
      {!tasks.loading && rows.length === 0 && toRotate.length === 0 && rotated === null ? <Hint>{tr('Alle Ämtli sind verteilt.')}</Hint> : null}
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
      <Button title={tr('Fertig')} onPress={done} disabled={busy} />
    </Screen>
  );
}
