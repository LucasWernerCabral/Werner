import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  Catalog,
  MemoryStore,
  assistantTurn,
  createServices,
  defaultTripRequest,
  parseTripText,
  planTrip,
  proposalPatches,
} from '../src';
import { seed } from '../src/seed';

const catalog = new Catalog(seed);
const now = new Date('2026-10-11T12:00:00Z');
const base = defaultTripRequest(now);

describe('assistente de viagem', () => {
  it('entende destino, duração, mês, orçamento, origem e estratégia em português', () => {
    const { request, understood } = parseTripText('Quero Dublin em março, 16 semanas, saindo de Recife, até R$ 35 mil, o mais barato', catalog, base, now);
    assert.equal(request.cityId, 'dublin');
    assert.equal(request.weeks, 16);
    assert.equal(request.month, '2027-03');
    assert.equal(request.origin, 'REC');
    assert.equal(request.budgetBRL, 3_500_000);
    assert.equal(request.strategy, 'cheapest');
    assert.ok(understood.length >= 5);
    const miles = parseTripText('Canadá usando 150 mil milhas, 6 meses', catalog, base, now).request;
    assert.equal(miles.countryCode, 'CA');
    assert.equal(miles.strategy, 'miles');
    assert.equal(miles.milesBalance, 150_000);
    assert.equal(miles.weeks, 26);
  });

  it('menor preço compara destinos e explica a escolha', () => {
    const cheapest = planTrip(catalog, { ...base, strategy: 'cheapest' }, now);
    assert.ok(cheapest.alternatives.length > 0);
    assert.ok(cheapest.alternatives.every((a) => a.totalBRL >= cheapest.totalBRL));
    assert.equal(cheapest.totalBRL, cheapest.parts.reduce((a, p) => a + p.amountBRL, 0));
    assert.ok(cheapest.parts.some((p) => p.kind === 'flight'));
    assert.ok(cheapest.reasons.length > 0);
  });

  it('milhas: usa o saldo quando cobre e avisa quando não cobre', () => {
    const rich = planTrip(catalog, { ...base, cityId: 'dublin', strategy: 'miles', milesBalance: 500_000 }, now);
    assert.equal(rich.flightPayment, 'miles');
    assert.ok(rich.totalMiles > 0);
    const poor = planTrip(catalog, { ...base, cityId: 'dublin', strategy: 'miles', milesBalance: 1_000 }, now);
    assert.equal(poor.flightPayment, 'cash');
    assert.match(poor.warnings.join(' '), /saldo não cobre/);
  });

  it('orçamento curto gera aviso; datas flexíveis nunca custam mais que a data fixa', () => {
    const tight = planTrip(catalog, { ...base, budgetBRL: 100_000 }, now);
    assert.match(tight.warnings.join(' '), /orçamento/);
    const fixed = planTrip(catalog, { ...base, cityId: 'toronto', strategy: 'cheapest' }, now);
    const flex = planTrip(catalog, { ...base, cityId: 'toronto', strategy: 'flexible' }, now);
    assert.ok(flex.totalBRL <= fixed.totalBRL);
  });

  it('a proposta vira um planejamento válido no construtor, com os mesmos preços', async () => {
    const svc = createServices({ store: new MemoryStore(), catalog: async () => catalog, now: () => now });
    const proposal = planTrip(catalog, { ...base, cityId: 'dublin', strategy: 'miles', milesBalance: 500_000, withAccommodation: true }, now);
    const { create, updates } = proposalPatches(proposal);
    let view = await svc.plans.create('user_x', create);
    for (const patch of updates) view = await svc.plans.update('user_x', view.plan.id, patch);
    assert.deepEqual(view.issues, []);
    const flight = view.plan.items.find((i) => i.kind === 'flight');
    assert.equal(flight?.miles?.amount, proposal.totalMiles);
    assert.equal(flight?.totalBRL, proposal.parts.find((p) => p.kind === 'flight')?.amountBRL);
    assert.equal(view.plan.totalBRL, proposal.totalBRL);
  });

  it('conversa: pede detalhes quando não entende e ajusta a cada mensagem', () => {
    const first = assistantTurn('oi', undefined, catalog, now);
    assert.equal(first.proposal, undefined);
    const second = assistantTurn('qualquer lugar, 12 semanas, o mais barato', undefined, catalog, now);
    assert.ok(second.proposal);
    const third = assistantTurn('agora com hospedagem', second.request, catalog, now);
    assert.ok(third.proposal?.parts.some((p) => p.kind === 'accommodation'));
  });
});
