import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  EXCHANGE_TYPES,
  exchangeTypeLabel,
  formatMoneyShort,
  type ExchangeType,
  type SearchFilters,
} from '@travessia/shared';
import {
  Button,
  Checkbox,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LargeTitle,
  NumberStepper,
  Screen,
  Segmented,
  Sheet,
  SkeletonList,
  Text,
} from '../../src/components';
import { repo } from '../../src/data';
import { SchoolCard } from '../../src/features/cards';
import { useAsync, useDebounced } from '../../src/lib/hooks';
import { useCatalog, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

const PRICE_STEPS = [100000, 150000, 200000, 250000, 300000];

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ city?: string; type?: string; weeks?: string; q?: string }>();
  const catalog = useCatalog();
  const { user } = useSession();
  const [text, setText] = useState(params.q ?? '');
  const [filters, setFilters] = useState<SearchFilters>({
    cityId: params.city || undefined,
    type: (params.type as ExchangeType) || undefined,
    weeks: params.weeks ? Number(params.weeks) : undefined,
    sort: 'price',
  });
  const [sheet, setSheet] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);

  useEffect(() => {
    setFilters((f) => ({
      ...f,
      cityId: params.city || f.cityId,
      type: (params.type as ExchangeType) || f.type,
      weeks: params.weeks ? Number(params.weeks) : f.weeks,
    }));
  }, [params.city, params.type, params.weeks]);

  const debouncedText = useDebounced(text, 300);
  const query = useMemo(() => ({ ...filters, text: debouncedText.trim() || undefined }), [filters, debouncedText]);
  const results = useAsync(() => repo.catalog.search(query), [JSON.stringify(query)]);
  const history = useAsync(() => (user ? repo.searches.list() : Promise.resolve([])), [user?.id]);

  const label = useMemo(() => {
    const parts = [
      query.text,
      catalog.city(query.cityId)?.name,
      query.type ? exchangeTypeLabel(query.type) : undefined,
      query.weeks ? `${query.weeks} semanas` : undefined,
    ].filter(Boolean);
    return parts.join(' · ');
  }, [query, catalog]);

  const debouncedLabel = useDebounced(label, 1200);
  useEffect(() => {
    if (!user || !debouncedLabel) return;
    const { sort: _sort, ...rest } = query;
    repo.searches.record(rest, debouncedLabel).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedLabel, user?.id]);

  const advancedCount = [filters.weeks, filters.maxWeeklyBRL, filters.withAccommodation].filter(Boolean).length;
  const cities = catalog.destinationCities();

  const toggleCompare = (id: string) =>
    setCompare((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length >= 3 ? list : [...list, id]));

  return (
    <Screen
      inTabs
      footer={
        compare.length >= 2 ? (
          <Button
            label={`Comparar ${compare.length} escolas`}
            icon="compare"
            onPress={() => router.push(`/compare?ids=${compare.join(',')}`)}
          />
        ) : undefined
      }
    >
      <LargeTitle title="Explorar" subtitle="Escolas e cursos de parceiros aprovados" />
      <Field value={text} onChangeText={setText} placeholder="Escola, cidade ou curso" icon="search" autoCapitalize="none" />

      {!label && history.data && history.data.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Text variant="smallStrong" color={colors.textMuted}>
            Pesquisas recentes
          </Text>
          <View style={styles.wrap}>
            {history.data.slice(0, 5).map((h) => (
              <Chip
                key={h.id}
                label={h.label}
                icon="clock"
                size="sm"
                onPress={() => {
                  setText(h.filters.text ?? '');
                  setFilters({ ...h.filters, sort: filters.sort });
                }}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
          <Chip label="Todos os destinos" selected={!filters.cityId} onPress={() => setFilters((f) => ({ ...f, cityId: undefined }))} />
          {cities.map((c) => (
            <Chip
              key={c.id}
              label={`${catalog.country(c.countryCode)?.flag ?? ''} ${c.name}`}
              selected={filters.cityId === c.id}
              onPress={() => setFilters((f) => ({ ...f, cityId: f.cityId === c.id ? undefined : c.id }))}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
          {EXCHANGE_TYPES.map((t) => (
            <Chip
              key={t.id}
              label={t.label}
              size="sm"
              selected={filters.type === t.id}
              onPress={() => setFilters((f) => ({ ...f, type: f.type === t.id ? undefined : t.id }))}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.toolbar}>
        <Button
          label={advancedCount ? `Filtros (${advancedCount})` : 'Filtros'}
          icon="sliders"
          variant={advancedCount ? 'secondary' : 'outline'}
          size="sm"
          onPress={() => setSheet(true)}
        />
        <View style={{ flex: 1 }}>
          <Segmented
            value={filters.sort ?? 'price'}
            options={[
              { value: 'price', label: 'Menor preço' },
              { value: 'name', label: 'Nome' },
            ]}
            onChange={(sort) => setFilters((f) => ({ ...f, sort }))}
          />
        </View>
      </View>

      {results.loading && !results.data ? (
        <SkeletonList count={3} height={170} />
      ) : results.error ? (
        <ErrorState message={results.error} onRetry={results.reload} />
      ) : results.data && results.data.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma escola com esses filtros"
          message="Tente outra duração, outro tipo de intercâmbio ou remova o limite de preço."
          actionLabel="Limpar filtros"
          onAction={() => {
            setText('');
            setFilters({ sort: filters.sort });
          }}
        />
      ) : (
        <View style={{ gap: space.md, opacity: results.loading ? 0.6 : 1 }}>
          <Text variant="small" color={colors.textMuted}>
            {results.data?.length} {results.data?.length === 1 ? 'escola encontrada' : 'escolas encontradas'}
            {compare.length ? ` · ${compare.length} para comparar (até 3)` : ' · marque até 3 para comparar'}
          </Text>
          {results.data?.map((r) => (
            <SchoolCard
              key={r.school.id}
              result={r}
              footer={
                <View style={{ marginTop: space.md }}>
                  <Checkbox
                    checked={compare.includes(r.school.id)}
                    onChange={() => toggleCompare(r.school.id)}
                    label={<Text variant="smallStrong" color={colors.textMuted}>Comparar</Text>}
                  />
                </View>
              }
            />
          ))}
        </View>
      )}

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Filtros"
        footer={
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button
              label="Limpar"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => setFilters((f) => ({ ...f, weeks: undefined, maxWeeklyBRL: undefined, withAccommodation: undefined }))}
            />
            <Button label="Ver resultados" style={{ flex: 1 }} onPress={() => setSheet(false)} />
          </View>
        }
      >
        <View style={{ gap: space.lg }}>
          <Checkbox
            checked={filters.weeks !== undefined}
            onChange={(on) => setFilters((f) => ({ ...f, weeks: on ? 12 : undefined }))}
            label="Filtrar pela duração"
            description="Mostra só cursos que aceitam esse número de semanas."
          />
          {filters.weeks !== undefined ? (
            <NumberStepper
              value={filters.weeks}
              onChange={(weeks) => setFilters((f) => ({ ...f, weeks }))}
              min={1}
              max={52}
              suffix={(v) => `${v} ${v === 1 ? 'semana' : 'semanas'}`}
            />
          ) : null}
          <View style={{ gap: space.sm }}>
            <Text variant="smallStrong" color={colors.textMuted}>
              Preço máximo por semana
            </Text>
            <View style={styles.wrap}>
              <Chip label="Sem limite" selected={!filters.maxWeeklyBRL} onPress={() => setFilters((f) => ({ ...f, maxWeeklyBRL: undefined }))} />
              {PRICE_STEPS.map((p) => (
                <Chip key={p} label={`até ${formatMoneyShort(p)}`} selected={filters.maxWeeklyBRL === p} onPress={() => setFilters((f) => ({ ...f, maxWeeklyBRL: p }))} />
              ))}
            </View>
          </View>
          <Checkbox
            checked={!!filters.withAccommodation}
            onChange={(on) => setFilters((f) => ({ ...f, withAccommodation: on || undefined }))}
            label="Somente escolas com hospedagem"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hList: { gap: space.sm, paddingRight: space.lg },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
