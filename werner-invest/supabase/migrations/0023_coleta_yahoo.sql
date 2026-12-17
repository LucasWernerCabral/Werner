-- 0023 — Coleta diária de cotações (Yahoo Finance) e Selic (Banco Central) dentro do Supabase.
-- Implementação: Claude · Decisão: Lucas (17/12/2026, "Yahoo Finance (grátis)": fonte gratuita, NÃO oficial, só uso pessoal com login).
-- Roda no próprio banco (extensões http + pg_cron): sem servidor, sem senha fora do Supabase, sem GitHub Actions.
-- Nada é apagado: cada linha guarda fonte, hash e versão; mudança na fonte gera nova versão do registro.
-- Observação: o "close" do Yahoo já vem ajustado por desdobramentos/grupamentos (não por proventos). O volume financeiro é
-- ESTIMADO (quantidade negociada × fechamento). Usar só para acompanhamento; conferir com a B3 em caso de dúvida.

create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

insert into public.fontes_dados (id, nome, url, finalidade, licenca, situacao, prioridade, observacoes) values
  ('yahoo_chart', 'Yahoo Finance — gráfico diário (não oficial)', 'https://finance.yahoo.com/',
   'Cotações diárias de ações, FIIs, ETFs, Ibovespa e IFIX para acompanhamento', 'Uso pessoal, sem redistribuição; termos do Yahoo',
   'aprovada', 'primaria',
   'Autorizada pelo Lucas em 17/12/2026. Fechamento ajustado por eventos de quantidade; volume financeiro estimado (quantidade × fechamento). Não oficial.')
on conflict (id) do nothing;

-- Nome de exibição quando ainda não há emissor da CVM (vem da própria fonte).
alter table public.mercado_ativos add column if not exists nome_exibicao text check (char_length(nome_exibicao) <= 120);

create schema if not exists coleta_yahoo;
revoke all on schema coleta_yahoo from public, anon, authenticated;

create table if not exists coleta_yahoo.universo (
  ticker        text primary key check (ticker ~ '^[A-Z0-9]{3,12}$'),
  simbolo       text not null,                         -- símbolo no Yahoo (ex.: PETR4.SA, ^BVSP)
  tipo          text not null check (tipo in ('acao', 'fii', 'etf', 'indice')),
  ativo         boolean not null default true
);

insert into coleta_yahoo.universo (ticker, simbolo, tipo)
select t, t || '.SA', 'acao' from unnest(array[
  'ABEV3','ALOS3','ALUP11','ASAI3','AURE3','AZZA3','B3SA3','BBAS3','BBDC3','BBDC4','BBSE3','BEEF3','BPAC11','BRAP4','BRAV3',
  'BRKM5','CMIG3','CMIG4','CMIN3','COGN3','CPFE3','CPLE3','CSAN3','CSMG3','CSNA3','CXSE3','CYRE3','DIRR3','EGIE3',
  'ENEV3','ENGI11','EQTL3','FLRY3','GGBR4','GOAU4','HAPV3','HYPE3','IGTI11','IRBR3','ISAE4','ITSA4',
  'ITUB3','ITUB4','KLBN11','KEPL3','LEVE3','LREN3','MBRF3','MGLU3','MOTV3','MRVE3','MULT3','NATU3','PCAR3','PETR3','PETR4',
  'POMO4','PRIO3','PSSA3','QUAL3','RADL3','RAIL3','RAIZ4','RDOR3','RECV3','RENT3','SANB11','SAPR11','SBSP3','SLCE3','SMFT3',
  'SMTO3','SUZB3','TAEE11','TIMS3','TOTS3','UGPA3','UNIP6','USIM5','VALE3','VAMO3','VBBR3','VIVA3','VIVT3','WEGE3',
  'YDUQ3','AXIA3','EMBJ3','ABCB4','GRND3','FRAS3','INTB3','BRSR6','CSUD3'
]) as t
on conflict (ticker) do nothing;

