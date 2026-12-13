import type { Catalog } from './catalog';
import { addDays, addMinutes, formatDate } from './dates';
import { formatMoney, money, multiply, sum, type Money } from './money';
import {
  ACCOMMODATION_LABEL,
  BUILDER_STEPS,
  type Course,
  type PlanItem,
  type PlanSelections,
  type PriceBand,
  type ServiceOffer,
  type StepId,
} from './types';

/** Validade das cotações demonstrativas. */
export const QUOTE_TTL_MIN = { flight: 120, fx: 60 } as const;

export function bandFor(course: Course, weeks: number): PriceBand | undefined {
  return course.prices.find((b) => weeks >= b.fromWeeks && weeks <= b.toWeeks);
}

export function coursePrice(course: Course, weeks: number): Money | undefined {
  const band = bandFor(course, weeks);
  return band ? multiply(band.weekly, weeks) : undefined;
}

/** Taxa efetiva de uma oferta de câmbio (reais por unidade). */
export function fxOfferRate(offer: ServiceOffer, referenceRate: number): number {
  const spread = offer.fx?.spreadBps ?? 0;
  return Math.round(referenceRate * (1 + spread / 10_000) * 10_000) / 10_000;
}

export interface FxQuote {
  offer: ServiceOffer;
  partnerName: string;
  rate: number;
  feeBRL: number;
  foreign: Money;
  totalBRL: number;
}

export function quoteFx(catalog: Catalog, offer: ServiceOffer, foreign: Money): FxQuote {
  const rate = fxOfferRate(offer, catalog.fxRates[foreign.currency]);
  const feeBRL = offer.fx?.feeBRL ?? 0;
  return {
    offer,
    partnerName: catalog.partner(offer.partnerId)?.name ?? '—',
    rate,
    feeBRL,
    foreign,
    totalBRL: Math.round(foreign.amount * rate) + feeBRL,
  };
}

/** Sugestão de câmbio: custo de vida das primeiras 4 semanas (ou do curso, se menor). */
export function suggestedFxAmount(catalog: Catalog, cityId: string, weeks: number): Money | undefined {
  const city = catalog.city(cityId);
  if (!city) return undefined;
  const w = Math.max(1, Math.min(weeks || 4, 4));
  const raw = city.weeklyLiving.amount * w;
  return money(Math.round(raw / 10_000) * 10_000, city.weeklyLiving.currency);
}

export interface PricedPlan {
  items: PlanItem[];
  totalBRL: number;
  issues: PlanIssue[];
}

/** Milhas usadas no pacote (soma por programa). */
export function planMiles(items: PlanItem[]): { programId: string; programName: string; amount: number }[] {
  const map = new Map<string, { programId: string; programName: string; amount: number }>();
  for (const i of items) {
    if (!i.miles) continue;
    const cur = map.get(i.miles.programId);
    if (cur) cur.amount += i.miles.amount;
    else map.set(i.miles.programId, { programId: i.miles.programId, programName: i.miles.programName, amount: i.miles.amount });
  }
  return [...map.values()];
}

export interface PlanIssue {
  step: StepId;
  code: 'NO_SEATS' | 'INVALID_WEEKS' | 'QUOTE_EXPIRED' | 'MISSING';
  message: string;
}

const offerTitle = (o: ServiceOffer) => o.title;

/**
 * Transforma as escolhas do usuário em itens com preço (retrato do momento),
 * sempre convertidos para reais com a taxa registrada no item.
 */
