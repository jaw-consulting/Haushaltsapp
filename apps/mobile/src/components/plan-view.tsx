import { tr } from '@/i18n';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { FontFamily, PlanColors, Radius } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import {
  archBoxes,
  discPoints,
  formatLength,
  gridFor,
  itemName,
  kindOf,
  partsOf,
  projector,
  shade,
  slopeFace,
  sortBackToFront,
  wallFaces,
  type Camera,
  type Item,
  type Part,
  type Plan,
} from '@/lib/planner';

type XY = { x: number; y: number };
const pts = (l: number[][]) => l.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
/** Beim Zeichnen darf der Browser nicht mitscrollen. */
const noScroll = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle) : null;

export function usePlanColors() {
  return useColorScheme() === 'dark' ? PlanColors.dark : PlanColors.light;
}

function floorColor(plan: Plan, c: ReturnType<typeof usePlanColors>) {
  return plan.space.cat === 'garden' ? c.grass : plan.space.cat === 'car' ? c.van : c.floor;
}

/**
 * Plan von oben mit Massen. Objekte antippen und ziehen; gewählte Objekte zeigen den Abstand zu den Wänden.
 * Eine durchsichtige Fläche nimmt alle Berührungen entgegen, damit die Koordinaten überall gleich sind.
 */
