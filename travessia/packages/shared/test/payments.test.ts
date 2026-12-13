import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  ACCOUNT,
  Catalog,
  DomainError,
  MemoryStore,
  accountBalance,
  botReply,
  createServices,
  orderMoneySummary,
  reconcileOrder,
  type Order,
  type Services,
} from '../src';
import { seed } from '../src/seed';

const catalog = new Catalog(seed);
let clock = new Date('2026-10-10T12:00:00Z');
const advanceDays = (d: number) => {
  clock = new Date(clock.getTime() + d * 86_400_000);
};
const advanceSec = (s: number) => {
  clock = new Date(clock.getTime() + s * 1000);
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

async function readyPlan(userId = ALICE) {
  const created = await svc.plans.create(userId, { cityId: 'toronto', type: 'idiomas', startMonth: '2027-02', weeks: 12 });
  const detail = await svc.catalog.course('crs-maplecrest-geral');
  const start = detail.startDates.find((d) => d.available > 0 && d.date.startsWith('2027-02'));
  assert.ok(start);
  await svc.plans.update(userId, created.plan.id, { courseId: 'crs-maplecrest-geral', startDateId: start.id, weeks: 12 });
  const search = { origin: 'GRU', destination: 'YYZ', departDate: '2027-01-30', returnDate: '2027-04-24', passengers: 1 };
  const flight = (await svc.catalog.searchFlights(search))[0];
  assert.ok(flight);
  await svc.plans.update(userId, created.plan.id, { flightId: flight.id, flightSearch: search });
  await svc.plans.update(userId, created.plan.id, { fx: { offerId: 'off-bussola-cartao', foreignAmount: 160000 } });
  await svc.plans.update(userId, created.plan.id, { skip: 'hospedagem' });
  await svc.plans.update(userId, created.plan.id, { skip: 'telefonia' });
  return svc.plans.update(userId, created.plan.id, { skip: 'extras' });
}

async function paidOrder(): Promise<Order> {
  const view = await readyPlan();
  const order = await svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true, expectedTotalBRL: view.plan.totalBRL, idempotencyKey: 'chave-teste-0001' });
  return svc.orders.confirmTestPayment(ALICE, order.id);
}

const item = (o: Order, kind: string) => {
  const found = o.items.find((i) => i.kind === kind);
  assert.ok(found, kind);
  return found;
};

describe('custódia e repasse', () => {
  it('pagamento entra em custódia e a passagem é repassada na emissão', async () => {
    const order = await paidOrder();
    assert.equal(order.status, 'paid');
    assert.deepEqual(reconcileOrder(order), []);
    assert.equal(item(order, 'flight').escrow.status, 'released');
    assert.equal(item(order, 'course').escrow.status, 'held');
    assert.equal(item(order, 'fx').escrow.status, 'held');
    const money = orderMoneySummary(order);
    assert.equal(money.custodyBRL + money.releasedBRL, order.totalBRL);
    assert.equal(accountBalance(order.ledger, ACCOUNT.supplier(item(order, 'flight').partnerId), item(order, 'flight').id), item(order, 'flight').supplierBRL);
  });

  it('libera câmbio na liquidação e a escola 30 dias antes do início', async () => {
    let order = await paidOrder();
    advanceDays(4);
    order = await svc.orders.get(ALICE, order.id);
    assert.equal(item(order, 'fx').escrow.status, 'released');
    assert.equal(item(order, 'course').escrow.status, 'held');
    const releaseAt = item(order, 'course').escrow.releaseAt as string;
    assert.ok(releaseAt.startsWith('2027-01'), releaseAt);
    clock = new Date(new Date(releaseAt).getTime() + 1000);
    order = await svc.orders.get(ALICE, order.id);
    assert.ok(order.items.every((i) => i.escrow.status === 'released'));
    assert.equal(orderMoneySummary(order).custodyBRL, 0);
    assert.equal(orderMoneySummary(order).releasedBRL, order.totalBRL);
    assert.deepEqual(reconcileOrder(order), []);
  });

  it('não confirma pagamento com valor diferente do pedido', async () => {
    const { authorizePayment } = await import('../src');
    const view = await readyPlan();
    const order = await svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true });
    assert.throws(() => authorizePayment(order, clock, (p) => `${p}_x`, order.payment.chargeBRL - 1), /Valor pago diferente/);
  });

  it('checkout repetido com a mesma chave devolve o mesmo pedido', async () => {
    const view = await readyPlan();
    const input = { method: 'pix' as const, acceptTerms: true as const, idempotencyKey: 'toque-duplo-123' };
    const a = await svc.checkout.place(ALICE, view.plan.id, input);
    const b = await svc.checkout.place(ALICE, view.plan.id, input);
    assert.equal(a.id, b.id);
    await assert.rejects(svc.checkout.place(ALICE, view.plan.id, { ...input, idempotencyKey: 'outra-chave-456' }), /já foi contratado/);
  });

  it('cancela pedido não pago, devolve a vaga e reabre o planejamento', async () => {
    const view = await readyPlan();
    const order = await svc.checkout.place(ALICE, view.plan.id, { method: 'pix', acceptTerms: true });
    const startId = view.plan.selections.startDateId as string;
    assert.equal((await store.seats.taken([startId]))[startId], 1);
    const cancelled = await svc.orders.cancel(ALICE, order.id);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal((await store.seats.taken([startId]))[startId], 0);
    assert.equal((await svc.plans.get(ALICE, view.plan.id)).plan.status, 'ready');
    await assert.rejects(svc.orders.confirmTestPayment(ALICE, order.id), /cancelado/);
  });
});

