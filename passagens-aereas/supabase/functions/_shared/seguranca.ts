// Proteções do servidor (checklist de segurança): CORS restrito, comparação de segredos em tempo constante,
// validação dos parâmetros de pesquisa e limite de requisições por usuário.
// tipo mínimo do cliente do Supabase usado aqui (sem importar o pacote, para os testes do app rodarem em Node)
// deno-lint-ignore no-explicit-any
type Banco = { from: (tabela: string) => any };
import { CONTINENTES } from './destinos.ts';
import type { ParametrosPesquisa } from './tipos.ts';

/** Lê variável de ambiente do servidor (Deno). Nos testes do app (Node) volta vazio. */
const ambiente = (k: string): string =>
  (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(k) ?? '';

/** Origens que podem chamar a API pelo navegador. Ajuste com o segredo ALLOWED_ORIGINS (separadas por vírgula). */
const ORIGENS_PADRAO = ['https://lucaswernercabral.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173'];

export function origensPermitidas(): string[] {
  const env = ambiente('ALLOWED_ORIGINS').split(',').map((s: string) => s.trim()).filter(Boolean);
  return env.length ? env : ORIGENS_PADRAO;
}

export function cabecalhosCors(origem: string | null): Record<string, string> {
  const ok = origem && origensPermitidas().includes(origem);
  return {
    ...(ok ? { 'Access-Control-Allow-Origin': origem! } : {}),
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  };
}

/** Compara dois textos sem vazar, pelo tempo de resposta, quantos caracteres batem. */
export function iguaisTempoConstante(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}

const MODALIDADES = new Set(['tradicional', 'flexivel', 'multiplas_origens', 'multiplos_destinos', 'open_jaw', 'exploratoria']);
const ESCOPOS = new Set(['nacional', 'internacional', 'ambos']);
const IATA = /^[A-Z]{3}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const PAIS = /^[A-Z]{2}$/;

function lista(v: unknown, max: number, re: RegExp, campo: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error(`${campo}: lista inválida.`);
  // campos vazios do formulário (ex.: destinos: ['']) são ignorados
  const itens = v.map((x) => String(x ?? '').trim().toUpperCase()).filter((s) => s !== '');
  if (itens.length > max) throw new Error(`${campo}: lista inválida (até ${max} itens).`);
  for (const s of itens) if (!re.test(s)) throw new Error(`${campo}: valor inválido.`);
  return itens;
}

function data(v: unknown, campo: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v);
  if (!DATA.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) throw new Error(`${campo}: data inválida.`);
  return s;
}

function inteiro(v: unknown, min: number, max: number, campo: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${campo}: use um número de ${min} a ${max}.`);
  return n;
}

function continentes(v: unknown): string[] {
  if (!Array.isArray(v) || v.length > CONTINENTES.length) throw new Error('Continentes: lista inválida.');
  return v.map((x) => {
    if (!CONTINENTES.includes(String(x))) throw new Error('Continentes: valor inválido.');
    return String(x);
  });
}

/** Valida e normaliza os parâmetros que chegam do app. Recusa campos fora do formato esperado. */
export function validarParametros(p: unknown): ParametrosPesquisa {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Parâmetros incompletos.');
  const o = p as Record<string, unknown>;
  const modalidade = String(o.modalidade ?? 'tradicional');
  if (!MODALIDADES.has(modalidade)) throw new Error('Modalidade inválida.');
  const origens = lista(o.origens, 10, IATA, 'Origens');
  if (!origens.length) throw new Error('Informe pelo menos uma origem.');
  const escopo = o.escopo === undefined ? undefined : String(o.escopo);
  if (escopo !== undefined && !ESCOPOS.has(escopo)) throw new Error('Escopo inválido.');
  const orc = o.orcamentoPorPessoa === undefined || o.orcamentoPorPessoa === null || o.orcamentoPorPessoa === '' ? undefined : Number(o.orcamentoPorPessoa);
  if (orc !== undefined && (!Number.isFinite(orc) || orc <= 0 || orc > 1_000_000)) throw new Error('Orçamento inválido.');
  const origemVolta = o.origemVolta ? String(o.origemVolta).trim().toUpperCase() : undefined;
  if (origemVolta && !IATA.test(origemVolta)) throw new Error('Aeroporto da volta inválido.');
  return {
    modalidade: modalidade as ParametrosPesquisa['modalidade'],
    origens,
    destinos: lista(o.destinos, 30, IATA, 'Destinos'),
    origemVolta,
    ida: data(o.ida, 'Ida'),
    volta: data(o.volta, 'Volta'),
    periodoInicio: data(o.periodoInicio, 'Início do período'),
    periodoFim: data(o.periodoFim, 'Fim do período'),
    duracaoMin: inteiro(o.duracaoMin, 1, 120, 'Duração mínima'),
    duracaoMax: inteiro(o.duracaoMax, 1, 120, 'Duração máxima'),
    somenteIda: o.somenteIda === undefined ? undefined : o.somenteIda === true,
    adultos: inteiro(o.adultos, 1, 9, 'Adultos') ?? (() => { throw new Error('Informe o número de adultos.'); })(),
    orcamentoPorPessoa: orc,
    escopo: escopo as ParametrosPesquisa['escopo'],
    continentes: o.continentes === undefined ? undefined : continentes(o.continentes),
    paises: o.paises === undefined ? undefined : lista(o.paises, 50, PAIS, 'Países'),
    maxEscalas: inteiro(o.maxEscalas, 0, 5, 'Escalas'),
    excluir: o.excluir === undefined ? undefined : lista(o.excluir, 50, IATA, 'Excluir'),
    conferir: o.conferir === undefined ? undefined : o.conferir === true,
  };
}

/** IDs que vêm do app precisam ser UUID. */
export function uuid(v: unknown): string | null {
  const s = String(v ?? '');
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : null;
}

/**
 * Limite de requisições por usuário, contado no próprio banco (sem serviço extra):
 * pesquisas: até 20 a cada 10 minutos; mensagens de teste: até 6 por contato a cada hora (WhatsApp e e-mail).
 */
export async function dentroDoLimite(db: Banco, tipo: 'pesquisa' | 'teste', ref: string): Promise<boolean> {
  if (tipo === 'pesquisa') {
    const desde = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count } = await db.from('pesquisas').select('id', { count: 'exact', head: true }).eq('criado_por', ref).gte('criado_em', desde);
    return (count ?? 0) < 20;
  }
  const desde = new Date(Date.now() - 60 * 60_000).toISOString();
  const { count } = await db.from('mensagens').select('id', { count: 'exact', head: true }).eq('contato_id', ref).eq('tipo', 'teste').gte('criado_em', desde);
  return (count ?? 0) < 6;
}
