-- =====================================================================================
-- 0015 — Werner Score automatizado (v0.11.0) + ajustes da validação da v0.10.0
-- Implementação: Claude · Metodologia e revisão conceitual: ChatGPT (validação da v0.10.0) · Decisão final: Lucas
--
-- O Werner Score mede ADERÊNCIA À METODOLOGIA do Werner Invest (perfil extremamente conservador).
-- Não é garantia de segurança ou rentabilidade, nem recomendação de compra.
-- Pesos originais preservados: estabilidade 25, dividendos 20, saúde financeira 15, lucros 15, caixa 10,
-- valuation 5, governança 5, estabilidade setorial 5. Faixas fixas versionadas (score-v1).
-- Pesos ausentes NUNCA são redistribuídos: guarda-se a pontuação comprovada, a cobertura e o intervalo possível.
-- =====================================================================================

-- ---------- Ajuste v0.10: cobertura comprovada de proventos ----------
-- Só dentro de um período com cobertura comprovada (fonte aprovada + conferência do ativo) a ausência de registro
-- significa "não pagou". Sem cobertura, ausência = dado insuficiente (nunca zero).
create table if not exists public.mercado_cobertura_proventos (
  id             bigint generated always as identity primary key,
  ticker         text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  fonte_id       text not null references public.fontes_dados(id),
  inicio         date not null,
  fim            date not null,
  comprovado_em  date not null default current_date,
  metodo         text not null check (char_length(metodo) between 3 and 300),   -- como foi conferido (ex.: comparação com o RI)
  criado_em      timestamptz not null default now(),
  constraint cobertura_periodo check (fim >= inicio)
);
create index if not exists cobertura_proventos_ticker_idx on public.mercado_cobertura_proventos (ticker, inicio, fim);

-- ---------- Dados para o Score ----------
-- Categoria contábil: bancos e seguradoras têm critérios próprios (sem dívida líquida/EBITDA).
alter table public.mercado_emissores add column if not exists categoria_contabil text
  check (categoria_contabil in ('nao_financeira', 'banco', 'seguradora'));
-- Governança preliminar (segmento B3 + free float) até a integração do FRE.
alter table public.mercado_emissores add column if not exists segmento_governanca text
  check (segmento_governanca in ('novo_mercado', 'nivel_2', 'nivel_1', 'tradicional'));
alter table public.mercado_emissores add column if not exists free_float_pct numeric(6,2) check (free_float_pct between 0 and 100);
alter table public.mercado_emissores add column if not exists governanca_referencia date;

-- Indicadores regulatórios de instituições financeiras (Basileia, inadimplência, solvência…), com fonte e data.
-- Ficam vazios até haver fonte validada (BCB IF.data / SUSEP); critério sem dado reduz a cobertura, não vira zero.
create table if not exists public.mercado_indicadores_regulatorios (
  cnpj             text not null references public.mercado_emissores(cnpj),
  indicador        text not null check (indicador in ('basileia_pct', 'inadimplencia_90d_pct', 'indice_cobertura_pct',
                                                       'indice_eficiencia_pct', 'solvencia_indice', 'indice_combinado_pct')),
  data_referencia  date not null,
  valor            numeric(18,6),
  fonte_id         text not null references public.fontes_dados(id),
  data_publicacao  date,
  coletado_em      timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  versao_registro  integer not null default 1 check (versao_registro >= 1),
  hash_conteudo    text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (cnpj, indicador, data_referencia, fonte_id)
);

-- Composição do capital (CVM DFP/ITR): quantidade de ações para P/L, P/VP, valor de mercado e payout.
create table if not exists public.mercado_composicao_capital (
  cnpj               text not null references public.mercado_emissores(cnpj),
  documento          text not null check (documento in ('DFP', 'ITR')),
  data_referencia    date not null,
  versao_documento   integer not null check (versao_documento >= 1),
  acoes_ordinarias   numeric(20,0) check (acoes_ordinarias >= 0),
  acoes_preferenciais numeric(20,0) check (acoes_preferenciais >= 0),
  acoes_total        numeric(20,0) check (acoes_total >= 0),
  tesouraria_total   numeric(20,0) check (tesouraria_total >= 0),
  fonte_id           text not null references public.fontes_dados(id),
  data_publicacao    date not null,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (cnpj, documento, data_referencia, versao_documento)
);

