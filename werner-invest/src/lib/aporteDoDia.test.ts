import { describe, expect, it } from 'vitest'
import { candidatos, montarAporteDoDia, nota, type IndicadorAporte } from './aporteDoDia'

const base = (o: Partial<IndicadorAporte> & Pick<IndicadorAporte, 'ticker' | 'tipo' | 'preco'>): IndicadorAporte => ({
  nome: o.ticker, data: '2026-12-17', dy12m: 8, anosProventos5a: 5, mesesProventos12m: 12, vol1a: 20, pregoes1a: 248, queda3a: -20,
  liquidez3m: 100e6, inicioHistorico: '2021-12-17', ...o,
})
const IND: IndicadorAporte[] = [
  base({ ticker: 'TAEE11', tipo: 'acao', preco: 38.97, dy12m: 8, vol1a: 25 }),
  base({ ticker: 'BBSE3', tipo: 'acao', preco: 35.54, dy12m: 12.9, vol1a: 26 }),
  base({ ticker: 'CMIG4', tipo: 'acao', preco: 11.23, dy12m: 10, vol1a: 27 }),
  base({ ticker: 'CMIG3', tipo: 'acao', preco: 13, dy12m: 10, vol1a: 27 }), // mesma empresa
  base({ ticker: 'PETR4', tipo: 'acao', preco: 40.09, dy12m: 12, vol1a: 33 }), // oscila demais
  base({ ticker: 'XPTO3', tipo: 'acao', preco: 5, dy12m: 25, vol1a: 20 }), // DY extraordinário
  base({ ticker: 'NOVA3', tipo: 'acao', preco: 5, inicioHistorico: '2025-01-01' }), // pouco histórico
  base({ ticker: 'MXRF11', tipo: 'fii', preco: 8.31, dy12m: 14.2, vol1a: 13.6, liquidez3m: 23e6 }),
  base({ ticker: 'KNCR11', tipo: 'fii', preco: 100.04, dy12m: 13.6, vol1a: 9.5, liquidez3m: 29e6 }),
  base({ ticker: 'HGLG11', tipo: 'fii', preco: 141.96, dy12m: 9.5, vol1a: 11, liquidez3m: 18e6, mesesProventos12m: 10 }),
  base({ ticker: 'DIVO11', tipo: 'etf', preco: 119.01, vol1a: 24.7, liquidez3m: 47e6, dy12m: 0 }),
  base({ ticker: 'BOVA11', tipo: 'etf', preco: 162.69, vol1a: 26.5, liquidez3m: 1e9, dy12m: 0 }),
  base({ ticker: 'HASH11', tipo: 'etf', preco: 50, vol1a: 10, liquidez3m: 1e9, dy12m: 0 }),
]
const entrada = { posicoes: [], saldoRendaFixa: 0, reservaMeta: 0, reservaSaldo: 0, metas: { rf: 80, acao: 10, fii: 5, etf: 5, bdr: 0 }, indicadores: IND }

describe('Aporte do dia', () => {
  it('filtra pelos critérios e evita duas classes da mesma empresa', () => {
    const a = candidatos('acao', IND, {}).map((i) => i.ticker)
    expect(a).toEqual(expect.arrayContaining(['TAEE11', 'BBSE3']))
    expect(a.filter((t) => t.startsWith('CMIG'))).toHaveLength(1)
    expect(a).not.toContain('PETR4'); expect(a).not.toContain('XPTO3'); expect(a).not.toContain('NOVA3')
    expect(candidatos('fii', IND, {}).map((i) => i.ticker)).not.toContain('HGLG11')
    expect(candidatos('etf', IND, {}).map((i) => i.ticker)).toEqual(['DIVO11', 'BOVA11'])
  })

  it('nota combina renda e estabilidade', () => {
    expect(nota('acao', IND[1])).toBeGreaterThan(nota('acao', IND[0]))
  })

  it('R$ 500 sem carteira: maior parte em renda fixa, ações e FII em cotas inteiras, tudo somando o valor', () => {
    const r = montarAporteDoDia({ ...entrada, valor: 500 })
    const gasto = r.itens.reduce((s, i) => s + i.valor + i.taxa, 0) + r.rendaFixa
    expect(gasto).toBeCloseTo(500, 1)
    expect(r.rendaFixa).toBeGreaterThan(300)
    expect(r.itens.find((i) => i.classe === 'acao')?.quantidade).toBeGreaterThan(0)
    expect(r.itens.find((i) => i.classe === 'fii')?.ticker).toBe('MXRF11')
    expect(r.itens.every((i) => Number.isInteger(i.quantidade))).toBe(true)
  })

  it('ETF caro demais para a parte do dia: arredonda ou manda para renda fixa com motivo', () => {
    const r = montarAporteDoDia({ ...entrada, valor: 200 })
    const etf = r.itens.find((i) => i.classe === 'etf')
    if (!etf) expect(r.motivosRendaFixa.some((m) => m.includes('ETF'))).toBe(true)
  })

  it('reserva incompleta tem prioridade', () => {
    const r = montarAporteDoDia({ ...entrada, valor: 500, reservaMeta: 10000, reservaSaldo: 9800 })
    expect(r.reserva).toBe(200)
    const tudo = montarAporteDoDia({ ...entrada, valor: 500, reservaMeta: 10000, reservaSaldo: 0 })
    expect(tudo.reserva).toBe(500); expect(tudo.itens).toHaveLength(0)
  })

  it('classe acima da meta não recebe; prefere o ativo que você tem menos', () => {
    const r = montarAporteDoDia({ ...entrada, valor: 500, saldoRendaFixa: 1000, posicoes: [{ ticker: 'BBSE3', tipo: 'acao', quantidade: 100, custo: 3000 }] })
    expect(r.itens.filter((i) => i.classe === 'acao')).toHaveLength(0)
    const r2 = montarAporteDoDia({ ...entrada, valor: 3000, saldoRendaFixa: 20000, posicoes: [{ ticker: 'BBSE3', tipo: 'acao', quantidade: 1, custo: 35 }] })
    expect(r2.itens.find((i) => i.classe === 'acao')?.ticker).not.toBe('BBSE3')
  })

  it('nunca tira valor negativo da renda fixa e sempre fecha a conta', () => {
    for (const v of [37, 60, 120, 250, 500, 777, 1500, 5000]) {
      const r = montarAporteDoDia({ ...entrada, valor: v })
      const gasto = r.itens.reduce((s, i) => s + i.valor + i.taxa, 0) + r.rendaFixa + r.reserva
      expect(gasto).toBeCloseTo(v, 1)
      expect(r.rendaFixa).toBeGreaterThanOrEqual(0)
      expect(r.motivosRendaFixa.join(' ')).not.toMatch(/-R\$/)
    }
  })

  it('valor zero não sugere nada', () => {
    const r = montarAporteDoDia({ ...entrada, valor: 0 })
    expect(r.itens).toHaveLength(0); expect(r.rendaFixa).toBe(0)
  })
})
