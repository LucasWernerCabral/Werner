/**
 * Módulo Mercado (v0.17.0): cotações, índices, gráficos de evolução e indicadores.
 * Somente leitura e consultivo. Dados reais vêm das tabelas públicas de mercado do Supabase
 * (mercado_cotacoes, mercado_indices, mercado_scores), preenchidas pela coleta diária.
 * Na demonstração pública os dados são FICTÍCIOS, gerados no aparelho, com tickers inventados.
 */
import { supabase, modoDemo } from './supabase'
import type { IndicadorAporte } from './aporteDoDia'

export type Ponto = { data: string; fechamento: number; abertura?: number | null; maxima?: number | null; minima?: number | null; volume?: number | null }
export type TipoMercado = 'indice' | 'acao' | 'fii' | 'etf' | 'bdr'
export type AtivoResumo = {
  codigo: string          // ticker ou código do índice (IBOV, IFIX)
  nome: string
  tipo: TipoMercado
  setor?: string | null
  serie: Ponto[]          // últimos pregões (para a minilinha e a variação do dia)
}
export type Fundamentos = {
  dataReferencia: string | null
  score: number | null
  indicadores: Record<string, number | null>
}
export type Faixa = '1S' | '1M' | '3M' | '6M' | 'AC' | '1A' | '5A'
export const FAIXAS: { id: Faixa; rotulo: string; titulo: string }[] = [
  { id: '1S', rotulo: '1S', titulo: 'na semana' }, { id: '1M', rotulo: '1M', titulo: 'no mês' },
  { id: '3M', rotulo: '3M', titulo: 'em 3 meses' }, { id: '6M', rotulo: '6M', titulo: 'em 6 meses' },
  { id: 'AC', rotulo: 'No ano', titulo: 'no ano' }, { id: '1A', rotulo: '1A', titulo: 'em 12 meses' },
  { id: '5A', rotulo: '5A', titulo: 'em 5 anos' },
]

// ---------------------------------------------------------------- cálculos (puros)
const diaMs = 86_400_000
const paraData = (iso: string) => new Date(iso + 'T12:00:00Z')
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** Recorta a série pela faixa, contando a partir do último pregão (como no app Bolsa do iPhone). */
export function recortar(serie: Ponto[], faixa: Faixa): Ponto[] {
  if (!serie.length) return []
  const fim = paraData(serie[serie.length - 1].data)
  let inicio: Date
  if (faixa === 'AC') {
    // "No ano": desde o último fechamento do ano anterior (base da variação no ano)
    const ano = fim.getUTCFullYear()
    const idx = serie.findIndex((p) => paraData(p.data).getUTCFullYear() === ano)
    return idx <= 0 ? serie.slice() : serie.slice(idx - 1)
  }
  const meses: Partial<Record<Faixa, number>> = { '1M': 1, '3M': 3, '6M': 6, '1A': 12, '5A': 60 }
  if (faixa === '1S') inicio = new Date(fim.getTime() - 7 * diaMs)
  else {
    inicio = new Date(fim)
    inicio.setUTCMonth(inicio.getUTCMonth() - (meses[faixa] ?? 1))
  }
  const lim = iso(inicio)
  // inclui o último pregão ANTES do início como base da variação
  let i = serie.findIndex((p) => p.data > lim)
  if (i < 0) return serie.slice(-1)
  if (i > 0) i -= 1
  return serie.slice(i)
}

/** Variação percentual entre o primeiro e o último ponto (null se não der para calcular). */
export function variacao(serie: Ponto[]): { abs: number; pct: number } | null {
  if (serie.length < 2) return null
  const a = serie[0].fechamento, b = serie[serie.length - 1].fechamento
  if (!(a > 0)) return null
  return { abs: b - a, pct: (b / a - 1) * 100 }
}

export type Estatisticas = {
  ultimo: Ponto | null
  dia: { abs: number; pct: number } | null
  max52: number | null
  min52: number | null
  var12m: number | null
  volatilidade1a: number | null   // % a.a., desvio dos retornos log diários × √252
  maiorQueda1a: number | null     // % (drawdown máximo nos últimos 12 meses)
  volumeMedio1m: number | null
}

