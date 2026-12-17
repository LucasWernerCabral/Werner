-- =====================================================================================
-- 0019 — Ajustes da validação da v0.14.0 + Assistente em modo local (v0.15.0)
-- Implementação: Claude · Revisão conceitual: ChatGPT (validação da v0.14.0) · Decisão final: Lucas
--
-- 1. Reservas por classe (D-072 revisada): controle próprio, em movimentos, separado das simulações. Só nasce
--    com confirmação do titular ou movimento efetivo; nunca é somado de novo ao patrimônio (é parte da renda fixa);
--    o total reservado não passa do saldo de renda fixa informado; saldo validado na mesma transação.
-- 2. Histórico de simulações: salva, descartada ou realizada (marcada pelo titular). Simulação nunca é operação.
-- 3. Custo fixo por ordem (corretagem e outros custos cadastrados) nos parâmetros do Aporte Inteligente.
-- 4. Assistente: consentimento explícito e revogável antes de qualquer IA externa (desligada nesta versão).
-- Nada aqui executa ordens ou movimenta dinheiro.
-- =====================================================================================

-- ---------- 3. Custo fixo por ordem ----------
alter table public.perfis alter column parametros_aporte set default
  '{"ativos_preferencial": 1, "ativos_maximo": 2, "beneficio_minimo_hhi_pct": 10, "reinvestir_dividendos": false, "limite_candidatos": 40, "custo_fixo_por_ordem": 0}'::jsonb;
update public.perfis set parametros_aporte = '{"custo_fixo_por_ordem": 0}'::jsonb || parametros_aporte;

-- ---------- 2. Situação das simulações ----------
alter table public.aporte_simulacoes add column if not exists situacao text not null default 'salva'
  check (situacao in ('salva', 'descartada', 'realizada'));
alter table public.aporte_simulacoes add column if not exists situacao_em timestamptz;
-- só a situação muda, e só a partir de "salva" (o conteúdo da simulação continua imutável)
create or replace function public.aporte_simulacoes_imutavel() returns trigger language plpgsql as $$
begin
  if old.situacao = 'salva' and new.situacao <> 'salva'
     and (to_jsonb(new) - 'situacao' - 'situacao_em') = (to_jsonb(old) - 'situacao' - 'situacao_em') then
    new.situacao_em := now();
    return new;
  end if;
  raise exception 'Simulação salva não pode ser alterada (aporte_simulacoes_imutavel). Só a situação muda, uma vez: descartada ou realizada.';
end $$;
grant update (situacao, situacao_em) on public.aporte_simulacoes to authenticated;

-- ---------- 1. Reservas por classe (movimentos) ----------
create table if not exists public.aporte_reservas_classes (
  id              uuid primary key default gen_random_uuid(),
  dono_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  carteira_id     uuid references public.carteiras(id) on delete set null,
  classe          text not null check (classe in ('acao', 'fii', 'etf', 'bdr')),
  tipo_movimento  text not null check (tipo_movimento in ('reserva', 'utilizacao', 'liberacao', 'ajuste')),
  -- reserva/utilização/liberação: valor positivo (o tipo dá o sentido); ajuste: positivo ou negativo
  valor           numeric(14,2) not null check (valor <> 0),
  origem          text not null check (origem in ('aporte', 'provento', 'ajuste_manual')),
  simulacao_id    uuid references public.aporte_simulacoes(id) on delete set null,
  operacao_id     uuid references public.operacoes(id) on delete set null,
  observacao      text check (char_length(observacao) <= 300),
  criado_em       timestamptz not null default now(),
  constraint reserva_valor_sentido check (tipo_movimento = 'ajuste' or valor > 0),
  constraint reserva_ajuste_manual check (tipo_movimento <> 'ajuste' or origem = 'ajuste_manual')
);
create index if not exists aporte_reservas_dono_idx on public.aporte_reservas_classes (dono_id, classe, criado_em);

