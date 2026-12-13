/**
 * Serviços de aplicação: a única implementação das regras do fluxo principal.
 * Usados pelo app em modo demonstração e pela API (com PostgreSQL).
 */
import { searchSchools, type Catalog, type SchoolSearchResult } from './catalog';
import { buildOrder } from './checkout';
import { authorizePayment, cancelUnpaidOrder, quoteRefund, requestRefund, syncOrder, type RefundQuoteLine } from './payments';
import {
  BOT_NAME,
  SUPPORT_SLA_DAYS,
  TICKET_CATEGORY_LABEL,
  ticketProtocol,
  type SupportTicket,
  type TicketCategory,
} from './support';
import { DomainError } from './errors';
import { flightPriceCalendar, generateFlightOffers, requoteFlight, type CalendarDay } from './flights';
import { demoMilesBalance, maskLoyaltyAccount } from './loyalty';
import {
  maskCPF,
  resolveDemoFinancing,
  simulateFinancing,
} from './financing';
import { money } from './money';
import type { DataStore } from './ports';
import {
  isPlanReady,
  planProgress,
  pricePlan,
  quoteFx,
  stepStates,
  type FxQuote,
  type PlanIssue,
} from './pricing';
import { newId as defaultNewId } from './random';
import {
  checkoutSchema,
  financingSimulationSchema,
  financingSubmitSchema,
  flightSearchSchema,
  planPatchSchema,
  loyaltyAccountSchema,
  refundRequestSchema,
  searchFiltersSchema,
  ticketCreateSchema,
  ticketReplySchema,
  validate,
  type CheckoutInput,
  type FinancingSubmitInput,
  type PlanPatch,
} from './schemas';
import type {
  Accommodation,
  CancellationPolicy,
  City,
  Country,
  Course,
  Favorite,
  FinancingProposal,
  FinancingRequest,
  FlightOffer,
  FlightSearchParams,
  Order,
  Partner,
  Plan,
  PlanSelections,
  Refund,
  School,
  SchoolFee,
  SearchEntry,
  SearchFilters,
  ServiceOffer,
  StartDate,
} from './types';

export interface ServiceDeps {
  store: DataStore;
  catalog: () => Promise<Catalog>;
  now?: () => Date;
  newId?: (prefix: string) => string;
}

export interface PlanView {
  plan: Plan;
  issues: PlanIssue[];
  progress: number;
}

export interface SchoolDetail {
  school: School;
  city: City;
  country: Country;
  partner: Partner | undefined;
  courses: Course[];
  accommodations: Accommodation[];
  fees: SchoolFee[];
  policy: CancellationPolicy | undefined;
}

export interface CourseDetail extends Omit<SchoolDetail, 'courses'> {
  course: Course;
  startDates: (StartDate & { available: number })[];
}

const ADDON_CATEGORIES = new Set(['insurance', 'transfer', 'visa']);

function emptySelections(): PlanSelections {
  return { addonIds: [], skipped: [] };
}

