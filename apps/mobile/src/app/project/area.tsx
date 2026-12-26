import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { SectionTitle } from '@/components/controls';
import { BuildEntry } from '@/components/build-bits';
import { Icon } from '@/components/icons';
import { Plan3D } from '@/components/plan-view';
import { ProjectCategoryTile } from '@/components/planner-bits';
import { PlusNotice, usePlus } from '@/components/plus-bits';
import { ProjectCard, useProjectSummaries } from '@/components/project-bits';
import { ThemedText } from '@/components/themed-text';
import { Hint, ListGroup, ListRow, Screen, useElevation, useWide } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { categoryOf } from '@/lib/planner';
import { planFrom, templatesFor, type ProjectTemplate } from '@/lib/project-templates';
import { PROJECT_COLUMNS, type Project } from '@/lib/supabase';

/** Spec 23: eine Kategorie (Haus, Garten, Auto) mit ihren Projekten und fertigen Starts. */
export default function ProjectArea() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const cat = categoryOf(category);
  const { withPlus } = usePlus();
  const wide = useWide();
  const projects = useLive<Project>('projects', PROJECT_COLUMNS, (q) => q.is('archived_at', null).order('created_at', { ascending: false }));
  const summaries = useProjectSummaries(projects.rows);
  const mine = projects.rows.filter((p) => categoryOf(p.category).key === cat.key);
  const start = (template?: string) =>
    withPlus(() => router.push({ pathname: '/project/new', params: { category: cat.key, ...(template ? { template } : {}) } }))();

  return (
    <Screen>
      <Stack.Screen options={{ title: cat.label }} />
      <PlusNotice />
      {mine.length > 0 ? (
        <>
          <SectionTitle>{tr('Deine Projekte')}</SectionTitle>
          {mine.map((p) => (
            <ProjectCard key={p.id} project={p} summary={summaries.find((x) => x.project_id === p.id)} />
          ))}
        </>
      ) : null}
      <SectionTitle>{tr('Was möchtest du bauen?')}</SectionTitle>
      <BuildEntry category={cat.key} />
      <Hint>{tr('Jeder Start bringt einen Plan, Phasen und Aufgaben mit. Alles lässt sich ändern.')}</Hint>
      <View style={styles.grid}>
        {templatesFor(cat.key).map((t) => (
          <TemplateCard key={t.key} template={t} wide={wide} onPress={() => start(t.key)} />
        ))}
      </View>
      <ListGroup>
        <ListRow leading={<ProjectCategoryTile category={cat.key} size={40} />} title={tr('Eigenes Projekt')} hint={tr('Mit leerem Plan beginnen')} onPress={() => start()} />
      </ListGroup>
    </Screen>
  );
}

function TemplateCard({ template, wide, onPress }: { template: ProjectTemplate; wide: boolean; onPress: () => void }) {
  const theme = useTheme();
  const elevation = useElevation();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${template.title}, ${template.hint}`}
      style={({ pressed }) => [styles.card, elevation, { width: wide ? '48%' : '100%', backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 }]}>
      <View pointerEvents="none" style={{ padding: Spacing.two }}>
        <Plan3D plan={planFrom(template, template.space)} height={170} />
      </View>
      <View style={styles.cardText}>
        <View style={{ flex: 1 }}>
          <ThemedText type="row">{template.title}</ThemedText>
          <Hint>{template.hint}</Hint>
        </View>
        <Icon name="chevron" size={18} color={theme.textSecondary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  card: { borderRadius: Radius.card, overflow: 'hidden' },
  cardText: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
});
