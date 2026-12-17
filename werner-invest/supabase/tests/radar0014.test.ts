// Testes da migração 0014 (Radar) e das consultas usadas pelo coleta/werner_coleta/radar_banco.py.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1]) })
async function comoColetor<T>(fn: () => Promise<T>): Promise<T> {
  await env.db.exec('set role coletor_mercado')
  try { return await fn() } finally { await env.db.exec('reset role') }
}

describe('0014 — Radar', () => {
  it('coletor grava execução e resultados (consultas do radar_banco.py); usuário só lê; parâmetros só leitura para o coletor', async () => {
    await comoColetor(async () => {
      const [{ versao, parametros }] = (await env.db.query<{ versao: string; parametros: { defasagem_max_pregoes: number } }>('select versao, parametros from public.radar_parametros where vigente')).rows
      expect(versao).toBe('radar-v1'); expect(parametros.defasagem_max_pregoes).toBe(3)
      await expect(env.db.query(`update public.radar_parametros set vigente = false`)).rejects.toThrow(/permission denied/)
      // consultas de leitura do carregar()
      await env.db.query(`select ticker, data_com, valor_por_cota, situacao, extraordinario from public.proventos_conhecidos_em($1) where data_com > $2 and tipo not in ('amortizacao', 'restituicao_capital')`, ['2026-12-16', '2021-01-01'])
      await env.db.query(`select cnpj, extract(year from data_referencia)::int, conta, valor, escala from public.fundamentos_em($1) where documento = 'DFP' and consolidado and ordem_exercicio = 'ÚLTIMO' and conta in ('3.11', '2.03')`, ['2026-12-16'])
      await env.db.query(`select a.ticker, a.tipo_ativo, e.setor, e.situacao_emissor, a.negociacao_suspensa, a.cnpj_emissor from public.mercado_ativos a left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor where a.fim_negociacao is null or a.fim_negociacao >= $1`, ['2026-11-16'])
      const sqlExec = `insert into public.radar_execucoes (data_referencia, versao_parametros, parametros, fontes, ultimo_pregao, status, observacoes, universo)
        values ($1, $2, $3, $4, $5, $6, $7, $8)
        on conflict (data_referencia, versao_parametros) do update set fontes = excluded.fontes, ultimo_pregao = excluded.ultimo_pregao,
          status = excluded.status, observacoes = excluded.observacoes, universo = excluded.universo returning id`
      const args = ['2026-12-16', 'radar-v1', '{}', '{}', '2026-12-16', 'valido', null, 1]
      const id = (await env.db.query<{ id: number }>(sqlExec, args)).rows[0].id
      expect((await env.db.query<{ id: number }>(sqlExec, args)).rows[0].id).toBe(id) // reexecução no mesmo dia atualiza
      const sqlRes = `insert into public.radar_resultados (execucao_id, ticker, tipo_ativo, situacao, grupos, indicadores, criterios, motivos, sinais)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict (execucao_id, ticker) do update set situacao = excluded.situacao, grupos = excluded.grupos,
          indicadores = excluded.indicadores, criterios = excluded.criterios, motivos = excluded.motivos, sinais = excluded.sinais`
      await env.db.query(sqlRes, [id, 'BBAS3', 'acao', 'elegivel', ['baixa_volatilidade', 'dividendos', 'dividendos_estabilidade'], '{"dy_12m_pct": 4.1}', '[]', [], []])
      await expect(env.db.query(sqlRes, [id, 'XPTO3', 'acao', 'monitoramento', ['dividendos'], '{}', '[]', [], []])).rejects.toThrow(/radar_grupos_so_elegivel/)
    })
    await env.como(U1, async () => {
      expect((await env.db.query<{ status: string }>('select status from public.radar_ultimo')).rows).toEqual([{ status: 'valido' }])
      expect((await env.db.query('select ticker from public.radar_resultados')).rows).toEqual([{ ticker: 'BBAS3' }])
      await expect(env.db.query(`insert into public.radar_execucoes (data_referencia, versao_parametros, parametros, status) values ('2026-12-17', 'radar-v1', '{}', 'valido')`)).rejects.toThrow(/row-level security/)
    })
  })
})
