-- =====================================================================================
-- 0020 — Backtesting (v0.16.0) + complementos da revisão da v0.15.0
-- Implementação: Claude · Especificação: ChatGPT · Decisão final: Lucas
--
-- Arquivo ÚNICO 0020 (sem conflito de numeração): as tabelas do backtesting e os complementos da v0.15.0 ficam juntos.
-- 1. Tabelas do backtesting, SEPARADAS das operações reais: estratégias versionadas, execuções (parâmetros e hash),
--    operações simuladas, patrimônio diário, métricas, comparativos e validações. Só dados públicos e premissas:
--    nenhuma coluna de titular. Leitura para autenticados; escrita só pelo papel coletor_mercado (rotina do
--    backtesting, desligada até a homologação). Nada aqui executa ordens.
-- 2. Reservas por classe: idempotência (um movimento de reserva/utilização por simulação e classe).
-- 3. Assistente: consentimento para IA externa com fornecedor, finalidade, versão do termo, data e revogação.
-- =====================================================================================

-- ---------- 1. Backtesting ----------
create table if not exists public.backtest_estrategias (
  id            text not null,
  versao        text not null,
  tipo          text not null check (tipo in ('cdi', 'indice', 'fixa', 'ranking', 'aporte')),
  descricao     text not null check (char_length(descricao) <= 500),
  definicao     jsonb not null check (jsonb_typeof(definicao) = 'object'),
  criada_em     timestamptz not null default now(),
  primary key (id, versao)
);

create table if not exists public.backtest_execucoes (
  id                  uuid primary key default gen_random_uuid(),
  estrategia_id       text not null,
  estrategia_versao   text not null,
  versao_motor        text not null,
  -- sha256 de motor + estratégia + parâmetros + base + sinais: mesma entrada, mesmo hash (reprodutível)
  hash_execucao       text not null check (hash_execucao ~ '^[0-9a-f]{64}$'),
  parametros          jsonb not null check (jsonb_typeof(parametros) = 'object'),
  inicio              date not null,
  fim                 date not null check (fim >= inicio),
  finalidade          text not null default 'avaliacao' check (finalidade in ('avaliacao', 'calibracao', 'validacao', 'sensibilidade')),
  cenario             text check (char_length(cenario) <= 120),
  -- parcialmente_calculado: dado ausente suspendeu só as métricas que dependem dele (D-081 revisada)
  situacao            text not null check (situacao in ('calculado', 'parcialmente_calculado', 'nao_calculado')),
  -- dados sintéticos nunca são gravados como resultado real
  dados_sinteticos    boolean not null default false check (dados_sinteticos = false),
  executada_em        timestamptz not null default now(),
  foreign key (estrategia_id, estrategia_versao) references public.backtest_estrategias (id, versao),
  unique (hash_execucao, finalidade, cenario)
);

create table if not exists public.backtest_operacoes (
  id              bigint generated always as identity primary key,
  execucao_id     uuid not null references public.backtest_execucoes(id) on delete cascade,
  data_decisao    date not null,
  data_execucao   date not null check (data_execucao >= data_decisao),
  ticker          text not null,
  tipo            text not null check (tipo in ('compra', 'compra_indice', 'venda_deslistagem', 'desdobramento', 'grupamento', 'bonificacao', 'leilao_fracao')),
  quantidade      numeric(20,6),
  preco           numeric(18,6),
  valor           numeric(16,2) not null,
  custos          numeric(14,2) not null default 0,
  ir              numeric(14,2) not null default 0,
  situacao        text not null check (situacao in ('executada', 'parcial', 'nao_executada')),
  motivo          text check (char_length(motivo) <= 300)
);
create index if not exists backtest_operacoes_exec_idx on public.backtest_operacoes (execucao_id, data_execucao);

