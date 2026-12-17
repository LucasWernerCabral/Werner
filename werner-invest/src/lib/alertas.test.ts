import { describe, expect, it } from 'vitest'
import { apurarIR } from './apuracaoIR'
import type { Operacao } from './carteira'
import type { Provento } from './proventos'
import { alertaAtivo, diasUteisEntre, gerarAlertas, somarDiasUteis, sincronizarAlertas, type AlertaGravado, type ContextoAlertas, type CarteiraParaAlertas } from './alertas'

let n = 0
const op = (o: Partial<Operacao>): Operacao => ({
  id: `o${++n}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra',
  data: '2026-01-10', quantidade: 1000, preco_unitario: 10, taxa_b3: 0, corretagem: 0, outras_taxas: 0, origem_taxa_b3: 'nota_corretagem',
  criado_em: `t${String(n).padStart(4, '0')}`, ...o,
})
const cart = (o: Partial<CarteiraParaAlertas> = {}): CarteiraParaAlertas => ({ id: 'c', nome: 'Principal', operacoes: [], eventos: [], transferencias: [], proventos: [], recebimentos: [], importacoes: [], ...o })
const perfil = { metas_alocacao: { acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 }, limite_por_ativo: 15, reserva_meta: null, reserva_saldo: null, saldo_renda_fixa: null }
const ctx = (o: Partial<ContextoAlertas> = {}): ContextoAlertas => ({ hoje: '2026-12-17', carteiras: [cart()], meses: [], reversoes: [], perfil, emissorDe: {}, ...o })
const tipos = (c: ContextoAlertas) => gerarAlertas(c).map((a) => a.tipo)

describe('dias úteis', () => {
  it('conta dias úteis com feriados nacionais', () => {
    expect(diasUteisEntre('2026-12-23', '2026-12-28')).toBe(2) // 24 (qui), 25 feriado, 26/27 fim de semana, 28 (seg)
    expect(somarDiasUteis('2026-12-30', 1)).toBe('2027-01-04') // 31/12 e 01/01 sem expediente
    expect(diasUteisEntre('2026-12-28', '2026-12-23')).toBe(-2)
  })
})

describe('gerarAlertas', () => {
  it('sem dados, sem alertas (nada inventado)', () => {
    expect(gerarAlertas(ctx())).toEqual([])
  })
  it('DARF: a vencer nos 5 dias úteis, vencido sem pagamento é crítico, pago some', () => {
    const ops = [op({ quantidade: 3000 }), op({ tipo_operacao: 'venda', data: '2026-11-10', quantidade: 2000, preco_unitario: 12 })]
    const meses = apurarIR(ops)
    expect(meses[0].vencimento).toBe('2026-12-30')
    expect(tipos(ctx({ meses, hoje: '2026-12-17' }))).toEqual([])
    const aVencer = gerarAlertas(ctx({ meses, hoje: '2026-12-23' }))
    expect(aVencer.map((a) => a.tipo)).toEqual(['darf_a_vencer'])
    const venc = gerarAlertas(ctx({ meses, hoje: '2027-01-05' }))
    expect(venc[0].tipo).toBe('darf_vencido'); expect(venc[0].gravidade).toBe('critico')
    const pagos = apurarIR(ops, {}, { controles: [{ mes: '2026-11', darf_pago_valor: '600', darf_pago_data: '2026-12-20' }] })
    expect(tipos(ctx({ meses: pagos, hoje: '2027-01-05' }))).toEqual([])
  })
  it('apuração incompleta: atenção antes do prazo, crítico depois, sem valor definitivo', () => {
    const ops = [op({ quantidade: 3000, data: '2026-11-10' }), op({ tipo_operacao: 'venda', data: '2026-11-10', quantidade: 2000, preco_unitario: 12 })]
    const meses = apurarIR(ops)
    expect(meses[0].situacaoDarf).toBe('nao_definitivo')
    const antes = gerarAlertas(ctx({ meses, hoje: '2026-12-23' })).find((a) => a.tipo === 'darf_a_vencer')!
    expect(antes.gravidade).toBe('atencao'); expect(antes.mensagem).not.toMatch(/R\$/)
    const depois = gerarAlertas(ctx({ meses, hoje: '2027-01-05' })).find((a) => a.tipo === 'darf_vencido')!
    expect(depois.gravidade).toBe('critico')
    expect(depois.mensagem).toBe('O prazo regular de recolhimento desta competência terminou. A apuração está incompleta e pode existir imposto devido. Realize a conferência tributária.')
  })
  it('mês incompleto e transferência em trânsito além do prazo de acompanhamento', () => {
    const ops = [op({ quantidade: 3000, data: '2026-02-10' }), op({ tipo_operacao: 'venda', data: '2026-02-10', quantidade: 2000, preco_unitario: 12 })]
    expect(tipos(ctx({ meses: apurarIR(ops) }))).toContain('ir_incompleto')
    const tr = { id: 't1', carteira_id: 'c', ticker: 'BBAS3', data: '2026-12-01', quantidade: 100, instituicao_origem: 'Banco Inter', instituicao_destino: 'Clear', status: 'em_transito' as const }
    const c = cart({ operacoes: [op({})], transferencias: [tr] })
    expect(tipos(ctx({ carteiras: [c], hoje: '2026-12-07' }))).not.toContain('transito_prolongado') // 4 dias úteis
    expect(tipos(ctx({ carteiras: [c], hoje: '2026-12-17' }))).toContain('transito_prolongado')
  })
  it('provento sem crédito só após a tolerância, com mensagem cuidadosa', () => {
    const p = { id: 'p1', carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_provento: 'dividendo', status: 'anunciado',
      data_anuncio: null, data_com: '2026-11-01', data_ex: null, data_pagamento_prevista: '2026-12-10', data_recebimento: null, quantidade_base: 100,
      valor_unitario: 1, valor_bruto: 100, aliquota_ir: null, valor_irrf: 0, outras_deducoes: 0, origem: 'manual', fonte: null, identificador_externo: null, observacoes: null } as Provento
    expect(tipos(ctx({ carteiras: [cart({ proventos: [p] })], hoje: '2026-12-14' }))).toEqual([]) // até 2 dias úteis
    const a = gerarAlertas(ctx({ carteiras: [cart({ proventos: [p] })], hoje: '2026-12-15' }))
    expect(a[0].tipo).toBe('provento_sem_credito')
    expect(a[0].mensagem).toMatch(/não significa que não foi pago/)
    const rec = { id: 'r1', provento_id: 'p1', data_recebimento: '2026-12-10', valor_bruto: 100, valor_irrf: 0, outras_deducoes: 0 }
    expect(tipos(ctx({ carteiras: [cart({ proventos: [p], recebimentos: [rec] })], hoje: '2026-12-15' }))).not.toContain('provento_sem_credito')
  })
  it('concentração e classes só com saldo de renda fixa informado; reserva abaixo da meta', () => {
    const c = cart({ operacoes: [op({ quantidade: 1000, preco_unitario: 10 }), op({ ticker: 'BBSE3', quantidade: 100, preco_unitario: 10 })] })
    expect(tipos(ctx({ carteiras: [c] }))).toEqual([])
    const p2 = { ...perfil, saldo_renda_fixa: 40000, reserva_meta: 10000, reserva_saldo: 4000 }
    const t = tipos(ctx({ carteiras: [c], perfil: p2, emissorDe: { BBAS3: '00000000000191', BBSE3: '00000000000191' } }))
    expect(t).toContain('concentracao_ativo') // BBAS3 = 10.000 / 51.000 = 19,6%
    expect(t).toContain('concentracao_emissor') // 21,6% > 20%
    expect(t).toContain('classe_fora_meta')
    expect(t).toContain('reserva_abaixo')
  })
  it('reversão com competência afetada gera alerta crítico', () => {
    const a = gerarAlertas(ctx({ reversoes: [{ id: 'rv', importacao_id: 'i', carteira_id: 'c', revertido_em: '2026-12-16T10:00:00Z', primeira_competencia: '2026-03' }] }))
    expect(a[0].tipo).toBe('relatorio_revertido'); expect(a[0].gravidade).toBe('critico')
  })
})

describe('sincronizarAlertas', () => {
  const g = (o: Partial<AlertaGravado>): AlertaGravado => ({ id: 'a1', tipo: 'ir_incompleto', gravidade: 'atencao', titulo: 'T', mensagem: 'M', origem: 'apuracao_ir',
    referencia_id: '2026-02', carteira_id: null, link: '/relatorios', chave_deduplicacao: 'ir_incompleto:2026-02', status: 'aberto', ocorrencias: 1,
    criado_em: 'x', atualizado_em: 'x', lido_em: null, resolvido_em: null, adiado_ate: null, ...o })
  const cand = { tipo: 'ir_incompleto' as const, gravidade: 'atencao' as const, titulo: 'T', mensagem: 'M', origem: 'apuracao_ir', referencia_id: '2026-02',
    carteira_id: null, link: '/relatorios', chave_deduplicacao: 'ir_incompleto:2026-02' }
  it('não duplica, resolve sozinho, reabre e mantém manuais', () => {
    expect(sincronizarAlertas([], [cand], 'agora').inserir).toHaveLength(1)
    expect(sincronizarAlertas([g({ lido_em: 'ontem' })], [cand], 'agora')).toEqual({ inserir: [], atualizar: [] }) // lido continua aberto
    expect(sincronizarAlertas([g({})], [], 'agora').atualizar[0].mudancas).toMatchObject({ status: 'resolvido', resolvido_em: 'agora' })
    const re = sincronizarAlertas([g({ status: 'resolvido', resolvido_em: 'ontem', ocorrencias: 2 })], [cand], 'agora').atualizar[0].mudancas
    expect(re).toMatchObject({ status: 'aberto', resolvido_em: null, lido_em: null, ocorrencias: 3 })
    const man = g({ tipo: 'relatorio_revertido', chave_deduplicacao: 'relatorio_revertido:x', status: 'resolvido', resolvido_em: 'ontem' })
    expect(sincronizarAlertas([man], [{ ...cand, tipo: 'relatorio_revertido', chave_deduplicacao: 'relatorio_revertido:x' }], 'agora').atualizar).toEqual([])
    expect(sincronizarAlertas([{ ...man, status: 'aberto', resolvido_em: null }], [], 'agora').atualizar).toEqual([])
  })
  it('meta de renda atingida não se resolve nem reabre sozinha', () => {
    const meta = g({ tipo: 'meta_atingida', chave_deduplicacao: 'meta_atingida:100', status: 'aberto' })
    expect(sincronizarAlertas([meta], [], 'agora').atualizar).toEqual([])
    expect(sincronizarAlertas([{ ...meta, status: 'resolvido', resolvido_em: 'ontem' }], [{ ...cand, tipo: 'meta_atingida', chave_deduplicacao: 'meta_atingida:100' }], 'agora')).toEqual({ inserir: [], atualizar: [] })
  })
  it('adiado sai do contador até a data', () => {
    expect(alertaAtivo(g({ adiado_ate: '2026-12-20' }), '2026-12-17')).toBe(false)
    expect(alertaAtivo(g({ adiado_ate: '2026-12-20' }), '2026-12-21')).toBe(true)
  })
})
