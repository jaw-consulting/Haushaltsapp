import type { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import { SceneColors as C } from '@/constants/scene-colors';
import { SCENE_BOX, type Drawn, type SceneKind } from '@/lib/chore-scene';

/** spec 25: Hintergründe und Gegenstände der Ämtli-Szenen, alle selbst gezeichnet. */
const Floor = ({ y = 160, wall = C.wall, floor = C.floor }: { y?: number; wall?: string; floor?: string }) => (
  <>
    <Rect width={320} height={230} fill={wall} />
    <Rect y={y} width={320} height={230 - y} fill={floor} />
  </>
);
const Window = ({ x, y }: { x: number; y: number }) => (
  <G>
    <Rect x={x} y={y} width={76} height={62} rx={8} fill={C.white} />
    <Rect x={x + 6} y={y + 6} width={64} height={50} rx={4} fill={C.blue} opacity={0.55} />
    <Circle cx={x + 54} cy={y + 20} r={8} fill={C.yellow} />
    <Line x1={x + 38} y1={y + 4} x2={x + 38} y2={y + 58} stroke={C.white} strokeWidth={5} />
  </G>
);
const Tooth = ({ x, y }: { x: number; y: number }) => <Rect x={x} y={y} width={27} height={36} rx={9} fill={C.white} />;
const Hand = () => (
  <G>
    {[
      [-34, -58, -14],
      [-13, -72, -4],
      [9, -70, 5],
      [30, -56, 14],
    ].map(([x, y, r]) => (
      <Rect key={x} x={x - 9} y={y} width={18} height={62} rx={9} fill={C.skin} transform={`rotate(${r} ${x} 0)`} />
    ))}
    <Rect x={-44} y={-18} width={84} height={76} rx={32} fill={C.skin} />
    <Rect x={34} y={-6} width={20} height={48} rx={10} fill={C.skin} transform="rotate(34 44 18)" />
  </G>
);
const Pot = ({ x }: { x: number }) => (
  <G>
    <Path d={`M${x - 30} 146 H${x + 30} L${x + 22} 194 H${x - 22} Z`} fill={C.red} />
    <Rect x={x - 35} y={138} width={70} height={14} rx={6} fill={C.lip} />
  </G>
);
const Plate = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <G>
    <Circle cx={x} cy={y} r={r} fill={C.white} stroke={C.grey} strokeWidth={2} />
    <Circle cx={x} cy={y} r={r * 0.66} fill="none" stroke={C.grey} strokeWidth={3} />
  </G>
);

