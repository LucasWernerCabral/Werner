/** Implementação PostgreSQL da porta de dados usada pelas regras de negócio (pacote shared). */
import type {
  AuditEntry,
  DataStore,
  Favorite,
  FinancingRequest,
  LedgerEntry,
  Order,
  Plan,
  PlanItem,
  Refund,
  SearchEntry,
  SupportTicket,
} from '@travessia/shared';
import { Database, iso, isoOpt, json, num, opt, values, type Queryable } from './database';

type Row = Record<string, unknown>;

// ───────────── Planos ─────────────
function toPlan(r: Row, items: PlanItem[]): Plan {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    status: r.status as Plan['status'],
    selections: json(r.selections),
    items,
    totalBRL: num(r.total_brl),
    pricedAt: iso(r.priced_at),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    orderId: opt(r.order_id as string | null),
  };
}

function toPlanItem(r: Row): PlanItem {
  return {
    id: String(r.id),
    kind: r.kind as PlanItem['kind'],
    step: r.step as PlanItem['step'],
    title: String(r.title),
    detail: String(r.detail),
    partnerId: String(r.partner_id),
    partnerName: String(r.partner_name),
    original: { amount: num(r.original_amount), currency: String(r.original_currency) as PlanItem['original']['currency'] },
    fxRate: num(r.fx_rate),
    totalBRL: num(r.total_brl),
    expiresAt: isoOpt(r.expires_at),
    policyId: opt(r.policy_id as string | null),
    miles:
      r.miles_amount === null || r.miles_amount === undefined
        ? undefined
        : { programId: String(r.miles_program_id), programName: String(r.miles_program_name), amount: num(r.miles_amount), mode: r.miles_mode as 'miles' | 'mixed' },
  };
}

async function loadPlans(q: Queryable, where: string, params: unknown[]): Promise<Plan[]> {
  const { rows } = await q.query(`select * from plans where ${where} order by updated_at desc`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const items = await q.query(`select * from plan_items where plan_id = any($1) order by plan_id, position`, [ids]);
  return rows.map((r) => toPlan(r, items.rows.filter((i) => i.plan_id === r.id).map(toPlanItem)));
}

async function savePlan(q: Queryable, plan: Plan) {
  await q.query(
    `insert into plans (id, user_id, name, status, selections, total_brl, priced_at, order_id, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (id) do update set name = excluded.name, status = excluded.status, selections = excluded.selections,
       total_brl = excluded.total_brl, priced_at = excluded.priced_at, order_id = excluded.order_id, updated_at = excluded.updated_at`,
    [plan.id, plan.userId, plan.name, plan.status, JSON.stringify(plan.selections), plan.totalBRL, plan.pricedAt, plan.orderId ?? null, plan.createdAt, plan.updatedAt],
  );
  await q.query(`delete from plan_items where plan_id = $1`, [plan.id]);
  if (plan.items.length) {
    const v = values(
      plan.items.map((i, idx) => [
        plan.id, i.id, idx, i.kind, i.step, i.title, i.detail, i.partnerId, i.partnerName,
        i.original.amount, i.original.currency, i.fxRate, i.totalBRL, i.expiresAt ?? null, i.policyId ?? null,
        i.miles?.programId ?? null, i.miles?.programName ?? null, i.miles?.amount ?? null, i.miles?.mode ?? null,
      ]),
    );
    await q.query(
      `insert into plan_items (plan_id, id, position, kind, step, title, detail, partner_id, partner_name,
        original_amount, original_currency, fx_rate, total_brl, expires_at, policy_id,
        miles_program_id, miles_program_name, miles_amount, miles_mode) values ${v.sql}`,
      v.params,
    );
  }
}

// ───────────── Financiamento ─────────────
async function loadFinancing(q: Queryable, where: string, params: unknown[]): Promise<FinancingRequest[]> {
  const { rows } = await q.query(`select * from financing_requests where ${where} order by created_at desc`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const proposals = await q.query(`select * from credit_proposals where request_id = any($1) order by request_id, total_paid_brl`, [ids]);
  const events = await q.query(`select * from financing_events where request_id = any($1) order by request_id, at, id`, [ids]);
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    planId: String(r.plan_id),
    planName: String(r.plan_name),
    totalBRL: num(r.total_brl),
    downBRL: num(r.down_brl),
    installments: num(r.installments),
    declaredIncomeBRL: num(r.declared_income_brl),
    cpfMasked: String(r.cpf_masked),
    chosenProposalId: opt(r.chosen_proposal_id as string | null),
    status: r.status as FinancingRequest['status'],
    createdAt: iso(r.created_at),
    submittedAt: isoOpt(r.submitted_at),
    isDemo: true,
    proposals: proposals.rows
      .filter((p) => p.request_id === r.id)
      .sort((a, b) => Number(b.eligible) - Number(a.eligible) || num(a.total_paid_brl) - num(b.total_paid_brl))
      .map((p) => ({
        id: String(p.id),
        lenderId: String(p.lender_id),
        lenderName: String(p.lender_name),
        eligible: Boolean(p.eligible),
        ineligibleReason: opt(p.ineligible_reason as string | null),
        installments: num(p.installments),
        monthlyRate: num(p.monthly_rate),
        installmentBRL: num(p.installment_brl),
        tacBRL: num(p.tac_brl),
        financedBRL: num(p.financed_brl),
        totalPaidBRL: num(p.total_paid_brl),
        cetMonthly: num(p.cet_monthly),
        cetAnnual: num(p.cet_annual),
        isDemo: true as const,
      })),
    events: events.rows
      .filter((e) => e.request_id === r.id)
      .map((e) => ({ status: e.status as FinancingRequest['status'], at: iso(e.at), note: String(e.note) })),
  }));
}