export function createServices(deps: ServiceDeps) {
  const { store } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? defaultNewId;

  async function seatsFor(catalog: Catalog, selections: PlanSelections) {
    const course = catalog.course(selections.courseId);
    const ids = course?.startDates.map((d) => d.id) ?? [];
    const taken = ids.length ? await store.seats.taken(ids) : {};
    return (id: string) => taken[id] ?? 0;
  }

  async function reprice(plan: Plan, catalog: Catalog): Promise<PlanView> {
    const seatsTaken = await seatsFor(catalog, plan.selections);
    const priced = pricePlan(plan.selections, catalog, { now: now(), seatsTaken });
    const locked = plan.status === 'ordered' || plan.status === 'archived';
    const next: Plan = locked
      ? plan
      : {
          ...plan,
          items: priced.items,
          totalBRL: priced.totalBRL,
          pricedAt: now().toISOString(),
          status: isPlanReady(plan.selections, priced.issues) ? 'ready' : 'draft',
        };
    return { plan: next, issues: locked ? [] : priced.issues, progress: planProgress(plan.selections) };
  }

  async function ownPlan(userId: string, planId: string): Promise<Plan> {
    const plan = await store.plans.get(planId);
    if (!plan || plan.userId !== userId) throw new DomainError('NOT_FOUND', 'Planejamento não encontrado.');
    return plan;
  }

  function applyPatch(current: PlanSelections, patch: PlanPatch, catalog: Catalog): PlanSelections {
    const next: PlanSelections = { ...current, addonIds: [...current.addonIds], skipped: [...current.skipped] };
    const unskip = (step: PlanSelections['skipped'][number]) => {
      next.skipped = next.skipped.filter((s) => s !== step);
    };

    if (patch.cityId !== undefined && patch.cityId !== current.cityId) {
      if (patch.cityId === null) {
        delete next.cityId;
      } else {
        const city = catalog.city(patch.cityId);
        if (!city) throw new DomainError('VALIDATION', 'Cidade não disponível.');
        next.cityId = city.id;
        next.countryCode = city.countryCode;
        next.addonIds = next.addonIds.filter((id) => {
          const o = catalog.offer(id);
          return o && (o.countries.includes('*') || o.countries.includes(city.countryCode));
        });
      }
      delete next.courseId;
      delete next.startDateId;
      delete next.accommodationId;
      delete next.flight;
      delete next.flightSearch;
      delete next.fx;
    }
    if (patch.countryCode !== undefined && !next.cityId) {
      if (patch.countryCode === null) delete next.countryCode;
      else next.countryCode = patch.countryCode;
    }
    if (patch.type !== undefined) {
      if (patch.type === null) delete next.type;
      else next.type = patch.type as PlanSelections['type'];
    }
    if (patch.startMonth !== undefined) {
      if (patch.startMonth === null) delete next.startMonth;
      else next.startMonth = patch.startMonth;
    }

    if (patch.courseId !== undefined && patch.courseId !== current.courseId) {
      if (patch.courseId === null) {
        delete next.courseId;
        delete next.startDateId;
      } else {
        const course = catalog.course(patch.courseId);
        const school = catalog.school(course?.schoolId);
        if (!course || !school) throw new DomainError('VALIDATION', 'Curso não disponível.');
        if (next.cityId && school.cityId !== next.cityId) {
          throw new DomainError('VALIDATION', 'Este curso é de outra cidade. Troque o destino primeiro.');
        }
        if (!next.cityId) {
          const city = catalog.city(school.cityId);
          next.cityId = school.cityId;
          next.countryCode = city?.countryCode;
        }
        next.courseId = course.id;
        next.type = course.type;
        delete next.startDateId;
        const acc = catalog.accommodation(next.accommodationId);
        if (acc && acc.schoolId !== school.id) delete next.accommodationId;
        const weeks = patch.weeks ?? next.weeks ?? course.minWeeks;
        next.weeks = Math.min(Math.max(weeks, course.minWeeks), course.maxWeeks);
      }
    }

    if (patch.weeks !== undefined) {
      if (patch.weeks === null) delete next.weeks;
      else {
        const course = catalog.course(next.courseId);
        if (course && (patch.weeks < course.minWeeks || patch.weeks > course.maxWeeks)) {
          throw new DomainError('VALIDATION', `Este curso aceita de ${course.minWeeks} a ${course.maxWeeks} semanas.`);
        }
        next.weeks = patch.weeks;
      }
    }

    if (patch.startDateId !== undefined) {
      if (patch.startDateId === null) delete next.startDateId;
      else {
        const course = catalog.course(next.courseId);
        const start = course?.startDates.find((d) => d.id === patch.startDateId);
        if (!start) throw new DomainError('VALIDATION', 'Data de início inválida para este curso.');
        next.startDateId = start.id;
        next.startMonth = start.date.slice(0, 7);
      }
    }

    if (patch.accommodationId !== undefined) {
      if (patch.accommodationId === null) delete next.accommodationId;
      else {
        const acc = catalog.accommodation(patch.accommodationId);
        const course = catalog.course(next.courseId);
        if (!acc || !course || acc.schoolId !== course.schoolId) {
          throw new DomainError('VALIDATION', 'Hospedagem não disponível para a escola escolhida.');
        }
        next.accommodationId = acc.id;
        unskip('hospedagem');
      }
    }

    if (patch.flightSearch !== undefined) {
      if (patch.flightSearch === null) delete next.flightSearch;
      else next.flightSearch = patch.flightSearch;
    }
    if (patch.flightId !== undefined) {
      if (patch.flightId === null) {
        delete next.flight;
        delete next.flightPayment;
      } else {
        const params = next.flightSearch;
        if (!params) throw new DomainError('VALIDATION', 'Busque os voos antes de escolher a passagem.');
        // O preço nunca vem do aplicativo: a oferta é recalculada no servidor a partir da busca.
        const offer = generateFlightOffers(params, catalog, now()).find((o) => o.id === patch.flightId);
        if (!offer) throw new DomainError('CONFLICT', 'Este voo não está mais disponível. Faça a busca de novo.');
        const city = catalog.city(next.cityId);
        const last = offer.outbound.segments.at(-1);
        if (city && last && last.to !== city.airport) {
          throw new DomainError('VALIDATION', 'A passagem precisa chegar ao destino do intercâmbio.');
        }
        if (!city) {
          const byAirport = catalog.cityByAirport(last?.to);
          if (byAirport) {
            next.cityId = byAirport.id;
            next.countryCode = byAirport.countryCode;
          }
        }
        next.flight = offer;
        if (!offer.miles) next.flightPayment = 'cash';
        unskip('passagens');
      }
    }

    if (patch.flightPayment !== undefined) {
      const mode = patch.flightPayment ?? 'cash';
      if (mode !== 'cash' && !next.flight?.miles) {
        throw new DomainError('VALIDATION', 'Esta companhia não aceita milhas pelo app. Escolha pagar em reais ou outro voo.');
      }
      next.flightPayment = mode;
    }

    if (patch.fx !== undefined) {
      if (patch.fx === null) delete next.fx;
      else {
        const offer = catalog.offer(patch.fx.offerId);
        if (!offer || offer.category !== 'fx') throw new DomainError('VALIDATION', 'Oferta de câmbio não disponível.');
        if (!next.countryCode) throw new DomainError('VALIDATION', 'Escolha o destino antes do câmbio.');
        next.fx = { offerId: offer.id, foreignAmount: patch.fx.foreignAmount, quotedAt: now().toISOString() };
        unskip('cambio');
      }
    }

    if (patch.telecomOfferId !== undefined) {
      if (patch.telecomOfferId === null) delete next.telecomOfferId;
      else {
        const offer = catalog.offer(patch.telecomOfferId);
        if (!offer || offer.category !== 'telecom') throw new DomainError('VALIDATION', 'Plano de telefonia não disponível.');
        next.telecomOfferId = offer.id;
        unskip('telefonia');
      }
    }

    if (patch.addonIds !== undefined) {
      for (const id of patch.addonIds) {
        const offer = catalog.offer(id);
        if (!offer || !ADDON_CATEGORIES.has(offer.category)) throw new DomainError('VALIDATION', 'Serviço complementar não disponível.');
        if (next.countryCode && !offer.countries.includes('*') && !offer.countries.includes(next.countryCode)) {
          throw new DomainError('VALIDATION', `${offer.title} não atende o destino escolhido.`);
        }
      }
      next.addonIds = [...new Set(patch.addonIds)];
      if (next.addonIds.length) unskip('extras');
    }

    if (patch.skip) {
      const step = patch.skip;
      if (step === 'destino' || step === 'curso') throw new DomainError('VALIDATION', 'Destino e curso são obrigatórios.');
      if (!next.skipped.includes(step)) next.skipped.push(step);
      if (step === 'hospedagem') delete next.accommodationId;
      if (step === 'passagens') delete next.flight;
      if (step === 'cambio') delete next.fx;
      if (step === 'telefonia') delete next.telecomOfferId;
      if (step === 'extras') next.addonIds = [];
    }
    if (patch.unskip) unskip(patch.unskip);

    return next;
  }

  // ───────────── Catálogo ─────────────

  const catalogService = {
    async search(filters: SearchFilters): Promise<SchoolSearchResult[]> {
      const parsed = validate(searchFiltersSchema, filters) as SearchFilters;
      return searchSchools(await deps.catalog(), parsed);
    },

    async destinations() {
      const catalog = await deps.catalog();
      return catalog.destinationCities().map((city) => {
        const schools = catalog.schoolsInCity(city.id);
        const weekly = schools
          .flatMap((s) => catalog.coursesOf(s.id))
          .map((c) => catalog.toBRL(catalog.minWeekly(c)));
        return {
          city,
          country: catalog.country(city.countryCode) as Country,
          schoolCount: schools.length,
          fromWeeklyBRL: weekly.length ? Math.min(...weekly) : 0,
        };
      });
    },

    async school(id: string): Promise<SchoolDetail> {
      const catalog = await deps.catalog();
      const school = catalog.school(id);
      const city = catalog.city(school?.cityId);
      const country = catalog.country(city?.countryCode);
      if (!school || !city || !country) throw new DomainError('NOT_FOUND', 'Escola não encontrada.');
      return {
        school,
        city,
        country,
        partner: catalog.partner(school.partnerId),
        courses: catalog.coursesOf(school.id),
        accommodations: catalog.accommodationsOf(school.id),
        fees: catalog.feesOf(school.id),
        policy: catalog.policy(school.policyId),
      };
    },

    async course(id: string): Promise<CourseDetail> {
      const catalog = await deps.catalog();
      const course = catalog.course(id);
      if (!course) throw new DomainError('NOT_FOUND', 'Curso não encontrado.');
      const { courses: _ignored, ...detail } = await catalogService.school(course.schoolId);
      const taken = await store.seats.taken(course.startDates.map((d) => d.id));
      const today = now().toISOString().slice(0, 10);
      return {
        ...detail,
        course,
        startDates: course.startDates
          .filter((d) => d.date > today)
          .map((d) => ({ ...d, available: Math.max(0, d.seats - (taken[d.id] ?? 0)) })),
      };
    },

    async searchFlights(params: FlightSearchParams): Promise<FlightOffer[]> {
      const input = validate(flightSearchSchema, params);
      return generateFlightOffers(input, await deps.catalog(), now());
    },

    /** Menor preço por data de ida (até 62 datas), mantendo a duração da viagem. */
    async flightCalendar(params: FlightSearchParams, dates: string[], vary: 'depart' | 'return' = 'depart'): Promise<CalendarDay[]> {
      const input = validate(flightSearchSchema, params);
      const list = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 62);
      return flightPriceCalendar(input, await deps.catalog(), now(), list, vary === 'return' ? 'return' : 'depart');
    },

    async fxQuotes(countryCode: string, foreignAmount: number): Promise<FxQuote[]> {
      const catalog = await deps.catalog();
      const country = catalog.country(countryCode);
      if (!country) throw new DomainError('VALIDATION', 'País inválido.');
      if (!Number.isInteger(foreignAmount) || foreignAmount <= 0) {
        throw new DomainError('VALIDATION', 'Informe o valor que deseja comprar.');
      }
      return catalog
        .offersFor('fx', countryCode)
        .map((offer) => quoteFx(catalog, offer, money(foreignAmount, country.currency)))
        .sort((a, b) => a.totalBRL - b.totalBRL);
    },

    async offers(category: 'telecom' | 'insurance' | 'transfer' | 'visa', countryCode?: string): Promise<(ServiceOffer & { partnerName: string })[]> {
      const catalog = await deps.catalog();
      return catalog
        .offersFor(category, countryCode)
        .map((o) => ({ ...o, partnerName: catalog.partner(o.partnerId)?.name ?? '—' }))
        .sort((a, b) => (a.price?.amount ?? 0) - (b.price?.amount ?? 0));
    },

    async addons(countryCode?: string) {
      const [insurance, transfer, visa] = await Promise.all([
        catalogService.offers('insurance', countryCode),
        catalogService.offers('transfer', countryCode),
        catalogService.offers('visa', countryCode),
      ]);
      return [...insurance, ...transfer, ...visa];
    },
  };

  // ───────────── Planejamentos ─────────────

  const plans = {
    async list(userId: string): Promise<PlanView[]> {
      const catalog = await deps.catalog();
      const list = await store.plans.listByUser(userId);
      const views = await Promise.all(list.map((p) => reprice(p, catalog)));
      return views.sort((a, b) => b.plan.updatedAt.localeCompare(a.plan.updatedAt));
    },

    async get(userId: string, planId: string): Promise<PlanView> {
      return reprice(await ownPlan(userId, planId), await deps.catalog());
    },

    async create(userId: string, patch: PlanPatch = {}): Promise<PlanView> {
      const input = validate(planPatchSchema, patch);
      const catalog = await deps.catalog();
      const selections = applyPatch(emptySelections(), input, catalog);
      const city = catalog.city(selections.cityId);
      const ts = now().toISOString();
      const draft: Plan = {
        id: newId('plan'),
        userId,
        name: input.name ?? (city ? `Intercâmbio em ${city.name}` : 'Meu intercâmbio'),
        status: 'draft',
        selections,
        items: [],
        totalBRL: 0,
        pricedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      };
      const view = await reprice(draft, catalog);
      await store.plans.save(view.plan);
      return view;
    },

    async update(userId: string, planId: string, patch: PlanPatch): Promise<PlanView> {
      const input = validate(planPatchSchema, patch);
      const plan = await ownPlan(userId, planId);
      if (plan.status === 'ordered') throw new DomainError('CONFLICT', 'Este planejamento já foi contratado e não pode ser alterado.');
      const catalog = await deps.catalog();
      const selections = applyPatch(plan.selections, input, catalog);
      const city = catalog.city(selections.cityId);
      const autoName = /^(Meu intercâmbio|Intercâmbio em .+)$/.test(plan.name);
      const view = await reprice(
        {
          ...plan,
          name: input.name ?? (autoName && city ? `Intercâmbio em ${city.name}` : plan.name),
          selections,
          updatedAt: now().toISOString(),
        },
        catalog,
      );
      await store.plans.save(view.plan);
      return view;
    },

    async requote(userId: string, planId: string): Promise<PlanView> {
      const plan = await ownPlan(userId, planId);
      const catalog = await deps.catalog();
      const selections = { ...plan.selections };
      if (selections.flight && selections.flightSearch) {
        const fresh = requoteFlight(selections.flight, selections.flightSearch, catalog, now());
        if (fresh) selections.flight = fresh;
        else {
          delete selections.flight;
          selections.skipped = selections.skipped.filter((s) => s !== 'passagens');
        }
      }
      if (selections.fx) selections.fx = { ...selections.fx, quotedAt: now().toISOString() };
      const view = await reprice({ ...plan, selections, updatedAt: now().toISOString() }, catalog);
      await store.plans.save(view.plan);
      return view;
    },

    async remove(userId: string, planId: string): Promise<void> {
      const plan = await ownPlan(userId, planId);
      if (plan.status === 'ordered') throw new DomainError('CONFLICT', 'Planejamentos contratados não podem ser excluídos.');
      await store.plans.remove(plan.id);
    },
  };

  // ───────────── Financiamento ─────────────

  async function refreshFinancing(request: FinancingRequest): Promise<FinancingRequest> {
    const catalog = await deps.catalog();
    const resolved = resolveDemoFinancing(request, catalog.data.lenders, now());
    if (resolved !== request) await store.financing.save(resolved);
    return resolved;
  }

  const financing = {
    async simulate(userId: string, planId: string, input: { downBRL: number; installments: number }): Promise<FinancingProposal[]> {
      const { downBRL, installments } = validate(financingSimulationSchema, input);
      const { plan } = await plans.get(userId, planId);
      const catalog = await deps.catalog();
      return simulateFinancing({ totalBRL: plan.totalBRL, downBRL, installments }, catalog.data.lenders);
    },

    async submit(userId: string, planId: string, input: FinancingSubmitInput): Promise<FinancingRequest> {
      const data = validate(financingSubmitSchema, input);
      const { plan, issues } = await plans.get(userId, planId);
      if (plan.status === 'ordered') throw new DomainError('CONFLICT', 'Este planejamento já foi contratado.');
      if (issues.length) throw new DomainError('VALIDATION', issues[0]?.message ?? 'Revise o planejamento antes de financiar.');
      const catalog = await deps.catalog();
      const proposals = simulateFinancing({ totalBRL: plan.totalBRL, downBRL: data.downBRL, installments: data.installments }, catalog.data.lenders);
      const chosen = proposals.find((p) => p.id === data.proposalId);
      if (!chosen) throw new DomainError('CONFLICT', 'A proposta mudou. Simule novamente.');
      if (!chosen.eligible) throw new DomainError('VALIDATION', chosen.ineligibleReason ?? 'Proposta indisponível para estes valores.');
      const ts = now().toISOString();
      const request: FinancingRequest = {
        id: newId('fin'),
        userId,
        planId: plan.id,
        planName: plan.name,
        totalBRL: plan.totalBRL,
        downBRL: data.downBRL,
        installments: data.installments,
        declaredIncomeBRL: data.declaredIncomeBRL,
        cpfMasked: maskCPF(data.cpf),
        proposals,
        chosenProposalId: chosen.id,
        status: 'submitted',
        events: [{ status: 'submitted', at: ts, note: `Solicitação enviada para ${chosen.lenderName} (simulação, nenhuma consulta real de crédito).` }],
        createdAt: ts,
        submittedAt: ts,
        isDemo: true,
      };
      await store.financing.save(request);
      await store.audit.add({ actorId: userId, action: 'financing.submitted', entity: 'financing_request', entityId: request.id, data: { lender: chosen.lenderId }, at: ts });
      return request;
    },

    async get(userId: string, id: string): Promise<FinancingRequest> {
      const request = await store.financing.get(id);
      if (!request || request.userId !== userId) throw new DomainError('NOT_FOUND', 'Solicitação não encontrada.');
      return refreshFinancing(request);
    },

    async list(userId: string): Promise<FinancingRequest[]> {
      const list = await store.financing.listByUser(userId);
      const fresh = await Promise.all(list.map(refreshFinancing));
      return fresh.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async cancel(userId: string, id: string): Promise<FinancingRequest> {
      const request = await financing.get(userId, id);
      if (!['submitted', 'in_analysis', 'approved'].includes(request.status)) {
        throw new DomainError('CONFLICT', 'Esta solicitação não pode mais ser cancelada.');
      }
      const ts = now().toISOString();
      const next: FinancingRequest = {
        ...request,
        status: 'cancelled',
        events: [...request.events, { status: 'cancelled', at: ts, note: 'Cancelada por você.' }],
      };
      await store.financing.save(next);
      return next;
    },
  };

  // ───────────── Checkout e pedidos ─────────────

  const checkout = {
    async prepare(userId: string, planId: string) {
      const view = await plans.get(userId, planId);
      const requests = await financing.list(userId);
      const approved = requests.filter(
        (r) => r.planId === planId && r.status === 'approved' && r.totalBRL === view.plan.totalBRL,
      );
      const states = stepStates(view.plan.selections);
      const blocking = [...view.issues.map((i) => i.message)];
      if (states.destino !== 'done' || states.curso !== 'done') blocking.unshift('Conclua as etapas de destino e curso.');
      return { ...view, approvedFinancing: approved, blocking };
    },

    async place(userId: string, planId: string, input: CheckoutInput): Promise<Order> {
      const data = validate(checkoutSchema, input);
      const catalog = await deps.catalog();
      const raw = await ownPlan(userId, planId);
      if (raw.status === 'ordered') {
        // Mesmo toque repetido (ou reenvio após queda de conexão): devolve o pedido já criado.
        const existing = raw.orderId ? await store.orders.get(raw.orderId) : undefined;
        if (existing && data.idempotencyKey && existing.idempotencyKey === data.idempotencyKey) return existing;
        throw new DomainError('CONFLICT', 'Este planejamento já foi contratado.');
      }
      const { plan, issues } = await reprice(raw, catalog);
      const states = stepStates(plan.selections);
      if (states.destino !== 'done' || states.curso !== 'done') {
        throw new DomainError('VALIDATION', 'Conclua as etapas de destino e curso antes de contratar.');
      }
      const issue = issues[0];
      if (issue) {
        const code = issue.code === 'QUOTE_EXPIRED' ? 'QUOTE_EXPIRED' : issue.code === 'NO_SEATS' ? 'NO_SEATS' : 'VALIDATION';
        throw new DomainError(code, issue.message);
      }
      if (data.expectedTotalBRL !== undefined && data.expectedTotalBRL !== plan.totalBRL) {
        throw new DomainError('PRICE_CHANGED', 'O valor do pacote foi atualizado. Confira o novo total antes de confirmar.', {
          totalBRL: plan.totalBRL,
        });
      }

      let financingRequest: FinancingRequest | undefined;
      if (data.method === 'financing') {
        if (!data.financingRequestId) throw new DomainError('VALIDATION', 'Escolha o financiamento aprovado.');
        financingRequest = await financing.get(userId, data.financingRequestId);
        if (financingRequest.planId !== plan.id || financingRequest.status !== 'approved') {
          throw new DomainError('FINANCING_NOT_APPROVED', 'O financiamento precisa estar aprovado para este planejamento.');
        }
        if (financingRequest.totalBRL !== plan.totalBRL) {
          throw new DomainError('FINANCING_NOT_APPROVED', 'O valor do pacote mudou desde a simulação. Faça uma nova solicitação.');
        }
      }

      const course = catalog.course(plan.selections.courseId);
      const start = course?.startDates.find((d) => d.id === plan.selections.startDateId);
      if (!start) throw new DomainError('VALIDATION', 'Escolha a data de início do curso.');
      const reserved = await store.seats.reserve(start.id, start.seats);
      if (!reserved) throw new DomainError('NO_SEATS', 'A última vaga desta data acabou de ser ocupada. Escolha outra data.');

      // Milhas: só da conta do próprio cliente, com autorização explícita e saldo suficiente.
      let loyaltyAccount: string | undefined;
      const milesItem = plan.items.find((i) => i.miles);
      if (milesItem?.miles) {
        if (!data.loyalty) {
          throw new DomainError('VALIDATION', `Informe sua conta ${milesItem.miles.programName} para pagar a passagem com milhas.`);
        }
        if (data.loyalty.programId !== milesItem.miles.programId) {
          throw new DomainError('VALIDATION', `A passagem é paga com milhas ${milesItem.miles.programName}. Informe uma conta desse programa.`);
        }
        const balance = demoMilesBalance(data.loyalty.programId, data.loyalty.accountNumber);
        if (balance < milesItem.miles.amount) {
          throw new DomainError(
            'VALIDATION',
            `Saldo insuficiente: a conta tem ${balance.toLocaleString('pt-BR')} milhas e a passagem usa ${milesItem.miles.amount.toLocaleString('pt-BR')}. Escolha milhas + reais ou pague em reais.`,
            { balance },
          );
        }
        loyaltyAccount = data.loyalty.accountNumber;
      }

      const order = buildOrder({ plan, catalog, method: data.method, financing: financingRequest, now: now(), newId, loyaltyAccount, idempotencyKey: data.idempotencyKey });
      await store.orders.save(order);
      await store.plans.save({ ...plan, status: 'ordered', orderId: order.id, updatedAt: order.createdAt });
      await store.audit.add({
        actorId: userId,
        action: 'order.created',
        entity: 'order',
        entityId: order.id,
        data: { totalBRL: order.totalBRL, method: data.method, test: true },
        at: order.createdAt,
      });
      return order;
    },
  };

  const loyalty = {
    /** Saldo da conta no programa (DEMONSTRATIVO: valor fictício e estável por número de conta). */
    async balance(programId: string, accountNumber: string) {
      const catalog = await deps.catalog();
      const program = catalog.loyaltyProgram(programId);
      if (!program) throw new DomainError('NOT_FOUND', 'Programa de fidelidade não encontrado.');
      const input = validate(loyaltyAccountSchema, { programId, accountNumber });
      return {
        programId,
        programName: program.name,
        accountMasked: maskLoyaltyAccount(input.accountNumber),
        balance: demoMilesBalance(programId, input.accountNumber),
        isDemo: true as const,
      };
    },
  };

  /** Lê o pedido do dono e aplica o que depende do tempo (repasses vencidos, estornos concluídos no teste). */
  async function ownOrder(userId: string, orderId: string): Promise<Order> {
    const order = await store.orders.get(orderId);
    if (!order || order.userId !== userId) throw new DomainError('NOT_FOUND', 'Pedido não encontrado.');
    const synced = syncOrder(order, now(), newId);
    if (synced !== order) await store.orders.save(synced);
    return synced;
  }

  const support = {
    async list(userId: string): Promise<SupportTicket[]> {
      const list = await store.support.listByUser(userId);
      return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async get(userId: string, ticketId: string): Promise<SupportTicket> {
      const ticket = await store.support.get(ticketId);
      if (!ticket || ticket.userId !== userId) throw new DomainError('NOT_FOUND', 'Chamado não encontrado.');
      return ticket;
    },

    async create(userId: string, input: unknown, extra: { refundId?: string } = {}): Promise<SupportTicket> {
      const data = validate(ticketCreateSchema, input);
      if (data.orderId) await ownOrder(userId, data.orderId);
      const at = now().toISOString();
      const id = newId('tk');
      const protocol = ticketProtocol(id, at);
      const ticket: SupportTicket = {
        id,
        protocol,
        userId,
        category: data.category as TicketCategory,
        subject: data.subject,
        orderId: data.orderId,
        refundId: extra.refundId,
        channel: data.channel,
        status: 'open',
        createdAt: at,
        updatedAt: at,
        dueAt: new Date(now().getTime() + SUPPORT_SLA_DAYS * 86_400_000).toISOString(),
        messages: [
          { id: newId('msg'), author: 'user', authorName: 'Você', body: data.body, at },
          {
            id: newId('msg'),
            author: 'bot',
            authorName: BOT_NAME,
            body: `Recebemos seu chamado sobre "${TICKET_CATEGORY_LABEL[data.category as TicketCategory]}". Protocolo ${protocol}. Uma pessoa da equipe responde em até ${SUPPORT_SLA_DAYS} dias, aqui e por e-mail.`,
            at,
          },
        ],
        isTest: true,
      };
      await store.support.save(ticket);
      await store.audit.add({ actorId: userId, action: 'support.ticket_created', entity: 'support_ticket', entityId: id, data: { protocol, category: data.category }, at });
      return ticket;
    },

    async reply(userId: string, ticketId: string, input: unknown): Promise<SupportTicket> {
      const { body } = validate(ticketReplySchema, input);
      const ticket = await support.get(userId, ticketId);
      if (ticket.status === 'closed') throw new DomainError('CONFLICT', 'Este chamado está encerrado. Abra um novo, se precisar.');
      const at = now().toISOString();
      const next: SupportTicket = {
        ...ticket,
        status: ticket.status === 'resolved' ? 'open' : ticket.status,
        updatedAt: at,
        messages: [...ticket.messages, { id: newId('msg'), author: 'user', authorName: 'Você', body, at }],
      };
      await store.support.save(next);
      return next;
    },

    async close(userId: string, ticketId: string): Promise<SupportTicket> {
      const ticket = await support.get(userId, ticketId);
      const next: SupportTicket = { ...ticket, status: 'closed', updatedAt: now().toISOString() };
      await store.support.save(next);
      return next;
    },
  };

  const orders = {
    async list(userId: string): Promise<Order[]> {
      const list = await store.orders.listByUser(userId);
      const synced = await Promise.all(
        list.map(async (o) => {
          const s = syncOrder(o, now(), newId);
          if (s !== o) await store.orders.save(s);
          return s;
        }),
      );
      return synced.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    get: (userId: string, orderId: string): Promise<Order> => ownOrder(userId, orderId),

    /** Equivale ao webhook do provedor em ambiente de teste. Nada é cobrado. */
    async confirmTestPayment(userId: string, orderId: string): Promise<Order> {
      const order = await ownOrder(userId, orderId);
      if (order.status === 'cancelled') throw new DomainError('CONFLICT', 'Pedido cancelado.');
      const next = authorizePayment(order, now(), newId);
      if (next !== order) {
        await store.orders.save(next);
        await store.audit.add({ actorId: userId, action: 'payment.test_authorized', entity: 'payment', entityId: next.payment.id, data: { chargeBRL: next.payment.chargeBRL }, at: now().toISOString() });
      }
      return next;
    },

    /** Quanto volta de cada item se o estorno for pedido agora. */
    async refundQuote(userId: string, orderId: string): Promise<RefundQuoteLine[]> {
      const order = await ownOrder(userId, orderId);
      return quoteRefund(order, await deps.catalog(), now());
    },

    async requestRefund(userId: string, orderId: string, input: unknown): Promise<{ order: Order; refunds: Refund[] }> {
      const data = validate(refundRequestSchema, input);
      const catalog = await deps.catalog();
      const order = await ownOrder(userId, orderId);
      // Itens fora da regra vão para análise com protocolo do SAC.
      const quote = quoteRefund(order, catalog, now());
      const needsReview = data.itemIds.some((id) => quote.find((l) => l.orderItemId === id && l.refundable && l.refundBRL === 0));
      let ticket: SupportTicket | undefined;
      if (needsReview && data.requestReview) {
        ticket = await support.create(userId, {
          category: 'estorno',
          subject: `Análise de estorno · pedido ${order.code}`,
          body: data.note && data.note.length >= 10 ? data.note : `Peço análise de estorno fora da regra. Motivo: ${data.reason}.`,
          orderId,
          channel: 'app',
        });
      }
      const result = requestRefund(order, catalog, data, now(), newId, ticket?.protocol);
      if (ticket) {
        const review = result.created.find((r) => r.status === 'requested');
        if (review) await store.support.save({ ...ticket, refundId: review.id });
      }
      // Curso estornado por inteiro devolve a vaga da turma.
      const plan = await store.plans.get(order.planId);
      const startId = plan?.selections.startDateId;
      const courseRefunded = result.order.items.some((i) => i.kind === 'course' && i.escrow.status === 'refunded' && !order.items.find((o) => o.id === i.id && o.escrow.status === 'refunded'));
      if (courseRefunded && startId) await store.seats.release(startId);
      await store.orders.save(result.order);
      for (const r of result.created) {
        await store.audit.add({
          actorId: userId,
          action: r.status === 'requested' ? 'refund.review_requested' : 'refund.approved',
          entity: 'refund',
          entityId: r.id,
          data: { orderId, amountBRL: r.amountBRL, toCustomerBRL: r.toCustomerBRL, toLenderBRL: r.toLenderBRL, items: r.lines.map((l) => l.orderItemId), reason: r.reason },
          at: now().toISOString(),
        });
      }
      return { order: result.order, refunds: result.created };
    },

    /** Cancela um pedido ainda não pago: devolve a vaga e reabre o planejamento. */
    async cancel(userId: string, orderId: string): Promise<Order> {
      const order = await ownOrder(userId, orderId);
      const next = cancelUnpaidOrder(order, now());
      await store.orders.save(next);
      const plan = await store.plans.get(order.planId);
      if (plan) {
        if (plan.selections.startDateId) await store.seats.release(plan.selections.startDateId);
        await store.plans.save({ ...plan, status: 'draft', orderId: undefined, updatedAt: now().toISOString() });
      }
      await store.audit.add({ actorId: userId, action: 'order.cancelled_unpaid', entity: 'order', entityId: orderId, at: now().toISOString() });
      return next;
    },
  };

  /** Eventos vindos do provedor de pagamento (webhook já autenticado). Rodam com o escopo de serviço. */
  const provider = {
    async paymentAuthorized(orderId: string, amountBRL: number): Promise<Order> {
      const order = await store.orders.get(orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Pedido não encontrado.');
      const next = authorizePayment(order, now(), newId, amountBRL);
      if (next !== order) {
        await store.orders.save(next);
        await store.audit.add({ actorId: 'provider', action: 'payment.authorized', entity: 'payment', entityId: next.payment.id, data: { amountBRL }, at: now().toISOString() });
      }
      return next;
    },
    async paymentFailed(orderId: string, reason?: string): Promise<void> {
      await store.audit.add({ actorId: 'provider', action: 'payment.failed', entity: 'order', entityId: orderId, data: { reason }, at: now().toISOString() });
    },
    async refundCompleted(orderId: string, refundId: string): Promise<Order> {
      const order = await store.orders.get(orderId);
      const refund = order?.refunds.find((r) => r.id === refundId);
      if (!order || !refund) throw new DomainError('NOT_FOUND', 'Estorno não encontrado.');
      if (refund.status === 'paid') return order;
      if (refund.status !== 'approved') throw new DomainError('CONFLICT', 'Estorno não está em processamento.');
      const at = now().toISOString();
      const next: Order = { ...order, refunds: order.refunds.map((r) => (r.id === refundId ? { ...r, status: 'paid', completedAt: at } : r)) };
      await store.orders.save(next);
      await store.audit.add({ actorId: 'provider', action: 'refund.completed', entity: 'refund', entityId: refundId, data: { amountBRL: refund.amountBRL }, at });
      return next;
    },
  };

  const favorites = {
    list: (userId: string) => store.favorites.listByUser(userId),
    async toggle(userId: string, kind: Favorite['kind'], refId: string): Promise<boolean> {
      const list = await store.favorites.listByUser(userId);
      if (list.some((f) => f.kind === kind && f.refId === refId)) {
        await store.favorites.remove(userId, kind, refId);
        return false;
      }
      await store.favorites.add({ userId, kind, refId, at: now().toISOString() });
      return true;
    },
  };

  const searches = {
    list: (userId: string) => store.searches.listByUser(userId, 10),
    async record(userId: string, filters: SearchFilters, label: string): Promise<SearchEntry> {
      const entry: SearchEntry = { id: newId('srch'), userId, filters, label, at: now().toISOString() };
      await store.searches.add(entry);
      return entry;
    },
  };

  return { catalog: catalogService, plans, financing, checkout, orders, favorites, searches, loyalty, support, provider };
}

export type Services = ReturnType<typeof createServices>;
