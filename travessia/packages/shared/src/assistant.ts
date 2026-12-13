/**
 * Assistente de viagem: monta um pacote completo (curso, passagem, câmbio e chip) pela estratégia
 * do cliente, usando as mesmas buscas e preços do app.
 *
 * - `planTrip` é o motor: determinístico, sem IA, testável. Na demonstração roda no aparelho.
 * - `parseTripText` entende pedidos em português ("Dublin em março, 12 semanas, o mais barato").
 * - Em produção, a API usa um modelo de linguagem (Claude) que conversa e chama `planTrip` como
 *   ferramenta; os preços vêm sempre daqui, nunca do modelo.
 */
import type { Catalog } from './catalog';
import { normalize } from './catalog';
import { searchCourses, type CourseResult } from './course-search';
import { addDays, addMonths } from './dates';
import { DomainError } from './errors';
import { flightDuration, generateFlightOffers, sortFlights } from './flights';
import { formatMoney } from './money';
import { quoteFx, suggestedFxAmount, suggestedFlightDates, type FxQuote } from './pricing';
import type { PlanPatch } from './schemas';
import type { City, Country, ExchangeType, FlightOffer, FlightPaymentMode, ServiceOffer, StartDate } from './types';

export type TripStrategy = 'cheapest' | 'balanced' | 'miles' | 'fastest' | 'flexible';

export const TRIP_STRATEGIES: { id: TripStrategy; label: string; description: string }[] = [
  { id: 'cheapest', label: 'Menor preço', description: 'O pacote mais barato em reais, somando curso, voo, câmbio e chip.' },
  { id: 'balanced', label: 'Equilíbrio', description: 'Escolas em destaque e voo com melhor relação entre preço e duração.' },
  { id: 'miles', label: 'Usar minhas milhas', description: 'Passagem paga com as suas milhas; o resto em reais.' },
  { id: 'fastest', label: 'Menos tempo de voo', description: 'Voo mais curto, de preferência direto.' },
  { id: 'flexible', label: 'Datas flexíveis', description: 'Testa outras turmas e datas de voo para achar o menor preço.' },
];

export interface TripRequest {
  strategy: TripStrategy;
  /** Aeroporto de saída no Brasil. */
  origin: string;
  cityId?: string;
  countryCode?: string;
  type: ExchangeType;
  weeks: number;
  /** Mês de início desejado (AAAA-MM). */
  month: string;
  /** Teto em reais (centavos), opcional. */
  budgetBRL?: number;
  withAccommodation: boolean;
  /** Saldo de milhas informado pelo cliente (só para decidir entre milhas e milhas + reais). */
  milesBalance?: number;
  directOnly?: boolean;
}

export function defaultTripRequest(now: Date): TripRequest {
  return {
    strategy: 'cheapest',
    origin: 'GRU',
    type: 'idiomas',
    weeks: 12,
    month: addMonths(now.toISOString().slice(0, 7), 3),
    withAccommodation: false,
  };
}

export interface ProposalPart {
  kind: 'course' | 'accommodation' | 'flight' | 'fx' | 'telecom';
  label: string;
  detail: string;
  amountBRL: number;
  miles?: number;
}

export interface TripProposal {
  request: TripRequest;
  city: City;
  country: Country;
  course: CourseResult;
  startDate: StartDate;
  accommodationId?: string;
  flight?: FlightOffer;
  flightSearch?: { origin: string; destination: string; departDate: string; returnDate: string; passengers: number };
  flightPayment: FlightPaymentMode;
  fx?: FxQuote;
  telecom?: ServiceOffer;
  parts: ProposalPart[];
  totalBRL: number;
  totalMiles: number;
  reasons: string[];
  warnings: string[];
  alternatives: { cityId: string; cityName: string; flag: string; totalBRL: number }[];
}

const monthStart = (month: string) => `${month}-01`;

function startDatesFor(course: CourseResult['course'], month: string, strategy: TripStrategy, today: string): StartDate[] {
  const from = monthStart(month);
  const until = strategy === 'flexible' ? monthStart(addMonths(month, 2)) : monthStart(addMonths(month, 1));
  const upcoming = course.startDates.filter((d) => d.date > addDays(today, 3) && d.seats > 0);
  const inWindow = upcoming.filter((d) => d.date >= from && d.date < until);
  if (inWindow.length) return strategy === 'flexible' ? inWindow.slice(0, 4) : inWindow.slice(0, 1);
  const after = upcoming.find((d) => d.date >= from);
  return after ? [after] : [];
}

