/**
 * Werner Invest — Central de proventos (v0.3.0).
 * Implementação: Claude · Especificação: ChatGPT. Funções puras, decimal com big.js.
 *
 * Regras:
 *  - Valor bruto = quantidade elegível × valor unitário (centavo, meio para cima).
 *  - Valor líquido = bruto − IRRF − outras deduções.
 *  - IRRF efetivamente retido prevalece; sem ele, estima pela alíquota vigente cadastrada.
 *    Sem alíquota cadastrada, o IRRF fica em branco: nada de isenção presumida.
 *  - Estimado, anunciado e recebido nunca se misturam nos totais.
 *  - Amortização e restituição de capital não contam como renda passiva.
 *  - Quantidade elegível = posição no fim do dia da data-com (pode ser corrigida à mão).
 */
import Big from 'big.js'
import { brl } from './formato'
import { calcularCarteira, normInstituicao, type Movimentos, type Operacao, type TipoAtivo } from './carteira'

export type TipoProvento = 'dividendo' | 'jcp' | 'rendimento_fii' | 'rendimento_etf' | 'rendimento_bdr'
  | 'amortizacao' | 'restituicao_capital' | 'outros'
export type StatusProvento = 'estimado' | 'anunciado' | 'parcialmente_recebido' | 'recebido' | 'cancelado'
type Num = string | number

export const ROTULO_PROVENTO: Record<TipoProvento, string> = {
  dividendo: 'Dividendo', jcp: 'JCP', rendimento_fii: 'Rendimento FII', rendimento_etf: 'Rendimento ETF',
  rendimento_bdr: 'Rendimento BDR', amortizacao: 'Amortização', restituicao_capital: 'Restituição de capital', outros: 'Outros',
}
export const ROTULO_STATUS: Record<StatusProvento, string> = {
  estimado: 'Estimado', anunciado: 'Anunciado', parcialmente_recebido: 'Parcialmente recebido', recebido: 'Recebido', cancelado: 'Cancelado',
}
export const NAO_E_RENDA: TipoProvento[] = ['amortizacao', 'restituicao_capital']

/** Mesmo formato da tabela public.proventos. */
export type Provento = {
  id: string
  carteira_id: string
  instituicao: string
  ticker: string
  tipo_ativo: TipoAtivo
  tipo_provento: TipoProvento
  status: StatusProvento
  data_anuncio: string | null
  data_com: string | null
  data_ex: string | null
  data_pagamento_prevista: string | null
  data_recebimento: string | null
  quantidade_base: Num
  valor_unitario: Num
  valor_bruto: Num
  aliquota_ir: Num | null
  valor_irrf: Num
  outras_deducoes: Num
  valor_liquido?: Num
  origem: 'manual' | 'importacao' | 'estimativa_sistema'
  fonte: string | null
  identificador_externo: string | null
  observacoes: string | null
  criado_em?: string
  // BDR (v0.4.0)
  imposto_exterior?: Num
  taxas_depositaria?: Num
  moeda_original?: string | null
  valor_bruto_moeda?: Num | null
  taxa_cambio?: Num | null
  // rastreio de importação (v0.4.0)
  importacao_id?: string | null
  fingerprint?: string | null
  // Lei 15.270/2025 (v0.4.1)
  cnpj_pagador?: string | null
  excecao_lucros_ate_2025?: boolean | null
}

/** Mesmo formato da tabela public.recebimentos_proventos (um crédito efetivo). */
export type Recebimento = {
  id: string
  provento_id: string
  data_recebimento: string
  valor_bruto: Num
  valor_irrf: Num
  outras_deducoes: Num
  observacoes?: string | null
  importacao_id?: string | null
  identificador_externo?: string | null
  fingerprint?: string | null
}

export type AliquotaIR = {
  tipo_provento: string
  tipo_ativo: TipoAtivo | null
  vigencia_inicio: string
  vigencia_fim: string | null
  aliquota: Num
  limite_mensal_por_fonte: Num | null
  incidencia_limite?: 'total_quando_excede' | 'excedente' | null
  fundamento: string
  condicoes?: string | null
  fonte_oficial?: string | null
  validado_em?: string | null
  /** D-018: só regras autorizadas são aplicadas automaticamente; as demais aparecem como "Tributação a confirmar". */
  aplicacao_automatica?: boolean
}

