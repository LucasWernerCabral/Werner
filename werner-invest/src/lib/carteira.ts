/**
 * Werner Invest — motor da carteira (Fase 05), em TypeScript.
 * Porte do engine.js v0.2 (thread "carteira manual") para o app React/Supabase.
 * Funções puras, sem rede. Aritmética decimal com big.js (sem erro de ponto flutuante).
 *
 * Regras (alinhadas com a revisão do ChatGPT de 16/12/2026):
 *  - Compra soma qtd × preço + taxa B3 + corretagem + outras ao custo; PM = custo / qtd.
 *  - Venda baixa PM × qtd do custo; o PM da posição restante não muda.
 *  - PM único por ativo, consolidando todas as instituições.
 *  - Venda acima da posição consolidada é bloqueada (aqui e no banco, migração 0002).
 *  - Venda numa instituição acima do que consta nela só gera alerta (custódia pode ter sido transferida).
 *  - Ordem cronológica: data; no mesmo dia compra antes de venda; depois criação.
 *  - v0.5.0: linha do tempo unificada com eventos corporativos e transferências de custódia (mesma
 *    regra no banco, view linha_do_tempo_posicao). Desdobramento/grupamento preservam o custo total;
 *    bonificação soma o custo atribuído pela empresa; frações (arredondadas para baixo por instituição)
 *    só baixam custo quando o valor do leilão é informado. Transferência não mexe em PM nem resultado.
 */
import Big from 'big.js'
import { TAXA_B3_ESTIMADA } from './custos'

export type TipoAtivo = 'acao' | 'fii' | 'etf' | 'bdr'
export type TipoOperacao = 'compra' | 'venda'
export type OrigemTaxa = 'estimada' | 'nota_corretagem'
export type Num = string | number

/** Mesmo formato da tabela public.operacoes (valores NUMERIC chegam como string). */
export type Operacao = {
  id: string
  carteira_id: string
  instituicao: string
  ticker: string
  tipo_ativo: TipoAtivo
  tipo_operacao: TipoOperacao
  data: string // AAAA-MM-DD
  quantidade: Num
  preco_unitario: Num
  taxa_b3: Num
  corretagem: Num
  outras_taxas: Num
  origem_taxa_b3: OrigemTaxa
  observacoes?: string | null
  criado_em?: string
  origem?: 'manual' | 'importacao'
  importacao_id?: string | null
  identificador_externo?: string | null
  fingerprint?: string | null
}

export const ROTULO_ATIVO: Record<TipoAtivo, string> = { acao: 'Ação', fii: 'FII', etf: 'ETF', bdr: 'BDR' }

const ETFS = new Set(['BOVA11', 'IVVB11', 'SMAL11', 'BOVV11', 'DIVO11', 'HASH11', 'XBOX11', 'SPXI11', 'GOLD11', 'NASD11', 'BBSD11', 'ECOO11', 'FIND11', 'MATB11', 'PIBB11', 'BRAX11', 'IMAB11', 'IRFM11', 'B5P211', 'FIXA11', 'NDIV11', 'DIVD11', 'BOVX11', 'ACWI11', 'EURP11', 'WRLD11', 'TECK11', 'QBTC11', 'QETH11', 'ETHE11', 'BITH11', 'LFTS11', 'B5MB11', 'IB5M11'])
const UNITS = new Set(['TAEE11', 'KLBN11', 'SANB11', 'ALUP11', 'ENGI11', 'SAPR11', 'BPAC11', 'TIET11', 'AESB11', 'CPLE11', 'BRBI11', 'IGTI11', 'SULA11', 'ENEV11', 'BIDI11', 'INTR11', 'RNEW11', 'ITSA11', 'PPLA11', 'CXSE11', 'AURE11', 'STBP11'])

export const TICKER_VALIDO = /^[A-Z0-9]{4}[0-9]{1,2}$/

/** Maiúsculas, sem espaços, sem o "F" do mercado fracionário. */
export function normTicker(t: string): string {
  let s = String(t ?? '').trim().toUpperCase().split(/\s+-\s+|\s+/)[0]
  if (/^[A-Z0-9]{4}\d{1,2}F$/.test(s)) s = s.slice(0, -1)
  return s
}

