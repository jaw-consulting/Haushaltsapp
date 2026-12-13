import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { DrawingCanvas } from '@/components/drawing-canvas';
import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import {
  ANNOTATE_TOOLS,
  distance,
  DRAWING_COLUMNS,
  hitShape,
  isTooShort,
  measureLabel,
  SKETCH_TOOLS,
  snap,
  type Drawing,
  type Shape,
  type ShapeColor,
  type Tool,
} from '@/lib/bauplaner';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { signedUrl } from '@/lib/upload';

type Mode = Tool | 'erase';
type Line = Exclude<Shape, { t: 'note' }>;
type Pending = { kind: 'note'; x: number; y: number } | { kind: 'measure'; shape: Line } | null;

const COLORS: { key: ShapeColor; label: string }[] = [
  { key: 'red', label: tr('Rot') },
  { key: 'blue', label: tr('Blau') },
  { key: 'green', label: tr('Grün') },
  { key: 'black', label: tr('Schwarz') },
];
// Skizze: 1 Einheit = 1 cm, Raster 50 cm, einrasten auf 10 cm
const GRID = 50;
const SNAP = 10;

/** H5 (Variante A): Plan annotieren (Notiz, Pfeil, Mass) oder einfache Skizze mit Massen auf Raster. */
export default function DrawingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [background, setBackground] = useState<string | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [history, setHistory] = useState<Shape[][]>([]);
  const [mode, setMode] = useState<Mode>('note');
  const [color, setColor] = useState<ShapeColor>('red');
  const [draft, setDraft] = useState<Line | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    supabase
      .from('drawings')
      .select(DRAWING_COLUMNS)
      .eq('id', id)
      .single()
      .then(async ({ data }) => {
        const d = data as Drawing | null;
        if (!d) return;
        setDrawing(d);
        setShapes(Array.isArray(d.shapes) ? d.shapes : []);
        setTitle(d.title);
        setMode(d.attachment_id ? 'note' : 'line');
        if (d.attachment_id) {
          const { data: a } = await supabase.from('attachments').select('storage_path').eq('id', d.attachment_id).single();
          const path = (a as { storage_path: string } | null)?.storage_path;
          if (path) setBackground(await signedUrl(path, 3600));
        }
      });
  }, [id]);

  if (!drawing) return null;
  const sketch = !drawing.attachment_id;
  const tools = sketch ? SKETCH_TOOLS : ANNOTATE_TOOLS;
  const unit = drawing.width / 100;
  const fix = (v: number) => (sketch ? snap(v, SNAP) : Math.round(v));

  async function persist(next: Shape[]) {
    setHistory((h) => [...h.slice(-30), shapes]);
    setShapes(next);
    setStatus(tr('Speichert …'));
    const { error: e } = await supabase.from('drawings').update({ shapes: next }).eq('id', id);
    setStatus(e ? null : tr('Gespeichert'));
    setError(e ? friendlyError(e) : null);
  }

  async function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setShapes(prev);
    const { error: e } = await supabase.from('drawings').update({ shapes: prev }).eq('id', id);
    setStatus(e ? null : tr('Gespeichert'));
  }

  async function saveTitle() {
    const t = title.trim();
    if (!t || t === drawing?.title) return;
    await supabase.from('drawings').update({ title: t }).eq('id', id);
  }

  function onStart(p: { x: number; y: number }) {
    if (pending) return;
    if (mode === 'erase') {
      const i = hitShape(shapes, p.x, p.y, unit * 3);
      if (i >= 0) persist(shapes.filter((_, j) => j !== i));
      return;
    }
    start.current = { x: fix(p.x), y: fix(p.y) };
    if (mode !== 'note') setDraft({ t: mode, x1: fix(p.x), y1: fix(p.y), x2: fix(p.x), y2: fix(p.y), c: color });
  }

  function onMove(p: { x: number; y: number }) {
    if (!draft) return;
    setDraft({ ...draft, x2: fix(p.x), y2: fix(p.y), label: autoLabel({ ...draft, x2: fix(p.x), y2: fix(p.y) }) });
  }

  function onEnd(p: { x: number; y: number }) {
    const s0 = start.current;
    start.current = null;
    if (!s0) return;
    if (mode === 'note') {
      setPending({ kind: 'note', x: Math.round(p.x), y: Math.round(p.y) });
      setText('');
      return;
    }
    const line: Line = { t: mode as Line['t'], x1: s0.x, y1: s0.y, x2: fix(p.x), y2: fix(p.y), c: color };
    setDraft(null);
    if (isTooShort(line, unit * 2)) return;
    const label = autoLabel(line);
    if (mode === 'measure' && !sketch) {
      setPending({ kind: 'measure', shape: line });
      setText('');
      return;
    }
    persist([...shapes, label ? { ...line, label } : line]);
  }

  /** In der Skizze kennt die App den Massstab: Wände und Masse bekommen ihre Länge, Rechtecke Breite × Tiefe. */
  function autoLabel(s: Line): string | undefined {
    if (!sketch) return undefined;
    if (s.t === 'line' || s.t === 'measure') return `${(distance(s) / 100).toFixed(2)} m`;
    if (s.t === 'rect') return `${(Math.abs(s.x2 - s.x1) / 100).toFixed(2)} × ${(Math.abs(s.y2 - s.y1) / 100).toFixed(2)} m`;
    return undefined;
  }

  function confirmPending() {
    if (!pending || !text.trim()) return;
    if (pending.kind === 'note') persist([...shapes, { t: 'note', x: pending.x, y: pending.y, text: text.trim().slice(0, 60), c: color }]);
    else persist([...shapes, { ...pending.shape, label: measureLabel(text) }]);
    setPending(null);
    setText('');
  }

  const help: Record<Mode, string> = {
    note: tr('Tippe auf die Stelle für die Notiz.'),
    arrow: tr('Ziehe vom Anfang zur Spitze des Pfeils.'),
    measure: sketch ? tr('Ziehe eine Masslinie, die Länge steht automatisch dran.') : tr('Ziehe eine Masslinie und gib danach das Mass ein.'),
    line: tr('Ziehe eine Wand. Ein Kästchen sind 50 cm.'),
    rect: tr('Ziehe ein Rechteck für Raum oder Möbel.'),
    erase: tr('Tippe auf eine Form, um sie zu entfernen.'),
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: sketch ? tr('Skizze') : tr('Plan') }} />
      <Field label={tr('Titel')} value={title} onChangeText={setTitle} onBlur={saveTitle} maxLength={80} />
      <Chips
        options={[...tools, { key: 'erase' as const, label: tr('Radieren') }]}
        value={mode}
        onChange={(m) => (setMode(m), setPending(null))}
      />
      <Chips options={COLORS} value={color} onChange={setColor} />
      <Hint>{help[mode]}</Hint>
      <DrawingCanvas
        width={drawing.width}
        height={drawing.height}
        shapes={shapes}
        background={background}
        grid={sketch ? GRID : undefined}
        draft={draft}
        onStart={onStart}
        onMove={onMove}
        onEnd={onEnd}
      />
      {pending ? (
        <View style={{ gap: Spacing.two }}>
          <Field
            label={pending.kind === 'note' ? tr('Notiz') : tr('Mass')}
            value={text}
            onChangeText={setText}
            placeholder={pending.kind === 'note' ? tr('z. B. Steckdose') : tr('z. B. 2.40 m oder 240')}
            autoFocus
            maxLength={60}
            onSubmitEditing={confirmPending}
          />
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <Button title={tr('Setzen')} onPress={confirmPending} disabled={!text.trim()} />
            <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setPending(null)} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Button title={tr('Rückgängig')} variant="secondary" onPress={undo} disabled={history.length === 0} />
        <ThemedText type="small" themeColor="textSecondary">
          {status ?? ''}
        </ThemedText>
      </View>
      <ErrorText>{error}</ErrorText>
      {sketch ? (
        <>
          <SectionTitle>{tr('Massstab')}</SectionTitle>
          <Hint>{tr('Ein Kästchen = 50 cm, die ganze Fläche {0} × {1} m.', drawing.width / 100, drawing.height / 100)}</Hint>
        </>
      ) : null}
    </Screen>
  );
}
