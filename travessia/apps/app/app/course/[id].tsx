import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ACCOMMODATION_LABEL,
  bandFor,
  exchangeTypeLabel,
  formatDayMonth,
  formatMoney,
  pricePlan,
  type PlanView,
} from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  Chip,
  DemoBadge,
  Divider,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  NumberStepper,
  Price,
  RadioCard,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Sheet,
  Text,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { PlanStatusBadge } from '../../src/features/cards';
import { useAction, useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

export default function CourseScreen() {
  const { id, weeks: weeksParam, month } = useLocalSearchParams<{ id: string; weeks?: string; month?: string }>();
  const { user } = useSession();
  const catalog = useCatalog();
  const toast = useToast();
  const detail = useAsync(() => repo.catalog.course(id), [id]);
  const favorites = useAsync(() => (user ? repo.favorites.list() : Promise.resolve([])), [user?.id]);
  const [weeks, setWeeks] = useState(Number(weeksParam) || 12);
  const [startDateId, setStartDateId] = useState<string>();
  const [accommodationId, setAccommodationId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [plans, setPlans] = useState<PlanView[] | null>(null);

  useEffect(() => {
    const d = detail.data;
    if (!d) return;
    setWeeks((w) => Math.min(Math.max(w, d.course.minWeeks), d.course.maxWeeks));
    setStartDateId(
      (s) =>
        s ??
        (month ? d.startDates.find((x) => x.available > 0 && x.date.slice(0, 7) >= month)?.id : undefined) ??
        d.startDates.find((x) => x.available > 0)?.id,
    );
  }, [detail.data]);

  const priced = useMemo(() => {
    const d = detail.data;
    if (!d) return null;
    return pricePlan(
      { cityId: d.city.id, courseId: d.course.id, weeks, startDateId, accommodationId: accommodationId ?? undefined, addonIds: [], skipped: [] },
      catalog,
      { now: new Date(), seatsTaken: (sid) => {
        const s = d.startDates.find((x) => x.id === sid);
        return s ? s.seats - s.available : 0;
      } },
    );
  }, [detail.data, weeks, startDateId, accommodationId, catalog]);

  const isFavorite = !!favorites.data?.some((f) => f.kind === 'course' && f.refId === id);

  const openPicker = useAction(async () => {
    if (!user) {
      router.push(loginHref(`/course/${id}`));
      return;
    }
    const list = await repo.plans.list();
    setPlans(list.filter((p) => p.plan.status !== 'ordered' && p.plan.status !== 'archived'));
    setPicker(true);
  });

  const addTo = useAction(async (planId: string | null) => {
    const d = detail.data;
    if (!d || !startDateId) return;
    const patch = {
      cityId: d.city.id,
      courseId: d.course.id,
      weeks,
      startDateId,
      accommodationId: accommodationId ?? null,
      ...(accommodationId ? {} : { unskip: 'hospedagem' as const }),
    };
    const view = planId ? await repo.plans.update(planId, patch) : await repo.plans.create(patch);
    setPicker(false);
    toast('Curso adicionado ao planejamento', 'success');
    router.push(`/builder/${view.plan.id}?step=${accommodationId ? 'passagens' : 'hospedagem'}`);
  });

  if (detail.loading && !detail.data) return <LoadingState />;
  if (detail.error || !detail.data) return <ErrorState message={detail.error ?? 'Curso não encontrado.'} onRetry={detail.reload} />;

  const { course, school, city, country, accommodations, policy, startDates } = detail.data;
  const band = bandFor(course, weeks);
  const fixedLength = course.minWeeks === course.maxWeeks;
  const chosenStart = startDates.find((d) => d.id === startDateId);

  return (
    <Screen
      header={
        <ScreenHeader
          title={course.name}
          subtitle={`${school.name} · ${city.name}`}
          back={`/school/${school.id}`}
          right={
            <IconButton
              icon="heart"
              label={isFavorite ? 'Remover dos favoritos' : 'Salvar curso'}
              color={isFavorite ? colors.danger : colors.text}
              onPress={async () => {
                if (!user) return router.push(loginHref(`/course/${id}`));
                const on = await repo.favorites.toggle('course', id);
                await favorites.reload();
                toast(on ? 'Curso salvo nos favoritos' : 'Removido dos favoritos', 'success');
              }}
            />
          }
        />
      }
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" color={colors.textMuted}>
              Curso{accommodationId ? ' + hospedagem' : ''} + taxas
            </Text>
            <Text variant="h3" numberOfLines={1}>
              {formatMoney(priced?.totalBRL ?? 0)}
            </Text>
          </View>
          <Button
            label="Adicionar ao plano"
            icon="plus"
            loading={openPicker.loading}
            disabled={!startDateId || !!priced?.issues.length}
            onPress={() => void openPicker.run()}
          />
        </View>
      }
    >
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Badge label={exchangeTypeLabel(course.type)} tone="primary" />
          <Badge label={`${course.lessonsPerWeek} aulas · ${String(course.hoursPerWeek).replace('.', ',')} h/sem.`} />
          <Badge label={`Turno: ${course.schedule}`} />
          <Badge label={`Nível mínimo: ${course.minLevel}`} />
          {course.workRights ? <Badge label="Compatível com trabalho" tone="accent" icon="suitcase" /> : null}
        </View>
        <Text variant="body" color={colors.textMuted}>
          {course.description}
        </Text>
        <View style={{ gap: 6 }}>
          {course.highlights.map((h) => (
            <View key={h} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <Icon name="check" size={16} color={colors.accent} strokeWidth={2.4} />
              <Text variant="small">{h}</Text>
            </View>
          ))}
        </View>
      </View>

      <Section title="Duração" subtitle={fixedLength ? 'Programa com duração fixa.' : `De ${course.minWeeks} a ${course.maxWeeks} semanas.`}>
        {fixedLength ? (
          <Text variant="bodyStrong">{course.minWeeks} semanas</Text>
        ) : (
          <NumberStepper value={weeks} onChange={setWeeks} min={course.minWeeks} max={course.maxWeeks} suffix={(v) => `${v} semanas`} />
        )}
        {band ? (
          <Text variant="small" color={colors.textMuted}>
            {formatMoney(band.weekly.amount, band.weekly.currency)} por semana nesta faixa ({band.fromWeeks}–{band.toWeeks} semanas).
          </Text>
        ) : null}
      </Section>

      <Section title="Data de início" subtitle="Vagas atualizadas a cada contratação.">
        {startDates.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {(startDates.some((d) => !month || d.date.slice(0, 7) >= month) ? startDates.filter((d) => !month || d.date.slice(0, 7) >= month) : startDates).slice(0, 14).map((d) => (
              <Chip
                key={d.id}
                label={formatDayMonth(d.date)}
                trailing={d.available === 0 ? 'esgotado' : `${d.available} vagas`}
                selected={d.id === startDateId}
                disabled={d.available === 0}
                onPress={() => setStartDateId(d.id)}
              />
            ))}
          </ScrollView>
        ) : (
          <Text variant="small" color={colors.textMuted}>
            Sem datas abertas no momento.
          </Text>
        )}
      </Section>

      {accommodations.length ? (
        <Section title="Hospedagem" subtitle="Opcional. Dá para decidir depois no construtor.">
          <View style={{ gap: space.sm }}>
            <RadioCard selected={accommodationId === null} onPress={() => setAccommodationId(null)} title="Sem hospedagem por enquanto" />
            {accommodations.map((a) => (
              <RadioCard
                key={a.id}
                selected={accommodationId === a.id}
                onPress={() => setAccommodationId(a.id)}
                title={a.name}
                description={`${ACCOMMODATION_LABEL[a.type]} · ${a.meals} · ${a.distanceMin} min da escola`}
                right={<Price brl={catalog.toBRL(a.weekly)} original={a.weekly} short suffix="/sem." />}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Resumo de valores" action={<DemoBadge />}>
        <Card style={{ gap: space.xs }}>
          {priced?.items.map((item) => (
            <Row
              key={item.id}
              label={item.title}
              value={<Price brl={item.totalBRL} original={item.original} variant="smallStrong" />}
            />
          ))}
          <Divider spacing={space.sm} />
          <Row label="Total" value={formatMoney(priced?.totalBRL ?? 0)} strong />
          {priced?.issues.map((i) => (
            <Text key={i.code} variant="caption" color={colors.danger}>
              {i.message}
            </Text>
          ))}
          <Text variant="caption" color={colors.textSubtle} style={{ marginTop: space.sm }}>
            Conversão pela taxa de referência demonstrativa ({country.currency} 1 = R$ {catalog.fxRates[country.currency].toFixed(2).replace('.', ',')}).
            {chosenStart ? ` Início em ${formatDayMonth(chosenStart.date)}.` : ''}
          </Text>
        </Card>
      </Section>

      {policy ? (
        <Card style={{ gap: space.xs, backgroundColor: colors.surface, borderColor: colors.surface }}>
          <Text variant="smallStrong">{policy.title}</Text>
          <Text variant="small" color={colors.textMuted}>
            {policy.summary}
          </Text>
        </Card>
      ) : null}

      <Sheet
        visible={picker}
        onClose={() => setPicker(false)}
        title="Adicionar a qual planejamento?"
        subtitle={`${course.name} · ${weeks} semanas`}
        footer={<Button label="Criar novo planejamento" icon="plus" loading={addTo.loading} onPress={() => void addTo.run(null)} />}
      >
        {plans?.length ? (
          plans.map((v) => {
            const sameCity = !v.plan.selections.cityId || v.plan.selections.cityId === city.id;
            const replaces = v.plan.selections.courseId && v.plan.selections.courseId !== course.id;
            return (
              <Card key={v.plan.id} onPress={() => void addTo.run(v.plan.id)} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {v.plan.name}
                  </Text>
                  <PlanStatusBadge status={v.plan.status} />
                </View>
                {!sameCity ? (
                  <Text variant="caption" color={colors.warning}>
                    Troca o destino para {city.name}: passagem e câmbio escolhidos serão removidos.
                  </Text>
                ) : replaces ? (
                  <Text variant="caption" color={colors.warning}>
                    Substitui o curso escolhido neste planejamento.
                  </Text>
                ) : (
                  <Text variant="caption" color={colors.textMuted}>
                    {v.plan.items.length} {v.plan.items.length === 1 ? 'item' : 'itens'} · {formatMoney(v.plan.totalBRL)}
                  </Text>
                )}
              </Card>
            );
          })
        ) : (
          <Text variant="small" color={colors.textMuted}>
            Você ainda não tem planejamentos abertos. Crie um novo para continuar.
          </Text>
        )}
        {addTo.error ? (
          <Text variant="caption" color={colors.danger}>
            {addTo.error}
          </Text>
        ) : null}
      </Sheet>
    </Screen>
  );
}