export function PlanTop({
  plan,
  selected,
  problems,
  maxHeight = 420,
  label,
  onStart,
  onMove,
  onEnd,
}: {
  plan: Plan;
  selected?: string | null;
  problems?: Set<string>;
  maxHeight?: number;
  label?: string;
  onStart?: (p: XY, tol: number) => void;
  onMove?: (p: XY, tol: number) => void;
  onEnd?: () => void;
}) {
  const theme = useTheme();
  const c = usePlanColors();
  const [boxW, setBoxW] = useState(0);
  const { space: s, items } = plan;
  // Rand für die Masslinien in Bildpunkten, damit die Schrift bei 2 m und bei 20 m gleich gross ist
  const M = 30;
  const inner = Math.max(1, boxW - 2 * M);
  const px = Math.min(inner / s.w, (maxHeight - 2 * M) / s.d); // Bildpunkte pro cm
  const W = s.w * px;
  const H = s.d * px;
  const ox = (boxW - W) / 2;
  const height = H + 2 * M;
  const at = (e: GestureResponderEvent): XY => ({ x: (e.nativeEvent.locationX - ox) / px, y: (e.nativeEvent.locationY - M) / px });
  const tol = 14 / px;
  const X = (v: number) => ox + v * px;
  const Y = (v: number) => M + v * px;
  const g = gridFor(s) * 10;
  const order = [...items].sort((a, b) => Number(!!kindOf(b.k).flat) - Number(!!kindOf(a.k).flat) || a.z + a.h - (b.z + b.h));
  const sel = items.find((i) => i.id === selected) ?? null;
  const font = { fontFamily: FontFamily[700], fontWeight: '700' as const };
  const slope = s.slope;

  return (
    <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ width: '100%', height: boxW ? height : 200 }}>
      {boxW ? (
        <Svg width={boxW} height={height}>
          <Rect x={X(0)} y={Y(0)} width={W} height={H} fill={floorColor(plan, c)} />
          {Array.from({ length: Math.floor(s.w / g) }, (_, i) => (
            <Line key={`v${i}`} x1={X((i + 1) * g)} y1={Y(0)} x2={X((i + 1) * g)} y2={Y(s.d)} stroke={c.wallEdge} strokeWidth={0.5} opacity={0.7} />
          ))}
          {Array.from({ length: Math.floor(s.d / g) }, (_, i) => (
            <Line key={`h${i}`} x1={X(0)} y1={Y((i + 1) * g)} x2={X(s.w)} y2={Y((i + 1) * g)} stroke={c.wallEdge} strokeWidth={0.5} opacity={0.7} />
          ))}
          {slope ? (
            <Rect
              x={X(slope.side === 'right' ? Math.max(0, s.w - slope.run) : 0)}
              y={Y(slope.side === 'front' ? Math.max(0, s.d - slope.run) : 0)}
              width={(slope.side === 'left' || slope.side === 'right' ? Math.min(slope.run, s.w) : s.w) * px}
              height={(slope.side === 'back' || slope.side === 'front' ? Math.min(slope.run, s.d) : s.d) * px}
              fill={c.dark}
              opacity={0.1}
            />
          ) : null}
          {archBoxes(s).map((a, i) => (
            <G key={i}>
              <Rect x={X(a.x)} y={Y(a.y)} width={a.w * px} height={a.d * px} rx={4} fill={c.metal} stroke={shade(c.metal, -0.3)} strokeDasharray="4 3" />
              {/* Nutzertest D14: «Was ist das graue Ding?» – Radkasten beschriften (nur wenn kein Möbel darauf steht) */}
              {a.w * px > 52 && a.d * px > 12 && !order.some((o) => o.x < a.x + a.w && o.x + o.w > a.x && o.y < a.y + a.d && o.y + o.d > a.y) ? (
                <SvgText x={X(a.x + a.w / 2)} y={Y(a.y + a.d / 2) + 4} fontSize={Math.min(11, a.d * px * 0.6)} fill={theme.textSecondary} textAnchor="middle" fontFamily={FontFamily[700]} fontWeight="700">
                  {tr('Radkasten')}
                </SvgText>
              ) : null}
            </G>
          ))}
          {order.map((i) => (
            <TopItem key={i.id} item={i} X={X} Y={Y} px={px} c={c} bad={!!problems?.has(i.id)} danger={theme.danger} />
          ))}
          {order.map((i, k) => (
            <TopLabel key={i.id} item={i} above={order.slice(k + 1)} X={X} Y={Y} px={px} />
          ))}
          <Rect x={X(0)} y={Y(0)} width={W} height={H} fill="none" stroke={theme.text} strokeWidth={s.cat === 'garden' ? 1.5 : 4} />
          {/* Gesamtmasse */}
          <Dim x1={X(0)} y1={14} x2={X(s.w)} y2={14} label={formatLength(s.w)} color={theme.textSecondary} />
          <Dim x1={ox - 16} y1={Y(0)} x2={ox - 16} y2={Y(s.d)} label={formatLength(s.d)} color={theme.textSecondary} />
          {sel ? (
            <G>
              <Rect x={X(sel.x)} y={Y(sel.y)} width={sel.w * px} height={sel.d * px} fill="none" stroke={theme.accent} strokeWidth={3} />
              {[
                { on: sel.x > 1, a: [0, sel.y + sel.d / 2, sel.x, sel.y + sel.d / 2], v: sel.x },
                { on: s.w - sel.x - sel.w > 1, a: [sel.x + sel.w, sel.y + sel.d / 2, s.w, sel.y + sel.d / 2], v: s.w - sel.x - sel.w },
                { on: sel.y > 1, a: [sel.x + sel.w / 2, 0, sel.x + sel.w / 2, sel.y], v: sel.y },
                { on: s.d - sel.y - sel.d > 1, a: [sel.x + sel.w / 2, sel.y + sel.d, sel.x + sel.w / 2, s.d], v: s.d - sel.y - sel.d },
              ]
                .filter((l) => l.on)
                .map((l, k) => {
                  const text = formatLength(l.v);
                  const cx = X((l.a[0] + l.a[2]) / 2);
                  const cy = Y((l.a[1] + l.a[3]) / 2);
                  const tw = text.length * 6.4 + 8;
                  return (
                    <G key={k}>
                      <Line x1={X(l.a[0])} y1={Y(l.a[1])} x2={X(l.a[2])} y2={Y(l.a[3])} stroke={theme.accent} strokeWidth={1.5} strokeDasharray="5 3" />
                      <Rect x={cx - tw / 2} y={cy - 9} width={tw} height={18} rx={6} fill={theme.accentFill} />
                      <SvgText x={cx} y={cy + 4} fontSize={11} fill={theme.onAccent} textAnchor="middle" {...font}>
                        {text}
                      </SvgText>
                    </G>
                  );
                })}
            </G>
          ) : null}
        </Svg>
      ) : null}
      {onStart && boxW ? (
        <View
          style={[StyleSheet.absoluteFill, noScroll]}
          accessibilityRole="image"
          accessibilityLabel={label}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => onStart(at(e), tol)}
          onResponderMove={(e) => onMove?.(at(e), tol)}
          onResponderRelease={() => onEnd?.()}
          onResponderTerminate={() => onEnd?.()}
        />
      ) : null}
    </View>
  );
}

