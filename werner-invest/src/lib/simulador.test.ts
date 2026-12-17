import { describe, expect, it } from 'vitest'
import { METAS, PADRAO, projetar, taxaLiquidaReal } from './simulador'

const V1 = { ...PADRAO, custos: 15, taxasLiquidas: false, cenarios: [3, 4.5, 5.5, 7] }

describe('simulador — modelo do simulador v1 (taxas brutas, custo 15%)', () => {
  const c = projetar(V1)
  it('taxa líquida real dos cenários', () => {
    expect(c.map((x) => (x.taxaLiquidaReal * 100).toFixed(1))).toEqual(['1.9', '3.2', '4.0', '5.3'])
  })
  it('conservador aos 60: ~R$ 241 mil e ~R$ 628/mês; aportado R$ 156 mil', () => {
    expect(Math.round(c[1].patrimonioFinal / 1000)).toBe(241)
    expect(Math.round(c[1].rendaFinal)).toBe(628)
    expect(Math.round(c[1].totalAportado)).toBe(156000)
  })
  it('metas: R$ 100 aos 40, R$ 250 aos 47, R$ 500 aos 57; aporte para R$ 1.000 ~R$ 796', () => {
    expect(c[1].idadeMeta.slice(0, 3).map((x) => Math.ceil(x!))).toEqual([40, 47, 57])
    expect(Math.round(c[1].aporteNecessario[METAS.indexOf(1000)]!)).toBe(796)
  })
  it('sem reinvestir, o patrimônio cresce menos', () => {
    expect(projetar({ ...V1, reinvestir: false })[1].patrimonioFinal).toBeLessThan(c[1].patrimonioFinal)
  })
  it('custos zerados e IPCA zero: taxa líquida = bruta', () => {
    expect(taxaLiquidaReal(5, { ipca: 0, custos: 0 })).toBeCloseTo(0.05)
  })
})

describe('simulador — padrão aprovado (D-036 revisada)', () => {
  const c = projetar(PADRAO)
  it('cinco cenários de rentabilidade real líquida: -2, 0, 2, 4 e 6%', () => {
    expect(c.map((x) => Math.round(x.taxaLiquidaReal * 1000) / 10)).toEqual([-2, 0, 2, 4, 6])
  })
  it('real zero: patrimônio = soma dos aportes; sem renda perpétua nem aporte necessário', () => {
    expect(Math.round(c[1].patrimonioFinal)).toBe(156000)
    expect(c[1].rendaFinal).toBe(0)
    expect(c[1].aporteNecessario.every((a) => a === null)).toBe(true)
    expect(c[0].patrimonioFinal).toBeLessThan(156000)
  })
  it('aporte fixo nominal acumula menos (em valores de hoje) que o corrigido', () => {
    const fixo = projetar({ ...PADRAO, aporteCorrigido: false })
    expect(fixo[2].patrimonioFinal).toBeLessThan(c[2].patrimonioFinal)
    expect(fixo[2].totalAportado).toBeLessThan(c[2].totalAportado)
  })
})
