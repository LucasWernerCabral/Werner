// Testes da migração 0019: reservas por classe (movimentos), situação das simulações e consentimento do assistente.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1, U2]) })
const mov = (classe: string, tipo: string, valor: number, origem = 'aporte') =>
  env.db.query(`insert into public.aporte_reservas_classes (classe, tipo_movimento, valor, origem) values ($1, $2, $3, $4)`, [classe, tipo, valor, origem])
const saldos = async () => Object.fromEntries((await env.db.query<{ classe: string; saldo: string }>('select classe, saldo from public.aporte_reservas_saldos')).rows.map((r) => [r.classe, Number(r.saldo)]))

describe('0019 — reservas por classe', () => {
  it('exige saldo de renda fixa informado, não passa dele e nunca fica negativo', async () => {
    await env.como(U1, async () => {
      await expect(mov('acao', 'reserva', 100)).rejects.toThrow(/saldo de renda fixa/)
      await env.db.query('update public.perfis set saldo_renda_fixa = 1000 where id = $1', [U1])
      await mov('acao', 'reserva', 600); await mov('fii', 'reserva', 300)
      await expect(mov('etf', 'reserva', 200)).rejects.toThrow(/passaria do saldo/)
      await expect(mov('acao', 'utilizacao', 700)).rejects.toThrow(/negativo/)
      await mov('acao', 'utilizacao', 250)
      await expect(mov('acao', 'ajuste', 10)).rejects.toThrow(/reserva_ajuste_manual/)
      await mov('fii', 'ajuste', -50, 'ajuste_manual')
      expect(await saldos()).toEqual({ acao: 350, fii: 250 })
      await expect(env.db.query('delete from public.aporte_reservas_classes')).rejects.toThrow(/imutavel/)
    })
    await env.como(U2, async () => { expect(await saldos()).toEqual({}) })
  })

  it('simulação: só a situação muda, uma vez; consentimento obrigatório para IA externa', async () => {
    await env.como(U1, async () => {
      const [s] = (await env.db.query<{ id: string }>(`insert into public.aporte_simulacoes (versao_metodologia, valor, resultado) values ('aporte-v1', 500, 'aportar_rf') returning id`)).rows
      await expect(env.db.query(`update public.aporte_simulacoes set valor = 1, situacao = 'realizada' where id = $1`, [s.id])).rejects.toThrow(/imutavel/)
      await env.db.query(`update public.aporte_simulacoes set situacao = 'realizada' where id = $1`, [s.id])
      await expect(env.db.query(`update public.aporte_simulacoes set situacao = 'descartada' where id = $1`, [s.id])).rejects.toThrow(/imutavel/)
      const [p] = (await env.db.query<{ assistente_parametros: Record<string, unknown>; parametros_aporte: Record<string, number> }>('select assistente_parametros, parametros_aporte from public.perfis where id = $1', [U1])).rows
      expect(p.assistente_parametros).toMatchObject({ ia_externa: false })
      expect(p.parametros_aporte.custo_fixo_por_ordem).toBe(0)
      await expect(env.db.query(`update public.perfis set assistente_parametros = assistente_parametros || '{"ia_externa": true}' where id = $1`, [U1])).rejects.toThrow(/perfis_assistente_parametros/)
    })
  })
})