const BACK: Record<SceneKind, ReactNode> = {
  room: (
    <>
      <Floor />
      <Window x={40} y={34} />
      <Ellipse cx={126} cy={196} rx={116} ry={24} fill={C.pink} opacity={0.6} />
      <Path d="M214 122 L226 92 H302 L314 122 Z" fill={C.woodLight} />
      <Rect x={214} y={120} width={100} height={76} rx={8} fill={C.wood} />
      <Rect x={214} y={120} width={100} height={12} fill={C.woodDark} />
      <Path d="M264 148 l6 12 13 2 -9.5 9 2 13 -11.5 -6 -11.5 6 2 -13 -9.5 -9 13 -2 Z" fill={C.yellow} />
    </>
  ),
  teeth: (
    <>
      <Rect width={320} height={230} fill={C.wallCool} />
      <Path d="M52 116 C70 44 128 40 160 56 C192 40 250 44 268 116 C250 206 70 206 52 116 Z" fill={C.lip} />
      <Path d="M70 116 C88 66 232 66 250 116 C232 182 88 182 70 116 Z" fill={C.mouth} />
      <Ellipse cx={160} cy={150} rx={44} ry={16} fill={C.pink} />
      {[90, 119, 148, 177, 206].map((x) => (
        <Tooth key={x} x={x - 1} y={x === 90 || x === 206 ? 80 : 74} />
      ))}
      {[104, 133, 162, 191].map((x) => (
        <Tooth key={x} x={x - 1} y={128} />
      ))}
    </>
  ),
  hands: (
    <>
      <Rect width={320} height={230} fill={C.wallCool} />
      <Path d="M20 190 H300 C296 222 270 230 240 230 H80 C50 230 24 222 20 190 Z" fill={C.white} />
      <Rect x={12} y={180} width={296} height={16} rx={8} fill={C.grey} />
      <Path d="M150 0 H170 V20 H150 Z" fill={C.greyDark} />
      <Rect x={154} y={20} width={12} height={162} rx={6} fill={C.blue} opacity={0.5} />
      <G transform="translate(96 114)">
        <Hand />
      </G>
      <G transform="translate(226 114) scale(-1 1)">
        <Hand />
      </G>
    </>
  ),
  clothes: (
    <>
      <Floor wall={C.wallMint} />
      <Rect x={170} y={18} width={140} height={178} rx={10} fill={C.wood} />
      <Rect x={180} y={28} width={120} height={104} rx={4} fill={C.woodDark} />
      <Rect x={180} y={138} width={120} height={50} rx={4} fill={C.woodDark} />
      <Rect x={184} y={46} width={112} height={6} rx={3} fill={C.grey} />
      <Path d="M170 18 L146 32 V206 L170 196 Z" fill={C.woodLight} />
    </>
  ),
  table: null,
  tableClear: null,
  dishes: (
    <>
      <Rect width={320} height={230} fill={C.wallCool} />
      <Rect y={150} width={320} height={80} fill={C.greyDark} />
      <Rect x={14} y={58} width={292} height={150} rx={26} fill={C.grey} />
      <Rect x={26} y={70} width={268} height={126} rx={20} fill={C.blue} opacity={0.75} />
      <Plate x={82} y={110} r={42} />
      <Plate x={162} y={106} r={36} />
      <Plate x={240} y={110} r={42} />
      {[
        [36, 172, 12],
        [58, 184, 9],
        [130, 178, 13],
        [154, 186, 8],
        [206, 180, 12],
        [276, 176, 13],
      ].map(([x, y, r]) => (
        <Circle key={x} cx={x} cy={y} r={r} fill={C.white} opacity={0.85} />
      ))}
      <Path d="M150 58 V26 C150 8 178 8 178 26 V34" stroke={C.greyDark} strokeWidth={12} fill="none" strokeLinecap="round" />
    </>
  ),
  bed: (
    <>
      <Floor wall={C.wallPink} y={150} />
      <Window x={186} y={20} />
      <Rect x={22} y={70} width={16} height={122} rx={8} fill={C.woodDark} />
      <Rect x={286} y={112} width={14} height={80} rx={7} fill={C.woodDark} />
      <Rect x={30} y={134} width={262} height={34} rx={8} fill={C.white} />
      <Rect x={30} y={162} width={262} height={16} rx={4} fill={C.wood} />
    </>
  ),
  shoes: (
    <>
      <Floor wall={C.wallMint} />
      <Rect x={62} y={100} width={196} height={8} rx={4} fill={C.woodDark} />
      <Rect x={62} y={152} width={196} height={8} rx={4} fill={C.woodDark} />
      <Rect x={58} y={40} width={10} height={126} rx={5} fill={C.wood} />
      <Rect x={252} y={40} width={10} height={126} rx={5} fill={C.wood} />
      <Rect x={58} y={40} width={204} height={10} rx={5} fill={C.wood} />
    </>
  ),
  school: (
    <>
      <Floor wall={C.wallCool} floor={C.woodLight} y={156} />
      <Path d="M206 66 C206 34 258 34 258 66" stroke={C.blueDark} strokeWidth={9} fill="none" />
      <Rect x={170} y={58} width={124} height={144} rx={34} fill={C.blue} />
      <Path d="M174 96 C174 62 290 62 290 96 L286 120 H178 Z" fill={C.blueDark} />
      <Rect x={188} y={138} width={88} height={50} rx={14} fill={C.yellow} />
      <Rect x={222} y={112} width={20} height={16} rx={5} fill={C.white} />
    </>
  ),
  pet: (
    <>
      <Floor wall={C.wallMint} floor={C.green} y={150} />
      <Ellipse cx={142} cy={200} rx={62} ry={12} fill={C.greenDark} opacity={0.5} />
      <Path d="M86 170 H198 L186 204 H98 Z" fill={C.red} />
      <Ellipse cx={142} cy={170} rx={56} ry={13} fill={C.lip} />
      <Ellipse cx={142} cy={171} rx={46} ry={9} fill={C.woodDark} />
    </>
  ),
  plants: (
    <>
      <Rect width={320} height={230} fill={C.wallCool} />
      <Rect x={16} y={12} width={288} height={150} rx={12} fill={C.white} />
      <Rect x={28} y={24} width={264} height={132} rx={6} fill={C.blue} opacity={0.4} />
      <Circle cx={262} cy={50} r={16} fill={C.yellow} />
      <Rect y={190} width={320} height={40} fill={C.woodLight} />
      <Pot x={66} />
      <Pot x={160} />
      <Pot x={254} />
    </>
  ),
  trash: (
    <>
      <Floor wall={C.wall} />
      <Rect x={226} y={62} width={36} height={12} rx={6} fill={C.greyDark} transform="rotate(-24 200 90)" />
      <Rect x={190} y={72} width={112} height={14} rx={7} fill={C.greyDark} transform="rotate(-24 200 90)" />
      <Path d="M196 98 H294 L284 206 H206 Z" fill={C.greenDark} />
      <Rect x={190} y={92} width={110} height={14} rx={7} fill={C.green} />
      {[222, 245, 268].map((x) => (
        <Rect key={x} x={x - 3} y={120} width={6} height={68} rx={3} fill={C.green} />
      ))}
    </>
  ),
  floor: (
    <>
      <Floor wall={C.wallMint} floor={C.floorCool} y={112} />
      <Window x={122} y={22} />
      {[60, 130, 190, 260].map((x) => (
        <Line key={x} x1={x} y1={112} x2={160 + (x - 160) * 2} y2={230} stroke={C.white} strokeWidth={3} opacity={0.7} />
      ))}
      <Line x1={0} y1={164} x2={320} y2={164} stroke={C.white} strokeWidth={3} opacity={0.7} />
    </>
  ),
  other: (
    <>
      <Rect width={320} height={230} fill={C.wall} />
      <Circle cx={160} cy={116} r={88} fill={C.yellow} opacity={0.45} />
      <Circle cx={160} cy={116} r={64} fill={C.yellow} opacity={0.55} />
    </>
  ),
};

