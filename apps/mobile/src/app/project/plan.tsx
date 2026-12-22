import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { tr } from '@/i18n';

import { CheckCircle, Chips, SectionTitle, Segment, Toast } from '@/components/controls';
import { Icon } from '@/components/icons';
import { DEFAULT_CAMERA, Plan3D, PlanSheet, PlanTop } from '@/components/plan-view';
import { KindPicker, LengthField, RoundButton, SpaceEditor } from '@/components/planner-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Loading, Screen } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { DRAWING_COLUMNS, MATERIAL_COLUMNS, materialState, type Drawing, type Material } from '@/lib/bauplaner';
import { confirmDestructive } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { planHtml } from '@/lib/plan-html';
import {
  cutList,
  formatLength,
  hitItem,
  itemName,
  kindOf,
  materialNeeds,
  newId,
  placeNew,
  planIssues,
  planStats,
  readPlan,
  rotateItem,
  sizeLabel,
  snapPosition,
  TONES,
  totalWeight,
  writePlan,
  clampItem,
  type Camera,
  type Item,
  type Plan,
} from '@/lib/planner';
import { sharePdf } from '@/lib/share-file';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

type View3 = 'draw' | '3d' | 'list';

/** Spec 23: Zeichner mit echten Massen, 3D-Ansicht, Passt-Prüfung, Materialbedarf und Zuschnitt. */
export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase
      .from('drawings')
      .select(DRAWING_COLUMNS)
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (!alive) return;
        if (data) setDrawing(data as Drawing);
        else setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [id]);
  const plan = useMemo(() => (drawing ? readPlan(drawing.shapes) : null), [drawing]);
  if (failed || (drawing && !plan))
    return (
      <Screen>
        <ErrorText>{tr('Dieser Plan lässt sich gerade nicht öffnen. Prüfe die Verbindung und versuche es nochmals.')}</ErrorText>
      </Screen>
    );
  if (!drawing || !plan) return <Loading />;
  return <Planner key={drawing.id} drawing={drawing} initial={plan} />;
}

