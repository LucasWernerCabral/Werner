/**
 * Compatibilidade com a carteira (v0.13.0; ajustes da validação da v0.13.0 na v0.14.0). Implementação: Claude · Metodologia: ChatGPT · Decisão final: Lucas.
 *
 * Cruza os scores públicos com a carteira do titular para dizer o IMPACTO de comprar um ativo com o aporte do mês:
 * concentração (ativo, emissor, setor, grupo econômico) sobre a renda variável, alocação 80/10/5/5, correlação e
 * volatilidade históricas. Roda só no app, com o login do titular (a coleta pública nunca vê a carteira).
 * CONSULTIVO: nunca sugere venda, nunca executa nada. Não é recomendação de investimento.
 */
import { feriadosNacionais } from './apuracaoIR'
import type { TipoAtivo } from './carteira'
import type { Classe } from './aporte'
import type { ResultadoScore } from './score'

export type ParametrosCompat = {
  limite_ativo_pct: number; limite_emissor_pct: number; limite_setor_pct: number; limite_grupo_pct: number
  minimo_werner: number; minimo_safety: number; minimo_stability: number; minimo_dividend: number
  correlacao_janela: number; correlacao_complementar: number; correlacao_minimo_obs: number; correlacao_baixa: number; correlacao_alta: number
  /** Abaixo deste valor de renda variável (depois do aporte) a concentração vira ressalva "carteira em formação", não bloqueio. */
  base_minima_concentracao: number
  /** Aumento RELATIVO máximo da volatilidade da renda variável sem ressalva (10 = +10% sobre o valor anterior, não 10 pontos). */
  limite_aumento_vol_relativo_pct: number
  /** Taxa B3 estimada em % do valor (0,030%): estimativa configurável, não custo definitivo. */
  taxa_b3_pct: number
  /** Cotação mais antiga que isto (em pregões da B3) não conta como atual. */
  defasagem_max_pregoes: number
}
export const PARAMETROS_COMPAT_PADRAO: ParametrosCompat = {
  limite_ativo_pct: 15, limite_emissor_pct: 20, limite_setor_pct: 30, limite_grupo_pct: 25,
  minimo_werner: 80, minimo_safety: 80, minimo_stability: 70, minimo_dividend: 70,
  correlacao_janela: 252, correlacao_complementar: 756, correlacao_minimo_obs: 126, correlacao_baixa: 0.3, correlacao_alta: 0.7,
  base_minima_concentracao: 10000, limite_aumento_vol_relativo_pct: 10, taxa_b3_pct: 0.03, defasagem_max_pregoes: 3,
}
export const ROTULO_FORMACAO = 'Carteira em formação — flexibilização temporária de concentração'

export type Serie = { datas: string[]; precos: number[] }
export type AtivoMercado = {
  ticker: string; tipo: TipoAtivo; cnpj?: string | null; setor?: string | null; grupo?: string | null
  classeEtf?: 'renda_variavel' | 'renda_fixa' | null; preco?: number | null; dataPreco?: string | null; serie?: Serie | null
}
export type PosicaoCompat = { ticker: string; tipo: TipoAtivo; quantidade: number; custo: number }
export type EntradaCompat = {
  posicoes: PosicaoCompat[]
  mercado: Record<string, AtivoMercado>
  /** Renda fixa de investimento (sem a reserva); null = não informada. */
  saldoRendaFixa: number | null
  reservaSaldo: number | null; reservaMeta: number | null
  metas: Record<Classe, number>
  toleranciaClasse: number
  aporte: number
  /** 'novo' = dinheiro novo (o patrimônio cresce); 'carteira' = sai da renda fixa já existente (sem duplicar patrimônio). */
  origem: 'novo' | 'carteira'
  params: ParametrosCompat
  /** Último pregão conhecido (para saber se a avaliação da carteira está atualizada). */
  ultimoPregao: string | null
  /** Pregões conhecidos da base pública (datas das séries). Sem eles, usa o calendário da B3 (D-067). */
  pregoes?: string[]
  /** Sobrepõe params.taxa_b3_pct (fração: 0.0003 = 0,030%). */
  taxaB3?: number
}

