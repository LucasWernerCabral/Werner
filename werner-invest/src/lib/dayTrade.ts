/**
 * Day Trade (v0.20.0, pedido do Lucas). As regras dt-v1 rodam no banco (migração 0028), de hora em hora no pregão;
 * aqui só lemos o resultado. Consultivo: nenhuma ordem é enviada. Implementação: Claude · validar com o ChatGPT.
 */
import { modoDemo, supabase } from './supabase'

export type Situacao = 'comprar' | 'vender' | 'em_operacao' | 'aguardar' | 'sem_dados'
export type Cenario = 'positivo' | 'neutro' | 'negativo' | 'sem_dados'

export type Execucao = { executadoEm: string; cenario: Cenario; cenarioTexto: string; ibov: number | null; ibovVarPct: number | null; ativos: number; compras: number; vendas: number }
export type Analise = {
  ticker: string; nome: string | null; preco: number | null; varDiaPct: number | null; vwap: number | null
  ifr14: number | null; atrPct: number | null; volumeRel: number | null; situacao: Situacao; motivo: string
}
export type Sinal = {
  id: number; data: string; ticker: string; nome: string | null; tipo: 'compra' | 'venda'; hora: string; preco: number
  alvo: number | null; stop: number | null; compraId: number | null; resultadoPct: number | null; motivo: string
  emailStatus: 'pendente' | 'enviado' | 'falha' | 'desligado' | 'expirado'; emailErro: string | null
}
export type StatusAlertas = { ligados: boolean; emailConfigurado: boolean; emailMascarado: string | null }
export type PainelDayTrade = { execucao: Execucao | null; analises: Analise[]; sinaisHoje: Sinal[]; historico: Sinal[]; status: StatusAlertas; demo: boolean }

export const REGRAS_ENTRADA = [
  'Bolsa sem queda: Ibovespa acima de −0,7% no dia e sem tendência curta de baixa.',
  'Entre 10h30 e 15h45 (a operação precisa fechar até 16h30).',
  'Ação subindo no dia, mas no máximo +3% (para não comprar atrasado).',
  'Preço acima do preço médio do dia ponderado pelo volume (VWAP).',
  'Média móvel curta (9 candles de 15 min) acima da longa (21).',
  'Força relativa (IFR 14) entre 50 e 70: subindo, mas sem exagero.',
  'Volume pelo menos 1,2× o normal para o horário (1,5× se a bolsa estiver sem direção).',
  'Oscilação média (ATR) entre 0,15% e 1,5% do preço.',
  'Uma operação por ação por dia, até 3 compras no dia e 2 abertas ao mesmo tempo; vence o maior volume.',
]
export const REGRAS_SAIDA = [
  'Stop de proteção: 1,5× a oscilação média abaixo da compra (mínimo 0,4%).',
  'Alvo de ganho: o dobro do risco acima da compra (ganho 2 : 1 risco).',
  'Tendência virou: preço abaixo do VWAP e média curta abaixo da longa.',
  'Às 16h40, toda operação aberta recebe "hora de vender" (day trade fecha no mesmo dia).',
]
export const HORARIOS = ['10h40', '11h40', '12h40', '13h40', '14h40', '15h40', '16h40']

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))