/** Tisch von oben, mit Umrissen: Das Kind sieht, wohin was gehört. */
function Table() {
  const line = { fill: 'none', stroke: C.white, strokeWidth: 3, strokeDasharray: '7 6' } as const;
  return (
    <>
      <Rect width={320} height={230} fill={C.wallMint} />
      <Rect x={24} y={20} width={272} height={150} rx={26} fill={C.wood} />
      <Rect x={74} y={42} width={172} height={118} rx={12} fill={C.blue} />
      <Circle cx={160} cy={118} r={37} {...line} />
      <Rect x={92} y={90} width={16} height={56} rx={8} {...line} />
      <Rect x={212} y={90} width={16} height={56} rx={8} {...line} />
      <Circle cx={246} cy={68} r={20} {...line} />
    </>
  );
}

export function SceneBack({ kind, width }: { kind: SceneKind; width: number }) {
  return (
    <Svg width={width} height={(width * SCENE_BOX.h) / SCENE_BOX.w} viewBox={`0 0 ${SCENE_BOX.w} ${SCENE_BOX.h}`}>
      {kind === 'table' || kind === 'tableClear' ? <Table /> : BACK[kind]}
    </Svg>
  );
}

const ART: Record<Drawn, ReactNode> = {
  plate: <Plate x={50} y={50} r={47} />,
  fork: (
    <>
      <Rect x={45} y={40} width={10} height={58} rx={5} fill={C.greyDark} />
      <Path d="M32 4 V30 C32 46 68 46 68 30 V4" stroke={C.greyDark} strokeWidth={8} strokeLinecap="round" fill="none" />
      <Line x1={50} y1={4} x2={50} y2={42} stroke={C.greyDark} strokeWidth={8} strokeLinecap="round" />
    </>
  ),
  knife: (
    <>
      <Path d="M42 56 V10 C42 2 62 6 62 30 V56 Z" fill={C.grey} stroke={C.greyDark} strokeWidth={3} />
      <Rect x={42} y={54} width={14} height={44} rx={7} fill={C.greyDark} />
    </>
  ),
  glass: (
    <>
      <Circle cx={50} cy={50} r={46} fill={C.white} stroke={C.greyDark} strokeWidth={5} />
      <Circle cx={50} cy={50} r={33} fill={C.yellow} />
    </>
  ),
  pillow: <Path d="M8 34 C4 22 18 20 28 24 H72 C82 20 96 22 92 34 V66 C96 78 82 80 72 76 H28 C18 80 4 78 8 66 Z" fill={C.yellow} stroke={C.woodLight} strokeWidth={3} />,
  blanket: (
    <>
      <Rect x={1} y={34} width={98} height={32} rx={8} fill={C.purple} />
      <Rect x={1} y={34} width={18} height={32} rx={7} fill={C.white} opacity={0.75} />
      {[34, 56, 78].map((x) => (
        <Circle key={x} cx={x} cy={x === 56 ? 57 : 45} r={4.5} fill={C.yellow} />
      ))}
    </>
  ),
  dirt: <Path d="M20 48 C12 26 38 12 52 24 C70 10 92 30 82 48 C98 66 74 90 56 78 C38 94 8 74 20 48 Z" fill={C.dirt} opacity={0.75} />,
};
export const isDrawn = (art: string): art is Drawn => art in ART;

export function DrawnArt({ art, size }: { art: Drawn; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {ART[art]}
    </Svg>
  );
}
