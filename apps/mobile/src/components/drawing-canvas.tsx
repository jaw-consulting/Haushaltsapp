import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Image as SvgImage, Line, Pattern, Polygon, Rect, Text as SvgText, Defs } from 'react-native-svg';
import { tr } from '@/i18n';

import { arrowHead, measureTicks, SHAPE_COLORS, type Shape } from '@/lib/bauplaner';
import { useTheme } from '@/hooks/use-theme';

type Point = { x: number; y: number };

/**
 * Zeichenfläche für Pläne und Skizzen. Koordinaten in Zeichnungseinheiten (width × height).
 * Eine durchsichtige Fläche liegt über dem SVG und nimmt alle Berührungen entgegen, damit die
 * Koordinaten auf allen Plattformen gleich berechnet werden.
 */
export function DrawingCanvas({
  width,
  height,
  shapes,
  background,
  grid,
  draft,
  highlight,
  onStart,
  onMove,
  onEnd,
}: {
  width: number;
  height: number;
  shapes: Shape[];
  background?: string | null;
  grid?: number;
  draft?: Shape | null;
  highlight?: number | null;
  onStart?: (p: Point) => void;
  onMove?: (p: Point) => void;
  onEnd?: (p: Point) => void;
}) {
  const theme = useTheme();
  const [boxWidth, setBoxWidth] = useState(0);
  const scale = boxWidth > 0 ? width / boxWidth : 1;
  const toPoint = (e: GestureResponderEvent): Point => ({
    x: Math.max(0, Math.min(width, e.nativeEvent.locationX * scale)),
    y: Math.max(0, Math.min(height, e.nativeEvent.locationY * scale)),
  });
  const unit = width / 100; // Strichstärken und Schrift wachsen mit der Zeichnung

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setBoxWidth(e.nativeEvent.layout.width)}
      style={[
        styles.box,
        { aspectRatio: width / height, borderColor: theme.border, backgroundColor: background ? '#FFFFFF' : theme.backgroundElement },
      ]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
        {grid ? (
          <Defs>
            <Pattern id="grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
              <Rect x={0} y={0} width={grid} height={grid} fill="none" stroke={theme.border} strokeWidth={unit * 0.15} />
            </Pattern>
          </Defs>
        ) : null}
        {background ? (
          <SvgImage href={{ uri: background }} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid meet" />
        ) : null}
        {grid ? <Rect x={0} y={0} width={width} height={height} fill="url(#grid)" /> : null}
        {shapes.map((s, i) => (
          <ShapeView key={i} shape={s} unit={unit} highlighted={highlight === i} />
        ))}
        {draft ? <ShapeView shape={draft} unit={unit} highlighted={false} /> : null}
      </Svg>
      {onStart ? (
        <View
          style={StyleSheet.absoluteFill}
          accessibilityLabel={tr('Zeichenfläche')}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => onStart(toPoint(e))}
          onResponderMove={(e) => onMove?.(toPoint(e))}
          onResponderRelease={(e) => onEnd?.(toPoint(e))}
        />
      ) : null}
    </View>
  );
}

function ShapeView({ shape: s, unit, highlighted }: { shape: Shape; unit: number; highlighted: boolean }) {
  const color = SHAPE_COLORS[s.c] ?? SHAPE_COLORS.red;
  const w = unit * (s.t === 'line' ? 0.9 : 0.5);
  const font = unit * 4.5;
  const halo = { stroke: '#FFFFFF', strokeWidth: unit * 0.8, strokeLinejoin: 'round' as const };

  if (s.t === 'note') {
    return (
      <G>
        {highlighted ? <Circle cx={s.x} cy={s.y} r={unit * 3} fill={color} opacity={0.3} /> : null}
        <Circle cx={s.x} cy={s.y} r={unit * 1.4} fill={color} stroke="#FFFFFF" strokeWidth={unit * 0.4} />
        <SvgText
          x={s.x + unit * 2.2}
          y={s.y + font * 0.35}
          fontSize={font}
          fontWeight="bold"
          fontFamily="Helvetica, Arial, sans-serif"
          fill={color}
          {...halo}>
          {s.text}
        </SvgText>
        <SvgText
          x={s.x + unit * 2.2}
          y={s.y + font * 0.35}
          fontSize={font}
          fontWeight="bold"
          fontFamily="Helvetica, Arial, sans-serif"
          fill={color}>
          {s.text}
        </SvgText>
      </G>
    );
  }
  const glow = highlighted ? <G opacity={0.35}>{renderBody(s, color, w * 3, unit)}</G> : null;
  const mx = (s.x1 + s.x2) / 2;
  const my = (s.y1 + s.y2) / 2;
  return (
    <G>
      {glow}
      {renderBody(s, color, w, unit)}
      {s.label ? (
        <>
          <SvgText
            x={mx}
            y={my - unit * 1.2}
            fontSize={font}
            fontWeight="bold"
            fontFamily="Helvetica, Arial, sans-serif"
            fill={color}
            textAnchor="middle"
            {...halo}>
            {s.label}
          </SvgText>
          <SvgText
            x={mx}
            y={my - unit * 1.2}
            fontSize={font}
            fontWeight="bold"
            fontFamily="Helvetica, Arial, sans-serif"
            fill={color}
            textAnchor="middle">
            {s.label}
          </SvgText>
        </>
      ) : null}
    </G>
  );
}

function renderBody(s: Exclude<Shape, { t: 'note' }>, color: string, w: number, unit: number) {
  if (s.t === 'rect') {
    return (
      <Rect
        x={Math.min(s.x1, s.x2)}
        y={Math.min(s.y1, s.y2)}
        width={Math.abs(s.x2 - s.x1)}
        height={Math.abs(s.y2 - s.y1)}
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth={w}
      />
    );
  }
  return (
    <G>
      <Line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={color} strokeWidth={w} strokeLinecap="round" />
      {s.t === 'arrow' ? <Polygon points={arrowHead(s, unit * 3)} fill={color} /> : null}
      {s.t === 'measure'
        ? measureTicks(s, unit * 1.5).map(([a, b, c, d], i) => <Line key={i} x1={a} y1={b} x2={c} y2={d} stroke={color} strokeWidth={w} />)
        : null}
    </G>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
});
