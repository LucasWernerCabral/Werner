/**
 * Assistente de viagem com IA (Claude, da Anthropic) no servidor.
 *
 * O modelo conversa e decide os parâmetros; os pacotes e preços vêm sempre de `planTrip`
 * (pacote shared), chamado como ferramenta. A chave da API fica só no servidor.
 * Sem chave, ou se a IA falhar, responde com o motor local (mesmo resultado da demonstração).
 */
import { z } from 'zod';
import {
  TRIP_STRATEGIES,
  assistantTurn,
  defaultTripRequest,
  formatMoney,
  isDomainError,
  planTrip,
  type AssistantReply,
  type Catalog,
  type TripProposal,
  type TripRequest,
} from '@travessia/shared';

export const DEFAULT_ASSISTANT_MODEL = 'claude-sonnet-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';
const MAX_TOOL_ROUNDS = 3;

export interface AssistantDeps {
  apiKey?: string;
  model?: string;
  catalog: () => Promise<Catalog>;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  log?: (entry: Record<string, unknown>) => void;
}

export const assistantInputSchema = z.object({
  message: z.string().trim().min(1, 'Escreva uma mensagem.').max(1000),
  request: z.record(z.string(), z.unknown()).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
    .max(20)
    .default([]),
});
export type AssistantInput = z.infer<typeof assistantInputSchema>;

const strategyIds = TRIP_STRATEGIES.map((s) => s.id) as [TripRequest['strategy'], ...TripRequest['strategy'][]];
const exchangeTypes = ['idiomas', 'trabalho_estudo', 'high_school', 'graduacao', 'pos', 'ferias'] as const;

/** O que o modelo pode pedir à ferramenta. Tudo é validado antes de virar busca. */
const planTripArgs = z.object({
  strategy: z.enum(strategyIds).optional(),
  origin: z.string().regex(/^[A-Z]{3}$/).optional(),
  city_id: z.string().max(40).nullable().optional(),
  country_code: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
  type: z.enum(exchangeTypes).optional(),
  weeks: z.number().int().min(1).max(104).optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  budget_reais: z.number().positive().max(10_000_000).nullable().optional(),
  with_accommodation: z.boolean().optional(),
  miles_balance: z.number().int().min(0).max(100_000_000).nullable().optional(),
  direct_only: z.boolean().optional(),
});

const requestSchema = z.object({
  strategy: z.enum(strategyIds),
  origin: z.string().regex(/^[A-Z]{3}$/),
  cityId: z.string().optional(),
  countryCode: z.string().optional(),
  type: z.enum(exchangeTypes),
  weeks: z.number().int().min(1).max(104),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  budgetBRL: z.number().int().optional(),
  withAccommodation: z.boolean(),
  milesBalance: z.number().int().optional(),
  directOnly: z.boolean().optional(),
});

function mergeArgs(base: TripRequest, raw: unknown): TripRequest {
  const a = planTripArgs.parse(raw);
  const next: TripRequest = { ...base };
  if (a.strategy) next.strategy = a.strategy;
  if (a.origin) next.origin = a.origin;
  if (a.city_id !== undefined) next.cityId = a.city_id ?? undefined;
  if (a.country_code !== undefined) next.countryCode = a.country_code ?? undefined;
  if (a.city_id === null && a.country_code === null) {
    next.cityId = undefined;
    next.countryCode = undefined;
  }
  if (a.type) next.type = a.type;
  if (a.weeks) next.weeks = a.weeks;
  if (a.month) next.month = a.month;
  if (a.budget_reais !== undefined) next.budgetBRL = a.budget_reais === null ? undefined : Math.round(a.budget_reais * 100);
  if (a.with_accommodation !== undefined) next.withAccommodation = a.with_accommodation;
  if (a.miles_balance !== undefined) next.milesBalance = a.miles_balance ?? undefined;
  if (a.direct_only !== undefined) next.directOnly = a.direct_only;
  return next;
}