insert into public.fontes_dados (id, nome, url, finalidade, prioridade, observacoes) values
  ('bcb_ifdata', 'Banco Central — IF.data', 'https://www3.bcb.gov.br/ifdata/', 'Basileia, inadimplência e eficiência de bancos', 'primaria', 'Formato e condições de uso a validar.'),
  ('susep', 'SUSEP — dados de seguradoras', 'https://www.susep.gov.br/', 'Solvência e índice combinado de seguradoras', 'primaria', 'Formato e condições de uso a validar.'),
  ('b3_governanca', 'B3 — segmentos de listagem e free float', 'https://www.b3.com.br/', 'Governança preliminar do Werner Score', 'primaria', 'Formato e condições de uso a validar.')
on conflict (id) do nothing;

-- ---------- Parâmetros versionados ----------
create table if not exists public.score_parametros (
  versao        text primary key check (versao ~ '^score-v[0-9]+(\.[0-9]+)?$'),
  parametros    jsonb not null check (jsonb_typeof(parametros) = 'object'),
  descricao     text check (char_length(descricao) <= 500),
  aprovado_por  text check (char_length(aprovado_por) <= 120),
  vigente       boolean not null default false,
  criado_em     timestamptz not null default now()
);
create unique index if not exists score_parametros_um_vigente on public.score_parametros (vigente) where vigente;

