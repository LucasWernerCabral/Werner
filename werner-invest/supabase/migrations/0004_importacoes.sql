-- Werner Invest · Migração 0004 · Central de importações + ajustes da revisão da v0.3.0
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (16/12/2026)
-- Depende de 0001, 0002 e 0003.
--
-- Parte A — ajustes aprovados na revisão da v0.3.0
--   D-017: IRRF efetivo consolidado a partir dos créditos; trava do provento antes do crédito.
--   D-018: regras de IR com condições, fonte oficial, data de validação e autorização de aplicação automática.
--   BDR:   imposto estrangeiro, taxas da depositária e câmbio registrados à parte.
-- Parte B — importações
--   importacoes / importacoes_itens com RLS; colunas de rastreio nas tabelas financeiras;
--   confirmação transacional (confirmar_importacao) e reversão (reverter_importacao).
--   O arquivo é lido no navegador; só dados normalizados chegam ao banco. Nenhum arquivo é guardado.

-- =====================================================================================
-- PARTE A
-- =====================================================================================

-- D-018: metadados das regras tributárias
alter table public.aliquotas_ir_proventos
  add column if not exists condicoes text,
  add column if not exists fonte_oficial text,
  add column if not exists aplicacao_automatica boolean not null default false;
alter table public.aliquotas_ir_proventos rename column verificado_em to validado_em;

update public.aliquotas_ir_proventos set
  aplicacao_automatica = true,
  condicoes = 'Retenção na fonte sobre o valor bruto creditado ou pago.',
  fonte_oficial = 'https://www.planalto.gov.br/ccivil_03/leis/l9249.htm'
where tipo_provento = 'jcp' and vigencia_fim = date '2025-12-31';

update public.aliquotas_ir_proventos set
  aplicacao_automatica = true,
  condicoes = 'Retenção na fonte sobre o valor bruto, na data do pagamento ou crédito (Lei 9.249/1995, art. 9º, §2º, redação da LC 224/2025, art. 8º; efeitos desde 01/01/2026, art. 14, III).',
  fonte_oficial = 'https://legis.senado.leg.br/norma/41886467/publicacao/41889674'
where tipo_provento = 'jcp' and vigencia_inicio = date '2026-01-01';

update public.aliquotas_ir_proventos set
  aplicacao_automatica = true,
  condicoes = 'Incide só sobre o que exceder R$ 50 mil no mês, pagos pela mesma pessoa jurídica à mesma pessoa física, somando todas as instituições e carteiras do titular.',
  fonte_oficial = 'https://www.planalto.gov.br/CCivil_03/_Ato2023-2026/2025/Lei/L15270.htm'
where tipo_provento = 'dividendo' and vigencia_inicio = date '2026-01-01';

-- FII: regras condicionais, NÃO aplicadas automaticamente (aparecem como "Tributação a confirmar")
insert into public.aliquotas_ir_proventos
  (tipo_provento, tipo_ativo, vigencia_inicio, vigencia_fim, aliquota, limite_mensal_por_fonte, fundamento, validado_em,
   condicoes, fonte_oficial, aplicacao_automatica)
select * from (values
  ('rendimento_fii', 'fii', date '2023-12-12', null::date, 0.0000, null::numeric,
   'Lei 11.033/2004, art. 3º, III e §1º (redação da Lei 14.754/2023)', date '2026-12-16',
   'Isenção para pessoa física somente se: o fundo tiver no mínimo 100 cotistas; as cotas forem negociadas exclusivamente em bolsa ou balcão organizado; e o cotista, somado a pessoas ligadas, não tiver 30% ou mais das cotas nem direito a mais de 30% dos rendimentos. Conferir o informe do fundo.',
   'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/Lei/L14754.htm', false),
  ('rendimento_fii', 'fii', date '1993-07-01', null::date, 20.0000, null::numeric,
   'Lei 8.668/1993, art. 17 (a confirmar)', null::date,
   'Retenção de 20% quando o rendimento não cumprir as condições de isenção. Vigência e redação atual ainda não validadas nas fontes oficiais.',
   'https://www.planalto.gov.br/ccivil_03/leis/l8668.htm', false)
) v
where not exists (select 1 from public.aliquotas_ir_proventos where tipo_provento = 'rendimento_fii');

