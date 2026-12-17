// Testes da migração 0005 (correção tributária, v0.4.1) num Postgres em memória (PGlite).
import { beforeAll, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
let env: Awaited<ReturnType<typeof criarBanco>>
let c1: string

beforeAll(async () => {
  env = await criarBanco([U1])
  c1 = await env.novaCarteira(U1)
})

const inserir = (cnpj: string | null, excecao: boolean | null = null, ticker = 'ITSA4') => env.como(U1, () => env.db.query(
  `insert into public.proventos (carteira_id, instituicao, ticker, tipo_ativo, tipo_provento, status, data_com,
     data_pagamento_prevista, quantidade_base, valor_unitario, valor_bruto, valor_irrf, cnpj_pagador, excecao_lucros_ate_2025)
   values ($1, 'Banco Inter', $4, 'acao', 'dividendo', 'anunciado', '2026-05-02', '2026-05-20', 100, 1, 100, 0, $2, $3)
   returning id`, [c1, cnpj, excecao, ticker]))

describe('0005 — dividendos (Lei 9.250/1995, art. 6º-A) e FII', () => {
  it('regra de dividendos: 10% sobre o total quando excede, com fundamento e validação registrados', async () => {
    const r = (await env.db.query<{ incidencia_limite: string; fundamento: string; validado_em: string; aplicacao_automatica: boolean }>(
      `select incidencia_limite, fundamento, validado_em::text, aplicacao_automatica from public.aliquotas_ir_proventos where tipo_provento = 'dividendo'`)).rows
    expect(r).toHaveLength(1)
    expect(r[0].incidencia_limite).toBe('total_quando_excede')
    expect(r[0].fundamento).toMatch(/6º-A/)
    expect(r[0].validado_em).toBe('2026-12-16')
  })
  it('FII: 20% com redação da Lei 9.779/1999, isenção com as condições de 10% e 30%; nenhuma automática', async () => {
    const r = (await env.db.query<{ aliquota: string; fundamento: string; condicoes: string; aplicacao_automatica: boolean; validado_em: string }>(
      `select aliquota::text, fundamento, condicoes, aplicacao_automatica, validado_em::text from public.aliquotas_ir_proventos
       where tipo_provento = 'rendimento_fii' order by aliquota`)).rows
    expect(r.map((x) => x.aplicacao_automatica)).toEqual([false, false])
    expect(r[0].condicoes).toMatch(/10% das cotas/)
    expect(r[0].condicoes).toMatch(/30%/)
    expect(r[1].fundamento).toMatch(/9\.779\/1999/)
    expect(r.every((x) => x.validado_em === '2026-12-16')).toBe(true)
  })
  it('CNPJ numérico e alfanumérico válidos são aceitos; dígito errado é recusado', async () => {
    const ok = (await env.db.query<{ a: boolean; b: boolean; c: boolean; d: boolean }>(
      `select public.cnpj_valido('11222333000181') a, public.cnpj_valido('12ABC34501DE35') b,
              public.cnpj_valido('11222333000182') c, public.cnpj_valido('11111111111111') d`)).rows[0]
    expect(ok).toEqual({ a: true, b: true, c: false, d: false })
    await expect(inserir('11222333000181', false)).resolves.toBeTruthy()
    await expect(inserir('11222333000182')).rejects.toThrow(/cnpj_pagador_valido/)
  })
  it('exceção dos lucros até 2025 aceita "não informado" (null)', async () => {
    const id = (await inserir(null, null, 'BBAS3')).rows[0] as { id: string }
    const r = (await env.db.query<{ e: boolean | null }>(`select excecao_lucros_ate_2025 e from public.proventos where id = $1`, [id.id])).rows[0]
    expect(r.e).toBeNull()
  })
})