function pickFlight(offers: FlightOffer[], req: TripRequest): { offer?: FlightOffer; payment: FlightPaymentMode; note?: string } {
  const pool = req.directOnly ? offers.filter((o) => o.outbound.stops === 0) : offers;
  const list = pool.length ? pool : offers;
  const noDirect = req.directOnly && !pool.length ? 'Não há voo direto nessa rota; escolhi o de menos escalas.' : undefined;
  if (req.strategy === 'miles') {
    const withMiles = list.filter((o) => o.miles).sort((a, b) => (a.miles?.fullMiles ?? 0) - (b.miles?.fullMiles ?? 0));
    const offer = withMiles[0];
    if (!offer?.miles) return { offer: sortFlights(list, 'price')[0], payment: 'cash', note: 'Nenhum voo com milhas parceiras nessa data; a passagem ficou em reais.' };
    const balance = req.milesBalance;
    if (balance === undefined || balance >= offer.miles.fullMiles) return { offer, payment: 'miles' };
    if (balance >= offer.miles.mixedMiles) return { offer, payment: 'mixed', note: 'Seu saldo cobre milhas + reais nesta passagem.' };
    return { offer, payment: 'cash', note: `Seu saldo não cobre esta passagem (${offer.miles.mixedMiles.toLocaleString('pt-BR')} milhas no mínimo); ela ficou em reais.` };
  }
  const sort = req.strategy === 'fastest' || (req.directOnly && !pool.length) ? 'duration' : req.strategy === 'balanced' ? 'best' : 'price';
  return { offer: sortFlights(list, sort)[0], payment: 'cash', note: noDirect };
}

function flightCash(offer: FlightOffer | undefined, payment: FlightPaymentMode): { cash: number; miles: number } {
  if (!offer) return { cash: 0, miles: 0 };
  if (payment === 'miles' && offer.miles) return { cash: offer.miles.taxesBRL, miles: offer.miles.fullMiles };
  if (payment === 'mixed' && offer.miles) return { cash: offer.miles.mixedCashBRL, miles: offer.miles.mixedMiles };
  return { cash: offer.totalBRL, miles: 0 };
}

function cheapestTelecom(catalog: Catalog, countryCode: string, days: number): ServiceOffer | undefined {
  const offers = catalog.offersFor('telecom', countryCode);
  const covering = offers.filter((o) => (o.telecom?.days ?? 0) >= Math.min(days, 90));
  const pool = covering.length ? covering : offers;
  return [...pool].sort((a, b) => (a.price?.amount ?? 0) - (b.price?.amount ?? 0))[0];
}

function cheapestFx(catalog: Catalog, cityId: string, weeks: number): FxQuote | undefined {
  const amount = suggestedFxAmount(catalog, cityId, weeks);
  if (!amount) return undefined;
  return catalog
    .offersFor('fx')
    .map((o) => quoteFx(catalog, o, amount))
    .sort((a, b) => a.totalBRL - b.totalBRL)[0];
}

interface Candidate {
  course: CourseResult;
  start: StartDate;
  flight?: FlightOffer;
  flightSearch?: TripProposal['flightSearch'];
  payment: FlightPaymentMode;
  flightNote?: string;
  accommodationId?: string;
  accommodationBRL: number;
  fx?: FxQuote;
  telecom?: ServiceOffer;
  totalBRL: number;
  miles: number;
}