/** Sugestão de classe pelo código. SUPOSIÇÃO: final 11 desconhecido = FII (usuário corrige). */
export function sugerirTipoAtivo(ticker: string): TipoAtivo {
  const t = normTicker(ticker)
  if (/3[2-59]$/.test(t)) return 'bdr'
  if (/11$/.test(t)) return ETFS.has(t) ? 'etf' : UNITS.has(t) ? 'acao' : 'fii'
  return 'acao'
}

export const INSTITUICOES_SUGERIDAS = ['Banco Inter', 'Clear', 'XP', 'Rico', 'BTG Pactual', 'NuInvest']

export function normInstituicao(v: string): string {
  const s = String(v ?? '').trim()
  const u = s.toUpperCase()
  if (/\bINTER\b/.test(u)) return 'Banco Inter'
  if (/\bCLEAR\b/.test(u)) return 'Clear'
  if (/\bXP\b/.test(u)) return 'XP'
  if (/\bRICO\b/.test(u)) return 'Rico'
  if (/\bBTG\b/.test(u)) return 'BTG Pactual'
  if (/NU ?INVEST|NUBANK/.test(u)) return 'NuInvest'
  return s
}

const r2 = (b: Big) => b.round(2, Big.roundHalfUp)

/** Valor bruto (qtd × preço), arredondado ao centavo como na nota de corretagem. */
export function valorBruto(qtd: Num, preco: Num): Big {
  return r2(new Big(qtd).times(preco))
}

/** Taxa B3 estimada (0,030%) sobre o valor da operação. */
export function estimarTaxaB3(qtd: Num, preco: Num, taxa = TAXA_B3_ESTIMADA): Big {
  return r2(valorBruto(qtd, preco).times(taxa))
}

export function custosDaOperacao(op: Pick<Operacao, 'taxa_b3' | 'corretagem' | 'outras_taxas'>): Big {
  return new Big(op.taxa_b3 || 0).plus(op.corretagem || 0).plus(op.outras_taxas || 0)
}

export function ordenar(ops: Operacao[]): Operacao[] {
  return [...ops].sort((a, b) =>
    a.data !== b.data ? (a.data < b.data ? -1 : 1)
      : a.tipo_operacao !== b.tipo_operacao ? (a.tipo_operacao === 'compra' ? -1 : 1)
      : (a.criado_em ?? '').localeCompare(b.criado_em ?? '') || a.id.localeCompare(b.id))
}

/** Evento corporativo (migração 0007). Aplicado no fim do dia da data-com, por instituição. */
export type TipoEvento = 'desdobramento' | 'grupamento' | 'bonificacao'
export type EventoCorporativo = {
  id: string
  carteira_id: string
  ticker: string
  tipo_evento: TipoEvento
  data_com: string
  data_ex?: string | null
  /** Data em que as novas ações (ou o novo código) aparecem na custódia (D-031 revisada). */
  data_efetivacao?: string | null
  /** Data do crédito do leilão das frações (dinheiro na conta). */
  data_credito_fracoes?: string | null
  /** Data da alienação das frações no leilão: define a competência fiscal (revisão v0.8.1). */
  data_alienacao_fracoes?: string | null
  /** Justificativa ou fonte documental da natureza fiscal informada (obrigatória fora de "a confirmar"). */
  justificativa_natureza_fracoes?: string | null
  /** Natureza fiscal do resultado das frações (D-032 revisada): nunca presumida. */
  natureza_fiscal_fracoes?: NaturezaFracoes | null
  /** Proporção "de → para": desdobramento 1→2, grupamento 10→1; bonificação 10→1 = 1 nova a cada 10. */
  proporcao_de: Num
  proporcao_para: Num
  /** Bonificação: custo por ação atribuído pela empresa (obrigatório; nunca presumido zero). */
  custo_atribuido_unitario?: Num | null
  /** Valor recebido no leilão das frações; vazio = frações ainda pendentes (custo fica na posição). */
  valor_fracoes?: Num | null
  observacoes?: string | null
  criado_em?: string
  origem?: 'manual' | 'importacao'
  importacao_id?: string | null
  identificador_externo?: string | null
}