function TopItem({ item: i, X, Y, px, c, bad, danger }: { item: Item; X: (v: number) => number; Y: (v: number) => number; px: number; c: ReturnType<typeof usePlanColors>; bad: boolean; danger: string }) {
  const parts = partsOf(i).sort((a, b) => a.z + a.h - (b.z + b.h));
  const base = c[i.tone ?? kindOf(i.k).tone];
  const w = i.w * px;
  const h = i.d * px;
  return (
    <G>
      {parts.some((p) => p.round) ? null : <Rect x={X(i.x)} y={Y(i.y)} width={w} height={h} fill={base} opacity={kindOf(i.k).look === 'pergola' ? 0.25 : 0.35} />}
      {parts.map((p, k) =>
        p.round ? (
          <Ellipse key={k} cx={X(p.x + p.w / 2)} cy={Y(p.y + p.d / 2)} rx={(p.w / 2) * px} ry={(p.d / 2) * px} fill={shade(c[p.tone], (p.shade ?? 0) + 0.08)} opacity={0.92} stroke={shade(c[p.tone], -0.25)} strokeWidth={0.8} />
        ) : (
          <Rect key={k} x={X(p.x)} y={Y(p.y)} width={p.w * px} height={p.d * px} rx={p.soft ? Math.min(p.w, p.d) * px * 0.3 : 0} fill={shade(c[p.tone], (p.shade ?? 0) + 0.1)} stroke={shade(c[p.tone], -0.3)} strokeWidth={0.7} />
        ),
      )}
      {bad ? <Rect x={X(i.x)} y={Y(i.y)} width={w} height={h} fill={danger} fillOpacity={0.25} stroke={danger} strokeWidth={2} /> : null}
    </G>
  );
}

/** Beschriftung in einer eigenen Ebene über allen Objekten, damit sich Namen nicht verdecken. */
function TopLabel({ item: i, above, X, Y, px }: { item: Item; above: Item[]; X: (v: number) => number; Y: (v: number) => number; px: number }) {
  const name = itemName(i);
  const w = i.w * px;
  const h = i.d * px;
  const size = `${Math.round(i.w)}×${Math.round(i.d)}`;
  const vertical = w < 46 && h > w * 1.3;
  const long = vertical ? h : w;
  const short = vertical ? w : h;
  const fs = Math.min(12, short * 0.7, (long - 4) / (name.length * 0.56));
  const show = fs >= 7.5;
  const two = short > fs * 2.8;
  const cx = X(i.x + i.w / 2);
  // Liegt etwas darüber (Tisch auf der Terrasse), rutscht die Schrift an den Rand oder fällt weg
  const spots = [i.y + i.d / 2, i.y + i.d - (fs * 1.6) / px, i.y + (fs * 1.6) / px];
  const reach = (Math.max(fs * 1.4, 6) / px) * 0.9;
  // D22: dünne Streifen an der Wand (Fenster, Tür) verdecken keinen Namen
  const covering = above.filter((o) => Math.min(o.w, o.d) * px >= 8);
  const free = spots.find((y) => !covering.some((o) => o.x < i.x + i.w / 2 + (w * 0.3) / px && o.x + o.w > i.x + i.w / 2 - (w * 0.3) / px && o.y < y + reach && o.y + o.d > y - reach));
  if (!show || free === undefined) return null;
  const cy = Y(free);
  const font = { fontFamily: FontFamily[700], fontWeight: '700' as const, fill: '#1C1B19', textAnchor: 'middle' as const };
  const halo = { ...font, fill: 'none', stroke: '#FFFFFF', strokeWidth: 3, strokeOpacity: 0.7, strokeLinejoin: 'round' as const };
  const rot = vertical ? `rotate(-90 ${cx} ${cy})` : undefined;
  const lines: [string, number, number][] = [[name, fs, two ? -1 : fs * 0.35], ...(two ? [[size, Math.min(10.5, fs), fs * 1.05] as [string, number, number]] : [])];
  return (
    <G transform={rot}>
      {lines.map(([text, size1, dy], k) => (
        <G key={k}>
          <SvgText x={cx} y={cy + dy} fontSize={size1} {...halo}>
            {text}
          </SvgText>
          <SvgText x={cx} y={cy + dy} fontSize={size1} {...font}>
            {text}
          </SvgText>
        </G>
      ))}
    </G>
  );
}

