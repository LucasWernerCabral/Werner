-- Werner Invest · Migração 0003 · Central de proventos
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (16/12/2026)
-- Depende de 0001 (carteiras) e 0002 (padrões de RLS e triggers).
--
-- Regras:
--  * NUMERIC em todos os valores. valor_liquido é coluna gerada (bruto − IRRF − deduções).
--  * valor_bruto = quantidade_base × valor_unitario (tolerância de R$ 0,01 para arredondamento
--    da instituição; o valor efetivo do extrato prevalece dentro dessa tolerância).
--  * IRRF efetivamente retido prevalece. Se vier nulo e houver alíquota, é estimado.
--  * Status: estimado | anunciado | parcialmente_recebido | recebido | cancelado.
--    "parcialmente_recebido" e "recebido" são mantidos pelos créditos em recebimentos_proventos.
--    Cadastrar já como "recebido" cria automaticamente um crédito do valor total.
--  * Amortização e restituição de capital ficam registradas, mas NÃO contam como renda passiva
--    (isso é tratado nos relatórios/app, via coluna gerada conta_como_renda).
--  * Alíquotas parametrizadas por vigência em aliquotas_ir_proventos. Nada de isenção presumida.

-- ---------- Alíquotas por vigência (referência; o retido real prevalece) ----------
create table if not exists public.aliquotas_ir_proventos (
  id                 bigint generated always as identity primary key,
  tipo_provento      text not null,
  tipo_ativo         text check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')), -- null = qualquer
  vigencia_inicio    date not null,
  vigencia_fim       date,
  aliquota           numeric(7,4) not null check (aliquota between 0 and 100),
  limite_mensal_por_fonte numeric(18,2), -- se preenchido, a alíquota incide só sobre o excedente mensal pago pela mesma empresa
  fundamento         text not null,
  verificado_em      date,
  check (vigencia_fim is null or vigencia_fim >= vigencia_inicio)
);
alter table public.aliquotas_ir_proventos enable row level security;
create policy "aliquotas_leitura" on public.aliquotas_ir_proventos for select to authenticated using (true);
-- Sem políticas de escrita: só o administrador altera, pelo SQL Editor do Supabase.

insert into public.aliquotas_ir_proventos (tipo_provento, vigencia_inicio, vigencia_fim, aliquota, limite_mensal_por_fonte, fundamento, verificado_em)
select * from (values
  ('jcp', date '1996-01-01', date '2025-12-31', 15.0000, null::numeric, 'Lei 9.249/1995, art. 9º, §2º', date '2026-12-16'),
  ('jcp', date '2026-01-01', null::date, 17.5000, null::numeric, 'LC 224/2025 (alíquota de 17,5% sobre JCP)', date '2026-12-16'),
  ('dividendo', date '2026-01-01', null::date, 10.0000, 50000.00, 'Lei 15.270/2025: retenção de 10% sobre o que exceder R$ 50 mil/mês pagos pela mesma empresa à mesma pessoa física', date '2026-12-16')
) v
where not exists (select 1 from public.aliquotas_ir_proventos);

