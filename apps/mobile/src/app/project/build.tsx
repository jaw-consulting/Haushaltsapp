import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { tr } from '@/i18n';

import { AskBox } from '@/components/build-bits';
import { Build3D, Slider } from '@/components/build-view';
import { Chips, SectionTitle, Segment, Toast } from '@/components/controls';
import { DEFAULT_CAMERA, PlanSheet } from '@/components/plan-view';
import { RoundButton } from '@/components/planner-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, ListGroup, ListRow, Loading, Screen, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { DRAWING_COLUMNS, MATERIAL_COLUMNS, type Drawing, type Material } from '@/lib/bauplaner';
import { createBuild, errorText, saveBuild, startJob, useBuildQuota } from '@/lib/build/client';
import { buildHtml, buildSizeLabel, cutSize } from '@/lib/build/html';
import { currentBuild, jobExpired, readBuild, type Build, type BuildDoc } from '@/lib/build/model';
import { sampleBuild } from '@/lib/build/sample';
import { buildCuts, buildStl, looseParts } from '@/lib/build/solid';
import { confirmDestructive } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { goBack } from '@/lib/nav';
import { CATEGORIES, categoryOf, type Camera, type ProjectCategory } from '@/lib/planner';
import { sharePdf, shareText } from '@/lib/share-file';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** Spec 32: ein Objekt beschreiben, die KI baut es in 3D. Mit id: bestehender Entwurf, sonst ein neuer. */
export default function BuildScreen() {
  const { id, projectId, category } = useLocalSearchParams<{ id?: string; projectId?: string; category?: string }>();
  return id ? <Existing key={id} id={id} /> : <NewBuild projectId={projectId ?? null} category={category} />;
}

// --- Neu ---------------------------------------------------------------------

const IDEAS = [
  { key: 'shoes', label: tr('Schuhregal'), text: tr('Ein Schuhregal aus Holz, 80 cm breit, 30 cm tief, mit 4 Tablaren.') },
  { key: 'raised', label: tr('Hochbeet'), text: tr('Ein Hochbeet aus Lärche, 160 cm lang, 80 cm breit und 80 cm hoch, mit breitem Rand zum Absitzen.') },
  { key: 'camper', label: tr('Heckauszug'), text: tr('Ein Heckauszug für den Camper, 100 cm breit, 90 cm tief, 30 cm hoch, mit zwei Schubladen.') },
  { key: 'bench', label: tr('Sitzbank'), text: tr('Eine Gartenbank mit schräger Rückenlehne, 140 cm breit.') },
];

function NewBuild({ projectId, category }: { projectId: string | null; category?: string }) {
  const { household, me } = useHousehold();
  const { quota, loaded } = useBuildQuota(household?.id);
  const [cat, setCat] = useState<ProjectCategory>(categoryOf(category).key);
  const [idea, setIdea] = useState<string | null>(null);
  if (!household || !loaded) return <Loading />;
  if (!quota?.active) return <Teaser />;
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Mit KI entwerfen') }} />
      <ThemedText>{tr('Beschreibe, was du bauen willst. Je genauer die Masse, desto besser passt es.')}</ThemedText>
      <Chips scroll options={IDEAS} value={idea} onChange={setIdea} />
      {projectId || category ? null : (
        <>
          <Hint>{tr('Wofür ist es?')}</Hint>
          <Chips options={CATEGORIES} value={cat} onChange={setCat} />
        </>
      )}
      <AskBox
        key={idea ?? ''}
        initial={IDEAS.find((i) => i.key === idea)?.text}
        label={tr('Was möchtest du bauen?')}
        placeholder={tr('z. B. ein Regal für vier Harassen, 60 cm breit, passt unter die Treppe')}
        button={tr('In 3D bauen')}
        left={quota.left}
        onSend={async (ask, photo) => {
          const r = await createBuild({ householdId: household.id, ownerId: me?.id ?? null, projectId, category: cat, ask, photo });
          if ('error' in r) return r.error;
          router.replace({ pathname: '/project/build', params: { id: r.id } });
          return null;
        }}
      />
    </Screen>
  );
}

