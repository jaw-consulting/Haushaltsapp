/** Malfarben der Tiere (spec 22 T8). Nur für Zeichnungen, Bildschirme nehmen weiterhin die Tokens aus theme.ts. */
import type { PetKind } from '@/lib/pets';

type PetPaint = { fur: string; shade: string; belly: string; ear: string; nose: string };

export const PetColors: Record<PetKind, PetPaint> = {
  fox: { fur: '#F0843C', shade: '#D96A24', belly: '#FFF3E4', ear: '#4A2F27', nose: '#3A2723' },
  cat: { fur: '#9AA7B8', shade: '#7A889B', belly: '#F2F5F9', ear: '#F4B6C2', nose: '#E8839A' },
  dog: { fur: '#E2B27A', shade: '#A86F3C', belly: '#FFF4E3', ear: '#A86F3C', nose: '#3A2723' },
  bear: { fur: '#A8713F', shade: '#8A5829', belly: '#E9CDA6', ear: '#E9CDA6', nose: '#3A2723' },
  panda: { fur: '#FBFAF7', shade: '#35363B', belly: '#FFFFFF', ear: '#35363B', nose: '#35363B' },
  rabbit: { fur: '#E9DCCB', shade: '#D3C1AA', belly: '#FFFFFF', ear: '#F6B9C4', nose: '#E8839A' },
  frog: { fur: '#6FBF5B', shade: '#54A143', belly: '#E3F4C9', ear: '#6FBF5B', nose: '#3F7F32' },
  lion: { fur: '#F5BE55', shade: '#C9752A', belly: '#FFEFC9', ear: '#C9752A', nose: '#6A3D1E' },
  unicorn: { fur: '#FCF7FF', shade: '#E3D5F2', belly: '#FFFFFF', ear: '#F9C2D6', nose: '#C99ABF' },
};

export const PetInk = {
  line: '#2B2321',
  shine: '#FFFFFF',
  blush: '#F58F8F',
  mouth: '#8F3340',
  tongue: '#F58A95',
  outline: '#D9D2C6',
  mane: ['#F58FB4', '#A98BE8', '#6FC3E8'],
  horn: '#F7C948',
  red: '#D8443C',
  redDark: '#B2312B',
  blue: '#3F7FD9',
  purple: '#6A4BC4',
  purpleDark: '#52379F',
  gold: '#F7C948',
  goldDark: '#D99E1E',
  mint: '#3FB68B',
  dark: '#23252B',
  glare: '#7C8290',
  shell: '#FFF6E6',
  shellEdge: '#D8BF9B',
} as const;

/** Belohnungssterne: jedes Mal ein anderer. */
export const StarColors = [
  { fill: '#FFD23F', edge: '#E8A317' },
  { fill: '#FF9EC4', edge: '#E0659A' },
  { fill: '#8ED1FC', edge: '#4A9FD8' },
  { fill: '#A6E27A', edge: '#66B23C' },
  { fill: '#C9A7FF', edge: '#9468DB' },
  { fill: '#FFB067', edge: '#E57C2A' },
] as const;