export function estatisticas(serie: Ponto[]): Estatisticas {
  const ultimo = serie.at(-1) ?? null
  const dia = variacao(serie.slice(-2))
  const ano = recortar(serie, '1A')
  const temAno = serie.length > 0 && ano.length > 1 && paraData(ultimo!.data).getTime() - paraData(ano[0].data).getTime() >= 360 * diaMs
  const fech = ano.map((p) => p.fechamento)
  let vol: number | null = null
  if (fech.length >= 200) {
    const r = fech.slice(1).map((v, i) => Math.log(v / fech[i]))
    const m = r.reduce((s, x) => s + x, 0) / r.length
    const dp = Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1))
    vol = dp * Math.sqrt(252) * 100
  }
  let pico = -Infinity, dd = 0
  for (const v of fech) { pico = Math.max(pico, v); dd = Math.min(dd, v / pico - 1) }
  const mes = recortar(serie, '1M').slice(1).map((p) => p.volume).filter((v): v is number => v != null)
  return {
    ultimo,
    dia,
    max52: fech.length ? Math.max(...ano.map((p) => p.maxima ?? p.fechamento)) : null,
    min52: fech.length ? Math.min(...ano.map((p) => p.minima ?? p.fechamento)) : null,
    var12m: temAno ? variacao(ano)!.pct : null,
    volatilidade1a: vol,
    maiorQueda1a: fech.length >= 2 ? dd * 100 : null,
    volumeMedio1m: mes.length ? mes.reduce((s, x) => s + x, 0) / mes.length : null,
  }
}

/** Reescala para base 100 no primeiro ponto (comparação justa entre ativo e índice, mesmo eixo). */
export function base100(serie: Ponto[]): Ponto[] {
  const b = serie[0]?.fechamento
  if (!b) return []
  return serie.map((p) => ({ data: p.data, fechamento: (p.fechamento / b) * 100 }))
}

/** Alinha a série de comparação às datas da principal (último valor conhecido até cada data). */
export function alinhar(principal: Ponto[], outra: Ponto[]): Ponto[] {
  const out: Ponto[] = []
  let j = 0, ult: number | null = null
  for (const p of principal) {
    while (j < outra.length && outra[j].data <= p.data) { ult = outra[j].fechamento; j++ }
    if (ult != null) out.push({ data: p.data, fechamento: ult })
  }
  return out
}

// ---------------------------------------------------------------- formatação
const nf = (min: number, max: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })
const n2 = nf(2, 2), n0 = nf(0, 0), n1 = nf(1, 1)
export const fmtPreco = (v: number | null | undefined, tipo?: TipoMercado) =>
  v == null ? '—' : tipo === 'indice' ? n0.format(v) : 'R$ ' + n2.format(v)
export const fmtPct = (v: number | null | undefined, sinal = true) =>
  v == null ? '—' : (sinal && v > 0 ? '+' : '') + n2.format(v) + '%'
export const fmtNum = (v: number | null | undefined, casas = 2) =>
  v == null ? '—' : (casas === 0 ? n0 : casas === 1 ? n1 : n2).format(v)
export function fmtCompacto(v: number | null | undefined): string {
  if (v == null) return '—'
  const a = Math.abs(v)
  if (a >= 1e9) return n1.format(v / 1e9) + ' bi'
  if (a >= 1e6) return n1.format(v / 1e6) + ' mi'
  if (a >= 1e3) return n1.format(v / 1e3) + ' mil'
  return n0.format(v)
}
export const dataCurta = (d: string) => d.split('-').reverse().join('/')

