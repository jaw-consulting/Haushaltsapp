import { forwardRef, useImperativeHandle, useRef } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

import { tr } from '@/i18n';
import { IMG_H, IMG_W, sceneToSvg, type Shape } from '@/lib/wrap-image';

export type WrapImageHandle = { png: () => Promise<{ base64: string; svg: string }> };

type SvgRef = { toDataURL: (cb: (b64: string) => void, opts?: object) => void };

/** Vorschau des teilbaren Bildes; png() liefert es in voller Grösse (App: Base64, Web: SVG-Text). */
export const WrapImage = forwardRef<WrapImageHandle, { scene: Shape[]; width: number }>(function WrapImage({ scene, width }, ref) {
  const svgRef = useRef<SvgRef | null>(null);
  useImperativeHandle(ref, () => ({
    png: () =>
      new Promise((resolve, reject) => {
        const svg = sceneToSvg(scene);
        if (Platform.OS === 'web') return resolve({ base64: '', svg });
        if (!svgRef.current) return reject(new Error('Bild noch nicht bereit'));
        svgRef.current.toDataURL((base64) => resolve({ base64, svg }), { width: IMG_W, height: IMG_H });
      }),
  }));
  const height = Math.round((width * IMG_H) / IMG_W);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={tr('Rückblick als Bild')} style={{ width, height, borderRadius: 16, overflow: 'hidden' }}>
      <Svg ref={svgRef as never} width={width} height={height} viewBox={`0 0 ${IMG_W} ${IMG_H}`}>
        {scene.map((s, i) =>
          s.t === 'rect' ? (
            <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill} />
          ) : (
            <SvgText key={i} x={s.x} y={s.y} fontSize={s.size} fontWeight={String(s.weight) as never} fill={s.fill} textAnchor={s.anchor ?? 'start'}>
              {s.text}
            </SvgText>
          ),
        )}
      </Svg>
    </View>
  );
});
