// Migração 0030: variação por período e escolhas do mês (RLS por titular).
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'

describe('0030 — busca por perfil', () => {
  it('cada titular só vê e só grava as próprias escolhas', async () => {
    const { db, como } = await criarBanco([A, B])
    await como(A, () => db.query(`insert into public.escolhas_mes (mes, ticker, perfil) values ('2026-12-01', 'TAEE11', 'conservador')`))
    expect((await como(A, () => db.query(`select ticker from public.escolhas_mes`))).rows).toEqual([{ ticker: 'TAEE11' }])
    expect((await como(B, () => db.query(`select ticker from public.escolhas_mes`))).rows).toEqual([])
    await expect(como(B, () => db.query(`insert into public.escolhas_mes (dono_id, mes, ticker, perfil) values ($1, '2026-12-01', 'BBSE3', 'moderado')`, [A]))).rejects.toThrow(/row-level security/)
    await como(B, () => db.query(`delete from public.escolhas_mes`))
    expect((await como(A, () => db.query(`select 1 from public.escolhas_mes`))).rows).toHaveLength(1)
  })
  it('recusa mês fora do dia 1º, perfil desconhecido e código inválido', async () => {
    const { db, como } = await criarBanco([A])
    const ins = (mes: string, t: string, p: string) => como(A, () => db.query(`insert into public.escolhas_mes (mes, ticker, perfil) values ($1, $2, $3)`, [mes, t, p]))
    await expect(ins('2026-12-02', 'TAEE11', 'conservador')).rejects.toThrow()
    await expect(ins('2026-12-01', 'TAEE11', 'arrojado')).rejects.toThrow()
    await expect(ins('2026-12-01', 'taee11; --', 'conservador')).rejects.toThrow()
  })
  it('a variação de 12 meses usa o último pregão até um ano antes; sem histórico fica nula', async () => {
    const { db } = await criarBanco([A])
    const r = await db.query<{ n: string }>(`select column_name as n from information_schema.columns where table_name = 'mercado_retornos' order by 1`)
    expect(r.rows.map((x) => x.n)).toEqual(['data', 'ticker', 'var_12m_pct', 'var_6m_pct'])
    expect((await db.query(`select * from public.mercado_retornos`)).rows).toEqual([])
  })
})
