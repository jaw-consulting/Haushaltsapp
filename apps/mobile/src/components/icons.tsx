import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'today'
  | 'home'
  | 'cart'
  | 'more'
  | 'plus'
  | 'check'
  | 'chevron'
  | 'chevronDown'
  | 'users'
  | 'chart'
  | 'bell'
  | 'plane'
  | 'hammer'
  | 'piggy'
  | 'star'
  | 'download'
  | 'chat'
  | 'logout'
  | 'trash'
  | 'grid'
  | 'list'
  | 'send'
  | 'sun'
  | 'moon'
  | 'edit'
  | 'help';

/** Schlichte Strich-Icons (24er Raster), überall gleich auf iOS, Android und Web. */
export function Icon({ name, size = 24, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {SHAPES[name](p)}
    </Svg>
  );
}

type P = { stroke: string; strokeWidth: number; fill: string; strokeLinecap: 'round'; strokeLinejoin: 'round' };

const SHAPES: Record<IconName, (p: P) => React.ReactNode> = {
  sun: (p) => (
    <>
      <Circle cx={12} cy={12} r={4} {...p} />
      <Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" {...p} />
    </>
  ),
  edit: (p) => <Path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" {...p} />,
  help: (p) => (
    <>
      <Circle cx={12} cy={12} r={9} {...p} />
      <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" {...p} />
    </>
  ),
  moon: (p) => <Path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" {...p} />,
  today: (p) => (
    <>
      <Circle cx={12} cy={12} r={4} {...p} />
      <Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" {...p} />
    </>
  ),
  home: (p) => <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...p} />,
  cart: (p) => (
    <>
      <Path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2" {...p} />
      <Circle cx={9.5} cy={20} r={1.2} {...p} />
      <Circle cx={17} cy={20} r={1.2} {...p} />
    </>
  ),
  more: (p) => (
    <>
      <Rect x={3.5} y={3.5} width={7} height={7} rx={2} {...p} />
      <Rect x={13.5} y={3.5} width={7} height={7} rx={2} {...p} />
      <Rect x={3.5} y={13.5} width={7} height={7} rx={2} {...p} />
      <Rect x={13.5} y={13.5} width={7} height={7} rx={2} {...p} />
    </>
  ),
  grid: (p) => SHAPES.more(p),
  plus: (p) => <Path d="M12 5v14M5 12h14" {...p} />,
  check: (p) => <Path d="m5 12.5 4.5 4.5L19 7.5" {...p} />,
  chevron: (p) => <Path d="m9 5 7 7-7 7" {...p} />,
  chevronDown: (p) => <Path d="m5 9 7 7 7-7" {...p} />,
  users: (p) => (
    <>
      <Circle cx={9} cy={8} r={3.5} {...p} />
      <Path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.7.7 2.8 2.5 3 5.2" {...p} />
    </>
  ),
  chart: (p) => <Path d="M4 20V10M10 20V4M16 20v-7M21 20H3" {...p} />,
  bell: (p) => <Path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" {...p} />,
  plane: (p) => <Path d="M2.5 13.5 21 4l-4.5 16-4.2-6.3zM12.3 13.7 21 4" {...p} />,
  hammer: (p) => <Path d="m14 6 4 4M15.5 4.5l4 4-2.5 2.5-4-4zM13 7l-9.5 9.5a1.8 1.8 0 0 0 2.5 2.5L15.5 9.5" {...p} />,
  piggy: (p) => (
    <>
      <Path d="M19 11c0-3.3-3.1-6-7-6s-7 2.7-7 6c0 1.9 1 3.6 2.6 4.7V19h3v-2h3v2h3v-3.3c.8-.6 1.5-1.3 1.9-2.2H21v-3h-1.6z" {...p} />
      <Circle cx={15.5} cy={10} r={0.6} {...p} />
    </>
  ),
  star: (p) => <Path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" {...p} />,
  download: (p) => <Path d="M12 4v11M7 10.5l5 5 5-5M4 20h16" {...p} />,
  chat: (p) => <Path d="M4 5h16v11H9l-5 4z" {...p} />,
  logout: (p) => <Path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" {...p} />,
  trash: (p) => <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" {...p} />,
  list: (p) => <Path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" {...p} />,
  send: (p) => <Path d="M4 12h15M13 6l6 6-6 6" {...p} />,
};
