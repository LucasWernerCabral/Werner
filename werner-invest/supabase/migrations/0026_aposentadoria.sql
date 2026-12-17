-- 0026 — Aposentadoria: contribuições ao INSS, planos de previdência privada e INPC (pedido do Lucas, 17/12/2026).
-- Implementação: Claude · validar com o ChatGPT. Dados PESSOAIS: só o titular lê e grava (RLS por dono). Nada disso vai para o GitHub.

-- ---------- INPC mensal (correção dos salários de contribuição na média do INSS) ----------
alter table public.mercado_macroeconomia drop constraint if exists mercado_macroeconomia_serie_check;
alter table public.mercado_macroeconomia add constraint mercado_macroeconomia_serie_check
  check (serie in ('selic_meta', 'selic_diaria', 'cdi_diario', 'ipca_mensal', 'inpc_mensal'));

-- SGS 188 (INPC, % ao mês), de julho de 1994 em diante, em janelas de até 10 anos (limite da API do BCB).
create or replace function coleta_yahoo.coletar_inpc()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resp record; x jsonb; d date; v numeric; ins int := 0; ini date := date '1994-07-01'; fim date;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform set_config('http.timeout_msec', '30000', true);
  select coalesce(max(data) + 1, ini) into ini from public.mercado_macroeconomia where serie = 'inpc_mensal';
  while ini <= hoje loop
    fim := least(ini + interval '9 years', hoje)::date;
    select status, content into resp from extensions.http_get('https://api.bcb.gov.br/dados/serie/bcdata.sgs.188/dados?formato=json&dataInicial='
      || to_char(ini, 'DD/MM/YYYY') || '&dataFinal=' || to_char(fim, 'DD/MM/YYYY'));
    if resp.status <> 200 then return jsonb_build_object('erro', 'http ' || resp.status, 'inseridos', ins); end if;
    for x in select * from jsonb_array_elements(resp.content::jsonb) loop
      d := to_date(x ->> 'data', 'DD/MM/YYYY'); v := (x ->> 'valor')::numeric;
      continue when d > hoje or v is null;
      insert into public.mercado_macroeconomia (serie, data, valor, unidade, fonte_id, codigo_origem, data_referencia, data_publicacao, hash_conteudo)
      values ('inpc_mensal', d, v, 'pct_am', 'bcb_sgs', 'SGS 188', d, null, encode(extensions.digest('inpc_mensal|' || d || '|' || v, 'sha256'), 'hex'))
      on conflict (serie, data, fonte_id) do nothing;
      if found then ins := ins + 1; end if;
    end loop;
    ini := fim + 1;
  end loop;
  return jsonb_build_object('inseridos', ins);
exception when others then
  return jsonb_build_object('erro', left(sqlerrm, 300));
end $$;
revoke all on function coleta_yahoo.coletar_inpc() from public, anon, authenticated;
-- o IBGE divulga o INPC por volta do dia 10 do mês seguinte
select cron.schedule('werner-inpc-mensal', '0 13 12,20 * *', $$select coleta_yahoo.coletar_inpc()$$);

-- ---------- Dados do titular para a simulação ----------
create table if not exists public.aposentadoria_perfil (
  dono_id           uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nascimento        date check (nascimento between date '1930-01-01' and date '2015-12-31'),
  sexo              text check (sexo in ('M', 'F')),
  renda_desejada    numeric(12,2) check (renda_desejada >= 0 and renda_desejada <= 1000000),
  plano_categoria   text not null default 'clt' check (plano_categoria in ('clt', 'individual', 'simplificado', 'mei', 'nenhum')),
  plano_salario     numeric(12,2) check (plano_salario >= 0 and plano_salario <= 1000000),
  retorno_real_pct  numeric(5,2) not null default 4 check (retorno_real_pct between -5 and 15),
  idade_fim         integer not null default 90 check (idade_fim between 70 and 110),
  atualizado_em     timestamptz not null default now()
);

-- Uma linha por mês e origem. valor = salário de contribuição do mês (soma dos vínculos), na moeda da época,
-- a não ser que corrigido = true (lançamento manual já em reais de hoje).
create table if not exists public.aposentadoria_contribuicoes (
  id           uuid primary key default gen_random_uuid(),
  dono_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  competencia  date not null check (extract(day from competencia) = 1 and competencia >= date '1950-01-01'),
  valor        numeric(16,2) not null check (valor >= 0),
  origem       text not null check (origem in ('cnis', 'manual')),
  categoria    text not null default 'normal' check (categoria in ('normal', 'simplificado')),
  corrigido    boolean not null default false,
  observacao   text check (char_length(observacao) <= 200),
  criado_em    timestamptz not null default now(),
  unique (dono_id, competencia, origem)
);
create index if not exists aposentadoria_contribuicoes_dono on public.aposentadoria_contribuicoes (dono_id, competencia);

create table if not exists public.previdencia_planos (
  id                  uuid primary key default gen_random_uuid(),
  dono_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome                text not null check (char_length(nome) between 1 and 80),
  instituicao         text check (char_length(instituicao) <= 60),
  tipo                text not null check (tipo in ('PGBL', 'VGBL', 'fundo_pensao', 'outro')),
  tributacao          text not null default 'regressiva' check (tributacao in ('regressiva', 'progressiva')),
  saldo               numeric(16,2) not null default 0 check (saldo >= 0),
  data_saldo          date,
  contribuicao_mensal numeric(12,2) not null default 0 check (contribuicao_mensal >= 0),
  taxa_adm_pct        numeric(5,2) check (taxa_adm_pct between 0 and 10),
  observacao          text check (char_length(observacao) <= 300),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);
create index if not exists previdencia_planos_dono on public.previdencia_planos (dono_id);

do $$
declare t text;
begin
  foreach t in array array['aposentadoria_perfil', 'aposentadoria_contribuicoes', 'previdencia_planos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_dono', t);
    execute format('create policy %I on public.%I for all to authenticated using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()))', t || '_dono', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
