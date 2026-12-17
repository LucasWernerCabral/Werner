-- =====================================================================================
-- 0013 — Fase 03: base pública de dados de mercado (v0.9.0)
-- Implementação: Claude · Especificação/revisão conceitual: ChatGPT (revisões da v0.8.0 e da v0.8.2)
--
-- Princípios: nada inventado (ausência ≠ zero); cada registro com fonte, data de referência, data de publicação,
-- coleta e atualização, versão, hash e situação de qualidade; reapresentações preservadas; sem "look-ahead"
-- (fundamentos_em / proventos_conhecidos_em só enxergam o que já era público na data); Radar e scores só com
-- dados validados. Dados públicos, sem nada da carteira do titular.
--
-- Acesso: leitura para usuários autenticados; escrita SÓ pelo papel "coletor_mercado" (sem login até o Lucas
-- definir a senha, guardada apenas no GitHub Secrets). A chave service_role do Supabase NÃO é usada na coleta.
-- =====================================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'coletor_mercado') then
    create role coletor_mercado nologin;
  end if;
end $$;

-- ---------- Fontes ----------
create table if not exists public.fontes_dados (
  id             text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  nome           text not null check (char_length(nome) <= 120),
  url            text check (url ~ '^https://'),
  finalidade     text check (char_length(finalidade) <= 300),
  licenca        text check (char_length(licenca) <= 300),
  -- só "aprovada" pode alimentar o Radar e os scores; "em_avaliacao" exige conferência de formato e licença
  situacao       text not null default 'em_avaliacao' check (situacao in ('em_avaliacao', 'aprovada', 'suspensa')),
  prioridade     text not null default 'primaria' check (prioridade in ('primaria', 'conferencia')),
  validado_em    date,
  observacoes    text check (char_length(observacoes) <= 1000)
);

insert into public.fontes_dados (id, nome, url, finalidade, prioridade, observacoes) values
  ('b3_cotahist', 'B3 — Séries históricas (COTAHIST)', 'https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/market-data/historico/mercado-a-vista/series-historicas/',
     'Cotações diárias originais, volume e negócios', 'primaria', 'Arquivo de layout fixo; validar layout e termos de uso antes de produção.'),
  ('b3_cadastro', 'B3 — Empresas listadas e instrumentos', 'https://www.b3.com.br/', 'Cadastro de ativos, ISIN, espécie (inclui units)', 'primaria', 'Formato a validar.'),
  ('b3_proventos', 'B3 — Proventos e eventos corporativos', 'https://www.b3.com.br/', 'Dividendos, JCP, desdobramentos, grupamentos, bonificações', 'primaria', 'Formato e condições de uso a validar; sem coleta até validação.'),
  ('cvm_cad', 'CVM — Cadastro de companhias abertas', 'https://dados.cvm.gov.br/dataset/cia_aberta-cad', 'CNPJ, razão social, setor, situação', 'primaria', 'Dados abertos (CSV, latin-1, separador ;).'),
  ('cvm_dfp', 'CVM — DFP', 'https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp', 'Demonstrações anuais', 'primaria', 'Dados abertos; versões (reapresentações) preservadas.'),
  ('cvm_itr', 'CVM — ITR', 'https://dados.cvm.gov.br/dataset/cia_aberta-doc-itr', 'Demonstrações trimestrais', 'primaria', 'Dados abertos; versões preservadas.'),
  ('cvm_fre', 'CVM — FRE', 'https://dados.cvm.gov.br/dataset/cia_aberta-doc-fre', 'Governança, riscos e informações corporativas', 'primaria', 'Dados abertos.'),
  ('bcb_sgs', 'Banco Central — SGS', 'https://dadosabertos.bcb.gov.br/', 'Selic, CDI; IPCA para conferência', 'primaria', 'API JSON; IPCA do SGS só confere o IBGE.'),
  ('ibge_sidra', 'IBGE — SIDRA', 'https://sidra.ibge.gov.br/', 'IPCA oficial (tabela 1737, variável 63)', 'primaria', 'Fonte primária do IPCA.')
on conflict (id) do nothing;

