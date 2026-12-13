-- Passagens Aéreas Inteligente – estrutura do banco
-- Acesso único: só os e-mails autorizados (Lucas e Amanda) entram, todos com o mesmo acesso.
-- Projetos (item 26), contatos do WhatsApp (13.1), fontes e integrações (3 e 22), preferências,
-- configurações gerais e registro de atividades.

create extension if not exists pgcrypto;

-- ───────────── Acesso ─────────────

create table public.emails_autorizados (
  email     text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  criado_em timestamptz not null default now()
);
comment on table public.emails_autorizados is 'Quem pode usar a plataforma. Uma conta com e-mail fora desta lista não vê nada.';

create table public.perfis (
  id        uuid primary key references auth.users (id) on delete cascade,
  nome      text not null default '' check (length(nome) <= 80),
  email     text not null,
  criado_em timestamptz not null default now()
);

create function public.tem_acesso() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis p join emails_autorizados e on e.email = p.email where p.id = auth.uid())
$$;

-- ───────────── Projeto, contatos, fontes, preferências ─────────────

create table public.projetos (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  nome      text not null check (length(trim(nome)) between 1 and 80),
  descricao text not null default '',
  criado_em timestamptz not null default now()
);
insert into public.projetos (id, slug, nome, descricao) values
  ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'passagens-aereas', 'Passagens Aéreas Inteligente',
   'Central de pesquisa, comparação e monitoramento de passagens aéreas com alertas no WhatsApp');

create table public.contatos_whatsapp (
  id                uuid primary key default gen_random_uuid(),
  projeto_id        uuid not null default '7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01' references public.projetos (id) on delete cascade,
  nome              text not null check (length(trim(nome)) between 1 and 80),
  telefone          text not null check (telefone ~ '^\+[1-9][0-9]{7,14}$'),
  ativo             boolean not null default true,
  envio_inicio      time not null default '08:00',
  envio_fim         time not null default '22:00',
  consentimento_em  timestamptz,
  consentimento_obs text not null default '' check (length(consentimento_obs) <= 300),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  unique (projeto_id, telefone)
);
comment on column public.contatos_whatsapp.consentimento_em is 'Quando a pessoa aceitou receber mensagens. Sem consentimento, nada é enviado (item 13.1).';

create table public.fontes (
  id                 text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nome               text not null check (length(trim(nome)) between 1 and 80),
  categoria          text not null check (categoria in ('comparador', 'agencia', 'cia_nacional', 'cia_internacional', 'low_cost', 'provedor_dados', 'mensagens', 'ia')),
  habilitada         boolean not null default false,
  situacao           text not null default 'nao_configurada' check (situacao in ('nao_configurada', 'em_avaliacao', 'conectada', 'com_falha')),
  observacao         text not null default '' check (length(observacao) <= 300),
  limite_mensal      integer check (limite_mensal is null or limite_mensal >= 0),
  custo_por_consulta numeric(10, 4) not null default 0,
  ordem              integer not null default 0,
  atualizado_em      timestamptz not null default now()
);

create table public.preferencias (
  usuario_id          uuid primary key references public.perfis (id) on delete cascade,
  moeda               text not null default 'BRL' check (moeda in ('BRL', 'USD', 'EUR', 'GBP')),
  origem_padrao       text not null default 'MCZ' check (origem_padrao ~ '^[A-Z]{3}$'),
  aeroportos_proximos text[] not null default '{REC,AJU}',
  adultos_padrao      integer not null default 2 check (adultos_padrao between 1 and 9),
  atualizado_em       timestamptz not null default now()
);

