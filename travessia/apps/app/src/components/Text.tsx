import type { ReactNode } from 'react';
import { Text as RNText, type StyleProp, type TextStyle } from 'react-native';
import { colors, type as typeScale, type TypeVariant } from '../theme';

interface Props {
  children?: ReactNode;
  variant?: TypeVariant;
  color?: string;
  align?: TextStyle['textAlign'];
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  selectable?: boolean;
  accessibilityRole?: 'header' | 'text' | 'link';
}

export function Text({
  children,
  variant = 'body',
  color = colors.text,
  align,
  numberOfLines,
  style,
  selectable,
  accessibilityRole,
}: Props) {
  return (
    <RNText
      accessibilityRole={accessibilityRole ?? (variant.startsWith('h') || variant === 'display' ? 'header' : undefined)}
      numberOfLines={numberOfLines}
      selectable={selectable}
      style={[typeScale[variant], { color }, align ? { textAlign: align } : null, style]}
    >
      {children}
    </RNText>
  );
}
