import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, CONTENT_MAX_WIDTH, space } from '../theme';
import { IconButton } from './Button';
import { Text } from './Text';

interface ScreenProps {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  background?: string;
  contentStyle?: StyleProp<ViewStyle>;
  /** true quando a tela tem barra de abas embaixo (sem margem de área segura extra). */
  inTabs?: boolean;
  /** Cor atrás do cabeçalho e da área do relógio (ex.: faixa azul das buscas). */
  headerBackground?: string;
}

/** Estrutura padrão: cabeçalho fixo, conteúdo rolável e rodapé fixo, numa coluna centralizada. */
export function Screen({ children, header, footer, scroll = true, padded = true, background = colors.bg, contentStyle, inTabs, headerBackground }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const content = [padded && styles.padded, { gap: space.xl }, contentStyle];
  return (
    <View style={[styles.root, { backgroundColor: background }]}>
      {header ? (
        <View style={{ paddingTop: insets.top, backgroundColor: headerBackground ?? background }}>{header}</View>
      ) : (
        <View style={{ height: insets.top, backgroundColor: headerBackground ?? background }} />
      )}
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.column, ...content, { paddingBottom: footer ? space.xxl : space.huge }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, styles.column, ...content]}>{children}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: inTabs ? space.md : Math.max(insets.bottom, space.md) }]}>
          <View style={[styles.column, { paddingHorizontal: space.xl, gap: space.sm }]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

interface HeaderProps {
  title?: string;
  subtitle?: string;
  back?: boolean | string;
  right?: ReactNode;
  transparent?: boolean;
}

export function goBack(fallback = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** Cabeçalho de telas internas com voltar. `back` pode ser a rota de retorno quando não há histórico. */
export function ScreenHeader({ title, subtitle, back = true, right, transparent }: HeaderProps) {
  return (
    <View style={[styles.header, !transparent && styles.headerBorder]}>
      <View style={[styles.column, styles.headerRow]}>
        {back ? <IconButton icon="chevronLeft" label="Voltar" onPress={() => goBack(typeof back === 'string' ? back : '/')} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {title ? (
            <Text variant="h3" numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text variant="caption" color={colors.textMuted} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
    </View>
  );
}

/** Título grande das abas principais. */
export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.largeTitle}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="h1">{title}</Text>
        {subtitle ? (
          <Text variant="small" color={colors.textMuted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function Section({ title, action, children, subtitle }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.sectionHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h3">{title}</Text>
          {subtitle ? (
            <Text variant="small" color={colors.textMuted}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Row({ label, value, strong, muted }: { label: string; value: ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <View style={styles.kv}>
      <Text variant={strong ? 'bodyStrong' : 'small'} color={muted ? colors.textSubtle : strong ? colors.text : colors.textMuted} style={{ flex: 1 }}>
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant={strong ? 'bodyStrong' : 'smallStrong'} color={muted ? colors.textSubtle : colors.text} align="right">
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

export function Divider({ spacing = 0 }: { spacing?: number }) {
  return <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing }} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  padded: { paddingHorizontal: space.xl, paddingTop: space.lg },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
    paddingTop: space.md,
  },
  header: { backgroundColor: colors.white },
  headerBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 56 },
  largeTitle: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  kv: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 4 },
});
