-- Testes das políticas de acesso (RLS), funções e restrições.
-- Rodam contra um banco com migrations (+ shim local) e seed aplicados. Qualquer falha interrompe.
\set ON_ERROR_STOP 1
\set QUIET 1

-- ───────────── Fixtures (como superusuário) ─────────────
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'alice@demo.test'),
  ('00000000-0000-4000-8000-00000000000b', 'bruno@demo.test'),
  ('00000000-0000-4000-8000-00000000000c', 'parceiro.liffey@demo.test'),
  ('00000000-0000-4000-8000-00000000000d', 'admin@demo.test');
insert into user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000000d', 'admin');
insert into partner_members (partner_id, user_id, role) values ('p-liffey', '00000000-0000-4000-8000-00000000000c', 'owner');
update partners set status = 'blocked' where id = 'p-coralstreet';

insert into plans (id, user_id, name, status) values
  ('plan_a', '00000000-0000-4000-8000-00000000000a', 'Plano da Alice', 'ready'),
  ('plan_b', '00000000-0000-4000-8000-00000000000b', 'Plano do Bruno', 'draft');
insert into orders (id, code, user_id, plan_id, plan_name, total_brl, terms_version, accepted_at) values
  ('ord_a', 'TRV-TESTE1', '00000000-0000-4000-8000-00000000000a', 'plan_a', 'Plano da Alice', 100000, 'v1', now());
insert into order_items (id, order_id, position, plan_item_id, kind, title, partner_id, partner_name, total_brl, commission_bps, commission_brl, supplier_brl) values
  ('oi_1', 'ord_a', 1, 'course:x', 'course', 'Inglês Geral', 'p-liffey', 'Liffey', 80000, 1200, 9600, 70400),
  ('oi_2', 'ord_a', 2, 'telecom:x', 'telecom', 'eSIM', 'p-orbita', 'Órbita', 20000, 1500, 3000, 17000);
insert into payments (id, order_id, provider, method, charge_brl) values ('pay_a', 'ord_a', 'sandbox', 'pix', 100000);
insert into payment_splits (payment_id, recipient_id, recipient_name, role, amount_brl) values
  ('pay_a', 'p-liffey', 'Liffey', 'supplier', 70400),
  ('pay_a', 'p-orbita', 'Órbita', 'supplier', 17000),
  ('pay_a', 'platform', 'Travessia', 'platform', 12600);
insert into audit_logs (actor_id, action, entity, entity_id) values ('sistema', 'teste', 'order', 'ord_a');
insert into financing_requests (id, user_id, plan_id, plan_name, total_brl, down_brl, installments, declared_income_brl, cpf_masked, chosen_proposal_id, status)
  values ('fin_a', '00000000-0000-4000-8000-00000000000a', 'plan_a', 'Plano da Alice', 100000, 20000, 12, 900000, '***.982.247-**', 'prop_h', 'submitted');
insert into credit_proposals (request_id, id, lender_id, lender_name, eligible, installments, monthly_rate, installment_brl, tac_brl, financed_brl, total_paid_brl, cet_monthly, cet_annual) values
  ('fin_a', 'prop_h', 'p-horizonte', 'Banco Horizonte', true, 12, 0.0149, 7300, 0, 80000, 87600, 0.0149, 0.19),
  ('fin_a', 'prop_c', 'p-credifacil', 'Credifácil', true, 12, 0.0129, 7200, 0, 80000, 86400, 0.0129, 0.17);
insert into financing_events (request_id, status, note) values ('fin_a', 'submitted', 'teste');
insert into partner_members (partner_id, user_id, role) values ('p-horizonte', '00000000-0000-4000-8000-00000000000b', 'viewer');
commit;

-- Gatilho de novo usuário criou perfil e papel de estudante
do $$ begin
  assert (select count(*) from profiles) = 4, 'perfis criados pelo gatilho';
  assert (select count(*) from user_roles where role = 'student') = 4, 'papel de estudante padrão';
end $$;

-- ───────────── 1. Visitante vê só catálogo de parceiros aprovados ─────────────
begin;
set local role anon;
do $$ begin
  assert (select count(*) from schools where id = 'sch-liffey') = 1, 'visitante deve ver escola aprovada';
  assert (select count(*) from schools where id = 'sch-coralstreet') = 0, 'visitante não deve ver parceiro bloqueado';
  assert (select count(*) from courses where school_id = 'sch-coralstreet') = 0, 'cursos de parceiro bloqueado ocultos';
  assert (select count(*) from course_start_dates) > 0, 'datas de início visíveis';
  assert (select count(*) from loyalty_programs) = 3, 'programas de fidelidade visíveis';
  begin
    perform 1 from plans;
    raise exception 'FALHOU: visitante leu planejamentos';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