function Planner({ drawing, initial }: { drawing: Drawing; initial: Plan }) {
  const theme = useTheme();
  const { height: winH } = useWindowDimensions();
  const [plan, setPlan] = useState(initial);
  const [title, setTitle] = useState(drawing.title);
  const [view, setView] = useState<View3>('draw');
  const [selected, setSelected] = useState<string | null>(null);
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [setup, setSetup] = useState(false);
  const [history, setHistory] = useState<Plan[]>([]);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const planRef = useRef(plan);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEdit = useRef<{ tag: string; at: number }>({ tag: '', at: 0 });
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const sheetH = Math.max(240, Math.min(460, winH * 0.5));

  // --- Speichern: kurz nach der letzten Änderung, und sicher beim Verlassen
  const save = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setStatus('saving');
    const { error: e } = await supabase.from('drawings').update(writePlan(planRef.current)).eq('id', drawing.id);
    setError(e ? friendlyError(e) : null);
    setStatus(e ? 'error' : timer.current ? 'saving' : 'saved');
  }, [drawing.id]);
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      supabase.from('drawings').update(writePlan(planRef.current)).eq('id', drawing.id).then(() => undefined);
    },
    [drawing.id],
  );

  function apply(next: Plan) {
    planRef.current = next;
    setPlan(next);
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  }
  /** Gleiche Änderungen kurz nacheinander (Ziehen, Tippen, +/−) zählen als ein Schritt für «Rückgängig». */
  function change(next: Plan, tag: string) {
    const now = Date.now();
    const before = planRef.current;
    if (lastEdit.current.tag !== tag || now - lastEdit.current.at > 1500) setHistory((h) => [...h.slice(-40), before]);
    lastEdit.current = { tag, at: now };
    apply(next);
  }
  function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    lastEdit.current = { tag: '', at: 0 };
    if (!prev.items.some((i) => i.id === selected)) setSelected(null);
    apply(prev);
  }
  const patch = (item: Item, over: Partial<Item>, tag: string) =>
    change({ ...planRef.current, items: planRef.current.items.map((i) => (i.id === item.id ? { ...i, ...over } : i)) }, `${item.id}:${tag}`);

  const issues = useMemo(() => planIssues(plan), [plan]);
  const problems = useMemo(() => new Set(issues.filter((i) => i.level === 'error').flatMap((i) => i.items)), [issues]);
  const stats = useMemo(() => planStats(plan), [plan]);
  const sel = plan.items.find((i) => i.id === selected) ?? null;
  const s = plan.space;

  function add(k: string) {
    const item = placeNew(planRef.current, k);
    change({ ...planRef.current, items: [...planRef.current.items, item] }, `add:${item.id}`);
    setSelected(item.id);
    setSetup(false);
  }
  function duplicate(item: Item) {
    const copy = clampItem({ ...item, id: newId(), x: item.x + item.w + 5 + item.w <= s.w ? item.x + item.w : item.x + 10, y: item.x + item.w + 5 + item.w <= s.w ? item.y : item.y + 10 }, s);
    change({ ...planRef.current, items: [...planRef.current.items, copy] }, `add:${copy.id}`);
    setSelected(copy.id);
  }
  function remove(item: Item) {
    change({ ...planRef.current, items: planRef.current.items.filter((i) => i.id !== item.id) }, `del:${item.id}`);
    setSelected(null);
  }
  async function saveTitle() {
    const t = title.trim();
    if (!t) return setTitle(drawing.title);
    const { error: e } = await supabase.from('drawings').update({ title: t }).eq('id', drawing.id);
    if (e) setError(friendlyError(e));
  }
  function removePlan() {
    confirmDestructive(tr('Plan löschen?'), tr('«{0}» mit allen Objekten wird gelöscht.', title), tr('Löschen'), async () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const { error: e } = await supabase.from('drawings').delete().eq('id', drawing.id);
      if (e) return setError(friendlyError(e));
      goBack();
    });
  }
  async function print() {
    try {
      await sharePdf(`${title}.pdf`, planHtml(title, planRef.current));
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title }} />
      <Screen>
        <Segment
          options={[
            { key: 'draw', label: tr('Zeichnen') },
            { key: '3d', label: '3D' },
            { key: 'list', label: tr('Material') },
          ]}
          value={view}
          onChange={setView}
        />

        {view === 'draw' ? (
          <>
            <PlanSheet>
              <PlanTop
                plan={plan}
                selected={selected}
                problems={problems}
                maxHeight={sheetH}
                label={tr('Zeichenfläche')}
                onStart={(p, tol) => {
                  const cur = planRef.current;
                  // Das gewählte Objekt bleibt greifbar, auch wenn ein kleineres darüber liegt
                  const on = cur.items.find((i) => i.id === selected);
                  const hit = on && hitItem([on], p.x, p.y, tol) ? on : hitItem(cur.items, p.x, p.y, tol);
                  setSelected(hit?.id ?? null);
                  if (hit) setSetup(false);
                  drag.current = hit ? { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false } : null;
                  lastEdit.current = { tag: '', at: 0 };
                }}
                onMove={(p, tol) => {
                  const d = drag.current;
                  const item = d && planRef.current.items.find((i) => i.id === d.id);
                  if (!d || !item) return;
                  const raw = { x: p.x - d.dx, y: p.y - d.dy };
                  if (!d.moved && Math.hypot(raw.x - item.x, raw.y - item.y) < tol * 0.4) return;
                  d.moved = true;
                  lastEdit.current.at = Date.now();
                  const next = snapPosition(planRef.current, item, raw.x, raw.y, tol * 0.6);
                  if (next.x !== item.x || next.y !== item.y) patch(item, next, 'move');
                }}
                onEnd={() => {
                  drag.current = null;
                }}
              />
            </PlanSheet>
            <View style={styles.bar}>
              <RoundButton icon="undo" label={tr('Rückgängig')} onPress={undo} disabled={history.length === 0} />
              <RoundButton icon="ruler" label={tr('Masse der Fläche ändern')} onPress={() => (setSetup(!setup), setSelected(null))} />
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{`${formatLength(s.w)} × ${formatLength(s.d)}${s.cat === 'garden' ? '' : ` × ${formatLength(s.h)}`}`}</ThemedText>
                <Hint>{status === 'error' ? tr('Nicht gespeichert') : status === 'saving' ? tr('Speichert …') : tr('Gespeichert')}</Hint>
              </View>
              {status === 'error' ? <Button title={tr('Nochmals')} variant="ghost" onPress={save} /> : null}
            </View>
            <ErrorText>{error}</ErrorText>

            {setup ? (
              <Card>
                <Field label={tr('Name')} value={title} onChangeText={setTitle} onBlur={saveTitle} maxLength={80} />
                <SpaceEditor space={s} onChange={(space) => change({ ...planRef.current, space }, 'space')} />
                <Button title={tr('Fertig')} onPress={() => setSetup(false)} />
                <Button title={tr('Plan löschen')} variant="danger" onPress={removePlan} />
              </Card>
            ) : sel ? (
              <ItemPanel
                key={sel.id}
                item={sel}
                plan={plan}
                onPatch={(over, tag) => patch(sel, over, tag)}
                onRotate={() => patch(sel, rotateItem(sel, s), 'rotate')}
                onCopy={() => duplicate(sel)}
                onRemove={() => remove(sel)}
                onClose={() => setSelected(null)}
              />
            ) : (
              <>
                <SectionTitle>{tr('Hinzufügen')}</SectionTitle>
                <KindPicker category={s.cat} onPick={add} />
                <Hint>{tr('Antippen stellt es in den Plan. Danach ziehen oder genaue Masse eingeben.')}</Hint>
              </>
            )}
            <IssueList plan={plan} issues={issues} onPick={(i) => (setSelected(i), setSetup(false))} />
          </>
        ) : null}

        {view === '3d' ? (
          <>
            <PlanSheet>
              <Plan3D plan={plan} camera={camera} onCamera={setCamera} height={sheetH + 40} selected={selected} label={tr('3D-Ansicht, ziehen zum Drehen')} />
            </PlanSheet>
            <Hint>{tr('Mit dem Finger ziehen, um dein Projekt zu drehen.')}</Hint>
            <View style={styles.bar}>
              <RoundButton icon="rotate" flip label={tr('Nach links drehen')} onPress={() => setCamera((c) => ({ ...c, az: c.az + Math.PI / 4 }))} />
              <RoundButton icon="rotate" label={tr('Nach rechts drehen')} onPress={() => setCamera((c) => ({ ...c, az: c.az - Math.PI / 4 }))} />
              <View style={{ flex: 1 }}>
                <Chips
                  scroll
                  options={[
                    { key: 'corner', label: tr('Schräg') },
                    { key: 'front', label: tr('Von vorne') },
                    { key: 'top', label: tr('Von oben') },
                  ]}
                  value={null}
                  onChange={(k) => setCamera(k === 'corner' ? DEFAULT_CAMERA : k === 'front' ? { az: 0, el: 0.12 } : { az: 0, el: 1.45 })}
                />
              </View>
            </View>
            <StatCard plan={plan} stats={stats} />
            <IssueList plan={plan} issues={issues} onPick={(i) => (setSelected(i), setView('draw'))} />
            {!plan.items.some((i) => i.k === 'person') ? (
              <Button title={tr('Person zum Vergleich hinstellen')} icon="users" variant="secondary" onPress={() => add('person')} />
            ) : null}
          </>
        ) : null}

        {view === 'list' ? <Shopping plan={plan} projectId={drawing.project_id} onBoard={(board) => change({ ...planRef.current, space: { ...planRef.current.space, board } }, 'board')} onPrint={print} onDone={setMessage} /> : null}
        {view === 'list' ? <ErrorText>{error}</ErrorText> : null}
        <View style={{ height: Spacing.five, backgroundColor: theme.background }} />
      </Screen>
      <Toast message={message} onHide={() => setMessage(null)} />
    </View>
  );
}

