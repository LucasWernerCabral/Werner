/**
 * Implementação em memória da porta de dados.
 * Usada nos testes e, com persistência no aparelho, no modo demonstração do app.
 */
import type { AuditEntry, DataStore } from './ports';
import type { SupportTicket } from './support';
import type { Favorite, FinancingRequest, Order, Plan, SearchEntry } from './types';

export interface MemorySnapshot {
  version: 1;
  plans: Plan[];
  financing: FinancingRequest[];
  orders: Order[];
  favorites: Favorite[];
  searches: SearchEntry[];
  seatsTaken: Record<string, number>;
  audit: AuditEntry[];
  tickets?: SupportTicket[];
}

/** Pedidos gravados antes da custódia (versões antigas da demonstração) ganham os campos novos. */
export function normalizeLegacyOrder(order: Order): Order {
  if (Array.isArray(order.ledger) && Array.isArray(order.refunds) && order.items.every((i) => i.escrow)) return order;
  const paid = order.payment.status === 'authorized';
  return {
    ...order,
    refunds: order.refunds ?? [],
    ledger: order.ledger ?? [],
    items: order.items.map((i) =>
      i.escrow
        ? i
        : {
            ...i,
            escrow: paid
              ? { status: 'released' as const, rule: 'Pedido de teste anterior à custódia: estorno pelo SAC.', refundedBRL: 0, refundId: 'legado' }
              : { status: 'awaiting_payment' as const, rule: 'Aguardando pagamento.', refundedBRL: 0 },
          },
    ),
  };
}

export const emptySnapshot = (): MemorySnapshot => ({
  version: 1,
  plans: [],
  financing: [],
  orders: [],
  favorites: [],
  searches: [],
  seatsTaken: {},
  audit: [],
  tickets: [],
});

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class MemoryStore implements DataStore {
  private state: MemorySnapshot;
  private onChange?: (snapshot: MemorySnapshot) => void;

  constructor(initial: MemorySnapshot = emptySnapshot(), onChange?: (snapshot: MemorySnapshot) => void) {
    this.state = clone(initial);
    this.state.orders = this.state.orders.map(normalizeLegacyOrder);
    this.state.tickets = this.state.tickets ?? [];
    this.onChange = onChange;
  }

  snapshot(): MemorySnapshot {
    return clone(this.state);
  }

  /** Remove todos os dados de um usuário (direito de exclusão — LGPD). */
  purgeUser(userId: string): void {
    this.state.plans = this.state.plans.filter((p) => p.userId !== userId);
    this.state.financing = this.state.financing.filter((f) => f.userId !== userId);
    this.state.favorites = this.state.favorites.filter((f) => f.userId !== userId);
    this.state.searches = this.state.searches.filter((s) => s.userId !== userId);
    this.state.tickets = (this.state.tickets ?? []).filter((t) => t.userId !== userId);
    // Pedidos são mantidos anonimizados (obrigação de guarda de registros).
    this.state.orders = this.state.orders.map((o) => (o.userId === userId ? { ...o, userId: 'anonimizado' } : o));
    this.commit();
  }

  private commit() {
    this.onChange?.(this.snapshot());
  }

  private upsert<T extends { id: string }>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    const copy = clone(item);
    if (idx === -1) return [...list, copy];
    const next = [...list];
    next[idx] = copy;
    return next;
  }

  plans: DataStore['plans'] = {
    get: async (id) => clone(this.state.plans.find((p) => p.id === id)),
    listByUser: async (userId) => clone(this.state.plans.filter((p) => p.userId === userId)),
    save: async (plan) => {
      this.state.plans = this.upsert(this.state.plans, plan);
      this.commit();
    },
    remove: async (id) => {
      this.state.plans = this.state.plans.filter((p) => p.id !== id);
      this.commit();
    },
  };

  financing: DataStore['financing'] = {
    get: async (id) => clone(this.state.financing.find((f) => f.id === id)),
    listByUser: async (userId) => clone(this.state.financing.filter((f) => f.userId === userId)),
    save: async (request) => {
      this.state.financing = this.upsert(this.state.financing, request);
      this.commit();
    },
  };

  orders: DataStore['orders'] = {
    get: async (id) => clone(this.state.orders.find((o) => o.id === id)),
    listByUser: async (userId) => clone(this.state.orders.filter((o) => o.userId === userId)),
    save: async (order) => {
      this.state.orders = this.upsert(this.state.orders, order);
      this.commit();
    },
  };

  favorites: DataStore['favorites'] = {
    listByUser: async (userId) => clone(this.state.favorites.filter((f) => f.userId === userId)),
    add: async (favorite) => {
      this.state.favorites = [...this.state.favorites, clone(favorite)];
      this.commit();
    },
    remove: async (userId, kind, refId) => {
      this.state.favorites = this.state.favorites.filter(
        (f) => !(f.userId === userId && f.kind === kind && f.refId === refId),
      );
      this.commit();
    },
  };

  searches: DataStore['searches'] = {
    listByUser: async (userId, limit) =>
      clone(
        this.state.searches
          .filter((s) => s.userId === userId)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, limit),
      ),
    add: async (entry) => {
      const duplicate = this.state.searches.find((s) => s.userId === entry.userId && s.label === entry.label);
      this.state.searches = [...this.state.searches.filter((s) => s !== duplicate), clone(entry)].slice(-50);
      this.commit();
    },
  };

  seats: DataStore['seats'] = {
    taken: async (ids) => Object.fromEntries(ids.map((id) => [id, this.state.seatsTaken[id] ?? 0])),
    reserve: async (id, capacity) => {
      const current = this.state.seatsTaken[id] ?? 0;
      if (current >= capacity) return false;
      this.state.seatsTaken = { ...this.state.seatsTaken, [id]: current + 1 };
      this.commit();
      return true;
    },
    release: async (id) => {
      const current = this.state.seatsTaken[id] ?? 0;
      this.state.seatsTaken = { ...this.state.seatsTaken, [id]: Math.max(0, current - 1) };
      this.commit();
    },
  };

  support: DataStore['support'] = {
    get: async (id) => clone((this.state.tickets ?? []).find((t) => t.id === id)),
    listByUser: async (userId) => clone((this.state.tickets ?? []).filter((t) => t.userId === userId)),
    save: async (ticket) => {
      this.state.tickets = this.upsert(this.state.tickets ?? [], ticket);
      this.commit();
    },
  };

  audit: DataStore['audit'] = {
    add: async (entry) => {
      this.state.audit = [...this.state.audit, clone(entry)].slice(-500);
      this.commit();
    },
  };
}
