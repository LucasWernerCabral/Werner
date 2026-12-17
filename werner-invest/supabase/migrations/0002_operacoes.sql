-- Werner Invest · Migração 0002 · Operações (Fase 05 — cadastro manual)
-- Autor: Claude (proposta técnica revisada pelo ChatGPT em 16/12/2026)
-- Depende de 0001 (public.carteiras, auth.users).
--
-- Regras:
--  * Valores financeiros em NUMERIC (sem erro de ponto flutuante).
--  * RLS: só o dono da carteira lê/escreve as operações dela.
--  * Nenhuma venda pode deixar a posição negativa, em nenhum ponto do histórico,
--    por (carteira, ticker), somando todas as instituições (o preço médio também é
--    único por ativo). Vender numa instituição mais do que consta nela é só alerta
--    na tela, pois a custódia pode ter sido transferida. Validado na mesma transação,
--    inclusive em edições e exclusões (recalcula a ordem cronológica).
--  * Ordem cronológica: data; no mesmo dia, compras antes de vendas; depois criado_em, id.
--  * Somente registro. Nada aqui executa ordens ou movimenta recursos.

create table if not exists public.operacoes (
  id              uuid primary key default gen_random_uuid(),
  carteira_id     uuid not null references public.carteiras(id) on delete cascade,
  instituicao     text not null check (char_length(btrim(instituicao)) between 1 and 60),
  ticker          text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_ativo      text not null check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')),
  tipo_operacao   text not null check (tipo_operacao in ('compra', 'venda')),
  data            date not null,
  quantidade      numeric(18,6) not null check (quantidade > 0),
  preco_unitario  numeric(18,6) not null check (preco_unitario > 0),
  taxa_b3         numeric(14,2) not null default 0 check (taxa_b3 >= 0),
  corretagem      numeric(14,2) not null default 0 check (corretagem >= 0),
  outras_taxas    numeric(14,2) not null default 0 check (outras_taxas >= 0),
  origem_taxa_b3  text not null default 'estimada' check (origem_taxa_b3 in ('estimada', 'nota_corretagem')),
  observacoes     text check (char_length(observacoes) <= 500),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);

create index if not exists operacoes_posicao_idx
  on public.operacoes (carteira_id, ticker, data);

alter table public.operacoes enable row level security;

create policy "operacao_dono_carteira" on public.operacoes for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));

-- Percorre o histórico em ordem e recusa se o saldo ficar negativo em algum ponto.
create or replace function public.validar_posicao(p_carteira uuid, p_ticker text)
returns void language plpgsql set search_path = '' as $$
declare
  saldo numeric := 0;
  op record;
begin
  for op in
    select o.data, o.tipo_operacao, o.quantidade
      from public.operacoes o
     where o.carteira_id = p_carteira and o.ticker = p_ticker
     order by o.data, (o.tipo_operacao = 'venda'), o.criado_em, o.id
  loop
    if op.tipo_operacao = 'compra' then
      saldo := saldo + op.quantidade;
    else
      saldo := saldo - op.quantidade;
      if saldo < 0 then
        raise exception 'Venda de % % em % excede a posição disponível (%).',
          trim_scale(op.quantidade), p_ticker, to_char(op.data, 'DD/MM/YYYY'),
          trim_scale(saldo + op.quantidade)
          using errcode = 'P0001', hint = 'posicao_insuficiente';
      end if;
    end if;
  end loop;
end $$;

-- BEFORE: normaliza, carimba atualização e serializa escritas no mesmo ativo
create or replace function public.operacoes_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform pg_advisory_xact_lock(hashtext(old.carteira_id::text || '|' || old.ticker));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    new.ticker := upper(btrim(new.ticker));
    new.instituicao := btrim(new.instituicao);
    perform pg_advisory_xact_lock(hashtext(new.carteira_id::text || '|' || new.ticker));
    if tg_op = 'UPDATE' then new.atualizado_em := now(); end if;
    return new;
  end if;
  return old;
end $$;

-- AFTER: revalida o histórico de quem foi afetado (antes e depois da alteração)
create or replace function public.operacoes_depois()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.validar_posicao(new.carteira_id, new.ticker);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.validar_posicao(old.carteira_id, old.ticker);
  end if;
  return null;
end $$;

drop trigger if exists operacoes_antes on public.operacoes;
create trigger operacoes_antes before insert or update or delete on public.operacoes
  for each row execute function public.operacoes_antes();

drop trigger if exists operacoes_depois on public.operacoes;
create trigger operacoes_depois after insert or update or delete on public.operacoes
  for each row execute function public.operacoes_depois();
