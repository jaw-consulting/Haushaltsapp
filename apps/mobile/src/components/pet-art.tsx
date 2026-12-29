import type { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { PetColors, PetInk as Ink } from '@/constants/pet-colors';
import { GROWN, stageOf, type PetKind, type StageKey, type WearKey } from '@/lib/pets';

/** Auftrag 25 (spec 22): alle Tiere selbst gezeichnet, gleicher Körperbau, damit jedes Kleidungsstück jedem Tier passt. */
export type Face = 'idle' | 'blink' | 'happy' | 'eat' | 'sleep';

export const PET_BOX = { w: 200, h: 220 };
/** Wo der Stern in der ausgestreckten Pfote liegt; über dem Ei schwebt er. */
export const PET_HAND: Record<StageKey, { x: number; y: number }> = {
  egg: { x: 100, y: 34 },
  baby: { x: 170, y: 126 },
  child: { x: 178, y: 100 },
  big: { x: 182, y: 92 },
};

/** T10: Gleiche Zeichnung, andere Proportionen. Babys haben viel Kopf und wenig Körper, Grosse umgekehrt. */
const about = (x: number, y: number, sx: number, sy = sx, dy = 0) => `translate(${x} ${y + dy}) scale(${sx} ${sy}) translate(${-x} ${-y})`;
const BODY: Record<StageKey, string> = { egg: '', baby: about(100, 212, 0.74), child: about(100, 212, 1), big: about(100, 212, 1.12, 1.15) };
const HEAD: Record<StageKey, string> = { egg: '', baby: about(100, 94, 1.02, 1.02, 22), child: about(100, 94, 1), big: about(100, 138, 0.88) };
const VIEW = `0 0 ${PET_BOX.w} ${PET_BOX.h}`;

/** Schwanz als eigene Ebene, damit er wedeln kann. Drehpunkt: PET_TAIL_ORIGIN. */
export const PET_TAIL_ORIGIN = '62% 86%';

export function hasTail(kind: PetKind): boolean {
  return kind !== 'frog';
}

export function PetTail({ kind, size, earned = GROWN }: { kind: PetKind; size: number; earned?: number }) {
  const c = PetColors[kind];
  const art: Record<PetKind, ReactNode> = {
    fox: (
      <>
        <Path d="M122 190 C160 200 188 170 176 128 C172 114 160 116 158 130 C156 152 142 168 122 172 Z" fill={c.fur} />
        <Path d="M179 142 C178 126 172 114 164 118 C159 121 158 128 157 136 L165 132 L169 142 Z" fill={c.belly} />
      </>
    ),
    cat: <Path d="M126 188 C166 194 176 166 164 146 C156 132 168 124 172 126" stroke={c.fur} strokeWidth={13} strokeLinecap="round" fill="none" />,
    dog: <Path d="M128 182 C150 180 160 164 160 146" stroke={c.fur} strokeWidth={15} strokeLinecap="round" fill="none" />,
    bear: <Circle cx={138} cy={180} r={11} fill={c.shade} />,
    panda: <Circle cx={138} cy={180} r={10} fill={c.shade} />,
    rabbit: <Circle cx={139} cy={180} r={13} fill={c.belly} stroke={Ink.outline} strokeWidth={1.5} />,
    frog: null,
    lion: (
      <>
        <Path d="M128 186 C160 190 170 168 166 146" stroke={c.fur} strokeWidth={9} strokeLinecap="round" fill="none" />
        <Ellipse cx={166} cy={140} rx={11} ry={14} fill={c.shade} />
      </>
    ),
    unicorn: (
      <>
        <Path d="M126 184 C160 190 176 164 168 134" stroke={Ink.mane[0]} strokeWidth={10} strokeLinecap="round" fill="none" />
        <Path d="M126 190 C166 198 186 168 178 142" stroke={Ink.mane[1]} strokeWidth={9} strokeLinecap="round" fill="none" />
        <Path d="M126 180 C152 180 162 160 158 142" stroke={Ink.mane[2]} strokeWidth={8} strokeLinecap="round" fill="none" />
      </>
    ),
  };
  return (
    <Svg width={size} height={(size * PET_BOX.h) / PET_BOX.w} viewBox={VIEW}>
      <G transform={BODY[stageOf(earned)]}>{art[kind]}</G>
    </Svg>
  );
}

function Ears({ kind }: { kind: PetKind }) {
  const c = PetColors[kind];
  switch (kind) {
    case 'fox':
      return (
        <>
          <Path d="M52 74 L50 28 Q51 22 57 26 L92 52 Z M148 74 L150 28 Q149 22 143 26 L108 52 Z" fill={c.fur} />
          <Path d="M53 48 L50 28 Q51 22 57 26 L70 36 Z M147 48 L150 28 Q149 22 143 26 L130 36 Z" fill={c.ear} />
        </>
      );
    case 'cat':
      return (
        <>
          <Path d="M52 76 L54 34 Q55 28 61 32 L92 54 Z M148 76 L146 34 Q145 28 139 32 L108 54 Z" fill={c.fur} />
          <Path d="M61 60 L62 44 L76 54 Z M139 60 L138 44 L124 54 Z" fill={c.ear} />
        </>
      );
    case 'bear':
    case 'panda':
    case 'lion':
      return (
        <>
          <Circle cx={62} cy={56} r={18} fill={kind === 'bear' ? c.fur : kind === 'lion' ? c.fur : c.shade} />
          <Circle cx={138} cy={56} r={18} fill={kind === 'bear' ? c.fur : kind === 'lion' ? c.fur : c.shade} />
          {kind !== 'panda' ? (
            <>
              <Circle cx={62} cy={57} r={9} fill={c.ear} />
              <Circle cx={138} cy={57} r={9} fill={c.ear} />
            </>
          ) : null}
        </>
      );
    case 'rabbit':
      return (
        <>
          <G rotation={-10} origin="76,60">
            <Ellipse cx={74} cy={34} rx={13} ry={34} fill={c.fur} />
            <Ellipse cx={74} cy={36} rx={6.5} ry={25} fill={c.ear} />
          </G>
          <G rotation={10} origin="124,60">
            <Ellipse cx={126} cy={34} rx={13} ry={34} fill={c.fur} />
            <Ellipse cx={126} cy={36} rx={6.5} ry={25} fill={c.ear} />
          </G>
        </>
      );
    case 'unicorn':
      return (
        <>
          <Path d="M60 66 L58 34 Q60 28 66 33 L84 52 Z M140 66 L142 34 Q140 28 134 33 L116 52 Z" fill={c.fur} stroke={c.shade} strokeWidth={2} />
          <Path d="M66 52 L65 42 L74 51 Z M134 52 L135 42 L126 51 Z" fill={c.ear} />
        </>
      );
    default:
      return null;
  }
}

/** Was vor dem Kopf liegt: Schlappohren, Stirnmuster, Schnauze. */
function HeadDetails({ kind }: { kind: PetKind }) {
  const c = PetColors[kind];
  switch (kind) {
    case 'fox':
      return <Path d="M49 98 Q62 92 78 104 Q90 113 100 113 Q110 113 122 104 Q138 92 151 98 Q146 138 100 138 Q54 138 49 98 Z" fill={c.belly} />;
    case 'cat':
      return (
        <>
          <Path d="M100 48 L100 62 M86 50 L89 62 M114 50 L111 62" stroke={c.shade} strokeWidth={5} strokeLinecap="round" />
          <Ellipse cx={100} cy={116} rx={24} ry={17} fill={c.belly} />
          <Path d="M58 108 L34 104 M58 115 L35 118 M142 108 L166 104 M142 115 L165 118" stroke={c.shade} strokeWidth={2.5} strokeLinecap="round" />
        </>
      );
    case 'dog':
      return (
        <>
          <Ellipse cx={122} cy={88} rx={19} ry={22} fill={c.shade} opacity={0.55} />
          <Ellipse cx={100} cy={116} rx={27} ry={19} fill={c.belly} />
          <Path d="M58 56 C36 54 32 84 40 110 C44 122 58 118 60 104 C62 88 66 74 70 62 Z" fill={c.shade} />
          <Path d="M142 56 C164 54 168 84 160 110 C156 122 142 118 140 104 C138 88 134 74 130 62 Z" fill={c.shade} />
        </>
      );
    case 'bear':
      return <Ellipse cx={100} cy={114} rx={25} ry={19} fill={c.belly} />;
    case 'panda':
      return (
        <>
          <G rotation={25} origin="78,94">
            <Ellipse cx={78} cy={94} rx={14} ry={18} fill={c.shade} />
          </G>
          <G rotation={-25} origin="122,94">
            <Ellipse cx={122} cy={94} rx={14} ry={18} fill={c.shade} />
          </G>
        </>
      );
    case 'rabbit':
      return <Ellipse cx={100} cy={116} rx={22} ry={15} fill={c.belly} />;
    case 'lion':
      return <Ellipse cx={100} cy={115} rx={25} ry={18} fill={c.belly} />;
    case 'unicorn':
      return (
        <>
          <Ellipse cx={100} cy={118} rx={29} ry={19} fill={c.ear} opacity={0.45} />
          <Path d="M100 50 C84 44 70 52 66 68 C80 70 94 66 100 50 Z" fill={Ink.mane[0]} />
          <Path d="M100 50 C112 42 128 48 134 62 C120 68 106 66 100 50 Z" fill={Ink.mane[1]} />
          <Path d="M92 56 L100 12 L108 56 Q100 62 92 56 Z" fill={Ink.horn} />
          <Path d="M94.5 44 L106 38 M96.5 33 L104 28" stroke={Ink.goldDark} strokeWidth={2.5} strokeLinecap="round" />
        </>
      );
    default:
      return null;
  }
}

function Eyes({ kind, face, hidden }: { kind: PetKind; face: Face; hidden: boolean }) {
  if (hidden) return null;
  const y = kind === 'frog' ? 58 : 94;
  const [l, r] = kind === 'frog' ? [70, 130] : [79, 121];
  const ink = kind === 'panda' ? Ink.shine : Ink.line;
  if (face === 'blink' || face === 'sleep')
    return <Path d={`M${l - 8} ${y} Q${l} ${y + 7} ${l + 8} ${y} M${r - 8} ${y} Q${r} ${y + 7} ${r + 8} ${y}`} stroke={ink} strokeWidth={4} strokeLinecap="round" fill="none" />;
  if (face === 'happy' || face === 'eat')
    return <Path d={`M${l - 9} ${y + 4} Q${l} ${y - 9} ${l + 9} ${y + 4} M${r - 9} ${y + 4} Q${r} ${y - 9} ${r + 9} ${y + 4}`} stroke={ink} strokeWidth={4.5} strokeLinecap="round" fill="none" />;
  return (
    <>
      {[l, r].map((x) => (
        <G key={x}>
          {kind === 'panda' ? <Circle cx={x} cy={y} r={9.5} fill={Ink.shine} /> : null}
          <Circle cx={x} cy={y} r={kind === 'panda' ? 7.5 : 9} fill={Ink.line} />
          <Circle cx={x + 3} cy={y - 3.5} r={3.2} fill={Ink.shine} />
          <Circle cx={x - 3} cy={y + 3} r={1.6} fill={Ink.shine} />
        </G>
      ))}
    </>
  );
}

function Mouth({ kind, face }: { kind: PetKind; face: Face }) {
  const c = PetColors[kind];
  if (kind === 'frog') {
    if (face === 'eat' || face === 'happy') return <Path d="M66 98 Q100 140 134 98 Q100 108 66 98 Z" fill={Ink.mouth} />;
    return <Path d="M64 100 Q100 124 136 100" stroke={Ink.line} strokeWidth={4} strokeLinecap="round" fill="none" />;
  }
  const nose = <Path d="M91 105 Q100 101 109 105 Q108 113 100 115 Q92 113 91 105 Z" fill={c.nose} />;
  if (face === 'eat' || face === 'happy')
    return (
      <>
        <Path d="M86 117 Q100 121 114 117 Q113 135 100 135 Q87 135 86 117 Z" fill={Ink.mouth} />
        <Path d="M91 128 Q100 122 109 128 Q106 134 100 134 Q94 134 91 128 Z" fill={Ink.tongue} />
        {nose}
      </>
    );
  return (
    <>
      <Path d="M100 114 L100 119 M88 119 Q94 126 100 119 Q106 126 112 119" stroke={Ink.line} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {nose}
    </>
  );
}

function WearItem({ item, kind }: { item: WearKey; kind: PetKind }) {
  const frog = kind === 'frog';
  switch (item) {
    case 'scarf':
      return (
        <>
          <Path d="M62 134 Q100 156 138 134 L140 146 Q100 170 60 146 Z" fill={Ink.red} />
          <Path d="M116 150 L130 184 Q122 190 112 186 L106 154 Z" fill={Ink.redDark} />
          <Path d="M76 142 L74 153 M94 147 L93 158 M112 147 L113 157 M128 141 L131 150" stroke={Ink.shine} strokeWidth={3} strokeLinecap="round" opacity={0.75} />
        </>
      );
    case 'party':
      return (
        <G rotation={frog ? 0 : 14} origin="116,56">
          <Path d={frog ? 'M80 58 L100 8 L120 58 Q100 66 80 58 Z' : 'M98 54 L120 4 L138 56 Q118 64 98 54 Z'} fill={Ink.mint} />
          <Circle cx={frog ? 100 : 120} cy={8} r={8} fill={Ink.gold} />
          <Circle cx={frog ? 98 : 116} cy={34} r={4} fill={Ink.shine} />
          <Circle cx={frog ? 108 : 126} cy={46} r={4} fill={Ink.gold} />
          <Circle cx={frog ? 92 : 110} cy={50} r={4} fill={Ink.red} />
        </G>
      );
    case 'glasses': {
      const y = frog ? 48 : 82;
      const [l, r] = frog ? [54, 114] : [62, 106];
      return (
        <>
          <Rect x={l} y={y} width={32} height={24} rx={10} fill={Ink.dark} />
          <Rect x={r} y={y} width={32} height={24} rx={10} fill={Ink.dark} />
          <Path d={`M${l + 32} ${y + 9} Q${(l + r + 32) / 2} ${y + 3} ${r} ${y + 9}`} stroke={Ink.dark} strokeWidth={5} fill="none" />
          <Path d={`M${l + 8} ${y + 13} L${l + 16} ${y + 5} M${r + 8} ${y + 13} L${r + 16} ${y + 5}`} stroke={Ink.glare} strokeWidth={4} strokeLinecap="round" />
        </>
      );
    }
    case 'cape':
      return (
        <>
          <Path d="M66 136 Q100 154 134 136 L136 144 Q100 163 64 144 Z" fill={Ink.redDark} />
          <Circle cx={100} cy={151} r={9} fill={Ink.gold} />
          <Path d="M100 145 L101.8 149 L106 149.4 L102.8 152.2 L103.8 156.4 L100 154.2 L96.2 156.4 L97.2 152.2 L94 149.4 L98.2 149 Z" fill={Ink.shine} />
        </>
      );
    case 'wizard':
      return (
        <G translateY={frog ? 2 : 0}>
          <Path d="M66 54 L104 2 Q112 -2 116 6 L134 54 Z" fill={Ink.purple} />
          <Ellipse cx={100} cy={55} rx={50} ry={9} fill={Ink.purpleDark} />
          <Path d="M96 24 L98 29 L103 29.5 L99.2 33 L100.4 38 L96 35.3 L91.6 38 L92.8 33 L89 29.5 L94 29 Z" fill={Ink.gold} />
          <Circle cx={114} cy={40} r={3.5} fill={Ink.gold} />
          <Circle cx={84} cy={45} r={2.5} fill={Ink.gold} />
        </G>
      );
    case 'crown':
      return (
        <>
          <Path d="M70 58 L64 22 L83 38 L100 12 L117 38 L136 22 L130 58 Q100 66 70 58 Z" fill={Ink.gold} stroke={Ink.goldDark} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={100} cy={47} r={5.5} fill={Ink.red} />
          <Circle cx={82} cy={49} r={4} fill={Ink.blue} />
          <Circle cx={118} cy={49} r={4} fill={Ink.mint} />
        </>
      );
  }
}

const EGG = 'M100 46 C142 46 164 108 164 146 C164 186 136 209 100 209 C64 209 36 186 36 146 C36 108 58 46 100 46 Z';
const CRACK = 'M37 134 L54 122 L66 138 L82 120 L98 138 L114 120 L131 138 L146 122 L163 134';
/** Fellfarbe als Muster auf cremefarbener Schale: Man ahnt schon, wer drin ist. */
function shellPaint(kind: PetKind) {
  const c = PetColors[kind];
  return { base: Ink.shell, spot: kind === 'panda' ? c.shade : kind === 'unicorn' ? Ink.mane[1] : c.fur, edge: Ink.shellEdge };
}

function ShellSpots({ color }: { color: string }) {
  return (
    <>
      <Ellipse cx={74} cy={86} rx={11} ry={13} fill={color} />
      <Ellipse cx={128} cy={98} rx={14} ry={12} fill={color} />
      <Circle cx={104} cy={66} r={7} fill={color} />
      <Ellipse cx={58} cy={166} rx={11} ry={13} fill={color} />
      <Ellipse cx={138} cy={172} rx={13} ry={11} fill={color} />
      <Circle cx={98} cy={190} r={8} fill={color} />
    </>
  );
}

/** Stufe 1: das Ei. Mit jedem Stern reisst es weiter, beim zweiten gucken schon die Augen heraus. */
function EggArt({ kind, face, size, cracks }: { kind: PetKind; face: Face; size: number; cracks: number }) {
  const p = shellPaint(kind);
  const c = PetColors[kind];
  const y = 134;
  const shut = face === 'blink' || face === 'sleep';
  const eye = kind === 'panda' ? Ink.shine : Ink.line;
  return (
    <Svg width={size} height={(size * PET_BOX.h) / PET_BOX.w} viewBox={VIEW}>
      <Path d={EGG} fill={p.base} stroke={p.edge} strokeWidth={3} />
      <ShellSpots color={p.spot} />
      <Path d="M66 78 Q74 62 86 57" stroke={Ink.shine} strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.9} />
      {cracks >= 2 ? (
        <>
          <Path d="M58 132 L70 114 L84 122 L100 110 L116 122 L130 114 L142 132 L130 150 L114 144 L100 156 L86 144 L70 150 Z" fill={kind === 'panda' ? c.shade : c.fur} stroke={p.edge} strokeWidth={3} strokeLinejoin="round" />
          {shut || face === 'happy' || face === 'eat' ? (
            <Path
              d={[82, 118].map((x) => (shut ? `M${x - 8} ${y - 2} Q${x} ${y + 5} ${x + 8} ${y - 2}` : `M${x - 8} ${y + 3} Q${x} ${y - 9} ${x + 8} ${y + 3}`)).join(' ')}
              stroke={eye}
              strokeWidth={4}
              strokeLinecap="round"
              fill="none"
            />
          ) : (
            [82, 118].map((x) => (
              <G key={x}>
                {kind === 'panda' ? <Circle cx={x} cy={y} r={9} fill={Ink.shine} /> : null}
                <Circle cx={x} cy={y} r={kind === 'panda' ? 7 : 8} fill={Ink.line} />
                <Circle cx={x + 2.5} cy={y - 3} r={2.8} fill={Ink.shine} />
              </G>
            ))
          )}
        </>
      ) : cracks >= 1 ? (
        <Path d="M82 120 L98 138 L114 120 L131 138 L146 122 L163 134" stroke={p.edge} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      ) : null}
    </Svg>
  );
}

