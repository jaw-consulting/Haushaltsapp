import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';
import { confirmDestructive } from '@/lib/confirm';

import { PhaseTimeline } from '@/components/bau-bits';
import { DrawingCanvas } from '@/components/drawing-canvas';
import { Plan3D } from '@/components/plan-view';
import { CheckCard, ProjectCategoryTile } from '@/components/planner-bits';
import { Chips, SectionTitle, Toast } from '@/components/controls';
import { BuildCard, BuildEntry } from '@/components/build-bits';
import { Icon } from '@/components/icons';
import { BudgetBar, useProjectSummaries } from '@/components/project-bits';
import { usePlus } from '@/components/plus-bits';
import { TaskRow, memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, HeaderButton, Hint, ListGroup, ListRow, Screen, useElevation } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useComplete } from '@/hooks/use-complete';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import {
  DRAWING_COLUMNS,
  formatMinutes,
  MATERIAL_COLUMNS,
  materialState,
  materialTotals,
  parseDuration,
  PHASE_COLUMNS,
  POST_COLUMNS,
  POST_KINDS,
  PROJECT_SECTIONS,
  quantityLabel,
  sumMinutesBy,
  WORK_LOG_COLUMNS,
  type Drawing,
  type Material,
  type Phase,
  type PostKind,
  type ProjectPost,
  type ProjectSection,
  type WorkLog,
} from '@/lib/bauplaner';
import { friendlyError } from '@/lib/errors';
import { readBuild } from '@/lib/build/model';
import { categoryOf, defaultSpace, readPlan, writePlan, type ProjectCategory } from '@/lib/planner';
import { templateByKey, type Check } from '@/lib/project-templates';
import { formatDate, formatDayShort } from '@/lib/format';
import { EXPENSE_KINDS, formatMoney, PROJECT_STATUSES, type ProjectStatus } from '@/lib/projects';
import {
  supabase,
  ATTACHMENT_COLUMNS,
  PROJECT_COLUMNS,
  TASK_COLUMNS,
  type Attachment,
  type Contact,
  type Expense,
  type Project,
  type Task,
} from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { pickFile, pickImage, takePhoto, uploadProjectFile, type PickedFile } from '@/lib/upload';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

type PhaseTask = Task & { phase_id: string | null };

