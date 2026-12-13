import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { Catalog, DomainError, MemoryStore, createServices, type Services } from '../src';
import { seed } from '../src/seed';

const catalog = new Catalog(seed);
let clock = new Date('2026-10-10T12:00:00Z');
const advance = (sec: number) => {
  clock = new Date(clock.getTime() + sec * 1000);
};

let store: MemoryStore;
let svc: Services;
const ALICE = 'user_alice';
const BOB = 'user_bob';

beforeEach(() => {
  clock = new Date('2026-10-10T12:00:00Z');
  store = new MemoryStore();
  svc = createServices({ store, catalog: async () => catalog, now: () => clock });
});

async function buildPlan(userId = ALICE) {
  const created = await svc.plans.create(userId, { cityId: 'toronto', type: 'idiomas', startMonth: '2027-02', weeks: 12 });
  const detail = await svc.catalog.course('crs-maplecrest-geral');
  const start = detail.startDates.find((d) => d.available > 0 && d.date.startsWith('2027-02'));
  assert.ok(start);
  await svc.plans.update(userId, created.plan.id, { courseId: 'crs-maplecrest-geral', startDateId: start.id, weeks: 12 });
  await svc.plans.update(userId, created.plan.id, { accommodationId: 'acc-maplecrest-1' });
  const flights = await svc.catalog.searchFlights({ origin: 'GRU', destination: 'YYZ', departDate: '2027-01-30', returnDate: '2027-04-24', passengers: 1 });
  const flight = flights[0];
  assert.ok(flight);
  await svc.plans.update(userId, created.plan.id, {
    flightId: flight.id,
    flightSearch: { origin: 'GRU', destination: 'YYZ', departDate: '2027-01-30', returnDate: '2027-04-24', passengers: 1 },
  });
  await svc.plans.update(userId, created.plan.id, { fx: { offerId: 'off-bussola-cartao', foreignAmount: 160000 } });
  await svc.plans.update(userId, created.plan.id, { skip: 'telefonia' });
  return svc.plans.update(userId, created.plan.id, { addonIds: ['off-amparo-completo', 'off-visto-completo'] });
}

