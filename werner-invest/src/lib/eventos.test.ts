import { describe, expect, it } from 'vitest'
import { calcularCarteira, validarMudanca, type EventoCorporativo, type Operacao, type Transferencia } from './carteira'
import { quantidadeNaDataCom } from './proventos'

let n = 0
const op = (o: Partial<Operacao>): Operacao => ({
  id: `op${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra',
  data: '2026-01-10', quantidade: 100, preco_unitario: 10, taxa_b3: 0, corretagem: 0, outras_taxas: 0, origem_taxa_b3: 'nota_corretagem',
  criado_em: `t${String(n).padStart(4, '0')}`, ...o,
})
const ev = (o: Partial<EventoCorporativo>): EventoCorporativo => ({
  id: `ev${++n}`, carteira_id: 'c', ticker: 'BBAS3', tipo_evento: 'desdobramento', data_com: '2026-03-01',
  proporcao_de: 1, proporcao_para: 2, ...o,
})
const tr = (o: Partial<Transferencia>): Transferencia => ({
  id: `tr${++n}`, carteira_id: 'c', ticker: 'BBAS3', data: '2026-02-01', quantidade: 40,
  instituicao_origem: 'Banco Inter', instituicao_destino: 'Clear', ...o,
})
const pos = (ops: Operacao[], m: Parameters<typeof calcularCarteira>[1]) => calcularCarteira(ops, m).posicoes[0]

describe('eventos corporativos', () => {
  it('desdobramento 1→2 dobra a quantidade e preserva o custo total (PM cai pela metade)', () => {
    const p = pos([op({})], { eventos: [ev({})] })
    expect(p.quantidade.toString()).toBe('200')
    expect(p.custoTotal.toString()).toBe('1000')
    expect(p.precoMedio.toString()).toBe('5')
  })
  it('grupamento 10→1 com frações: arredonda para baixo por instituição; custo fica até o leilão', () => {
    const ops = [op({ quantidade: 105 }), op({ quantidade: 27, instituicao: 'Clear', preco_unitario: 12 })]
    const r = calcularCarteira(ops, { eventos: [ev({ tipo_evento: 'grupamento', proporcao_de: 10, proporcao_para: 1 })] })
    const p = r.posicoes[0]
    expect(p.porInstituicao).toEqual({ 'Banco Inter': expect.anything(), Clear: expect.anything() })
    expect(p.porInstituicao['Banco Inter'].toString()).toBe('10')
    expect(p.porInstituicao.Clear.toString()).toBe('2')
    expect(p.quantidade.toString()).toBe('12')
    expect(p.custoTotal.toString()).toBe('1374') // 1050 + 324, preservado
    expect(p.fracoesPendentes.toString()).toBe('1.2')
    expect(r.alertas.some((a) => a.codigo === 'fracoes')).toBe(true)
  })
  it('grupamento com valor do leilão informado baixa o custo proporcional das frações e gera resultado', () => {
    const r = calcularCarteira([op({ quantidade: 105 })], { eventos: [ev({ tipo_evento: 'grupamento', proporcao_de: 10, proporcao_para: 1, valor_fracoes: 6 })] })
    const p = r.posicoes[0]
    // 10,5 novas exatas; fração 0,5 → custo 1050 × 0,5 / 10,5 = 50
    expect(p.quantidade.toString()).toBe('10')
    expect(p.custoTotal.toString()).toBe('1000')
    expect(p.resultadoRealizado.toString()).toBe('-44')
    expect(r.vendas[0]).toMatchObject({ natureza: 'fracoes' })
  })
  it('bonificação soma ações com o custo atribuído pela empresa (não presume zero)', () => {
    const p = pos([op({ quantidade: 105 })], { eventos: [ev({ tipo_evento: 'bonificacao', proporcao_de: 10, proporcao_para: 1, custo_atribuido_unitario: 4.5 })] })
    expect(p.quantidade.toString()).toBe('115') // 105 + floor(10,5)
    expect(p.custoTotal.toString()).toBe('1095') // 1050 + 10 × 4,5
    expect(p.fracoesPendentes.toString()).toBe('0.5')
  })
  it('venda posterior ao grupamento acima da nova posição é bloqueada', () => {
    const ops = [op({})]
    const m = { eventos: [ev({ tipo_evento: 'grupamento' as const, proporcao_de: 10, proporcao_para: 1 })] }
    const depois = [...ops, op({ tipo_operacao: 'venda', quantidade: 20, data: '2026-04-01' })]
    expect(validarMudanca(ops, depois, m)).toHaveLength(1)
  })
  it('quantidade na data-com de um provento considera o evento anterior', () => {
    expect(quantidadeNaDataCom([op({})], 'BBAS3', '2026-03-10', undefined, { eventos: [ev({})] }).toString()).toBe('200')
    expect(quantidadeNaDataCom([op({})], 'BBAS3', '2026-02-10', undefined, { eventos: [ev({})] }).toString()).toBe('100')
  })
})

describe('transferências de custódia', () => {
  it('movem quantidade entre instituições sem alterar quantidade total, custo, PM ou resultado', () => {
    const antes = pos([op({})], {})
    const depois = calcularCarteira([op({})], { transferencias: [tr({})] })
    const p = depois.posicoes[0]
    expect(p.quantidade.toString()).toBe('100')
    expect(p.custoTotal.toString()).toBe(antes.custoTotal.toString())
    expect(p.precoMedio.toString()).toBe(antes.precoMedio.toString())
    expect(p.resultadoRealizado.toString()).toBe('0')
    expect(p.porInstituicao['Banco Inter'].toString()).toBe('60')
    expect(p.porInstituicao.Clear.toString()).toBe('40')
    expect(depois.vendas).toHaveLength(0)
  })
  it('depois da transferência, vender na instituição de destino não gera divergência', () => {
    const r = calcularCarteira([op({}), op({ tipo_operacao: 'venda', quantidade: 40, instituicao: 'Clear', data: '2026-03-01' })], { transferencias: [tr({})] })
    expect(r.alertas.filter((a) => a.codigo === 'instituicao')).toHaveLength(0)
  })
  it('transferir mais do que a instituição de origem tem gera alerta; mais do que o total é bloqueado', () => {
    const r = calcularCarteira([op({ quantidade: 30 }), op({ quantidade: 70, instituicao: 'XP' })], { transferencias: [tr({})] })
    expect(r.alertas.some((a) => a.codigo === 'transferencia')).toBe(true)
    const r2 = calcularCarteira([op({ quantidade: 30 })], { transferencias: [tr({})] })
    expect(r2.alertas.some((a) => a.codigo === 'excesso')).toBe(true)
  })
})
