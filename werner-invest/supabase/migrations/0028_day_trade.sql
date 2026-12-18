-- 0028 — Day Trade (pedido do Lucas, 18/12/2026). Implementação: Claude · Regras dt-v1 a validar com o ChatGPT.
-- O PDF original exclui day trade do perfil; este módulo foi pedido depois pelo Lucas e fica separado da carteira de longo prazo.
-- Consultivo: nenhuma ordem é enviada. De hora em hora no pregão (10h40 às 16h40 de Brasília) o banco:
--   1) busca candles de 15 minutos no Yahoo Finance (não oficial, ~15 min de atraso) das 30 ações mais líquidas e do Ibovespa;
--   2) calcula médias móveis, IFR, ATR, preço médio do dia (VWAP) e volume relativo;
--   3) grava a análise de cada ação e os sinais "hora de comprar" / "hora de vender";
--   4) envia cada sinal novo por e-mail, pelo programa do Google Apps Script na conta do Lucas (Gmail, sem custo).
-- O e-mail de destino e o endereço do programa ficam só no banco (daytrade.config), nunca no GitHub.

create schema if not exists daytrade;
revoke all on schema daytrade from public, anon, authenticated;

create table if not exists daytrade.config (
  id               int primary key default 1 check (id = 1),
  alertas_ligados  boolean not null default true,
  email_destino    text check (email_destino ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  email_url        text check (email_url ~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$'),
  email_chave      text check (char_length(email_chave) between 16 and 200),
  max_compras_dia  int not null default 3 check (max_compras_dia between 0 and 10),
  max_abertas      int not null default 2 check (max_abertas between 0 and 10),
  atualizado_em    timestamptz not null default now()
);
insert into daytrade.config (id) values (1) on conflict (id) do nothing;

-- Ações acompanhadas no dia (as 30 mais líquidas com preço ≥ R$ 5), recalculadas a cada execução.
create table if not exists daytrade.universo (
  ticker     text primary key check (ticker ~ '^[A-Z0-9]{3,12}$'),
  simbolo    text not null,
  nome       text,
  liquidez   numeric
);

create table if not exists public.daytrade_candles (
  ticker      text not null check (ticker ~ '^[A-Z0-9]{3,12}$'),
  inicio      timestamptz not null,                 -- início do candle de 15 minutos
  abertura    numeric(18,6) check (abertura > 0),
  maxima      numeric(18,6) check (maxima > 0),
  minima      numeric(18,6) check (minima > 0),
  fechamento  numeric(18,6) not null check (fechamento > 0),
  volume      bigint check (volume >= 0),
  coletado_em timestamptz not null default now(),
  primary key (ticker, inicio)
);

create table if not exists public.daytrade_execucoes (
  id            bigserial primary key,
  executado_em  timestamptz not null unique,
  cenario       text not null check (cenario in ('positivo', 'neutro', 'negativo', 'sem_dados')),
  cenario_texto text not null,
  ibov          numeric(14,4),
  ibov_var_pct  numeric(8,3),
  ativos        int not null default 0,
  compras       int not null default 0,
  vendas        int not null default 0,
  mensagem      text
);

create table if not exists public.daytrade_analises (
  id            bigserial primary key,
  executado_em  timestamptz not null,
  ticker        text not null,
  nome          text,
  preco         numeric(18,6),
  var_dia_pct   numeric(8,3),
  vwap          numeric(18,6),
  mme9          numeric(18,6),
  mme21         numeric(18,6),
  ifr14         numeric(6,2),
  atr_pct       numeric(8,3),
  volume_rel    numeric(8,2),
  situacao      text not null check (situacao in ('comprar', 'vender', 'em_operacao', 'aguardar', 'sem_dados')),
  motivo        text not null,
  unique (executado_em, ticker)
);
create index if not exists daytrade_analises_exec on public.daytrade_analises (executado_em desc);

create table if not exists public.daytrade_sinais (
  id               bigserial primary key,
  data             date not null,
  ticker           text not null,
  nome             text,
  tipo             text not null check (tipo in ('compra', 'venda')),
  hora             timestamptz not null,
  preco            numeric(18,6) not null check (preco > 0),
  alvo             numeric(18,6),
  stop             numeric(18,6),
  candle_ref       timestamptz,                        -- último candle usado na decisão
  compra_id        bigint references public.daytrade_sinais (id),
  resultado_pct    numeric(8,3),                       -- só na venda: variação bruta sobre a compra (sem custos e IR)
  motivo           text not null,
  regra            text not null default 'dt-v1',
  email_status     text not null default 'pendente' check (email_status in ('pendente', 'enviado', 'falha', 'desligado', 'expirado')),
  email_erro       text,
  email_enviado_em timestamptz,
  criado_em        timestamptz not null default now(),
  unique (data, ticker, tipo),
  check ((tipo = 'compra' and alvo is not null and stop is not null and compra_id is null) or (tipo = 'venda' and compra_id is not null))
);

do $$
declare t text;
begin
  foreach t in array array['daytrade_candles', 'daytrade_execucoes', 'daytrade_analises', 'daytrade_sinais'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Número no formato brasileiro (12,34).
create or replace function daytrade.br(v numeric, casas int default 2) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(round(v, casas), 'FM999999990' || case when casas > 0 then '.' || repeat('0', casas) else '' end), '.', ',')
$$;

-- Indicadores de um ativo no momento p_agora, a partir dos candles de 15 min dos últimos 8 dias.
create or replace function daytrade.calcular(p_ticker text, p_agora timestamptz)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  rec record;
  k9 numeric := 2.0 / 10; k21 numeric := 2.0 / 22;
  e9 numeric; e21 numeric; e9a numeric; e21a numeric;
  ganho numeric := 0; perda numeric := 0; ndif int := 0; ant numeric; dif numeric;
  tr numeric; atr numeric; natr int := 0; n int := 0;
  abertura_dia numeric; fech_ant numeric; ultimo numeric; ult_inicio timestamptz;
  pv numeric := 0; vv numeric := 0; max_dia numeric; min_dia numeric;
  vol_prev numeric; hora_ult time; vwap numeric;
begin
  for rec in
    select c.inicio, c.abertura, coalesce(c.maxima, c.fechamento) as maxima, coalesce(c.minima, c.fechamento) as minima, c.fechamento,
           coalesce(c.volume, 0) as volume, (c.inicio at time zone 'America/Sao_Paulo')::date as dia
    from public.daytrade_candles c
    where c.ticker = p_ticker and c.inicio <= p_agora and c.inicio > p_agora - interval '8 days'
    order by c.inicio
  loop
    n := n + 1;
    if ant is null then
      e9 := rec.fechamento; e21 := rec.fechamento;
    else
      e9a := e9; e21a := e21;
      e9 := rec.fechamento * k9 + e9 * (1 - k9);
      e21 := rec.fechamento * k21 + e21 * (1 - k21);
      dif := rec.fechamento - ant; ndif := ndif + 1;
      if ndif <= 14 then  -- média simples nas 14 primeiras variações, depois suavização de Wilder
        ganho := (ganho * (ndif - 1) + greatest(dif, 0)) / ndif; perda := (perda * (ndif - 1) + greatest(-dif, 0)) / ndif;
      else
        ganho := (ganho * 13 + greatest(dif, 0)) / 14; perda := (perda * 13 + greatest(-dif, 0)) / 14;
      end if;
      tr := greatest(rec.maxima - rec.minima, abs(rec.maxima - ant), abs(rec.minima - ant));
      natr := natr + 1;
      atr := case when natr <= 14 then (coalesce(atr, 0) * (natr - 1) + tr) / natr else (atr * 13 + tr) / 14 end;
    end if;
    if rec.dia = hoje then
      if abertura_dia is null then abertura_dia := coalesce(rec.abertura, rec.fechamento); fech_ant := ant; end if;
      pv := pv + (rec.maxima + rec.minima + rec.fechamento) / 3 * rec.volume;
      vv := vv + rec.volume;
      max_dia := greatest(max_dia, rec.maxima); min_dia := least(min_dia, rec.minima);
    end if;
    ant := rec.fechamento; ultimo := rec.fechamento; ult_inicio := rec.inicio;
  end loop;

  if abertura_dia is null then return jsonb_build_object('sem_dados', 'Sem negócios hoje até agora.'); end if;
  if n < 30 then return jsonb_build_object('sem_dados', 'Histórico de 15 minutos insuficiente (' || n || ' candles).'); end if;

  hora_ult := (ult_inicio at time zone 'America/Sao_Paulo')::time;
  select avg(s) into vol_prev from (
    select (c.inicio at time zone 'America/Sao_Paulo')::date, sum(coalesce(c.volume, 0)) as s
    from public.daytrade_candles c
    where c.ticker = p_ticker and c.inicio > p_agora - interval '8 days'
      and (c.inicio at time zone 'America/Sao_Paulo')::date < hoje
      and (c.inicio at time zone 'America/Sao_Paulo')::time <= hora_ult
    group by 1) x;
  vwap := case when vv > 0 then pv / vv end;

  return jsonb_build_object(
    'preco', ultimo, 'abertura', abertura_dia, 'fech_ant', fech_ant,
    'var_dia_pct', round((ultimo / coalesce(fech_ant, abertura_dia) - 1) * 100, 3),
    'vwap', round(vwap, 6), 'mme9', round(e9, 6), 'mme21', round(e21, 6), 'mme9_ant', round(e9a, 6), 'mme21_ant', round(e21a, 6),
    'ifr14', round(case when perda = 0 then 100 else 100 - 100 / (1 + ganho / perda) end, 2),
    'atr', round(atr, 6), 'atr_pct', round(atr / ultimo * 100, 3),
    'volume_rel', case when vol_prev > 0 then round(vv / vol_prev, 2) end,
    'max_dia', max_dia, 'min_dia', min_dia, 'ultimo_candle', ult_inicio, 'candles', n);
end $$;

-- Regras dt-v1. Recebe a hora da análise (nos testes, uma hora fixa). Não envia e-mails.
create or replace function daytrade.analisar(p_agora timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  h time := (p_agora at time zone 'America/Sao_Paulo')::time;
  cfg daytrade.config;
  ib jsonb; cen text; cen_txt text; ibv numeric; ibvar numeric;
  t record; x jsonb; pos public.daytrade_sinais; c jsonb;
  preco numeric; risco numeric; mx numeric; mn numeric; mot text; falha text;
  candidatos jsonb := '[]'; vagas int; ncomp int := 0; nvend int := 0; nat int := 0;
  st_email text;
begin
  if exists (select 1 from public.daytrade_execucoes where executado_em = p_agora) then
    return jsonb_build_object('erro', 'análise já feita neste horário');
  end if;
  select * into cfg from daytrade.config where id = 1;
  st_email := case when cfg.alertas_ligados then 'pendente' else 'desligado' end;

  ib := daytrade.calcular('IBOV', p_agora);
  ibv := (ib ->> 'preco')::numeric; ibvar := (ib ->> 'var_dia_pct')::numeric;
  if ib ? 'sem_dados' then
    cen := 'sem_dados'; cen_txt := 'Sem dados do Ibovespa hoje (feriado, fim de semana ou falha na fonte). Nenhuma compra é sugerida.';
  elsif ibvar <= -0.7 or ((ib ->> 'mme9')::numeric < (ib ->> 'mme21')::numeric and ibvar < 0) then
    cen := 'negativo'; cen_txt := 'Bolsa em queda (Ibovespa ' || daytrade.br(ibvar) || '% no dia e tendência curta para baixo). Novas compras ficam suspensas.';
  elsif ibvar >= 0 and (ib ->> 'mme9')::numeric > (ib ->> 'mme21')::numeric then
    cen := 'positivo'; cen_txt := 'Bolsa em alta (Ibovespa +' || daytrade.br(ibvar) || '% no dia, tendência curta para cima).';
  else
    cen := 'neutro'; cen_txt := 'Bolsa sem direção clara (Ibovespa ' || daytrade.br(ibvar) || '% no dia). Só entram ações com sinal forte.';
  end if;

  for t in
    select z.ticker, max(z.nome) as nome from (
      select u.ticker, u.nome from daytrade.universo u
      union all
      select s.ticker, s.nome from public.daytrade_sinais s where s.data = hoje and s.tipo = 'compra') z
    group by z.ticker order by z.ticker
  loop
    nat := nat + 1;
    x := daytrade.calcular(t.ticker, p_agora);
    select * into pos from public.daytrade_sinais s
      where s.data = hoje and s.ticker = t.ticker and s.tipo = 'compra'
        and not exists (select 1 from public.daytrade_sinais v where v.compra_id = s.id);

    if x ? 'sem_dados' then
      insert into public.daytrade_analises (executado_em, ticker, nome, situacao, motivo)
      values (p_agora, t.ticker, t.nome, case when pos.id is null then 'sem_dados' else 'em_operacao' end, x ->> 'sem_dados');
      continue;
    end if;
    preco := (x ->> 'preco')::numeric;

    if pos.id is not null then
      -- Em operação: confere stop, alvo, horário e virada de tendência desde o candle da compra.
      select max(coalesce(c2.maxima, c2.fechamento)), min(coalesce(c2.minima, c2.fechamento)) into mx, mn
        from public.daytrade_candles c2 where c2.ticker = t.ticker and c2.inicio > pos.candle_ref and c2.inicio <= p_agora;
      mot := case
        when mn <= pos.stop then 'Stop de proteção atingido (R$ ' || daytrade.br(pos.stop) || '): encerre para limitar a perda.'
        when mx >= pos.alvo then 'Alvo de ganho atingido (R$ ' || daytrade.br(pos.alvo) || ').'
        when h >= time '16:30' then 'Fim do dia: o day trade precisa ser encerrado antes do fechamento (17h).'
        when preco < (x ->> 'vwap')::numeric and (x ->> 'mme9')::numeric < (x ->> 'mme21')::numeric
          then 'A tendência virou: preço abaixo do preço médio do dia e média curta abaixo da longa.'
      end;
      if mot is not null then
        insert into public.daytrade_sinais (data, ticker, nome, tipo, hora, preco, candle_ref, compra_id, resultado_pct, motivo, email_status)
        values (hoje, t.ticker, t.nome, 'venda', p_agora, preco, (x ->> 'ultimo_candle')::timestamptz, pos.id,
                round((preco / pos.preco - 1) * 100, 3), mot, st_email);
        nvend := nvend + 1;
      end if;
      insert into public.daytrade_analises (executado_em, ticker, nome, preco, var_dia_pct, vwap, mme9, mme21, ifr14, atr_pct, volume_rel, situacao, motivo)
      values (p_agora, t.ticker, t.nome, preco, (x ->> 'var_dia_pct')::numeric, (x ->> 'vwap')::numeric, (x ->> 'mme9')::numeric, (x ->> 'mme21')::numeric,
              (x ->> 'ifr14')::numeric, (x ->> 'atr_pct')::numeric, (x ->> 'volume_rel')::numeric,
              case when mot is null then 'em_operacao' else 'vender' end,
              coalesce(mot, 'Comprada às ' || to_char(pos.hora at time zone 'America/Sao_Paulo', 'HH24:MI') || ' por R$ ' || daytrade.br(pos.preco)
                || '. Alvo R$ ' || daytrade.br(pos.alvo) || ', stop R$ ' || daytrade.br(pos.stop) || '.'));
      continue;
    end if;

    -- Sem operação aberta: confere as regras de entrada, na ordem; a primeira que falha vira o motivo.
    falha := case
      when exists (select 1 from public.daytrade_sinais s where s.data = hoje and s.ticker = t.ticker) then 'Já operada hoje (no máximo uma operação por ação por dia).'
      when h < time '10:30' then 'Aguardando a primeira meia hora do pregão.'
      when h > time '15:45' then 'Depois das 15h45 não abrimos novas operações (precisam fechar até 16h30).'
      when cen in ('negativo', 'sem_dados') then cen_txt
      when (x ->> 'var_dia_pct')::numeric < 0 then 'Em queda no dia (' || daytrade.br((x ->> 'var_dia_pct')::numeric) || '%).'
      when (x ->> 'var_dia_pct')::numeric > 3 then 'Já subiu demais no dia (+' || daytrade.br((x ->> 'var_dia_pct')::numeric) || '%): risco de correção.'
      when (x ->> 'vwap') is null or preco <= (x ->> 'vwap')::numeric then 'Preço abaixo do preço médio do dia (VWAP).'
      when (x ->> 'mme9')::numeric <= (x ->> 'mme21')::numeric then 'Média curta (9) abaixo da longa (21): sem tendência de alta.'
      when (x ->> 'ifr14')::numeric < 50 then 'Força (IFR ' || daytrade.br((x ->> 'ifr14')::numeric, 0) || ') ainda fraca.'
      when (x ->> 'ifr14')::numeric > 70 then 'Força (IFR ' || daytrade.br((x ->> 'ifr14')::numeric, 0) || ') esticada: compra tardia.'
      when coalesce((x ->> 'volume_rel')::numeric, 0) < 1.2 then 'Volume abaixo do normal para o horário (' || coalesce(daytrade.br((x ->> 'volume_rel')::numeric), '—') || '× a média).'
      when (x ->> 'atr_pct')::numeric < 0.15 then 'Oscila pouco: ganho não cobre os custos.'
      when (x ->> 'atr_pct')::numeric > 1.5 then 'Oscila demais: risco alto.'
      when cen = 'neutro' and (x ->> 'volume_rel')::numeric < 1.5 then 'Bolsa sem direção: exige volume 1,5× a média.'
    end;
    insert into public.daytrade_analises (executado_em, ticker, nome, preco, var_dia_pct, vwap, mme9, mme21, ifr14, atr_pct, volume_rel, situacao, motivo)
    values (p_agora, t.ticker, t.nome, preco, (x ->> 'var_dia_pct')::numeric, (x ->> 'vwap')::numeric, (x ->> 'mme9')::numeric, (x ->> 'mme21')::numeric,
            (x ->> 'ifr14')::numeric, (x ->> 'atr_pct')::numeric, (x ->> 'volume_rel')::numeric, 'aguardar', coalesce(falha, 'Candidata.'));
    if falha is null then candidatos := candidatos || jsonb_build_array(x || jsonb_build_object('ticker', t.ticker, 'nome', t.nome)); end if;
  end loop;

  -- Limites: no máximo N compras por dia e M operações abertas ao mesmo tempo. Vence o maior volume relativo.
  vagas := least(
    cfg.max_compras_dia - (select count(*) from public.daytrade_sinais where data = hoje and tipo = 'compra'),
    cfg.max_abertas - (select count(*) from public.daytrade_sinais s where s.data = hoje and s.tipo = 'compra'
                        and not exists (select 1 from public.daytrade_sinais v where v.compra_id = s.id)));
  for c in select e from jsonb_array_elements(candidatos) e order by (e ->> 'volume_rel')::numeric desc loop
    if vagas <= 0 then
      update public.daytrade_analises set motivo = 'Passou nas regras, mas o limite de compras do dia ou de operações abertas foi atingido.'
        where executado_em = p_agora and ticker = c ->> 'ticker';
      continue;
    end if;
    preco := (c ->> 'preco')::numeric;
    risco := greatest(1.5 * (c ->> 'atr')::numeric, 0.004 * preco);
    insert into public.daytrade_sinais (data, ticker, nome, tipo, hora, preco, alvo, stop, candle_ref, motivo, email_status)
    values (hoje, c ->> 'ticker', c ->> 'nome', 'compra', p_agora, preco, round(preco + 2 * risco, 2), round(preco - risco, 2),
            (c ->> 'ultimo_candle')::timestamptz,
            'Acima do preço médio do dia, média curta acima da longa, IFR ' || daytrade.br((c ->> 'ifr14')::numeric, 0)
              || ', volume ' || daytrade.br((c ->> 'volume_rel')::numeric) || '× o normal do horário. ' || cen_txt,
            st_email);
    update public.daytrade_analises set situacao = 'comprar', motivo = 'Sinal de compra: todas as regras atendidas.'
      where executado_em = p_agora and ticker = c ->> 'ticker';
    ncomp := ncomp + 1; vagas := vagas - 1;
  end loop;

  insert into public.daytrade_execucoes (executado_em, cenario, cenario_texto, ibov, ibov_var_pct, ativos, compras, vendas)
  values (p_agora, cen, cen_txt, ibv, ibvar, nat, ncomp, nvend);
  return jsonb_build_object('cenario', cen, 'ativos', nat, 'compras', ncomp, 'vendas', nvend);
end $$;

-- Texto do e-mail de um sinal, com a frase pedida pelo Lucas na primeira linha.
create or replace function daytrade.montar_email(p_id bigint)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  s public.daytrade_sinais; frase text; det text; html text;
  app constant text := 'https://lucaswernercabral.github.io/Werner/werner-invest/app/#/day-trade';
begin
  select * into s from public.daytrade_sinais where id = p_id;
  if not found then return null; end if;
  frase := case when s.tipo = 'compra' then 'Hora de comprar' else 'Hora de vender' end || ' a ação ' || s.ticker
           || coalesce(' (' || nullif(s.nome, s.ticker) || ')', '') || '.';
  det := 'Horário da análise: ' || to_char(s.hora at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') || E'\n'
      || 'Preço de referência: R$ ' || daytrade.br(s.preco) || ' (cotação com cerca de 15 minutos de atraso)' || E'\n'
      || case when s.tipo = 'compra'
           then 'Alvo de ganho: R$ ' || daytrade.br(s.alvo) || E'\nStop de proteção: R$ ' || daytrade.br(s.stop) || E'\n'
           else 'Resultado bruto: ' || daytrade.br(s.resultado_pct) || '% sobre a compra (antes de custos e IR)' || E'\n' end
      || 'Motivo: ' || s.motivo;
  html := '<!doctype html><html lang="pt-BR"><body style="margin:0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif;color:#14233a">'
       || '<div style="max-width:560px;margin:0 auto;padding:20px 14px"><div style="background:#fff;border-radius:14px;padding:22px 20px;border:1px solid #d9e1ec">'
       || '<p style="margin:0 0 14px;font-size:21px;font-weight:bold;color:' || case when s.tipo = 'compra' then '#0a7d4f' else '#b3261e' end || '">'
       || replace(replace(frase, '<', '&lt;'), '>', '&gt;') || '</p>'
       || '<div style="font-size:15px;line-height:1.6">' || replace(replace(replace(det, '<', '&lt;'), '>', '&gt;'), E'\n', '<br>') || '</div>'
       || '<p style="margin:22px 0 4px"><a href="' || app || '" style="display:inline-block;background:#1f4fd1;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Abrir o Day Trade</a></p>'
       || '</div><p style="font-size:12px;color:#5d6b7e;margin:14px 4px">Werner Invest · sinal automático das regras dt-v1, não é recomendação de analista. '
       || 'Nenhuma ordem foi enviada: a compra e a venda são feitas por você no app da corretora. Day trade tem IR de 20% sobre o lucro.</p></div></body></html>';
  return jsonb_build_object('assunto', frase, 'texto', frase || E'\n\n' || det || E'\n\nAbrir: ' || app
           || E'\n\nNenhuma ordem foi enviada. Sinal automático, não é recomendação de analista.', 'html', html);
end $$;

-- Envia por e-mail os sinais pendentes (mais novos que 75 min). Sem programa configurado, ficam pendentes e expiram.
create or replace function daytrade.enviar_pendentes()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg daytrade.config; s record; e jsonb; resp record; j jsonb; ok int := 0; erros int := 0;
begin
  update public.daytrade_sinais set email_status = 'expirado' where email_status = 'pendente' and hora < now() - interval '75 minutes';
  select * into cfg from daytrade.config where id = 1;
  if not cfg.alertas_ligados then
    update public.daytrade_sinais set email_status = 'desligado' where email_status = 'pendente';
    return jsonb_build_object('enviados', 0, 'motivo', 'alertas desligados');
  end if;
  if cfg.email_url is null or cfg.email_destino is null then return jsonb_build_object('enviados', 0, 'motivo', 'e-mail não configurado'); end if;
  perform set_config('http.timeout_msec', '20000', true);
  for s in select id from public.daytrade_sinais where email_status = 'pendente' order by hora, tipo desc loop
    e := daytrade.montar_email(s.id);
    begin
      select status, content into resp from extensions.http(('POST', cfg.email_url, array[]::extensions.http_header[], 'application/json',
        (e || jsonb_build_object('para', cfg.email_destino, 'chave', cfg.email_chave))::text)::extensions.http_request);
      j := case when left(ltrim(resp.content), 1) = '{' then resp.content::jsonb end;
      if resp.status = 200 and coalesce((j ->> 'ok')::boolean, false) then
        update public.daytrade_sinais set email_status = 'enviado', email_enviado_em = now(), email_erro = null where id = s.id; ok := ok + 1;
      elsif resp.status in (301, 302, 303) then  -- o Google responde com redirecionamento depois de executar o programa
        update public.daytrade_sinais set email_status = 'enviado', email_enviado_em = now(), email_erro = 'enviado sem confirmação (redirecionamento)' where id = s.id; ok := ok + 1;
      else
        update public.daytrade_sinais set email_status = 'falha', email_erro = left(coalesce(j ->> 'erro', 'HTTP ' || resp.status), 300) where id = s.id; erros := erros + 1;
      end if;
    exception when others then
      update public.daytrade_sinais set email_status = 'falha', email_erro = left(sqlerrm, 300) where id = s.id; erros := erros + 1;
    end;
  end loop;
  return jsonb_build_object('enviados', ok, 'falhas', erros);
end $$;

-- Candles de 15 min (últimos 5 pregões) de um símbolo do Yahoo. Ignora pontos fora da grade de 15 min (cotação "ao vivo").
create or replace function daytrade.coletar_candles(p_ticker text, p_simbolo text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  resp record; r jsonb; q jsonb; n int; i int; ts bigint; c numeric; o numeric; h numeric; l numeric; v numeric; gravados int := 0;
begin
  perform set_config('http.timeout_msec', '15000', true);
  select status, content into resp from extensions.http(('GET',
    'https://query1.finance.yahoo.com/v8/finance/chart/' || replace(p_simbolo, '^', '%5E') || '?range=5d&interval=15m',
    array[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; WernerInvest/1.0; uso pessoal)')], null, null)::extensions.http_request);
  if resp.status <> 200 then raise exception 'http %', resp.status; end if;
  r := resp.content::jsonb #> '{chart,result,0}';
  if r is null then raise exception 'sem resultado'; end if;
  q := r #> '{indicators,quote,0}';
  n := coalesce(jsonb_array_length(r -> 'timestamp'), 0);
  for i in 0 .. n - 1 loop
    ts := (r -> 'timestamp' ->> i)::bigint;
    continue when ts % 900 <> 0;
    c := nullif(q -> 'close' ->> i, 'null')::numeric;
    continue when c is null or c <= 0;
    o := nullif(q -> 'open' ->> i, 'null')::numeric; h := nullif(q -> 'high' ->> i, 'null')::numeric;
    l := nullif(q -> 'low' ->> i, 'null')::numeric; v := nullif(q -> 'volume' ->> i, 'null')::numeric;
    if h is null or l is null or h < l or c > h or c < l or l <= 0 then h := null; l := null; end if;
    if o is not null and o <= 0 then o := null; end if;
    insert into public.daytrade_candles (ticker, inicio, abertura, maxima, minima, fechamento, volume)
    values (p_ticker, to_timestamp(ts), round(o, 6), round(h, 6), round(l, 6), round(c, 6), v::bigint)
    on conflict (ticker, inicio) do update set abertura = excluded.abertura, maxima = excluded.maxima, minima = excluded.minima,
      fechamento = excluded.fechamento, volume = excluded.volume, coletado_em = now();
    gravados := gravados + 1;
  end loop;
  return gravados;
end $$;

-- Rotina do agendador: universo → candles → análise → e-mails.
create or replace function daytrade.rodar()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record; falhas text[] := '{}'; res jsonb; env jsonb; agora timestamptz := date_trunc('minute', now());
begin
  delete from daytrade.universo;
  insert into daytrade.universo (ticker, simbolo, nome, liquidez)
  select i.ticker, u.simbolo, i.nome, i.liquidez_media_3m
  from public.mercado_indicadores_aporte i join coleta_yahoo.universo u on u.ticker = i.ticker
  where i.tipo_ativo = 'acao' and u.ativo and u.tipo = 'acao' and i.preco >= 5 and i.liquidez_media_3m is not null
  order by i.liquidez_media_3m desc limit 30;

  for t in
    select 'IBOV' as ticker, '^BVSP' as simbolo
    union select u.ticker, u.simbolo from daytrade.universo u
    union select s.ticker, y.simbolo from public.daytrade_sinais s join coleta_yahoo.universo y on y.ticker = s.ticker
      where s.data = (agora at time zone 'America/Sao_Paulo')::date and s.tipo = 'compra'
  loop
    begin
      perform daytrade.coletar_candles(t.ticker, t.simbolo);
    exception when others then falhas := falhas || (t.ticker || ': ' || left(sqlerrm, 80));
    end;
    perform pg_sleep(0.1);
  end loop;
  res := daytrade.analisar(agora);
  env := daytrade.enviar_pendentes();
  update public.daytrade_execucoes set mensagem = left('E-mails: ' || env::text || case when cardinality(falhas) > 0 then ' · Falhas na coleta: ' || array_to_string(falhas, '; ') else '' end, 2000)
    where executado_em = agora;
  return res || jsonb_build_object('email', env, 'falhas', to_jsonb(falhas));
end $$;

-- App: situação dos alertas (o e-mail aparece mascarado) e botões de ligar/desligar e teste.
create or replace function public.daytrade_status()
returns table (alertas_ligados boolean, email_configurado boolean, email_mascarado text)
language sql stable security definer set search_path = '' as $$
  select c.alertas_ligados, c.email_url is not null and c.email_destino is not null,
         case when c.email_destino is null then null
              else left(split_part(c.email_destino, '@', 1), 2) || '•••@' || split_part(c.email_destino, '@', 2) end
  from daytrade.config c where c.id = 1 and auth.uid() is not null
$$;

create or replace function public.daytrade_definir_alertas(p_ligado boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  update daytrade.config set alertas_ligados = p_ligado, atualizado_em = now() where id = 1;
end $$;

create or replace function public.daytrade_enviar_teste()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg daytrade.config; resp record; j jsonb; frase text := 'Teste: os alertas de day trade do Werner Invest chegam assim.';
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  select * into cfg from daytrade.config where id = 1;
  if cfg.email_url is null or cfg.email_destino is null then return jsonb_build_object('ok', false, 'erro', 'E-mail ainda não configurado no servidor.'); end if;
  perform set_config('http.timeout_msec', '20000', true);
  select status, content into resp from extensions.http(('POST', cfg.email_url, array[]::extensions.http_header[], 'application/json',
    jsonb_build_object('para', cfg.email_destino, 'chave', cfg.email_chave, 'assunto', frase,
      'texto', frase || E'\n\nQuando houver sinal, a primeira linha será "Hora de comprar a ação XXXX4" ou "Hora de vender a ação XXXX4".',
      'html', '<p style="font-family:Arial;font-size:18px"><b>' || frase || '</b></p><p style="font-family:Arial">Quando houver sinal, a primeira linha será "Hora de comprar a ação XXXX4" ou "Hora de vender a ação XXXX4".</p>')::text
    )::extensions.http_request);
  j := case when left(ltrim(resp.content), 1) = '{' then resp.content::jsonb end;
  if (resp.status = 200 and coalesce((j ->> 'ok')::boolean, false)) or resp.status in (301, 302, 303) then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', false, 'erro', coalesce(j ->> 'erro', 'HTTP ' || resp.status));
exception when others then
  return jsonb_build_object('ok', false, 'erro', left(sqlerrm, 200));
end $$;

revoke all on all functions in schema daytrade from public, anon, authenticated;
revoke all on function public.daytrade_status(), public.daytrade_definir_alertas(boolean), public.daytrade_enviar_teste() from public, anon;
grant execute on function public.daytrade_status(), public.daytrade_definir_alertas(boolean), public.daytrade_enviar_teste() to authenticated;

-- De hora em hora no pregão: 10h40 a 16h40 de Brasília (13h40 a 19h40 UTC), dias úteis. A das 16h40 encerra as operações abertas.
select cron.schedule('werner-day-trade', '40 13-19 * * 1-5', $$select daytrade.rodar()$$);
