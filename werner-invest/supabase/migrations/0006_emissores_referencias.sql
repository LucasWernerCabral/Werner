-- Werner Invest · Migração 0006 · Emissores, ativos e referências externas (v0.5.0, bloco 1)
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (revisão da v0.4.0)
-- Depende de 0001–0005.
--
--  * emissores: pessoa jurídica por CNPJ validado (base do limite mensal de dividendos, D-027).
--  * ativos: código de negociação → emissor. Preenche o CNPJ da pagadora dos proventos quando faltar.
--  * referencias_externas: VÁRIAS referências por registro (B3, corretora, cadastro manual), sem duplicar
--    patrimônio (D-023). Uma referência aponta para um único registro; um registro pode ter várias.
--  * Propriedade validada em todos os vínculos (registro, emissor, carteira).
--  * Reversão de importação (D-025 complementada): preserva registros editados depois, registros com
--    referências de outras origens e registros com dependências; guarda o histórico da reversão.

-- =====================================================================================
-- Emissores e ativos (cadastro do titular)
-- =====================================================================================
create table if not exists public.emissores (
  id            uuid primary key default gen_random_uuid(),
  dono_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cnpj          text not null check (public.cnpj_valido(cnpj)),
  razao_social  text not null check (char_length(razao_social) between 2 and 200),
  nome_curto    text check (char_length(nome_curto) <= 80),
  criado_em     timestamptz not null default now(),
  unique (dono_id, cnpj)
);

create table if not exists public.ativos (
  id          uuid primary key default gen_random_uuid(),
  dono_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ticker      text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_ativo  text not null check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')),
  emissor_id  uuid references public.emissores(id) on delete set null,
  isin        text check (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  nome        text check (char_length(nome) <= 120),
  criado_em   timestamptz not null default now(),
  unique (dono_id, ticker)
);

alter table public.emissores enable row level security;
alter table public.ativos enable row level security;
create policy "emissores_dono" on public.emissores for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));
create policy "ativos_dono" on public.ativos for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));

create or replace function public.ativos_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.ticker := upper(btrim(new.ticker));
  if new.emissor_id is not null and not exists (
       select 1 from public.emissores e where e.id = new.emissor_id and e.dono_id = new.dono_id) then
    raise exception 'Emissor não pertence ao mesmo titular.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists ativos_antes on public.ativos;
create trigger ativos_antes before insert or update on public.ativos
  for each row execute function public.ativos_antes();

-- Proventos: completa o CNPJ da pagadora pelo cadastro do ativo, quando não informado
create or replace function public.proventos_cnpj_do_cadastro()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.cnpj_pagador is null then
    select e.cnpj into new.cnpj_pagador
      from public.carteiras c
      join public.ativos a on a.dono_id = c.dono_id and a.ticker = upper(btrim(new.ticker))
      join public.emissores e on e.id = a.emissor_id
     where c.id = new.carteira_id;
  end if;
  return new;
end $$;
drop trigger if exists proventos_cnpj on public.proventos;
create trigger proventos_cnpj before insert or update of ticker, cnpj_pagador on public.proventos
  for each row execute function public.proventos_cnpj_do_cadastro();

-- =====================================================================================
-- Referências externas múltiplas
-- =====================================================================================
create table if not exists public.referencias_externas (
  id             uuid primary key default gen_random_uuid(),
  carteira_id    uuid not null references public.carteiras(id) on delete cascade,
  entidade       text not null check (entidade in ('operacao', 'provento', 'recebimento', 'evento', 'transferencia')),
  registro_id    uuid not null,
  origem         text not null check (char_length(origem) between 2 and 40),
  identificador  text not null check (char_length(identificador) <= 160),
  oficial        boolean not null,           -- true = código da linha na origem; false = sintético (não prova duplicidade)
  importacao_id  uuid references public.importacoes(id) on delete set null,
  criado_em      timestamptz not null default now(),
  unique (carteira_id, identificador)
);
create index if not exists referencias_registro_idx on public.referencias_externas (entidade, registro_id);