export async function carregarDayTrade(): Promise<PainelDayTrade> {
  if (modoDemo) return demo()
  const sb = supabase
  if (!sb) throw new Error('Banco não configurado.')
  const [ex, st, hist] = await Promise.all([
    sb.from('daytrade_execucoes').select('*').order('executado_em', { ascending: false }).limit(1).maybeSingle(),
    sb.rpc('daytrade_status'),
    sb.from('daytrade_sinais').select('*').order('hora', { ascending: false }).limit(200),
  ])
  if (ex.error) throw new Error(ex.error.message)
  if (hist.error) throw new Error(hist.error.message)
  const execucao = ex.data ? {
    executadoEm: ex.data.executado_em, cenario: ex.data.cenario, cenarioTexto: ex.data.cenario_texto, ibov: n(ex.data.ibov),
    ibovVarPct: n(ex.data.ibov_var_pct), ativos: ex.data.ativos, compras: ex.data.compras, vendas: ex.data.vendas,
  } as Execucao : null
  let analises: Analise[] = []
  if (execucao) {
    const a = await sb.from('daytrade_analises').select('*').eq('executado_em', ex.data!.executado_em)
    if (a.error) throw new Error(a.error.message)
    analises = (a.data ?? []).map((r) => ({
      ticker: r.ticker, nome: r.nome, preco: n(r.preco), varDiaPct: n(r.var_dia_pct), vwap: n(r.vwap), ifr14: n(r.ifr14),
      atrPct: n(r.atr_pct), volumeRel: n(r.volume_rel), situacao: r.situacao, motivo: r.motivo,
    }))
  }
  const sinais: Sinal[] = (hist.data ?? []).map((r) => ({
    id: r.id, data: r.data, ticker: r.ticker, nome: r.nome, tipo: r.tipo, hora: r.hora, preco: Number(r.preco), alvo: n(r.alvo), stop: n(r.stop),
    compraId: r.compra_id, resultadoPct: n(r.resultado_pct), motivo: r.motivo, emailStatus: r.email_status, emailErro: r.email_erro,
  }))
  const s = (st.data as { alertas_ligados: boolean; email_configurado: boolean; email_mascarado: string | null }[] | null)?.[0]
  const hoje = dataBrasilia(new Date())
  return {
    execucao, analises: ordenarAnalises(analises), sinaisHoje: sinais.filter((x) => x.data === hoje), historico: sinais,
    status: { ligados: s?.alertas_ligados ?? false, emailConfigurado: s?.email_configurado ?? false, emailMascarado: s?.email_mascarado ?? null },
    demo: false,
  }
}

export async function definirAlertas(ligado: boolean): Promise<void> {
  if (modoDemo || !supabase) return
  const { error } = await supabase.rpc('daytrade_definir_alertas', { p_ligado: ligado })
  if (error) throw new Error(error.message)
}

export async function enviarTeste(): Promise<{ ok: boolean; erro?: string }> {
  if (modoDemo || !supabase) return { ok: false, erro: 'Na demonstração nenhum e-mail é enviado.' }
  const { data, error } = await supabase.rpc('daytrade_enviar_teste')
  if (error) return { ok: false, erro: error.message }
  return data as { ok: boolean; erro?: string }
}

const ORDEM: Record<Situacao, number> = { comprar: 0, vender: 1, em_operacao: 2, aguardar: 3, sem_dados: 4 }
export function ordenarAnalises(a: Analise[]): Analise[] {
  return [...a].sort((x, y) => ORDEM[x.situacao] - ORDEM[y.situacao] || (y.volumeRel ?? 0) - (x.volumeRel ?? 0) || x.ticker.localeCompare(y.ticker))
}

/** "2026-12-18" no horário de Brasília. */
export function dataBrasilia(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
}

/** Próximo horário de análise (10h40 a 16h40, seg–sex), sem considerar feriados. */
export function proximaAnalise(agora: Date): Date {
  for (let dia = 0; dia < 8; dia++) {
    for (let h = 10; h <= 16; h++) {
      // 13h40 UTC = 10h40 de Brasília (sem horário de verão)
      const base = new Date(agora.getTime() + dia * 86400000)
      const [a, m, d] = dataBrasilia(base).split('-').map(Number)
      const t = new Date(Date.UTC(a, m - 1, d, h + 3, 40))
      const sem = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
      if (sem === 0 || sem === 6) continue
      if (t > agora) return t
    }
  }
  return agora
}

export type ResumoHistorico = { operacoes: number; ganhos: number; perdas: number; mediaPct: number | null; somaPct: number }
/** Operações encerradas (compra + venda) e o resultado bruto médio, sem custos e IR. */
export function resumirHistorico(sinais: Sinal[]): ResumoHistorico {
  const vendas = sinais.filter((s) => s.tipo === 'venda' && s.resultadoPct !== null)
  const soma = vendas.reduce((t, v) => t + (v.resultadoPct ?? 0), 0)
  return {
    operacoes: vendas.length, ganhos: vendas.filter((v) => (v.resultadoPct ?? 0) > 0).length, perdas: vendas.filter((v) => (v.resultadoPct ?? 0) <= 0).length,
    mediaPct: vendas.length ? soma / vendas.length : null, somaPct: soma,
  }
}