// ---------------------------------------------------------------- demonstração (fictício)
/** Gerador determinístico (mulberry32): mesma semente, mesmos números. */
function aleatorio(semente: number) {
  let a = semente >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function normal(r: () => number) {
  const u = Math.max(r(), 1e-12), v = r()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}
export function pregoesAte(fim: Date, anos: number): string[] {
  const out: string[] = []
  const d = new Date(Date.UTC(fim.getUTCFullYear() - anos, fim.getUTCMonth(), fim.getUTCDate(), 12))
  while (d <= fim) {
    const w = d.getUTCDay()
    if (w !== 0 && w !== 6) out.push(iso(d))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

type ModeloDemo = { codigo: string; nome: string; tipo: TipoMercado; setor?: string; inicio: number; drift: number; vol: number; semente: number; volume: number; fund?: Fundamentos['indicadores']; score?: number }
/** Tickers e empresas INVENTADOS: nada aqui corresponde a uma empresa real. */
export const MODELOS_DEMO: ModeloDemo[] = [
  { codigo: 'IBOV', nome: 'Ibovespa', tipo: 'indice', inicio: 104000, drift: 0.045, vol: 0.2, semente: 11, volume: 0 },
  { codigo: 'IFIX', nome: 'IFIX', tipo: 'indice', inicio: 2900, drift: 0.03, vol: 0.09, semente: 12, volume: 0 },
  { codigo: 'ENDM3', nome: 'Energia Demo', tipo: 'acao', setor: 'Energia elétrica', inicio: 31, drift: 0.08, vol: 0.19, semente: 21, volume: 9.1e7, score: 82,
    fund: { dy_recorrente_12m_pct: 7.4, preco_lucro: 8.9, preco_valor_patrimonial: 1.4, roe_pct: 16.2, divida_liquida_ebitda: 2.1, beta: 0.62, margem_fcl_pct: 18.3 } },
  { codigo: 'BNDM4', nome: 'Banco Demo', tipo: 'acao', setor: 'Bancos', inicio: 24, drift: 0.09, vol: 0.24, semente: 22, volume: 4.2e8, score: 78,
    fund: { dy_recorrente_12m_pct: 8.1, preco_lucro: 7.2, preco_valor_patrimonial: 1.1, roe_pct: 17.9, divida_liquida_ebitda: null, beta: 0.95, margem_fcl_pct: null } },
  { codigo: 'SNDM3', nome: 'Saneamento Demo', tipo: 'acao', setor: 'Água e saneamento', inicio: 52, drift: 0.11, vol: 0.22, semente: 23, volume: 1.6e8, score: 74,
    fund: { dy_recorrente_12m_pct: 4.6, preco_lucro: 11.5, preco_valor_patrimonial: 1.9, roe_pct: 15.1, divida_liquida_ebitda: 2.6, beta: 0.71, margem_fcl_pct: 9.4 } },
  { codigo: 'SGDM3', nome: 'Seguros Demo', tipo: 'acao', setor: 'Seguros', inicio: 28, drift: 0.1, vol: 0.18, semente: 24, volume: 1.1e8, score: 85,
    fund: { dy_recorrente_12m_pct: 9.3, preco_lucro: 9.8, preco_valor_patrimonial: 3.1, roe_pct: 31.4, divida_liquida_ebitda: null, beta: 0.55, margem_fcl_pct: null } },
  { codigo: 'TLDM3', nome: 'Telecom Demo', tipo: 'acao', setor: 'Telecomunicações', inicio: 41, drift: 0.04, vol: 0.21, semente: 25, volume: 1.3e8, score: 69,
    fund: { dy_recorrente_12m_pct: 6.2, preco_lucro: 14.7, preco_valor_patrimonial: 1.2, roe_pct: 8.3, divida_liquida_ebitda: 1.4, beta: 0.58, margem_fcl_pct: 12.1 } },
  { codigo: 'ELDM6', nome: 'Transmissora Demo', tipo: 'acao', setor: 'Energia elétrica', inicio: 34, drift: 0.06, vol: 0.16, semente: 26, volume: 6.4e7, score: 80,
    fund: { dy_recorrente_12m_pct: 8.8, preco_lucro: 10.1, preco_valor_patrimonial: 1.6, roe_pct: 15.8, divida_liquida_ebitda: 3.0, beta: 0.48, margem_fcl_pct: 21.0 } },
  { codigo: 'FIDM11', nome: 'FII Logística Demo', tipo: 'fii', setor: 'Logística', inicio: 102, drift: 0.03, vol: 0.12, semente: 27, volume: 1.2e7,
    fund: { dy_recorrente_12m_pct: 9.9, preco_valor_patrimonial: 0.94 } },
  { codigo: 'ETDM11', nome: 'ETF Ibovespa Demo', tipo: 'etf', inicio: 95, drift: 0.07, vol: 0.2, semente: 28, volume: 3.3e8 },
]

/** Série fictícia de 5 anos até `hoje`: passeio aleatório determinístico. Índices e ETF de índice seguem o IBOV fictício. */
export function gerarDemo(hoje = new Date()): Record<string, Ponto[]> {
  const fim = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate(), 12))
  const datas = pregoesAte(fim, 5)
  const out: Record<string, Ponto[]> = {}
  const choqueMercado = (() => { const r = aleatorio(99); return datas.map(() => normal(r)) })()
  for (const m of MODELOS_DEMO) {
    const r = aleatorio(m.semente)
    const dt = 1 / 252
    const beta = m.tipo === 'fii' ? 0.2 : m.codigo === 'ETDM11' || m.codigo === 'IBOV' ? 1 : 0.55
    const idio = Math.sqrt(Math.max(m.vol ** 2 - (beta * 0.2) ** 2, 0.0004))
    let p = m.inicio
    out[m.codigo] = datas.map((d, i) => {
      const z = m.codigo === 'IBOV' ? choqueMercado[i] * 0.2 : beta * 0.2 * choqueMercado[i] + idio * normal(r)
      const ret = (m.drift - (m.vol ** 2) / 2) * dt + z * Math.sqrt(dt)
      const ab = p
      p = p * Math.exp(ret)
      const amp = Math.abs(normal(r)) * m.vol * Math.sqrt(dt) * 0.6
      const casas = m.tipo === 'indice' ? 0 : 2
      const arred = (v: number) => Number(v.toFixed(casas))
      const fe = arred(p)
      return {
        data: d, fechamento: fe, abertura: arred(ab),
        maxima: arred(Math.max(ab, p) * (1 + amp)), minima: arred(Math.min(ab, p) * (1 - amp)),
        volume: m.volume ? Math.round(m.volume * (0.6 + r() * 0.8)) : null,
      }
    })
  }
  return out
}

// ---------------------------------------------------------------- acesso aos dados
export type Fonte = { tipo: 'demo' | 'supabase' | 'indisponivel'; aviso?: string }
export const FAVORITOS_CHAVE = 'werner.mercado.favoritos'

let cacheDemo: Record<string, Ponto[]> | null = null
const demo = () => (cacheDemo ??= gerarDemo())

export function fonteAtual(): Fonte {
  if (modoDemo) return { tipo: 'demo', aviso: 'Cotações fictícias, geradas no aparelho, com empresas e tickers inventados.' }
  if (supabase) return { tipo: 'supabase' }
  return { tipo: 'indisponivel', aviso: 'O banco de dados ainda não foi configurado: as cotações aparecem depois da implantação.' }
}

export function lerFavoritos(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAVORITOS_CHAVE) ?? 'null')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^[A-Z0-9]{4}[0-9]{1,2}$/.test(x)) : []
  } catch { return [] }
}
export function salvarFavoritos(lista: string[]) {
  try { localStorage.setItem(FAVORITOS_CHAVE, JSON.stringify(lista)) } catch { /* sem armazenamento: segue só nesta sessão */ }
}