-- ---------- Execuções das rotinas (auditoria, travas e retomada) ----------
create table if not exists public.atualizacoes_mercado (
  id                 bigint generated always as identity primary key,
  rotina             text not null check (rotina ~ '^[a-z0-9_]{2,40}$'),
  fonte_id           text references public.fontes_dados(id),
  modo               text not null default 'incremental' check (modo in ('carga_inicial', 'incremental', 'reconciliacao', 'auditoria')),
  iniciado_em        timestamptz not null default now(),
  concluido_em       timestamptz,
  status             text not null default 'executando' check (status in ('executando', 'sucesso', 'parcial', 'falha', 'abandonada')),
  registros_lidos    integer not null default 0 check (registros_lidos >= 0),
  inseridos          integer not null default 0 check (inseridos >= 0),
  atualizados        integer not null default 0 check (atualizados >= 0),
  rejeitados         integer not null default 0 check (rejeitados >= 0),
  -- ponto de retomada da carga histórica (ex.: último ano/arquivo concluído)
  cursor_retomada    text check (char_length(cursor_retomada) <= 200),
  mensagem           text check (char_length(mensagem) <= 2000),
  constraint atualizacao_conclusao check ((status = 'executando') = (concluido_em is null))
);
-- Uma execução por rotina de cada vez (além do "concurrency" do GitHub Actions).
create unique index if not exists atualizacoes_uma_por_rotina on public.atualizacoes_mercado (rotina) where status = 'executando';

-- Colunas comuns de rastreabilidade (repetidas em cada tabela para ficarem explícitas):
--   fonte_id, data_referencia, data_publicacao, coletado_em, atualizado_em, versao_registro, hash_conteudo, status_qualidade

-- ---------- Emissores e ativos ----------
create table if not exists public.mercado_emissores (
  cnpj               text primary key check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  codigo_cvm         text check (codigo_cvm ~ '^[0-9]{1,8}$'),
  razao_social       text not null check (char_length(razao_social) <= 200),
  nome_pregao        text check (char_length(nome_pregao) <= 120),
  setor              text check (char_length(setor) <= 120),
  subsetor           text check (char_length(subsetor) <= 120),
  segmento           text check (char_length(segmento) <= 120),
  segmento_listagem  text check (char_length(segmento_listagem) <= 60),
  situacao_registro  text check (char_length(situacao_registro) <= 60),
  fonte_id           text not null references public.fontes_dados(id),
  data_referencia    date not null,
  data_publicacao    date,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado'))
);