insert into coleta_yahoo.universo (ticker, simbolo, tipo)
select t, t || '.SA', 'fii' from unnest(array[
  'HGLG11','KNRI11','XPML11','MXRF11','KNCR11','HGRU11','VISC11','BTLG11','XPLG11','HSML11','KNIP11','CPTS11','IRDM11','RBRR11',
  'VILG11','TRXF11','BRCO11','PVBI11','HGBS11','RECR11','VGIR11','KNSC11','GARE11','TGAR11','HGCR11','ALZR11','LVBI11','RZTR11','MCCI11'
]) as t
on conflict (ticker) do nothing;

insert into coleta_yahoo.universo (ticker, simbolo, tipo)
select t, t || '.SA', 'etf' from unnest(array['BOVA11','BOVV11','IVVB11','SMAL11','DIVO11','IMAB11','B5P211','FIXA11','LFTS11','GOLD11','HASH11']) as t
on conflict (ticker) do nothing;

insert into coleta_yahoo.universo (ticker, simbolo, tipo) values ('IBOV', '^BVSP', 'indice'), ('IFIX', 'IFIX.SA', 'indice')
on conflict (ticker) do nothing;

-- Baixa um símbolo e grava as cotações. Devolve {lidos, inseridos, atualizados, rejeitados} ou {erro}.
create or replace function coleta_yahoo.coletar_um(p_ticker text, p_range text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u coleta_yahoo.universo;
  resp record;
  j jsonb; r jsonb; q jsonb; meta jsonb;
  n int; i int; d date; o numeric; h numeric; l numeric; c numeric; v numeric;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  fechado boolean := (now() at time zone 'America/Sao_Paulo')::time >= time '18:30';
  lidos int := 0; ins int := 0; atu int := 0; rej int := 0; novo boolean; hs text;
begin
  select * into u from coleta_yahoo.universo where ticker = p_ticker;
  if not found then return jsonb_build_object('erro', 'fora do universo'); end if;
  perform set_config('http.timeout_msec', '20000', true);
  select status, content into resp from extensions.http(('GET',
    'https://query1.finance.yahoo.com/v8/finance/chart/' || replace(u.simbolo, '^', '%5E') || '?range=' || p_range || '&interval=1d&events=div%2Csplits',
    array[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; WernerInvest/1.0; uso pessoal)')], null, null)::extensions.http_request);
  if resp.status <> 200 then return jsonb_build_object('erro', 'http ' || resp.status); end if;
  j := resp.content::jsonb;
  r := j #> '{chart,result,0}';
  if r is null then return jsonb_build_object('erro', coalesce(j #>> '{chart,error,description}', 'sem resultado')); end if;
  meta := r -> 'meta';
  q := r #> '{indicators,quote,0}';
  n := coalesce(jsonb_array_length(r -> 'timestamp'), 0);

  if u.tipo <> 'indice' then
    insert into public.mercado_ativos (ticker, tipo_ativo, nome_exibicao, fonte_id, data_referencia, hash_conteudo)
    values (u.ticker, u.tipo, left(coalesce(meta ->> 'longName', meta ->> 'shortName'), 120), 'yahoo_chart', hoje,
            encode(extensions.digest(u.ticker || '|' || u.tipo || '|' || coalesce(meta ->> 'longName', meta ->> 'shortName', ''), 'sha256'), 'hex'))
    on conflict (ticker) do update set nome_exibicao = coalesce(excluded.nome_exibicao, public.mercado_ativos.nome_exibicao), atualizado_em = now()
      where public.mercado_ativos.nome_exibicao is distinct from excluded.nome_exibicao and excluded.nome_exibicao is not null;
  end if;

  for i in 0 .. n - 1 loop
    d := (to_timestamp((r -> 'timestamp' ->> i)::bigint) at time zone 'America/Sao_Paulo')::date;
    c := nullif(q -> 'close' ->> i, 'null')::numeric;
    continue when c is null;                      -- dia sem negócio: não inventa preço
    lidos := lidos + 1;
    if d > hoje or (d = hoje and not fechado) then continue; end if;   -- pregão em andamento não entra
    if c <= 0 then rej := rej + 1; continue; end if;
    o := nullif(q -> 'open' ->> i, 'null')::numeric;
    h := nullif(q -> 'high' ->> i, 'null')::numeric;
    l := nullif(q -> 'low' ->> i, 'null')::numeric;
    v := nullif(q -> 'volume' ->> i, 'null')::numeric;
    if o is not null and o <= 0 then o := null; end if;
    if h is null or l is null or h < l or c > h or c < l or l <= 0 then h := null; l := null; end if;  -- máx./mín. incoerentes ficam vazios
    if u.tipo = 'indice' then
      c := round(c, 4);
      hs := encode(extensions.digest(u.ticker || '|' || d || '|' || c, 'sha256'), 'hex');
      insert into public.mercado_indices (indice, data, valor, fonte_id, data_referencia, hash_conteudo)
      values (u.ticker, d, c, 'yahoo_chart', d, hs)
      on conflict (indice, data) do update set valor = excluded.valor, hash_conteudo = excluded.hash_conteudo, fonte_id = excluded.fonte_id,
        atualizado_em = now(), versao_registro = public.mercado_indices.versao_registro + 1
        where public.mercado_indices.hash_conteudo <> excluded.hash_conteudo
      returning (xmax = 0) into novo;
    else
      c := round(c, 6); o := round(o, 6); h := round(h, 6); l := round(l, 6);
      hs := encode(extensions.digest(concat_ws('|', u.ticker, d, o, h, l, c, v), 'sha256'), 'hex');
      insert into public.mercado_cotacoes (ticker, data, abertura, maxima, minima, fechamento, volume_financeiro, quantidade_negociada,
                                           fonte_id, data_referencia, data_publicacao, hash_conteudo)
      values (u.ticker, d, o, h, l, c, case when v is null then null else round(v * c, 2) end, v::bigint, 'yahoo_chart', d, d, hs)
      on conflict (ticker, data) do update set abertura = excluded.abertura, maxima = excluded.maxima, minima = excluded.minima,
        fechamento = excluded.fechamento, volume_financeiro = excluded.volume_financeiro, quantidade_negociada = excluded.quantidade_negociada,
        fonte_id = excluded.fonte_id, hash_conteudo = excluded.hash_conteudo, atualizado_em = now(),
        versao_registro = public.mercado_cotacoes.versao_registro + 1
        where public.mercado_cotacoes.hash_conteudo <> excluded.hash_conteudo
      returning (xmax = 0) into novo;
    end if;
    if found then
      if novo then ins := ins + 1; else atu := atu + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('lidos', lidos, 'inseridos', ins, 'atualizados', atu, 'rejeitados', rej);
exception when others then
  return jsonb_build_object('erro', left(sqlerrm, 300));
end $$;

-- Selic meta do Banco Central (SGS 432), últimos dias (o SGS também traz dias futuros até a próxima reunião do Copom: ignorados).
create or replace function coleta_yahoo.coletar_selic(p_ultimos int default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resp record; x jsonb; d date; v numeric; ins int := 0;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform set_config('http.timeout_msec', '20000', true);
  select status, content into resp from extensions.http_get('https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial='
    || to_char(hoje - p_ultimos, 'DD/MM/YYYY') || '&dataFinal=' || to_char(hoje, 'DD/MM/YYYY'));
  if resp.status <> 200 then return jsonb_build_object('erro', 'http ' || resp.status); end if;
  for x in select * from jsonb_array_elements(resp.content::jsonb) loop
    d := to_date(x ->> 'data', 'DD/MM/YYYY'); v := (x ->> 'valor')::numeric;
    continue when d > hoje;
    insert into public.mercado_macroeconomia (serie, data, valor, unidade, fonte_id, codigo_origem, data_referencia, data_publicacao, hash_conteudo)
    values ('selic_meta', d, v, 'pct_aa', 'bcb_sgs', 'SGS 432', d, d, encode(extensions.digest('selic_meta|' || d || '|' || v, 'sha256'), 'hex'))
    on conflict (serie, data, fonte_id) do nothing;
    if found then ins := ins + 1; end if;
  end loop;
  return jsonb_build_object('inseridos', ins);
exception when others then
  return jsonb_build_object('erro', left(sqlerrm, 300));
end $$;

-- Rotina completa (um lote do universo), com registro em atualizacoes_mercado.
create or replace function coleta_yahoo.coletar(p_range text default '5d', p_de int default 0, p_qtd int default 1000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  exec_id bigint; t text; res jsonb; tot jsonb := '{}'::jsonb;
  lidos int := 0; ins int := 0; atu int := 0; rej int := 0; falhas text[] := '{}';
  modo text := case when p_range in ('5d', '1mo') then 'incremental' else 'carga_inicial' end;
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
    perform pg_sleep(0.25);   -- gentil com a fonte
  end loop;
  res := coleta_yahoo.coletar_selic();
  update public.atualizacoes_mercado set concluido_em = now(),
    status = case when cardinality(falhas) = 0 then 'sucesso' when ins + atu > 0 then 'parcial' else 'falha' end,
    registros_lidos = lidos, inseridos = ins, atualizados = atu, rejeitados = rej,
    mensagem = left(case when cardinality(falhas) > 0 then 'Falhas: ' || array_to_string(falhas, '; ') else 'Ok.' end
                    || ' Selic: ' || res::text, 2000)
    where id = exec_id;
  return jsonb_build_object('execucao', exec_id, 'lidos', lidos, 'inseridos', ins, 'atualizados', atu, 'rejeitados', rej, 'falhas', to_jsonb(falhas));
end $$;

revoke all on all functions in schema coleta_yahoo from public, anon, authenticated;
revoke all on all tables in schema coleta_yahoo from public, anon, authenticated;

-- Agenda: dias úteis às 19h30 de Brasília (22h30 UTC), depois do fechamento; sábado de manhã revisa o mês.
select cron.schedule('werner-cotacoes-diarias', '30 22 * * 1-5', $$select coleta_yahoo.coletar('5d')$$);
select cron.schedule('werner-cotacoes-revisao', '0 12 * * 6', $$select coleta_yahoo.coletar('1mo')$$);

-- Busca e variação passam a usar o nome da fonte quando não há emissor da CVM.
create or replace view public.mercado_busca_ativos with (security_invoker = true) as
select a.ticker, a.tipo_ativo, coalesce(e.nome_pregao, a.nome_exibicao, e.razao_social, a.ticker) as nome, e.setor
from public.mercado_ativos a
left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
where a.fim_negociacao is null or a.fim_negociacao >= current_date;

create or replace view public.mercado_variacao_dia with (security_invoker = true) as
with datas as (select distinct data from public.mercado_cotacoes order by data desc limit 2),
     ult as (select max(data) as d1, min(data) as d0 from datas)
select c1.ticker, a.tipo_ativo, coalesce(e.nome_pregao, a.nome_exibicao, e.razao_social, c1.ticker) as nome,
       c1.data, c1.fechamento, c0.fechamento as fechamento_anterior,
       round((c1.fechamento / c0.fechamento - 1) * 100, 4) as variacao_pct, c1.volume_financeiro
from ult
join public.mercado_cotacoes c1 on c1.data = ult.d1
join public.mercado_cotacoes c0 on c0.ticker = c1.ticker and c0.data = ult.d0
left join public.mercado_ativos a on a.ticker = c1.ticker
left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
where ult.d1 > ult.d0;
