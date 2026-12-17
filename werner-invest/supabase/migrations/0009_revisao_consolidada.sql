-- Werner Invest · Migração 0009 · Revisão consolidada do ChatGPT (v0.8.0)
-- Implementação: Claude · Revisão conceitual: ChatGPT (17/12/2026) · Depende de 0001–0008.
--
--  * Apuração (A.1–A.6): classe dos ETFs (renda variável × renda fixa), saldo fiscal inicial por titular,
--    controle mensal de IRRF efetivamente retido e de DARF pago. Nada disso é calculado no banco: a apuração
--    continua derivada do histórico (D-015); aqui ficam só os dados que o usuário informa.
--  * Eventos (D-031/D-032 revisadas): data de efetivação e natureza fiscal das frações (nunca presumida).
--  * Custódia (D-033 revisada): transferência em trânsito e data de conclusão.
--  * Reversão: prévia com token do estado da carteira; a reversão confere o token na mesma transação
--    e registra a primeira competência afetada para sinalizar relatórios já emitidos.

-- =====================================================================================
-- Cadastro: classe do ETF
-- =====================================================================================
alter table public.ativos add column if not exists classe_etf text
  check (classe_etf in ('renda_variavel', 'renda_fixa'));
alter table public.ativos drop constraint if exists ativos_classe_so_etf;
alter table public.ativos add constraint ativos_classe_so_etf check (classe_etf is null or tipo_ativo = 'etf');

-- =====================================================================================
-- Saldo fiscal inicial (um por titular) e controle mensal
-- =====================================================================================
create table if not exists public.saldos_fiscais_iniciais (
  dono_id              uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  competencia_inicial  text not null check (competencia_inicial ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  prejuizo_comum       numeric(18,2) not null default 0 check (prejuizo_comum >= 0),
  prejuizo_fii         numeric(18,2) not null default 0 check (prejuizo_fii >= 0),
  darf_acumulado       numeric(18,2) not null default 0 check (darf_acumulado >= 0 and darf_acumulado < 10),
  irrf_a_compensar     numeric(18,2) not null default 0 check (irrf_a_compensar >= 0),
  observacoes          text check (char_length(observacoes) <= 500),
  atualizado_em        timestamptz not null default now()
);

create table if not exists public.apuracoes_controle (
  id               uuid primary key default gen_random_uuid(),
  dono_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes              text not null check (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  irrf_retido      numeric(18,2) check (irrf_retido >= 0),
  darf_pago_valor  numeric(18,2) check (darf_pago_valor >= 0),
  darf_pago_data   date,
  observacoes      text check (char_length(observacoes) <= 500),
  atualizado_em    timestamptz not null default now(),
  unique (dono_id, mes),
  constraint darf_pago_completo check ((darf_pago_valor is null) = (darf_pago_data is null))
);

alter table public.saldos_fiscais_iniciais enable row level security;
alter table public.apuracoes_controle enable row level security;
create policy "saldos_dono" on public.saldos_fiscais_iniciais for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));
create policy "controle_dono" on public.apuracoes_controle for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));

create or replace function public.tocar_atualizado_em()
returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists saldos_tocar on public.saldos_fiscais_iniciais;
create trigger saldos_tocar before update on public.saldos_fiscais_iniciais for each row execute function public.tocar_atualizado_em();
drop trigger if exists controle_tocar on public.apuracoes_controle;
create trigger controle_tocar before update on public.apuracoes_controle for each row execute function public.tocar_atualizado_em();

-- =====================================================================================
-- Eventos: efetivação e natureza fiscal das frações
-- =====================================================================================
alter table public.eventos_corporativos add column if not exists data_efetivacao date;
alter table public.eventos_corporativos add column if not exists natureza_fiscal_fracoes text not null default 'a_confirmar'
  check (natureza_fiscal_fracoes in ('a_confirmar', 'tributavel_comum', 'isenta_acoes'));
alter table public.eventos_corporativos drop constraint if exists evento_efetivacao;
alter table public.eventos_corporativos add constraint evento_efetivacao check (data_efetivacao is null or data_efetivacao >= data_com);
alter table public.eventos_corporativos drop constraint if exists evento_credito_fracoes;
alter table public.eventos_corporativos add constraint evento_credito_fracoes check (data_credito_fracoes is null or data_credito_fracoes >= data_com);

