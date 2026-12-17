-- Werner Invest · Migração 0010 · Configurações e perfil do investidor + ajustes da revisão do ChatGPT da v0.8.0 (v0.8.1)
-- Implementação: Claude · Especificação: ChatGPT (revisões de 17/12/2026) · Padrões aprovados pelo Lucas · Depende de 0001–0009.
--
--  * Perfil: metas de alocação, limite por ativo, meta da reserva e premissas do simulador saem do navegador e
--    passam a valer em todos os dispositivos (RLS: cada um só lê e edita o próprio perfil, já definido na 0001).
--  * Controle mensal: vencimento oficial (Agenda Tributária prevalece) e IR retido em ETF de renda fixa.
--  * Frações: seis categorias fiscais (a confirmar, comum sem isenção, ações elegíveis, FII, exclusiva na fonte, outro).

-- =====================================================================================
-- Correção: a política de edição do perfil da 0001 consultava a própria tabela perfis dentro da política,
-- o que o Postgres recusa ("infinite recursion detected in policy"). Encontrado nos testes da v0.8.1.
-- O papel continua imutável pelo próprio usuário, agora por gatilho.
-- =====================================================================================
drop policy if exists "perfil_editar_proprio" on public.perfis;
create policy "perfil_editar_proprio" on public.perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.perfis_papel_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- auth.uid() nulo = SQL Editor/service role (administração); usuário comum não muda o próprio papel
  if new.papel is distinct from old.papel and (select auth.uid()) is not null then
    raise exception 'O papel do usuário só pode ser alterado pela administração.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists perfis_papel on public.perfis;
create trigger perfis_papel before update on public.perfis for each row execute function public.perfis_papel_imutavel();

-- =====================================================================================
-- Perfil do investidor
-- =====================================================================================
create or replace function public.metas_alocacao_validas(m jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select m is null or (
    jsonb_typeof(m) = 'object'
    and (select bool_and(k in ('acao', 'fii', 'etf', 'bdr', 'rf') and jsonb_typeof(v) = 'number' and (v::text)::numeric between 0 and 100)
           from jsonb_each(m) as e(k, v))
    and abs(coalesce((select sum((v::text)::numeric) from jsonb_each(m) as e(k, v)), 0) - 100) < 0.001)
$$;

alter table public.perfis add column if not exists metas_alocacao jsonb
  default '{"acao": 10, "fii": 5, "etf": 5, "bdr": 0, "rf": 80}'::jsonb;
alter table public.perfis add column if not exists limite_por_ativo numeric(5,2) not null default 15
  check (limite_por_ativo > 0 and limite_por_ativo <= 100);
alter table public.perfis add column if not exists reserva_meta numeric(14,2) check (reserva_meta >= 0);
alter table public.perfis add column if not exists premissas_simulador jsonb;
alter table public.perfis add column if not exists atualizado_em timestamptz not null default now();
alter table public.perfis drop constraint if exists perfis_metas_validas;
alter table public.perfis add constraint perfis_metas_validas check (public.metas_alocacao_validas(metas_alocacao));
alter table public.perfis drop constraint if exists perfis_idades;
alter table public.perfis add constraint perfis_idades check (
  (idade_inicial is null or idade_inicial between 14 and 100) and (idade_meta is null or idade_meta between 30 and 100)
  and (idade_inicial is null or idade_meta is null or idade_meta > idade_inicial));
alter table public.perfis drop constraint if exists perfis_premissas_objeto;
alter table public.perfis add constraint perfis_premissas_objeto check (premissas_simulador is null or jsonb_typeof(premissas_simulador) = 'object');
drop trigger if exists perfis_tocar on public.perfis;
create trigger perfis_tocar before update on public.perfis for each row execute function public.tocar_atualizado_em();

-- =====================================================================================
-- Controle mensal: vencimento oficial e IR de ETF de renda fixa
-- =====================================================================================
alter table public.apuracoes_controle add column if not exists vencimento_oficial date;
alter table public.apuracoes_controle add column if not exists ir_etf_rf_retido numeric(18,2) check (ir_etf_rf_retido >= 0);

-- =====================================================================================
-- Frações: categorias fiscais ampliadas
-- =====================================================================================
alter table public.eventos_corporativos drop constraint if exists eventos_corporativos_natureza_fiscal_fracoes_check;
alter table public.eventos_corporativos add constraint eventos_corporativos_natureza_fiscal_fracoes_check check (natureza_fiscal_fracoes in
  ('a_confirmar', 'tributavel_comum', 'isenta_acoes', 'alienacao_fii', 'exclusiva_fonte', 'outro'));
