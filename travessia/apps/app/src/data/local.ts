/**
 * Repositório do MODO DEMONSTRAÇÃO.
 * Usa as mesmas regras de negócio da API (pacote shared) e guarda tudo no aparelho (AsyncStorage).
 * Contas locais existem só para demonstrar o fluxo; em produção o login é do Supabase Auth.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Catalog,
  assistantTurn,
  DomainError,
  MemoryStore,
  TERMS_VERSION,
  createServices,
  emptySnapshot,
  newId,
  onboardingSchema,
  profileSchema,
  signInSchema,
  signUpSchema,
  validate,
  type MemorySnapshot,
  type Services,
  type UserProfile,
} from '@travessia/shared';
import { seed } from '@travessia/shared/seed';
import type { Repository } from './repository';
import { hashPassword } from './sha256';

const STORAGE_KEY = 'travessia:demo:v1';
export const DEMO_ACCOUNT = { email: 'estudante@travessia.demo', password: 'Intercambio2026' };

interface LocalAccount {
  profile: UserProfile;
  salt: string;
  passwordHash: string;
}

interface Persisted {
  version: 1;
  accounts: LocalAccount[];
  sessionUserId: string | null;
  data: MemorySnapshot;
}

const fresh = (): Persisted => ({ version: 1, accounts: [], sessionUserId: null, data: emptySnapshot() });

/** Pequena latência para os estados de carregamento ficarem visíveis, como numa rede real. */
const latency = () => new Promise<void>((resolve) => setTimeout(resolve, 120 + Math.random() * 160));

function demoProfile(): UserProfile {
  const at = '2026-10-01T12:00:00.000Z';
  return {
    id: 'user_demo',
    name: 'Camila Rocha',
    email: DEMO_ACCOUNT.email,
    role: 'student',
    countryOfOrigin: 'BR',
    homeAirport: 'GRU',
    interests: ['idiomas', 'trabalho_estudo'],
    preferredCityIds: ['dublin', 'toronto'],
    consents: [
      { kind: 'terms', version: TERMS_VERSION, granted: true, at },
      { kind: 'privacy', version: TERMS_VERSION, granted: true, at },
      { kind: 'marketing', version: TERMS_VERSION, granted: false, at },
    ],
    onboardingDone: true,
    createdAt: at,
  };
}

