-- 0027 — Cotações durante o pregão e hora da última atualização (pedido do Lucas, 18/12/2026). Implementação: Claude.
-- Antes só a coleta das 19h30 gravava o dia. Agora há coletas de hora em hora durante o pregão (10h30 a 17h30, horário de Brasília):
-- o dia em andamento entra como status_qualidade 'incompleto' e a coleta das 19h30 grava o fechamento oficial como 'valido'.
-- concluido_em passa a ser a hora real do fim da coleta (antes ficava igual ao início).

create or replace function coleta_yahoo.coletar_um(p_ticker text, p_range text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u coleta_yahoo.universo;
  resp record;
  j jsonb; r jsonb; q jsonb; meta jsonb;
  n int; i int; d date; o numeric; h numeric; l numeric; c numeric; v numeric;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  fechado boolean := (now() at time zone 'America/Sao_Paulo')::time >= time '18:30';
  lidos int := 0; ins int := 0; atu int := 0; rej int := 0; novo boolean; hs text; sq text;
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
    if d > hoje then continue; end if;
    -- pregão em andamento entra como 'incompleto' (preço parcial do dia); a coleta depois das 18h30 grava o fechamento como 'valido'
    sq := case when d = hoje and not fechado then 'incompleto' else 'valido' end;
    if c <= 0 then rej := rej + 1; continue; end if;
    o := nullif(q -> 'open' ->> i, 'null')::numeric;
    h := nullif(q -> 'high' ->> i, 'null')::numeric;
    l := nullif(q -> 'low' ->> i, 'null')::numeric;
    v := nullif(q -> 'volume' ->> i, 'null')::numeric;
    if o is not null and o <= 0 then o := null; end if;
    if h is null or l is null or h < l or c > h or c < l or l <= 0 then h := null; l := null; end if;  -- máx./mín. incoerentes ficam vazios
    if u.tipo = 'indice' then
      c := round(c, 4);
      hs := encode(extensions.digest(u.ticker || '|' || d || '|' || c || '|' || sq, 'sha256'), 'hex');
      insert into public.mercado_indices (indice, data, valor, fonte_id, data_referencia, hash_conteudo, status_qualidade)
      values (u.ticker, d, c, 'yahoo_chart', d, hs, sq)
      on conflict (indice, data) do update set valor = excluded.valor, status_qualidade = excluded.status_qualidade, hash_conteudo = excluded.hash_conteudo, fonte_id = excluded.fonte_id,
        atualizado_em = now(), versao_registro = public.mercado_indices.versao_registro + 1
        where public.mercado_indices.hash_conteudo <> excluded.hash_conteudo
      returning (xmax = 0) into novo;
    else
      c := round(c, 6); o := round(o, 6); h := round(h, 6); l := round(l, 6);
      hs := encode(extensions.digest(concat_ws('|', u.ticker, d, o, h, l, c, v, sq), 'sha256'), 'hex');
      insert into public.mercado_cotacoes (ticker, data, abertura, maxima, minima, fechamento, volume_financeiro, quantidade_negociada,
                                           fonte_id, data_referencia, data_publicacao, hash_conteudo, status_qualidade)
      values (u.ticker, d, o, h, l, c, case when v is null then null else round(v * c, 2) end, v::bigint, 'yahoo_chart', d, d, hs, sq)
      on conflict (ticker, data) do update set abertura = excluded.abertura, maxima = excluded.maxima, minima = excluded.minima,
        fechamento = excluded.fechamento, volume_financeiro = excluded.volume_financeiro, quantidade_negociada = excluded.quantidade_negociada,
        fonte_id = excluded.fonte_id, hash_conteudo = excluded.hash_conteudo, status_qualidade = excluded.status_qualidade, atualizado_em = now(),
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

create or replace function coleta_yahoo.coletar(p_range text default '5d', p_de int default 0, p_qtd int default 1000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  exec_id bigint; t text; res jsonb; rp jsonb;
  lidos int := 0; ins int := 0; atu int := 0; rej int := 0; provs int := 0; falhas text[] := '{}';
  modo text := case when p_range in ('5d', '1mo') then 'incremental' else 'carga_inicial' end;
  intradia boolean := (now() at time zone 'America/Sao_Paulo')::time < time '18:30';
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
    if not intradia then  -- proventos só na coleta de fim de dia
      rp := coleta_yahoo.coletar_proventos(t, faixa_prov);
      if rp ? 'erro' then falhas := falhas || (t || ' (proventos): ' || (rp ->> 'erro')); else provs := provs + (rp ->> 'inseridos')::int; end if;
    end if;
    perform pg_sleep(0.15);
  end loop;
  res := coleta_yahoo.coletar_selic();
  perform coleta_yahoo.recalcular_indicadores();
  update public.atualizacoes_mercado set concluido_em = clock_timestamp(),
    status = case when cardinality(falhas) = 0 then 'sucesso' when ins + atu > 0 then 'parcial' else 'falha' end,
    registros_lidos = lidos, inseridos = ins, atualizados = atu, rejeitados = rej,
    mensagem = left(case when cardinality(falhas) > 0 then 'Falhas: ' || array_to_string(falhas, '; ') else 'Ok.' end
                    || ' Proventos novos: ' || provs || '. Selic: ' || res::text, 2000)
    where id = exec_id;
  return jsonb_build_object('execucao', exec_id, 'lidos', lidos, 'inseridos', ins, 'atualizados', atu, 'proventos', provs, 'falhas', to_jsonb(falhas));
end $$;

revoke all on all functions in schema coleta_yahoo from public, anon, authenticated;

-- Hora da última coleta de cotações concluída (sucesso ou parcial) e o último pregão gravado, para o app mostrar.
create or replace view public.mercado_ultima_atualizacao with (security_invoker = true) as
  select (select max(r.concluido_em) from public.atualizacoes_mercado r
           where r.rotina = 'cotacoes_yahoo' and r.status in ('sucesso', 'parcial')) as atualizado_em,
         (select max(c.data) from public.mercado_cotacoes c) as ultimo_pregao,
         (select bool_or(c.status_qualidade = 'incompleto') from public.mercado_cotacoes c
           where c.data = (select max(x.data) from public.mercado_cotacoes x)) as pregao_em_andamento;
grant select on public.mercado_ultima_atualizacao to authenticated;

-- De hora em hora durante o pregão (pedido do Lucas): 10h30 a 17h30 de Brasília (13h30 a 20h30 UTC), dias úteis.
select cron.schedule('werner-cotacoes-pregao', '30 13-20 * * 1-5', $$select coleta_yahoo.coletar('5d')$$);

-- 18/12/2026: a coleta completa leva ~3,5 min e o pg_cron do Supabase corta em 2 min (statement_timeout).
-- Cada job de coleta define o próprio limite antes de rodar.
select cron.alter_job(jobid, command := $c$set statement_timeout = '20min'; $c$ || command)
  from cron.job
 where jobname in ('werner-cotacoes-diarias', 'werner-cotacoes-revisao', 'werner-cotacoes-pregao', 'werner-inpc-mensal')
   and command not like 'set statement_timeout%';