-- ───────────── 2. Estudante: só os próprios planejamentos ─────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true) as claim \gset
do $$
declare n integer;
begin
  assert (select count(*) from plans) = 1, 'Alice vê só o próprio plano';
  assert (select count(*) from plans where id = 'plan_b') = 0, 'Alice não vê o plano do Bruno';
  update plans set name = 'invadido' where id = 'plan_b';
  get diagnostics n = row_count;
  assert n = 0, 'Alice não altera o plano do Bruno';
  insert into plans (id, user_id, name) values ('plan_a2', '00000000-0000-4000-8000-00000000000a', 'Outro plano');
  begin
    insert into plans (id, user_id, name) values ('plan_x', '00000000-0000-4000-8000-00000000000b', 'Plano forjado');
    raise exception 'FALHOU: criou plano em nome de outro usuário';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into plans (id, user_id, name, status) values ('plan_y', '00000000-0000-4000-8000-00000000000a', 'Contratado?', 'ordered');
    raise exception 'FALHOU: marcou plano como contratado sem passar pela API';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from profiles) = 1, 'Alice vê só o próprio perfil';
  assert (select count(*) from audit_logs) = 0, 'estudante não lê auditoria';
end $$;
rollback;

-- ───────────── 2b. Financiamento: estudante vê o seu; instituição escolhida vê só a proposta dela ─────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true) as claim \gset
do $$ begin
  assert (select count(*) from financing_requests) = 1, 'Alice vê a própria solicitação';
  assert (select count(*) from credit_proposals) = 2, 'Alice vê as propostas da solicitação';
  assert (select count(*) from financing_events) = 1, 'Alice vê o andamento';
  begin
    update financing_requests set status = 'approved' where id = 'fin_a';
    raise exception 'FALHOU: estudante aprovou o próprio crédito';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000b', true) as claim \gset
do $$ begin
  assert (select count(*) from financing_requests) = 1, 'instituição escolhida (Bruno é membro) vê a solicitação';
  assert (select count(*) from credit_proposals) = 1, 'instituição vê só a própria proposta';
  assert (select count(*) from financing_events) = 0, 'instituição não vê o histórico interno';
end $$;
rollback;

-- ───────────── 3. Estudante não cria pedido nem pagamento direto no banco ─────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true) as claim \gset
do $$ begin
  begin
    insert into orders (id, code, user_id, plan_id, plan_name, status, total_brl, terms_version, accepted_at)
    values ('ord_fake', 'TRV-FAKE', '00000000-0000-4000-8000-00000000000a', 'plan_a', 'x', 'paid', 1, 'v1', now());
    raise exception 'FALHOU: estudante inseriu pedido pago';
  exception when insufficient_privilege then null;
  end;
  begin
    update payments set status = 'authorized' where id = 'pay_a';
    raise exception 'FALHOU: estudante alterou pagamento';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from orders) = 1, 'Alice vê o próprio pedido';
  assert (select count(*) from order_items) = 2, 'Alice vê os itens do próprio pedido';
  assert (select count(*) from payment_splits) = 0, 'estudante não vê a divisão de repasses';
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000b', true) as claim \gset
do $$ begin
  assert (select count(*) from orders) = 0, 'Bruno não vê pedido da Alice';
  assert (select count(*) from order_items) = 0, 'Bruno não vê itens da Alice';
end $$;
rollback;

-- ───────────── 4. Parceiro: só a própria operação ─────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000c', true) as claim \gset
do $$
declare n integer;
begin
  assert (select count(*) from order_items) = 1, 'parceiro vê só o próprio item vendido';
  assert (select partner_id from order_items) = 'p-liffey', 'item do próprio parceiro';
  assert (select count(*) from payment_splits) = 1, 'parceiro vê só o próprio repasse';
  assert (select count(*) from orders) = 0, 'parceiro não vê o pedido completo do estudante';
  update courses set description = 'Atualizado pelo parceiro' where id = 'crs-liffey-geral';
  get diagnostics n = row_count;
  assert n = 1, 'parceiro edita o próprio curso';
  update courses set description = 'invadido' where id = 'crs-thames-geral';
  get diagnostics n = row_count;
  assert n = 0, 'parceiro não edita curso de outra escola';
  begin
    insert into courses (id, school_id, name, type, language, lessons_per_week, hours_per_week, min_level, min_weeks, max_weeks, schedule, description)
    values ('crs-fake', 'sch-thames', 'Falso', 'idiomas', 'Inglês', 20, 15, 'Iniciante', 1, 4, 'manhã', 'x');
    raise exception 'FALHOU: parceiro criou curso em escola alheia';
  exception when insufficient_privilege then null;
  end;
  begin
    update partners set status = 'approved' where id = 'p-coralstreet';
    get diagnostics n = row_count;
    assert n = 0, 'parceiro não aprova outro parceiro';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