/** Tipo de cada ressalva: o Aporte Inteligente decide a elegibilidade pelo tipo (revisão da v0.13.0, item 4). */
export type TipoRessalva = 'formacao' | 'sem_grupo' | 'sem_setor' | 'sem_cnpj' | 'correlacao' | 'liquidez' | 'reserva' | 'alocacao' | 'volatilidade'

export type Classificacao = 'compativel' | 'ressalvas' | 'incompativel' | 'nao_avaliado'
export type Ambiente = 'completa' | 'preliminar' | 'conferencia' | 'nao_avaliado'
export const ROTULO_COMPAT: Record<Classificacao, string> = {
  compativel: 'Compatível', ressalvas: 'Compatível com ressalvas', incompativel: 'Incompatível', nao_avaliado: 'Não avaliado',
}
export const NIVEL_COMPAT: Record<Classificacao, string> = { compativel: 'otimo', ressalvas: 'atencao', incompativel: 'incompativel', nao_avaliado: 'baixo' }

export type Pesos = { ativo: number; emissor: number; setor: number | null; grupo: number | null }
export type Impacto = {
  antes: Pesos; depois: Pesos
  /** % de cada classe sobre o patrimônio sem a reserva (null = saldo de renda fixa não informado). */
  classeAntes: Record<Classe, number> | null; classeDepois: Record<Classe, number> | null
  distanciaAntes: number | null; distanciaDepois: number | null
  hhiAntes: number; hhiDepois: number
  volRvAntes: number | null; volRvDepois: number | null
  baseRvAntes: number; baseRvDepois: number
}
export type Correlacao = { media: number; maxima: number; comMaxima: string; janela: number; observacoes: number; faixa: 'baixa' | 'moderada' | 'alta' }
export type Compra = { quantidade: number; preco: number; valor: number; taxa: number; sobra: number }
export type ResultadoCompat = {
  ticker: string; classificacao: Classificacao; ambiente: Ambiente
  motivos: string[]; ressalvas: string[]; bloqueios: string[]
  /** Tipos das ressalvas (mesma ordem não garantida; sem repetição). */
  tiposRessalva: TipoRessalva[]
  /** Pontos favoráveis informativos (ex.: correlação negativa = potencial diversificação). Não mudam a classificação. */
  destaques: string[]
  /** Inviabilidade OPERACIONAL (aporte não compra uma unidade, saldo insuficiente): não é risco do ativo. */
  inviavel: string | null
  /** Usou a flexibilização de carteira em formação; agrava = aumenta exposição que já estava acima do limite. */
  formacao: boolean; formacaoAgrava: boolean
  /** Cotação do candidato dentro de defasagem_max_pregoes. */
  cotacaoAtual: boolean
  /** Todos os bloqueios vêm de limites de concentração ultrapassados pelo TAMANHO da compra (uma quantidade menor pode caber). */
  bloqueioSoQuantidade: boolean
  compra: Compra | null; impacto: Impacto | null; correlacao: Correlacao | null
  scores: { werner: number | null; dividend: number | null; stability: number | null; safety: number | null }
  dataAvaliacao: string | null
}
export type AvaliacaoCarteira = { provisoria: boolean; avisos: string[]; vazia: boolean }

const r2 = (v: number) => Math.round(v * 100) / 100
const dataIso = (iso: string) => iso.split('-').reverse().join('/')

/** Dia de pregão pelo calendário: dia útil sem feriado nacional, Carnaval, Sexta-feira Santa, Corpus Christi, 24/12 e 31/12 (D-067, suposição). */
export function pregaoCalendario(iso: string): boolean {
  const d = new Date(`${iso}T12:00:00Z`), w = d.getUTCDay()
  return w !== 0 && w !== 6 && !iso.endsWith('-12-24') && !feriadosNacionais(d.getUTCFullYear()).has(iso)
}
/**
 * Pregões da B3 depois de `de` até `ate` (inclusive). Usa as datas de pregão conhecidas da base pública quando
 * cobrem o período; senão, o calendário (não dias úteis bancários: revisão da v0.13.0).
 */
