/**
 * Pagamento centralizado com custódia e repasse orquestrado.
 *
 * O cliente paga o pacote inteiro num checkout só. O dinheiro fica em custódia numa subconta do
 * provedor de pagamento (instituição autorizada pelo Banco Central), nunca na conta bancária da
 * Travessia. Cada item é repassado ao fornecedor quando a sua regra de liberação se cumpre; a
 * comissão da plataforma sai no mesmo repasse. Estornos saem da custódia (ou revertem o repasse) e
 * voltam sempre ao meio de pagamento original. Tudo gera lançamentos imutáveis no razão (ledger),
 * conferidos por `reconcileOrder`.
 */
import type { Catalog } from './catalog';
import { DomainError } from './errors';
import { applyBps, sum } from './money';
import type { LedgerEntry, LedgerKind, Order, OrderItem, OrderStatus, PaymentStatus, Refund, RefundLine, RefundReason } from './types';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Regras de custódia e estorno (ajustáveis por contrato com cada parceiro). */
export const ESCROW_POLICY = {
  /** Direito de arrependimento em compras fora do estabelecimento (CDC, art. 49). */
  coolingOffDays: 7,
  /** Escola recebe a partir de 30 dias antes do início do curso (e nunca antes do fim do arrependimento). */
  schoolReleaseDaysBefore: 30,
  /** Passagem: cancelamento sem custo em até 24 h da compra feita com 7 dias ou mais de antecedência (Resolução ANAC 400, art. 11). */
  flightFreeCancelHours: 24,
  flightFreeCancelMinDaysBefore: 7,
  /** Ambiente de teste: o provedor simulado conclui o estorno depois destes segundos. */
  demoRefundCompletionSec: 20,
} as const;

export const ACCOUNT = {
  customer: 'customer',
  custody: 'custody',
  platform: 'platform',
  supplier: (partnerId: string) => `supplier:${partnerId}`,
  lender: (partnerId: string) => `lender:${partnerId}`,
} as const;

const toMs = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).getTime();
const toIso = (ms: number) => new Date(ms).toISOString();

// ───────────── Custódia e repasse ─────────────

export function releaseRule(item: OrderItem, paidAt: string): { releaseAt: string; rule: string } {
  const paid = toMs(paidAt);
  const service = item.serviceDate ? Math.max(toMs(item.serviceDate), paid) : paid + 30 * DAY;
  const coolingOff = paid + ESCROW_POLICY.coolingOffDays * DAY;
  switch (item.kind) {
    case 'flight':
      return { releaseAt: toIso(paid), rule: 'Repasse à companhia na emissão do bilhete.' };
    case 'fx':
      return { releaseAt: toIso(service), rule: 'Repasse na liquidação do câmbio (entrega da moeda ou carga do cartão).' };
    case 'course':
    case 'accommodation':
    case 'fee': {
      const at = Math.min(Math.max(coolingOff, service - ESCROW_POLICY.schoolReleaseDaysBefore * DAY), service);
      return { releaseAt: toIso(at), rule: 'Em custódia até 30 dias antes do início do curso, e nunca antes de 7 dias da compra.' };
    }
    default:
      return { releaseAt: toIso(Math.min(coolingOff, service)), rule: 'Em custódia por 7 dias (prazo de arrependimento) ou até o início do serviço.' };
  }
}

type NewId = (prefix: string) => string;

function entries(order: Order, kind: LedgerKind, at: string, newId: NewId, moves: [from: string, to: string, amount: number, itemId?: string][]): LedgerEntry[] {
  const txId = newId('tx');
  return moves
    .filter(([, , amount]) => amount > 0)
    .map(([from, to, amountBRL, orderItemId]) => ({ id: newId('led'), txId, orderId: order.id, orderItemId, kind, from, to, amountBRL, at }));
}

/**
 * Confirmação do pagamento pelo provedor (webhook). Valida o valor, coloca cada item em custódia
 * com a sua data de liberação e lança a entrada do dinheiro. Idempotente.
 */