alter table public.referencias_externas enable row level security;
create policy "referencias_ler" on public.referencias_externas for select to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));
create policy "referencias_incluir" on public.referencias_externas for insert to authenticated
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));
create policy "referencias_excluir" on public.referencias_externas for delete to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));

-- O registro apontado tem de existir e pertencer à mesma carteira (tabelas de 0007/0008 entram lá)
create or replace function public.registro_da_carteira(p_entidade text, p_id uuid, p_carteira uuid)
returns boolean language plpgsql stable set search_path = '' as $$
begin
  return case p_entidade
    when 'operacao' then exists (select 1 from public.operacoes where id = p_id and carteira_id = p_carteira)
    when 'provento' then exists (select 1 from public.proventos where id = p_id and carteira_id = p_carteira)
    when 'recebimento' then exists (select 1 from public.recebimentos_proventos r join public.proventos p on p.id = r.provento_id
                                     where r.id = p_id and p.carteira_id = p_carteira)
    else false end;
end $$;

create or replace function public.referencias_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.registro_da_carteira(new.entidade, new.registro_id, new.carteira_id) then
    raise exception 'Referência aponta para registro de outra carteira ou inexistente.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists referencias_antes on public.referencias_externas;
create trigger referencias_antes before insert or update on public.referencias_externas
  for each row execute function public.referencias_antes();

-- Excluir um registro apaga as referências dele
create or replace function public.apagar_referencias()
returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.referencias_externas where entidade = tg_argv[0] and registro_id = old.id;
  return null;
end $$;
drop trigger if exists operacoes_refs on public.operacoes;
create trigger operacoes_refs after delete on public.operacoes for each row execute function public.apagar_referencias('operacao');
drop trigger if exists proventos_refs on public.proventos;
create trigger proventos_refs after delete on public.proventos for each row execute function public.apagar_referencias('provento');
drop trigger if exists recebimentos_refs on public.recebimentos_proventos;
create trigger recebimentos_refs after delete on public.recebimentos_proventos for each row execute function public.apagar_referencias('recebimento');

-- Referências já existentes (identificador_externo das versões anteriores)
insert into public.referencias_externas (carteira_id, entidade, registro_id, origem, identificador, oficial, importacao_id)
select carteira_id, 'operacao', id, split_part(identificador_externo, ':', 1), identificador_externo,
       identificador_externo not like '%:sintetico:%', importacao_id
  from public.operacoes where identificador_externo is not null
on conflict do nothing;
insert into public.referencias_externas (carteira_id, entidade, registro_id, origem, identificador, oficial, importacao_id)
select carteira_id, 'provento', id, split_part(identificador_externo, ':', 1), identificador_externo,
       identificador_externo not like '%:sintetico:%', importacao_id
  from public.proventos where identificador_externo is not null
on conflict do nothing;

-- =====================================================================================
-- Itens de importação: propriedade dos vínculos, assinatura e referências
-- =====================================================================================
-- Assinatura = hash dos dados financeiros do registro no momento da importação (detecta edição posterior)
create or replace function public.assinatura_registro(p_entidade text, p_id uuid)
returns text language sql stable set search_path = '' as $$
  select md5(case p_entidade
    when 'operacao' then (select concat_ws('|', ticker, instituicao, tipo_operacao, data, quantidade, preco_unitario,
                                taxa_b3, corretagem, outras_taxas) from public.operacoes where id = p_id)
    when 'provento' then (select concat_ws('|', ticker, instituicao, tipo_provento, data_com, data_pagamento_prevista,
                                quantidade_base, valor_unitario, valor_bruto, cnpj_pagador) from public.proventos where id = p_id)
    when 'recebimento' then (select concat_ws('|', provento_id, data_recebimento, valor_bruto, valor_irrf, outras_deducoes)
                                from public.recebimentos_proventos where id = p_id)
  end)
$$;

alter table public.importacoes_itens
  add column if not exists assinatura text,
  add column if not exists identificador_oficial boolean;