export function pregoesEntre(de: string, ate: string, conhecidos?: string[] | null): number {
  if (ate <= de) return 0
  if (conhecidos?.length) {
    const ord = [...conhecidos].sort()
    if (ord[0] <= de && ord[ord.length - 1] >= ate) return ord.filter((d) => d > de && d <= ate).length
  }
  let n = 0
  const d = new Date(`${de}T12:00:00Z`), fim = new Date(`${ate}T12:00:00Z`)
  while (d < fim) { d.setUTCDate(d.getUTCDate() + 1); if (pregaoCalendario(d.toISOString().slice(0, 10))) n++ }
  return n
}
/** Datas de pregão a partir das séries carregadas (cada data com negociação de algum código). */
export function pregoesDasSeries(mercado: Record<string, AtivoMercado>): string[] {
  const s = new Set<string>()
  for (const m of Object.values(mercado)) for (const d of m.serie?.datas ?? []) s.add(d)
  return [...s].sort()
}
export function cotacaoAtual(m: AtivoMercado | undefined, e: Pick<EntradaCompat, 'ultimoPregao' | 'pregoes' | 'params'>): boolean {
  return !!(m?.preco && m.dataPreco && e.ultimoPregao && pregoesEntre(m.dataPreco, e.ultimoPregao, e.pregoes) <= e.params.defasagem_max_pregoes)
}

export function classeDe(a: Pick<AtivoMercado, 'tipo' | 'classeEtf'>): Classe {
  return a.tipo === 'etf' && a.classeEtf === 'renda_fixa' ? 'rf' : a.tipo
}
const ehRv = (c: Classe) => c !== 'rf'
/** Emissor econômico: CNPJ (ON, PN e units somados). Sem CNPJ, o próprio código (sem presumir pela raiz do código, D-026). */
const emissorDe = (t: string, m?: AtivoMercado) => (m?.cnpj ? `cnpj:${m.cnpj}` : `ticker:${t}`)

/** Valor atual das posições: cotação pública recente; sem ela, custo (e a análise fica provisória). */
export function avaliarCarteira(e: EntradaCompat): { valores: Record<string, number>; aval: AvaliacaoCarteira } {
  const valores: Record<string, number> = {}
  const avisos: string[] = []
  for (const p of e.posicoes) {
    if (p.quantidade <= 0) continue
    const m = e.mercado[p.ticker]
    if (cotacaoAtual(m, e)) valores[p.ticker] = p.quantidade * (m!.preco as number)
    else { valores[p.ticker] = p.custo; avisos.push(`${p.ticker}: sem cotação dos últimos ${e.params.defasagem_max_pregoes} pregões, avaliado pelo custo.`) }
  }
  if (e.saldoRendaFixa === null) avisos.push('Saldo de renda fixa não informado (Aporte do mês ou Configurações): alocação por classe não avaliada.')
  return { valores, aval: { provisoria: avisos.length > 0, avisos, vazia: Object.keys(valores).length === 0 } }
}

function retornos(s: Serie): Map<string, number> {
  const out = new Map<string, number>()
  for (let i = 1; i < s.precos.length; i++) {
    const a = s.precos[i - 1], b = s.precos[i]
    if (a > 0 && b > 0) out.set(s.datas[i], Math.log(b / a))
  }
  return out
}
function ultimos(m: Map<string, number>, n: number): Map<string, number> {
  const chaves = [...m.keys()].sort().slice(-n)
  return new Map(chaves.map((k) => [k, m.get(k)!]))
}
function pearson(a: Map<string, number>, b: Map<string, number>): { r: number; n: number } | null {
  const xs: number[] = [], ys: number[] = []
  for (const [d, v] of a) { const w = b.get(d); if (w !== undefined) { xs.push(v); ys.push(w) } }
  const n = xs.length
  if (n < 2) return null
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2 }
  if (sxx === 0 || syy === 0) return null
  return { r: sxy / Math.sqrt(sxx * syy), n }
}

