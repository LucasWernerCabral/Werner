import { memo } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

/** Ícones de traço 24×24 (estilo minimalista; alguns traçados adaptados do Lucide, licença ISC). */
const ICONS = {
  home: <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  compass: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z" />
    </>
  ),
  suitcase: (
    <>
      <Rect x={3} y={7} width={18} height={13} rx={2.5} />
      <Path d="M8.5 7V5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2M3 13h18" />
    </>
  ),
  heart: <Path d="M12 20.5s-7.6-4.6-9.2-9.4C1.7 7.7 4 4.5 7.3 4.5c2 0 3.5 1.1 4.7 2.7 1.2-1.6 2.7-2.7 4.7-2.7 3.3 0 5.6 3.2 4.5 6.6-1.6 4.8-9.2 9.4-9.2 9.4z" />,
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4.1 3.6-7 8-7s8 2.9 8 7" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-3.6-3.6" />
    </>
  ),
  chevronLeft: <Path d="m15 18-6-6 6-6" />,
  chevronRight: <Path d="m9 18 6-6-6-6" />,
  chevronDown: <Path d="m6 9 6 6 6-6" />,
  chevronUp: <Path d="m18 15-6-6-6 6" />,
  arrowRight: <Path d="M5 12h14M13 6l6 6-6 6" />,
  x: <Path d="M18 6 6 18M6 6l12 12" />,
  check: <Path d="M20 6 9 17l-5-5" />,
  checkCircle: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="m8 12.2 2.8 2.8L16 9.5" />
    </>
  ),
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  mapPin: (
    <>
      <Path d="M12 21s-7-6.1-7-11.4A7 7 0 0 1 19 9.6C19 14.9 12 21 12 21z" />
      <Circle cx={12} cy={9.6} r={2.6} />
    </>
  ),
  calendar: (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={2.5} />
      <Path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3.2 2" />
    </>
  ),
  plane: <Path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />,
  bed: (
    <>
      <Path d="M2.5 19.5V5.5M2.5 13.5h19v6M21.5 13.5V12a3 3 0 0 0-3-3H11v4.5" />
      <Circle cx={6.5} cy={10.5} r={2} />
    </>
  ),
  graduation: (
    <>
      <Path d="M22 9 12 4 2 9l10 5z" />
      <Path d="M6 11.2V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.8M22 9v5" />
    </>
  ),
  wallet: (
    <>
      <Path d="M3 7.5h15.5A2.5 2.5 0 0 1 21 10v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <Path d="M3 7.5V6a2 2 0 0 1 2-2h11" />
      <Circle cx={16.5} cy={14} r={1.3} />
    </>
  ),
  phone: (
    <>
      <Rect x={6} y={2.5} width={12} height={19} rx={2.8} />
      <Path d="M11 18h2" />
    </>
  ),
  shield: (
    <>
      <Path d="M12 3 4.5 6v5.8c0 4.8 3.2 8.2 7.5 9.2 4.3-1 7.5-4.4 7.5-9.2V6z" />
      <Path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12h18M12 3c2.4 2.5 3.7 5.6 3.7 9s-1.3 6.5-3.7 9c-2.4-2.5-3.7-5.6-3.7-9S9.6 5.5 12 3z" />
    </>
  ),
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v5.5M12 7.8h.01" />
    </>
  ),
  alert: (
    <>
      <Path d="M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <Path d="M12 9v4.2M12 17h.01" />
    </>
  ),
  sliders: <Path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M13 4v4M7 10v4M15 16v4" />,
  trash: <Path d="M3.5 6h17M9 6V4h6v2M6 6l1 14h10l1-14M10 10.5v6M14 10.5v6" />,
  edit: <Path d="M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8z" />,
  copy: (
    <>
      <Rect x={8} y={8} width={12} height={12} rx={2.2} />
      <Path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  lock: (
    <>
      <Rect x={5} y={11} width={14} height={10} rx={2.2} />
      <Path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </>
  ),
  logout: <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  file: (
    <>
      <Path d="M14 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V9z" />
      <Path d="M14 3v6h6M8 13h8M8 17h5" />
    </>
  ),
  refresh: <Path d="M20.5 12a8.5 8.5 0 1 1-2.5-6l2.5 2.5M20.5 3.5V8.5h-5" />,
  card: (
    <>
      <Rect x={2.5} y={5} width={19} height={14} rx={2.5} />
      <Path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  pix: <Path d="M12 2.8 21.2 12 12 21.2 2.8 12zM8.2 12 12 8.2l3.8 3.8L12 15.8z" />,
  bank: <Path d="M3 10 12 4l9 6M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3 21h18" />,
  luggage: (
    <>
      <Rect x={6} y={7} width={12} height={13} rx={2.2} />
      <Path d="M9.5 7V4h5v3M10 11v5M14 11v5M8.5 20v1.5M15.5 20v1.5" />
    </>
  ),
  users: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.1.7 3.5 2.8 3.5 5.7" />
    </>
  ),
  compare: <Path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  wifi: <Path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.8 15.8a5 5 0 0 1 6.4 0M12 19.5h.01" />,
  car: (
    <>
      <Path d="M3 16.5V12l2.2-5.2a2 2 0 0 1 1.8-1.3h10a2 2 0 0 1 1.8 1.3L21 12v4.5z" />
      <Path d="M3 12h18" />
      <Circle cx={7} cy={16.5} r={2} />
      <Circle cx={17} cy={16.5} r={2} />
    </>
  ),
  passport: (
    <>
      <Rect x={5} y={3} width={14} height={18} rx={2.2} />
      <Circle cx={12} cy={10} r={3} />
      <Path d="M9 17h6" />
    </>
  ),
  sparkle: <Path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.2 6.2l2.6 2.6M15.2 15.2l2.6 2.6M6.2 17.8l2.6-2.6M15.2 8.8l2.6-2.6" />,
  external: <Path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />,
  eye: (
    <>
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  message: <Path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />,
  send: <Path d="M21.5 2.5 10.5 13.5M21.5 2.5l-7 19-4-8-8-4z" />,
  headset: (
    <>
      <Path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <Path d="M4 14a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2zM20 14a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2zM18 18c0 1.7-1.8 3-4 3h-1.5" />
    </>
  ),
  undo: <Path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  help: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.3-2.5 3.8M12 17.2h.01" />
    </>
  ),
  eyeOff: <Path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6A16.6 16.6 0 0 0 2 12s3.6 7 10 7a9.9 9.9 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2" />,
} as const;

export type IconName = keyof typeof ICONS;

interface Props {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}

function IconBase({ name, size = 22, color = colors.text, strokeWidth = 1.8, fill = 'none' }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G fill={fill} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {ICONS[name]}
      </G>
    </Svg>
  );
}

export const Icon = memo(IconBase);
