// Ambiente de teste que imita o Supabase num Postgres em memória (PGlite).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dirname, '../migrations')

export async function criarBanco(usuarios: string[]) {
  const db = new PGlite()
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
  // Extensões do Supabase (http, pg_cron) não existem no PGlite: as funções que as usam são criadas, mas não executadas nos testes.
  const semExtensoes = (sql: string) => sql.replace(/^create extension if not exists (http|pg_cron)\b.*$/gm, '')
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) await db.exec(semExtensoes(readFileSync(join(DIR, f), 'utf8')))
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
