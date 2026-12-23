/**
 * Busca de ações por perfil (v0.21.0, pedido do Lucas em 23/12/2026). Implementação: Claude · validar com o ChatGPT.
 * Regras fixas e públicas sobre os dados do último pregão coletado. O perfil conservador usa exatamente os
 * filtros de ações do Aporte do dia (D-087). Consultivo: nada é executado e não é recomendação de analista.
 *
 * 1. A ação precisa passar em TODOS os filtros do perfil.
 * 2. Nota 0–100 com pesos do perfil: renda (dividendos), estabilidade (menos oscilação) e tendência (alta em 12 meses).
 * 3. Para diversificar mês a mês, perde pontos a empresa ou o setor que o titular já tem ou já escolheu em meses anteriores.
 * 4. A lista final traz no máximo uma ação por setor.
 */
import type { IndicadorAporte } from './aporteDoDia'

export const VERSAO_BUSCA = 'busca-perfil-v1'
export type PerfilBusca = 'conservador' | 'moderado' | 'agressivo'
export const PERFIS: { id: PerfilBusca; rotulo: string; resumo: string }[] = [
  { id: 'conservador', rotulo: 'Conservador', resumo: 'Empresas que pagam dividendos todo ano e oscilam pouco.' },
  { id: 'moderado', rotulo: 'Moderado', resumo: 'Aceita oscilar mais em troca de equilíbrio entre dividendos e valorização.' },
  { id: 'agressivo', rotulo: 'Agressivo', resumo: 'Foco em valorização: aceita quedas fortes e não exige dividendos.' },
]
export const lerPerfil = (v: string | null | undefined): PerfilBusca =>
  v?.includes('agressivo') || v?.includes('arrojado') ? 'agressivo' : v?.includes('moderado') ? 'moderado' : 'conservador'

export type IndicadorBusca = IndicadorAporte & { var12m: number | null }
type Limites = {
  liquidez: number; anosProventos: number | null; dy: [number, number] | null; vol: number; queda: number; historico: number; alta12m: boolean
  pesos: { renda: number; estabilidade: number; tendencia: number }; tetoTendencia: number
}
export const LIMITES: Record<PerfilBusca, Limites> = {
  conservador: { liquidez: 20e6, anosProventos: 5, dy: [5, 16], vol: 30, queda: -40, historico: 3, alta12m: false, pesos: { renda: 0.5, estabilidade: 0.5, tendencia: 0 }, tetoTendencia: 30 },
  moderado: { liquidez: 20e6, anosProventos: 4, dy: [3, 16], vol: 40, queda: -50, historico: 3, alta12m: false, pesos: { renda: 0.4, estabilidade: 0.35, tendencia: 0.25 }, tetoTendencia: 30 },
  agressivo: { liquidez: 20e6, anosProventos: null, dy: null, vol: 60, queda: -65, historico: 3, alta12m: true, pesos: { renda: 0.15, estabilidade: 0.25, tendencia: 0.6 }, tetoTendencia: 60 },
}
/** Oscilação anual acima disso costuma ser erro da fonte (grupamento ou desdobramento não ajustado). */
export const VOL_SUSPEITA = 150

const num = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
const pct = (v: number | null, casas = 0) => (v === null ? 'sem dado' : `${num(v, casas)}%`)
const anos = (i: IndicadorAporte) => (i.inicioHistorico ? (Date.parse(i.data) - Date.parse(i.inicioHistorico)) / (365.25 * 86_400_000) : 0)

