/**
 * Peças das buscas no estilo dos metabuscadores de viagem:
 * campos em linha (ícone, rótulo pequeno, valor grande) agrupados num bloco,
 * abas de ordenação com o valor de cada critério e faixa de resumo da busca.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Bloco que agrupa campos de busca com divisórias finas. */
export function FieldGroup({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

/** Linha divisória interna do grupo (ou entre duas colunas). */
export function FieldDivider({ vertical }: { vertical?: boolean }) {
  return <View style={vertical ? styles.vDivider : styles.hDivider} />;
}

/** Duas ou mais colunas dentro do grupo (ex.: Ida | Volta). */
export function FieldRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

interface SearchFieldProps {
  icon: IconName;
  label: string;
  value?: string;
  placeholder?: string;
  onPress: () => void;
  hint?: string;
  error?: string;
  flex?: boolean;
}

/** Campo de busca tocável: abre um seletor (cidade, datas, passageiros). */
export function SearchField({ icon, label, value, placeholder, onPress, hint, error, flex }: SearchFieldProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? placeholder ?? ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.field, flex && { flex: 1 }, pressed && { backgroundColor: colors.surface }]}
    >
      <Icon name={icon} size={20} color={error ? colors.danger : colors.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" color={error ? colors.danger : colors.textMuted}>
          {label}
        </Text>
        <Text variant="bodyStrong" color={value ? colors.text : colors.textSubtle} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        {error ? (
          <Text variant="caption" color={colors.danger}>
            {error}
          </Text>
        ) : hint ? (
          <Text variant="caption" color={colors.textSubtle} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export interface SortOption<K extends string> {
  key: K;
  label: string;
  value?: string;
  detail?: string;
}

/** Abas de ordenação com o melhor valor de cada critério embaixo do nome. */
export function SortTabs<K extends string>({ options, value, onChange }: { options: SortOption<K>[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={styles.sortWrap} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.label}${o.value ? `, ${o.value}` : ''}${o.detail ? `, ${o.detail}` : ''}`}
            onPress={() => onChange(o.key)}
            style={[styles.sortTab, on && styles.sortTabOn]}
          >
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: on ? colors.primary : colors.textMuted }} numberOfLines={1}>
              {o.label}
            </Text>
            {o.value ? (
              <Text style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.text }} numberOfLines={1}>
                {o.value}
              </Text>
            ) : null}
            {o.detail ? (
              <Text variant="caption" color={colors.textSubtle} numberOfLines={1}>
                {o.detail}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Faixa no topo dos resultados: rota/destino, detalhes da busca e "Editar". */
export function SearchSummary({ title, subtitle, onBack, onEdit }: { title: string; subtitle: string; onBack: () => void; onEdit: () => void }) {
  return (
    <View style={styles.summaryBar}>
      <View style={styles.summaryInner}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={onBack} hitSlop={8} style={styles.summaryBack}>
          <Icon name="chevronLeft" size={22} color={colors.onNavy} strokeWidth={2.2} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Editar busca: ${title}, ${subtitle}`} onPress={onEdit} style={styles.summaryPill}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {title}
            </Text>
            <Text variant="caption" color={colors.textMuted} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
          <Icon name="edit" size={18} color={colors.primary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  hDivider: { height: 1, backgroundColor: colors.border },
  vDivider: { width: 1, backgroundColor: colors.border },
  row: { flexDirection: 'row' },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, minHeight: 64 },
  sortWrap: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  sortTab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    gap: 1,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    minWidth: 0,
  },
  sortTabOn: { borderBottomColor: colors.primary, backgroundColor: colors.primarySoft },
  summaryBar: { backgroundColor: colors.navy, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md },
  summaryInner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  summaryBack: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  summaryPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
});
