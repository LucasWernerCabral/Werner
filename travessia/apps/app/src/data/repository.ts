/**
 * Contrato de dados do app. As telas só conhecem esta interface.
 * - LocalRepository: modo demonstração, tudo no aparelho, mesmas regras da API (pacote shared).
 * - HttpRepository: fala com a API Node (Supabase Auth + PostgreSQL).
 */
import type {
  AssistantReply,
  Catalog,
  CheckoutInput,
  Favorite,
  FinancingProposal,
  FinancingRequest,
  FinancingSubmitInput,
  OnboardingInput,
  Order,
  PlanPatch,
  PlanView,
  ProfileInput,
  SearchEntry,
  SearchFilters,
  Services,
  SignInInput,
  SignUpInput,
  TripRequest,
  UserProfile,
} from '@travessia/shared';

type WithoutUser<F> = F extends (userId: string, ...rest: infer A) => infer R ? (...args: A) => R : never;
type Bound<T> = { [K in keyof T]: WithoutUser<T[K]> };

export interface AuthApi {
  current(): Promise<UserProfile | null>;
  signIn(input: SignInInput): Promise<UserProfile>;
  signUp(input: SignUpInput): Promise<UserProfile>;
  /** Só no modo demonstração. */
  signInDemo?: () => Promise<UserProfile>;
  signOut(): Promise<void>;
  updateProfile(input: ProfileInput): Promise<UserProfile>;
  completeOnboarding(input: OnboardingInput): Promise<UserProfile>;
  setMarketingConsent(granted: boolean): Promise<UserProfile>;
  exportData(): Promise<string>;
  deleteAccount(): Promise<void>;
}

export interface Repository {
  mode: 'demo' | 'api';
  init(): Promise<void>;
  /** Catálogo completo para consultas síncronas nas telas (nomes, moedas, aeroportos). */
  catalogSnapshot(): Promise<Catalog>;
  auth: AuthApi;
  catalog: Services['catalog'];
  plans: Bound<Services['plans']>;
  financing: Bound<Services['financing']>;
  checkout: Bound<Services['checkout']>;
  orders: Bound<Services['orders']>;
  favorites: { list(): Promise<Favorite[]>; toggle(kind: Favorite['kind'], refId: string): Promise<boolean> };
  searches: { list(): Promise<SearchEntry[]>; record(filters: SearchFilters, label: string): Promise<SearchEntry> };
  loyalty: Services['loyalty'];
  support: Bound<Services['support']>;
  assistant: {
    /** Demonstração: motor local no aparelho. Conectado: API com IA (Claude) usando o mesmo motor como ferramenta. */
    chat(input: AssistantInput): Promise<AssistantReply>;
    /** Onde as mensagens são processadas, para o aviso de privacidade. */
    processing: 'device' | 'cloud-ai';
  };
}

export interface AssistantInput {
  message: string;
  request?: TripRequest;
  history: { role: 'user' | 'assistant'; text: string }[];
}

export type { CheckoutInput, FinancingProposal, FinancingRequest, FinancingSubmitInput, Order, PlanPatch, PlanView };