export function pricePlan(
  selections: PlanSelections,
  catalog: Catalog,
  opts: { now: Date; seatsTaken?: (startDateId: string) => number },
): PricedPlan {
  const items: PlanItem[] = [];
  const issues: PlanIssue[] = [];
  const nowISO = opts.now.toISOString();
  const weeks = selections.weeks ?? 0;
  const city = catalog.city(selections.cityId);
  const countryCode = city?.countryCode ?? selections.countryCode;

  const push = (item: Omit<PlanItem, 'fxRate' | 'totalBRL'> & { fxRate?: number; totalBRL?: number }) => {
    const fxRate = item.fxRate ?? catalog.fxRates[item.original.currency];
    items.push({
      ...item,
      fxRate,
      totalBRL: item.totalBRL ?? Math.round(item.original.amount * fxRate),
    });
  };

  const course = catalog.course(selections.courseId);
  const school = catalog.school(course?.schoolId);
  if (course && school) {
    const partnerName = catalog.partner(school.partnerId)?.name ?? school.name;
    const start = course.startDates.find((d) => d.id === selections.startDateId);
    if (weeks < course.minWeeks || weeks > course.maxWeeks) {
      issues.push({
        step: 'curso',
        code: 'INVALID_WEEKS',
        message: `Este curso aceita de ${course.minWeeks} a ${course.maxWeeks} semanas.`,
      });
    }
    if (start) {
      const taken = opts.seatsTaken?.(start.id) ?? 0;
      if (start.seats - taken <= 0) {
        issues.push({ step: 'curso', code: 'NO_SEATS', message: 'A data de início escolhida não tem mais vagas.' });
      }
    } else {
      issues.push({ step: 'curso', code: 'MISSING', message: 'Escolha uma data de início.' });
    }
    const price = coursePrice(course, weeks);
    if (price) {
      const band = bandFor(course, weeks);
      push({
        id: `course:${course.id}`,
        kind: 'course',
        step: 'curso',
        title: course.name,
        detail: `${school.name} · ${weeks} semanas${start ? ` · início ${formatDate(start.date)}` : ''}${band ? ` · ${formatMoney(band.weekly.amount, band.weekly.currency)}/semana` : ''}`,
        partnerId: school.partnerId,
        partnerName,
        original: price,
        policyId: school.policyId,
      });
    }
    for (const fee of catalog.feesOf(school.id).filter((f) => f.mandatory)) {
      push({
        id: `fee:${fee.id}`,
        kind: 'fee',
        step: 'curso',
        title: fee.label,
        detail: school.name,
        partnerId: school.partnerId,
        partnerName,
        original: fee.per === 'week' ? multiply(fee.amount, weeks) : fee.amount,
        policyId: school.policyId,
      });
    }

    const acc = catalog.accommodation(selections.accommodationId);
    if (acc && acc.schoolId === school.id) {
      push({
        id: `accommodation:${acc.id}`,
        kind: 'accommodation',
        step: 'hospedagem',
        title: acc.name,
        detail: `${ACCOMMODATION_LABEL[acc.type]} · ${weeks} semanas · ${acc.meals}`,
        partnerId: school.partnerId,
        partnerName,
        original: multiply(acc.weekly, weeks),
        policyId: school.policyId,
      });
      if (acc.placementFee.amount > 0) {
        push({
          id: `fee:placement:${acc.id}`,
          kind: 'fee',
          step: 'hospedagem',
          title: 'Taxa de colocação da hospedagem',
          detail: acc.name,
          partnerId: school.partnerId,
          partnerName,
          original: acc.placementFee,
          policyId: school.policyId,
        });
      }
    }
  }

  const flight = selections.flight;
  if (flight) {
    const expired = flight.expiresAt <= nowISO;
    if (expired) {
      issues.push({ step: 'passagens', code: 'QUOTE_EXPIRED', message: 'A cotação da passagem expirou. Atualize antes de contratar.' });
    }
    const route = `${flight.outbound.segments[0]?.from ?? ''} → ${flight.outbound.segments.at(-1)?.to ?? ''}`;
    const baseDetail = `${flight.airlineName} · ${flight.passengers} passageiro${flight.passengers > 1 ? 's' : ''} · ${flight.outbound.stops === 0 ? 'voo direto' : `${flight.outbound.stops} escala${flight.outbound.stops > 1 ? 's' : ''}`}${flight.baggageIncluded ? ' · bagagem incluída' : ''}`;
    const mode = flight.miles ? selections.flightPayment ?? 'cash' : 'cash';
    const m = flight.miles;
    const cash = !m || mode === 'cash' ? flight.totalBRL : mode === 'miles' ? m.taxesBRL : m.mixedCashBRL;
    const milesAmount = !m || mode === 'cash' ? 0 : mode === 'miles' ? m.fullMiles : m.mixedMiles;
    push({
      id: `flight:${flight.id}`,
      kind: 'flight',
      step: 'passagens',
      title: `Passagem ${flight.inbound ? 'ida e volta' : 'só ida'} · ${route}`,
      detail:
        m && mode !== 'cash'
          ? `${baseDetail} · ${milesAmount.toLocaleString('pt-BR')} milhas ${m.programName} + ${mode === 'miles' ? 'taxas' : 'complemento'} em reais`
          : baseDetail,
      partnerId: flight.partnerId,
      partnerName: flight.airlineName,
      original: money(cash, 'BRL'),
      fxRate: 1,
      totalBRL: cash,
      miles: m && mode !== 'cash' ? { programId: m.programId, programName: m.programName, amount: milesAmount, mode } : undefined,
      expiresAt: flight.expiresAt,
      policyId: 'pol-aereo',
    });
  }

  const fxSel = selections.fx;
  const fxOffer = catalog.offer(fxSel?.offerId);
  const country = catalog.country(countryCode);
  if (fxSel && fxOffer && country) {
    const quote = quoteFx(catalog, fxOffer, money(fxSel.foreignAmount, country.currency));
    const expiresAt = addMinutes(fxSel.quotedAt, QUOTE_TTL_MIN.fx);
    if (expiresAt <= nowISO) {
      issues.push({ step: 'cambio', code: 'QUOTE_EXPIRED', message: 'A cotação de câmbio expirou. Atualize antes de contratar.' });
    }
    push({
      id: `fx:${fxOffer.id}`,
      kind: 'fx',
      step: 'cambio',
      title: `Câmbio · ${formatMoney(fxSel.foreignAmount, country.currency)}`,
      detail: `${offerTitle(fxOffer)} · taxa R$ ${quote.rate.toFixed(4).replace('.', ',')}${quote.feeBRL ? ` + tarifa` : ''}`,
      partnerId: fxOffer.partnerId,
      partnerName: quote.partnerName,
      original: quote.foreign,
      fxRate: quote.rate,
      totalBRL: quote.totalBRL,
      expiresAt,
      policyId: fxOffer.policyId,
    });
  }

  const telecom = catalog.offer(selections.telecomOfferId);
  if (telecom?.price) {
    push({
      id: `telecom:${telecom.id}`,
      kind: 'telecom',
      step: 'telefonia',
      title: telecom.title,
      detail: catalog.partner(telecom.partnerId)?.name ?? '',
      partnerId: telecom.partnerId,
      partnerName: catalog.partner(telecom.partnerId)?.name ?? '—',
      original: telecom.price,
      policyId: telecom.policyId,
    });
  }

  for (const addonId of selections.addonIds) {
    const addon = catalog.offer(addonId);
    if (!addon?.price) continue;
    if (countryCode && !addon.countries.includes('*') && !addon.countries.includes(countryCode)) continue;
    const qty = addon.per === 'week' ? Math.max(weeks, 1) : 1;
    push({
      id: `addon:${addon.id}`,
      kind: 'addon',
      step: 'extras',
      title: addon.title,
      detail: addon.per === 'week' ? `${qty} semanas` : addon.description,
      partnerId: addon.partnerId,
      partnerName: catalog.partner(addon.partnerId)?.name ?? '—',
      original: multiply(addon.price, qty),
      policyId: addon.policyId,
    });
  }

  return { items, totalBRL: sum(items.map((i) => i.totalBRL)), issues };
}

