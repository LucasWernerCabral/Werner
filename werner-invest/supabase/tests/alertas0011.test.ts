// Testes da migração 0011 (alertas, retenções de ETF de renda fixa por venda, justificativa das frações).
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>

beforeEach(async () => { env = await criarBanco([U1, U2]) })

describe('0011 — alertas', () => {
  it('deduplica pela chave, exige resolução coerente, não adia crítico e isola por titular', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.alertas (tipo, gravidade, titulo, mensagem, origem, chave_deduplicacao, link)
        values ('darf_vencido', 'critico', 'DARF vencido', 'Sem pagamento registrado', 'apuracao_ir', 'darf_vencido:2026-10', '/relatorios')`)
      await expect(env.db.query(`insert into public.alertas (tipo, gravidade, titulo, mensagem, origem, chave_deduplicacao)
        values ('darf_vencido', 'critico', 'x', 'y', 'apuracao_ir', 'darf_vencido:2026-10')`)).rejects.toThrow(/duplicate|unique/)
      await expect(env.db.query(`update public.alertas set adiado_ate = now() + interval '1 day'`)).rejects.toThrow(/alerta_adiamento/)
      await expect(env.db.query(`update public.alertas set status = 'resolvido'`)).rejects.toThrow(/alerta_resolucao/)
      await env.db.query(`update public.alertas set status = 'resolvido', resolvido_em = now(), lido_em = now()`)
      await expect(env.db.query(`insert into public.alertas (tipo, gravidade, titulo, mensagem, origem, chave_deduplicacao, link)
        values ('meta_atingida', 'info', 'a', 'b', 'x', 'k', 'https://exemplo.com')`)).rejects.toThrow(/link/)
      const p = (await env.db.query<{ parametros_alertas: Record<string, number> }>(`select parametros_alertas from public.perfis`)).rows[0]
      expect(p.parametros_alertas.dias_transito).toBe(5)
    })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.alertas`)).rows).toHaveLength(0)
      const c1 = (await env.db.query(`select 1`)).rows
      expect(c1).toHaveLength(1)
    })
  })
  it('alerta não aceita carteira de outro titular', async () => {
    const c = await env.novaCarteira(U1)
    await env.como(U2, async () => {
      await expect(env.db.query(`insert into public.alertas (carteira_id, tipo, gravidade, titulo, mensagem, origem, chave_deduplicacao)
        values ($1, 'reserva_abaixo', 'atencao', 'a', 'b', 'x', 'k')`, [c])).rejects.toThrow()
    })
  })
})

describe('0011 — retenções de ETF de renda fixa e frações', () => {
  it('uma retenção cobre várias vendas; a mesma venda não entra em duas', async () => {
    const c = await env.novaCarteira(U1)
    await env.como(U1, async () => {
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'IMAB11', 'etf', 'compra', '2026-01-10', 100, 100)`, [c])
      const vs = (await env.db.query<{ id: string }>(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'IMAB11', 'etf', 'venda', '2026-02-10', 30, 110), ($1, 'Banco Inter', 'IMAB11', 'etf', 'venda', '2026-02-10', 20, 110) returning id`, [c])).rows
      const r = (await env.db.query<{ id: string }>(`insert into public.retencoes_etf_rf (data, instituicao, ticker, valor_alienacao, custo, resultado, irrf, aliquota, situacao)
        values ('2026-02-10', 'Banco Inter', 'IMAB11', 5500, 5000, 500, 75, 15, 'confirmado') returning id`)).rows[0]
      for (const v of vs) await env.db.query(`insert into public.retencoes_etf_rf_operacoes values ($1, $2)`, [r.id, v.id])
      const r2 = (await env.db.query<{ id: string }>(`insert into public.retencoes_etf_rf (data, instituicao, ticker, valor_alienacao, custo, resultado, irrf)
        values ('2026-02-10', 'Banco Inter', 'IMAB11', 1, 1, 0, 0) returning id`)).rows[0]
      await expect(env.db.query(`insert into public.retencoes_etf_rf_operacoes values ($1, $2)`, [r2.id, vs[0].id])).rejects.toThrow(/duplicate|unique/)
      await expect(env.db.query(`insert into public.retencoes_etf_rf (data, instituicao, ticker, valor_alienacao, custo, resultado, irrf, aliquota)
        values ('2026-02-10', 'Banco Inter', 'IMAB11', 1, 1, 0, 0, 17)`)).rejects.toThrow()
      // 0012: 22,5% não é alíquota do regime de ETF de renda fixa; "divergente" é aceito
      await expect(env.db.query(`insert into public.retencoes_etf_rf (data, instituicao, ticker, valor_alienacao, custo, resultado, irrf, aliquota)
        values ('2026-02-10', 'Banco Inter', 'IMAB11', 1, 1, 0, 0, 22.5)`)).rejects.toThrow(/aliquota/)
      await env.db.query(`insert into public.retencoes_etf_rf (data, instituicao, ticker, valor_alienacao, custo, resultado, irrf, aliquota, situacao)
        values ('2026-02-10', 'Banco Inter', 'IMAB11', 1, 1, 0, 0, 25, 'divergente')`)
      await expect(env.db.query(`insert into public.ativos (ticker, tipo_ativo, unit) values ('HGLG11', 'fii', true)`)).rejects.toThrow(/ativos_unit_so_acao/)
    })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.retencoes_etf_rf`)).rows).toHaveLength(0)
    })
  })
  it('natureza fiscal das frações fora de "a confirmar" exige justificativa', async () => {
    const c = await env.novaCarteira(U1)
    await env.como(U1, async () => {
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'BBAS3', 'acao', 'compra', '2026-01-10', 105, 10)`, [c])
      await expect(env.db.query(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, proporcao_de, proporcao_para, custo_atribuido_unitario, natureza_fiscal_fracoes)
        values ($1, 'BBAS3', 'bonificacao', '2026-03-10', 10, 1, 5, 'isenta_acoes')`, [c])).rejects.toThrow(/evento_natureza_justificada/)
      await env.db.query(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, proporcao_de, proporcao_para, custo_atribuido_unitario,
        natureza_fiscal_fracoes, justificativa_natureza_fracoes, data_alienacao_fracoes) values ($1, 'BBAS3', 'bonificacao', '2026-03-10', 10, 1, 5, 'isenta_acoes', 'Aviso aos acionistas de 01/03', '2026-04-02')`, [c])
    })
  })
})
