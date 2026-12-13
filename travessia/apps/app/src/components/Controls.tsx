import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { IconButton } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';

// ───────────── Stepper numérico ─────────────
interface StepperProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: (v: number) => string;
  label?: string;
}

export function NumberStepper({ value, onChange, min = 1, max = 99, step = 1, suffix, label }: StepperProps) {
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="smallStrong" color={colors.textMuted}>
          {label}
        </Text>
      ) : null}
      <View style={styles.stepper}>
        <IconButton icon="minus" label="Diminuir" onPress={() => onChange(Math.max(min, value - step))} disabled={value <= min} size={36} background={colors.white} />
        <Text variant="bodyStrong" align="center" style={{ flex: 1 }} accessibilityRole="text">
          {suffix ? suffix(value) : value}
        </Text>
        <IconButton icon="plus" label="Aumentar" onPress={() => onChange(Math.min(max, value + step))} disabled={value >= max} size={36} background={colors.white} />
      </View>
    </View>
  );
}

// ───────────── Checkbox ─────────────
interface CheckboxProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: string;
  error?: string;
}

export function Checkbox({ checked, onChange, label, description, error }: CheckboxProps) {
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => onChange(!checked)}
        style={({ pressed }) => [styles.checkRow, pressed && { opacity: 0.8 }]}
      >
        <View style={[styles.box, checked && styles.boxOn, error ? { borderColor: colors.danger } : null]}>
          {checked ? <Icon name="check" size={14} color={colors.white} strokeWidth={3} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {typeof label === 'string' ? <Text variant="body">{label}</Text> : label}
          {description ? (
            <Text variant="small" color={colors.textMuted}>
              {description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {error ? (
        <Text variant="caption" color={colors.danger} style={{ marginLeft: 32 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

// ───────────── Radio em cartão ─────────────
interface RadioCardProps {
  selected: boolean;
  onPress: () => void;
  title: string;
  description?: string;
  right?: ReactNode;
  children?: ReactNode;
  disabled?: boolean;
}

export function RadioCard({ selected, onPress, title, description, right, children, disabled }: RadioCardProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.radioCard, selected && styles.radioCardOn, disabled && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="bodyStrong">{title}</Text>
        {description ? (
          <Text variant="small" color={colors.textMuted}>
            {description}
          </Text>
        ) : null}
        {children}
      </View>
      {right}
    </Pressable>
  );
}

// ───────────── Controle segmentado ─────────────
interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (v: T) => void;
}

export function Segmented<T extends string>({ value, options, onChange }: SegmentedProps<T>) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, on && styles.segmentOn]}
          >
            <Text style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 13, lineHeight: 18, color: on ? colors.text : colors.textMuted }} numberOfLines={1}>
              {o.label}
              {o.count !== undefined ? ` · ${o.count}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ───────────── Barra de progresso ─────────────
export function ProgressBar({ value, color = colors.accent, height = 6 }: { value: number; color?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={[styles.track, { height, borderRadius: height }]}
    >
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minHeight: 50,
  },
  checkRow: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: colors.white,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  radioCard: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'flex-start',
  },
  radioCardOn: { borderColor: colors.primary, borderWidth: 2, padding: space.lg - 1, backgroundColor: '#FBFCFF' },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  segmented: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentOn: {
    backgroundColor: colors.white,
    shadowColor: '#0E1A2B',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  track: { width: '100%', backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
});