export type Panorama = { indices: AtivoResumo[]; ativos: AtivoResumo[]; selic: number | null; atualizadoEm: string | null }

const PONTOS_RESUMO = 45 // ~2 meses: minilinha de 1 mês + variação do dia

/** Índices e lista de acompanhamento (favoritos; sem favoritos, as maiores notas do Werner Score). */
export async function carregarPanorama(favoritos: string[]): Promise<Panorama> {
  if (modoDemo) {
    const s = demo()
    const resumo = (m: ModeloDemo): AtivoResumo => ({ codigo: m.codigo, nome: m.nome, tipo: m.tipo, setor: m.setor ?? null, serie: s[m.codigo].slice(-PONTOS_RESUMO) })
    const idx = MODELOS_DEMO.filter((m) => m.tipo === 'indice').map(resumo)
    const todos = MODELOS_DEMO.filter((m) => m.tipo !== 'indice')
    const escolhidos = favoritos.length ? favoritos.map((f) => todos.find((m) => m.codigo === f)).filter((m): m is ModeloDemo => !!m) : todos
    return { indices: idx, ativos: escolhidos.map(resumo), selic: 10.5, atualizadoEm: s.IBOV.at(-1)!.data }
  }
  const sb = supabase
  if (!sb) return { indices: [], ativos: [], selic: null, atualizadoEm: null }
  let tickers = favoritos
  if (!tickers.length) {
    const { data: ult } = await sb.from('mercado_scores').select('data_referencia').order('data_referencia', { ascending: false }).limit(1)
    if (ult?.[0]) {
      const { data: top } = await sb.from('mercado_scores').select('ticker, score').eq('data_referencia', ult[0].data_referencia)
        .not('score', 'is', null).order('score', { ascending: false }).limit(12)
      tickers = [...new Set((top ?? []).map((t) => t.ticker as string))]
    }
  }
  if (!tickers.length) {
    // sem lista e sem Score calculado: os 10 mais negociados no último pregão (critério objetivo, não é recomendação)
    const { data: liq } = await sb.from('mercado_variacao_dia').select('ticker').order('volume_financeiro', { ascending: false, nullsFirst: false }).limit(10)
    tickers = (liq ?? []).map((t) => t.ticker as string)
  }
  const [indices, cad, selic] = await Promise.all([
    Promise.all(['IBOV', 'IFIX'].map(async (c) => {
      const { data } = await sb.from('mercado_indices').select('data, valor').eq('indice', c).order('data', { ascending: false }).limit(PONTOS_RESUMO)
      const serie = (data ?? []).map((x) => ({ data: x.data as string, fechamento: Number(x.valor) })).reverse()
      return { codigo: c, nome: c === 'IBOV' ? 'Ibovespa' : 'IFIX', tipo: 'indice' as const, serie }
    })),
    tickers.length
      ? sb.from('mercado_ativos').select('ticker, tipo_ativo, nome_exibicao, mercado_emissores(nome_pregao, razao_social, setor)').in('ticker', tickers)
      : Promise.resolve({ data: [] as unknown[] }),
    sb.from('mercado_macroeconomia').select('valor').eq('serie', 'selic_meta').order('data', { ascending: false }).limit(1),
  ])
  const porTicker = new Map(((cad.data ?? []) as { ticker: string; tipo_ativo: TipoMercado; nome_exibicao?: string | null; mercado_emissores: unknown }[]).map((a) => [a.ticker, a]))
  const ativos = await Promise.all(tickers.filter((t) => porTicker.has(t)).map(async (t) => {
    const a = porTicker.get(t)!
    const em = (Array.isArray(a.mercado_emissores) ? a.mercado_emissores[0] : a.mercado_emissores) as { nome_pregao?: string | null; razao_social?: string; setor?: string | null } | null
    const { data } = await sb.from('mercado_cotacoes').select('data, fechamento, abertura, maxima, minima, volume_financeiro')
      .eq('ticker', t).order('data', { ascending: false }).limit(PONTOS_RESUMO)
    return { codigo: t, nome: em?.nome_pregao || a.nome_exibicao || em?.razao_social || t, tipo: a.tipo_ativo, setor: em?.setor ?? null, serie: (data ?? []).map(linhaCotacao).reverse() }
  }))
  const datas = [...indices, ...ativos].map((a) => a.serie.at(-1)?.data).filter((d): d is string => !!d).sort()
  return { indices: indices.filter((i) => i.serie.length), ativos, selic: selic.data?.[0] ? Number(selic.data[0].valor) : null, atualizadoEm: datas.at(-1) ?? null }
}

