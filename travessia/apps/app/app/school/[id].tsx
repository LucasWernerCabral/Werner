import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ACCOMMODATION_LABEL, exchangeTypeLabel } from '@travessia/shared';
import {
  Badge,
  Card,
  DemoBadge,
  DestinationArt,
  Divider,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Price,
  SchoolLogo,
  Screen,
  Section,
  Text,
  goBack,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { colors, radius, shadow, space } from '../../src/theme';

export default function SchoolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const catalog = useCatalog();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const detail = useAsync(() => repo.catalog.school(id), [id]);
  const favorites = useAsync(() => (user ? repo.favorites.list() : Promise.resolve([])), [user?.id]);
  const isFavorite = !!favorites.data?.some((f) => f.kind === 'school' && f.refId === id);

  const toggleFavorite = useCallback(async () => {
    if (!user) {
      router.push(loginHref(`/school/${id}`));
      return;
    }
    const on = await repo.favorites.toggle('school', id);
    await favorites.reload();
    toast(on ? 'Escola salva nos favoritos' : 'Removida dos favoritos', 'success');
  }, [user, id, favorites, toast]);

  if (detail.loading && !detail.data) return <LoadingState />;
  if (detail.error || !detail.data) return <ErrorState message={detail.error ?? 'Escola não encontrada.'} onRetry={detail.reload} />;

  const { school, city, country, courses, accommodations, fees, policy } = detail.data;

  return (
    <Screen padded={false} contentStyle={{ gap: 0 }}>
      <View>
        <DestinationArt art={city.art} seed={city.id} height={210 + insets.top} radius={0} />
        <View style={[styles.heroBar, { top: insets.top + space.sm }]}>
          <IconButton icon="chevronLeft" label="Voltar" onPress={() => goBack('/explore')} background="rgba(255,255,255,0.92)" />
          <IconButton
            icon="heart"
            label={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            onPress={() => void toggleFavorite()}
            color={isFavorite ? colors.danger : colors.text}
            background="rgba(255,255,255,0.92)"
          />
        </View>
      </View>

      <View style={styles.body}>
        <View style={[styles.identity, shadow.card]}>
          <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <SchoolLogo monogram={school.monogram} color={school.color} size={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="h2">{school.name}</Text>
              <Text variant="small" color={colors.textMuted}>
                {country.flag} {city.name}, {country.name}
              </Text>
            </View>
          </View>
          <View style={styles.facts}>
            {[
              ['fundada em', String(school.founded)],
              ['alunos por turma', `até ${school.studentsPerClass}`],
              ['países na escola', `${school.nationalities}+`],
            ].map(([label, value]) => (
              <View key={label} style={styles.fact}>
                <Text variant="h3">{value}</Text>
                <Text variant="caption" color={colors.textMuted}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="mapPin" size={16} color={colors.textSubtle} />
            <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
              {school.address}
            </Text>
          </View>
        </View>

        <Text variant="body" color={colors.textMuted}>
          {school.description}
        </Text>

        <Section title="O que está incluso">
          <View style={{ gap: space.sm }}>
            {school.included.map((item) => (
              <View key={item} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                <Icon name="checkCircle" size={18} color={colors.accent} />
                <Text variant="body">{item}</Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Cursos" subtitle="Preço por semana; o valor cai em durações mais longas.">
          <View style={{ gap: space.md }}>
            {courses.map((course) => {
              const from = catalog.minWeekly(course);
              return (
                <Card key={course.id} onPress={() => router.push(`/course/${course.id}`)} accessibilityLabel={course.name}>
                  <View style={{ flexDirection: 'row', gap: space.md }}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text variant="bodyStrong">{course.name}</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <Badge label={exchangeTypeLabel(course.type)} tone="primary" />
                        <Badge label={`${course.lessonsPerWeek} aulas/sem.`} />
                        <Badge label={course.schedule} />
                        {course.workRights ? <Badge label="Permite trabalhar" tone="accent" /> : null}
                      </View>
                      <Text variant="caption" color={colors.textMuted}>
                        {course.minWeeks === course.maxWeeks ? `${course.minWeeks} semanas` : `${course.minWeeks} a ${course.maxWeeks} semanas`} · {course.language}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
                      <Price brl={catalog.toBRL(from)} original={from} short suffix="/sem." />
                      <Icon name="chevronRight" size={18} color={colors.textSubtle} />
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        </Section>

        {accommodations.length ? (
          <Section title="Hospedagem">
            <Card padded={false}>
              {accommodations.map((a, i) => (
                <View key={a.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.rowItem}>
                    <Icon name="bed" color={colors.primary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="bodyStrong">{a.name}</Text>
                      <Text variant="caption" color={colors.textMuted}>
                        {ACCOMMODATION_LABEL[a.type]} · quarto {a.room} · {a.meals} · {a.distanceMin} min da escola
                      </Text>
                    </View>
                    <Price brl={catalog.toBRL(a.weekly)} original={a.weekly} short suffix="/sem." />
                  </View>
                </View>
              ))}
            </Card>
          </Section>
        ) : null}

        <Section title="Taxas da escola">
          <Card padded={false}>
            {fees.map((f, i) => (
              <View key={f.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.rowItem}>
                  <View style={{ flex: 1 }}>
                    <Text variant="body">{f.label}</Text>
                    <Text variant="caption" color={colors.textSubtle}>
                      {f.mandatory ? 'Obrigatória' : 'Opcional'} · {f.per === 'week' ? 'por semana' : 'cobrada uma vez'}
                    </Text>
                  </View>
                  <Price brl={catalog.toBRL(f.amount)} original={f.amount} short />
                </View>
              </View>
            ))}
          </Card>
        </Section>

        {policy ? (
          <Section title="Cancelamento e reembolso">
            <Card style={{ gap: space.sm, backgroundColor: colors.surface, borderColor: colors.surface }}>
              <Text variant="bodyStrong">{policy.title}</Text>
              <Text variant="small" color={colors.textMuted}>
                {policy.summary}
              </Text>
            </Card>
          </Section>
        ) : null}

        <View style={{ gap: space.sm }}>
          {school.accreditations.map((a) => (
            <Badge key={a} label={a} icon="shield" tone="accent" />
          ))}
          <DemoBadge label="Escola, preços e vagas fictícios" />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' },
  body: { paddingHorizontal: space.xl, gap: space.xxl, marginTop: -44 },
  identity: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  facts: { flexDirection: 'row', gap: space.sm },
  fact: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md, gap: 2 },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
});