-- Pesos dos critérios: originais (soma 100). Dentro de cada critério, pesos dos indicadores (soma 100 por categoria).
-- Faixas: lista [limite, nota]; "menor" = quanto menor melhor (valor <= limite), "maior" = valor >= limite.
insert into public.score_parametros (versao, parametros, descricao, aprovado_por, vigente) values ('score-v1', '{
  "pesos": { "estabilidade": 25, "dividendos": 20, "saude_financeira": 15, "lucros": 15, "caixa": 10, "valuation": 5, "governanca": 5, "setor": 5 },
  "essenciais": ["estabilidade", "dividendos", "saude_financeira", "lucros"],
  "cobertura_definitivo_pct": 80,
  "cobertura_minima_calculo_pct": 50,
  "defasagem_max_pregoes": 3,
  "fundamentos_max_meses": 18,
  "classificacao": [[90, "excelente"], [80, "alta"], [70, "moderada"], [60, "atencao"], [40, "baixa"], [0, "incompativel"]],
  "teto_com_impedimento": "moderada",
  "indicadores": {
    "vol_1a_pct":            { "sentido": "menor", "faixas": [[15, 100], [20, 85], [25, 70], [30, 50], [40, 25]], "resto": 0 },
    "vol_3a_pct":            { "sentido": "menor", "faixas": [[15, 100], [20, 85], [25, 70], [30, 50], [40, 25]], "resto": 0 },
    "drawdown_3a_pct":       { "sentido": "menor", "faixas": [[20, 100], [30, 80], [35, 65], [45, 40], [60, 15]], "resto": 0 },
    "beta":                  { "sentido": "menor", "faixas": [[0.6, 100], [0.8, 85], [1.0, 65], [1.2, 40]], "resto": 15 },
    "anos_com_proventos_5a": { "sentido": "maior", "faixas": [[5, 100], [4, 80], [3, 50], [2, 25]], "resto": 0 },
    "dy_recorrente_12m_pct": { "sentido": "maior", "faixas": [[6, 100], [5, 90], [4, 75], [3, 60], [2, 35]], "resto": 10 },
    "regularidade_proventos_cv": { "sentido": "menor", "faixas": [[0.15, 100], [0.30, 80], [0.50, 55], [0.80, 30]], "resto": 10 },
    "divida_liquida_ebitda": { "sentido": "menor", "faixas": [[0, 100], [1, 90], [2, 70], [3, 45], [4, 20]], "resto": 0 },
    "cobertura_juros":       { "sentido": "maior", "faixas": [[8, 100], [4, 80], [2, 50], [1, 20]], "resto": 0 },
    "basileia_pct":          { "sentido": "maior", "faixas": [[16, 100], [14, 80], [12, 60], [10.5, 30]], "resto": 0 },
    "inadimplencia_90d_pct": { "sentido": "menor", "faixas": [[2, 100], [3, 75], [4, 50], [5, 25]], "resto": 0 },
    "solvencia_indice":      { "sentido": "maior", "faixas": [[2, 100], [1.5, 80], [1.2, 55], [1, 30]], "resto": 0 },
    "exercicios_lucro_positivo_5a": { "sentido": "maior", "faixas": [[5, 100], [4, 70], [3, 40]], "resto": 0 },
    "variabilidade_lucro_cv":{ "sentido": "menor", "faixas": [[0.15, 100], [0.30, 75], [0.50, 50], [1.00, 25]], "resto": 0 },
    "roic_pct":              { "sentido": "maior", "faixas": [[20, 100], [15, 85], [10, 65], [5, 35]], "resto": 10 },
    "roe_pct":               { "sentido": "maior", "faixas": [[20, 100], [15, 85], [10, 65], [5, 35]], "resto": 10 },
    "anos_fco_positivo_5a":  { "sentido": "maior", "faixas": [[5, 100], [4, 70], [3, 40]], "resto": 0 },
    "margem_fcl_pct":        { "sentido": "maior", "faixas": [[10, 100], [5, 75], [0, 45]], "resto": 10 },
    "crescimento_pl_5a_pct": { "sentido": "maior", "faixas": [[10, 100], [6, 75], [3, 50], [0, 25]], "resto": 0 },
    "preco_lucro":           { "sentido": "menor", "faixas": [[8, 100], [12, 80], [16, 55], [22, 30]], "resto": 10, "negativo": 0 },
    "ev_ebitda":             { "sentido": "menor", "faixas": [[4, 100], [6, 80], [8, 55], [11, 30]], "resto": 10, "negativo": 0 },
    "preco_valor_patrimonial": { "sentido": "menor", "faixas": [[1, 100], [1.5, 80], [2, 55], [3, 30]], "resto": 10, "negativo": 0 },
    "segmento_governanca":   { "tabela": { "novo_mercado": 100, "nivel_2": 85, "nivel_1": 70, "tradicional": 50 } },
    "free_float_pct":        { "sentido": "maior", "faixas": [[50, 100], [35, 85], [25, 70], [20, 55], [15, 40]], "resto": 20 },
    "setor_vol_mediana_pct": { "sentido": "menor", "faixas": [[20, 100], [25, 80], [30, 60], [40, 35]], "resto": 10 },
    "setor_variabilidade_lucro_cv": { "sentido": "menor", "faixas": [[0.20, 100], [0.35, 75], [0.60, 50], [1.00, 25]], "resto": 10 }
  },
  "composicao": {
    "estabilidade":     { "todas": { "vol_1a_pct": 35, "vol_3a_pct": 15, "drawdown_3a_pct": 35, "beta": 15 } },
    "dividendos":       { "todas": { "anos_com_proventos_5a": 40, "dy_recorrente_12m_pct": 30, "regularidade_proventos_cv": 30 } },
    "saude_financeira": { "nao_financeira": { "divida_liquida_ebitda": 60, "cobertura_juros": 40 },
                          "banco": { "basileia_pct": 60, "inadimplencia_90d_pct": 40 },
                          "seguradora": { "solvencia_indice": 100 } },
    "lucros":           { "nao_financeira": { "exercicios_lucro_positivo_5a": 40, "variabilidade_lucro_cv": 30, "roic_pct": 30 },
                          "banco": { "exercicios_lucro_positivo_5a": 40, "variabilidade_lucro_cv": 30, "roe_pct": 30 },
                          "seguradora": { "exercicios_lucro_positivo_5a": 40, "variabilidade_lucro_cv": 30, "roe_pct": 30 } },
    "caixa":            { "nao_financeira": { "anos_fco_positivo_5a": 50, "margem_fcl_pct": 50 },
                          "banco": { "crescimento_pl_5a_pct": 100 },
                          "seguradora": { "crescimento_pl_5a_pct": 100 } },
    "valuation":        { "nao_financeira": { "preco_lucro": 50, "ev_ebitda": 50 },
                          "banco": { "preco_lucro": 50, "preco_valor_patrimonial": 50 },
                          "seguradora": { "preco_lucro": 50, "preco_valor_patrimonial": 50 } },
    "governanca":       { "todas": { "segmento_governanca": 60, "free_float_pct": 40 } },
    "setor":            { "todas": { "setor_vol_mediana_pct": 50, "setor_variabilidade_lucro_cv": 50 } }
  },
  "setor_minimo_empresas": 3
}', 'Faixas fixas iniciais (validação ChatGPT da v0.10.0). Não validadas por backtesting.', 'ChatGPT (revisão) · Lucas (decisão final pendente)', true)
on conflict (versao) do nothing;