-- ---------- Proventos ----------
create table if not exists public.proventos (
  id                       uuid primary key default gen_random_uuid(),
  carteira_id              uuid not null references public.carteiras(id) on delete cascade,
  instituicao              text not null check (char_length(btrim(instituicao)) between 1 and 60),
  ticker                   text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_ativo               text not null check (tipo_ativo in ('acao', 'fii', 'etf', 'bdr')),
  tipo_provento            text not null check (tipo_provento in ('dividendo', 'jcp', 'rendimento_fii', 'rendimento_etf',
                             'rendimento_bdr', 'amortizacao', 'restituicao_capital', 'outros')),
  status                   text not null default 'anunciado' check (status in ('estimado', 'anunciado',
                             'parcialmente_recebido', 'recebido', 'cancelado')),
  data_anuncio             date,
  data_com                 date,
  data_ex                  date,
  data_pagamento_prevista  date,
  data_recebimento         date,
  quantidade_base          numeric(18,6) not null check (quantidade_base > 0),
  valor_unitario           numeric(18,10) not null check (valor_unitario > 0),
  valor_bruto              numeric(18,2) not null check (valor_bruto >= 0),
  aliquota_ir              numeric(7,4) check (aliquota_ir between 0 and 100),
  valor_irrf               numeric(18,2) not null default 0 check (valor_irrf >= 0),
  outras_deducoes          numeric(18,2) not null default 0 check (outras_deducoes >= 0),
  valor_liquido            numeric(18,2) generated always as (valor_bruto - valor_irrf - outras_deducoes) stored,
  conta_como_renda         boolean generated always as (tipo_provento not in ('amortizacao', 'restituicao_capital')) stored,
  origem                   text not null default 'manual' check (origem in ('manual', 'importacao', 'estimativa_sistema')),
  fonte                    text check (char_length(fonte) <= 200),
  identificador_externo    text check (char_length(identificador_externo) <= 120),
  observacoes              text check (char_length(observacoes) <= 500),
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now(),

  constraint proventos_liquido_nao_negativo check (valor_irrf + outras_deducoes <= valor_bruto),
  constraint proventos_bruto_confere check (abs(valor_bruto - round(quantidade_base * valor_unitario, 2)) <= 0.01),
  constraint proventos_datas_ordem check (
        (data_anuncio is null or data_com is null or data_anuncio <= data_com)
    and (data_com is null or data_ex is null or data_ex > data_com)
    and (data_com is null or data_pagamento_prevista is null or data_pagamento_prevista >= data_com)
    and (data_com is null or data_recebimento is null or data_recebimento >= data_com)),
  constraint proventos_data_referencia check (coalesce(data_com, data_pagamento_prevista, data_recebimento) is not null),
  constraint proventos_recebido_tem_data check (status not in ('recebido', 'parcialmente_recebido') or data_recebimento is not null),
  constraint proventos_estimado_sem_recebimento check (status not in ('estimado', 'anunciado', 'cancelado') or data_recebimento is null)
);

create index if not exists proventos_carteira_idx on public.proventos (carteira_id, ticker, data_com);
-- Duplicidade: mesmo provento (instituição, ativo, tipo, data de referência, valor por cota) não pode repetir,
-- exceto cancelados. E o mesmo identificador externo (ex.: linha do extrato) só entra uma vez por carteira.
create unique index if not exists proventos_sem_duplicidade on public.proventos
  (carteira_id, instituicao, ticker, tipo_provento, coalesce(data_com, data_pagamento_prevista, data_recebimento), valor_unitario)
  where status <> 'cancelado';
create unique index if not exists proventos_identificador_externo on public.proventos (carteira_id, identificador_externo)
  where identificador_externo is not null;

alter table public.proventos enable row level security;
create policy "provento_dono_carteira" on public.proventos for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));

-- ---------- Recebimentos (créditos) de cada provento: preserva pagamentos parciais ----------
create table if not exists public.recebimentos_proventos (
  id               uuid primary key default gen_random_uuid(),
  provento_id      uuid not null references public.proventos(id) on delete cascade,
  data_recebimento date not null,
  valor_bruto      numeric(18,2) not null check (valor_bruto > 0),
  valor_irrf       numeric(18,2) not null default 0 check (valor_irrf >= 0),
  outras_deducoes  numeric(18,2) not null default 0 check (outras_deducoes >= 0),
  valor_liquido    numeric(18,2) generated always as (valor_bruto - valor_irrf - outras_deducoes) stored,
  observacoes      text check (char_length(observacoes) <= 500),
  criado_em        timestamptz not null default now(),
  check (valor_irrf + outras_deducoes <= valor_bruto)
);
create index if not exists recebimentos_provento_idx on public.recebimentos_proventos (provento_id);

alter table public.recebimentos_proventos enable row level security;
create policy "recebimento_dono_carteira" on public.recebimentos_proventos for all to authenticated
  using (exists (select 1 from public.proventos p join public.carteiras c on c.id = p.carteira_id
                 where p.id = provento_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.proventos p join public.carteiras c on c.id = p.carteira_id
                 where p.id = provento_id and c.dono_id = (select auth.uid())));