function toolSummary(p: TripProposal) {
  return {
    destino: `${p.city.name}, ${p.country.name}`,
    total_em_reais: formatMoney(p.totalBRL),
    milhas: p.totalMiles || undefined,
    itens: p.parts.map((x) => ({ item: x.label, detalhe: x.detail, valor: formatMoney(x.amountBRL), milhas: x.miles })),
    motivos: p.reasons,
    avisos: p.warnings,
    alternativas: p.alternatives.map((a) => `${a.cityName}: ${formatMoney(a.totalBRL)}`),
    parametros_usados: { ...p.request, budgetBRL: undefined, orcamento_reais: p.request.budgetBRL ? p.request.budgetBRL / 100 : undefined },
  };
}

function systemPrompt(catalog: Catalog, now: Date): string {
  const cities = catalog
    .destinationCities()
    .map((c) => `${c.id} (${c.name}, ${catalog.country(c.countryCode)?.name})`)
    .join('; ');
  const origins = catalog.data.airports.filter((a) => a.country === 'BR').map((a) => `${a.code} (${a.city})`).join('; ');
  return [
    'Você é o assistente de viagem do app Travessia, um marketplace de intercâmbio. Responda sempre em português do Brasil, em no máximo 4 frases curtas.',
    'Sua função: entender o que a pessoa quer (destino ou "qualquer lugar", duração, mês de início, aeroporto de saída, orçamento, hospedagem e estratégia) e montar um pacote com curso, passagem, câmbio e chip chamando a ferramenta plan_trip.',
    'Regras: nunca invente preços, escolas ou voos — use só o que a ferramenta devolver. Sempre chame plan_trip antes de sugerir um pacote, inclusive quando a pessoa mudar algum detalhe. Se faltar algo, use os parâmetros atuais e diga qual suposição fez.',
    'Estratégias: cheapest (menor preço), balanced (equilíbrio), miles (usar milhas do próprio cliente; a Travessia não compra nem vende milhas), fastest (menos tempo de voo), flexible (datas flexíveis).',
    'Não peça nem aceite CPF, dados de cartão, senhas ou documentos. Não prometa aprovação de crédito, visto ou vaga. Os preços desta versão são fictícios; diga isso se perguntarem.',
    'Fale só de intercâmbio e da compra no app. Para estorno, pagamento ou reclamação, indique a aba Ajuda.',
    `Hoje é ${now.toISOString().slice(0, 10)}. Cidades disponíveis (city_id): ${cities}. Aeroportos de saída: ${origins}.`,
  ].join('\n');
}

const TOOLS = [
  {
    name: 'plan_trip',
    description:
      'Monta o melhor pacote de intercâmbio (curso + passagem + câmbio + chip) com preços reais do catálogo, pela estratégia escolhida. Parâmetros omitidos mantêm o valor atual da conversa. Para "qualquer lugar", envie city_id e country_code como null.',
    input_schema: {
      type: 'object',
      properties: {
        strategy: { type: 'string', enum: strategyIds },
        origin: { type: 'string', description: 'Código IATA do aeroporto de saída no Brasil, ex.: GRU' },
        city_id: { type: ['string', 'null'], description: 'Id da cidade de destino (lista no sistema) ou null para qualquer lugar' },
        country_code: { type: ['string', 'null'], description: 'País de destino (ISO, ex.: IE) ou null' },
        type: { type: 'string', enum: exchangeTypes },
        weeks: { type: 'integer', minimum: 1, maximum: 104 },
        month: { type: 'string', description: 'Mês de início AAAA-MM' },
        budget_reais: { type: ['number', 'null'], description: 'Teto do pacote em reais' },
        with_accommodation: { type: 'boolean' },
        miles_balance: { type: ['integer', 'null'], description: 'Saldo de milhas informado pela pessoa' },
        direct_only: { type: 'boolean' },
      },
    },
  },
];