/** Beim Schlüpfen fliegen die beiden Hälften auseinander. */
export function EggHalf({ kind, size, half }: { kind: PetKind; size: number; half: 'top' | 'bottom' }) {
  const p = shellPaint(kind);
  const zig = CRACK.slice(1);
  const d = half === 'top' ? `M${zig} C158 88 134 46 100 46 C66 46 42 88 37 134 Z` : `M${zig} C166 156 158 209 100 209 C42 209 34 156 37 134 Z`;
  return (
    <Svg width={size} height={(size * PET_BOX.h) / PET_BOX.w} viewBox={VIEW}>
      <Path d={d} fill={p.base} stroke={p.edge} strokeWidth={3} strokeLinejoin="round" />
      {half === 'top' ? (
        <>
          <Ellipse cx={74} cy={86} rx={11} ry={13} fill={p.spot} />
          <Ellipse cx={128} cy={98} rx={14} ry={12} fill={p.spot} />
        </>
      ) : (
        <>
          <Ellipse cx={58} cy={166} rx={11} ry={13} fill={p.spot} />
          <Ellipse cx={138} cy={172} rx={13} ry={11} fill={p.spot} />
        </>
      )}
    </Svg>
  );
}

/** Das Baby trägt noch ein Stück Schale als Hut. */
function ShellHat({ kind }: { kind: PetKind }) {
  const p = shellPaint(kind);
  return (
    <>
      <Path d="M60 66 C64 42 82 30 100 30 C118 30 136 42 140 66 L128 58 L117 70 L106 58 L94 70 L83 58 L72 70 Z" fill={p.base} stroke={p.edge} strokeWidth={2.5} strokeLinejoin="round" />
      <Circle cx={88} cy={46} r={5.5} fill={p.spot} />
      <Circle cx={112} cy={42} r={4} fill={p.spot} />
      <Circle cx={121} cy={54} r={4.5} fill={p.spot} />
    </>
  );
}

