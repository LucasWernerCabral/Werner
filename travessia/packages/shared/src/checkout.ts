/**
 * Montagem do pedido e do split de pagamento.
 * Cada item vai para o seu fornecedor; a plataforma retém a comissão contratual do parceiro.
 * Pagamentos rodam no provedor "sandbox": nada é cobrado.
 */
import type { Catalog } from './catalog';
import { addDays } from './dates';
import { maskLoyaltyAccount } from './loyalty';
import { applyBps, sum } from './money';
import { hashString } from './random';
import type {
  FinancingRequest,
  Order,
  OrderItem,
  Payment,
  PaymentMethod,
  PaymentSplit,
  Plan,
} from './types';

export const TERMS_VERSION = '2026-10-demo';
export const PLATFORM_ID = 'platform';
export const PLATFORM_NAME = 'Travessia (comissão)';

/** Data de referência de cada item para custódia e estorno (início do curso, embarque, entrega do câmbio). */
export function serviceDateFor(kind: OrderItem['kind'], plan: Plan, catalog: Catalog, today: string): string | undefined {
  const course = catalog.course(plan.selections.courseId);
  const courseStart = course?.startDates.find((d) => d.id === plan.selections.startDateId)?.date;
  const depart = plan.selections.flightSearch?.departDate;
  switch (kind) {
    case 'flight':
      return depart ?? courseStart;
    case 'fx': {
      const days = catalog.offer(plan.selections.fx?.offerId)?.fx?.deliveryDays ?? 1;
      return addDays(today, days);
    }
    case 'telecom':
      return depart ?? courseStart;
    default:
      return courseStart ?? depart;
  }
}

export function buildOrderItems(plan: Plan, catalog: Catalog, newId: (p: string) => string, loyaltyAccount?: string, today = new Date().toISOString().slice(0, 10)): OrderItem[] {
  return plan.items.map((item) => {
    const partner = catalog.partner(item.partnerId);
    // Resgate com milhas: o valor em reais é taxa/complemento repassado à companhia, sem comissão.
    const commissionBps = item.miles ? 0 : partner?.commissionBps ?? 0;
    const commissionBRL = applyBps(item.totalBRL, commissionBps);
    return {
      id: newId('oi'),
      planItemId: item.id,
      kind: item.kind,
      title: item.title,
      detail: item.detail,
      partnerId: item.partnerId,
      partnerName: item.partnerName,
      totalBRL: item.totalBRL,
      commissionBps,
      commissionBRL,
      supplierBRL: item.totalBRL - commissionBRL,
      supplierStatus: 'pending',
      policyId: item.policyId,
      serviceDate: serviceDateFor(item.kind, plan, catalog, today),
      escrow: { status: 'awaiting_payment', rule: 'Aguardando pagamento.', refundedBRL: 0 },
      miles:
        item.miles && loyaltyAccount
          ? { ...item.miles, accountMasked: maskLoyaltyAccount(loyaltyAccount), status: 'reserved' }
          : undefined,
    };
  });
}

/** Agrupa por fornecedor e acrescenta a linha da plataforma. Soma sempre igual ao total do pedido. */
export function computeSplits(items: OrderItem[]): PaymentSplit[] {
  const bySupplier = new Map<string, PaymentSplit>();
  for (const item of items) {
    const current = bySupplier.get(item.partnerId);
    if (current) current.amountBRL += item.supplierBRL;
    else bySupplier.set(item.partnerId, { recipientId: item.partnerId, recipientName: item.partnerName, role: 'supplier', amountBRL: item.supplierBRL });
  }
  const platform = sum(items.map((i) => i.commissionBRL));
  return [...bySupplier.values(), { recipientId: PLATFORM_ID, recipientName: PLATFORM_NAME, role: 'platform', amountBRL: platform }];
}

/** Código PIX de TESTE no formato copia-e-cola; não é pagável. */
export function sandboxPixCode(orderId: string, amountBRL: number): string {
  const value = (amountBRL / 100).toFixed(2);
  return `00020126360014BR.GOV.BCB.PIX0114SANDBOX-TESTE52040000530398654${String(value.length).padStart(2, '0')}${value}5802BR5915TRAVESSIA TESTE6009SAO PAULO62140510${orderId.slice(-10)}6304DEMO`;
}

export function orderCode(orderId: string): string {
  return `TRV-${hashString(orderId).toString(36).toUpperCase().padStart(7, '0').slice(0, 7)}`;
}

export interface BuildOrderInput {
  plan: Plan;
  catalog: Catalog;
  method: PaymentMethod;
  financing?: FinancingRequest;
  now: Date;
  newId: (prefix: string) => string;
  /** Conta do programa de fidelidade do cliente, quando a passagem é paga com milhas. */
  loyaltyAccount?: string;
  idempotencyKey?: string;
}

export function buildOrder({ plan, catalog, method, financing, now, newId, loyaltyAccount, idempotencyKey }: BuildOrderInput): Order {
  const id = newId('ord');
  const createdAt = now.toISOString();
  const items = buildOrderItems(plan, catalog, newId, loyaltyAccount, createdAt.slice(0, 10));
  const proposal = financing?.proposals.find((p) => p.id === financing.chosenProposalId);
  const totalBRL = sum(items.map((i) => i.totalBRL));
  const financedBRL = method === 'financing' && financing ? totalBRL - financing.downBRL : 0;
  const chargeBRL = totalBRL - financedBRL;
  const payment: Payment = {
    id: newId('pay'),
    provider: 'sandbox',
    method,
    status: 'pending',
    chargeBRL,
    financedBRL,
    lenderId: financedBRL > 0 ? proposal?.lenderId : undefined,
    lenderName: financedBRL > 0 ? proposal?.lenderName : undefined,
    pixCode: method === 'pix' || (method === 'financing' && chargeBRL > 0) ? sandboxPixCode(id, chargeBRL) : undefined,
    createdAt,
    splits: computeSplits(items),
    isTest: true,
  };
  return {
    id,
    code: orderCode(id),
    userId: plan.userId,
    planId: plan.id,
    planName: plan.name,
    status: 'pending_payment',
    items,
    totalBRL,
    payment,
    financingRequestId: method === 'financing' ? financing?.id : undefined,
    termsVersion: TERMS_VERSION,
    acceptedAt: createdAt,
    createdAt,
    idempotencyKey,
    refunds: [],
    ledger: [],
    isTest: true,
  };
}