export function createLocalRepository(): Repository {
  const catalog = new Catalog(seed);
  let state: Persisted = fresh();
  let store!: MemoryStore;
  let services!: Services;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
    }, 100);
  };

  const boot = () => {
    store = new MemoryStore(state.data, (snapshot) => {
      state.data = snapshot;
      persist();
    });
    services = createServices({ store, catalog: async () => catalog });
  };

  const ensureDemoAccount = () => {
    if (state.accounts.some((a) => a.profile.email === DEMO_ACCOUNT.email)) return;
    const salt = 'demo-salt';
    state.accounts.push({ profile: demoProfile(), salt, passwordHash: hashPassword(DEMO_ACCOUNT.password, salt) });
  };

  const userId = (): string => {
    if (!state.sessionUserId) throw new DomainError('UNAUTHENTICATED', 'Entre na sua conta para continuar.');
    return state.sessionUserId;
  };

  const account = (): LocalAccount => {
    const found = state.accounts.find((a) => a.profile.id === userId());
    if (!found) throw new DomainError('UNAUTHENTICATED', 'Sessão expirada. Entre novamente.');
    return found;
  };

  const saveProfile = (profile: UserProfile) => {
    state.accounts = state.accounts.map((a) => (a.profile.id === profile.id ? { ...a, profile } : a));
    persist();
    return profile;
  };

  /** Executa um serviço com o usuário da sessão e a latência simulada. */
  const run = async <T>(fn: (uid: string) => Promise<T>): Promise<T> => {
    await latency();
    return fn(userId());
  };

  boot();

  const repo: Repository = {
    mode: 'demo',

    async init() {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Persisted;
          if (parsed.version === 1 && Array.isArray(parsed.accounts)) state = { ...fresh(), ...parsed };
        }
      } catch {
        state = fresh();
      }
      ensureDemoAccount();
      boot();
      persist();
    },

    catalogSnapshot: async () => catalog,

    auth: {
      async current() {
        if (!state.sessionUserId) return null;
        return state.accounts.find((a) => a.profile.id === state.sessionUserId)?.profile ?? null;
      },

      async signIn(input) {
        await latency();
        const data = validate(signInSchema, input);
        const found = state.accounts.find((a) => a.profile.email === data.email);
        if (!found || hashPassword(data.password, found.salt) !== found.passwordHash) {
          throw new DomainError('UNAUTHENTICATED', 'E-mail ou senha incorretos.');
        }
        state.sessionUserId = found.profile.id;
        persist();
        return found.profile;
      },

      async signInDemo() {
        return repo.auth.signIn({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password });
      },

      async signUp(input) {
        await latency();
        const data = validate(signUpSchema, input);
        if (state.accounts.some((a) => a.profile.email === data.email)) {
          throw new DomainError('CONFLICT', 'Já existe uma conta com este e-mail.', { field: 'email' });
        }
        const at = new Date().toISOString();
        const profile: UserProfile = {
          id: newId('user'),
          name: data.name,
          email: data.email,
          role: 'student',
          countryOfOrigin: data.countryOfOrigin,
          interests: [],
          preferredCityIds: [],
          consents: [
            { kind: 'terms', version: TERMS_VERSION, granted: true, at },
            { kind: 'privacy', version: TERMS_VERSION, granted: true, at },
            { kind: 'marketing', version: TERMS_VERSION, granted: data.marketing, at },
          ],
          onboardingDone: false,
          createdAt: at,
        };
        const salt = newId('salt');
        state.accounts.push({ profile, salt, passwordHash: hashPassword(data.password, salt) });
        state.sessionUserId = profile.id;
        persist();
        return profile;
      },

      async signOut() {
        state.sessionUserId = null;
        persist();
      },

      async updateProfile(input) {
        await latency();
        const data = validate(profileSchema, input);
        const current = account().profile;
        return saveProfile({
          ...current,
          name: data.name,
          phone: data.phone || undefined,
          countryOfOrigin: data.countryOfOrigin,
          homeAirport: data.homeAirport ?? current.homeAirport,
        });
      },

      async completeOnboarding(input) {
        await latency();
        const data = validate(onboardingSchema, input);
        return saveProfile({ ...account().profile, ...data, onboardingDone: true });
      },

      async setMarketingConsent(granted) {
        await latency();
        const current = account().profile;
        return saveProfile({
          ...current,
          consents: [...current.consents, { kind: 'marketing', version: TERMS_VERSION, granted, at: new Date().toISOString() }],
        });
      },

      async exportData() {
        await latency();
        const uid = userId();
        const snap = store.snapshot();
        return JSON.stringify(
          {
            exportadoEm: new Date().toISOString(),
            perfil: account().profile,
            planejamentos: snap.plans.filter((p) => p.userId === uid),
            financiamentos: snap.financing.filter((f) => f.userId === uid),
            pedidos: snap.orders.filter((o) => o.userId === uid),
            favoritos: snap.favorites.filter((f) => f.userId === uid),
            pesquisas: snap.searches.filter((s) => s.userId === uid),
            chamados: (snap.tickets ?? []).filter((t) => t.userId === uid),
          },
          null,
          2,
        );
      },

      async deleteAccount() {
        await latency();
        const uid = userId();
        store.purgeUser(uid);
        state.accounts = state.accounts.filter((a) => a.profile.id !== uid);
        state.sessionUserId = null;
        if (uid === 'user_demo') ensureDemoAccount();
        persist();
      },
    },

    catalog: {
      search: async (f) => (await latency(), services.catalog.search(f)),
      destinations: () => services.catalog.destinations(),
      school: async (id) => (await latency(), services.catalog.school(id)),
      course: async (id) => (await latency(), services.catalog.course(id)),
      searchFlights: async (p) => {
        await latency();
        await latency();
        return services.catalog.searchFlights(p);
      },
      flightCalendar: (p, dates, vary) => services.catalog.flightCalendar(p, dates, vary),
      fxQuotes: async (c, a) => (await latency(), services.catalog.fxQuotes(c, a)),
      offers: (category, country) => services.catalog.offers(category, country),
      addons: (country) => services.catalog.addons(country),
    },

    plans: {
      list: () => run((u) => services.plans.list(u)),
      get: (id) => run((u) => services.plans.get(u, id)),
      create: (patch) => run((u) => services.plans.create(u, patch)),
      update: (id, patch) => run((u) => services.plans.update(u, id, patch)),
      requote: (id) => run((u) => services.plans.requote(u, id)),
      remove: (id) => run((u) => services.plans.remove(u, id)),
    },

    financing: {
      simulate: (planId, input) => run((u) => services.financing.simulate(u, planId, input)),
      submit: (planId, input) => run((u) => services.financing.submit(u, planId, input)),
      get: (id) => run((u) => services.financing.get(u, id)),
      list: () => run((u) => services.financing.list(u)),
      cancel: (id) => run((u) => services.financing.cancel(u, id)),
    },

    checkout: {
      prepare: (planId) => run((u) => services.checkout.prepare(u, planId)),
      place: (planId, input) => run((u) => services.checkout.place(u, planId, input)),
    },

    orders: {
      list: () => run((u) => services.orders.list(u)),
      get: (id) => run((u) => services.orders.get(u, id)),
      confirmTestPayment: (id) => run((u) => services.orders.confirmTestPayment(u, id)),
      refundQuote: (id) => run((u) => services.orders.refundQuote(u, id)),
      requestRefund: (id, input) => run((u) => services.orders.requestRefund(u, id, input)),
      cancel: (id) => run((u) => services.orders.cancel(u, id)),
    },

    support: {
      list: () => run((u) => services.support.list(u)),
      get: (id) => run((u) => services.support.get(u, id)),
      create: (input) => run((u) => services.support.create(u, input)),
      reply: (id, input) => run((u) => services.support.reply(u, id, input)),
      close: (id) => run((u) => services.support.close(u, id)),
    },

    assistant: {
      processing: 'device',
      async chat(input) {
        await latency();
        await latency();
        return assistantTurn(input.message, input.request, catalog, new Date());
      },
    },

    favorites: {
      list: () => run((u) => services.favorites.list(u)),
      toggle: (kind, refId) => run((u) => services.favorites.toggle(u, kind, refId)),
    },

    searches: {
      list: () => run((u) => services.searches.list(u)),
      record: (filters, label) => run((u) => services.searches.record(u, filters, label)),
    },

    loyalty: {
      balance: async (programId, account) => {
        await latency();
        await latency();
        return services.loyalty.balance(programId, account);
      },
    },
  };

  return repo;
}
