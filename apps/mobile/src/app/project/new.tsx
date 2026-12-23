import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { tr } from '@/i18n';

import { SectionTitle } from '@/components/controls';
import { Plan3D, PlanSheet } from '@/components/plan-view';
import { SpaceEditor } from '@/components/planner-bits';
import { Button, ErrorText, Field, Screen, ToggleRow } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { categoryOf, defaultSpace, writePlan, type Space } from '@/lib/planner';
import { planFrom, templateByKey } from '@/lib/project-templates';
import { parseMoney } from '@/lib/projects';
import { supabase } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Spec 23: neues Projekt mit Massen. Das Bild zeigt sofort, wie der Start aussieht. */
export default function NewProject() {
  const params = useLocalSearchParams<{ category?: string; template?: string }>();
  const cat = categoryOf(params.category);
  const template = templateByKey(params.template);
  const { household, me } = useHousehold();
  const [title, setTitle] = useState(template?.title ?? '');
  const [budget, setBudget] = useState('');
  const [space, setSpace] = useState<Space>(template?.space ?? defaultSpace(cat.key));
  const [steps, setSteps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = useMemo(() => planFrom(template, space), [template, space]);
  const money = budget.trim() ? parseMoney(budget) : null;
  const badMoney = budget.trim() !== '' && money === null;

  async function create() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const hh = household.id;
    const { data, error: e } = await supabase
      .from('projects')
      .insert({ household_id: hh, title: title.trim(), category: cat.key, status: 'planned', owner_id: me?.id ?? null, budget: money })
      .select('id')
      .single();
    if (e || !data) {
      setBusy(false);
      return setError(friendlyError(e));
    }
    const projectId = (data as { id: string }).id;
    const drawing = await supabase
      .from('drawings')
      .insert({ household_id: hh, project_id: projectId, title: tr('Plan'), ...writePlan(plan) })
      .select('id')
      .single();
    let failed = drawing.error;
    if (template && steps) {
      let start = isoDate(new Date());
      const rows = template.phases.map((p, position) => {
        const row = { household_id: hh, project_id: projectId, title: p.title, position, starts_on: start, ends_on: addDays(start, p.days - 1) };
        start = addDays(start, p.days);
        return row;
      });
      const phases = await supabase.from('project_phases').insert(rows).select('id, position');
      failed = failed ?? phases.error;
      const ids = (phases.data as { id: string; position: number }[] | null) ?? [];
      const tasks = template.phases.flatMap((p, position) =>
        p.tasks.map((t) => ({
          household_id: hh,
          module: 'renovation',
          project_id: projectId,
          phase_id: ids.find((x) => x.position === position)?.id ?? null,
          title: t.slice(0, 80),
          category: 'other',
          repeat_unit: 'none',
          assignment: 'open',
        })),
      );
      if (tasks.length && !phases.error) failed = failed ?? (await supabase.from('tasks').insert(tasks)).error;
    }
    // Nutzertest R2 E15: Material aus den Massen (z. B. Farbmenge), mit einem Tipp in die Einkaufsliste
    const mats = template?.materials?.(space) ?? [];
    if (mats.length && steps) {
      const res = await supabase.from('materials').insert(mats.map((m) => ({ household_id: hh, project_id: projectId, title: m.title, quantity: m.quantity, unit: m.unit })));
      failed = failed ?? res.error;
    }
    setBusy(false);
    // Das Projekt steht. Fehlt ein Teil, zeigt die Übersicht, was da ist, und alles lässt sich dort nachholen.
    router.replace({ pathname: '/project/[id]', params: { id: projectId, ...(failed ? { incomplete: '1' } : {}) } });
    const plansId = (drawing.data as { id: string } | null)?.id;
    if (plansId && !failed) router.push({ pathname: '/project/plan', params: { id: plansId } });
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: template?.title ?? tr('Neues Projekt') }} />
      <PlanSheet>
        <Plan3D plan={plan} height={240} />
      </PlanSheet>
      <Field label={tr('Name')} value={title} onChangeText={setTitle} maxLength={80} placeholder={cat.key === 'car' ? tr('z. B. Unser Camper') : cat.key === 'garden' ? tr('z. B. Sitzplatz') : tr('z. B. Estrich Outdoor-Ecke')} />
      <SectionTitle>{cat.key === 'car' ? tr('Welches Fahrzeug?') : cat.key === 'garden' ? tr('Wie gross ist die Fläche?') : tr('Wie gross ist der Raum?')}</SectionTitle>
      <SpaceEditor space={space} onChange={setSpace} />
      <Field label={tr('Budget in CHF (optional)')} value={budget} onChangeText={setBudget} inputMode="decimal" placeholder={tr('z. B. 1500')} />
      {badMoney ? <ErrorText>{tr('Bitte einen Betrag wie 1500 oder 1’500.50 eingeben.')}</ErrorText> : null}
      {template ? (
        <ToggleRow
          label={tr('Phasen und Aufgaben mitnehmen')}
          description={template.phases.map((p) => p.title).join(' · ')}
          value={steps}
          onChange={setSteps}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Projekt starten')} onPress={create} loading={busy} disabled={!title.trim() || badMoney} />
    </Screen>
  );
}
