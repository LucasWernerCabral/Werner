import { describe, expect, it } from 'vitest'
import { ordenarAnalises, proximaAnalise, resumirHistorico, type Analise, type Sinal } from './dayTrade'

const a = (ticker: string, situacao: Analise['situacao'], volumeRel = 1): Analise =>
  ({ ticker, nome: null, preco: 10, varDiaPct: 0, vwap: 10, ifr14: 50, atrPct: 0.3, volumeRel, situacao, motivo: '' })
const v = (resultadoPct: number): Sinal => ({ id: 1, data: '2026-12-18', ticker: 'X', nome: null, tipo: 'venda', hora: '', preco: 1, alvo: null, stop: null,
  compraId: 0, resultadoPct, motivo: '', emailStatus: 'enviado', emailErro: null })

describe('Day Trade (app)', () => {
  it('próxima análise: de hora em hora às :40, 10h40–16h40, só em dias úteis', () => {
    expect(proximaAnalise(new Date('2026-12-18T14:50:00Z')).toISOString()).toBe('2026-12-18T15:40:00.000Z') // sex 11h50 → 12h40
    expect(proximaAnalise(new Date('2026-12-18T12:00:00Z')).toISOString()).toBe('2026-12-18T13:40:00.000Z') // sex 9h → 10h40
    expect(proximaAnalise(new Date('2026-12-18T20:00:00Z')).toISOString()).toBe('2026-12-21T13:40:00.000Z') // sex 17h → seg 10h40
  })
  it('ordena: comprar, vender, em operação, aguardar; depois pelo volume', () => {
    expect(ordenarAnalises([a('A', 'aguardar', 3), a('B', 'vender'), a('C', 'comprar'), a('D', 'aguardar', 5), a('E', 'em_operacao')]).map((x) => x.ticker))
      .toEqual(['C', 'B', 'E', 'D', 'A'])
  })
  it('resume as operações encerradas', () => {
    expect(resumirHistorico([v(1), v(-0.5), v(0.5)])).toEqual({ operacoes: 3, ganhos: 2, perdas: 1, mediaPct: 1 / 3, somaPct: 1 })
    expect(resumirHistorico([]).mediaPct).toBeNull()
  })
})