export type NaturezaFracoes = 'a_confirmar' | 'tributavel_comum' | 'isenta_acoes' | 'alienacao_fii' | 'exclusiva_fonte' | 'outro'
/** Unit: código de ação terminado em 11 (ex.: TAEE11). Enquadramento fiscal das frações fica em conferência. */
export const pareceUnit = (ticker: string, tipo: TipoAtivo) => tipo === 'acao' && /11$/.test(ticker)
export const ROTULO_NATUREZA_FRACOES: Record<NaturezaFracoes, string> = {
  a_confirmar: 'A confirmar', tributavel_comum: 'Operação comum, sem isenção', isenta_acoes: 'Alienação elegível de ações (limite de R$ 20 mil)',
  alienacao_fii: 'Alienação de fração de FII', exclusiva_fonte: 'Tributação exclusiva na fonte', outro: 'Outro tratamento (conferência manual)',
}

/** Transferência de custódia entre instituições do mesmo titular (migração 0008). Não altera PM nem resultado. */
export type Transferencia = {
  id: string
  carteira_id: string
  ticker: string
  data: string
  quantidade: Num
  instituicao_origem: string
  instituicao_destino: string
  /** 'em_transito': saiu da origem e ainda não chegou ao destino (D-033 revisada). */
  status?: 'concluida' | 'em_transito' | null
  data_conclusao?: string | null
  observacoes?: string | null
  criado_em?: string
  origem?: 'manual' | 'importacao'
  importacao_id?: string | null
  identificador_externo?: string | null
}

export type Movimentos = { eventos?: EventoCorporativo[]; transferencias?: Transferencia[] }

export const ROTULO_EVENTO: Record<TipoEvento, string> = { desdobramento: 'Desdobramento', grupamento: 'Grupamento', bonificacao: 'Bonificação' }

export type Posicao = {
  ticker: string
  tipoAtivo: TipoAtivo
  quantidade: Big
  custoTotal: Big // custo de aquisição remanescente (inclui taxas)
  precoMedio: Big
  investidoBruto: Big // soma de qtd × preço das compras
  custosPagos: Big // taxas de compras e vendas
  resultadoRealizado: Big
  porInstituicao: Record<string, Big>
  /** Frações de eventos aguardando o leilão (sem valor informado). */
  fracoesPendentes: Big
}

export type Venda = {
  id: string; data: string; ticker: string; tipoAtivo: TipoAtivo; instituicao: string
  quantidade: Big; valor: Big; custos: Big; custoBaixado: Big; resultado: Big
  /** 'fracoes' = venda das frações de um evento corporativo no leilão. */
  natureza?: 'venda' | 'fracoes'
  /** Só frações: natureza fiscal informada e data-com do evento. */
  naturezaFiscal?: NaturezaFracoes
  dataCom?: string
  /** Só frações: false quando a competência veio da data do crédito ou da data-com por falta da data da alienação. */
  dataAlienacaoInformada?: boolean
}

/** Possível day trade: compra e venda do mesmo ativo, no mesmo dia e na mesma instituição. */
export type PossivelDayTrade = { data: string; ticker: string; instituicao: string; quantidade: Big }
export function possiveisDayTrades(ops: Operacao[]): PossivelDayTrade[] {
  const mapa = new Map<string, { c: Big; v: Big }>()
  for (const o of ops) {
    const k = `${o.data}|${normTicker(o.ticker)}|${normInstituicao(o.instituicao) || 'Não informada'}`
    const x = mapa.get(k) ?? { c: new Big(0), v: new Big(0) }
    if (o.tipo_operacao === 'compra') x.c = x.c.plus(o.quantidade); else x.v = x.v.plus(o.quantidade)
    mapa.set(k, x)
  }
  return [...mapa].filter(([, x]) => x.c.gt(0) && x.v.gt(0)).map(([k, x]) => {
    const [data, ticker, instituicao] = k.split('|')
    return { data, ticker, instituicao, quantidade: x.c.lt(x.v) ? x.c : x.v }
  }).sort((a, b) => a.data.localeCompare(b.data) || a.ticker.localeCompare(b.ticker))
}

/**
 * Ordem incerta (D-031 revisada): venda ou transferência do ativo depois da data-com e até a efetivação do evento
 * (novas ações ainda não visíveis na custódia). A ordem pode mudar o resultado e não é comprovável pelos dados:
 * pede conferência. Sem data de efetivação, usa a data-ex.
 */
