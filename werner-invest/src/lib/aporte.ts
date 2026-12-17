/**
 * Werner Invest — aporte do mês (Fase 06). Sugestão CONSULTIVA: nada é executado, nenhuma ordem é enviada.
 * Implementação: Claude (v0.7.0; revisão v0.8.0). D-037 revisada pelo ChatGPT: metas padrão 80/10/5/5 aprovadas pelo Lucas.
 * É um REBALANCEAMENTO MATEMÁTICO: ainda não usa Werner Score, valuation nem dados de mercado.
 *
 * Método (rebalanceamento só por aporte, sem vendas):
 *  1. Reserva de emergência é controlada à parte: enquanto o saldo não atinge a meta, o aporte completa a reserva primeiro.
 *  2. Valor atual por classe = quantidade × preço informado pelo usuário (sem preço: custo, marcado como estimativa).
 *  3. O aporte cobre primeiro as classes abaixo da meta, na proporção do que falta; o que sobrar segue as metas.
 *  4. Só entram ativos que o usuário selecionou para este aporte. Dentro da classe compra cotas inteiras do
 *     selecionado de menor valor (peso igual), respeitando preço-teto e limite por ativo. Ativo sem preço
 *     informado nunca é sugerido (não inventamos cotação).
 *  5. O que não couber em cotas inteiras vai para renda fixa, com o motivo.
 */
import { TAXA_B3_ESTIMADA } from './custos'
import type { Posicao, TipoAtivo } from './carteira'

export type Classe = TipoAtivo | 'rf'
export const CLASSES: Classe[] = ['acao', 'fii', 'etf', 'bdr', 'rf']
export const ROTULO_CLASSE: Record<Classe, string> = { acao: 'Ações', fii: 'FIIs', etf: 'ETFs de renda variável', bdr: 'BDRs', rf: 'Renda fixa' }

export type ParametrosAporte = {
  valor: number
  /** Reserva de emergência, separada da renda fixa de investimento. */
  reservaMeta: number
  reservaSaldo: number
  saldoRendaFixa: number // renda fixa de investimento fora da bolsa (sem a reserva), informado pelo usuário
  metas: Record<Classe, number> // % (soma 100)
  limitePorAtivo: number // % do patrimônio total depois do aporte
  taxaB3?: number
}
/** selecionado: o usuário escolheu o ativo para este aporte (sem seleção, nunca é sugerido). */
export type InfoAtivo = { preco?: number; teto?: number; selecionado?: boolean }
export type Candidato = { ticker: string; tipoAtivo: TipoAtivo; quantidade: number; custo: number; classeEtf?: 'renda_variavel' | 'renda_fixa' | null }

export type ItemSugerido = { classe: Classe; ticker: string; quantidade: number; preco: number; valor: number; taxa: number }
export type Excluido = { ticker: string; motivo: string }
export type LinhaClasse = { classe: Classe; atual: number; meta: number; pctAtual: number; destino: number; comprado: number; pctDepois: number }
export type Sugestao = {
  itens: ItemSugerido[]
  rendaFixa: number
  /** Parte do aporte que completa a reserva de emergência. */
  reserva: number
  motivosRendaFixa: string[]
  classes: LinhaClasse[]
  excluidos: Excluido[]
  estimados: string[] // tickers avaliados pelo custo por falta de preço
  totalAntes: number
  totalDepois: number
}

/** Padrão aprovado pelo Lucas em 17/12/2026 (proposta do ChatGPT para perfil extremamente conservador). */
export const METAS_PADRAO: Record<Classe, number> = { acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 }
const c2 = (v: number) => Math.round(v * 100) / 100

export function somaMetas(m: Record<Classe, number>): number {
  return CLASSES.reduce((s, c) => s + (Number.isFinite(m[c]) ? m[c] : 0), 0)
}

export function candidatosDaCarteira(posicoes: Posicao[], classesEtf: Record<string, 'renda_variavel' | 'renda_fixa' | null | undefined> = {}): Candidato[] {
  return posicoes.filter((p) => p.quantidade.gt(0))
    .map((p) => ({ ticker: p.ticker, tipoAtivo: p.tipoAtivo, quantidade: p.quantidade.toNumber(), custo: p.custoTotal.toNumber(), classeEtf: classesEtf[p.ticker] ?? null }))
}
/** Classe de alocação: ETF de renda fixa conta como renda fixa. */
export const classeDe = (a: Candidato): Classe => (a.tipoAtivo === 'etf' && a.classeEtf === 'renda_fixa' ? 'rf' : a.tipoAtivo)

