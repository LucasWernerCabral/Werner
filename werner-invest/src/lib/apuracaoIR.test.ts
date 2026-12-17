import { describe, expect, it } from 'vitest'
import { apurarIR, auxiliarAnual, diaUtil, feriadosNacionais, paraCSV, vencimentoDarf } from './apuracaoIR'
import type { Operacao } from './carteira'
import type { Provento, Recebimento } from './proventos'

let n = 0
const op = (o: Partial<Operacao>): Operacao => ({
  id: `o${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra',
  data: '2026-01-10', quantidade: 1000, preco_unitario: 10, taxa_b3: 0, corretagem: 0, outras_taxas: 0, origem_taxa_b3: 'nota_corretagem',
  criado_em: `t${String(n).padStart(4, '0')}`, ...o,
})
const venda = (o: Partial<Operacao>) => op({ tipo_operacao: 'venda', data: '2026-02-10', ...o })

describe('apuração mensal', () => {
  it('ações: vendas até R$ 20 mil no mês → ganho isento, sem DARF', () => {
    const [m] = apurarIR([op({}), venda({ quantidade: 1000, preco_unitario: 15 })])
    expect(m.vendasAcoes.toString()).toBe('15000')
    expect(m.isentoAcoes).toBe(true)
    expect(m.ganhoIsento.toString()).toBe('5000')
    expect(m.imposto.toString()).toBe('0')
  })
  it('ações: vendas acima de R$ 20 mil → 15% sobre o ganho, menos IRRF de 0,005%', () => {
    const ops = [op({ quantidade: 2000 }), venda({ quantidade: 2000, preco_unitario: 12 })]
    // vendas 24.000; ganho 4.000; IR 600; IRRF estimado 1,20 — só compensa quando o retido é informado (A.5)
    const [m] = apurarIR(ops)
    expect(m.isentoAcoes).toBe(false)
    expect(m.imposto.toString()).toBe('600')
    expect(m.irrfEstimado.toString()).toBe('1.2')
    expect(m.irrfRetido).toBeNull()
    expect(m.darf.toString()).toBe('600')
    expect(m.situacaoDarf).toBe('a_pagar')
    expect(m.vencimento).toBe('2026-03-31')
    const [m2] = apurarIR(ops, {}, { controles: [{ mes: '2026-02', irrf_retido: '1.20', darf_pago_valor: '598.80', darf_pago_data: '2026-03-20' }] })
    expect(m2.darf.toString()).toBe('598.8')
    expect(m2.situacaoDarf).toBe('pago')
  })
  it('ETF e BDR não têm isenção; FII paga 20% e só compensa com FII', () => {
    const ms = apurarIR([
      op({ ticker: 'BOVA11', tipo_ativo: 'etf', quantidade: 10, preco_unitario: 100 }),
      op({ ticker: 'HGLG11', tipo_ativo: 'fii', quantidade: 10, preco_unitario: 100 }),
      venda({ ticker: 'BOVA11', tipo_ativo: 'etf', quantidade: 10, preco_unitario: 110 }), // +100
      venda({ ticker: 'HGLG11', tipo_ativo: 'fii', quantidade: 10, preco_unitario: 90 }), // −100
    ])
    expect(ms[0].base.comum.toString()).toBe('100')
    expect(ms[0].imposto.toString()).toBe('15')
    expect(ms[0].prejuizoAcumulado.fii.toString()).toBe('100')
  })
  it('prejuízo compensa ganhos futuros da mesma categoria', () => {
    const ms = apurarIR([
      op({ quantidade: 3000 }),
      venda({ quantidade: 2500, preco_unitario: 9, data: '2026-02-10' }), // −2.500, vendas 22.500
      venda({ quantidade: 500, preco_unitario: 50, data: '2026-03-10' }), // +20.000, vendas 25.000
    ])
    expect(ms[0].prejuizoAcumulado.comum.toString()).toBe('2500')
    expect(ms[1].base.comum.toString()).toBe('17500')
    expect(ms[1].prejuizoAcumulado.comum.toString()).toBe('0')
  })
  it('prejuízo de ações em mês isento também é compensável (regra a confirmar)', () => {
    const ms = apurarIR([op({ quantidade: 3000 }), venda({ quantidade: 1000, preco_unitario: 8 }), venda({ quantidade: 2000, preco_unitario: 12, data: '2026-03-10' })])
    expect(ms[0].isentoAcoes).toBe(true)
    expect(ms[0].prejuizoAcumulado.comum.toString()).toBe('2000')
    expect(ms[1].base.comum.toString()).toBe('2000')
  })
  it('DARF abaixo de R$ 10 passa para o mês seguinte', () => {
    const ms = apurarIR([
      op({ ticker: 'BOVA11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 100 }),
      venda({ ticker: 'BOVA11', tipo_ativo: 'etf', quantidade: 10, preco_unitario: 105 }), // +50 → 7,50
      venda({ ticker: 'BOVA11', tipo_ativo: 'etf', quantidade: 10, preco_unitario: 105, data: '2026-03-10' }), // +50 → 7,50
    ])
    expect(ms[0].darf.toString()).toBe('0')
    expect(ms[1].darfAnterior.toString()).toBe('7.5')
    expect(ms[1].darf.toString()).toBe('15')
  })
  it('marca meses com day trade para conferência', () => {
    const ms = apurarIR([op({}), op({ data: '2026-02-10' }), venda({ quantidade: 100 })])
    expect(ms[0].dayTrade).toBe(true)
  })
  it('vencimento cai no último dia útil do mês seguinte', () => {
    expect(vencimentoDarf('2026-04')).toBe('2026-05-29') // 31/05/2026 é domingo
  })
})

describe('auxiliar anual', () => {
  it('bens em 31/12, ganhos isentos e proventos por tipo', () => {
    const ops = [op({}), venda({ quantidade: 500, preco_unitario: 12 }), op({ data: '2027-01-05' })]
    const prov = (o: Partial<Provento>): Provento => ({ id: `p${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao',
      tipo_provento: 'dividendo', status: 'recebido', data_anuncio: null, data_com: '2026-03-01', data_ex: null, data_pagamento_prevista: null,
      data_recebimento: '2026-04-01', quantidade_base: 500, valor_unitario: 1, valor_bruto: 500, aliquota_ir: null, valor_irrf: 0, outras_deducoes: 0,
      origem: 'manual', fonte: null, identificador_externo: null, observacoes: null, ...o })
    const p1 = prov({}); const p2 = prov({ tipo_provento: 'jcp', valor_bruto: 100, valor_irrf: 17.5 })
    const recs: Recebimento[] = [
      { id: 'r1', provento_id: p1.id, data_recebimento: '2026-04-01', valor_bruto: 500, valor_irrf: 0, outras_deducoes: 0 },
      { id: 'r2', provento_id: p2.id, data_recebimento: '2026-05-01', valor_bruto: 100, valor_irrf: 17.5, outras_deducoes: 0 },
    ]
    const a = auxiliarAnual(2026, ops, {}, [p1, p2], recs)
    expect(a.bens).toHaveLength(1)
    expect(a.bens[0].quantidade.toString()).toBe('500')
    expect(a.bens[0].custo.toString()).toBe('5000')
    expect(a.ganhosIsentos.toString()).toBe('1000')
    expect(a.dividendos[0].liquido.toString()).toBe('500')
    expect(a.jcp[0]).toMatchObject({ tipo: 'jcp' })
    expect(a.jcp[0].liquido.toString()).toBe('82.5')
  })
  it('CSV protege texto que parece fórmula', () => {
    expect(paraCSV([['=1+1', 2.5]])).toBe("\uFEFF'=1+1;2,5")
  })
})

