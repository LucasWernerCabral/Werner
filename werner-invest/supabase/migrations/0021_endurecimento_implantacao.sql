-- 0021 — Endurecimento apontado pelo Security Advisor do Supabase na implantação (17/12/2026).
-- Implementação: Claude. Sem mudança de regra: só caminho de busca fixo e funções de gatilho fora da API.

-- Caminho de busca fixo (evita sequestro de nomes por objetos em outro esquema)
alter function public.cnpj_valido(text) set search_path = public, pg_temp;
alter function public.aporte_simulacoes_imutavel() set search_path = public, pg_temp;
alter function public.aporte_reserva_efeito(text, numeric) set search_path = public, pg_temp;
alter function public.aporte_reservas_imutavel() set search_path = public, pg_temp;
alter function public.backtest_situacao_coerente() set search_path = public, pg_temp;
alter function public.backtest_imutavel() set search_path = public, pg_temp;

-- Funções de gatilho SECURITY DEFINER não podem ser chamadas pela API (/rest/v1/rpc)
revoke execute on function public.criar_perfil() from public, anon, authenticated;
revoke execute on function public.aporte_reservas_validar() from public, anon, authenticated;