describe('estorno', () => {
  it('até 7 dias: arrependimento devolve 100% da escola, ainda em custódia', async () => {
    const order = await paidOrder();
    advanceDays(2);
    const quote = await svc.orders.refundQuote(ALICE, order.id);
    const course = quote.find((l) => l.orderItemId === item(order, 'course').id);
    assert.equal(course?.percent, 100);
    assert.match(course?.rule ?? '', /arrependimento/);
    const fees = order.items.filter((i) => i.kind === 'course' || i.kind === 'fee').map((i) => i.id);
    const { order: after, refunds } = await svc.orders.requestRefund(ALICE, order.id, { itemIds: fees, reason: 'arrependimento' });
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0]?.status, 'approved');
    assert.equal(refunds[0]?.toCustomerBRL, refunds[0]?.amountBRL);
    assert.equal(after.status, 'partially_refunded');
    assert.ok(after.items.filter((i) => fees.includes(i.id)).every((i) => i.escrow.status === 'refunded'));
    assert.deepEqual(reconcileOrder(after), []);
    // A vaga da turma volta.
    const plan = await store.plans.get(after.planId);
    const startId = plan?.selections.startDateId as string;
    assert.equal((await store.seats.taken([startId]))[startId], 0);
    // O provedor de teste conclui o estorno depois de alguns segundos.
    advanceSec(30);
    const done = await svc.orders.get(ALICE, order.id);
    assert.equal(done.refunds[0]?.status, 'paid');
    // Item já estornado não aceita novo pedido.
    await assert.rejects(svc.orders.requestRefund(ALICE, order.id, { itemIds: [fees[0] as string], reason: 'outro' }), /já tem um pedido/);
  });

  it('passagem: 24 h sem custo; depois a regra tarifária com reversão do repasse', async () => {
    const order = await paidOrder();
    const flightId = item(order, 'flight').id;
    advanceSec(3600);
    let line = (await svc.orders.refundQuote(ALICE, order.id)).find((l) => l.orderItemId === flightId);
    assert.equal(line?.percent, 100);
    assert.match(line?.rule ?? '', /ANAC/);
    advanceDays(2);
    line = (await svc.orders.refundQuote(ALICE, order.id)).find((l) => l.orderItemId === flightId);
    assert.equal(line?.percent, 70);
    const { order: after, refunds } = await svc.orders.requestRefund(ALICE, order.id, { itemIds: [flightId], reason: 'desistencia' });
    const flight = item(after, 'flight');
    assert.equal(refunds[0]?.amountBRL, Math.round(flight.totalBRL * 0.7));
    assert.equal(flight.escrow.status, 'released');
    assert.ok(after.ledger.some((e) => e.kind === 'reversal' && e.orderItemId === flightId));
    assert.deepEqual(reconcileOrder(after), []);
    // O fornecedor fica só com a parte retida (multa) menos a comissão proporcional.
    const kept = flight.totalBRL - (refunds[0]?.amountBRL ?? 0);
    const supplier = accountBalance(after.ledger, ACCOUNT.supplier(flight.partnerId), flightId);
    const platform = accountBalance(after.ledger, ACCOUNT.platform, flightId);
    assert.equal(supplier + platform, kept);
  });

  it('câmbio liquidado não tem estorno; fora da regra vai para análise com protocolo', async () => {
    const order = await paidOrder();
    advanceDays(10);
    const fxId = item(order, 'fx').id;
    const courseId = item(order, 'course').id;
    const quote = await svc.orders.refundQuote(ALICE, order.id);
    assert.equal(quote.find((l) => l.orderItemId === fxId)?.percent, 0);
    assert.match(quote.find((l) => l.orderItemId === fxId)?.rule ?? '', /liquidado/);
    // Escola depois de 7 dias e com mais de 30 dias: política padrão (90%).
    assert.equal(quote.find((l) => l.orderItemId === courseId)?.percent, 90);
    await assert.rejects(svc.orders.requestRefund(ALICE, order.id, { itemIds: [fxId], reason: 'visto_negado' }), /pedir uma análise/);
    const { order: after, refunds } = await svc.orders.requestRefund(ALICE, order.id, {
      itemIds: [fxId, courseId],
      reason: 'visto_negado',
      note: 'Meu visto foi negado pelo consulado; anexo a carta.',
      requestReview: true,
    });
    assert.deepEqual(refunds.map((r) => r.status).sort(), ['approved', 'requested']);
    const review = refunds.find((r) => r.status === 'requested');
    assert.ok(review?.ticketProtocol?.startsWith('TRV2026'));
    const tickets = await svc.support.list(ALICE);
    assert.equal(tickets.length, 1);
    assert.equal(tickets[0]?.refundId, review?.id);
    assert.equal(tickets[0]?.category, 'estorno');
    assert.deepEqual(reconcileOrder(after), []);
  });

  it('financiamento: a parte financiada volta para a instituição', async () => {
    const view = await readyPlan();
    const total = view.plan.totalBRL;
    const down = Math.round(total * 0.3);
    const proposals = await svc.financing.simulate(ALICE, view.plan.id, { downBRL: down, installments: 24 });
    const chosen = proposals.find((p) => p.eligible);
    assert.ok(chosen);
    const request = await svc.financing.submit(ALICE, view.plan.id, {
      downBRL: down, installments: 24, proposalId: chosen.id, declaredIncomeBRL: chosen.installmentBRL * 5, cpf: '529.982.247-25', consent: true,
    });
    advanceSec(60);
    assert.equal((await svc.financing.get(ALICE, request.id)).status, 'approved');
    const placed = await svc.checkout.place(ALICE, view.plan.id, { method: 'financing', acceptTerms: true, financingRequestId: request.id });
    assert.equal(placed.payment.lenderId, chosen.lenderId);
    const paid = await svc.orders.confirmTestPayment(ALICE, placed.id);
    assert.equal(accountBalance(paid.ledger, ACCOUNT.lender(chosen.lenderId)), -(total - down));
    const all = paid.items.filter((i) => i.kind !== 'fx' && i.kind !== 'flight').map((i) => i.id);
    const { refunds } = await svc.orders.requestRefund(ALICE, placed.id, { itemIds: all, reason: 'arrependimento' });
    const r = refunds[0];
    assert.ok(r);
    assert.equal(r.toCustomerBRL + r.toLenderBRL, r.amountBRL);
    assert.ok(r.toLenderBRL > r.toCustomerBRL);
  });

  it('pedidos de outro usuário são invisíveis', async () => {
    const order = await paidOrder();
    await assert.rejects(svc.orders.refundQuote(BOB, order.id), (e: unknown) => e instanceof DomainError && e.code === 'NOT_FOUND');
    await assert.rejects(svc.orders.requestRefund(BOB, order.id, { itemIds: [order.items[0]?.id], reason: 'outro' }), /não encontrado/);
  });
});

