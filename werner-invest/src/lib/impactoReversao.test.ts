import { describe, expect, it } from 'vitest'
import { impactoReversao } from './impactoReversao'
import type { Operacao } from './carteira'
import type { Provento } from './proventos'

let n = 0
const op = (o: Partial<Operacao>): Operacao => ({
  id: `o${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra',
  data: '2026-01-10', quantidade: 1000, preco_unitario: 10, taxa_b3: 0, corretagem: 0, outras_taxas: 0, origem_taxa_b3: 'nota_corretagem',
  criado_em: `t${String(n).padStart(4, '0')}`, ...o,
})

describe('impacto da reversão', () => {
  it('mostra posição, provento com quantidade alterada, competências do IR e bloqueios', () => {
    const importada = op({ quantidade: 2000, data: '2026-01-05', preco_unitario: 8 })
    const ops = [importada, op({ quantidade: 1000 }), op({ tipo_operacao: 'venda', quantidade: 2500, preco_unitario: 12, data: '2026-03-10' })]
    const prov = { id: 'p1', carteira_id: 'c', ticker: 'BBAS3', data_com: '2026-02-01', status: 'anunciado' } as unknown as Provento
    const imp = impactoReversao(ops, {}, [prov], [], { operacoes: [importada.id], proventos: [], recebimentos: [] })
    expect(imp.posicoes[0].qtdAntes.toString()).toBe('500')
    expect(imp.proventos[0].antes.toString()).toBe('3000')
    expect(imp.proventos[0].depois.toString()).toBe('1000')
    expect(imp.competencias).toEqual(['2026-03'])
    expect(imp.bloqueios[0]).toMatch(/venda de 2500/)
  })
  it('sem nada a remover, sem impacto', () => {
    const imp = impactoReversao([op({})], {}, [], [], { operacoes: [], proventos: [], recebimentos: [] })
    expect(imp.posicoes).toEqual([]); expect(imp.competencias).toEqual([]); expect(imp.bloqueios).toEqual([])
  })
})
