import { describe, expect, it } from 'vitest'
import { estimarTaxaB3, type Operacao } from './carteira'
import {
  divergenciaQuantidade, situacaoTributaria, cnpjValido, estimarIRDividendo,
  agendaPorMes, aliquotaVigente, estimarIRRF, quantidadeNaDataCom, resumirProventos, valorBrutoProvento, valorLiquido,
  type AliquotaIR, type Provento, type Recebimento,
} from './proventos'

const REGRAS: AliquotaIR[] = [
  { tipo_provento: 'jcp', tipo_ativo: null, vigencia_inicio: '1996-01-01', vigencia_fim: '2025-12-31', aliquota: '15', limite_mensal_por_fonte: null, fundamento: 'Lei 9.249/1995' },
  { tipo_provento: 'jcp', tipo_ativo: null, vigencia_inicio: '2026-01-01', vigencia_fim: null, aliquota: '17.5', limite_mensal_por_fonte: null, fundamento: 'LC 224/2025' },
  { tipo_provento: 'dividendo', tipo_ativo: null, vigencia_inicio: '2026-01-01', vigencia_fim: null, aliquota: '10', limite_mensal_por_fonte: '50000', fundamento: 'Lei 15.270/2025' },
  { tipo_provento: 'rendimento_fii', tipo_ativo: 'fii', vigencia_inicio: '2023-12-12', vigencia_fim: null, aliquota: '0', limite_mensal_por_fonte: null, fundamento: 'Lei 11.033/2004', aplicacao_automatica: false, condicoes: '100 cotistas…' },
  { tipo_provento: 'rendimento_fii', tipo_ativo: 'fii', vigencia_inicio: '1993-07-01', vigencia_fim: null, aliquota: '20', limite_mensal_por_fonte: null, fundamento: 'Lei 8.668/1993', aplicacao_automatica: false },
]

