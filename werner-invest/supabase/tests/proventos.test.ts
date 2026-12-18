// Testes da migração 0003 (proventos) num Postgres real em memória (PGlite).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const DIR = join(import.meta.dirname, '../migrations')
const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let db: PGlite
let c1: string
let c2: string

async function como<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`)
  try { return await fn() } finally { await db.exec('reset role;') }
}

type Campos = Record<string, string | number | null>
const prov = (carteira: string, o: Campos = {}) => {
  const v: Campos = { instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao', tipo_provento: 'dividendo',
    status: 'anunciado', data_com: '2026-03-10', data_pagamento_prevista: '2026-04-15', quantidade_base: 100,
    valor_unitario: 0.8, valor_bruto: 80, ...o }
  const cols = Object.keys(v)
  return db.query<{ id: string; valor_liquido: string; valor_irrf: string; status: string }>(
    `insert into public.proventos (carteira_id, ${cols.join(', ')}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})
     returning id, valor_liquido::text, valor_irrf::text, status`, [carteira, ...cols.map((k) => v[k])])
}
const receber = (provento: string, data: string, bruto: number, irrf = 0) =>
  db.query(`insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf) values ($1,$2,$3,$4) returning id`,
    [provento, data, bruto, irrf])
const status = async (id: string) =>
  (await db.query<{ status: string; data_recebimento: string | null }>(`select status, data_recebimento::text from public.proventos where id = $1`, [id])).rows[0]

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
    grant usage on schema auth to authenticated;`)
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(DIR, f), 'utf8').replace(/^create extension if not exists (http|pg_cron)\b.*$/gm, ''))
  await db.exec(`grant usage on schema public to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    insert into auth.users (id) values ('${U1}'), ('${U2}');`)
  c1 = (await como(U1, () => db.query<{ id: string }>(`insert into public.carteiras (dono_id, nome) values ('${U1}', 'A') returning id`))).rows[0].id
  c2 = (await como(U2, () => db.query<{ id: string }>(`insert into public.carteiras (dono_id, nome) values ('${U2}', 'B') returning id`))).rows[0].id
})