const zero = () => new Big(0)
const r2 = (b: Big) => b.round(2, Big.roundHalfUp)

export const contaComoRenda = (t: TipoProvento) => !NAO_E_RENDA.includes(t)

/** Posição no fim do dia da data-com (consolidada ou de uma instituição). */
export function quantidadeNaDataCom(ops: Operacao[], ticker: string, dataCom: string, instituicao?: string, m: Movimentos = {}): Big {
  const ate = ops.filter((o) => o.ticker === ticker && o.data <= dataCom)
  const mov: Movimentos = {
    eventos: (m.eventos ?? []).filter((e) => e.ticker === ticker && e.data_com <= dataCom),
    transferencias: (m.transferencias ?? []).filter((t) => t.ticker === ticker && t.data <= dataCom),
  }
  const p = calcularCarteira(ate, mov).posicoes.find((x) => x.ticker === ticker)
  if (!p) return zero()
  return instituicao ? p.porInstituicao[normInstituicao(instituicao)] ?? zero() : p.quantidade
}

export function valorBrutoProvento(quantidade: Num, unitario: Num): Big {
  return r2(new Big(quantidade).times(unitario))
}

/** Todas as regras vigentes na data para o tipo de provento e de ativo. */
export function regrasVigentes(regras: AliquotaIR[], tipo: TipoProvento, tipoAtivo: TipoAtivo, data: string): AliquotaIR[] {
  return regras
    .filter((r) => r.tipo_provento === tipo && (r.tipo_ativo === null || r.tipo_ativo === tipoAtivo)
      && r.vigencia_inicio <= data && (r.vigencia_fim === null || r.vigencia_fim >= data))
    .sort((a, b) => (a.tipo_ativo ? -1 : 1) - (b.tipo_ativo ? -1 : 1) || b.vigencia_inicio.localeCompare(a.vigencia_inicio))
}

/**
 * Regra aplicável automaticamente (D-018): exatamente uma regra vigente autorizada.
 * Null quando não há regra, quando há só regras condicionais ou quando há ambiguidade → "Tributação a confirmar".
 */
export function aliquotaVigente(regras: AliquotaIR[], tipo: TipoProvento, tipoAtivo: TipoAtivo, data: string): AliquotaIR | null {
  const v = regrasVigentes(regras, tipo, tipoAtivo, data)
  const auto = v.filter((r) => r.aplicacao_automatica !== false)
  return auto.length === 1 && auto.length === v.length ? auto[0] : null
}

/** Situação tributária para exibir: aplicada automaticamente, a confirmar (com condições) ou sem regra. */
export function situacaoTributaria(regras: AliquotaIR[], tipo: TipoProvento, tipoAtivo: TipoAtivo, data: string) {
  const v = regrasVigentes(regras, tipo, tipoAtivo, data)
  const auto = aliquotaVigente(regras, tipo, tipoAtivo, data)
  if (auto) return { tipo: 'automatica' as const, regra: auto, candidatas: v }
  if (v.length) return { tipo: 'a_confirmar' as const, regra: null, candidatas: v }
  return { tipo: 'sem_regra' as const, regra: null, candidatas: [] }
}

