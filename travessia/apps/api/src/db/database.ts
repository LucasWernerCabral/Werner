/**
 * Acesso ao Postgres com dois escopos:
 * - asUser: transação com o papel `authenticated` e o usuário do token → as políticas de RLS valem;
 * - asService: papel `service_role` (ignora RLS) para o que só a API pode escrever (pedidos, pagamentos, vagas, auditoria).
 */
import pg, { type Pool, type PoolClient } from 'pg';

export interface Queryable {
  query<R = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number | null }>;
}

export class Database {
  constructor(readonly pool: Pool) {}

  static fromUrl(url: string, max = 10) {
    return new Database(new pg.Pool({ connectionString: url, max }));
  }

  private async tx<T>(setup: (c: PoolClient) => Promise<void>, fn: (q: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await setup(client);
      const result = await fn(client as unknown as Queryable);
      await client.query('commit');
      return result;
    } catch (e) {
      await client.query('rollback').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  asUser<T>(userId: string, fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.tx(async (c) => {
      await c.query('set local role authenticated');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    }, fn);
  }

  asService<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.tx(async (c) => {
      await c.query('set local role service_role');
    }, fn);
  }

  close() {
    return this.pool.end();
  }
}

// ───────────── Conversões de linhas ─────────────
export const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
export const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
export const isoOpt = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : iso(v));
export const json = <T>(v: unknown): T => (typeof v === 'string' ? (JSON.parse(v) as T) : (v as T));
export const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

/** Monta um INSERT multi-linhas parametrizado: ($1,$2),($3,$4)… */
export function values(rows: unknown[][]): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const sql = rows
    .map((row) => `(${row.map((v) => {
      params.push(v);
      return `$${params.length}`;
    }).join(', ')})`)
    .join(', ');
  return { sql, params };
}