function buildCandidate(catalog: Catalog, req: TripRequest, course: CourseResult, start: StartDate, now: Date): Candidate {
  const city = course.city;
  const base = suggestedFlightDates(start.date, req.weeks);
  const today = now.toISOString().slice(0, 10);
  const departs = req.strategy === 'flexible' ? [-3, -2, -1, 0, 1].map((d) => addDays(base.departDate, d)) : [base.departDate];
  let best: { flight?: FlightOffer; search?: TripProposal['flightSearch']; payment: FlightPaymentMode; note?: string; cash: number; miles: number } = {
    payment: 'cash',
    cash: Number.MAX_SAFE_INTEGER,
    miles: 0,
  };
  for (const departDate of departs) {
    if (departDate <= today || departDate >= start.date) continue;
    const search = { origin: req.origin, destination: city.airport, departDate, returnDate: base.returnDate, passengers: 1 };
    let offers: FlightOffer[] = [];
    try {
      offers = generateFlightOffers(search, catalog, now);
    } catch {
      continue;
    }
    const picked = pickFlight(offers, req);
    const { cash, miles } = flightCash(picked.offer, picked.payment);
    const better = req.strategy === 'fastest' && best.flight && picked.offer
      ? flightDuration(picked.offer) < flightDuration(best.flight)
      : cash < best.cash;
    if (picked.offer && better) best = { flight: picked.offer, search, payment: picked.payment, note: picked.note, cash, miles };
  }
  const accs = catalog.accommodationsOf(course.school.id).map((a) => ({
    id: a.id,
    total: catalog.toBRL({ amount: a.weekly.amount * req.weeks, currency: a.weekly.currency }) + catalog.toBRL(a.placementFee),
  }));
  const acc = req.withAccommodation ? accs.sort((x, y) => x.total - y.total)[0] : undefined;
  const fx = cheapestFx(catalog, city.id, req.weeks);
  const telecom = cheapestTelecom(catalog, city.countryCode, req.weeks * 7);
  const flightCashBRL = best.flight ? best.cash : 0;
  const totalBRL = course.totalBRL + (acc?.total ?? 0) + flightCashBRL + (fx?.totalBRL ?? 0) + (telecom?.price?.amount ?? 0);
  return {
    course,
    start,
    flight: best.flight,
    flightSearch: best.search,
    payment: best.payment,
    flightNote: best.note,
    accommodationId: acc?.id,
    accommodationBRL: acc?.total ?? 0,
    fx,
    telecom,
    totalBRL,
    miles: best.flight ? best.miles : 0,
  };
}

function score(c: Candidate, req: TripRequest): number {
  if (req.strategy === 'fastest') return (c.flight ? flightDuration(c.flight) : 1e9) * 1e7 + c.totalBRL;
  if (req.strategy === 'balanced') return c.totalBRL * (c.course.school.featured ? 0.92 : 1);
  return c.totalBRL;
}

