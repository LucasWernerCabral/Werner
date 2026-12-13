/**
 * Repositório conectado à API (EXPO_PUBLIC_DATA_MODE=api).
 * Login pelo Supabase Auth (endpoints REST do GoTrue); dados pela API Node com o token de acesso.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureStorage } from '../lib/secure-storage';
import {
  Catalog,
  DomainError,
  type CatalogData,
  type DomainErrorCode,
  type UserProfile,
} from '@travessia/shared';
import type { Repository } from './repository';

/** Tokens ficam no Keychain/Keystore; o cadastro pendente (sem segredos) fica no armazenamento comum. */
const SESSION_KEY = 'travessia.session.v1';
const PENDING_KEY = 'travessia:pending-signup:v1';

interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface HttpConfig {
  apiUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function createHttpRepository(config: HttpConfig): Repository {
  let session: Session | null = null;
  let catalogCache: Catalog | null = null;

  const saveSession = async (s: Session | null) => {
    session = s;
    if (s) await secureStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else await secureStorage.removeItem(SESSION_KEY);
  };

  async function auth(path: string, body: unknown): Promise<Session> {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
      msg?: string;
    };
    if (res.ok && path === 'signup' && !json.access_token) {
      // Projeto com confirmação de e-mail: a sessão só existe depois do clique no link.
      throw new DomainError('CONFLICT', 'Enviamos um link de confirmação para o seu e-mail. Confirme e depois entre com sua senha.', { confirmEmail: true });
    }
    if (!res.ok || !json.access_token || !json.refresh_token) {
      throw new DomainError('UNAUTHENTICATED', json.error_description ?? json.msg ?? 'E-mail ou senha incorretos.');
    }
    return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  }

  async function token(): Promise<string | null> {
    if (!session) return null;
    if (session.expiresAt - Date.now() < 60_000) {
      try {
        await saveSession(await auth('token?grant_type=refresh_token', { refresh_token: session.refreshToken }));
      } catch {
        await saveSession(null);
        return null;
      }
    }
    return session?.accessToken ?? null;
  }

  async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const bearer = await token();
    const res = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => ({}))) as { error?: { code: DomainErrorCode; message: string; details?: Record<string, unknown> } };
    if (!res.ok) {
      const err = json.error;
      throw new DomainError(err?.code ?? 'VALIDATION', err?.message ?? `Erro ${res.status}`, err?.details);
    }
    return json as T;
  }

  const qs = (params: Record<string, unknown>) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null);
    return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()}` : '';
  };

  return {
    mode: 'api',

    async init() {
      const raw = await secureStorage.getItem(SESSION_KEY).catch(() => null);
      session = raw ? (JSON.parse(raw) as Session) : null;
    },

    async catalogSnapshot() {
      if (!catalogCache) catalogCache = new Catalog(await api<CatalogData>('GET', '/catalog/snapshot'));
      return catalogCache;
    },

    auth: {
      async current() {
        if (!(await token())) return null;
        try {
          return await api<UserProfile>('GET', '/me');
        } catch {
          return null;
        }
      },
      async signIn(input) {
        await saveSession(await auth('token?grant_type=password', { email: input.email, password: input.password }));
        // Cadastro que aguardava confirmação de e-mail: registra perfil e consentimentos no primeiro login.
        const pending = await AsyncStorage.getItem(PENDING_KEY).catch(() => null);
        if (pending) {
          const data = JSON.parse(pending) as { email: string; body: Record<string, unknown> };
          if (data.email === input.email) {
            await AsyncStorage.removeItem(PENDING_KEY);
            return api<UserProfile>('POST', '/me/register', data.body);
          }
        }
        return api<UserProfile>('GET', '/me');
      },
      async signUp(input) {
        const body = {
          name: input.name,
          countryOfOrigin: input.countryOfOrigin,
          marketing: input.marketing,
          acceptTerms: input.acceptTerms,
          acceptPrivacy: input.acceptPrivacy,
        };
        await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ email: input.email, body }));
        await saveSession(await auth('signup', { email: input.email, password: input.password, data: { name: input.name } }));
        await AsyncStorage.removeItem(PENDING_KEY);
        return api<UserProfile>('POST', '/me/register', body);
      },
      async signOut() {
        await saveSession(null);
      },
      updateProfile: (input) => api('PATCH', '/me', input),
      completeOnboarding: (input) => api('POST', '/me/onboarding', input),
      setMarketingConsent: (granted) => api('POST', '/me/consents', { kind: 'marketing', granted }),
      exportData: async () => JSON.stringify(await api('GET', '/me/export'), null, 2),
      async deleteAccount() {
        await api('DELETE', '/me');
        await saveSession(null);
      },
    },

    catalog: {
      search: (filters) => api('GET', `/catalog/search${qs({ ...filters })}`),
      destinations: () => api('GET', '/catalog/destinations'),
      school: (id) => api('GET', `/catalog/schools/${encodeURIComponent(id)}`),
      course: (id) => api('GET', `/catalog/courses/${encodeURIComponent(id)}`),
      searchFlights: (params) => api('POST', '/catalog/flights/search', params),
      flightCalendar: (params, dates, vary) => api('POST', '/catalog/flights/calendar', { params, dates, vary }),
      fxQuotes: (country, amount) => api('GET', `/catalog/fx-quotes${qs({ country, amount })}`),
      offers: (category, country) => api('GET', `/catalog/offers/${category}${qs({ country })}`),
      addons: (country) => api('GET', `/catalog/addons${qs({ country })}`),
    },

    plans: {
      list: () => api('GET', '/plans'),
      get: (id) => api('GET', `/plans/${id}`),
      create: (patch) => api('POST', '/plans', patch ?? {}),
      update: (id, patch) => api('PATCH', `/plans/${id}`, patch),
      requote: (id) => api('POST', `/plans/${id}/requote`),
      remove: (id) => api('DELETE', `/plans/${id}`),
    },

    financing: {
      simulate: (planId, input) => api('POST', `/plans/${planId}/financing/simulate`, input),
      submit: (planId, input) => api('POST', `/plans/${planId}/financing`, input),
      get: (id) => api('GET', `/financing/${id}`),
      list: () => api('GET', '/financing'),
      cancel: (id) => api('POST', `/financing/${id}/cancel`),
    },

    checkout: {
      prepare: (planId) => api('GET', `/plans/${planId}/checkout`),
      place: (planId, input) => api('POST', `/plans/${planId}/checkout`, input),
    },

    orders: {
      list: () => api('GET', '/orders'),
      get: (id) => api('GET', `/orders/${id}`),
      confirmTestPayment: (id) => api('POST', `/orders/${id}/test-payment`),
      refundQuote: (id) => api('GET', `/orders/${id}/refund-quote`),
      requestRefund: (id, input) => api('POST', `/orders/${id}/refunds`, input),
      cancel: (id) => api('POST', `/orders/${id}/cancel`),
    },

    support: {
      list: () => api('GET', '/support/tickets'),
      get: (id) => api('GET', `/support/tickets/${id}`),
      create: (input) => api('POST', '/support/tickets', input),
      reply: (id, input) => api('POST', `/support/tickets/${id}/messages`, input),
      close: (id) => api('POST', `/support/tickets/${id}/close`),
    },

    assistant: {
      processing: 'cloud-ai',
      chat: (input) => api('POST', '/assistant/chat', input),
    },

    favorites: {
      list: () => api('GET', '/favorites'),
      toggle: async (kind, refId) => (await api<{ favorite: boolean }>('POST', '/favorites/toggle', { kind, refId })).favorite,
    },

    searches: {
      list: () => api('GET', '/searches'),
      record: (filters, label) => api('POST', '/searches', { filters, label }),
    },

    loyalty: {
      balance: (programId, accountNumber) => api('POST', '/loyalty/balance', { programId, accountNumber }),
    },
  };
}
