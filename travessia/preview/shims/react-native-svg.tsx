/** react-native-svg → elementos SVG do DOM (prévia web). */
import type { ReactNode } from 'react';
import { toCss } from './react-native';

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = Record<string, any> & { children?: ReactNode };

export default function Svg({ style, children, width, height, ...rest }: P) {
  return (
    <svg className="rn-svg" xmlns="http://www.w3.org/2000/svg" width={width} height={height} style={toCss(style)} {...rest}>
      {children}
    </svg>
  );
}
export const G = (p: P) => <g {...p} />;
export const Path = (p: P) => <path {...p} />;
export const Circle = (p: P) => <circle {...p} />;
export const Rect = (p: P) => <rect {...p} />;
export const Line = (p: P) => <line {...p} />;
export const Polyline = (p: P) => <polyline {...p} />;
export const Polygon = (p: P) => <polygon {...p} />;
export const Ellipse = (p: P) => <ellipse {...p} />;
export const Defs = (p: P) => <defs {...p} />;
export const LinearGradient = (p: P) => <linearGradient {...p} />;
export const Stop = (p: P) => <stop {...p} />;
export const ClipPath = (p: P) => <clipPath {...p} />;
export const SvgText = (p: P) => <text {...p} />;
export { SvgText as Text };