/** Monta o melhor pacote para o pedido. Lança DomainError quando não há curso possível. */
export function planTrip(catalog: Catalog, req: TripRequest, now: Date): TripProposal {
  const today = now.toISOString().slice(0, 10);
  const cities = req.cityId
    ? [catalog.city(req.cityId)].filter((c): c is City => !!c)
    : catalog.destinationCities().filter((c) => !req.countryCode || c.countryCode === req.countryCode);
  const perCity: Candidate[] = [];
  for (const city of cities) {
    const courses = searchCourses(catalog, { cityId: city.id, type: req.type, weeks: req.weeks }, req.strategy === 'balanced' ? 'recommended' : 'price').slice(0, 3);
    let bestForCity: Candidate | undefined;
    for (const course of courses) {
      for (const start of startDatesFor(course.course, req.month, req.strategy, today)) {
        const cand = buildCandidate(catalog, req, course, start, now);
        if (!bestForCity || score(cand, req) < score(bestForCity, req)) bestForCity = cand;
      }
    }
    if (bestForCity) perCity.push(bestForCity);
  }
  if (!perCity.length) {
    // Duração fora do que as escolas oferecem: tenta a duração possível mais próxima.
    const durations = cities
      .flatMap((c) => catalog.schoolsInCity(c.id))
      .flatMap((sch) => catalog.data.courses.filter((co) => co.schoolId === sch.id && co.type === req.type))
      .map((co) => Math.min(Math.max(req.weeks, co.minWeeks), co.maxWeeks));
    const nearest = durations.sort((a, b) => Math.abs(a - req.weeks) - Math.abs(b - req.weeks))[0];
    if (nearest && nearest !== req.weeks) {
      const adjusted = planTrip(catalog, { ...req, weeks: nearest }, now);
      return { ...adjusted, warnings: [`Não há curso desse tipo com ${req.weeks} semanas aqui; ajustei para ${nearest} semanas.`, ...adjusted.warnings] };
    }
    throw new DomainError('NOT_FOUND', 'Não achei curso com essa duração e tipo nesse destino. Tente outra duração, outro mês ou "qualquer destino".');
  }
  perCity.sort((a, b) => score(a, req) - score(b, req));
  const withinBudget = req.budgetBRL ? perCity.filter((c) => c.totalBRL <= (req.budgetBRL as number)) : perCity;
  const chosen = (withinBudget[0] ?? perCity[0]) as Candidate;
  const city = chosen.course.city;
  const country = chosen.course.country;

  const parts: ProposalPart[] = [
    {
      kind: 'course',
      label: `${chosen.course.course.name} · ${chosen.course.school.name}`,
      detail: `${req.weeks} semanas, início ${chosen.start.date.split('-').reverse().join('/')} · curso + taxas`,
      amountBRL: chosen.course.totalBRL,
    },
  ];
  if (chosen.accommodationId) {
    const acc = catalog.accommodation(chosen.accommodationId);
    parts.push({ kind: 'accommodation', label: acc?.name ?? 'Hospedagem', detail: `${req.weeks} semanas, com taxa de colocação`, amountBRL: chosen.accommodationBRL });
  }
  if (chosen.flight && chosen.flightSearch) {
    const { cash, miles } = flightCash(chosen.flight, chosen.payment);
    const stops = chosen.flight.outbound.stops === 0 ? 'direto' : `${chosen.flight.outbound.stops} ${chosen.flight.outbound.stops === 1 ? 'escala' : 'escalas'}`;
    parts.push({
      kind: 'flight',
      label: `Passagem ${chosen.flight.airlineName}`,
      detail: `${req.origin} → ${city.airport}, ida ${chosen.flightSearch.departDate.split('-').reverse().join('/')} e volta ${chosen.flightSearch.returnDate.split('-').reverse().join('/')} · ${stops}${chosen.payment !== 'cash' ? ' · com milhas' : ''}`,
      amountBRL: cash,
      miles: miles || undefined,
    });
  }
  if (chosen.fx) {
    parts.push({ kind: 'fx', label: `Câmbio · ${chosen.fx.partnerName}`, detail: `${formatMoney(chosen.fx.foreign.amount, chosen.fx.foreign.currency)} para as primeiras semanas`, amountBRL: chosen.fx.totalBRL });
  }
  if (chosen.telecom) {
    parts.push({ kind: 'telecom', label: chosen.telecom.title, detail: catalog.partner(chosen.telecom.partnerId)?.name ?? '', amountBRL: chosen.telecom.price?.amount ?? 0 });
  }

  const reasons: string[] = [];
  const strategyLabel = TRIP_STRATEGIES.find((s) => s.id === req.strategy)?.label ?? '';
  if (!req.cityId && perCity.length > 1) reasons.push(`Comparei ${perCity.length} destinos pela estratégia "${strategyLabel}"; ${city.name} saiu na frente.`);
  if (req.strategy === 'cheapest' || req.strategy === 'flexible') reasons.push('Curso, voo, câmbio e chip escolhidos pelo menor custo total em reais.');
  if (req.strategy === 'flexible') reasons.push('Testei as próximas turmas e datas de voo próximas para achar o menor preço.');
  if (req.strategy === 'balanced') reasons.push('Priorizei escolas em destaque e o voo com melhor equilíbrio entre preço e duração.');
  if (req.strategy === 'fastest' && chosen.flight) reasons.push(`Voo com ${Math.round(flightDuration(chosen.flight) / 60)} horas no total (ida e volta).`);
  if (req.strategy === 'miles' && chosen.payment !== 'cash') reasons.push('Passagem com milhas da sua própria conta; as taxas de embarque ficam em reais.');
  const warnings: string[] = [];
  if (chosen.flightNote) warnings.push(chosen.flightNote);
  if (req.budgetBRL && chosen.totalBRL > req.budgetBRL) warnings.push(`Nenhum pacote coube no orçamento; este passa em ${formatMoney(chosen.totalBRL - req.budgetBRL)}.`);
  if (!chosen.start.date.startsWith(req.month)) warnings.push(`Não há turma em ${req.month.split('-').reverse().join('/')}; usei a próxima, em ${chosen.start.date.split('-').reverse().join('/')}.`);
  if (!chosen.flight) warnings.push('Não encontrei voo para essas datas; a passagem ficou de fora.');

  return {
    request: req,
    city,
    country,
    course: chosen.course,
    startDate: chosen.start,
    accommodationId: chosen.accommodationId,
    flight: chosen.flight,
    flightSearch: chosen.flightSearch,
    flightPayment: chosen.payment,
    fx: chosen.fx,
    telecom: chosen.telecom,
    parts,
    totalBRL: chosen.totalBRL,
    totalMiles: chosen.miles,
    reasons,
    warnings,
    alternatives: perCity
      .filter((c) => c !== chosen)
      .slice(0, 3)
      .map((c) => ({ cityId: c.course.city.id, cityName: c.course.city.name, flag: c.course.country.flag, totalBRL: c.totalBRL })),
  };
}