function linhaCotacao(x: Record<string, unknown>): Ponto {
  const n = (v: unknown) => (v == null ? null : Number(v))
  return { data: x.data as string, fechamento: Number(x.fechamento), abertura: n(x.abertura), maxima: n(x.maxima), minima: n(x.minima), volume: n(x.volume_financeiro) }
}

/** Série completa (até 5 anos) de um ticker ou índice. */
export async function carregarSerie(codigo: string, tipo: TipoMercado): Promise<Ponto[]> {
  if (modoDemo) return demo()[codigo] ?? []
  const sb = supabase
  if (!sb) return []
  const desde = new Date(); desde.setUTCFullYear(desde.getUTCFullYear() - 5)
  const out: Ponto[] = []
  for (let de = 0; de < 5000; de += 1000) {
    const q = tipo === 'indice'
      ? sb.from('mercado_indices').select('data, valor').eq('indice', codigo)
      : sb.from('mercado_cotacoes').select('data, fechamento, abertura, maxima, minima, volume_financeiro').eq('ticker', codigo)
    const { data, error } = await q.gte('data', iso(desde)).order('data', { ascending: true }).range(de, de + 999)
    if (error) throw new Error(error.message)
    const linhas = (data ?? []) as Record<string, unknown>[]
    out.push(...linhas.map((x) => (tipo === 'indice' ? { data: x.data as string, fechamento: Number(x.valor) } : linhaCotacao(x))))
    if (linhas.length < 1000) break
  }
  return out
}