-- ───────────── 5. Admin vê tudo; auditoria é imutável ─────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000d', true) as claim \gset
do $$ begin
  assert (select count(*) from plans) = 2, 'admin vê todos os planos';
  assert (select count(*) from financing_requests) = 1, 'admin vê solicitações de crédito';
  assert (select count(*) from audit_logs) >= 1, 'admin lê auditoria';
  assert (select count(*) from schools where id = 'sch-coralstreet') = 1, 'admin vê parceiro bloqueado';
end $$;
rollback;

do $$ begin
  begin
    update audit_logs set action = 'apagado';
    raise exception 'FALHOU: auditoria foi alterada';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from audit_logs;
    raise exception 'FALHOU: auditoria foi apagada';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ───────────── 6. Vagas e split ─────────────
begin;
update course_start_dates set seats_total = 1, seats_taken = 0 where id = (select id from course_start_dates order by id limit 1);
do $$
declare sid text := (select id from course_start_dates where seats_total = 1 order by id limit 1);
begin
  assert app.reserve_seat(sid) = true, 'primeira reserva ocupa a vaga';
  assert app.reserve_seat(sid) = false, 'segunda reserva é recusada';
  assert (select seats_taken from course_start_dates where id = sid) = 1, 'nunca passa do total';
  perform app.check_order_split('ord_a');
  begin
    insert into order_items (id, order_id, position, plan_item_id, kind, title, partner_id, partner_name, total_brl, commission_bps, commission_brl, supplier_brl)
    values ('oi_bad', 'ord_a', 3, 'x', 'fee', 'x', 'p-liffey', 'x', 100, 1200, 12, 80);
    raise exception 'FALHOU: item com comissão + repasse diferente do total';
  exception when check_violation then null;
  end;
  begin
    insert into order_items (id, order_id, position, plan_item_id, kind, title, partner_id, partner_name, total_brl, commission_bps, commission_brl, supplier_brl,
      miles_program_id, miles_program_name, miles_amount, miles_mode, loyalty_account_masked, miles_status)
    values ('oi_miles', 'ord_a', 4, 'flight:x', 'flight', 'x', 'p-atlantica', 'x', 45000, 400, 1800, 43200,
      'lp-atlantica', 'Atlântica Milhas', 160000, 'miles', '•••• 3210', 'reserved');
    raise exception 'FALHOU: resgate com milhas cobrando comissão';
  exception when check_violation then null;
  end;
  insert into order_items (id, order_id, position, plan_item_id, kind, title, partner_id, partner_name, total_brl, commission_bps, commission_brl, supplier_brl,
    miles_program_id, miles_program_name, miles_amount, miles_mode, loyalty_account_masked, miles_status)
  values ('oi_miles_ok', 'ord_a', 5, 'flight:y', 'flight', 'x', 'p-atlantica', 'x', 45000, 0, 0, 45000,
    'lp-atlantica', 'Atlântica Milhas', 160000, 'miles', '•••• 3210', 'reserved');
  begin
    insert into order_items (id, order_id, position, plan_item_id, kind, title, partner_id, partner_name, total_brl, commission_bps, commission_brl, supplier_brl,
      miles_program_id, miles_amount, miles_mode)
    values ('oi_miles_bad', 'ord_a', 6, 'flight:z', 'flight', 'x', 'p-atlantica', 'x', 45000, 0, 0, 45000, 'lp-atlantica', 160000, 'miles');
    raise exception 'FALHOU: milhas sem conta e sem situação do débito';
  exception when check_violation then null;
  end;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true) as claim \gset
do $$ begin
  begin
    perform app.reserve_seat('qualquer');
    raise exception 'FALHOU: estudante chamou reserve_seat';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

begin;
update payment_splits set amount_brl = amount_brl + 1 where recipient_id = 'platform';
do $$ begin
  begin
    perform app.check_order_split('ord_a');
    raise exception 'FALHOU: split divergente não foi detectado';
  exception when check_violation then null;
  end;
end $$;
rollback;


-- ───────────── Custódia, estorno, razão imutável e SAC ─────────────
begin;
insert into ledger_entries (id, tx_id, order_id, kind, from_account, to_account, amount_brl) values
  ('led_1', 'tx_1', 'ord_a', 'charge', 'customer', 'custody', 100000);