/** Alterações, em ordem, que transformam a proposta num planejamento do construtor. */
export function proposalPatches(p: TripProposal): { create: PlanPatch; updates: PlanPatch[] } {
  const updates: PlanPatch[] = [{ courseId: p.course.course.id, startDateId: p.startDate.id, weeks: p.request.weeks }];
  updates.push(p.accommodationId ? { accommodationId: p.accommodationId } : { skip: 'hospedagem' });
  if (p.flight && p.flightSearch) {
    updates.push({ flightSearch: p.flightSearch, flightId: p.flight.id });
    if (p.flightPayment !== 'cash') updates.push({ flightPayment: p.flightPayment });
  }
  if (p.fx) updates.push({ fx: { offerId: p.fx.offer.id, foreignAmount: p.fx.foreign.amount } });
  if (p.telecom) updates.push({ telecomOfferId: p.telecom.id });
  return {
    create: { cityId: p.city.id, type: p.request.type, startMonth: p.startDate.date.slice(0, 7), weeks: p.request.weeks },
    updates,
  };
}

// ───────────── Entendimento do texto ─────────────

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NUMBER_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, oito: 8, nove: 9, dez: 10, doze: 12 };
const ORIGINS: [string, string][] = [
  ['sao paulo', 'GRU'], ['guarulhos', 'GRU'], ['rio de janeiro', 'GIG'], ['rio', 'GIG'], ['brasilia', 'BSB'], ['belo horizonte', 'CNF'], ['bh', 'CNF'],
  ['salvador', 'SSA'], ['recife', 'REC'], ['fortaleza', 'FOR'], ['maceio', 'MCZ'], ['porto alegre', 'POA'], ['curitiba', 'CWB'],
  ['florianopolis', 'FLN'], ['floripa', 'FLN'], ['belem', 'BEL'], ['manaus', 'MAO'],
];
const COUNTRY_ALIASES: Record<string, string> = { inglaterra: 'GB', londres: 'GB', 'reino unido': 'GB', canada: 'CA', irlanda: 'IE', malta: 'MT', australia: 'AU', 'nova zelandia': 'NZ', portugal: 'PT' };
const CITY_ALIASES: Record<string, string> = { 'st julians': 'st-julians', 'saint julians': 'st-julians', 'sao juliao': 'st-julians' };

export interface ParsedTrip {
  request: TripRequest;
  /** O que foi entendido nesta mensagem, em palavras simples. */
  understood: string[];
  changed: boolean;
}

const has = (text: string, ...words: string[]) => words.some((w) => text.includes(w));