/** CNPJ numérico ou alfanumérico (IN RFB 2.229/2024): 12 caracteres [0-9A-Z] + 2 dígitos verificadores. */
export function normCnpj(v: string): string {
  return v.toUpperCase().replace(/[^0-9A-Z]/g, '')
}
export function cnpjValido(v: string | null | undefined): boolean {
  const c = normCnpj(v ?? '')
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false
  const val = (ch: string) => ch.charCodeAt(0) - 48
  const dv = (base: string, pesos: number[]) => {
    const s = [...base].reduce((t, ch, i) => t + val(ch) * pesos[i], 0) % 11
    return s < 2 ? 0 : 11 - s
  }
  const d1 = dv(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = dv(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return c.endsWith(`${d1}${d2}`)
}

/** Só sugestão visual (D-026 não aprovada como regra): códigos com a mesma raiz costumam ser da mesma empresa. */
export const raizEmpresa = (ticker: string) => ticker.slice(0, 4)

/** Data de pagamento usada no mês do limite: crédito efetivo, senão pagamento previsto. */
export const dataPagamento = (p: Pick<Provento, 'data_recebimento' | 'data_pagamento_prevista'>) =>
  p.data_recebimento ?? p.data_pagamento_prevista ?? null

export type DividendoAvaliado = {
  id?: string
  valor_bruto: Num
  data_pagamento: string
  cnpj_pagador?: string | null
  excecao_lucros_ate_2025?: boolean | null
}

export type EstimativaIR = {
  situacao: 'automatica' | 'a_confirmar' | 'sem_regra'
  irrf: Big | null
  motivo: string
  /** Total do mês sujeito à regra pela mesma pagadora (quando identificada). */
  totalMes?: Big
}

/**
 * Dividendos — Lei 9.250/1995, art. 6º-A (Lei 15.270/2025), revisão ChatGPT v0.4.0:
 *  - acima de R$ 50 mil no mês, mesma PJ → mesma PF: 10% sobre o TOTAL do mês (não só o excedente);
 *  - vários pagamentos no mês: recalcula sobre o acumulado e desconta o IRRF dos pagamentos anteriores;
 *  - exceções do §3º (lucros até 2025) ficam fora; não informado + acima do limite → a confirmar;
 *  - pagadora identificada só por CNPJ validado. Sem CNPJ, só é seguro afirmar zero quando TODOS os
 *    dividendos do titular no mês, somadas todas as empresas, não passam do limite.
 */
export function estimarIRDividendo(atual: DividendoAvaliado, regra: AliquotaIR | null, proventosDoTitular: Provento[]): EstimativaIR {
  if (!regra) return { situacao: 'sem_regra', irrf: null, motivo: 'Sem regra automática vigente.' }
  const aliq = new Big(regra.aliquota).div(100)
  if (regra.limite_mensal_por_fonte === null) return { situacao: 'automatica', irrf: r2(new Big(atual.valor_bruto).times(aliq)), motivo: regra.fundamento }
  const lim = new Big(regra.limite_mensal_por_fonte)
  if (atual.excecao_lucros_ate_2025 === true) return { situacao: 'automatica', irrf: zero(), motivo: 'Lucros de resultados até 2025 (art. 6º-A, §3º): fora da retenção.' }
  const mes = atual.data_pagamento.slice(0, 7)
  const doMes = proventosDoTitular.filter((p) => p.id !== atual.id && p.status !== 'cancelado' && p.tipo_provento === 'dividendo'
    && (dataPagamento(p) ?? '').startsWith(mes))
  const sujeito = (p: { excecao_lucros_ate_2025?: boolean | null }) => p.excecao_lucros_ate_2025 !== true
  const soma = (l: { valor_bruto: Num }[]) => l.reduce((t, p) => t.plus(p.valor_bruto), zero())

  const totalGeral = soma(doMes.filter(sujeito)).plus(atual.valor_bruto)
  if (totalGeral.lte(lim)) {
    return { situacao: 'automatica', irrf: zero(), totalMes: totalGeral, motivo: `Todos os dividendos do mês, de todas as empresas, somam ${brl(totalGeral)}: não passam do limite.` }
  }
  const cnpj = atual.cnpj_pagador ? normCnpj(atual.cnpj_pagador) : ''
  if (!cnpjValido(cnpj)) {
    return { situacao: 'a_confirmar', irrf: null, motivo: `Os dividendos do mês somam ${brl(totalGeral)}, acima de R$ 50 mil. Informe o CNPJ da pagadora para saber quanto vem da mesma empresa.` }
  }
  const mesma = doMes.filter((p) => p.cnpj_pagador && normCnpj(p.cnpj_pagador) === cnpj)
  const totalMesma = soma(mesma.filter(sujeito)).plus(atual.valor_bruto)
  if (totalMesma.lte(lim)) {
    return { situacao: 'automatica', irrf: zero(), totalMes: totalMesma, motivo: `Pagadora soma ${brl(totalMesma)} no mês: não passa do limite.` }
  }
  if ([atual, ...mesma].some((p) => p.excecao_lucros_ate_2025 === null || p.excecao_lucros_ate_2025 === undefined)) {
    return { situacao: 'a_confirmar', irrf: null, totalMes: totalMesma, motivo: 'Pagadora passa do limite no mês: informe, em cada pagamento, se são lucros de resultados até 2025 (§3º).' }
  }
  // Recalcula sobre o acumulado até este pagamento (§2º) e desconta o IRRF dos anteriores
  const anteriores = mesma.filter((p) => sujeito(p) && (dataPagamento(p)! < atual.data_pagamento
    || (dataPagamento(p) === atual.data_pagamento && (p.id ?? '') < (atual.id ?? '\uffff'))))
  const acumulado = soma(anteriores).plus(atual.valor_bruto)
  const devidoAte = acumulado.gt(lim) ? r2(acumulado.times(aliq)) : zero()
  const retidoAntes = anteriores.reduce((t, p) => t.plus(p.valor_irrf || 0), zero())
  const irrf = devidoAte.minus(retidoAntes)
  return {
    situacao: 'automatica', irrf: irrf.gt(0) ? irrf : zero(), totalMes: totalMesma,
    motivo: `10% sobre o total do mês da pagadora (acumulado ${brl(acumulado)}), descontado o IRRF já retido no mês (${brl(retidoAntes)}).`,
  }
}

/** IRRF estimado para regras sem limite mensal (ex.: JCP). Dividendos com limite: use estimarIRDividendo. */
export function estimarIRRF(bruto: Num, regra: AliquotaIR | null): Big | null {
  if (!regra || regra.limite_mensal_por_fonte !== null) return null
  return r2(new Big(bruto).times(new Big(regra.aliquota).div(100)))
}

export function valorLiquido(p: Pick<Provento, 'valor_bruto' | 'valor_irrf' | 'outras_deducoes' | 'imposto_exterior' | 'taxas_depositaria'>): Big {
  return new Big(p.valor_bruto).minus(p.valor_irrf || 0).minus(p.outras_deducoes || 0)
    .minus(p.imposto_exterior || 0).minus(p.taxas_depositaria || 0)
}

/** D-021: diferença entre a quantidade informada e a posição na data-com (null se não houver data-com). */
export function divergenciaQuantidade(p: Provento, ops: Operacao[], m: Movimentos = {}): Big | null {
  if (!p.data_com) return null
  const pos = quantidadeNaDataCom(ops, p.ticker, p.data_com, p.instituicao, m)
  const dif = new Big(p.quantidade_base).minus(pos)
  return dif.eq(0) ? null : dif
}

const mesDe = (d: string) => d.slice(0, 7)
function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

export type Totais = { bruto: Big; irrf: Big; deducoes: Big; liquido: Big }
const novoTotal = (): Totais => ({ bruto: zero(), irrf: zero(), deducoes: zero(), liquido: zero() })
function somar(t: Totais, bruto: Num, irrf: Num, ded: Num) {
  t.bruto = t.bruto.plus(bruto); t.irrf = t.irrf.plus(irrf || 0); t.deducoes = t.deducoes.plus(ded || 0)
  t.liquido = t.bruto.minus(t.irrf).minus(t.deducoes)
}

/**
 * Resumo da central. Recebido vem só dos créditos efetivos (recebimentos);
 * anunciado e estimado vêm dos proventos ainda não pagos; nunca se misturam.
 */
export function resumirProventos(proventos: Provento[], recebimentos: Recebimento[], hoje: string) {
  const porId = new Map(proventos.map((p) => [p.id, p]))
  const mesAtual = mesDe(hoje)
  const anoAtual = hoje.slice(0, 4)

  const porMes = new Map<string, Totais>() // só renda passiva
  const porAno = new Map<string, Totais>()
  const porInstituicao = new Map<string, Totais>()
  const capitalDevolvido = novoTotal() // amortização + restituição
  const recebidoAno = novoTotal()

  for (const r of recebimentos) {
    const p = porId.get(r.provento_id)
    if (!p) continue
    if (!contaComoRenda(p.tipo_provento)) { somar(capitalDevolvido, r.valor_bruto, r.valor_irrf, r.outras_deducoes); continue }
    const m = mesDe(r.data_recebimento)
    for (const [mapa, k] of [[porMes, m], [porAno, m.slice(0, 4)], [porInstituicao, p.instituicao]] as const) {
      if (!mapa.has(k)) mapa.set(k, novoTotal())
      somar(mapa.get(k)!, r.valor_bruto, r.valor_irrf, r.outras_deducoes)
    }
    if (m.startsWith(anoAtual)) somar(recebidoAno, r.valor_bruto, r.valor_irrf, r.outras_deducoes)
  }

  // D-020: média móvel (12 meses terminando no mês atual, inclusive) e média dos 12 meses completos
  // (os 12 meses anteriores ao atual). Bruto e líquido separados.
  const ultimos12 = Array.from({ length: 12 }, (_, i) => somarMes(mesAtual, i - 11))
  const completos12 = Array.from({ length: 12 }, (_, i) => somarMes(mesAtual, i - 12))
  const media = (meses: string[], campo: 'bruto' | 'liquido') =>
    r2(meses.reduce((s, m) => s.plus(porMes.get(m)?.[campo] ?? 0), zero()).div(12))
  const media12 = media(ultimos12, 'liquido')
  const medias = {
    movelLiquido: media12, movelBruto: media(ultimos12, 'bruto'),
    completosLiquido: media(completos12, 'liquido'), completosBruto: media(completos12, 'bruto'),
  }

  // Pendentes: anunciados (e o saldo dos parciais) separados dos estimados
  const recebidoPorProvento = new Map<string, Big>()
  for (const r of recebimentos) recebidoPorProvento.set(r.provento_id, (recebidoPorProvento.get(r.provento_id) ?? zero()).plus(r.valor_bruto))
  type Pendente = { provento: Provento; data: string | null; brutoPendente: Big; liquidoEstimado: Big }
  const aReceber: Pendente[] = []
  const estimados: Pendente[] = []
  for (const p of proventos) {
    if (!['anunciado', 'parcialmente_recebido', 'estimado'].includes(p.status)) continue
    const pend = new Big(p.valor_bruto).minus(recebidoPorProvento.get(p.id) ?? 0)
    if (pend.lte(0)) continue
    const proporcao = new Big(p.valor_bruto).gt(0) ? pend.div(p.valor_bruto) : zero()
    const item = { provento: p, data: p.data_pagamento_prevista, brutoPendente: pend, liquidoEstimado: r2(valorLiquido(p).times(proporcao)) }
    ;(p.status === 'estimado' ? estimados : aReceber).push(item)
  }
  const porData = (a: Pendente, b: Pendente) => (a.data ?? '9999').localeCompare(b.data ?? '9999')
  aReceber.sort(porData); estimados.sort(porData)
  const total = (l: Pendente[]) => l.reduce((s, x) => s.plus(x.liquidoEstimado), zero())

  // Evolução: últimos 12 meses com acumulado
  let acumulado = zero()
  const evolucao = ultimos12.map((m) => {
    const liq = porMes.get(m)?.liquido ?? zero()
    acumulado = acumulado.plus(liq)
    return { mes: m, liquido: liq, acumulado }
  })

  return {
    recebidoAno, media12, medias, porMes, porAno, porInstituicao, capitalDevolvido, evolucao,
    aReceber, totalAReceber: total(aReceber), estimados, totalEstimado: total(estimados),
  }
}

/** Agenda (calendário) agrupada por mês: data de pagamento prevista ou de recebimento. */
export function agendaPorMes(proventos: Provento[]) {
  const mapa = new Map<string, Provento[]>()
  for (const p of proventos) {
    if (p.status === 'cancelado') continue
    const d = (p.status === 'recebido' ? p.data_recebimento : p.data_pagamento_prevista ?? p.data_recebimento) ?? p.data_com
    if (!d) continue
    const m = mesDe(d)
    if (!mapa.has(m)) mapa.set(m, [])
    mapa.get(m)!.push(p)
  }
  return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b))
}

/** Sugestão do tipo de provento pelo tipo de ativo. */
export function tipoProventoPadrao(tipoAtivo: TipoAtivo): TipoProvento {
  return tipoAtivo === 'fii' ? 'rendimento_fii' : tipoAtivo === 'etf' ? 'rendimento_etf' : tipoAtivo === 'bdr' ? 'rendimento_bdr' : 'dividendo'
}
