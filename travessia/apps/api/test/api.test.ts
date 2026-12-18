/**
 * Teste de ponta a ponta da API contra um PostgreSQL real.
 * Requer TEST_DATABASE_URL apontando para um servidor onde o usuário pode criar bancos (ex.: o Postgres do docker-compose).
 * Cria um banco temporário, aplica migrations (com o shim local do Supabase) e o seed, sobe a API e percorre o fluxo principal.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { reconcileOrder } from '@travessia/shared';
import { signHs256 } from '../src/auth/jwt';
import { signWebhook } from '../src/payments/webhook';
import { Database } from '../src/db/database';
import { buildServer } from '../src/server';

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const SECRET = 'segredo-de-teste';
const WEBHOOK_SECRET = 'webhook-de-teste-com-mais-de-32-caracteres';
const ALICE = '00000000-0000-4000-8000-0000000000a1';
const BOB = '00000000-0000-4000-8000-0000000000b2';
const dbDir = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/db');

describe('API + PostgreSQL', { skip: !ADMIN_URL && 'defina TEST_DATABASE_URL para rodar' }, () => {
  const dbName = `travessia_api_test_${Date.now()}`;
  let base = '';
  let db: Database;
  let close: () => Promise<void>;
  const token = (sub: string) => signHs256({ sub, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', email: `${sub.slice(-2)}@teste.dev` }, SECRET);

  async function call<T = any>(method: string, path: string, as?: string, body?: unknown): Promise<{ status: number; body: T }> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${token(as)}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T };
  }

  before(async () => {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const url = new URL(ADMIN_URL as string);
    url.pathname = `/${dbName}`;
    const setup = new pg.Client({ connectionString: url.toString() });
    await setup.connect();
    for (const f of readdirSync(join(dbDir, 'migrations')).sort()) await setup.query(readFileSync(join(dbDir, 'migrations', f), 'utf8'));
    await setup.query(readFileSync(join(dbDir, 'seed/demo.sql'), 'utf8'));
    await setup.query(`insert into auth.users (id, email) values ($1, 'alice@teste.dev'), ($2, 'bruno@teste.dev')`, [ALICE, BOB]);
    await setup.end();

    db = Database.fromUrl(url.toString(), 5);
    const { server } = buildServer(
      {
        PORT: 0,
        DATABASE_URL: url.toString(),
        SUPABASE_JWT_SECRET: SECRET,
        CORS_ORIGINS: 'http://localhost:8081',
        ALLOW_DEMO_AUTH: false,
        TRUST_PROXY: false,
        RATE_LIMIT_PER_MIN: 10_000,
        PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
      },
      db,
    );
    // Silencia o log de requisições durante o teste.
    const log = console.log;
    console.log = () => undefined;
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = async () => {
      console.log = log;
      await new Promise((r) => server.close(r));
      await db.close();
      const admin2 = new pg.Client({ connectionString: ADMIN_URL });
      await admin2.connect();
      await admin2.query(`drop database if exists ${dbName} with (force)`);
      await admin2.end();
    };
  });

  after(async () => close?.());

  it('exige autenticação e expõe o catálogo publicamente', async () => {
    assert.equal((await call('GET', '/health')).status, 200);
    assert.equal((await call('GET', '/plans')).status, 401);
    const bad = await fetch(`${base}/plans`, { headers: { Authorization: 'Bearer x.y.z' } });
    assert.equal(bad.status, 401);
    const destinations = await call<{ city: { id: string } }[]>('GET', '/catalog/destinations');
    assert.equal(destinations.status, 200);
    assert.ok(destinations.body.some((d) => d.city.id === 'toronto'));
    const search = await call<unknown[]>('GET', '/catalog/search?cityId=dublin&weeks=25&type=trabalho_estudo');
    assert.equal(search.body.length, 2);
    const snapshot = await call<{ schools: unknown[]; fxRates: Record<string, number>; loyaltyPrograms: unknown[] }>('GET', '/catalog/snapshot');
    assert.equal(snapshot.body.schools.length, 12);
    assert.equal(snapshot.body.fxRates.EUR, 6.2);
    assert.equal(snapshot.body.loyaltyPrograms.length, 3);
    const cal = await call<{ date: string; minBRL: number | null }[]>('POST', '/catalog/flights/calendar', undefined, {
      params: { origin: 'GRU', destination: 'DUB', departDate: '2027-01-08', returnDate: '2027-03-06', passengers: 1 },
      dates: ['2026-01-01', '2027-01-08', '2027-01-09'],
    });
    assert.equal(cal.body[0]?.minBRL, null);
    assert.ok((cal.body[1]?.minBRL ?? 0) > 0);
  });

  it('cadastra e completa o perfil com consentimentos', async () => {
    const reg = await call('POST', '/me/register', ALICE, { name: 'Alice Teste', countryOfOrigin: 'BR', marketing: false, acceptTerms: true, acceptPrivacy: true });
    assert.equal(reg.status, 200, JSON.stringify(reg.body));
    const onb = await call('POST', '/me/onboarding', ALICE, { interests: ['idiomas'], preferredCityIds: ['toronto'], homeAirport: 'GRU' });
    assert.equal(onb.body.onboardingDone, true);
    const me = await call('GET', '/me', ALICE);
    assert.equal(me.body.name, 'Alice Teste');
    assert.deepEqual(me.body.interests, ['idiomas']);
    assert.equal(me.body.consents.length, 3);
    const invalid = await call('PATCH', '/me', ALICE, { name: 'Al', countryOfOrigin: 'BR' });
    assert.equal(invalid.status, 422);
  });

  it('percorre o fluxo principal com RLS e split', async () => {
    const created = await call('POST', '/plans', ALICE, { cityId: 'toronto', startMonth: '2027-02', weeks: 12 });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const planId = created.body.plan.id as string;

    const course = await call('GET', '/catalog/courses/crs-maplecrest-geral');
    const start = course.body.startDates.find((d: { available: number; date: string }) => d.available > 0 && d.date.startsWith('2027-02'));
    let view = await call('PATCH', `/plans/${planId}`, ALICE, { courseId: 'crs-maplecrest-geral', startDateId: start.id, weeks: 12, accommodationId: 'acc-maplecrest-1' });
    assert.equal(view.status, 200, JSON.stringify(view.body));
    const params = { origin: 'GRU', destination: 'YYZ', departDate: '2027-01-30', returnDate: '2027-04-24', passengers: 1 };
    const flights = await call('POST', '/catalog/flights/search', undefined, params);
    const tampered = { ...flights.body[0], totalBRL: 100 };
    assert.equal((await call('PATCH', `/plans/${planId}`, ALICE, { flight: tampered, flightSearch: params })).status, 422, 'preço vindo do app é recusado');
    const withMiles = flights.body.find((o: { miles?: unknown }) => o.miles);
    view = await call('PATCH', `/plans/${planId}`, ALICE, { flightId: withMiles.id, flightSearch: params, flightPayment: 'mixed' });
    assert.equal(view.status, 200, JSON.stringify(view.body));
    assert.equal(view.body.plan.items.find((i: { kind: string }) => i.kind === 'flight').totalBRL, withMiles.miles.mixedCashBRL);
    view = await call('PATCH', `/plans/${planId}`, ALICE, { fx: { offerId: 'off-bussola-cartao', foreignAmount: 160000 } });
    view = await call('PATCH', `/plans/${planId}`, ALICE, { telecomOfferId: 'off-orbita-20', addonIds: ['off-amparo-essencial'] });
    assert.equal(view.body.plan.status, 'ready');
    assert.equal(view.body.issues.length, 0);
    const total = view.body.plan.totalBRL as number;

    // Outro usuário não enxerga nem altera (RLS + regra de serviço)
    assert.equal((await call('GET', `/plans/${planId}`, BOB)).status, 404);
    assert.equal((await call('PATCH', `/plans/${planId}`, BOB, { weeks: 4 })).status, 404);

    // Financiamento demonstrativo
    const down = Math.round(total * 0.2);
    const proposals = await call('POST', `/plans/${planId}/financing/simulate`, ALICE, { downBRL: down, installments: 24 });
    const chosen = proposals.body.find((p: { eligible: boolean }) => p.eligible);
    const req = await call('POST', `/plans/${planId}/financing`, ALICE, {
      downBRL: down, installments: 24, proposalId: chosen.id, declaredIncomeBRL: chosen.installmentBRL * 5, cpf: '529.982.247-25', consent: true,
    });
    assert.equal(req.status, 201, JSON.stringify(req.body));
    // Simula a passagem do tempo da resposta fictícia
    await db.asService((q) => q.query(`update financing_requests set submitted_at = now() - interval '2 minutes' where id = $1`, [req.body.id]));
    const decided = await call('GET', `/financing/${req.body.id}`, ALICE);
    assert.equal(decided.body.status, 'approved', JSON.stringify(decided.body));
    assert.equal(decided.body.events.length, 3);
    assert.equal((await call('GET', `/financing/${req.body.id}`, BOB)).status, 404);

    // Checkout
    const prep = await call('GET', `/plans/${planId}/checkout`, ALICE);
    assert.equal(prep.body.approvedFinancing.length, 1);
    const balance = await call('POST', '/loyalty/balance', ALICE, { programId: withMiles.miles.programId, accountNumber: '9876543210' });
    assert.equal(balance.body.balance, 500000);
    const order = await call('POST', `/plans/${planId}/checkout`, ALICE, {
      method: 'financing', acceptTerms: true, financingRequestId: req.body.id, expectedTotalBRL: total,
      loyalty: { programId: withMiles.miles.programId, accountNumber: '9876543210', consent: true },
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    assert.equal(order.body.payment.chargeBRL, down);
    assert.equal(order.body.payment.splits.reduce((s: number, x: { amountBRL: number }) => s + x.amountBRL, 0), total);

    const again = await call('POST', `/plans/${planId}/checkout`, ALICE, { method: 'pix', acceptTerms: true });
    assert.equal(again.status, 409);

    const paid = await call('POST', `/orders/${order.body.id}/test-payment`, ALICE);
    assert.equal(paid.body.status, 'paid');
    const flightLine = paid.body.items.find((i: { kind: string }) => i.kind === 'flight');
    assert.equal(flightLine.miles.status, 'debited');
    assert.equal(flightLine.miles.amount, withMiles.miles.mixedMiles);
    assert.equal(flightLine.commissionBRL, 0);
    assert.equal((await call('GET', `/orders/${order.body.id}`, BOB)).status, 404);

    const check = await db.asService(async (q) => ({
      seats: (await q.query(`select seats_taken from course_start_dates where id = $1`, [start.id])).rows[0]?.seats_taken,
      commissions: (await q.query(`select count(*)::int as n from commissions where status = 'available'`)).rows[0]?.n,
      audit: (await q.query(`select count(*)::int as n from audit_logs where actor_id = $1`, [ALICE])).rows[0]?.n,
      planStatus: (await q.query(`select status from plans where id = $1`, [planId])).rows[0]?.status,
    }));
    assert.equal(check.seats, 1);
    assert.equal(check.commissions, order.body.items.length - 1, 'resgate com milhas não gera comissão');
    assert.ok(Number(check.audit) >= 3);
    assert.equal(check.planStatus, 'ordered');

    const orders = await call('GET', '/orders', ALICE);
    assert.equal(orders.body.length, 1);
    assert.equal(orders.body[0].payment.splits.length > 1, true);
  });

  it('custódia, estorno, webhook assinado, SAC e assistente', async () => {
    // Pedido da Alice (financiado e pago no teste anterior)
    const list = await call('GET', '/orders', ALICE);
    const order = list.body[0];
    assert.deepEqual(reconcileOrder(order), [], 'razão do pedido fecha');
    assert.ok(order.items.some((i: { escrow: { status: string } }) => i.escrow.status === 'held'), 'itens em custódia');
    const quote = await call('GET', `/orders/${order.id}/refund-quote`, ALICE);
    assert.equal(quote.status, 200);
    const school = quote.body.filter((l: { title: string; percent: number }) => l.percent === 100 && /Inglês|matrícula|Material/i.test(l.title));
    assert.ok(school.length >= 1, JSON.stringify(quote.body));
    assert.equal((await call('GET', `/orders/${order.id}/refund-quote`, BOB)).status, 404);
    const refund = await call('POST', `/orders/${order.id}/refunds`, ALICE, { itemIds: school.map((l: { orderItemId: string }) => l.orderItemId), reason: 'arrependimento' });
    assert.equal(refund.status, 201, JSON.stringify(refund.body));
    const r = refund.body.refunds[0];
    assert.equal(r.status, 'approved');
    assert.ok(r.toLenderBRL > 0, 'parte financiada volta à instituição');
    assert.equal(r.toCustomerBRL + r.toLenderBRL, r.amountBRL);
    assert.equal(refund.body.order.status, 'partially_refunded');
    assert.deepEqual(reconcileOrder(refund.body.order), []);
    const db1 = await db.asService(async (q) => ({
      custody: (await q.query(`select custody_brl from app.order_custody where order_id = $1`, [order.id])).rows[0]?.custody_brl,
      lines: (await q.query(`select count(*)::int as n from refund_lines where refund_id = $1`, [r.id])).rows[0]?.n,
    }));
    const held = refund.body.order.items.filter((i: { escrow: { status: string } }) => i.escrow.status === 'held').reduce((a: number, i: { totalBRL: number }) => a + i.totalBRL, 0);
    assert.equal(Number(db1.custody), held, 'custódia no banco = itens retidos');
    assert.equal(db1.lines, school.length);

    // Webhook: sem assinatura, valor errado, certo e reenvio
    const created = await call('POST', '/plans', BOB, { cityId: 'toronto', startMonth: '2027-03', weeks: 8 });
    const course = await call('GET', '/catalog/courses/crs-maplecrest-geral');
    const start = course.body.startDates.find((d: { available: number; date: string }) => d.available > 0 && d.date >= '2027-03');
    await call('PATCH', `/plans/${created.body.plan.id}`, BOB, { courseId: 'crs-maplecrest-geral', startDateId: start.id, weeks: 8 });
    const key = 'toque-duplo-bob-1';
    const placed = await call('POST', `/plans/${created.body.plan.id}/checkout`, BOB, { method: 'pix', acceptTerms: true, idempotencyKey: key });
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    const replay = await call('POST', `/plans/${created.body.plan.id}/checkout`, BOB, { method: 'pix', acceptTerms: true, idempotencyKey: key });
    assert.equal(replay.body.id, placed.body.id, 'mesma chave devolve o mesmo pedido');

    const hook = async (event: unknown, signature?: string) => {
      const raw = JSON.stringify(event);
      const res = await fetch(`${base}/webhooks/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(signature !== undefined ? { 'x-travessia-signature': signature } : {}) },
        body: raw,
      });
      return { status: res.status, body: await res.json().catch(() => undefined) };
    };
    const ok = { id: 'evt_pago_0001', type: 'payment.authorized', data: { orderId: placed.body.id, amountBRL: placed.body.payment.chargeBRL } };
    assert.equal((await hook(ok)).status, 401, 'sem assinatura');
    assert.equal((await hook(ok, signWebhook('outro-segredo-qualquer-com-32-caracteres!!', JSON.stringify(ok)))).status, 401, 'assinatura de outro segredo');
    assert.equal((await hook(ok, signWebhook(WEBHOOK_SECRET, JSON.stringify(ok), Math.floor(Date.now() / 1000) - 3600))).status, 401, 'assinatura velha (replay)');
    const wrong = { ...ok, id: 'evt_valor_errado', data: { ...ok.data, amountBRL: 1 } };
    assert.equal((await hook(wrong, signWebhook(WEBHOOK_SECRET, JSON.stringify(wrong)))).status, 409, 'valor diferente fica retido');
    const first = await hook(ok, signWebhook(WEBHOOK_SECRET, JSON.stringify(ok)));
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal((await call('GET', `/orders/${placed.body.id}`, BOB)).body.status, 'paid');
    const dup = await hook(ok, signWebhook(WEBHOOK_SECRET, JSON.stringify(ok)));
    assert.equal(dup.body.duplicate, true, 'evento repetido é ignorado');
    const done = { id: 'evt_estorno_0001', type: 'refund.completed', data: { orderId: order.id, refundId: r.id } };
    assert.equal((await hook(done, signWebhook(WEBHOOK_SECRET, JSON.stringify(done)))).status, 200);
    const after = await call('GET', `/orders/${order.id}`, ALICE);
    assert.equal(after.body.refunds[0].status, 'paid');

    // SAC
    const ticket = await call('POST', '/support/tickets', BOB, { category: 'pedido', subject: 'Mudar data do curso', body: 'Preciso começar duas semanas depois.', orderId: placed.body.id });
    assert.equal(ticket.status, 201, JSON.stringify(ticket.body));
    assert.match(ticket.body.protocol, /^TRV\d{8}[0-9A-Z]{6}$/);
    assert.equal((await call('GET', `/support/tickets/${ticket.body.id}`, ALICE)).status, 404);
    assert.equal((await call('POST', '/support/tickets', ALICE, { category: 'pedido', subject: 'Pedido alheio', body: 'Tentando abrir no pedido de outra pessoa.', orderId: placed.body.id })).status, 404);
    const reply = await call('POST', `/support/tickets/${ticket.body.id}/messages`, BOB, { body: 'Obrigado!' });
    assert.equal(reply.body.messages.length, 3);
    assert.equal((await call('GET', '/support/tickets', BOB)).body.length, 1);

    // Assistente sem chave da IA: responde com o motor local
    const ai = await call('POST', '/assistant/chat', BOB, { message: 'Dublin em março, 12 semanas, o mais barato', history: [] });
    assert.equal(ai.status, 200, JSON.stringify(ai.body));
    assert.equal(ai.body.proposal.city.id, 'dublin');
    assert.ok(ai.body.proposal.totalBRL > 0);
  });

  it('favoritos, histórico, exportação e exclusão de conta', async () => {
    assert.equal((await call('POST', '/favorites/toggle', ALICE, { kind: 'school', refId: 'sch-thames' })).body.favorite, true);
    const favs = await call('GET', '/favorites', ALICE);
    assert.equal(favs.body.length, 1, JSON.stringify(favs.body));
    assert.equal((await call('GET', '/favorites', BOB)).body.length, 0);
    await call('POST', '/searches', ALICE, { label: 'Dublin', filters: { cityId: 'dublin' } });
    await call('POST', '/searches', ALICE, { label: 'Dublin', filters: { cityId: 'dublin' } });
    assert.equal((await call('GET', '/searches', ALICE)).body.length, 1);

    const exported = await call('GET', '/me/export', ALICE);
    assert.equal(exported.body.pedidos.length, 1);
    assert.equal((await call('DELETE', '/me', ALICE)).status, 204);
    assert.equal((await call('GET', '/me', ALICE)).status, 404);
    const anon = await db.asService(async (q) => (await q.query(`select count(*)::int as n from orders where user_id is null`)).rows[0]?.n);
    assert.equal(anon, 1, 'pedido mantido de forma anônima');
  });
});