export type ItemFiltro = { rotulo: string; valor: string; ok: boolean }
/** Conferência de uma ação contra cada filtro do perfil. Dado ausente reprova: nunca é presumido. */
export function conferir(perfil: PerfilBusca, i: IndicadorBusca): ItemFiltro[] {
  const l = LIMITES[perfil]
  const r: ItemFiltro[] = [
    { rotulo: `Negocia pelo menos R$ ${num(l.liquidez / 1e6)} milhões por dia`, valor: i.liquidez3m === null ? 'sem dado' : `R$ ${num(i.liquidez3m / 1e6)} mi`, ok: (i.liquidez3m ?? 0) >= l.liquidez },
  ]
  if (l.anosProventos !== null) r.push({ rotulo: `Pagou dividendos em pelo menos ${l.anosProventos} dos últimos 5 anos`, valor: `${Math.min(5, i.anosProventos5a)} de 5`, ok: i.anosProventos5a >= l.anosProventos })
  if (l.dy) r.push({ rotulo: `Dividendos de 12 meses entre ${l.dy[0]}% e ${l.dy[1]}% do preço`, valor: pct(i.dy12m, 1), ok: i.dy12m !== null && i.dy12m >= l.dy[0] && i.dy12m <= l.dy[1] })
  r.push({ rotulo: `Oscila até ${l.vol}% ao ano`, valor: pct(i.vol1a), ok: i.vol1a !== null && i.vol1a <= l.vol })
  r.push({ rotulo: `Maior queda em 3 anos de até ${-l.queda}%`, valor: i.queda3a === null ? 'sem dado' : pct(-i.queda3a), ok: i.queda3a !== null && i.queda3a >= l.queda })
  if (l.alta12m) r.push({ rotulo: 'Preço em alta nos últimos 12 meses', valor: pct(i.var12m, 1), ok: i.var12m !== null && i.var12m > 0 })
  r.push({ rotulo: `Pelo menos ${l.historico} anos de histórico`, valor: `${num(Math.floor(anos(i)))} anos`, ok: anos(i) >= l.historico })
  return r
}

const entre01 = (v: number) => Math.max(0, Math.min(1, v))
export function notaPerfil(perfil: PerfilBusca, i: IndicadorBusca): number {
  const l = LIMITES[perfil]
  const renda = entre01((i.dy12m ?? 0) / 10)
  const estabilidade = entre01(1 - (i.vol1a ?? 99) / l.vol)
  const tendencia = entre01((i.var12m ?? 0) / l.tetoTendencia)
  return Math.round((renda * l.pesos.renda + estabilidade * l.pesos.estabilidade + tendencia * l.pesos.tendencia) * 100)
}

/** Setores usados só para diversificar (classificação simplificada, mantida no código; sem setor = não agrupa). */
const SETORES: Record<string, string> = {
  'Bancos': 'ABCB BBAS BBDC BPAC BRSR ITSA ITUB SANB BNDM', 'Seguros': 'BBSE CXSE IRBR PSSA SGDM', 'Bolsa e serviços financeiros': 'B3SA CSUD',
  'Energia elétrica': 'ALUP AURE AXIA CMIG CPFE CPLE EGIE ENEV ENGI EQTL ISAE TAEE ENDM ELDM', 'Saneamento': 'CSMG SAPR SBSP SNDM',
  'Telecomunicações': 'TIMS VIVT TLDM', 'Petróleo e combustíveis': 'BRAV CSAN PETR PRIO RAIZ RECV UGPA VBBR',
  'Mineração e siderurgia': 'BRAP CMIN CSNA GGBR GOAU USIM VALE', 'Papel e celulose': 'KLBN SUZB', 'Química': 'BRKM UNIP',
  'Alimentos e bebidas': 'ABEV BEEF MBRF', 'Agronegócio': 'KEPL SLCE SMTO', 'Varejo e consumo': 'ASAI AZZA GRND LREN MGLU NATU PCAR VIVA',
  'Saúde e farmácias': 'FLRY HAPV HYPE QUAL RADL RDOR', 'Shoppings': 'ALOS IGTI MULT', 'Construção civil': 'CYRE DIRR MRVE',
  'Educação': 'COGN YDUQ', 'Transporte e locação': 'MOTV RAIL RENT VAMO', 'Indústria e autopeças': 'EMBJ FRAS LEVE POMO WEGE', 'Tecnologia': 'INTB TOTS', 'Academias': 'SMFT',
}
const SETOR_POR_RAIZ = new Map(Object.entries(SETORES).flatMap(([s, rs]) => rs.split(' ').map((r) => [r, s] as const)))
export const raiz = (ticker: string) => ticker.slice(0, 4)
export const setorDe = (ticker: string): string | null => SETOR_POR_RAIZ.get(raiz(ticker)) ?? null

