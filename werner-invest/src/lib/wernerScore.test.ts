import { describe, expect, it } from 'vitest'
import { PESOS_PADRAO, calcularWernerScore, classificarScore } from './wernerScore'
import { taxaB3 } from './custos'

const todas = (n: number) =>
  Object.fromEntries(Object.keys(PESOS_PADRAO).map((k) => [k, n])) as Parameters<typeof calcularWernerScore>[0]

describe('Werner Score', () => {
  it('pesos padrão somam 100', () => {
    expect(Object.values(PESOS_PADRAO).reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('notas iguais resultam na própria nota', () => {
    expect(calcularWernerScore(todas(80))).toBe(80)
  })
  it('aplica os pesos', () => {
    const notas = { ...todas(0), estabilidade: 100 }
    expect(calcularWernerScore(notas)).toBe(25)
  })
  it('recusa pesos que não somam 100', () => {
    expect(() => calcularWernerScore(todas(50), { ...PESOS_PADRAO, setor: 10 })).toThrow()
  })
  it('recusa nota fora da faixa', () => {
    expect(() => calcularWernerScore({ ...todas(50), caixa: 120 })).toThrow()
  })
  it('classifica conforme faixas do PDF', () => {
    expect(classificarScore(95).faixa).toBe('Excelente aderência aos critérios')
    expect(classificarScore(80).faixa).toBe('Alta aderência')
    expect(classificarScore(79.9).faixa).toBe('Aderência moderada')
    expect(classificarScore(60).faixa).toBe('Requer atenção')
    expect(classificarScore(40).faixa).toBe('Baixa aderência')
    expect(classificarScore(39).faixa).toBe('Incompatível com os critérios')
  })
})

describe('Taxa B3', () => {
  it('bate com a tabela do PDF', () => {
    expect(taxaB3(100)).toBe(0.03)
    expect(taxaB3(500)).toBe(0.15)
    expect(taxaB3(1000)).toBe(0.3)
    expect(taxaB3(5000)).toBe(1.5)
    expect(taxaB3(10000)).toBe(3)
  })
})
