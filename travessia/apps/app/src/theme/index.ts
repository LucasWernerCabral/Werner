import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  bg: '#FFFFFF',
  surface: '#F5F7FB',
  surfaceAlt: '#EDF1F7',
  card: '#FFFFFF',
  border: '#E3E8F0',
  borderStrong: '#C9D2DF',
  text: '#0E1A2B',
  textMuted: '#4F5E72',
  textSubtle: '#8492A5',
  primary: '#2456F0',
  primaryPressed: '#1A43C7',
  primarySoft: '#EBF0FE',
  accent: '#0EA899',
  accentStrong: '#0B8679',
  accentSoft: '#E1F5F2',
  success: '#13865A',
  successSoft: '#E4F5EC',
  warning: '#A65F00',
  warningSoft: '#FFF3DD',
  danger: '#C93636',
  dangerSoft: '#FCEBEB',
  overlay: 'rgba(10, 20, 35, 0.48)',
  white: '#FFFFFF',
  /** Faixa superior das telas de busca (identidade de viagem). */
  navy: '#0B2257',
  navyRaised: '#163172',
  onNavy: '#FFFFFF',
  onNavyMuted: 'rgba(255, 255, 255, 0.74)',
  /** Faixas de preço do calendário. */
  priceLow: '#0E7F55',
  priceLowSoft: '#E1F4EA',
  priceMid: '#9A6100',
  priceHigh: '#B23B33',
} as const;

export const radius = { xs: 8, sm: 10, md: 14, lg: 18, xl: 24, pill: 999 } as const;
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  h1: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  h2: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2 },
  h3: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  overline: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, textTransform: 'uppercase' },
  price: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const shadow: Record<'card' | 'raised' | 'none', ViewStyle> = {
  card: {
    shadowColor: '#0E1A2B',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  raised: {
    shadowColor: '#0E1A2B',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  none: {},
};

/** Largura máxima da coluna do app no navegador (mobile-first). */
export const CONTENT_MAX_WIDTH = 560;

export const isWeb = Platform.OS === 'web';