create or replace function public.importacoes_itens_antes()
returns trigger language plpgsql set search_path = '' as $$
declare v_carteira uuid;
begin
  select carteira_id into v_carteira from public.importacoes where id = new.importacao_id;
  if new.operacao_id is not null and not public.registro_da_carteira('operacao', new.operacao_id, v_carteira)
     or new.provento_id is not null and not public.registro_da_carteira('provento', new.provento_id, v_carteira)
     or new.recebimento_id is not null and not public.registro_da_carteira('recebimento', new.recebimento_id, v_carteira) then
    raise exception 'Linha %: o registro vinculado não pertence a esta carteira.', new.linha using errcode = 'P0001';
  end if;
  new.identificador_oficial := new.identificador_externo is not null and new.identificador_externo not like '%:sintetico:%';
  new.assinatura := coalesce(public.assinatura_registro('recebimento', new.recebimento_id),
                             public.assinatura_registro('operacao', new.operacao_id),
                             public.assinatura_registro('provento', new.provento_id));
  return new;
end $$;
drop trigger if exists importacoes_itens_antes on public.importacoes_itens;
create trigger importacoes_itens_antes before insert on public.importacoes_itens
  for each row execute function public.importacoes_itens_antes();

create or replace function public.importacoes_itens_depois()
returns trigger language plpgsql set search_path = '' as $$
declare imp public.importacoes%rowtype;
begin
  if new.acao not in ('importado', 'conciliado') or new.identificador_externo is null then return null; end if;
  select * into imp from public.importacoes where id = new.importacao_id;
  insert into public.referencias_externas (carteira_id, entidade, registro_id, origem, identificador, oficial, importacao_id)
  select imp.carteira_id, x.entidade, x.id, imp.origem, new.identificador_externo, new.identificador_oficial, imp.id
    from (values ('recebimento', new.recebimento_id), ('operacao', new.operacao_id),
                 ('provento', case when new.recebimento_id is null then new.provento_id end)) x(entidade, id)
   where x.id is not null
  on conflict (carteira_id, identificador) do nothing;
  return null;
end $$;
drop trigger if exists importacoes_itens_depois on public.importacoes_itens;
create trigger importacoes_itens_depois after insert on public.importacoes_itens
  for each row execute function public.importacoes_itens_depois();

-- =====================================================================================
-- Histórico de reversões e reversão que preserva dependências (D-025 complementada)
-- =====================================================================================
create table if not exists public.reversoes_importacao (
  id             uuid primary key default gen_random_uuid(),
  importacao_id  uuid not null references public.importacoes(id) on delete cascade,
  revertido_por  uuid default auth.uid(),
  revertido_em   timestamptz not null default now(),
  removidos      jsonb not null default '{}'::jsonb,
  preservados    jsonb not null default '[]'::jsonb  -- [{entidade, id, motivo}]
);
alter table public.reversoes_importacao enable row level security;
create policy "reversoes_ler" on public.reversoes_importacao for select to authenticated
  using (exists (select 1 from public.importacoes i join public.carteiras c on c.id = i.carteira_id
                 where i.id = importacao_id and c.dono_id = (select auth.uid())));
create policy "reversoes_incluir" on public.reversoes_importacao for insert to authenticated
  with check (exists (select 1 from public.importacoes i join public.carteiras c on c.id = i.carteira_id
                      where i.id = importacao_id and c.dono_id = (select auth.uid())));

