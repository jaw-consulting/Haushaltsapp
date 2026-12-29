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
  | 'todo'
  | 'sun'
  | 'moon'
  | 'edit'
  | 'info'
  | 'help'
  | 'close'
  | 'heart'
  | 'ruler'
  | 'minus'
  | 'cube'
  | 'rotate'
  | 'copy'
  | 'undo'
  | 'shield'
  | 'catKitchen'
  | 'catCleaning'
  | 'catTidying'
  | 'catLaundry'
  | 'catHeating'
  | 'catGarden'
  | 'catPets'
  | 'catChildren'
  | 'catCar'
  | 'catFamily'
  | 'catOther'
  | 'settings'
  | 'back'
  | 'mic';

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
  // Nur das «i»; den Kreis zeichnet, wer es braucht
  info: (p) => <Path d="M12 11v6M12 7h.01" {...p} />,
  help: (p) => (
    <>
      <Circle cx={12} cy={12} r={9} {...p} />
      <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" {...p} />
    </>
  ),
  settings: (p) => (
    <>
      <Circle cx={12} cy={12} r={3} {...p} />
      <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" {...p} />
    </>
  ),
  mic: (p) => (
    <>
      <Rect x={9} y={3} width={6} height={11} rx={3} {...p} />
      <Path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" {...p} />
    </>
  ),
  back: (p) => <Path d="M15 5l-7 7 7 7" {...p} />,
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
  // Notizblock mit Haken: private To-do-Liste (spec 26)
  todo: (p) => <Path d="M6 5h12a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 6 5zM9 3v4M15 3v4M8.5 14l2.5 2.5 4.5-5" {...p} />,
  send: (p) => <Path d="M4 12h15M13 6l6 6-6 6" {...p} />,
  close: (p) => <Path d="M6 6l12 12M18 6 6 18" {...p} />,
  heart: (p) => <Path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" {...p} />,
  // Bauplaner (spec 23)
  minus: (p) => <Path d="M5 12h14" {...p} />,
  ruler: (p) => <Path d="M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2.5 2.5M13 6l2 2" {...p} />,
  cube: (p) => <Path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" {...p} />,
  rotate: (p) => <Path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 3v4.5H15" {...p} />,
  copy: (p) => <Path d="M9 9h11v11H9zM15 9V4H4v11h5" {...p} />,
  undo: (p) => <Path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" {...p} />,
  shield: (p) => <Path d="M12 3 20 6v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6zM9 12l2.2 2.2L15.5 10" {...p} />,
  // Bereiche (spec 20, D8): gleiche Strich-Sprache wie die Navigation
  catKitchen: (p) => <Path d="M4 11h16v1.5A7.5 7.5 0 0 1 12.5 20h-1A7.5 7.5 0 0 1 4 12.5zM9 4v3.5M12 3v4.5M15 4v3.5" {...p} />,
  catCleaning: (p) => <Path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z" {...p} />,
  catTidying: (p) => (
    <>
      <Rect x={4} y={9} width={16} height={11} rx={2} {...p} />
      <Path d="M8 9V6.5A1.5 1.5 0 0 1 9.5 5h5A1.5 1.5 0 0 1 16 6.5V9M10 13h4" {...p} />
    </>
  ),
  catLaundry: (p) => <Path d="M9 4 4 6.5l1.5 4L8 9.5V20h8V9.5l2.5 1 1.5-4L15 4a3 3 0 0 1-6 0z" {...p} />,
  catHeating: (p) => <Path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 3 0-3 0-5.5 1-8.5z" {...p} />,
  catGarden: (p) => <Path d="M12 21v-8M12 13c0-4 3-7 8-7 0 5-3 7-8 7zM12 15c0-3-2.5-5.5-7-5.5 0 4 2.5 5.5 7 5.5z" {...p} />,
  catPets: (p) => (
    <>
      <Circle cx={6} cy={10} r={1.8} {...p} />
      <Circle cx={10} cy={5.5} r={1.8} {...p} />
      <Circle cx={14} cy={5.5} r={1.8} {...p} />
      <Circle cx={18} cy={10} r={1.8} {...p} />
      <Path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 2.5-4 2.5S8 19 8 17z" {...p} />
    </>
  ),
  catChildren: (p) => (
    <>
      <Circle cx={12} cy={7} r={3} {...p} />
      <Path d="M6 21v-1a6 6 0 0 1 12 0v1M9 14.5l3 2 3-2" {...p} />
    </>
  ),
  catCar: (p) => (
    <>
      <Path d="M4 16v-4l2-5h12l2 5v4zM4 16v2.5M20 16v2.5M4 12h16" {...p} />
      <Circle cx={7.5} cy={14} r={0.6} {...p} />
      <Circle cx={16.5} cy={14} r={0.6} {...p} />
    </>
  ),
  catFamily: (p) => <Path d="M4 10h16v4H4zM5.5 14v6h13v-6M12 10v10M12 10c-1.5-3-5-4-5-1.5S10 10 12 10zm0 0c1.5-3 5-4 5-1.5S14 10 12 10z" {...p} />,
  catOther: (p) => <Path d="M12 3.5 13.8 9l5.7.2-4.5 3.5 1.6 5.5L12 15l-4.6 3.2L9 12.7 4.5 9.2 10.2 9z" {...p} />,
};