/** F11/F12 + H5: Projekt mit Abschnitten Übersicht, Aufgaben, Pläne, Material, Kosten, Zeit, Feed. */
export default function ProjectDetail() {
  const { id, section: initial, incomplete } = useLocalSearchParams<{ id: string; section?: ProjectSection; incomplete?: string }>();
  const { household, members } = useHousehold();
  const { withPlus } = usePlus();
  const [section, setSection] = useState<ProjectSection>(initial ?? 'overview');
  const project = useLive<Project>('projects', PROJECT_COLUMNS, (q) => q.eq('id', id), [id]);
  const tasks = useLive<PhaseTask>(
    'tasks',
    `${TASK_COLUMNS}, phase_id`,
    (q) => q.eq('project_id', id).is('archived_at', null).order('due_on', { nullsFirst: false }),
    [id],
  );
  const phases = useLive<Phase>('project_phases', PHASE_COLUMNS, (q) => q.eq('project_id', id).order('position'), [id]);
  const expenses = useLive<Expense>(
    'expenses',
    'id, project_id, kind, title, amount, spent_on, contact_id, paid',
    (q) => q.eq('project_id', id).order('spent_on', { ascending: false }),
    [id],
  );
  const attachments = useLive<Attachment>(
    'attachments',
    ATTACHMENT_COLUMNS,
    (q) => q.eq('project_id', id).order('created_at', { ascending: false }),
    [id],
  );
  const drawings = useLive<Drawing>('drawings', DRAWING_COLUMNS, (q) => q.eq('project_id', id).order('updated_at', { ascending: false }), [
    id,
  ]);
  const fromTemplate = drawings.rows.map((d) => readPlan(d.shapes)?.space.tpl).find(Boolean);
  const materials = useLive<Material>('materials', MATERIAL_COLUMNS, (q) => q.eq('project_id', id).order('created_at'), [id]);
  const logs = useLive<WorkLog>('work_logs', WORK_LOG_COLUMNS, (q) => q.eq('project_id', id).order('worked_on', { ascending: false }), [
    id,
  ]);
  const posts = useLive<ProjectPost>(
    'project_posts',
    POST_COLUMNS,
    (q) => q.eq('project_id', id).order('created_at', { ascending: false }),
    [id],
  );
  const contacts = useLive<Contact>('contacts', 'id, household_id, name, trade, phone, email, notes', (q) => q.order('name'));
  const links = useLive<{ contact_id: string }>('project_contacts', 'contact_id', (q) => q.eq('project_id', id), [id]);
  const summaries = useProjectSummaries([tasks.rows, expenses.rows]);
  const { complete, undo, toast, hide } = useComplete(tasks.reload);
  const [message, setMessage] = useState<string | null>(null);
  // Nach Rückkehr aus Phase, Material, Skizze usw. frisch laden (falls Realtime hinterherhinkt)
  const r = [
    project.reload,
    tasks.reload,
    phases.reload,
    expenses.reload,
    attachments.reload,
    drawings.reload,
    materials.reload,
    logs.reload,
    posts.reload,
  ] as const;
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = r;
  const reloadAll = useCallback(() => {
    for (const f of [r0, r1, r2, r3, r4, r5, r6, r7, r8]) f();
  }, [r0, r1, r2, r3, r4, r5, r6, r7, r8]);
  useFocusEffect(reloadAll);

  const p = project.rows[0];
  if (!p || !household) return null;
  const s = summaries.find((x) => x.project_id === p.id);
  const today = isoDate(new Date());
  const open = tasks.rows.filter((t) => !t.done_at);
  const done = tasks.rows.filter((t) => t.done_at);
  const linked = contacts.rows.filter((c) => links.rows.some((l) => l.contact_id === c.id));
  const time = sumMinutesBy(logs.rows);
  const mat = materialTotals(materials.rows);

  async function setStatus(status: ProjectStatus) {
    await supabase.from('projects').update({ status }).eq('id', p.id);
    project.reload();
  }

  async function openAttachment(a: Attachment) {
    const { data } = await supabase.storage.from('attachments').createSignedUrl(a.storage_path, 300);
    if (data?.signedUrl) Linking.openURL(data.signedUrl);
  }

  async function toShopping() {
    const ids = materials.rows.filter((m) => materialState(m) === 'open').map((m) => m.id);
    const { data, error } = await supabase.rpc('materials_to_shopping', { p_ids: ids });
    setMessage(error ? friendlyError(error) : tr('{0} in die Einkaufsliste übernommen', data ?? ids.length));
    materials.reload();
  }

  async function takeCheck(c: Check) {
    const { error } = await supabase
      .from('tasks')
      .insert({ household_id: p.household_id, module: 'renovation', project_id: p.id, title: c.title.slice(0, 80), category: 'other', repeat_unit: 'none', assignment: 'open' });
    setMessage(error ? friendlyError(error) : tr('Als Aufgabe gespeichert'));
    tasks.reload();
  }

  function remove() {
    confirmDestructive(tr('Projekt löschen?'), tr('«{0}» mit allen Teilaufgaben, Plänen, Material, Kosten und Belegen wird gelöscht.', p.title), tr('Löschen'), async () => {
          const paths = attachments.rows.map((a) => a.storage_path);
          if (paths.length) await supabase.storage.from('attachments').remove(paths);
          await supabase.from('projects').delete().eq('id', p.id);
          goBack();
        },);
  }

  const goTask = (phaseId?: string) =>
    withPlus(() => router.push({ pathname: '/task/edit', params: { projectId: p.id, ...(phaseId ? { phaseId } : {}) } }))();

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: tr('Projekt'),
          headerRight: () => (
            <HeaderButton title={tr('Bearbeiten')} onPress={() => router.push({ pathname: '/project/edit', params: { id: p.id } })} />
          ),
        }}
      />
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
          <ProjectCategoryTile category={p.category} />
          <View style={{ flex: 1 }}>
            <Hint>{categoryOf(p.category).label}</Hint>
            <ThemedText type="subtitle">{p.title}</ThemedText>
          </View>
        </View>
        {incomplete ? <ErrorText>{tr('Das Projekt ist angelegt, aber Plan, Phasen oder Aufgaben kamen nicht vollständig an. Du kannst sie hier ergänzen.')}</ErrorText> : null}
        <Chips scroll options={PROJECT_SECTIONS} value={section} onChange={setSection} />

        {section === 'overview' ? (
          <>
            <PlanHero projectId={p.id} householdId={household.id} category={categoryOf(p.category).key} drawings={drawings.rows} loading={drawings.loading} />
            <Chips options={PROJECT_STATUSES} value={p.status} onChange={setStatus} />
            {p.description ? <ThemedText>{p.description}</ThemedText> : null}
            <Card>
              <Hint>{tr('Verantwortlich: {0}', memberName(members, p.owner_id) ?? 'niemand')}</Hint>
              <BudgetBar spent={s?.spent ?? 0} budget={p.budget} currency={p.currency} />
              {s && Number(s.offered) > 0 ? <Hint>{tr('Offerten: {0}', formatMoney(Number(s.offered), p.currency))}</Hint> : null}
              <Hint>
                {[
                  tr('{0} Teilaufgaben offen', open.length),
                  time.total > 0 ? `${formatMinutes(time.total)} gearbeitet` : null,
                  mat.open > 0 ? tr('{0} Material zu kaufen', mat.open) : null,
                  mat.planned > 0 ? tr('Material geschätzt {0}', formatMoney(mat.planned, p.currency)) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Hint>
            </Card>
            <SectionTitle
              right={
                <Button
                  title={tr('Phase')}
                  icon="plus"
                  variant="ghost"
                  onPress={() => router.push({ pathname: '/project/phase', params: { projectId: p.id } })}
                />
              }>
              {tr('Zeitachse')}
            </SectionTitle>
            {phases.rows.length === 0 ? (
              <Hint>{tr('Teile das Projekt in Phasen, z. B. Planen, Material besorgen, Bauen. Sie erscheinen hier als Zeitachse.')}</Hint>
            ) : (
              <Card>
                <PhaseTimeline
                  phases={phases.rows}
                  today={today}
                  onPress={(ph) => router.push({ pathname: '/project/phase', params: { projectId: p.id, id: ph.id } })}
                />
              </Card>
            )}
            <SectionTitle>{tr('Wichtig vor dem Start')}</SectionTitle>
            <CheckCard category={categoryOf(p.category).key} only={templateByKey(fromTemplate)?.checks} taken={tasks.rows.map((t) => t.title)} onTake={takeCheck} />
            <SectionTitle>{tr('Handwerker')}</SectionTitle>
            {linked.map((c) => (
              <Card key={c.id}>
                <ThemedText type="smallBold">{c.name}</ThemedText>
                {c.trade ? <Hint>{c.trade}</Hint> : null}
                <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                  {c.phone ? <Button title={tr('Anrufen')} variant="secondary" onPress={() => Linking.openURL(`tel:${c.phone}`)} /> : null}
                  {c.email ? <Button title={tr('E-Mail')} variant="secondary" onPress={() => Linking.openURL(`mailto:${c.email}`)} /> : null}
                </View>
              </Card>
            ))}
            <Button
              title={tr('Handwerker verknüpfen')}
              variant="secondary"
              onPress={() => router.push({ pathname: '/contacts', params: { projectId: p.id } })}
            />
            <Button title={tr('Projekt löschen')} variant="danger" onPress={remove} />
          </>
        ) : null}

        {section === 'tasks' ? (
          <>
            {[...phases.rows, null].map((ph) => {
              const list = open.filter((t) => (ph ? t.phase_id === ph.id : !t.phase_id || !phases.rows.some((x) => x.id === t.phase_id)));
              if (!ph && list.length === 0 && phases.rows.length > 0) return null;
              return (
                <View key={ph?.id ?? 'none'} style={{ gap: Spacing.two }}>
                  <SectionTitle right={<Button title={tr('Aufgabe')} icon="plus" variant="ghost" onPress={() => goTask(ph?.id)} />}>
                    {ph
                      ? `${ph.title}${ph.done_at ? ' ✓' : ''}`
                      : phases.rows.length
                        ? tr('Ohne Phase')
                        : tr('Teilaufgaben ({0} offen)', open.length)}
                  </SectionTitle>
                  {list.map((t) => (
                    <TaskRow key={t.id} task={t} members={members} onComplete={complete} />
                  ))}
                  {list.length === 0 ? <Hint>{tr('Keine offenen Aufgaben.')}</Hint> : null}
                </View>
              );
            })}
            {done.length > 0 ? <Hint>{`${done.length} erledigt: ${done.map((t) => t.title).join(', ')}`}</Hint> : null}
          </>
        ) : null}

        {section === 'plans' ? (
          <PlansSection
            projectId={p.id}
            householdId={household.id}
            category={categoryOf(p.category).key}
            drawings={drawings.rows}
            attachments={attachments.rows}
            onOpenFile={openAttachment}
          />
        ) : null}

        {section === 'material' ? (
          <>
            <Card>
              <Hint>
                {[
                  tr('{0} Positionen', materials.rows.length),
                  mat.planned > 0 ? tr('geschätzt {0}', formatMoney(mat.planned, p.currency)) : null,
                  mat.bought > 0 ? `davon gekauft ${formatMoney(mat.bought, p.currency)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Hint>
              {mat.open > 0 ? <Button title={tr('{0} in die Einkaufsliste', mat.open)} icon="cart" onPress={toShopping} /> : null}
            </Card>
            {materials.rows.length > 0 ? (
              <ListGroup>
                {materials.rows.map((m) => {
                  const st = materialState(m);
                  return (
                    <ListRow
                      key={m.id}
                      icon={st === 'bought' ? 'check' : st === 'listed' ? 'cart' : 'list'}
                      title={m.title}
                      hint={[
                        quantityLabel(m),
                        m.price != null ? formatMoney(Number(m.price), p.currency) : null,
                        phases.rows.find((x) => x.id === m.phase_id)?.title,
                        st === 'bought' ? 'gekauft' : st === 'listed' ? tr('auf der Einkaufsliste') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      onPress={() => router.push({ pathname: '/project/material', params: { projectId: p.id, id: m.id } })}
                    />
                  );
                })}
              </ListGroup>
            ) : (
              <Hint>{tr('Erfasse, was du brauchst. Mit einem Tipp landet alles in der Einkaufsliste des Haushalts.')}</Hint>
            )}
            <Button
              title={tr('Material erfassen')}
              icon="plus"
              variant="secondary"
              onPress={() => router.push({ pathname: '/project/material', params: { projectId: p.id } })}
            />
          </>
        ) : null}

        {section === 'costs' ? (
          <CostList
            projectId={p.id}
            currency={p.currency}
            expenses={expenses.rows}
            contacts={contacts.rows}
            attachments={attachments.rows}
          />
        ) : null}

        {section === 'time' ? <TimeSection projectId={p.id} householdId={household.id} logs={logs.rows} onSaved={logs.reload} /> : null}

        {section === 'feed' ? (
          <FeedSection
            projectId={p.id}
            householdId={household.id}
            posts={posts.rows}
            attachments={attachments.rows}
            onSaved={() => {
              posts.reload();
              attachments.reload();
            }}
          />
        ) : null}
        <View style={{ height: 80 }} />
      </Screen>
      <Toast
        message={message ?? toast?.message ?? null}
        action={!message && toast?.completionId ? tr('Rückgängig') : undefined}
        onAction={undo}
        onHide={() => {
          setMessage(null);
          hide();
        }}
      />
    </View>
  );
}

function CostList({
  projectId,
  currency,
  expenses,
  contacts,
  attachments,
}: {
  projectId: string;
  currency: string;
  expenses: Expense[];
  contacts: Contact[];
  attachments: Attachment[];
}) {
  return (
    <>
      {expenses.length === 0 ? <Hint>{tr('Offerten, Rechnungen und Einkäufe mit Foto vom Beleg.')}</Hint> : null}
      {expenses.map((e) => (
        <Pressable
          key={e.id}
          onPress={() => router.push({ pathname: '/project/expense', params: { projectId, id: e.id } })}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <ThemedText>{e.title}</ThemedText>
              <Hint>
                {[
                  EXPENSE_KINDS.find((k) => k.key === e.kind)?.label,
                  contacts.find((c) => c.id === e.contact_id)?.name,
                  attachments.some((a) => a.expense_id === e.id) ? '📎' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Hint>
            </View>
            <ThemedText style={e.kind === 'offer' ? { opacity: 0.6 } : undefined}>{formatMoney(Number(e.amount), currency)}</ThemedText>
          </View>
        </Pressable>
      ))}
      <Button
        title={tr('Kosten oder Offerte erfassen')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/project/expense', params: { projectId } })}
      />
    </>
  );
}

/** Legt einen leeren Plan an und öffnet den Zeichner. Gibt den Fehler zurück, falls es nicht klappt. */
async function createPlan(householdId: string, projectId: string, category: ProjectCategory, drawings: Drawing[]) {
  const n = drawings.filter((d) => readPlan(d.shapes)).length;
  const { data, error } = await supabase
    .from('drawings')
    .insert({ household_id: householdId, project_id: projectId, title: n ? tr('Plan {0}', n + 1) : tr('Plan'), ...writePlan({ space: defaultSpace(category), items: [] }) })
    .select('id')
    .single();
  if (error || !data) return error;
  router.push({ pathname: '/project/plan', params: { id: (data as { id: string }).id } });
  return null;
}

/** Blickfang der Übersicht: das Projekt in 3D, ein Tipp öffnet den Zeichner. */
function PlanHero({
  projectId,
  householdId,
  category,
  drawings,
  loading,
}: {
  projectId: string;
  householdId: string;
  category: ProjectCategory;
  drawings: Drawing[];
  loading: boolean;
}) {
  const theme = useTheme();
  const elevation = useElevation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (loading) return null;
  const drawing = drawings.find((d) => readPlan(d.shapes));
  const plan = drawing ? readPlan(drawing.shapes) : null;
  const built = drawing ? undefined : drawings.find((d) => readBuild(d.shapes));
  if (built) return <BuildCard drawing={built} height={220} />;
  if (!drawing || !plan)
    return (
      <Card>
        <ThemedText type="row">{tr('Zeichne dein Projekt')}</ThemedText>
        <Hint>{tr('Masse eingeben, Objekte hineinstellen und in 3D anschauen.')}</Hint>
        <ErrorText>{error}</ErrorText>
        <Button
          title={tr('Plan zeichnen')}
          icon="ruler"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const e = await createPlan(householdId, projectId, category, drawings);
            setBusy(false);
            setError(e ? friendlyError(e) : null);
          }}
        />
      </Card>
    );
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/project/plan', params: { id: drawing.id } })}
      accessibilityRole="button"
      accessibilityLabel={tr('Plan öffnen')}
      style={({ pressed }) => [{ borderRadius: Radius.card, backgroundColor: theme.backgroundElement, padding: Spacing.two, opacity: pressed ? 0.85 : 1 }, elevation]}>
      <View pointerEvents="none">
        <Plan3D plan={plan} height={220} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two }}>
        <Icon name="ruler" size={20} color={theme.accent} />
        <ThemedText style={{ flex: 1, fontWeight: 700, color: theme.accent }}>{tr('Plan öffnen')}</ThemedText>
        <Icon name="chevron" size={18} color={theme.textSecondary} />
      </View>
    </Pressable>
  );
}

/** Pläne (hochgeladen, annotierbar), Skizzen und übrige Dateien. */
function PlansSection({
  projectId,
  householdId,
  category,
  drawings,
  attachments,
  onOpenFile,
}: {
  projectId: string;
  householdId: string;
  category: ProjectCategory;
  drawings: Drawing[];
  attachments: Attachment[];
  onOpenFile: (a: Attachment) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = useSignedUrls(attachments.filter((a) => drawings.some((d) => d.attachment_id === a.id)));
  const files = attachments.filter((a) => !drawings.some((d) => d.attachment_id === a.id) && a.kind !== 'photo');

  async function newPlan() {
    setBusy(true);
    setError(null);
    const e = await createPlan(householdId, projectId, category, drawings);
    setBusy(false);
    if (e) setError(friendlyError(e));
  }

  async function newSketch() {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase
      .from('drawings')
      .insert({
        household_id: householdId,
        project_id: projectId,
        title: tr('Skizze {0}', drawings.filter((d) => !d.attachment_id).length + 1),
        width: 1000,
        height: 700,
      })
      .select('id')
      .single();
    setBusy(false);
    if (e) return setError(friendlyError(e));
    router.push({ pathname: '/project/drawing', params: { id: (data as { id: string }).id } });
  }

  async function upload(file: PickedFile | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const isImage = file.mime.startsWith('image/');
    const size = isImage ? await imageSize(file.uri) : null;
    const up = await uploadProjectFile(householdId, projectId, file, { kind: 'plan' });
    if (up.error || !up.id) {
      setBusy(false);
      return setError(friendlyError(up.error));
    }
    if (!isImage) return setBusy(false); // PDF: wird abgelegt und lässt sich öffnen
    const w = 1000;
    const h = size ? Math.max(100, Math.min(10000, Math.round((size.height / size.width) * w))) : 700;
    const { data, error: e } = await supabase
      .from('drawings')
      .insert({
        household_id: householdId,
        project_id: projectId,
        attachment_id: up.id,
        title: file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || tr('Plan'),
        width: w,
        height: h,
      })
      .select('id')
      .single();
    setBusy(false);
    if (e) return setError(friendlyError(e));
    router.push({ pathname: '/project/drawing', params: { id: (data as { id: string }).id } });
  }

  return (
    <>
      <Button title={tr('Neuer Plan mit Massen')} icon="ruler" onPress={newPlan} loading={busy} />
      <Hint>{tr('Lade Pläne oder Fotos hoch und zeichne Notizen, Pfeile und Masse ein. Oder skizziere selbst mit Massen.')}</Hint>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        <Button title={tr('Plan hochladen')} icon="download" variant="secondary" loading={busy} onPress={async () => upload(await pickFile())} />
        <Button title={tr('Foto')} variant="secondary" onPress={async () => upload(await takePhoto())} />
        <Button title={tr('Neue Skizze')} icon="plus" variant="secondary" onPress={newSketch} disabled={busy} />
      </View>
      <ErrorText>{error}</ErrorText>
      <BuildEntry projectId={projectId} category={category} />
      <View style={styles.thumbGrid}>
        {drawings.map((d) => {
          if (readBuild(d.shapes))
            return (
              <View key={d.id} style={styles.thumb}>
                <BuildCard drawing={d} height={130} />
              </View>
            );
          const a = attachments.find((x) => x.id === d.attachment_id);
          const plan = readPlan(d.shapes);
          return (
            <Pressable
              key={d.id}
              style={styles.thumb}
              accessibilityRole="button"
              accessibilityLabel={tr('{0} {1} öffnen', d.attachment_id ? tr('Plan') : tr('Skizze'), d.title)}
              onPress={() => router.push({ pathname: plan ? '/project/plan' : '/project/drawing', params: { id: d.id } })}>
              <View pointerEvents="none">
                {plan ? <Plan3D plan={plan} height={130} /> : <DrawingCanvas
                  width={d.width}
                  height={d.height}
                  shapes={d.shapes ?? []}
                  background={a ? urls[a.storage_path] : null}
                  grid={d.attachment_id ? undefined : 50}
                />}
              </View>
              <ThemedText type="smallBold" numberOfLines={1}>
                {d.title}
              </ThemedText>
              <Hint>
                {plan
                  ? tr('Plan mit Massen · {0} Objekte', plan.items.length)
                  : tr('{0} · {1} Einträge', d.attachment_id ? tr('Plan') : tr('Skizze'), (d.shapes ?? []).length)}
              </Hint>
            </Pressable>
          );
        })}
      </View>
      {files.length > 0 ? (
        <ListGroup title={tr('Dateien und Belege')}>
          {files.map((a) => (
            <ListRow
              key={a.id}
              icon="list"
              title={a.file_name}
              hint={a.kind === 'plan' ? tr('Plan') : a.expense_id ? tr('Beleg') : undefined}
              onPress={() => onOpenFile(a)}
            />
          ))}
        </ListGroup>
      ) : null}
    </>
  );
}

function imageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) =>
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null),
    ),
  );
}

/** Signierte Adressen für mehrere Anhänge auf einmal (1 Stunde gültig). */
function useSignedUrls(list: Attachment[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = list.map((a) => a.storage_path).join('|');
  useEffect(() => {
    const paths = key ? key.split('|') : [];
    if (paths.length === 0) return;
    let alive = true;
    supabase.storage
      .from('attachments')
      .createSignedUrls(paths, 3600)
      .then(({ data }) => {
        if (!alive || !data) return;
        const next: Record<string, string> = {};
        for (const d of data) if (d.path && d.signedUrl) next[d.path] = d.signedUrl;
        setUrls(next);
      });
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}

const QUICK_TIMES = [
  { key: '30', label: '30 min' },
  { key: '60', label: '1 h' },
  { key: '120', label: '2 h' },
  { key: '240', label: '4 h' },
];

function TimeSection({
  projectId,
  householdId,
  logs,
  onSaved,
}: {
  projectId: string;
  householdId: string;
  logs: WorkLog[];
  onSaved: () => void;
}) {
  const { members, me } = useHousehold();
  const [minutes, setMinutes] = useState('60');
  const [custom, setCustom] = useState('');
  const [who, setWho] = useState<string | null>(me?.id ?? null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const value = custom.trim() ? parseDuration(custom) : Number(minutes);
  const sum = sumMinutesBy(logs);
  const adults = members.filter((m) => m.user_id);

  async function save() {
    if (!value) return;
    setError(null);
    const { error: e } = await supabase
      .from('work_logs')
      .insert({
        household_id: householdId,
        project_id: projectId,
        minutes: value,
        member_id: who,
        note: note.trim() || null,
        worked_on: isoDate(new Date()),
      });
    if (e) return setError(friendlyError(e));
    setCustom('');
    setNote('');
    onSaved();
  }

  async function remove(id: string) {
    await supabase.from('work_logs').delete().eq('id', id);
    onSaved();
  }

  return (
    <>
      <Card>
        <ThemedText type="smallBold">{tr('Total {0}', formatMinutes(sum.total))}</ThemedText>
        {[...sum.byMember.entries()].map(([mid, min]) => (
          <Hint key={mid ?? 'x'}>{`${memberName(members, mid) ?? tr('Ehemaliges Mitglied')}: ${formatMinutes(min)}`}</Hint>
        ))}
      </Card>
      <SectionTitle>{tr('Arbeitszeit eintragen')}</SectionTitle>
      <Chips
        options={QUICK_TIMES}
        value={custom.trim() ? null : minutes}
        onChange={(k) => {
          setMinutes(k);
          setCustom('');
        }}
      />
      <Field label={tr('Andere Dauer')} value={custom} onChangeText={setCustom} placeholder={tr('z. B. 1.5 h oder 1:45')} />
      {custom.trim() && !value ? <ErrorText>{tr('Bitte eine Dauer wie 90, 1.5 h oder 1:30 eingeben.')}</ErrorText> : null}
      {adults.length > 1 ? (
        <Chips options={adults.map((m) => ({ key: m.id, label: m.display_name }))} value={who} onChange={setWho} />
      ) : null}
      <Field
        label={tr('Was wurde gemacht? (optional)')}
        value={note}
        onChangeText={setNote}
        maxLength={200}
        placeholder={tr('z. B. Latten zugeschnitten')}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={value ? `${formatMinutes(value)} eintragen` : tr('Eintragen')} onPress={save} disabled={!value} />
      {logs.length > 0 ? (
        <ListGroup title={tr('Verlauf')}>
          {logs.map((l) => (
            <ListRow
              key={l.id}
              title={`${formatMinutes(l.minutes)} · ${memberName(members, l.member_id) ?? tr('Ehemaliges Mitglied')}`}
              hint={[formatDayShort(l.worked_on), l.note].filter(Boolean).join(' · ')}
              right={<TrashButton onPress={() => remove(l.id)} />}
            />
          ))}
        </ListGroup>
      ) : null}
    </>
  );
}

function TrashButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Eintrag löschen')} onPress={onPress} style={styles.iconHit}>
      <Icon name="trash" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

function FeedSection({
  projectId,
  householdId,
  posts,
  attachments,
  onSaved,
}: {
  projectId: string;
  householdId: string;
  posts: ProjectPost[];
  attachments: Attachment[];
  onSaved: () => void;
}) {
  const { members } = useHousehold();
  const [kind, setKind] = useState<PostKind>('update');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = useSignedUrls(attachments.filter((a) => posts.some((x) => x.attachment_id === a.id)));
  const urlOf = (id: string | null) => urls[attachments.find((a) => a.id === id)?.storage_path ?? ''];
  const before = [...posts].reverse().find((x) => x.kind === 'before' && x.attachment_id);
  const after = posts.find((x) => x.kind === 'after' && x.attachment_id);
  const needsPhoto = kind !== 'update' && !photo;

  async function post() {
    setBusy(true);
    setError(null);
    let attachmentId: string | null = null;
    if (photo) {
      const up = await uploadProjectFile(householdId, projectId, photo, { kind: 'photo', caption: body.trim() || null });
      if (up.error) {
        setBusy(false);
        return setError(friendlyError(up.error));
      }
      attachmentId = up.id;
    }
    const { error: e } = await supabase
      .from('project_posts')
      .insert({ household_id: householdId, project_id: projectId, kind, body: body.trim() || null, attachment_id: attachmentId });
    setBusy(false);
    if (e) return setError(friendlyError(e));
    setBody('');
    setPhoto(null);
    setKind('update');
    onSaved();
  }

  return (
    <>
      {before && after ? (
        <Card>
          <ThemedText type="smallBold">{tr('Vorher / Nachher')}</ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            {[before, after].map((x) => (
              <View key={x.id} style={{ flex: 1, gap: Spacing.one }}>
                <Photo uri={urlOf(x.attachment_id)} />
                <Hint>{`${x.kind === 'before' ? tr('Vorher') : tr('Nachher')}, ${formatDate(x.created_at)}`}</Hint>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
      <Card>
        <Chips options={POST_KINDS} value={kind} onChange={setKind} />
        <Field label={tr('Was gibt es Neues?')} value={body} onChangeText={setBody} multiline maxLength={1000} placeholder={tr('z. B. Regal steht!')} />
        {photo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
            <ThemedText style={{ flex: 1 }} numberOfLines={1}>{`📷 ${photo.name}`}</ThemedText>
            <Button title={tr('Entfernen')} variant="ghost" onPress={() => setPhoto(null)} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            {Platform.OS !== 'web' ? (
              <Button title={tr('Foto machen')} variant="secondary" onPress={async () => setPhoto(await takePhoto())} />
            ) : null}
            <Button title={tr('Bild wählen')} variant="secondary" onPress={async () => setPhoto(await pickImage())} />
          </View>
        )}
        {needsPhoto ? <Hint>{tr('Für Vorher und Nachher braucht es ein Foto.')}</Hint> : null}
        <ErrorText>{error}</ErrorText>
        <Button title={tr('Teilen')} icon="send" onPress={post} loading={busy} disabled={(!body.trim() && !photo) || needsPhoto} />
      </Card>
      {posts.length === 0 ? <Hint>{tr('Alle im Haushalt sehen hier, wie das Projekt vorankommt.')}</Hint> : null}
      {posts.map((x) => (
        <Card key={x.id}>
          <Hint>
            {[
              memberName(members, x.created_by) ?? tr('Ehemaliges Mitglied'),
              formatDate(x.created_at, true),
              x.kind !== 'update' ? POST_KINDS.find((k) => k.key === x.kind)?.label : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Hint>
          {x.body ? <ThemedText>{x.body}</ThemedText> : null}
          {x.attachment_id ? <Photo uri={urlOf(x.attachment_id)} /> : null}
        </Card>
      ))}
    </>
  );
}

function Photo({ uri }: { uri?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.photo, { backgroundColor: theme.backgroundSelected }]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={tr('Foto')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  thumb: { width: '47%', minWidth: 150, flexGrow: 1, gap: Spacing.one },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 10, overflow: 'hidden' },
  iconHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
