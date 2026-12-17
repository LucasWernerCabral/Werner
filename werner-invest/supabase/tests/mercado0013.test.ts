// Testes da migração 0013 (base pública de dados de mercado, Fase 03).
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const H = 'a'.repeat(64)
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1]) })

async function comoColetor<T>(fn: () => Promise<T>): Promise<T> {
  await env.db.exec('set role coletor_mercado')
  try { return await fn() } finally { await env.db.exec('reset role') }
}

describe('0013 — dados de mercado', () => {
  it('usuário lê, mas não escreve; coletor escreve só nas tabelas de mercado', async () => {
    await comoColetor(async () => {
      await env.db.query(`insert into public.mercado_emissores (cnpj, razao_social, fonte_id, data_referencia, hash_conteudo) values ('00000000000191', 'BANCO DO BRASIL S.A.', 'cvm_cad', '2026-12-16', $1)`, [H])
      await env.db.query(`insert into public.mercado_cotacoes (ticker, data, abertura, maxima, minima, fechamento, fonte_id, data_referencia, hash_conteudo)
        values ('BBAS3', '2026-12-16', 20, 21, 19.5, 20.5, 'b3_cotahist', '2026-12-16', $1)`, [H])
      await expect(env.db.query(`select * from public.carteiras`)).rejects.toThrow(/permission denied/)
      await expect(env.db.query(`delete from public.mercado_cotacoes`)).rejects.toThrow(/permission denied/)
    })
    await env.como(U1, async () => {
      expect((await env.db.query(`select ticker from public.mercado_cotacoes`)).rows).toEqual([{ ticker: 'BBAS3' }])
      await expect(env.db.query(`insert into public.mercado_cotacoes (ticker, data, fechamento, fonte_id, data_referencia, hash_conteudo)
        values ('BBAS3', '2026-12-17', 20, 'b3_cotahist', '2026-12-17', $1)`, [H])).rejects.toThrow(/row-level security/)
      expect((await env.db.query(`update public.mercado_cotacoes set fechamento = 1`)).affectedRows).toBe(0)
    })
  })
  it('cotação incoerente e score definitivo com pouca cobertura são recusados', async () => {
    await comoColetor(async () => {
      await expect(env.db.query(`insert into public.mercado_cotacoes (ticker, data, maxima, minima, fechamento, fonte_id, data_referencia, hash_conteudo)
        values ('BBAS3', '2026-12-16', 19, 21, 20, 'b3_cotahist', '2026-12-16', $1)`, [H])).rejects.toThrow(/cotacao_ohlc/)
      await expect(env.db.query(`insert into public.mercado_scores (ticker, data_referencia, versao_metodologia, score, pesos, cobertura, definitivo)
        values ('BBAS3', '2026-12-16', 'ws-1', 80, '{}', 60, true)`)).rejects.toThrow(/score_definitivo_cobertura/)
    })
  })
  it('uma execução por rotina de cada vez', async () => {
    await comoColetor(async () => {
      await env.db.query(`insert into public.atualizacoes_mercado (rotina, fonte_id) values ('cotacoes', 'b3_cotahist')`)
      await expect(env.db.query(`insert into public.atualizacoes_mercado (rotina, fonte_id) values ('cotacoes', 'b3_cotahist')`)).rejects.toThrow(/atualizacoes_uma_por_rotina/)
      await env.db.query(`update public.atualizacoes_mercado set status = 'sucesso', concluido_em = now()`)
      await env.db.query(`insert into public.atualizacoes_mercado (rotina, fonte_id) values ('cotacoes', 'b3_cotahist')`)
    })
  })
  it('fundamentos sem look-ahead: só a versão já publicada na data', async () => {
    await comoColetor(async () => {
      await env.db.query(`insert into public.mercado_emissores (cnpj, razao_social, fonte_id, data_referencia, hash_conteudo) values ('00000000000191', 'BB', 'cvm_cad', '2026-01-01', $1)`, [H])
      const ins = `insert into public.mercado_fundamentos (cnpj, documento, data_referencia, versao_documento, consolidado, conta, descricao_conta, valor, escala, ordem_exercicio, fonte_id, data_publicacao, hash_conteudo)
        values ('00000000000191', 'DFP', '2025-12-31', $1, true, '3.11', 'Lucro Líquido', $2, 'MIL', 'ÚLTIMO', 'cvm_dfp', $3, '${H}')`
      await env.db.query(ins, [1, 1000, '2026-03-20'])
      await env.db.query(ins, [2, 900, '2026-06-10']) // reapresentação
    })
    await env.como(U1, async () => {
      const em = async (d: string) => (await env.db.query<{ valor: string }>(`select valor from public.fundamentos_em($1)`, [d])).rows.map((r) => Number(r.valor))
      expect(await em('2026-03-01')).toEqual([])
      expect(await em('2026-04-01')).toEqual([1000])
      expect(await em('2026-07-01')).toEqual([900])
    })
  })
})
