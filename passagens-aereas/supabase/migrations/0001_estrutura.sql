-- Passagens Aéreas Inteligente – Fase 1: estrutura do banco
-- Usuários e perfis, projetos (item 26), permissões por projeto (item 21), convites,
-- contatos do WhatsApp (item 13.1), fontes de pesquisa e integrações (itens 3 e 22),
-- preferências e registro de atividades.

create extension if not exists pgcrypto;

-- ───────────── Tabelas ─────────────

create table public.perfis (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null default '' check (length(nome) <= 80),
  email      text not null,
  papel      text not null default 'usuario' check (papel in ('admin', 'usuario')),
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);
comment on table public.perfis is 'Uma linha por conta. papel: admin vê e administra tudo; usuario vê só os projetos liberados.';

create table public.projetos (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  nome       text not null check (length(trim(nome)) between 1 and 80),
  descricao  text not null default '',
  criado_em  timestamptz not null default now()
);
comment on table public.projetos is 'Projetos do painel central. Cada um tem tarefas, destinatários e permissões próprios (item 26).';

create table public.projeto_membros (
  projeto_id uuid not null references public.projetos (id) on delete cascade,
  usuario_id uuid not null references public.perfis (id) on delete cascade,
  papel      text not null check (papel in ('dono', 'editor', 'leitor')),
  criado_em  timestamptz not null default now(),
  primary key (projeto_id, usuario_id)
);
comment on table public.projeto_membros is 'Permissão de cada pessoa em cada projeto. dono: edita e libera acesso; editor: edita; leitor: só vê.';

create table public.convites (
  id            uuid primary key default gen_random_uuid(),
  email         text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel_global  text not null default 'usuario' check (papel_global in ('admin', 'usuario')),
  projeto_id    uuid references public.projetos (id) on delete cascade,
  papel_projeto text check (papel_projeto in ('dono', 'editor', 'leitor')),
  criado_por    uuid references public.perfis (id) on delete set null,
  criado_em     timestamptz not null default now(),
  usado_em      timestamptz,
  check ((projeto_id is null) = (papel_projeto is null))
);
create unique index convites_pendentes on public.convites (email, coalesce(projeto_id, '00000000-0000-0000-0000-000000000000'::uuid)) where usado_em is null;
comment on table public.convites is 'Acesso combinado antes de a pessoa criar a conta. Ao criar a conta com o mesmo e-mail, o acesso é aplicado sozinho.';

create table public.contatos_whatsapp (
  id               uuid primary key default gen_random_uuid(),
  projeto_id       uuid not null references public.projetos (id) on delete cascade,
  nome             text not null check (length(trim(nome)) between 1 and 80),
  telefone         text not null check (telefone ~ '^\+[1-9][0-9]{7,14}$'),
  ativo            boolean not null default true,
  envio_inicio     time not null default '08:00',
  envio_fim        time not null default '22:00',
  consentimento_em timestamptz,
  consentimento_obs text not null default '' check (length(consentimento_obs) <= 300),
  criado_por       uuid references public.perfis (id) on delete set null,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (projeto_id, telefone)
);
comment on column public.contatos_whatsapp.telefone is 'Formato internacional E.164, ex.: +5582999990000.';
comment on column public.contatos_whatsapp.consentimento_em is 'Quando a pessoa aceitou receber mensagens. Sem consentimento, nada é enviado (item 13.1).';

create table public.fontes (
  id            text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nome          text not null check (length(trim(nome)) between 1 and 80),
  categoria     text not null check (categoria in ('comparador', 'agencia', 'cia_nacional', 'cia_internacional', 'low_cost', 'provedor_dados', 'mensagens', 'ia')),
  habilitada    boolean not null default false,
  situacao      text not null default 'nao_configurada' check (situacao in ('nao_configurada', 'em_avaliacao', 'conectada', 'com_falha')),
  observacao    text not null default '' check (length(observacao) <= 300),
  ordem         integer not null default 0,
  atualizado_em timestamptz not null default now()
);
comment on table public.fontes is 'Fontes de pesquisa e serviços externos (itens 3 e 22). A lista é dinâmica: incluir, excluir, habilitar e desabilitar.';

create table public.preferencias (
  usuario_id    uuid primary key references public.perfis (id) on delete cascade,
  moeda         text not null default 'BRL' check (moeda in ('BRL', 'USD', 'EUR', 'GBP')),
  origem_padrao text not null default 'MCZ' check (origem_padrao ~ '^[A-Z]{3}$'),
  aeroportos_proximos text[] not null default '{REC,AJU}',
  atualizado_em timestamptz not null default now()
);

