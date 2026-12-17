// Testes da migração 0020: tabelas do backtesting (separadas das operações reais), idempotência das reservas
// por classe e consentimento completo para IA externa.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1]) })
const HASH = 'a'.repeat(64)
const execucao = (situacao = 'calculado', sinteticos = false) => env.db.query<{ id: string }>(
  `insert into public.backtest_execucoes (estrategia_id, estrategia_versao, versao_motor, hash_execucao, parametros, inicio, fim, situacao, dados_sinteticos)
   values ('cdi', '1', 'bt-v1', $1, '{}', '2024-01-01', '2024-12-31', $2, $3) returning id`, [HASH, situacao, sinteticos])

describe('0020 — backtesting', () => {
  it('estratégias oficiais cadastradas; usuário só lê; resultado não se edita', async () => {
    const ests = (await env.db.query<{ id: string }>('select id from public.backtest_estrategias order by id')).rows.map((r) => r.id)
    expect(ests).toHaveLength(14)
    const [e] = (await execucao()).rows
    await env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'patrimonio_final', 6100)`, [e.id])
    await expect(env.db.query(`update public.backtest_execucoes set situacao = 'nao_calculado' where id = $1`, [e.id])).rejects.toThrow(/backtest_imutavel/)
    await env.como(U1, async () => {
      expect((await env.db.query('select * from public.backtest_metricas')).rows).toHaveLength(1)
      await expect(execucao()).rejects.toThrow(/row-level security/)
    })
  })

  it('sem valor inventado: métrica nula exige motivo; execução não calculada não recebe métrica de resultado; sintético não grava', async () => {
    const [e] = (await execucao('nao_calculado')).rows
    await expect(env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'xirr', null)`, [e.id])).rejects.toThrow(/metrica_sem_valor_tem_motivo/)
    await env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor, motivo) values ($1, 'xirr', null, 'validação crítica')`, [e.id])
    await expect(env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'patrimonio_final', 1)`, [e.id])).rejects.toThrow(/backtest_situacao_coerente/)
    await env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'compras', 3)`, [e.id])
    const [pa] = (await env.db.query<{ id: string }>(`insert into public.backtest_execucoes (estrategia_id, estrategia_versao, versao_motor, hash_execucao, parametros, inicio, fim, situacao)
      values ('cdi', '1', 'bt-v1', $1, '{}', '2024-01-01', '2024-12-31', 'parcialmente_calculado') returning id`, ['c'.repeat(64)])).rows
    await env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'dividendos_media_mensal', 8.25)`, [pa.id])
    await expect(env.db.query(`insert into public.backtest_metricas (execucao_id, metrica, valor) values ($1, 'retorno_acumulado_twr', 0.1)`, [pa.id])).rejects.toThrow(/backtest_situacao_coerente/)
    await expect(env.db.query(`insert into public.backtest_validacoes (execucao_id, nivel, codigo, mensagem) values ($1, 'critica', 'cdi_ausente', 'x')`, [pa.id])).rejects.toThrow(/validacao_escopo_so_critica/)
    await expect(env.db.query(`insert into public.backtest_execucoes (estrategia_id, estrategia_versao, versao_motor, hash_execucao, parametros, inicio, fim, situacao, dados_sinteticos)
      values ('cdi', '1', 'bt-v1', $1, '{}', '2024-01-01', '2024-12-31', 'calculado', true)`, ['b'.repeat(64)])).rejects.toThrow(/dados_sinteticos/)
  })
})

describe('0020 — complementos da v0.15.0', () => {
  it('reserva e utilização são idempotentes por simulação e classe', async () => {
    await env.como(U1, async () => {
      await env.db.query('update public.perfis set saldo_renda_fixa = 5000 where id = $1', [U1])
      const [s] = (await env.db.query<{ id: string }>(`insert into public.aporte_simulacoes (versao_metodologia, valor, resultado) values ('aporte-v1', 500, 'aportar_rf') returning id`)).rows
      const mov = (tipo: string) => env.db.query(`insert into public.aporte_reservas_classes (classe, tipo_movimento, valor, origem, simulacao_id) values ('acao', $1, 100, 'aporte', $2)`, [tipo, s.id])
      await env.db.query(`insert into public.aporte_reservas_classes (classe, tipo_movimento, valor, origem) values ('acao', 'reserva', 300, 'aporte')`)
      await mov('reserva')
      await expect(mov('reserva')).rejects.toThrow(/aporte_reservas_idempotencia/)
      await mov('utilizacao')
      await expect(mov('utilizacao')).rejects.toThrow(/aporte_reservas_idempotencia/)
    })
  })

  it('IA externa exige consentimento completo e não revogado', async () => {
    await env.como(U1, async () => {
      const upd = (j: string) => env.db.query(`update public.perfis set assistente_parametros = assistente_parametros || $1::jsonb where id = $2`, [j, U1])
      const [p] = (await env.db.query<{ assistente_parametros: Record<string, unknown> }>('select assistente_parametros from public.perfis where id = $1', [U1])).rows
      expect(p.assistente_parametros).toMatchObject({ ia_externa: false, fornecedor: null, versao_termo: null, revogado_em: null })
      await expect(upd('{"ia_externa": true, "consentimento_em": "2026-12-17"}')).rejects.toThrow(/perfis_assistente_parametros/)
      const completo = '{"ia_externa": true, "consentimento_em": "2026-12-17", "fornecedor": "X", "finalidade": "responder perguntas", "versao_termo": "1"}'
      await upd(completo)
      await expect(upd('{"revogado_em": "2026-12-18"}')).rejects.toThrow(/perfis_assistente_parametros/)
      await upd('{"ia_externa": false, "revogado_em": "2026-12-18"}')
    })
  })
})