create table public.configuracoes (
  chave         text primary key,
  valor         jsonb not null,
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes (chave, valor) values
  ('limite_tempo_real_mes', '250'),
  ('horario_relatorio', '"08:00"'),
  ('limite_mensagens_mes', '300');
comment on table public.configuracoes is 'Limites e ajustes gerais (item 25): consultas em tempo real por mês, horário do relatório diário, mensagens por mês.';

create table public.atividades (
  id         bigint generated always as identity primary key,
  usuario_id uuid references public.perfis (id) on delete set null,
  acao       text not null,
  detalhe    text not null default '',
  criado_em  timestamptz not null default now()
);
create index atividades_recentes on public.atividades (criado_em desc);

-- ───────────── Gatilhos ─────────────

create function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_nome text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(lower(new.email), '@', 1));
begin
  insert into perfis (id, nome, email) values (new.id, left(v_nome, 80), lower(new.email));
  insert into preferencias (usuario_id) values (new.id);
  return new;
end $$;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

create function public.proteger_perfil() returns trigger
language plpgsql set search_path = public as $$
begin
  new.id := old.id;
  new.email := old.email;
  return new;
end $$;
create trigger proteger_perfil before update on public.perfis for each row execute function public.proteger_perfil();

create function public.carimbar_atualizacao() returns trigger
language plpgsql set search_path = public as $$
begin
  new.atualizado_em := now();
  return new;
end $$;
create trigger carimbar before update on public.contatos_whatsapp for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.fontes for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.preferencias for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.configuracoes for each row execute function public.carimbar_atualizacao();

-- Registro de atividades (item 21): o que alguém mudou pelo app.
create function public.registrar_atividade() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_acao text;
  v_det  text;
begin
  if auth.uid() is null then return null; end if;
  case tg_table_name
    when 'contatos_whatsapp' then
      v_acao := 'contato';
      if tg_op = 'INSERT' then v_det := 'Contato do WhatsApp incluído: ' || new.nome;
      elsif tg_op = 'DELETE' then v_det := 'Contato do WhatsApp excluído: ' || old.nome;
      else v_det := case
        when old.ativo and not new.ativo then 'Contato do WhatsApp desativado: ' || new.nome
        when not old.ativo and new.ativo then 'Contato do WhatsApp reativado: ' || new.nome
        when old.consentimento_em is null and new.consentimento_em is not null then 'Consentimento registrado: ' || new.nome
        else 'Contato do WhatsApp alterado: ' || new.nome end;
      end if;
    when 'fontes' then
      v_acao := 'fonte';
      if tg_op = 'INSERT' then v_det := 'Fonte incluída: ' || new.nome;
      elsif tg_op = 'DELETE' then v_det := 'Fonte excluída: ' || old.nome;
      elsif old.habilitada <> new.habilitada then v_det := (case when new.habilitada then 'Fonte habilitada: ' else 'Fonte desabilitada: ' end) || new.nome;
      elsif old.observacao <> new.observacao or old.nome <> new.nome or old.situacao <> new.situacao or old.limite_mensal is distinct from new.limite_mensal then v_det := 'Fonte alterada: ' || new.nome;
      else return null;
      end if;
    when 'tarefas' then
      v_acao := 'tarefa';
      if tg_op = 'INSERT' then v_det := 'Tarefa criada: ' || new.nome;
      elsif tg_op = 'DELETE' then v_det := 'Tarefa excluída: ' || old.nome;
      elsif old.status <> new.status then v_det := (case new.status when 'ativa' then 'Tarefa reativada: ' when 'pausada' then 'Tarefa pausada: ' else 'Tarefa encerrada: ' end) || new.nome;
      elsif old.parametros <> new.parametros or old.nome <> new.nome or old.criterios <> new.criterios or old.frequencia <> new.frequencia
            or old.destinatarios <> new.destinatarios then v_det := 'Tarefa alterada: ' || new.nome;
      else return null;
      end if;
    else
      return null;
  end case;
  insert into atividades (usuario_id, acao, detalhe) values (auth.uid(), v_acao, v_det);
  return null;
end $$;

create trigger registrar after insert or update or delete on public.contatos_whatsapp for each row execute function public.registrar_atividade();
create trigger registrar after insert or update or delete on public.fontes for each row execute function public.registrar_atividade();
