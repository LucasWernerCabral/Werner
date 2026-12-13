-- Row Level Security: as regras valem mesmo se uma consulta escapar da API.
-- Papéis do Supabase: anon (visitante), authenticated (usuário logado), service_role (API, ignora RLS).

-- ───────────── Funções auxiliares (security definer evita recursão nas políticas) ─────────────
create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid() and role = 'admin')
$$;

create or replace function app.my_partner_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select partner_id from partner_members where user_id = auth.uid()
$$;

create or replace function app.can_edit_partner(p_partner_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select app.is_admin() or exists (
    select 1 from partner_members
     where user_id = auth.uid() and partner_id = p_partner_id and role in ('owner', 'editor')
  )
$$;

create or replace function app.partner_visible(p_partner_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from partners where id = p_partner_id and status = 'approved' and deleted_at is null)
      or p_partner_id in (select app.my_partner_ids())
      or app.is_admin()
$$;

create or replace function app.school_partner(p_school_id text) returns text
language sql stable security definer set search_path = public as $$
  select partner_id from schools where id = p_school_id
$$;

create or replace function app.course_partner(p_course_id text) returns text
language sql stable security definer set search_path = public as $$
  select s.partner_id from courses c join schools s on s.id = c.school_id where c.id = p_course_id
$$;

create or replace function app.owns_financing(p_request_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from financing_requests where id = p_request_id and user_id = auth.uid())
$$;

create or replace function app.chosen_lender(p_request_id text) returns text
language sql stable security definer set search_path = public as $$
  select cp.lender_id from financing_requests r
    join credit_proposals cp on cp.request_id = r.id and cp.id = r.chosen_proposal_id
   where r.id = p_request_id
$$;

create or replace function app.owns_plan(p_plan_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plans where id = p_plan_id and user_id = auth.uid())
$$;

grant usage on schema app to anon, authenticated, service_role;
grant execute on all functions in schema app to anon, authenticated, service_role;
-- Funções internas: só a API (service_role) e gatilhos. Remove também o EXECUTE padrão de PUBLIC.
revoke execute on function app.reserve_seat(text), app.check_order_split(text), app.handle_new_user()
  from public, anon, authenticated;

-- ───────────── Ativa RLS em todas as tabelas ─────────────
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t.tablename);
    execute format('alter table %I force row level security', t.tablename);
  end loop;
end $$;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

-- ───────────── Catálogo público ─────────────
grant select on countries, cities, airports, cancellation_policies, fx_reference_rates to anon, authenticated;
create policy catalog_read on countries for select using (true);
create policy catalog_read on cities for select using (true);
create policy catalog_read on airports for select using (true);
create policy catalog_read on cancellation_policies for select using (true);
create policy catalog_read on fx_reference_rates for select using (true);

grant select on partners to anon, authenticated;
grant update (name, legal_name, status, commission_bps, deleted_at) on partners to authenticated;
create policy partners_read on partners for select using (app.partner_visible(id));
create policy partners_admin_update on partners for update to authenticated using (app.is_admin()) with check (app.is_admin());

grant select on schools, courses, course_prices, course_start_dates, accommodations, school_fees, service_offers, lenders, airlines to anon, authenticated;
grant insert, update, delete on schools, courses, course_prices, course_start_dates, accommodations, school_fees, service_offers to authenticated;

create policy schools_read on schools for select using ((active and deleted_at is null and app.partner_visible(partner_id)) or app.can_edit_partner(partner_id));
create policy schools_write on schools for all to authenticated using (app.can_edit_partner(partner_id)) with check (app.can_edit_partner(partner_id));

create policy courses_read on courses for select using (app.partner_visible(app.school_partner(school_id)));
create policy courses_write on courses for all to authenticated using (app.can_edit_partner(app.school_partner(school_id))) with check (app.can_edit_partner(app.school_partner(school_id)));

create policy course_prices_read on course_prices for select using (app.partner_visible(app.course_partner(course_id)));
create policy course_prices_write on course_prices for all to authenticated using (app.can_edit_partner(app.course_partner(course_id))) with check (app.can_edit_partner(app.course_partner(course_id)));

create policy start_dates_read on course_start_dates for select using (app.partner_visible(app.course_partner(course_id)));
create policy start_dates_write on course_start_dates for all to authenticated using (app.can_edit_partner(app.course_partner(course_id))) with check (app.can_edit_partner(app.course_partner(course_id)));

create policy accommodations_read on accommodations for select using (app.partner_visible(app.school_partner(school_id)));
create policy accommodations_write on accommodations for all to authenticated using (app.can_edit_partner(app.school_partner(school_id))) with check (app.can_edit_partner(app.school_partner(school_id)));