describe('revisão v0.8.0 (ChatGPT A.1–A.7, D-031, D-032)', () => {
  it('calendário: feriados nacionais e móveis; vencimento pula feriado', () => {
    const f = feriadosNacionais(2026)
    for (const d of ['2026-02-16', '2026-02-17', '2026-04-03', '2026-06-04', '2026-11-20', '2026-04-21']) expect(f.has(d)).toBe(true)
    expect(diaUtil('2026-04-03')).toBe(false)
    // março/2026 → vence em 30/04/2026 (quinta); fevereiro/2027: 31/03/2027 é quarta, mas 26/03/2027 é Sexta Santa (não afeta)
    expect(vencimentoDarf('2026-03')).toBe('2026-04-30')
    // outubro/2027 → 30/11/2027 (terça)
    expect(vencimentoDarf('2027-10')).toBe('2027-11-30')
  })
  it('ETF de renda fixa sai da apuração; ETF sem classe deixa o mês incompleto', () => {
    const ops = [op({ ticker: 'IMAB11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 100 }), venda({ ticker: 'IMAB11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 110 })]
    const [semClasse] = apurarIR(ops)
    expect(semClasse.situacao).toBe('incompleta')
    expect(semClasse.situacaoDarf).toBe('nao_definitivo')
    const [rf] = apurarIR(ops, {}, { classesEtf: { IMAB11: 'renda_fixa' } })
    expect(rf.situacao).toBe('completa')
    expect(rf.imposto.toString()).toBe('0')
    expect(rf.etfRendaFixa.toString()).toBe('11000')
    const [rv] = apurarIR(ops, {}, { classesEtf: { IMAB11: 'renda_variavel' } })
    expect(rv.imposto.toString()).toBe('150')
  })
  it('saldo fiscal inicial: prejuízo de antes do app compensa; meses anteriores ficam de fora', () => {
    const ops = [op({ quantidade: 3000 }), venda({ quantidade: 1000, preco_unitario: 5, data: '2026-01-20' }), venda({ quantidade: 2000, preco_unitario: 12, data: '2026-03-10' })]
    const ms = apurarIR(ops, {}, { saldoInicial: { competencia_inicial: '2026-02', prejuizo_comum: 1000, prejuizo_fii: 0, darf_acumulado: 5, irrf_a_compensar: 0 } })
    expect(ms.map((x) => x.mes)).toEqual(['2026-03'])
    expect(ms[0].base.comum.toString()).toBe('3000') // 4.000 − 1.000
    expect(ms[0].darf.toString()).toBe('455') // 450 + 5 acumulado
  })
  it('possível day trade (mesmo dia e instituição) deixa o mês e os seguintes sem DARF definitivo', () => {
    const ms = apurarIR([op({ quantidade: 3000, data: '2026-02-10' }), venda({ quantidade: 2000, preco_unitario: 12, data: '2026-02-10' }),
      venda({ quantidade: 1000, preco_unitario: 30, data: '2026-03-10' })])
    expect(ms[0].situacao).toBe('incompleta')
    expect(ms[0].pendencias[0]).toMatch(/possível day trade em Banco Inter/)
    expect(ms[1].situacao).toBe('completa')
    expect(ms[1].dependeDeIncompleto).toBe(true)
    expect(ms[1].situacaoDarf).toBe('nao_definitivo')
    // mesma data em instituições diferentes não é day trade
    const outro = apurarIR([op({ quantidade: 3000, data: '2026-01-10' }), op({ quantidade: 10, data: '2026-02-10', instituicao: 'Clear' }), venda({ quantidade: 2000, preco_unitario: 12, data: '2026-02-10' })])
    expect(outro[0].situacao).toBe('completa')
  })
  it('frações: natureza a confirmar fica fora da base; data do crédito define a competência', () => {
    const ev = { id: 'e1', carteira_id: 'c', ticker: 'BBAS3', tipo_evento: 'bonificacao' as const, data_com: '2026-03-10', proporcao_de: 10, proporcao_para: 1,
      custo_atribuido_unitario: 5, valor_fracoes: '40', data_credito_fracoes: '2026-04-15' }
    const ops = [op({ quantidade: 105 })]
    const [m] = apurarIR(ops, { eventos: [ev] })
    expect(m.mes).toBe('2026-04')
    expect(m.situacao).toBe('incompleta')
    expect(m.fracoesAConfirmar.toString()).toBe('37.5') // 0,5 × 5 = 2,50 de custo
    expect(m.resultado.comum.toString()).toBe('0')
    const [prov] = apurarIR(ops, { eventos: [{ ...ev, natureza_fiscal_fracoes: 'tributavel_comum' }] })
    expect(prov.situacao).toBe('incompleta') // sem data da alienação: competência provisória
    const [t] = apurarIR(ops, { eventos: [{ ...ev, natureza_fiscal_fracoes: 'tributavel_comum', data_alienacao_fracoes: '2026-04-14' }] })
    expect(t.situacao).toBe('completa')
    expect(t.resultado.comum.toString()).toBe('37.5')
    expect(t.vendasAcoes.toString()).toBe('0') // fora do limite de R$ 20 mil
  })
  it('ordem incerta: venda entre a data-com e a efetivação pede conferência', () => {
    const ev = { id: 'e2', carteira_id: 'c', ticker: 'BBAS3', tipo_evento: 'desdobramento' as const, data_com: '2026-03-10', data_efetivacao: '2026-03-13', proporcao_de: 1, proporcao_para: 2 }
    const ms = apurarIR([op({ quantidade: 100 }), venda({ quantidade: 50, preco_unitario: 12, data: '2026-03-12' })], { eventos: [ev] })
    expect(ms[0].situacao).toBe('incompleta')
    expect(ms[0].pendencias.join(' ')).toMatch(/efetivação do desdobramento/)
  })
  it('calendário: 31/12 sem expediente bancário; vencimento oficial da Agenda prevalece', () => {
    expect(feriadosNacionais(2026)).toContain('2026-12-31')
    expect(vencimentoDarf('2026-11')).toBe('2026-12-30')
    const ops = [op({ quantidade: 3000 }), venda({ quantidade: 2000, preco_unitario: 12, data: '2026-02-10' })]
    const [m] = apurarIR(ops, {}, { controles: [{ mes: '2026-02', vencimento_oficial: '2026-04-01' }] })
    expect(m.vencimento).toBe('2026-04-01')
    expect(m.vencimentoOficial).toBe(true)
    const [c] = apurarIR(ops)
    expect(c.vencimentoOficial).toBe(false)
  })
  it('ETF de renda fixa: IR retido informado fica em controle separado', () => {
    const ops = [op({ ticker: 'IMAB11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 100 }), venda({ ticker: 'IMAB11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 110 })]
    const [m] = apurarIR(ops, {}, { classesEtf: { IMAB11: 'renda_fixa' }, controles: [{ mes: '2026-02', ir_etf_rf_retido: '150' }] })
    expect(m.irEtfRfRetido?.toString()).toBe('150')
    expect(m.darf.toString()).toBe('0')
  })
  it('frações: FII, exclusiva na fonte e "outro" seguem cada uma seu caminho', () => {
    const base = { id: 'e3', carteira_id: 'c', tipo_evento: 'bonificacao' as const, data_com: '2026-03-10', proporcao_de: 10, proporcao_para: 1,
      custo_atribuido_unitario: 5, valor_fracoes: '40', data_credito_fracoes: '2026-04-15', data_alienacao_fracoes: '2026-04-13' }
    const fii = [op({ ticker: 'HGLG11', tipo_ativo: 'fii', quantidade: 105 })]
    const [f] = apurarIR(fii, { eventos: [{ ...base, ticker: 'HGLG11', natureza_fiscal_fracoes: 'alienacao_fii' }] })
    expect(f.situacao).toBe('completa')
    expect(f.resultado.fii.toString()).toBe('37.5')
    const acoes = [op({ quantidade: 105 })]
    const [x] = apurarIR(acoes, { eventos: [{ ...base, ticker: 'BBAS3', natureza_fiscal_fracoes: 'exclusiva_fonte' }] })
    expect(x.situacao).toBe('completa')
    expect(x.fracoesExclusivas.toString()).toBe('37.5')
    expect(x.resultado.comum.toString()).toBe('0')
    const [o] = apurarIR(acoes, { eventos: [{ ...base, ticker: 'BBAS3', natureza_fiscal_fracoes: 'outro' }] })
    expect(o.situacao).toBe('incompleta')
  })
  it('frações: isenção de R$ 20 mil só para ações (não BDR/unit); competência pela data da alienação', () => {
    const base = { id: 'e4', carteira_id: 'c', tipo_evento: 'bonificacao' as const, data_com: '2026-03-10', proporcao_de: 10, proporcao_para: 1,
      custo_atribuido_unitario: 5, valor_fracoes: '40', data_credito_fracoes: '2026-05-04', natureza_fiscal_fracoes: 'isenta_acoes' as const }
    const [b] = apurarIR([op({ ticker: 'AAPL34', tipo_ativo: 'bdr', quantidade: 105 })], { eventos: [{ ...base, ticker: 'AAPL34' }] })
    expect(b.situacao).toBe('incompleta'); expect(b.pendencias[0]).toMatch(/BDR não recebe a isenção/)
    const [u] = apurarIR([op({ ticker: 'TAEE11', quantidade: 105 })], { eventos: [{ ...base, ticker: 'TAEE11' }] })
    expect(u.situacao).toBe('incompleta'); expect(u.pendencias[0]).toMatch(/unit/)
    const [a] = apurarIR([op({ quantidade: 105 })], { eventos: [{ ...base, ticker: 'BBAS3', data_alienacao_fracoes: '2026-04-28' }] })
    expect(a.mes).toBe('2026-04'); expect(a.situacao).toBe('completa'); expect(a.ganhoIsento.toString()).toBe('37.5')
    const [c] = apurarIR([op({ quantidade: 105 })], { eventos: [{ ...base, ticker: 'BBAS3' }] })
    expect(c.mes).toBe('2026-05'); expect(c.situacao).toBe('incompleta'); expect(c.pendencias.join(' ')).toMatch(/competência provisória/)
    // classificação oficial prevalece sobre o código terminado em 11
    const [naoUnit] = apurarIR([op({ ticker: 'TAEE11', quantidade: 105 })], { eventos: [{ ...base, ticker: 'TAEE11', data_alienacao_fracoes: '2026-04-28' }] }, { units: { TAEE11: false } })
    expect(naoUnit.situacao).toBe('completa')
  })
  it('ETF de renda fixa: retenções por venda somam no mês; venda sem retenção fica sinalizada', () => {
    const v1 = op({ ticker: 'IMAB11', tipo_ativo: 'etf', tipo_operacao: 'venda', data: '2026-02-10', quantidade: 50, preco_unitario: 110 })
    const v2 = op({ ticker: 'IMAB11', tipo_ativo: 'etf', tipo_operacao: 'venda', data: '2026-02-20', quantidade: 50, preco_unitario: 110 })
    const ops = [op({ ticker: 'IMAB11', tipo_ativo: 'etf', quantidade: 100, preco_unitario: 100 }), v1, v2]
    const ret = { id: 'r', data: '2026-02-10', instituicao: 'Banco Inter', ticker: 'IMAB11', operacao_ids: [v1.id], valor_alienacao: 5500, custo: 5000, resultado: 500, irrf: 75, situacao: 'confirmado' as const }
    const [m] = apurarIR(ops, {}, { classesEtf: { IMAB11: 'renda_fixa' }, retencoesEtfRf: [ret] })
    expect(m.irEtfRfRetido?.toString()).toBe('75')
    expect(m.vendasEtfRfSemRetencao.map((v) => v.id)).toEqual([v2.id])
    expect(m.darf.toString()).toBe('0')
  })
})
