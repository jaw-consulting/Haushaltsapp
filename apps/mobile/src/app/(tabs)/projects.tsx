import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { BuildEntry } from '@/components/build-bits';
import { Icon } from '@/components/icons';
import { ProjectCategoryTile } from '@/components/planner-bits';
import { PlusNotice } from '@/components/plus-bits';
import { ProjectCard, useProjectSummaries } from '@/components/project-bits';
import { ThemedText } from '@/components/themed-text';
import { Hint, ListGroup, ListRow, TabScreen, useElevation, useWide } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { CATEGORIES, categoryOf } from '@/lib/planner';
import { PROJECT_STATUSES, type ProjectStatus } from '@/lib/projects';
import { PROJECT_COLUMNS, type Project } from '@/lib/supabase';

/** F11 und spec 23: Bauplaner mit den drei Kategorien Haus, Garten und Auto, darunter alle Projekte. */
export default function Projects() {
  const theme = useTheme();
  const elevation = useElevation();
  const wide = useWide();
  const [filter, setFilter] = useState<ProjectStatus | 'active'>('active');
  const projects = useLive<Project>('projects', PROJECT_COLUMNS, (q) => q.is('archived_at', null).order('created_at', { ascending: false }));
  const summaries = useProjectSummaries(projects.rows);
  const { reload } = projects;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const shown = projects.rows.filter((p) => (filter === 'active' ? p.status !== 'done' : p.status === filter));

  return (
    <TabScreen title={tr('Bauplaner')} subtitle={tr('Planen, zeichnen, bauen')}>
      <PlusNotice />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: Spacing.two + 4 }}>
        {CATEGORIES.map((c) => {
          const n = projects.rows.filter((p) => p.status !== 'done' && categoryOf(p.category).key === c.key).length;
          return (
            <Pressable
              key={c.key}
              onPress={() => router.push({ pathname: '/project/area', params: { category: c.key } })}
              accessibilityRole="button"
              accessibilityLabel={`${c.label}, ${c.hint}`}
              style={({ pressed }) => [styles.tile, elevation, wide ? styles.tileWide : null, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 }]}>
              <ProjectCategoryTile category={c.key} size={56} />
              <View style={wide ? null : { flex: 1 }}>
                <ThemedText type="section">{c.label}</ThemedText>
                <Hint>{n > 0 ? tr('{0} laufend', n) : c.hint}</Hint>
              </View>
              {wide ? null : <Icon name="chevron" size={20} color={theme.textSecondary} />}
            </Pressable>
          );
        })}
      </View>
      <BuildEntry />
      {projects.rows.length > 0 ? (
        <>
          <SectionTitle>{tr('Alle Projekte')}</SectionTitle>
          <Chips scroll options={[{ key: 'active', label: tr('Laufend') }, ...PROJECT_STATUSES]} value={filter} onChange={(k) => setFilter(k as ProjectStatus | 'active')} />
          {shown.map((p) => (
            <ProjectCard key={p.id} project={p} summary={summaries.find((x) => x.project_id === p.id)} />
          ))}
          {shown.length === 0 ? <Hint>{tr('Hier ist gerade nichts.')}</Hint> : null}
        </>
      ) : null}
      {/* Design-Nachtschicht: Adressbuch als Zeile wie überall, statt Abschnitt mit losem Knopf */}
      <ListGroup>
        <ListRow icon="users" tint="house" title={tr('Handwerker und Firmen')} hint={tr('Adressbuch')} onPress={() => router.push('/contacts')} />
      </ListGroup>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  tileWide: { flex: 1, flexDirection: 'column', alignItems: 'flex-start' },
  tile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card, minHeight: 88 },
});
