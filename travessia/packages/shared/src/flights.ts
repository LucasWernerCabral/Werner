/**
 * Resultados DEMONSTRATIVOS de passagens: gerados de forma determinística a partir dos parâmetros.
 * Na integração real, este gerador é substituído por um adaptador `FlightSearchProvider`.
 */
import type { Catalog } from './catalog';
import { addDays, addMinutes, daysBetween, parseISODate } from './dates';
import { DomainError } from './errors';
import { hashString, randInt, seededRandom, pick } from './random';
import { QUOTE_TTL_MIN } from './pricing';
import type { Airline, FlightLeg, FlightOffer, FlightSearchParams, FlightSegment, PaymentOption } from './types';

type Region = 'europe' | 'north_america' | 'oceania';

const REGION: Record<string, Region> = {
  DUB: 'europe', LHR: 'europe', MLA: 'europe', LIS: 'europe',
  YYZ: 'north_america', YVR: 'north_america',
  SYD: 'oceania', AKL: 'oceania',
};

const GATEWAYS = new Set(['GRU', 'GIG']);
const DIRECT = new Set(['GRU-LIS', 'GIG-LIS', 'GRU-LHR', 'GRU-YYZ']);
const HUBS: Record<Region, string[]> = {
  europe: ['LIS', 'MAD', 'CDG', 'AMS', 'FRA'],
  north_america: ['MIA', 'JFK', 'PTY'],
  oceania: ['SCL', 'DOH'],
};
const BASE_ROUND_TRIP: Record<Region, number> = { europe: 520_000, north_america: 470_000, oceania: 990_000 };
const AIRLINE_FACTOR: Record<string, number> = { ATL: 1.0, AVS: 0.88, BOR: 1.08, AUS: 0.95 };
const FLIGHT_PREFIX: Record<string, string> = { ATL: 'AT', AVS: 'AV', BOR: 'BO', AUS: 'AW' };

const INTERNATIONAL = new Set([...Object.keys(REGION), ...HUBS.europe, ...HUBS.north_america, ...HUBS.oceania]);

/** Duração aproximada de um trecho, em minutos (valores demonstrativos). */
function segmentMinutes(from: string, to: string, region: Region, rand: () => number): number {
  const fromIntl = INTERNATIONAL.has(from);
  const toIntl = INTERNATIONAL.has(to);
  if (!fromIntl && !toIntl) return randInt(rand, 120, 210);
  if (fromIntl !== toIntl) {
    const foreign = fromIntl ? from : to;
    if (region === 'europe') return randInt(rand, 610, 720);
    if (region === 'north_america') return foreign === 'YYZ' ? randInt(rand, 590, 640) : randInt(rand, 500, 580);
    return foreign === 'SCL' ? randInt(rand, 230, 260) : randInt(rand, 850, 900);
  }
  if (region === 'oceania') return randInt(rand, 760, 900);
  if (region === 'north_america') return from === 'YVR' || to === 'YVR' ? randInt(rand, 330, 380) : randInt(rand, 170, 220);
  return randInt(rand, 110, 210);
}

function buildLeg(path: string[], date: string, region: Region, rand: () => number, prefix: string): FlightLeg {
  const segments: FlightSegment[] = [];
  let cursor = `${date}T${String(randInt(rand, 6, 22)).padStart(2, '0')}:${pick(rand, ['05', '20', '35', '50'])}:00.000Z`;
  const startedAt = cursor;
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i] as string;
    const to = path[i + 1] as string;
    const minutes = segmentMinutes(from, to, region, rand);
    const arriveAt = addMinutes(cursor, minutes);
    segments.push({ from, to, departAt: cursor, arriveAt, flightNumber: `${prefix} ${randInt(rand, 100, 9899)}` });
    cursor = addMinutes(arriveAt, randInt(rand, 75, 230));
  }
  const last = segments.at(-1);
  const durationMin = last ? Math.round((new Date(last.arriveAt).getTime() - new Date(startedAt).getTime()) / 60_000) : 0;
  return { segments, durationMin, stops: Math.max(0, segments.length - 1) };
}