-- BDR: valores do exterior registrados à parte
alter table public.proventos
  add column if not exists imposto_exterior  numeric(18,2) not null default 0 check (imposto_exterior >= 0),
  add column if not exists taxas_depositaria numeric(18,2) not null default 0 check (taxas_depositaria >= 0),
  add column if not exists moeda_original    text check (moeda_original ~ '^[A-Z]{3}$'),
  add column if not exists valor_bruto_moeda numeric(18,6) check (valor_bruto_moeda >= 0),
  add column if not exists taxa_cambio       numeric(18,8) check (taxa_cambio > 0);

alter table public.proventos drop constraint if exists proventos_liquido_nao_negativo;
alter table public.proventos drop column if exists valor_liquido;
alter table public.proventos add column valor_liquido numeric(18,2)
  generated always as (valor_bruto - valor_irrf - outras_deducoes - imposto_exterior - taxas_depositaria) stored;
alter table public.proventos add constraint proventos_liquido_nao_negativo
  check (valor_irrf + outras_deducoes + imposto_exterior + taxas_depositaria <= valor_bruto);

-- =====================================================================================
-- PARTE B — tabelas de importação
-- =====================================================================================
create table if not exists public.importacoes (
  id               uuid primary key default gen_random_uuid(),
  carteira_id      uuid not null references public.carteiras(id) on delete cascade,
  instituicao      text check (char_length(instituicao) <= 60),
  origem           text not null check (origem in ('modelo_operacoes', 'modelo_proventos', 'b3_negociacao')),
  nome_arquivo     text not null check (char_length(nome_arquivo) <= 200),
  hash_sha256      text not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  versao_parser    text not null check (char_length(versao_parser) <= 40),
  status           text not null default 'confirmada' check (status in ('confirmada', 'revertida')),
  periodo_inicio   date,
  periodo_fim      date,
  total_linhas     int not null default 0,
  total_importadas int not null default 0,
  total_conciliadas int not null default 0,
  total_ignoradas  int not null default 0,
  total_pendentes  int not null default 0,
  total_erros      int not null default 0,
  criado_em        timestamptz not null default now(),
  revertido_em     timestamptz,
  check (periodo_fim is null or periodo_inicio is null or periodo_fim >= periodo_inicio)
);
-- 1º nível de duplicidade: o mesmo arquivo não é confirmado duas vezes na carteira
create unique index if not exists importacoes_hash_unico on public.importacoes (carteira_id, hash_sha256)
  where status = 'confirmada';

-- Rastreio nas tabelas financeiras
alter table public.operacoes
  add column if not exists origem text not null default 'manual' check (origem in ('manual', 'importacao')),
  add column if not exists importacao_id uuid references public.importacoes(id),
  add column if not exists identificador_externo text check (char_length(identificador_externo) <= 160),
  add column if not exists fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$');
create unique index if not exists operacoes_identificador_externo on public.operacoes (carteira_id, identificador_externo)
  where identificador_externo is not null;
create index if not exists operacoes_fingerprint_idx on public.operacoes (carteira_id, fingerprint);
create index if not exists operacoes_importacao_idx on public.operacoes (importacao_id);

alter table public.proventos
  add column if not exists importacao_id uuid references public.importacoes(id),
  add column if not exists fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$');
alter table public.proventos drop constraint if exists proventos_identificador_externo_check;
alter table public.proventos add constraint proventos_identificador_externo_check check (char_length(identificador_externo) <= 160);
create index if not exists proventos_importacao_idx on public.proventos (importacao_id);

