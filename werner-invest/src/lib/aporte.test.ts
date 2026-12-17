import { describe, expect, it } from 'vitest'
import { METAS_PADRAO, sugerirAporte, type Candidato, type InfoAtivo, type ParametrosAporte } from './aporte'

const sel = (i: Record<string, InfoAtivo>) => Object.fromEntries(Object.entries(i).map(([k, v]) => [k, { ...v, selecionado: v.selecionado ?? true }]))

const base: ParametrosAporte = { valor: 500, reservaMeta: 0, reservaSaldo: 0, saldoRendaFixa: 0, metas: { acao: 50, fii: 50, etf: 0, bdr: 0, rf: 0 }, limitePorAtivo: 100, taxaB3: 0 }
const ativos: Candidato[] = [
  { ticker: 'BBAS3', tipoAtivo: 'acao', quantidade: 10, custo: 250 },
  { ticker: 'TAEE11', tipoAtivo: 'acao', quantidade: 5, custo: 170 },
  { ticker: 'HGLG11', tipoAtivo: 'fii', quantidade: 1, custo: 160 },
]

describe('sugerirAporte (consultivo)', () => {
  it('reserva abaixo da meta: o aporte completa a reserva primeiro, fora das metas', () => {
    const s = sugerirAporte({ ...base, reservaMeta: 10000, reservaSaldo: 9800 }, ativos, sel({ BBAS3: { preco: 25 }, TAEE11: { preco: 34 }, HGLG11: { preco: 160 } }))
    expect(s.reserva).toBe(200)
    expect(s.motivosRendaFixa[0]).toMatch(/Reserva de emergência/)
    expect(s.totalDepois).toBe(s.totalAntes + 300)
    const t = sugerirAporte({ ...base, reservaMeta: 10000, reservaSaldo: 0 }, ativos, sel({ BBAS3: { preco: 25 } }))
    expect(t.reserva).toBe(500); expect(t.itens).toEqual([])
  })
  it('metas padrão aprovadas: 80% renda fixa, 10% ações, 5% FIIs, 5% ETFs', () => {
    expect(METAS_PADRAO).toEqual({ acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 })
  })
  it('ativo não selecionado nunca é sugerido; ETF de renda fixa conta como renda fixa', () => {
    const s = sugerirAporte(base, ativos, { BBAS3: { preco: 25 }, TAEE11: { preco: 34 }, HGLG11: { preco: 160 } })
    expect(s.itens).toEqual([])
    expect(s.excluidos.every((e) => /não selecionado/.test(e.motivo))).toBe(true)
    const r = sugerirAporte({ ...base, metas: { acao: 0, fii: 0, etf: 0, bdr: 0, rf: 100 } },
      [{ ticker: 'IMAB11', tipoAtivo: 'etf', quantidade: 10, custo: 1000, classeEtf: 'renda_fixa' }], { IMAB11: { preco: 100, selecionado: true } })
    expect(r.classes.find((c) => c.classe === 'rf')!.atual).toBe(1000)
  })

  it('exige metas somando 100% e valor positivo', () => {
    expect(() => sugerirAporte({ ...base, metas: METAS_PADRAO, valor: 0 }, ativos, {})).toThrow(/maior que zero/)
    expect(() => sugerirAporte({ ...base, metas: { ...METAS_PADRAO, rf: 10 } }, ativos, {})).toThrow(/100%/)
  })

  it('cobre a classe abaixo da meta e compra cotas inteiras do ativo de menor valor', () => {
    // ações 10×25 + 5×34 = 420; FII 1×160 = 160; total 580 → depois 1080; meta 540 cada: falta ações 120, FII 380
    const s = sugerirAporte(base, ativos, sel({ BBAS3: { preco: 25 }, TAEE11: { preco: 34 }, HGLG11: { preco: 160 } }))
    const fii = s.itens.find((i) => i.ticker === 'HGLG11')!
    expect(fii.quantidade).toBe(2) // 380 → 2 cotas de 160, sobra 60
    const acoes = s.itens.filter((i) => i.classe === 'acao')
    // 120: TAEE11 (170) é menor que BBAS3 (250) → compra TAEE11 até alcançar; 3×34=102 → TAEE 272 > 250? sequência greedy
    expect(acoes.reduce((t, i) => t + i.valor, 0)).toBeLessThanOrEqual(120)
    expect(s.rendaFixa).toBeCloseTo(500 - 320 - acoes.reduce((t, i) => t + i.valor, 0), 2)
    expect(s.motivosRendaFixa.some((m) => /FIIs: sobra/.test(m))).toBe(true)
  })

  it('nunca sugere ativo sem preço, acima do teto ou marcado para não comprar', () => {
    const s = sugerirAporte(base, ativos, sel({ BBAS3: { preco: 30, teto: 28 }, TAEE11: { selecionado: false, preco: 34 }, HGLG11: {} }))
    expect(s.itens.filter((i) => i.classe === 'acao')).toEqual([])
    expect(s.excluidos.map((e) => e.ticker).sort()).toEqual(['BBAS3', 'HGLG11', 'TAEE11'])
    expect(s.excluidos.find((e) => e.ticker === 'TAEE11')!.motivo).toMatch(/não selecionado/)
    expect(s.motivosRendaFixa.some((m) => /não comprar agora/.test(m))).toBe(true)
    expect(s.estimados).toEqual(['HGLG11']) // avaliado pelo custo, sem preço
    expect(s.rendaFixa).toBe(500)
  })

  it('respeita o limite por ativo', () => {
    const s = sugerirAporte({ ...base, limitePorAtivo: 30, metas: { acao: 100, fii: 0, etf: 0, bdr: 0, rf: 0 } }, ativos,
      sel({ BBAS3: { preco: 25 }, TAEE11: { preco: 34 }, HGLG11: { preco: 160 } }))
    // total depois = 420+160+500 = 1080 → limite 324 por ativo
    for (const i of s.itens) {
      const a = ativos.find((x) => x.ticker === i.ticker)!
      expect(a.quantidade * i.preco + i.valor).toBeLessThanOrEqual(324 + 1e-6)
    }
  })

  it('inclui a taxa B3 no custo de cada compra', () => {
    const s = sugerirAporte({ ...base, taxaB3: 0.0003, metas: { acao: 0, fii: 100, etf: 0, bdr: 0, rf: 0 } }, ativos, sel({ HGLG11: { preco: 160 } }))
    const i = s.itens[0]
    expect(i.quantidade).toBe(3)
    expect(i.taxa).toBeCloseTo(0.14, 2)
    expect(s.rendaFixa).toBeCloseTo(500 - 480 - 0.144, 2)
  })
})