export type StepState = 'done' | 'skipped' | 'pending';

export function stepStates(selections: PlanSelections): Record<StepId, StepState> {
  const skipped = new Set(selections.skipped);
  const state = (done: boolean, id: StepId): StepState => (done ? 'done' : skipped.has(id) ? 'skipped' : 'pending');
  return {
    destino: state(Boolean(selections.cityId && selections.weeks && selections.startMonth), 'destino'),
    curso: state(Boolean(selections.courseId && selections.startDateId), 'curso'),
    hospedagem: state(Boolean(selections.accommodationId), 'hospedagem'),
    passagens: state(Boolean(selections.flight), 'passagens'),
    cambio: state(Boolean(selections.fx), 'cambio'),
    telefonia: state(Boolean(selections.telecomOfferId), 'telefonia'),
    extras: state(selections.addonIds.length > 0, 'extras'),
  };
}

/** Percentual de etapas concluídas ou puladas (barra de progresso). */
export function planProgress(selections: PlanSelections): number {
  const states = stepStates(selections);
  const finished = BUILDER_STEPS.filter((s) => states[s.id] !== 'pending').length;
  return finished / BUILDER_STEPS.length;
}

export function isPlanReady(selections: PlanSelections, issues: PlanIssue[]): boolean {
  const s = stepStates(selections);
  return s.destino === 'done' && s.curso === 'done' && issues.length === 0;
}

/** Datas sugeridas de voo: chegada 2 dias antes do início; volta no fim de semana seguinte ao término. */
export function suggestedFlightDates(startDate: string, weeks: number): { departDate: string; returnDate: string } {
  return { departDate: addDays(startDate, -2), returnDate: addDays(startDate, weeks * 7 - 2) };
}