function StatCard({ plan, stats }: { plan: Plan; stats: ReturnType<typeof planStats> }) {
  const s = plan.space;
  const kg = totalWeight(plan.items);
  const cells: [string, string][] = [
    [tr('Fläche'), `${stats.area} m²`],
    ...(s.cat === 'garden' ? [] : [[tr('Volumen'), `${stats.volume} m³`] as [string, string]]),
    [tr('Belegt'), `${Math.round(stats.used * 100)} %`],
    ...(s.cat === 'car' ? [[tr('Ausbau ca.'), s.payload ? tr('{0} von {1} kg', kg, s.payload) : `${kg} kg`] as [string, string]] : [[tr('Objekte'), String(stats.count)] as [string, string]]),
  ];
  return (
    <Card>
      <View style={styles.stats}>
        {cells.map(([k, v]) => (
          <View key={k} style={{ minWidth: 72, flexGrow: 1 }}>
            <Hint>{k}</Hint>
            <ThemedText style={{ fontWeight: 700 }}>{v}</ThemedText>
          </View>
        ))}
      </View>
    </Card>
  );
}

function IssueList({ plan, issues, onPick }: { plan: Plan; issues: ReturnType<typeof planIssues>; onPick: (id: string) => void }) {
  const theme = useTheme();
  if (plan.items.length === 0) return null;
  if (issues.length === 0)
    return (
      <View style={styles.issue}>
        <Icon name="check" size={20} color={theme.accent} />
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          {tr('Alles passt.')}
        </ThemedText>
      </View>
    );
  return (
    <Card>
      {issues.map((i) => (
        <Pressable key={i.id} disabled={!i.items[0]} onPress={() => onPick(i.items[0])} accessibilityRole="button" style={styles.issue}>
          <Icon name={i.level === 'error' ? 'close' : 'help'} size={18} color={i.level === 'error' ? theme.danger : theme.warning} />
          <ThemedText type="small" style={{ flex: 1 }}>
            {i.text}
          </ThemedText>
        </Pressable>
      ))}
    </Card>
  );
}

