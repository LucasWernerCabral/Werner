/** Perfis, papéis e consentimentos no Postgres (sob RLS do próprio usuário). */
import { DomainError, TERMS_VERSION, type Consent, type UserProfile } from '@travessia/shared';
import type { ProfileStore } from '../routes';
import { Database, iso, type Queryable } from './database';

const ROLE_ORDER = ['admin', 'partner', 'student'] as const;

async function read(q: Queryable, userId: string): Promise<UserProfile | null> {
  const { rows } = await q.query(
    `select *, interests::text[] as interests_t, preferred_city_ids::text[] as cities_t from profiles where id = $1 and deleted_at is null`,
    [userId],
  );
  const p = rows[0];
  if (!p) return null;
  const roles = (await q.query(`select role::text from user_roles where user_id = $1`, [userId])).rows.map((r) => String(r.role));
  const consents = (await q.query(`select kind, version, granted, at from consents where user_id = $1 order by at, id`, [userId])).rows.map(
    (c): Consent => ({ kind: c.kind as Consent['kind'], version: String(c.version), granted: Boolean(c.granted), at: iso(c.at) }),
  );
  return {
    id: String(p.id),
    name: String(p.name),
    email: String(p.email),
    role: ROLE_ORDER.find((r) => roles.includes(r)) ?? 'student',
    phone: p.phone ? String(p.phone) : undefined,
    countryOfOrigin: String(p.country_of_origin),
    homeAirport: p.home_airport ? String(p.home_airport) : undefined,
    interests: (p.interests_t as string[] | null) ?? [],
    preferredCityIds: (p.cities_t as string[] | null) ?? [],
    consents,
    onboardingDone: Boolean(p.onboarding_done),
    createdAt: iso(p.created_at),
  } as UserProfile;
}

export function createPgProfiles(db: Database): ProfileStore {
  const must = async (q: Queryable, userId: string) => {
    const p = await read(q, userId);
    if (!p) throw new DomainError('NOT_FOUND', 'Perfil não encontrado. Conclua o cadastro.');
    return p;
  };

  return {
    get: (userId) => db.asUser(userId, (q) => read(q, userId)),

    register: (userId, input) =>
      db.asUser(userId, async (q) => {
        await q.query(`update profiles set name = $2, country_of_origin = $3 where id = $1`, [userId, input.name, input.countryOfOrigin]);
        for (const [kind, granted] of [['terms', true], ['privacy', true], ['marketing', input.marketing]] as const) {
          await q.query(`insert into consents (user_id, kind, version, granted, ip) values ($1, $2, $3, $4, $5)`, [userId, kind, TERMS_VERSION, granted, input.ip ?? null]);
        }
        return must(q, userId);
      }),

    update: (userId, input) =>
      db.asUser(userId, async (q) => {
        await q.query(`update profiles set name = $2, phone = $3, country_of_origin = $4, home_airport = coalesce($5, home_airport) where id = $1`, [
          userId, input.name, input.phone || null, input.countryOfOrigin, input.homeAirport ?? null,
        ]);
        return must(q, userId);
      }),

    onboarding: (userId, input) =>
      db.asUser(userId, async (q) => {
        await q.query(
          `update profiles set interests = $2::text[]::exchange_type[], preferred_city_ids = $3::text[], home_airport = $4, onboarding_done = true where id = $1`,
          [userId, input.interests, input.preferredCityIds, input.homeAirport],
        );
        return must(q, userId);
      }),

    addConsent: (userId, kind, granted, ip) =>
      db.asUser(userId, async (q) => {
        await q.query(`insert into consents (user_id, kind, version, granted, ip) values ($1, $2, $3, $4, $5)`, [userId, kind, TERMS_VERSION, granted, ip ?? null]);
        return must(q, userId);
      }),

    exportData: (userId) =>
      db.asUser(userId, async (q) => {
        const rows = async (sql: string) => (await q.query(sql, [userId])).rows;
        return {
          exportadoEm: new Date().toISOString(),
          perfil: await must(q, userId),
          planejamentos: await rows(`select * from plans where user_id = $1`),
          financiamentos: await rows(`select * from financing_requests where user_id = $1`),
          pedidos: await rows(`select * from orders where user_id = $1`),
          favoritos: await rows(`select * from favorites where user_id = $1`),
          pesquisas: await rows(`select * from search_history where user_id = $1`),
          estornos: await rows(`select r.* from refunds r join orders o on o.id = r.order_id where o.user_id = $1`),
          chamados: await rows(
            `select t.*, coalesce(json_agg(m order by m.at) filter (where m.id is not null), '[]') as mensagens
               from support_tickets t left join support_messages m on m.ticket_id = t.id
              where t.user_id = $1 group by t.id`,
          ),
        };
      }),

    purge: (userId) =>
      db.asService(async (q) => {
        // Pedidos ficam guardados sem vínculo com a pessoa (obrigação de guarda); o resto é apagado em cascata.
        await q.query(`update orders set user_id = null where user_id = $1`, [userId]);
        await q.query(`insert into audit_logs (actor_id, action, entity, entity_id) values ($1, 'account.deleted', 'profile', $1)`, [userId]);
        await q.query(`delete from profiles where id = $1`, [userId]);
      }),
  };
}