create table if not exists public.backtest_patrimonio (
  execucao_id         uuid not null references public.backtest_execucoes(id) on delete cascade,
  data                date not null,
  total               numeric(16,2) not null,
  renda_fixa          numeric(16,2) not null,
  renda_variavel      numeric(16,2) not null,
  aportado            numeric(16,2) not null,
  retirado            numeric(16,2) not null default 0,
  proventos_liquidos  numeric(16,2) not null default 0,
  fluxo               numeric(16,2) not null default 0,
  primary key (execucao_id, data)
);

create table if not exists public.backtest_metricas (
  execucao_id   uuid not null references public.backtest_execucoes(id) on delete cascade,
  metrica       text not null,
  -- null = não calculada (histórico insuficiente ou premissa não atendida); o motivo fica registrado
  valor         numeric,
  motivo        text check (char_length(motivo) <= 300),
  primary key (execucao_id, metrica),
  constraint metrica_sem_valor_tem_motivo check (valor is not null or motivo is not null)
);

create table if not exists public.backtest_comparativos (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(titulo) <= 200),
  inicio        date not null,
  fim           date not null,
  execucoes     uuid[] not null check (cardinality(execucoes) >= 1),
  resumo        jsonb not null check (jsonb_typeof(resumo) = 'array'),
  criado_em     timestamptz not null default now()
);

create table if not exists public.backtest_validacoes (
  id            bigint generated always as identity primary key,
  execucao_id   uuid not null references public.backtest_execucoes(id) on delete cascade,
  nivel         text not null check (nivel in ('critica', 'aviso', 'info')),
  escopo        text check (escopo in ('integral', 'patrimonial', 'cdi')),
  constraint validacao_escopo_so_critica check ((nivel = 'critica') = (escopo is not null)),
  codigo        text not null,
  data          date,
  ticker        text,
  mensagem      text not null check (char_length(mensagem) <= 500)
);
create index if not exists backtest_validacoes_exec_idx on public.backtest_validacoes (execucao_id, nivel);

-- execução invalidada não tem métricas de resultado; parcialmente calculada só guarda as que não dependem do patrimônio
create or replace function public.backtest_situacao_coerente() returns trigger language plpgsql as $$
declare v_sit text;
begin
  select situacao into v_sit from public.backtest_execucoes e where e.id = new.execucao_id;
  if new.valor is not null and (
       (v_sit = 'nao_calculado' and new.metrica not in ('compras', 'vendas', 'ordens_nao_executadas', 'decisoes', 'decisoes_sem_compra', 'custos_total'))
    or (v_sit = 'parcialmente_calculado' and new.metrica not in ('compras', 'vendas', 'ordens_nao_executadas', 'decisoes', 'decisoes_sem_compra', 'custos_total',
                                                                  'valor_compras', 'valor_vendas', 'dividendos_liquidos_total', 'dividendos_media_mensal'))) then
    raise exception 'Execução não calculada (validação crítica): métrica % não pode ter valor (backtest_situacao_coerente).', new.metrica;
  end if;
  return new;
end $$;
drop trigger if exists backtest_metricas_coerentes on public.backtest_metricas;
create trigger backtest_metricas_coerentes before insert or update on public.backtest_metricas
  for each row execute function public.backtest_situacao_coerente();

-- resultados são históricos: não se editam; uma nova execução gera novo registro
create or replace function public.backtest_imutavel() returns trigger language plpgsql as $$
begin
  raise exception 'Resultado de backtesting não pode ser alterado (backtest_imutavel). Rode uma nova execução.';