-- =====================================================================================
-- Transferências em trânsito (a posição consolidada não muda; o banco valida só o consolidado, D-033)
-- =====================================================================================
alter table public.transferencias_custodia add column if not exists status text not null default 'concluida'
  check (status in ('concluida', 'em_transito'));
alter table public.transferencias_custodia add column if not exists data_conclusao date;
alter table public.transferencias_custodia drop constraint if exists transferencia_conclusao;
alter table public.transferencias_custodia add constraint transferencia_conclusao check (
  (status = 'em_transito' and data_conclusao is null) or (status = 'concluida' and (data_conclusao is null or data_conclusao >= data)));

-- =====================================================================================
-- Reversão com prévia e revalidação
-- =====================================================================================
alter table public.reversoes_importacao add column if not exists primeira_competencia text;

/** Token do estado da carteira: muda com qualquer inserção, edição ou exclusão de registro. */
create or replace function public.estado_carteira(p_carteira uuid)
returns text language sql stable set search_path = '' as $$
  select md5(concat_ws('#',
    (select string_agg(o::text, '|' order by o.id) from public.operacoes o where o.carteira_id = p_carteira),
    (select string_agg(p::text, '|' order by p.id) from public.proventos p where p.carteira_id = p_carteira),
    (select string_agg(r::text, '|' order by r.id) from public.recebimentos_proventos r
       join public.proventos p on p.id = r.provento_id where p.carteira_id = p_carteira),
    (select string_agg(e::text, '|' order by e.id) from public.eventos_corporativos e where e.carteira_id = p_carteira),
    (select string_agg(t::text, '|' order by t.id) from public.transferencias_custodia t where t.carteira_id = p_carteira),
    (select string_agg(x::text, '|' order by x.id) from public.referencias_externas x where x.carteira_id = p_carteira)))
$$;

/** Preenche _preservar com os registros desta importação que a reversão mantém (regras da 0006). */
create or replace function public.reversao_classificar(p_id uuid, p_carteira uuid)
returns void language plpgsql set search_path = '' as $$
begin
  create temp table if not exists _preservar (entidade text, id uuid, motivo text) on commit drop;
  delete from _preservar;
  insert into _preservar
  select 'operacao', o.id, 'editado depois da importação' from public.operacoes o
    join public.importacoes_itens i on i.importacao_id = p_id and i.operacao_id = o.id and i.acao = 'importado'
   where o.importacao_id = p_id and i.assinatura is distinct from public.assinatura_registro('operacao', o.id);
  insert into _preservar
  select 'provento', p.id, 'editado depois da importação' from public.proventos p
    join public.importacoes_itens i on i.importacao_id = p_id and i.provento_id = p.id and i.acao = 'importado' and i.recebimento_id is null
   where p.importacao_id = p_id and i.assinatura is distinct from public.assinatura_registro('provento', p.id);
  insert into _preservar
  select r.entidade, r.registro_id, 'tem referência de outra origem (' || r.identificador || ')'
    from public.referencias_externas r
   where r.carteira_id = p_carteira and r.importacao_id is distinct from p_id
     and ((r.entidade = 'operacao' and r.registro_id in (select id from public.operacoes where importacao_id = p_id))
       or (r.entidade = 'provento' and r.registro_id in (select id from public.proventos where importacao_id = p_id))
       or (r.entidade = 'recebimento' and r.registro_id in (select id from public.recebimentos_proventos where importacao_id = p_id)));
  insert into _preservar
  select 'provento', p.id, 'tem créditos lançados depois' from public.proventos p
   where p.importacao_id = p_id
     and exists (select 1 from public.recebimentos_proventos r where r.provento_id = p.id and r.importacao_id is distinct from p_id);
  insert into _preservar
  select 'recebimento', r.id, 'crédito de provento preservado' from public.recebimentos_proventos r
   where r.importacao_id = p_id and r.provento_id in (select id from _preservar where entidade = 'provento');
end $$;

