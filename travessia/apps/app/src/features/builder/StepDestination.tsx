import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { EXCHANGE_TYPES, formatMonthShort, formatMoneyShort, nextMonths } from '@travessia/shared';
import { Chip, DestinationArt, Icon, NumberStepper, Section, Text } from '../../components';
import { useDebounced } from '../../lib/hooks';
import { useCatalog } from '../../lib/session';
import { colors, radius, space } from '../../theme';
import type { StepProps } from './types';

export function StepDestination({ view, update }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const city = catalog.city(sel.cityId);
  const course = catalog.course(sel.courseId);
  const [country, setCountry] = useState<string | undefined>(city?.countryCode);
  const [weeks, setWeeks] = useState(sel.weeks ?? 12);
  const months = useMemo(() => nextMonths(new Date().toISOString(), 12), []);

  const cities = catalog.destinationCities().filter((c) => !country || c.countryCode === country);
  const fromBRL = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of catalog.destinationCities()) {
      const prices = catalog.schoolsInCity(c.id).flatMap((s) => catalog.coursesOf(s.id)).map((x) => catalog.toBRL(catalog.minWeekly(x)));
      map.set(c.id, Math.min(...prices));
    }
    return map;
  }, [catalog]);

  useEffect(() => setWeeks(sel.weeks ?? 12), [sel.weeks]);
  const debouncedWeeks = useDebounced(weeks, 450);
  useEffect(() => {
    if (debouncedWeeks !== sel.weeks) void update({ weeks: debouncedWeeks });
  }, [debouncedWeeks]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={{ gap: space.xxl }}>
      <Section title="País e cidade">
        <View style={styles.wrap}>
          <Chip label="Todos" size="sm" selected={!country} onPress={() => setCountry(undefined)} />
          {catalog.destinationCountries().map((c) => (
            <Chip key={c.code} size="sm" label={`${c.flag} ${c.name}`} selected={country === c.code} onPress={() => setCountry(c.code)} />
          ))}
        </View>
        <View style={styles.grid}>
          {cities.map((c) => {
            const selected = c.id === sel.cityId;
            return (
              <Pressable
                key={c.id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={c.name}
                onPress={() => (selected ? undefined : void update({ cityId: c.id }))}
                style={({ pressed }) => [styles.cityCard, selected && styles.cityOn, pressed && { opacity: 0.85 }]}
              >
                <DestinationArt art={c.art} seed={c.id} height={72} radius={12} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {catalog.country(c.countryCode)?.flag} {c.name}
                  </Text>
                  {selected ? <Icon name="checkCircle" size={18} color={colors.primary} /> : null}
                </View>
                <Text variant="caption" color={colors.textMuted}>
                  desde {formatMoneyShort(fromBRL.get(c.id) ?? 0)}/sem.
                </Text>
              </Pressable>
            );
          })}
        </View>
        {course && city ? (
          <Text variant="caption" color={colors.textSubtle}>
            Trocar a cidade remove o curso, a passagem e o câmbio já escolhidos.
          </Text>
        ) : null}
      </Section>

      <Section title="Tipo de intercâmbio">
        <View style={styles.wrap}>
          {EXCHANGE_TYPES.map((t) => (
            <Chip key={t.id} label={t.label} selected={sel.type === t.id} onPress={() => void update({ type: sel.type === t.id ? null : t.id })} />
          ))}
        </View>
      </Section>

      <Section title="Quando você quer começar?">
        <View style={styles.wrap}>
          {months.map((m) => (
            <Chip key={m} size="sm" label={formatMonthShort(m)} selected={sel.startMonth === m} onPress={() => void update({ startMonth: m })} />
          ))}
        </View>
      </Section>

      <Section title="Duração" subtitle={course ? `O curso escolhido aceita de ${course.minWeeks} a ${course.maxWeeks} semanas.` : 'Você pode ajustar depois de escolher o curso.'}>
        <NumberStepper
          value={weeks}
          onChange={setWeeks}
          min={course?.minWeeks ?? 1}
          max={course?.maxWeeks ?? 52}
          suffix={(v) => `${v} ${v === 1 ? 'semana' : 'semanas'}`}
        />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cityCard: {
    width: '47.5%',
    padding: space.sm,
    gap: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  cityOn: { borderColor: colors.primary, borderWidth: 2, padding: space.sm - 1, backgroundColor: '#FBFCFF' },
});
