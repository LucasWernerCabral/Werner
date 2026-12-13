import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Variant = 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  children?: ReactNode;
}

const PALETTE: Record<Variant, { bg: string; bgPressed: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, bgPressed: colors.primaryPressed, fg: colors.white },
  accent: { bg: colors.accent, bgPressed: colors.accentStrong, fg: colors.white },
  secondary: { bg: colors.primarySoft, bgPressed: '#DCE5FD', fg: colors.primary },
  outline: { bg: colors.white, bgPressed: colors.surface, fg: colors.text, border: colors.borderStrong },
  ghost: { bg: 'transparent', bgPressed: colors.surface, fg: colors.primary },
  danger: { bg: colors.dangerSoft, bgPressed: '#F8DADA', fg: colors.danger },
};

const SIZES: Record<Size, { height: number; px: number; font: number; icon: number }> = {
  sm: { height: 36, px: 12, font: 13, icon: 16 },
  md: { height: 46, px: 16, font: 15, icon: 18 },
  lg: { height: 54, px: 20, font: 16, icon: 20 },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading,
  disabled,
  full,
  style,
  accessibilityHint,
}: Props) {
  const p = PALETTE[variant];
  const s = SIZES[size];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          height: s.height,
          paddingHorizontal: s.px,
          backgroundColor: pressed ? p.bgPressed : p.bg,
          borderColor: p.border ?? 'transparent',
          borderWidth: p.border ? 1 : 0,
          opacity: disabled ? 0.45 : 1,
          alignSelf: full ? 'stretch' : 'auto',
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} size="small" />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={s.icon} color={p.fg} strokeWidth={2} /> : null}
          <Text style={{ color: p.fg, fontFamily: fonts.semibold, fontSize: s.font, lineHeight: s.font + 6 }} numberOfLines={1}>
            {label}
          </Text>
          {iconRight ? <Icon name={iconRight} size={s.icon} color={p.fg} strokeWidth={2} /> : null}
        </View>
      )}
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  onPress?: () => void;
  label: string;
  color?: string;
  background?: string;
  size?: number;
  disabled?: boolean;
}

export function IconButton({ icon, onPress, label, color = colors.text, background = colors.surface, size = 40, disabled }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn,
        { width: size, height: size, backgroundColor: background, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={color} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
