/** 3D-Ansicht eines KI-Entwurfs (spec 32): drehen, auseinanderziehen, Teile antippen, Bauschritte zeigen. */
import { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { G, Polygon } from 'react-native-svg';

import { DEFAULT_CAMERA, usePlanColors } from '@/components/plan-view';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Build } from '@/lib/build/model';
import { boundsOf, drawOrder, explodeShift, faceLight, inFace, pairsOf, projectAt, solidOf, viewDir, type Solid } from '@/lib/build/solid';
import { shade, type Camera, type Pt } from '@/lib/planner';

const noScroll = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle) : null;
const NONE: number[] = [];

/** Mischt zwei Farben (#rrggbb), t = Anteil der zweiten */
function mix(a: string, b: string, t: number): string {
  const [x, y] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function Build3D({
  model,
  camera = DEFAULT_CAMERA,
  onCamera,
  onPick,
  height = 220,
  explode = 0,
  step,
  selected = NONE,
  label,
}: {
  model: Build;
  camera?: Camera;
  onCamera?: (c: Camera) => void;
  /** Angetipptes Teil, null = daneben */
  onPick?: (part: number | null) => void;
  height?: number;
  /** 0 = zusammengebaut, 1 = ganz auseinandergezogen */
  explode?: number;
  /** Nur Teile bis zu diesem Bauschritt; die neuen sind farbig */
  step?: number;
  selected?: number[];
  label?: string;
}) {
  const theme = useTheme();
  const c = usePlanColors();
  const [boxW, setBoxW] = useState(0);
  const drag = useRef<{ x: number; y: number; cam: Camera; moved: boolean } | null>(null);
  const parts = model.parts;

  const base = useMemo(() => boundsOf(parts.map((p) => solidOf(p))), [parts]);
  const full = useMemo(() => boundsOf(parts.map((p) => solidOf(p, explodeShift(p, base, explode)))), [parts, base, explode]);
  const shown = useMemo(() => parts.flatMap((p, i) => (step && p.step > step ? [] : [i])), [parts, step]);
  const solids = useMemo<Solid[]>(() => shown.map((i) => solidOf(parts[i], explodeShift(parts[i], base, explode))), [parts, shown, base, explode]);
  const pairs = useMemo(() => pairsOf(solids), [solids]);
  const order = useMemo(() => drawOrder(solids, pairs, camera), [solids, pairs, camera]);

  const mid: Pt = [(full.lo[0] + full.hi[0]) / 2, (full.lo[1] + full.hi[1]) / 2];
  const pr = projectAt(camera, mid);
  const eye = viewDir(camera);
  // Ausschnitt: beim Drehen immer gleich gross, im Standbild so gross wie möglich
  const view = useMemo(() => {
    const { lo, hi } = full;
    if (onCamera) {
      const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) / 2;
      const [se, ce] = [Math.sin(camera.el), Math.cos(camera.el)];
      return { x: -r, y: -r * se - hi[2] * ce, w: 2 * r, h: 2 * r * se + (hi[2] - lo[2]) * ce };
    }
    const at = projectAt(camera, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]);
    const p = [lo[0], hi[0]].flatMap((x) => [lo[1], hi[1]].flatMap((y) => [lo[2], hi[2]].map((z) => at([x, y, z]))));
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }, [full, camera, onCamera]);
  const pad = Math.max(view.w, view.h) * 0.06;
  const vb = { x: view.x - pad, y: view.y - pad, w: view.w + 2 * pad, h: view.h + 2 * pad };
  const unit = Math.max(vb.w / Math.max(boxW, 1), vb.h / height); // cm pro Bildpunkt
  const line = unit * 0.8;

  // Boden etwas grösser als das Objekt
  const g = Math.max(full.hi[0] - full.lo[0], full.hi[1] - full.lo[1]) * 0.05;
  const ground = [
    [full.lo[0] - g, full.lo[1] - g],
    [full.hi[0] + g, full.lo[1] - g],
    [full.hi[0] + g, full.hi[1] + g],
    [full.lo[0] - g, full.hi[1] + g],
  ].map(([x, y]) => pr([x, y, full.lo[2]]));
  const pts = (l: Pt[]) => l.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');

  function pick(x: number, y: number) {
    // preserveAspectRatio «meet»: Bild ist in der Mitte
    const p: Pt = [vb.x + vb.w / 2 + (x - boxW / 2) * unit, vb.y + vb.h / 2 + (y - height / 2) * unit];
    for (const k of [...order].reverse()) {
      const s = solids[k];
      const front = s.faces.filter((f) => f.n[0] * eye[0] + f.n[1] * eye[1] + f.n[2] * eye[2] > 1e-6);
      if (front.some((f) => inFace(p, f.idx.map((i) => pr(s.verts[i]))))) return onPick?.(shown[k]);
    }
    onPick?.(null);
  }

  return (
    <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ width: '100%', height }}>
      {boxW ? (
        <Svg width={boxW} height={height} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet">
          <Polygon points={pts(ground)} fill={mix(c.floor, c.sheet, 0.4)} />
          {order.map((k) => {
            const s = solids[k];
            const p = parts[shown[k]];
            const lit = selected.includes(shown[k]);
            const old = step ? p.step < step : false;
            const color = old ? mix(c[p.tone], c.sheet, 0.55) : c[p.tone];
            return (
              <G key={shown[k]} opacity={p.tone === 'glass' ? 0.5 : 1}>
                {s.faces.map((f, i) => {
                  if (f.n[0] * eye[0] + f.n[1] * eye[1] + f.n[2] * eye[2] <= 1e-6) return null;
                  const fill = shade(lit ? mix(color, theme.accent, 0.45) : color, faceLight(f.n));
                  return <Polygon key={i} points={pts(f.idx.map((v) => pr(s.verts[v])))} fill={fill} stroke={f.smooth ? fill : lit ? theme.accent : shade(color, -0.3)} strokeWidth={lit && !f.smooth ? line * 2 : line} strokeLinejoin="round" />;
                })}
              </G>
            );
          })}
        </Svg>
      ) : null}
      {onCamera ? (
        <View
          style={[StyleSheet.absoluteFill, noScroll]}
          accessibilityRole="image"
          accessibilityLabel={label}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => {
            drag.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, cam: camera, moved: false };
          }}
          onResponderMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const [dx, dy] = [e.nativeEvent.pageX - d.x, e.nativeEvent.pageY - d.y];
            if (!d.moved && Math.hypot(dx, dy) < 6) return;
            d.moved = true;
            onCamera({ az: d.cam.az - dx * 0.009, el: Math.min(1.45, Math.max(0.08, d.cam.el + dy * 0.006)) });
          }}
          onResponderRelease={(e) => {
            if (drag.current && !drag.current.moved) pick(e.nativeEvent.locationX, e.nativeEvent.locationY);
            drag.current = null;
          }}
        />
      ) : null}
    </View>
  );
}

