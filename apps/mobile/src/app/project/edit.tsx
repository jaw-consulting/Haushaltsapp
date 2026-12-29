import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle, Segment } from '@/components/controls';
import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { confirmDestructive } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { CATEGORIES, categoryOf, type ProjectCategory } from '@/lib/planner';
import { parseMoney, PROJECT_STATUSES, type ProjectStatus } from '@/lib/projects';
import { supabase, PROJECT_COLUMNS, type Project } from '@/lib/supabase';
import { addDays, dueLabel, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

export default function EditProject() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('idea');
  const [category, setCategory] = useState<ProjectCategory>('house');
  const [owner, setOwner] = useState<string | null>(me?.id ?? null);
  const [budget, setBudget] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('projects')
      .select(PROJECT_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        const p = data as Project | null;
        if (!p) return;
        setTitle(p.title);
        setDescription(p.description ?? '');
        setStatus(p.status);
        setCategory(categoryOf(p.category).key);
        setOwner(p.owner_id);
        setBudget(p.budget !== null ? String(p.budget) : '');
        setDue(p.due_on);
      });
  }, [id]);

  const budgetValue = budget.trim() ? parseMoney(budget) : null;
  const budgetInvalid = budget.trim() !== '' && budgetValue === null;

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const row = {
      household_id: household.id,
      title: title.trim(),
      description: description.trim() || null,
      category,
      status,
      owner_id: owner,
      budget: budgetValue,
      due_on: due,
    };
    const res = id
      ? await supabase.from('projects').update(row).eq('id', id).select('id').single()
      : await supabase.from('projects').insert(row).select('id').single();
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    if (id) goBack();
    else router.replace({ pathname: '/project/[id]', params: { id: (res.data as { id: string }).id } });
  }

  function remove() {
    confirmDestructive(tr('Projekt löschen?'), tr('«{0}» mit allen Teilaufgaben, Plänen, Material, Kosten und Belegen wird gelöscht.', title), tr('Löschen'), async () => {
      const { data } = await supabase.from('attachments').select('storage_path').eq('project_id', id);
      const { error: e } = await supabase.from('projects').delete().eq('id', id);
      if (e) return setError(friendlyError(e));
      const paths = ((data as { storage_path: string }[] | null) ?? []).map((a) => a.storage_path);
      if (paths.length) await supabase.storage.from('attachments').remove(paths);
      router.dismissTo('/projects');
    });
  }

  return (
    <Screen>
      <Field
        label={tr('Projekt')}
        value={title}
        onChangeText={setTitle}
        placeholder={tr('z. B. Estrich Outdoor-Ecke')}
        maxLength={80}
        autoFocus={!id}
      />
      <Segment options={CATEGORIES} value={category} onChange={setCategory} />
      <Field label={tr('Beschreibung (optional)')} value={description} onChangeText={setDescription} multiline maxLength={2000} />
      <SectionTitle>{tr('Status')}</SectionTitle>
      <Chips options={PROJECT_STATUSES} value={status} onChange={setStatus} />
      <SectionTitle>{tr('Wer kümmert sich?')}</SectionTitle>
      <Chips
        options={members.filter((m) => m.user_id).map((m) => ({ key: m.id, label: m.display_name }))}
        value={owner}
        onChange={setOwner}
      />
      <Field label={tr('Budget in CHF (optional)')} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" placeholder={tr('z. B. 1500')} />
      {budgetInvalid ? <ErrorText>{tr('Bitte einen Betrag wie 1500 oder 1’500.50 eingeben.')}</ErrorText> : null}
      <SectionTitle>{tr('Fertig bis')}</SectionTitle>
      <Chips
        options={[
          { key: 'none', label: tr('Offen') },
          { key: addDays(today, 30), label: tr('In einem Monat') },
          { key: addDays(today, 90), label: tr('In drei Monaten') },
          ...(due && ![addDays(today, 30), addDays(today, 90)].includes(due) ? [{ key: due, label: dueLabel(due, today) }] : []),
        ]}
        value={due ?? 'none'}
        onChange={(k) => setDue(k === 'none' ? null : k)}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!title.trim() || budgetInvalid} />
      {id ? <Button title={tr('Projekt löschen')} variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
