import { describe, expect, it } from 'vitest'
import { CRITERIOS } from './aporteDoDia'
import { buscarPorPerfil, conferir, lerPerfil, mesAtual, type IndicadorBusca } from './buscaPerfil'

// Preços e indicadores inventados para o teste.
const base = (o: Partial<IndicadorBusca> & { ticker: string }): IndicadorBusca => ({
  nome: o.ticker, tipo: 'acao', preco: 30, data: '2026-12-22', dy12m: 8, anosProventos5a: 5, mesesProventos12m: 4, vol1a: 25, pregoes1a: 248,
  queda3a: -20, liquidez3m: 100e6, inicioHistorico: '2021-12-17', var12m: 10, ...o,
})
const IND = [
  base({ ticker: 'TAEE11' }), base({ ticker: 'CMIG4', dy12m: 8.2, vol1a: 27 }), base({ ticker: 'BBSE3', dy12m: 12 }), base({ ticker: 'VIVT3', dy12m: 6.5, vol1a: 28 }),
  base({ ticker: 'PETR4', dy12m: 14, vol1a: 33, queda3a: -35 }), base({ ticker: 'EMBJ3', dy12m: 0.5, anosProventos5a: 2, vol1a: 41, queda3a: -34, var12m: 45 }),
  base({ ticker: 'MGLU3', dy12m: 0, vol1a: 117, queda3a: -83, var12m: 20 }), base({ ticker: 'RAIZ4', vol1a: 571 }), base({ ticker: 'KNCR11', tipo: 'fii' }),
]
const tickers = (p: Parameters<typeof buscarPorPerfil>[0], ja: string[] = []) => buscarPorPerfil(p, IND, ja).sugestoes.map((s) => s.ind.ticker)

describe('Busca por perfil', () => {
  it('conservador aprova exatamente o que o Aporte do dia aprova', () => {
    const casos = [...IND, base({ ticker: 'AAAA3', liquidez3m: 20e6 }), base({ ticker: 'AAAB3', dy12m: 5 }), base({ ticker: 'AAAC3', dy12m: 16.01 }), base({ ticker: 'AAAD3', vol1a: 30.01 }),
      base({ ticker: 'AAAE3', queda3a: -40.1 }), base({ ticker: 'AAAF3', dy12m: null }), base({ ticker: 'AAAG3', inicioHistorico: '2024-06-01' }), base({ ticker: 'AAAH3', anosProventos5a: 4 })]
    for (const i of casos.filter((c) => c.tipo === 'acao')) expect([i.ticker, conferir('conservador', i).every((f) => f.ok)]).toEqual([i.ticker, CRITERIOS.acao.every((f) => f.ok(i))])
  })
  it('cada perfil traz ações diferentes, no máximo uma por setor', () => {
    expect(tickers('conservador')).toEqual(['BBSE3', 'TAEE11', 'VIVT3'])
    expect(tickers('moderado')).toContain('PETR4')
    expect(tickers('conservador')).not.toContain('PETR4')
    expect(tickers('agressivo')[0]).toBe('EMBJ3')
    expect(tickers('agressivo')).not.toContain('MGLU3')
  })
  it('o que já foi comprado ou escolhido perde lugar, para variar no mês seguinte', () => {
    expect(tickers('conservador', ['BBSE3'])[0]).toBe('TAEE11')
    const r = buscarPorPerfil('conservador', IND, ['TAEE11']).sugestoes.find((s) => s.setor === 'Energia elétrica')!
    expect(r.ind.ticker).toBe('CMIG4'); expect(r.repetida).toBe('setor')
  })
  it('dado suspeito fica fora e é informado; dado ausente reprova', () => {
    expect(buscarPorPerfil('agressivo', IND, []).suspeitas).toEqual(['RAIZ4'])
    expect(conferir('agressivo', base({ ticker: 'AAAA3', var12m: null })).every((f) => f.ok)).toBe(false)
  })
  it('sem aprovadas devolve lista vazia', () => { expect(buscarPorPerfil('conservador', [base({ ticker: 'AAAA3', dy12m: 0 })], []).sugestoes).toEqual([]) })
  it('perfil cadastrado e mês de Brasília', () => {
    expect(lerPerfil('extremamente_conservador')).toBe('conservador'); expect(lerPerfil('moderado')).toBe('moderado')
    expect(mesAtual(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-01')
  })
})
