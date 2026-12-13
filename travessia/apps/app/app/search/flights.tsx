import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  DAY_PERIODS,
  addDays,
  daysBetween,
  errorMessage,
  filterFlights,
  formatDayMonth,
  formatDuration,
  formatMoneyCompact,
  formatMoneyShort,
  priceBands,
  sortFlights,
  sortSummaries,
  todayISO,
  weekdayShort,
  type DayPeriod,
  type FlightOffer,
  type FlightPaymentMode,
  type FlightSort,
} from '@travessia/shared';
import {
  Button,
  CalendarSheet,
  Card,
  Checkbox,
  Chip,
  DemoBadge,
  DestinationArt,
  EmptyState,
  ErrorState,
  Icon,
  Screen,
  SearchSummary,
  Sheet,
  SkeletonList,
  SortTabs,
  Text,
  goBack,
  useToast,
  type PriceLoader,
} from '../../src/components';
import { repo } from '../../src/data';
import { FlightCard, type FlightHighlight } from '../../src/features/flights/FlightCard';
import { FlightSearchForm } from '../../src/features/flights/FlightSearchForm';
import { PaymentChooser } from '../../src/features/flights/PaymentChooser';
import { ANYWHERE, flightHref, readFlightQuery, toSearchParams, type FlightQuery } from '../../src/features/flights/query';
import { AddToPlanSheet } from '../../src/features/plans/AddToPlanSheet';
import { useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { useLightStatusBar } from '../../src/lib/statusbar';
import { colors, radius, space } from '../../src/theme';

interface Filters {
  direct: boolean;
  baggage: boolean;
  milesOnly: boolean;
  airlines: string[];
  periods: DayPeriod[];
}

export default function FlightResultsScreen() {
  useLightStatusBar();
  const params = useLocalSearchParams<Record<string, string>>();
  const q = useMemo(() => readFlightQuery(params), [params]);
  const key = flightHref(q);
  const catalog = useCatalog();
  const { user } = useSession();
  const toast = useToast();

  const [sort, setSort] = useState<FlightSort>('best');
  const [filters, setFilters] = useState<Filters>({ direct: !!q.direct, baggage: false, milesOnly: false, airlines: [], periods: [] });
  const [sheet, setSheet] = useState<'edit' | 'calendar' | 'airlines' | 'periods' | null>(null);
  const [chosen, setChosen] = useState<FlightOffer | null>(null);
  const [payment, setPayment] = useState<FlightPaymentMode>('cash');
  const [saving, setSaving] = useState(false);
  const stripRef = useRef<ScrollView>(null);

  const anywhere = q.destination === ANYWHERE;
  const originAirport = catalog.airport(q.origin);
  const destCity = catalog.cityByAirport(q.destination);
  const tripDays = q.ret ? daysBetween(q.depart, q.ret) : undefined;

  const offers = useAsync(() => (anywhere ? Promise.resolve([]) : repo.catalog.searchFlights(toSearchParams(q))), [key]);

  const stripDates = useMemo(() => {
    const min = addDays(todayISO(), 1);
    return [-3, -2, -1, 0, 1, 2, 3].map((d) => addDays(q.depart, d)).filter((d) => d >= min);
  }, [q.depart]);
  const strip = useAsync(
    () => (anywhere ? Promise.resolve([]) : repo.catalog.flightCalendar(toSearchParams(q), stripDates, 'depart')),
    [key],
  );

  const ranking = useAsync(async () => {
    if (!anywhere) return [];
    const list = await Promise.all(
      catalog.destinationCities().map(async (city) => {
        const found = await repo.catalog.searchFlights(toSearchParams(q, city.airport)).catch(() => []);
        return { city, minBRL: found.length ? Math.min(...found.map((o) => o.totalBRL)) : null };
      }),
    );
    return list.filter((x) => x.minBRL !== null).sort((a, b) => (a.minBRL ?? 0) - (b.minBRL ?? 0));
  }, [key]);

  const base = useMemo(
    () =>
      filterFlights(offers.data ?? [], {
        directOnly: filters.direct,
        baggageOnly: filters.baggage,
        milesOnly: filters.milesOnly,
        airlines: filters.airlines,
        departPeriods: filters.periods,
      }),
    [offers.data, filters],
  );
  const list = useMemo(() => sortFlights(base, sort), [base, sort]);
  const summary = useMemo(() => sortSummaries(base), [base]);
  const highlights = useMemo(() => {
    const map = new Map<string, FlightHighlight[]>();
    const add = (o: FlightOffer | undefined, h: FlightHighlight) => o && map.set(o.id, [...(map.get(o.id) ?? []), h]);
    add(sortFlights(base, 'best')[0], 'best');
    add(sortFlights(base, 'price')[0], 'cheapest');
    add(sortFlights(base, 'duration')[0], 'fastest');
    return map;
  }, [base]);
  const airlines = useMemo(() => [...new Map((offers.data ?? []).map((o) => [o.airlineCode, o.airlineName])).entries()], [offers.data]);
  const stripBands = useMemo(() => priceBands(strip.data ?? []), [strip.data]);

  const update = (next: Partial<FlightQuery>) => {
    const merged = { ...q, ...next };
    router.setParams({
      origin: merged.origin,
      destination: merged.destination,
      depart: merged.depart,
      ret: merged.ret,
      pax: String(merged.pax),
      direct: merged.direct ? '1' : undefined,
      planId: merged.planId,
    });
  };

  const priceLoader = useCallback<PriceLoader>(
    (dates, vary, depart) =>
      repo.catalog.flightCalendar({ ...toSearchParams(q), departDate: vary === 'return' && depart ? depart : q.depart, returnDate: vary === 'return' ? undefined : q.ret }, dates, vary),
    [q],
  );

  const select = (offer: FlightOffer) => {
    if (!user) {
      router.push(loginHref(key));
      return;
    }
    setPayment('cash');
    setChosen(offer);
  };

  const confirmInPlan = async () => {
    if (!chosen || !q.planId) return;
    setSaving(true);
    try {
      await repo.plans.update(q.planId, { flightSearch: toSearchParams(q), flightId: chosen.id, flightPayment: payment });
      toast('Passagem escolhida', 'success');
      setChosen(null);
      if (router.canGoBack()) router.back();
      else router.replace(`/builder/${q.planId}?step=passagens`);
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      setSaving(false);
    }
  };

  const activeFilters = [filters.direct, filters.baggage, filters.milesOnly, filters.airlines.length > 0, filters.periods.length > 0].filter(Boolean).length;
  const title = `${originAirport?.city ?? q.origin} → ${anywhere ? 'Qualquer lugar' : destCity?.name ?? q.destination}`;
  const subtitle = `${formatDayMonth(q.depart)}${q.ret ? ` – ${formatDayMonth(q.ret)}` : ' · só ida'} · ${q.pax} ${q.pax === 1 ? 'adulto' : 'adultos'} · Econômica`;

  return (
    <Screen
      headerBackground={colors.navy}
      header={<SearchSummary title={title} subtitle={subtitle} onBack={() => goBack(q.planId ? `/builder/${q.planId}?step=passagens` : '/')} onEdit={() => setSheet('edit')} />}
      contentStyle={{ gap: space.lg }}
    >
      {anywhere ? (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="h3" style={{ flex: 1 }}>
              Destinos mais baratos para as suas datas
            </Text>
            <DemoBadge label="Fictício" />
          </View>
          {ranking.loading && !ranking.data ? (
            <SkeletonList count={4} height={84} />
          ) : (
            (ranking.data ?? []).map(({ city, minBRL }, i) => (
              <Card key={city.id} padded={false} onPress={() => update({ destination: city.airport })} accessibilityLabel={`${city.name}, desde ${formatMoneyShort(minBRL ?? 0)}`}>
                <View style={styles.destRow}>
                  <View style={{ width: 88 }}>
                    <DestinationArt art={city.art} seed={city.id} height={72} radius={0} />
                  </View>
                  <View style={{ flex: 1, paddingVertical: space.sm, gap: 2 }}>
                    <Text variant="bodyStrong">
                      {catalog.country(city.countryCode)?.flag} {city.name}
                    </Text>
                    <Text variant="caption" color={colors.textMuted}>
                      {catalog.country(city.countryCode)?.name} · {city.airport}
                    </Text>
                    {i === 0 ? <Text variant="caption" color={colors.priceLow}>Mais barato agora</Text> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', paddingRight: space.lg }}>
                    <Text variant="caption" color={colors.textSubtle}>
                      desde
                    </Text>
                    <Text variant="bodyStrong">{formatMoneyShort(minBRL ?? 0)}</Text>
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      ) : (
        <>
          <ScrollView
            ref={stripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
            onLayout={() => {
              const idx = stripDates.indexOf(q.depart);
              if (idx > 1) stripRef.current?.scrollTo({ x: (idx - 1) * 100, animated: false });
            }}
          >
            {stripDates.map((d) => {
              const day = strip.data?.find((x) => x.date === d);
              const on = d === q.depart;
              const band = stripBands.get(d);
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Ida em ${formatDayMonth(d)}${day?.minBRL ? `, desde ${formatMoneyShort(day.minBRL)}` : ''}`}
                  onPress={() => update({ depart: d, ret: tripDays !== undefined ? addDays(d, tripDays) : undefined })}
                  style={[styles.stripDay, on && styles.stripDayOn]}
                >
                  <Text variant="caption" color={on ? colors.primary : colors.textMuted}>
                    {weekdayShort(d)} {formatDayMonth(d)}
                  </Text>
                  <Text variant="smallStrong" color={band === 'low' ? colors.priceLow : colors.text}>
                    {day?.minBRL ? formatMoneyCompact(day.minBRL) : '—'}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable accessibilityRole="button" onPress={() => setSheet('calendar')} style={[styles.stripDay, styles.calendarBtn]}>
              <Icon name="calendar" size={18} color={colors.primary} />
              <Text variant="caption" color={colors.primary}>
                Calendário
              </Text>
            </Pressable>
          </ScrollView>

          <SortTabs<FlightSort>
            value={sort}
            onChange={setSort}
            options={[
              { key: 'best', label: 'Melhor', value: summary.best ? formatMoneyShort(summary.best.priceBRL) : '—', detail: summary.best ? formatDuration(summary.best.durationMin) : undefined },
              { key: 'price', label: 'Mais barato', value: summary.price ? formatMoneyShort(summary.price.priceBRL) : '—', detail: summary.price ? formatDuration(summary.price.durationMin) : undefined },
              { key: 'duration', label: 'Mais rápido', value: summary.duration ? formatMoneyShort(summary.duration.priceBRL) : '—', detail: summary.duration ? formatDuration(summary.duration.durationMin) : undefined },
            ]}
          />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label="Diretos" size="sm" selected={filters.direct} onPress={() => setFilters((f) => ({ ...f, direct: !f.direct }))} />
            <Chip label="Com bagagem" size="sm" icon="luggage" selected={filters.baggage} onPress={() => setFilters((f) => ({ ...f, baggage: !f.baggage }))} />
            <Chip label="Pagar com milhas" size="sm" icon="sparkle" selected={filters.milesOnly} onPress={() => setFilters((f) => ({ ...f, milesOnly: !f.milesOnly }))} />
            <Chip
              label={filters.airlines.length ? `Companhias (${filters.airlines.length})` : 'Companhias'}
              size="sm"
              icon="chevronDown"
              selected={filters.airlines.length > 0}
              onPress={() => setSheet('airlines')}
            />
            <Chip
              label={filters.periods.length ? `Horário (${filters.periods.length})` : 'Horário da ida'}
              size="sm"
              icon="clock"
              selected={filters.periods.length > 0}
              onPress={() => setSheet('periods')}
            />
            {activeFilters ? (
              <Chip label="Limpar" size="sm" onPress={() => setFilters({ direct: false, baggage: false, milesOnly: false, airlines: [], periods: [] })} />
            ) : null}
          </ScrollView>

          {offers.loading && !offers.data ? (
            <SkeletonList count={3} height={230} />
          ) : offers.error ? (
            <ErrorState message={offers.error} onRetry={offers.reload} />
          ) : list.length === 0 ? (
            <EmptyState icon="plane" title="Nenhum voo com esses filtros" message="Tire algum filtro ou veja outras datas no calendário." actionLabel="Abrir calendário" onAction={() => setSheet('calendar')} />
          ) : (
            <View style={{ gap: space.md, opacity: offers.loading ? 0.6 : 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
                  {list.length} {list.length === 1 ? 'voo' : 'voos'} · preço total {q.ret ? 'ida e volta' : 'só ida'}, com taxas
                </Text>
                <DemoBadge label="Voos fictícios" />
              </View>
              {sort === 'best' ? (
                <Text variant="caption" color={colors.textSubtle}>
                  Melhor opção equilibra preço e duração da viagem.
                </Text>
              ) : null}
              {list.map((o) => (
                <FlightCard key={o.id} offer={o} highlights={highlights.get(o.id)} onSelect={() => select(o)} />
              ))}
            </View>
          )}
        </>
      )}

      <Sheet visible={sheet === 'edit'} onClose={() => setSheet(null)} title="Editar busca">
        <FlightSearchForm
          initial={q}
          lockDestination={!!q.planId}
          allowAnywhere={!q.planId}
          onSubmit={(next) => {
            setSheet(null);
            update(next);
          }}
        />
      </Sheet>
      <CalendarSheet
        visible={sheet === 'calendar'}
        onClose={() => setSheet(null)}
        title={q.ret ? 'Datas de ida e volta' : 'Data de ida'}
        mode={q.ret ? 'range' : 'single'}
        start={q.depart}
        end={q.ret}
        minDate={addDays(todayISO(), 1)}
        priceLoader={priceLoader}
        onConfirm={(depart, ret) => {
          setSheet(null);
          update({ depart, ret });
        }}
      />
      <Sheet visible={sheet === 'airlines'} onClose={() => setSheet(null)} title="Companhias aéreas" footer={<Button label="Ver voos" onPress={() => setSheet(null)} />}>
        {airlines.map(([code, name]) => (
          <Checkbox
            key={code}
            checked={filters.airlines.includes(code)}
            onChange={(on) => setFilters((f) => ({ ...f, airlines: on ? [...f.airlines, code] : f.airlines.filter((c) => c !== code) }))}
            label={name}
            description={catalog.loyaltyProgram(catalog.airline(code)?.programId)?.name ? `Aceita milhas ${catalog.loyaltyProgram(catalog.airline(code)?.programId)?.name}` : 'Sem resgate com milhas no app'}
          />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'periods'} onClose={() => setSheet(null)} title="Horário de saída da ida" footer={<Button label="Ver voos" onPress={() => setSheet(null)} />}>
        {DAY_PERIODS.map((p) => (
          <Checkbox
            key={p.id}
            checked={filters.periods.includes(p.id)}
            onChange={(on) => setFilters((f) => ({ ...f, periods: on ? [...f.periods, p.id] : f.periods.filter((x) => x !== p.id) }))}
            label={p.label}
            description={p.range}
          />
        ))}
      </Sheet>

      {q.planId ? (
        <Sheet
          visible={!!chosen}
          onClose={() => setChosen(null)}
          title="Como você quer pagar a passagem?"
          subtitle={chosen ? `${chosen.airlineName} · ${title}` : undefined}
          footer={<Button label="Confirmar passagem" loading={saving} onPress={() => void confirmInPlan()} />}
        >
          {chosen ? <PaymentChooser offer={chosen} value={payment} onChange={setPayment} /> : null}
        </Sheet>
      ) : (
        <AddToPlanSheet
          visible={!!chosen}
          onClose={() => setChosen(null)}
          title="Adicionar passagem ao intercâmbio"
          subtitle={chosen ? `${chosen.airlineName} · ${title}` : undefined}
          cityId={destCity?.id}
          patch={{ flightSearch: toSearchParams(q), flightId: chosen?.id ?? null, flightPayment: payment }}
          onDone={(view) => {
            setChosen(null);
            toast('Passagem adicionada ao intercâmbio', 'success');
            router.push(`/builder/${view.plan.id}?step=passagens`);
          }}
        >
          {chosen ? (
            <>
              <Text variant="smallStrong" color={colors.textMuted}>
                Forma de pagamento da passagem
              </Text>
              <PaymentChooser offer={chosen} value={payment} onChange={setPayment} />
            </>
          ) : null}
        </AddToPlanSheet>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  destRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  strip: { gap: space.sm, paddingRight: space.lg },
  stripDay: {
    minWidth: 92,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    gap: 2,
  },
  stripDayOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  calendarBtn: { minWidth: 84, justifyContent: 'center', borderStyle: 'dashed', borderColor: colors.primary },
  chips: { gap: space.sm, paddingRight: space.lg },
});