/** Interpreta um pedido em português e mescla com o pedido anterior. */
export function parseTripText(text: string, catalog: Catalog, previous: TripRequest, now: Date): ParsedTrip {
  const t = ` ${normalize(text).replace(/[^a-z0-9$ ]/g, ' ').replace(/\s+/g, ' ')} `;
  const req: TripRequest = { ...previous };
  const understood: string[] = [];

  // Estratégia
  if (has(t, 'milha', 'pontos', 'smiles', 'fidelidade')) {
    req.strategy = 'miles';
    understood.push('usar milhas');
  } else if (has(t, 'flexive', 'qualquer data', 'melhor data', 'melhor epoca')) {
    req.strategy = 'flexible';
    understood.push('datas flexíveis');
  } else if (has(t, 'rapido', 'mais curto', 'menos tempo', 'conforto', ' direto')) {
    req.strategy = 'fastest';
    understood.push('menos tempo de voo');
  } else if (has(t, 'equilib', 'custo beneficio', 'melhor escola', 'qualidade')) {
    req.strategy = 'balanced';
    understood.push('equilíbrio entre preço e qualidade');
  } else if (has(t, 'barat', 'economi', 'menor preco', 'em conta', 'melhor preco')) {
    req.strategy = 'cheapest';
    understood.push('menor preço');
  }
  if (has(t, ' direto', 'sem escala')) {
    req.directOnly = true;
    understood.push('só voos diretos');
  }

  // Destino
  if (has(t, 'qualquer lugar', 'qualquer destino', 'tanto faz', 'qualquer pais')) {
    req.cityId = undefined;
    req.countryCode = undefined;
    understood.push('qualquer destino');
  } else {
    const city = catalog.destinationCities().find((c) => t.includes(` ${normalize(c.name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `));
    const aliasCity = Object.entries(CITY_ALIASES).find(([k]) => t.includes(` ${k} `))?.[1];
    const cityId = city?.id ?? aliasCity;
    if (cityId && catalog.city(cityId)) {
      req.cityId = cityId;
      req.countryCode = catalog.city(cityId)?.countryCode;
      understood.push(catalog.city(cityId)?.name ?? cityId);
    } else {
      const country = catalog.destinationCountries().find((c) => t.includes(` ${normalize(c.name)} `));
      const code = country?.code ?? Object.entries(COUNTRY_ALIASES).find(([k]) => t.includes(` ${k} `))?.[1];
      if (code && catalog.destinationCountries().some((c) => c.code === code)) {
        req.countryCode = code;
        req.cityId = undefined;
        understood.push(catalog.country(code)?.name ?? code);
      }
    }
  }

  // Origem
  const origin = ORIGINS.find(([k]) => t.includes(` saindo de ${k} `) || t.includes(` de ${k} `) || t.includes(` partindo de ${k} `));
  if (origin) {
    req.origin = origin[1];
    understood.push(`saindo de ${catalog.airport(origin[1])?.city ?? origin[1]}`);
  }

  // Duração
  const weeksMatch = t.match(/ (\d{1,3}|[a-z]+) semanas? /);
  const monthsMatch = t.match(/ (\d{1,2}|[a-z]+) mes(es)? /);
  const yearMatch = t.match(/ (um|1) ano /);
  const toNumber = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s]);
  if (weeksMatch && toNumber(weeksMatch[1] as string)) {
    req.weeks = toNumber(weeksMatch[1] as string) as number;
    understood.push(`${req.weeks} semanas`);
  } else if (monthsMatch && toNumber(monthsMatch[1] as string)) {
    const months = toNumber(monthsMatch[1] as string) as number;
    req.weeks = Math.min(52, Math.round(months * 4.33));
    understood.push(`${months} ${months === 1 ? 'mês' : 'meses'} (${req.weeks} semanas)`);
  } else if (yearMatch) {
    req.weeks = 52;
    understood.push('1 ano (52 semanas)');
  }

  // Mês de início
  const current = now.toISOString().slice(0, 7);
  const monthIdx = MONTHS.findIndex((m) => t.includes(` ${m} `) || t.includes(` em ${m.slice(0, 3)} `));
  if (monthIdx >= 0) {
    const yearIn = t.match(/ (20\d\d) /);
    let year = yearIn ? Number(yearIn[1]) : Number(current.slice(0, 4));
    let month = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    if (!yearIn && month <= current) {
      year += 1;
      month = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    }
    req.month = month;
    understood.push(`início em ${MONTHS[monthIdx] === 'marco' ? 'março' : MONTHS[monthIdx]} de ${year}`);
  }

  // Orçamento
  const budget = t.match(/ (ate|orcamento de|orcamento|maximo de|no maximo|teto de) (r\$ ?)?(\d{1,3}(?:\.\d{3})*|\d+)( mil| k)? /);
  if (budget) {
    const raw = Number((budget[3] as string).replace(/\./g, ''));
    const value = budget[4] ? raw * 1000 : raw;
    if (value >= 1000) {
      req.budgetBRL = value * 100;
      understood.push(`orçamento de até ${formatMoney(req.budgetBRL)}`);
    }
  }

  // Saldo de milhas
  const miles = t.match(/ (\d{1,3}(?:\.\d{3})*|\d+)( mil)? milhas /);
  if (miles) {
    const raw = Number((miles[1] as string).replace(/\./g, ''));
    req.milesBalance = miles[2] ? raw * 1000 : raw;
    req.strategy = 'miles';
    understood.push(`${req.milesBalance.toLocaleString('pt-BR')} milhas de saldo`);
  }

  // Tipo de intercâmbio
  if (has(t, 'trabalh')) req.type = 'trabalho_estudo';
  else if (has(t, 'high school', 'ensino medio')) req.type = 'high_school';
  else if (has(t, 'graduac', 'faculdade')) req.type = 'graduacao';
  else if (has(t, ' pos ', 'pos gradu', 'mestrado')) req.type = 'pos';
  else if (has(t, 'ferias')) req.type = 'ferias';
  else if (has(t, 'ingles', 'idioma', 'lingua')) req.type = 'idiomas';
  if (req.type !== previous.type) understood.push(TYPE_LABEL[req.type]);

  // Hospedagem
  if (has(t, 'sem hospedagem', 'sem acomodacao', 'ja tenho onde ficar')) {
    req.withAccommodation = false;
    understood.push('sem hospedagem');
  } else if (has(t, 'hospedagem', 'acomodacao', 'casa de familia', 'residencia', 'onde ficar')) {
    req.withAccommodation = true;
    understood.push('com hospedagem');
  }

  return { request: req, understood, changed: JSON.stringify(req) !== JSON.stringify(previous) };
}

