import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { ArtSpec } from '@travessia/shared';
import { hashString, seededRandom } from '@travessia/shared';
import { colors, fonts } from '../theme';
import { Text } from './Text';

const W = 320;
const H = 180;

function skyline(rand: () => number, base: number, minH: number, maxH: number, color: string, key: string) {
  const rects = [];
  let x = -6;
  let i = 0;
  while (x < W + 6) {
    const w = 10 + Math.floor(rand() * 16);
    const h = minH + Math.floor(rand() * (maxH - minH));
    rects.push(<Rect key={`${key}${i++}`} x={x} y={base - h} width={w} height={h + 40} rx={1.5} fill={color} />);
    if (h > 30 && w > 13) {
      for (let wy = base - h + 6; wy < base - 6; wy += 9) {
        rects.push(<Rect key={`${key}w${i++}`} x={x + 3} y={wy} width={w - 6} height={2} fill="#FFFFFF" opacity={0.22} />);
      }
    }
    if (rand() > 0.82) {
      rects.push(<Rect key={`${key}s${i++}`} x={x + w / 2 - 1.5} y={base - h - 22} width={3} height={24} fill={color} />);
    }
    x += w + 2 + Math.floor(rand() * 4);
  }
  return rects;
}

function ridge(rand: () => number, base: number, amp: number, peaks: number): string {
  let d = `M0 ${H} L0 ${base}`;
  const step = W / peaks;
  for (let i = 0; i < peaks; i++) {
    const peakX = i * step + step * (0.3 + rand() * 0.4);
    const peakY = base - amp * (0.5 + rand() * 0.5);
    d += ` Q${peakX} ${peakY} ${(i + 1) * step} ${base - amp * 0.15 * rand()}`;
  }
  return `${d} L${W} ${H} Z`;
}

interface Props {
  art: ArtSpec;
  seed: string;
  height?: number;
  radius?: number;
  label?: string;
}

/** Ilustração vetorial do destino, gerada a partir da paleta da cidade (leve e sem imagens externas). */
function DestinationArtBase({ art, seed, height = 140, radius = 18, label }: Props) {
  const rand = seededRandom(hashString(seed));
  const gid = `sky-${seed.replace(/[^a-z0-9]/gi, '')}`;
  const [l0, l1, l2] = art.layers;
  const sunX = 60 + rand() * 200;
  const sunY = 40 + rand() * 20;

  let scene;
  if (art.kind === 'hills') {
    scene = (
      <G>
        <Path d={ridge(rand, 112, 70, 3)} fill={l0} />
        <Path d={ridge(rand, 132, 50, 4)} fill={l1} />
        <Path d={ridge(rand, 156, 26, 5)} fill={l2} />
      </G>
    );
  } else if (art.kind === 'coast') {
    scene = (
      <G>
        <Path d={ridge(rand, 118, 28, 2)} fill={l2} opacity={0.55} />
        <Rect x={0} y={122} width={W} height={60} fill={l1} />
        <Path d={`M0 ${H} L0 150 Q90 136 170 152 T${W} 146 L${W} ${H} Z`} fill={l0} />
        <Path d={`M${W * 0.62} 122 Q${W * 0.72} 84 ${W * 0.86} 96 Q${W * 0.95} 104 ${W} 98 L${W} 128 Z`} fill={l2} />
        <Path d="M30 134 h40 M120 140 h30 M200 132 h24" stroke={colors.white} strokeWidth={2} strokeLinecap="round" opacity={0.6} />
      </G>
    );
  } else if (art.kind === 'harbour') {
    scene = (
      <G>
        <Path d={ridge(rand, 104, 30, 3)} fill={l0} />
        <G>{skyline(rand, 128, 10, 34, l1, 'h')}</G>
        <Rect x={0} y={128} width={W} height={60} fill={l2} />
        <Path d={`M0 128 Q${W / 2} 96 ${W} 128`} stroke={l1} strokeWidth={4} fill="none" />
        <Path d="M40 146 h46 M140 156 h30 M220 144 h50" stroke={colors.white} strokeWidth={2} strokeLinecap="round" opacity={0.55} />
      </G>
    );
  } else {
    scene = (
      <G>
        <Path d={ridge(rand, 118, 36, 3)} fill={l0} />
        <G>{skyline(rand, 150, 26, 72, l1, 's')}</G>
        <Rect x={0} y={150} width={W} height={40} fill={l2} />
      </G>
    );
  }

  return (
    <View style={[styles.wrap, { height, borderRadius: radius }]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={art.sky[0]} />
            <Stop offset="1" stopColor={art.sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} fill={`url(#${gid})`} />
        <Circle cx={sunX} cy={sunY} r={26} fill={art.sun} opacity={0.95} />
        <Circle cx={sunX} cy={sunY} r={40} fill={art.sun} opacity={0.25} />
        {scene}
      </Svg>
      {label ? (
        <View style={styles.label}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 13, lineHeight: 16, color: colors.text }}>{label}</Text>
        </View>
      ) : null}
    </View>
  );
}

export const DestinationArt = memo(DestinationArtBase);

export function SchoolLogo({ monogram, color, size = 44 }: { monogram: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.white, fontFamily: fonts.extrabold, fontSize: size * 0.36, lineHeight: size * 0.44, letterSpacing: 0.5 }}>{monogram}</Text>
    </View>
  );
}

/** Marca provisória: rota curva sobre gradiente azul → turquesa. */
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <LinearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={colors.primary} />
          <Stop offset="1" stopColor={colors.accent} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={40} height={40} rx={11} fill="url(#logo-g)" />
      <Path d="M9 27.5c5.5-1 9.4-4.6 12-9.6 1.6-3 3.9-5.4 8.5-6.4" stroke={colors.white} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Circle cx={30.5} cy={11.2} r={3.2} fill={colors.white} />
      <Circle cx={9} cy={27.5} r={2.2} fill={colors.white} opacity={0.7} />
    </Svg>
  );
}

export function Logo({ size = 34, inverse }: { size?: number; inverse?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="header" accessibilityLabel="Travessia">
      <LogoMark size={size} />
      <Text style={{ fontFamily: fonts.extrabold, fontSize: size * 0.6, lineHeight: size * 0.75, color: inverse ? colors.onNavy : colors.text, letterSpacing: -0.4 }}>Travessia</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  label: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