export function authorizePayment(order: Order, now: Date, newId: NewId, paidAmountBRL = order.payment.chargeBRL): Order {
  if (order.payment.status !== 'pending') return order;
  if (order.status === 'cancelled') throw new DomainError('CONFLICT', 'Pedido cancelado.');
  if (paidAmountBRL !== order.payment.chargeBRL) {
    throw new DomainError('CONFLICT', 'Valor pago diferente do valor do pedido. O pagamento fica retido para análise.', {
      expected: order.payment.chargeBRL,
      received: paidAmountBRL,
    });
  }
  const at = now.toISOString();
  const lender = order.payment.lenderId ? ACCOUNT.lender(order.payment.lenderId) : 'lender:desconhecido';
  const charge = entries(order, 'charge', at, newId, [
    [ACCOUNT.customer, ACCOUNT.custody, order.payment.chargeBRL],
    [lender, ACCOUNT.custody, order.payment.financedBRL],
  ]);
  const paid: Order = {
    ...order,
    status: 'paid',
    payment: { ...order.payment, status: 'authorized', authorizedAt: at },
    // No ambiente de teste os fornecedores confirmam na hora (matrícula, emissão, liquidação).
    items: order.items.map((i) => {
      const { releaseAt, rule } = releaseRule(i, at);
      return {
        ...i,
        supplierStatus: 'confirmed',
        escrow: { ...i.escrow, status: 'held', releaseAt, rule },
        miles: i.miles ? { ...i.miles, status: 'debited' } : undefined,
      };
    }),
    ledger: [...order.ledger, ...charge],
  };
  return syncOrder(paid, now, newId);
}

function releaseItem(order: Order, item: OrderItem, at: string, newId: NewId): { item: OrderItem; ledger: LedgerEntry[] } {
  const ledger = entries(order, 'release', at, newId, [
    [ACCOUNT.custody, ACCOUNT.supplier(item.partnerId), item.supplierBRL, item.id],
    [ACCOUNT.custody, ACCOUNT.platform, item.commissionBRL, item.id],
  ]);
  return { item: { ...item, escrow: { ...item.escrow, status: 'released', releasedAt: at } }, ledger };
}

/**
 * Avança o que depende do tempo: libera repasses vencidos (fornecedor confirmado e sem estorno em
 * análise) e, no provedor de teste, conclui estornos em processamento.
 */
export function syncOrder(order: Order, now: Date, newId: NewId): Order {
  if (order.payment.status === 'pending' || order.status === 'cancelled') return order;
  const at = now.toISOString();
  let changed = false;
  const ledger: LedgerEntry[] = [];
  const items = order.items.map((i) => {
    const underReview = i.escrow.refundId && order.refunds.find((r) => r.id === i.escrow.refundId)?.status === 'requested';
    if (i.escrow.status === 'held' && i.supplierStatus === 'confirmed' && i.escrow.releaseAt && toMs(i.escrow.releaseAt) <= now.getTime() && !underReview) {
      changed = true;
      const r = releaseItem(order, i, at, newId);
      ledger.push(...r.ledger);
      return r.item;
    }
    return i;
  });
  const refunds = order.refunds.map((r) => {
    if (r.status === 'approved' && order.payment.provider === 'sandbox' && r.approvedAt && toMs(r.approvedAt) + ESCROW_POLICY.demoRefundCompletionSec * 1000 <= now.getTime()) {
      changed = true;
      return { ...r, status: 'paid' as const, completedAt: at };
    }
    return r;
  });
  return changed ? { ...order, items, refunds, ledger: [...order.ledger, ...ledger] } : order;
}

// ───────────── Estorno ─────────────

export interface RefundQuoteLine extends RefundLine {
  refundable: boolean;
  /** Por que o item não pode ser estornado agora. */
  blockedReason?: string;
}

function policyPercent(item: OrderItem, catalog: Catalog, daysBefore: number): { percent: number; rule: string } {
  const policy = catalog.policy(item.policyId);
  if (!policy) return { percent: 0, rule: 'Sem política de reembolso cadastrada para este item.' };
  const rules = [...policy.rules].sort((a, b) => b.daysBefore - a.daysBefore);
  const hit = rules.find((r) => daysBefore >= r.daysBefore);
  const percent = hit?.refundPercent ?? 0;
  return { percent, rule: `${policy.title}: ${percent}% com ${daysBefore} ${daysBefore === 1 ? 'dia' : 'dias'} de antecedência.` };
}

function milesBack(item: OrderItem, percent: number): number | undefined {
  if (!item.miles || percent <= 0) return undefined;
  return percent >= 100 ? item.miles.amount : Math.floor((item.miles.amount * percent) / 100 / 1000) * 1000;
}