alter table public.recebimentos_proventos
  add column if not exists importacao_id uuid references public.importacoes(id),
  add column if not exists identificador_externo text check (char_length(identificador_externo) <= 160),
  add column if not exists fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$');
create unique index if not exists recebimentos_identificador_externo on public.recebimentos_proventos (provento_id, identificador_externo)
  where identificador_externo is not null;
create index if not exists recebimentos_importacao_idx on public.recebimentos_proventos (importacao_id);

create table if not exists public.importacoes_itens (
  id                    uuid primary key default gen_random_uuid(),
  importacao_id         uuid not null references public.importacoes(id) on delete cascade,
  linha                 int not null check (linha > 0),
  tipo_registro         text not null check (tipo_registro in ('operacao', 'provento_anuncio', 'provento_credito',
                          'evento_corporativo', 'transferencia', 'desconhecido')),
  dados_normalizados    jsonb not null default '{}'::jsonb,
  identificador_externo text check (char_length(identificador_externo) <= 160),
  fingerprint           text check (fingerprint ~ '^[0-9a-f]{64}$'),
  status                text not null check (status in ('novo', 'duplicado', 'possivel_duplicidade', 'conferencia', 'pendente', 'erro')),
  acao                  text not null check (acao in ('importado', 'ignorado', 'conciliado', 'mantido_pendente')),
  mensagens             text[] not null default '{}',
  operacao_id           uuid references public.operacoes(id) on delete set null,
  provento_id           uuid references public.proventos(id) on delete set null,
  recebimento_id        uuid references public.recebimentos_proventos(id) on delete set null,
  criado_em             timestamptz not null default now()
);
create index if not exists importacoes_itens_imp_idx on public.importacoes_itens (importacao_id, linha);

alter table public.importacoes enable row level security;
alter table public.importacoes_itens enable row level security;
create policy "importacao_ler" on public.importacoes for select to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));
create policy "importacao_inserir" on public.importacoes for insert to authenticated
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));
create policy "importacao_atualizar" on public.importacoes for update to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));
-- Sem DELETE: o histórico de importações é preservado (reversão só muda o status).
create policy "item_ler" on public.importacoes_itens for select to authenticated
  using (exists (select 1 from public.importacoes i join public.carteiras c on c.id = i.carteira_id
                 where i.id = importacao_id and c.dono_id = (select auth.uid())));
create policy "item_inserir" on public.importacoes_itens for insert to authenticated
  with check (exists (select 1 from public.importacoes i join public.carteiras c on c.id = i.carteira_id
                 where i.id = importacao_id and c.dono_id = (select auth.uid())));

-- =====================================================================================
-- Gatilhos de proventos revisados (D-017)
-- =====================================================================================
-- O crédito gerado ao marcar como recebido herda a importação do provento.
create or replace function public.proventos_depois()
returns trigger language plpgsql set search_path = '' as $$
declare
  rb numeric; ri numeric; rd numeric;
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if new.status = 'recebido' then
    select coalesce(sum(valor_bruto), 0), coalesce(sum(valor_irrf), 0), coalesce(sum(outras_deducoes), 0)
      into rb, ri, rd from public.recebimentos_proventos where provento_id = new.id;
    if rb < new.valor_bruto then
      insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf, outras_deducoes,
                                                 observacoes, importacao_id)
      values (new.id, new.data_recebimento, new.valor_bruto - rb, greatest(new.valor_irrf - ri, 0),
              greatest(new.outras_deducoes - rd, 0), 'Crédito gerado ao marcar o provento como recebido', new.importacao_id);
    end if;
  end if;
  return null;
end $$;

-- BEFORE em recebimentos: trava o provento (serializa créditos simultâneos do mesmo provento)
create or replace function public.recebimentos_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform 1 from public.proventos where id = coalesce(new.provento_id, old.provento_id) for update;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists recebimentos_antes on public.recebimentos_proventos;
create trigger recebimentos_antes before insert or update or delete on public.recebimentos_proventos
  for each row execute function public.recebimentos_antes();

