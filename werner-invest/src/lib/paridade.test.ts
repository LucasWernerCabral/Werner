// Paridade com o motor de backtesting em Python: os MESMOS casos-ouro (backtesting/tests/paridade/*.json)
// precisam dar o mesmo resultado no app (TypeScript) e no backtesting (Python). Dados SINTÉTICOS.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PARAMETROS_APORTE_PADRAO, simularAporteInteligente } from './aporteInteligente'
import { PARAMETROS_COMPAT_PADRAO, type AtivoMercado } from './compatibilidade'
import type { ResultadoScore, Subscore } from './score'

type Caso = {
  descricao: string; params: Record<string, number | boolean>; metas: Record<string, number>; saldo_rf: number; reserva_meta: number; reserva_saldo: number
  reserva_acoes: number; aporte: number; posicoes: { ticker: string; tipo: 'acao'; quantidade: number; custo: number }[]
  mercado: { ticker: string; tipo: 'acao'; cnpj: string | null; setor: string | null; grupo: string | null; preco: number }[]
  candidatos: { ticker: string; werner: number; dividend: number; stability: number; safety: number }[]
  grupos: Record<string, string[]>
  esperado: { resultado: string; orcamento_acoes: number; itens: [string, number][] }
}
const DIR = join(process.cwd(), 'backtesting/tests/paridade')
const DATA = '2026-12-16'
const sub = (tipo: Subscore['tipo'], score: number): Subscore => ({ tipo, score, cobertura: 100, pontuacao_maxima_possivel: score, situacao: 'definitivo',
  classificacao_matematica: 'alta', classificacao: 'alta', elegivel_ranking: true, componentes: [], impedimentos: [], motivos: [] })

export function rodarCaso(c: Caso) {
  const mercado: Record<string, AtivoMercado> = Object.fromEntries(c.mercado.map((m) => [m.ticker, { ...m, dataPreco: DATA, serie: null }]))
  const candidatos: ResultadoScore[] = c.candidatos.map((x) => ({
    ticker: x.ticker, data_referencia: DATA, versao_metodologia: 'score-v2.1', score: x.werner, cobertura: 95, pontuacao_maxima_possivel: x.werner, situacao: 'definitivo',
    classificacao: 'alta', categoria_contabil: 'nao_financeira', impedimentos: [], motivos: [], componentes: { criterios: {}, indicadores: {} },
    subscores: { dividend: sub('dividend', x.dividend), stability: sub('stability', x.stability), safety: sub('safety', x.safety) },
  }))
  const { confirma_formacao, ativos_maximo, custo_fixo_por_ordem, ...compat } = c.params
  return simularAporteInteligente({
    base: {
      posicoes: c.posicoes, mercado, saldoRendaFixa: c.saldo_rf, reservaSaldo: c.reserva_saldo, reservaMeta: c.reserva_meta,
      metas: c.metas as never, toleranciaClasse: 5, aporte: c.aporte, origem: 'novo', params: { ...PARAMETROS_COMPAT_PADRAO, ...compat }, ultimoPregao: DATA, pregoes: [DATA],
    },
    candidatos, gruposRadar: c.grupos as never, reservasClasses: { acao: c.reserva_acoes }, proventosDisponiveis: 0, divergencias: [], confirmaRessalvas: !!confirma_formacao,
    params: { ...PARAMETROS_APORTE_PADRAO, ...(ativos_maximo !== undefined ? { ativos_maximo: Number(ativos_maximo) } : {}), ...(custo_fixo_por_ordem !== undefined ? { custo_fixo_por_ordem: Number(custo_fixo_por_ordem) } : {}) },
  })
}

describe('Paridade TypeScript × Python (casos-ouro do backtesting)', () => {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
    const caso = JSON.parse(readFileSync(join(DIR, f), 'utf8')) as Caso
    it(`${f}: ${caso.descricao}`, () => {
      const s = rodarCaso(caso)
      const obtido = { resultado: s.resultado, orcamento_acoes: s.orcamentoAcoes, itens: s.itens.map((i) => [i.ticker, i.quantidade]) }
      expect(caso.esperado, `${f} sem resultado esperado; obtido: ${JSON.stringify(obtido)}`).toBeDefined()
      expect(obtido).toEqual(caso.esperado)
    })
  }
})