/** Ohne Ultra: ein fertiges Beispiel zum Ausprobieren. */
function Teaser() {
  const model = useMemo(() => sampleBuild(), []);
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Mit KI entwerfen') }} />
      <ThemedText>{tr('Du beschreibst ein Objekt mit Massen oder schickst ein Foto. Die KI baut es in 3D, mit Teileliste und Bauanleitung.')}</ThemedText>
      <SectionTitle>{tr('Beispiel zum Ausprobieren')}</SectionTitle>
      <Viewer title={model.title} model={model} projectId={null} />
      <Card>
        <ThemedText type="smallBold">{tr('Teil von Haushalt Ultra')}</ThemedText>
        <Button title={tr('Abo ansehen')} onPress={() => router.push('/plus')} />
      </Card>
    </Screen>
  );
}

// --- Bestehend ---------------------------------------------------------------

type Row = Drawing & { household_id: string };

function Existing({ id }: { id: string }) {
  const { household } = useHousehold();
  const { rows, loading, reload } = useLive<Row>('drawings', `${DRAWING_COLUMNS}, household_id`, (q) => q.eq('id', id), [id]);
  const { quota, reload: reloadQuota } = useBuildQuota(household?.id);
  const [error, setError] = useState<string | null>(null);
  const row = rows[0];
  const doc = useMemo(() => readBuild(row?.shapes), [row]);
  const [now, setNow] = useState(() => Date.now());
  const job = doc?.head.busy ?? null;
  const waiting = !!job && !jobExpired(job, now);

  // Falls die Live-Verbindung schläft: alle paar Sekunden nachsehen, solange die KI baut
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      setNow(Date.now());
      reload();
    }, 5000);
    return () => {
      clearInterval(t);
      reloadQuota();
    };
  }, [waiting, reload, reloadQuota]);

  if (loading) return <Loading />;
  if (!row || !doc)
    return (
      <Screen>
        <ErrorText>{tr('Dieser Entwurf lässt sich gerade nicht öffnen. Prüfe die Verbindung und versuche es nochmals.')}</ErrorText>
      </Screen>
    );

  const store = async (next: BuildDoc) => {
    const { error: e } = await saveBuild(id, next);
    setError(e ? friendlyError(e) : null);
    await reload();
  };
  const send = async (ask: string, photo: Parameters<typeof startJob>[3]) => {
    const r = await startJob(row, doc, ask, photo);
    if ('error' in r) return r.error;
    setNow(Date.now());
    await reload();
    return null;
  };
  const model = currentBuild(doc);
  const failed = doc.head.err ?? (job && !waiting ? { code: 'failed' as const, ask: job.ask, msg: undefined } : null);

  return (
    <Viewer
      title={row.title}
      model={model}
      projectId={row.project_id}
      screen
      footer={
        <>
          {waiting && job ? (
            <Card>
              <View style={styles.row}>
                <ActivityIndicator accessibilityLabel={tr('Lädt')} />
                <ThemedText style={{ flex: 1, fontWeight: 700 }}>{model ? tr('Die KI baut um …') : tr('Die KI baut dein Objekt …')}</ThemedText>
              </View>
              <Hint>{job.ask}</Hint>
              <Hint>{tr('Das kann ein paar Minuten dauern. Du kannst die App schliessen, der Entwurf wartet hier auf dich.')}</Hint>
              <Button title={tr('Abbrechen')} variant="ghost" onPress={() => store({ ...doc, head: { ...doc.head, busy: null, err: null } })} />
            </Card>
          ) : (
            <>
              {failed ? <ErrorText>{[errorText(failed.code), failed.msg].filter(Boolean).join(' ')}</ErrorText> : null}
              {quota?.active ? (
                <AskBox
                  key={`${doc.versions.length} ${failed?.ask ?? ''}`}
                  initial={failed?.ask}
                  label={model ? tr('Was soll anders sein?') : tr('Was möchtest du bauen?')}
                  placeholder={model ? tr('z. B. 20 cm breiter und ein Tablar mehr') : tr('z. B. ein Regal für vier Harassen, 60 cm breit, passt unter die Treppe')}
                  button={model ? tr('Ändern lassen') : tr('In 3D bauen')}
                  left={quota.left}
                  onSend={send}
                />
              ) : null}
            </>
          )}
          <ErrorText>{error}</ErrorText>
          {doc.versions.length > 1 ? (
            <ListGroup title={tr('Versionen')}>
              {doc.versions
                .map((v, i) => (
                  <ListRow
                    key={i}
                    icon={i === doc.head.at ? 'check' : 'undo'}
                    title={v.ask}
                    hint={i === doc.head.at ? tr('Wird angezeigt') : tr('Zurück zu dieser Version')}
                    onPress={i === doc.head.at || waiting ? undefined : () => store({ ...doc, head: { ...doc.head, at: i } })}
                  />
                ))
                .reverse()}
            </ListGroup>
          ) : null}
          <Button
            title={tr('Entwurf löschen')}
            variant="danger"
            onPress={() =>
              confirmDestructive(tr('Entwurf löschen?'), tr('Alle Versionen gehen verloren.'), tr('Löschen'), async () => {
                const { error: e } = await supabase.from('drawings').delete().eq('id', id);
                if (e) setError(friendlyError(e));
                else goBack('/projects');
              })
            }
          />
        </>
      }
    />
  );
}

