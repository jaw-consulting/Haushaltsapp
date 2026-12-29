import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * «Hüsli», das Maskottchen (Richtung A, aus B übernommen; Testkunden 29.12.): nur sparsam auf leeren Seiten und beim Feiern.
 * `mood` "happy" = Augen als Bögen (Feiern), sonst runde Augen.
 */
export function Huesli({ size = 72, mood = 'calm' }: { size?: number; mood?: 'calm' | 'happy' }) {
  const body = useColorScheme() === 'dark' ? '#F6E7D6' : '#FFFFFF';
  const ink = '#3B2F2A';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      {/* Kamin */}
      <Rect x={66} y={16} width={10} height={20} rx={3} fill="#B23E22" />
      {/* Körper */}
      <Rect x={20} y={44} width={60} height={46} rx={12} fill={body} stroke="#F0D9C4" strokeWidth={3} />
      {/* Dach */}
      <Path d="M10 50 L50 14 L90 50" fill="none" stroke="#FF7A59" strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
      {/* Gesicht */}
      {mood === 'happy' ? (
        <>
          <Path d="M36 60 q5 -6 10 0" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
          <Path d="M54 60 q5 -6 10 0" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <Circle cx={41} cy={60} r={4} fill={ink} />
          <Circle cx={59} cy={60} r={4} fill={ink} />
        </>
      )}
      <Circle cx={32} cy={68} r={4} fill="#FFB49C" opacity={0.8} />
      <Circle cx={68} cy={68} r={4} fill="#FFB49C" opacity={0.8} />
      <Path d="M42 70 q8 8 16 0" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
      {/* Tür */}
      <Rect x={44} y={78} width={12} height={12} rx={4} fill="#FFC857" />
    </Svg>
  );
}