/** Indicadores fundamentalistas e Werner Score mais recentes (calculados pela coleta; null = dado insuficiente). */
export async function carregarFundamentos(ticker: string): Promise<Fundamentos | null> {
  if (modoDemo) {
    const m = MODELOS_DEMO.find((x) => x.codigo === ticker)
    return m?.fund ? { dataReferencia: demo().IBOV.at(-1)!.data, score: m.score ?? null, indicadores: m.fund } : null
  }
  const sb = supabase
  if (!sb) return null
  const { data } = await sb.from('mercado_scores').select('data_referencia, score, componentes').eq('ticker', ticker)
    .order('data_referencia', { ascending: false }).limit(1)
  const r = data?.[0]
  if (!r) return null
  const ind = ((r.componentes as { indicadores?: Record<string, unknown> } | null)?.indicadores ?? {})
  const indicadores: Record<string, number | null> = {}
  for (const [k, v] of Object.entries(ind)) indicadores[k] = typeof v === 'number' ? v : v == null || v === '' || isNaN(Number(v)) ? null : Number(v)
  return { dataReferencia: r.data_referencia as string, score: r.score == null ? null : Number(r.score), indicadores }
}

/** Confere se o ticker existe no cadastro (para adicionar à lista). */
export async function tickerExiste(t: string): Promise<boolean> {
  if (modoDemo) return MODELOS_DEMO.some((m) => m.codigo === t && m.tipo !== 'indice')
  if (!supabase) return false
  const { data } = await supabase.from('mercado_ativos').select('ticker').eq('ticker', t).limit(1)
  return !!data?.length
}

export const INDICADORES_FUNDAMENTOS: { chave: string; rotulo: string; fmt: (v: number | null) => string; dica: string }[] = [
  { chave: 'dy_recorrente_12m_pct', rotulo: 'Dividend yield 12m', fmt: (v) => fmtPct(v, false), dica: 'Proventos recorrentes dos últimos 12 meses ÷ preço' },
  { chave: 'preco_lucro', rotulo: 'P/L', fmt: (v) => fmtNum(v, 1), dica: 'Preço ÷ lucro por ação' },
  { chave: 'preco_valor_patrimonial', rotulo: 'P/VP', fmt: (v) => fmtNum(v, 2), dica: 'Preço ÷ valor patrimonial por ação (ou cota)' },
  { chave: 'roe_pct', rotulo: 'ROE', fmt: (v) => fmtPct(v, false), dica: 'Lucro ÷ patrimônio líquido' },
  { chave: 'divida_liquida_ebitda', rotulo: 'Dív. líq./EBITDA', fmt: (v) => fmtNum(v, 1), dica: 'Endividamento; não se aplica a bancos e seguradoras' },
  { chave: 'margem_fcl_pct', rotulo: 'Margem FCL', fmt: (v) => fmtPct(v, false), dica: 'Fluxo de caixa livre ÷ receita' },
  { chave: 'beta', rotulo: 'Beta', fmt: (v) => fmtNum(v, 2), dica: 'Sensibilidade ao Ibovespa (1 = igual ao índice)' },
]

// ---------------------------------------------------------------- Home Broker: altas/baixas, busca, resumo avulso
export type VariacaoDia = { codigo: string; nome: string; tipo: TipoMercado; fechamento: number; pct: number }
/** Liquidez mínima (volume financeiro do dia) para entrar em maiores altas/baixas: evita ativos quase sem negócio. */
export const VOLUME_MINIMO_RANKING = 5_000_000