// --- Ansicht -----------------------------------------------------------------

type Tab = 'model' | 'parts' | 'steps';

/** 3D-Modell mit Teileliste und Bauanleitung. projectId null = Beispiel ohne Speichern. */
function Viewer({ title, model, projectId, footer, screen }: { title: string; model: Build | null; projectId: string | null; footer?: React.ReactNode; screen?: boolean }) {
  const { height: winH } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('model');
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [explode, setExplode] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [step, setStep] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const loose = useMemo(() => (model ? looseParts(model) : []), [model]);
  // Neues Modell: alte Auswahl passt nicht mehr
  const [shownModel, setShownModel] = useState(model);
  if (shownModel?.parts !== model?.parts && JSON.stringify(shownModel) !== JSON.stringify(model)) {
    setShownModel(model);
    setSelected([]);
    setStep(1);
  }
  const height = Math.max(240, Math.min(440, winH * 0.45));
  const part = model && selected.length === 1 ? model.parts[selected[0]] : null;
  const at = Math.min(step, Math.max(1, model?.steps.length ?? 1));

  const body = (
    <>
      {model ? (
        <>
          <PlanSheet>
            <Build3D
              model={model}
              camera={camera}
              onCamera={setCamera}
              height={height}
              explode={tab === 'steps' ? 0 : explode}
              step={tab === 'steps' ? at : undefined}
              selected={tab === 'steps' ? undefined : selected}
              onPick={(k) => {
                if (tab === 'steps') return;
                setSelected(k === null ? [] : [k]);
              }}
              label={tr('3D-Ansicht, ziehen zum Drehen, antippen für Masse')}
            />
          </PlanSheet>
          <Segment
            options={[
              { key: 'model', label: tr('Modell') },
              { key: 'parts', label: tr('Teile') },
              ...(model.steps.length ? [{ key: 'steps' as const, label: tr('Bauen') }] : []),
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'model' ? (
            <>
              <Slider label={tr('Auseinander')} value={explode} onChange={setExplode} />
              <Card>
                {part ? (
                  <>
                    <ThemedText style={{ fontWeight: 700 }}>{part.name}</ThemedText>
                    <Hint>{`${part.material}${part.material ? ' · ' : ''}${cutSize(buildCuts({ ...model, parts: [part] })[0])}`}</Hint>
                  </>
                ) : (
                  <>
                    <ThemedText style={{ fontWeight: 700 }}>{buildSizeLabel(model)}</ThemedText>
                    <Hint>{tr('Breite × Tiefe × Höhe. Ziehen dreht das Modell, ein Tipp auf ein Teil zeigt seine Masse.')}</Hint>
                  </>
                )}
              </Card>
              {model.note ? <Hint>{model.note}</Hint> : null}
              {loose.length ? <Hint>{tr('Bitte prüfen: {0} berührt den Rest nicht.', [...new Set(loose.map((i) => model.parts[i].name))].slice(0, 4).join(', '))}</Hint> : null}
            </>
          ) : tab === 'parts' ? (
            <Parts title={title} model={model} projectId={projectId} selected={selected} onSelect={setSelected} onDone={setMessage} />
          ) : (
            <Card>
              <Hint>{tr('Schritt {0} von {1}', at, model.steps.length)}</Hint>
              <ThemedText>{model.steps[at - 1]}</ThemedText>
              <View style={styles.row}>
                <RoundButton icon="back" label={tr('Schritt zurück')} onPress={() => setStep(at - 1)} disabled={at <= 1} />
                <View style={{ flex: 1 }}>
                  <Button title={at < model.steps.length ? tr('Nächster Schritt') : tr('Von vorne')} onPress={() => setStep(at < model.steps.length ? at + 1 : 1)} />
                </View>
              </View>
            </Card>
          )}
        </>
      ) : null}
      {tab === 'model' || !model ? footer : null}
    </>
  );
  if (!screen) return body;
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Stack.Screen options={{ title: tr('KI-Entwurf') }} />
        <Title>{title}</Title>
        {body}
      </Screen>
      <Toast message={message} onHide={() => setMessage(null)} />
    </View>
  );
}

