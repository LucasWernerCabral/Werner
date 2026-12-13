/**
 * Porta de persistência. O app (modo demonstração) implementa com armazenamento local;
 * a API implementa com PostgreSQL. As regras de negócio só conhecem esta interface.
 */
import type { SupportTicket } from './support';
import type { Favorite, FinancingRequest, Order, Plan, SearchEntry } from './types';

export interface AuditEntry {
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  data?: Record<string, unknown>;
  at: string;
}

export interface DataStore {
  plans: {
    get(id: string): Promise<Plan | undefined>;
    listByUser(userId: string): Promise<Plan[]>;
    save(plan: Plan): Promise<void>;
    remove(id: string): Promise<void>;
  };
  financing: {
    get(id: string): Promise<FinancingRequest | undefined>;
    listByUser(userId: string): Promise<FinancingRequest[]>;
    save(request: FinancingRequest): Promise<void>;
  };
  orders: {
    get(id: string): Promise<Order | undefined>;
    listByUser(userId: string): Promise<Order[]>;
    save(order: Order): Promise<void>;
  };
  favorites: {
    listByUser(userId: string): Promise<Favorite[]>;
    add(favorite: Favorite): Promise<void>;
    remove(userId: string, kind: Favorite['kind'], refId: string): Promise<void>;
  };
  searches: {
    listByUser(userId: string, limit: number): Promise<SearchEntry[]>;
    add(entry: SearchEntry): Promise<void>;
  };
  seats: {
    /** Vagas já ocupadas por pedidos, por data de início. */
    taken(startDateIds: string[]): Promise<Record<string, number>>;
    /** Ocupa uma vaga de forma atômica; retorna false se não houver mais vagas. */
    reserve(startDateId: string, capacity: number): Promise<boolean>;
    /** Devolve uma vaga (pedido cancelado ou curso estornado). */
    release(startDateId: string): Promise<void>;
  };
  support: {
    get(id: string): Promise<SupportTicket | undefined>;
    listByUser(userId: string): Promise<SupportTicket[]>;
    save(ticket: SupportTicket): Promise<void>;
  };
  audit: {
    add(entry: AuditEntry): Promise<void>;
  };
}
