import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { addDays, formatWeekdayDate, todayISO } from '@travessia/shared';
import {
  Button,
  CalendarSheet,
  Checkbox,
  FieldDivider,
  FieldGroup,
  FieldRow,
  NumberStepper,
  OptionSheet,
  SearchField,
  Segmented,
  Sheet,
  Text,
  type PriceLoader,
} from '../../components';
import { repo } from '../../data';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import { ANYWHERE, type FlightQuery } from './query';

interface Props {
  initial: FlightQuery;
  onSubmit: (q: FlightQuery) => void;
  submitLabel?: string;
  /** No construtor o destino é o do intercâmbio e não muda aqui. */
  lockDestination?: boolean;
  allowAnywhere?: boolean;
  busy?: boolean;
}

type Picker = 'origin' | 'destination' | 'dates' | 'pax' | null;

/** Formulário de busca de voos: origem, destino, datas com preço por dia e passageiros. */
export function FlightSearchForm({ initial, onSubmit, submitLabel = 'Buscar voos', lockDestination, allowAnywhere = true, busy }: Props) {
  const catalog = useCatalog();
  const [q, setQ] = useState<FlightQuery>(initial);
  const [roundTrip, setRoundTrip] = useState(!!initial.ret || !initial.depart);
  const [picker, setPicker] = useState<Picker>(null);
  const [error, setError] = useState<string>();

  const origins = useMemo(
    () => catalog.data.airports.filter((a) => a.country === 'BR').map((a) => ({ value: a.code, label: `${a.city} (${a.code})`, description: a.name })),
    [catalog],
  );
  const destinations = useMemo(() => {
    const list = catalog.destinationCities().map((c) => ({
      value: c.airport,
      label: `${c.name} (${c.airport})`,
      description: catalog.country(c.countryCode)?.name,
      leading: catalog.country(c.countryCode)?.flag,
    }));
    return allowAnywhere ? [{ value: ANYWHERE, label: 'Qualquer lugar', description: 'Veja os destinos mais baratos para as suas datas', leading: '🌍' }, ...list] : list;
  }, [catalog, allowAnywhere]);

  const label = (code: string) => {
    if (code === ANYWHERE) return 'Qualquer lugar';
    const a = catalog.airport(code);
    return a ? `${a.city} (${a.code})` : code;
  };

  const priceLoader = useCallback<PriceLoader>(
    (dates, vary, depart) =>
      repo.catalog.flightCalendar(
        {
          origin: q.origin,
          destination: q.destination,
          departDate: vary === 'return' && depart ? depart : q.depart,
          returnDate: vary === 'return' ? undefined : roundTrip ? q.ret ?? addDays(q.depart, 84) : undefined,
          passengers: q.pax,
        },
        dates,
        vary,
      ),
    [q.origin, q.destination, q.depart, q.ret, q.pax, roundTrip],
  );

  const submit = () => {
    if (roundTrip && (!q.ret || q.ret <= q.depart)) {
      setError('Escolha a data de volta.');
      return;
    }
    setError(undefined);
    onSubmit({ ...q, ret: roundTrip ? q.ret : undefined });
  };

  return (
    <View style={{ gap: space.md }}>
      <Segmented
        value={roundTrip ? 'round' : 'oneway'}
        options={[
          { value: 'round', label: 'Ida e volta' },
          { value: 'oneway', label: 'Só ida' },
        ]}
        onChange={(v) => {
          setRoundTrip(v === 'round');
          if (v === 'round' && !q.ret) setQ((x) => ({ ...x, ret: addDays(x.depart, 84) }));
        }}
      />
      <FieldGroup>
        <SearchField icon="plane" label="De" value={label(q.origin)} onPress={() => setPicker('origin')} />
        <FieldDivider />
        <SearchField
          icon="mapPin"
          label="Para"
          value={label(q.destination)}
          onPress={() => (lockDestination ? undefined : setPicker('destination'))}
          hint={lockDestination ? 'Destino do seu intercâmbio' : undefined}
        />
        <FieldDivider />
        <FieldRow>
          <SearchField icon="calendar" label="Ida" value={formatWeekdayDate(q.depart)} onPress={() => setPicker('dates')} flex />
          {roundTrip ? (
            <>
              <FieldDivider vertical />
              <SearchField
                icon="calendar"
                label="Volta"
                value={q.ret ? formatWeekdayDate(q.ret) : undefined}
                placeholder="Escolher"
                onPress={() => setPicker('dates')}
                error={error}
                flex
              />
            </>
          ) : null}
        </FieldRow>
        <FieldDivider />
        <SearchField
          icon="users"
          label="Passageiros e classe"
          value={`${q.pax} ${q.pax === 1 ? 'adulto' : 'adultos'} · Econômica`}
          onPress={() => setPicker('pax')}
        />
      </FieldGroup>
      <Checkbox checked={!!q.direct} onChange={(direct) => setQ((x) => ({ ...x, direct }))} label="Somente voos diretos" />
      <Button label={submitLabel} icon="search" size="lg" loading={busy} onPress={submit} />

      <OptionSheet
        visible={picker === 'origin'}
        onClose={() => setPicker(null)}
        title="De onde você sai?"
        value={q.origin}
        options={origins}
        onChange={(origin) => setQ((x) => ({ ...x, origin }))}
        searchable
      />
      <OptionSheet
        visible={picker === 'destination'}
        onClose={() => setPicker(null)}
        title="Para onde você vai?"
        value={q.destination}
        options={destinations}
        onChange={(destination) => setQ((x) => ({ ...x, destination }))}
        searchable
      />
      <CalendarSheet
        visible={picker === 'dates'}
        onClose={() => setPicker(null)}
        title={roundTrip ? 'Datas de ida e volta' : 'Data de ida'}
        mode={roundTrip ? 'range' : 'single'}
        start={q.depart}
        end={roundTrip ? q.ret : undefined}
        minDate={addDays(todayISO(), 1)}
        priceLoader={q.destination === ANYWHERE ? undefined : priceLoader}
        onConfirm={(depart, ret) => {
          setQ((x) => ({ ...x, depart, ret: roundTrip ? ret : undefined }));
          setError(undefined);
          setPicker(null);
        }}
      />
      <Sheet
        visible={picker === 'pax'}
        onClose={() => setPicker(null)}
        title="Passageiros e classe"
        footer={<Button label="Pronto" onPress={() => setPicker(null)} />}
      >
        <NumberStepper label="Adultos" value={q.pax} onChange={(pax) => setQ((x) => ({ ...x, pax }))} min={1} max={9} suffix={(v) => `${v} ${v === 1 ? 'adulto' : 'adultos'}`} />
        <Text variant="small" color={colors.textMuted}>
          Classe econômica. Quando houver Econômica Plus, ela aparece nos resultados com o preço de cada tarifa.
        </Text>
      </Sheet>
    </View>
  );
}