function routePaths(origin: string, destination: string, region: Region, rand: () => number): string[][] {
  const viaGateway = GATEWAYS.has(origin) ? [origin] : [origin, 'GRU'];
  const gateway = viaGateway.at(-1) as string;
  const paths: string[][] = [];
  if (DIRECT.has(`${gateway}-${destination}`)) paths.push([...viaGateway, destination]);
  const hubs = HUBS[region].filter((h) => h !== destination);
  const hubA = pick(rand, hubs);
  const hubB = pick(rand, hubs.filter((h) => h !== hubA).length ? hubs.filter((h) => h !== hubA) : hubs);
  paths.push([...viaGateway, hubA, destination]);
  paths.push([...viaGateway, hubB, destination]);
  return paths;
}

export function validateFlightSearch(params: FlightSearchParams, catalog: Catalog, now: Date): void {
  const codes = new Set(catalog.data.airports.map((a) => a.code));
  if (!codes.has(params.origin)) throw new DomainError('VALIDATION', 'Aeroporto de origem inválido.');
  if (!REGION[params.destination]) throw new DomainError('VALIDATION', 'Destino sem rotas disponíveis nesta demonstração.');
  if (params.passengers < 1 || params.passengers > 9) throw new DomainError('VALIDATION', 'Informe de 1 a 9 passageiros.');
  const today = now.toISOString().slice(0, 10);
  if (params.departDate < today) throw new DomainError('VALIDATION', 'A data de ida já passou.');
  if (params.returnDate && params.returnDate <= params.departDate) {
    throw new DomainError('VALIDATION', 'A volta precisa ser depois da ida.');
  }
}

export function generateFlightOffers(params: FlightSearchParams, catalog: Catalog, now: Date): FlightOffer[] {
  validateFlightSearch(params, catalog, now);
  const region = REGION[params.destination] as Region;
  const key = `${params.origin}|${params.destination}|${params.departDate}|${params.returnDate ?? ''}`;
  const rand = seededRandom(key);
  const month = parseISODate(params.departDate).getUTCMonth() + 1;
  const season = [12, 1, 7].includes(month) ? 1.15 : 1;
  const quotedAt = now.toISOString();
  const expiresAt = addMinutes(quotedAt, QUOTE_TTL_MIN.flight);
  const offers: FlightOffer[] = [];

  catalog.data.airlines.forEach((airline: Airline) => {
    const paths = routePaths(params.origin, params.destination, region, rand);
    const variants = paths.slice(0, randInt(rand, 2, Math.min(3, paths.length)));
    variants.forEach((path, idx) => {
      const prefix = FLIGHT_PREFIX[airline.code] ?? airline.code.slice(0, 2);
      const outbound = buildLeg(path, params.departDate, region, rand, prefix);
      const inbound = params.returnDate
        ? buildLeg([...path].reverse(), params.returnDate, region, rand, prefix)
        : undefined;
      const baggage = rand() > 0.45;
      const plus = idx === 2 && rand() > 0.5;
      const stopsFactor = outbound.stops === 0 ? 1.22 : outbound.stops === 1 ? 1 : 0.9;
      const perPax =
        BASE_ROUND_TRIP[region] *
        (inbound ? 1 : 0.62) *
        (AIRLINE_FACTOR[airline.code] ?? 1) *
        stopsFactor *
        (baggage ? 1.08 : 1) *
        (plus ? 1.45 : 1) *
        season *
        (0.92 + rand() * 0.18);
      const totalBRL = Math.round((perPax * params.passengers) / 1000) * 1000 - 10;
      const program = catalog.loyaltyProgram(airline.programId);
      const paymentOptions: PaymentOption[] = ['pix', 'card'];
      if (program) paymentOptions.push('miles');
      offers.push({
        id: `flt_${hashString(`${key}|${airline.code}|${idx}|${params.passengers}`).toString(36)}`,
        airlineCode: airline.code,
        airlineName: airline.name,
        partnerId: airline.partnerId,
        outbound,
        inbound,
        passengers: params.passengers,
        baggageIncluded: baggage,
        fareClass: plus ? 'Econômica Plus' : 'Econômica',
        totalBRL,
        miles: program ? milesPricing(totalBRL, program.id, program.name, plus) : undefined,
        paymentOptions,
        quotedAt,
        expiresAt,
        isDemo: true,
      });
    });
  });

  return offers.sort((a, b) => a.totalBRL - b.totalBRL);
}

