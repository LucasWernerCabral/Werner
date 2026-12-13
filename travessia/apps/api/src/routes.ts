import { z } from 'zod';
import {
  DomainError,
  TERMS_VERSION,
  createServices,
  onboardingSchema,
  profileSchema,
  validate,
  type Catalog,
  type DataStore,
  type Favorite,
  type OnboardingInput,
  type ProfileInput,
  type SearchFilters,
  type UserProfile,
} from '@travessia/shared';
import { assistantChat } from './assistant/claude';
import type { Route } from './http/router';
import { SIGNATURE_HEADER, verifyWebhook, webhookEventSchema } from './payments/webhook';

export interface ProfileStore {
  get(userId: string): Promise<UserProfile | null>;
  register(userId: string, input: { name: string; countryOfOrigin: string; marketing: boolean; ip?: string }): Promise<UserProfile>;
  update(userId: string, input: ProfileInput): Promise<UserProfile>;
  onboarding(userId: string, input: OnboardingInput): Promise<UserProfile>;
  addConsent(userId: string, kind: 'terms' | 'privacy' | 'marketing', granted: boolean, ip?: string): Promise<UserProfile>;
  exportData(userId: string): Promise<Record<string, unknown>>;
  /** Apaga dados pessoais e anonimiza pedidos (direito de exclusão). */
  purge(userId: string): Promise<void>;
}

export interface RouteDeps {
  catalog: () => Promise<Catalog>;
  /** Porta de dados com o escopo do usuário (RLS) ou de serviço quando `null`. */
  storeFor: (userId: string | null) => DataStore;
  profiles: ProfileStore;
  /** Exclui o usuário no Supabase Auth (opcional). */
  deleteAuthUser?: (userId: string) => Promise<void>;
  payments?: {
    /** "sandbox" (padrão) libera a confirmação de teste pelo app. */
    provider?: string;
    webhookSecret?: string;
    /** Registra o evento; devolve false se ele já foi processado (reenvio do provedor). */
    claimEvent?: (event: { id: string; type: string; payload: unknown }) => Promise<boolean>;
    markProcessed?: (id: string) => Promise<void>;
  };
  assistant?: { apiKey?: string; model?: string };
}

const registerSchema = z.object({
  name: z.string().trim().min(3).max(120),
  countryOfOrigin: z.string().length(2),
  marketing: z.boolean().default(false),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos de uso.' }) }),
  acceptPrivacy: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar a política de privacidade.' }) }),
});
const consentSchema = z.object({ kind: z.literal('marketing'), granted: z.boolean() });
const favoriteSchema = z.object({ kind: z.enum(['school', 'course', 'city']), refId: z.string().min(1).max(80) });
const searchSchema = z.object({ label: z.string().trim().min(1).max(120), filters: z.record(z.unknown()) });
const fxQuerySchema = z.object({ country: z.string().length(2), amount: z.coerce.number().int().positive() });
const offerCategory = z.enum(['telecom', 'insurance', 'transfer', 'visa']);
const calendarSchema = z.object({ params: z.record(z.unknown()), dates: z.array(z.string()).max(62), vary: z.enum(['depart', 'return']).default('depart') });
const loyaltyBalanceSchema = z.object({ programId: z.string().min(1), accountNumber: z.string().min(1).max(32) });

