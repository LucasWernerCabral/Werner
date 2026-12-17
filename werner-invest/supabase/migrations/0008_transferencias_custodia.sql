-- Werner Invest · Migração 0008 · Transferências de custódia (v0.5.0, bloco 3)
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (revisão da v0.4.0)
-- Depende de 0001–0007. (Numeração efetiva, D-028: a especificação citava 0006.)
--
--  * Transferência entre instituições do MESMO titular (mesma carteira): move quantidade de uma
--    instituição para outra. Não é compra, venda, aporte nem resultado; não altera o PM consolidado.
--  * O banco recusa transferir mais do que a posição consolidada na data. Sair de uma instituição
--    onde constam menos ações é permitido (custódia anterior pode não estar registrada, D-011) e o
--    app exige confirmação explícita.

create table if not exists public.transferencias_custodia (
  id                     uuid primary key default gen_random_uuid(),
  carteira_id            uuid not null references public.carteiras(id) on delete cascade,
  ticker                 text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data                   date not null,
  quantidade             numeric(18,8) not null check (quantidade > 0),
  instituicao_origem     text not null check (char_length(btrim(instituicao_origem)) between 2 and 80),
  instituicao_destino    text not null check (char_length(btrim(instituicao_destino)) between 2 and 80),
  observacoes            text check (char_length(observacoes) <= 500),
  origem                 text not null default 'manual' check (origem in ('manual', 'importacao')),
  importacao_id          uuid references public.importacoes(id) on delete set null,
  identificador_externo  text check (char_length(identificador_externo) <= 160),
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz,
  constraint transferencia_instituicoes check (lower(btrim(instituicao_origem)) <> lower(btrim(instituicao_destino)))
);
create unique index if not exists transferencias_identificador_unico on public.transferencias_custodia (carteira_id, identificador_externo)
  where identificador_externo is not null;

alter table public.transferencias_custodia enable row level security;
create policy "transferencias_dono" on public.transferencias_custodia for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));

-- Linha do tempo completa: operações, transferências e eventos
create or replace view public.linha_do_tempo_posicao with (security_invoker = true) as
  select o.carteira_id, o.ticker, o.data, case when o.tipo_operacao = 'compra' then 1 else 2 end as ordem,
         o.criado_em, o.id, o.tipo_operacao as tipo, o.instituicao, o.quantidade,
         null::text as instituicao_destino, null::text as tipo_evento, null::numeric as proporcao_de, null::numeric as proporcao_para
    from public.operacoes o
  union all
  select t.carteira_id, t.ticker, t.data, 3, t.criado_em, t.id, 'transferencia', btrim(t.instituicao_origem), t.quantidade,
         btrim(t.instituicao_destino), null, null, null
    from public.transferencias_custodia t
  union all
  select e.carteira_id, e.ticker, e.data_com, 4, e.criado_em, e.id, 'evento', null, null,
         null, e.tipo_evento, e.proporcao_de, e.proporcao_para
    from public.eventos_corporativos e;

create or replace function public.transferencias_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform pg_advisory_xact_lock(hashtext(old.carteira_id::text || '|' || old.ticker));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    new.ticker := upper(btrim(new.ticker));
    new.instituicao_origem := btrim(new.instituicao_origem);
    new.instituicao_destino := btrim(new.instituicao_destino);
    perform pg_advisory_xact_lock(hashtext(new.carteira_id::text || '|' || new.ticker));
    if tg_op = 'UPDATE' then new.atualizado_em := now(); end if;
    return new;
  end if;
  return old;
end $$;

drop trigger if exists transferencias_antes on public.transferencias_custodia;
create trigger transferencias_antes before insert or update or delete on public.transferencias_custodia
  for each row execute function public.transferencias_antes();
drop trigger if exists transferencias_depois on public.transferencias_custodia;
create trigger transferencias_depois after insert or update or delete on public.transferencias_custodia
  for each row execute function public.eventos_depois();
drop trigger if exists transferencias_refs on public.transferencias_custodia;
create trigger transferencias_refs after delete on public.transferencias_custodia
  for each row execute function public.apagar_referencias('transferencia');

create or replace function public.registro_da_carteira(p_entidade text, p_id uuid, p_carteira uuid)
returns boolean language plpgsql stable set search_path = '' as $$
begin
  return case p_entidade
    when 'operacao' then exists (select 1 from public.operacoes where id = p_id and carteira_id = p_carteira)
    when 'provento' then exists (select 1 from public.proventos where id = p_id and carteira_id = p_carteira)
    when 'recebimento' then exists (select 1 from public.recebimentos_proventos r join public.proventos p on p.id = r.provento_id
                                     where r.id = p_id and p.carteira_id = p_carteira)
    when 'evento' then exists (select 1 from public.eventos_corporativos where id = p_id and carteira_id = p_carteira)
    when 'transferencia' then exists (select 1 from public.transferencias_custodia where id = p_id and carteira_id = p_carteira)
    else false end;
end $$;
