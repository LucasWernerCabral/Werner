import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { colors, fonts, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface Props {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: 'email' | 'password' | 'new-password' | 'name' | 'tel' | 'off';
  onSubmitEditing?: () => void;
  onBlur?: () => void;
  onFocus?: () => void;
  maxLength?: number;
  prefix?: string;
  suffix?: ReactNode;
  editable?: boolean;
  testID?: string;
  /** Texto de várias linhas (mensagens, descrições). */
  multiline?: boolean;
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  hint,
  icon,
  secure,
  keyboardType,
  autoCapitalize = 'sentences',
  autoComplete,
  onSubmitEditing,
  onBlur,
  onFocus,
  maxLength,
  prefix,
  suffix,
  editable = true,
  testID,
  multiline,
}: Props) {
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="smallStrong" color={colors.textMuted}>
          {label}
        </Text>
      ) : null}
      <View style={[styles.box, { borderColor }, focused && styles.focused, !editable && styles.readonly, multiline && styles.boxMulti]}>
        {icon ? <Icon name={icon} size={18} color={focused ? colors.primary : colors.textSubtle} /> : null}
        {prefix ? <Text variant="bodyStrong" color={colors.textMuted}>{prefix}</Text> : null}
        <TextInput
          testID={testID}
          accessibilityLabel={label ?? placeholder}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textSubtle}
          secureTextEntry={secure && !reveal}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={false}
          onSubmitEditing={onSubmitEditing}
          maxLength={maxLength}
          editable={editable}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : undefined}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          style={[styles.input, multiline && styles.inputMulti]}
        />
        {secure ? (
          <Pressable accessibilityRole="button" accessibilityLabel={reveal ? 'Ocultar senha' : 'Mostrar senha'} onPress={() => setReveal((r) => !r)} hitSlop={8}>
            <Icon name={reveal ? 'eyeOff' : 'eye'} size={18} color={colors.textSubtle} />
          </Pressable>
        ) : null}
        {suffix}
      </View>
      {error ? (
        <Text variant="caption" color={colors.danger}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color={colors.textSubtle}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  box: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
  },
  boxMulti: { alignItems: 'flex-start' },
  inputMulti: { minHeight: 110, lineHeight: 21 },
  focused: { shadowColor: colors.primary, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  readonly: { backgroundColor: colors.surface },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 12,
    minWidth: 0,
  },
});