/**
 * Tabela DEMONSTRATIVA de resgate: taxas de embarque em reais (~9% do valor) e milhas pelo restante.
 * Milhas + dinheiro usa metade das milhas e cobra o complemento em reais.
 */
export const DEMO_MILES = { taxesShare: 0.09, centsPerMile: 2.8, mixedCentsPerMile: 3.4, plusFactor: 1.25 } as const;

const roundTo = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

export function milesPricing(totalBRL: number, programId: string, programName: string, plus = false) {
  const taxesBRL = roundTo(totalBRL * DEMO_MILES.taxesShare, 1000);
  const fare = Math.max(totalBRL - taxesBRL, 0);
  const fullMiles = roundTo((fare / DEMO_MILES.centsPerMile) * (plus ? DEMO_MILES.plusFactor : 1), 1000);
  const mixedMiles = roundTo(fullMiles / 2, 1000);
  const mixedCashBRL = taxesBRL + roundTo((fullMiles - mixedMiles) * DEMO_MILES.mixedCentsPerMile, 1000);
  return { programId, programName, fullMiles, taxesBRL, mixedMiles, mixedCashBRL };
}

export type FlightSort = 'best' | 'price' | 'duration';
export type DayPeriod = 'madrugada' | 'manha' | 'tarde' | 'noite';

export const DAY_PERIODS: { id: DayPeriod; label: string; range: string; from: number; to: number }[] = [
  { id: 'madrugada', label: 'Madrugada', range: '00h–06h', from: 0, to: 6 },
  { id: 'manha', label: 'Manhã', range: '06h–12h', from: 6, to: 12 },
  { id: 'tarde', label: 'Tarde', range: '12h–18h', from: 12, to: 18 },
  { id: 'noite', label: 'Noite', range: '18h–24h', from: 18, to: 24 },
];

export interface FlightFilters {
  /** Número máximo de escalas na ida (0 = só diretos). */
  maxStops?: number;
  directOnly?: boolean;
  baggageOnly?: boolean;
  milesOnly?: boolean;
  airlines?: string[];
  departPeriods?: DayPeriod[];
  maxPriceBRL?: number;
  sort?: FlightSort;
}

export const flightDuration = (o: FlightOffer) => o.outbound.durationMin + (o.inbound?.durationMin ?? 0);

function periodOf(isoDateTime: string): DayPeriod {
  const hour = Number(isoDateTime.slice(11, 13));
  return DAY_PERIODS.find((p) => hour >= p.from && hour < p.to)?.id ?? 'madrugada';
}

/**
 * "Melhor opção": equilíbrio entre preço (60%) e duração (40%), como nos metabuscadores.
 * Cada fator é normalizado entre o menor e o maior valor da lista.
 */
export function bestScores(offers: FlightOffer[]): Map<string, number> {
  const prices = offers.map((o) => o.totalBRL);
  const durations = offers.map(flightDuration);
  const norm = (v: number, list: number[]) => {
    const min = Math.min(...list);
    const max = Math.max(...list);
    return max === min ? 0 : (v - min) / (max - min);
  };
  return new Map(offers.map((o) => [o.id, 0.6 * norm(o.totalBRL, prices) + 0.4 * norm(flightDuration(o), durations)]));
}

