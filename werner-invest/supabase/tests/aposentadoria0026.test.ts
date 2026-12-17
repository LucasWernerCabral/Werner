// 0026: dados de aposentadoria só do dono (usuários SINTÉTICOS).
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
describe('0026 — aposentadoria', () => {
  it('cada titular vê só as próprias contribuições e planos; INPC aceito', async () => {
    const { db, como } = await criarBanco([A, B])
    await como(A, () => db.query(`insert into public.aposentadoria_contribuicoes (competencia, valor, origem) values ('2020-01-01', 2000, 'cnis')`))
    await como(A, () => db.query(`insert into public.previdencia_planos (nome, tipo) values ('PGBL sintético', 'PGBL')`))
    await como(A, () => db.query(`insert into public.aposentadoria_perfil (nascimento, sexo) values ('1990-01-01', 'M')`))
    const deB = await como(B, () => db.query('select (select count(*) from public.aposentadoria_contribuicoes) c, (select count(*) from public.previdencia_planos) p, (select count(*) from public.aposentadoria_perfil) f'))
    expect(deB.rows[0]).toEqual({ c: 0, p: 0, f: 0 })
    const deA = await como(A, () => db.query('select count(*)::int c from public.aposentadoria_contribuicoes'))
    expect(deA.rows[0]).toEqual({ c: 1 })
    await expect(como(A, () => db.query(`insert into public.aposentadoria_contribuicoes (competencia, valor, origem) values ('2020-01-15', 1, 'cnis')`))).rejects.toThrow()
    const rls = await db.query(`select relname from pg_class where relname in ('aposentadoria_perfil','aposentadoria_contribuicoes','previdencia_planos') and relrowsecurity`)
    expect(rls.rows).toHaveLength(3)
    await db.query(`insert into public.mercado_macroeconomia (serie, data, valor, unidade, fonte_id, codigo_origem, data_referencia, hash_conteudo)
      values ('inpc_mensal', '2026-11-01', 0.3, 'pct_am', 'bcb_sgs', 'SGS 188', '2026-11-01', repeat('a', 64))`)
  })
})