describe('SAC', () => {
  it('abre chamado com protocolo e prazo de 5 dias, responde e encerra', async () => {
    const t = await svc.support.create(ALICE, { category: 'pagamento', subject: 'Dúvida sobre o PIX', body: 'O código PIX expira em quanto tempo?' });
    assert.match(t.protocol, /^TRV20261010[0-9A-Z]{6}$/);
    assert.equal(t.messages.length, 2);
    assert.equal(new Date(t.dueAt).getTime() - new Date(t.createdAt).getTime(), 5 * 86_400_000);
    const replied = await svc.support.reply(ALICE, t.id, { body: 'Obrigado!' });
    assert.equal(replied.messages.length, 3);
    await assert.rejects(svc.support.get(BOB, t.id), /não encontrado/);
    const closed = await svc.support.close(ALICE, t.id);
    await assert.rejects(svc.support.reply(ALICE, closed.id, { body: 'oi' }), /encerrado/);
    await assert.rejects(svc.support.create(ALICE, { category: 'pedido', subject: 'x', body: 'curto' }), DomainError);
  });

  it('chatbot entende as dúvidas frequentes e chama uma pessoa', () => {
    assert.equal(botReply('Quero cancelar e pedir reembolso').intent, 'estorno');
    assert.equal(botReply('quando cai o estorno no cartão?').intent, 'estorno_prazo');
    assert.equal(botReply('Posso pagar com minhas milhas Smiles?').intent, 'milhas');
    assert.equal(botReply('Me pediram um código de verificação no WhatsApp').intent, 'golpe');
    assert.equal(botReply('quero falar com um atendente').handoff, true);
    assert.equal(botReply('xyz abc').intent, 'nao_entendi');
  });
});
