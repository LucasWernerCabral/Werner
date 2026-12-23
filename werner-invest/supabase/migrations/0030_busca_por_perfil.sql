-- 0030 — Mercado: busca de ações por perfil (pedido do Lucas, 23/12/2026). Implementação: Claude.
-- 1) Variação de 6 e 12 meses por ativo, a partir dos indicadores do último pregão coletado.
-- 2) Escolhas do mês: o que o titular marcou que vai comprar, para a busca variar empresa e setor nos meses seguintes.
--    É só anotação do titular: não é ordem nem operação da carteira.

create or replace view public.mercado_retornos with (security_invoker = true) as
select i.ticker, i.data,
       round((i.preco / a12.fechamento - 1) * 100, 2) as var_12m_pct,
       round((i.preco / a6.fechamento - 1) * 100, 2) as var_6m_pct
from public.mercado_indicadores_aporte i
left join lateral (select c.fechamento from public.mercado_cotacoes c
  where c.ticker = i.ticker and c.data <= i.data - interval '12 months' and c.fechamento > 0 order by c.data desc limit 1) a12 on true
left join lateral (select c.fechamento from public.mercado_cotacoes c
  where c.ticker = i.ticker and c.data <= i.data - interval '6 months' and c.fechamento > 0 order by c.data desc limit 1) a6 on true;
revoke all on public.mercado_retornos from anon;
grant select on public.mercado_retornos to authenticated;

create table if not exists public.escolhas_mes (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  ticker text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  perfil text not null check (perfil in ('conservador', 'moderado', 'agressivo')),
  criado_em timestamptz not null default now(),
  unique (dono_id, mes, ticker)
);
alter table public.escolhas_mes enable row level security;
revoke all on public.escolhas_mes from anon;
grant select, insert, delete on public.escolhas_mes to authenticated;
create policy escolhas_mes_ver on public.escolhas_mes for select to authenticated using (dono_id = (select auth.uid()));
create policy escolhas_mes_criar on public.escolhas_mes for insert to authenticated with check (dono_id = (select auth.uid()));
create policy escolhas_mes_excluir on public.escolhas_mes for delete to authenticated using (dono_id = (select auth.uid()));