create policy fees_read on school_fees for select using (app.partner_visible(app.school_partner(school_id)));
create policy fees_write on school_fees for all to authenticated using (app.can_edit_partner(app.school_partner(school_id))) with check (app.can_edit_partner(app.school_partner(school_id)));

create policy offers_read on service_offers for select using ((active and app.partner_visible(partner_id)) or app.can_edit_partner(partner_id));
create policy offers_write on service_offers for all to authenticated using (app.can_edit_partner(partner_id)) with check (app.can_edit_partner(partner_id));

create policy lenders_read on lenders for select using (app.partner_visible(partner_id));
create policy airlines_read on airlines for select using (app.partner_visible(partner_id));

-- ───────────── Dados do próprio usuário ─────────────
grant select, insert, update on profiles to authenticated;
create policy profiles_own on profiles for select to authenticated using (id = auth.uid() or app.is_admin());
create policy profiles_insert_own on profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_update_own on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

grant select on user_roles to authenticated;
create policy roles_read on user_roles for select to authenticated using (user_id = auth.uid() or app.is_admin());

grant select, insert on consents to authenticated;
create policy consents_own_read on consents for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy consents_own_insert on consents for insert to authenticated with check (user_id = auth.uid());

grant select, insert, delete on favorites to authenticated;
create policy favorites_own on favorites for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, delete on search_history to authenticated;
create policy searches_own on search_history for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on plans to authenticated;
create policy plans_own_read on plans for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy plans_own_insert on plans for insert to authenticated with check (user_id = auth.uid() and status in ('draft', 'ready'));
create policy plans_own_update on plans for update to authenticated
  using (user_id = auth.uid() and status <> 'ordered')
  with check (user_id = auth.uid() and status in ('draft', 'ready', 'archived'));
create policy plans_own_delete on plans for delete to authenticated using (user_id = auth.uid() and status <> 'ordered');

grant select, insert, update, delete on plan_items to authenticated;
create policy plan_items_own on plan_items for all to authenticated using (app.owns_plan(plan_id)) with check (app.owns_plan(plan_id));

grant select, update (read_at) on notifications to authenticated;
create policy notifications_own on notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark_read on notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert on support_tickets to authenticated;
create policy tickets_own_read on support_tickets for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy tickets_own_insert on support_tickets for insert to authenticated with check (user_id = auth.uid());

-- ───────────── Financiamento: o estudante lê; só a API escreve ─────────────
grant select on financing_requests, credit_proposals, financing_events to authenticated;
create policy financing_read on financing_requests for select to authenticated using (
  user_id = auth.uid() or app.is_admin() or app.chosen_lender(id) in (select app.my_partner_ids())
);
create policy proposals_read on credit_proposals for select to authenticated using (
  app.owns_financing(request_id) or app.is_admin() or lender_id in (select app.my_partner_ids())
);
create policy financing_events_read on financing_events for select to authenticated using (
  app.owns_financing(request_id) or app.is_admin()
);

-- ───────────── Pedidos e pagamentos: leitura restrita; escrita só pela API ─────────────
grant select on orders, order_items, payments, payment_splits, commissions, payouts, refunds to authenticated;
create policy orders_read on orders for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy order_items_read on order_items for select to authenticated using (
  exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid())
  or partner_id in (select app.my_partner_ids())
  or app.is_admin()
);
create policy payments_read on payments for select to authenticated using (
  exists (select 1 from orders o where o.id = order_id and o.user_id = auth.uid()) or app.is_admin()
);
create policy splits_read on payment_splits for select to authenticated using (
  recipient_id in (select app.my_partner_ids()) or app.is_admin()
);
create policy commissions_read on commissions for select to authenticated using (partner_id in (select app.my_partner_ids()) or app.is_admin());
create policy payouts_read on payouts for select to authenticated using (partner_id in (select app.my_partner_ids()) or app.is_admin());
create policy refunds_read on refunds for select to authenticated using (
  exists (select 1 from payments p join orders o on o.id = p.order_id where p.id = payment_id and o.user_id = auth.uid())
  or app.is_admin()
);

-- ───────────── Parceiros, documentos e auditoria ─────────────
grant select on partner_members, commission_agreements, documents to authenticated;
create policy members_read on partner_members for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy agreements_read on commission_agreements for select to authenticated using (partner_id in (select app.my_partner_ids()) or app.is_admin());
create policy documents_read on documents for select to authenticated using (
  app.is_admin()
  or (owner_type = 'profile' and owner_id = auth.uid()::text)
  or (owner_type = 'partner' and owner_id in (select app.my_partner_ids()))
);

grant select on audit_logs to authenticated;
create policy audit_admin_read on audit_logs for select to authenticated using (app.is_admin());

-- quotes: sem políticas → apenas service_role.
