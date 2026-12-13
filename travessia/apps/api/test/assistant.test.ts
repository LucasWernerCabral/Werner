/** Assistente com IA: o modelo escolhe os parâmetros, os preços vêm sempre do motor do app. (Sem rede: fetch simulado.) */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Catalog, planTrip } from '@travessia/shared';
import { seed } from '@travessia/shared/seed';
import { assistantChat } from '../src/assistant/claude';

const catalog = new Catalog(seed);
const now = () => new Date('2026-10-11T12:00:00Z');

type Call = { url: string; body: { model: string; system: string; tools: { name: string }[]; messages: { role: string; content: unknown }[] }; headers: Record<string, string> };

function fakeApi(responses: unknown[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const next = responses.shift();
    if (next === 'fail') return new Response('erro', { status: 529 });
    return new Response(JSON.stringify(next), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe('assistente com IA', () => {
  it('chama plan_trip com os parâmetros do modelo e devolve preços do catálogo', async () => {
    const api = fakeApi([
      {
        stop_reason: 'tool_use',
        content: [
          { type: 'text', text: 'Vou procurar.' },
          { type: 'tool_use', id: 'tu_1', name: 'plan_trip', input: { city_id: 'dublin', weeks: 16, month: '2027-03', strategy: 'cheapest', budget_reais: 40000 } },
        ],
      },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Montei Dublin por um preço ótimo.' }] },
    ]);
    const reply = await assistantChat({ apiKey: 'sk-teste', catalog: async () => catalog, now, fetchImpl: api.fetchImpl }, { message: 'Dublin em março, 16 semanas', history: [] });
    assert.equal(reply.text, 'Montei Dublin por um preço ótimo.');
    assert.equal(reply.proposal?.city.id, 'dublin');
    assert.equal(reply.request.weeks, 16);
    assert.equal(reply.request.budgetBRL, 4_000_000);
    const expected = planTrip(catalog, reply.request, now());
    assert.equal(reply.proposal?.totalBRL, expected.totalBRL, 'preço calculado pelo motor, não pelo modelo');
    assert.equal(api.calls.length, 2);
    assert.equal(api.calls[0]?.headers['x-api-key'], 'sk-teste');
    assert.equal(api.calls[0]?.body.model, 'claude-sonnet-5-5');
    assert.equal(api.calls[0]?.body.tools[0]?.name, 'plan_trip');
    assert.match(api.calls[0]?.body.system ?? '', /Não peça nem aceite CPF/);
    const toolResult = api.calls[1]?.body.messages.at(-1)?.content as { type: string; content: string }[];
    assert.equal(toolResult[0]?.type, 'tool_result');
    assert.match(toolResult[0]?.content ?? '', /Dublin/);
  });

  it('parâmetros inválidos do modelo viram erro de ferramenta, não exceção', async () => {
    const api = fakeApi([
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_1', name: 'plan_trip', input: { weeks: 999 } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Quantas semanas você quer?' }] },
    ]);
    const reply = await assistantChat({ apiKey: 'k', catalog: async () => catalog, now, fetchImpl: api.fetchImpl }, { message: 'quero 999 semanas', history: [] });
    assert.equal(reply.proposal, undefined);
    const toolResult = api.calls[1]?.body.messages.at(-1)?.content as { is_error?: boolean }[];
    assert.equal(toolResult[0]?.is_error, true);
  });

  it('sem chave ou com a IA fora do ar, responde pelo motor local', async () => {
    const local = await assistantChat({ catalog: async () => catalog, now }, { message: 'Toronto, 12 semanas, o mais barato', history: [] });
    assert.equal(local.proposal?.city.id, 'toronto');
    const api = fakeApi(['fail']);
    const fallback = await assistantChat({ apiKey: 'k', catalog: async () => catalog, now, fetchImpl: api.fetchImpl }, { message: 'Toronto, 12 semanas, o mais barato', history: [] });
    assert.equal(fallback.proposal?.city.id, 'toronto');
  });

  it('histórico vira turnos alternados começando pela pessoa', async () => {
    const api = fakeApi([{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }]);
    await assistantChat(
      { apiKey: 'k', catalog: async () => catalog, now, fetchImpl: api.fetchImpl },
      {
        message: 'e com hospedagem?',
        history: [
          { role: 'assistant', text: 'Oi!' },
          { role: 'user', text: 'Dublin' },
          { role: 'assistant', text: 'Montei Dublin.' },
        ],
      },
    );
    const roles = api.calls[0]?.body.messages.map((m) => m.role);
    assert.deepEqual(roles, ['user', 'assistant', 'user']);
  });

  it('recusa mensagem vazia ou grande demais', async () => {
    await assert.rejects(assistantChat({ catalog: async () => catalog, now }, { message: '', history: [] }));
    await assert.rejects(assistantChat({ catalog: async () => catalog, now }, { message: 'x'.repeat(1001), history: [] }));
  });
});
