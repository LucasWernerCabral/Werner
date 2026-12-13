import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { exchangeTypeLabel, formatDayMonth, formatMoneyShort, bandFor, type Course } from '@travessia/shared';
import { Badge, Button, Chip, Notice, NumberStepper, RadioCard, SchoolLogo, Section, SkeletonList, Text } from '../../components';
import { repo } from '../../data';
import { useAsync, useDebounced } from '../../lib/hooks';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import type { StepProps } from './types';

export function StepCourse({ view, update, goTo }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const [allTypes, setAllTypes] = useState(!sel.type);
  const city = catalog.city(sel.cityId);
  const selectedCourse = catalog.course(sel.courseId);
  const [weeks, setWeeks] = useState(sel.weeks ?? selectedCourse?.minWeeks ?? 12);

  useEffect(() => setWeeks(sel.weeks ?? 12), [sel.weeks]);
  const debouncedWeeks = useDebounced(weeks, 450);
  useEffect(() => {
    if (selectedCourse && debouncedWeeks !== sel.weeks) void update({ weeks: debouncedWeeks });
  }, [debouncedWeeks]); // eslint-disable-line react-hooks/exhaustive-deps

  const detail = useAsync(() => (sel.courseId ? repo.catalog.course(sel.courseId) : Promise.resolve(null)), [sel.courseId]);

  const groups = useMemo(() => {
    if (!city) return [];
    return catalog
      .schoolsInCity(city.id)
      .map((school) => ({
        school,
        courses: catalog.coursesOf(school.id).filter((c) => allTypes || !sel.type || c.type === sel.type),
      }))
      .filter((g) => g.courses.length);
  }, [catalog, city, allTypes, sel.type]);

  if (!city) {
    return (
      <Notice tone="primary" icon="info" title="Escolha o destino primeiro" action={<Button label="Ir para destino" size="sm" variant="secondary" onPress={() => goTo('destino')} style={{ alignSelf: 'flex-start' }} />}>
        Os cursos disponíveis dependem da cidade.
      </Notice>
    );
  }

  const fits = (c: Course) => !sel.weeks || (sel.weeks >= c.minWeeks && sel.weeks <= c.maxWeeks);
  const dates = (detail.data?.startDates ?? []).filter((d) => !sel.startMonth || d.date.slice(0, 7) >= sel.startMonth).slice(0, 12);

  return (
    <View style={{ gap: space.xxl }}>
      {sel.type ? (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Chip label={`Só ${exchangeTypeLabel(sel.type)}`} size="sm" selected={!allTypes} onPress={() => setAllTypes(false)} />
          <Chip label="Todos os tipos" size="sm" selected={allTypes} onPress={() => setAllTypes(true)} />
        </View>
      ) : null}

      {groups.length === 0 ? (
        <Notice tone="warning" icon="info">
          Nenhum curso deste tipo em {city.name}. Veja todos os tipos ou troque o destino.
        </Notice>
      ) : null}

      {groups.map(({ school, courses }) => (
        <View key={school.id} style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <SchoolLogo monogram={school.monogram} color={school.color} size={32} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {school.name}
            </Text>
          </View>
          {courses.map((c) => {
            const band = bandFor(c, sel.weeks && fits(c) ? sel.weeks : c.minWeeks);
            const weekly = band ? catalog.toBRL(band.weekly) : 0;
            return (
              <RadioCard
                key={c.id}
                selected={c.id === sel.courseId}
                onPress={() => void update({ courseId: c.id })}
                title={c.name}
                description={`${c.lessonsPerWeek} aulas/sem. · ${c.schedule} · ${c.minWeeks === c.maxWeeks ? `${c.minWeeks} semanas` : `${c.minWeeks}–${c.maxWeeks} semanas`}`}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="bodyStrong">{formatMoneyShort(weekly)}</Text>
                    <Text variant="caption" color={colors.textSubtle}>
                      /semana
                    </Text>
                  </View>
                }
              >
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  <Badge label={exchangeTypeLabel(c.type)} tone="primary" />
                  {c.workRights ? <Badge label="Permite trabalhar" tone="accent" /> : null}
                  {!fits(c) ? <Badge label={`Ajusta para ${Math.min(Math.max(sel.weeks ?? 0, c.minWeeks), c.maxWeeks)} sem.`} tone="warning" /> : null}
                </View>
              </RadioCard>
            );
          })}
        </View>
      ))}

      {selectedCourse ? (
        <Section title="Data de início" subtitle={sel.startMonth ? 'A partir do mês escolhido no destino.' : undefined}>
          {detail.loading && !detail.data ? (
            <SkeletonList count={1} height={40} />
          ) : dates.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              {dates.map((d) => (
                <Chip
                  key={d.id}
                  label={formatDayMonth(d.date)}
                  trailing={d.available === 0 ? 'esgotado' : `${d.available} vagas`}
                  selected={d.id === sel.startDateId}
                  disabled={d.available === 0}
                  onPress={() => void update({ startDateId: d.id })}
                />
              ))}
            </ScrollView>
          ) : (
            <Notice tone="warning" icon="calendar">
              Nenhuma data a partir do mês escolhido. Escolha um mês anterior na etapa de destino.
            </Notice>
          )}
        </Section>
      ) : null}

      {selectedCourse && selectedCourse.minWeeks !== selectedCourse.maxWeeks ? (
        <Section title="Duração do curso" subtitle={`De ${selectedCourse.minWeeks} a ${selectedCourse.maxWeeks} semanas; o preço semanal cai em durações maiores.`}>
          <NumberStepper value={weeks} onChange={setWeeks} min={selectedCourse.minWeeks} max={selectedCourse.maxWeeks} suffix={(v) => `${v} semanas`} />
        </Section>
      ) : null}

      {view.issues
        .filter((i) => i.step === 'curso' && i.code !== 'MISSING')
        .map((i) => (
          <Notice key={i.code} tone="danger" icon="alert">
            {i.message}
          </Notice>
        ))}
    </View>
  );
}