type ContentBlock = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown } | { type: string; [k: string]: unknown };
type ApiMessage = { role: 'user' | 'assistant'; content: string | ContentBlock[] | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }[] };

/** Histórico em turnos alternados, começando pela pessoa (exigência da API). */
function toMessages(history: AssistantInput['history'], message: string): ApiMessage[] {
  const out: ApiMessage[] = [];
  for (const h of history.slice(-8)) {
    if (!out.length && h.role === 'assistant') continue;
    const last = out[out.length - 1];
    if (last && last.role === h.role && typeof last.content === 'string') last.content = `${last.content}\n${h.text}`;
    else out.push({ role: h.role, content: h.text });
  }
  const last = out[out.length - 1];
  if (last?.role === 'user' && typeof last.content === 'string') last.content = `${last.content}\n${message}`;
  else out.push({ role: 'user', content: message });
  return out;
}

export async function assistantChat(deps: AssistantDeps, rawInput: unknown): Promise<AssistantReply> {
  const input = assistantInputSchema.parse(rawInput);
  const catalog = await deps.catalog();
  const now = deps.now?.() ?? new Date();
  const parsedPrev = input.request ? requestSchema.safeParse(input.request) : undefined;
  const previous: TripRequest | undefined = parsedPrev?.success ? (parsedPrev.data as TripRequest) : undefined;
  const local = () => assistantTurn(input.message, previous, catalog, now);
  if (!deps.apiKey) return local();

  const doFetch = deps.fetchImpl ?? fetch;
  let request: TripRequest = previous ?? defaultTripRequest(now);
  let proposal: TripProposal | undefined;
  const messages = toMessages(input.history, input.message);

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await doFetch(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': deps.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: deps.model ?? DEFAULT_ASSISTANT_MODEL,
          max_tokens: 800,
          system: `${systemPrompt(catalog, now)}\nParâmetros atuais: ${JSON.stringify(request)}`,
          tools: TOOLS,
          messages,
        }),
      });
      if (!res.ok) throw new Error(`Anthropic API ${res.status}`);
      const data = (await res.json()) as { content: ContentBlock[]; stop_reason: string };
      const toolUses = data.content.filter((b): b is { type: 'tool_use'; id: string; name: string; input: unknown } => b.type === 'tool_use');
      if (data.stop_reason !== 'tool_use' || !toolUses.length || round === MAX_TOOL_ROUNDS) {
        const text = data.content
          .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        return {
          text: text || (proposal ? 'Aqui está a minha sugestão.' : 'Me conte destino, duração e estratégia que eu monto o pacote.'),
          proposal,
          request,
          suggestions: ['O mais barato', 'Usar minhas milhas', 'Datas flexíveis', 'Com hospedagem'],
        };
      }
      messages.push({ role: 'assistant', content: data.content });
      const results = toolUses.map((t) => {
        if (t.name !== 'plan_trip') return { type: 'tool_result' as const, tool_use_id: t.id, content: 'Ferramenta desconhecida.', is_error: true };
        try {
          const next = mergeArgs(request, t.input);
          const p = planTrip(catalog, next, now);
          request = p.request;
          proposal = p;
          return { type: 'tool_result' as const, tool_use_id: t.id, content: JSON.stringify(toolSummary(p)) };
        } catch (e) {
          const msg = isDomainError(e) ? e.message : e instanceof z.ZodError ? `Parâmetros inválidos: ${e.issues.map((i) => i.path.join('.')).join(', ')}` : 'Falha ao montar o pacote.';
          return { type: 'tool_result' as const, tool_use_id: t.id, content: msg, is_error: true };
        }
      });
      messages.push({ role: 'user', content: results });
    }
  } catch (e) {
    deps.log?.({ level: 'warn', event: 'assistant.fallback', error: e instanceof Error ? e.message : String(e) });
    return local();
  }
  return local();
}
