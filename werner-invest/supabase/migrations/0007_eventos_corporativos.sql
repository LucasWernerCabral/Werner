-- Werner Invest · Migração 0007 · Eventos corporativos (v0.5.0, bloco 2)
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (revisão da v0.4.0)
-- Depende de 0001–0006. (Numeração efetiva, D-028: a especificação citava 0005.)
--
--  * Desdobramento, grupamento e bonificação, aplicados no fim do dia da data-com, por instituição.
--  * Proporção "de → para": desdobramento 1→2; grupamento 10→1; bonificação 10→1 = 1 ação nova a cada 10.
--  * Quantidade por instituição arredondada para baixo; a sobra são frações (leilão).
--  * Desdobramento e grupamento preservam o custo total. Frações só baixam custo quando o valor do
--    leilão é informado (valor_fracoes); até lá, o custo fica na posição e o app avisa.
--  * Bonificação exige o custo atribuído pela empresa (pode ser 0 só se informado explicitamente).
--  * Linha do tempo unificada (view linha_do_tempo_posicao) usada pela validação de saldo; mesma ordem
--    do motor TypeScript: data; compras, vendas, transferências, eventos; criação; id.

create table if not exists public.eventos_corporativos (
  id                        uuid primary key default gen_random_uuid(),
  carteira_id               uuid not null references public.carteiras(id) on delete cascade,
  ticker                    text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  tipo_evento               text not null check (tipo_evento in ('desdobramento', 'grupamento', 'bonificacao')),
  data_com                  date not null,
  data_ex                   date,
  proporcao_de              numeric(18,8) not null check (proporcao_de > 0),
  proporcao_para            numeric(18,8) not null check (proporcao_para > 0),
  custo_atribuido_unitario  numeric(18,8) check (custo_atribuido_unitario >= 0),
  valor_fracoes             numeric(18,2) check (valor_fracoes >= 0),
  data_credito_fracoes      date,
  fonte                     text check (char_length(fonte) <= 200),
  observacoes               text check (char_length(observacoes) <= 500),
  origem                    text not null default 'manual' check (origem in ('manual', 'importacao')),
  importacao_id             uuid references public.importacoes(id) on delete set null,
  identificador_externo     text check (char_length(identificador_externo) <= 160),
  criado_em                 timestamptz not null default now(),
  atualizado_em             timestamptz,
  constraint evento_proporcao check (
    (tipo_evento = 'desdobramento' and proporcao_para > proporcao_de)
    or (tipo_evento = 'grupamento' and proporcao_para < proporcao_de)
    or tipo_evento = 'bonificacao'),
  constraint bonificacao_custo check (tipo_evento <> 'bonificacao' or custo_atribuido_unitario is not null),
  constraint evento_datas check (data_ex is null or data_ex > data_com),
  unique (carteira_id, ticker, tipo_evento, data_com)
);
create unique index if not exists eventos_identificador_unico on public.eventos_corporativos (carteira_id, identificador_externo)
  where identificador_externo is not null;

alter table public.eventos_corporativos enable row level security;
create policy "eventos_dono" on public.eventos_corporativos for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid())));

-- ---------- Linha do tempo unificada (0008 acrescenta as transferências) ----------
create or replace view public.linha_do_tempo_posicao with (security_invoker = true) as
  select o.carteira_id, o.ticker, o.data, case when o.tipo_operacao = 'compra' then 1 else 2 end as ordem,
         o.criado_em, o.id, o.tipo_operacao as tipo, o.instituicao, o.quantidade,
         null::text as instituicao_destino, null::text as tipo_evento, null::numeric as proporcao_de, null::numeric as proporcao_para
    from public.operacoes o
  union all
  select e.carteira_id, e.ticker, e.data_com, 4, e.criado_em, e.id, 'evento', null, null,
         null, e.tipo_evento, e.proporcao_de, e.proporcao_para
    from public.eventos_corporativos e;

-- ---------- Validação de saldo sobre a linha do tempo, por instituição ----------
-- Mesma regra do TypeScript (calcularCarteira): venda/transferência baixam primeiro a instituição
-- informada e depois as demais em ordem alfabética; eventos arredondam para baixo por instituição.
create or replace function public.validar_posicao(p_carteira uuid, p_ticker text)
returns void language plpgsql set search_path = '' as $$
declare
  inst jsonb := '{}'::jsonb;   -- instituição → quantidade
  total numeric := 0;
  passo record;
  k text; q numeric; resta numeric; usa numeric; novo numeric; ini text;
  razao numeric;