const TYPE_LABEL: Record<ExchangeType, string> = {
  idiomas: 'curso de idiomas',
  trabalho_estudo: 'estudo e trabalho',
  high_school: 'high school',
  graduacao: 'graduação',
  pos: 'pós-graduação',
  ferias: 'curso de férias',
};

export interface AssistantReply {
  text: string;
  proposal?: TripProposal;
  request: TripRequest;
  suggestions: string[];
}

/** Uma rodada do assistente local (sem IA): entende, monta e explica. */
export function assistantTurn(message: string, previous: TripRequest | undefined, catalog: Catalog, now: Date): AssistantReply {
  const base = previous ?? defaultTripRequest(now);
  const { request, understood } = parseTripText(message, catalog, base, now);
  if (!previous && understood.length === 0) {
    return {
      text: 'Me conte o que você imagina: destino (ou "qualquer lugar"), quanto tempo, quando quer começar e a estratégia — menor preço, usar milhas, voo mais curto ou datas flexíveis. Exemplo: "Dublin em março, 12 semanas, o mais barato".',
      request: base,
      suggestions: ['Qualquer lugar, 12 semanas, o mais barato', 'Dublin em março usando 200 mil milhas', 'Canadá com trabalho, 6 meses, datas flexíveis'],
    };
  }
  try {
    const proposal = planTrip(catalog, request, now);
    const where = `${proposal.country.flag} ${proposal.city.name}`;
    const text = [
      understood.length ? `Entendi: ${understood.join(', ')}.` : 'Refiz a busca.',
      `Minha sugestão é ${where}: ${formatMoney(proposal.totalBRL)}${proposal.totalMiles ? ` + ${proposal.totalMiles.toLocaleString('pt-BR')} milhas` : ''} com curso, passagem, câmbio e chip.`,
      ...proposal.warnings,
    ].join(' ');
    return {
      text,
      proposal,
      request,
      suggestions: [
        request.strategy !== 'cheapest' ? 'O mais barato' : 'Usar minhas milhas',
        request.strategy !== 'flexible' ? 'Datas flexíveis' : 'Só voo direto',
        request.withAccommodation ? 'Sem hospedagem' : 'Com hospedagem',
        request.cityId ? 'Qualquer lugar' : 'Outra duração: 24 semanas',
      ],
    };
  } catch (e) {
    return {
      text: e instanceof DomainError ? e.message : 'Não consegui montar o pacote agora. Tente de novo.',
      request,
      suggestions: ['Qualquer lugar', '12 semanas', 'O mais barato'],
    };
  }
}