describe('fluxo principal', () => {
  it('monta o pacote e fica pronto para contratar', async () => {
    const view = await buildPlan();
    assert.equal(view.plan.status, 'ready');
    assert.equal(view.issues.length, 0);
    assert.equal(view.progress, 1);
    const kinds = new Set(view.plan.items.map((i) => i.kind));
    for (const k of ['course', 'fee', 'accommodation', 'flight', 'fx', 'addon']) assert.ok(kinds.has(k as never), k);
    assert.equal(view.plan.name, 'Intercâmbio em Toronto');
  });

  it('trocar a cidade limpa escolhas que dependem dela', async () => {
    const view = await buildPlan();
    const changed = await svc.plans.update(ALICE, view.plan.id, { cityId: 'dublin' });
    const s = changed.plan.selections;
    assert.equal(s.courseId, undefined);
    assert.equal(s.flight, undefined);
    assert.equal(s.fx, undefined);
    assert.deepEqual(s.addonIds, ['off-amparo-completo']); // assessoria de visto não atende a Irlanda
    assert.equal(changed.plan.name, 'Intercâmbio em Dublin');
  });

  it('recusa duração fora do curso e curso de outra cidade', async () => {
    const view = await buildPlan();
    await assert.rejects(svc.plans.update(ALICE, view.plan.id, { weeks: 60 }), /de 2 a 52 semanas/);
    await assert.rejects(svc.plans.update(ALICE, view.plan.id, { courseId: 'crs-liffey-geral' }), /outra cidade/);
  });

  it('isola planejamentos entre usuários', async () => {
    const view = await buildPlan();
    await assert.rejects(svc.plans.get(BOB, view.plan.id), (e: unknown) => e instanceof DomainError && e.code === 'NOT_FOUND');
  });

  it('financia, aguarda a resposta demonstrativa e contrata', async () => {
    const view = await buildPlan();
    const total = view.plan.totalBRL;
    const down = Math.round(total * 0.2);
    const proposals = await svc.financing.simulate(ALICE, view.plan.id, { downBRL: down, installments: 24 });
    const chosen = proposals.find((p) => p.eligible);
    assert.ok(chosen);
    const request = await svc.financing.submit(ALICE, view.plan.id, {
      downBRL: down,
      installments: 24,
      proposalId: chosen.id,
      declaredIncomeBRL: chosen.installmentBRL * 5,
      cpf: '529.982.247-25',
      consent: true,
    });
    assert.equal(request.status, 'submitted');
    assert.equal(request.cpfMasked, '***.982.247-**');

    advance(20);
    assert.equal((await svc.financing.get(ALICE, request.id)).status, 'in_analysis');
    advance(30);
    const decided = await svc.financing.get(ALICE, request.id);
    assert.equal(decided.status, 'approved');
    assert.equal(decided.events.length, 3);

    const prep = await svc.checkout.prepare(ALICE, view.plan.id);
    assert.equal(prep.approvedFinancing.length, 1);
    assert.deepEqual(prep.blocking, []);

    const order = await svc.checkout.place(ALICE, view.plan.id, {
      method: 'financing',
      acceptTerms: true,
      financingRequestId: request.id,
      expectedTotalBRL: total,
    });
    assert.equal(order.status, 'pending_payment');
    assert.equal(order.payment.chargeBRL, down);
    assert.equal(order.payment.financedBRL, total - down);
    assert.equal(order.payment.splits.reduce((a, s) => a + s.amountBRL, 0), total);
    assert.ok(order.isTest && order.payment.isTest);

    const paid = await svc.orders.confirmTestPayment(ALICE, order.id);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payment.status, 'authorized');

    const after = await svc.plans.get(ALICE, view.plan.id);
    assert.equal(after.plan.status, 'ordered');
    await assert.rejects(svc.plans.update(ALICE, view.plan.id, { weeks: 10 }), /já foi contratado/);
    await assert.rejects(svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true }), /já foi contratado/);
  });

  it('recusa quando a renda informada não comporta a parcela', async () => {
    const view = await buildPlan();
    const proposals = await svc.financing.simulate(ALICE, view.plan.id, { downBRL: 0, installments: 36 });
    const chosen = proposals.find((p) => p.eligible);
    assert.ok(chosen);
    const request = await svc.financing.submit(ALICE, view.plan.id, {
      downBRL: 0, installments: 36, proposalId: chosen.id, declaredIncomeBRL: chosen.installmentBRL, cpf: '52998224725', consent: true,
    });
    advance(60);
    assert.equal((await svc.financing.get(ALICE, request.id)).status, 'rejected');
    await assert.rejects(
      svc.checkout.place(ALICE, view.plan.id, { method: 'financing', acceptTerms: true, financingRequestId: request.id }),
      (e: unknown) => e instanceof DomainError && e.code === 'FINANCING_NOT_APPROVED',
    );
  });

  it('bloqueia cotação vencida até atualizar', async () => {
    const view = await buildPlan();
    advance(3 * 3600);
    const stale = await svc.plans.get(ALICE, view.plan.id);
    assert.ok(stale.issues.some((i) => i.code === 'QUOTE_EXPIRED'));
    await assert.rejects(
      svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true }),
      (e: unknown) => e instanceof DomainError && e.code === 'QUOTE_EXPIRED',
    );
    const fresh = await svc.plans.requote(ALICE, view.plan.id);
    assert.equal(fresh.issues.length, 0);
    const order = await svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true });
    assert.ok(order.payment.pixCode?.includes('SANDBOX'));
  });

  it('avisa quando o total mudou e exige aceite dos termos', async () => {
    const view = await buildPlan();
    await assert.rejects(
      svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: false as unknown as true }),
      /aceitar os termos/,
    );
    await assert.rejects(
      svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true, expectedTotalBRL: view.plan.totalBRL - 1 }),
      (e: unknown) => e instanceof DomainError && e.code === 'PRICE_CHANGED',
    );
  });

  it('não vende além das vagas da data de início', async () => {
    const course = catalog.course('crs-maplecrest-geral');
    const start = course?.startDates.find((d) => d.seats === 1) ?? course?.startDates.find((d) => d.seats > 0);
    assert.ok(course && start);
    for (let i = 0; i < start.seats; i++) assert.equal(await store.seats.reserve(start.id, start.seats), true);
    const created = await svc.plans.create(ALICE, { cityId: 'toronto', weeks: 4, startMonth: start.date.slice(0, 7) });
    const view = await svc.plans.update(ALICE, created.plan.id, { courseId: course.id, startDateId: start.id, weeks: 4 });
    assert.ok(view.issues.some((i) => i.code === 'NO_SEATS'));
    await assert.rejects(
      svc.checkout.place(ALICE, created.plan.id, { method: 'pix', acceptTerms: true }),
      (e: unknown) => e instanceof DomainError && e.code === 'NO_SEATS',
    );
  });

  it('recalcula o preço da passagem no servidor e recusa voo inexistente', async () => {
    const view = await buildPlan();
    const flight = view.plan.selections.flight;
    assert.ok(flight);
    const fresh = (await svc.catalog.searchFlights(view.plan.selections.flightSearch!)).find((o) => o.id === flight.id);
    assert.equal(flight.totalBRL, fresh?.totalBRL);
    await assert.rejects(
      svc.plans.update(ALICE, view.plan.id, { flightId: 'flt_inexistente' }),
      (e: unknown) => e instanceof DomainError && e.code === 'CONFLICT',
    );
  });

  it('paga a passagem com milhas da conta do cliente', async () => {
    const created = await svc.plans.create(ALICE, { cityId: 'dublin', startMonth: '2027-01', weeks: 8 });
    const detail = await svc.catalog.course('crs-liffey-geral');
    const start = detail.startDates.find((d) => d.available > 0);
    assert.ok(start);
    await svc.plans.update(ALICE, created.plan.id, { courseId: 'crs-liffey-geral', startDateId: start.id, weeks: 8 });
    const params = { origin: 'GRU', destination: 'DUB', departDate: '2027-01-08', returnDate: '2027-03-06', passengers: 1 };
    const offers = await svc.catalog.searchFlights(params);
    const withMiles = offers.find((o) => o.miles);
    const noMiles = offers.find((o) => !o.miles);
    assert.ok(withMiles?.miles && noMiles);

    // Companhia sem programa integrado não aceita milhas
    await svc.plans.update(ALICE, created.plan.id, { flightId: noMiles.id, flightSearch: params });
    await assert.rejects(svc.plans.update(ALICE, created.plan.id, { flightPayment: 'miles' }), /não aceita milhas/);

    const cashView = await svc.plans.update(ALICE, created.plan.id, { flightId: withMiles.id, flightSearch: params });
    const milesView = await svc.plans.update(ALICE, created.plan.id, { flightPayment: 'miles' });
    const item = milesView.plan.items.find((i) => i.kind === 'flight');
    assert.equal(item?.totalBRL, withMiles.miles.taxesBRL);
    assert.deepEqual(item?.miles, { programId: withMiles.miles.programId, programName: withMiles.miles.programName, amount: withMiles.miles.fullMiles, mode: 'miles' });
    assert.equal(cashView.plan.totalBRL - milesView.plan.totalBRL, withMiles.totalBRL - withMiles.miles.taxesBRL);

    const mixed = await svc.plans.update(ALICE, created.plan.id, { flightPayment: 'mixed' });
    assert.equal(mixed.plan.items.find((i) => i.kind === 'flight')?.totalBRL, withMiles.miles.mixedCashBRL);
    await svc.plans.update(ALICE, created.plan.id, { flightPayment: 'miles' });

    // Checkout exige conta do programa, autorização e saldo
    await assert.rejects(svc.checkout.place(ALICE, created.plan.id, { method: 'pix', acceptTerms: true }), /Informe sua conta/);
    let lowAccount = '12345671';
    for (let i = 1; (await svc.loyalty.balance(withMiles.miles.programId, lowAccount)).balance >= withMiles.miles.fullMiles; i++) {
      lowAccount = String(12345671 + i * 10);
    }
    await assert.rejects(
      svc.checkout.place(ALICE, created.plan.id, {
        method: 'pix',
        acceptTerms: true,
        loyalty: { programId: withMiles.miles.programId, accountNumber: lowAccount, consent: true },
      }),
      /Saldo insuficiente/,
    );
    const order = await svc.checkout.place(ALICE, created.plan.id, {
      method: 'pix',
      acceptTerms: true,
      loyalty: { programId: withMiles.miles.programId, accountNumber: '9876 5432 10', consent: true },
    });
    const flightItem = order.items.find((i) => i.kind === 'flight');
    assert.equal(flightItem?.commissionBRL, 0);
    assert.equal(flightItem?.miles?.status, 'reserved');
    assert.equal(flightItem?.miles?.accountMasked, '•••• 3210');
    assert.equal(order.payment.splits.reduce((a, x) => a + x.amountBRL, 0), order.totalBRL);
    const paid = await svc.orders.confirmTestPayment(ALICE, order.id);
    assert.equal(paid.items.find((i) => i.kind === 'flight')?.miles?.status, 'debited');
  });

  it('favoritos alternam e buscas ficam no histórico', async () => {
    assert.equal(await svc.favorites.toggle(ALICE, 'school', 'sch-thames'), true);
    assert.equal((await svc.favorites.list(ALICE)).length, 1);
    assert.equal(await svc.favorites.toggle(ALICE, 'school', 'sch-thames'), false);
    await svc.searches.record(ALICE, { cityId: 'dublin' }, 'Dublin');
    await svc.searches.record(ALICE, { cityId: 'dublin' }, 'Dublin');
    assert.equal((await svc.searches.list(ALICE)).length, 1);
  });
});
