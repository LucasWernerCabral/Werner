/**
 * Prévia de impacto da reversão de uma importação (revisão consolidada do ChatGPT, v0.8.0).
 * Compara o estado atual com o estado sem os registros que a reversão removeria (lista vinda do banco,
 * função previa_reversao): posições, custo, resultado realizado, quantidade na data-com dos proventos que ficam,
 * eventos e transferências afetados e competências do IR que mudam. Não grava nada.
 */
import Big from 'big.js'
import { calcularCarteira, validarMudanca, type Movimentos, type Operacao } from './carteira'
import { quantidadeNaDataCom, type Provento, type Recebimento } from './proventos'
import { apurarIR, type OpcoesApuracao } from './apuracaoIR'

export type Remocao = { operacoes: string[]; proventos: string[]; recebimentos: string[] }
export type ImpactoReversao = {
  posicoes: { ticker: string; qtdAntes: Big; qtdDepois: Big; custoAntes: Big; custoDepois: Big; realizadoAntes: Big; realizadoDepois: Big }[]
  proventos: { id: string; ticker: string; dataCom: string; antes: Big; depois: Big }[]
  eventos: { id: string; ticker: string; dataCom: string }[]
  transferencias: { id: string; ticker: string; data: string }[]
  competencias: string[]
  bloqueios: string[]
  removidos: { operacoes: number; proventos: number; recebimentos: number }
}

export function impactoReversao(ops: Operacao[], m: Movimentos, proventos: Provento[], _recebimentos: Recebimento[], r: Remocao, opc: OpcoesApuracao = {}): ImpactoReversao {
  const fora = new Set(r.operacoes)
  const opsDepois = ops.filter((o) => !fora.has(o.id))
  const antes = calcularCarteira(ops, m).posicoes
  const depois = new Map(calcularCarteira(opsDepois, m).posicoes.map((p) => [p.ticker, p]))
  const zero = new Big(0)
  const posicoes = antes.map((a) => {
    const d = depois.get(a.ticker)
    return { ticker: a.ticker, qtdAntes: a.quantidade, qtdDepois: d?.quantidade ?? zero, custoAntes: a.custoTotal, custoDepois: d?.custoTotal ?? zero,
      realizadoAntes: a.resultadoRealizado, realizadoDepois: d?.resultadoRealizado ?? zero }
  }).filter((x) => !x.qtdAntes.eq(x.qtdDepois) || !x.custoAntes.eq(x.custoDepois) || !x.realizadoAntes.eq(x.realizadoDepois))
  const afetados = new Set(posicoes.map((p) => p.ticker))
  const provFora = new Set(r.proventos)
  const provs = proventos.filter((p): p is Provento & { data_com: string } => !provFora.has(p.id) && afetados.has(p.ticker) && p.status !== 'cancelado' && !!p.data_com)
    .map((p) => ({ id: p.id, ticker: p.ticker, dataCom: p.data_com, antes: quantidadeNaDataCom(ops, p.ticker, p.data_com, undefined, m), depois: quantidadeNaDataCom(opsDepois, p.ticker, p.data_com, undefined, m) }))
    .filter((x) => !x.antes.eq(x.depois))
  const eventos = (m.eventos ?? []).filter((e) => afetados.has(e.ticker)).map((e) => ({ id: e.id, ticker: e.ticker, dataCom: e.data_com }))
  const transferencias = (m.transferencias ?? []).filter((t) => afetados.has(t.ticker)).map((t) => ({ id: t.id, ticker: t.ticker, data: t.data }))
  const chave = (x: ReturnType<typeof apurarIR>[number]) => [x.base.comum, x.base.fii, x.imposto, x.darf, x.prejuizoAcumulado.comum, x.prejuizoAcumulado.fii, x.ganhoIsento, x.situacao].join('|')
  const irAntes = new Map(apurarIR(ops, m, opc).map((x) => [x.mes, chave(x)]))
  const irDepois = new Map(apurarIR(opsDepois, m, opc).map((x) => [x.mes, chave(x)]))
  const competencias = [...new Set([...irAntes.keys(), ...irDepois.keys()])].filter((k) => irAntes.get(k) !== irDepois.get(k)).sort()
  const bloqueios = validarMudanca(ops, opsDepois, m).map((a) => a.mensagem)
  return { posicoes, proventos: provs, eventos, transferencias, competencias, bloqueios,
    removidos: { operacoes: r.operacoes.length, proventos: r.proventos.length, recebimentos: r.recebimentos.length } }
}