function ItemPanel({
  item: i,
  plan,
  onPatch,
  onRotate,
  onCopy,
  onRemove,
  onClose,
}: {
  item: Item;
  plan: Plan;
  onPatch: (over: Partial<Item>, tag: string) => void;
  onRotate: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const s = plan.space;
  const step = s.cat === 'garden' ? 10 : 5;
  const kind = kindOf(i.k);
  return (
    <Card>
      <View style={styles.bar}>
        <View style={{ flex: 1 }}>
          <ThemedText type="row" numberOfLines={1}>
            {itemName(i)}
          </ThemedText>
          <Hint>{sizeLabel(i)}</Hint>
        </View>
        <RoundButton icon="rotate" label={tr('Drehen')} onPress={onRotate} />
        <RoundButton icon="copy" label={tr('Kopieren')} onPress={onCopy} />
        <RoundButton icon="trash" label={tr('Objekt löschen')} onPress={onRemove} />
      </View>
      <LengthField label={tr('Breite')} value={i.w} step={step} onChange={(w) => onPatch({ w }, 'w')} />
      <LengthField label={tr('Tiefe')} value={i.d} step={step} onChange={(d) => onPatch({ d }, 'd')} />
      <LengthField label={tr('Höhe')} value={i.h} step={step} max={3000} onChange={(h) => onPatch({ h }, 'h')} />
      <LengthField label={tr('Abstand links')} value={i.x} step={step} min={0} onChange={(x) => onPatch({ x }, 'x')} />
      <LengthField label={tr('Abstand hinten')} value={i.y} step={step} min={0} onChange={(y) => onPatch({ y }, 'y')} />
      <LengthField label={tr('Höhe ab Boden')} value={i.z} step={step} min={0} max={3000} onChange={(z) => onPatch({ z }, 'z')} />
      {s.cat === 'car' && kind.look !== 'person' ? (
        <Field
          label={tr('Gewicht in kg (geschätzt)')}
          value={i.kg == null ? '' : String(i.kg)}
          onChangeText={(t) => onPatch({ kg: t.replace(/\D/g, '') ? Math.min(5000, Number(t.replace(/\D/g, ''))) : null }, 'kg')}
          inputMode="numeric"
        />
      ) : null}
      <Field label={tr('Name')} value={i.name ?? ''} placeholder={kind.label} onChangeText={(name) => onPatch({ name }, 'name')} maxLength={40} />
      <Hint>{tr('Farbe')}</Hint>
      <Chips scroll options={TONES} value={i.tone ?? kind.tone} onChange={(tone) => onPatch({ tone }, 'tone')} />
      <Button title={tr('Fertig')} variant="secondary" onPress={onClose} />
    </Card>
  );
}

const BOARDS = [12, 15, 18, 21, 27];

/** Materialbedarf und Zuschnitt aus dem Plan, mit Übergabe in die Materialliste des Projekts. */
function Shopping({ plan, projectId, onBoard, onPrint, onDone }: { plan: Plan; projectId: string; onBoard: (mm: number) => void; onPrint: () => void; onDone: (m: string) => void }) {
  const theme = useTheme();
  const { household } = useHousehold();
  const needs = useMemo(() => materialNeeds(plan), [plan]);
  const cuts = useMemo(() => cutList(plan), [plan]);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const materials = useLive<Material>('materials', MATERIAL_COLUMNS, (q) => q.eq('project_id', projectId), [projectId]);
  // Was aus gezeichneten Objekten kommt, ist vorgewählt; Farbe, Boden und Isolation wählt man bewusst
  const isOn = (n: (typeof needs)[number]) => off[n.title] ?? n.fromItems;
  const chosen = needs.filter(isOn);
  const existing = (title: string) => materials.rows.find((m) => m.title === title);

  async function transfer() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const hh = household.id;
    const fresh = chosen.filter((n) => !existing(n.title));
    // Schon vorhandenes, noch nicht gekauftes Material bekommt die neue Menge statt eines Doppels
    const changed = chosen.flatMap((n) => {
      const m = existing(n.title);
      return m && materialState(m) === 'open' && Number(m.quantity) !== n.quantity ? [{ id: m.id, quantity: n.quantity }] : [];
    });
    const results = [
      ...(fresh.length ? [await supabase.from('materials').insert(fresh.map((n) => ({ household_id: hh, project_id: projectId, title: n.title.slice(0, 80), quantity: n.quantity, unit: n.unit })))] : []),
      ...(await Promise.all(changed.map((c) => supabase.from('materials').update({ quantity: c.quantity }).eq('id', c.id)))),
    ];
    setBusy(false);
    await materials.reload();
    const bad = results.find((r) => r.error);
    if (bad) return setError(friendlyError(bad.error));
    onDone(fresh.length + changed.length === 0 ? tr('Die Materialliste ist schon aktuell.') : tr('{0} neu, {1} angepasst in der Materialliste', fresh.length, changed.length));
  }

  return (
    <>
      <SectionTitle>{tr('Das brauchst du')}</SectionTitle>
      <Card>
        {needs.map((n) => (
          <View key={n.title} style={styles.need}>
            <CheckCircle checked={isOn(n)} onPress={() => setOff({ ...off, [n.title]: !isOn(n) })} label={n.title} />
            <View style={{ flex: 1 }}>
              <ThemedText type="small">{n.title}</ThemedText>
              {existing(n.title) ? <Hint>{tr('In der Materialliste')}</Hint> : null}
            </View>
            <ThemedText style={{ fontWeight: 700 }}>{`${n.quantity} ${n.unit}`}</ThemedText>
          </View>
        ))}
        {needs.length === 0 ? <Hint>{tr('Stelle Möbel oder Objekte in den Plan, dann rechnet die App das Material aus.')}</Hint> : null}
        <Hint>{tr('Gerechnet aus deinen Massen. Vor dem Kauf kurz gegenprüfen.')}</Hint>
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('In die Materialliste')} icon="list" onPress={transfer} loading={busy} disabled={chosen.length === 0} />

      {cuts.length > 0 ? (
        <>
          <SectionTitle>{tr('Zuschnitt')}</SectionTitle>
          <Hint>{tr('Plattenstärke')}</Hint>
          <Chips scroll options={BOARDS.map((b) => ({ key: String(b), label: `${b} mm` }))} value={String(plan.space.board ?? 18)} onChange={(b) => onBoard(Number(b))} />
          <Card>
            {cuts.map((c, k) => (
              <View key={k} style={[styles.cut, k > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border } : null]}>
                <ThemedText style={{ width: 34, fontWeight: 700 }}>{`${c.count} ×`}</ThemedText>
                <View style={{ flex: 1 }}>
                  <ThemedText type="small" style={{ fontWeight: 600 }}>
                    {c.part}
                  </ThemedText>
                  <Hint>{c.thin ? tr('{0}, dünne Platte', c.item) : c.item}</Hint>
                </View>
                <ThemedText type="smallBold">{`${c.l} × ${c.b} mm`}</ThemedText>
              </View>
            ))}
          </Card>
          <Hint>{tr('Grundteile ohne Türen und Fronten. Mit dieser Liste schneiden viele Baumärkte direkt zu.')}</Hint>
        </>
      ) : null}
      <Button title={tr('Plan drucken oder als PDF')} icon="download" variant="secondary" onPress={onPrint} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  issue: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: TouchTarget },
  need: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: TouchTarget },
  cut: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
});
