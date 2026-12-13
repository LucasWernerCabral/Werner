-- Pagamento centralizado com custódia, repasse orquestrado, estorno, razão imutável e SAC.
-- O dinheiro fica em subcontas de um provedor de pagamento autorizado pelo Banco Central;
-- este banco registra o que aconteceu (e confere), não guarda saldo de clientes.

alter type order_status add value if not exists 'partially_refunded';
alter type order_status add value if not exists 'refunded';
alter type payment_status add value if not exists 'partially_refunded';

create type escrow_status as enum ('awaiting_payment', 'held', 'released', 'refunded');
create type refund_reason as enum ('arrependimento', 'desistencia', 'mudanca_datas', 'visto_negado', 'problema_fornecedor', 'outro');
create type ledger_kind as enum ('charge', 'release', 'refund', 'reversal');
create type ticket_category as enum ('pedido', 'estorno', 'pagamento', 'financiamento', 'milhas', 'conta', 'duvida', 'outro');

-- ───────────── Pedido: chave de idempotência e cancelamento ─────────────
alter table orders
  add column idempotency_key text check (idempotency_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  add column cancelled_at timestamptz;
create unique index orders_idempotency_idx on orders (user_id, idempotency_key) where idempotency_key is not null;

alter table payments
  add column lender_id text references partners (id),
  add column lender_name text,
  add constraint payments_lender_when_financed check (financed_brl = 0 or lender_id is not null);

-- ───────────── Custódia por item ─────────────
alter table order_items
  add column service_date date,
  add column escrow_status escrow_status not null default 'awaiting_payment',
  add column escrow_release_at timestamptz,
  add column escrow_rule text not null default '',
  add column escrow_released_at timestamptz,
  add column escrow_refunded_brl cents not null default 0,
  add column escrow_refund_id text,
  add constraint order_items_refund_le_total check (escrow_refunded_brl <= total_brl),
  add constraint order_items_refunded_all check (escrow_status <> 'refunded' or escrow_refunded_brl = total_brl);
create index order_items_escrow_due_idx on order_items (escrow_release_at) where escrow_status = 'held';

-- ───────────── Estornos (a tabela antiga nunca foi usada) ─────────────
drop table refunds;
create table refunds (
  id text primary key,
  order_id text not null references orders (id),
  status refund_status not null,
  reason refund_reason not null,
  note text check (length(note) <= 1000),
  amount_brl cents not null,
  to_customer_brl cents not null,
  to_lender_brl cents not null,
  method payment_method not null,
  miles_returned bigint not null default 0 check (miles_returned >= 0),
  requested_at timestamptz not null,
  approved_at timestamptz,
  completed_at timestamptz,
  ticket_protocol text,
  is_test boolean not null default true,
  check (to_customer_brl + to_lender_brl = amount_brl),
  check (status <> 'requested' or amount_brl = 0)
);
create index refunds_order_idx on refunds (order_id);

create table refund_lines (
  refund_id text not null references refunds (id) on delete cascade,
  order_item_id text not null references order_items (id),
  title text not null,
  partner_name text not null,
  total_brl cents not null,
  percent integer not null check (percent between 0 and 100),
  refund_brl cents not null,
  rule text not null default '',
  miles_back bigint check (miles_back >= 0),
  primary key (refund_id, order_item_id),
  check (refund_brl <= total_brl)
);

-- ───────────── Razão (ledger) imutável ─────────────
create table ledger_entries (
  id text primary key,
  tx_id text not null,
  order_id text not null references orders (id),
  order_item_id text references order_items (id),
  kind ledger_kind not null,
  from_account text not null check (from_account ~ '^(customer|custody|platform|supplier:.+|lender:.+)$'),
  to_account text not null check (to_account ~ '^(customer|custody|platform|supplier:.+|lender:.+)$'),
  amount_brl cents not null check (amount_brl > 0),
  at timestamptz not null default now(),
  check (from_account <> to_account)
);
create index ledger_order_idx on ledger_entries (order_id, at);
create index ledger_to_idx on ledger_entries (to_account);
create index ledger_from_idx on ledger_entries (from_account);

create or replace function app.forbid_ledger_change() returns trigger
language plpgsql as $$
begin
  raise exception 'ledger_entries é somente inserção: corrija com um lançamento de estorno' using errcode = '42501';
end $$;
create trigger ledger_immutable before update or delete on ledger_entries for each row execute function app.forbid_ledger_change();
create trigger ledger_no_truncate before truncate on ledger_entries for each statement execute function app.forbid_ledger_change();

-- Saldo em custódia por pedido (conferência diária contra o extrato do provedor).
create or replace view app.order_custody as
  select order_id,
         coalesce(sum(amount_brl) filter (where to_account = 'custody'), 0)
       - coalesce(sum(amount_brl) filter (where from_account = 'custody'), 0) as custody_brl
    from ledger_entries
   group by order_id;
revoke all on app.order_custody from public, anon, authenticated;
grant select on app.order_custody to service_role;

-- Webhooks do provedor: cada evento é processado uma única vez.
create table webhook_events (
  id text primary key,
  provider text not null,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- Devolve uma vaga (pedido cancelado ou curso estornado).
create or replace function app.release_seat(p_start_date_id text) returns void
language sql as $$
  update course_start_dates set seats_taken = greatest(seats_taken - 1, 0) where id = p_start_date_id;
$$;
revoke execute on function app.release_seat(text) from public, anon, authenticated;
grant execute on function app.release_seat(text) to service_role;

-- ───────────── SAC (a tabela antiga nunca foi usada) ─────────────
drop table support_tickets;
create table support_tickets (
  id text primary key,
  protocol text not null unique,
  user_id uuid not null references profiles (id) on delete cascade,
  category ticket_category not null,
  subject text not null check (length(subject) between 4 and 120),
  order_id text references orders (id) on delete set null,
  refund_id text references refunds (id) on delete set null,
  channel text not null check (channel in ('app', 'chat')),
  status ticket_status not null default 'open',
  assignee uuid references profiles (id),
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_test boolean not null default true
);
create index support_tickets_user_idx on support_tickets (user_id, updated_at desc);
create index support_tickets_due_idx on support_tickets (due_at) where status in ('open', 'in_progress');

create table support_messages (
  id text primary key,
  ticket_id text not null references support_tickets (id) on delete cascade,
  author text not null check (author in ('user', 'agent', 'bot')),
  author_name text not null,
  body text not null check (length(body) between 1 and 4000),
  at timestamptz not null default now()
);
create index support_messages_ticket_idx on support_messages (ticket_id, at);

-- ───────────── Acesso ─────────────
do $$
declare t text;
begin
  foreach t in array array['refunds', 'refund_lines', 'ledger_entries', 'webhook_events', 'support_tickets', 'support_messages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Estudante lê o que é seu; parceiro lê o que envolve seus itens; admin lê tudo. Escrita só pela API.
grant select on refunds, refund_lines, ledger_entries, support_tickets, support_messages to authenticated;
create policy refunds_read on refunds for select to authenticated using (
  exists (select 1 from orders o where o.id = refunds.order_id and o.user_id = auth.uid())
  or exists (select 1 from refund_lines l join order_items i on i.id = l.order_item_id where l.refund_id = refunds.id and i.partner_id in (select app.my_partner_ids()))
  or app.is_admin()
);
create policy refund_lines_read on refund_lines for select to authenticated using (
  exists (select 1 from order_items i join orders o on o.id = i.order_id where i.id = refund_lines.order_item_id and (o.user_id = auth.uid() or i.partner_id in (select app.my_partner_ids())))
  or app.is_admin()
);
create policy ledger_read on ledger_entries for select to authenticated using (
  exists (select 1 from orders o where o.id = ledger_entries.order_id and o.user_id = auth.uid())
  or from_account in (select 'supplier:' || p from app.my_partner_ids() p)
  or to_account in (select 'supplier:' || p from app.my_partner_ids() p)
  or app.is_admin()
);
create policy tickets_read on support_tickets for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy messages_read on support_messages for select to authenticated using (
  exists (select 1 from support_tickets t where t.id = support_messages.ticket_id and (t.user_id = auth.uid() or app.is_admin()))
);
-- webhook_events: sem políticas → apenas service_role.
