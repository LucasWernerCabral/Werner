-- Passagens pagas com milhas do próprio cliente (resgate por parceria com o programa de fidelidade).
-- A plataforma não compra, não vende e não intermedeia milhas de terceiros.

create table loyalty_programs (
  id text primary key,
  name text not null,
  airline_code char(3) not null references airlines (code) on delete cascade,
  partner_id text not null references partners (id) on delete cascade,
  active boolean not null default true
);

alter table loyalty_programs enable row level security;
alter table loyalty_programs force row level security;
grant select on loyalty_programs to anon, authenticated;
grant all on loyalty_programs to service_role;
create policy loyalty_programs_read on loyalty_programs for select using (active and app.partner_visible(partner_id));

-- Item do planejamento: parte em reais em total_brl; parte em milhas nestas colunas.
alter table plan_items
  add column miles_program_id text references loyalty_programs (id),
  add column miles_program_name text,
  add column miles_amount integer check (miles_amount > 0),
  add column miles_mode text check (miles_mode in ('miles', 'mixed')),
  add constraint plan_items_miles_complete check (
    (miles_amount is null) = (miles_program_id is null) and (miles_amount is null) = (miles_mode is null)
  );

-- Item do pedido: conta mascarada do cliente e situação do débito no programa.
alter table order_items
  add column miles_program_id text references loyalty_programs (id),
  add column miles_program_name text,
  add column miles_amount integer check (miles_amount > 0),
  add column miles_mode text check (miles_mode in ('miles', 'mixed')),
  add column loyalty_account_masked text,
  add column miles_status text check (miles_status in ('reserved', 'debited', 'refunded')),
  add constraint order_items_miles_complete check (
    (miles_amount is null) = (miles_status is null) and (miles_amount is null) = (loyalty_account_masked is null)
  ),
  -- Resgate com milhas não gera comissão sobre taxas repassadas à companhia.
  add constraint order_items_miles_no_commission check (miles_amount is null or commission_brl = 0);

create index order_items_miles_idx on order_items (miles_program_id) where miles_amount is not null;