-- ---------- Gatilhos ----------
-- BEFORE em proventos: normaliza, estima IRRF quando não informado, carimba atualização,
-- impede status de recebimento sem créditos e cancelamento com créditos.
create or replace function public.proventos_antes()
returns trigger language plpgsql set search_path = '' as $$
declare
  recebido numeric;
begin
  new.ticker := upper(btrim(new.ticker));
  new.instituicao := btrim(new.instituicao);
  if new.valor_irrf is null then
    new.valor_irrf := case when new.aliquota_ir is null then 0 else round(new.valor_bruto * new.aliquota_ir / 100, 2) end;
  end if;
  if tg_op = 'UPDATE' then
    new.atualizado_em := now();
    select coalesce(sum(r.valor_bruto), 0) into recebido from public.recebimentos_proventos r where r.provento_id = new.id;
    if recebido > 0 and new.status = 'cancelado' then
      raise exception 'Provento com créditos registrados não pode ser cancelado. Exclua os recebimentos antes.' using errcode = 'P0001';
    end if;
    if recebido > new.valor_bruto then
      raise exception 'O valor bruto (%) ficaria menor que o total já recebido (%).', new.valor_bruto, recebido using errcode = 'P0001';
    end if;
    if new.status = 'parcialmente_recebido' and recebido = 0 then
      raise exception 'Para marcar como parcialmente recebido, registre o crédito parcial.' using errcode = 'P0001';
    end if;
  elsif new.status = 'parcialmente_recebido' then
    raise exception 'Cadastre o provento como anunciado e registre o crédito parcial.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- AFTER em proventos: status "recebido" sem créditos suficientes gera o crédito do restante.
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
      insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf, outras_deducoes, observacoes)
      values (new.id, new.data_recebimento, new.valor_bruto - rb, greatest(new.valor_irrf - ri, 0),
              greatest(new.outras_deducoes - rd, 0), 'Crédito gerado ao marcar o provento como recebido');
    end if;
  end if;
  return null;
end $$;

-- AFTER em recebimentos: soma os créditos, recusa excesso e atualiza status e data do provento.
create or replace function public.recebimentos_depois()
returns trigger language plpgsql set search_path = '' as $$
declare
  pid uuid := coalesce(new.provento_id, old.provento_id);
  p public.proventos%rowtype;
  total numeric; ultima date;
  novo_status text;
begin
  select * into p from public.proventos where id = pid for update;
  if not found then return null; end if; -- provento excluído (cascade)
  select coalesce(sum(valor_bruto), 0), max(data_recebimento) into total, ultima
    from public.recebimentos_proventos where provento_id = pid;
  if total > p.valor_bruto then
    raise exception 'Créditos (%) excedem o valor bruto do provento (%).', total, p.valor_bruto using errcode = 'P0001';
  end if;
  if p.data_com is not null and ultima is not null and ultima < p.data_com then
    raise exception 'Data do crédito anterior à data-com.' using errcode = 'P0001';
  end if;
  novo_status := case
    when total = 0 then (case when p.status in ('recebido', 'parcialmente_recebido') then 'anunciado' else p.status end)
    when total < p.valor_bruto then 'parcialmente_recebido'
    else 'recebido' end;
  if p.status = 'cancelado' and total > 0 then
    raise exception 'Provento cancelado não aceita créditos.' using errcode = 'P0001';
  end if;
  if novo_status is distinct from p.status or ultima is distinct from p.data_recebimento then
    update public.proventos set status = novo_status, data_recebimento = ultima where id = pid;
  end if;
  return null;
end $$;

drop trigger if exists proventos_antes on public.proventos;
create trigger proventos_antes before insert or update on public.proventos
  for each row execute function public.proventos_antes();
drop trigger if exists proventos_depois on public.proventos;
create trigger proventos_depois after insert or update on public.proventos
  for each row execute function public.proventos_depois();
drop trigger if exists recebimentos_depois on public.recebimentos_proventos;
create trigger recebimentos_depois after insert or update or delete on public.recebimentos_proventos
  for each row execute function public.recebimentos_depois();