/** Prévia: o que sai, o que fica (com motivo) e o token do estado atual. Não altera nada. */
create or replace function public.previa_reversao(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare imp public.importacoes%rowtype; v jsonb;
begin
  select * into imp from public.importacoes where id = p_id;
  if not found then raise exception 'Importação não encontrada.' using errcode = 'P0001'; end if;
  if imp.status <> 'confirmada' then raise exception 'Esta importação já foi revertida.' using errcode = 'P0001'; end if;
  perform public.reversao_classificar(p_id, imp.carteira_id);
  select jsonb_build_object(
    'token', public.estado_carteira(imp.carteira_id),
    'remover', jsonb_build_object(
      'operacoes', coalesce((select jsonb_agg(o.id) from public.operacoes o where o.importacao_id = p_id
                     and o.id not in (select id from _preservar where entidade = 'operacao')), '[]'::jsonb),
      'proventos', coalesce((select jsonb_agg(p.id) from public.proventos p where p.importacao_id = p_id
                     and p.id not in (select id from _preservar where entidade = 'provento')), '[]'::jsonb),
      'recebimentos', coalesce((select jsonb_agg(r.id) from public.recebimentos_proventos r where r.importacao_id = p_id
                     and r.id not in (select id from _preservar where entidade = 'recebimento')), '[]'::jsonb)),
    'preservados', coalesce((select jsonb_agg(distinct jsonb_build_object('entidade', entidade, 'id', id, 'motivo', motivo)) from _preservar), '[]'::jsonb))
  into v;
  drop table if exists _preservar;
  return v;
end $$;

drop function if exists public.reverter_importacao(uuid);
create or replace function public.reverter_importacao(p_id uuid, p_token text default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  imp public.importacoes%rowtype;
  v_pres jsonb := '[]'::jsonb;
  v_prim text;
  n_ops int; n_provs int; n_recs int; n_refs int;
begin
  select * into imp from public.importacoes where id = p_id;
  if not found then raise exception 'Importação não encontrada.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('importacao|' || imp.carteira_id::text));
  select * into imp from public.importacoes where id = p_id for update;
  if imp.status <> 'confirmada' then raise exception 'Esta importação já foi revertida.' using errcode = 'P0001'; end if;
  -- Revalidação: a carteira não pode ter mudado desde a prévia mostrada ao usuário
  if p_token is not null and p_token is distinct from public.estado_carteira(imp.carteira_id) then
    raise exception 'A carteira mudou desde a prévia. Gere a prévia de novo antes de reverter.' using errcode = 'P0001';
  end if;

  perform public.reversao_classificar(p_id, imp.carteira_id);

  -- Primeira competência afetada (data mais antiga entre os registros removidos)
  select to_char(min(d), 'YYYY-MM') into v_prim from (
    select o.data as d from public.operacoes o where o.importacao_id = p_id and o.id not in (select id from _preservar where entidade = 'operacao')
    union all select p.data_com from public.proventos p where p.importacao_id = p_id and p.id not in (select id from _preservar where entidade = 'provento')
    union all select r.data_recebimento from public.recebimentos_proventos r where r.importacao_id = p_id and r.id not in (select id from _preservar where entidade = 'recebimento')
  ) x;

  update public.operacoes set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'operacao');
  update public.proventos set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'provento');
  update public.recebimentos_proventos set importacao_id = null where importacao_id = p_id and id in (select id from _preservar where entidade = 'recebimento');

  delete from public.recebimentos_proventos where importacao_id = p_id;
  get diagnostics n_recs = row_count;
  delete from public.proventos where importacao_id = p_id;
  get diagnostics n_provs = row_count;
  delete from public.operacoes where importacao_id = p_id;
  get diagnostics n_ops = row_count;

  delete from public.referencias_externas r where r.importacao_id = p_id
     and not exists (select 1 from _preservar x where x.entidade = r.entidade and x.id = r.registro_id);
  get diagnostics n_refs = row_count;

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
  insert into public.reversoes_importacao (importacao_id, removidos, preservados, primeira_competencia)
  values (p_id, jsonb_build_object('operacoes', n_ops, 'proventos', n_provs, 'recebimentos', n_recs, 'referencias', n_refs), v_pres, v_prim);
  update public.importacoes set status = 'revertida', revertido_em = now() where id = p_id;
  return jsonb_build_object('removidos', jsonb_build_object('operacoes', n_ops, 'proventos', n_provs, 'recebimentos', n_recs),
    'preservados', v_pres, 'primeira_competencia', v_prim);
end $$;

-- Relatórios: reversões do titular com a competência afetada
create or replace view public.reversoes_do_titular with (security_invoker = true) as
  select r.id, r.importacao_id, i.carteira_id, r.revertido_em, r.primeira_competencia, r.removidos
    from public.reversoes_importacao r join public.importacoes i on i.id = r.importacao_id;