begin
  for passo in
    select * from public.linha_do_tempo_posicao
     where carteira_id = p_carteira and ticker = p_ticker
     order by data, ordem, criado_em, id
  loop
    ini := coalesce(nullif(btrim(passo.instituicao), ''), 'Não informada');
    if passo.tipo = 'compra' then
      inst := jsonb_set(inst, array[ini], to_jsonb(coalesce((inst->>ini)::numeric, 0) + passo.quantidade));
      total := total + passo.quantidade;
    elsif passo.tipo in ('venda', 'transferencia') then
      if passo.quantidade > total then
        if passo.tipo = 'venda' then
          raise exception 'Venda de % % em % excede a posição disponível (%).',
            trim_scale(passo.quantidade), p_ticker, to_char(passo.data, 'DD/MM/YYYY'), trim_scale(total)
            using errcode = 'P0001', hint = 'posicao_insuficiente';
        else
          raise exception 'Transferência de % % em % excede a posição disponível (%).',
            trim_scale(passo.quantidade), p_ticker, to_char(passo.data, 'DD/MM/YYYY'), trim_scale(total)
            using errcode = 'P0001', hint = 'posicao_insuficiente';
        end if;
      end if;
      resta := passo.quantidade;
      for k in select ini union all select * from (select x from jsonb_object_keys(inst) x where x <> ini order by x collate "C") s loop
        q := coalesce((inst->>k)::numeric, 0);
        usa := least(q, resta);
        if usa > 0 then
          resta := resta - usa;
          if q - usa > 0 then inst := jsonb_set(inst, array[k], to_jsonb(q - usa)); else inst := inst - k; end if;
        end if;
      end loop;
      if passo.tipo = 'venda' then
        total := total - passo.quantidade;
      else
        k := coalesce(nullif(btrim(passo.instituicao_destino), ''), 'Não informada');
        inst := jsonb_set(inst, array[k], to_jsonb(coalesce((inst->>k)::numeric, 0) + passo.quantidade));
      end if;
    elsif passo.tipo = 'evento' then
      razao := passo.proporcao_para / passo.proporcao_de;
      total := 0;
      for k in select x from jsonb_object_keys(inst) x loop
        q := (inst->>k)::numeric;
        novo := floor(q * razao);
        if passo.tipo_evento = 'bonificacao' then novo := q + novo; end if;
        if novo > 0 then inst := jsonb_set(inst, array[k], to_jsonb(novo)); else inst := inst - k; end if;
        total := total + greatest(novo, 0);
      end loop;
    end if;
  end loop;
end $$;

-- ---------- Gatilhos dos eventos ----------
create or replace function public.eventos_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform pg_advisory_xact_lock(hashtext(old.carteira_id::text || '|' || old.ticker));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    new.ticker := upper(btrim(new.ticker));
    perform pg_advisory_xact_lock(hashtext(new.carteira_id::text || '|' || new.ticker));
    if tg_op = 'UPDATE' then new.atualizado_em := now(); end if;
    return new;
  end if;
  return old;
end $$;

create or replace function public.eventos_depois()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then perform public.validar_posicao(new.carteira_id, new.ticker); end if;
  if tg_op in ('UPDATE', 'DELETE') then perform public.validar_posicao(old.carteira_id, old.ticker); end if;
  return null;
end $$;

drop trigger if exists eventos_antes on public.eventos_corporativos;
create trigger eventos_antes before insert or update or delete on public.eventos_corporativos
  for each row execute function public.eventos_antes();
drop trigger if exists eventos_depois on public.eventos_corporativos;
create trigger eventos_depois after insert or update or delete on public.eventos_corporativos
  for each row execute function public.eventos_depois();
drop trigger if exists eventos_refs on public.eventos_corporativos;
create trigger eventos_refs after delete on public.eventos_corporativos
  for each row execute function public.apagar_referencias('evento');

-- Referências externas também podem apontar para eventos
create or replace function public.registro_da_carteira(p_entidade text, p_id uuid, p_carteira uuid)
returns boolean language plpgsql stable set search_path = '' as $$
begin
  return case p_entidade
    when 'operacao' then exists (select 1 from public.operacoes where id = p_id and carteira_id = p_carteira)
    when 'provento' then exists (select 1 from public.proventos where id = p_id and carteira_id = p_carteira)
    when 'recebimento' then exists (select 1 from public.recebimentos_proventos r join public.proventos p on p.id = r.provento_id
                                     where r.id = p_id and p.carteira_id = p_carteira)
    when 'evento' then exists (select 1 from public.eventos_corporativos where id = p_id and carteira_id = p_carteira)
    else false end;
end $$;