/** Quanto cada item devolve se o estorno for pedido agora, e por qual regra. */
export function quoteRefund(order: Order, catalog: Catalog, now: Date): RefundQuoteLine[] {
  const base = (i: OrderItem) => ({ orderItemId: i.id, title: i.title, partnerName: i.partnerName, totalBRL: i.totalBRL });
  if (order.status === 'pending_payment' || order.status === 'cancelled' || !order.payment.authorizedAt) {
    return order.items.map((i) => ({ ...base(i), percent: 0, refundBRL: 0, rule: '', refundable: false, blockedReason: 'O pedido ainda não foi pago.' }));
  }
  const paid = toMs(order.payment.authorizedAt);
  const t = now.getTime();
  return order.items.map((i): RefundQuoteLine => {
    if (i.escrow.refundId || i.escrow.status === 'refunded' || i.escrow.refundedBRL > 0) {
      return { ...base(i), percent: 0, refundBRL: 0, rule: '', refundable: false, blockedReason: 'Este item já tem um pedido de estorno.' };
    }
    const service = i.serviceDate ? toMs(i.serviceDate) : undefined;
    let percent: number;
    let rule: string;
    if (i.kind === 'fx') {
      if (i.escrow.status === 'released') {
        percent = 0;
        rule = 'Câmbio já liquidado: a casa de câmbio pode recomprar a moeda à taxa do dia.';
      } else {
        percent = 100;
        rule = 'Câmbio ainda não liquidado: cancelamento sem custo.';
      }
    } else if (service !== undefined && t >= service) {
      percent = 0;
      rule = i.kind === 'flight' ? 'O voo já partiu.' : 'O serviço já começou.';
    } else if (i.kind === 'flight') {
      const freeWindow = t - paid <= ESCROW_POLICY.flightFreeCancelHours * HOUR;
      const boughtEarly = service === undefined || service - paid >= ESCROW_POLICY.flightFreeCancelMinDaysBefore * DAY;
      if (freeWindow && boughtEarly) {
        percent = 100;
        rule = 'Cancelamento sem custo em até 24 horas da compra, com embarque a 7 dias ou mais (Resolução ANAC 400).';
      } else {
        ({ percent, rule } = policyPercent(i, catalog, Math.floor(((service ?? t) - t) / DAY)));
      }
    } else if (t - paid <= ESCROW_POLICY.coolingOffDays * DAY) {
      percent = 100;
      rule = 'Direito de arrependimento: até 7 dias da compra (Código de Defesa do Consumidor, art. 49).';
    } else {
      ({ percent, rule } = policyPercent(i, catalog, Math.floor(((service ?? t) - t) / DAY)));
    }
    const refundBRL = Math.round((i.totalBRL * percent) / 100);
    return { ...base(i), percent, refundBRL, rule, milesBack: milesBack(i, percent), refundable: true };
  });
}

function splitDestination(order: Order, amount: number): { toCustomer: number; toLender: number } {
  const toLender = order.payment.financedBRL > 0 ? Math.round((amount * order.payment.financedBRL) / order.totalBRL) : 0;
  return { toCustomer: amount - toLender, toLender };
}

function orderStatusAfter(items: OrderItem[]): { status: OrderStatus; payment: PaymentStatus } {
  const refunded = items.filter((i) => i.escrow.refundedBRL > 0);
  if (refunded.length === 0) return { status: 'paid', payment: 'authorized' };
  const all = items.every((i) => i.escrow.status === 'refunded');
  return all ? { status: 'refunded', payment: 'refunded' } : { status: 'partially_refunded', payment: 'partially_refunded' };
}

export interface RefundRequestInput {
  itemIds: string[];
  reason: RefundReason;
  note?: string;
  /** Pede análise do SAC para itens que, pela regra, não têm reembolso. */
  requestReview?: boolean;
}

/**
 * Registra o estorno. Itens com reembolso pela regra são aprovados na hora e o dinheiro sai da
 * custódia (ou o repasse é revertido). Itens sem reembolso só seguem se o cliente pedir análise:
 * ficam retidos (sem repasse) até o SAC decidir.
 */
