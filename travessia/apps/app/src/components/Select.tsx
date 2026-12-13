import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalize } from '@travessia/shared';
import { colors, radius, space } from '../theme';
import { Field } from './Field';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';
import { Text } from './Text';

export interface Option<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  leading?: string;
}

interface Props<T extends string> {
  label?: string;
  value?: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  icon?: IconName;
  searchable?: boolean;
  error?: string;
  sheetTitle?: string;
  clearLabel?: string;
  onClear?: () => void;
  compact?: boolean;
}

interface OptionSheetProps<T extends string> {
  visible: boolean;
  onClose: () => void;
  title: string;
  value?: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  searchable?: boolean;
  clearLabel?: string;
  onClear?: () => void;
}

/** Lista de opções num painel inferior, com busca opcional (usada pelos campos de busca). */
export function OptionSheet<T extends string>({ visible, onClose, title, value, options, onChange, searchable, clearLabel, onClear }: OptionSheetProps<T>) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = normalize(query);
    return q ? options.filter((o) => normalize(`${o.label} ${o.description ?? ''}`).includes(q)) : options;
  }, [options, query]);
  const close = () => {
    setQuery('');
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} title={title}>
      {searchable ? (
        <View style={{ marginBottom: space.sm }}>
          <Field value={query} onChangeText={setQuery} placeholder="Buscar" icon="search" autoCapitalize="none" />
        </View>
      ) : null}
      {onClear && value ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onClear();
            close();
          }}
          style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
        >
          <Text variant="bodyStrong" color={colors.primary}>
            {clearLabel ?? 'Limpar seleção'}
          </Text>
        </Pressable>
      ) : null}
      {filtered.map((o) => {
        const isSel = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            onPress={() => {
              onChange(o.value);
              close();
            }}
            style={({ pressed }) => [styles.option, isSel && styles.optionSelected, pressed && styles.optionPressed]}
          >
            {o.leading ? <Text variant="h3">{o.leading}</Text> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" color={isSel ? colors.primary : colors.text}>
                {o.label}
              </Text>
              {o.description ? (
                <Text variant="small" color={colors.textMuted}>
                  {o.description}
                </Text>
              ) : null}
            </View>
            {isSel ? <Icon name="check" size={18} color={colors.primary} strokeWidth={2.4} /> : null}
          </Pressable>
        );
      })}
      {filtered.length === 0 ? (
        <Text variant="small" color={colors.textMuted} align="center" style={{ paddingVertical: space.xl }}>
          Nada encontrado para “{query}”.
        </Text>
      ) : null}
    </Sheet>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Selecionar',
  icon,
  searchable,
  error,
  sheetTitle,
  clearLabel,
  onClear,
  compact,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <View style={{ gap: 6, flex: compact ? 1 : undefined }}>
      {label ? (
        <Text variant="smallStrong" color={colors.textMuted}>
          {label}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? placeholder}: ${selected?.label ?? 'nenhum'}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, error ? { borderColor: colors.danger } : null, pressed && { backgroundColor: colors.surface }]}
      >
        {icon ? <Icon name={icon} size={18} color={colors.textSubtle} /> : null}
        {selected?.leading ? <Text>{selected.leading}</Text> : null}
        <Text variant="bodyStrong" color={selected ? colors.text : colors.textSubtle} numberOfLines={1} style={{ flex: 1 }}>
          {selected?.label ?? placeholder}
        </Text>
        <Icon name="chevronDown" size={18} color={colors.textSubtle} />
      </Pressable>
      {error ? (
        <Text variant="caption" color={colors.danger}>
          {error}
        </Text>
      ) : null}

      <OptionSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={sheetTitle ?? label ?? placeholder}
        value={value}
        options={options}
        onChange={onChange}
        searchable={searchable}
        clearLabel={clearLabel}
        onClear={onClear}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 12,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
  },
  optionSelected: { backgroundColor: colors.primarySoft },
  optionPressed: { backgroundColor: colors.surface },
});
