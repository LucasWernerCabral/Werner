// Testa as migrações SQL num Postgres real em memória (PGlite), simulando o Supabase:
// papel "authenticated", schema auth e auth.uid() lendo o usuário da sessão.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const DIR = join(import.meta.dirname, '../migrations')
const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let db: PGlite
let c1: string // carteira do usuário 1
let c2: string // carteira do usuário 2

async function como<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`)
  try { return await fn() } finally { await db.exec('reset role;') }
}

const op = (carteira: string, o: Partial<Record<string, string | number>> = {}) => {
  const v = { instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao', tipo_operacao: 'compra',
    data: '2026-01-10', quantidade: 10, preco_unitario: 35.5, taxa_b3: 0.11, ...o }
  return db.query<{ id: string }>(
    `insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario, taxa_b3)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [carteira, v.instituicao, v.ticker, v.tipo_ativo, v.tipo_operacao, v.data, v.quantidade, v.preco_unitario, v.taxa_b3])
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role authenticated nologin;
    create role anon nologin;
    create schema auth;
    create schema extensions;
    create schema cron;
    create function cron.schedule(nome text, quando text, comando text) returns bigint language sql as $$ select 1::bigint $$;
    create table cron.job (jobid bigint primary key, jobname text, command text);
    create function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null, username text default null, active boolean default null)
      returns void language sql as $$ select $$;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `)
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(DIR, f), 'utf8').replace(/^create extension if not exists (http|pg_cron)\b.*$/gm, ''))
  }
  // No Supabase estes grants já vêm por padrão; o RLS é quem restringe.
  await db.exec(`grant usage on schema public to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;`)
  await db.exec(`insert into auth.users (id, raw_user_meta_data) values ('${U1}', '{"nome":"Um"}'), ('${U2}', '{}');`)
  c1 = (await como(U1, () => db.query<{ id: string }>(`insert into public.carteiras (dono_id, nome) values ('${U1}', 'Principal') returning id`))).rows[0].id
  c2 = (await como(U2, () => db.query<{ id: string }>(`insert into public.carteiras (dono_id, nome) values ('${U2}', 'Outra') returning id`))).rows[0].id
})

describe('migração 0001', () => {
  it('cria perfil automaticamente ao cadastrar usuário', async () => {
    const r = await db.query<{ nome: string }>(`select nome from public.perfis where id = '${U1}'`)
    expect(r.rows[0].nome).toBe('Um')
  })
  it('usuário não promove a si mesmo a admin', async () => {
    await como(U1, () => expect(db.exec(`update public.perfis set papel = 'admin' where id = '${U1}'`)).rejects.toThrow())
  })
  it('usuário não vê carteira de outro', async () => {
    const r = await como(U1, () => db.query(`select id from public.carteiras`))
    expect(r.rows).toHaveLength(1)
  })
})

describe('migração 0002 — operações', () => {
  it('grava valores NUMERIC sem perder precisão', async () => {
    const { rows } = await como(U1, () => op(c1, { ticker: 'ITSA4', quantidade: 3, preco_unitario: 10.1, taxa_b3: 0.01 }))
    const r = await db.query<{ total: string }>(`select (quantidade * preco_unitario)::text as total from public.operacoes where id = $1`, [rows[0].id])
    expect(r.rows[0].total).toBe('30.300000000000')
  })

  it('aceita compra e venda parcial e recusa venda acima da posição', async () => {
    await como(U1, async () => {
      await op(c1, { ticker: 'BBSE3', quantidade: 100 })
      await op(c1, { ticker: 'BBSE3', tipo_operacao: 'venda', quantidade: 40, data: '2026-02-01' })
      await expect(op(c1, { ticker: 'BBSE3', tipo_operacao: 'venda', quantidade: 61, data: '2026-03-01' })).rejects.toThrow(/excede a posição/)
    })
  })

  it('recusa venda anterior à compra (ordem cronológica)', async () => {
    await como(U1, async () => {
      await op(c1, { ticker: 'EGIE3', quantidade: 10, data: '2026-05-10' })
      await expect(op(c1, { ticker: 'EGIE3', tipo_operacao: 'venda', quantidade: 5, data: '2026-05-01' })).rejects.toThrow()
    })
  })

  it('no mesmo dia, compra vem antes da venda', async () => {
    await como(U1, async () => {
      await op(c1, { ticker: 'SAPR4', tipo_operacao: 'venda', quantidade: 5, data: '2026-04-01' }).catch(() => null)
      await op(c1, { ticker: 'SAPR4', quantidade: 5, data: '2026-04-01' })
      await expect(op(c1, { ticker: 'SAPR4', tipo_operacao: 'venda', quantidade: 5, data: '2026-04-01' })).resolves.toBeTruthy()
    })
  })

  it('consolida instituições: a posição é a soma de todas', async () => {
    await como(U1, async () => {
      await op(c1, { ticker: 'CPLE6', quantidade: 50, instituicao: 'Banco Inter' })
      await op(c1, { ticker: 'CPLE6', quantidade: 20, instituicao: 'Clear' })
      await expect(op(c1, { ticker: 'CPLE6', tipo_operacao: 'venda', quantidade: 60, instituicao: 'Clear', data: '2026-02-01' })).resolves.toBeTruthy()
      await expect(op(c1, { ticker: 'CPLE6', tipo_operacao: 'venda', quantidade: 11, instituicao: 'Banco Inter', data: '2026-02-02' })).rejects.toThrow()
    })
  })

  it('edição que quebra o histórico é recusada', async () => {
    await como(U1, async () => {
      const compra = (await op(c1, { ticker: 'KLBN11', quantidade: 30 })).rows[0].id
      await op(c1, { ticker: 'KLBN11', tipo_operacao: 'venda', quantidade: 20, data: '2026-03-01' })
      await expect(db.query(`update public.operacoes set quantidade = 10 where id = $1`, [compra])).rejects.toThrow(/excede/)
      await expect(db.query(`update public.operacoes set data = '2026-04-01' where id = $1`, [compra])).rejects.toThrow()
      await expect(db.query(`update public.operacoes set quantidade = 25 where id = $1`, [compra])).resolves.toBeTruthy()
    })
  })

  it('exclusão de compra que sustenta uma venda é recusada', async () => {
    await como(U1, async () => {
      const compra = (await op(c1, { ticker: 'VIVT3', quantidade: 10 })).rows[0].id
      const venda = (await op(c1, { ticker: 'VIVT3', tipo_operacao: 'venda', quantidade: 10, data: '2026-02-01' })).rows[0].id
      await expect(db.query(`delete from public.operacoes where id = $1`, [compra])).rejects.toThrow()
      await db.query(`delete from public.operacoes where id = $1`, [venda])
      await expect(db.query(`delete from public.operacoes where id = $1`, [compra])).resolves.toBeTruthy()
    })
  })

  it('trocar o ticker de uma compra revalida o ticker antigo', async () => {
    await como(U1, async () => {
      const compra = (await op(c1, { ticker: 'CMIG4', quantidade: 10 })).rows[0].id
      await op(c1, { ticker: 'CMIG4', tipo_operacao: 'venda', quantidade: 10, data: '2026-02-01' })
      await expect(db.query(`update public.operacoes set ticker = 'CMIG3' where id = $1`, [compra])).rejects.toThrow()
    })
  })

  it('isola usuários: não lê nem grava na carteira de outro', async () => {
    await como(U2, async () => {
      const r = await db.query(`select id from public.operacoes`)
      expect(r.rows).toHaveLength(0)
      await expect(op(c1, { ticker: 'WEGE3' })).rejects.toThrow()
      await op(c2, { ticker: 'WEGE3' })
    })
    await como(U1, async () => {
      const r = await db.query(`update public.operacoes set quantidade = 1 where carteira_id = $1 returning id`, [c2])
      expect(r.rows).toHaveLength(0)
      const d = await db.query(`delete from public.operacoes where carteira_id = $1 returning id`, [c2])
      expect(d.rows).toHaveLength(0)
    })
  })

  it('recusa ticker, quantidade e tipo inválidos', async () => {
    await como(U1, async () => {
      await expect(op(c1, { ticker: 'XX' })).rejects.toThrow()
      await expect(op(c1, { quantidade: 0 })).rejects.toThrow()
      await expect(op(c1, { tipo_ativo: 'cripto' })).rejects.toThrow()
    })
  })

  it('normaliza ticker em minúsculas', async () => {
    const r = await como(U1, () => op(c1, { ticker: 'taee4' }).then(() => db.query<{ n: number }>(`select count(*)::int n from public.operacoes where ticker = 'TAEE4'`)))
    expect(r.rows[0].n).toBe(1)
  })
})