-- ---------- Execuções e resultados (histórico preservado) ----------
create table if not exists public.score_execucoes (
  id                 bigint generated always as identity primary key,
  data_referencia    date not null,
  versao_metodologia text not null references public.score_parametros(versao),
  parametros         jsonb not null,
  fontes             jsonb not null default '{}'::jsonb,
  status             text not null check (status in ('valido', 'defasado', 'falha')),
  observacoes        text check (char_length(observacoes) <= 2000),
  universo           integer not null default 0 check (universo >= 0),
  criado_em          timestamptz not null default now(),
  unique (data_referencia, versao_metodologia)
);

-- mercado_scores (0013) recebe a situação, o intervalo possível, a classificação e a justificativa de cada critério.
alter table public.mercado_scores add column if not exists execucao_id bigint references public.score_execucoes(id) on delete cascade;
alter table public.mercado_scores add column if not exists situacao text not null default 'nao_calculado'
  check (situacao in ('definitivo', 'provisorio', 'em_conferencia', 'nao_calculado'));
alter table public.mercado_scores add column if not exists pontuacao_maxima_possivel numeric(5,2) check (pontuacao_maxima_possivel between 0 and 100);
alter table public.mercado_scores add column if not exists classificacao text
  check (classificacao in ('excelente', 'alta', 'moderada', 'atencao', 'baixa', 'incompativel'));
alter table public.mercado_scores add column if not exists categoria_contabil text check (categoria_contabil in ('nao_financeira', 'banco', 'seguradora'));
alter table public.mercado_scores add column if not exists impedimentos text[] not null default '{}';
alter table public.mercado_scores add column if not exists motivos text[] not null default '{}';
alter table public.mercado_scores add column if not exists fontes jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.mercado_scores add constraint score_situacao_coerente check ((situacao = 'definitivo') = definitivo);
exception when duplicate_object then null; end $$;
-- PL negativo, recuperação judicial e afins impedem alta aderência, qualquer que seja a conta (revisão v0.10.0).
do $$ begin
  alter table public.mercado_scores add constraint score_impedimento_sem_alta
    check (cardinality(impedimentos) = 0 or classificacao is null or classificacao not in ('excelente', 'alta'));
exception when duplicate_object then null; end $$;
-- Sem pontuação quando não calculado; intervalo coerente.
do $$ begin
  alter table public.mercado_scores add constraint score_intervalo
    check ((situacao = 'nao_calculado' and score is null and classificacao is null)
        or (situacao <> 'nao_calculado' and score is not null and pontuacao_maxima_possivel >= score));
exception when duplicate_object then null; end $$;

create or replace view public.score_ultimo with (security_invoker = true) as
  select e.* from public.score_execucoes e
  where e.status in ('valido', 'defasado')
  order by e.data_referencia desc, e.id desc limit 1;

-- ---------- Segurança ----------
do $$
declare t text;
begin
  foreach t in array array['mercado_cobertura_proventos', 'mercado_indicadores_regulatorios', 'mercado_composicao_capital', 'score_parametros', 'score_execucoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format('drop policy if exists %I on public.%I', t || '_coletor', t);
    execute format('create policy %I on public.%I for all to coletor_mercado using (true) with check (true)', t || '_coletor', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to coletor_mercado', t);
  end loop;
end $$;
-- Parâmetros e cobertura comprovada: o coletor só lê (são decisões/conferências do Lucas, no SQL Editor).
revoke insert, update on public.score_parametros, public.mercado_cobertura_proventos from coletor_mercado;
drop policy if exists score_parametros_coletor on public.score_parametros;
create policy score_parametros_coletor on public.score_parametros for select to coletor_mercado using (true);
drop policy if exists mercado_cobertura_proventos_coletor on public.mercado_cobertura_proventos;
create policy mercado_cobertura_proventos_coletor on public.mercado_cobertura_proventos for select to coletor_mercado using (true);
grant usage on sequence public.score_execucoes_id_seq to coletor_mercado;
grant select on public.score_ultimo to authenticated, coletor_mercado;