/** Correlação do candidato com a renda variável da carteira (média ponderada pelo valor), 252 pregões; se faltar, 756. */
export function correlacaoComCarteira(cand: string, pesosRv: Record<string, number>, mercado: Record<string, AtivoMercado>, p: ParametrosCompat): Correlacao | null {
  const sc = mercado[cand]?.serie
  if (!sc) return null
  const rc = retornos(sc)
  for (const janela of [p.correlacao_janela, p.correlacao_complementar]) {
    let soma = 0, pesoTot = 0, maxima = -2, comMaxima = '', obs = Infinity
    let ok = true
    for (const [t, w] of Object.entries(pesosRv)) {
      if (t === cand || w <= 0) continue
      const s = mercado[t]?.serie
      const c = s ? pearson(ultimos(rc, janela), ultimos(retornos(s), janela)) : null
      if (!c || c.n < p.correlacao_minimo_obs) { ok = false; break }
      soma += c.r * w; pesoTot += w; obs = Math.min(obs, c.n)
      if (c.r > maxima) { maxima = c.r; comMaxima = t }
    }
    if (ok && pesoTot > 0) {
      const media = soma / pesoTot
      const faixa = media >= p.correlacao_alta ? 'alta' : media >= p.correlacao_baixa ? 'moderada' : 'baixa'
      return { media: r2(media), maxima: r2(maxima), comMaxima, janela, observacoes: obs, faixa }
    }
  }
  return null
}

/** Volatilidade anualizada (%) da parcela de renda variável com os pesos dados, em datas coincidentes. */
export function volatilidadeRv(pesos: Record<string, number>, mercado: Record<string, AtivoMercado>, janela: number, minimoObs: number): number | null {
  const ts = Object.keys(pesos).filter((t) => pesos[t] > 0)
  if (!ts.length) return null
  const rs = ts.map((t) => { const s = mercado[t]?.serie; return s ? ultimos(retornos(s), janela) : null })
  if (rs.some((r) => !r)) return null
  const datas = [...rs[0]!.keys()].filter((d) => rs.every((r) => r!.has(d)))
  if (datas.length < minimoObs) return null
  const total = ts.reduce((s, t) => s + pesos[t], 0)
  const serie = datas.map((d) => ts.reduce((s, t, i) => s + (pesos[t] / total) * rs[i]!.get(d)!, 0))
  const m = serie.reduce((s, v) => s + v, 0) / serie.length
  const dp = Math.sqrt(serie.reduce((s, v) => s + (v - m) ** 2, 0) / (serie.length - 1))
  return r2(dp * Math.sqrt(252) * 100)
}

function pesosAgrupados(valores: Record<string, number>, chave: (t: string) => string | null): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [t, v] of Object.entries(valores)) { const k = chave(t); if (k) out[k] = (out[k] ?? 0) + v }
  return out
}

