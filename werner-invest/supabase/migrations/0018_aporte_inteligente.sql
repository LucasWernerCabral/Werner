-- =====================================================================================
-- 0018 — Aporte Inteligente (v0.14.0) + ajustes da validação da v0.13.0
-- Implementação: Claude · Metodologia e revisão conceitual: ChatGPT (validação da v0.13.0) · Decisão final: Lucas
--
-- O Aporte Inteligente é SIMULAÇÃO EXPERIMENTAL calculada no app, com o login do titular. Nada é executado:
-- não há ordem, compra, venda ou transferência. Aqui ficam só os parâmetros do titular e o histórico das
-- simulações que ele decidir salvar (dados pessoais, protegidos por RLS; nunca vão para a coleta pública).
-- =====================================================================================

-- ---------- Novos parâmetros da compatibilidade (revisão da v0.13.0) ----------
-- aumento RELATIVO da volatilidade (10 = +10% sobre o valor anterior), taxa B3 estimada configurável (% do valor),
-- defasagem máxima da cotação em pregões da B3 (não dias úteis bancários).
alter table public.perfis alter column parametros_compatibilidade set default
  '{"limite_ativo_pct": 15, "limite_emissor_pct": 20, "limite_setor_pct": 30, "limite_grupo_pct": 25,
    "minimo_werner": 80, "minimo_safety": 80, "minimo_stability": 70, "minimo_dividend": 70,
    "correlacao_janela": 252, "correlacao_complementar": 756, "correlacao_minimo_obs": 126,
    "correlacao_baixa": 0.30, "correlacao_alta": 0.70, "base_minima_concentracao": 10000,
    "limite_aumento_vol_relativo_pct": 10, "taxa_b3_pct": 0.03, "defasagem_max_pregoes": 3}'::jsonb;
-- perfis existentes: acrescenta só as chaves novas, sem mudar o que o titular já configurou
update public.perfis set parametros_compatibilidade =
  '{"limite_aumento_vol_relativo_pct": 10, "taxa_b3_pct": 0.03, "defasagem_max_pregoes": 3}'::jsonb || parametros_compatibilidade;

-- ---------- Parâmetros do Aporte Inteligente (por titular) ----------
alter table public.perfis add column if not exists parametros_aporte jsonb not null default
  '{"ativos_preferencial": 1, "ativos_maximo": 2, "beneficio_minimo_hhi_pct": 10, "reinvestir_dividendos": false, "limite_candidatos": 40}'::jsonb;
alter table public.perfis drop constraint if exists perfis_parametros_aporte;
alter table public.perfis add constraint perfis_parametros_aporte check (
  jsonb_typeof(parametros_aporte) = 'object'
  and coalesce((parametros_aporte->>'ativos_maximo')::numeric, 2) between 1 and 2
  and coalesce((parametros_aporte->>'ativos_preferencial')::numeric, 1) between 1 and coalesce((parametros_aporte->>'ativos_maximo')::numeric, 2));

-- ---------- Histórico das simulações (só as que o titular salvar) ----------
create table if not exists public.aporte_simulacoes (
  id                  uuid primary key default gen_random_uuid(),
  dono_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em           timestamptz not null default now(),
  versao_metodologia  text not null check (char_length(versao_metodologia) between 1 and 40),
  versao_score        text check (char_length(versao_score) <= 40),
  data_referencia     date,
  valor               numeric(14,2) not null check (valor >= 0),
  resultado           text not null check (resultado in ('priorizar_reserva', 'aportar_rf', 'um_ativo', 'dois_ativos', 'nao_comprar')),
  justificativa       jsonb not null default '[]'::jsonb check (jsonb_typeof(justificativa) = 'array'),
  itens               jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 2),
  -- valores que ficam guardados em renda fixa para cada classe (usados como orçamento nas próximas simulações)
  acumulado           jsonb not null default '{}'::jsonb check (jsonb_typeof(acumulado) = 'object'),
  parametros          jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  resumo              jsonb not null default '{}'::jsonb check (jsonb_typeof(resumo) = 'object'),
  observacao          text check (char_length(observacao) <= 500),
  -- nunca é ordem: registro informativo de uma simulação experimental
  experimental        boolean not null default true check (experimental),
  constraint aporte_itens_coerentes check (
    (resultado = 'um_ativo' and jsonb_array_length(itens) = 1) or (resultado = 'dois_ativos' and jsonb_array_length(itens) = 2)
    or (resultado not in ('um_ativo', 'dois_ativos') and jsonb_array_length(itens) = 0))
);
create index if not exists aporte_simulacoes_dono_idx on public.aporte_simulacoes (dono_id, criado_em desc);

alter table public.aporte_simulacoes enable row level security;
drop policy if exists aporte_simulacoes_dono on public.aporte_simulacoes;
create policy aporte_simulacoes_dono on public.aporte_simulacoes for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));
grant select, insert, delete on public.aporte_simulacoes to authenticated;
-- histórico não é editado: uma simulação salva é o registro do que foi simulado naquele momento (pode ser excluída)
revoke update on public.aporte_simulacoes from authenticated;
create or replace function public.aporte_simulacoes_imutavel() returns trigger language plpgsql as $$
begin
  raise exception 'Simulação salva não pode ser alterada (aporte_simulacoes_imutavel). Exclua e salve outra.';
end $$;
drop trigger if exists aporte_simulacoes_sem_edicao on public.aporte_simulacoes;
create trigger aporte_simulacoes_sem_edicao before update on public.aporte_simulacoes
  for each row execute function public.aporte_simulacoes_imutavel();
