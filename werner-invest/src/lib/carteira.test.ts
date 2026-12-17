import { describe, expect, it } from 'vitest'
import {
  calcularCarteira, divergenciasCustodia, estimarTaxaB3, normInstituicao, normTicker, resumirCarteira,
  sugerirTipoAtivo, validarMudanca, type Operacao,
} from './carteira'

let n = 0
const op = (o: Partial<Operacao>): Operacao => {
  const base = { id: `op${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao' as const,
    tipo_operacao: 'compra' as const, data: '2026-01-10', quantidade: 100, preco_unitario: 10, corretagem: 0, outras_taxas: 0,
    origem_taxa_b3: 'estimada' as const, criado_em: `2026-12-16T00:00:${String(n).padStart(2, '0')}Z` }
  const r = { ...base, taxa_b3: '0', ...o }
  if (o.taxa_b3 === undefined) r.taxa_b3 = estimarTaxaB3(r.quantidade, r.preco_unitario).toString()
  return r
}

describe('compras e preço médio', () => {
  it('PM inclui taxas (mesmo caso do engine.js)', () => {
    const { posicoes } = calcularCarteira([op({ preco_unitario: 10 }), op({ preco_unitario: 12, data: '2026-02-10' })])
    expect(posicoes[0].custoTotal.toString()).toBe('2200.66')
    expect(posicoes[0].precoMedio.toFixed(4)).toBe((2200.66 / 200).toFixed(4))
  })
  it('corretagem e outras taxas entram no custo', () => {
    const { posicoes } = calcularCarteira([op({ quantidade: 10, preco_unitario: 50, taxa_b3: 0.15, corretagem: 4.9, outras_taxas: 0.05 })])
    expect(posicoes[0].precoMedio.toString()).toBe('50.51')
  })
  it('sem erro de ponto flutuante', () => {
    const { posicoes } = calcularCarteira([op({ quantidade: 3, preco_unitario: 0.1, taxa_b3: 0 })])
    expect(posicoes[0].custoTotal.toString()).toBe('0.3')
  })
})

describe('vendas', () => {
  const compras = [op({ preco_unitario: 10 }), op({ preco_unitario: 12, data: '2026-02-10' })]
  it('venda parcial não altera o PM e calcula o resultado', () => {
    const r = calcularCarteira([...compras, op({ tipo_operacao: 'venda', quantidade: 50, preco_unitario: 15, data: '2026-03-10' })])
    const antes = calcularCarteira(compras).posicoes[0].precoMedio
    expect(r.posicoes[0].precoMedio.eq(antes)).toBe(true)
    expect(r.posicoes[0].quantidade.toString()).toBe('150')
    // 750 - 0,23 - 50 × 11,0033 = 199,605 → 199,61 (arredondamento comercial)
    expect(r.vendas[0].resultado.toString()).toBe('199.61')
  })
  it('venda total zera a posição', () => {
    const r = calcularCarteira([...compras, op({ tipo_operacao: 'venda', quantidade: 200, preco_unitario: 11, data: '2026-03-10' })])
    expect(r.posicoes[0].quantidade.toString()).toBe('0')
    expect(r.posicoes[0].custoTotal.toString()).toBe('0')
  })
  it('venda acima da posição gera alerta crítico', () => {
    const r = calcularCarteira([op({ tipo_operacao: 'venda', quantidade: 1 })])
    expect(r.alertas.some((a) => a.codigo === 'excesso')).toBe(true)
  })
  it('compra e venda no mesmo dia: compra primeiro e alerta de day trade', () => {
    const r = calcularCarteira([op({ tipo_operacao: 'venda', quantidade: 10 }), op({ quantidade: 10 })])
    expect(r.alertas.map((a) => a.codigo)).toEqual(['day_trade'])
  })
})

describe('instituições', () => {
  const base = [
    op({ id: 'a', quantidade: 100, preco_unitario: 20, instituicao: 'INTER DTVM', data: '2026-01-05' }),
    op({ id: 'b', quantidade: 50, preco_unitario: 26, instituicao: 'Clear', taxa_b3: 0.5, data: '2026-01-06' }),
    op({ id: 'c', tipo_operacao: 'venda', quantidade: 120, preco_unitario: 30, instituicao: 'Banco Inter', data: '2026-02-01' }),
  ]
  it('PM único consolidando Banco Inter e Clear', () => {
    const p = calcularCarteira(base.slice(0, 2)).posicoes[0]
    expect(p.precoMedio.toFixed(6)).toBe(((2000.6 + 1300.5) / 150).toFixed(6))
    expect(Object.keys(p.porInstituicao).sort()).toEqual(['Banco Inter', 'Clear'])
  })
  it('venda acima do que há numa instituição só alerta e baixa das demais', () => {
    const r = calcularCarteira(base)
    expect(r.alertas.some((a) => a.codigo === 'instituicao')).toBe(true)
    expect(r.alertas.some((a) => a.codigo === 'excesso')).toBe(false)
    expect(r.posicoes[0].quantidade.toString()).toBe('30')
    expect(Object.fromEntries(Object.entries(r.posicoes[0].porInstituicao).map(([k, v]) => [k, v.toNumber()]))).toEqual({ Clear: 30 })
  })
  it('resumo por instituição', () => {
    const s = resumirCarteira(calcularCarteira(base.slice(0, 2)).posicoes)
    expect(s.custo.toString()).toBe('3301.1')
    expect(s.porInstituicao['Banco Inter'].plus(s.porInstituicao['Clear']).toFixed(2)).toBe('3301.10')
  })

  describe('edição e exclusão', () => {
    it('exclusão de compra que deixa venda sem lastro é bloqueada', () => {
      expect(validarMudanca(base, base.filter((o) => o.id !== 'b'))).toHaveLength(1)
    })
    it('edição que aumenta a venda além da posição é bloqueada; edição válida passa', () => {
      expect(validarMudanca(base, base.map((o) => (o.id === 'c' ? { ...o, quantidade: 200 } : o)))).toHaveLength(1)
      expect(validarMudanca(base, base.map((o) => (o.id === 'c' ? { ...o, quantidade: 150 } : o)))).toHaveLength(0)
    })
    it('trocar a data da compra para depois da venda é bloqueado', () => {
      expect(validarMudanca(base, base.map((o) => (o.id === 'a' ? { ...o, data: '2026-03-01' } : o)))).toHaveLength(1)
    })
    it('venda acima da instituição mas dentro do consolidado é divergência de custódia (exige confirmação)', () => {
      const antes = base.slice(0, 2)
      expect(divergenciasCustodia(antes, base)).toHaveLength(1)
      expect(validarMudanca(antes, base)).toHaveLength(0)
      const dentro = [...antes, { ...base[2], quantidade: 100 }]
      expect(divergenciasCustodia(antes, dentro)).toHaveLength(0)
    })
    it('recalcula o PM após edição de preço', () => {
      const editado = base.slice(0, 2).map((o) => (o.id === 'a' ? { ...o, preco_unitario: 10, taxa_b3: 0.3 } : o))
      expect(calcularCarteira(editado).posicoes[0].precoMedio.toFixed(4)).toBe(((1000.3 + 1300.5) / 150).toFixed(4))
    })
  })
})

describe('normalização', () => {
  it('ticker fracionário e minúsculas', () => {
    expect(normTicker(' taee11f ')).toBe('TAEE11')
    expect(normTicker('BBAS3 - BANCO DO BRASIL')).toBe('BBAS3')
  })
  it('instituições', () => {
    expect(normInstituicao('INTER DTVM')).toBe('Banco Inter')
    expect(normInstituicao('clear corretora')).toBe('Clear')
  })
  it('sugestão de tipo de ativo', () => {
    expect(sugerirTipoAtivo('BOVA11')).toBe('etf')
    expect(sugerirTipoAtivo('TAEE11')).toBe('acao')
    expect(sugerirTipoAtivo('HGLG11')).toBe('fii')
    expect(sugerirTipoAtivo('AAPL34')).toBe('bdr')
  })
  it('taxa B3 estimada', () => {
    expect(estimarTaxaB3(10, 50).toString()).toBe('0.15')
  })
})
