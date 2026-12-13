import { addDays, todayISO, type FlightSearchParams } from '@travessia/shared';

/** Busca de voos como aparece na URL da tela de resultados (link compartilhável). */
export interface FlightQuery {
  origin: string;
  /** Código do aeroporto ou 'ANY' (qualquer lugar). */
  destination: string;
  depart: string;
  ret?: string;
  pax: number;
  direct?: boolean;
  /** Quando a busca veio do construtor, o voo escolhido vai direto para este planejamento. */
  planId?: string;
}

export const ANYWHERE = 'ANY';

export function defaultFlightDates(now = new Date()): { depart: string; ret: string } {
  const depart = addDays(todayISO(now), 45);
  return { depart, ret: addDays(depart, 84) };
}

export function flightHref(q: FlightQuery): string {
  const p = new URLSearchParams({ origin: q.origin, destination: q.destination, depart: q.depart, pax: String(q.pax) });
  if (q.ret) p.set('ret', q.ret);
  if (q.direct) p.set('direct', '1');
  if (q.planId) p.set('planId', q.planId);
  return `/search/flights?${p.toString()}`;
}

export function readFlightQuery(params: Record<string, string | undefined>): FlightQuery {
  const d = defaultFlightDates();
  return {
    origin: params.origin || 'GRU',
    destination: params.destination || ANYWHERE,
    depart: params.depart || d.depart,
    ret: params.ret || undefined,
    pax: Math.min(9, Math.max(1, Number(params.pax) || 1)),
    direct: params.direct === '1',
    planId: params.planId || undefined,
  };
}

export function toSearchParams(q: FlightQuery, destination = q.destination): FlightSearchParams {
  return { origin: q.origin, destination, departDate: q.depart, returnDate: q.ret, passengers: q.pax };
}