drop function if exists public.reverter_importacao(uuid);
create or replace function public.reverter_importacao(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  imp public.importacoes%rowtype;
  v_pres jsonb := '[]'::jsonb;
  n_ops int; n_provs int; n_recs int; n_refs int;
begin
  select * into imp from public.importacoes where id = p_id;
  if not found then raise exception 'Importação não encontrada.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('importacao|' || imp.carteira_id::text));
  select * into imp from public.importacoes where id = p_id for update;
  if imp.status <> 'confirmada' then raise exception 'Esta importação já foi revertida.' using errcode = 'P0001'; end if;

  -- Registros criados por esta importação que devem ser PRESERVADOS, com o motivo
  create temp table if not exists _preservar (entidade text, id uuid, motivo text) on commit drop;
  delete from _preservar;
  -- editados depois da importação (assinatura mudou)
  insert into _preservar
  select 'operacao', o.id, 'editado depois da importação' from public.operacoes o
    join public.importacoes_itens i on i.importacao_id = p_id and i.operacao_id = o.id and i.acao = 'importado'
   where o.importacao_id = p_id and i.assinatura is distinct from public.assinatura_registro('operacao', o.id);
  insert into _preservar
  select 'provento', p.id, 'editado depois da importação' from public.proventos p
    join public.importacoes_itens i on i.importacao_id = p_id and i.provento_id = p.id and i.acao = 'importado' and i.recebimento_id is null
   where p.importacao_id = p_id and i.assinatura is distinct from public.assinatura_registro('provento', p.id);
  -- confirmados por outra origem (referência de outra importação ou manual)
  insert into _preservar
  select r.entidade, r.registro_id, 'tem referência de outra origem (' || r.identificador || ')'
    from public.referencias_externas r
   where r.carteira_id = imp.carteira_id and r.importacao_id is distinct from p_id
     and ((r.entidade = 'operacao' and r.registro_id in (select id from public.operacoes where importacao_id = p_id))
       or (r.entidade = 'provento' and r.registro_id in (select id from public.proventos where importacao_id = p_id))
       or (r.entidade = 'recebimento' and r.registro_id in (select id from public.recebimentos_proventos where importacao_id = p_id)));
  -- proventos com créditos lançados fora desta importação
  insert into _preservar
  select 'provento', p.id, 'tem créditos lançados depois' from public.proventos p
   where p.importacao_id = p_id
     and exists (select 1 from public.recebimentos_proventos r where r.provento_id = p.id and r.importacao_id is distinct from p_id);
  -- créditos desta importação em proventos preservados seguem com eles
  insert into _preservar
  select 'recebimento', r.id, 'crédito de provento preservado' from public.recebimentos_proventos r
   where r.importacao_id = p_id and r.provento_id in (select id from _preservar where entidade = 'provento');

  -- Preservados deixam de pertencer à importação (continuam com origem "importação" e com a referência)
  update public.operacoes set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'operacao');
  update public.proventos set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'provento');
  update public.recebimentos_proventos set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'recebimento');

  -- Remove o resto (DELETE único por tabela: a validação de posição vê o estado final)
  delete from public.recebimentos_proventos where importacao_id = p_id;
  get diagnostics n_recs = row_count;
  delete from public.proventos where importacao_id = p_id;
  get diagnostics n_provs = row_count;
  delete from public.operacoes where importacao_id = p_id;
  get diagnostics n_ops = row_count;

  -- Referências criadas por esta importação em registros que não foram preservados (conciliações em manuais)
  delete from public.referencias_externas r where r.importacao_id = p_id
     and not exists (select 1 from _preservar x where x.entidade = r.entidade and x.id = r.registro_id);
  get diagnostics n_refs = row_count;

  -- Marcas antigas de conciliação (identificador_externo em registros manuais)
  update public.operacoes o set identificador_externo = null
    from public.importacoes_itens i
   where i.importacao_id = p_id and i.acao = 'conciliado' and i.operacao_id = o.id
     and o.identificador_externo = i.identificador_externo and o.importacao_id is null
     and o.id not in (select id from _preservar where entidade = 'operacao');
  update public.proventos p set identificador_externo = null
    from public.importacoes_itens i
   where i.importacao_id = p_id and i.acao = 'conciliado' and i.provento_id = p.id
     and p.identificador_externo = i.identificador_externo and p.importacao_id is null
     and p.id not in (select id from _preservar where entidade = 'provento');

  select coalesce(jsonb_agg(distinct jsonb_build_object('entidade', entidade, 'id', id, 'motivo', motivo)), '[]'::jsonb)
    into v_pres from _preservar;
  insert into public.reversoes_importacao (importacao_id, removidos, preservados)
  values (p_id, jsonb_build_object('operacoes', n_ops, 'proventos', n_provs, 'recebimentos', n_recs, 'referencias', n_refs), v_pres);
  update public.importacoes set status = 'revertida', revertido_em = now() where id = p_id;
  return jsonb_build_object('removidos', jsonb_build_object('operacoes', n_ops, 'proventos', n_provs, 'recebimentos', n_recs), 'preservados', v_pres);
end $$;