function Parts({ title, model, projectId, selected, onSelect, onDone }: { title: string; model: Build; projectId: string | null; selected: number[]; onSelect: (parts: number[]) => void; onDone: (m: string) => void }) {
  const theme = useTheme();
  const { household } = useHousehold();
  const cuts = useMemo(() => buildCuts(model), [model]);
  const [scale, setScale] = useState<'1' | '0.2' | '0.1'>('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const materials = useLive<Material>('materials', MATERIAL_COLUMNS, (q) => q.eq('project_id', projectId ?? '00000000-0000-0000-0000-000000000000'), [projectId]);

  async function transfer() {
    if (!household || !projectId) return;
    setBusy(true);
    const wanted = [
      ...cuts.map((c) => ({ title: `${c.material || c.name}: ${cutSize(c)}`.slice(0, 80), quantity: c.count as number | null, unit: tr('Stück') as string | null })),
      ...model.extras.map((e) => ({ title: e, quantity: null, unit: null })),
    ];
    const fresh = wanted.filter((w) => !materials.rows.some((m) => m.title === w.title));
    const { error: e } = fresh.length ? await supabase.from('materials').insert(fresh.map((w) => ({ household_id: household.id, project_id: projectId, ...w }))) : { error: null };
    await materials.reload();
    setBusy(false);
    setError(e ? friendlyError(e) : null);
    if (!e) onDone(fresh.length ? tr('{0} neu in der Materialliste', fresh.length) : tr('Die Materialliste ist schon aktuell.'));
  }
  const fileName = title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Entwurf';
  const attempt = async (f: () => Promise<unknown>) => {
    try {
      setError(null);
      await f();
    } catch (e) {
      setError(friendlyError(e as { message: string }));
    }
  };

  return (
    <>
      <Card>
        {cuts.map((c, k) => {
          const on = selected.length > 0 && selected.every((p) => c.parts.includes(p));
          return (
            <Pressable
              key={k}
              onPress={() => onSelect(on ? [] : c.parts)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.cut, { borderTopColor: theme.border, borderTopWidth: k ? StyleSheet.hairlineWidth : 0, backgroundColor: on ? theme.accentSoft : 'transparent' }]}>
              <ThemedText style={{ width: 38, fontWeight: 700 }}>{`${c.count} ×`}</ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText type="small" style={{ fontWeight: 600 }}>
                  {c.name}
                </ThemedText>
                {c.material ? <Hint>{c.material}</Hint> : null}
              </View>
              <ThemedText type="smallBold">{cutSize(c)}</ThemedText>
            </Pressable>
          );
        })}
        <Hint>{tr('Antippen zeigt das Teil im Modell. Vor dem Zuschnitt kurz nachmessen.')}</Hint>
      </Card>
      {model.extras.length ? <Lines title={tr('Dazu brauchst du')} items={model.extras} /> : null}
      {model.tools.length ? <Lines title={tr('Werkzeug')} items={model.tools} /> : null}
      <ErrorText>{error}</ErrorText>
      {projectId ? (
        <>
          <Button title={tr('In die Materialliste')} icon="list" onPress={transfer} loading={busy} />
          <Button title={tr('Bauanleitung drucken oder als PDF')} icon="download" variant="secondary" onPress={() => attempt(() => sharePdf(fileName, buildHtml(title, model)))} />
          <SectionTitle>{tr('Datei für den 3D-Druck')}</SectionTitle>
          <Chips
            options={[
              { key: '1', label: tr('Echte Grösse') },
              { key: '0.2', label: tr('Modell 1:5') },
              { key: '0.1', label: tr('Modell 1:10') },
            ]}
            value={scale}
            onChange={setScale}
          />
          <Button title={tr('STL-Datei speichern')} icon="cube" variant="secondary" onPress={() => attempt(() => shareText(`${fileName}.stl`, buildStl(model, Number(scale)), 'model/stl'))} />
        </>
      ) : null}
    </>
  );
}

function Lines({ title, items }: { title: string; items: string[] }) {
  return (
    <Card>
      <ThemedText type="smallBold">{title}</ThemedText>
      {items.map((t, i) => (
        <ThemedText key={i} type="small">
          {t}
        </ThemedText>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cut: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
});
