import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ACCOMMODATION_LABEL, exchangeTypeLabel, formatMoneyShort, searchSchools } from '@travessia/shared';
import { Button, DemoBadge, EmptyState, SchoolLogo, Screen, ScreenHeader, Text } from '../src/components';
import { useCatalog } from '../src/lib/session';
import { colors, radius, space } from '../src/theme';

export default function CompareScreen() {
  const { ids = '' } = useLocalSearchParams<{ ids?: string }>();
  const catalog = useCatalog();
  const results = useMemo(() => {
    const wanted = ids.split(',').filter(Boolean);
    const all = searchSchools(catalog, {});
    return wanted.map((id) => all.find((r) => r.school.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  }, [ids, catalog]);

  if (results.length < 2) {
    return (
      <Screen header={<ScreenHeader title="Comparar escolas" back="/explore" />}>
        <EmptyState icon="compare" title="Escolha ao menos duas escolas" message="Marque “Comparar” nos resultados de Explorar." actionLabel="Voltar para Explorar" onAction={() => router.replace('/explore')} />
      </Screen>
    );
  }

  const rows: { label: string; values: string[] }[] = [
    { label: 'Destino', values: results.map((r) => `${r.country.flag} ${r.city.name}`) },
    { label: 'Curso mais acessível', values: results.map((r) => `${formatMoneyShort(r.fromWeeklyBRL)}/sem.`) },
    { label: 'Tipos de curso', values: results.map((r) => [...new Set(r.courses.map((c) => exchangeTypeLabel(c.type)))].join(', ')) },
    { label: 'Alunos por turma', values: results.map((r) => `até ${r.school.studentsPerClass}`) },
    { label: 'Nacionalidades', values: results.map((r) => `${r.school.nationalities}+`) },
    {
      label: 'Hospedagem',
      values: results.map((r) => {
        const acc = catalog.accommodationsOf(r.school.id);
        if (!acc.length) return 'Não oferece';
        const min = Math.min(...acc.map((a) => catalog.toBRL(a.weekly)));
        return `${[...new Set(acc.map((a) => ACCOMMODATION_LABEL[a.type]))].join(', ')} · desde ${formatMoneyShort(min)}/sem.`;
      }),
    },
    {
      label: 'Taxas obrigatórias',
      values: results.map((r) => formatMoneyShort(catalog.feesOf(r.school.id).filter((f) => f.mandatory).reduce((s, f) => s + catalog.toBRL(f.amount), 0))),
    },
    { label: 'Cancelamento', values: results.map((r) => catalog.policy(r.school.policyId)?.title.replace('Escola — ', '') ?? '—') },
    { label: 'Inclui', values: results.map((r) => r.school.included.slice(0, 3).join(' · ')) },
  ];

  return (
    <Screen header={<ScreenHeader title="Comparar escolas" subtitle={`${results.length} escolas lado a lado`} back="/explore" />}>
      <View style={styles.headRow}>
        {results.map((r) => (
          <View key={r.school.id} style={styles.col}>
            <SchoolLogo monogram={r.school.monogram} color={r.school.color} size={40} />
            <Text variant="smallStrong" numberOfLines={3}>
              {r.school.name}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: space.md }}>
        {rows.map((row) => (
          <View key={row.label} style={styles.block}>
            <Text variant="overline" color={colors.textMuted}>
              {row.label}
            </Text>
            <View style={styles.valuesRow}>
              {row.values.map((v, i) => (
                <View key={i} style={styles.col}>
                  <Text variant="small">{v}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
      <View style={styles.valuesRow}>
        {results.map((r) => (
          <View key={r.school.id} style={styles.col}>
            <Button label="Ver escola" size="sm" variant="secondary" onPress={() => router.push(`/school/${r.school.id}`)} />
          </View>
        ))}
      </View>
      <DemoBadge />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', gap: space.md },
  col: { flex: 1, gap: space.sm, minWidth: 0 },
  block: { gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  valuesRow: { flexDirection: 'row', gap: space.md },
});
