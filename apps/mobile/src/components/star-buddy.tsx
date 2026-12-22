import Svg, { Circle, Path } from 'react-native-svg';

import { PetInk as Ink, StarColors } from '@/constants/pet-colors';

export const randomStar = (): number => Math.floor(Math.random() * StarColors.length);

const POINTS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
  const r = i % 2 ? 23 : 43;
  return `${(50 + Math.cos(a) * r).toFixed(1)} ${(52 + Math.sin(a) * r).toFixed(1)}`;
});
const STAR = `M${POINTS.join(' L')} Z`;

/** Der Belohnungsstern mit Gesicht. Jede Feier bringt einen in zufälliger Farbe. */
export function StarBuddy({ look, size }: { look: number; size: number }) {
  const c = StarColors[look % StarColors.length];
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d={STAR} fill={c.edge} stroke={c.edge} strokeWidth={13} strokeLinejoin="round" />
      <Path d={STAR} fill={c.fill} stroke={c.fill} strokeWidth={6} strokeLinejoin="round" />
      <Path d="M46 22 L40 38" stroke={Ink.shine} strokeWidth={5} strokeLinecap="round" opacity={0.7} />
      <Circle cx={41} cy={50} r={4.5} fill={Ink.line} />
      <Circle cx={59} cy={50} r={4.5} fill={Ink.line} />
      <Circle cx={42.5} cy={48.5} r={1.6} fill={Ink.shine} />
      <Circle cx={60.5} cy={48.5} r={1.6} fill={Ink.shine} />
      <Path d="M43 59 Q50 67 57 59" stroke={Ink.line} strokeWidth={3.5} strokeLinecap="round" fill="none" />
      <Circle cx={33} cy={57} r={4} fill={Ink.blush} opacity={0.6} />
      <Circle cx={67} cy={57} r={4} fill={Ink.blush} opacity={0.6} />
    </Svg>
  );
}
