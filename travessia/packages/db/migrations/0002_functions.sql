-- Funções e gatilhos de regra de negócio no banco.

-- updated_at automático
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'partners', 'schools', 'courses', 'service_offers', 'plans'] loop
    execute format('create trigger %I_touch before update on %I for each row execute function app.touch_updated_at()', t, t);
  end loop;
end $$;

-- Registros de auditoria são imutáveis para todos, inclusive administradores.
create or replace function app.forbid_audit_change() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs é somente inserção' using errcode = '42501';
end $$;

create trigger audit_logs_immutable
  before update or delete on audit_logs
  for each row execute function app.forbid_audit_change();

create trigger audit_logs_no_truncate
  before truncate on audit_logs
  for each statement execute function app.forbid_audit_change();

-- Reserva atômica de vaga: nunca ultrapassa o total, mesmo com pedidos simultâneos.
create or replace function app.reserve_seat(p_start_date_id text) returns boolean
language plpgsql as $$
declare updated integer;
begin
  update course_start_dates
     set seats_taken = seats_taken + 1
   where id = p_start_date_id
     and seats_taken < seats_total;
  get diagnostics updated = row_count;
  return updated = 1;
end $$;

-- O split precisa fechar com o total do pedido.
create or replace function app.check_order_split(p_order_id text) returns void
language plpgsql as $$
declare
  v_total bigint;
  v_split bigint;
begin
  select total_brl into v_total from orders where id = p_order_id;
  select coalesce(sum(s.amount_brl), 0) into v_split
    from payment_splits s join payments p on p.id = s.payment_id
   where p.order_id = p_order_id;
  if v_total is distinct from v_split then
    raise exception 'split (%) diferente do total do pedido (%)', v_split, v_total using errcode = '23514';
  end if;
end $$;

-- Ao criar o usuário no Auth, nasce o perfil de estudante.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email)
  values (
    new.id,
    case when char_length(split_part(new.email, '@', 1)) >= 3 then split_part(new.email, '@', 1) else 'Estudante' end,
    new.email
  )
  on conflict (id) do nothing;
  insert into user_roles (user_id, role) values (new.id, 'student') on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();