export function sugerirAporte(p: ParametrosAporte, ativos: Candidato[], info: Record<string, InfoAtivo>): Sugestao {
  if (!(p.valor > 0)) throw new Error('Informe um valor de aporte maior que zero.')
  if (Math.abs(somaMetas(p.metas) - 100) > 0.001) throw new Error('As metas de alocação precisam somar 100%.')
  const taxa = p.taxaB3 ?? TAXA_B3_ESTIMADA
  const estimados: string[] = []
  const valorAtivo: Record<string, number> = {}
  for (const a of ativos) {
    const preco = info[a.ticker]?.preco
    if (preco && preco > 0) valorAtivo[a.ticker] = a.quantidade * preco
    else { valorAtivo[a.ticker] = a.custo; estimados.push(a.ticker) }
  }
  const atual = Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<Classe, number>
  for (const a of ativos) atual[classeDe(a)] += valorAtivo[a.ticker]
  atual.rf += Math.max(0, p.saldoRendaFixa || 0)
  // 1. Reserva de emergência (fora das metas de alocação)
  const faltaReserva = Math.max(0, (p.reservaMeta || 0) - (p.reservaSaldo || 0))
  const reserva = Math.min(p.valor, faltaReserva)
  const investir = p.valor - reserva
  const totalAntes = CLASSES.reduce((s, c) => s + atual[c], 0)
  const totalDepois = totalAntes + investir

  // 2. Destino por classe
  const destino = Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<Classe, number>
  const motivosRF: string[] = []
  if (reserva > 0.005) motivosRF.push(`Reserva de emergência: faltam R$ ${faltaReserva.toFixed(2).replace('.', ',')} para a meta; ${reserva >= p.valor - 0.005 ? 'todo o aporte' : `R$ ${reserva.toFixed(2).replace('.', ',')}`} vai para ela (liquidez diária) antes de investir.`)
  if (investir > 0.005) {
    const valor = investir
    const falta = Object.fromEntries(CLASSES.map((c) => [c, Math.max(0, (p.metas[c] / 100) * totalDepois - atual[c])])) as Record<Classe, number>
    const somaFalta = CLASSES.reduce((s, c) => s + falta[c], 0)
    if (somaFalta >= valor) for (const c of CLASSES) destino[c] = somaFalta > 0 ? (valor * falta[c]) / somaFalta : 0
    else {
      const resto = valor - somaFalta
      for (const c of CLASSES) destino[c] = falta[c] + (resto * p.metas[c]) / 100
    }
    if (destino.rf > 0.005) motivosRF.push(`${ROTULO_CLASSE.rf} abaixo da meta ou parte da divisão pelas metas.`)
  }

  // Compras dentro de cada classe de renda variável
  const itens: ItemSugerido[] = []
  const excluidos: Excluido[] = []
  const limite = (p.limitePorAtivo / 100) * totalDepois
  let rendaFixa = destino.rf
  const comprado = Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<Classe, number>
  for (const c of CLASSES) {
    if (c === 'rf' || destino[c] <= 0.005) continue
    const elegiveis: { ticker: string; preco: number; valor: number; qtd: number }[] = []
    const daClasse = ativos.filter((x) => classeDe(x) === c)
    for (const a of daClasse) {
      const i = info[a.ticker] ?? {}
      if (!i.selecionado) excluidos.push({ ticker: a.ticker, motivo: 'não selecionado para este aporte' })
      else if (!(i.preco && i.preco > 0)) excluidos.push({ ticker: a.ticker, motivo: 'sem preço atual informado' })
      else if (i.teto && i.preco > i.teto) excluidos.push({ ticker: a.ticker, motivo: `preço acima do teto (R$ ${i.teto.toFixed(2).replace('.', ',')})` })
      else elegiveis.push({ ticker: a.ticker, preco: i.preco, valor: valorAtivo[a.ticker], qtd: 0 })
    }
    let caixa = destino[c]
    for (;;) {
      const cabe = elegiveis.filter((e) => e.preco * (1 + taxa) <= caixa + 1e-9 && e.valor + e.preco <= limite + 1e-9)
      if (!cabe.length) break
      cabe.sort((a, b) => a.valor - b.valor || a.ticker.localeCompare(b.ticker))
      const e = cabe[0]
      e.qtd += 1; e.valor += e.preco; caixa -= e.preco * (1 + taxa)
    }
    for (const e of elegiveis.filter((x) => x.qtd > 0)) {
      const valor = c2(e.qtd * e.preco)
      itens.push({ classe: c, ticker: e.ticker, quantidade: e.qtd, preco: e.preco, valor, taxa: c2(valor * taxa) })
      comprado[c] += valor + valor * taxa
    }
    if (caixa > 0.005) {
      rendaFixa += caixa
      motivosRF.push(!daClasse.length
        ? `${ROTULO_CLASSE[c]}: nenhum ativo desta classe na carteira; escolha um antes de comprar (o Radar ajudará na Fase 03–04).`
        : !elegiveis.length
        ? `${ROTULO_CLASSE[c]}: nenhum ativo selecionado com preço e abaixo do teto — não comprar agora.`
        : `${ROTULO_CLASSE[c]}: sobra de R$ ${caixa.toFixed(2).replace('.', ',')} não completa uma cota (ou atingiria o limite por ativo).`)
    }
  }
  comprado.rf = rendaFixa
  const classes: LinhaClasse[] = CLASSES.map((c) => ({
    classe: c, atual: c2(atual[c]), meta: p.metas[c],
    pctAtual: totalAntes > 0 ? (atual[c] / totalAntes) * 100 : 0,
    destino: c2(destino[c]), comprado: c2(comprado[c]),
    pctDepois: ((atual[c] + comprado[c]) / totalDepois) * 100,
  }))
  return { itens, rendaFixa: c2(rendaFixa), reserva: c2(reserva), motivosRendaFixa: motivosRF, classes, excluidos, estimados, totalAntes: c2(totalAntes), totalDepois: c2(totalDepois) }
}