export const DESCONTO_EMPRESA = 20
export const DESCONTO_SETOR = 10
export type Sugestao = { ind: IndicadorBusca; nota: number; notaFinal: number; setor: string | null; repetida: 'empresa' | 'setor' | null; filtros: ItemFiltro[]; porque: string }
export type ResultadoBuscaPerfil = { perfil: PerfilBusca; sugestoes: Sugestao[]; aprovadas: number; analisadas: number; suspeitas: string[]; dataPrecos: string | null }

function explicar(perfil: PerfilBusca, i: IndicadorBusca): string {
  const p: string[] = []
  if ((i.dy12m ?? 0) > 0) p.push(`pagou ${pct(i.dy12m, 1)} do preço em dividendos em 12 meses`)
  if (perfil !== 'agressivo') p.push(`pagou em ${Math.min(5, i.anosProventos5a)} dos últimos 5 anos`)
  if (i.vol1a !== null) p.push(`oscila ${pct(i.vol1a)} ao ano`)
  if (i.var12m !== null) p.push(`${i.var12m >= 0 ? 'subiu' : 'caiu'} ${pct(Math.abs(i.var12m), 1)} em 12 meses`)
  const t = p.join('; ')
  return t.charAt(0).toUpperCase() + t.slice(1) + '.'
}

/** `jaTem`: códigos da carteira e das escolhas de meses anteriores (as do mês atual não descontam, para a lista não mudar ao marcar). */
export function buscarPorPerfil(perfil: PerfilBusca, indicadores: IndicadorBusca[], jaTem: string[], limite = 5): ResultadoBuscaPerfil {
  const acoes = indicadores.filter((i) => i.tipo === 'acao' && i.preco > 0)
  const dataPrecos = acoes.reduce<string | null>((m, i) => (m === null || i.data > m ? i.data : m), null)
  const suspeitas = acoes.filter((i) => (i.vol1a ?? 0) > VOL_SUSPEITA).map((i) => i.ticker)
  const empresas = new Set(jaTem.map(raiz))
  const setores = new Set(jaTem.map(setorDe).filter((s): s is string => s !== null))
  const aprovadas = acoes.filter((i) => !suspeitas.includes(i.ticker)).flatMap((ind): Sugestao[] => {
    const filtros = conferir(perfil, ind)
    if (!filtros.every((f) => f.ok)) return []
    const nota = notaPerfil(perfil, ind), setor = setorDe(ind.ticker)
    const repetida = empresas.has(raiz(ind.ticker)) ? 'empresa' : setor && setores.has(setor) ? 'setor' : null
    const notaFinal = Math.max(0, nota - (repetida === 'empresa' ? DESCONTO_EMPRESA : repetida === 'setor' ? DESCONTO_SETOR : 0))
    return [{ ind, nota, notaFinal, setor, repetida, filtros, porque: explicar(perfil, ind) }]
  }).sort((a, b) => b.notaFinal - a.notaFinal || b.nota - a.nota || a.ind.ticker.localeCompare(b.ind.ticker))
  const usados = new Set<string>()
  const sugestoes: Sugestao[] = []
  for (const s of aprovadas) {
    const grupo = s.setor ?? raiz(s.ind.ticker)
    if (usados.has(grupo)) continue
    usados.add(grupo); sugestoes.push(s)
    if (sugestoes.length >= limite) break
  }
  return { perfil, sugestoes, aprovadas: aprovadas.length, analisadas: acoes.length, suspeitas, dataPrecos }
}

/** Primeiro dia do mês no horário de Brasília (AAAA-MM-01). */
export function mesAtual(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(agora).slice(0, 7) + '-01'
}
