// Migração 0029: endurecimento de segurança (RLS nos esquemas internos e limite no e-mail de teste do Day Trade).
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U = '11111111-1111-1111-1111-111111111111'

describe('0029 — endurecimento de segurança', () => {
  it('toda tabela, em qualquer esquema do app, tem RLS ligado', async () => {
    const { db } = await criarBanco([U])
    const r = await db.query<{ tabela: string }>(`
      select n.nspname || '.' || c.relname as tabela
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind in ('r', 'p') and not c.relrowsecurity
         and n.nspname not in ('pg_catalog', 'information_schema', 'auth', 'cron', 'extensions')`)
    expect(r.rows.map((x) => x.tabela)).toEqual([])
  })

  it('o visitante (anon) não lê nenhuma tabela nem executa função security definer', async () => {
    const { db } = await criarBanco([U])
    const t = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname not in ('pg_catalog', 'information_schema')
         and has_table_privilege('anon', c.oid, 'select')`)
    expect(t.rows).toEqual([])
    const f = await db.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname not in ('pg_catalog', 'information_schema', 'auth')
         and has_function_privilege('anon', p.oid, 'execute')`)
    expect(f.rows).toEqual([])
  })

  it('toda função security definer fixa o search_path', async () => {
    const { db } = await criarBanco([U])
    const r = await db.query(`
      select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname not in ('pg_catalog', 'information_schema', 'auth')
         and not coalesce(array_to_string(p.proconfig, ',') like '%search_path%', false)`)
    expect(r.rows).toEqual([])
  })

  it('e-mail de teste do Day Trade: no máximo um a cada 2 minutos', async () => {
    const { db, como } = await criarBanco([U])
    const primeiro = await como(U, () => db.query<{ r: { ok: boolean; erro: string } }>(`select public.daytrade_enviar_teste() as r`))
    expect(primeiro.rows[0].r.erro).toMatch(/não configurado/) // sem e-mail cadastrado, mas a tentativa conta
    const segundo = await como(U, () => db.query<{ r: { ok: boolean; erro: string } }>(`select public.daytrade_enviar_teste() as r`))
    expect(segundo.rows[0].r).toEqual({ ok: false, erro: 'Aguarde 2 minutos entre um teste e outro.' })
    await db.exec(`update daytrade.config set ultimo_teste_em = now() - interval '3 minutes'`)
    const depois = await como(U, () => db.query<{ r: { ok: boolean; erro: string } }>(`select public.daytrade_enviar_teste() as r`))
    expect(depois.rows[0].r.erro).toMatch(/não configurado/)
  })

  it('sem login, o e-mail de teste é recusado', async () => {
    const { db } = await criarBanco([U])
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '', false);`)
    // a função captura o erro e devolve { ok: false, erro } (nunca envia)
    const r = await db.query<{ r: { ok: boolean; erro: string } }>(`select public.daytrade_enviar_teste() as r`)
    await db.exec('reset role;')
    expect(r.rows[0].r).toEqual({ ok: false, erro: 'login necessário' })
    const cfg = await db.query<{ ultimo_teste_em: string | null }>(`select ultimo_teste_em from daytrade.config`)
    expect(cfg.rows[0].ultimo_teste_em).toBeNull()
  })
})