export type OrdemIncerta = { eventoId: string; ticker: string; data: string; movimentoId: string; mensagem: string }
export function ordensIncertas(ops: Operacao[], m: Movimentos = {}): OrdemIncerta[] {
  const saida: OrdemIncerta[] = []
  for (const ev of m.eventos ?? []) {
    const fim = ev.data_efetivacao ?? ev.data_ex ?? ev.data_com
    if (fim <= ev.data_com) continue
    const t = normTicker(ev.ticker)
    const dentro = (d: string) => d > ev.data_com && d <= fim
    for (const o of ops) if (o.tipo_operacao === 'venda' && normTicker(o.ticker) === t && dentro(o.data))
      saida.push({ eventoId: ev.id, ticker: t, data: o.data, movimentoId: o.id,
        mensagem: `${t} ${fmtData(o.data)}: venda entre a data-com (${fmtData(ev.data_com)}) e a efetivação do ${ROTULO_EVENTO[ev.tipo_evento].toLowerCase()} (${fmtData(fim)}). Confira a quantidade e a ordem na nota de corretagem.` })
    for (const tr of m.transferencias ?? []) if (normTicker(tr.ticker) === t && dentro(tr.data))
      saida.push({ eventoId: ev.id, ticker: t, data: tr.data, movimentoId: tr.id,
        mensagem: `${t} ${fmtData(tr.data)}: transferência entre a data-com (${fmtData(ev.data_com)}) e a efetivação do ${ROTULO_EVENTO[ev.tipo_evento].toLowerCase()} (${fmtData(fim)}). Confira a quantidade transferida.` })
  }
  return saida
}

export type Alerta = {
  nivel: 'critico' | 'atencao'
  codigo: 'excesso' | 'instituicao' | 'day_trade' | 'transferencia' | 'fracoes' | 'transito' | 'ordem_incerta' | 'fracoes_natureza'
  operacaoId?: string
  mensagem: string
}

export const EM_TRANSITO = 'Em trânsito'
const fmtData = (d: string) => d.split('-').reverse().join('/')
const fmtQ = (b: Big) => b.toString().replace('.', ',')
const piso = (b: Big) => b.round(0, Big.roundDown)

/**
 * Linha do tempo unificada (mesma ordem do banco, view linha_do_tempo_posicao):
 * data; no mesmo dia 1) compras, 2) vendas, 3) transferências, 4) eventos (fim do dia da data-com);
 * depois data de criação e id.
 */
type Passo =
  | { k: 'op'; ordem: 1 | 2; data: string; criado: string; id: string; op: Operacao }
  | { k: 'tr'; ordem: 3; data: string; criado: string; id: string; tr: Transferencia }
  | { k: 'ev'; ordem: 4; data: string; criado: string; id: string; ev: EventoCorporativo }

export function linhaDoTempo(ops: Operacao[], m: Movimentos = {}): Passo[] {
  const passos: Passo[] = [
    ...ops.map((op): Passo => ({ k: 'op', ordem: op.tipo_operacao === 'compra' ? 1 : 2, data: op.data, criado: op.criado_em ?? '', id: op.id, op })),
    ...(m.transferencias ?? []).map((tr): Passo => ({ k: 'tr', ordem: 3, data: tr.data, criado: tr.criado_em ?? '', id: tr.id, tr })),
    ...(m.eventos ?? []).map((ev): Passo => ({ k: 'ev', ordem: 4, data: ev.data_com, criado: ev.criado_em ?? '', id: ev.id, ev })),
  ]
  return passos.sort((a, b) => (a.data !== b.data ? (a.data < b.data ? -1 : 1) : a.ordem - b.ordem || a.criado.localeCompare(b.criado) || a.id.localeCompare(b.id)))
}

/** Baixa quantidade por instituição: primeiro a informada, depois as demais em ordem alfabética (igual ao banco). */
function baixar(porInst: Record<string, Big>, inst: string, q: Big) {
  let resta = q
  for (const k of [inst, ...Object.keys(porInst).filter((k) => k !== inst).sort()]) {
    const disp = porInst[k] ?? new Big(0)
    const usa = disp.lt(resta) ? disp : resta
    if (usa.gt(0)) { porInst[k] = disp.minus(usa); resta = resta.minus(usa) }
    if ((porInst[k] ?? new Big(0)).lte(0)) delete porInst[k]
  }
}