function Dim({ x1, y1, x2, y2, label, color }: { x1: number; y1: number; x2: number; y2: number; label: string; color: string }) {
  const theme = useTheme();
  const v = x1 === x2;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const tw = label.length * 6.6 + 10;
  return (
    <G>
      <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={1.2} />
      {[[x1, y1], [x2, y2]].map(([x, y], k) => (
        <Line key={k} x1={v ? x - 5 : x} y1={v ? y : y - 5} x2={v ? x + 5 : x} y2={v ? y : y + 5} stroke={color} strokeWidth={1.2} />
      ))}
      <G transform={v ? `rotate(-90 ${cx} ${cy})` : undefined}>
        <Rect x={cx - tw / 2} y={cy - 8} width={tw} height={16} fill={theme.backgroundElement} />
        <SvgText x={cx} y={cy + 4} fontSize={12} fill={theme.text} textAnchor="middle" fontFamily={FontFamily[700]} fontWeight="700">
          {label}
        </SvgText>
      </G>
    </G>
  );
}

export const DEFAULT_CAMERA: Camera = { az: 0.55, el: 0.6 };

/** 3D-Bild des Plans. Mit `onCamera` lässt es sich mit dem Finger drehen und kippen. */
export function Plan3D({
  plan,
  camera = DEFAULT_CAMERA,
  onCamera,
  height = 320,
  selected,
  label,
}: {
  plan: Plan;
  camera?: Camera;
  onCamera?: (c: Camera) => void;
  height?: number;
  selected?: string | null;
  label?: string;
}) {
  const theme = useTheme();
  const c = usePlanColors();
  const [boxW, setBoxW] = useState(0);
  const [drag, setDrag] = useState<{ x: number; y: number; cam: Camera } | null>(null);
  const { space: s } = plan;
  const interactive = !!onCamera;

  const scene = useMemo(() => {
    const pr = projector(s, camera);
    const boxes: Part[] = [
      ...archBoxes(s).map((a): Part => ({ ...a, tone: 'metal' })),
      ...plan.items.flatMap(partsOf),
    ];
    const walls = s.cat === 'garden' ? [] : wallFaces(s, camera).filter((f) => f.back);
    const sf = slopeFace(s);
    const slopeVisible = sf && s.slope && walls.some((f) => f.side === s.slope!.side);
    return { pr, boxes: sortBackToFront(boxes, camera), walls, slope: slopeVisible ? sf : null };
  }, [plan.items, s, camera]);

  // Ausschnitt: beim Drehen fest (kein Pumpen), im Standbild so gross wie möglich
  const view = useMemo(() => {
    const top = Math.max(s.cat === 'garden' ? 0 : s.h, ...plan.items.map((i) => i.z + i.h), 1);
    if (interactive) {
      const r = Math.hypot(s.w, s.d) / 2;
      const up = r * Math.sin(camera.el) + top * Math.cos(camera.el);
      const down = r * Math.sin(camera.el);
      return { x: -r, y: -up, w: 2 * r, h: up + down };
    }
    const all = [0, s.w].flatMap((x) => [0, s.d].flatMap((y) => [0, top].map((z) => scene.pr(x, y, z))));
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }, [camera.el, interactive, plan.items, s, scene]);

  const pad = view.w * 0.03;
  const lineW = Math.max(view.w / Math.max(boxW, 1), view.h / height) * 0.7;
  const { pr } = scene;
  const [vx, vy] = [Math.sin(camera.az), Math.cos(camera.az)];
  const floor = floorColor(plan, c);
  const P = (l: [number, number, number][]) => pts(l.map((q) => pr(...q)));
  const slab = Math.max(3, Math.min(12, s.w * 0.015));

  const box = (b: Part, k: number) => {
    const base = shade(c[b.tone], b.shade ?? 0);
    const glass = b.tone === 'glass';
    const lit = selected && b.item === selected;
    const edge = lit ? theme.accent : shade(base, -0.28);
    const sw = lit ? lineW * 2.2 : lineW;
    const { x, y, z, w, d, h } = b;
    const op = glass ? 0.42 : 1;
    if (b.disc) return <Polygon key={k} points={P(discPoints(b))} fill={base} fillOpacity={0.18} stroke={lit ? theme.accent : base} strokeWidth={lineW * 4} />;
    if (b.round) {
      const [cx, cy] = pr(x + w / 2, y + d / 2, z + h / 2);
      const rx = Math.min(w, d) / 2;
      const ry = Math.max(rx * Math.sin(camera.el), (h / 2) * Math.cos(camera.el) + rx * Math.sin(camera.el) * 0.5);
      return (
        <G key={k}>
          <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={shade(base, -0.08)} stroke={edge} strokeWidth={sw} />
          <Ellipse cx={cx - rx * 0.15} cy={cy - ry * 0.2} rx={rx * 0.72} ry={ry * 0.68} fill={shade(base, 0.12)} />
        </G>
      );
    }
    const fx = vx > 0 ? x + w : x;
    const fy = vy > 0 ? y + d : y;
    return (
      <G key={k} opacity={op}>
        {Math.abs(vx) > 0.01 ? <Polygon points={P([[fx, y, z], [fx, y + d, z], [fx, y + d, z + h], [fx, y, z + h]])} fill={shade(base, -0.2)} stroke={edge} strokeWidth={sw} strokeLinejoin="round" /> : null}
        {Math.abs(vy) > 0.01 ? <Polygon points={P([[x, fy, z], [x + w, fy, z], [x + w, fy, z + h], [x, fy, z + h]])} fill={shade(base, -0.07)} stroke={edge} strokeWidth={sw} strokeLinejoin="round" /> : null}
        <Polygon points={P([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={shade(base, 0.16)} stroke={edge} strokeWidth={sw} strokeLinejoin="round" />
      </G>
    );
  };

  return (
    <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ width: '100%', height }}>
      {boxW ? (
        <Svg width={boxW} height={height} viewBox={`${view.x - pad} ${view.y - pad} ${view.w + 2 * pad} ${view.h + 2 * pad + slab}`} preserveAspectRatio="xMidYMid meet">
          {/* Bodenplatte mit sichtbarer Kante */}
          <Polygon points={P([[0, 0, -slab], [s.w, 0, -slab], [s.w, s.d, -slab], [0, s.d, -slab]])} fill={shade(floor, -0.25)} />
          {Math.abs(vx) > 0.01 ? <Polygon points={P(vx > 0 ? [[s.w, 0, -slab], [s.w, s.d, -slab], [s.w, s.d, 0], [s.w, 0, 0]] : [[0, 0, -slab], [0, s.d, -slab], [0, s.d, 0], [0, 0, 0]])} fill={shade(floor, -0.3)} /> : null}
          {Math.abs(vy) > 0.01 ? <Polygon points={P(vy > 0 ? [[0, s.d, -slab], [s.w, s.d, -slab], [s.w, s.d, 0], [0, s.d, 0]] : [[0, 0, -slab], [s.w, 0, -slab], [s.w, 0, 0], [0, 0, 0]])} fill={shade(floor, -0.2)} /> : null}
          <Polygon points={P([[0, 0, 0], [s.w, 0, 0], [s.w, s.d, 0], [0, s.d, 0]])} fill={floor} />
          {scene.walls.map((f) => (
            <Polygon key={f.side} points={P(f.pts)} fill={shade(c.wall, f.side === 'left' || f.side === 'right' ? -0.05 : 0)} stroke={c.wallEdge} strokeWidth={lineW * 1.4} strokeLinejoin="round" />
          ))}
          {scene.boxes.map(box)}
          {scene.slope ? <Polygon points={P(scene.slope)} fill={c.wood} opacity={0.28} stroke={c.wallEdge} strokeWidth={lineW * 1.4} /> : null}
        </Svg>
      ) : null}
      {interactive ? (
        <View
          style={[StyleSheet.absoluteFill, noScroll]}
          accessibilityRole="image"
          accessibilityLabel={label}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => setDrag({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, cam: camera })}
          onResponderMove={(e) => {
            if (!drag) return;
            onCamera({
              az: drag.cam.az - (e.nativeEvent.pageX - drag.x) * 0.009,
              el: Math.min(1.45, Math.max(0.08, drag.cam.el + (e.nativeEvent.pageY - drag.y) * 0.006)),
            });
          }}
          onResponderRelease={() => setDrag(null)}
        />
      ) : null}
    </View>
  );
}

