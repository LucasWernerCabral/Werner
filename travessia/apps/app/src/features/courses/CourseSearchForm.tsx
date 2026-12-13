import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { EXCHANGE_TYPES, exchangeTypeLabel, formatMonth, formatMonthShort, nextMonths, type ExchangeType } from '@travessia/shared';
import { Button, Chip, FieldDivider, FieldGroup, FieldRow, NumberStepper, OptionSheet, SearchField, Sheet } from '../../components';
import { useCatalog } from '../../lib/session';
import { space } from '../../theme';

export interface CourseQuery {
  /** Id da cidade ou 'any' (qualquer destino). */
  city: string;
  type?: ExchangeType;
  month: string;
  weeks: number;
}

export const ANY_CITY = 'any';
const WEEK_PRESETS = [4, 8, 12, 24, 25, 36];

export function courseHref(q: CourseQuery): string {
  const p = new URLSearchParams({ city: q.city, month: q.month, weeks: String(q.weeks) });
  if (q.type) p.set('type', q.type);
  return `/search/courses?${p.toString()}`;
}

export function readCourseQuery(params: Record<string, string | undefined>): CourseQuery {
  const months = nextMonths(new Date().toISOString(), 12);
  return {
    city: params.city || ANY_CITY,
    type: (params.type as ExchangeType) || undefined,
    month: params.month || months[2] || months[0] || '',
    weeks: Math.min(104, Math.max(1, Number(params.weeks) || 12)),
  };
}

type Picker = 'city' | 'type' | 'month' | 'weeks' | null;

/** Busca de intercâmbio: destino (ou qualquer destino), tipo, início e duração. */
export function CourseSearchForm({ initial, onSubmit, submitLabel = 'Buscar intercâmbio' }: { initial: CourseQuery; onSubmit: (q: CourseQuery) => void; submitLabel?: string }) {
  const catalog = useCatalog();
  const [q, setQ] = useState(initial);
  const [picker, setPicker] = useState<Picker>(null);
  const months = useMemo(() => nextMonths(new Date().toISOString(), 12), []);
  const cities = useMemo(
    () => [
      { value: ANY_CITY, label: 'Qualquer destino', description: 'Compare as cidades pelo menor preço', leading: '🌍' },
      ...catalog.destinationCities().map((c) => ({
        value: c.id,
        label: c.name,
        description: catalog.country(c.countryCode)?.name,
        leading: catalog.country(c.countryCode)?.flag,
      })),
    ],
    [catalog],
  );
  const city = catalog.city(q.city);

  return (
    <View style={{ gap: space.md }}>
      <FieldGroup>
        <SearchField
          icon="mapPin"
          label="Para onde?"
          value={city ? `${catalog.country(city.countryCode)?.flag ?? ''} ${city.name}, ${catalog.country(city.countryCode)?.name ?? ''}` : 'Qualquer destino'}
          onPress={() => setPicker('city')}
        />
        <FieldDivider />
        <SearchField icon="graduation" label="Tipo de intercâmbio" value={q.type ? exchangeTypeLabel(q.type) : 'Qualquer tipo'} onPress={() => setPicker('type')} />
        <FieldDivider />
        <FieldRow>
          <SearchField icon="calendar" label="Início" value={formatMonthShort(q.month)} onPress={() => setPicker('month')} flex />
          <FieldDivider vertical />
          <SearchField icon="clock" label="Duração" value={`${q.weeks} ${q.weeks === 1 ? 'semana' : 'semanas'}`} onPress={() => setPicker('weeks')} flex />
        </FieldRow>
      </FieldGroup>
      <Button label={submitLabel} icon="search" size="lg" onPress={() => onSubmit(q)} />

      <OptionSheet visible={picker === 'city'} onClose={() => setPicker(null)} title="Para onde você quer ir?" value={q.city} options={cities} onChange={(c) => setQ((x) => ({ ...x, city: c }))} searchable />
      <OptionSheet
        visible={picker === 'type'}
        onClose={() => setPicker(null)}
        title="Tipo de intercâmbio"
        value={q.type ?? 'all'}
        options={[{ value: 'all', label: 'Qualquer tipo' }, ...EXCHANGE_TYPES.map((t) => ({ value: t.id, label: t.label }))]}
        onChange={(t) => setQ((x) => ({ ...x, type: t === 'all' ? undefined : (t as ExchangeType) }))}
      />
      <OptionSheet
        visible={picker === 'month'}
        onClose={() => setPicker(null)}
        title="Quando você quer começar?"
        value={q.month}
        options={months.map((m) => ({ value: m, label: formatMonth(m) }))}
        onChange={(month) => setQ((x) => ({ ...x, month }))}
      />
      <Sheet visible={picker === 'weeks'} onClose={() => setPicker(null)} title="Duração do intercâmbio" footer={<Button label="Pronto" onPress={() => setPicker(null)} />}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {WEEK_PRESETS.map((w) => (
            <Chip key={w} label={`${w} semanas`} selected={q.weeks === w} onPress={() => setQ((x) => ({ ...x, weeks: w }))} />
          ))}
        </View>
        <NumberStepper value={q.weeks} onChange={(weeks) => setQ((x) => ({ ...x, weeks }))} min={1} max={52} suffix={(v) => `${v} ${v === 1 ? 'semana' : 'semanas'}`} />
      </Sheet>
    </View>
  );
}