/** Avalia um candidato. A carteira não muda: tudo é simulação. */
export function avaliarCandidato(cand: ResultadoScore, e: EntradaCompat, base?: ReturnType<typeof avaliarCarteira>): ResultadoCompat {
  const p = e.params
  const { valores, aval } = base ?? avaliarCarteira(e)
  const m = e.mercado[cand.ticker]
  const sub = cand.subscores ?? {}
  const res: ResultadoCompat = {
    ticker: cand.ticker, classificacao: 'nao_avaliado', ambiente: 'nao_avaliado', motivos: [], ressalvas: [], bloqueios: [], tiposRessalva: [], destaques: [],
    inviavel: null, formacao: false, formacaoAgrava: false, cotacaoAtual: cotacaoAtual(m, e), bloqueioSoQuantidade: false, compra: null, impacto: null,
    correlacao: null, scores: { werner: cand.score, dividend: sub.dividend?.score ?? null, stability: sub.stability?.score ?? null, safety: sub.safety?.score ?? null },
    dataAvaliacao: cand.data_referencia ?? null,
  }
  if (cand.situacao === 'nao_calculado' || cand.score === null) { res.motivos.push('Werner Score não calculado: dados insuficientes.'); return res }
  if (cand.situacao === 'em_conferencia') { res.ambiente = 'conferencia'; res.motivos.push('Score em conferência (divergência entre fontes): aguardar regularização.'); return res }
  if (!m?.preco) { res.motivos.push('Sem cotação válida.'); return res }
  const ressalva = (tipo: TipoRessalva, msg: string) => { res.ressalvas.push(msg); if (!res.tiposRessalva.includes(tipo)) res.tiposRessalva.push(tipo) }
  if (!res.cotacaoAtual) res.motivos.push(`Cotação de ${m.dataPreco ? dataIso(m.dataPreco) : 'data desconhecida'} com mais de ${p.defasagem_max_pregoes} pregões: compra hipotética só ilustrativa.`)

  // ---- qualidade e impedimentos
  if (cand.impedimentos.length) res.bloqueios.push(`Impedimento grave: ${cand.impedimentos.join(' ')}`)
  const preliminar = cand.situacao !== 'definitivo' || (['dividend', 'stability', 'safety'] as const).some((k) => sub[k] && sub[k]!.situacao !== 'definitivo')
  res.ambiente = preliminar ? 'preliminar' : 'completa'
  if (preliminar) res.motivos.push('Score provisório: análise preliminar (sem classificação definitiva nem seleção automática de aporte).')
  const minimos: [string, number | null | undefined, number][] = [
    ['Werner Score', cand.score, p.minimo_werner], ['Safety Score', sub.safety?.score, p.minimo_safety],
    ['Stability Score', sub.stability?.score, p.minimo_stability], ['Dividend Score', sub.dividend?.score, p.minimo_dividend],
  ]
  for (const [nome, v, min] of minimos) {
    if (v === null || v === undefined) res.motivos.push(`${nome} sem pontuação.`)
    else if (v < min) res.bloqueios.push(`${nome} ${v.toLocaleString('pt-BR')} abaixo do mínimo de qualidade (${min}).`)
  }
  if (sub.stability && !sub.stability.elegivel_ranking && sub.stability.situacao === 'definitivo') ressalva('liquidez', 'Stability Score fora do ranking (liquidez ou frequência de negociação insuficientes).')

  // ---- compra hipotética (lote de 1 unidade no fracionário, taxa B3, sobra)
  const taxaPct = e.taxaB3 ?? p.taxa_b3_pct / 100
  const preco = m.preco
  let qtd = Math.floor(e.aporte / (preco * (1 + taxaPct)))
  if (e.origem === 'carteira') {
    const disp = e.saldoRendaFixa ?? 0
    qtd = Math.min(qtd, Math.floor(disp / (preco * (1 + taxaPct))))
    if (qtd === 0) res.inviavel = 'Saldo de renda fixa informado insuficiente para usar recursos já existentes (inviabilidade operacional, não risco do ativo).'
  }
  const valor = r2(qtd * preco), taxa = r2(valor * taxaPct)
  res.compra = { quantidade: qtd, preco, valor, taxa, sobra: r2((e.origem === 'novo' ? e.aporte : Math.min(e.aporte, e.saldoRendaFixa ?? 0)) - valor - taxa) }
  if (qtd === 0) res.inviavel ??= 'O aporte não compra uma unidade a esta cotação: inviabilidade operacional, não risco do ativo (o valor pode ficar acumulado em renda fixa).'
  if (e.origem === 'carteira') res.motivos.push('Recursos da renda fixa: confira disponibilidade para resgate, liquidez, IR sobre o rendimento e eventuais custos antes de usar.')

  // ---- impacto (antes × depois)
  const depoisValores = { ...valores, [cand.ticker]: (valores[cand.ticker] ?? 0) + valor }
  const rvDe = (vs: Record<string, number>) => Object.fromEntries(Object.entries(vs).filter(([t]) => ehRv(classeDe(e.mercado[t] ?? { tipo: e.posicoes.find((x) => x.ticker === t)?.tipo ?? 'acao' }))))
  const rvA = rvDe(valores), rvD = rvDe(depoisValores)
  const baseA = Object.values(rvA).reduce((s, v) => s + v, 0), baseD = Object.values(rvD).reduce((s, v) => s + v, 0)
  const pct = (v: number, b: number) => (b > 0 ? r2((v / b) * 100) : 0)
  const emissor = (t: string) => emissorDe(t, e.mercado[t])
  const setor = (t: string) => e.mercado[t]?.setor ?? null
  const grupo = (t: string) => e.mercado[t]?.grupo ?? null
  const pesos = (rv: Record<string, number>, b: number): Pesos => ({
    ativo: pct(rv[cand.ticker] ?? 0, b),
    emissor: pct(pesosAgrupados(rv, emissor)[emissor(cand.ticker)] ?? 0, b),
    setor: setor(cand.ticker) ? pct(pesosAgrupados(rv, setor)[setor(cand.ticker)!] ?? 0, b) : null,
    grupo: grupo(cand.ticker) ? pct(pesosAgrupados(rv, grupo)[grupo(cand.ticker)!] ?? 0, b) : null,
  })
  const classes = (vs: Record<string, number>, rf: number | null) => {
    if (rf === null) return null
    const por: Record<Classe, number> = { acao: 0, fii: 0, etf: 0, bdr: 0, rf }
    for (const [t, v] of Object.entries(vs)) por[classeDe(e.mercado[t] ?? { tipo: e.posicoes.find((x) => x.ticker === t)?.tipo ?? 'acao' })] += v
    const tot = Object.values(por).reduce((s, v) => s + v, 0)
    return Object.fromEntries(Object.entries(por).map(([k, v]) => [k, pct(v, tot)])) as Record<Classe, number>
  }
  const rfDepois = e.saldoRendaFixa === null ? null : e.origem === 'novo' ? e.saldoRendaFixa + (res.compra.sobra > 0 ? res.compra.sobra : 0) : e.saldoRendaFixa - valor - taxa
  const cA = classes(valores, e.saldoRendaFixa), cD = classes(depoisValores, rfDepois)
  const dist = (c: Record<Classe, number> | null) => (c ? r2((Object.keys(c) as Classe[]).reduce((s, k) => s + Math.abs(c[k] - (e.metas[k] ?? 0)), 0) / 2) : null)
  const hhi = (rv: Record<string, number>, b: number) => r2(Object.values(pesosAgrupados(rv, emissor)).reduce((s, v) => s + (b ? (v / b) ** 2 : 0), 0) * 10000)
  res.impacto = {
    antes: pesos(rvA, baseA), depois: pesos(rvD, baseD), classeAntes: cA, classeDepois: cD, distanciaAntes: dist(cA), distanciaDepois: dist(cD),
    hhiAntes: hhi(rvA, baseA), hhiDepois: hhi(rvD, baseD),
    volRvAntes: aval.vazia ? null : volatilidadeRv(rvA, e.mercado, p.correlacao_janela, p.correlacao_minimo_obs),
    volRvDepois: volatilidadeRv(rvD, e.mercado, p.correlacao_janela, p.correlacao_minimo_obs),
    baseRvAntes: r2(baseA), baseRvDepois: r2(baseD),
  }
  const im = res.impacto

  // ---- limites de concentração (sobre a renda variável)
  let bloqueiosQtd = 0, bloqueiosAntes = 0
  if (qtd > 0) {
    const emFormacao = baseD < p.base_minima_concentracao
    bloqueiosAntes = res.bloqueios.length
    const checar = (nome: string, a: number | null, d: number | null, lim: number) => {
      if (a === null || d === null || d <= a) return
      if (d > lim) {
        const agrava = a > lim && baseA > 0
        const msg = agrava ? `${nome} já acima do limite (${a}% > ${lim}%) e o aporte aumenta a exposição para ${d}%.` : `${nome} passaria a ${d}% da renda variável (limite ${lim}%).`
        if (emFormacao) {
          ressalva('formacao', `${msg} ${ROTULO_FORMACAO} (renda variável abaixo de R$ ${p.base_minima_concentracao.toLocaleString('pt-BR')} depois do aporte).`)
          res.formacao = true; if (agrava) res.formacaoAgrava = true
        } else { res.bloqueios.push(msg); if (!agrava) bloqueiosQtd++ }
      }
    }
    checar('Ativo', im.antes.ativo, im.depois.ativo, p.limite_ativo_pct)
    checar('Emissor (ON, PN e units somados)', im.antes.emissor, im.depois.emissor, p.limite_emissor_pct)
    checar('Setor', im.antes.setor, im.depois.setor, p.limite_setor_pct)
    checar('Grupo econômico', im.antes.grupo, im.depois.grupo, p.limite_grupo_pct)
    // cobertura: sem setor/grupo/CNPJ não presumimos emissores independentes (revisão da v0.13.0)
    const temOutros = Object.keys(rvA).some((t) => t !== cand.ticker)
    // D-071 (revisão da v0.14.0): falta de dado é limitação de conhecimento, tratada à parte da exceção de formação
    const cobertura = (tipo: TipoRessalva, msg: string) => (temOutros ? ressalva(tipo, `Cobertura insuficiente: ${msg}`) : res.motivos.push(`${msg[0].toUpperCase()}${msg.slice(1)}`))
    if (im.depois.setor === null) cobertura('sem_setor', 'setor não informado; limite setorial não avaliado.')
    if (im.depois.grupo === null) cobertura('sem_grupo', 'grupo econômico não identificado; não presumimos que os emissores sejam independentes.')
    if (!m.cnpj) ressalva('sem_cnpj', 'Cobertura insuficiente: emissor sem CNPJ; a exposição por emissor não pode ser conferida.')
    if (temOutros) {
      const semGrupo = Object.keys(rvA).filter((t) => t !== cand.ticker && !e.mercado[t]?.grupo)
      if (im.depois.grupo !== null && semGrupo.length) ressalva('sem_grupo', `Cobertura insuficiente: grupo econômico não identificado para ${semGrupo.join(', ')}; não presumimos independência.`)
    }

    // ---- alocação estratégica (classe sobre o patrimônio sem a reserva)
    const k = classeDe(m)
    if (cA && cD) {
      const meta = e.metas[k] ?? 0
      if (cD[k] > cA[k] && cA[k] > meta + e.toleranciaClasse) res.bloqueios.push(`${k === 'acao' ? 'Ações' : k.toUpperCase()} já acima da meta (${cA[k]}% > ${meta}% + ${e.toleranciaClasse} pontos): o aporte agrava a exposição.`)
      // dentro da faixa de tolerância da meta não há ressalva (D-084: o acumulado da classe pode passar levemente da meta)
      else if (cD[k] > meta + e.toleranciaClasse && cD[k] > cA[k]) ressalva('alocacao', `A classe passaria de ${cA[k]}% para ${cD[k]}%, acima da meta de ${meta}% + ${e.toleranciaClasse} pontos de tolerância.`)
      if (im.distanciaAntes !== null && im.distanciaDepois !== null && im.distanciaDepois > im.distanciaAntes) ressalva('alocacao', `Afasta a carteira da alocação-alvo (distância ${im.distanciaAntes} → ${im.distanciaDepois} pontos).`)
    }
    const lv = p.limite_aumento_vol_relativo_pct
    if (im.volRvAntes !== null && im.volRvDepois !== null && im.volRvAntes > 0 && im.volRvDepois > im.volRvAntes * (1 + lv / 100)) {
      const rel = r2((im.volRvDepois / im.volRvAntes - 1) * 100)
      ressalva('volatilidade', `Volatilidade da renda variável sobe de ${im.volRvAntes}% para ${im.volRvDepois}% ao ano: aumento relativo de ${rel.toLocaleString('pt-BR')}% (limite ${lv}% relativo, não pontos percentuais).`)
    }
  }

  // ---- correlação (ressalva, nunca exclusão)
  if (!aval.vazia) {
    res.correlacao = correlacaoComCarteira(cand.ticker, rvA, e.mercado, p)
    if (!res.correlacao) res.motivos.push(`Correlação não calculada (menos de ${p.correlacao_minimo_obs} pregões coincidentes ou série ausente).`)
    else if (res.correlacao.faixa === 'alta') ressalva('correlacao', `Correlação alta com a carteira (${res.correlacao.media}; maior com ${res.correlacao.comMaxima}: ${res.correlacao.maxima}). Correlação passada não garante o futuro.`)
    else if (res.correlacao.media < 0) res.destaques.push(`Correlação negativa com a carteira (${res.correlacao.media}): potencial diversificação. Correlação passada não garante o futuro.`)
  } else res.motivos.push('Carteira de renda variável vazia: avaliadas só a qualidade e a alocação inicial (sem correlação).')

  // ---- proteções
  if (e.reservaMeta !== null && (e.reservaSaldo ?? 0) < e.reservaMeta) ressalva('reserva', 'Restrição: reserva de emergência abaixo da meta. A simulação continua disponível, mas o Aporte Inteligente não seleciona renda variável até completar a reserva.')
  if (aval.provisoria) res.motivos.push('Avaliação da carteira desatualizada ou incompleta: análise provisória.')

  res.bloqueioSoQuantidade = bloqueiosQtd > 0 && bloqueiosAntes === 0 && res.bloqueios.length === bloqueiosQtd
  res.classificacao = res.bloqueios.length ? 'incompativel' : res.ressalvas.length ? 'ressalvas' : 'compativel'
  return res
}