end $$;
do $$
declare t text;
begin
  foreach t in array array['backtest_execucoes', 'backtest_operacoes', 'backtest_patrimonio', 'backtest_metricas', 'backtest_validacoes'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_imutavel', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.backtest_imutavel()', t || '_imutavel', t);
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'coletor_mercado') then
    create role coletor_mercado nologin;
  end if;
  foreach t in array array['backtest_estrategias', 'backtest_execucoes', 'backtest_operacoes', 'backtest_patrimonio', 'backtest_metricas',
    'backtest_comparativos', 'backtest_validacoes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format('drop policy if exists %I on public.%I', t || '_coletor', t);
    execute format('create policy %I on public.%I for all to coletor_mercado using (true) with check (true)', t || '_coletor', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert on public.%I to coletor_mercado', t);
  end loop;
end $$;
grant usage on sequence public.backtest_operacoes_id_seq, public.backtest_validacoes_id_seq to coletor_mercado;

-- estratégias oficiais da v0.16.0 (as mesmas de backtesting/werner_backtest/estrategias.py)
insert into public.backtest_estrategias (id, versao, tipo, descricao, definicao) values
  ('cdi', '1', 'cdi', '100% CDI (título a 100% do CDI, IR regressivo no resgate).', '{}'),
  ('ibov_tr', '1', 'indice', 'Ibovespa retorno total (referência teórica, sem custos de replicação).', '{"indice": "IBOV_TR"}'),
  ('fixa_80_10_5_5', '1', 'fixa', 'Alocação fixa 80/10/5/5 só com aportes.', '{"instrumentos": {"acao": "IBOV_TR", "fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('werner', '1', 'ranking', 'Maior Werner Score elegível.', '{"criterio": "werner", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('dividend', '1', 'ranking', 'Maior Dividend Score elegível.', '{"criterio": "dividend", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('stability', '1', 'ranking', 'Maior Stability Score elegível.', '{"criterio": "stability", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('safety', '1', 'ranking', 'Maior Safety Score elegível.', '{"criterio": "safety", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('div_estab', '1', 'ranking', 'Dividendos + Estabilidade.', '{"criterio": "div_estab", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('aporte_inteligente', 'aporte-v1', 'aporte', 'Aporte Inteligente (mesmas regras do app).', '{"instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  -- estratégias completas (D-079 complementada): todos os filtros do perfil e do Aporte Inteligente
  ('werner_completa', '1', 'ranking', 'Werner Score com todos os filtros.', '{"criterio": "werner", "modo": "completa", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('dividend_completa', '1', 'ranking', 'Dividend Score com todos os filtros.', '{"criterio": "dividend", "modo": "completa", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('stability_completa', '1', 'ranking', 'Stability Score com todos os filtros.', '{"criterio": "stability", "modo": "completa", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('safety_completa', '1', 'ranking', 'Safety Score com todos os filtros.', '{"criterio": "safety", "modo": "completa", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}'),
  ('div_estab_completa', '1', 'ranking', 'Dividendos + Estabilidade com todos os filtros.', '{"criterio": "div_estab", "modo": "completa", "instrumentos": {"fii": "IFIX", "etf": "IBOV_TR"}}')
on conflict (id, versao) do nothing;

-- ---------- 2. Reservas por classe: idempotência ----------
create unique index if not exists aporte_reservas_idempotencia on public.aporte_reservas_classes (simulacao_id, classe, tipo_movimento)
  where simulacao_id is not null and tipo_movimento in ('reserva', 'utilizacao');

-- ---------- 3. Assistente: consentimento completo e revogável ----------
alter table public.perfis alter column assistente_parametros set default
  '{"ia_externa": false, "consentimento_em": null, "fornecedor": null, "finalidade": null, "versao_termo": null, "revogado_em": null,
    "limite_perguntas_mes": 100, "guardar_historico": false}'::jsonb;
update public.perfis set assistente_parametros =
  '{"fornecedor": null, "finalidade": null, "versao_termo": null, "revogado_em": null}'::jsonb || assistente_parametros
  where not (assistente_parametros ? 'versao_termo');
alter table public.perfis drop constraint if exists perfis_assistente_parametros;
-- IA externa ligada exige consentimento vigente completo (fornecedor, finalidade, versão do termo, data) e não revogado
alter table public.perfis add constraint perfis_assistente_parametros check (
  jsonb_typeof(assistente_parametros) = 'object'
  and (coalesce((assistente_parametros->>'ia_externa')::boolean, false) = false or (
    assistente_parametros->>'consentimento_em' is not null and assistente_parametros->>'fornecedor' is not null
    and assistente_parametros->>'finalidade' is not null and assistente_parametros->>'versao_termo' is not null
    and assistente_parametros->>'revogado_em' is null)));