function vendaFracoes(ev: EventoCorporativo, t: string, tipoAtivo: TipoAtivo, fracao: Big, valor: Big, custoFr: Big, resultado: Big): Venda {
  return { id: ev.id, data: ev.data_alienacao_fracoes ?? ev.data_credito_fracoes ?? ev.data_com, ticker: t, tipoAtivo, instituicao: '—', quantidade: fracao,
    valor, custos: new Big(0), custoBaixado: custoFr, resultado, natureza: 'fracoes',
    naturezaFiscal: ev.natureza_fiscal_fracoes ?? 'a_confirmar', dataCom: ev.data_com, dataAlienacaoInformada: !!ev.data_alienacao_fracoes }
}

/** Processa a linha do tempo e devolve posições, vendas com resultado e alertas. */
export function calcularCarteira(ops: Operacao[], m: Movimentos = {}) {
  const pos = new Map<string, Posicao>()
  const vendas: Venda[] = []
  const alertas: Alerta[] = []
  const zero = new Big(0)
  const obter = (ticker: string, tipo: TipoAtivo) => {
    let p = pos.get(ticker)
    if (!p) {
      p = { ticker, tipoAtivo: tipo, quantidade: zero, custoTotal: zero, precoMedio: zero,
        investidoBruto: zero, custosPagos: zero, resultadoRealizado: zero, porInstituicao: {}, fracoesPendentes: zero }
      pos.set(ticker, p)
    }
    return p
  }

  for (const passo of linhaDoTempo(ops, m)) {
    if (passo.k === 'tr') {
      const tr = passo.tr
      const t = normTicker(tr.ticker)
      const p = pos.get(t)
      const q = new Big(tr.quantidade)
      const de = normInstituicao(tr.instituicao_origem) || 'Não informada'
      const para = normInstituicao(tr.instituicao_destino) || 'Não informada'
      if (!p || p.quantidade.lt(q)) {
        alertas.push({ nivel: 'critico', codigo: 'excesso', operacaoId: tr.id,
          mensagem: `${t} ${fmtData(tr.data)}: transferência de ${fmtQ(q)} com apenas ${fmtQ(p?.quantidade ?? zero)} em carteira.` })
        continue
      }
      if (q.gt(p.porInstituicao[de] ?? zero)) {
        alertas.push({ nivel: 'atencao', codigo: 'transferencia', operacaoId: tr.id,
          mensagem: `${t} ${fmtData(tr.data)}: transferência de ${fmtQ(q)} saindo de ${de}, onde constam ${fmtQ(p.porInstituicao[de] ?? zero)}.` })
      }
      baixar(p.porInstituicao, de, q)
      const chegada = tr.status === 'em_transito' ? `${EM_TRANSITO} → ${para}` : para
      p.porInstituicao[chegada] = (p.porInstituicao[chegada] ?? zero).plus(q)
      if (tr.status === 'em_transito') alertas.push({ nivel: 'atencao', codigo: 'transito', operacaoId: tr.id,
        mensagem: `${t}: ${fmtQ(q)} em trânsito de ${de} para ${para} desde ${fmtData(tr.data)}. Marque como concluída quando aparecer na custódia de destino.` })
      continue // não muda quantidade consolidada, custo, PM nem resultado
    }

    if (passo.k === 'ev') {
      const ev = passo.ev
      const t = normTicker(ev.ticker)
      const p = pos.get(t)
      if (!p || p.quantidade.eq(0)) continue
      const razao = new Big(ev.proporcao_para).div(ev.proporcao_de)
      let inteiras = zero
      let exatas = zero
      for (const [inst, q] of Object.entries(p.porInstituicao)) {
        const alvo = q.times(razao) // bonificação: ações novas; desdobramento/grupamento: nova posição
        const n = piso(alvo)
        exatas = exatas.plus(alvo)
        inteiras = inteiras.plus(n)
        p.porInstituicao[inst] = ev.tipo_evento === 'bonificacao' ? q.plus(n) : n
        if (p.porInstituicao[inst].lte(0)) delete p.porInstituicao[inst]
      }
      const fracao = exatas.minus(inteiras)
      if (ev.tipo_evento === 'bonificacao') {
        // custo das ações recebidas = quantidade inteira × custo atribuído pela empresa
        const cu = new Big(ev.custo_atribuido_unitario ?? 0)
        p.quantidade = p.quantidade.plus(inteiras)
        p.custoTotal = p.custoTotal.plus(inteiras.times(cu))
        if (fracao.gt(0)) {
          if (ev.valor_fracoes === null || ev.valor_fracoes === undefined) p.fracoesPendentes = p.fracoesPendentes.plus(fracao)
          else {
            const custoFr = r2(fracao.times(cu))
            const valor = new Big(ev.valor_fracoes)
            const resultado = r2(valor.minus(custoFr))
            p.resultadoRealizado = p.resultadoRealizado.plus(resultado)
            vendas.push(vendaFracoes(ev, t, p.tipoAtivo, fracao, valor, custoFr, resultado))
          }
        }
      } else {
        // desdobramento/grupamento preservam o custo total; frações vendidas em leilão baixam o custo proporcional
        const novaQtd = inteiras
        if (fracao.gt(0) && ev.valor_fracoes !== null && ev.valor_fracoes !== undefined) {
          const custoFr = r2(p.custoTotal.times(fracao).div(exatas))
          const valor = new Big(ev.valor_fracoes)
          const resultado = r2(valor.minus(custoFr))
          p.custoTotal = p.custoTotal.minus(custoFr)
          p.resultadoRealizado = p.resultadoRealizado.plus(resultado)
          vendas.push(vendaFracoes(ev, t, p.tipoAtivo, fracao, valor, custoFr, resultado))
        } else if (fracao.gt(0)) {
          p.fracoesPendentes = p.fracoesPendentes.plus(fracao)
        }
        p.quantidade = novaQtd
        if (p.quantidade.eq(0)) p.custoTotal = zero
      }
      if (fracao.gt(0) && (ev.valor_fracoes === null || ev.valor_fracoes === undefined)) {
        alertas.push({ nivel: 'atencao', codigo: 'fracoes', operacaoId: ev.id,
          mensagem: `${t} ${fmtData(ev.data_com)}: ${ROTULO_EVENTO[ev.tipo_evento].toLowerCase()} deixou ${fmtQ(fracao)} em frações. Informe o valor do leilão quando for creditado.` })
      }
      if (fracao.gt(0) && ev.valor_fracoes != null && ['a_confirmar', 'outro'].includes(ev.natureza_fiscal_fracoes ?? 'a_confirmar')) {
        alertas.push({ nivel: 'atencao', codigo: 'fracoes_natureza', operacaoId: ev.id,
          mensagem: `${t} ${fmtData(ev.data_com)}: informe a natureza fiscal do leilão das frações. Até lá o mês fica com apuração incompleta.` })
      }
      p.precoMedio = p.quantidade.gt(0) ? p.custoTotal.div(p.quantidade) : zero
      continue
    }

    const op = passo.op
    const t = normTicker(op.ticker)
    const inst = normInstituicao(op.instituicao) || 'Não informada'
    const p = obter(t, op.tipo_ativo)
    p.tipoAtivo = op.tipo_ativo

    const qtd = new Big(op.quantidade)
    const valor = valorBruto(op.quantidade, op.preco_unitario)
    const custos = custosDaOperacao(op)

    if (op.tipo_operacao === 'compra') {
      p.quantidade = p.quantidade.plus(qtd)
      p.custoTotal = p.custoTotal.plus(valor).plus(custos)
      p.precoMedio = p.custoTotal.div(p.quantidade)
      p.investidoBruto = p.investidoBruto.plus(valor)
      p.custosPagos = p.custosPagos.plus(custos)
      p.porInstituicao[inst] = (p.porInstituicao[inst] ?? zero).plus(qtd)
      continue
    }

    // venda
    let q = qtd
    if (q.gt(p.quantidade)) {
      alertas.push({ nivel: 'critico', codigo: 'excesso', operacaoId: op.id,
        mensagem: `${t} ${fmtData(op.data)}: venda de ${fmtQ(q)} com apenas ${fmtQ(p.quantidade)} em carteira.` })
      q = p.quantidade
    } else if (q.gt(p.porInstituicao[inst] ?? zero)) {
      alertas.push({ nivel: 'atencao', codigo: 'instituicao', operacaoId: op.id,
        mensagem: `${t} ${fmtData(op.data)}: venda de ${fmtQ(q)} em ${inst}, onde constam ${fmtQ(p.porInstituicao[inst] ?? zero)}. Confira a instituição das compras. O aviso continua até as instituições baterem (corrija ou lance a transferência).` })
    }
    baixar(p.porInstituicao, inst, q)
    const custoBaixado = p.precoMedio.times(q)
    const resultado = r2(valor.minus(custos).minus(custoBaixado))
    p.quantidade = p.quantidade.minus(q)
    p.custoTotal = p.quantidade.eq(0) ? zero : p.custoTotal.minus(custoBaixado)
    p.custosPagos = p.custosPagos.plus(custos)
    p.resultadoRealizado = p.resultadoRealizado.plus(resultado)
    vendas.push({ id: op.id, data: op.data, ticker: t, tipoAtivo: p.tipoAtivo, instituicao: inst,
      quantidade: q, valor, custos, custoBaixado: r2(custoBaixado), resultado, natureza: 'venda' })
  }

  for (const dt of possiveisDayTrades(ops)) {
    alertas.push({ nivel: 'atencao', codigo: 'day_trade',
      mensagem: `${dt.ticker} ${fmtData(dt.data)}: compra e venda no mesmo dia em ${dt.instituicao} (até ${fmtQ(dt.quantidade)}). Possível day trade: a apuração do mês fica incompleta.` })
  }
  for (const oi of ordensIncertas(ops, m)) alertas.push({ nivel: 'atencao', codigo: 'ordem_incerta', operacaoId: oi.movimentoId, mensagem: oi.mensagem })
  return { posicoes: [...pos.values()], vendas, alertas }
}