async function saveFinancing(q: Queryable, f: FinancingRequest) {
  await q.query(
    `insert into financing_requests (id, user_id, plan_id, plan_name, total_brl, down_brl, installments, declared_income_brl,
       cpf_masked, chosen_proposal_id, status, created_at, submitted_at, is_demo)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true)
     on conflict (id) do update set status = excluded.status, chosen_proposal_id = excluded.chosen_proposal_id`,
    [f.id, f.userId, f.planId, f.planName, f.totalBRL, f.downBRL, f.installments, f.declaredIncomeBRL, f.cpfMasked,
      f.chosenProposalId ?? null, f.status, f.createdAt, f.submittedAt ?? null],
  );
  await q.query(`delete from credit_proposals where request_id = $1`, [f.id]);
  if (f.proposals.length) {
    const v = values(
      f.proposals.map((p) => [
        f.id, p.id, p.lenderId, p.lenderName, p.eligible, p.ineligibleReason ?? null, p.installments, p.monthlyRate,
        p.installmentBRL, p.tacBRL, p.financedBRL, p.totalPaidBRL, p.cetMonthly, p.cetAnnual,
      ]),
    );
    await q.query(
      `insert into credit_proposals (request_id, id, lender_id, lender_name, eligible, ineligible_reason, installments, monthly_rate,
        installment_brl, tac_brl, financed_brl, total_paid_brl, cet_monthly, cet_annual) values ${v.sql}`,
      v.params,
    );
  }
  await q.query(`delete from financing_events where request_id = $1`, [f.id]);
  if (f.events.length) {
    const v = values(f.events.map((e) => [f.id, e.status, e.at, e.note]));
    await q.query(`insert into financing_events (request_id, status, at, note) values ${v.sql}`, v.params);
  }
}

// ───────────── Pedidos ─────────────
function toRefund(f: Row, lines: Row[]): Refund {
  return {
    id: String(f.id),
    orderId: String(f.order_id),
    status: f.status as Refund['status'],
    reason: f.reason as Refund['reason'],
    note: opt(f.note as string | null),
    amountBRL: num(f.amount_brl),
    toCustomerBRL: num(f.to_customer_brl),
    toLenderBRL: num(f.to_lender_brl),
    method: f.method as Refund['method'],
    milesReturned: num(f.miles_returned),
    requestedAt: iso(f.requested_at),
    approvedAt: isoOpt(f.approved_at),
    completedAt: isoOpt(f.completed_at),
    ticketProtocol: opt(f.ticket_protocol as string | null),
    isTest: true,
    lines: lines
      .filter((l) => l.refund_id === f.id)
      .map((l) => ({
        orderItemId: String(l.order_item_id),
        title: String(l.title),
        partnerName: String(l.partner_name),
        totalBRL: num(l.total_brl),
        percent: num(l.percent),
        refundBRL: num(l.refund_brl),
        rule: String(l.rule),
        milesBack: l.miles_back === null || l.miles_back === undefined ? undefined : num(l.miles_back),
      })),
  };
}

