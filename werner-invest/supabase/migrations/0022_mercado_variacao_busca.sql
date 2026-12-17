-- 0022 — Módulo Mercado (v0.17.1): maiores altas/baixas do dia e busca por ativo ou empresa.
-- Implementação: Claude · Pedido: Lucas (referência visual: Home Broker). Somente leitura; segue o RLS das tabelas (security_invoker).

create index if not exists mercado_cotacoes_data_idx on public.mercado_cotacoes (data);

-- Variação do último pregão em relação ao anterior (só ativos negociados nos dois dias).
create or replace view public.mercado_variacao_dia with (security_invoker = true) as
with datas as (select distinct data from public.mercado_cotacoes order by data desc limit 2),
     ult as (select max(data) as d1, min(data) as d0 from datas)
select c1.ticker, a.tipo_ativo, coalesce(e.nome_pregao, e.razao_social, c1.ticker) as nome,
       c1.data, c1.fechamento, c0.fechamento as fechamento_anterior,
       round((c1.fechamento / c0.fechamento - 1) * 100, 4) as variacao_pct, c1.volume_financeiro
from ult
join public.mercado_cotacoes c1 on c1.data = ult.d1
join public.mercado_cotacoes c0 on c0.ticker = c1.ticker and c0.data = ult.d0
left join public.mercado_ativos a on a.ticker = c1.ticker
left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
where ult.d1 > ult.d0;

-- Busca por ticker ou nome da empresa.
create or replace view public.mercado_busca_ativos with (security_invoker = true) as
select a.ticker, a.tipo_ativo, coalesce(e.nome_pregao, e.razao_social, a.ticker) as nome, e.setor
from public.mercado_ativos a
left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
where a.fim_negociacao is null or a.fim_negociacao >= current_date;

grant select on public.mercado_variacao_dia, public.mercado_busca_ativos to authenticated;
revoke all on public.mercado_variacao_dia, public.mercado_busca_ativos from anon;
