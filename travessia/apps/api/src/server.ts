import { createServer, type Server } from 'node:http';
import { createJwtVerifier } from './auth/jwt';
import { Database } from './db/database';
import { cachedCatalog } from './db/pg-catalog';
import { createPgProfiles } from './db/pg-profiles';
import { PgStore } from './db/pg-store';
import type { Env } from './env';
import { createHandler, type AuthUser } from './http/router';
import { buildRoutes } from './routes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildServer(env: Env, db: Database = Database.fromUrl(env.DATABASE_URL)): { server: Server; db: Database } {
  const verify = createJwtVerifier({
    hsSecret: env.SUPABASE_JWT_SECRET,
    jwksUrl: env.SUPABASE_URL ? `${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json` : undefined,
  });

  async function authenticate(authorization: string | undefined, req: import('node:http').IncomingMessage): Promise<AuthUser | null> {
    if (authorization?.startsWith('Bearer ')) {
      const claims = await verify(authorization.slice(7));
      return { id: claims.sub, email: claims.email };
    }
    const demo = req.headers['x-demo-user'];
    if (env.ALLOW_DEMO_AUTH && typeof demo === 'string' && UUID.test(demo)) return { id: demo };
    return null;
  }

  const deleteAuthUser =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? async (userId: string) => {
          const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
            method: 'DELETE',
            headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY ?? '', Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
          });
          if (!res.ok && res.status !== 404) throw new Error(`Falha ao excluir usuário no Auth (${res.status})`);
        }
      : undefined;

  const routes = buildRoutes({
    catalog: cachedCatalog(db),
    storeFor: (userId) => new PgStore(db, userId),
    profiles: createPgProfiles(db),
    deleteAuthUser,
    payments: {
      provider: env.PAYMENT_PROVIDER ?? 'sandbox',
      webhookSecret: env.PAYMENT_WEBHOOK_SECRET,
      claimEvent: (e) =>
        db.asService(async (q) => {
          // Reenvio de evento já processado = duplicado; evento que falhou no meio é processado de novo
          // (as transições são idempotentes).
          const { rows } = await q.query(
            `insert into webhook_events (id, provider, type, payload) values ($1, $2, $3, $4)
             on conflict (id) do update set type = excluded.type returning processed_at`,
            [e.id, env.PAYMENT_PROVIDER ?? 'sandbox', e.type, JSON.stringify(e.payload)],
          );
          return rows[0]?.processed_at === null || rows[0]?.processed_at === undefined;
        }),
      markProcessed: (id) => db.asService(async (q) => void (await q.query(`update webhook_events set processed_at = now() where id = $1`, [id]))),
    },
    assistant: { apiKey: env.ANTHROPIC_API_KEY, model: env.ASSISTANT_MODEL },
  });

  const handler = createHandler({
    routes,
    authenticate,
    corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    rateLimitPerMin: env.RATE_LIMIT_PER_MIN,
    trustProxy: env.TRUST_PROXY,
  });

  return { server: createServer((req, res) => void handler(req, res)), db };
}
