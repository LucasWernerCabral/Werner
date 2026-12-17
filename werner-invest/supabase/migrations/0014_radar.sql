-- =====================================================================================
-- 0014 — Radar diário de ações (v0.10.0)
-- Implementação: Claude · Critérios e revisão conceitual: ChatGPT (validação da v0.9.0)
--
-- O Radar identifica CANDIDATOS PARA ANÁLISE. Não é recomendação de compra. Cada execução fica guardada
-- (histórico), com parâmetros versionados, data de referência, fontes usadas e motivos de inclusão/exclusão.
-- Falha de coleta não gera Radar novo: o último válido continua visível, com a defasagem sinalizada.
-- =====================================================================================

-- Situação do emissor (ex.: "EM RECUPERAÇÃO JUDICIAL OU EQUIVALENTE", cadastro da CVM) e suspensão de negociação.
alter table public.mercado_emissores add column if not exists situacao_emissor text check (char_length(situacao_emissor) <= 120);
alter table public.mercado_ativos add column if not exists negociacao_suspensa boolean;

-- Índices de mercado (Ibovespa) para comparação e beta. Fonte a validar.
create table if not exists public.mercado_indices (
  indice             text not null check (indice ~ '^[A-Z0-9]{3,12}$'),
  data               date not null,
  valor              numeric(18,4) not null check (valor > 0),
  fonte_id           text not null references public.fontes_dados(id),
  data_referencia    date not null,
  coletado_em        timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  versao_registro    integer not null default 1 check (versao_registro >= 1),
  hash_conteudo      text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status_qualidade   text not null default 'valido' check (status_qualidade in ('valido', 'incompleto', 'divergente', 'desatualizado')),
  primary key (indice, data)
);
insert into public.fontes_dados (id, nome, url, finalidade, observacoes) values
  ('b3_indices', 'B3 — Índices (Ibovespa)', 'https://www.b3.com.br/', 'Série do Ibovespa para comparação e beta', 'Formato e condições de uso a validar.'),
  ('brapi', 'Brapi', 'https://brapi.dev/', 'Automação de proventos (alternativa)', 'Avaliar licença, cobertura, custo e limites; nada pago sem aprovação do Lucas.'),
  ('cvm_ipe', 'CVM — IPE (fatos relevantes, avisos aos acionistas)', 'https://dados.cvm.gov.br/dataset/cia_aberta-doc-ipe', 'Confirmação documental de proventos e eventos', 'Dados abertos.')
on conflict (id) do nothing;

-- Proventos públicos: estado e extraordinário (revisão v0.9.0).
alter table public.mercado_proventos add column if not exists situacao text not null default 'anunciado'
  check (situacao in ('anunciado', 'pago', 'estimado', 'cancelado', 'retificado'));
alter table public.mercado_proventos add column if not exists extraordinario boolean;

-- ---------- Parâmetros versionados ----------
create table if not exists public.radar_parametros (
  versao        text primary key check (versao ~ '^radar-v[0-9]+(\.[0-9]+)?$'),
  parametros    jsonb not null check (jsonb_typeof(parametros) = 'object'),
  descricao     text check (char_length(descricao) <= 500),
  aprovado_por  text check (char_length(aprovado_por) <= 120),
  vigente       boolean not null default false,
  criado_em     timestamptz not null default now()
);
create unique index if not exists radar_parametros_um_vigente on public.radar_parametros (vigente) where vigente;

insert into public.radar_parametros (versao, parametros, descricao, aprovado_por, vigente) values ('radar-v1', '{
  "defasagem_max_pregoes": 3,
  "dividendos": { "anos_com_pagamento": 4, "janela_anos": 5, "dy_minimo_pct": 3, "payout_ref_min_pct": 25, "payout_ref_max_pct": 90,
                  "anos_lucro_positivo": 4, "liquidez_min_rs": 5000000, "historico_min_anos": 5 },
  "baixa_volatilidade": { "vol_1a_max_pct": 25, "drawdown_3a_max_pct": 35, "volume_3m_min_rs": 5000000, "historico_min_anos": 3,
                          "frequencia_min_pct": 95 },
  "extraordinario": { "multiplo_mediana": 2.5 },
  "risco": { "queda_lucro_pct": 50, "payout_insustentavel_pct": 100 }
}', 'Critérios iniciais de triagem (validação ChatGPT da v0.9.0). Não validados por backtesting.', 'ChatGPT (revisão) · Lucas (decisão final pendente)', true)
on conflict (versao) do nothing;

-- ---------- Execuções e resultados (histórico preservado) ----------
create table if not exists public.radar_execucoes (
  id                 bigint generated always as identity primary key,
  data_referencia    date not null,
  versao_parametros  text not null references public.radar_parametros(versao),
  parametros         jsonb not null,
  fontes             jsonb not null default '{}'::jsonb,      -- fonte → { situacao, ultima_atualizacao }
  ultimo_pregao      date,
  status             text not null check (status in ('valido', 'defasado', 'falha')),
  observacoes        text check (char_length(observacoes) <= 2000),
  universo           integer not null default 0 check (universo >= 0),
  criado_em          timestamptz not null default now(),
  unique (data_referencia, versao_parametros)
);

create table if not exists public.radar_resultados (
  execucao_id   bigint not null references public.radar_execucoes(id) on delete cascade,
  ticker        text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_ativo    text not null check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')),
  situacao      text not null check (situacao in ('elegivel', 'monitoramento', 'conferencia', 'inelegivel', 'metodologia_pendente')),
  grupos        text[] not null default '{}' check (grupos <@ array['dividendos', 'baixa_volatilidade', 'dividendos_estabilidade']::text[]),
  -- indicadores: nome → valor (null = dado insuficiente, nunca zero)
  indicadores   jsonb not null default '{}'::jsonb,
  -- critérios: [{ grupo, criterio, valor, limiar, atendido, essencial, fonte, data }]
  criterios     jsonb not null default '[]'::jsonb,
  motivos       text[] not null default '{}',
  sinais        text[] not null default '{}',
  primary key (execucao_id, ticker),
  constraint radar_grupos_so_elegivel check (cardinality(grupos) = 0 or situacao = 'elegivel')
);

-- Último Radar utilizável (válido ou defasado) por versão vigente.
create or replace view public.radar_ultimo with (security_invoker = true) as
  select e.* from public.radar_execucoes e
  where e.status in ('valido', 'defasado')
  order by e.data_referencia desc, e.id desc limit 1;

do $$
declare t text;
begin
  foreach t in array array['mercado_indices', 'radar_parametros', 'radar_execucoes', 'radar_resultados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format('drop policy if exists %I on public.%I', t || '_coletor', t);
    execute format('create policy %I on public.%I for all to coletor_mercado using (true) with check (true)', t || '_coletor', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to coletor_mercado', t);
  end loop;
end $$;
-- Parâmetros: o coletor só lê (mudar critério é decisão do Lucas, feita no SQL Editor com nova versão).
revoke insert, update on public.radar_parametros from coletor_mercado;
drop policy if exists radar_parametros_coletor on public.radar_parametros;
create policy radar_parametros_coletor on public.radar_parametros for select to coletor_mercado using (true);
grant usage on sequence public.radar_execucoes_id_seq to coletor_mercado;
grant select on public.radar_ultimo to authenticated, coletor_mercado;