/** Schieber von 0 bis 1, z. B. zum Auseinanderziehen. Mit Finger, Tastatur und Vorlesehilfe bedienbar. */
export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const theme = useTheme();
  const [w, setW] = useState(0);
  const start = useRef({ page: 0, value: 0 });
  const KNOB = 28;
  const run = Math.max(1, w - KNOB);
  const set = (v: number) => onChange(Math.min(1, Math.max(0, v)));
  const percent = Math.round(value * 100);
  // react-native-web reicht Tastendrücke durch, die Typen von React Native kennen sie nicht
  const keyboard = {
    tabIndex: 0,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      const by = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 }[e.key];
      if (!by) return;
      e.preventDefault();
      set(value + by);
    },
  } as object;
  return (
    <View style={styles.slider}>
      <ThemedText type="small" style={{ fontWeight: 600 }} accessible={false}>
        {label}
      </ThemedText>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        focusable
        role="slider"
        accessibilityLabel={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? 0.2 : -0.2))}
        {...(Platform.OS === 'web' ? keyboard : null)}
        style={[styles.track, noScroll]}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          const v = (e.nativeEvent.locationX - KNOB / 2) / run;
          start.current = { page: e.nativeEvent.pageX, value: v };
          set(v);
        }}
        onResponderMove={(e) => set(start.current.value + (e.nativeEvent.pageX - start.current.page) / run)}>
        <View pointerEvents="none" style={[styles.rail, { backgroundColor: theme.border }]}>
          <View style={{ width: value * run + KNOB / 2, height: '100%', backgroundColor: theme.accent }} />
        </View>
        <View pointerEvents="none" style={[styles.knob, { left: value * run, width: KNOB, height: KNOB, backgroundColor: theme.accent, borderColor: theme.backgroundElement }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slider: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { flex: 1, height: TouchTarget, justifyContent: 'center' },
  rail: { height: 6, borderRadius: Radius.full, overflow: 'hidden' },
  knob: { position: 'absolute', borderRadius: Radius.full, borderWidth: 3 },
});