-- AFTER em recebimentos: status, data e, quando quitado, IRRF e deduções efetivos = soma dos créditos.
create or replace function public.recebimentos_depois()
returns trigger language plpgsql set search_path = '' as $$
declare
  pid uuid := coalesce(new.provento_id, old.provento_id);
  p public.proventos%rowtype;
  total numeric; total_ir numeric; total_ded numeric; ultima date;
  novo_status text;
begin
  select * into p from public.proventos where id = pid for update;
  if not found then return null; end if;
  select coalesce(sum(valor_bruto), 0), coalesce(sum(valor_irrf), 0), coalesce(sum(outras_deducoes), 0), max(data_recebimento)
    into total, total_ir, total_ded, ultima
    from public.recebimentos_proventos where provento_id = pid;
  if total > p.valor_bruto then
    raise exception 'Créditos (%) excedem o valor bruto do provento (%).', total, p.valor_bruto using errcode = 'P0001';
  end if;
  if p.data_com is not null and ultima is not null and ultima < p.data_com then
    raise exception 'Data do crédito anterior à data-com.' using errcode = 'P0001';
  end if;
  if p.status = 'cancelado' and total > 0 then
    raise exception 'Provento cancelado não aceita créditos.' using errcode = 'P0001';
  end if;
  novo_status := case
    when total = 0 then (case when p.status in ('recebido', 'parcialmente_recebido') then 'anunciado' else p.status end)
    when total < p.valor_bruto then 'parcialmente_recebido'
    else 'recebido' end;
  if novo_status = 'recebido' then
    update public.proventos set status = novo_status, data_recebimento = ultima,
           valor_irrf = total_ir, outras_deducoes = total_ded
     where id = pid and (status, data_recebimento, valor_irrf, outras_deducoes)
           is distinct from (novo_status, ultima, total_ir, total_ded);
  elsif novo_status is distinct from p.status or ultima is distinct from p.data_recebimento then
    update public.proventos set status = novo_status, data_recebimento = ultima where id = pid;
  end if;
  return null;
end $$;