export type AbaCompat = 'compativeis' | 'ressalvas' | 'incompativeis' | 'monitoramento'
export const ABAS_COMPAT: { id: AbaCompat; titulo: string }[] = [
  { id: 'compativeis', titulo: 'Compatíveis' }, { id: 'ressalvas', titulo: 'Com ressalvas' },
  { id: 'incompativeis', titulo: 'Incompatíveis' }, { id: 'monitoramento', titulo: 'Em monitoramento' },
]
/** Análise completa só para Score definitivo; provisórios, em conferência e não avaliados ficam em monitoramento. */
export function filtrarAbaCompat(rs: ResultadoCompat[], aba: AbaCompat): ResultadoCompat[] {
  const completa = (r: ResultadoCompat) => r.ambiente === 'completa'
  const ordem = (a: ResultadoCompat, b: ResultadoCompat) => (b.scores.werner ?? -1) - (a.scores.werner ?? -1) || a.ticker.localeCompare(b.ticker)
  switch (aba) {
    case 'compativeis': return rs.filter((r) => completa(r) && r.classificacao === 'compativel').sort(ordem)
    case 'ressalvas': return rs.filter((r) => completa(r) && r.classificacao === 'ressalvas').sort(ordem)
    case 'incompativeis': return rs.filter((r) => r.classificacao === 'incompativel' && (completa(r) || r.bloqueios.some((b) => b.startsWith('Impedimento')))).sort(ordem)
    default: return rs.filter((r) => !completa(r) && !(r.classificacao === 'incompativel' && r.bloqueios.some((b) => b.startsWith('Impedimento')))).sort(ordem)
  }
}