export function requestRefund(
  order: Order,
  catalog: Catalog,
  input: RefundRequestInput,
  now: Date,
  newId: NewId,
  ticketProtocol?: string,
): { order: Order; created: Refund[] } {
  const quote = quoteRefund(order, catalog, now);
  const selected = input.itemIds.map((id) => {
    const line = quote.find((l) => l.orderItemId === id);
    if (!line) throw new DomainError('NOT_FOUND', 'Item não encontrado neste pedido.');
    if (!line.refundable) throw new DomainError('CONFLICT', `${line.title}: ${line.blockedReason ?? 'não pode ser estornado.'}`);
    return line;
  });
  if (!selected.length) throw new DomainError('VALIDATION', 'Escolha ao menos um item.');
  const auto = selected.filter((l) => l.refundBRL > 0);
  const review = selected.filter((l) => l.refundBRL === 0);
  if (review.length && !input.requestReview) {
    throw new DomainError('VALIDATION', `Pelas regras, ${review.map((l) => l.title).join(', ')} não ${review.length === 1 ? 'tem' : 'têm'} reembolso agora. Você pode pedir uma análise ao SAC.`);
  }
  const at = now.toISOString();
  const created: Refund[] = [];
  let items = order.items;
  const ledger: LedgerEntry[] = [];

  if (auto.length) {
    const refund: Refund = {
      id: newId('rf'),
      orderId: order.id,
      status: 'approved',
      reason: input.reason,
      note: input.note,
      lines: auto.map(({ refundable: _r, blockedReason: _b, ...line }) => line),
      amountBRL: sum(auto.map((l) => l.refundBRL)),
      toCustomerBRL: 0,
      toLenderBRL: 0,
      method: order.payment.method,
      milesReturned: sum(auto.map((l) => l.milesBack ?? 0)),
      requestedAt: at,
      approvedAt: at,
      isTest: true,
    };
    for (const line of auto) {
      const item = items.find((i) => i.id === line.orderItemId) as OrderItem;
      const R = line.refundBRL;
      const kept = item.totalBRL - R;
      const keptCommission = applyBps(kept, item.commissionBps);
      const keptSupplier = kept - keptCommission;
      const dest = splitDestination(order, R);
      refund.toCustomerBRL += dest.toCustomer;
      refund.toLenderBRL += dest.toLender;
      const lender = order.payment.lenderId ? ACCOUNT.lender(order.payment.lenderId) : 'lender:desconhecido';
      if (item.escrow.status === 'held') {
        ledger.push(
          ...entries(order, 'refund', at, newId, [
            [ACCOUNT.custody, ACCOUNT.customer, dest.toCustomer, item.id],
            [ACCOUNT.custody, lender, dest.toLender, item.id],
          ]),
          ...entries(order, 'release', at, newId, [
            [ACCOUNT.custody, ACCOUNT.supplier(item.partnerId), keptSupplier, item.id],
            [ACCOUNT.custody, ACCOUNT.platform, keptCommission, item.id],
          ]),
        );
      } else {
        // Já repassado: o provedor debita fornecedor e plataforma (reversão do split) e devolve ao cliente.
        ledger.push(
          ...entries(order, 'reversal', at, newId, [
            [ACCOUNT.supplier(item.partnerId), ACCOUNT.custody, item.supplierBRL - keptSupplier, item.id],
            [ACCOUNT.platform, ACCOUNT.custody, item.commissionBRL - keptCommission, item.id],
          ]),
          ...entries(order, 'refund', at, newId, [
            [ACCOUNT.custody, ACCOUNT.customer, dest.toCustomer, item.id],
            [ACCOUNT.custody, lender, dest.toLender, item.id],
          ]),
        );
      }
      const full = kept === 0;
      items = items.map((i) =>
        i.id !== item.id
          ? i
          : {
              ...i,
              supplierStatus: full ? 'cancelled' : i.supplierStatus,
              escrow: {
                ...i.escrow,
                status: full ? 'refunded' : 'released',
                releasedAt: full ? i.escrow.releasedAt : i.escrow.releasedAt ?? at,
                refundedBRL: R,
                refundId: refund.id,
              },
              miles: i.miles && line.milesBack === i.miles.amount ? { ...i.miles, status: 'refunded' } : i.miles,
            },
      );
    }
    created.push(refund);
  }

  if (review.length) {
    const refund: Refund = {
      id: newId('rf'),
      orderId: order.id,
      status: 'requested',
      reason: input.reason,
      note: input.note,
      lines: review.map(({ refundable: _r, blockedReason: _b, ...line }) => line),
      amountBRL: 0,
      toCustomerBRL: 0,
      toLenderBRL: 0,
      method: order.payment.method,
      milesReturned: 0,
      requestedAt: at,
      ticketProtocol,
      isTest: true,
    };
    items = items.map((i) => (review.some((l) => l.orderItemId === i.id) ? { ...i, escrow: { ...i.escrow, refundId: refund.id } } : i));
    created.push(refund);
  }

  const next = orderStatusAfter(items);
  return {
    order: {
      ...order,
      status: next.status,
      payment: { ...order.payment, status: next.payment },
      items,
      refunds: [...order.refunds, ...created],
      ledger: [...order.ledger, ...ledger],
    },
    created,
  };
}