create table public.atividades (
  id         bigint generated always as identity primary key,
  projeto_id uuid references public.projetos (id) on delete cascade,
  usuario_id uuid references public.perfis (id) on delete set null,
  acao       text not null,
  detalhe    text not null default '',
  criado_em  timestamptz not null default now()
);
create index atividades_recentes on public.atividades (criado_em desc);

-- ───────────── Funções de permissão ─────────────
-- security definer: leem as tabelas sem passar pelas regras de acesso, para as regras não se chamarem em círculo.

create function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and papel = 'admin' and ativo)
$$;

create function public.papel_no_projeto(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.papel from projeto_membros m join perfis u on u.id = m.usuario_id
  where m.projeto_id = p and m.usuario_id = auth.uid() and u.ativo
$$;

create function public.pode_ver_projeto(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or public.papel_no_projeto(p) is not null
$$;

create function public.pode_editar_projeto(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce(public.papel_no_projeto(p) in ('dono', 'editor'), false)
$$;

create function public.pode_gerir_projeto(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or coalesce(public.papel_no_projeto(p) = 'dono', false)
$$;

create function public.compartilha_projeto(outro uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projeto_membros a join projeto_membros b on a.projeto_id = b.projeto_id
    join perfis u on u.id = a.usuario_id
    where a.usuario_id = auth.uid() and b.usuario_id = outro and u.ativo
  )
$$;

create function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and ativo)
$$;

-- ───────────── Gatilhos ─────────────

-- Nova conta: cria o perfil. A primeira conta vira administradora e dona de todos os projetos;
-- as seguintes recebem o acesso dos convites feitos para o mesmo e-mail.
create function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(new.email);
  v_nome  text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(lower(new.email), '@', 1));
  v_primeiro boolean := not exists (select 1 from perfis);
  v_papel text;
  c record;
begin
  v_papel := case
    when v_primeiro then 'admin'
    when exists (select 1 from convites where email = v_email and usado_em is null and papel_global = 'admin') then 'admin'
    else 'usuario' end;
  insert into perfis (id, nome, email, papel) values (new.id, left(v_nome, 80), v_email, v_papel);
  insert into preferencias (usuario_id) values (new.id);
  if v_primeiro then
    insert into projeto_membros (projeto_id, usuario_id, papel) select id, new.id, 'dono' from projetos;
    insert into atividades (usuario_id, acao, detalhe) values (new.id, 'conta', 'Primeira conta criada: ' || v_nome || ' entrou como administrador');
  else
    for c in select * from convites where email = v_email and usado_em is null loop
      if c.projeto_id is not null then
        insert into projeto_membros (projeto_id, usuario_id, papel) values (c.projeto_id, new.id, c.papel_projeto)
        on conflict (projeto_id, usuario_id) do update set papel = excluded.papel;
      end if;
      update convites set usado_em = now() where id = c.id;
    end loop;
    insert into atividades (usuario_id, acao, detalhe) values (new.id, 'conta', 'Conta criada: ' || v_nome);
  end if;
  return new;
end $$;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

-- Convite para quem já tem conta: o acesso é aplicado na hora (as regras do convite já conferiram quem convidou).
create function public.aplicar_convite_existente() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from perfis where email = new.email;
  if v_id is null then return null; end if;
  if new.papel_global = 'admin' then
    update perfis set papel = 'admin' where id = v_id and papel <> 'admin';
  end if;
  if new.projeto_id is not null then
    insert into projeto_membros (projeto_id, usuario_id, papel) values (new.projeto_id, v_id, new.papel_projeto)
    on conflict (projeto_id, usuario_id) do update set papel = excluded.papel where projeto_membros.papel <> excluded.papel;
  end if;
  update convites set usado_em = now() where id = new.id;
  return null;
end $$;

create trigger aplicar_convite_existente after insert on public.convites
  for each row execute function public.aplicar_convite_existente();

-- Perfil: só o administrador muda papel, situação e e-mail; e sempre fica pelo menos um administrador ativo.
create function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_admin() then
    new.papel := old.papel;
    new.ativo := old.ativo;
  end if;
  new.email := old.email;
  new.id := old.id;
  if old.papel = 'admin' and old.ativo and (new.papel <> 'admin' or not new.ativo)
     and not exists (select 1 from perfis where papel = 'admin' and ativo and id <> old.id) then
    raise exception 'É preciso manter pelo menos um administrador ativo.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger proteger_perfil before update on public.perfis
  for each row execute function public.proteger_perfil();

create function public.carimbar_atualizacao() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

create trigger carimbar before update on public.contatos_whatsapp for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.fontes for each row execute function public.carimbar_atualizacao();
create trigger carimbar before update on public.preferencias for each row execute function public.carimbar_atualizacao();

-- Registro de atividades (item 21): cada mudança importante vira uma linha, com quem fez.
create function public.registrar_atividade() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_proj uuid;
  v_acao text;
  v_det  text;
  v_nome text;
  papeis constant jsonb := '{"dono":"dono","editor":"editor","leitor":"leitor","admin":"administrador","usuario":"usuário"}';
begin
  -- só anota o que alguém fez pelo app; cargas de dados e manutenção direta no banco ficam de fora
  if auth.uid() is null then return null; end if;
  case tg_table_name
    when 'contatos_whatsapp' then
      v_acao := 'contato';
      if tg_op = 'INSERT' then
        v_proj := new.projeto_id; v_det := 'Contato do WhatsApp incluído: ' || new.nome;
      elsif tg_op = 'DELETE' then
        v_proj := old.projeto_id; v_det := 'Contato do WhatsApp excluído: ' || old.nome;
      else
        v_proj := new.projeto_id;
        v_det := case
          when old.ativo and not new.ativo then 'Contato do WhatsApp desativado: ' || new.nome
          when not old.ativo and new.ativo then 'Contato do WhatsApp reativado: ' || new.nome
          when old.consentimento_em is null and new.consentimento_em is not null then 'Consentimento registrado: ' || new.nome
          else 'Contato do WhatsApp alterado: ' || new.nome end;
      end if;
    when 'projeto_membros' then
      v_acao := 'permissao';
      v_proj := coalesce(new.projeto_id, old.projeto_id);
      select nome into v_nome from perfis where id = coalesce(new.usuario_id, old.usuario_id);
      if tg_op = 'DELETE' then
        v_det := 'Acesso ao projeto removido: ' || coalesce(v_nome, 'usuário');
      elsif tg_op = 'UPDATE' and old.papel = new.papel then
        return null;
      else
        v_det := 'Acesso ao projeto: ' || coalesce(v_nome, 'usuário') || ' como ' || (papeis ->> new.papel);
      end if;
    when 'perfis' then
      v_acao := 'usuario';
      if old.papel = new.papel and old.ativo = new.ativo then return null; end if;
      v_det := case
        when old.ativo <> new.ativo then (case when new.ativo then 'Usuário reativado: ' else 'Usuário desativado: ' end) || new.nome
        else 'Perfil de ' || new.nome || ': ' || (papeis ->> new.papel) end;
    when 'fontes' then
      v_acao := 'fonte';
      if tg_op = 'INSERT' then v_det := 'Fonte incluída: ' || new.nome;
      elsif tg_op = 'DELETE' then v_det := 'Fonte excluída: ' || old.nome;
      elsif old.habilitada <> new.habilitada then v_det := (case when new.habilitada then 'Fonte habilitada: ' else 'Fonte desabilitada: ' end) || new.nome;
      elsif old.situacao <> new.situacao or old.observacao <> new.observacao or old.nome <> new.nome then v_det := 'Fonte alterada: ' || new.nome;
      else return null;
      end if;
    when 'convites' then
      if tg_op <> 'INSERT' then return null; end if;
      v_acao := 'convite';
      v_proj := new.projeto_id;
      v_det := 'Convite para ' || new.email || coalesce(' como ' || (papeis ->> new.papel_projeto), '');
    else
      return null;
  end case;
  -- projeto sendo excluído: os registros dele saem junto, não há o que anotar
  if v_proj is not null and not exists (select 1 from projetos where id = v_proj) then return null; end if;
  insert into atividades (projeto_id, usuario_id, acao, detalhe)
  values (v_proj, auth.uid(), v_acao, v_det);
  return null;
end $$;

create trigger registrar after insert or update or delete on public.contatos_whatsapp for each row execute function public.registrar_atividade();
create trigger registrar after insert or update or delete on public.projeto_membros for each row execute function public.registrar_atividade();
create trigger registrar after update on public.perfis for each row execute function public.registrar_atividade();
create trigger registrar after insert or update or delete on public.fontes for each row execute function public.registrar_atividade();
create trigger registrar after insert on public.convites for each row execute function public.registrar_atividade();
