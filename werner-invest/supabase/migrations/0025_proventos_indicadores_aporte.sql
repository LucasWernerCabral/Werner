-- 0025 — Proventos pagos (Yahoo) e indicadores simples para o Aporte do dia (pedido do Lucas, 17/12/2026).
-- Implementação: Claude. Fonte não oficial: o Yahoo informa a data-ex e o valor por ação/cota (ajustado por desdobramentos),
-- sem separar dividendo de JCP e sem data de pagamento — por isso os registros ficam como "incompleto".
-- Usa interval=1d: com interval=1mo o Yahoo omite parte dos eventos recentes (conferido com ITUB4 em 17/12/2026).

create or replace function coleta_yahoo.coletar_proventos(p_ticker text, p_range text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u coleta_yahoo.universo; resp record; ev jsonb; k text; dx date; dc date; v numeric; ins int := 0; tipo text;
begin
  select * into u from coleta_yahoo.universo where ticker = p_ticker;
  if not found or u.tipo = 'indice' then return jsonb_build_object('inseridos', 0); end if;
  tipo := case u.tipo when 'fii' then 'rendimento_fii' when 'etf' then 'rendimento_etf' else 'dividendo' end;
  perform set_config('http.timeout_msec', '20000', true);
  select status, content into resp from extensions.http(('GET',
    'https://query1.finance.yahoo.com/v8/finance/chart/' || u.simbolo || '?range=' || p_range || '&interval=1d&events=div',
    array[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; WernerInvest/1.0; uso pessoal)')], null, null)::extensions.http_request);
  if resp.status <> 200 then return jsonb_build_object('erro', 'http ' || resp.status); end if;
  ev := resp.content::jsonb #> '{chart,result,0,events,dividends}';
  if ev is null then return jsonb_build_object('inseridos', 0); end if;
  for k in select jsonb_object_keys(ev) loop
    dx := (to_timestamp((ev -> k ->> 'date')::bigint) at time zone 'America/Sao_Paulo')::date;
    v := round((ev -> k ->> 'amount')::numeric, 12);
    continue when v is null or v <= 0;
    -- data-com = último pregão antes da data-ex (pelas cotações coletadas; sem cotação, o dia útil anterior)
    select max(c.data) into dc from public.mercado_cotacoes c where c.ticker = u.ticker and c.data < dx;
    dc := coalesce(dc, dx - case extract(isodow from dx) when 1 then 3 when 7 then 2 else 1 end);
    if not exists (select 1 from public.mercado_proventos p where p.ticker = u.ticker and p.data_ex = dx and p.valor_por_cota = v) then
      insert into public.mercado_proventos (ticker, tipo, data_com, data_ex, valor_por_cota, fonte_id, data_referencia, data_publicacao, hash_conteudo, status_qualidade)
      values (u.ticker, tipo, dc, dx, v, 'yahoo_chart', dx, dx, encode(extensions.digest(u.ticker || '|' || dx || '|' || v, 'sha256'), 'hex'), 'incompleto');
      ins := ins + 1;
    end if;
  end loop;
  return jsonb_build_object('inseridos', ins);
exception when others then
  return jsonb_build_object('erro', left(sqlerrm, 300));
end $$;

-- Indicadores por ativo, recalculados depois de cada coleta. Só dados conhecidos até o último pregão de cada ativo.
create materialized view if not exists public.mercado_indicadores_aporte as
with ult as (
  select ticker, max(data) as d from public.mercado_cotacoes group by ticker
), serie as (
  select c.ticker, c.data, c.fechamento, c.volume_financeiro, u.d,
         ln(c.fechamento / lag(c.fechamento) over (partition by c.ticker order by c.data)) as ret,
         max(c.fechamento) over (partition by c.ticker order by c.data rows between unbounded preceding and current row) as pico
  from public.mercado_cotacoes c join ult u on u.ticker = c.ticker
  where c.data > u.d - interval '3 years 10 days'
    and coalesce(c.volume_financeiro, 0) > 0  -- dias sem negócio (preço repetido pelo Yahoo) distorcem a volatilidade
), risco as (
  select ticker,
         stddev_samp(ret) filter (where data > d - interval '1 year') * sqrt(252) * 100 as volatilidade_1a_pct,
         count(*) filter (where data > d - interval '1 year') as pregoes_1a,
         min(fechamento / pico - 1) * 100 as maior_queda_3a_pct,
         avg(volume_financeiro) filter (where data > d - interval '3 months') as liquidez_media_3m
  from serie group by ticker
), prov as (
  select u.ticker,
         sum(p.valor_por_cota) filter (where p.data_ex > u.d - interval '1 year') as proventos_12m,
         count(distinct extract(year from p.data_ex)) filter (where p.data_ex > u.d - interval '5 years') as anos_com_proventos_5a,
         count(distinct date_trunc('month', p.data_ex)) filter (where p.data_ex > u.d - interval '1 year') as meses_com_proventos_12m
  from ult u left join public.mercado_proventos p on p.ticker = u.ticker
  group by u.ticker
)
select u.ticker, a.tipo_ativo, coalesce(e.nome_pregao, a.nome_exibicao, e.razao_social, u.ticker) as nome, u.d as data, c.fechamento as preco,
       round(coalesce(pr.proventos_12m, 0) / c.fechamento * 100, 2) as dy_12m_pct,
       coalesce(pr.anos_com_proventos_5a, 0) as anos_com_proventos_5a, coalesce(pr.meses_com_proventos_12m, 0) as meses_com_proventos_12m,
       round(r.volatilidade_1a_pct::numeric, 2) as volatilidade_1a_pct, r.pregoes_1a, round(r.maior_queda_3a_pct::numeric, 2) as maior_queda_3a_pct,
       round(r.liquidez_media_3m::numeric, 0) as liquidez_media_3m,
       (select min(data) from public.mercado_cotacoes x where x.ticker = u.ticker) as inicio_historico
from ult u
join public.mercado_cotacoes c on c.ticker = u.ticker and c.data = u.d
left join public.mercado_ativos a on a.ticker = u.ticker
left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
left join risco r on r.ticker = u.ticker
left join prov pr on pr.ticker = u.ticker;
create unique index if not exists mercado_indicadores_aporte_ticker on public.mercado_indicadores_aporte (ticker);
revoke all on public.mercado_indicadores_aporte from anon;
grant select on public.mercado_indicadores_aporte to authenticated;

create or replace function coleta_yahoo.recalcular_indicadores() returns void
language plpgsql security definer set search_path = '' as $$
begin
  refresh materialized view concurrently public.mercado_indicadores_aporte;
end $$;

-- A rotina diária passa a trazer também os proventos e recalcular os indicadores.
create or replace function coleta_yahoo.coletar(p_range text default '5d', p_de int default 0, p_qtd int default 1000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  exec_id bigint; t text; res jsonb; rp jsonb;
  lidos int := 0; ins int := 0; atu int := 0; rej int := 0; provs int := 0; falhas text[] := '{}';
  modo text := case when p_range in ('5d', '1mo') then 'incremental' else 'carga_inicial' end;
  faixa_prov text := case when p_range in ('5d', '1mo', '3mo') then '6mo' else p_range end;
begin
  if p_range not in ('5d', '1mo', '3mo', '6mo', '1y', '2y', '5y') then raise exception 'período inválido'; end if;
  update public.atualizacoes_mercado set status = 'abandonada', concluido_em = now(), mensagem = 'Execução anterior interrompida.'
    where rotina = 'cotacoes_yahoo' and status = 'executando' and iniciado_em < now() - interval '30 minutes';
  insert into public.atualizacoes_mercado (rotina, fonte_id, modo) values ('cotacoes_yahoo', 'yahoo_chart', modo) returning id into exec_id;
  for t in select ticker from coleta_yahoo.universo where ativo order by (tipo = 'indice') desc, ticker offset p_de limit p_qtd loop
    res := coleta_yahoo.coletar_um(t, p_range);
    if res ? 'erro' then falhas := falhas || (t || ': ' || (res ->> 'erro'));
    else
      lidos := lidos + (res ->> 'lidos')::int; ins := ins + (res ->> 'inseridos')::int;
      atu := atu + (res ->> 'atualizados')::int; rej := rej + (res ->> 'rejeitados')::int;
    end if;
    rp := coleta_yahoo.coletar_proventos(t, faixa_prov);
    if rp ? 'erro' then falhas := falhas || (t || ' (proventos): ' || (rp ->> 'erro')); else provs := provs + (rp ->> 'inseridos')::int; end if;
    perform pg_sleep(0.25);
  end loop;
  res := coleta_yahoo.coletar_selic();
  perform coleta_yahoo.recalcular_indicadores();
  update public.atualizacoes_mercado set concluido_em = now(),
    status = case when cardinality(falhas) = 0 then 'sucesso' when ins + atu > 0 then 'parcial' else 'falha' end,
    registros_lidos = lidos, inseridos = ins, atualizados = atu, rejeitados = rej,
    mensagem = left(case when cardinality(falhas) > 0 then 'Falhas: ' || array_to_string(falhas, '; ') else 'Ok.' end
                    || ' Proventos novos: ' || provs || '. Selic: ' || res::text, 2000)
    where id = exec_id;
  return jsonb_build_object('execucao', exec_id, 'lidos', lidos, 'inseridos', ins, 'atualizados', atu, 'proventos', provs, 'falhas', to_jsonb(falhas));
end $$;

revoke all on all functions in schema coleta_yahoo from public, anon, authenticated;
