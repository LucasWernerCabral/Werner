// Testes do módulo Mercado com séries SINTÉTICAS (só no teste).
import { describe, expect, it } from 'vitest'
import { alinhar, base100, estatisticas, fmtCompacto, fmtPct, fmtPreco, gerarDemo, MODELOS_DEMO, pregoesAte, recortar, variacao, type Ponto } from './mercado'

const serie = (datas: string[], valores: number[]): Ponto[] => datas.map((d, i) => ({ data: d, fechamento: valores[i] }))
const diaria = (n: number, f: (i: number) => number, fim = new Date(Date.UTC(2026, 11, 17, 12))): Ponto[] => {
  const ds = pregoesAte(fim, 6).slice(-n)
  return ds.map((d, i) => ({ data: d, fechamento: f(i) }))
}

describe('recortar', () => {
  const s = diaria(1600, (i) => 10 + i * 0.01)
  it('inclui o último pregão antes do início como base da variação', () => {
    const m = recortar(s, '1M')
    expect(m.at(-1)!.data).toBe('2026-12-17')
    expect(m[0].data <= '2026-11-17').toBe(true)
    expect(m[1].data > '2026-11-17').toBe(true)
  })
  it('"No ano" parte do último fechamento do ano anterior', () => {
    const a = recortar(s, 'AC')
    expect(a[0].data.startsWith('2025-12')).toBe(true)
    expect(a[1].data.startsWith('2026-01')).toBe(true)
  })
  it('5A e 1S', () => {
    expect(recortar(s, '5A')[0].data <= '2021-12-17').toBe(true)
    expect(recortar(s, '1S').length).toBeLessThanOrEqual(7)
  })
  it('série vazia ou curta não quebra', () => {
    expect(recortar([], '1A')).toEqual([])
    expect(recortar(serie(['2026-12-17'], [5]), '1M')).toHaveLength(1)
  })
})

describe('variação e estatísticas', () => {
  it('variação do período', () => {
    expect(variacao(serie(['2026-01-02', '2026-01-05'], [10, 11]))!.pct).toBeCloseTo(10)
    expect(variacao(serie(['2026-01-02'], [10]))).toBeNull()
  })
  it('estatísticas de 52 semanas, queda máxima e volatilidade', () => {
    const s = diaria(300, (i) => (i % 2 ? 101 : 99))
    s[150] = { ...s[150], maxima: 130, minima: 80, fechamento: 100 }
    const e = estatisticas(s)
    expect(e.max52).toBe(130)
    expect(e.min52).toBe(80)
    expect(e.volatilidade1a).toBeGreaterThan(20)
    expect(e.maiorQueda1a!).toBeCloseTo(-1.98, 1)
    expect(e.dia!.pct).toBeCloseTo((s[299].fechamento / s[298].fechamento - 1) * 100)
  })
  it('sem 12 meses de histórico: variação 12m e volatilidade ficam vazias (nunca zero)', () => {
    const e = estatisticas(diaria(40, () => 10))
    expect(e.var12m).toBeNull()
    expect(e.volatilidade1a).toBeNull()
    expect(e.volumeMedio1m).toBeNull()
  })
  it('base 100 e alinhamento pela última cotação conhecida', () => {
    const a = serie(['2026-01-02', '2026-01-05', '2026-01-06'], [20, 22, 21])
    const b = serie(['2026-01-02', '2026-01-06'], [100, 90])
    expect(base100(a).map((p) => Number(p.fechamento.toFixed(6)))).toEqual([100, 110, 105])
    expect(alinhar(a, b).map((p) => p.fechamento)).toEqual([100, 100, 90])
  })
})

describe('demonstração fictícia', () => {
  it('é determinística, só tem tickers inventados e preços positivos', () => {
    const h = new Date(Date.UTC(2026, 11, 17))
    const a = gerarDemo(h), b = gerarDemo(h)
    expect(a.ENDM3.at(-1)).toEqual(b.ENDM3.at(-1))
    for (const m of MODELOS_DEMO) {
      expect(a[m.codigo].length).toBeGreaterThan(1200)
      expect(a[m.codigo].every((p) => p.fechamento > 0 && p.maxima! >= p.minima!)).toBe(true)
      if (m.tipo !== 'indice') expect(m.nome).toMatch(/Demo/)
    }
    expect(a.ENDM3.at(-1)!.data).toBe('2026-12-17')
  })
})

describe('formatação pt-BR', () => {
  it('preço, índice, % e compacto', () => {
    expect(fmtPreco(1234.5)).toBe('R$ 1.234,50')
    expect(fmtPreco(128456.7, 'indice')).toBe('128.457')
    expect(fmtPct(1.234)).toBe('+1,23%')
    expect(fmtPct(-0.5)).toBe('-0,50%')
    expect(fmtPct(null)).toBe('—')
    expect(fmtCompacto(86_200_000)).toBe('86,2 mi')
  })
})

describe('fmtDataHora', () => {
  it('mostra data e hora no horário de Brasília', async () => {
    const { fmtDataHora } = await import('./mercado')
    expect(fmtDataHora('2026-12-18T17:31:00Z')).toBe('18/12/2026 às 14:31')
    expect(fmtDataHora('2026-12-18T22:35:00Z', true)).toBe('18/12 19:35')
  })
})