let n = 0
const op = (o: Partial<Operacao>): Operacao => {
  const r = { id: `o${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao' as const,
    tipo_operacao: 'compra' as const, data: '2026-01-10', quantidade: 100, preco_unitario: 35, taxa_b3: '0', corretagem: 0,
    outras_taxas: 0, origem_taxa_b3: 'estimada' as const, criado_em: `x${n}`, ...o }
  r.taxa_b3 = estimarTaxaB3(r.quantidade, r.preco_unitario).toString()
  return r
}
const prov = (o: Partial<Provento>): Provento => ({
  id: `p${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao', tipo_provento: 'dividendo',
  status: 'recebido', data_anuncio: null, data_com: '2026-03-10', data_ex: null, data_pagamento_prevista: null,
  data_recebimento: null, quantidade_base: 100, valor_unitario: 1, valor_bruto: 100, aliquota_ir: null, valor_irrf: 0,
  outras_deducoes: 0, origem: 'manual', fonte: null, identificador_externo: null, observacoes: null, ...o,
})
const rec = (p: Provento, data: string, bruto: number, irrf = 0): Recebimento =>
  ({ id: `r${++n}`, provento_id: p.id, data_recebimento: data, valor_bruto: bruto, valor_irrf: irrf, outras_deducoes: 0 })

describe('valores do provento', () => {
  it('bruto = quantidade × unitário, arredondado ao centavo', () => {
    expect(valorBrutoProvento(1000, '0.0234567891').toString()).toBe('23.46')
    expect(valorBrutoProvento(3, '0.335').toString()).toBe('1.01')
  })
  it('líquido = bruto − IRRF − deduções', () => {
    expect(valorLiquido({ valor_bruto: '100', valor_irrf: '17.5', outras_deducoes: '0.5' }).toString()).toBe('82')
  })
})

describe('alíquotas por vigência', () => {
  it('JCP 15% até 2025 e 17,5% desde 2026', () => {
    expect(aliquotaVigente(REGRAS, 'jcp', 'acao', '2025-12-31')?.aliquota).toBe('15')
    expect(aliquotaVigente(REGRAS, 'jcp', 'acao', '2026-01-01')?.aliquota).toBe('17.5')
    expect(estimarIRRF(100, aliquotaVigente(REGRAS, 'jcp', 'acao', '2026-05-01'))!.toString()).toBe('17.5')
  })
  it('D-018: FII só tem regras condicionais → "a confirmar", nunca aplicação automática', () => {
    expect(aliquotaVigente(REGRAS, 'rendimento_fii', 'fii', '2026-05-01')).toBeNull()
    const s = situacaoTributaria(REGRAS, 'rendimento_fii', 'fii', '2026-05-01')
    expect(s.tipo).toBe('a_confirmar')
    expect(s.candidatas).toHaveLength(2)
    expect(situacaoTributaria(REGRAS, 'rendimento_etf', 'etf', '2026-05-01').tipo).toBe('sem_regra')
    expect(situacaoTributaria(REGRAS, 'jcp', 'acao', '2026-05-01').tipo).toBe('automatica')
  })
  it('sem regra cadastrada não presume isenção: devolve null', () => {
    expect(aliquotaVigente(REGRAS, 'rendimento_etf', 'etf', '2026-05-01')).toBeNull()
    expect(estimarIRRF(100, null)).toBeNull()
  })
})

const CNPJ_A = '11.222.333/0001-81'
const CNPJ_B = '44555666000181'
describe('dividendos — Lei 9.250/1995, art. 6º-A (Lei 15.270/2025)', () => {
  const r = aliquotaVigente(REGRAS, 'dividendo', 'acao', '2026-05-01')
  const div = (o: Partial<Provento>) => prov({ tipo_provento: 'dividendo', status: 'recebido', excecao_lucros_ate_2025: false, ...o })
  it('CNPJ numérico e alfanumérico com dígitos verificadores', () => {
    expect(cnpjValido(CNPJ_A)).toBe(true)
    expect(cnpjValido('12.ABC.345/01DE-35')).toBe(true) // exemplo oficial da Receita
    expect(cnpjValido('11222333000182')).toBe(false)
    expect(cnpjValido('00000000000000')).toBe(false)
  })
  it('acima de R$ 50 mil: 10% sobre o TOTAL (R$ 60 mil → R$ 6 mil)', () => {
    const e = estimarIRDividendo({ valor_bruto: 60000, data_pagamento: '2026-05-10', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, [])
    expect(e.situacao).toBe('automatica')
    expect(e.irrf!.toString()).toBe('6000')
  })
  it('até R$ 50 mil no mês: zero, mesmo sem CNPJ, se todas as empresas somadas não passam do limite', () => {
    const outros = [div({ id: 'x', ticker: 'BBAS3', valor_bruto: 1000, data_recebimento: '2026-05-02' })]
    const e = estimarIRDividendo({ valor_bruto: 300, data_pagamento: '2026-05-10' }, r, outros)
    expect(e.situacao).toBe('automatica')
    expect(e.irrf!.toString()).toBe('0')
  })
  it('não agrupa por prefixo do código: sem CNPJ e acima do limite somando empresas → a confirmar', () => {
    const outros = [div({ id: 'x', ticker: 'ITSA3', valor_bruto: 45000, data_recebimento: '2026-05-02' })]
    const e = estimarIRDividendo({ valor_bruto: 10000, data_pagamento: '2026-05-10' }, r, outros)
    expect(e.situacao).toBe('a_confirmar')
    expect(e.irrf).toBeNull()
  })
  it('pagadoras diferentes (CNPJ) não se somam', () => {
    const outros = [div({ id: 'x', valor_bruto: 45000, data_recebimento: '2026-05-02', cnpj_pagador: CNPJ_B })]
    const e = estimarIRDividendo({ valor_bruto: 10000, data_pagamento: '2026-05-10', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, outros)
    expect(e.irrf!.toString()).toBe('0')
  })
  it('pagamentos fracionados: recálculo sobre o acumulado, descontando o já retido, entre carteiras e instituições', () => {
    const p1 = div({ id: 'a', valor_bruto: 30000, data_recebimento: '2026-05-05', cnpj_pagador: CNPJ_A, carteira_id: 'c1', valor_irrf: 0 })
    const p2 = div({ id: 'b', valor_bruto: 15000, data_recebimento: '2026-05-12', cnpj_pagador: CNPJ_A, carteira_id: 'c2', instituicao: 'Clear', valor_irrf: 0 })
    // 3º pagamento leva o mês a R$ 55 mil → 10% de 55 mil = 5.500, nada retido antes
    const e3 = estimarIRDividendo({ id: 'c', valor_bruto: 10000, data_pagamento: '2026-05-20', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, [p1, p2])
    expect(e3.irrf!.toString()).toBe('5500')
    const p3 = div({ id: 'c', valor_bruto: 10000, data_recebimento: '2026-05-20', cnpj_pagador: CNPJ_A, valor_irrf: 5500 })
    // 4º pagamento: 10% de 65 mil = 6.500 − 5.500 já retidos = 1.000
    const e4 = estimarIRDividendo({ id: 'd', valor_bruto: 10000, data_pagamento: '2026-05-28', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, [p1, p2, p3])
    expect(e4.irrf!.toString()).toBe('1000')
    // outro mês não entra
    const e5 = estimarIRDividendo({ id: 'e', valor_bruto: 10000, data_pagamento: '2026-06-01', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, [p1, p2, p3])
    expect(e5.irrf!.toString()).toBe('0')
  })
  it('exceção do §3º (lucros até 2025) fica fora; não informada acima do limite → a confirmar', () => {
    const antigo = div({ id: 'a', valor_bruto: 45000, data_recebimento: '2026-05-05', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: true })
    const e = estimarIRDividendo({ valor_bruto: 10000, data_pagamento: '2026-05-10', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: false }, r, [antigo])
    expect(e.irrf!.toString()).toBe('0')
    const ok = estimarIRDividendo({ valor_bruto: 60000, data_pagamento: '2026-05-10', cnpj_pagador: CNPJ_A, excecao_lucros_ate_2025: true }, r, [])
    expect(ok.irrf!.toString()).toBe('0')
    const naoInf = estimarIRDividendo({ valor_bruto: 60000, data_pagamento: '2026-05-10', cnpj_pagador: CNPJ_A }, r, [])
    expect(naoInf.situacao).toBe('a_confirmar')
  })
})

describe('D-021', () => {
  it('sinaliza quando a quantidade informada difere da posição na data-com', () => {
    const ops = [op({ data: '2026-01-10', quantidade: 100 })]
    expect(divergenciaQuantidade(prov({ quantidade_base: 100 }), ops)).toBeNull()
    expect(divergenciaQuantidade(prov({ quantidade_base: 90 }), ops)!.toString()).toBe('-10')
  })
})

describe('quantidade na data-com', () => {
  const ops = [
    op({ data: '2026-01-10', quantidade: 100 }),
    op({ data: '2026-03-10', quantidade: 50, instituicao: 'Clear' }), // compra na própria data-com conta
    op({ data: '2026-03-11', quantidade: 30 }), // depois da data-com não conta
    op({ data: '2026-02-01', tipo_operacao: 'venda', quantidade: 20 }),
  ]
  it('consolidada e por instituição', () => {
    expect(quantidadeNaDataCom(ops, 'TAEE11', '2026-03-10').toString()).toBe('130')
    expect(quantidadeNaDataCom(ops, 'TAEE11', '2026-03-10', 'Banco Inter').toString()).toBe('80')
    expect(quantidadeNaDataCom(ops, 'TAEE11', '2026-03-10', 'Clear').toString()).toBe('50')
    expect(quantidadeNaDataCom(ops, 'BBAS3', '2026-03-10').toString()).toBe('0')
  })
})

describe('resumo da central', () => {
  const hoje = '2026-12-16'
  const a = prov({ instituicao: 'Banco Inter', valor_bruto: 100, data_recebimento: '2026-04-15' })
  const b = prov({ ticker: 'ITSA4', tipo_provento: 'jcp', instituicao: 'Clear', valor_bruto: 200, valor_irrf: 35, data_recebimento: '2026-11-20' })
  const amort = prov({ ticker: 'HGLG11', tipo_ativo: 'fii', tipo_provento: 'amortizacao', valor_bruto: 300, data_recebimento: '2026-06-10' })
  const parcial = prov({ ticker: 'SAPR4', status: 'parcialmente_recebido', valor_bruto: 100, data_pagamento_prevista: '2026-12-20' })
  const anunciado = prov({ ticker: 'BBSE3', status: 'anunciado', valor_bruto: 50, data_pagamento_prevista: '2027-01-10' })
  const estimado = prov({ ticker: 'EGIE3', status: 'estimado', valor_bruto: 70, data_pagamento_prevista: '2027-02-10' })
  const antigo = prov({ ticker: 'CPLE6', valor_bruto: 1000, data_recebimento: '2025-11-30' })
  const recs = [rec(a, '2026-04-15', 100), rec(b, '2026-11-20', 200, 35), rec(amort, '2026-06-10', 300),
    rec(parcial, '2026-12-05', 40), rec(antigo, '2025-11-30', 1000)]
  const r = resumirProventos([a, b, amort, parcial, anunciado, estimado, antigo], recs, hoje)

  it('recebido no ano usa só créditos efetivos e exclui amortização', () => {
    expect(r.recebidoAno.bruto.toString()).toBe('340')
    expect(r.recebidoAno.irrf.toString()).toBe('35')
    expect(r.recebidoAno.liquido.toString()).toBe('305')
    expect(r.capitalDevolvido.bruto.toString()).toBe('300')
  })
  it('média dos últimos 12 meses (jan–dez 2026, sem o crédito de nov/2025)', () => {
    expect(r.media12.toString()).toBe('25.42') // 305 / 12
  })
  it('D-020: média dos 12 meses completos (dez/2025–nov/2026) e bruto separado', () => {
    // completos: abr 100 + nov 165 líquido (dez/26 fica fora; nov/25 também)
    expect(r.medias.completosLiquido.toString()).toBe('22.08') // 265 / 12
    expect(r.medias.completosBruto.toString()).toBe('25') // 300 / 12
    expect(r.medias.movelBruto.toString()).toBe('28.33') // 340 / 12
  })
  it('anunciados e estimados separados, parcial só pelo saldo', () => {
    expect(r.aReceber.map((x) => x.provento.ticker)).toEqual(['SAPR4', 'BBSE3'])
    expect(r.aReceber[0].brutoPendente.toString()).toBe('60')
    expect(r.totalAReceber.toString()).toBe('110')
    expect(r.estimados.map((x) => x.provento.ticker)).toEqual(['EGIE3'])
    expect(r.totalEstimado.toString()).toBe('70')
  })
  it('consolida por instituição e por ano', () => {
    expect(r.porInstituicao.get('Banco Inter')!.liquido.toString()).toBe('1140')
    expect(r.porInstituicao.get('Clear')!.liquido.toString()).toBe('165')
    expect(r.porAno.get('2025')!.liquido.toString()).toBe('1000')
  })
  it('evolução acumulada de 12 meses', () => {
    expect(r.evolucao).toHaveLength(12)
    expect(r.evolucao[11].acumulado.toString()).toBe('305')
  })
  it('agenda por mês ignora cancelados', () => {
    const ag = agendaPorMes([a, anunciado, prov({ status: 'cancelado', data_pagamento_prevista: '2027-01-01' })])
    expect(ag.map(([m, l]) => `${m}:${l.length}`)).toEqual(['2026-04:1', '2027-01:1'])
  })
})