export async function carregarMaioresVariacoes(ordem: 'altas' | 'baixas', limite = 15): Promise<VariacaoDia[]> {
  if (modoDemo) {
    const s = demo()
    const lista = MODELOS_DEMO.filter((m) => m.tipo !== 'indice').map((m) => {
      const [a, b] = s[m.codigo].slice(-2)
      return { codigo: m.codigo, nome: m.nome, tipo: m.tipo, fechamento: b.fechamento, pct: (b.fechamento / a.fechamento - 1) * 100 }
    })
    return lista.filter((v) => (ordem === 'altas' ? v.pct > 0 : v.pct < 0)).sort((x, y) => (ordem === 'altas' ? y.pct - x.pct : x.pct - y.pct)).slice(0, limite)
  }
  if (!supabase) return []
  let q = supabase.from('mercado_variacao_dia').select('ticker, nome, tipo_ativo, fechamento, variacao_pct').gte('volume_financeiro', VOLUME_MINIMO_RANKING)
  q = ordem === 'altas' ? q.gt('variacao_pct', 0) : q.lt('variacao_pct', 0)
  const { data, error } = await q.order('variacao_pct', { ascending: ordem === 'baixas' }).limit(limite)
  if (error) throw new Error(error.message)
  return (data ?? []).map((x) => ({ codigo: x.ticker as string, nome: (x.nome as string) ?? x.ticker, tipo: (x.tipo_ativo as TipoMercado) ?? 'acao', fechamento: Number(x.fechamento), pct: Number(x.variacao_pct) }))
}

export type ResultadoBusca = { codigo: string; nome: string; tipo: TipoMercado }
/** Busca por ticker ou nome da empresa (mínimo 2 letras). */
export async function buscarAtivos(termo: string): Promise<ResultadoBusca[]> {
  const t = termo.trim()
  if (t.length < 2) return []
  if (modoDemo) {
    const n = normalizar(t)
    return MODELOS_DEMO.filter((m) => m.tipo !== 'indice' && (normalizar(m.codigo).includes(n) || normalizar(m.nome).includes(n)))
      .map((m) => ({ codigo: m.codigo, nome: m.nome, tipo: m.tipo }))
  }
  if (!supabase) return []
  const seguro = t.replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 40)
  if (seguro.length < 2) return []
  const { data, error } = await supabase.from('mercado_busca_ativos').select('ticker, nome, tipo_ativo')
    .or(`ticker.ilike.${seguro.toUpperCase().replace(/ /g, '')}*,nome.ilike."*${seguro}*"`).order('ticker').limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []).map((x) => ({ codigo: x.ticker as string, nome: x.nome as string, tipo: x.tipo_ativo as TipoMercado }))
}
export const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()

/** Resumo de um ativo fora da lista (aberto pela busca ou por altas/baixas). */
export async function carregarResumo(codigo: string): Promise<AtivoResumo | null> {
  if (modoDemo) {
    const m = MODELOS_DEMO.find((x) => x.codigo === codigo)
    return m ? { codigo: m.codigo, nome: m.nome, tipo: m.tipo, setor: m.setor ?? null, serie: demo()[m.codigo].slice(-PONTOS_RESUMO) } : null
  }
  if (!supabase || !/^[A-Z0-9]{4}[0-9]{1,2}$/.test(codigo)) return null
  const [{ data: cad }, { data: cot }] = await Promise.all([
    supabase.from('mercado_busca_ativos').select('ticker, nome, tipo_ativo, setor').eq('ticker', codigo).limit(1),
    supabase.from('mercado_cotacoes').select('data, fechamento, abertura, maxima, minima, volume_financeiro').eq('ticker', codigo).order('data', { ascending: false }).limit(PONTOS_RESUMO),
  ])
  const a = cad?.[0]
  if (!a) return null
  return { codigo, nome: a.nome as string, tipo: a.tipo_ativo as TipoMercado, setor: (a.setor as string) ?? null, serie: (cot ?? []).map(linhaCotacao).reverse() }
}