/** Cancela um pedido que ainda não foi pago (nada a estornar). */
export function cancelUnpaidOrder(order: Order, now: Date): Order {
  if (order.status !== 'pending_payment' || order.payment.status !== 'pending') {
    throw new DomainError('CONFLICT', 'Só pedidos aguardando pagamento podem ser cancelados assim. Para pedidos pagos, peça o estorno.');
  }
  return {
    ...order,
    status: 'cancelled',
    cancelledAt: now.toISOString(),
    payment: { ...order.payment, status: 'failed' },
    items: order.items.map((i) => ({ ...i, supplierStatus: 'cancelled' })),
  };
}

// ───────────── Razão e conciliação ─────────────

export function accountBalance(ledger: LedgerEntry[], account: string, orderItemId?: string): number {
  return ledger.reduce((acc, e) => {
    if (orderItemId !== undefined && e.orderItemId !== orderItemId) return acc;
    return acc + (e.to === account ? e.amountBRL : 0) - (e.from === account ? e.amountBRL : 0);
  }, 0);
}

export interface MoneySummary {
  custodyBRL: number;
  releasedBRL: number;
  refundedBRL: number;
}

/** Onde está o dinheiro do pedido agora (para mostrar ao cliente). */
export function orderMoneySummary(order: Order): MoneySummary {
  const refunded = sum(order.ledger.filter((e) => e.kind === 'refund').map((e) => e.amountBRL));
  const custody = accountBalance(order.ledger, ACCOUNT.custody);
  const released = sum(order.ledger.filter((e) => e.kind === 'release').map((e) => e.amountBRL)) -
    sum(order.ledger.filter((e) => e.kind === 'reversal').map((e) => e.amountBRL));
  return { custodyBRL: custody, releasedBRL: released, refundedBRL: refunded };
}

/**
 * Confere o razão do pedido. Lista vazia = tudo fecha. Roda nos testes e, em produção,
 * num job diário contra os extratos do provedor.
 */
export function reconcileOrder(order: Order): string[] {
  const problems: string[] = [];
  if (order.ledger.some((e) => !(e.amountBRL > 0) || !Number.isInteger(e.amountBRL))) problems.push('lançamento com valor inválido');
  if (order.payment.status === 'pending' || order.status === 'cancelled') {
    if (order.ledger.length) problems.push('pedido sem pagamento com lançamentos');
    return problems;
  }
  const charged = sum(order.ledger.filter((e) => e.kind === 'charge').map((e) => e.amountBRL));
  if (charged !== order.totalBRL) problems.push(`entrada ${charged} diferente do total ${order.totalBRL}`);
  const held = sum(order.items.filter((i) => i.escrow.status === 'held').map((i) => i.totalBRL));
  const custody = accountBalance(order.ledger, ACCOUNT.custody);
  if (custody !== held) problems.push(`custódia ${custody} diferente dos itens retidos ${held}`);
  for (const i of order.items) {
    const supplier = accountBalance(order.ledger, ACCOUNT.supplier(i.partnerId), i.id);
    const platform = accountBalance(order.ledger, ACCOUNT.platform, i.id);
    const refunded = sum(order.ledger.filter((e) => e.kind === 'refund' && e.orderItemId === i.id).map((e) => e.amountBRL));
    if (refunded !== i.escrow.refundedBRL) problems.push(`${i.id}: estorno ${refunded} diferente do registrado ${i.escrow.refundedBRL}`);
    if (i.escrow.status === 'held') {
      if (supplier || platform || refunded) problems.push(`${i.id}: item retido com movimentação`);
    } else if (supplier + platform + refunded !== i.totalBRL) {
      problems.push(`${i.id}: fornecedor ${supplier} + plataforma ${platform} + estorno ${refunded} diferente de ${i.totalBRL}`);
    }
    if (supplier < 0 || platform < 0) problems.push(`${i.id}: saldo negativo`);
  }
  return problems;
}