/** Kleines Bild eines Katalog-Objekts. */
export function KindPicture({ k, size = 64 }: { k: string; size?: number }) {
  const plan = useMemo<Plan>(() => {
    const kind = kindOf(k);
    return { space: { t: 'space', cat: 'garden', w: kind.w, d: kind.d, h: kind.h }, items: [{ t: 'item', id: 'p', k, x: 0, y: 0, z: 0, w: kind.w, d: kind.d, h: kind.h }] };
  }, [k]);
  return <PlanPicture plan={plan} size={size} />;
}

function PlanPicture({ plan, size }: { plan: Plan; size: number }) {
  const c = usePlanColors();
  const cam = DEFAULT_CAMERA;
  const pr = projector(plan.space, cam);
  const boxes = sortBackToFront(plan.items.flatMap(partsOf), cam);
  const { w, d, h } = plan.space;
  const all = [0, w].flatMap((x) => [0, d].flatMap((y) => [0, h].map((z) => pr(x, y, z))));
  const x0 = Math.min(...all.map((p) => p[0]));
  const x1 = Math.max(...all.map((p) => p[0]));
  const y0 = Math.min(...all.map((p) => p[1]));
  const y1 = Math.max(...all.map((p) => p[1]));
  const lw = (Math.max(x1 - x0, y1 - y0) / size) * 0.8;
  const P = (l: [number, number, number][]) => pts(l.map((q) => pr(...q)));
  return (
    <Svg width={size} height={size} viewBox={`${x0 - lw} ${y0 - lw} ${x1 - x0 + 2 * lw} ${y1 - y0 + 2 * lw}`}>
      {boxes.map((b, k) => {
        const base = shade(c[b.tone], b.shade ?? 0);
        const e = { stroke: shade(base, -0.3), strokeWidth: lw, strokeLinejoin: 'round' as const };
        if (b.round) {
          const [cx, cy] = pr(b.x + b.w / 2, b.y + b.d / 2, b.z + b.h / 2);
          return <Circle key={k} cx={cx} cy={cy} r={Math.min(b.w, b.h * 1.1) / 2} fill={base} {...e} />;
        }
        if (b.disc) return <Polygon key={k} points={P(discPoints(b))} fill={base} fillOpacity={0.18} stroke={base} strokeWidth={lw * 3.5} />;
        const [X, Y2, Z] = [b.x + b.w, b.y + b.d, b.z + b.h];
        return (
          <G key={k}>
            <Polygon points={P([[X, b.y, b.z], [X, Y2, b.z], [X, Y2, Z], [X, b.y, Z]])} fill={shade(base, -0.2)} {...e} />
            <Polygon points={P([[b.x, Y2, b.z], [X, Y2, b.z], [X, Y2, Z], [b.x, Y2, Z]])} fill={shade(base, -0.07)} {...e} />
            <Polygon points={P([[b.x, b.y, Z], [X, b.y, Z], [X, Y2, Z], [b.x, Y2, Z]])} fill={shade(base, 0.16)} {...e} />
          </G>
        );
      })}
    </Svg>
  );
}

/** Rahmen für Zeichnung und 3D-Bild. */
export function PlanSheet({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.sheet, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>{children}</View>;
}

const styles = StyleSheet.create({
  sheet: { borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden', padding: 4 },
});