create table if not exists public.mercado_ativos (
  ticker             text primary key check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  cnpj_emissor       text references public.mercado_emissores(cnpj),
  isin               text check (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  tipo_ativo         text not null check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')),
  -- espécie oficial: ON, PN, PNA, PNB, UNIT, CI (fundos), DR... Units identificadas por aqui, não pelo código.
  especie            text check (especie ~ '^[A-Z0-9 ]{1,12}$'),
  unit               boolean,
  classe_etf         text check (classe_etf in ('renda_variavel', 'renda_fixa')),
  inicio_negociacao  date,
  fim_negociacao     date,
  fonte_id           text not null references public.fontes_dados(id),
  data_referencia    date not null,
  data_publicacao    date,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  constraint mercado_unit_so_acao check (unit is null or unit = false or tipo_ativo = 'acao'),
  constraint mercado_classe_so_etf check (classe_etf is null or tipo_ativo = 'etf')
);

create table if not exists public.mercado_tickers_historico (
  id                 bigint generated always as identity primary key,
  ticker_anterior    text not null check (ticker_anterior ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  ticker_novo        text not null check (ticker_novo ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data_vigencia      date not null,
  motivo             text check (char_length(motivo) <= 300),
  fonte_id           text not null references public.fontes_dados(id),
  coletado_em        timestamptz not null default now(),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  unique (ticker_anterior, ticker_novo, data_vigencia)
);

-- ---------- Cotações: séries separadas (original, ajustada por eventos, retorno total, volume) ----------
create table if not exists public.mercado_cotacoes (
  ticker                 text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data                   date not null,
  -- série ORIGINAL (patrimônio a mercado)
  abertura               numeric(18,6) check (abertura > 0),
  maxima                 numeric(18,6) check (maxima > 0),
  minima                 numeric(18,6) check (minima > 0),
  fechamento             numeric(18,6) not null check (fechamento > 0),
  -- liquidez
  volume_financeiro      numeric(22,2) check (volume_financeiro >= 0),
  quantidade_negociada   bigint check (quantidade_negociada >= 0),
  negocios               integer check (negocios >= 0),
  -- série AJUSTADA só por desdobramentos/grupamentos/bonificações (análise de preço); fator acumulado até a data de cálculo
  fator_ajuste_eventos   numeric(24,12) check (fator_ajuste_eventos > 0),
  fechamento_ajustado    numeric(18,6) check (fechamento_ajustado > 0),
  -- ÍNDICE de retorno total (eventos + proventos reinvestidos), base 1 na primeira data; nunca somar proventos de novo
  indice_retorno_total   numeric(24,12) check (indice_retorno_total > 0),
  metodologia_ajuste     text check (char_length(metodologia_ajuste) <= 40),
  fonte_id               text not null references public.fontes_dados(id),
  data_referencia        date not null,
  data_publicacao        date,
  coletado_em            timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  versao_registro        integer not null default 1 check (versao_registro >= 1),
  hash_conteudo          text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade       text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (ticker, data),
  constraint cotacao_ohlc check (
    (maxima is null or minima is null or maxima >= minima)
    and (maxima is null or fechamento <= maxima) and (minima is null or fechamento >= minima)),
  constraint cotacao_ajuste_coerente check ((fechamento_ajustado is null) = (fator_ajuste_eventos is null))
);

-- ---------- Proventos e eventos corporativos públicos ----------
create table if not exists public.mercado_proventos (
  id                 bigint generated always as identity primary key,
  ticker             text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo               text not null check (tipo in ('dividendo', 'jcp', 'rendimento_fii', 'rendimento_etf', 'rendimento_bdr', 'amortizacao', 'restituicao_capital')),
  data_aprovacao     date,
  data_com           date not null,
  data_ex            date,
  data_pagamento     date,
  valor_por_cota     numeric(24,12) not null check (valor_por_cota > 0),
  fonte_id           text not null references public.fontes_dados(id),
  data_referencia    date not null,
  data_publicacao    date not null,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  unique (ticker, tipo, data_com, valor_por_cota, data_pagamento)
);

create table if not exists public.mercado_eventos (
  id                 bigint generated always as identity primary key,
  ticker             text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_evento        text not null check (tipo_evento in ('desdobramento', 'grupamento', 'bonificacao', 'mudanca_codigo', 'incorporacao', 'cisao', 'outro')),
  data_aprovacao     date,
  data_com           date not null,
  data_ex            date,
  proporcao_de       numeric(24,12) check (proporcao_de > 0),
  proporcao_para     numeric(24,12) check (proporcao_para > 0),
  custo_atribuido    numeric(18,8) check (custo_atribuido >= 0),
  descricao          text check (char_length(descricao) <= 500),
  fonte_id           text not null references public.fontes_dados(id),
  data_referencia    date not null,
  data_publicacao    date not null,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  unique (ticker, tipo_evento, data_com)
);

-- ---------- Demonstrações financeiras (DFP/ITR), com todas as versões ----------
create table if not exists public.mercado_fundamentos (
  cnpj               text not null references public.mercado_emissores(cnpj),
  documento          text not null check (documento in ('DFP', 'ITR')),
  data_referencia    date not null,                 -- fim do período (DT_REFER / DT_FIM_EXERC)
  versao_documento   integer not null check (versao_documento >= 1),  -- reapresentações = versões novas
  consolidado        boolean not null,
  conta              text not null check (conta ~ '^[0-9]+(\.[0-9]+)*$'),
  descricao_conta    text not null check (char_length(descricao_conta) <= 300),
  inicio_periodo     date,
  valor              numeric(24,2),                 -- NULL = não informado (nunca zero presumido)
  escala             text check (escala in ('UNIDADE', 'MIL')),
  ordem_exercicio    text check (ordem_exercicio in ('ÚLTIMO', 'PENÚLTIMO')),
  fonte_id           text not null references public.fontes_dados(id),
  data_publicacao    date not null,                 -- data de recebimento pela CVM (DT_RECEB): define o que era público
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (cnpj, documento, data_referencia, versao_documento, consolidado, conta, ordem_exercicio)
);
create index if not exists fundamentos_publicacao_idx on public.mercado_fundamentos (cnpj, data_publicacao);

-- ---------- Indicadores calculados, macroeconomia e scores ----------
create table if not exists public.mercado_indicadores (
  ticker             text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data_referencia    date not null,
  indicador          text not null check (indicador ~ '^[a-z0-9_]{2,60}$'),
  valor              numeric(24,8),                 -- NULL = dado insuficiente
  janela             text check (char_length(janela) <= 40),
  metodologia        text not null check (char_length(metodologia) <= 60),
  cobertura          numeric(5,2) check (cobertura between 0 and 100),
  calculado_em       timestamptz not null default now(),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (ticker, data_referencia, indicador, metodologia)
);

create table if not exists public.mercado_macroeconomia (
  serie              text not null check (serie in ('selic_meta', 'selic_diaria', 'cdi_diario', 'ipca_mensal')),
  data               date not null,
  valor              numeric(18,8) not null,
  unidade            text not null check (unidade in ('pct_aa', 'pct_ad', 'pct_am')),
  fonte_id           text not null references public.fontes_dados(id),
  codigo_origem      text not null check (char_length(codigo_origem) <= 40),  -- ex.: SGS 432; SIDRA 1737/63
  data_referencia    date not null,
  data_publicacao    date,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  -- IBGE (primária) e BCB (conferência) do IPCA ficam lado a lado
  primary key (serie, data, fonte_id)
);

create table if not exists public.mercado_scores (
  ticker               text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  data_referencia      date not null,
  versao_metodologia   text not null check (char_length(versao_metodologia) <= 40),
  score                numeric(5,2) check (score between 0 and 100),
  componentes          jsonb not null default '{}'::jsonb,
  pesos                jsonb not null,
  cobertura            numeric(5,2) not null check (cobertura between 0 and 100),
  definitivo           boolean not null default false,
  calculado_em         timestamptz not null default now(),
  -- dados usados (execuções) para auditoria
  execucoes_origem     bigint[] not null default '{}',
  primary key (ticker, data_referencia, versao_metodologia),
  -- score com cobertura baixa nunca é definitivo (D-030/Fase 03): mínimo de 80% dos pesos com dado
  constraint score_definitivo_cobertura check (not definitivo or cobertura >= 80)
);

-- ---------- Visões sem look-ahead ----------
-- Versão mais recente de cada demonstração que JÁ ERA PÚBLICA na data informada.
create or replace function public.fundamentos_em(p_data date)
returns setof public.mercado_fundamentos language sql stable set search_path = '' as $$
  select f.* from public.mercado_fundamentos f
  where f.data_publicacao <= p_data
    and f.versao_documento = (
      select max(g.versao_documento) from public.mercado_fundamentos g
      where g.cnpj = f.cnpj and g.documento = f.documento and g.data_referencia = f.data_referencia
        and g.data_publicacao <= p_data)
$$;

create or replace function public.proventos_conhecidos_em(p_data date)
returns setof public.mercado_proventos language sql stable set search_path = '' as $$
  select * from public.mercado_proventos where data_publicacao <= p_data
$$;

-- Situação de cada rotina: última execução e última concluída com sucesso (para o app marcar dado desatualizado).
create or replace view public.situacao_rotinas_mercado with (security_invoker = true) as
  select r.rotina,
         max(r.iniciado_em) as ultima_execucao,
         max(r.concluido_em) filter (where r.status = 'sucesso') as ultimo_sucesso,
         (array_agg(r.status order by r.iniciado_em desc))[1] as ultimo_status
  from public.atualizacoes_mercado r group by r.rotina;

-- ---------- Segurança ----------
do $$
declare t text;
begin
  foreach t in array array['fontes_dados', 'atualizacoes_mercado', 'mercado_emissores', 'mercado_ativos', 'mercado_tickers_historico',
    'mercado_cotacoes', 'mercado_proventos', 'mercado_eventos', 'mercado_fundamentos', 'mercado_indicadores', 'mercado_macroeconomia', 'mercado_scores']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format('drop policy if exists %I on public.%I', t || '_coletor', t);
    execute format('create policy %I on public.%I for all to coletor_mercado using (true) with check (true)', t || '_coletor', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to coletor_mercado', t);
  end loop;
end $$;
-- O coletor não apaga dados (reconciliação marca status_qualidade) e não enxerga nada fora das tabelas de mercado.
grant usage on schema public to coletor_mercado;
do $$
declare t text;
begin
  foreach t in array array['atualizacoes_mercado', 'mercado_tickers_historico', 'mercado_proventos', 'mercado_eventos'] loop
    execute format('grant usage on sequence %s to coletor_mercado', pg_get_serial_sequence('public.' || t, 'id'));
  end loop;
end $$;
grant execute on function public.fundamentos_em(date), public.proventos_conhecidos_em(date) to authenticated, coletor_mercado;
grant select on public.situacao_rotinas_mercado to authenticated, coletor_mercado;