/** Cor do avatar pelo ticker (só identidade visual, sem logotipos de terceiros). */
const CORES_AVATAR = ['#1F6FB2', '#0F766E', '#7C3AED', '#B45309', '#BE185D', '#15803D', '#4338CA', '#0E7490']
export function corAvatar(codigo: string) {
  let h = 0
  for (const c of codigo.slice(0, 4)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return CORES_AVATAR[h % CORES_AVATAR.length]
}

// ---------------------------------------------------------------- Aporte do dia (v0.18.0)
/** Indicadores do último pregão para o Aporte do dia (visão mercado_indicadores_aporte, recalculada após a coleta). */
export async function carregarIndicadoresAporte(): Promise<IndicadorAporte[]> {
  if (modoDemo) {
    const s = demo()
    return MODELOS_DEMO.filter((m) => m.tipo !== 'indice').map((m) => {
      const serie = s[m.codigo]
      const ult = serie[serie.length - 1]
      const ano = serie.slice(-252)
      const rets = ano.slice(1).map((p, i) => Math.log(p.fechamento / ano[i].fechamento))
      const media = rets.reduce((a, b) => a + b, 0) / rets.length
      const vol = Math.sqrt(rets.reduce((a, b) => a + (b - media) ** 2, 0) / (rets.length - 1)) * Math.sqrt(252) * 100
      let pico = 0, queda = 0
      for (const p of serie.slice(-756)) { pico = Math.max(pico, p.fechamento); queda = Math.min(queda, (p.fechamento / pico - 1) * 100) }
      const liq = serie.slice(-63).reduce((a, p) => a + (p.volume ?? 0), 0) / 63
      return {
        ticker: m.codigo, tipo: m.tipo, nome: m.nome, data: ult.data, preco: ult.fechamento,
        dy12m: m.tipo === 'etf' ? 0 : (m.fund?.dy_recorrente_12m_pct ?? null), anosProventos5a: m.tipo === 'etf' ? 0 : 5, mesesProventos12m: m.tipo === 'fii' ? 12 : 4,
        vol1a: Number(vol.toFixed(2)), pregoes1a: ano.length, queda3a: Number(queda.toFixed(2)), liquidez3m: Math.round(liq), inicioHistorico: serie[0].data,
      }
    })
  }
  if (!supabase) return []
  const { data, error } = await supabase.from('mercado_indicadores_aporte')
    .select('ticker, tipo_ativo, nome, data, preco, dy_12m_pct, anos_com_proventos_5a, meses_com_proventos_12m, volatilidade_1a_pct, pregoes_1a, maior_queda_3a_pct, liquidez_media_3m, inicio_historico')
    .in('tipo_ativo', ['acao', 'fii', 'etf']).limit(1000)
  if (error) throw new Error(error.message)
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return (data ?? []).map((x) => ({
    ticker: x.ticker as string, tipo: x.tipo_ativo as string, nome: x.nome as string, data: x.data as string, preco: Number(x.preco),
    dy12m: num(x.dy_12m_pct), anosProventos5a: Number(x.anos_com_proventos_5a ?? 0), mesesProventos12m: Number(x.meses_com_proventos_12m ?? 0),
    vol1a: num(x.volatilidade_1a_pct), pregoes1a: num(x.pregoes_1a), queda3a: num(x.maior_queda_3a_pct), liquidez3m: num(x.liquidez_media_3m),
    inicioHistorico: (x.inicio_historico as string) ?? null,
  }))
}

export type UltimaAtualizacao = { atualizadoEm: string | null; ultimoPregao: string | null; emAndamento: boolean }

/** Data e hora da última coleta concluída (de hora em hora no pregão, fechamento às 19h30). */
export async function carregarUltimaAtualizacao(): Promise<UltimaAtualizacao> {
  if (modoDemo) return { atualizadoEm: CARGA_DEMO, ultimoPregao: demo().IBOV.at(-1)!.data, emAndamento: false }
  const sb = supabase
  if (!sb) return { atualizadoEm: null, ultimoPregao: null, emAndamento: false }
  const { data } = await sb.from('mercado_ultima_atualizacao').select('atualizado_em, ultimo_pregao, pregao_em_andamento').maybeSingle()
  return { atualizadoEm: (data?.atualizado_em as string) ?? null, ultimoPregao: (data?.ultimo_pregao as string) ?? null, emAndamento: !!data?.pregao_em_andamento }
}

const CARGA_DEMO = new Date().toISOString()

/** "18/12/2026 às 14:30" no horário de Brasília. */
export function fmtDataHora(iso: string, curta = false): string {
  const d = new Date(iso)
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).map((x) => [x.type, x.value]))
  return curta ? `${p.day}/${p.month} ${p.hour}:${p.minute}` : `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`
}