export function sortFlights(offers: FlightOffer[], sort: FlightSort = 'best'): FlightOffer[] {
  const list = [...offers];
  if (sort === 'price') return list.sort((a, b) => a.totalBRL - b.totalBRL || flightDuration(a) - flightDuration(b));
  if (sort === 'duration') return list.sort((a, b) => flightDuration(a) - flightDuration(b) || a.totalBRL - b.totalBRL);
  const score = bestScores(list);
  return list.sort((a, b) => (score.get(a.id) ?? 0) - (score.get(b.id) ?? 0) || a.totalBRL - b.totalBRL);
}

export function filterFlights(offers: FlightOffer[], f: FlightFilters): FlightOffer[] {
  const maxStops = f.directOnly ? 0 : f.maxStops;
  const list = offers.filter(
    (o) =>
      (maxStops === undefined || o.outbound.stops <= maxStops) &&
      (!f.baggageOnly || o.baggageIncluded) &&
      (!f.milesOnly || !!o.miles) &&
      (!f.airlines?.length || f.airlines.includes(o.airlineCode)) &&
      (!f.departPeriods?.length || f.departPeriods.includes(periodOf(o.outbound.segments[0]?.departAt ?? ''))) &&
      (!f.maxPriceBRL || o.totalBRL <= f.maxPriceBRL),
  );
  return sortFlights(list, f.sort ?? 'best');
}

/** Resumo das três abas de ordenação: preço e duração do primeiro resultado de cada uma. */
export function sortSummaries(offers: FlightOffer[]): Record<FlightSort, { priceBRL: number; durationMin: number } | null> {
  const top = (sort: FlightSort) => {
    const first = sortFlights(offers, sort)[0];
    return first ? { priceBRL: first.totalBRL, durationMin: flightDuration(first) } : null;
  };
  return { best: top('best'), price: top('price'), duration: top('duration') };
}

export interface CalendarDay {
  date: string;
  /** Menor preço total do dia, ou null quando a data não está disponível. */
  minBRL: number | null;
}

/**
 * Menor preço por data de ida, mantendo a mesma duração de viagem (calendário de preços).
 * Usado no calendário mensal e na faixa de datas flexíveis (±3 dias).
 */
export function flightPriceCalendar(
  base: FlightSearchParams,
  catalog: Catalog,
  now: Date,
  dates: string[],
  vary: 'depart' | 'return' = 'depart',
): CalendarDay[] {
  const tripDays = base.returnDate ? daysBetween(base.departDate, base.returnDate) : undefined;
  return dates.map((date) => {
    try {
      const params =
        vary === 'return'
          ? { ...base, returnDate: date }
          : { ...base, departDate: date, returnDate: tripDays !== undefined ? addDays(date, tripDays) : undefined };
      const offers = generateFlightOffers(params, catalog, now);
      return { date, minBRL: offers.length ? Math.min(...offers.map((o) => o.totalBRL)) : null };
    } catch {
      return { date, minBRL: null };
    }
  });
}

/** Classifica os preços do calendário em faixas (barato, médio, caro) pelos tercis. */
export function priceBands(days: CalendarDay[]): Map<string, 'low' | 'mid' | 'high'> {
  const values = days.map((d) => d.minBRL).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const q1 = values[Math.floor((values.length - 1) / 3)] ?? 0;
  const q2 = values[Math.floor(((values.length - 1) * 2) / 3)] ?? 0;
  return new Map(
    days.filter((d) => d.minBRL !== null).map((d) => [d.date, (d.minBRL as number) <= q1 ? 'low' : (d.minBRL as number) <= q2 ? 'mid' : 'high']),
  );
}

/** Reconta a cotação com os mesmos parâmetros (mesmo id quando a oferta ainda existe). */
export function requoteFlight(offer: FlightOffer, params: FlightSearchParams, catalog: Catalog, now: Date): FlightOffer | undefined {
  return generateFlightOffers(params, catalog, now).find((o) => o.id === offer.id);
}
