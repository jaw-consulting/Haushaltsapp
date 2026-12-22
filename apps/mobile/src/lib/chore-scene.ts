/** spec 25: Welche Szene gehört zu welchem Ämtli, und was bewegt sich darin? Reine Daten, testbar. */
import { chorePicture } from './chore-picture';
import type { Task } from './supabase';

export type SceneKind =
  | 'room' | 'teeth' | 'hands' | 'clothes' | 'table' | 'tableClear' | 'dishes' | 'bed' | 'shoes' | 'school' | 'pet' | 'plants' | 'trash' | 'floor' | 'other';

/** Gezeichnete Gegenstände; alles andere ist ein Emoji. */
export type Drawn = 'plate' | 'fork' | 'knife' | 'glass' | 'pillow' | 'blanket' | 'dirt';
export type SceneItem = {
  art: Drawn | (string & {});
  size: number;
  /** Mitte in Szenen-Einheiten (SCENE_BOX) */
  from: [number, number];
  to: [number, number];
  /** Drehung am Anfang; am Ziel liegt alles gerade */
  tilt?: number;
  /** move: bleibt am Ziel · into: verschwindet darin · clean: wird zu Glanz · grow: wächst am Ort */
  how: 'move' | 'into' | 'clean' | 'grow';
};
export type Scene = { kind: SceneKind; items: SceneItem[]; tool?: string; picture: string };

export const SCENE_BOX = { w: 320, h: 230 };

const BY_PICTURE: Record<string, SceneKind> = {
  '🪥': 'teeth', '🧼': 'hands', '🧸': 'room', '👕': 'clothes', '🧦': 'clothes', '🧺': 'clothes', '🛏️': 'bed', '👟': 'shoes',
  '🎒': 'school', '✏️': 'school', '📚': 'school', '🐈': 'pet', '🐕': 'pet', '🐹': 'pet', '🐇': 'pet', '🐔': 'pet', '🐠': 'pet',
  '🪴': 'plants', '🌻': 'plants', '🗑️': 'trash', '📦': 'trash', '🍾': 'trash', '🍂': 'trash', '🧹': 'floor', '🛁': 'floor', '🚽': 'floor', '🪟': 'floor',
};

export function sceneKind(t: Pick<Task, 'title' | 'category'>): SceneKind {
  const picture = chorePicture(t);
  if (picture === '🍽️') {
    if (!/tisch|\btable/i.test(t.title)) return 'dishes';
    return /abräum|abwisch|débarrass|clear/i.test(t.title) ? 'tableClear' : 'table';
  }
  return BY_PICTURE[picture] ?? 'other';
}

const FOOD: Record<string, string> = { '🐈': '🐟', '🐕': '🦴', '🐹': '🌰', '🐇': '🥕', '🐔': '🌽', '🐠': '🦐' };
const clean = (art: string, size: number, at: [number, number][]): SceneItem[] => at.map((p) => ({ art, size, from: p, to: p, how: 'clean' }));

// Gedeckter Tisch: Teller, Gabel, Messer, Glas
const TABLE: SceneItem[] = [
  { art: 'plate', size: 78, from: [48, 188], to: [160, 118], how: 'move' },
  { art: 'fork', size: 62, from: [112, 198], to: [100, 118], tilt: 70, how: 'move' },
  { art: 'knife', size: 62, from: [206, 198], to: [220, 118], tilt: -70, how: 'move' },
  { art: 'glass', size: 44, from: [280, 190], to: [246, 68], how: 'move' },
];

function itemsFor(kind: SceneKind, picture: string): SceneItem[] {
  switch (kind) {
    case 'room':
      return ([['🧸', 46, 176, -20], ['🚗', 104, 204, 15], ['⚽', 158, 180, 0], ['🧩', 196, 208, 30]] as const).map(([art, x, y, tilt]) => ({
        art, size: 46, from: [x, y], to: [264, 152], tilt, how: 'into',
      }));
    case 'teeth':
      return clean('🦠', 38, [[104, 92], [152, 86], [212, 92], [128, 146], [186, 148]]);
    case 'hands':
      return clean('🦠', 38, [[84, 92], [112, 142], [206, 142], [238, 92]]);
    case 'clothes':
      return [
        { art: '👕', size: 50, from: [44, 196], to: [204, 86], tilt: -30, how: 'move' },
        { art: '👗', size: 50, from: [100, 176], to: [240, 88], tilt: 40, how: 'move' },
        { art: '👖', size: 50, from: [138, 206], to: [276, 88], tilt: 80, how: 'move' },
        { art: '🧦', size: 42, from: [62, 142], to: [238, 162], tilt: 25, how: 'move' },
      ];
    case 'table':
      return TABLE;
    case 'tableClear':
      return TABLE.map((i) => ({ ...i, from: i.to, to: i.from, tilt: 0 }));
    case 'dishes':
      return clean('dirt', 34, [[70, 96], [98, 122], [160, 100], [232, 94], [252, 122]]);
    case 'bed':
      return [
        { art: 'pillow', size: 74, from: [52, 200], to: [78, 122], tilt: -25, how: 'move' },
        { art: 'blanket', size: 170, from: [230, 196], to: [196, 146], tilt: 12, how: 'move' },
        { art: '🧸', size: 48, from: [286, 72], to: [84, 104], tilt: 60, how: 'move' },
      ];
    case 'shoes':
      return ([['👟', 48, 196, 100, 82, -30], ['👢', 112, 178, 160, 80, 60], ['🥿', 214, 184, 220, 82, 20], ['🩴', 278, 200, 130, 134, -70]] as const).map(([art, x, y, tx, ty, tilt]) => ({
        art, size: 46, from: [x, y], to: [tx, ty], tilt, how: 'move',
      }));
    case 'school':
      return ([['📚', 48, 188, -10], ['✏️', 56, 108, 30], ['🥪', 118, 204, 0], ['📏', 122, 134, -40]] as const).map(([art, x, y, tilt]) => ({
        art, size: 46, from: [x, y], to: [232, 128], tilt, how: 'into',
      }));
    case 'pet':
      return ([[44, 96], [92, 60], [48, 190]] as const).map(([x, y]) => ({ art: FOOD[picture] ?? '🦴', size: 42, from: [x, y], to: [142, 176], tilt: 25, how: 'into' }));
    case 'plants':
      return ([['🌷', 66], ['🌻', 160], ['🌼', 254]] as const).map(([art, x]) => ({ art, size: 76, from: [x, 104], to: [x, 104], how: 'grow' }));
    case 'trash':
      return ([['🍌', 48, 194, 40], ['📰', 96, 142, -15], ['🥤', 122, 202, 70], ['📦', 50, 104, 10]] as const).map(([art, x, y, tilt]) => ({
        art, size: 46, from: [x, y], to: [244, 104], tilt, how: 'into',
      }));
    case 'floor':
      return clean('dirt', 44, [[62, 150], [122, 192], [178, 146], [234, 196], [276, 150]]);
    default:
      return clean('💨', 44, [[88, 70], [232, 74], [84, 166], [236, 168]]);
  }
}

const TOOL: Partial<Record<SceneKind, string>> = { teeth: '🪥', hands: '🧼', dishes: '🧽', floor: '🧹', plants: '💧' };

export function sceneFor(t: Pick<Task, 'title' | 'category'>): Scene {
  const kind = sceneKind(t);
  const picture = chorePicture(t);
  return { kind, items: itemsFor(kind, picture), tool: TOOL[kind], picture };
}