/** Körper, Kopf und Kleider. Der Schwanz liegt als eigene Ebene dahinter. */
export function PetBody({ kind, face, wear, size, reach = false, earned = GROWN }: { kind: PetKind; face: Face; wear: WearKey | null; size: number; reach?: boolean; earned?: number }) {
  const c = PetColors[kind];
  const limbs = kind === 'panda' ? c.shade : c.fur;
  const pale = kind === 'panda' || kind === 'unicorn' || kind === 'rabbit';
  const edge = pale ? { stroke: Ink.outline, strokeWidth: 1.5 } : {};
  const stage = stageOf(earned);
  if (stage === 'egg') return <EggArt kind={kind} face={face} size={size} cracks={earned} />;
  const shell = stage === 'baby' && wear !== 'party' && wear !== 'wizard' && wear !== 'crown';
  return (
    <Svg width={size} height={(size * PET_BOX.h) / PET_BOX.w} viewBox={VIEW}>
      <G transform={BODY[stage]}>
      {wear === 'cape' ? <Path d="M70 138 C48 160 40 190 36 208 Q100 222 164 208 C160 190 152 160 130 138 Z" fill={Ink.red} /> : null}
      {/* Füsse, Körper, Bauch, Arme */}
      <Ellipse cx={76} cy={206} rx={19} ry={11} fill={limbs} {...edge} />
      <Ellipse cx={124} cy={206} rx={19} ry={11} fill={limbs} {...edge} />
      <Path d="M100 128 C134 128 144 164 140 188 C137 206 122 209 100 209 C78 209 63 206 60 188 C56 164 66 128 100 128 Z" fill={c.fur} {...edge} />
      <Ellipse cx={100} cy={180} rx={25} ry={25} fill={c.belly} />
      <G rotation={18} origin="66,158">
        <Ellipse cx={66} cy={166} rx={11} ry={20} fill={limbs} {...edge} />
      </G>
      {reach ? (
        <>
          {pale ? <Path d="M130 156 Q150 152 170 126" stroke={Ink.outline} strokeWidth={24} strokeLinecap="round" fill="none" /> : null}
          <Path d="M130 156 Q150 152 170 126" stroke={limbs} strokeWidth={21} strokeLinecap="round" fill="none" />
        </>
      ) : (
        <G rotation={-18} origin="134,158">
          <Ellipse cx={134} cy={166} rx={11} ry={20} fill={limbs} {...edge} />
        </G>
      )}
      </G>
      <G transform={HEAD[stage]}>
      {/* Kopf */}
      {kind === 'lion' ? (
        <>
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <Circle key={i} cx={100 + Math.cos(a) * 52} cy={92 + Math.sin(a) * 47} r={18} fill={c.shade} />;
          })}
          <Ellipse cx={100} cy={92} rx={56} ry={50} fill={c.shade} />
        </>
      ) : null}
      {kind === 'unicorn' ? (
        <>
          <Path d="M56 62 C36 78 38 112 48 134 C60 138 64 122 58 106 Z" fill={Ink.mane[1]} />
          <Path d="M144 62 C164 78 162 112 152 134 C140 138 136 122 142 106 Z" fill={Ink.mane[2]} />
        </>
      ) : null}
      {kind !== 'dog' && kind !== 'frog' ? <Ears kind={kind} /> : null}
      {kind === 'frog' ? (
        <>
          <Circle cx={70} cy={58} r={20} fill={c.fur} />
          <Circle cx={130} cy={58} r={20} fill={c.fur} />
          <Circle cx={70} cy={58} r={14} fill={Ink.shine} />
          <Circle cx={130} cy={58} r={14} fill={Ink.shine} />
        </>
      ) : null}
      <Ellipse cx={100} cy={kind === 'frog' ? 98 : 94} rx={kind === 'lion' ? 46 : 52} ry={kind === 'frog' ? 40 : kind === 'lion' ? 42 : 46} fill={c.fur} {...edge} />
      {/* Das Horn des Einhorns schaut durch die Schale */}
      {shell && kind === 'unicorn' ? <ShellHat kind={kind} /> : null}
      <HeadDetails kind={kind} />
      {shell && kind !== 'unicorn' ? <ShellHat kind={kind} /> : null}
      <Circle cx={63} cy={110} r={8} fill={Ink.blush} opacity={kind === 'fox' ? 0.45 : 0.38} />
      <Circle cx={137} cy={110} r={8} fill={Ink.blush} opacity={kind === 'fox' ? 0.45 : 0.38} />
      <Eyes kind={kind} face={face} hidden={wear === 'glasses'} />
      <Mouth kind={kind} face={face} />
      {wear ? <WearItem item={wear} kind={kind} /> : null}
      </G>
    </Svg>
  );
}