describe('migração 0003 — proventos', () => {
  it('migrações 0001, 0002 e 0003 aplicam em sequência e alíquotas por vigência existem', async () => {
    const r = await como(U1, () => db.query<{ tipo_provento: string; aliquota: string }>(
      `select tipo_provento, aliquota::text, aplicacao_automatica from public.aliquotas_ir_proventos order by vigencia_inicio, tipo_provento`))
    expect(r.rows.map((x) => `${x.tipo_provento}:${x.aliquota}:${(x as unknown as { aplicacao_automatica: boolean }).aplicacao_automatica}`)).toEqual([
      'rendimento_fii:20.0000:false', 'jcp:15.0000:true', 'rendimento_fii:0.0000:false', 'dividendo:10.0000:true', 'jcp:17.5000:true'])
  })

  it('líquido = bruto − IRRF − deduções (coluna gerada) e IRRF estimado pela alíquota quando nulo', async () => {
    const r = await como(U1, () => prov(c1, { ticker: 'ITSA4', tipo_provento: 'jcp', quantidade_base: 1000, valor_unitario: 0.0234567891,
      valor_bruto: 23.46, aliquota_ir: 17.5, valor_irrf: null }))
    expect(r.rows[0].valor_irrf).toBe('4.11')
    expect(r.rows[0].valor_liquido).toBe('19.35')
  })

  it('IRRF informado (retido de fato) prevalece sobre a alíquota', async () => {
    const r = await como(U1, () => prov(c1, { ticker: 'ITSA3', tipo_provento: 'jcp', quantidade_base: 100, valor_unitario: 1, valor_bruto: 100,
      aliquota_ir: 17.5, valor_irrf: 15 }))
    expect(r.rows[0].valor_irrf).toBe('15.00')
  })

  it('recusa bruto que não confere com quantidade × valor unitário', async () => {
    await como(U1, () => expect(prov(c1, { ticker: 'BBSE3', valor_bruto: 81 })).rejects.toThrow(/bruto_confere/))
  })

  it('recusa IRRF + deduções acima do bruto', async () => {
    await como(U1, () => expect(prov(c1, { ticker: 'BBSE3', valor_irrf: 90 })).rejects.toThrow())
  })

  it('valida datas: ex antes da com, pagamento antes da com, sem data de referência', async () => {
    await como(U1, async () => {
      await expect(prov(c1, { ticker: 'EGIE3', data_ex: '2026-03-10' })).rejects.toThrow(/datas_ordem/)
      await expect(prov(c1, { ticker: 'EGIE3', data_pagamento_prevista: '2026-03-01' })).rejects.toThrow(/datas_ordem/)
      await expect(prov(c1, { ticker: 'EGIE3', data_com: null, data_pagamento_prevista: null })).rejects.toThrow(/data_referencia/)
    })
  })

  it('impede duplicidade, mas permite repetir um cancelado', async () => {
    await como(U1, async () => {
      const a = await prov(c1, { ticker: 'CPLE6' })
      await expect(prov(c1, { ticker: 'CPLE6' })).rejects.toThrow(/sem_duplicidade/)
      await db.query(`update public.proventos set status = 'cancelado' where id = $1`, [a.rows[0].id])
      await expect(prov(c1, { ticker: 'CPLE6' })).resolves.toBeTruthy()
      await prov(c1, { ticker: 'CPLE6', instituicao: 'Clear' }) // outra instituição não é duplicidade
      await prov(c1, { ticker: 'VIVT3', identificador_externo: 'extrato-123' })
      await expect(prov(c1, { ticker: 'VIVT3', data_com: '2026-05-01', data_pagamento_prevista: null, identificador_externo: 'extrato-123' })).rejects.toThrow()
    })
  })

  it('pagamento parcial: créditos atualizam status e preservam o histórico', async () => {
    await como(U1, async () => {
      const id = (await prov(c1, { ticker: 'SAPR4', quantidade_base: 200, valor_unitario: 0.5, valor_bruto: 100 })).rows[0].id
      await receber(id, '2026-04-15', 60)
      expect(await status(id)).toEqual({ status: 'parcialmente_recebido', data_recebimento: '2026-04-15' })
      await receber(id, '2026-05-15', 40)
      expect(await status(id)).toEqual({ status: 'recebido', data_recebimento: '2026-05-15' })
      await expect(receber(id, '2026-05-20', 0.01)).rejects.toThrow(/excedem/)
      const n = await db.query<{ n: number }>(`select count(*)::int n from public.recebimentos_proventos where provento_id = $1`, [id])
      expect(n.rows[0].n).toBe(2)
      await db.query(`delete from public.recebimentos_proventos where provento_id = $1 and data_recebimento = '2026-05-15'`, [id])
      expect((await status(id)).status).toBe('parcialmente_recebido')
      await expect(db.query(`update public.proventos set status = 'cancelado' where id = $1`, [id])).rejects.toThrow(/cancelado/)
      await expect(db.query(`update public.proventos set valor_bruto = 50, quantidade_base = 100 where id = $1`, [id])).rejects.toThrow(/menor que o total/)
    })
  })

  it('cadastrar como recebido cria o crédito total automaticamente', async () => {
    await como(U1, async () => {
      const r = await prov(c1, { ticker: 'KLBN11', status: 'recebido', data_recebimento: '2026-04-15', valor_irrf: 0 })
      const cr = await db.query<{ total: string }>(`select sum(valor_bruto)::text total from public.recebimentos_proventos where provento_id = $1`, [r.rows[0].id])
      expect(cr.rows[0].total).toBe('80.00')
      expect(r.rows[0].status).toBe('recebido')
    })
  })

  it('não aceita "recebido" sem data, nem "parcialmente_recebido" sem crédito', async () => {
    await como(U1, async () => {
      await expect(prov(c1, { ticker: 'WEGE3', status: 'recebido' })).rejects.toThrow()
      await expect(prov(c1, { ticker: 'WEGE3', status: 'parcialmente_recebido', data_recebimento: '2026-04-15' })).rejects.toThrow(/crédito parcial/)
    })
  })

  it('amortização fica registrada mas não conta como renda', async () => {
    const r = await como(U1, async () => {
      const { rows } = await prov(c1, { ticker: 'HGLG11', tipo_ativo: 'fii', tipo_provento: 'amortizacao' })
      return db.query<{ conta_como_renda: boolean }>(`select conta_como_renda from public.proventos where id = $1`, [rows[0].id])
    })
    expect(r.rows[0].conta_como_renda).toBe(false)
  })

  it('RLS: outro usuário não lê, não cria, não altera e não registra crédito', async () => {
    const id = (await como(U1, () => prov(c1, { ticker: 'BBAS3' }))).rows[0].id
    await como(U2, async () => {
      expect((await db.query(`select id from public.proventos`)).rows).toHaveLength(0)
      expect((await db.query(`select id from public.recebimentos_proventos`)).rows).toHaveLength(0)
      await expect(prov(c1, { ticker: 'BBAS3', instituicao: 'XP' })).rejects.toThrow()
      expect((await db.query(`update public.proventos set valor_irrf = 1 where id = $1 returning id`, [id])).rows).toHaveLength(0)
      expect((await db.query(`delete from public.proventos where id = $1 returning id`, [id])).rows).toHaveLength(0)
      await expect(receber(id, '2026-04-15', 10)).rejects.toThrow()
      await expect(db.query(`insert into public.aliquotas_ir_proventos (tipo_provento, vigencia_inicio, aliquota, fundamento) values ('jcp','2030-01-01',0,'x')`)).rejects.toThrow()
      await prov(c2, { ticker: 'BBAS3' })
    })
  })
})
