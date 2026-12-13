-- Fases 2 a 7: pesquisas e ofertas, histórico de preços, tarefas automáticas, execuções,
-- alertas, mensagens do WhatsApp, uso e custo das integrações e favoritos.

create table public.pesquisas (
  id          uuid primary key default gen_random_uuid(),
  projeto_id  uuid not null default '7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01' references public.projetos (id) on delete cascade,
  modalidade  text not null check (modalidade in ('tradicional', 'flexivel', 'multiplas_origens', 'multiplos_destinos', 'open_jaw', 'exploratoria')),
  parametros  jsonb not null,
  tarefa_id   uuid,
  total       integer not null default 0,
  consultas   jsonb not null default '{}',
  avisos      text[] not null default '{}',
  insights    jsonb not null default '{}',
  criado_por  uuid references public.perfis (id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index pesquisas_recentes on public.pesquisas (criado_em desc);

create table public.ofertas (
  id               bigint generated always as identity primary key,
  pesquisa_id      uuid not null references public.pesquisas (id) on delete cascade,
  origem           text not null,
  destino          text not null,
  ida              date not null,
  volta            date,
  preco_por_pessoa numeric(12, 2) not null check (preco_por_pessoa > 0),
  fonte            text not null check (fonte in ('google_flights', 'travelpayouts', 'simulado')),
  tipo_preco       text not null check (tipo_preco in ('tempo_real', 'cache_48h', 'simulado')),
  nacional         boolean not null,
  dados            jsonb not null,
  criado_em        timestamptz not null default now()
);
create index ofertas_da_pesquisa on public.ofertas (pesquisa_id, preco_por_pessoa);
comment on column public.ofertas.dados is 'A oferta completa: companhia, horários, escalas, vendedores, avisos e link de compra.';

create table public.tarefas (
  id                    uuid primary key default gen_random_uuid(),
  projeto_id            uuid not null default '7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01' references public.projetos (id) on delete cascade,
  nome                  text not null check (length(trim(nome)) between 1 and 100),
  descricao             text not null default '' check (length(descricao) <= 500),
  parametros            jsonb not null,
  companhias_preferidas text[] not null default '{}',
  fontes                text[] not null default '{travelpayouts,google_flights}',
  frequencia            text not null default 'diaria' check (frequencia in ('1h', '3h', '6h', '12h', 'diaria', 'semanal', 'mensal', 'horarios', 'manual')),
  horarios              text[] not null default '{08:00}',
  dias_semana           integer[] not null default '{}',
  inicio                date,
  fim                   date,
  criterios             jsonb not null default '{}',
  intervalo_min_horas   integer not null default 12 check (intervalo_min_horas between 0 and 720),
  modo_envio            text not null default 'imediato' check (modo_envio in ('imediato', 'relatorio_diario', 'ambos')),
  destinatarios         uuid[] not null default '{}',
  status                text not null default 'ativa' check (status in ('ativa', 'pausada', 'encerrada')),
  proxima_execucao      timestamptz,
  ultima_execucao       timestamptz,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio)
);
create index tarefas_a_executar on public.tarefas (proxima_execucao) where status = 'ativa';

alter table public.pesquisas add constraint pesquisas_tarefa_fk foreign key (tarefa_id) references public.tarefas (id) on delete set null;

create table public.historico_precos (
  id               bigint generated always as identity primary key,
  chave_rota       text not null,
  origem           text not null,
  destino          text not null,
  ida              date not null,
  volta            date,
  fonte            text not null,
  preco_por_pessoa numeric(12, 2) not null check (preco_por_pessoa > 0),
  companhia        text not null default '',
  tarefa_id        uuid references public.tarefas (id) on delete set null,
  registrado_em    timestamptz not null default now()
);
create index historico_por_rota on public.historico_precos (chave_rota, registrado_em);
create index historico_por_tarefa on public.historico_precos (tarefa_id, registrado_em);

create table public.execucoes (
  id        uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.tarefas (id) on delete cascade,
  inicio    timestamptz not null default now(),
  fim       timestamptz,
  status    text not null default 'ok' check (status in ('ok', 'erro', 'parcial', 'rodando')),
  ofertas   integer not null default 0,
  alertas   integer not null default 0,
  consultas jsonb not null default '{}',
  erro      text not null default ''
);
create index execucoes_da_tarefa on public.execucoes (tarefa_id, inicio desc);

create table public.alertas (
  id                  uuid primary key default gen_random_uuid(),
  tarefa_id           uuid not null references public.tarefas (id) on delete cascade,
  execucao_id         uuid references public.execucoes (id) on delete set null,
  tipo                text not null check (tipo in ('preco_max', 'queda_pct', 'queda_reais', 'menor_preco', 'promocao', 'novo_destino', 'voo_direto', 'aeroporto_alternativo')),
  chave               text not null,
  titulo              text not null,
  oferta              jsonb not null,
  preco_anterior      numeric(12, 2),
  economia_por_pessoa numeric(12, 2),
  percentual          numeric(6, 2),
  enviado             boolean not null default false,
  criado_em           timestamptz not null default now()
);
create index alertas_recentes on public.alertas (criado_em desc);
create index alertas_da_tarefa on public.alertas (tarefa_id, chave, criado_em desc);

create table public.mensagens (
  id             uuid primary key default gen_random_uuid(),
  alerta_id      uuid references public.alertas (id) on delete set null,
  tarefa_id      uuid references public.tarefas (id) on delete set null,
  contato_id     uuid references public.contatos_whatsapp (id) on delete set null,
  contato_nome   text not null default '',
  telefone       text not null,
  tipo           text not null default 'alerta' check (tipo in ('alerta', 'relatorio', 'teste', 'falha', 'encerramento')),
  conteudo       text not null,
  campos         text[] not null default '{}',
  status         text not null default 'pendente' check (status in ('pendente', 'aguardando_horario', 'enviada', 'entregue', 'lida', 'falhou')),
  wamid          text,
  erro           text not null default '',
  tentativas     integer not null default 0,
  custo_estimado numeric(10, 4) not null default 0,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index mensagens_recentes on public.mensagens (criado_em desc);
create index mensagens_pendentes on public.mensagens (status) where status in ('pendente', 'aguardando_horario', 'falhou');
create unique index mensagens_wamid on public.mensagens (wamid) where wamid is not null;

create table public.uso_integracoes (
  fonte           text not null,
  mes             text not null check (mes ~ '^\d{4}-\d{2}$'),
  consultas       integer not null default 0,
  erros           integer not null default 0,
  tempo_total_ms  bigint not null default 0,
  custo_estimado  numeric(10, 4) not null default 0,
  ultima_consulta timestamptz,
  primary key (fonte, mes)
);

create table public.favoritos (
  id        uuid primary key default gen_random_uuid(),
  tipo      text not null check (tipo in ('destino', 'pesquisa', 'oferta', 'viagem')),
  titulo    text not null check (length(trim(titulo)) between 1 and 120),
  dados     jsonb not null default '{}',
  comprado  boolean not null default false,
  criado_em timestamptz not null default now()
);

create trigger carimbar before update on public.tarefas for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.mensagens for each row execute function public.carimbar_atualizacao();
create trigger registrar after insert or update or delete on public.tarefas for each row execute function public.registrar_atividade();

-- Uso das integrações (itens 22 e 25), chamado pelas funções do servidor.
create function public.registrar_uso(p_fonte text, p_ms integer, p_ok boolean, p_custo numeric default 0) returns void
language sql security definer set search_path = public as $$
  insert into uso_integracoes (fonte, mes, consultas, erros, tempo_total_ms, custo_estimado, ultima_consulta)
  values (p_fonte, to_char(now() at time zone 'America/Maceio', 'YYYY-MM'), 1, case when p_ok then 0 else 1 end, p_ms, p_custo, now())
  on conflict (fonte, mes) do update set
    consultas = uso_integracoes.consultas + 1,
    erros = uso_integracoes.erros + case when p_ok then 0 else 1 end,
    tempo_total_ms = uso_integracoes.tempo_total_ms + p_ms,
    custo_estimado = uso_integracoes.custo_estimado + p_custo,
    ultima_consulta = now();
$$;
revoke all on function public.registrar_uso(text, integer, boolean, numeric) from public;