create or replace function public.aporte_reserva_efeito(tipo text, valor numeric) returns numeric language sql immutable as $$
  select case tipo when 'reserva' then valor when 'ajuste' then valor else -valor end
$$;

-- validação transacional: trava por titular, saldo por classe nunca negativo, total ≤ saldo de renda fixa informado
create or replace function public.aporte_reservas_validar() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_saldo_classe numeric; v_total numeric; v_rf numeric;
begin
  perform pg_advisory_xact_lock(hashtext('aporte_reservas:' || new.dono_id::text));
  if new.carteira_id is not null and not exists (select 1 from carteiras c where c.id = new.carteira_id and c.dono_id = new.dono_id) then
    raise exception 'Carteira de outro titular (aporte_reservas_validar).';
  end if;
  select coalesce(sum(aporte_reserva_efeito(tipo_movimento, valor)), 0) + aporte_reserva_efeito(new.tipo_movimento, new.valor)
    into v_saldo_classe from aporte_reservas_classes where dono_id = new.dono_id and classe = new.classe;
  if v_saldo_classe < 0 then
    raise exception 'Saldo reservado para % ficaria negativo (aporte_reservas_validar).', new.classe;
  end if;
  select coalesce(sum(aporte_reserva_efeito(tipo_movimento, valor)), 0) + aporte_reserva_efeito(new.tipo_movimento, new.valor)
    into v_total from aporte_reservas_classes where dono_id = new.dono_id;
  select saldo_renda_fixa into v_rf from perfis where id = new.dono_id;
  if aporte_reserva_efeito(new.tipo_movimento, new.valor) > 0 and (v_rf is null or v_total > v_rf) then
    raise exception 'Total reservado por classe (%) passaria do saldo de renda fixa informado (aporte_reservas_validar).', v_total;
  end if;
  return new;
end $$;
drop trigger if exists aporte_reservas_validar on public.aporte_reservas_classes;
create trigger aporte_reservas_validar before insert on public.aporte_reservas_classes
  for each row execute function public.aporte_reservas_validar();
-- movimentos não são editados nem apagados: correções por liberação ou ajuste
create or replace function public.aporte_reservas_imutavel() returns trigger language plpgsql as $$
begin
  raise exception 'Movimento de reserva não pode ser alterado nem excluído (aporte_reservas_imutavel). Registre uma liberação ou ajuste.';
end $$;
drop trigger if exists aporte_reservas_sem_edicao on public.aporte_reservas_classes;
create trigger aporte_reservas_sem_edicao before update or delete on public.aporte_reservas_classes
  for each row execute function public.aporte_reservas_imutavel();

alter table public.aporte_reservas_classes enable row level security;
drop policy if exists aporte_reservas_dono on public.aporte_reservas_classes;
create policy aporte_reservas_dono on public.aporte_reservas_classes for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));
grant select, insert on public.aporte_reservas_classes to authenticated;

create or replace view public.aporte_reservas_saldos with (security_invoker = true) as
  select dono_id, classe, sum(public.aporte_reserva_efeito(tipo_movimento, valor))::numeric(14,2) as saldo, max(criado_em) as atualizado_em
  from public.aporte_reservas_classes group by dono_id, classe;
grant select on public.aporte_reservas_saldos to authenticated;

-- ---------- 4. Assistente: consentimento e parâmetros (IA externa desligada) ----------
alter table public.perfis add column if not exists assistente_parametros jsonb not null default
  '{"ia_externa": false, "consentimento_em": null, "limite_perguntas_mes": 100, "guardar_historico": false}'::jsonb;
alter table public.perfis drop constraint if exists perfis_assistente_parametros;
-- IA externa só pode estar ligada com consentimento registrado
alter table public.perfis add constraint perfis_assistente_parametros check (
  jsonb_typeof(assistente_parametros) = 'object'
  and (coalesce((assistente_parametros->>'ia_externa')::boolean, false) = false or assistente_parametros->>'consentimento_em' is not null));