/** Vendas acima da posição que a mudança (cadastro, edição, exclusão, importação) cria. */
export function validarMudanca(antes: Operacao[], depois: Operacao[], m: Movimentos = {}, mDepois: Movimentos = m): Alerta[] {
  const exc = (ops: Operacao[], mv: Movimentos) => calcularCarteira(ops, mv).alertas.filter((a) => a.codigo === 'excesso')
  const ja = new Set(exc(antes, m).map((a) => a.mensagem))
  return exc(depois, mDepois).filter((a) => !ja.has(a.mensagem))
}

/**
 * Divergências de custódia que a mudança cria: venda acima do que consta na instituição,
 * mas dentro da posição consolidada. Exigem confirmação explícita (D-011); nunca se presume transferência.
 */
export function divergenciasCustodia(antes: Operacao[], depois: Operacao[], m: Movimentos = {}, mDepois: Movimentos = m): Alerta[] {
  const div = (ops: Operacao[], mv: Movimentos) => calcularCarteira(ops, mv).alertas.filter((a) => a.codigo === 'instituicao' || a.codigo === 'transferencia')
  const ja = new Set(div(antes, m).map((a) => a.mensagem))
  return div(depois, mDepois).filter((a) => !ja.has(a.mensagem))
}

/** Totais por instituição e geral (custo de aquisição das posições abertas). */
export function resumirCarteira(posicoes: Posicao[]) {
  const abertas = posicoes.filter((p) => p.quantidade.gt(0))
  const custo = abertas.reduce((s, p) => s.plus(p.custoTotal), new Big(0))
  const realizado = posicoes.reduce((s, p) => s.plus(p.resultadoRealizado), new Big(0))
  const custos = posicoes.reduce((s, p) => s.plus(p.custosPagos), new Big(0))
  const porInstituicao: Record<string, Big> = {}
  for (const p of abertas) {
    for (const [inst, q] of Object.entries(p.porInstituicao)) {
      porInstituicao[inst] = (porInstituicao[inst] ?? new Big(0)).plus(q.times(p.precoMedio))
    }
  }
  const porTipo: Partial<Record<TipoAtivo, Big>> = {}
  for (const p of abertas) porTipo[p.tipoAtivo] = (porTipo[p.tipoAtivo] ?? new Big(0)).plus(p.custoTotal)
  return { abertas, custo, realizado, custos, porInstituicao, porTipo }
}
