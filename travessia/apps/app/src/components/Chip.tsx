import { Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  disabled?: boolean;
  trailing?: string;
  size?: 'sm' | 'md';
  removable?: boolean;
}

export function Chip({ label, selected, onPress, icon, disabled, trailing, size = 'md', removable }: Props) {
  const fg = selected ? colors.primary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityLabel={trailing ? `${label}, ${trailing}` : label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.chip,
        size === 'sm' && styles.sm,
        selected && styles.selected,
        disabled && styles.disabled,
        pressed && !disabled && { opacity: 0.8 },
      ]}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={size === 'sm' ? 14 : 16} color={fg} strokeWidth={2} /> : null}
        <Text style={{ color: disabled ? colors.textSubtle : fg, fontFamily: fonts.semibold, fontSize: size === 'sm' ? 12 : 13, lineHeight: 18 }}>
          {label}
        </Text>
        {trailing ? (
          <Text style={{ color: selected ? colors.primary : colors.textSubtle, fontFamily: fonts.medium, fontSize: 12, lineHeight: 18 }}>
            {trailing}
          </Text>
        ) : null}
        {removable && selected ? <Icon name="x" size={14} color={fg} strokeWidth={2.2} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  sm: { height: 30, paddingHorizontal: 10 },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  disabled: { backgroundColor: colors.surface, borderColor: colors.surfaceAlt },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
