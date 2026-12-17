// Ambiente de teste que imita o Supabase num Postgres em memória (PGlite).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dirname, '../migrations')

export async function criarBanco(usuarios: string[]) {
  const db = new PGlite()
  await db.exec(`
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;`)
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(DIR, f), 'utf8'))
  await db.exec(`grant usage on schema public to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    grant execute on all functions in schema public to authenticated;`)
  for (const u of usuarios) await db.query(`insert into auth.users (id) values ($1)`, [u])
  async function como<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`)
    try { return await fn() } finally { await db.exec('reset role;') }
  }
  async function novaCarteira(uid: string, nome = 'Principal') {
    return (await como(uid, () => db.query<{ id: string }>(`insert into public.carteiras (dono_id, nome) values ($1, $2) returning id`, [uid, nome]))).rows[0].id
  }
  return { db, como, novaCarteira }
}