/** Demonstração: empresas e tickers inventados, valores fictícios e fixos. */
function demo(): PainelDayTrade {
  const hoje = dataBrasilia(new Date())
  const em = (hh: number, mm: number) => new Date(`${hoje}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-03:00`).toISOString()
  const a = (ticker: string, nome: string, preco: number, varDiaPct: number, situacao: Situacao, motivo: string, ifr14 = 55, volumeRel = 1.1, atrPct = 0.35): Analise =>
    ({ ticker, nome, preco, varDiaPct, vwap: preco * (varDiaPct > 0 ? 0.996 : 1.004), ifr14, atrPct, volumeRel, situacao, motivo })
  const sinaisHoje: Sinal[] = [
    { id: 3, data: hoje, ticker: 'ENDM3', nome: 'Energia Demo SA', tipo: 'compra', hora: em(13, 40), preco: 18.42, alvo: 18.69, stop: 18.28, compraId: null, resultadoPct: null,
      motivo: 'Acima do preço médio do dia, média curta acima da longa, IFR 61, volume 1,8× o normal do horário.', emailStatus: 'enviado', emailErro: null },
    { id: 2, data: hoje, ticker: 'BNDM4', nome: 'Banco Demo SA', tipo: 'venda', hora: em(12, 40), preco: 31.37, alvo: null, stop: null, compraId: 1, resultadoPct: 0.93,
      motivo: 'Alvo de ganho atingido (R$ 31,35).', emailStatus: 'enviado', emailErro: null },
    { id: 1, data: hoje, ticker: 'BNDM4', nome: 'Banco Demo SA', tipo: 'compra', hora: em(10, 40), preco: 31.08, alvo: 31.35, stop: 30.94, compraId: null, resultadoPct: null,
      motivo: 'Acima do preço médio do dia, média curta acima da longa, IFR 58, volume 1,6× o normal do horário.', emailStatus: 'enviado', emailErro: null },
  ]
  const historico: Sinal[] = [...sinaisHoje,
    { id: -1, data: '2026-12-17', ticker: 'MINR3', nome: 'Mineração Demo SA', tipo: 'venda', hora: '2026-12-17T19:40:00Z', preco: 54.1, alvo: null, stop: null, compraId: -2, resultadoPct: -0.48,
      motivo: 'Fim do dia: o day trade precisa ser encerrado antes do fechamento (17h).', emailStatus: 'enviado', emailErro: null },
    { id: -2, data: '2026-12-17', ticker: 'MINR3', nome: 'Mineração Demo SA', tipo: 'compra', hora: '2026-12-17T15:40:00Z', preco: 54.36, alvo: 54.98, stop: 54.05, compraId: null, resultadoPct: null,
      motivo: 'Acima do preço médio do dia…', emailStatus: 'enviado', emailErro: null },
  ]
  return {
    demo: true,
    execucao: { executadoEm: em(13, 40), cenario: 'positivo', cenarioTexto: 'Bolsa em alta (Ibovespa +0,62% no dia, tendência curta para cima).', ibov: 161240, ibovVarPct: 0.62, ativos: 30, compras: 1, vendas: 0 },
    analises: ordenarAnalises([
      a('ENDM3', 'Energia Demo SA', 18.45, 1.21, 'em_operacao', 'Comprada às 13:40 por R$ 18,42. Alvo R$ 18,69, stop R$ 18,28.', 61, 1.8),
      a('VARD3', 'Varejo Demo SA', 12.3, 0.84, 'aguardar', 'Volume abaixo do normal para o horário (0,9× a média).', 57, 0.9),
      a('MINR3', 'Mineração Demo SA', 54.8, -0.4, 'aguardar', 'Em queda no dia (−0,40%).', 44, 1.0),
      a('BNDM4', 'Banco Demo SA', 31.3, 0.71, 'aguardar', 'Já operada hoje (no máximo uma operação por ação por dia).', 63, 1.3),
      a('PETD4', 'Petróleo Demo SA', 36.9, 3.4, 'aguardar', 'Já subiu demais no dia (+3,40%): risco de correção.', 76, 2.1, 0.6),
      a('SANM3', 'Saneamento Demo SA', 88.2, 0.3, 'aguardar', 'Média curta (9) abaixo da longa (21): sem tendência de alta.', 49, 1.2),
    ]),
    sinaisHoje, historico,
    status: { ligados: true, emailConfigurado: true, emailMascarado: 'lu•••@exemplo.com' },
  }
}
