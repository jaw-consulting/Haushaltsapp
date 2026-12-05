import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { memberName } from '@/components/task-row';
import { PlusNotice, usePlus } from '@/components/plus-bits';
import { ThemedText } from '@/components/themed-text';
import { BudgetBar, useProjectSummaries } from '@/components/project-bits';
import { Button, Card, Hint, TabScreen } from '@/components/ui';
import { useLive } from '@/hooks/use-live';
import { setPlusHandler } from '@/lib/plus-button';
import { PROJECT_STATUSES, statusLabel, type ProjectStatus } from '@/lib/projects';
import { PROJECT_COLUMNS, type Project } from '@/lib/supabase';
import { dueLabel, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** F11: Projekte nach Status, mit Budget und nächstem Termin. */
export default function Projects() {
  const { members } = useHousehold();
  const { withPlus } = usePlus();
  // Plus-Knopf der Navigation legt hier ein neues Element an
  useFocusEffect(
    useCallback(() => {
      setPlusHandler('/projects', withPlus(() => router.push('/project/edit')));
      return () => setPlusHandler('/projects', null);
    }, [withPlus]),
  );
  const [filter, setFilter] = useState<ProjectStatus | 'active'>('active');
  const projects = useLive<Project>('projects', PROJECT_COLUMNS, (q) => q.is('archived_at', null).order('created_at', { ascending: false }));
  const summaries = useProjectSummaries(projects.rows);
  const today = isoDate(new Date());

  const shown = projects.rows.filter((p) => (filter === 'active' ? p.status !== 'done' : p.status === filter));

  return (
    <TabScreen title={tr('Bau & Umbau')}>
      <PlusNotice />
      <Button title={tr('Neues Projekt')} onPress={withPlus(() => router.push('/project/edit'))} />
      <Chips scroll options={[{ key: 'active', label: tr('Laufend') }, ...PROJECT_STATUSES]} value={filter} onChange={(k) => setFilter(k as ProjectStatus | 'active')} />
      {shown.length === 0 && !projects.loading ? <Hint>{tr('Keine Projekte. Vom kleinen Regal bis zum Badumbau: alles hat hier Platz.')}</Hint> : null}
      {shown.map((p) => {
        const s = summaries.find((x) => x.project_id === p.id);
        return (
          <Pressable key={p.id} onPress={() => router.push({ pathname: '/project/[id]', params: { id: p.id } })} accessibilityRole="button">
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>{p.title}</ThemedText>
                <Hint>{statusLabel(p.status)}</Hint>
              </View>
              <Hint>
                {[
                  memberName(members, p.owner_id),
                  s ? `${s.done_tasks}/${Number(s.open_tasks) + Number(s.done_tasks)} Aufgaben` : null,
                  s?.next_due ? tr('nächster Termin {0}', dueLabel(s.next_due, today)) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Hint>
              <BudgetBar spent={s?.spent ?? 0} budget={p.budget} currency={p.currency} />
            </Card>
          </Pressable>
        );
      })}
      <SectionTitle>{tr('Adressbuch')}</SectionTitle>
      <Button title={tr('Handwerker und Firmen')} variant="secondary" onPress={() => router.push('/contacts')} />
    </TabScreen>
  );
}