-- =====================================================================================
-- Confirmação transacional
-- =====================================================================================
-- p_importacao: {carteira_id, instituicao, origem, nome_arquivo, hash_sha256, versao_parser, periodo_inicio, periodo_fim}
-- p_itens: [{linha, tipo_registro, status, acao, mensagens[], identificador_externo, fingerprint, dados{...},
--            vinculo_operacao_id?, vinculo_provento_id?}]
--   acao 'importado'        → grava a operação / provento / crédito
--   acao 'conciliado'       → só vincula ao registro existente (e marca nele o identificador externo, se vazio)
--   acao 'ignorado'         → registra o item, não grava nada
--   acao 'mantido_pendente' → registra para tratamento futuro (eventos, transferências, conferências)
-- Qualquer erro (posição negativa, duplicidade, RLS) desfaz a importação inteira.
create or replace function public.confirmar_importacao(p_importacao jsonb, p_itens jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_carteira uuid := (p_importacao->>'carteira_id')::uuid;
  v_imp uuid;
  it jsonb; d jsonb;
  v_op uuid; v_prov uuid; v_rec uuid;
  n_imp int := 0; n_conc int := 0; n_ign int := 0; n_pend int := 0; n_err int := 0; n_tot int := 0;
begin
  -- Uma importação por vez em cada carteira
  perform pg_advisory_xact_lock(hashtext('importacao|' || v_carteira::text));
  if exists (select 1 from public.importacoes where carteira_id = v_carteira
               and hash_sha256 = p_importacao->>'hash_sha256' and status = 'confirmada') then
    raise exception 'Este arquivo já foi importado nesta carteira.' using errcode = 'P0001', hint = 'arquivo_duplicado';
  end if;

  insert into public.importacoes (carteira_id, instituicao, origem, nome_arquivo, hash_sha256, versao_parser, periodo_inicio, periodo_fim)
  values (v_carteira, nullif(p_importacao->>'instituicao', ''), p_importacao->>'origem', p_importacao->>'nome_arquivo',
          p_importacao->>'hash_sha256', p_importacao->>'versao_parser',
          (p_importacao->>'periodo_inicio')::date, (p_importacao->>'periodo_fim')::date)
  returning id into v_imp;

  for it in select * from jsonb_array_elements(p_itens) loop
    d := coalesce(it->'dados', '{}'::jsonb);
    v_op := null; v_prov := null; v_rec := null;
    n_tot := n_tot + 1;

    if it->>'acao' = 'importado' then
      if it->>'tipo_registro' = 'operacao' then
        insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade,
          preco_unitario, taxa_b3, corretagem, outras_taxas, origem_taxa_b3, observacoes,
          origem, importacao_id, identificador_externo, fingerprint)
        values (v_carteira, d->>'instituicao', d->>'ticker', d->>'tipo_ativo', d->>'tipo_operacao', (d->>'data')::date,
          (d->>'quantidade')::numeric, (d->>'preco_unitario')::numeric, coalesce((d->>'taxa_b3')::numeric, 0),
          coalesce((d->>'corretagem')::numeric, 0), coalesce((d->>'outras_taxas')::numeric, 0),
          coalesce(d->>'origem_taxa_b3', 'estimada'), d->>'observacoes',
          'importacao', v_imp, it->>'identificador_externo', it->>'fingerprint')
        returning id into v_op;
      elsif it->>'tipo_registro' = 'provento_credito' and (it->>'vinculo_provento_id') is not null then
        insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf, outras_deducoes,
          observacoes, importacao_id, identificador_externo, fingerprint)
        values ((it->>'vinculo_provento_id')::uuid, (d->>'data_recebimento')::date, (d->>'valor_bruto')::numeric,
          coalesce((d->>'valor_irrf')::numeric, 0), coalesce((d->>'outras_deducoes')::numeric, 0),
          'Importado', v_imp, it->>'identificador_externo', it->>'fingerprint')
        returning id into v_rec;
        v_prov := (it->>'vinculo_provento_id')::uuid;
      elsif it->>'tipo_registro' in ('provento_anuncio', 'provento_credito') then
        insert into public.proventos (carteira_id, instituicao, ticker, tipo_ativo, tipo_provento, status, data_anuncio,
          data_com, data_ex, data_pagamento_prevista, data_recebimento, quantidade_base, valor_unitario, valor_bruto,
          aliquota_ir, valor_irrf, outras_deducoes, origem, fonte, identificador_externo, observacoes, importacao_id, fingerprint)
        values (v_carteira, d->>'instituicao', d->>'ticker', d->>'tipo_ativo', d->>'tipo_provento',
          case when it->>'tipo_registro' = 'provento_credito' then 'recebido' else coalesce(d->>'status', 'anunciado') end,
          (d->>'data_anuncio')::date, (d->>'data_com')::date, (d->>'data_ex')::date, (d->>'data_pagamento_prevista')::date,
          (d->>'data_recebimento')::date, (d->>'quantidade_base')::numeric, (d->>'valor_unitario')::numeric,
          (d->>'valor_bruto')::numeric, (d->>'aliquota_ir')::numeric, coalesce((d->>'valor_irrf')::numeric, 0),
          coalesce((d->>'outras_deducoes')::numeric, 0), 'importacao', nullif(d->>'fonte', ''),
          it->>'identificador_externo', d->>'observacoes', v_imp, it->>'fingerprint')
        returning id into v_prov;
      else
        raise exception 'Linha %: tipo de registro % não pode ser importado.', it->>'linha', it->>'tipo_registro' using errcode = 'P0001';
      end if;
      n_imp := n_imp + 1;
    elsif it->>'acao' = 'conciliado' then
      v_op := (it->>'vinculo_operacao_id')::uuid;
      v_prov := (it->>'vinculo_provento_id')::uuid;
      if v_op is null and v_prov is null then
        raise exception 'Linha %: conciliação sem registro de destino.', it->>'linha' using errcode = 'P0001';
      end if;
      if v_op is not null then
        update public.operacoes set identificador_externo = coalesce(identificador_externo, it->>'identificador_externo'),
               fingerprint = coalesce(fingerprint, it->>'fingerprint') where id = v_op;
        if not found then raise exception 'Linha %: operação para conciliar não encontrada.', it->>'linha' using errcode = 'P0001'; end if;
      else
        update public.proventos set identificador_externo = coalesce(identificador_externo, it->>'identificador_externo'),
               fingerprint = coalesce(fingerprint, it->>'fingerprint') where id = v_prov;
        if not found then raise exception 'Linha %: provento para conciliar não encontrado.', it->>'linha' using errcode = 'P0001'; end if;
      end if;
      n_conc := n_conc + 1;
    elsif it->>'acao' = 'ignorado' then
      if it->>'status' = 'erro' then n_err := n_err + 1; else n_ign := n_ign + 1; end if;
    else
      n_pend := n_pend + 1;
    end if;

    insert into public.importacoes_itens (importacao_id, linha, tipo_registro, dados_normalizados, identificador_externo,
      fingerprint, status, acao, mensagens, operacao_id, provento_id, recebimento_id)
    values (v_imp, (it->>'linha')::int, it->>'tipo_registro', d, it->>'identificador_externo', it->>'fingerprint',
      it->>'status', it->>'acao',
      coalesce(array(select jsonb_array_elements_text(it->'mensagens')), '{}'), v_op, v_prov, v_rec);
  end loop;

  update public.importacoes set total_linhas = n_tot, total_importadas = n_imp, total_conciliadas = n_conc,
         total_ignoradas = n_ign, total_pendentes = n_pend, total_erros = n_err
   where id = v_imp;
  return v_imp;
