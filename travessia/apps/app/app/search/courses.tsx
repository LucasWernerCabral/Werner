import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  EXCHANGE_TYPES,
  cheapestDestinations,
  exchangeTypeLabel,
  formatMoney,
  formatMoneyShort,
  formatMonthShort,
  searchCourses,
  sortCourses,
  type CourseResult,
  type CourseSearch,
  type CourseSort,
  type ExchangeType,
} from '@travessia/shared';
import {
  Badge,
  Card,
  Chip,
  DemoBadge,
  DestinationArt,
  EmptyState,
  Icon,
  SchoolLogo,
  Screen,
  SearchSummary,
  Sheet,
  SortTabs,
  Text,
  goBack,
} from '../../src/components';
import { ANY_CITY, CourseSearchForm, readCourseQuery, type CourseQuery } from '../../src/features/courses/CourseSearchForm';
import { useCatalog } from '../../src/lib/session';
import { useLightStatusBar } from '../../src/lib/statusbar';
import { colors, space } from '../../src/theme';

function CourseResultCard({ r, month }: { r: CourseResult; month: string }) {
  return (
    <Card
      padded={false}
      onPress={() => router.push(`/course/${r.course.id}?weeks=${r.weeks}&month=${month}`)}
      accessibilityLabel={`${r.course.name}, ${r.school.name}, ${formatMoney(r.totalBRL)}`}
    >
      <View style={styles.cardBody}>
        <View style={styles.cardHead}>
          <SchoolLogo monogram={r.school.monogram} color={r.school.color} size={44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={2}>
              {r.course.name}
            </Text>
            <Text variant="small" color={colors.textMuted} numberOfLines={1}>
              {r.school.name}
            </Text>
            <Text variant="caption" color={colors.textSubtle}>
              {r.country.flag} {r.city.name} · até {r.school.studentsPerClass} alunos por turma
            </Text>
          </View>
        </View>
        <View style={styles.badges}>
          <Badge label={exchangeTypeLabel(r.course.type)} tone="primary" />
          <Badge label={`${String(r.course.hoursPerWeek).replace('.', ',')} h/sem.`} />
          <Badge label={`Turno: ${r.course.schedule}`} />
          {r.course.workRights ? <Badge label="Permite trabalhar" tone="accent" /> : null}
          {r.school.featured ? <Badge label="Destaque" tone="success" icon="sparkle" /> : null}
        </View>
      </View>
      <View style={styles.cardFoot}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color={colors.textMuted}>
            {r.weeks} semanas · curso + taxas
          </Text>
          <Text variant="price">{formatMoney(r.totalBRL)}</Text>
          <Text variant="caption" color={colors.textSubtle}>
            {formatMoneyShort(r.weeklyBRL)} por semana de aula
          </Text>
        </View>
        {r.withAccommodationBRL ? (
          <View style={styles.pkg}>
            <Icon name="bed" size={16} color={colors.accentStrong} />
            <Text variant="caption" color={colors.textMuted}>
              com hospedagem
            </Text>
            <Text variant="bodyStrong">{formatMoneyShort(r.withAccommodationBRL)}</Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

export default function CourseResultsScreen() {
  useLightStatusBar();
  const params = useLocalSearchParams<Record<string, string>>();
  const q = useMemo(() => readCourseQuery(params), [params]);
  const catalog = useCatalog();
  const [sort, setSort] = useState<CourseSort>('recommended');
  const [filters, setFilters] = useState<Pick<CourseSearch, 'withAccommodation' | 'workRights' | 'schedule'>>({});
  const [edit, setEdit] = useState(false);

  const city = catalog.city(q.city);
  const search: CourseSearch = { cityId: city?.id, type: q.type, weeks: q.weeks, ...filters };
  const base = useMemo(() => (city ? searchCourses(catalog, search, 'price') : []), [catalog, JSON.stringify(search)]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => sortCourses(base, sort), [base, sort]);
  const destinations = useMemo(() => (city ? [] : cheapestDestinations(catalog, { type: q.type, weeks: q.weeks })), [catalog, city, q.type, q.weeks]);

  const update = (next: Partial<CourseQuery>) => {
    const m = { ...q, ...next };
    router.setParams({ city: m.city, type: m.type, month: m.month, weeks: String(m.weeks) });
  };

  const top = (s: CourseSort) => sortCourses(base, s)[0];
  const subtitle = `${q.type ? exchangeTypeLabel(q.type) : 'Qualquer tipo'} · início ${formatMonthShort(q.month)} · ${q.weeks} semanas`;

  return (
    <Screen
      headerBackground={colors.navy}
      header={<SearchSummary title={city ? `${city.name}, ${catalog.country(city.countryCode)?.name ?? ''}` : 'Qualquer destino'} subtitle={subtitle} onBack={() => goBack('/')} onEdit={() => setEdit(true)} />}
      contentStyle={{ gap: space.lg }}
    >
      {!city ? (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="h3" style={{ flex: 1 }}>
              Destinos pelo menor preço de curso
            </Text>
            <DemoBadge label="Fictício" />
          </View>
          {destinations.length === 0 ? (
            <EmptyState icon="globe" title="Nenhum curso com essa duração" message="Tente outra duração ou outro tipo de intercâmbio." actionLabel="Editar busca" onAction={() => setEdit(true)} />
          ) : (
            destinations.map((d, i) => (
              <Card key={d.city.id} padded={false} onPress={() => update({ city: d.city.id })} accessibilityLabel={`${d.city.name}, desde ${formatMoneyShort(d.fromBRL)}`}>
                <DestinationArt art={d.city.art} seed={d.city.id} height={84} radius={0} label={i === 0 ? 'Mais barato' : undefined} />
                <View style={styles.destBody}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong">
                      {d.country.flag} {d.city.name}, {d.country.name}
                    </Text>
                    <Text variant="caption" color={colors.textMuted}>
                      {d.courses} {d.courses === 1 ? 'curso' : 'cursos'} · custo de vida estimado {formatMoneyShort(d.weeklyLivingBRL)}/semana
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="caption" color={colors.textSubtle}>
                      {q.weeks} semanas desde
                    </Text>
                    <Text variant="bodyStrong">{formatMoneyShort(d.fromBRL)}</Text>
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      ) : (
        <>
          <SortTabs<CourseSort>
            value={sort}
            onChange={setSort}
            options={[
              { key: 'recommended', label: 'Destaques', value: top('recommended') ? formatMoneyShort(top('recommended')?.totalBRL ?? 0) : '—' },
              { key: 'price', label: 'Menor preço', value: top('price') ? formatMoneyShort(top('price')?.totalBRL ?? 0) : '—' },
              { key: 'small_classes', label: 'Turma menor', value: top('small_classes') ? `até ${top('small_classes')?.school.studentsPerClass} alunos` : '—' },
            ]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {!q.type
              ? EXCHANGE_TYPES.slice(0, 3).map((t) => (
                  <Chip key={t.id} label={t.label} size="sm" onPress={() => update({ type: t.id as ExchangeType })} />
                ))
              : null}
            <Chip label="Com hospedagem" size="sm" icon="bed" selected={!!filters.withAccommodation} onPress={() => setFilters((f) => ({ ...f, withAccommodation: !f.withAccommodation || undefined }))} />
            <Chip label="Permite trabalhar" size="sm" icon="suitcase" selected={!!filters.workRights} onPress={() => setFilters((f) => ({ ...f, workRights: !f.workRights || undefined }))} />
            <Chip label="Manhã" size="sm" selected={filters.schedule === 'manha'} onPress={() => setFilters((f) => ({ ...f, schedule: f.schedule === 'manha' ? undefined : 'manha' }))} />
            <Chip label="Tarde ou noite" size="sm" selected={filters.schedule === 'tarde_noite'} onPress={() => setFilters((f) => ({ ...f, schedule: f.schedule === 'tarde_noite' ? undefined : 'tarde_noite' }))} />
          </ScrollView>
          {list.length === 0 ? (
            <EmptyState icon="search" title="Nenhum curso com esses filtros" message="Mude a duração, o tipo ou tire algum filtro." actionLabel="Ver qualquer destino" onAction={() => update({ city: ANY_CITY })} />
          ) : (
            <View style={{ gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
                  {list.length} {list.length === 1 ? 'curso' : 'cursos'} · preço total para {q.weeks} semanas
                </Text>
                <DemoBadge label="Preços fictícios" />
              </View>
              {list.map((r) => (
                <CourseResultCard key={r.course.id} r={r} month={q.month} />
              ))}
            </View>
          )}
        </>
      )}

      <Sheet visible={edit} onClose={() => setEdit(false)} title="Editar busca">
        <CourseSearchForm
          initial={q}
          onSubmit={(next) => {
            setEdit(false);
            update(next);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardBody: { padding: space.lg, gap: space.md },
  cardHead: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.md,
    padding: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  pkg: { alignItems: 'flex-end', gap: 1 },
  destBody: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  chips: { gap: space.sm, paddingRight: space.lg },
});