function toLedger(e: Row): LedgerEntry {
  return {
    id: String(e.id),
    txId: String(e.tx_id),
    orderId: String(e.order_id),
    orderItemId: opt(e.order_item_id as string | null),
    kind: e.kind as LedgerEntry['kind'],
    from: String(e.from_account),
    to: String(e.to_account),
    amountBRL: num(e.amount_brl),
    at: iso(e.at),
  };
}

async function loadOrders(q: Queryable, splitsReader: (paymentIds: string[]) => Promise<Row[]>, where: string, params: unknown[]): Promise<Order[]> {
  const { rows } = await q.query(`select * from orders where ${where} order by created_at desc`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const items = await q.query(`select * from order_items where order_id = any($1) order by order_id, position`, [ids]);
  const payments = await q.query(`select * from payments where order_id = any($1)`, [ids]);
  const splits = await splitsReader(payments.rows.map((p) => String(p.id)));
  const refunds = await q.query(`select * from refunds where order_id = any($1) order by requested_at`, [ids]);
  const lines = refunds.rows.length
    ? (await q.query(`select * from refund_lines where refund_id = any($1)`, [refunds.rows.map((r) => r.id)])).rows
    : [];
  const ledger = await q.query(`select * from ledger_entries where order_id = any($1) order by at, id`, [ids]);
  return rows.map((r) => {
    const p = payments.rows.find((x) => x.order_id === r.id) as Row;
    return {
      id: String(r.id),
      code: String(r.code),
      userId: String(r.user_id ?? 'anonimizado'),
      planId: String(r.plan_id ?? ''),
      planName: String(r.plan_name),
      status: r.status as Order['status'],
      totalBRL: num(r.total_brl),
      financingRequestId: opt(r.financing_request_id as string | null),
      termsVersion: String(r.terms_version),
      acceptedAt: iso(r.accepted_at),
      createdAt: iso(r.created_at),
      idempotencyKey: opt(r.idempotency_key as string | null),
      cancelledAt: isoOpt(r.cancelled_at),
      isTest: true,
      refunds: refunds.rows.filter((f) => f.order_id === r.id).map((f) => toRefund(f, lines)),
      ledger: ledger.rows.filter((e) => e.order_id === r.id).map(toLedger),
      items: items.rows
        .filter((i) => i.order_id === r.id)
        .map((i) => ({
          id: String(i.id),
          planItemId: String(i.plan_item_id),
          kind: i.kind as Order['items'][number]['kind'],
          title: String(i.title),
          detail: String(i.detail),
          partnerId: String(i.partner_id),
          partnerName: String(i.partner_name),
          totalBRL: num(i.total_brl),
          commissionBps: num(i.commission_bps),
          commissionBRL: num(i.commission_brl),
          supplierBRL: num(i.supplier_brl),
          supplierStatus: i.supplier_status as Order['items'][number]['supplierStatus'],
          policyId: opt(i.policy_id as string | null),
          serviceDate: i.service_date ? iso(i.service_date).slice(0, 10) : undefined,
          escrow: {
            status: i.escrow_status as Order['items'][number]['escrow']['status'],
            releaseAt: isoOpt(i.escrow_release_at),
            rule: String(i.escrow_rule ?? ''),
            releasedAt: isoOpt(i.escrow_released_at),
            refundedBRL: num(i.escrow_refunded_brl),
            refundId: opt(i.escrow_refund_id as string | null),
          },
          miles:
            i.miles_amount === null || i.miles_amount === undefined
              ? undefined
              : {
                  programId: String(i.miles_program_id),
                  programName: String(i.miles_program_name),
                  amount: num(i.miles_amount),
                  mode: i.miles_mode as 'miles' | 'mixed',
                  accountMasked: String(i.loyalty_account_masked),
                  status: i.miles_status as 'reserved' | 'debited' | 'refunded',
                },
        })),
      payment: {
        id: String(p.id),
        provider: 'sandbox',
        method: p.method as Order['payment']['method'],
        status: p.status as Order['payment']['status'],
        chargeBRL: num(p.charge_brl),
        financedBRL: num(p.financed_brl),
        lenderId: opt(p.lender_id as string | null),
        lenderName: opt(p.lender_name as string | null),
        pixCode: opt(p.pix_code as string | null),
        createdAt: iso(p.created_at),
        authorizedAt: isoOpt(p.authorized_at),
        isTest: true,
        splits: splits
          .filter((s) => s.payment_id === p.id)
          .map((s) => ({ recipientId: String(s.recipient_id), recipientName: String(s.recipient_name), role: s.role as 'supplier' | 'platform', amountBRL: num(s.amount_brl) })),
      },
    };
  });
}

async function saveOrder(q: Queryable, o: Order) {
  await q.query(
    `insert into orders (id, code, user_id, plan_id, plan_name, status, total_brl, financing_request_id, terms_version, accepted_at, created_at, is_test, idempotency_key, cancelled_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, $12, $13)
     on conflict (id) do update set status = excluded.status, cancelled_at = excluded.cancelled_at`,
    [o.id, o.code, o.userId, o.planId || null, o.planName, o.status, o.totalBRL, o.financingRequestId ?? null, o.termsVersion, o.acceptedAt, o.createdAt, o.idempotencyKey ?? null, o.cancelledAt ?? null],
  );
  for (const [idx, i] of o.items.entries()) {
    await q.query(
      `insert into order_items (id, order_id, position, plan_item_id, kind, title, detail, partner_id, partner_name, total_brl,
         commission_bps, commission_brl, supplier_brl, supplier_status, policy_id,
         miles_program_id, miles_program_name, miles_amount, miles_mode, loyalty_account_masked, miles_status,
         service_date, escrow_status, escrow_release_at, escrow_rule, escrow_released_at, escrow_refunded_brl, escrow_refund_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)
       on conflict (id) do update set supplier_status = excluded.supplier_status, miles_status = excluded.miles_status,
         escrow_status = excluded.escrow_status, escrow_release_at = excluded.escrow_release_at, escrow_rule = excluded.escrow_rule,
         escrow_released_at = excluded.escrow_released_at, escrow_refunded_brl = excluded.escrow_refunded_brl, escrow_refund_id = excluded.escrow_refund_id`,
      [i.id, o.id, idx, i.planItemId, i.kind, i.title, i.detail, i.partnerId, i.partnerName, i.totalBRL, i.commissionBps, i.commissionBRL, i.supplierBRL, i.supplierStatus, i.policyId ?? null,
        i.miles?.programId ?? null, i.miles?.programName ?? null, i.miles?.amount ?? null, i.miles?.mode ?? null, i.miles?.accountMasked ?? null, i.miles?.status ?? null,
        i.serviceDate ?? null, i.escrow.status, i.escrow.releaseAt ?? null, i.escrow.rule, i.escrow.releasedAt ?? null, i.escrow.refundedBRL, i.escrow.refundId ?? null],
    );
    if (i.commissionBRL > 0) {
      await q.query(
        `insert into commissions (order_item_id, partner_id, amount_brl, status) values ($1, $2, $3, 'pending') on conflict (order_item_id) do nothing`,
        [i.id, i.partnerId, i.commissionBRL],
      );
    }
  }
  const p = o.payment;
  await q.query(
    `insert into payments (id, order_id, provider, method, status, charge_brl, financed_brl, pix_code, created_at, authorized_at, is_test, lender_id, lender_name)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, $12)
     on conflict (id) do update set status = excluded.status, authorized_at = excluded.authorized_at`,
    [p.id, o.id, p.provider, p.method, p.status, p.chargeBRL, p.financedBRL, p.pixCode ?? null, p.createdAt, p.authorizedAt ?? null, p.lenderId ?? null, p.lenderName ?? null],
  );
  await q.query(`delete from payment_splits where payment_id = $1`, [p.id]);
  const v = values(p.splits.map((s) => [p.id, s.recipientId, s.recipientName, s.role, s.amountBRL]));
  await q.query(`insert into payment_splits (payment_id, recipient_id, recipient_name, role, amount_brl) values ${v.sql}`, v.params);
  await q.query(`select app.check_order_split($1)`, [o.id]);
  for (const f of o.refunds) {
    await q.query(
      `insert into refunds (id, order_id, status, reason, note, amount_brl, to_customer_brl, to_lender_brl, method, miles_returned, requested_at, approved_at, completed_at, ticket_protocol)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       on conflict (id) do update set status = excluded.status, approved_at = excluded.approved_at, completed_at = excluded.completed_at,
         amount_brl = excluded.amount_brl, to_customer_brl = excluded.to_customer_brl, to_lender_brl = excluded.to_lender_brl`,
      [f.id, o.id, f.status, f.reason, f.note ?? null, f.amountBRL, f.toCustomerBRL, f.toLenderBRL, f.method, f.milesReturned, f.requestedAt, f.approvedAt ?? null, f.completedAt ?? null, f.ticketProtocol ?? null],
    );
    if (f.lines.length) {
      const v = values(f.lines.map((l) => [f.id, l.orderItemId, l.title, l.partnerName, l.totalBRL, l.percent, l.refundBRL, l.rule, l.milesBack ?? null]));
      await q.query(
        `insert into refund_lines (refund_id, order_item_id, title, partner_name, total_brl, percent, refund_brl, rule, miles_back) values ${v.sql} on conflict do nothing`,
        v.params,
      );
    }
  }
  // Razão: só acrescenta (o banco recusa alteração e exclusão).
  if (o.ledger.length) {
    const v = values(o.ledger.map((e) => [e.id, e.txId, o.id, e.orderItemId ?? null, e.kind, e.from, e.to, e.amountBRL, e.at]));
    await q.query(
      `insert into ledger_entries (id, tx_id, order_id, order_item_id, kind, from_account, to_account, amount_brl, at) values ${v.sql} on conflict (id) do nothing`,
      v.params,
    );
  }
  if (o.status === 'paid') {
    await q.query(
      `update commissions set status = 'available' where status = 'pending' and order_item_id in (select id from order_items where order_id = $1)`,
      [o.id],
    );
  }
}

// ───────────── SAC ─────────────
async function loadTickets(q: Queryable, where: string, params: unknown[]): Promise<SupportTicket[]> {
  const { rows } = await q.query(`select * from support_tickets where ${where} order by updated_at desc`, params);
  if (!rows.length) return [];
  const msgs = await q.query(`select * from support_messages where ticket_id = any($1) order by at, id`, [rows.map((r) => r.id)]);
  return rows.map((r) => ({
    id: String(r.id),
    protocol: String(r.protocol),
    userId: String(r.user_id),
    category: r.category as SupportTicket['category'],
    subject: String(r.subject),
    orderId: opt(r.order_id as string | null),
    refundId: opt(r.refund_id as string | null),
    channel: r.channel as SupportTicket['channel'],
    status: r.status as SupportTicket['status'],
    dueAt: iso(r.due_at),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    isTest: true,
    messages: msgs.rows
      .filter((m) => m.ticket_id === r.id)
      .map((m) => ({ id: String(m.id), author: m.author as 'user' | 'agent' | 'bot', authorName: String(m.author_name), body: String(m.body), at: iso(m.at) })),
  }));
}

async function saveTicket(q: Queryable, t: SupportTicket) {
  await q.query(
    `insert into support_tickets (id, protocol, user_id, category, subject, order_id, refund_id, channel, status, due_at, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     on conflict (id) do update set status = excluded.status, refund_id = excluded.refund_id, updated_at = excluded.updated_at`,
    [t.id, t.protocol, t.userId, t.category, t.subject, t.orderId ?? null, t.refundId ?? null, t.channel, t.status, t.dueAt, t.createdAt, t.updatedAt],
  );
  if (t.messages.length) {
    const v = values(t.messages.map((m) => [m.id, t.id, m.author, m.authorName, m.body, m.at]));
    await q.query(`insert into support_messages (id, ticket_id, author, author_name, body, at) values ${v.sql} on conflict (id) do nothing`, v.params);
  }
}

/**
 * Porta de dados ligada a um usuário (operações sob RLS) ou ao serviço (userId null).
 * Escritas que o estudante não pode fazer direto no banco usam sempre o escopo de serviço.
 */
export class PgStore implements DataStore {
  constructor(
    private readonly db: Database,
    private readonly userId: string | null,
  ) {}

  private user<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.userId ? this.db.asUser(this.userId, fn) : this.db.asService(fn);
  }
  private service<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.db.asService(fn);
  }

  plans: DataStore['plans'] = {
    get: (id) => this.user(async (q) => (await loadPlans(q, 'id = $1', [id]))[0]),
    listByUser: (userId) => this.user((q) => loadPlans(q, 'user_id = $1', [userId])),
    // A transição para "contratado" só acontece pela API (escopo de serviço).
    save: (plan) => (plan.status === 'ordered' ? this.service((q) => savePlan(q, plan)) : this.user((q) => savePlan(q, plan))),
    remove: (id) => this.user(async (q) => void (await q.query(`delete from plans where id = $1`, [id]))),
  };

  financing: DataStore['financing'] = {
    get: (id) => this.user(async (q) => (await loadFinancing(q, 'id = $1', [id]))[0]),
    listByUser: (userId) => this.user((q) => loadFinancing(q, 'user_id = $1', [userId])),
    save: (request) => this.service((q) => saveFinancing(q, request)),
  };

  private readSplits = (paymentIds: string[]) =>
    paymentIds.length
      ? this.service(async (q) => (await q.query(`select * from payment_splits where payment_id = any($1) order by id`, [paymentIds])).rows)
      : Promise.resolve([]);

  orders: DataStore['orders'] = {
    get: (id) => this.user(async (q) => (await loadOrders(q, this.readSplits, 'id = $1', [id]))[0]),
    listByUser: (userId) => this.user((q) => loadOrders(q, this.readSplits, 'user_id = $1', [userId])),
    save: (order) => this.service((q) => saveOrder(q, order)),
  };

  favorites: DataStore['favorites'] = {
    listByUser: (userId) =>
      this.user(async (q) =>
        (await q.query(`select user_id, kind, ref_id, at from favorites where user_id = $1 order by at desc`, [userId])).rows.map(
          (r): Favorite => ({ userId: String(r.user_id), kind: r.kind as Favorite['kind'], refId: String(r.ref_id), at: iso(r.at) }),
        ),
      ),
    add: (f) =>
      this.user(async (q) => {
        await q.query(`insert into favorites (user_id, kind, ref_id, at) values ($1, $2, $3, $4) on conflict do nothing`, [f.userId, f.kind, f.refId, f.at]);
      }),
    remove: (userId, kind, refId) =>
      this.user(async (q) => {
        await q.query(`delete from favorites where user_id = $1 and kind = $2 and ref_id = $3`, [userId, kind, refId]);
      }),
  };

  searches: DataStore['searches'] = {
    listByUser: (userId, limit) =>
      this.user(async (q) =>
        (await q.query(`select * from search_history where user_id = $1 order by at desc limit $2`, [userId, limit])).rows.map(
          (r): SearchEntry => ({ id: String(r.id), userId: String(r.user_id), label: String(r.label), filters: json(r.filters), at: iso(r.at) }),
        ),
      ),
    add: (e) =>
      this.user(async (q) => {
        await q.query(`delete from search_history where user_id = $1 and label = $2`, [e.userId, e.label]);
        await q.query(`insert into search_history (id, user_id, label, filters, at) values ($1, $2, $3, $4, $5)`, [e.id, e.userId, e.label, JSON.stringify(e.filters), e.at]);
      }),
  };

  seats: DataStore['seats'] = {
    taken: (ids) =>
      ids.length
        ? this.service(async (q) => {
            const { rows } = await q.query(`select id, seats_taken from course_start_dates where id = any($1)`, [ids]);
            return Object.fromEntries(rows.map((r) => [String(r.id), num(r.seats_taken)]));
          })
        : Promise.resolve({}),
    reserve: (id) => this.service(async (q) => Boolean((await q.query<{ ok: boolean }>(`select app.reserve_seat($1) as ok`, [id])).rows[0]?.ok)),
    release: (id) => this.service(async (q) => void (await q.query(`select app.release_seat($1)`, [id]))),
  };

  support: DataStore['support'] = {
    get: (id) => this.user(async (q) => (await loadTickets(q, 'id = $1', [id]))[0]),
    listByUser: (userId) => this.user((q) => loadTickets(q, 'user_id = $1', [userId])),
    // Protocolo, prazo e mensagens são gravados só pela API, depois da checagem de dono nas regras.
    save: (ticket) => this.service((q) => saveTicket(q, ticket)),
  };

  audit: DataStore['audit'] = {
    add: (e: AuditEntry) =>
      this.service(async (q) => {
        await q.query(`insert into audit_logs (actor_id, action, entity, entity_id, data, at) values ($1, $2, $3, $4, $5, $6)`, [
          e.actorId, e.action, e.entity, e.entityId, e.data ? JSON.stringify(e.data) : null, e.at,
        ]);
      }),
  };
}