end $$;

-- =====================================================================================
-- Reversão: apaga só o que a importação criou; recusa se algo posterior depender dela.
-- =====================================================================================
create or replace function public.reverter_importacao(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  imp public.importacoes%rowtype;
begin
  select * into imp from public.importacoes where id = p_id;
  if not found then raise exception 'Importação não encontrada.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('importacao|' || imp.carteira_id::text));
  select * into imp from public.importacoes where id = p_id for update;
  if imp.status <> 'confirmada' then raise exception 'Esta importação já foi revertida.' using errcode = 'P0001'; end if;

  if exists (select 1 from public.recebimentos_proventos r join public.proventos p on p.id = r.provento_id
              where p.importacao_id = p_id and r.importacao_id is distinct from p_id) then
    raise exception 'Há créditos lançados depois em proventos desta importação. Exclua-os antes de reverter.' using errcode = 'P0001';
  end if;

  delete from public.recebimentos_proventos where importacao_id = p_id
    and provento_id not in (select id from public.proventos where importacao_id = p_id);
  delete from public.proventos where importacao_id = p_id;
  -- Um único DELETE: a validação de posição roda depois de todas as linhas (vendas manuais posteriores bloqueiam).
  delete from public.operacoes where importacao_id = p_id;

  -- Desfaz as marcas de conciliação feitas por esta importação
  update public.operacoes o set identificador_externo = null
    from public.importacoes_itens i
   where i.importacao_id = p_id and i.acao = 'conciliado' and i.operacao_id = o.id
     and o.identificador_externo = i.identificador_externo and o.importacao_id is null;
  update public.proventos p set identificador_externo = null
    from public.importacoes_itens i
   where i.importacao_id = p_id and i.acao = 'conciliado' and i.provento_id = p.id
     and p.identificador_externo = i.identificador_externo and p.importacao_id is null;

  update public.importacoes set status = 'revertida', revertido_em = now() where id = p_id;
end $$;
