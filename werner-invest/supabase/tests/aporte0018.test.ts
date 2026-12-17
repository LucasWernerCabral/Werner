// Testes da migração 0018 (Aporte Inteligente): parâmetros do titular e histórico de simulações privado e imutável.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1, U2]) })

describe('0018 — Aporte Inteligente', () => {
  it('parâmetros padrão: compatibilidade com as chaves novas e aporte com 1 a 2 ativos', async () => {
    await env.como(U1, async () => {
      const [p] = (await env.db.query<{ parametros_compatibilidade: Record<string, number>; parametros_aporte: Record<string, number> }>(
        'select parametros_compatibilidade, parametros_aporte from public.perfis where id = $1', [U1])).rows
      expect(p.parametros_compatibilidade).toMatchObject({ limite_ativo_pct: 15, limite_aumento_vol_relativo_pct: 10, taxa_b3_pct: 0.03, defasagem_max_pregoes: 3 })
      expect(p.parametros_aporte).toMatchObject({ ativos_preferencial: 1, ativos_maximo: 2, beneficio_minimo_hhi_pct: 10 })
      await expect(env.db.query(`update public.perfis set parametros_aporte = parametros_aporte || '{"ativos_maximo": 3}' where id = $1`, [U1])).rejects.toThrow(/perfis_parametros_aporte/)
    })
  })

  it('simulações: só o dono vê; itens coerentes com o resultado; não podem ser editadas', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.aporte_simulacoes (versao_metodologia, valor, resultado, itens) values ('aporte-v1', 500, 'um_ativo', '[{"ticker":"SINT3","quantidade":10}]')`)
      await expect(env.db.query(`insert into public.aporte_simulacoes (versao_metodologia, valor, resultado, itens) values ('aporte-v1', 500, 'nao_comprar', '[{"ticker":"SINT3"}]')`)).rejects.toThrow(/aporte_itens_coerentes/)
      await expect(env.db.query(`insert into public.aporte_simulacoes (versao_metodologia, valor, resultado, experimental) values ('aporte-v1', 500, 'aportar_rf', false)`)).rejects.toThrow()
      await expect(env.db.query(`update public.aporte_simulacoes set valor = 1`)).rejects.toThrow(/imutavel/)
    })
    await env.como(U2, async () => {
      expect((await env.db.query('select id from public.aporte_simulacoes')).rows).toEqual([])
      await expect(env.db.query(`insert into public.aporte_simulacoes (dono_id, versao_metodologia, valor, resultado) values ($1, 'aporte-v1', 1, 'aportar_rf')`, [U1])).rejects.toThrow()
    })
    await env.como(U1, async () => {
      await env.db.query('delete from public.aporte_simulacoes')
      expect((await env.db.query('select id from public.aporte_simulacoes')).rows).toEqual([])
    })
  })
})