export function buildRoutes(deps: RouteDeps): Route[] {
  const publicServices = createServices({ store: deps.storeFor(null), catalog: deps.catalog });
  const services = (userId: string) => createServices({ store: deps.storeFor(userId), catalog: deps.catalog });

  const routes: Route[] = [
    { method: 'GET', path: '/health', auth: false, handler: async () => ({ ok: true, termsVersion: TERMS_VERSION }) },

    // ───────────── Catálogo (público) ─────────────
    { method: 'GET', path: '/catalog/snapshot', auth: false, handler: async () => (await deps.catalog()).data },
    { method: 'GET', path: '/catalog/destinations', auth: false, handler: () => publicServices.catalog.destinations() },
    { method: 'GET', path: '/catalog/search', auth: false, handler: ({ query }) => publicServices.catalog.search(query as SearchFilters) },
    { method: 'GET', path: '/catalog/schools/:id', auth: false, handler: ({ params }) => publicServices.catalog.school(params.id ?? '') },
    { method: 'GET', path: '/catalog/courses/:id', auth: false, handler: ({ params }) => publicServices.catalog.course(params.id ?? '') },
    {
      method: 'POST',
      path: '/catalog/flights/search',
      auth: false,
      handler: ({ body }) => publicServices.catalog.searchFlights(body as never),
    },
    {
      method: 'POST',
      path: '/catalog/flights/calendar',
      auth: false,
      handler: async ({ body }) => {
        const data = validate(calendarSchema, body);
        return publicServices.catalog.flightCalendar(data.params as never, data.dates, data.vary);
      },
    },
    {
      method: 'GET',
      path: '/catalog/fx-quotes',
      auth: false,
      handler: async ({ query }) => {
        const q = validate(fxQuerySchema, query);
        return publicServices.catalog.fxQuotes(q.country, q.amount);
      },
    },
    {
      method: 'GET',
      path: '/catalog/offers/:category',
      auth: false,
      handler: ({ params, query }) => publicServices.catalog.offers(validate(offerCategory, params.category), query.country || undefined),
    },
    { method: 'GET', path: '/catalog/addons', auth: false, handler: ({ query }) => publicServices.catalog.addons(query.country || undefined) },

    // ───────────── Perfil e LGPD ─────────────
    {
      method: 'GET',
      path: '/me',
      handler: async ({ user }) => {
        const profile = await deps.profiles.get(user.id);
        if (!profile) throw new DomainError('NOT_FOUND', 'Perfil não encontrado. Conclua o cadastro.');
        return profile;
      },
    },
    {
      method: 'POST',
      path: '/me/register',
      handler: async ({ user, body, ip }) => {
        const data = validate(registerSchema, body);
        return deps.profiles.register(user.id, { name: data.name, countryOfOrigin: data.countryOfOrigin, marketing: data.marketing, ip });
      },
    },
    { method: 'PATCH', path: '/me', handler: ({ user, body }) => deps.profiles.update(user.id, validate(profileSchema, body)) },
    { method: 'POST', path: '/me/onboarding', handler: ({ user, body }) => deps.profiles.onboarding(user.id, validate(onboardingSchema, body)) },
    {
      method: 'POST',
      path: '/me/consents',
      handler: async ({ user, body, ip }) => {
        const data = validate(consentSchema, body);
        return deps.profiles.addConsent(user.id, data.kind, data.granted, ip);
      },
    },
    { method: 'GET', path: '/me/export', handler: ({ user }) => deps.profiles.exportData(user.id) },
    {
      method: 'DELETE',
      path: '/me',
      handler: async ({ user }) => {
        await deps.profiles.purge(user.id);
        await deps.deleteAuthUser?.(user.id);
        return undefined;
      },
    },

    // ───────────── Planejamentos ─────────────
    { method: 'GET', path: '/plans', handler: ({ user }) => services(user.id).plans.list(user.id) },
    { method: 'POST', path: '/plans', status: 201, handler: ({ user, body }) => services(user.id).plans.create(user.id, body as never) },
    { method: 'GET', path: '/plans/:id', handler: ({ user, params }) => services(user.id).plans.get(user.id, params.id ?? '') },
    { method: 'PATCH', path: '/plans/:id', handler: ({ user, params, body }) => services(user.id).plans.update(user.id, params.id ?? '', body as never) },
    { method: 'POST', path: '/plans/:id/requote', handler: ({ user, params }) => services(user.id).plans.requote(user.id, params.id ?? '') },
    {
      method: 'DELETE',
      path: '/plans/:id',
      handler: async ({ user, params }) => {
        await services(user.id).plans.remove(user.id, params.id ?? '');
        return undefined;
      },
    },

    // ───────────── Financiamento (demonstrativo) ─────────────
    {
      method: 'POST',
      path: '/plans/:id/financing/simulate',
      handler: ({ user, params, body }) => services(user.id).financing.simulate(user.id, params.id ?? '', body as never),
    },
    {
      method: 'POST',
      path: '/plans/:id/financing',
      status: 201,
      handler: ({ user, params, body }) => services(user.id).financing.submit(user.id, params.id ?? '', body as never),
    },
    { method: 'GET', path: '/financing', handler: ({ user }) => services(user.id).financing.list(user.id) },
    { method: 'GET', path: '/financing/:id', handler: ({ user, params }) => services(user.id).financing.get(user.id, params.id ?? '') },
    { method: 'POST', path: '/financing/:id/cancel', handler: ({ user, params }) => services(user.id).financing.cancel(user.id, params.id ?? '') },

    // ───────────── Checkout e pedidos ─────────────
    { method: 'GET', path: '/plans/:id/checkout', handler: ({ user, params }) => services(user.id).checkout.prepare(user.id, params.id ?? '') },
    {
      method: 'POST',
      path: '/plans/:id/checkout',
      status: 201,
      handler: ({ user, params, body }) => services(user.id).checkout.place(user.id, params.id ?? '', body as never),
    },
    { method: 'GET', path: '/orders', handler: ({ user }) => services(user.id).orders.list(user.id) },
    { method: 'GET', path: '/orders/:id', handler: ({ user, params }) => services(user.id).orders.get(user.id, params.id ?? '') },
    {
      method: 'POST',
      path: '/orders/:id/test-payment',
      handler: ({ user, params }) => {
        if ((deps.payments?.provider ?? 'sandbox') !== 'sandbox') {
          throw new DomainError('FORBIDDEN', 'A confirmação de teste está desligada: o pagamento é confirmado pelo provedor.');
        }
        return services(user.id).orders.confirmTestPayment(user.id, params.id ?? '');
      },
    },
    { method: 'GET', path: '/orders/:id/refund-quote', handler: ({ user, params }) => services(user.id).orders.refundQuote(user.id, params.id ?? '') },
    {
      method: 'POST',
      path: '/orders/:id/refunds',
      status: 201,
      handler: ({ user, params, body }) => services(user.id).orders.requestRefund(user.id, params.id ?? '', body),
    },
    { method: 'POST', path: '/orders/:id/cancel', handler: ({ user, params }) => services(user.id).orders.cancel(user.id, params.id ?? '') },

    // ───────────── Webhook do provedor de pagamento (sem login; autenticado por assinatura) ─────────────
    {
      method: 'POST',
      path: '/webhooks/payments',
      auth: false,
      handler: async ({ rawBody, headers }) => {
        const secret = deps.payments?.webhookSecret;
        if (!secret || !deps.payments?.claimEvent) throw new DomainError('FORBIDDEN', 'Webhook de pagamento não configurado.');
        const header = headers[SIGNATURE_HEADER];
        if (!verifyWebhook(secret, rawBody, Array.isArray(header) ? header[0] : header)) {
          throw new DomainError('UNAUTHENTICATED', 'Assinatura inválida.');
        }
        const event = validate(webhookEventSchema, JSON.parse(rawBody));
        const fresh = await deps.payments.claimEvent({ id: event.id, type: event.type, payload: event });
        if (!fresh) return { received: true, duplicate: true };
        const system = createServices({ store: deps.storeFor(null), catalog: deps.catalog });
        if (event.type === 'payment.authorized') await system.provider.paymentAuthorized(event.data.orderId, event.data.amountBRL);
        else if (event.type === 'payment.failed') await system.provider.paymentFailed(event.data.orderId, event.data.reason);
        else await system.provider.refundCompleted(event.data.orderId, event.data.refundId);
        await deps.payments.markProcessed?.(event.id);
        return { received: true };
      },
    },

    // ───────────── SAC ─────────────
    { method: 'GET', path: '/support/tickets', handler: ({ user }) => services(user.id).support.list(user.id) },
    { method: 'POST', path: '/support/tickets', status: 201, handler: ({ user, body }) => services(user.id).support.create(user.id, body) },
    { method: 'GET', path: '/support/tickets/:id', handler: ({ user, params }) => services(user.id).support.get(user.id, params.id ?? '') },
    { method: 'POST', path: '/support/tickets/:id/messages', handler: ({ user, params, body }) => services(user.id).support.reply(user.id, params.id ?? '', body) },
    { method: 'POST', path: '/support/tickets/:id/close', handler: ({ user, params }) => services(user.id).support.close(user.id, params.id ?? '') },

    // ───────────── Assistente de viagem (IA no servidor; a chave nunca vai para o app) ─────────────
    {
      method: 'POST',
      path: '/assistant/chat',
      handler: ({ body }) => assistantChat({ apiKey: deps.assistant?.apiKey, model: deps.assistant?.model, catalog: deps.catalog }, body),
    },

    // ───────────── Programas de fidelidade ─────────────
    {
      method: 'POST',
      path: '/loyalty/balance',
      handler: async ({ user, body }) => {
        const data = validate(loyaltyBalanceSchema, body);
        return services(user.id).loyalty.balance(data.programId, data.accountNumber);
      },
    },

    // ───────────── Favoritos e pesquisas ─────────────
    { method: 'GET', path: '/favorites', handler: ({ user }) => services(user.id).favorites.list(user.id) },
    {
      method: 'POST',
      path: '/favorites/toggle',
      handler: async ({ user, body }) => {
        const data = validate(favoriteSchema, body);
        return { favorite: await services(user.id).favorites.toggle(user.id, data.kind as Favorite['kind'], data.refId) };
      },
    },
    { method: 'GET', path: '/searches', handler: ({ user }) => services(user.id).searches.list(user.id) },
    {
      method: 'POST',
      path: '/searches',
      status: 201,
      handler: async ({ user, body }) => {
        const data = validate(searchSchema, body);
        return services(user.id).searches.record(user.id, data.filters as SearchFilters, data.label);
      },
    },
  ];
  return routes;
}