insert into ledger_entries (id, tx_id, order_id, order_item_id, kind, from_account, to_account, amount_brl) values
  ('led_2', 'tx_2', 'ord_a', 'oi_1', 'release', 'custody', 'supplier:p-liffey', 70400),
  ('led_3', 'tx_2', 'ord_a', 'oi_1', 'release', 'custody', 'platform', 9600);
insert into refunds (id, order_id, status, reason, amount_brl, to_customer_brl, to_lender_brl, method, requested_at, approved_at)
  values ('rf_1', 'ord_a', 'approved', 'arrependimento', 20000, 20000, 0, 'pix', now(), now());
insert into refund_lines (refund_id, order_item_id, title, partner_name, total_brl, percent, refund_brl, rule)
  values ('rf_1', 'oi_2', 'eSIM', 'Órbita', 20000, 100, 20000, 'arrependimento');
insert into support_tickets (id, protocol, user_id, category, subject, order_id, channel, due_at)
  values ('tk_a', 'TRV20261011AAAAAA', '00000000-0000-4000-8000-00000000000a', 'pagamento', 'Dúvida PIX', 'ord_a', 'app', now() + interval '5 days');
insert into support_messages (id, ticket_id, author, author_name, body) values ('msg_a', 'tk_a', 'user', 'Você', 'Quanto tempo o PIX vale?');
commit;

do $$ begin
  assert (select custody_brl from app.order_custody where order_id = 'ord_a') = 20000, 'custódia = entrada - repasses';
  begin
    update ledger_entries set amount_brl = 1 where id = 'led_1';
    raise exception 'FALHOU: razão alterado';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from ledger_entries where id = 'led_1';
    raise exception 'FALHOU: lançamento apagado';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into ledger_entries (id, tx_id, order_id, kind, from_account, to_account, amount_brl) values ('led_x', 'tx_x', 'ord_a', 'charge', 'customer', 'custody', 0);
    raise exception 'FALHOU: lançamento de valor zero';
  exception when check_violation then null;
  end;
  begin
    insert into ledger_entries (id, tx_id, order_id, kind, from_account, to_account, amount_brl) values ('led_y', 'tx_y', 'ord_a', 'charge', 'conta-da-travessia', 'custody', 10);
    raise exception 'FALHOU: conta fora do plano de contas';
  exception when check_violation then null;
  end;
  begin
    insert into refunds (id, order_id, status, reason, amount_brl, to_customer_brl, to_lender_brl, method, requested_at)
      values ('rf_bad', 'ord_a', 'approved', 'outro', 1000, 900, 0, 'pix', now());
    raise exception 'FALHOU: destino do estorno não fecha com o valor';
  exception when check_violation then null;
  end;
  begin
    update order_items set escrow_status = 'refunded', escrow_refunded_brl = 100 where id = 'oi_2';
    raise exception 'FALHOU: item estornado sem o valor integral';
  exception when check_violation then null;
  end;
end $$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true) as claim \gset
do $$ begin
  assert (select count(*) from ledger_entries where order_id = 'ord_a') = 3, 'cliente vê o razão do próprio pedido';
  assert (select count(*) from refunds) = 1 and (select count(*) from refund_lines) = 1, 'cliente vê os próprios estornos';
  assert (select count(*) from support_tickets) = 1 and (select count(*) from support_messages) = 1, 'cliente vê os próprios chamados';
  begin
    insert into ledger_entries (id, tx_id, order_id, kind, from_account, to_account, amount_brl) values ('led_z', 'tx_z', 'ord_a', 'refund', 'custody', 'customer', 5);
    raise exception 'FALHOU: estudante lançou no razão';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from webhook_events;
    raise exception 'FALHOU: estudante leu webhooks';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000b', true) as claim \gset
do $$ begin
  assert (select count(*) from ledger_entries) = 0, 'outro estudante não vê o razão';
  assert (select count(*) from refunds) = 0, 'outro estudante não vê estornos';
  assert (select count(*) from support_tickets) = 0 and (select count(*) from support_messages) = 0, 'outro estudante não vê chamados';
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000c', true) as claim \gset
do $$ begin
  assert (select count(*) from ledger_entries) = 1, 'parceiro vê só os lançamentos da própria conta';
  assert (select count(*) from refunds) = 0, 'parceiro não vê estorno de item de outro fornecedor';
  assert (select count(*) from support_tickets) = 0, 'parceiro não vê chamados de estudantes';
end $$;
rollback;

\echo 'RLS e regras do banco: todos os testes passaram'
